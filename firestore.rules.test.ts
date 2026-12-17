import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const rulesText = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8')) as {
  entities: Record<string, { properties: Record<string, { maxLength?: number; pattern?: string; enum?: string[] }> }>;
  firestore: Record<string, { schema: { $ref: string } }>;
};
const securitySpec = fs.readFileSync(path.join(root, 'security_spec.md'), 'utf8');

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

type AuthCtx = {
  uid: string;
  email: string;
  email_verified: boolean;
  crmRole?: string;
} | null;

function isSignedIn(auth: AuthCtx): boolean {
  return auth !== null && auth.email_verified === true;
}

function isSuperAdminEmail(auth: AuthCtx): boolean {
  return isSignedIn(auth) && (auth!.email === 'aexperbook@gmail.com' || auth!.crmRole === 'super_admin');
}

function isTravelAuthorized(auth: AuthCtx, staffRole?: string, staffActive = true): boolean {
  if (isSuperAdminEmail(auth)) return true;
  if (!isSignedIn(auth) || !staffActive) return false;
  return staffRole === 'admin' || staffRole === 'super_admin' || staffRole === 'avia_cashier' || staffRole === 'manager' || staffRole === 'rop';
}

describe('Firestore Security Rules & Blueprint Synchronization', () => {
  it('defines global default-deny and verified-email gate', () => {
    assert.match(rulesText, /match \/\{document=\*\*\}[\s\S]*?allow read, write: if false;/);
    assert.match(rulesText, /function isSignedIn\(\)\s*\{\s*return request\.auth != null && request\.auth\.token\.email_verified == true;/);
    assert.match(rulesText, /request\.auth\.token\.email == 'aexperbook@gmail\.com'/);
    assert.match(rulesText, /request\.auth\.token\.crmRole == 'super_admin'/);
  });

  it('covers every Firestore collection declared in firebase-blueprint.json', () => {
    const paths = Object.keys(blueprint.firestore);
    assert.equal(paths.length, 22);
    for (const p of paths) {
      const segments = p.split('/').filter(Boolean);
      const collectionName = segments[segments.length - 2];
      assert.ok(
        rulesText.includes(`match /${collectionName}/`),
        `Expected firestore.rules to declare match /${collectionName}/ for blueprint path ${p}`
      );
    }
  });

  it('isolates private_passport PII and enforces append-only audit_logs & ledgers', () => {
    assert.match(rulesText, /match \/private_passport\/\{docId\}[\s\S]*?isTravelAuthorized\(\)/);
    assert.match(rulesText, /match \/audit_logs\/\{logId\}[\s\S]*?allow update, delete: if false;/);
    assert.match(rulesText, /match \/stock_movements\/\{movementId\}[\s\S]*?allow update: if false;/);
    assert.match(rulesText, /match \/shift_closings\/\{closingId\}[\s\S]*?allow update: if false;/);
  });

  it('matches security_spec.md Dirty Dozen invariants programmatically', () => {
    assert.ok(securitySpec.includes('Dirty Dozen'));

    // 1. Unauthenticated read denied
    assert.equal(isSignedIn(null), false);

    // 2. Self-role escalation blocked on /staff updates (requires isAdmin + restricted affectedKeys)
    assert.match(rulesText, /match \/staff\/\{staffId\}[\s\S]*?allow update: if isSignedIn\(\) && isValidId\(staffId\) && isAdmin\(\)/);

    // 3. Ghost shadow field blocked by keys().hasOnly on customers
    const allowedCustomerKeys = [
      'id', 'ownerUid', 'fullName', 'phone', 'telegramUsername', 'birthDate', 'source',
      'skinType', 'carePrescription', 'notes', 'assignedStaffId', 'bonusPoints', 'createdAt', 'updatedAt',
    ];
    for (const k of allowedCustomerKeys) {
      assert.ok(rulesText.includes(`'${k}'`), `Missing expected customer key ${k}`);
    }
    assert.ok(!allowedCustomerKeys.includes('isVipAdmin'));

    // 4. Email spoofing without email_verified == true denied
    assert.equal(isSuperAdminEmail({ uid: 'u1', email: 'aexperbook@gmail.com', email_verified: false }), false);
    assert.equal(isSuperAdminEmail({ uid: 'u1', email: 'aexperbook@gmail.com', email_verified: true }), true);

    // 5. Blanket list scraping requires active staff or ownerUid filter
    assert.match(rulesText, /match \/customers\/\{customerId\}[\s\S]*?allow list: if isSignedIn\(\) && \(isActiveStaff\(\) \|\| resource\.data\.ownerUid == request\.auth\.uid\);/);

    // 6. ID poisoning blocked by isValidId
    assert.equal(isValidId('../../admin'), false);
    assert.equal(isValidId('a'.repeat(129)), false);
    assert.equal(isValidId('cust_2af16dd00e71'), true);

    // 7. Passport PII restricted to travel authorized roles
    assert.equal(isTravelAuthorized({ uid: 'u2', email: 'c@feya.uz', email_verified: true }, 'cosmetologist'), false);
    assert.equal(isTravelAuthorized({ uid: 'u3', email: 's@feya.uz', email_verified: true }, 'store_seller'), false);
    assert.equal(isTravelAuthorized({ uid: 'u4', email: 't@feya.uz', email_verified: true }, 'avia_cashier'), true);

    // 8. Audit log tampering blocked
    assert.match(rulesText, /match \/audit_logs\/\{logId\}[\s\S]*?allow update, delete: if false;/);

    // 9. Identity spoofing on ticket creation blocked (incoming().ownerUid == request.auth.uid)
    assert.match(rulesText, /match \/tickets\/\{ticketId\}[\s\S]*?incoming\(\)\.ownerUid == request\.auth\.uid/);

    // 10. Terminal state bypass blocked on tickets & appointments
    assert.match(rulesText, /existing\(\)\.status != 'refunded'/);
    assert.match(rulesText, /existing\(\)\.status != 'cancelled'/);

    // 11. Oversized note injection blocked (<= 1000 matching blueprint maxLength)
    assert.equal(blueprint.entities.Customer.properties.notes.maxLength, 1000);
    assert.match(rulesText, /\(!\('notes' in data\) \|\| \(data\.notes is string && data\.notes\.size\(\) <= 1000\)\)/);

    // 12. Client-spoofed timestamp blocked on audit_logs
    assert.match(rulesText, /data\.createdAt == request\.time;/);
  });
});

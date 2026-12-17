import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { stripUndefinedDeep } from './crmRules';
import type {
  Appointment,
  AutoReminder,
  AviaTicket,
  ClinicService,
  CommunicationThread,
  CrmDatabaseState,
  CrmLead,
  CrmNotification,
  CrmSettings,
  CrmTask,
  Customer,
  Expense,
  Product,
  ProductCategory,
  ShiftClosing,
  StaffUser,
  StockMovement,
  StoreSale,
  TourQuote,
  VoiceRecording,
  WebsiteOrder,
} from '../types/crm';

export interface FirestoreMigrationProgress {
  collection: string;
  label: string;
  step: number;
  totalSteps: number;
  count: number;
}

export interface FirestoreMigrationResult {
  created: number;
  updated: number;
  skipped: number;
  totalDocs: number;
  collectionCounts: Record<string, number>;
  completedAt: string;
}

type ExistingMeta = Map<string, { createdAt?: unknown; ownerUid?: string; uid?: string }>;

function clampStr(v: unknown, max: number): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  if (!s) return undefined;
  return s.slice(0, max);
}

function clampRequiredStr(v: unknown, fallback: string, max: number): string {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return (s || fallback).slice(0, max);
}

function toTimestamp(isoOrDate?: unknown): Timestamp | FieldValue {
  if (isoOrDate instanceof Timestamp) return isoOrDate;
  if (typeof isoOrDate === 'string' && isoOrDate.trim()) {
    const ms = Date.parse(isoOrDate);
    if (!Number.isNaN(ms)) {
      return Timestamp.fromDate(new Date(ms));
    }
  }
  return serverTimestamp();
}

function fromFirestoreTimestamp(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function isValidDocId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function sanitizeSettingsChannelsForFirestore(channels?: CrmSettings['channels']): Record<string, unknown> | undefined {
  if (!channels) return undefined;
  return stripUndefinedDeep({
    telegramUsername: clampStr(channels.telegramUsername, 120),
    telegramChannelUrl: clampStr(channels.telegramChannelUrl, 240),
    clinicTelegramUrl: clampStr(channels.clinicTelegramUrl, 240),
    instagramUsername: clampStr(channels.instagramUsername, 120),
    travelInstagramUsername: clampStr(channels.travelInstagramUsername, 120),
    phoneNumber: clampStr(channels.phoneNumber, 40),
    travelPhoneNumber: clampStr(channels.travelPhoneNumber, 40),
    websiteUrl: clampStr(channels.websiteUrl, 240),
    websiteAdminUrl: clampStr(channels.websiteAdminUrl, 240),
    secondarySiteUrl: clampStr(channels.secondarySiteUrl, 240),
    secondaryAdminUrl: clampStr(channels.secondaryAdminUrl, 240),
    gdsProvider: channels.gdsProvider,
    gdsAgentCode: clampStr(channels.gdsAgentCode, 60),
    gdsMarkupPercent: typeof channels.gdsMarkupPercent === 'number' ? channels.gdsMarkupPercent : undefined,
  });
}

async function fetchExistingMeta(colName: string): Promise<ExistingMeta> {
  const map: ExistingMeta = new Map();
  try {
    const snap = await getDocs(query(collection(db, colName), limit(500)));
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      map.set(d.id, {
        createdAt: data.createdAt,
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
        uid: typeof data.uid === 'string' ? data.uid : undefined,
      });
    });
  } catch (err) {
    // Allow empty read if rules block or collection empty; caller handles writes cleanly
    console.warn(`Meta preload skipped for ${colName}:`, err);
  }
  return map;
}

async function commitInBatches(
  colName: string,
  docs: { id: string; data: Record<string, unknown>; isUpdate: boolean }[],
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;
  const CHUNK = 150;
  for (let i = 0; i < docs.length; i += CHUNK) {
    const slice = docs.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const item of slice) {
      if (!isValidDocId(item.id)) continue;
      batch.set(doc(db, colName, item.id), stripUndefinedDeep(item.data));
      if (item.isUpdate) updated += 1;
      else created += 1;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, colName);
    }
  }
  return { created, updated };
}

function buildStaffDoc(s: StaffUser, uid: string, existing?: { createdAt?: unknown; ownerUid?: string; uid?: string }) {
  return {
    id: s.id,
    uid: existing?.uid || (s.role === 'super_admin' ? uid : s.id),
    ownerUid: existing?.ownerUid || uid,
    username: clampStr(s.username, 60),
    email: clampRequiredStr(s.email, `${s.username || s.id}@feyabusinesscrm.uz`, 180),
    fullName: clampRequiredStr(s.fullName, 'Xodim', 120),
    role: s.role,
    assignedModule: s.assignedModule,
    specialty: clampStr(s.specialty, 160),
    workSchedule: clampStr(s.workSchedule, 120),
    baseSalary: typeof s.baseSalary === 'number' ? Math.max(0, s.baseSalary) : undefined,
    commissionRatePercent:
      typeof s.commissionRatePercent === 'number'
        ? Math.min(100, Math.max(0, s.commissionRatePercent))
        : undefined,
    active: Boolean(s.active),
    hasPassword: Boolean(s.hasPassword),
    createdAt: existing?.createdAt || toTimestamp(s.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildCustomerDoc(c: Customer, uid: string, existing?: { createdAt?: unknown; ownerUid?: string }) {
  return {
    id: c.id,
    ownerUid: existing?.ownerUid || uid,
    fullName: clampRequiredStr(c.fullName, 'Mijoz', 120),
    phone: clampRequiredStr(c.phone, 'Ko‘rsatilmagan', 30),
    telegramUsername: clampStr(c.telegramUsername, 80),
    birthDate: clampStr(c.birthDate, 20),
    source: clampStr(c.source, 60),
    skinType: clampStr(c.skinType, 160),
    carePrescription: clampStr(c.carePrescription, 1000),
    notes: clampStr(c.notes, 1000),
    assignedStaffId: clampStr(c.assignedStaffId, 128),
    bonusPoints: typeof c.bonusPoints === 'number' ? Math.max(0, c.bonusPoints) : 0,
    createdAt: existing?.createdAt || toTimestamp(c.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildAppointmentDoc(a: Appointment, uid: string, existing?: { createdAt?: unknown; ownerUid?: string }) {
  return {
    id: a.id,
    ownerUid: existing?.ownerUid || uid,
    customerId: a.customerId,
    cosmetologistId: a.cosmetologistId,
    serviceId: a.serviceId,
    date: clampRequiredStr(a.date, new Date().toISOString().slice(0, 10), 16),
    time: clampRequiredStr(a.time, '10:00', 10),
    durationMinutes: Math.min(600, Math.max(5, Number(a.durationMinutes) || 45)),
    status: a.status,
    totalAmount: Math.max(0, Number(a.totalAmount) || 0),
    paidAmount: Math.max(0, Number(a.paidAmount) || 0),
    paymentMethod: a.paymentMethod,
    dueDate: clampStr(a.dueDate, 20),
    nextVisitDate: clampStr(a.nextVisitDate, 20),
    nextVisitNote: clampStr(a.nextVisitNote, 300),
    linkedSaleId: clampStr(a.linkedSaleId, 128),
    payments: Array.isArray(a.payments) ? a.payments.slice(0, 100) : [],
    notes: clampStr(a.notes, 600),
    createdAt: existing?.createdAt || toTimestamp(a.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildTicketDoc(t: AviaTicket, uid: string, existing?: { createdAt?: unknown; ownerUid?: string }) {
  return {
    id: t.id,
    ownerUid: existing?.ownerUid || uid,
    customerId: t.customerId,
    origin: clampRequiredStr(t.origin, 'TAS', 80),
    destination: clampRequiredStr(t.destination, 'IST', 80),
    departureDate: clampRequiredStr(t.departureDate, new Date().toISOString().slice(0, 10), 20),
    returnDate: clampStr(t.returnDate, 20),
    airline: clampStr(t.airline, 80),
    flightNumber: clampStr(t.flightNumber, 40),
    ticketNumber: clampStr(t.ticketNumber, 80),
    salePrice: Math.max(0, Number(t.salePrice) || 0),
    supplierCost: Math.max(0, Number(t.supplierCost) || 0),
    commission: Number(t.commission) || 0,
    netProfit: Number(t.netProfit) || 0,
    cashierId: clampStr(t.cashierId, 128),
    status: t.status,
    pnrCode: clampStr(t.pnrCode, 40),
    gdsSource: clampStr(t.gdsSource, 60),
    externalId: clampStr(t.externalId, 128),
    sourcePortal: t.sourcePortal,
    notes: clampStr(t.notes, 600),
    createdAt: existing?.createdAt || toTimestamp(t.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildProductDoc(p: Product, uid: string, existing?: { createdAt?: unknown; ownerUid?: string }) {
  return {
    id: p.id,
    ownerUid: existing?.ownerUid || uid,
    name: clampRequiredStr(p.name, 'Mahsulot', 140),
    imageUrl: clampStr(p.imageUrl, 400),
    categoryId: p.categoryId,
    brand: clampStr(p.brand, 80),
    description: clampStr(p.description, 600),
    sku: clampRequiredStr(p.sku, p.id, 60),
    arrivalDate: clampStr(p.arrivalDate, 20),
    purchasePrice: Math.max(0, Number(p.purchasePrice) || 0),
    salePrice: Math.max(0, Number(p.salePrice) || 0),
    discountPercent: Math.min(100, Math.max(0, Number(p.discountPercent) || 0)),
    stockQty: Math.max(0, Number(p.stockQty) || 0),
    lowStockThreshold: Math.max(0, Number(p.lowStockThreshold) || 0),
    active: Boolean(p.active),
    createdAt: existing?.createdAt || toTimestamp(p.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildSaleDoc(s: StoreSale, uid: string, existing?: { createdAt?: unknown; ownerUid?: string }) {
  return {
    id: s.id,
    ownerUid: existing?.ownerUid || uid,
    customerId: s.customerId,
    sellerId: clampStr(s.sellerId, 128),
    items: Array.isArray(s.items) ? s.items.slice(0, 100) : [],
    subtotal: Math.max(0, Number(s.subtotal) || 0),
    discountAmount: Math.max(0, Number(s.discountAmount) || 0),
    bonusRedeemed: s.bonusRedeemed !== undefined ? Math.max(0, Number(s.bonusRedeemed) || 0) : undefined,
    bonusEarned: s.bonusEarned !== undefined ? Math.max(0, Number(s.bonusEarned) || 0) : undefined,
    totalAmount: Math.max(0, Number(s.totalAmount) || 0),
    paidAmount: s.paidAmount !== undefined ? Math.max(0, Number(s.paidAmount) || 0) : undefined,
    dueDate: clampStr(s.dueDate, 20),
    notes: clampStr(s.notes, 600),
    paymentMethod: s.paymentMethod,
    createdAt: existing?.createdAt || toTimestamp(s.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildWebsiteOrderDoc(o: WebsiteOrder, uid: string, existing?: { createdAt?: unknown; ownerUid?: string }) {
  return {
    id: o.id,
    ownerUid: existing?.ownerUid || uid,
    externalOrderId: clampStr(o.externalOrderId, 128),
    type: o.type,
    customerName: clampRequiredStr(o.customerName, 'Web-sayt mijoz', 120),
    phone: clampRequiredStr(o.phone, 'Ko‘rsatilmagan', 30),
    telegramUsername: clampStr(o.telegramUsername, 80),
    productOrService: clampRequiredStr(o.productOrService, 'Buyurtma', 240),
    amount: Math.max(0, Number(o.amount) || 0),
    paidAmount: o.paidAmount !== undefined ? Math.max(0, Number(o.paidAmount) || 0) : undefined,
    debtAmount: o.debtAmount !== undefined ? Math.max(0, Number(o.debtAmount) || 0) : undefined,
    dueDate: clampStr(o.dueDate, 20),
    visitDate: clampStr(o.visitDate, 20),
    paymentMethod: o.paymentMethod,
    payments: Array.isArray(o.payments) ? o.payments.slice(0, 100) : undefined,
    status: o.status,
    sourceUrl: clampRequiredStr(o.sourceUrl, 'https://feya-beautiy-derma-uz.shipnative.uz', 300),
    notes: clampStr(o.notes, 800),
    customerId: clampStr(o.customerId, 128),
    linkedSaleId: clampStr(o.linkedSaleId, 128),
    linkedLeadId: clampStr(o.linkedLeadId, 128),
    createdAt: existing?.createdAt || toTimestamp(o.createdAt),
    updatedAt: serverTimestamp(),
  };
}

export async function migrateAllCrmDataToFirestore(
  state: CrmDatabaseState,
  onProgress?: (p: FirestoreMigrationProgress) => void,
): Promise<FirestoreMigrationResult> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Avval tasdiqlangan Google hisobingiz (Gmail) bilan Firebase’ga kiring.');
  }

  const uid = user.uid;
  const totalSteps = 22;
  let step = 0;
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const collectionCounts: Record<string, number> = {};

  const report = (collectionName: string, label: string, count: number) => {
    step += 1;
    collectionCounts[collectionName] = count;
    onProgress?.({ collection: collectionName, label, step, totalSteps, count });
  };

  // 1. Staff
  {
    const meta = await fetchExistingMeta('staff');
    const docs = (state.staff || [])
      .filter((s) => isValidDocId(s.id))
      .map((s) => {
        const existing = meta.get(s.id);
        return { id: s.id, data: buildStaffDoc(s, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('staff', docs);
    created += r.created;
    updated += r.updated;
    report('staff', 'Xodimlar va rollar', docs.length);
  }

  // 2. Customers (must precede appointments, tickets, sales, private_passport)
  const validCustomerIds = new Set<string>();
  {
    const meta = await fetchExistingMeta('customers');
    const docs = (state.customers || [])
      .filter((c) => isValidDocId(c.id))
      .map((c) => {
        validCustomerIds.add(c.id);
        const existing = meta.get(c.id);
        return { id: c.id, data: buildCustomerDoc(c, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('customers', docs);
    created += r.created;
    updated += r.updated;
    report('customers', 'Mijozlar bazasi', docs.length);
  }

  // 3. Isolated Private Passports
  {
    let passportCount = 0;
    for (const c of state.customers || []) {
      if (!validCustomerIds.has(c.id)) continue;
      if (c.passportSeriesNumber && c.passportSeriesNumber.trim().length >= 4) {
        const path = `customers/${c.id}/private_passport/passport`;
        try {
          const batch = writeBatch(db);
          batch.set(
            doc(db, 'customers', c.id, 'private_passport', 'passport'),
            stripUndefinedDeep({
              ownerUid: uid,
              passportSeriesNumber: clampRequiredStr(c.passportSeriesNumber, '', 40),
              passportExpiry: clampStr(c.passportExpiry, 20),
              citizenship: clampStr(c.citizenship, 60),
              updatedAt: serverTimestamp(),
            }),
          );
          await batch.commit();
          passportCount += 1;
          created += 1;
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      }
    }
    report('private_passport', 'Pasport PII (himoyalangan)', passportCount);
  }

  // 4. Clinic Services
  {
    const meta = await fetchExistingMeta('clinic_services');
    const docs = (state.clinicServices || [])
      .filter((s) => isValidDocId(s.id))
      .map((s) => {
        const existing = meta.get(s.id);
        return {
          id: s.id,
          isUpdate: Boolean(existing),
          data: {
            id: s.id,
            ownerUid: existing?.ownerUid || uid,
            name: clampRequiredStr(s.name, 'Muolaja', 120),
            description: clampStr(s.description, 600),
            price: Math.max(0, Number(s.price) || 0),
            durationMinutes: Math.min(600, Math.max(5, Number(s.durationMinutes) || 30)),
            active: Boolean(s.active),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('clinic_services', docs);
    created += r.created;
    updated += r.updated;
    report('clinic_services', 'Klinika xizmatlari', docs.length);
  }

  // 5. Categories
  {
    const meta = await fetchExistingMeta('categories');
    const docs = (state.categories || [])
      .filter((c) => isValidDocId(c.id))
      .map((c) => {
        const existing = meta.get(c.id);
        return {
          id: c.id,
          isUpdate: Boolean(existing),
          data: {
            id: c.id,
            ownerUid: existing?.ownerUid || uid,
            name: clampRequiredStr(c.name, 'Kategoriya', 120),
            description: clampStr(c.description, 400),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('categories', docs);
    created += r.created;
    updated += r.updated;
    report('categories', 'Mahsulot toifalari', docs.length);
  }

  // 6. Products
  {
    const meta = await fetchExistingMeta('products');
    const docs = (state.products || [])
      .filter((p) => isValidDocId(p.id))
      .map((p) => {
        const existing = meta.get(p.id);
        return { id: p.id, data: buildProductDoc(p, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('products', docs);
    created += r.created;
    updated += r.updated;
    report('products', 'Kosmetika mahsulotlari', docs.length);
  }

  // 7. Appointments
  {
    const meta = await fetchExistingMeta('appointments');
    const docs = (state.appointments || [])
      .filter((a) => isValidDocId(a.id) && validCustomerIds.has(a.customerId))
      .map((a) => {
        const existing = meta.get(a.id);
        return { id: a.id, data: buildAppointmentDoc(a, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('appointments', docs);
    created += r.created;
    updated += r.updated;
    report('appointments', 'Klinika qabullari', docs.length);
  }

  // 8. Tickets
  {
    const meta = await fetchExistingMeta('tickets');
    const docs = (state.tickets || [])
      .filter((t) => isValidDocId(t.id) && validCustomerIds.has(t.customerId))
      .map((t) => {
        const existing = meta.get(t.id);
        return { id: t.id, data: buildTicketDoc(t, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('tickets', docs);
    created += r.created;
    updated += r.updated;
    report('tickets', 'Avia Kassa chiptalari', docs.length);
  }

  // 9. Store Sales
  {
    const meta = await fetchExistingMeta('sales');
    const docs = (state.sales || [])
      .filter((s) => isValidDocId(s.id) && validCustomerIds.has(s.customerId))
      .map((s) => {
        const existing = meta.get(s.id);
        return { id: s.id, data: buildSaleDoc(s, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('sales', docs);
    created += r.created;
    updated += r.updated;
    report('sales', 'Do‘kon savdolari', docs.length);
  }

  // 10. Stock Movements (immutable ledger - skip already migrated)
  {
    const meta = await fetchExistingMeta('stock_movements');
    const all = (state.stockMovements || []).filter((m) => isValidDocId(m.id));
    const docs = all
      .filter((m) => !meta.has(m.id))
      .map((m) => ({
        id: m.id,
        isUpdate: false,
        data: {
          id: m.id,
          ownerUid: uid,
          productId: m.productId,
          type: m.type,
          quantity: Number(m.quantity) || 0,
          note: clampRequiredStr(m.note, 'Harakat', 300),
          actorName: clampRequiredStr(m.actorName, 'Admin', 120),
          createdAt: serverTimestamp(),
        },
      }));
    skipped += all.length - docs.length;
    const r = await commitInBatches('stock_movements', docs);
    created += r.created;
    report('stock_movements', 'Ombor harakatlari', all.length);
  }

  // 11. Expenses
  {
    const meta = await fetchExistingMeta('expenses');
    const docs = (state.expenses || [])
      .filter((e) => isValidDocId(e.id))
      .map((e) => {
        const existing = meta.get(e.id);
        return {
          id: e.id,
          isUpdate: Boolean(existing),
          data: {
            id: e.id,
            ownerUid: existing?.ownerUid || uid,
            module: e.module,
            title: clampRequiredStr(e.title, 'Xarajat', 200),
            amount: Math.max(0, Number(e.amount) || 0),
            date: clampRequiredStr(e.date, new Date().toISOString().slice(0, 10), 20),
            externalId: clampStr(e.externalId, 128),
            sourceUrl: clampStr(e.sourceUrl, 300),
            sourcePortal: e.sourcePortal,
            createdBy: clampStr(e.createdBy, 120),
            createdAt: existing?.createdAt || toTimestamp(e.createdAt),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('expenses', docs);
    created += r.created;
    updated += r.updated;
    report('expenses', 'Xarajatlar', docs.length);
  }

  // 12. Communications
  {
    const meta = await fetchExistingMeta('communications');
    const docs = (state.communications || [])
      .filter((t) => isValidDocId(t.id))
      .map((t) => {
        const existing = meta.get(t.id);
        return {
          id: t.id,
          isUpdate: Boolean(existing),
          data: {
            id: t.id,
            ownerUid: existing?.ownerUid || uid,
            channel: t.channel,
            externalContact: clampRequiredStr(t.externalContact, 'Kontakt', 160),
            externalCallId: clampStr(t.externalCallId, 128),
            customerId: clampStr(t.customerId, 128),
            assignedStaffId: clampStr(t.assignedStaffId, 128),
            status: t.status,
            direction: t.direction,
            durationSeconds:
              typeof t.durationSeconds === 'number' ? Math.max(0, t.durationSeconds) : undefined,
            callOutcome: clampStr(t.callOutcome, 160),
            callbackDue: clampStr(t.callbackDue, 30),
            messages: Array.isArray(t.messages) ? t.messages.slice(-200) : [],
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('communications', docs);
    created += r.created;
    updated += r.updated;
    report('communications', 'Aloqa markazi yozishmalari', docs.length);
  }

  // 13. Voice Recordings
  {
    const meta = await fetchExistingMeta('voice_recordings');
    const docs = (state.voiceRecordings || [])
      .filter((v) => isValidDocId(v.id))
      .map((v) => {
        const existing = meta.get(v.id);
        return {
          id: v.id,
          isUpdate: Boolean(existing),
          data: {
            id: v.id,
            ownerUid: existing?.ownerUid || uid,
            customerId: clampStr(v.customerId, 128),
            customerName: clampRequiredStr(v.customerName, 'Mijoz', 120),
            customerPhone: clampStr(v.customerPhone, 30),
            staffId: clampRequiredStr(v.staffId, 'st_super', 128),
            staffName: clampRequiredStr(v.staffName, 'Xodim', 120),
            staffRole: clampStr(v.staffRole, 40),
            businessModule: v.businessModule,
            channel: clampRequiredStr(v.channel, 'phone_call', 40),
            speakerType: v.speakerType,
            audioUrl: clampStr(v.audioUrl, 500),
            durationSeconds: Math.max(0, Number(v.durationSeconds) || 0),
            callOutcome: clampStr(v.callOutcome, 160),
            clientText: clampStr(v.clientText, 2000),
            staffText: clampStr(v.staffText, 2000),
            aiAnalysis: v.aiAnalysis,
            threadId: clampStr(v.threadId, 128),
            externalCallId: clampStr(v.externalCallId, 128),
            createdAt: existing?.createdAt || toTimestamp(v.createdAt),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('voice_recordings', docs);
    created += r.created;
    updated += r.updated;
    report('voice_recordings', 'Ovozli yozuvlar va AI tahlil', docs.length);
  }

  // 14. Tasks
  {
    const meta = await fetchExistingMeta('tasks');
    const docs = (state.tasks || [])
      .filter((t) => isValidDocId(t.id))
      .map((t) => {
        const existing = meta.get(t.id);
        return {
          id: t.id,
          isUpdate: Boolean(existing),
          data: {
            id: t.id,
            ownerUid: existing?.ownerUid || uid,
            title: clampRequiredStr(t.title, 'Vazifa', 200),
            description: clampStr(t.description, 1000),
            module: t.module,
            customerId: clampStr(t.customerId, 128),
            assignedStaffId: clampRequiredStr(t.assignedStaffId, 'st_super', 128),
            priority: t.priority,
            status: t.status,
            dueDate: clampRequiredStr(t.dueDate, new Date().toISOString().slice(0, 10), 20),
            sourceAlertKey: clampStr(t.sourceAlertKey, 120),
            createdBy: clampRequiredStr(t.createdBy, 'Admin', 120),
            createdAt: existing?.createdAt || toTimestamp(t.createdAt),
            completedAt: clampStr(t.completedAt, 40),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('tasks', docs);
    created += r.created;
    updated += r.updated;
    report('tasks', 'Xodimlar vazifalari', docs.length);
  }

  // 15. Leads
  {
    const meta = await fetchExistingMeta('leads');
    const docs = (state.leads || [])
      .filter((l) => isValidDocId(l.id))
      .map((l) => {
        const existing = meta.get(l.id);
        return {
          id: l.id,
          isUpdate: Boolean(existing),
          data: {
            id: l.id,
            ownerUid: existing?.ownerUid || uid,
            fullName: clampRequiredStr(l.fullName, 'Lid', 120),
            phone: clampRequiredStr(l.phone, 'Ko‘rsatilmagan', 30),
            telegramUsername: clampStr(l.telegramUsername, 80),
            source: clampRequiredStr(l.source, 'Web-sayt', 80),
            module: l.module,
            stage: l.stage,
            expectedValue: Math.max(0, Number(l.expectedValue) || 0),
            assignedStaffId: clampRequiredStr(l.assignedStaffId, 'st_super', 128),
            interestedItem: clampStr(l.interestedItem, 240),
            notes: clampStr(l.notes, 1000),
            convertedCustomerId: clampStr(l.convertedCustomerId, 128),
            tourQuoteIds: Array.isArray(l.tourQuoteIds) ? l.tourQuoteIds.slice(0, 50) : undefined,
            createdAt: existing?.createdAt || toTimestamp(l.createdAt),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('leads', docs);
    created += r.created;
    updated += r.updated;
    report('leads', 'Sotuv voronkasi lidlari', docs.length);
  }

  // 16. Tour Quotes
  {
    const meta = await fetchExistingMeta('tour_quotes');
    const docs = (state.tourQuotes || [])
      .filter((q) => isValidDocId(q.id))
      .map((q) => {
        const existing = meta.get(q.id);
        return {
          id: q.id,
          isUpdate: Boolean(existing),
          data: {
            id: q.id,
            ownerUid: existing?.ownerUid || uid,
            offerId: clampRequiredStr(q.offerId, q.id, 128),
            offerKind: q.offerKind,
            leadId: clampStr(q.leadId, 128),
            customerId: clampStr(q.customerId, 128),
            customerName: clampRequiredStr(q.customerName, 'Mijoz', 120),
            customerPhone: clampStr(q.customerPhone, 30),
            telegramUsername: clampStr(q.telegramUsername, 80),
            operatorName: clampRequiredStr(q.operatorName, 'FEYA Travel', 80),
            country: clampRequiredStr(q.country, 'Turkiya', 80),
            resort: clampStr(q.resort, 100),
            hotelName: clampRequiredStr(q.hotelName, 'Tur paket', 160),
            stars: Math.min(5, Math.max(1, Number(q.stars) || 5)),
            board: clampStr(q.board, 20),
            roomType: clampStr(q.roomType, 100),
            departureCity: clampStr(q.departureCity, 80),
            departureDate: clampStr(q.departureDate, 20),
            returnDate: clampStr(q.returnDate, 20),
            nights: Math.min(90, Math.max(0, Number(q.nights) || 0)),
            adults: Math.min(20, Math.max(1, Number(q.adults) || 1)),
            children: Math.min(20, Math.max(0, Number(q.children) || 0)),
            airline: clampStr(q.airline, 80),
            flightNumber: clampStr(q.flightNumber, 40),
            flightSummary: clampStr(q.flightSummary, 200),
            baggage: clampStr(q.baggage, 100),
            visaSummary: clampStr(q.visaSummary, 200),
            netPriceUsd: Math.max(0, Number(q.netPriceUsd) || 0),
            markupUsd: Math.max(0, Number(q.markupUsd) || 0),
            totalPriceUsd: Math.max(0, Number(q.totalPriceUsd) || 0),
            totalPriceUzs: Math.max(0, Number(q.totalPriceUzs) || 0),
            imageUrl: clampStr(q.imageUrl, 400),
            descriptionUz: clampStr(q.descriptionUz, 1500),
            includedList: Array.isArray(q.includedList) ? q.includedList.slice(0, 30) : undefined,
            youtubeUrl: clampStr(q.youtubeUrl, 400),
            googleImagesUrl: clampStr(q.googleImagesUrl, 400),
            sentViaTelegram: Boolean(q.sentViaTelegram),
            sentAt: clampStr(q.sentAt, 40),
            createdBy: clampRequiredStr(q.createdBy, 'Admin', 120),
            createdAt: existing?.createdAt || toTimestamp(q.createdAt),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('tour_quotes', docs);
    created += r.created;
    updated += r.updated;
    report('tour_quotes', 'Tur-qidiruv takliflari', docs.length);
  }

  // 17. Website Orders
  {
    const meta = await fetchExistingMeta('website_orders');
    const docs = (state.websiteOrders || [])
      .filter((o) => isValidDocId(o.id))
      .map((o) => {
        const existing = meta.get(o.id);
        return { id: o.id, data: buildWebsiteOrderDoc(o, uid, existing), isUpdate: Boolean(existing) };
      });
    const r = await commitInBatches('website_orders', docs);
    created += r.created;
    updated += r.updated;
    report('website_orders', 'Web-sayt buyurtmalari', docs.length);
  }

  // 18. Reminders
  {
    const meta = await fetchExistingMeta('reminders');
    const docs = (state.reminders || [])
      .filter((r) => isValidDocId(r.id))
      .map((r) => {
        const existing = meta.get(r.id);
        return {
          id: r.id,
          isUpdate: Boolean(existing),
          data: {
            id: r.id,
            ownerUid: existing?.ownerUid || uid,
            sourceKey: clampRequiredStr(r.sourceKey, r.id, 160),
            customerId: clampRequiredStr(r.customerId, 'unknown', 128),
            customerName: clampRequiredStr(r.customerName, 'Mijoz', 120),
            phone: clampRequiredStr(r.phone, 'Ko‘rsatilmagan', 30),
            telegramUsername: clampStr(r.telegramUsername, 80),
            channel: r.channel,
            triggerType: r.triggerType,
            dueDate: clampRequiredStr(r.dueDate, new Date().toISOString().slice(0, 10), 20),
            message: clampRequiredStr(r.message, 'Eslatma', 1000),
            status: r.status,
            createdAt: existing?.createdAt || toTimestamp(r.createdAt),
            sentAt: clampStr(r.sentAt, 40),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const res = await commitInBatches('reminders', docs);
    created += res.created;
    updated += res.updated;
    report('reminders', 'Avto-eslatmalar', docs.length);
  }

  // 19. Shift Closings (immutable ledger - skip already migrated)
  {
    const meta = await fetchExistingMeta('shift_closings');
    const all = (state.shiftClosings || []).filter((s) => isValidDocId(s.id));
    const docs = all
      .filter((s) => !meta.has(s.id))
      .map((s) => ({
        id: s.id,
        isUpdate: false,
        data: {
          id: s.id,
          ownerUid: uid,
          date: clampRequiredStr(s.date, new Date().toISOString().slice(0, 10), 20),
          expectedCash: Number(s.expectedCash) || 0,
          actualCash: Number(s.actualCash) || 0,
          variance: Number(s.variance) || 0,
          cardTotal: Number(s.cardTotal) || 0,
          transferTotal: Number(s.transferTotal) || 0,
          expensesCash: Number(s.expensesCash) || 0,
          note: clampStr(s.note, 400),
          closedBy: clampRequiredStr(s.closedBy, 'Admin', 120),
          createdAt: serverTimestamp(),
        },
      }));
    skipped += all.length - docs.length;
    const r = await commitInBatches('shift_closings', docs);
    created += r.created;
    report('shift_closings', 'Smena yopish Z-hisobotlari', all.length);
  }

  // 20. Notifications
  {
    const meta = await fetchExistingMeta('notifications');
    const docs = (state.notifications || [])
      .filter((n) => isValidDocId(n.id))
      .map((n) => {
        const existing = meta.get(n.id);
        return {
          id: n.id,
          isUpdate: Boolean(existing),
          data: {
            id: n.id,
            ownerUid: existing?.ownerUid || uid,
            type: clampRequiredStr(n.type, 'info', 50),
            title: clampRequiredStr(n.title, 'Bildirishnoma', 160),
            message: clampRequiredStr(n.message, '', 500),
            module: n.module,
            read: Boolean(n.read),
            createdAt: existing?.createdAt || toTimestamp(n.createdAt),
            updatedAt: serverTimestamp(),
          },
        };
      });
    const r = await commitInBatches('notifications', docs);
    created += r.created;
    updated += r.updated;
    report('notifications', 'Bildirishnomalar', docs.length);
  }

  // 21. Settings (secrets stripped)
  {
    const meta = await fetchExistingMeta('settings');
    const existing = meta.get('primary');
    const settingsDoc = {
      id: 'primary',
      ownerUid: existing?.ownerUid || uid,
      companyName: clampRequiredStr(state.settings.companyName, 'Feya Business CRM .uz', 120),
      currency: state.settings.currency,
      inventoryTrackingEnabled: Boolean(state.settings.inventoryTrackingEnabled),
      lowStockDefaultThreshold: Math.max(0, Number(state.settings.lowStockDefaultThreshold) || 5),
      clinicOpenHour: clampRequiredStr(state.settings.clinicOpenHour, '08:00', 16),
      clinicCloseHour: clampRequiredStr(state.settings.clinicCloseHour, '20:00', 16),
      loyaltyCashbackPercent:
        state.settings.loyaltyCashbackPercent !== undefined
          ? Math.min(100, Math.max(0, Number(state.settings.loyaltyCashbackPercent) || 0))
          : 3,
      autoRecordCalls: Boolean(state.settings.autoRecordCalls),
      channels: sanitizeSettingsChannelsForFirestore(state.settings.channels),
      updatedAt: serverTimestamp(),
    };
    const r = await commitInBatches('settings', [{ id: 'primary', data: settingsDoc, isUpdate: Boolean(existing) }]);
    created += r.created;
    updated += r.updated;
    report('settings', 'Tizim sozlamalari (kalitlarsiz)', 1);
  }

  // 22. Audit Logs (append-only, skip already migrated)
  {
    const meta = await fetchExistingMeta('audit_logs');
    const all = (state.auditLogs || []).filter((l) => isValidDocId(l.id));
    const docs = all
      .filter((l) => !meta.has(l.id))
      .map((l) => ({
        id: l.id,
        isUpdate: false,
        data: {
          id: l.id,
          actorUid: uid,
          actorName: clampRequiredStr(l.actorName, 'Admin', 120),
          actorRole: clampStr(l.actorRole, 40),
          action: clampRequiredStr(l.action, 'ACTION', 80),
          entity: clampRequiredStr(l.entity, 'system', 80),
          entityId: clampStr(l.entityId, 128),
          summary: clampRequiredStr(l.summary, 'CRM operatsiyasi', 300),
          createdAt: serverTimestamp(),
        },
      }));
    skipped += all.length - docs.length;
    const r = await commitInBatches('audit_logs', docs);
    created += r.created;
    report('audit_logs', 'Xavfsizlik audit jurnali', all.length);
  }

  return {
    created,
    updated,
    skipped,
    totalDocs: created + updated + skipped,
    collectionCounts,
    completedAt: new Date().toISOString(),
  };
}

export async function loadAllCrmDataFromFirestore(): Promise<{
  snapshot: Partial<CrmDatabaseState>;
  counts: Record<string, number>;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Avval tasdiqlangan Google hisobingiz bilan Firebase’ga kiring.');
  }

  const readCol = async <T>(colName: string): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(500)));
      return snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const out: Record<string, unknown> = { ...raw, id: d.id };
        if ('createdAt' in out) out.createdAt = fromFirestoreTimestamp(out.createdAt);
        if ('updatedAt' in out) out.updatedAt = fromFirestoreTimestamp(out.updatedAt);
        delete out.ownerUid;
        return out as T;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [
    staff,
    customers,
    clinicServices,
    appointments,
    tickets,
    categories,
    products,
    stockMovements,
    sales,
    expenses,
    communications,
    voiceRecordings,
    tasks,
    leads,
    tourQuotes,
    websiteOrders,
    reminders,
    shiftClosings,
    notifications,
    settingsDocs,
  ] = await Promise.all([
    readCol<StaffUser>('staff'),
    readCol<Customer>('customers'),
    readCol<ClinicService>('clinic_services'),
    readCol<Appointment>('appointments'),
    readCol<AviaTicket>('tickets'),
    readCol<ProductCategory>('categories'),
    readCol<Product>('products'),
    readCol<StockMovement>('stock_movements'),
    readCol<StoreSale>('sales'),
    readCol<Expense>('expenses'),
    readCol<CommunicationThread>('communications'),
    readCol<VoiceRecording>('voice_recordings'),
    readCol<CrmTask>('tasks'),
    readCol<CrmLead>('leads'),
    readCol<TourQuote>('tour_quotes'),
    readCol<WebsiteOrder>('website_orders'),
    readCol<AutoReminder>('reminders'),
    readCol<ShiftClosing>('shift_closings'),
    readCol<CrmNotification>('notifications'),
    readCol<CrmSettings & { id: string }>('settings'),
  ]);

  const primarySettings = settingsDocs.find((s) => s.id === 'primary') || settingsDocs[0];
  const snapshot: Partial<CrmDatabaseState> = {
    staff,
    customers,
    clinicServices,
    appointments,
    tickets,
    categories,
    products,
    stockMovements,
    sales,
    expenses,
    communications,
    voiceRecordings,
    tasks,
    leads,
    tourQuotes,
    websiteOrders,
    reminders,
    shiftClosings,
    notifications,
    ...(primarySettings
      ? {
          settings: {
            companyName: primarySettings.companyName,
            currency: primarySettings.currency,
            inventoryTrackingEnabled: primarySettings.inventoryTrackingEnabled,
            lowStockDefaultThreshold: primarySettings.lowStockDefaultThreshold,
            clinicOpenHour: primarySettings.clinicOpenHour,
            clinicCloseHour: primarySettings.clinicCloseHour,
            loyaltyCashbackPercent: primarySettings.loyaltyCashbackPercent,
            autoRecordCalls: primarySettings.autoRecordCalls,
            channels: primarySettings.channels,
          },
        }
      : {}),
  };

  const counts: Record<string, number> = {
    staff: staff.length,
    customers: customers.length,
    appointments: appointments.length,
    tickets: tickets.length,
    products: products.length,
    sales: sales.length,
    expenses: expenses.length,
    websiteOrders: websiteOrders.length,
    leads: leads.length,
    tourQuotes: tourQuotes.length,
    communications: communications.length,
    reminders: reminders.length,
  };

  return { snapshot, counts };
}

export async function syncDiffToFirestore(
  prevState: CrmDatabaseState | null,
  nextState: CrmDatabaseState,
): Promise<{ synced: boolean; written: number; deleted: number }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !prevState) {
    return { synced: false, written: 0, deleted: 0 };
  }

  const uid = user.uid;
  let written = 0;
  let deleted = 0;

  const syncList = async <T extends { id: string }>(
    colName: string,
    prevArr: T[] | undefined,
    nextArr: T[] | undefined,
    buildFn: (item: T, meta?: { createdAt?: unknown; ownerUid?: string }) => Record<string, unknown>,
    allowUpdate = true,
  ) => {
    const prevMap = new Map((prevArr || []).map((i) => [i.id, JSON.stringify(i)]));
    const nextMap = new Map((nextArr || []).map((i) => [i.id, i]));

    const changed: T[] = [];
    for (const item of nextArr || []) {
      if (!isValidDocId(item.id)) continue;
      const serialized = JSON.stringify(item);
      if (prevMap.get(item.id) !== serialized) {
        if (!allowUpdate && prevMap.has(item.id)) continue;
        changed.push(item);
      }
    }

    const removedIds: string[] = [];
    for (const prev of prevArr || []) {
      if (isValidDocId(prev.id) && !nextMap.has(prev.id)) {
        removedIds.push(prev.id);
      }
    }

    if (changed.length > 0) {
      const meta = await fetchExistingMeta(colName);
      const docs = changed.map((item) => {
        const existing = meta.get(item.id);
        return { id: item.id, data: buildFn(item, existing), isUpdate: Boolean(existing) };
      });
      const r = await commitInBatches(colName, docs);
      written += r.created + r.updated;
    }

    for (const delId of removedIds) {
      try {
        await deleteDoc(doc(db, colName, delId));
        deleted += 1;
      } catch (err) {
        console.warn(`Firestore delete skipped for ${colName}/${delId}:`, err);
      }
    }
  };

  try {
    await syncList('customers', prevState.customers, nextState.customers, (c, meta) =>
      buildCustomerDoc(c, uid, meta),
    );
    await syncList('appointments', prevState.appointments, nextState.appointments, (a, meta) =>
      buildAppointmentDoc(a, uid, meta),
    );
    await syncList('tickets', prevState.tickets, nextState.tickets, (t, meta) => buildTicketDoc(t, uid, meta));
    await syncList('products', prevState.products, nextState.products, (p, meta) => buildProductDoc(p, uid, meta));
    await syncList('sales', prevState.sales, nextState.sales, (s, meta) => buildSaleDoc(s, uid, meta));
    await syncList('website_orders', prevState.websiteOrders, nextState.websiteOrders, (o, meta) =>
      buildWebsiteOrderDoc(o, uid, meta),
    );
    await syncList('tasks', prevState.tasks, nextState.tasks, (t, meta) => ({
      id: t.id,
      ownerUid: meta?.ownerUid || uid,
      title: clampRequiredStr(t.title, 'Vazifa', 200),
      description: clampStr(t.description, 1000),
      module: t.module,
      customerId: clampStr(t.customerId, 128),
      assignedStaffId: clampRequiredStr(t.assignedStaffId, 'st_super', 128),
      priority: t.priority,
      status: t.status,
      dueDate: clampRequiredStr(t.dueDate, new Date().toISOString().slice(0, 10), 20),
      sourceAlertKey: clampStr(t.sourceAlertKey, 120),
      createdBy: clampRequiredStr(t.createdBy, 'Admin', 120),
      createdAt: meta?.createdAt || toTimestamp(t.createdAt),
      completedAt: clampStr(t.completedAt, 40),
      updatedAt: serverTimestamp(),
    }));
    await syncList('leads', prevState.leads, nextState.leads, (l, meta) => ({
      id: l.id,
      ownerUid: meta?.ownerUid || uid,
      fullName: clampRequiredStr(l.fullName, 'Lid', 120),
      phone: clampRequiredStr(l.phone, 'Ko‘rsatilmagan', 30),
      telegramUsername: clampStr(l.telegramUsername, 80),
      source: clampRequiredStr(l.source, 'Web-sayt', 80),
      module: l.module,
      stage: l.stage,
      expectedValue: Math.max(0, Number(l.expectedValue) || 0),
      assignedStaffId: clampRequiredStr(l.assignedStaffId, 'st_super', 128),
      interestedItem: clampStr(l.interestedItem, 240),
      notes: clampStr(l.notes, 1000),
      convertedCustomerId: clampStr(l.convertedCustomerId, 128),
      tourQuoteIds: Array.isArray(l.tourQuoteIds) ? l.tourQuoteIds.slice(0, 50) : undefined,
      createdAt: meta?.createdAt || toTimestamp(l.createdAt),
      updatedAt: serverTimestamp(),
    }));
    await syncList('expenses', prevState.expenses, nextState.expenses, (e, meta) => ({
      id: e.id,
      ownerUid: meta?.ownerUid || uid,
      module: e.module,
      title: clampRequiredStr(e.title, 'Xarajat', 200),
      amount: Math.max(0, Number(e.amount) || 0),
      date: clampRequiredStr(e.date, new Date().toISOString().slice(0, 10), 20),
      externalId: clampStr(e.externalId, 128),
      sourceUrl: clampStr(e.sourceUrl, 300),
      sourcePortal: e.sourcePortal,
      createdBy: clampStr(e.createdBy, 120),
      createdAt: meta?.createdAt || toTimestamp(e.createdAt),
      updatedAt: serverTimestamp(),
    }));
    await syncList('communications', prevState.communications, nextState.communications, (t, meta) => ({
      id: t.id,
      ownerUid: meta?.ownerUid || uid,
      channel: t.channel,
      externalContact: clampRequiredStr(t.externalContact, 'Kontakt', 160),
      externalCallId: clampStr(t.externalCallId, 128),
      customerId: clampStr(t.customerId, 128),
      assignedStaffId: clampStr(t.assignedStaffId, 128),
      status: t.status,
      direction: t.direction,
      durationSeconds: typeof t.durationSeconds === 'number' ? Math.max(0, t.durationSeconds) : undefined,
      callOutcome: clampStr(t.callOutcome, 160),
      callbackDue: clampStr(t.callbackDue, 30),
      messages: Array.isArray(t.messages) ? t.messages.slice(-200) : [],
      updatedAt: serverTimestamp(),
    }));
    await syncList('tour_quotes', prevState.tourQuotes, nextState.tourQuotes, (q, meta) => ({
      id: q.id,
      ownerUid: meta?.ownerUid || uid,
      offerId: clampRequiredStr(q.offerId, q.id, 128),
      offerKind: q.offerKind,
      leadId: clampStr(q.leadId, 128),
      customerId: clampStr(q.customerId, 128),
      customerName: clampRequiredStr(q.customerName, 'Mijoz', 120),
      customerPhone: clampStr(q.customerPhone, 30),
      telegramUsername: clampStr(q.telegramUsername, 80),
      operatorName: clampRequiredStr(q.operatorName, 'FEYA Travel', 80),
      country: clampRequiredStr(q.country, 'Turkiya', 80),
      resort: clampStr(q.resort, 100),
      hotelName: clampRequiredStr(q.hotelName, 'Tur paket', 160),
      stars: Math.min(5, Math.max(1, Number(q.stars) || 5)),
      board: clampStr(q.board, 20),
      roomType: clampStr(q.roomType, 100),
      departureCity: clampStr(q.departureCity, 80),
      departureDate: clampStr(q.departureDate, 20),
      returnDate: clampStr(q.returnDate, 20),
      nights: Math.min(90, Math.max(0, Number(q.nights) || 0)),
      adults: Math.min(20, Math.max(1, Number(q.adults) || 1)),
      children: Math.min(20, Math.max(0, Number(q.children) || 0)),
      airline: clampStr(q.airline, 80),
      flightNumber: clampStr(q.flightNumber, 40),
      flightSummary: clampStr(q.flightSummary, 200),
      baggage: clampStr(q.baggage, 100),
      visaSummary: clampStr(q.visaSummary, 200),
      netPriceUsd: Math.max(0, Number(q.netPriceUsd) || 0),
      markupUsd: Math.max(0, Number(q.markupUsd) || 0),
      totalPriceUsd: Math.max(0, Number(q.totalPriceUsd) || 0),
      totalPriceUzs: Math.max(0, Number(q.totalPriceUzs) || 0),
      imageUrl: clampStr(q.imageUrl, 400),
      descriptionUz: clampStr(q.descriptionUz, 1500),
      includedList: Array.isArray(q.includedList) ? q.includedList.slice(0, 30) : undefined,
      youtubeUrl: clampStr(q.youtubeUrl, 400),
      googleImagesUrl: clampStr(q.googleImagesUrl, 400),
      sentViaTelegram: Boolean(q.sentViaTelegram),
      sentAt: clampStr(q.sentAt, 40),
      createdBy: clampRequiredStr(q.createdBy, 'Admin', 120),
      createdAt: meta?.createdAt || toTimestamp(q.createdAt),
      updatedAt: serverTimestamp(),
    }));
    await syncList('reminders', prevState.reminders, nextState.reminders, (r, meta) => ({
      id: r.id,
      ownerUid: meta?.ownerUid || uid,
      sourceKey: clampRequiredStr(r.sourceKey, r.id, 160),
      customerId: clampRequiredStr(r.customerId, 'unknown', 128),
      customerName: clampRequiredStr(r.customerName, 'Mijoz', 120),
      phone: clampRequiredStr(r.phone, 'Ko‘rsatilmagan', 30),
      telegramUsername: clampStr(r.telegramUsername, 80),
      channel: r.channel,
      triggerType: r.triggerType,
      dueDate: clampRequiredStr(r.dueDate, new Date().toISOString().slice(0, 10), 20),
      message: clampRequiredStr(r.message, 'Eslatma', 1000),
      status: r.status,
      createdAt: meta?.createdAt || toTimestamp(r.createdAt),
      sentAt: clampStr(r.sentAt, 40),
      updatedAt: serverTimestamp(),
    }));
  } catch (err) {
    console.warn('Background Firestore diff sync warning:', err);
  }

  return { synced: true, written, deleted };
}

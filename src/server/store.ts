import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CrmDatabaseState, StaffUser } from '../types/crm.ts';

import {
  mergeByIdIdempotent,
  removeAllDemoSamplesFromState,
  removeDemoSeedCustomersFromState,
} from '../lib/crmRules.ts';

export interface StoredStaffCredential {
  staffId: string;
  salt: string;
  passwordHash: string;
}

export interface PersistedStore extends CrmDatabaseState {
  superAdminClaimed: boolean;
  adminAuthMigratedV2?: boolean;
  channelsMigratedV1?: boolean;
  channelsMigratedV2?: boolean;
  demoCustomersCleanedV1?: boolean;
  demoSamplesCleanedV2?: boolean;
  voiceSeeded?: boolean;
  credentials: StoredStaffCredential[];
}

const SEED_DATA_DIR = path.resolve(process.cwd(), 'data');
const IS_SERVERLESS_ENV = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS_ENV ? path.resolve('/tmp', 'feya-crm-data') : SEED_DATA_DIR;
const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');
const STORE_PATH = path.resolve(DATA_DIR, 'crm-store.json');
const SEED_STORE_PATH = path.resolve(SEED_DATA_DIR, 'crm-store.json');

export function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function createDefaultChannels() {
  return {
    telegramUsername: '@feya_travel_1',
    telegramChannelUrl: 'https://t.me/feya_travell',
    clinicTelegramUrl: 'https://t.me/+YH9pYqM3O0lmOTEy',
    telegramWebhookSecret: `feya_tg_${crypto.randomBytes(6).toString('hex')}`,
    instagramUsername: '@feyabeauty.dermauz',
    travelInstagramUsername: '@feya.travel.uz',
    instagramVerifyToken: `feya_ig_${crypto.randomBytes(6).toString('hex')}`,
    phoneNumber: '+998934273734',
    travelPhoneNumber: '+998995687886',
    telephonyApiKey: `feya_tel_${crypto.randomBytes(8).toString('hex')}`,
    websiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
    websiteAdminUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
    websiteWebhookKey: `feya_web_${crypto.randomBytes(8).toString('hex')}`,
    secondarySiteUrl: 'https://kosmetika-va-kosmetologiya-say.shipnative.uz',
    secondaryAdminUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
    gdsProvider: 'smart_catalog' as const,
    gdsAgentCode: 'TAS-FEYA-01',
    gdsMarkupPercent: 8,
  };
}

function createInitialSeed(): PersistedStore {
  const nowIso = new Date().toISOString();

  const superCred = hashPassword('farangiz');

  const staff: StaffUser[] = [
    {
      id: 'st_super',
      username: 'admin',
      email: 'aexperbook@gmail.com',
      fullName: 'Farangiz Super Admin',
      role: 'super_admin',
      assignedModule: 'all',
      baseSalary: 0,
      commissionRatePercent: 0,
      active: true,
      createdAt: nowIso,
    },
  ];

  return {
    superAdminClaimed: true,
    adminAuthMigratedV2: true,
    channelsMigratedV1: true,
    channelsMigratedV2: true,
    demoCustomersCleanedV1: true,
    demoSamplesCleanedV2: true,
    voiceSeeded: true,
    credentials: [
      {
        staffId: 'st_super',
        salt: superCred.salt,
        passwordHash: superCred.hash,
      },
    ],
    staff,
    customers: [],
    clinicServices: [],
    appointments: [],
    tickets: [],
    categories: [],
    products: [],
    stockMovements: [],
    sales: [],
    expenses: [],
    communications: [],
    voiceRecordings: [],
    tasks: [],
    leads: [],
    tourQuotes: [],
    websiteOrders: [],
    reminders: [],
    shiftClosings: [],
    notifications: [],
    auditLogs: [],
    settings: {
      companyName: 'Feya Business CRM .uz',
      currency: 'UZS',
      inventoryTrackingEnabled: true,
      lowStockDefaultThreshold: 5,
      clinicOpenHour: '08:00',
      clinicCloseHour: '20:00',
      loyaltyCashbackPercent: 3,
      autoRecordCalls: true,
      channels: createDefaultChannels(),
    },
  };
}

let cachedStore: PersistedStore | null = null;

export function createLocalBackupSnapshot(label = 'manual'): {
  filename: string;
  filePath: string;
  createdAt: string;
  counts: Record<string, number>;
} {
  const store = loadStore();
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'manual';
  const filename = `crm-store-backup-${safeLabel}-${stamp}.json`;
  const filePath = path.resolve(BACKUP_DIR, filename);
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf8');
  return {
    filename,
    filePath,
    createdAt: new Date().toISOString(),
    counts: {
      staff: store.staff.length,
      customers: store.customers.length,
      appointments: store.appointments.length,
      tickets: store.tickets.length,
      products: store.products.length,
      sales: store.sales.length,
      expenses: store.expenses.length,
      websiteOrders: store.websiteOrders.length,
      leads: store.leads.length,
      tourQuotes: (store.tourQuotes || []).length,
      communications: store.communications.length,
      reminders: (store.reminders || []).length,
    },
  };
}

export function listLocalBackups(): { filename: string; sizeBytes: number; modifiedAt: string }[] {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    return fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((filename) => {
        const stat = fs.statSync(path.resolve(BACKUP_DIR, filename));
        return {
          filename,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function hydrateStoreFromFirestoreSnapshot(incoming: Partial<CrmDatabaseState>): PersistedStore {
  const store = loadStore();
  createLocalBackupSnapshot('pre-firestore-hydrate');

  if (Array.isArray(incoming.customers)) {
    store.customers = mergeByIdIdempotent(store.customers, incoming.customers);
  }
  if (Array.isArray(incoming.clinicServices)) {
    store.clinicServices = mergeByIdIdempotent(store.clinicServices, incoming.clinicServices);
  }
  if (Array.isArray(incoming.appointments)) {
    store.appointments = mergeByIdIdempotent(store.appointments, incoming.appointments);
  }
  if (Array.isArray(incoming.tickets)) {
    store.tickets = mergeByIdIdempotent(store.tickets, incoming.tickets);
  }
  if (Array.isArray(incoming.categories)) {
    store.categories = mergeByIdIdempotent(store.categories, incoming.categories);
  }
  if (Array.isArray(incoming.products)) {
    store.products = mergeByIdIdempotent(store.products, incoming.products);
  }
  if (Array.isArray(incoming.stockMovements)) {
    store.stockMovements = mergeByIdIdempotent(store.stockMovements, incoming.stockMovements);
  }
  if (Array.isArray(incoming.sales)) {
    store.sales = mergeByIdIdempotent(store.sales, incoming.sales);
  }
  if (Array.isArray(incoming.expenses)) {
    store.expenses = mergeByIdIdempotent(store.expenses, incoming.expenses);
  }
  if (Array.isArray(incoming.communications)) {
    store.communications = mergeByIdIdempotent(store.communications, incoming.communications);
  }
  if (Array.isArray(incoming.voiceRecordings)) {
    store.voiceRecordings = mergeByIdIdempotent(store.voiceRecordings, incoming.voiceRecordings);
  }
  if (Array.isArray(incoming.tasks)) {
    store.tasks = mergeByIdIdempotent(store.tasks, incoming.tasks);
  }
  if (Array.isArray(incoming.leads)) {
    store.leads = mergeByIdIdempotent(store.leads, incoming.leads);
  }
  if (Array.isArray(incoming.tourQuotes)) {
    store.tourQuotes = mergeByIdIdempotent(store.tourQuotes || [], incoming.tourQuotes);
  }
  if (Array.isArray(incoming.websiteOrders)) {
    store.websiteOrders = mergeByIdIdempotent(store.websiteOrders, incoming.websiteOrders);
  }
  if (Array.isArray(incoming.reminders)) {
    store.reminders = mergeByIdIdempotent(store.reminders || [], incoming.reminders);
  }
  if (Array.isArray(incoming.shiftClosings)) {
    store.shiftClosings = mergeByIdIdempotent(store.shiftClosings, incoming.shiftClosings);
  }
  if (Array.isArray(incoming.notifications)) {
    store.notifications = mergeByIdIdempotent(store.notifications, incoming.notifications);
  }
  if (Array.isArray(incoming.staff)) {
    // Preserve staff RBAC credentials safely while merging new non-credential metadata
    const existingById = new Map(store.staff.map((s) => [s.id, s]));
    for (const m of incoming.staff) {
      if (m && typeof m.id === 'string' && !existingById.has(m.id)) {
        store.staff.push(m);
      }
    }
  }
  if (incoming.settings) {
    store.settings = {
      ...store.settings,
      ...incoming.settings,
      channels: {
        ...(store.settings.channels || createDefaultChannels()),
        ...(incoming.settings.channels || {}),
      },
    };
  }
  saveStore(store);
  return store;
}

export function loadStore(): PersistedStore {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (cachedStore) return cachedStore;
  const sourcePath = fs.existsSync(STORE_PATH)
    ? STORE_PATH
    : IS_SERVERLESS_ENV && fs.existsSync(SEED_STORE_PATH)
      ? SEED_STORE_PATH
      : '';

  if (sourcePath) {
    try {
      const raw = fs.readFileSync(sourcePath, 'utf8');
      cachedStore = JSON.parse(raw) as PersistedStore;
      let needsSave = sourcePath !== STORE_PATH;
      if (!Array.isArray(cachedStore.voiceRecordings)) {
        cachedStore.voiceRecordings = [];
        needsSave = true;
      }
      if (!Array.isArray(cachedStore.tasks)) {
        cachedStore.tasks = [];
      }
      if (!Array.isArray(cachedStore.leads)) {
        cachedStore.leads = [];
      }
      if (!Array.isArray(cachedStore.websiteOrders)) {
        cachedStore.websiteOrders = [];
      }
      if (!Array.isArray(cachedStore.tourQuotes)) {
        cachedStore.tourQuotes = [];
      }
      if (!Array.isArray(cachedStore.reminders)) {
        cachedStore.reminders = [];
      }
      if (!Array.isArray(cachedStore.shiftClosings)) {
        cachedStore.shiftClosings = [];
      }
      if (cachedStore.settings && cachedStore.settings.loyaltyCashbackPercent === undefined) {
        cachedStore.settings.loyaltyCashbackPercent = 3;
      }
      if (cachedStore.settings && cachedStore.settings.autoRecordCalls === undefined) {
        cachedStore.settings.autoRecordCalls = true;
      }
      if (cachedStore.settings) {
        const defaults = createDefaultChannels();
        cachedStore.settings.channels = {
          ...defaults,
          ...(cachedStore.settings.channels || {}),
        };
      }

      if (!cachedStore.adminAuthMigratedV2) {
        const superAdmin = cachedStore.staff.find((s) => s.role === 'super_admin');
        if (superAdmin) {
          superAdmin.username = 'admin';
          const { salt, hash } = hashPassword('farangiz');
          cachedStore.credentials = cachedStore.credentials.filter((c) => c.staffId !== superAdmin.id);
          cachedStore.credentials.push({
            staffId: superAdmin.id,
            salt,
            passwordHash: hash,
          });
          cachedStore.superAdminClaimed = true;
        }
        cachedStore.adminAuthMigratedV2 = true;
        needsSave = true;
      }

      if (!cachedStore.channelsMigratedV2 && cachedStore.settings?.channels) {
        const ch = cachedStore.settings.channels;
        if (!ch.telegramUsername || ch.telegramUsername === '@feya_beauty_uz') {
          ch.telegramUsername = '@feya_travel_1';
        }
        if (!ch.telegramChannelUrl) {
          ch.telegramChannelUrl = 'https://t.me/feya_travell';
        }
        if (!ch.clinicTelegramUrl) {
          ch.clinicTelegramUrl = 'https://t.me/+YH9pYqM3O0lmOTEy';
        }
        if (!ch.instagramUsername || ch.instagramUsername === '@feya.beauty.derma') {
          ch.instagramUsername = '@feyabeauty.dermauz';
        }
        if (!ch.travelInstagramUsername) {
          ch.travelInstagramUsername = '@feya.travel.uz';
        }
        if (!ch.phoneNumber || ch.phoneNumber === '+998901234567') {
          ch.phoneNumber = '+998934273734';
        }
        if (!ch.travelPhoneNumber) {
          ch.travelPhoneNumber = '+998995687886';
        }
        cachedStore.settings.clinicOpenHour = '08:00';
        cachedStore.settings.clinicCloseHour = '20:00';
        for (const t of cachedStore.communications || []) {
          if ((t.messages || []).some((m) => (m.text || '').includes('[Sayt:'))) {
            t.channel = 'website';
          }
        }
        cachedStore.channelsMigratedV1 = true;
        cachedStore.channelsMigratedV2 = true;
        needsSave = true;
      }

      if (!cachedStore.demoCustomersCleanedV1) {
        try {
          fs.mkdirSync(BACKUP_DIR, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          fs.writeFileSync(
            path.resolve(BACKUP_DIR, `crm-store-backup-auto-clean-${stamp}.json`),
            raw,
            'utf8',
          );
        } catch (bakErr) {
          console.warn('Could not write pre-clean backup:', bakErr);
        }
        cachedStore = removeDemoSeedCustomersFromState(cachedStore);
        cachedStore.demoCustomersCleanedV1 = true;
        cachedStore.voiceSeeded = true;
        needsSave = true;
      }

      if (!cachedStore.demoSamplesCleanedV2) {
        try {
          fs.mkdirSync(BACKUP_DIR, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          fs.writeFileSync(
            path.resolve(BACKUP_DIR, `crm-store-backup-pre-samples-clean-${stamp}.json`),
            JSON.stringify(cachedStore, null, 2),
            'utf8',
          );
        } catch (bakErr) {
          console.warn('Could not write pre-samples-clean backup:', bakErr);
        }
        cachedStore = removeAllDemoSamplesFromState(cachedStore);
        cachedStore.demoSamplesCleanedV2 = true;
        needsSave = true;
      }

      for (const p of cachedStore.products || []) {
        if (p.imageUrl && p.imageUrl.startsWith('/src/assets/images/')) {
          p.imageUrl = p.imageUrl.replace('/src/assets/images/', '/assets/images/');
          needsSave = true;
        }
      }

      if (needsSave) {
        saveStore(cachedStore);
      }
      return cachedStore;
    } catch (err) {
      console.error('Failed to parse store file, reinitializing:', err);
    }
  }
  cachedStore = createInitialSeed();
  saveStore(cachedStore);
  return cachedStore;
}

export function saveStore(store: PersistedStore): void {
  cachedStore = store;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.warn('Could not persist store to disk (running in memory):', err);
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

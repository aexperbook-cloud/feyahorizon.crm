import type { WebsiteWebhookPayload } from './crmRules.ts';
import { validateSafeExternalUrl } from './gdsEngine.ts';
import type { Expense, TicketStatus } from '../types/crm.ts';

export type ShipNativePortalKey = 'primary' | 'secondary';

export interface ShipNativePortalDescriptor {
  key: ShipNativePortalKey;
  appId: string;
  label: string;
  adminUrl: string;
  apiBaseUrl: string;
}

export const SHIPNATIVE_PORTALS: Record<ShipNativePortalKey, ShipNativePortalDescriptor> = {
  primary: {
    key: 'primary',
    appId: '01a1e518-b4ac-7c17-bfb2-b4a749ab5e9b',
    label: 'Feya Derma Admin',
    adminUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
    apiBaseUrl: 'https://api.shipnative.uz/api/v1/apps/01a1e518-b4ac-7c17-bfb2-b4a749ab5e9b',
  },
  secondary: {
    key: 'secondary',
    appId: '01a1ef2e-d675-74e7-ae60-82c016e09189',
    label: 'Kosmetika Admin',
    adminUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
    apiBaseUrl: 'https://api.shipnative.uz/api/v1/apps/01a1ef2e-d675-74e7-ae60-82c016e09189',
  },
};

export interface ShipNativeCashDebt {
  client_key?: string;
  client_name?: string;
  owes?: number;
  last_at?: string;
}

export interface ShipNativeCashEntry {
  id: string;
  kind: 'in' | 'out' | 'debt' | string;
  amount?: number;
  method?: string;
  category?: string;
  note?: string;
  client_key?: string;
  client_name?: string;
  record_id?: string;
  by?: string;
  at?: string;
}

export interface ShipNativeRecordItem {
  id: string;
  code?: string;
  data?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface ShipNativeRawPortalPayload {
  orders?: ShipNativeRecordItem[];
  requests?: ShipNativeRecordItem[];
  applications?: ShipNativeRecordItem[];
  treatments?: ShipNativeRecordItem[];
  tickets?: ShipNativeRecordItem[];
  cash?: {
    debts?: ShipNativeCashDebt[];
    entries?: ShipNativeCashEntry[];
  };
}

export interface NormalizedShipNativeExpense {
  externalId: string;
  module: Expense['module'];
  title: string;
  amount: number;
  date: string;
  sourceUrl: string;
  sourcePortal: ShipNativePortalKey;
  createdBy: string;
  createdAt: string;
}

export interface NormalizedShipNativeTicket {
  externalId: string;
  sourcePortal: ShipNativePortalKey;
  customerName: string;
  phone: string;
  origin: string;
  destination: string;
  departureDate: string;
  airline: string;
  flightNumber: string;
  ticketNumber: string;
  salePrice: number;
  supplierCost: number;
  commission: number;
  status: TicketStatus;
  notes?: string;
  createdAt: string;
}

export interface NormalizedShipNativePortalBatch {
  portalKey: ShipNativePortalKey;
  portalLabel: string;
  portalUrl: string;
  websitePayloads: WebsiteWebhookPayload[];
  activeDebtExternalIds: Map<string, { amount: number; dueDate?: string; notes?: string }>;
  expenses: NormalizedShipNativeExpense[];
  tickets: NormalizedShipNativeTicket[];
}

const UZBEK_MONTHS: Record<string, number> = {
  yanvar: 1,
  yanvarda: 1,
  fevral: 2,
  fevralda: 2,
  mart: 3,
  martda: 3,
  aprel: 4,
  aprelda: 4,
  may: 5,
  mayda: 5,
  iyun: 6,
  iyunda: 6,
  iyul: 7,
  iyulda: 7,
  avgust: 8,
  avgustda: 8,
  sentyabr: 9,
  sentabr: 9,
  sentyabrda: 9,
  sentabrda: 9,
  oktyabr: 10,
  oktabr: 10,
  oktyabrda: 10,
  oktabrda: 10,
  noyabr: 11,
  noyabrda: 11,
  dekabr: 12,
  dekabrda: 12,
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDaysIso(isoDate: string, days: number): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}/.test(isoDate) ? isoDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const ts = new Date(`${safeBase}T00:00:00Z`).getTime();
  if (Number.isNaN(ts)) return safeBase;
  return new Date(ts + days * 86400000).toISOString().slice(0, 10);
}

export function parseUzbekDebtDueDate(noteRaw: string | undefined, fallbackIso: string): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}/.test(fallbackIso)
    ? fallbackIso.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const baseYear = Number.parseInt(safeBase.slice(0, 4), 10) || new Date().getUTCFullYear();
  const baseMonth = Number.parseInt(safeBase.slice(5, 7), 10) || 12;
  const note = String(noteRaw || '').trim().toLowerCase();

  if (note) {
    const isoMatch = note.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }

    const dottedFull = note.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/);
    if (dottedFull) {
      const dd = Math.min(31, Math.max(1, Number.parseInt(dottedFull[1], 10)));
      const mm = Math.min(12, Math.max(1, Number.parseInt(dottedFull[2], 10)));
      return `${dottedFull[3]}-${pad2(mm)}-${pad2(dd)}`;
    }

    const uzMonthMatch = note.match(/\b(\d{1,2})(?:\s*[-]?\s*chi|\s+kuni|\s+)?\s+([a-z‘’']+)/);
    if (uzMonthMatch) {
      const dd = Number.parseInt(uzMonthMatch[1], 10);
      const monthWord = uzMonthMatch[2].replace(/[^a-z]/g, '');
      const mm = UZBEK_MONTHS[monthWord];
      if (mm && dd >= 1 && dd <= 31) {
        const year = baseMonth >= 11 && mm <= 2 ? baseYear + 1 : baseYear;
        return `${year}-${pad2(mm)}-${pad2(dd)}`;
      }
    }

    const dottedShort = note.match(/\b(\d{1,2})[./](\d{1,2})\b/);
    if (dottedShort) {
      const dd = Number.parseInt(dottedShort[1], 10);
      const mm = Number.parseInt(dottedShort[2], 10);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        const year = baseMonth >= 11 && mm <= 2 ? baseYear + 1 : baseYear;
        return `${year}-${pad2(mm)}-${pad2(dd)}`;
      }
    }
  }

  return addDaysIso(safeBase, 7);
}

function inferExpenseModule(categoryRaw: string): Expense['module'] {
  const cat = categoryRaw.toLowerCase();
  if (/bilet|avia|rey[sz]|tur|viza|mehmonxona/.test(cat)) return 'travel';
  if (/botek|mezo|lazer|klinik|piling|chist|shprits|muolaja/.test(cat)) return 'clinic';
  if (/djolis|krem|zardob|tovar|do['‘’]?kon|kosmetik|savdo/.test(cat)) return 'store';
  return 'general';
}

function slugKey(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'unknown';
}

function looksLikePhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

export function normalizeShipNativePortalData(
  portalKey: ShipNativePortalKey,
  portalUrl: string,
  raw: ShipNativeRawPortalPayload,
  options: { usdToUzsRate?: number; nowIso?: string } = {},
): NormalizedShipNativePortalBatch {
  const portalLabel = SHIPNATIVE_PORTALS[portalKey].label;
  const usdRate = options.usdToUzsRate ?? 12850;
  const fallbackNow = options.nowIso || new Date().toISOString();

  const treatmentNameById = new Map<string, string>();
  for (const t of raw.treatments || []) {
    const name = String(t.data?.name || '').trim();
    if (t.id && name) {
      treatmentNameById.set(t.id, name);
    }
  }

  const websitePayloads: WebsiteWebhookPayload[] = [];
  const activeDebtExternalIds = new Map<string, { amount: number; dueDate?: string; notes?: string }>();
  const expenses: NormalizedShipNativeExpense[] = [];
  const tickets: NormalizedShipNativeTicket[] = [];

  const entries = raw.cash?.entries || [];
  const debtEntriesByClient = new Map<string, ShipNativeCashEntry[]>();
  for (const e of entries) {
    if (e.kind !== 'debt') continue;
    const key = String(e.client_key || e.client_name || '').trim().toLowerCase();
    if (!key) continue;
    const list = debtEntriesByClient.get(key) || [];
    list.push(e);
    debtEntriesByClient.set(key, list);
  }

  // 1. Live debtor balances from cash.debts
  for (const d of raw.cash?.debts || []) {
    const owes = Math.max(0, Math.round(Number(d.owes) || 0));
    if (owes <= 0) continue;
    const rawKey = String(d.client_key || '').trim();
    const rawName = String(d.client_name || 'Nasiya mijoz').trim();
    const matchKey = (rawKey || rawName).toLowerCase();
    const relatedEntries = debtEntriesByClient.get(matchKey) || [];
    const notedEntry = relatedEntries.find((e) => e.note && e.note.trim().length > 0) || relatedEntries[0];
    const lastAt = String(d.last_at || notedEntry?.at || fallbackNow);
    const dueDate = parseUzbekDebtDueDate(notedEntry?.note, lastAt);
    const extId = `sn_debt_${portalKey}_${slugKey(rawKey || rawName)}`;
    const notesParts = [
      `${portalLabel} qarzdorligi`,
      notedEntry?.note ? `Izoh: ${notedEntry.note}` : undefined,
      !looksLikePhone(rawKey) && rawKey ? `Kod: ${rawKey}` : undefined,
    ].filter(Boolean);

    activeDebtExternalIds.set(extId, {
      amount: owes,
      dueDate,
      notes: notesParts.join(' · '),
    });

    websitePayloads.push({
      externalOrderId: extId,
      type: 'sale',
      customerName: rawName,
      phone: looksLikePhone(rawKey) ? rawKey : '',
      allowMissingPhone: true,
      productOrService: notedEntry?.note
        ? `Sayt nasiyasi (${notedEntry.note.slice(0, 60)})`
        : `${portalLabel} kassa qarzi`,
      amount: owes,
      paidAmount: 0,
      debtAmount: owes,
      paymentMethod: 'nasiya',
      dueDate,
      sourceUrl: portalUrl,
      notes: notesParts.join(' · '),
      createdAt: lastAt,
    });
  }

  // 2. Real storefront orders from records/orders
  for (const ord of raw.orders || []) {
    const data = ord.data || {};
    const rawStatus = String(data.status || '').trim().toLowerCase();
    const status: WebsiteWebhookPayload['status'] =
      rawStatus === 'done' || rawStatus === 'completed' || rawStatus === 'paid'
        ? 'completed'
        : rawStatus === 'cancelled' || rawStatus === 'canceled'
          ? 'cancelled'
          : rawStatus === 'processing'
            ? 'processing'
            : 'new';
    const total = Math.max(0, Math.round(Number(data.total || data.amount || 0) || 0));
    const notesParts = [
      ord.code ? `Buyurtma #${ord.code}` : undefined,
      data.address ? String(data.address) : undefined,
    ].filter(Boolean);

    websitePayloads.push({
      externalOrderId: `sn_ord_${portalKey}_${ord.id}`,
      type: total > 0 ? 'sale' : 'inquiry',
      customerName: String(data.client_name || 'Sayt xaridori').trim(),
      phone: String(data.phone || '').trim(),
      allowMissingPhone: true,
      productOrService: String(data.items || 'Onlayn buyurtma').replace(/\n+/g, ', ').trim(),
      amount: total,
      paidAmount: status === 'cancelled' ? 0 : total,
      debtAmount: 0,
      paymentMethod: 'online',
      status,
      sourceUrl: portalUrl,
      notes: notesParts.join(' · '),
      createdAt: String(ord.created_at || fallbackNow),
    });
  }

  // 3. Consultation / treatment applications & site requests
  const combinedInquiries: { kind: 'app' | 'req'; rec: ShipNativeRecordItem }[] = [
    ...(raw.applications || []).map((rec) => ({ kind: 'app' as const, rec })),
    ...(raw.requests || []).map((rec) => ({ kind: 'req' as const, rec })),
  ];
  for (const { kind, rec } of combinedInquiries) {
    const data = rec.data || {};
    const treatmentId = String(data.treatment || '').trim();
    const treatmentName =
      treatmentNameById.get(treatmentId) ||
      String(data.service || data.productOrService || data.subject || '').trim() ||
      'Klinika arizasi';
    const rawVisit = String(data.preferred_at || data.visit_date || data.kelish_sanasi || '').trim();
    const visitDate = /^\d{4}-\d{2}-\d{2}/.test(rawVisit) ? rawVisit.slice(0, 10) : undefined;
    const rawStatus = String(data.status || '').trim().toLowerCase();
    const status: WebsiteWebhookPayload['status'] =
      rawStatus === 'done' || rawStatus === 'completed'
        ? 'completed'
        : rawStatus === 'cancelled'
          ? 'cancelled'
          : 'new';

    websitePayloads.push({
      externalOrderId: `sn_${kind}_${portalKey}_${rec.id}`,
      type: 'inquiry',
      customerName: String(data.client_name || data.name || 'Sayt arizachi').trim(),
      phone: String(data.phone || '').trim(),
      allowMissingPhone: true,
      productOrService: treatmentName,
      amount: 0,
      visitDate,
      module: 'clinic',
      status,
      sourceUrl: portalUrl,
      notes: [
        String(data.message || data.note || '').trim() || undefined,
        visitDate ? `Kelish sanasi: ${visitDate}` : undefined,
      ]
        .filter(Boolean)
        .join(' · '),
      createdAt: String(rec.created_at || fallbackNow),
    });
  }

  // 4. Standalone cash IN entries (only entries without record_id so linked orders/tickets are never double-counted)
  for (const entry of entries) {
    if (entry.kind !== 'in' || entry.record_id) continue;
    const amount = Math.max(0, Math.round(Number(entry.amount) || 0));
    if (amount <= 0) continue;
    const method = String(entry.method || 'cash').toLowerCase() === 'card' ? 'card' : 'cash';
    const category = String(entry.category || 'Kassa kirimi').trim();
    const note = String(entry.note || '').trim();

    websitePayloads.push({
      externalOrderId: `sn_cashin_${portalKey}_${entry.id}`,
      type: 'sale',
      customerName: String(entry.client_name || note || category || 'Kassa kirimi').slice(0, 100),
      phone: looksLikePhone(String(entry.client_key || '')) ? String(entry.client_key) : '',
      allowMissingPhone: true,
      productOrService: category,
      amount,
      paidAmount: amount,
      debtAmount: 0,
      paymentMethod: method,
      status: 'completed',
      sourceUrl: portalUrl,
      notes: [note, entry.by ? `Mas’ul: ${entry.by}` : undefined].filter(Boolean).join(' · '),
      createdAt: String(entry.at || fallbackNow),
    });
  }

  // 5. Real expenses from cash.entries (kind === 'out')
  for (const entry of entries) {
    if (entry.kind !== 'out') continue;
    const amount = Math.max(0, Math.round(Number(entry.amount) || 0));
    if (amount <= 0) continue;
    const category = String(entry.category || 'Chiqim').trim();
    const note = String(entry.note || '').trim();
    const title = [category, note].filter(Boolean).join(' · ').slice(0, 180);
    const createdAt = String(entry.at || fallbackNow);

    expenses.push({
      externalId: `sn_exp_${portalKey}_${entry.id}`,
      module: inferExpenseModule(title),
      title: `${title} (${portalLabel})`,
      amount,
      date: createdAt.slice(0, 10),
      sourceUrl: portalUrl,
      sourcePortal: portalKey,
      createdBy: String(entry.by || portalLabel).slice(0, 80),
      createdAt,
    });
  }

  // 6. Real Avia Tickets from records/tickets
  for (const rec of raw.tickets || []) {
    const data = rec.data || {};
    const route = String(data.route || 'TAS-IST').trim();
    const routeParts = route.split(/[-–→]/).map((s) => s.trim()).filter(Boolean);
    const origin = routeParts[0] || 'TAS';
    const destination = routeParts[1] || route;
    const isUsd = String(data.currency || 'uzs').toLowerCase() === 'usd';
    const mult = isUsd ? usdRate : 1;
    const salePrice = Math.max(0, Math.round((Number(data.price) || 0) * mult));
    const supplierCost = Math.max(0, Math.round((Number(data.cost) || 0) * mult));
    const rawProfit = Number(data.profit);
    const hasExplicitProfit =
      data.profit !== undefined &&
      data.profit !== null &&
      String(data.profit).trim() !== '' &&
      Number.isFinite(rawProfit) &&
      rawProfit > 0;
    const commission = hasExplicitProfit
      ? Math.round(rawProfit * mult)
      : Math.max(0, salePrice - supplierCost);
    const rawHolat = String(data.holat || 'paid').toLowerCase();
    const status: TicketStatus =
      rawHolat === 'cancelled'
        ? 'cancelled'
        : rawHolat === 'refunded'
          ? 'refunded'
          : rawHolat === 'paid'
            ? 'issued'
            : 'booked';

    tickets.push({
      externalId: `sn_tkt_${portalKey}_${rec.id}`,
      sourcePortal: portalKey,
      customerName: String(data.client_name || 'Yo‘lovchi').trim(),
      phone: String(data.phone || '').trim(),
      origin,
      destination,
      departureDate: String(data.flight_at || rec.created_at || fallbackNow).slice(0, 10),
      airline: String(data.flight || 'Aviakompaniya').trim(),
      flightNumber: String(data.flight_number || '').trim(),
      ticketNumber: `SN-${rec.id.slice(0, 8).toUpperCase()}`,
      salePrice,
      supplierCost,
      commission,
      status,
      notes: `${portalLabel}${data.baggage ? ` · Bagaj: ${data.baggage}` : ''}`,
      createdAt: String(rec.created_at || fallbackNow),
    });
  }

  return {
    portalKey,
    portalLabel,
    portalUrl,
    websitePayloads,
    activeDebtExternalIds,
    expenses,
    tickets,
  };
}

export async function pullShipNativePortal(
  descriptor: ShipNativePortalDescriptor,
  login: string,
  password: string,
): Promise<NormalizedShipNativePortalBatch> {
  const loginUrl = `${descriptor.apiBaseUrl}/auth/login`;
  const urlCheck = validateSafeExternalUrl(loginUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    throw new Error(`${descriptor.label}: xavfsiz API manzili tasdiqlanmadi`);
  }

  const loginResp = await fetch(urlCheck.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ login, password }),
  });

  if (!loginResp.ok) {
    if (loginResp.status === 401 || loginResp.status === 403) {
      throw new Error(`${descriptor.label}: portal login yoki paroli noto‘g‘ri`);
    }
    throw new Error(`${descriptor.label}: avtorizatsiya xatosi (${loginResp.status})`);
  }

  const authJson = (await loginResp.json()) as { token?: string };
  if (!authJson?.token) {
    throw new Error(`${descriptor.label}: portal kirish tokeni olinmadi`);
  }

  const appHeaders = {
    Accept: 'application/json',
    'X-App-Token': authJson.token,
  };

  const fetchOptional = async <T>(suffix: string, fallback: T): Promise<T> => {
    const fullUrl = `${descriptor.apiBaseUrl}${suffix}`;
    const check = validateSafeExternalUrl(fullUrl);
    if (!check.valid || !check.url) return fallback;
    try {
      const r = await fetch(check.url, { headers: appHeaders });
      if (!r.ok) return fallback;
      return (await r.json()) as T;
    } catch {
      return fallback;
    }
  };

  const extractList = (payload: unknown): ShipNativeRecordItem[] => {
    if (Array.isArray(payload)) return payload as ShipNativeRecordItem[];
    if (payload && typeof payload === 'object') {
      const p = payload as Record<string, unknown>;
      for (const k of ['items', 'records', 'data']) {
        if (Array.isArray(p[k])) return p[k] as ShipNativeRecordItem[];
      }
    }
    return [];
  };

  const yr = new Date().getUTCFullYear();
  const [cashData, ordersRaw, requestsRaw, appsRaw, treatmentsRaw, ticketsRaw] = await Promise.all([
    fetchOptional<{ debts?: ShipNativeCashDebt[]; entries?: ShipNativeCashEntry[] }>(
      `/cash?from=${yr}-01-01&to=${yr}-12-31`,
      { debts: [], entries: [] },
    ),
    fetchOptional<unknown>('/records/orders', []),
    fetchOptional<unknown>('/records/requests', []),
    fetchOptional<unknown>('/records/applications', []),
    fetchOptional<unknown>('/records/treatments', []),
    fetchOptional<unknown>('/records/tickets', []),
  ]);

  return normalizeShipNativePortalData(descriptor.key, descriptor.adminUrl, {
    cash: cashData,
    orders: extractList(ordersRaw),
    requests: extractList(requestsRaw),
    applications: extractList(appsRaw),
    treatments: extractList(treatmentsRaw),
    tickets: extractList(ticketsRaw),
  });
}

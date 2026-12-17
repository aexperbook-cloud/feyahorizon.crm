import type {
  Appointment,
  AutoReminder,
  AviaTicket,
  BusinessModule,
  ClientPortalSummary,
  ClinicService,
  CommunicationThread,
  CrmDatabaseState,
  CrmLead,
  CrmTaskPriority,
  Customer,
  Expense,
  Permission,
  Product,
  StaffPayrollRow,
  StaffUser,
  StoreSale,
  TourQuote,
  UserRole,
  VoiceRecording,
  WebsiteOrder,
  WebsiteOrderType,
} from '../types/crm.ts';

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 9) {
    return `+998${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('998')) {
    return `+${digits}`;
  }
  if (cleaned.startsWith('+')) {
    return `+${digits}`;
  }
  return `+${digits}`;
}

export function isValidNormalizedPhone(phone: string): boolean {
  const normalized = normalizePhone(phone);
  return /^\+\d{9,15}$/.test(normalized);
}

export function findDuplicateCustomers(
  customers: Customer[],
  rawPhone: string,
  fullName?: string,
  excludeId?: string,
): Customer[] {
  const targetPhone = normalizePhone(rawPhone);
  const targetName = (fullName || '').trim().toLowerCase();

  return customers.filter((c) => {
    if (excludeId && c.id === excludeId) return false;
    const existingPhone = normalizePhone(c.phone);
    if (targetPhone && existingPhone === targetPhone) return true;

    if (targetName.length >= 4 && targetPhone.length >= 7) {
      const sameLast7 = existingPhone.slice(-7) === targetPhone.slice(-7);
      const nameOverlap =
        c.fullName.toLowerCase().includes(targetName) ||
        targetName.includes(c.fullName.toLowerCase());
      if (sameLast7 && nameOverlap) return true;
    }
    return false;
  });
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

export function hasAppointmentConflict(
  appointments: Appointment[],
  cosmetologistId: string,
  date: string,
  time: string,
  durationMinutes: number,
  excludeId?: string,
): Appointment | null {
  const startA = timeToMinutes(time);
  if (startA < 0) return null;
  const endA = startA + Math.max(5, durationMinutes);

  for (const appt of appointments) {
    if (excludeId && appt.id === excludeId) continue;
    if (appt.status === 'cancelled') continue;
    if (appt.cosmetologistId !== cosmetologistId || appt.date !== date) continue;
    const startB = timeToMinutes(appt.time);
    if (startB < 0) continue;
    const endB = startB + Math.max(5, appt.durationMinutes || 60);
    if (startA < endB && endA > startB) {
      return appt;
    }
  }
  return null;
}

export function computeTicketEconomics(
  salePrice: number,
  supplierCost: number,
  status: AviaTicket['status'],
): { commission: number; netProfit: number } {
  const safeSale = Math.max(0, Number(salePrice) || 0);
  const safeCost = Math.max(0, Number(supplierCost) || 0);
  if (status === 'cancelled' || status === 'refunded') {
    return { commission: 0, netProfit: 0 };
  }
  const commission = Math.max(0, safeSale - safeCost);
  return { commission, netProfit: commission };
}

export function computeSaleTotals(
  cart: { product: Product; qty: number }[],
  extraDiscount = 0,
): {
  valid: boolean;
  error?: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
} {
  if (cart.length === 0) {
    return {
      valid: false,
      error: 'Kamida bitta mahsulot tanlang',
      subtotal: 0,
      discountAmount: 0,
      totalAmount: 0,
    };
  }

  let subtotal = 0;
  let productDiscountTotal = 0;

  for (const entry of cart) {
    if (entry.qty <= 0 || !Number.isInteger(entry.qty)) {
      return {
        valid: false,
        error: `${entry.product.name}: miqdor butun musbat son bo‘lishi kerak`,
        subtotal: 0,
        discountAmount: 0,
        totalAmount: 0,
      };
    }
    if (entry.qty > entry.product.stockQty) {
      return {
        valid: false,
        error: `${entry.product.name}: omborda yetarli qoldiq yo‘q (${entry.product.stockQty} dona)`,
        subtotal: 0,
        discountAmount: 0,
        totalAmount: 0,
      };
    }
    const lineGross = entry.product.salePrice * entry.qty;
    const disc = Math.round((lineGross * Math.max(0, Math.min(100, entry.product.discountPercent || 0))) / 100);
    subtotal += lineGross;
    productDiscountTotal += disc;
  }

  const safeExtraDiscount = Math.max(0, Number(extraDiscount) || 0);
  const discountAmount = Math.min(subtotal, productDiscountTotal + safeExtraDiscount);
  const totalAmount = Math.max(0, subtotal - discountAmount);

  return {
    valid: true,
    subtotal,
    discountAmount,
    totalAmount,
  };
}

export interface FinanceSummary {
  clinicRevenue: number;
  clinicBilled: number;
  clinicDebt: number;
  aviaGrossSales: number;
  aviaCommission: number;
  aviaRefunded: number;
  storeRevenue: number;
  storeDebt: number;
  websiteDebt: number;
  totalDebt: number;
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
}

export function computeFinanceSummary(
  appointments: Appointment[],
  tickets: AviaTicket[],
  sales: StoreSale[],
  expenses: Expense[],
  datePrefix?: string,
  websiteOrders: WebsiteOrder[] = [],
): FinanceSummary {
  const matchDate = (isoOrDate: string) =>
    !datePrefix || isoOrDate.startsWith(datePrefix);

  let clinicRevenue = 0;
  let clinicBilled = 0;
  for (const a of appointments) {
    if (a.status === 'cancelled' || !matchDate(a.date)) continue;
    clinicRevenue += a.paidAmount;
    clinicBilled += a.totalAmount;
  }
  const clinicDebt = Math.max(0, clinicBilled - clinicRevenue);

  let aviaGrossSales = 0;
  let aviaCommission = 0;
  let aviaRefunded = 0;
  for (const t of tickets) {
    if (!matchDate(t.createdAt)) continue;
    if (t.status === 'refunded') {
      aviaRefunded += t.salePrice;
      continue;
    }
    if (t.status === 'cancelled') continue;
    aviaGrossSales += t.salePrice;
    aviaCommission += t.commission;
  }

  const linkedWebsiteBySaleId = new Map<string, WebsiteOrder>();
  for (const w of websiteOrders) {
    if (w.linkedSaleId) linkedWebsiteBySaleId.set(w.linkedSaleId, w);
  }

  let storeRevenue = 0;
  let storeDebt = 0;
  let websiteDebt = 0;
  const countedSaleIds = new Set<string>();
  for (const s of sales) {
    if (!matchDate(s.createdAt)) continue;
    countedSaleIds.add(s.id);
    const paid = s.paidAmount !== undefined ? Math.min(s.totalAmount, Math.max(0, s.paidAmount)) : s.totalAmount;
    const unpaid = Math.max(0, s.totalAmount - paid);
    storeRevenue += paid;
    if (linkedWebsiteBySaleId.has(s.id)) {
      websiteDebt += unpaid;
    } else {
      storeDebt += unpaid;
    }
  }

  // Include unlinked Website Orders that carry paidAmount / debtAmount (never double-counting linkedSaleId)
  for (const w of websiteOrders) {
    if (w.status === 'cancelled' || !matchDate(w.createdAt)) continue;
    if (w.linkedSaleId && countedSaleIds.has(w.linkedSaleId)) continue;
    if (w.amount <= 0) continue;
    const paid =
      w.paidAmount !== undefined
        ? Math.min(w.amount, Math.max(0, w.paidAmount))
        : w.paymentMethod === 'nasiya'
          ? 0
          : w.type === 'sale'
            ? w.amount
            : 0;
    const unpaid = Math.max(0, w.amount - paid);
    if (w.type === 'sale' || unpaid > 0) {
      storeRevenue += paid;
      websiteDebt += unpaid;
    }
  }

  let totalExpenses = 0;
  for (const e of expenses) {
    if (!matchDate(e.date)) continue;
    totalExpenses += e.amount;
  }

  // Real company operating revenue = Clinic collected + Avia commission + Store/Website collected
  const totalRevenue = clinicRevenue + aviaCommission + storeRevenue;
  const netProfit = totalRevenue - totalExpenses;

  return {
    clinicRevenue,
    clinicBilled,
    clinicDebt,
    aviaGrossSales,
    aviaCommission,
    aviaRefunded,
    storeRevenue,
    storeDebt,
    websiteDebt,
    totalDebt: clinicDebt + storeDebt + websiteDebt,
    totalRevenue,
    totalExpenses,
    netProfit,
  };
}

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: [
    'view_super_dashboard',
    'view_today_ops',
    'view_clinic',
    'manage_clinic',
    'view_travel',
    'manage_travel',
    'view_passport_pii',
    'view_store',
    'manage_store',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_comms',
    'manage_comms',
    'view_website',
    'manage_website',
    'view_voice_recordings',
    'view_all_voice_recordings',
    'record_voice_interaction',
    'view_finance',
    'manage_finance',
    'manage_staff',
    'manage_staff_credentials',
    'view_audit_logs',
    'manage_settings',
  ],
  rop: [
    'view_super_dashboard',
    'view_today_ops',
    'view_clinic',
    'manage_clinic',
    'view_travel',
    'manage_travel',
    'view_passport_pii',
    'view_store',
    'manage_store',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_comms',
    'manage_comms',
    'view_website',
    'manage_website',
    'view_voice_recordings',
    'view_all_voice_recordings',
    'record_voice_interaction',
    'view_finance',
  ],
  admin: [
    'view_super_dashboard',
    'view_today_ops',
    'view_clinic',
    'manage_clinic',
    'view_travel',
    'manage_travel',
    'view_passport_pii',
    'view_store',
    'manage_store',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_comms',
    'manage_comms',
    'view_website',
    'manage_website',
    'view_voice_recordings',
    'view_all_voice_recordings',
    'record_voice_interaction',
    'view_finance',
    'manage_finance',
    'view_audit_logs',
    'manage_settings',
  ],
  manager: [
    'view_super_dashboard',
    'view_today_ops',
    'view_clinic',
    'manage_clinic',
    'view_travel',
    'manage_travel',
    'view_passport_pii',
    'view_store',
    'manage_store',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_comms',
    'manage_comms',
    'view_website',
    'manage_website',
    'view_voice_recordings',
    'view_all_voice_recordings',
    'record_voice_interaction',
    'view_finance',
  ],
  operator: [
    'view_today_ops',
    'view_clinic',
    'manage_clinic',
    'view_travel',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_comms',
    'manage_comms',
    'view_website',
    'manage_website',
    'view_voice_recordings',
    'record_voice_interaction',
  ],
  cosmetologist: [
    'view_today_ops',
    'view_clinic',
    'manage_clinic',
    'view_customers',
    'view_tasks',
    'manage_tasks',
    'view_voice_recordings',
    'record_voice_interaction',
  ],
  avia_cashier: [
    'view_today_ops',
    'view_travel',
    'manage_travel',
    'view_passport_pii',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_voice_recordings',
    'record_voice_interaction',
  ],
  store_seller: [
    'view_today_ops',
    'view_store',
    'manage_store',
    'view_customers',
    'manage_customers',
    'view_tasks',
    'manage_tasks',
    'view_website',
    'manage_website',
    'view_voice_recordings',
    'record_voice_interaction',
  ],
  accountant: [
    'view_super_dashboard',
    'view_today_ops',
    'view_finance',
    'manage_finance',
    'view_clinic',
    'view_travel',
    'view_store',
    'view_tasks',
    'view_website',
    'view_audit_logs',
  ],
};

export function hasRolePermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function validateStaffCredentialsInput(
  usernameRaw: string,
  passwordRaw?: string,
  requirePassword = false,
): { valid: boolean; username: string; error?: string } {
  const username = usernameRaw.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    return {
      valid: false,
      username,
      error: 'Login kamida 3 ta belgi (lotin harf, raqam, ., _, -) bo‘lishi kerak',
    };
  }
  const pwd = passwordRaw ?? '';
  if ((requirePassword || pwd.length > 0) && pwd.length < 6) {
    return {
      valid: false,
      username,
      error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak',
    };
  }
  return { valid: true, username };
}

export function matchesStaffLoginIdentifier(
  staff: { username: string; email: string; role: UserRole; active: boolean },
  identifierRaw: string,
): boolean {
  if (!staff.active) return false;
  const clean = identifierRaw.trim().toLowerCase();
  if (!clean) return false;
  // All users, including Super Admin, must log in ONLY via their exact assigned username
  return staff.username.toLowerCase() === clean;
}

export function canStaffSignInWithGoogle(role: UserRole): boolean {
  return role === 'super_admin';
}

export function isValidGmailAddress(emailRaw: string): boolean {
  const email = emailRaw.trim().toLowerCase();
  return /^[a-z0-9._%+-]+@gmail\.com$/.test(email);
}

export function verifySuperAdminGmailAuth(
  superAdmin: { username: string; role: UserRole; active: boolean } | undefined,
  gmailEmail: string,
  emailVerified: boolean,
  loginInput: string,
  passwordMatches: boolean,
): { allowed: boolean; error?: string } {
  if (!superAdmin || !superAdmin.active || superAdmin.role !== 'super_admin') {
    return { allowed: false, error: 'Faol Super Admin profili topilmadi.' };
  }
  if (!emailVerified || !isValidGmailAddress(gmailEmail)) {
    return { allowed: false, error: 'Tasdiqlangan @gmail.com pochta manzili talab qilinadi.' };
  }
  const cleanLogin = loginInput.trim().toLowerCase();
  if (!cleanLogin || cleanLogin !== superAdmin.username.toLowerCase()) {
    return {
      allowed: false,
      error: 'Istalgan Gmail bilan faqat to‘g‘ri Super Admin logini va paroli orqali kirish mumkin.',
    };
  }
  if (!passwordMatches) {
    return {
      allowed: false,
      error: 'Super Admin paroli noto‘g‘ri. Gmail tasdiqlangan bo‘lsa ham, faqat aniq parol bilan kiriladi.',
    };
  }
  return { allowed: true };
}

export function filterVoiceRecordings<
  T extends {
    speakerType: 'client' | 'staff' | 'both';
    channel?: string;
    customerId?: string;
    staffId?: string;
    customerName?: string;
    staffName?: string;
    clientText?: string;
    staffText?: string;
  },
>(
  recordings: T[],
  filters: {
    speakerType?: 'all' | 'client' | 'staff' | 'both';
    channelGroup?: 'all' | 'voice' | 'telegram' | 'instagram';
    staffId?: string;
    customerId?: string;
    query?: string;
  },
): T[] {
  const q = (filters.query || '').trim().toLowerCase();
  return recordings.filter((r) => {
    if (filters.speakerType && filters.speakerType !== 'all' && r.speakerType !== filters.speakerType) {
      return false;
    }
    if (filters.channelGroup && filters.channelGroup !== 'all') {
      const ch = r.channel || '';
      if (filters.channelGroup === 'telegram' && !ch.startsWith('telegram')) return false;
      if (filters.channelGroup === 'instagram' && !ch.startsWith('instagram')) return false;
      if (
        filters.channelGroup === 'voice' &&
        !['mic_recording', 'audio_upload', 'phone_call', 'telegram_voice', 'instagram_voice'].includes(ch)
      ) {
        return false;
      }
    }
    if (filters.staffId && r.staffId !== filters.staffId) return false;
    if (filters.customerId && r.customerId !== filters.customerId) return false;
    if (q) {
      const hay = [r.customerName, r.staffName, r.clientText, r.staffText]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sanitizeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsvDocument(headers: string[], rows: (string | number)[][]): string {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function formatMoney(amount: number, currency: 'UZS' | 'USD' = 'UZS'): string {
  const safe = Math.round(Number(amount) || 0);
  if (currency === 'USD') {
    return `$${safe.toLocaleString('en-US')}`;
  }
  return `${safe.toLocaleString('ru-RU')} so‘m`;
}

export interface SafeJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  data: T;
  error?: string;
}

export function parseJsonBodySafe<T = Record<string, unknown>>(
  rawText: string,
  httpOk: boolean,
  status: number,
): SafeJsonResult<T> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: httpOk,
      data: {} as T,
      error: httpOk ? undefined : `Server xatoligi (${status})`,
    };
  }
  const looksLikeHtml = trimmed.startsWith('<');
  if (looksLikeHtml) {
    return {
      ok: false,
      data: {} as T,
      error: 'Server bilan ulanishda vaqtinchalik uzilish yuz berdi. Qayta urinib ko‘ring.',
    };
  }
  try {
    const parsed = JSON.parse(trimmed) as T & { error?: unknown };
    const apiError = typeof parsed?.error === 'string' ? parsed.error : undefined;
    return {
      ok: httpOk,
      data: parsed,
      error: httpOk ? undefined : apiError || `So‘rov bajarilmadi (${status})`,
    };
  } catch {
    return {
      ok: false,
      data: {} as T,
      error: 'Serverdan noto‘g‘ri formatdagi javob keldi. Qayta urinib ko‘ring.',
    };
  }
}

export async function readApiJson<T = Record<string, unknown>>(
  resp: Response,
): Promise<SafeJsonResult<T>> {
  try {
    const raw = await resp.text();
    return parseJsonBodySafe<T>(raw, resp.ok, resp.status);
  } catch {
    return {
      ok: false,
      data: {} as T,
      error: 'Server javobini o‘qib bo‘lmadi',
    };
  }
}

export type LoyaltyTier = 'Oddiy' | 'Kumush' | 'Oltin' | 'VIP';

export interface CustomerLoyaltyProfile {
  clinicSpent: number;
  aviaSpent: number;
  storeSpent: number;
  totalLtv: number;
  clinicDebt: number;
  tier: LoyaltyTier;
  bonusBalance: number;
  visitCount: number;
}

export function computeCustomerLoyalty(
  customer: Customer,
  appointments: Appointment[],
  tickets: AviaTicket[],
  sales: StoreSale[],
): CustomerLoyaltyProfile {
  let clinicSpent = 0;
  let clinicDebt = 0;
  let clinicVisits = 0;
  for (const a of appointments) {
    if (a.customerId !== customer.id || a.status === 'cancelled') continue;
    clinicSpent += a.paidAmount;
    clinicDebt += Math.max(0, a.totalAmount - a.paidAmount);
    clinicVisits += 1;
  }

  let aviaSpent = 0;
  let aviaTrips = 0;
  for (const t of tickets) {
    if (t.customerId !== customer.id || t.status === 'cancelled' || t.status === 'refunded') continue;
    aviaSpent += t.salePrice;
    aviaTrips += 1;
  }

  let storeSpent = 0;
  let storeOrders = 0;
  for (const s of sales) {
    if (s.customerId !== customer.id) continue;
    storeSpent += s.totalAmount;
    storeOrders += 1;
  }

  const totalLtv = clinicSpent + aviaSpent + storeSpent;
  let tier: LoyaltyTier = 'Oddiy';
  if (totalLtv >= 10_000_000) {
    tier = 'VIP';
  } else if (totalLtv >= 4_000_000) {
    tier = 'Oltin';
  } else if (totalLtv >= 1_000_000) {
    tier = 'Kumush';
  }

  return {
    clinicSpent,
    aviaSpent,
    storeSpent,
    totalLtv,
    clinicDebt,
    tier,
    bonusBalance: Math.max(0, Math.round(customer.bonusPoints ?? 0)),
    visitCount: clinicVisits + aviaTrips + storeOrders,
  };
}

export function computeBonusCashback(amountPaid: number, cashbackPercent = 2): number {
  const safeAmt = Math.max(0, Number(amountPaid) || 0);
  const safePct = Math.max(0, Math.min(20, Number(cashbackPercent) || 0));
  return Math.round((safeAmt * safePct) / 100);
}

export interface SmartCrmAlert {
  key: string;
  category: 'debt' | 'passport' | 'birthday' | 'stock';
  title: string;
  description: string;
  module: BusinessModule;
  customerId?: string;
  priority: CrmTaskPriority;
  dueDate: string;
  suggestedStaffId?: string;
}

export function detectSmartCrmAlerts(
  state: Pick<CrmDatabaseState, 'customers' | 'appointments' | 'products' | 'staff' | 'tasks'>,
  todayStr: string,
): SmartCrmAlert[] {
  const alerts: SmartCrmAlert[] = [];
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  const existingAlertKeys = new Set(
    (state.tasks || []).filter((t) => t.sourceAlertKey && t.status !== 'done').map((t) => t.sourceAlertKey),
  );
  const fallbackStaff = state.staff.find((s) => s.active)?.id;

  // 1. Clinic unpaid debts
  for (const a of state.appointments) {
    if (a.status === 'cancelled') continue;
    const debt = Math.max(0, a.totalAmount - a.paidAmount);
    if (debt <= 0) continue;
    const key = `debt:${a.id}`;
    if (existingAlertKeys.has(key)) continue;
    const cust = state.customers.find((c) => c.id === a.customerId);
    alerts.push({
      key,
      category: 'debt',
      title: `Qarzdorlikni yopish: ${cust?.fullName || 'Mijoz'}`,
      description: `${a.date} kungi klinika qabuli bo‘yicha ${formatMoney(debt)} qoldiq to‘lov mavjud.`,
      module: 'clinic',
      customerId: a.customerId,
      priority: 'high',
      dueDate: todayStr,
      suggestedStaffId: a.cosmetologistId || fallbackStaff,
    });
  }

  // 2. Passport expiring within 180 days (required by most airlines/visas)
  const aviaStaff = state.staff.find((s) => s.role === 'avia_cashier' && s.active)?.id || fallbackStaff;
  for (const c of state.customers) {
    if (c.passportExpiry) {
      const expMs = new Date(`${c.passportExpiry}T00:00:00Z`).getTime();
      const daysLeft = Math.round((expMs - todayMs) / 86400000);
      if (daysLeft <= 180) {
        const key = `passport:${c.id}`;
        if (!existingAlertKeys.has(key)) {
          alerts.push({
            key,
            category: 'passport',
            title: `Pasport muddati nazorati: ${c.fullName}`,
            description:
              daysLeft < 0
                ? `Pasport muddati ${Math.abs(daysLeft)} kun oldin tugagan (${c.passportExpiry}).`
                : `Pasport muddati tugashiga ${daysLeft} kun qoldi (${c.passportExpiry}) — avia safardan oldin ogohlantiring.`,
            module: 'travel',
            customerId: c.id,
            priority: daysLeft <= 30 ? 'high' : 'medium',
            dueDate: todayStr,
            suggestedStaffId: c.assignedStaffId || aviaStaff,
          });
        }
      }
    }

    // 3. Upcoming birthday within 14 days
    if (c.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(c.birthDate)) {
      const [, mm, dd] = c.birthDate.split('-');
      const year = todayStr.slice(0, 4);
      let bdayMs = new Date(`${year}-${mm}-${dd}T00:00:00Z`).getTime();
      let diffDays = Math.round((bdayMs - todayMs) / 86400000);
      if (diffDays < 0) {
        const nextYear = String(Number(year) + 1);
        bdayMs = new Date(`${nextYear}-${mm}-${dd}T00:00:00Z`).getTime();
        diffDays = Math.round((bdayMs - todayMs) / 86400000);
      }
      if (diffDays >= 0 && diffDays <= 14) {
        const key = `birthday:${c.id}:${year}`;
        if (!existingAlertKeys.has(key)) {
          alerts.push({
            key,
            category: 'birthday',
            title: `Tug‘ilgan kun tabrigi va bonus: ${c.fullName}`,
            description:
              diffDays === 0
                ? 'Bugun mijozning tug‘ilgan kuni! Tabrik va maxsus chegirma taklif qiling.'
                : `${diffDays} kundan so‘ng tug‘ilgan kuni (${mm}-${dd}). Shaxsiy taklif yuboring.`,
            module: 'all',
            customerId: c.id,
            priority: diffDays <= 2 ? 'high' : 'low',
            dueDate: new Date(bdayMs).toISOString().slice(0, 10),
            suggestedStaffId: c.assignedStaffId || fallbackStaff,
          });
        }
      }
    }
  }

  // 4. Low stock products
  const storeStaff = state.staff.find((s) => s.role === 'store_seller' && s.active)?.id || fallbackStaff;
  for (const p of state.products) {
    if (!p.active || p.stockQty > p.lowStockThreshold) continue;
    const key = `stock:${p.id}`;
    if (existingAlertKeys.has(key)) continue;
    alerts.push({
      key,
      category: 'stock',
      title: `Ombor zaxirasini to‘ldirish: ${p.name}`,
      description: `Omborda bor-yo‘g‘i ${p.stockQty} dona qoldi (minimal me’yor: ${p.lowStockThreshold}).`,
      module: 'store',
      priority: p.stockQty === 0 ? 'high' : 'medium',
      dueDate: todayStr,
      suggestedStaffId: storeStaff,
    });
  }

  return alerts;
}

export interface DailyRegisterExpectation {
  date: string;
  expectedCash: number;
  cardTotal: number;
  transferTotal: number;
  expensesCash: number;
}

export function computeDailyRegisterExpectation(
  appointments: Appointment[],
  sales: StoreSale[],
  expenses: Expense[],
  dateStr: string,
  websiteOrders: WebsiteOrder[] = [],
): DailyRegisterExpectation {
  let cashIn = 0;
  let cardTotal = 0;
  let transferTotal = 0;

  for (const a of appointments) {
    if (a.status === 'cancelled') continue;
    if (Array.isArray(a.payments) && a.payments.length > 0) {
      for (const p of a.payments) {
        if (!p.paidAt.startsWith(dateStr)) continue;
        if (p.method === 'cash') cashIn += p.amount;
        else if (p.method === 'card') cardTotal += p.amount;
        else if (p.method === 'transfer') transferTotal += p.amount;
      }
    } else if (a.date === dateStr && a.paidAmount > 0) {
      if (a.paymentMethod === 'cash') cashIn += a.paidAmount;
      else if (a.paymentMethod === 'card') cardTotal += a.paidAmount;
      else if (a.paymentMethod === 'transfer') transferTotal += a.paidAmount;
    }
  }

  const countedSaleIds = new Set<string>();
  for (const s of sales) {
    if (!s.createdAt.startsWith(dateStr)) continue;
    countedSaleIds.add(s.id);
    const paid = s.paidAmount !== undefined ? Math.min(s.totalAmount, Math.max(0, s.paidAmount)) : s.totalAmount;
    if (s.paymentMethod === 'cash') cashIn += paid;
    else if (s.paymentMethod === 'card') cardTotal += paid;
    else if (s.paymentMethod === 'transfer') transferTotal += paid;
  }

  for (const w of websiteOrders) {
    if (w.status === 'cancelled' || !w.createdAt.startsWith(dateStr)) continue;
    if (w.linkedSaleId && countedSaleIds.has(w.linkedSaleId)) continue;
    const paid =
      w.paidAmount !== undefined
        ? Math.min(w.amount, Math.max(0, w.paidAmount))
        : w.paymentMethod === 'nasiya'
          ? 0
          : w.type === 'sale'
            ? w.amount
            : 0;
    if (paid <= 0) continue;
    if (w.paymentMethod === 'cash') cashIn += paid;
    else if (w.paymentMethod === 'transfer') transferTotal += paid;
    else cardTotal += paid;
  }

  let expensesCash = 0;
  for (const e of expenses) {
    if (e.date === dateStr) {
      expensesCash += e.amount;
    }
  }

  return {
    date: dateStr,
    expectedCash: Math.max(0, cashIn - expensesCash),
    cardTotal,
    transferTotal,
    expensesCash,
  };
}

export function computeShiftClosingVariance(expectedCash: number, actualCash: number): number {
  return Math.round((Number(actualCash) || 0) - (Number(expectedCash) || 0));
}

export interface TelephonyWebhookPayload {
  callId?: string;
  externalCallId?: string;
  phone?: string;
  callerPhone?: string;
  direction?: string;
  durationSeconds?: number | string;
  outcome?: string;
  recordingUrl?: string;
  audioUrl?: string;
  staffId?: string;
  operatorUsername?: string;
  clientTranscript?: string;
  staffTranscript?: string;
  businessModule?: BusinessModule;
}

export type BuildTelephonyResult =
  | { status: 'invalid'; error: string }
  | { status: 'deduplicated' }
  | {
      status: 'created';
      thread: CommunicationThread;
      voiceRecording?: VoiceRecording;
      customerName: string;
    };

export function buildTelephonyCallRecords(
  payload: TelephonyWebhookPayload,
  context: {
    customers: Customer[];
    staff: StaffUser[];
    existingThreads: CommunicationThread[];
    existingRecordings: VoiceRecording[];
    autoRecordCalls: boolean;
    nowIso: string;
    generateId: (prefix: string) => string;
  },
): BuildTelephonyResult {
  const rawPhone = String(payload.phone || payload.callerPhone || '').trim();
  const normalizedPhone = normalizePhone(rawPhone);
  if (!normalizedPhone || !isValidNormalizedPhone(normalizedPhone)) {
    return { status: 'invalid', error: 'Telefon raqami noto‘g‘ri yoki ko‘rsatilmagan' };
  }

  const externalCallId = String(payload.callId || payload.externalCallId || '').trim().slice(0, 120) || undefined;
  if (
    externalCallId &&
    (context.existingThreads.some((t) => t.externalCallId === externalCallId) ||
      context.existingRecordings.some((r) => r.externalCallId === externalCallId))
  ) {
    return { status: 'deduplicated' };
  }

  const customer = context.customers.find((c) => normalizePhone(c.phone) === normalizedPhone);
  const operatorUsername = String(payload.operatorUsername || '').trim().toLowerCase();
  const staffMatch =
    (payload.staffId && context.staff.find((s) => s.id === String(payload.staffId))) ||
    (operatorUsername && context.staff.find((s) => s.username.toLowerCase() === operatorUsername)) ||
    context.staff.find((s) => s.role === 'operator' && s.active) ||
    context.staff.find((s) => s.active) ||
    context.staff[0];

  if (!staffMatch) {
    return { status: 'invalid', error: 'Tizimda birorta ham xodim topilmadi' };
  }

  const durationSeconds = Math.max(0, Math.round(Number(payload.durationSeconds) || 0));
  const direction: 'inbound' | 'outbound' = payload.direction === 'outbound' ? 'outbound' : 'inbound';
  const callOutcome = String(payload.outcome || 'Javob berildi').trim().slice(0, 100);
  const recordingUrl = String(payload.recordingUrl || payload.audioUrl || '').trim().slice(0, 500);
  const clientTranscript = payload.clientTranscript
    ? String(payload.clientTranscript).trim().slice(0, 2000)
    : undefined;
  const staffTranscript = payload.staffTranscript
    ? String(payload.staffTranscript).trim().slice(0, 2000)
    : undefined;
  const customerName = customer?.fullName || normalizedPhone;

  const threadId = context.generateId('thr');
  const directionLabel = direction === 'outbound' ? 'Chiquvchi qo‘ng‘iroq' : 'Kiruvchi qo‘ng‘iroq';
  const callSummaryText = `${directionLabel} (${durationSeconds}s) · ${callOutcome}`;

  const thread: CommunicationThread = {
    id: threadId,
    channel: 'phone',
    externalContact: normalizedPhone,
    externalCallId,
    customerId: customer?.id,
    assignedStaffId: staffMatch.id,
    direction,
    durationSeconds,
    callOutcome,
    status: callOutcome === 'Javob berilmadi' ? 'pending' : 'closed',
    messages: [
      {
        id: context.generateId('msg'),
        sender: direction === 'outbound' ? 'staff' : 'client',
        text: clientTranscript || staffTranscript || callSummaryText,
        audioUrl: recordingUrl || undefined,
        timestamp: context.nowIso,
      },
    ],
    updatedAt: context.nowIso,
  };

  let voiceRecording: VoiceRecording | undefined;
  if (context.autoRecordCalls || recordingUrl || clientTranscript || staffTranscript) {
    voiceRecording = {
      id: context.generateId('voc'),
      customerId: customer?.id,
      customerName,
      customerPhone: normalizedPhone,
      staffId: staffMatch.id,
      staffName: staffMatch.fullName,
      staffRole: staffMatch.role,
      businessModule: payload.businessModule || 'comms',
      channel: 'phone_call',
      speakerType: 'both',
      audioUrl: recordingUrl,
      durationSeconds,
      clientText: clientTranscript || (direction === 'inbound' ? callSummaryText : undefined),
      staffText: staffTranscript || `${staffMatch.fullName} — ${callSummaryText}`,
      threadId,
      externalCallId,
      createdAt: context.nowIso,
    };
  }

  return {
    status: 'created',
    thread,
    voiceRecording,
    customerName,
  };
}

export function normalizeHandle(raw: string): string {
  const original = raw.trim();
  if (!original) return '';

  // Preserve Telegram private group/channel invite links (e.g. https://t.me/+YH9pYqM3O0lmOTEy)
  const inviteMatch = original.match(/(?:https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/)?(\+[a-zA-Z0-9_-]{8,})/i);
  if (inviteMatch && !/^\+\d{7,}$/.test(inviteMatch[1])) {
    return `https://t.me/${inviteMatch[1]}`;
  }

  const cleaned = original
    .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|instagram\.com|instagr\.am)\//i, '')
    .replace(/\/.*$/, '')
    .replace(/\?.*$/, '')
    .replace(/^@+/, '')
    .trim();
  if (!cleaned) return '';
  return `@${cleaned}`;
}

export interface WebsiteWebhookPayload {
  externalOrderId?: string;
  orderId?: string;
  id?: string;
  type?: string;
  customerName?: string;
  fullName?: string;
  clientName?: string;
  name?: string;
  phone?: string;
  phoneNumber?: string;
  tel?: string;
  telegramUsername?: string;
  telegram?: string;
  tgUsername?: string;
  productOrService?: string;
  productName?: string;
  serviceName?: string;
  itemsSummary?: string;
  amount?: number | string;
  total?: number | string;
  paidAmount?: number | string;
  debtAmount?: number | string;
  unpaidAmount?: number | string;
  dueDate?: string;
  debtDueDate?: string;
  paymentDueDate?: string;
  visitDate?: string;
  appointmentDate?: string;
  nextVisitDate?: string;
  kelishSanasi?: string;
  paymentMethod?: string;
  notes?: string;
  message?: string;
  sourceUrl?: string;
  module?: 'clinic' | 'travel' | 'store';
  status?: WebsiteOrder['status'];
  createdAt?: string;
  allowMissingPhone?: boolean;
}

export type IngestWebsiteResult =
  | { status: 'invalid'; error: string }
  | { status: 'deduplicated' }
  | {
      status: 'created';
      order: WebsiteOrder;
      newCustomer?: Customer;
      newLead?: CrmLead;
      newSale?: StoreSale;
    };

export function ingestWebsiteOrderPayload(
  payload: WebsiteWebhookPayload,
  context: {
    customers: Customer[];
    products: Product[];
    staff: StaffUser[];
    existingOrders: WebsiteOrder[];
    defaultSiteUrl: string;
    cashbackPercent?: number;
    nowIso: string;
    generateId: (prefix: string) => string;
  },
): IngestWebsiteResult {
  const rawPhone = String(payload.phone || payload.phoneNumber || payload.tel || '').trim();
  const parsedPhone = normalizePhone(rawPhone);
  const hasValidPhone = Boolean(parsedPhone && isValidNormalizedPhone(parsedPhone));
  if (!hasValidPhone && !payload.allowMissingPhone) {
    return { status: 'invalid', error: 'Mijoz telefon raqami noto‘g‘ri yoki kiritilmagan' };
  }
  const phone = hasValidPhone ? parsedPhone : rawPhone || 'Ko‘rsatilmagan';

  const externalOrderId =
    String(payload.externalOrderId || payload.orderId || payload.id || '')
      .trim()
      .slice(0, 100) || undefined;
  if (externalOrderId && context.existingOrders.some((o) => o.externalOrderId === externalOrderId)) {
    return { status: 'deduplicated' };
  }

  const rawName = String(payload.customerName || payload.fullName || payload.clientName || payload.name || '').trim();
  const customerName = (rawName.length >= 1 ? rawName : 'Web-sayt mijoz').slice(0, 120);
  const rawTg = payload.telegramUsername || payload.telegram || payload.tgUsername;
  const telegramUsername = rawTg ? normalizeHandle(String(rawTg)) : undefined;
  const explicitDebt =
    payload.debtAmount !== undefined && payload.debtAmount !== ''
      ? Math.max(0, Math.round(Number(payload.debtAmount) || 0))
      : payload.unpaidAmount !== undefined && payload.unpaidAmount !== ''
        ? Math.max(0, Math.round(Number(payload.unpaidAmount) || 0))
        : undefined;
  const parsedAmount = Math.max(0, Math.round(Number(payload.amount ?? payload.total ?? 0) || 0));
  const amount = parsedAmount > 0 ? parsedAmount : explicitDebt || 0;
  const rawType = String(payload.type || '').trim().toLowerCase();
  const orderType: WebsiteOrderType =
    rawType === 'sale' || rawType === 'order' || rawType === 'debt' || (rawType !== 'inquiry' && amount > 0)
      ? 'sale'
      : 'inquiry';

  const productOrService =
    String(
      payload.productOrService ||
        payload.itemsSummary ||
        payload.productName ||
        payload.serviceName ||
        (orderType === 'sale' ? 'Onlayn do‘kon buyurtmasi' : 'Saytdan konsultatsiya arizasi'),
    )
      .trim()
      .slice(0, 240);

  const sourceUrl = String(payload.sourceUrl || context.defaultSiteUrl || 'https://feya-beautiy-derma-uz.shipnative.uz')
    .trim()
    .slice(0, 240);

  const existingCustomer = hasValidPhone
    ? context.customers.find((c) => normalizePhone(c.phone) === phone)
    : context.customers.find((c) => c.fullName.trim().toLowerCase() === customerName.toLowerCase());
  const defaultStaff =
    context.staff.find((s) => s.role === 'store_seller' && s.active) ||
    context.staff.find((s) => s.role === 'operator' && s.active) ||
    context.staff.find((s) => s.active) ||
    context.staff[0];

  let newCustomer: Customer | undefined;
  let customerId = existingCustomer?.id;
  if (!existingCustomer && (hasValidPhone || customerName !== 'Web-sayt mijoz')) {
    customerId = context.generateId('cust');
    newCustomer = {
      id: customerId,
      fullName: customerName,
      phone,
      telegramUsername: telegramUsername || undefined,
      source: 'Web-sayt',
      notes: `${sourceUrl} orqali kelgan (${productOrService})`,
      assignedStaffId: defaultStaff?.id,
      bonusPoints: 0,
      createdAt: context.nowIso,
      updatedAt: context.nowIso,
    };
  }

  const orderId = context.generateId('web');
  const rawPayment = String(payload.paymentMethod || '').toLowerCase();
  const paymentMethod: WebsiteOrder['paymentMethod'] =
    rawPayment === 'cash' ||
    rawPayment === 'card' ||
    rawPayment === 'transfer' ||
    rawPayment === 'online' ||
    rawPayment === 'nasiya'
      ? rawPayment
      : orderType === 'sale'
        ? explicitDebt && explicitDebt > 0
          ? 'nasiya'
          : 'online'
        : undefined;

  const hasExplicitPaid = payload.paidAmount !== undefined && payload.paidAmount !== '';
  const paidAmount =
    orderType === 'sale' && amount > 0
      ? hasExplicitPaid
        ? Math.max(0, Math.min(amount, Math.round(Number(payload.paidAmount) || 0)))
        : explicitDebt !== undefined
          ? Math.max(0, amount - Math.min(amount, explicitDebt))
          : paymentMethod === 'nasiya'
            ? 0
            : amount
      : 0;
  const debtAmount = orderType === 'sale' ? Math.max(0, amount - paidAmount) : 0;
  const fallbackDueDate = new Date(new Date(context.nowIso).getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const rawDueDate = payload.dueDate || payload.debtDueDate || payload.paymentDueDate;
  const dueDate =
    debtAmount > 0
      ? String(rawDueDate || fallbackDueDate).slice(0, 20)
      : rawDueDate
        ? String(rawDueDate).slice(0, 20)
        : undefined;

  const rawVisitDate = payload.visitDate || payload.appointmentDate || payload.nextVisitDate || payload.kelishSanasi;
  const visitDate = rawVisitDate ? String(rawVisitDate).trim().slice(0, 10) : undefined;
  const combinedNotes = [payload.notes, payload.message]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' · ');

  const recordTimestamp =
    payload.createdAt && /^\d{4}-\d{2}-\d{2}/.test(String(payload.createdAt))
      ? String(payload.createdAt)
      : context.nowIso;
  const orderStatus: WebsiteOrder['status'] =
    payload.status && ['new', 'processing', 'completed', 'cancelled'].includes(payload.status)
      ? payload.status
      : orderType === 'sale'
        ? debtAmount > 0
          ? 'processing'
          : 'completed'
        : 'new';

  let newSale: StoreSale | undefined;
  let newLead: CrmLead | undefined;

  if (orderType === 'sale' && amount > 0 && orderStatus !== 'cancelled') {
    const matchedProduct = context.products.find(
      (p) =>
        p.active &&
        (p.name.toLowerCase().includes(productOrService.toLowerCase()) ||
          productOrService.toLowerCase().includes(p.name.toLowerCase()) ||
          (p.sku && productOrService.toLowerCase().includes(p.sku.toLowerCase()))),
    );
    if (!customerId) {
      customerId = context.generateId('cust');
      newCustomer = {
        id: customerId,
        fullName: customerName,
        phone,
        telegramUsername: telegramUsername || undefined,
        source: 'Web-sayt',
        notes: `${sourceUrl} orqali kelgan (${productOrService})`,
        assignedStaffId: defaultStaff?.id,
        bonusPoints: 0,
        createdAt: context.nowIso,
        updatedAt: context.nowIso,
      };
    }
    const saleMethod: StoreSale['paymentMethod'] =
      paymentMethod === 'cash' ? 'cash' : paymentMethod === 'transfer' ? 'transfer' : 'card';
    const earnedBonus = computeBonusCashback(paidAmount, context.cashbackPercent ?? 2);
    newSale = {
      id: context.generateId('sale'),
      customerId,
      sellerId: defaultStaff?.id || 'st_super',
      items: [
        {
          productId: matchedProduct?.id || 'web_order_item',
          productName: productOrService,
          qty: 1,
          unitPrice: amount,
          discountPercent: 0,
          lineTotal: amount,
        },
      ],
      subtotal: amount,
      discountAmount: 0,
      bonusEarned: earnedBonus,
      totalAmount: amount,
      paidAmount,
      dueDate: debtAmount > 0 ? dueDate : undefined,
      notes: debtAmount > 0 ? `Web-sayt nasiya buyurtmasi (${orderId})` : undefined,
      paymentMethod: saleMethod,
      createdAt: recordTimestamp,
    };
  } else if (orderStatus !== 'cancelled') {
    newLead = {
      id: context.generateId('lead'),
      fullName: customerName,
      phone,
      telegramUsername: telegramUsername || undefined,
      source: 'Web-sayt',
      module: payload.module || 'store',
      stage: 'new',
      expectedValue: amount,
      assignedStaffId: defaultStaff?.id || 'st_super',
      notes: `${productOrService}${combinedNotes ? ` · ${combinedNotes}` : ''}${visitDate ? ` · Kelish: ${visitDate}` : ''}`.slice(0, 400),
      convertedCustomerId: existingCustomer?.id,
      createdAt: recordTimestamp,
      updatedAt: context.nowIso,
    };
  }

  const order: WebsiteOrder = {
    id: orderId,
    externalOrderId,
    type: orderType,
    customerName,
    phone,
    telegramUsername: telegramUsername || undefined,
    productOrService,
    amount,
    paidAmount,
    debtAmount,
    dueDate,
    visitDate,
    paymentMethod,
    payments:
      paidAmount > 0 && orderStatus !== 'cancelled'
        ? [
            {
              id: context.generateId('pay'),
              amount: paidAmount,
              method: paymentMethod === 'cash' ? 'cash' : paymentMethod === 'transfer' ? 'transfer' : 'card',
              paidAt: recordTimestamp,
              note: 'Web-sayt boshlang‘ich to‘lovi',
            },
          ]
        : [],
    status: orderStatus,
    sourceUrl,
    notes: combinedNotes ? combinedNotes.slice(0, 400) : undefined,
    customerId,
    linkedSaleId: newSale?.id,
    linkedLeadId: newLead?.id,
    createdAt: recordTimestamp,
    updatedAt: context.nowIso,
  };

  return {
    status: 'created',
    order,
    newCustomer,
    newLead,
    newSale,
  };
}

export interface UnifiedCheckoutResult {
  valid: boolean;
  error?: string;
  serviceTotal: number;
  storeSubtotal: number;
  storeDiscount: number;
  storeNetTotal: number;
  grossTotal: number;
  redeemedBonus: number;
  netPayable: number;
  servicePaidApplied: number;
  storePaidApplied: number;
  totalPaidApplied: number;
  remainingDebt: number;
  earnedCashback: number;
}

export function calculateUnifiedCheckout(input: {
  appointmentTotal: number;
  appointmentAlreadyPaid: number;
  cart: { product: Product; qty: number }[];
  extraStoreDiscount?: number;
  customerBonusBalance: number;
  redeemBonus?: number;
  paidNow: number;
  cashbackPercent?: number;
}): UnifiedCheckoutResult {
  const serviceRemaining = Math.max(0, Math.round(input.appointmentTotal) - Math.round(input.appointmentAlreadyPaid));
  let storeSubtotal = 0;
  let storeDiscount = 0;
  let storeNetTotal = 0;

  if (input.cart.length > 0) {
    const storeCalc = computeSaleTotals(input.cart, input.extraStoreDiscount || 0);
    if (!storeCalc.valid) {
      return {
        valid: false,
        error: storeCalc.error,
        serviceTotal: serviceRemaining,
        storeSubtotal: 0,
        storeDiscount: 0,
        storeNetTotal: 0,
        grossTotal: serviceRemaining,
        redeemedBonus: 0,
        netPayable: serviceRemaining,
        servicePaidApplied: 0,
        storePaidApplied: 0,
        totalPaidApplied: 0,
        remainingDebt: serviceRemaining,
        earnedCashback: 0,
      };
    }
    storeSubtotal = storeCalc.subtotal;
    storeDiscount = storeCalc.discountAmount;
    storeNetTotal = storeCalc.totalAmount;
  }

  const grossTotal = serviceRemaining + storeNetTotal;
  const maxBonus = Math.max(0, Math.round(input.customerBonusBalance || 0));
  const requestedBonus = Math.max(0, Math.round(input.redeemBonus || 0));
  const redeemedBonus = Math.min(requestedBonus, maxBonus, grossTotal);
  const netPayable = Math.max(0, grossTotal - redeemedBonus);

  const safePaidNow = Math.max(0, Math.round(input.paidNow || 0));
  const totalPaidApplied = Math.min(netPayable, safePaidNow);
  const remainingDebt = Math.max(0, netPayable - totalPaidApplied);

  // Allocate cashback-adjusted effective totals proportionally or service-first
  const serviceShareOfNet = grossTotal > 0 ? Math.max(0, serviceRemaining - Math.min(serviceRemaining, redeemedBonus)) : 0;
  const servicePaidApplied = Math.min(serviceShareOfNet, totalPaidApplied);
  const storePaidApplied = Math.max(0, totalPaidApplied - servicePaidApplied);
  const earnedCashback = computeBonusCashback(totalPaidApplied, input.cashbackPercent ?? 2);

  return {
    valid: true,
    serviceTotal: serviceRemaining,
    storeSubtotal,
    storeDiscount,
    storeNetTotal,
    grossTotal,
    redeemedBonus,
    netPayable,
    servicePaidApplied,
    storePaidApplied,
    totalPaidApplied,
    remainingDebt,
    earnedCashback,
  };
}

export function calculateStaffPayroll(
  staffList: StaffUser[],
  appointments: Appointment[],
  sales: StoreSale[],
  datePrefix?: string,
): StaffPayrollRow[] {
  const matchDate = (val: string) => !datePrefix || val.startsWith(datePrefix);

  return staffList
    .filter((s) => s.active)
    .map((s) => {
      const baseSalary = Math.max(0, Math.round(s.baseSalary ?? 0));
      const defaultRate =
        s.role === 'cosmetologist' ? 35 : s.role === 'store_seller' ? 10 : 0;
      const commissionRatePercent = Math.max(
        0,
        Math.min(100, s.commissionRatePercent ?? defaultRate),
      );

      let treatmentsCount = 0;
      let treatmentsVolume = 0;
      for (const a of appointments) {
        if (a.cosmetologistId !== s.id || a.status === 'cancelled' || !matchDate(a.date)) {
          continue;
        }
        if (a.status === 'completed' || a.paidAmount > 0) {
          treatmentsCount += 1;
          treatmentsVolume += a.paidAmount;
        }
      }

      let salesCount = 0;
      let salesVolume = 0;
      for (const sale of sales) {
        if (sale.sellerId !== s.id || !matchDate(sale.createdAt)) continue;
        const paid =
          sale.paidAmount !== undefined
            ? Math.min(sale.totalAmount, Math.max(0, sale.paidAmount))
            : sale.totalAmount;
        salesCount += 1;
        salesVolume += paid;
      }

      const basisVolume =
        s.role === 'cosmetologist'
          ? treatmentsVolume + salesVolume
          : s.role === 'store_seller'
            ? salesVolume + treatmentsVolume
            : treatmentsVolume + salesVolume;
      const commissionEarned = Math.round((basisVolume * commissionRatePercent) / 100);
      const totalPayout = baseSalary + commissionEarned;

      return {
        staffId: s.id,
        fullName: s.fullName,
        role: s.role,
        baseSalary,
        commissionRatePercent,
        treatmentsCount,
        treatmentsVolume,
        salesCount,
        salesVolume,
        commissionEarned,
        totalPayout,
      };
    });
}

function diffDaysIso(fromDateStr: string, toDateStr: string): number {
  const fromMs = new Date(`${fromDateStr.slice(0, 10)}T00:00:00Z`).getTime();
  const toMs = new Date(`${toDateStr.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86400000);
}

export interface UnifiedDebtEntry {
  id: string;
  entityId: string;
  websiteOrderId?: string;
  kind: 'clinic' | 'store' | 'website';
  customerId?: string;
  customerName: string;
  phone: string;
  telegramUsername?: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  debtAmount: number;
  dueDate: string;
  daysUntilDue: number;
  statusBadge: 'overdue' | 'due_today' | 'due_3d' | 'upcoming';
}

export function collectUnifiedDebts(
  state: {
    customers: Customer[];
    appointments: Appointment[];
    clinicServices?: ClinicService[];
    sales: StoreSale[];
    websiteOrders?: WebsiteOrder[];
  },
  todayStr: string,
): UnifiedDebtEntry[] {
  const debts: UnifiedDebtEntry[] = [];
  const websiteOrders = state.websiteOrders || [];
  const clinicServices = state.clinicServices || [];
  const linkedWebBySaleId = new Map<string, WebsiteOrder>();
  for (const w of websiteOrders) {
    if (w.linkedSaleId) linkedWebBySaleId.set(w.linkedSaleId, w);
  }
  const countedSaleIds = new Set<string>();

  const classifyBadge = (daysUntilDue: number): UnifiedDebtEntry['statusBadge'] => {
    if (daysUntilDue < 0) return 'overdue';
    if (daysUntilDue === 0) return 'due_today';
    if (daysUntilDue <= 3) return 'due_3d';
    return 'upcoming';
  };

  for (const a of state.appointments) {
    if (a.status === 'cancelled') continue;
    const debt = Math.max(0, a.totalAmount - a.paidAmount);
    if (debt <= 0) continue;
    const customer = state.customers.find((c) => c.id === a.customerId);
    const service = clinicServices.find((s) => s.id === a.serviceId);
    const dueDate = (a.dueDate || a.date).slice(0, 10);
    const daysUntilDue = diffDaysIso(todayStr, dueDate);
    debts.push({
      id: `debt_clinic_${a.id}`,
      entityId: a.id,
      kind: 'clinic',
      customerId: a.customerId,
      customerName: customer?.fullName || 'Mijoz',
      phone: customer?.phone || '',
      telegramUsername: customer?.telegramUsername,
      title: service?.name || 'Klinika muolajasi',
      totalAmount: a.totalAmount,
      paidAmount: a.paidAmount,
      debtAmount: debt,
      dueDate,
      daysUntilDue,
      statusBadge: classifyBadge(daysUntilDue),
    });
  }

  for (const s of state.sales) {
    countedSaleIds.add(s.id);
    const paid = s.paidAmount !== undefined ? Math.min(s.totalAmount, Math.max(0, s.paidAmount)) : s.totalAmount;
    const debt = Math.max(0, s.totalAmount - paid);
    if (debt <= 0) continue;
    const customer = state.customers.find((c) => c.id === s.customerId);
    const linkedWeb = linkedWebBySaleId.get(s.id);
    const dueDate = (s.dueDate || linkedWeb?.dueDate || s.createdAt.slice(0, 10)).slice(0, 10);
    const daysUntilDue = diffDaysIso(todayStr, dueDate);
    debts.push({
      id: `debt_sale_${s.id}`,
      entityId: s.id,
      websiteOrderId: linkedWeb?.id,
      kind: linkedWeb ? 'website' : 'store',
      customerId: s.customerId,
      customerName: customer?.fullName || linkedWeb?.customerName || 'Xaridor',
      phone: customer?.phone || linkedWeb?.phone || '',
      telegramUsername: customer?.telegramUsername || linkedWeb?.telegramUsername,
      title: linkedWeb
        ? `Web-sayt: ${linkedWeb.productOrService}`
        : s.items.map((i) => i.productName).join(', ') || 'Kosmetika nasiya',
      totalAmount: s.totalAmount,
      paidAmount: paid,
      debtAmount: debt,
      dueDate,
      daysUntilDue,
      statusBadge: classifyBadge(daysUntilDue),
    });
  }

  for (const w of websiteOrders) {
    if (w.status === 'cancelled') continue;
    if (w.linkedSaleId && countedSaleIds.has(w.linkedSaleId)) continue;
    if (w.amount <= 0) continue;
    const paid =
      w.paidAmount !== undefined
        ? Math.min(w.amount, Math.max(0, w.paidAmount))
        : w.paymentMethod === 'nasiya'
          ? 0
          : w.type === 'sale'
            ? w.amount
            : 0;
    const debt = Math.max(0, w.amount - paid);
    if (debt <= 0) continue;
    const customer = w.customerId ? state.customers.find((c) => c.id === w.customerId) : undefined;
    const dueDate = (w.dueDate || w.createdAt.slice(0, 10)).slice(0, 10);
    const daysUntilDue = diffDaysIso(todayStr, dueDate);
    debts.push({
      id: `debt_web_${w.id}`,
      entityId: w.id,
      websiteOrderId: w.id,
      kind: 'website',
      customerId: w.customerId,
      customerName: customer?.fullName || w.customerName,
      phone: customer?.phone || w.phone,
      telegramUsername: customer?.telegramUsername || w.telegramUsername,
      title: `Web-sayt: ${w.productOrService}`,
      totalAmount: w.amount,
      paidAmount: paid,
      debtAmount: debt,
      dueDate,
      daysUntilDue,
      statusBadge: classifyBadge(daysUntilDue),
    });
  }

  return debts.sort((a, b) => a.daysUntilDue - b.daysUntilDue || b.debtAmount - a.debtAmount);
}

export function generateAutoReminders(
  state: {
    customers: Customer[];
    appointments: Appointment[];
    clinicServices: ClinicService[];
    sales: StoreSale[];
    websiteOrders?: WebsiteOrder[];
    existingReminders: AutoReminder[];
  },
  todayStr: string,
  nowIso: string,
  generateId: (prefix: string) => string,
): AutoReminder[] {
  const existingKeys = new Set(state.existingReminders.map((r) => r.sourceKey));
  const tomorrowMs = new Date(`${todayStr}T00:00:00Z`).getTime() + 86400000;
  const tomorrowStr = new Date(tomorrowMs).toISOString().slice(0, 10);
  const created: AutoReminder[] = [];

  // 1. 1-day-ahead appointment reminders
  for (const appt of state.appointments) {
    if (appt.status === 'cancelled' || appt.status === 'completed') continue;
    if (appt.date !== tomorrowStr) continue;
    const key = `appt_1d:${appt.id}:${appt.date}`;
    if (existingKeys.has(key)) continue;
    const customer = state.customers.find((c) => c.id === appt.customerId);
    if (!customer) continue;
    const service = state.clinicServices.find((s) => s.id === appt.serviceId);
    created.push({
      id: generateId('rem'),
      sourceKey: key,
      customerId: customer.id,
      customerName: customer.fullName,
      phone: customer.phone,
      telegramUsername: customer.telegramUsername,
      channel: customer.telegramUsername || customer.source.toLowerCase().includes('telegram') ? 'Telegram' : 'SMS',
      triggerType: 'appointment_1d',
      dueDate: appt.date,
      message: `Hurmatli ${customer.fullName}, ertaga (${appt.date}) soat ${appt.time} da "${service?.name || 'Muolaja'}" qabulingiz belgilangan. Sizni kutamiz!`,
      status: 'pending',
      createdAt: nowIso,
    });
    existingKeys.add(key);
  }

  // 2. Clinic return visit reminders — 3 days before nextVisitDate -> delivered to Telegram @username
  for (const appt of state.appointments) {
    if (appt.status === 'cancelled' || !appt.nextVisitDate) continue;
    const revisitDate = appt.nextVisitDate.slice(0, 10);
    const daysLeft = diffDaysIso(todayStr, revisitDate);
    if (daysLeft < 1 || daysLeft > 3) continue;
    const key = `clinic_revisit_3d:${appt.id}:${revisitDate}`;
    if (existingKeys.has(key)) continue;
    const customer = state.customers.find((c) => c.id === appt.customerId);
    if (!customer) continue;
    const service = state.clinicServices.find((s) => s.id === appt.serviceId);
    const tgLabel = customer.telegramUsername ? ` (${customer.telegramUsername})` : '';
    created.push({
      id: generateId('rem'),
      sourceKey: key,
      customerId: customer.id,
      customerName: customer.fullName,
      phone: customer.phone,
      telegramUsername: customer.telegramUsername,
      channel: 'Telegram',
      triggerType: 'clinic_revisit_3d',
      dueDate: revisitDate,
      message: `Assalomu alaykum, ${customer.fullName}${tgLabel}! "${service?.name || 'Kosmetologiya'}" bo‘yicha navbatdagi qayta kelish sanangizga ${daysLeft} kun qoldi (${revisitDate}).${appt.nextVisitNote ? ` Izoh: ${appt.nextVisitNote}.` : ''}`,
      status: 'pending',
      createdAt: nowIso,
    });
    existingKeys.add(key);
  }

  // 2b. Website booking/revisit reminders (3 days before visitDate -> delivered to Telegram @username)
  for (const w of state.websiteOrders || []) {
    if (w.status === 'cancelled' || !w.visitDate) continue;
    const revisitDate = w.visitDate.slice(0, 10);
    const daysLeft = diffDaysIso(todayStr, revisitDate);
    if (daysLeft < 1 || daysLeft > 3) continue;
    const key = `website_visit_3d:${w.id}:${revisitDate}`;
    if (existingKeys.has(key)) continue;
    const customer = w.customerId ? state.customers.find((c) => c.id === w.customerId) : undefined;
    const tgUser = customer?.telegramUsername || w.telegramUsername;
    const tgLabel = tgUser ? ` (${tgUser})` : '';
    created.push({
      id: generateId('rem'),
      sourceKey: key,
      customerId: w.customerId || w.id,
      customerName: customer?.fullName || w.customerName,
      phone: customer?.phone || w.phone,
      telegramUsername: tgUser,
      channel: 'Telegram',
      triggerType: 'clinic_revisit_3d',
      dueDate: revisitDate,
      message: `Assalomu alaykum, ${customer?.fullName || w.customerName}${tgLabel}! Sayt orqali belgilangan "${w.productOrService}" kelish sanangizga ${daysLeft} kun qoldi (${revisitDate}).`,
      status: 'pending',
      createdAt: nowIso,
    });
    existingKeys.add(key);
  }

  // 3. Debt reminders across Clinic, Store POS & Website:
  //    - 3 days before dueDate (daysUntilDue in [1..3])
  //    - On dueDate (daysUntilDue === 0)
  //    - Overdue (daysUntilDue < 0) -> triggers EVERY DAY (key includes todayStr) until paid
  const allDebts = collectUnifiedDebts(
    {
      customers: state.customers,
      appointments: state.appointments,
      clinicServices: state.clinicServices,
      sales: state.sales,
      websiteOrders: state.websiteOrders,
    },
    todayStr,
  );

  for (const d of allDebts) {
    if (d.daysUntilDue > 3) continue;
    const tgTarget = d.telegramUsername ? ` (${d.telegramUsername})` : '';

    if (d.daysUntilDue >= 1 && d.daysUntilDue <= 3) {
      const key = `debt_3d:${d.kind}:${d.entityId}:${d.dueDate}`;
      if (existingKeys.has(key)) continue;
      created.push({
        id: generateId('rem'),
        sourceKey: key,
        customerId: d.customerId || d.entityId,
        customerName: d.customerName,
        phone: d.phone,
        telegramUsername: d.telegramUsername,
        channel: 'Telegram',
        triggerType: 'debt_3d',
        dueDate: d.dueDate,
        message: `Hurmatli ${d.customerName}${tgTarget}, "${d.title}" bo‘yicha ${formatMoney(d.debtAmount, 'UZS')} qarz to‘lov muddatiga ${d.daysUntilDue} kun qoldi (muddat: ${d.dueDate}).`,
        status: 'pending',
        createdAt: nowIso,
      });
      existingKeys.add(key);
    } else if (d.daysUntilDue === 0) {
      const key = `debt_due:${d.kind}:${d.entityId}:${d.dueDate}`;
      // Backward compatibility check for seeded/test keys
      const legacyApptKey = d.kind === 'clinic' ? `debt_appt:${d.entityId}:${d.dueDate}` : '';
      if (existingKeys.has(key) || (legacyApptKey && existingKeys.has(legacyApptKey))) continue;
      created.push({
        id: generateId('rem'),
        sourceKey: key,
        customerId: d.customerId || d.entityId,
        customerName: d.customerName,
        phone: d.phone,
        telegramUsername: d.telegramUsername,
        channel: 'Telegram',
        triggerType: 'debt_due',
        dueDate: d.dueDate,
        message: `Hurmatli ${d.customerName}${tgTarget}, "${d.title}" bo‘yicha ${formatMoney(d.debtAmount, 'UZS')} to‘lov muddati bugun (${d.dueDate}) yetib keldi.`,
        status: 'pending',
        createdAt: nowIso,
      });
      existingKeys.add(key);
    } else {
      // Overdue: every day reminder keyed by todayStr
      const overdueDays = Math.abs(d.daysUntilDue);
      const key = `debt_overdue:${d.kind}:${d.entityId}:${todayStr}`;
      if (existingKeys.has(key)) continue;
      created.push({
        id: generateId('rem'),
        sourceKey: key,
        customerId: d.customerId || d.entityId,
        customerName: d.customerName,
        phone: d.phone,
        telegramUsername: d.telegramUsername,
        channel: 'Telegram',
        triggerType: 'debt_overdue_daily',
        dueDate: d.dueDate,
        message: `Hurmatli ${d.customerName}${tgTarget}, "${d.title}" bo‘yicha ${formatMoney(d.debtAmount, 'UZS')} qarzdorlik to‘lov muddatidan ${overdueDays} kun o‘tib ketdi (muddat: ${d.dueDate}). Iltimos, bugun to‘lovni amalga oshiring.`,
        status: 'pending',
        createdAt: nowIso,
      });
      existingKeys.add(key);
    }
  }

  // 4. Post-treatment 3-day care follow-up reminders
  const threeDaysAgoStr = new Date(new Date(`${todayStr}T00:00:00Z`).getTime() - 3 * 86400000)
    .toISOString()
    .slice(0, 10);
  for (const appt of state.appointments) {
    if (appt.status !== 'completed' || appt.date !== threeDaysAgoStr) continue;
    const key = `post_care_3d:${appt.id}:${appt.date}`;
    if (existingKeys.has(key)) continue;
    const customer = state.customers.find((c) => c.id === appt.customerId);
    if (!customer) continue;
    const service = state.clinicServices.find((s) => s.id === appt.serviceId);
    created.push({
      id: generateId('rem'),
      sourceKey: key,
      customerId: customer.id,
      customerName: customer.fullName,
      phone: customer.phone,
      telegramUsername: customer.telegramUsername,
      channel: customer.telegramUsername || customer.source.toLowerCase().includes('telegram') ? 'Telegram' : 'SMS',
      triggerType: 'post_care_3d',
      dueDate: todayStr,
      message: `Hurmatli ${customer.fullName}, "${service?.name || 'Muolaja'}" dan 3 kun o‘tdi — teringiz holati va uy parvarishi bo‘yicha fikringiz bilan o‘rtoqlashing.`,
      status: 'pending',
      createdAt: nowIso,
    });
    existingKeys.add(key);
  }

  return created;
}

export interface ParsedAudioUpload {
  valid: boolean;
  ext: string;
  base64: string;
  mimeType: string;
  error?: string;
}

export function parseAudioUploadDataUrl(dataUrl: string): ParsedAudioUpload {
  const trimmed = String(dataUrl || '').trim();
  const match = trimmed.match(
    /^data:(audio|video)\/(webm|ogg|mpeg|mp3|wav|x-wav|mp4|x-m4a|m4a|aac|flac)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i,
  );
  if (!match) {
    return {
      valid: false,
      ext: '',
      base64: '',
      mimeType: '',
      error: 'Audio fayl formati qo‘llab-quvvatlanmaydi (webm, ogg, mp3, wav, m4a, aac)',
    };
  }
  const rawSub = match[2].toLowerCase();
  const ext =
    rawSub === 'mpeg' || rawSub === 'mp3'
      ? 'mp3'
      : rawSub === 'x-m4a' || rawSub === 'm4a' || rawSub === 'mp4'
        ? 'm4a'
        : rawSub === 'x-wav' || rawSub === 'wav'
          ? 'wav'
          : rawSub;
  const cleanBase64 = match[3].replace(/\s+/g, '');
  if (cleanBase64.length < 16) {
    return {
      valid: false,
      ext: '',
      base64: '',
      mimeType: '',
      error: 'Yozilgan audio fayl bo‘sh',
    };
  }
  const mimeMap: Record<string, string> = {
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };
  return {
    valid: true,
    ext,
    base64: cleanBase64,
    mimeType: mimeMap[ext] || 'audio/webm',
  };
}

export type RfmSegment = 'VIP Faol' | 'Sodiq' | 'Yangi' | 'Qaytarish kerak' | 'Yo‘qotish xavfi';

export interface CustomerRfmProfile {
  customerId: string;
  daysSinceLastVisit: number | null;
  lastActivityDate: string | null;
  visitCount: number;
  totalLtv: number;
  recencyScore: number;
  frequencyScore: number;
  monetaryScore: number;
  segment: RfmSegment;
  churnRisk: 'low' | 'medium' | 'high';
  recommendedOfferUz: string;
}

export function computeCustomerRfmProfiles(
  customers: Customer[],
  appointments: Appointment[],
  tickets: AviaTicket[],
  sales: StoreSale[],
  todayStr: string,
): CustomerRfmProfile[] {
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();

  return customers.map((customer) => {
    const loyalty = computeCustomerLoyalty(customer, appointments, tickets, sales);
    let lastDate: string | null = null;
    const considerDate = (d?: string) => {
      if (!d) return;
      const day = d.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && (!lastDate || day > lastDate)) {
        lastDate = day;
      }
    };

    for (const a of appointments) {
      if (a.customerId === customer.id && a.status !== 'cancelled') considerDate(a.date);
    }
    for (const t of tickets) {
      if (t.customerId === customer.id && t.status !== 'cancelled' && t.status !== 'refunded') {
        considerDate(t.createdAt);
      }
    }
    for (const s of sales) {
      if (s.customerId === customer.id) considerDate(s.createdAt);
    }

    if (!lastDate || loyalty.visitCount === 0) {
      return {
        customerId: customer.id,
        daysSinceLastVisit: null,
        lastActivityDate: null,
        visitCount: 0,
        totalLtv: 0,
        recencyScore: 3,
        frequencyScore: 1,
        monetaryScore: 1,
        segment: 'Yangi',
        churnRisk: 'low',
        recommendedOfferUz: 'Birinchi diagnostika va bepul teri tahliliga taklif yuborish',
      };
    }

    const lastMs = new Date(`${lastDate}T00:00:00Z`).getTime();
    const days = Math.max(0, Math.round((todayMs - lastMs) / 86400000));
    const recencyScore = days <= 7 ? 5 : days <= 14 ? 4 : days <= 30 ? 3 : days <= 60 ? 2 : 1;
    const frequencyScore =
      loyalty.visitCount >= 5 ? 5 : loyalty.visitCount >= 3 ? 4 : loyalty.visitCount >= 2 ? 3 : 2;
    const monetaryScore =
      loyalty.totalLtv >= 10_000_000
        ? 5
        : loyalty.totalLtv >= 4_000_000
          ? 4
          : loyalty.totalLtv >= 1_500_000
            ? 3
            : loyalty.totalLtv >= 500_000
              ? 2
              : 1;

    let segment: RfmSegment = 'Sodiq';
    let churnRisk: 'low' | 'medium' | 'high' = 'low';
    let recommendedOfferUz = 'Mavsumiy uy parvarishi va SPF yangilash tavsiyasi';

    if (days > 45) {
      segment = 'Yo‘qotish xavfi';
      churnRisk = 'high';
      recommendedOfferUz = 'VIP qaytarish taklifi: 15% chegirma yoki bepul dermatolog ko‘rigi';
    } else if (days > 25) {
      segment = 'Qaytarish kerak';
      churnRisk = 'medium';
      recommendedOfferUz = `Qayta tashrif va ${formatMoney(loyalty.bonusBalance, 'UZS')} keshbekdan foydalanish eslatmasi`;
    } else if (recencyScore >= 4 && (frequencyScore >= 4 || monetaryScore >= 4)) {
      segment = 'VIP Faol';
      churnRisk = 'low';
      recommendedOfferUz = 'Yangi premium muolaja va yopiq chegirma klubi taklifi';
    }

    return {
      customerId: customer.id,
      daysSinceLastVisit: days,
      lastActivityDate: lastDate,
      visitCount: loyalty.visitCount,
      totalLtv: loyalty.totalLtv,
      recencyScore,
      frequencyScore,
      monetaryScore,
      segment,
      churnRisk,
      recommendedOfferUz,
    };
  });
}

export interface MonthRevenueForecast {
  monthPrefix: string;
  daysElapsed: number;
  daysInMonth: number;
  collectedMtd: number;
  scheduledPipeline: number;
  nasiyaPending: number;
  dailyRunRate: number;
  projectedTotal: number;
  expensesMtd: number;
}

export function computeMonthRevenueForecast(
  appointments: Appointment[],
  tickets: AviaTicket[],
  sales: StoreSale[],
  expenses: Expense[],
  todayStr: string,
  websiteOrders: WebsiteOrder[] = [],
): MonthRevenueForecast {
  const monthPrefix = todayStr.slice(0, 7);
  const year = Number.parseInt(todayStr.slice(0, 4), 10) || 2026;
  const month = Number.parseInt(todayStr.slice(5, 7), 10) || 12;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysElapsed = Math.max(1, Math.min(daysInMonth, Number.parseInt(todayStr.slice(8, 10), 10) || 1));

  const mtd = computeFinanceSummary(appointments, tickets, sales, expenses, monthPrefix, websiteOrders);
  let scheduledPipeline = 0;
  for (const a of appointments) {
    if (
      a.status === 'cancelled' ||
      a.status === 'completed' ||
      !a.date.startsWith(monthPrefix) ||
      a.date < todayStr
    ) {
      continue;
    }
    scheduledPipeline += Math.max(0, a.totalAmount - a.paidAmount);
  }

  const nasiyaPending = Math.max(0, mtd.totalDebt - scheduledPipeline);
  const dailyRunRate = Math.round(mtd.totalRevenue / daysElapsed);
  const projectedByPace = mtd.totalRevenue + dailyRunRate * Math.max(0, daysInMonth - daysElapsed);
  const projectedTotal = Math.max(mtd.totalRevenue + scheduledPipeline, projectedByPace);

  return {
    monthPrefix,
    daysElapsed,
    daysInMonth,
    collectedMtd: mtd.totalRevenue,
    scheduledPipeline,
    nasiyaPending,
    dailyRunRate,
    projectedTotal,
    expensesMtd: mtd.totalExpenses,
  };
}

export function detectMessageLanguage(text: string): 'uz' | 'ru' {
  const cyrillicMatches = text.match(/[а-яА-ЯёЁ]/g) || [];
  const latinMatches = text.match(/[a-zA-Z]/g) || [];
  if (cyrillicMatches.length > latinMatches.length) {
    return 'ru';
  }
  return 'uz';
}

export function buildClientPortalSummary(
  customer: Customer,
  appointments: Appointment[],
  clinicServices: ClinicService[],
  staff: StaffUser[],
  sales: StoreSale[],
  websiteOrders: WebsiteOrder[] = [],
): ClientPortalSummary {
  const loyalty = computeCustomerLoyalty(customer, appointments, [], sales);

  let storeAndWebDebt = 0;
  let earliestDueDate: string | undefined;

  const treatmentHistory = appointments
    .filter((a) => a.customerId === customer.id && a.status !== 'cancelled')
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    .map((a) => {
      const srv = clinicServices.find((s) => s.id === a.serviceId);
      const doc = staff.find((s) => s.id === a.cosmetologistId);
      const debt = Math.max(0, a.totalAmount - a.paidAmount);
      if (debt > 0 && a.dueDate && (!earliestDueDate || a.dueDate < earliestDueDate)) {
        earliestDueDate = a.dueDate;
      }
      return {
        id: a.id,
        serviceName: srv?.name || 'Kosmetologiya muolajasi',
        cosmetologistName: doc?.fullName || 'Mutaxassis',
        date: a.date,
        time: a.time,
        status: a.status,
        totalAmount: a.totalAmount,
        paidAmount: a.paidAmount,
        dueDate: a.dueDate,
        nextVisitDate: a.nextVisitDate,
      };
    });

  const countedSaleIds = new Set<string>();
  const storePurchases = sales
    .filter((s) => s.customerId === customer.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) => {
      countedSaleIds.add(s.id);
      const paid =
        s.paidAmount !== undefined ? Math.min(s.totalAmount, Math.max(0, s.paidAmount)) : s.totalAmount;
      const debt = Math.max(0, s.totalAmount - paid);
      storeAndWebDebt += debt;
      if (debt > 0 && s.dueDate && (!earliestDueDate || s.dueDate < earliestDueDate)) {
        earliestDueDate = s.dueDate;
      }
      return {
        id: s.id,
        date: s.createdAt.slice(0, 10),
        itemsSummary: s.items.map((i) => `${i.productName} ×${i.qty}`).join(', ') || 'Kosmetika xarid',
        totalAmount: s.totalAmount,
        paidAmount: paid,
        bonusEarned: s.bonusEarned || 0,
      };
    });

  for (const w of websiteOrders) {
    if (w.status === 'cancelled') continue;
    if (w.customerId !== customer.id && normalizePhone(w.phone) !== normalizePhone(customer.phone)) continue;
    if (w.linkedSaleId && countedSaleIds.has(w.linkedSaleId)) continue;
    const paid = w.paidAmount !== undefined ? Math.min(w.amount, Math.max(0, w.paidAmount)) : w.amount;
    const debt = Math.max(0, w.amount - paid);
    if (debt > 0) {
      storeAndWebDebt += debt;
      if (w.dueDate && (!earliestDueDate || w.dueDate < earliestDueDate)) {
        earliestDueDate = w.dueDate;
      }
    }
  }

  return {
    customerName: customer.fullName,
    phone: customer.phone,
    skinType: customer.skinType,
    carePrescription: customer.carePrescription,
    cashbackBalance: loyalty.bonusBalance,
    tier: loyalty.tier,
    remainingDebt: loyalty.clinicDebt + storeAndWebDebt,
    nextDueDate: earliestDueDate,
    treatmentHistory,
    storePurchases,
  };
}

export interface DailyClientRecord {
  id: string;
  customerId?: string;
  customerName: string;
  phone: string;
  telegramUsername?: string;
  category: 'clinic' | 'revisit' | 'store' | 'website' | 'travel';
  categoryLabel: string;
  title: string;
  timeOrDate: string;
  staffName: string;
  totalAmount: number;
  paidAmount: number;
  debtAmount: number;
  statusLabel: string;
  currency: 'UZS' | 'USD';
}

export interface DailyOperationsReport {
  date: string;
  todayClients: DailyClientRecord[];
  debts: UnifiedDebtEntry[];
  todayRevenueUzs: number;
  totalActiveDebt: number;
  overdueCount: number;
  overdueTotal: number;
  dueSoonCount: number;
  dueSoonTotal: number;
  websiteDebtTotal: number;
}

export function computeDailyOperationsReport(
  state: Pick<
    CrmDatabaseState,
    'customers' | 'clinicServices' | 'appointments' | 'sales' | 'tickets' | 'websiteOrders' | 'staff' | 'tourQuotes'
  >,
  targetDateStr: string,
): DailyOperationsReport {
  const dateStr = targetDateStr.slice(0, 10);
  const todayClients: DailyClientRecord[] = [];
  let todayRevenueUzs = 0;

  // 1. Clinic appointments on target date
  for (const a of state.appointments) {
    if (a.status === 'cancelled') continue;
    const cust = state.customers.find((c) => c.id === a.customerId);
    const srv = state.clinicServices.find((s) => s.id === a.serviceId);
    const doc = state.staff.find((s) => s.id === a.cosmetologistId);

    if (a.date === dateStr) {
      todayClients.push({
        id: `dc_appt_${a.id}`,
        customerId: a.customerId,
        customerName: cust?.fullName || 'Mijoz',
        phone: cust?.phone || '',
        telegramUsername: cust?.telegramUsername,
        category: 'clinic',
        categoryLabel: 'Klinika qabuli',
        title: srv?.name || 'Kosmetologiya',
        timeOrDate: a.time,
        staffName: doc?.fullName || 'Shifokor',
        totalAmount: a.totalAmount,
        paidAmount: a.paidAmount,
        debtAmount: Math.max(0, a.totalAmount - a.paidAmount),
        statusLabel:
          a.status === 'completed'
            ? 'Yakunlandi'
            : a.status === 'arrived'
              ? 'Keldi'
              : a.status === 'confirmed'
                ? 'Tasdiqlangan'
                : 'Yozilgan',
        currency: 'UZS',
      });
    }

    if (a.nextVisitDate && a.nextVisitDate.slice(0, 10) === dateStr) {
      todayClients.push({
        id: `dc_revisit_${a.id}`,
        customerId: a.customerId,
        customerName: cust?.fullName || 'Mijoz',
        phone: cust?.phone || '',
        telegramUsername: cust?.telegramUsername,
        category: 'revisit',
        categoryLabel: 'Qayta kelish',
        title: `${srv?.name || 'Muolaja'} (${a.nextVisitNote || 'Rejali ko‘rik'})`,
        timeOrDate: dateStr,
        staffName: doc?.fullName || 'Shifokor',
        totalAmount: 0,
        paidAmount: 0,
        debtAmount: Math.max(0, a.totalAmount - a.paidAmount),
        statusLabel: 'Qayta tashrif',
        currency: 'UZS',
      });
    }

    // Payments collected on targetDateStr
    if (Array.isArray(a.payments) && a.payments.length > 0) {
      for (const p of a.payments) {
        if (p.paidAt.startsWith(dateStr)) todayRevenueUzs += p.amount;
      }
    } else if (a.date === dateStr) {
      todayRevenueUzs += a.paidAmount;
    }
  }

  const linkedWebBySaleId = new Map<string, WebsiteOrder>();
  for (const w of state.websiteOrders || []) {
    if (w.linkedSaleId) linkedWebBySaleId.set(w.linkedSaleId, w);
  }

  // 2. Store POS & linked Website Sales on target date
  const countedSaleIds = new Set<string>();
  for (const s of state.sales) {
    if (!s.createdAt.startsWith(dateStr)) continue;
    countedSaleIds.add(s.id);
    const cust = state.customers.find((c) => c.id === s.customerId);
    const seller = state.staff.find((st) => st.id === s.sellerId);
    const linkedWeb = linkedWebBySaleId.get(s.id);
    const paid = s.paidAmount !== undefined ? Math.min(s.totalAmount, Math.max(0, s.paidAmount)) : s.totalAmount;
    const debt = Math.max(0, s.totalAmount - paid);
    todayRevenueUzs += paid;

    todayClients.push({
      id: `dc_sale_${s.id}`,
      customerId: s.customerId,
      customerName: cust?.fullName || linkedWeb?.customerName || 'Xaridor',
      phone: cust?.phone || linkedWeb?.phone || '',
      telegramUsername: cust?.telegramUsername || linkedWeb?.telegramUsername,
      category: linkedWeb ? 'website' : 'store',
      categoryLabel: linkedWeb ? 'Web-sayt buyurtma' : 'Kosmetika do‘koni',
      title: linkedWeb?.productOrService || s.items.map((i) => `${i.productName} ×${i.qty}`).join(', ') || 'Xarid',
      timeOrDate: s.createdAt.slice(11, 16) || dateStr,
      staffName: seller?.fullName || 'Sotuvchi',
      totalAmount: s.totalAmount,
      paidAmount: paid,
      debtAmount: debt,
      statusLabel: debt > 0 ? 'Nasiya' : 'To‘langan',
      currency: 'UZS',
    });
  }

  // 3. Website Orders created on or scheduled for target date
  for (const w of state.websiteOrders || []) {
    if (w.status === 'cancelled') continue;
    const createdToday = w.createdAt.startsWith(dateStr);
    const visitToday = Boolean(w.visitDate && w.visitDate.slice(0, 10) === dateStr);
    if (!createdToday && !visitToday) continue;
    const alreadyCountedAsSale = createdToday && w.linkedSaleId && countedSaleIds.has(w.linkedSaleId);
    const paid =
      w.paidAmount !== undefined
        ? Math.min(w.amount, Math.max(0, w.paidAmount))
        : w.paymentMethod === 'nasiya'
          ? 0
          : w.type === 'sale'
            ? w.amount
            : 0;
    const debt = Math.max(0, w.amount - paid);
    if (createdToday && !alreadyCountedAsSale) {
      todayRevenueUzs += paid;
    }
    if (!alreadyCountedAsSale) {
      todayClients.push({
        id: `dc_web_${w.id}`,
        customerId: w.customerId,
        customerName: w.customerName,
        phone: w.phone,
        telegramUsername: w.telegramUsername,
        category: visitToday && !createdToday ? 'revisit' : 'website',
        categoryLabel: visitToday && !createdToday ? 'Sayt kelish sanasi' : 'Web-sayt',
        title: w.productOrService,
        timeOrDate: visitToday ? w.visitDate!.slice(0, 10) : w.createdAt.slice(11, 16) || dateStr,
        staffName: 'Onlayn tizim',
        totalAmount: w.amount,
        paidAmount: paid,
        debtAmount: debt,
        statusLabel: visitToday ? `Kelish: ${w.visitDate!.slice(0, 10)}` : debt > 0 ? 'Saytdagi qarz' : w.type === 'sale' ? 'To‘langan' : 'Ariza',
        currency: 'UZS',
      });
    } else if (visitToday) {
      todayClients.push({
        id: `dc_web_visit_${w.id}`,
        customerId: w.customerId,
        customerName: w.customerName,
        phone: w.phone,
        telegramUsername: w.telegramUsername,
        category: 'revisit',
        categoryLabel: 'Sayt kelish sanasi',
        title: w.productOrService,
        timeOrDate: w.visitDate!.slice(0, 10),
        staffName: 'Onlayn tizim',
        totalAmount: 0,
        paidAmount: 0,
        debtAmount: debt,
        statusLabel: 'Kelish kuni',
        currency: 'UZS',
      });
    }
  }

  // 4. Avia & Tour Orders on target date
  for (const t of state.tickets) {
    if (t.status === 'cancelled' || !t.createdAt.startsWith(dateStr)) continue;
    const cust = state.customers.find((c) => c.id === t.customerId);
    const cashier = state.staff.find((s) => s.id === t.cashierId);
    todayClients.push({
      id: `dc_tkt_${t.id}`,
      customerId: t.customerId,
      customerName: cust?.fullName || 'Yo‘lovchi',
      phone: cust?.phone || '',
      telegramUsername: cust?.telegramUsername,
      category: 'travel',
      categoryLabel: 'Avia Kassa',
      title: `${t.origin} → ${t.destination} (${t.airline})`,
      timeOrDate: t.createdAt.slice(11, 16) || dateStr,
      staffName: cashier?.fullName || 'Kassir',
      totalAmount: t.salePrice,
      paidAmount: t.salePrice,
      debtAmount: 0,
      statusLabel: t.status === 'issued' ? 'Chipta chiqarildi' : 'Bron',
      currency: 'UZS',
    });
  }

  for (const q of (state.tourQuotes || []) as TourQuote[]) {
    if (!q.createdAt.startsWith(dateStr)) continue;
    todayClients.push({
      id: `dc_tour_${q.id}`,
      customerId: q.customerId,
      customerName: q.customerName,
      phone: q.customerPhone || '',
      telegramUsername: q.telegramUsername,
      category: 'travel',
      categoryLabel: 'Tur-paket',
      title: `${q.country} · ${q.hotelName} (${q.operatorName})`,
      timeOrDate: q.createdAt.slice(11, 16) || dateStr,
      staffName: q.createdBy,
      totalAmount: q.totalPriceUsd,
      paidAmount: 0,
      debtAmount: 0,
      statusLabel: q.sentViaTelegram ? 'Telegramga yuborildi' : 'Taklif tayyor',
      currency: 'USD',
    });
  }

  const debts = collectUnifiedDebts(
    {
      customers: state.customers,
      appointments: state.appointments,
      clinicServices: state.clinicServices,
      sales: state.sales,
      websiteOrders: state.websiteOrders,
    },
    dateStr,
  );

  let totalActiveDebt = 0;
  let overdueCount = 0;
  let overdueTotal = 0;
  let dueSoonCount = 0;
  let dueSoonTotal = 0;
  let websiteDebtTotal = 0;

  for (const d of debts) {
    totalActiveDebt += d.debtAmount;
    if (d.kind === 'website') websiteDebtTotal += d.debtAmount;
    if (d.statusBadge === 'overdue') {
      overdueCount += 1;
      overdueTotal += d.debtAmount;
    } else if (d.statusBadge === 'due_today' || d.statusBadge === 'due_3d') {
      dueSoonCount += 1;
      dueSoonTotal += d.debtAmount;
    }
  }

  return {
    date: dateStr,
    todayClients,
    debts,
    todayRevenueUzs,
    totalActiveDebt,
    overdueCount,
    overdueTotal,
    dueSoonCount,
    dueSoonTotal,
    websiteDebtTotal,
  };
}

export function extractGeminiJsonObject<T = Record<string, unknown>>(rawText: string): T | null {
  let cleaned = String(rawText || '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

export function normalizeAiModule(raw: unknown): 'clinic' | 'store' | 'travel' {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'store') return 'store';
  if (val === 'travel') return 'travel';
  return 'clinic';
}

export interface ParsedAiChatPayload {
  reply: string;
  detectedLang: 'uz' | 'ru';
  customerName: string;
  phone: string;
  interestedItem: string;
  module: 'clinic' | 'store' | 'travel';
}

export function parseAiChatPayload(
  rawText: string,
  fallbackLang: 'uz' | 'ru',
): ParsedAiChatPayload | null {
  const cleanedRaw = String(rawText || '').trim();
  if (!cleanedRaw) return null;

  const parsed = extractGeminiJsonObject<{
    reply?: unknown;
    detectedLang?: unknown;
    customerName?: unknown;
    phone?: unknown;
    interestedItem?: unknown;
    module?: unknown;
  }>(cleanedRaw);

  if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
    return {
      reply: parsed.reply.trim(),
      detectedLang: parsed.detectedLang === 'ru' ? 'ru' : fallbackLang,
      customerName: String(parsed.customerName || '').trim(),
      phone: String(parsed.phone || '').trim(),
      interestedItem: String(parsed.interestedItem || '').trim(),
      module: normalizeAiModule(parsed.module),
    };
  }

  // Fallback: if model returned clean plain text instead of JSON, surface it instead of failing
  const looksLikeBrokenJson = cleanedRaw.startsWith('{') || cleanedRaw.startsWith('[');
  if (!looksLikeBrokenJson) {
    return {
      reply: cleanedRaw,
      detectedLang: detectMessageLanguage(cleanedRaw) || fallbackLang,
      customerName: '',
      phone: '',
      interestedItem: '',
      module: 'clinic',
    };
  }

  return null;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function mergeByIdIdempotent<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item && typeof item.id === 'string' && item.id) {
      map.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (item && typeof item.id === 'string' && item.id) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export const DEMO_SEED_CUSTOMER_IDS = new Set([
  'cust_1',
  'cust_2',
  'cust_3',
  'cust_4',
  'cust_5',
  'web_seed_1',
  'web_seed_2',
]);

export function removeDemoSeedCustomersFromState<T extends CrmDatabaseState>(state: T): T {
  const demoCustIds = DEMO_SEED_CUSTOMER_IDS;
  const demoApptIds = new Set(['appt_1', 'appt_2', 'appt_3', 'appt_prev_1', 'appt_prev_sleepy']);
  const demoTicketIds = new Set(['tkt_1']);
  const demoSaleIds = new Set(['sale_1', 'sale_prev_1']);
  const demoStockIds = new Set(['stk_2']);
  const demoTaskIds = new Set(['tsk_1', 'tsk_2']);
  const demoVoiceIds = new Set(['voc_seed_1', 'voc_seed_2', 'voc_seed_3']);
  const demoLeadIds = new Set(['lead_1', 'lead_2', 'lead_3', 'lead_f311a6eafcd4', 'lead_880c32fd0311']);
  const demoThreadIds = new Set([
    'thr_1',
    'thr_2',
    'thr_dd25ef900a90',
    'thr_e0f33ad5b77a',
    'thr_17cf6f1a481e',
    'thr_1fea641c1442',
  ]);
  const demoNotifIds = new Set(['notif_1', 'notif_2', 'notif_32df685d2e9c', 'notif_c62ad1317328']);

  return {
    ...state,
    customers: (state.customers || []).filter((c) => !demoCustIds.has(c.id)),
    websiteOrders: (state.websiteOrders || []).filter(
      (o) => !demoCustIds.has(o.id) && !demoCustIds.has(o.customerId || ''),
    ),
    appointments: (state.appointments || []).filter(
      (a) => !demoApptIds.has(a.id) && !demoCustIds.has(a.customerId),
    ),
    tickets: (state.tickets || []).filter((t) => !demoTicketIds.has(t.id) && !demoCustIds.has(t.customerId)),
    sales: (state.sales || []).filter((s) => !demoSaleIds.has(s.id) && !demoCustIds.has(s.customerId)),
    stockMovements: (state.stockMovements || []).filter((m) => !demoStockIds.has(m.id)),
    tasks: (state.tasks || []).filter((t) => !demoTaskIds.has(t.id) && !demoCustIds.has(t.customerId || '')),
    voiceRecordings: (state.voiceRecordings || []).filter(
      (v) => !demoVoiceIds.has(v.id) && !demoCustIds.has(v.customerId || ''),
    ),
    leads: (state.leads || []).filter(
      (l) => !demoLeadIds.has(l.id) && !demoCustIds.has(l.convertedCustomerId || ''),
    ),
    communications: (state.communications || []).filter(
      (t) => !demoThreadIds.has(t.id) && !demoCustIds.has(t.customerId || ''),
    ),
    reminders: (state.reminders || []).filter(
      (r) => !String(r.id).startsWith('rem_seed_') && !demoCustIds.has(r.customerId),
    ),
    notifications: (state.notifications || []).filter((n) => !demoNotifIds.has(n.id)),
  };
}

export const DEMO_SEED_STAFF_IDS = new Set(['st_cos1', 'st_cos2', 'st_avia1', 'st_store1', 'st_acc1']);
export const DEMO_SEED_SERVICE_IDS = new Set(['srv_1', 'srv_2', 'srv_3', 'srv_4', 'srv_5']);
export const DEMO_SEED_CATEGORY_IDS = new Set(['cat_1', 'cat_2', 'cat_3', 'cat_4', 'cat_5', 'cat_6']);
export const DEMO_SEED_PRODUCT_IDS = new Set(['prod_1', 'prod_2', 'prod_3']);
export const DEMO_SEED_EXPENSE_IDS = new Set(['exp_1', 'exp_2']);
export const DEMO_SEED_STOCK_IDS = new Set(['stk_1', 'stk_2']);

export function removeAllDemoSamplesFromState<T extends CrmDatabaseState>(state: T): T {
  const base = removeDemoSeedCustomersFromState(state);
  const superAdminId =
    (base.staff || []).find((s) => s.role === 'super_admin')?.id || 'st_super';

  return {
    ...base,
    staff: (base.staff || []).filter((s) => !DEMO_SEED_STAFF_IDS.has(s.id)),
    clinicServices: (base.clinicServices || []).filter((s) => !DEMO_SEED_SERVICE_IDS.has(s.id)),
    categories: (base.categories || []).filter((c) => !DEMO_SEED_CATEGORY_IDS.has(c.id)),
    products: (base.products || []).filter((p) => !DEMO_SEED_PRODUCT_IDS.has(p.id)),
    stockMovements: (base.stockMovements || []).filter(
      (m) => !DEMO_SEED_STOCK_IDS.has(m.id) && !DEMO_SEED_PRODUCT_IDS.has(m.productId),
    ),
    expenses: (base.expenses || []).filter((e) => !DEMO_SEED_EXPENSE_IDS.has(e.id)),
    sales: (base.sales || []).map((s) =>
      DEMO_SEED_STAFF_IDS.has(s.sellerId) ? { ...s, sellerId: superAdminId } : s,
    ),
    leads: (base.leads || []).map((l) =>
      l.assignedStaffId && DEMO_SEED_STAFF_IDS.has(l.assignedStaffId)
        ? { ...l, assignedStaffId: superAdminId }
        : l,
    ),
    communications: (base.communications || []).map((t) =>
      t.assignedStaffId && DEMO_SEED_STAFF_IDS.has(t.assignedStaffId)
        ? { ...t, assignedStaffId: superAdminId }
        : t,
    ),
    auditLogs: (base.auditLogs || []).filter((a) => a.id !== 'aud_1'),
  };
}

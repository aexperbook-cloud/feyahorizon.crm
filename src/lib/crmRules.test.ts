import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientPortalSummary,
  buildCsvDocument,
  buildTelephonyCallRecords,
  calculateStaffPayroll,
  calculateUnifiedCheckout,
  collectUnifiedDebts,
  computeBonusCashback,
  computeCustomerLoyalty,
  computeCustomerRfmProfiles,
  computeDailyOperationsReport,
  computeDailyRegisterExpectation,
  computeFinanceSummary,
  computeMonthRevenueForecast,
  computeSaleTotals,
  computeShiftClosingVariance,
  computeTicketEconomics,
  detectMessageLanguage,
  detectSmartCrmAlerts,
  filterVoiceRecordings,
  findDuplicateCustomers,
  generateAutoReminders,
  hasAppointmentConflict,
  hasRolePermission,
  ingestWebsiteOrderPayload,
  isValidGmailAddress,
  matchesStaffLoginIdentifier,
  canStaffSignInWithGoogle,
  normalizeHandle,
  normalizePhone,
  parseAudioUploadDataUrl,
  parseJsonBodySafe,
  validateStaffCredentialsInput,
  verifySuperAdminGmailAuth,
} from './crmRules';
import {
  applyMarkupPricing,
  normalizeAirportCode,
  normalizeAmadeusOffers,
  sanitizePnrInput,
  searchSmartGdsCatalog,
  validateSafeExternalUrl,
} from './gdsEngine';
import {
  TOUR_OPERATORS,
  buildTourAutoDetails,
  buildTourQuotePricing,
  formatTourTelegramMessage,
  searchMultiOperatorTours,
} from './tourEngine';
import {
  aggregateCallAnalyticsByCustomer,
  aggregateCallAnalyticsBySeller,
  classifyVoiceTone,
  evaluateTalkBalance,
  filterVisibleVoiceRecordings,
  formatCallDurationDetailedUz,
  normalizeCallAiAnalysis,
} from './callAnalytics';
import {
  normalizeShipNativePortalData,
  parseUzbekDebtDueDate,
} from './shipnativeSync';
import type { Appointment, AviaTicket, ClinicService, CommunicationThread, Customer, Expense, Product, StaffUser, StoreSale, TourQuote, VoiceRecording, WebsiteOrder } from '../types/crm';

test('normalizePhone converts local Uzbekistan and formatted phones to E.164', () => {
  assert.equal(normalizePhone('90 123 45 67'), '+998901234567');
  assert.equal(normalizePhone('998901234567'), '+998901234567');
  assert.equal(normalizePhone('+998 (90) 123-45-67'), '+998901234567');
  assert.equal(normalizePhone('+7 999 111 22 33'), '+79991112233');
});

test('findDuplicateCustomers detects identical normalized phone numbers', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      fullName: 'Malika Karimova',
      phone: '+998901234567',
      source: 'Instagram',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  ];
  const matches = findDuplicateCustomers(customers, '90 123-45-67', 'Malika K.');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 'c1');
  assert.equal(findDuplicateCustomers(customers, '+998911112233', 'Dilnoza').length, 0);
});

test('hasAppointmentConflict blocks overlapping cosmetologist bookings and ignores cancelled slots', () => {
  const existing: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c1',
      cosmetologistId: 'doc1',
      serviceId: 's1',
      date: '2026-12-10',
      time: '10:00',
      durationMinutes: 60,
      status: 'confirmed',
      totalAmount: 500000,
      paidAmount: 500000,
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-09T10:00:00Z',
    },
    {
      id: 'a2',
      customerId: 'c2',
      cosmetologistId: 'doc1',
      serviceId: 's1',
      date: '2026-12-10',
      time: '12:00',
      durationMinutes: 60,
      status: 'cancelled',
      totalAmount: 500000,
      paidAmount: 0,
      paymentMethod: 'unpaid',
      payments: [],
      createdAt: '2026-12-09T10:00:00Z',
    },
  ];

  // Overlap with 10:00-11:00
  assert.ok(hasAppointmentConflict(existing, 'doc1', '2026-12-10', '10:30', 30));
  // Adjacent at 11:00 is free
  assert.equal(hasAppointmentConflict(existing, 'doc1', '2026-12-10', '11:00', 60), null);
  // Cancelled 12:00 slot is free
  assert.equal(hasAppointmentConflict(existing, 'doc1', '2026-12-10', '12:00', 45), null);
  // Different cosmetologist at 10:00 is free
  assert.equal(hasAppointmentConflict(existing, 'doc2', '2026-12-10', '10:00', 60), null);
});

test('computeTicketEconomics separates commission from cancelled/refunded tickets', () => {
  assert.deepEqual(computeTicketEconomics(3200000, 2900000, 'issued'), {
    commission: 300000,
    netProfit: 300000,
  });
  assert.deepEqual(computeTicketEconomics(3200000, 2900000, 'refunded'), {
    commission: 0,
    netProfit: 0,
  });
});

test('computeSaleTotals enforces stock bounds and calculates discounts accurately', () => {
  const product: Product = {
    id: 'p1',
    name: 'Hyaluronic Serum',
    categoryId: 'cat1',
    brand: 'FEYA Lab',
    purchasePrice: 120000,
    salePrice: 250000,
    discountPercent: 10,
    sku: 'FY-001',
    arrivalDate: '2026-12-01',
    stockQty: 5,
    lowStockThreshold: 2,
    active: true,
    createdAt: '2026-12-01T10:00:00Z',
  };

  const ok = computeSaleTotals([{ product, qty: 2 }], 10000);
  assert.equal(ok.valid, true);
  assert.equal(ok.subtotal, 500000);
  assert.equal(ok.discountAmount, 60000);
  assert.equal(ok.totalAmount, 440000);

  const overStock = computeSaleTotals([{ product, qty: 8 }], 0);
  assert.equal(overStock.valid, false);
});

test('computeFinanceSummary calculates clinic debt, avia commission vs gross, and net profit', () => {
  const appts: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c1',
      cosmetologistId: 'doc1',
      serviceId: 's1',
      date: '2026-12-09',
      time: '10:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 1000000,
      paidAmount: 700000,
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];
  const tickets: AviaTicket[] = [
    {
      id: 't1',
      customerId: 'c1',
      origin: 'TAS',
      destination: 'IST',
      departureDate: '2026-12-20',
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-271',
      ticketNumber: '250-123456',
      salePrice: 4000000,
      supplierCost: 3600000,
      commission: 400000,
      netProfit: 400000,
      cashierId: 'u_cashier',
      status: 'issued',
      createdAt: '2026-12-09T11:00:00Z',
    },
  ];
  const sales: StoreSale[] = [
    {
      id: 's1',
      customerId: 'c1',
      sellerId: 'u_seller',
      items: [],
      subtotal: 300000,
      discountAmount: 0,
      totalAmount: 300000,
      paymentMethod: 'cash',
      createdAt: '2026-12-09T12:00:00Z',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      module: 'general',
      title: 'Ijara',
      amount: 200000,
      date: '2026-12-09',
      createdBy: 'Admin',
      createdAt: '2026-12-09T12:00:00Z',
    },
  ];

  const summary = computeFinanceSummary(appts, tickets, sales, expenses, '2026-12-09');
  assert.equal(summary.clinicRevenue, 700000);
  assert.equal(summary.clinicDebt, 300000);
  assert.equal(summary.aviaGrossSales, 4000000);
  assert.equal(summary.aviaCommission, 400000);
  assert.equal(summary.storeRevenue, 300000);
  assert.equal(summary.totalRevenue, 1400000);
  assert.equal(summary.netProfit, 1200000);
});

test('hasRolePermission isolates passport PII and global finance across roles', () => {
  assert.equal(hasRolePermission('super_admin', 'manage_staff'), true);
  assert.equal(hasRolePermission('cosmetologist', 'view_passport_pii'), false);
  assert.equal(hasRolePermission('avia_cashier', 'view_passport_pii'), true);
  assert.equal(hasRolePermission('store_seller', 'view_finance'), false);
  assert.equal(hasRolePermission('accountant', 'view_finance'), true);
});

test('buildCsvDocument neutralizes spreadsheet formula injection', () => {
  const csv = buildCsvDocument(['Name', 'Amount'], [['=CMD()', 50000]]);
  assert.ok(csv.includes('"\'=CMD()"'));
});

test('Super Admin exclusively holds credential issuance while sellers, ROP, and Super Admin can view voice analytics', () => {
  assert.equal(hasRolePermission('super_admin', 'manage_staff_credentials'), true);
  assert.equal(hasRolePermission('super_admin', 'view_voice_recordings'), true);
  assert.equal(hasRolePermission('super_admin', 'view_all_voice_recordings'), true);
  assert.equal(hasRolePermission('rop', 'manage_staff_credentials'), false);
  assert.equal(hasRolePermission('rop', 'view_all_voice_recordings'), true);
  assert.equal(hasRolePermission('admin', 'manage_staff_credentials'), false);
  assert.equal(hasRolePermission('admin', 'view_voice_recordings'), true);
  assert.equal(hasRolePermission('accountant', 'view_voice_recordings'), false);
  assert.equal(hasRolePermission('operator', 'view_voice_recordings'), true);
  assert.equal(hasRolePermission('operator', 'view_all_voice_recordings'), false);
  assert.equal(hasRolePermission('operator', 'record_voice_interaction'), true);
  assert.equal(hasRolePermission('cosmetologist', 'record_voice_interaction'), true);
  assert.equal(hasRolePermission('accountant', 'record_voice_interaction'), false);
});

test('validateStaffCredentialsInput validates login characters and password length', () => {
  assert.equal(validateStaffCredentialsInput('ab', '123456', true).valid, false);
  assert.equal(validateStaffCredentialsInput('nilufar_doc', '12345', true).valid, false);
  const ok = validateStaffCredentialsInput('  Nilufar_Doc ', 'secret99', true);
  assert.equal(ok.valid, true);
  assert.equal(ok.username, 'nilufar_doc');
});

test('filterVoiceRecordings filters by speakerType, staffId, and transcript query', () => {
  const recs = [
    {
      speakerType: 'both' as const,
      customerId: 'c1',
      staffId: 's1',
      customerName: 'Dilnoza Saidova',
      staffName: 'Dr. Nilufar',
      clientText: 'Botoks narxi qancha?',
      staffText: '1 200 000 som',
    },
    {
      speakerType: 'client' as const,
      customerId: 'c2',
      staffId: 's2',
      customerName: 'Sardorbek',
      staffName: 'Javohir',
      clientText: 'Istanbul chiptasi bormi?',
      staffText: '',
    },
  ];
  assert.equal(filterVoiceRecordings(recs, { speakerType: 'both' }).length, 1);
  assert.equal(filterVoiceRecordings(recs, { staffId: 's2' }).length, 1);
  assert.equal(filterVoiceRecordings(recs, { query: 'istanbul' }).length, 1);
});

test('all accounts including super_admin can only authenticate with exact username and cannot log in via email', () => {
  const superAdmin = { username: 'admin', email: 'aexperbook@gmail.com', role: 'super_admin' as const, active: true };
  const employee = { username: 'nilufar_doc', email: 'nilufar@feya.uz', role: 'cosmetologist' as const, active: true };

  assert.equal(matchesStaffLoginIdentifier(employee, 'nilufar_doc'), true);
  assert.equal(matchesStaffLoginIdentifier(employee, 'nilufar@feya.uz'), false);
  assert.equal(matchesStaffLoginIdentifier(superAdmin, 'admin'), true);
  assert.equal(matchesStaffLoginIdentifier(superAdmin, 'superadmin'), false);
  assert.equal(matchesStaffLoginIdentifier(superAdmin, 'aexperbook@gmail.com'), false);
  assert.equal(canStaffSignInWithGoogle('super_admin'), true);
  assert.equal(canStaffSignInWithGoogle('rop'), false);
  assert.equal(canStaffSignInWithGoogle('admin'), false);
  assert.equal(canStaffSignInWithGoogle('cosmetologist'), false);
  assert.equal(canStaffSignInWithGoogle('avia_cashier'), false);
});

test('filterVoiceRecordings filters across telegram, instagram, and voice channel groups', () => {
  const recs = [
    { speakerType: 'client' as const, channel: 'telegram_text', customerName: 'Madina', clientText: 'Salom Telegram' },
    { speakerType: 'client' as const, channel: 'instagram_text', customerName: 'Sevara', clientText: 'Salom Insta' },
    { speakerType: 'both' as const, channel: 'mic_recording', customerName: 'Aziza', clientText: 'Ovozli' },
  ];
  assert.equal(filterVoiceRecordings(recs, { channelGroup: 'telegram' }).length, 1);
  assert.equal(filterVoiceRecordings(recs, { channelGroup: 'instagram' }).length, 1);
  assert.equal(filterVoiceRecordings(recs, { channelGroup: 'voice' }).length, 1);
});

test('parseJsonBodySafe handles valid JSON, HTML proxy errors, and malformed bodies cleanly', () => {
  const valid = parseJsonBodySafe<{ needsBootstrap: boolean }>('{"needsBootstrap":true}', true, 200);
  assert.equal(valid.ok, true);
  assert.equal(valid.data.needsBootstrap, true);

  const htmlErr = parseJsonBodySafe('<html><head><title>502 Bad Gateway</title></head></html>', false, 502);
  assert.equal(htmlErr.ok, false);
  assert.ok(htmlErr.error && !htmlErr.error.includes('Unexpected token'));

  const apiErr = parseJsonBodySafe('{"error":"Login noto‘g‘ri"}', false, 401);
  assert.equal(apiErr.ok, false);
  assert.equal(apiErr.error, 'Login noto‘g‘ri');
});

test('computeCustomerLoyalty computes LTV, tier, debt, and bonus balance across businesses', () => {
  const customer: Customer = {
    id: 'c1',
    fullName: 'Dilnoza Saidova',
    phone: '+998901234567',
    source: 'Instagram',
    bonusPoints: 45000,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  };
  const appts: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c1',
      cosmetologistId: 'doc1',
      serviceId: 's1',
      date: '2026-12-09',
      time: '10:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 2000000,
      paidAmount: 1500000,
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];
  const tickets: AviaTicket[] = [
    {
      id: 't1',
      customerId: 'c1',
      origin: 'TAS',
      destination: 'DXB',
      departureDate: '2026-12-20',
      airline: 'FlyDubai',
      flightNumber: 'FZ',
      ticketNumber: '111',
      salePrice: 3000000,
      supplierCost: 2700000,
      commission: 300000,
      netProfit: 300000,
      cashierId: 'st1',
      status: 'issued',
      createdAt: '2026-12-09T10:00:00Z',
    },
  ];
  const sales: StoreSale[] = [
    {
      id: 's1',
      customerId: 'c1',
      sellerId: 'st2',
      items: [],
      subtotal: 500000,
      discountAmount: 0,
      totalAmount: 500000,
      paymentMethod: 'cash',
      createdAt: '2026-12-09T11:00:00Z',
    },
  ];

  const profile = computeCustomerLoyalty(customer, appts, tickets, sales);
  assert.equal(profile.totalLtv, 5000000);
  assert.equal(profile.clinicDebt, 500000);
  assert.equal(profile.tier, 'Oltin');
  assert.equal(profile.bonusBalance, 45000);
  assert.equal(profile.visitCount, 3);
  assert.equal(computeBonusCashback(500000, 2), 10000);
});

test('detectSmartCrmAlerts finds clinic debt, expiring passports, birthdays, and low stock', () => {
  const staff: StaffUser[] = [
    {
      id: 'st1',
      username: 'admin',
      email: 'a@b.uz',
      fullName: 'Admin',
      role: 'super_admin',
      assignedModule: 'all',
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  const customers: Customer[] = [
    {
      id: 'c1',
      fullName: 'Sardorbek',
      phone: '+998901112233',
      birthDate: '1990-12-12',
      passportExpiry: '2027-01-15',
      source: 'Telegram',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const appointments: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c1',
      cosmetologistId: 'st1',
      serviceId: 'srv1',
      date: '2026-12-09',
      time: '12:00',
      durationMinutes: 60,
      status: 'confirmed',
      totalAmount: 550000,
      paidAmount: 250000,
      paymentMethod: 'cash',
      payments: [],
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];
  const products: Product[] = [
    {
      id: 'p1',
      name: 'Serum',
      categoryId: 'cat1',
      brand: 'FEYA',
      purchasePrice: 100000,
      salePrice: 200000,
      discountPercent: 0,
      sku: 'S1',
      arrivalDate: '2026-12-01',
      stockQty: 2,
      lowStockThreshold: 5,
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];

  const alerts = detectSmartCrmAlerts(
    { customers, appointments, products, staff, tasks: [] },
    '2026-12-09',
  );
  const categories = new Set(alerts.map((a) => a.category));
  assert.ok(categories.has('debt'));
  assert.ok(categories.has('passport'));
  assert.ok(categories.has('birthday'));
  assert.ok(categories.has('stock'));
});

test('computeDailyRegisterExpectation and computeShiftClosingVariance compute cash register Z-report', () => {
  const appts: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c1',
      cosmetologistId: 'st1',
      serviceId: 'srv1',
      date: '2026-12-09',
      time: '10:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 500000,
      paidAmount: 500000,
      paymentMethod: 'cash',
      payments: [{ id: 'p1', amount: 500000, method: 'cash', paidAt: '2026-12-09T10:30:00Z' }],
      createdAt: '2026-12-09T09:00:00Z',
    },
  ];
  const sales: StoreSale[] = [
    {
      id: 's1',
      customerId: 'c1',
      sellerId: 'st2',
      items: [],
      subtotal: 400000,
      discountAmount: 0,
      totalAmount: 400000,
      paymentMethod: 'card',
      createdAt: '2026-12-09T14:00:00Z',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      module: 'general',
      title: 'Kuryer',
      amount: 100000,
      date: '2026-12-09',
      createdBy: 'Admin',
      createdAt: '2026-12-09T15:00:00Z',
    },
  ];

  const reg = computeDailyRegisterExpectation(appts, sales, expenses, '2026-12-09');
  assert.equal(reg.expectedCash, 400000);
  assert.equal(reg.cardTotal, 400000);
  assert.equal(computeShiftClosingVariance(reg.expectedCash, 390000), -10000);
  assert.equal(hasRolePermission('operator', 'manage_tasks'), true);
  assert.equal(hasRolePermission('accountant', 'view_tasks'), true);
});

test('buildTelephonyCallRecords automatically records operator-client calls and deduplicates by callId', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      fullName: 'Dilnoza Saidova',
      phone: '+998901234567',
      source: 'Instagram',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const staff: StaffUser[] = [
    {
      id: 'st_op1',
      username: 'madina_op',
      email: 'op@feya.uz',
      fullName: 'Madina Operator',
      role: 'operator',
      assignedModule: 'comms',
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];

  let seq = 0;
  const res = buildTelephonyCallRecords(
    {
      callId: 'pbx_99123',
      phone: '90 123 45 67',
      direction: 'outbound',
      durationSeconds: 74,
      operatorUsername: 'madina_op',
      recordingUrl: 'https://pbx.example.uz/rec/99123.mp3',
      clientTranscript: 'Ertaga soat 14:00 ga yozib qo‘ying',
      staffTranscript: 'Albatta, soat 14:00 ga tasdiqladim',
    },
    {
      customers,
      staff,
      existingThreads: [],
      existingRecordings: [],
      autoRecordCalls: true,
      nowIso: '2026-12-09T16:00:00Z',
      generateId: (p) => `${p}_${++seq}`,
    },
  );

  assert.equal(res.status, 'created');
  if (res.status === 'created') {
    assert.equal(res.thread.customerId, 'c1');
    assert.equal(res.thread.assignedStaffId, 'st_op1');
    assert.equal(res.thread.externalContact, '+998901234567');
    assert.ok(res.voiceRecording);
    assert.equal(res.voiceRecording.channel, 'phone_call');
    assert.equal(res.voiceRecording.speakerType, 'both');
    assert.equal(res.voiceRecording.audioUrl, 'https://pbx.example.uz/rec/99123.mp3');
    assert.equal(res.voiceRecording.durationSeconds, 74);

    // Retry with identical callId must deduplicate
    const dupRes = buildTelephonyCallRecords(
      { callId: 'pbx_99123', phone: '+998901234567' },
      {
        customers,
        staff,
        existingThreads: [res.thread as CommunicationThread],
        existingRecordings: [res.voiceRecording as VoiceRecording],
        autoRecordCalls: true,
        nowIso: '2026-12-09T16:01:00Z',
        generateId: (p) => `${p}_${++seq}`,
      },
    );
    assert.equal(dupRes.status, 'deduplicated');
  }
});

test('normalizeHandle extracts clean @username from handles and social links', () => {
  assert.equal(normalizeHandle('feya_derma'), '@feya_derma');
  assert.equal(normalizeHandle('  @feya.beauty  '), '@feya.beauty');
  assert.equal(normalizeHandle('https://t.me/feya_support'), '@feya_support');
  assert.equal(normalizeHandle('https://instagram.com/feya.beauty.uz/?igsh=123'), '@feya.beauty.uz');
  assert.equal(normalizeHandle('   '), '');
});

test('ingestWebsiteOrderPayload processes website inquiries, online sales, and deduplication', () => {
  const staff: StaffUser[] = [
    {
      id: 'st_store1',
      username: 'sevara_store',
      email: 'sevara@feya.uz',
      fullName: 'Sevara Alimova',
      role: 'store_seller',
      assignedModule: 'store',
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  const products: Product[] = [
    {
      id: 'prod_1',
      name: 'FEYA Gold Hyaluronic Serum 30ml',
      categoryId: 'cat_4',
      brand: 'FEYA',
      purchasePrice: 210000,
      salePrice: 390000,
      discountPercent: 0,
      sku: 'FEYA-SRM-01',
      arrivalDate: '2026-12-01',
      stockQty: 10,
      lowStockThreshold: 3,
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];

  let seq = 0;
  // 1. Website inquiry -> creates WebsiteOrder, Customer, and CrmLead
  const inq = ingestWebsiteOrderPayload(
    {
      externalOrderId: 'web-inq-1',
      type: 'inquiry',
      customerName: 'Zilola Karimova',
      phone: '90 444 55 66',
      productOrService: 'Biorevitalizatsiya konsultatsiyasi',
    },
    {
      customers: [],
      products,
      staff,
      existingOrders: [],
      defaultSiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      nowIso: '2026-12-10T10:00:00Z',
      generateId: (p) => `${p}_${++seq}`,
    },
  );

  assert.equal(inq.status, 'created');
  if (inq.status === 'created') {
    assert.equal(inq.order.type, 'inquiry');
    assert.equal(inq.order.phone, '+998904445566');
    assert.ok(inq.newCustomer);
    assert.ok(inq.newLead);
    assert.equal(inq.newSale, undefined);
  }

  // 2. Website sale -> creates WebsiteOrder + StoreSale
  const saleRes = ingestWebsiteOrderPayload(
    {
      externalOrderId: 'web-ord-201',
      type: 'sale',
      customerName: 'Zilola Karimova',
      phone: '+998904445566',
      productOrService: 'FEYA Gold Hyaluronic Serum 30ml',
      amount: 390000,
      paymentMethod: 'online',
    },
    {
      customers: inq.status === 'created' && inq.newCustomer ? [inq.newCustomer] : [],
      products,
      staff,
      existingOrders: inq.status === 'created' ? [inq.order] : [],
      defaultSiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      cashbackPercent: 2,
      nowIso: '2026-12-10T10:15:00Z',
      generateId: (p) => `${p}_${++seq}`,
    },
  );

  assert.equal(saleRes.status, 'created');
  if (saleRes.status === 'created') {
    assert.equal(saleRes.order.type, 'sale');
    assert.equal(saleRes.newCustomer, undefined); // matched existing
    assert.ok(saleRes.newSale);
    assert.equal(saleRes.newSale.totalAmount, 390000);
    assert.equal(saleRes.newSale.bonusEarned, 7800);

    // 3. Deduplication check
    const dup = ingestWebsiteOrderPayload(
      {
        externalOrderId: 'web-ord-201',
        phone: '+998904445566',
        amount: 390000,
      },
      {
        customers: [],
        products,
        staff,
        existingOrders: [saleRes.order as WebsiteOrder],
        defaultSiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
        nowIso: '2026-12-10T10:20:00Z',
        generateId: (p) => `${p}_${++seq}`,
      },
    );
    assert.equal(dup.status, 'deduplicated');
  }
});

test('calculateUnifiedCheckout combines clinic service, retail cosmetics, cashback redemption, and nasiya debt', () => {
  const spf: Product = {
    id: 'p_spf',
    name: 'SPF 50+ Himoya kremi',
    categoryId: 'cat_5',
    brand: 'SmartCare',
    purchasePrice: 120000,
    salePrice: 240000,
    discountPercent: 0,
    sku: 'SPF-50',
    arrivalDate: '2026-12-01',
    stockQty: 8,
    lowStockThreshold: 3,
    active: true,
    createdAt: '2026-12-01T10:00:00Z',
  };

  const res = calculateUnifiedCheckout({
    appointmentTotal: 600000,
    appointmentAlreadyPaid: 100000,
    cart: [{ product: spf, qty: 2 }],
    extraStoreDiscount: 20000,
    customerBonusBalance: 60000,
    redeemBonus: 50000,
    paidNow: 700000,
    cashbackPercent: 5,
  });

  assert.equal(res.valid, true);
  assert.equal(res.serviceTotal, 500000);
  assert.equal(res.storeNetTotal, 460000);
  assert.equal(res.grossTotal, 960000);
  assert.equal(res.redeemedBonus, 50000);
  assert.equal(res.netPayable, 910000);
  assert.equal(res.totalPaidApplied, 700000);
  assert.equal(res.remainingDebt, 210000);
  assert.equal(res.earnedCashback, 35000);
});

test('calculateStaffPayroll calculates cosmetologist treatment KPIs and store seller product bonuses', () => {
  const staff: StaffUser[] = [
    {
      id: 'doc1',
      username: 'nilufar_doc',
      email: 'n@s.uz',
      fullName: 'Dr. Nilufar Rashidova',
      role: 'cosmetologist',
      assignedModule: 'clinic',
      baseSalary: 3000000,
      commissionRatePercent: 30,
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'sel1',
      username: 'sevara_store',
      email: 's@s.uz',
      fullName: 'Sevara Alimova',
      role: 'store_seller',
      assignedModule: 'store',
      baseSalary: 2500000,
      commissionRatePercent: 10,
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  const appts: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c1',
      cosmetologistId: 'doc1',
      serviceId: 'srv_1',
      date: '2026-12-10',
      time: '11:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 2000000,
      paidAmount: 2000000,
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-10T11:00:00Z',
    },
    {
      id: 'a_cancel',
      customerId: 'c2',
      cosmetologistId: 'doc1',
      serviceId: 'srv_1',
      date: '2026-12-10',
      time: '13:00',
      durationMinutes: 60,
      status: 'cancelled',
      totalAmount: 1000000,
      paidAmount: 1000000,
      paymentMethod: 'cash',
      payments: [],
      createdAt: '2026-12-10T13:00:00Z',
    },
  ];
  const sales: StoreSale[] = [
    {
      id: 's1',
      customerId: 'c1',
      sellerId: 'sel1',
      items: [],
      subtotal: 1200000,
      discountAmount: 0,
      totalAmount: 1200000,
      paymentMethod: 'card',
      createdAt: '2026-12-10T14:00:00Z',
    },
  ];

  const rows = calculateStaffPayroll(staff, appts, sales, '2026-12');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].treatmentsCount, 1);
  assert.equal(rows[0].commissionEarned, 600000);
  assert.equal(rows[0].totalPayout, 3600000);
  assert.equal(rows[1].salesCount, 1);
  assert.equal(rows[1].commissionEarned, 120000);
  assert.equal(rows[1].totalPayout, 2620000);
});

test('generateAutoReminders creates deduplicated 1-day appointment and nasiya payment reminders', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      fullName: 'Dilnoza Saidova',
      phone: '+998901234567',
      source: 'Telegram',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const clinicServices: ClinicService[] = [
    { id: 'srv_1', name: 'Mezoterapiya', description: '', price: 900000, durationMinutes: 60, active: true },
  ];
  const appointments: Appointment[] = [
    {
      id: 'a_tmr',
      customerId: 'c1',
      cosmetologistId: 'doc1',
      serviceId: 'srv_1',
      date: '2026-12-11',
      time: '14:00',
      durationMinutes: 60,
      status: 'confirmed',
      totalAmount: 900000,
      paidAmount: 400000,
      dueDate: '2026-12-10',
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-09T10:00:00Z',
    },
  ];

  let seq = 0;
  const first = generateAutoReminders(
    { customers, appointments, clinicServices, sales: [], existingReminders: [] },
    '2026-12-10',
    '2026-12-10T09:00:00Z',
    (p) => `${p}_${++seq}`,
  );
  assert.equal(first.length, 2);
  assert.equal(first[0].triggerType, 'appointment_1d');
  assert.equal(first[1].triggerType, 'debt_due');

  const second = generateAutoReminders(
    { customers, appointments, clinicServices, sales: [], existingReminders: first },
    '2026-12-10',
    '2026-12-10T09:05:00Z',
    (p) => `${p}_${++seq}`,
  );
  assert.equal(second.length, 0);
});

test('detectMessageLanguage and buildClientPortalSummary protect PII while surfacing care prescription and cashback', () => {
  assert.equal(detectMessageLanguage('Здравствуйте, сколько стоит мезотерапия?'), 'ru');
  assert.equal(detectMessageLanguage('Assalomu alaykum, yuz tozalash narxi qancha?'), 'uz');

  const customer: Customer = {
    id: 'c1',
    fullName: 'Kamola Usmanova',
    phone: '+998977008899',
    source: 'Instagram',
    skinType: 'Sezgir va quruq teri',
    carePrescription: 'Ertalab SPF 50+ krem, kechqurun Gialuron zardobi.',
    passportSeriesNumber: 'SECRET_PASSPORT_99',
    bonusPoints: 45000,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
  const portal = buildClientPortalSummary(customer, [], [], [], []);
  assert.equal(portal.customerName, 'Kamola Usmanova');
  assert.equal(portal.cashbackBalance, 45000);
  assert.equal(portal.carePrescription, 'Ertalab SPF 50+ krem, kechqurun Gialuron zardobi.');
  assert.equal('passportSeriesNumber' in portal, false);
});

test('parseAudioUploadDataUrl accepts browser codecs, video/webm containers, and rejects empty or unsafe payloads', () => {
  const opus = parseAudioUploadDataUrl('data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ==');
  assert.equal(opus.valid, true);
  assert.equal(opus.ext, 'webm');
  assert.equal(opus.mimeType, 'audio/webm');

  const safariMp4 = parseAudioUploadDataUrl('data:audio/mp4;codecs=mp4a.40.2;base64,AAAAIGZ0eXBNNEEgAAAAAGlzb21tcDQyAA==');
  assert.equal(safariMp4.valid, true);
  assert.equal(safariMp4.ext, 'm4a');

  const chromeVideoWebm = parseAudioUploadDataUrl('data:video/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ==');
  assert.equal(chromeVideoWebm.valid, true);
  assert.equal(chromeVideoWebm.ext, 'webm');

  assert.equal(parseAudioUploadDataUrl('data:audio/webm;base64,QQ==').valid, false);
  assert.equal(parseAudioUploadDataUrl('data:text/html;base64,PHNjcmlwdD4=').valid, false);
});

test('computeCustomerRfmProfiles identifies VIP active vs churn-risk clients and new leads accurately', () => {
  const customers: Customer[] = [
    {
      id: 'c_vip',
      fullName: 'Dilnoza',
      phone: '+998901234567',
      source: 'Instagram',
      bonusPoints: 120000,
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-12-09T00:00:00Z',
    },
    {
      id: 'c_risk',
      fullName: 'Madina',
      phone: '+998909876543',
      source: 'Telegram',
      bonusPoints: 30000,
      createdAt: '2026-08-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    },
    {
      id: 'c_new',
      fullName: 'Laylo',
      phone: '+998915554433',
      source: 'Web-sayt',
      bonusPoints: 0,
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
  ];
  const appts: Appointment[] = [
    {
      id: 'a1',
      customerId: 'c_vip',
      cosmetologistId: 'd1',
      serviceId: 's1',
      date: '2026-12-08',
      time: '10:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 4500000,
      paidAmount: 4500000,
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-08T10:00:00Z',
    },
    {
      id: 'a2',
      customerId: 'c_risk',
      cosmetologistId: 'd1',
      serviceId: 's1',
      date: '2026-10-15',
      time: '14:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 900000,
      paidAmount: 900000,
      paymentMethod: 'cash',
      payments: [],
      createdAt: '2026-10-15T14:00:00Z',
    },
  ];

  const profiles = computeCustomerRfmProfiles(customers, appts, [], [], '2026-12-11');
  const vip = profiles.find((p) => p.customerId === 'c_vip')!;
  const risk = profiles.find((p) => p.customerId === 'c_risk')!;
  const fresh = profiles.find((p) => p.customerId === 'c_new')!;

  assert.equal(vip.segment, 'VIP Faol');
  assert.equal(vip.churnRisk, 'low');
  assert.equal(risk.segment, 'Yo‘qotish xavfi');
  assert.equal(risk.churnRisk, 'high');
  assert.ok((risk.daysSinceLastVisit || 0) > 45);
  assert.equal(fresh.segment, 'Yangi');
  assert.equal(fresh.daysSinceLastVisit, null);
});

test('computeMonthRevenueForecast and 3-day post-treatment reminders calculate expected projections and care checkups', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      fullName: 'Kamola',
      phone: '+998901112233',
      source: 'Telegram',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const clinicServices: ClinicService[] = [
    { id: 's1', name: 'Piling', description: '', price: 600000, durationMinutes: 45, active: true },
  ];
  const appts: Appointment[] = [
    {
      id: 'a_done3',
      customerId: 'c1',
      cosmetologistId: 'd1',
      serviceId: 's1',
      date: '2026-12-08',
      time: '11:00',
      durationMinutes: 45,
      status: 'completed',
      totalAmount: 600000,
      paidAmount: 600000,
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-08T11:00:00Z',
    },
    {
      id: 'a_future',
      customerId: 'c1',
      cosmetologistId: 'd1',
      serviceId: 's1',
      date: '2026-12-18',
      time: '15:00',
      durationMinutes: 60,
      status: 'confirmed',
      totalAmount: 1000000,
      paidAmount: 200000,
      paymentMethod: 'cash',
      payments: [],
      createdAt: '2026-12-11T10:00:00Z',
    },
  ];
  const sales: StoreSale[] = [
    {
      id: 'sale_1',
      customerId: 'c1',
      sellerId: 'st1',
      items: [],
      subtotal: 400000,
      discountAmount: 0,
      totalAmount: 400000,
      paymentMethod: 'card',
      createdAt: '2026-12-10T12:00:00Z',
    },
  ];

  const forecast = computeMonthRevenueForecast(appts, [], sales, [], '2026-12-11');
  assert.equal(forecast.daysInMonth, 31);
  assert.equal(forecast.daysElapsed, 11);
  assert.equal(forecast.collectedMtd, 1200000);
  assert.equal(forecast.scheduledPipeline, 800000);
  assert.ok(forecast.projectedTotal >= forecast.collectedMtd + forecast.scheduledPipeline);

  let seq = 0;
  const rems = generateAutoReminders(
    { customers, appointments: appts, clinicServices, sales, existingReminders: [] },
    '2026-12-11',
    '2026-12-11T09:00:00Z',
    (p) => `${p}_${++seq}`,
  );
  assert.equal(rems.some((r) => r.triggerType === 'post_care_3d'), true);
});

test('validateSafeExternalUrl blocks loopback, private LAN, metadata IP, and non-HTTP protocols (SSRF check)', () => {
  assert.equal(validateSafeExternalUrl('https://api.amadeus.com/v2/shopping').valid, true);
  assert.equal(validateSafeExternalUrl('http://localhost:8080/gds').valid, false);
  assert.equal(validateSafeExternalUrl('http://127.0.0.1:3000/api').valid, false);
  assert.equal(validateSafeExternalUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateSafeExternalUrl('http://192.168.1.10/api').valid, false);
  assert.equal(validateSafeExternalUrl('http://10.0.0.5/api').valid, false);
  assert.equal(validateSafeExternalUrl('file:///etc/passwd').valid, false);
});

test('searchSmartGdsCatalog, applyMarkupPricing, and sanitizePnrInput produce accurate offers and PNR codes', () => {
  assert.equal(normalizeAirportCode('Toshkent (TAS)'), 'TAS');
  assert.equal(normalizeAirportCode('Istanbul'), 'IST');
  assert.equal(sanitizePnrInput(' x7-k9 m2! '), 'X7K9M2');

  const pricing = applyMarkupPricing(4000000, 8);
  assert.equal(pricing.estimatedCommissionUzs, 320000);
  assert.equal(pricing.recommendedSaleUzs, 4320000);

  const offers = searchSmartGdsCatalog({
    origin: 'TAS',
    destination: 'IST',
    departureDate: '2026-12-20',
    adults: 2,
    markupPercent: 10,
  });
  assert.ok(offers.length >= 3);
  assert.equal(offers[0].originCode, 'TAS');
  assert.equal(offers[0].destinationCode, 'IST');
  assert.equal(offers[0].sourceMode, 'catalog');
  assert.ok(offers[0].recommendedSaleUzs > offers[0].supplierCostUzs);
  assert.equal(
    offers[0].recommendedSaleUzs - offers[0].supplierCostUzs,
    offers[0].estimatedCommissionUzs,
  );
});

test('normalizeAmadeusOffers converts Amadeus Flight Offers v2 payload into SmartCRM offers', () => {
  const sampleAmadeus = {
    dictionaries: { carriers: { HY: 'Uzbekistan Airways' } },
    data: [
      {
        id: '1',
        numberOfBookableSeats: 5,
        price: { currency: 'USD', grandTotal: '400.00' },
        itineraries: [
          {
            duration: 'PT5H15M',
            segments: [
              {
                carrierCode: 'HY',
                number: '271',
                departure: { iataCode: 'TAS', at: '2026-12-20T08:40:00' },
                arrival: { iataCode: 'IST', at: '2026-12-20T11:55:00' },
              },
            ],
          },
        ],
        travelerPricings: [
          {
            fareDetailsBySegment: [
              { cabin: 'ECONOMY', includedCheckedBags: { weight: 23, weightUnit: 'KG' } },
            ],
          },
        ],
      },
    ],
  };

  const normalized = normalizeAmadeusOffers(sampleAmadeus, {
    origin: 'TAS',
    destination: 'IST',
    departureDate: '2026-12-20',
    markupPercent: 10,
    usdToUzsRate: 12500,
  });

  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].sourceMode, 'live_api');
  assert.equal(normalized[0].airline, 'Uzbekistan Airways');
  assert.equal(normalized[0].flightNumber, 'HY-271');
  assert.equal(normalized[0].duration, '5s 15d');
  assert.equal(normalized[0].supplierCostUzs, 5000000);
  assert.equal(normalized[0].estimatedCommissionUzs, 500000);
  assert.equal(normalized[0].recommendedSaleUzs, 5500000);
  assert.equal(normalized[0].baggage, '23 KG');
});

test('searchMultiOperatorTours queries 26 operators, applies $90 markup to $1208 Selfie Travel offer, and generates Telegram details + YouTube/Google URLs', () => {
  assert.ok(TOUR_OPERATORS.length >= 26);
  assert.ok(TOUR_OPERATORS.includes('Selfie Travel'));
  assert.ok(TOUR_OPERATORS.includes('Centrum Holidays'));
  assert.ok(TOUR_OPERATORS.includes('Easy Booking'));
  assert.ok(TOUR_OPERATORS.includes('Prestige'));

  const offers = searchMultiOperatorTours({
    country: 'Turkiya',
    departureCity: 'Toshkent (TAS)',
    departureDate: '2026-12-25',
    nights: 7,
    adults: 2,
    children: 0,
  });

  assert.ok(offers.length >= 20);
  const selfieOffer = offers.find(
    (o) => o.operatorName === 'Selfie Travel' && o.netPriceUsd === 1208,
  );
  assert.ok(selfieOffer, 'Should contain $1208 Selfie Travel package');

  const pricing = buildTourQuotePricing(selfieOffer.netPriceUsd, 90, 12850);
  assert.equal(pricing.netPriceUsd, 1208);
  assert.equal(pricing.markupUsd, 90);
  assert.equal(pricing.totalPriceUsd, 1298);
  assert.equal(pricing.totalPriceUzs, 1298 * 12850);

  const details = buildTourAutoDetails(selfieOffer, 90);
  assert.ok(details.descriptionUz.includes('Selfie Travel'));
  assert.ok(details.includedList.length >= 4);
  assert.ok(details.youtubeUrl.startsWith('https://www.youtube.com/results?search_query='));
  assert.ok(details.googleImagesUrl.startsWith('https://www.google.com/search?tbm=isch&q='));

  const fakeQuote: TourQuote = {
    id: 'tq_test_1',
    offerId: selfieOffer.id,
    customerName: 'Nigora Rahimova',
    customerPhone: '+998909887766',
    telegramUsername: '@nigora_r',
    operatorName: selfieOffer.operatorName,
    country: selfieOffer.country,
    resort: selfieOffer.resort,
    hotelName: selfieOffer.hotelName,
    stars: selfieOffer.stars,
    board: selfieOffer.board,
    roomType: selfieOffer.roomType,
    departureCity: selfieOffer.departureCity,
    departureDate: selfieOffer.departureDate,
    returnDate: selfieOffer.returnDate,
    nights: selfieOffer.nights,
    adults: selfieOffer.adults,
    children: selfieOffer.children,
    airline: selfieOffer.airline,
    flightSummary: selfieOffer.flightSummary,
    visaSummary: selfieOffer.visaSummary,
    netPriceUsd: pricing.netPriceUsd,
    markupUsd: pricing.markupUsd,
    totalPriceUsd: pricing.totalPriceUsd,
    totalPriceUzs: pricing.totalPriceUzs,
    imageUrl: selfieOffer.imageUrl,
    descriptionUz: details.descriptionUz,
    includedList: details.includedList,
    youtubeUrl: details.youtubeUrl,
    googleImagesUrl: details.googleImagesUrl,
    sentViaTelegram: true,
    createdBy: 'Javohir',
    createdAt: '2026-12-12T08:00:00Z',
  };
  const msg = formatTourTelegramMessage(fakeQuote, 'https://feyabusinesscrm.uz/?tour=tq_test_1');
  assert.ok(msg.includes('$1,298'));
  assert.ok(msg.includes('Selfie Travel'));
  assert.ok(msg.includes('https://feyabusinesscrm.uz/?tour=tq_test_1'));
});

test('generateAutoReminders emits 3-day advance debt, daily overdue debt, website debt, and 3-day clinic revisit Telegram reminders', () => {
  const customers: Customer[] = [
    {
      id: 'c_clinic',
      fullName: 'Dilnoza',
      phone: '+998901112233',
      telegramUsername: '@dilnoza_beauty',
      source: 'Instagram',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'c_web',
      fullName: 'Malika Web',
      phone: '+998909998877',
      telegramUsername: '@malika_shop',
      source: 'Web-sayt',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const clinicServices: ClinicService[] = [
    { id: 'srv1', name: 'Mezoterapiya', description: '', price: 950000, durationMinutes: 45, active: true },
  ];
  const appts: Appointment[] = [
    {
      id: 'a_3d',
      customerId: 'c_clinic',
      cosmetologistId: 'doc1',
      serviceId: 'srv1',
      date: '2026-12-10',
      time: '10:00',
      durationMinutes: 45,
      status: 'completed',
      totalAmount: 950000,
      paidAmount: 500000,
      dueDate: '2026-12-15', // 3 days from 2026-12-12
      nextVisitDate: '2026-12-15', // revisit in 3 days
      nextVisitNote: '2-bosqich mezoterapiya',
      paymentMethod: 'card',
      payments: [],
      createdAt: '2026-12-10T10:00:00Z',
    },
  ];

  // Unlinked website nasiya order overdue by 2 days from 2026-12-12
  const websiteOrders: WebsiteOrder[] = [
    {
      id: 'web_debt_1',
      type: 'sale',
      customerName: 'Malika Web',
      phone: '+998909998877',
      telegramUsername: '@malika_shop',
      productOrService: 'SPF 50+ va Gialuron',
      amount: 710000,
      paidAmount: 210000,
      debtAmount: 500000,
      dueDate: '2026-12-10', // Overdue by 2 days
      paymentMethod: 'nasiya',
      status: 'processing',
      sourceUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      customerId: 'c_web',
      createdAt: '2026-12-09T12:00:00Z',
      updatedAt: '2026-12-09T12:00:00Z',
    },
  ];

  let seq = 0;
  const day1 = generateAutoReminders(
    { customers, appointments: appts, clinicServices, sales: [], websiteOrders, existingReminders: [] },
    '2026-12-12',
    '2026-12-12T08:00:00Z',
    (p) => `${p}_${++seq}`,
  );

  const debt3d = day1.find((r) => r.triggerType === 'debt_3d');
  const revisit3d = day1.find((r) => r.triggerType === 'clinic_revisit_3d');
  const overdue1 = day1.find((r) => r.triggerType === 'debt_overdue_daily');

  assert.ok(debt3d, 'Should create 3-day advance debt reminder');
  assert.equal(debt3d.channel, 'Telegram');
  assert.equal(debt3d.telegramUsername, '@dilnoza_beauty');

  assert.ok(revisit3d, 'Should create 3-day advance clinic revisit Telegram reminder');
  assert.equal(revisit3d.channel, 'Telegram');
  assert.equal(revisit3d.telegramUsername, '@dilnoza_beauty');
  assert.ok(revisit3d.message.includes('@dilnoza_beauty'));

  assert.ok(overdue1, 'Should create daily overdue reminder for website order');
  assert.equal(overdue1.telegramUsername, '@malika_shop');

  // Running again on the SAME day must deduplicate; running on the NEXT day emits another daily overdue reminder
  const sameDayAgain = generateAutoReminders(
    { customers, appointments: appts, clinicServices, sales: [], websiteOrders, existingReminders: day1 },
    '2026-12-12',
    '2026-12-12T18:00:00Z',
    (p) => `${p}_${++seq}`,
  );
  assert.equal(sameDayAgain.filter((r) => r.triggerType === 'debt_overdue_daily').length, 0);

  const nextDay = generateAutoReminders(
    { customers, appointments: appts, clinicServices, sales: [], websiteOrders, existingReminders: day1 },
    '2026-12-13',
    '2026-12-13T08:00:00Z',
    (p) => `${p}_${++seq}`,
  );
  assert.equal(nextDay.filter((r) => r.triggerType === 'debt_overdue_daily').length, 1);
});

test('computeDailyOperationsReport & collectUnifiedDebts aggregate today clients and deduplicate website nasiya debts', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      fullName: 'Kamola',
      phone: '+998901234567',
      telegramUsername: '@kamola_uz',
      source: 'Telegram',
      createdAt: '2026-12-12T07:00:00Z',
      updatedAt: '2026-12-12T07:00:00Z',
    },
  ];
  const staff: StaffUser[] = [
    {
      id: 'st_cos1',
      username: 'nilufar_doc',
      email: 'n@crm.uz',
      fullName: 'Dr. Nilufar',
      role: 'cosmetologist',
      assignedModule: 'clinic',
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  const clinicServices: ClinicService[] = [
    { id: 'srv1', name: 'Biorevitalizatsiya', description: '', price: 1650000, durationMinutes: 60, active: true },
  ];
  const appointments: Appointment[] = [
    {
      id: 'a_today',
      customerId: 'c1',
      cosmetologistId: 'st_cos1',
      serviceId: 'srv1',
      date: '2026-12-12',
      time: '10:00',
      durationMinutes: 60,
      status: 'confirmed',
      totalAmount: 1650000,
      paidAmount: 650000,
      dueDate: '2026-12-14',
      paymentMethod: 'card',
      payments: [{ id: 'p1', amount: 650000, method: 'card', paidAt: '2026-12-12T10:00:00Z' }],
      createdAt: '2026-12-12T08:00:00Z',
    },
    {
      id: 'a_revisit_today',
      customerId: 'c1',
      cosmetologistId: 'st_cos1',
      serviceId: 'srv1',
      date: '2026-12-01',
      time: '10:00',
      durationMinutes: 60,
      status: 'completed',
      totalAmount: 550000,
      paidAmount: 550000,
      nextVisitDate: '2026-12-12',
      paymentMethod: 'cash',
      payments: [{ id: 'p2', amount: 550000, method: 'cash', paidAt: '2026-12-01T10:00:00Z' }],
      createdAt: '2026-12-01T10:00:00Z',
    },
  ];

  // Linked WebsiteOrder + StoreSale must count only ONCE
  const sales: StoreSale[] = [
    {
      id: 'sale_linked',
      customerId: 'c1',
      sellerId: 'st_cos1',
      items: [{ productId: 'p1', productName: 'SPF 50+', qty: 1, unitPrice: 500000, discountPercent: 0, lineTotal: 500000 }],
      subtotal: 500000,
      discountAmount: 0,
      totalAmount: 500000,
      paidAmount: 200000,
      dueDate: '2026-12-10',
      paymentMethod: 'card',
      createdAt: '2026-12-12T11:00:00Z',
    },
  ];
  const websiteOrders: WebsiteOrder[] = [
    {
      id: 'web_linked',
      type: 'sale',
      customerName: 'Kamola',
      phone: '+998901234567',
      telegramUsername: '@kamola_uz',
      productOrService: 'SPF 50+',
      amount: 500000,
      paidAmount: 200000,
      debtAmount: 300000,
      dueDate: '2026-12-10',
      paymentMethod: 'nasiya',
      status: 'processing',
      sourceUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      customerId: 'c1',
      linkedSaleId: 'sale_linked',
      createdAt: '2026-12-12T11:00:00Z',
      updatedAt: '2026-12-12T11:00:00Z',
    },
  ];

  const report = computeDailyOperationsReport(
    { customers, clinicServices, appointments, sales, tickets: [], websiteOrders, staff, tourQuotes: [] },
    '2026-12-12',
  );

  // Today clients: clinic appt + clinic revisit + website linked sale = 3 records (no duplicate website row)
  assert.equal(report.todayClients.length, 3);
  assert.equal(report.todayClients.some((c) => c.category === 'revisit'), true);
  assert.equal(report.todayClients.some((c) => c.category === 'website'), true);

  // Debts: 1,000,000 clinic + 300,000 website (counted once) = 1,300,000
  assert.equal(report.debts.length, 2);
  assert.equal(report.totalActiveDebt, 1300000);
  assert.equal(report.websiteDebtTotal, 300000);
  assert.equal(report.overdueCount, 1);
  assert.equal(report.overdueTotal, 300000);
  assert.equal(report.dueSoonCount, 1);
  assert.equal(report.dueSoonTotal, 1000000);
  assert.equal(report.todayRevenueUzs, 850000); // 650k clinic + 200k website paid today

  const fin = computeFinanceSummary(appointments, [], sales, [], undefined, websiteOrders);
  assert.equal(fin.totalDebt, 1300000);
  assert.equal(fin.websiteDebt, 300000);

  const portal = buildClientPortalSummary(customers[0], appointments, clinicServices, staff, sales, websiteOrders);
  assert.equal(portal.remainingDebt, 1300000);
});

test('verifySuperAdminGmailAuth accepts any verified @gmail.com ONLY with exact admin login and verified password', () => {
  const superAdmin: StaffUser = {
    id: 'st_super',
    username: 'admin',
    email: 'aexperbook@gmail.com',
    fullName: 'Farangiz Super Admin',
    role: 'super_admin',
    assignedModule: 'all',
    active: true,
    createdAt: '2026-12-01T00:00:00Z',
  };

  assert.equal(isValidGmailAddress('anyone.new@gmail.com'), true);
  assert.equal(isValidGmailAddress('user@yahoo.com'), false);

  // Any verified @gmail.com + exact admin login + matching password => allowed
  assert.equal(verifySuperAdminGmailAuth(superAdmin, 'other.admin@gmail.com', true, 'admin', true).allowed, true);
  // Wrong password => blocked even with verified Gmail
  assert.equal(verifySuperAdminGmailAuth(superAdmin, 'other.admin@gmail.com', true, 'admin', false).allowed, false);
  // Wrong login => blocked even with verified Gmail and true password flag
  assert.equal(verifySuperAdminGmailAuth(superAdmin, 'other.admin@gmail.com', true, 'superadmin', true).allowed, false);
  assert.equal(verifySuperAdminGmailAuth(superAdmin, 'other.admin@gmail.com', true, 'nilufar_doc', true).allowed, false);
  // Non-Gmail email => blocked
  assert.equal(verifySuperAdminGmailAuth(superAdmin, 'boss@mail.ru', true, 'admin', true).allowed, false);
});

test('ingestWebsiteOrderPayload normalizes ShipNative admin aliases and debtAmount fields', () => {
  const staff: StaffUser[] = [
    {
      id: 'st_store',
      username: 'sotuvchi',
      email: 's@feya.uz',
      fullName: 'Gulnoza',
      role: 'store_seller',
      assignedModule: 'store',
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  const res = ingestWebsiteOrderPayload(
    {
      id: 'ship_9001',
      type: 'debt',
      fullName: 'Dilrabo Xakimova',
      phoneNumber: '+998912223344',
      telegram: 'dilrabo_beauty',
      productName: 'Lazer + SPF 50+ to‘plam',
      total: 800000,
      debtAmount: 350000,
      debtDueDate: '2026-12-20',
      sourceUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
    },
    {
      customers: [],
      products: [],
      staff,
      existingOrders: [],
      defaultSiteUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      nowIso: '2026-12-12T10:00:00Z',
      generateId: (p) => `${p}_1`,
    },
  );
  assert.equal(res.status, 'created');
  if (res.status === 'created') {
    assert.equal(res.order.customerName, 'Dilrabo Xakimova');
    assert.equal(res.order.telegramUsername, '@dilrabo_beauty');
    assert.equal(res.order.amount, 800000);
    assert.equal(res.order.paidAmount, 450000);
    assert.equal(res.order.debtAmount, 350000);
    assert.equal(res.order.dueDate, '2026-12-20');
  }
});

test('kosmetika ShipNative order with visitDate & message triggers 3-day Telegram reminder and shows in daily report', () => {
  const staff: StaffUser[] = [
    {
      id: 'st_cos',
      username: 'nilufar_doc',
      email: 'n@feya.uz',
      fullName: 'Dr. Nilufar',
      role: 'cosmetologist',
      assignedModule: 'clinic',
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  const res = ingestWebsiteOrderPayload(
    {
      externalOrderId: 'kosm_77',
      type: 'inquiry',
      customerName: 'Zulfiya Ergasheva',
      phone: '+998931112233',
      telegram: '@zulfiya_derma',
      productOrService: 'Mezoterapiya + SPF 50+',
      amount: 750000,
      paidAmount: 250000,
      dueDate: '2026-12-15',
      visitDate: '2026-12-14',
      message: 'Soat 14:00 da qabulga yozilmoqchiman',
      sourceUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
    },
    {
      customers: [],
      products: [],
      staff,
      existingOrders: [],
      defaultSiteUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
      nowIso: '2026-12-12T09:00:00Z',
      generateId: (p) => `${p}_k1`,
    },
  );

  assert.equal(res.status, 'created');
  if (res.status === 'created') {
    assert.equal(res.order.visitDate, '2026-12-14');
    assert.equal(res.order.notes, 'Soat 14:00 da qabulga yozilmoqchiman');

    const rems = generateAutoReminders(
      {
        customers: res.newCustomer ? [res.newCustomer] : [],
        appointments: [],
        clinicServices: [],
        sales: [],
        websiteOrders: [res.order],
        existingReminders: [],
      },
      '2026-12-12',
      '2026-12-12T09:00:00Z',
      (p) => `${p}_r1`,
    );
    const visitRem = rems.find((r) => r.triggerType === 'clinic_revisit_3d');
    assert.ok(visitRem);
    assert.equal(visitRem?.telegramUsername, '@zulfiya_derma');
    assert.equal(visitRem?.dueDate, '2026-12-14');

    const dayReport = computeDailyOperationsReport(
      {
        customers: res.newCustomer ? [res.newCustomer] : [],
        clinicServices: [],
        appointments: [],
        sales: [],
        tickets: [],
        websiteOrders: [res.order],
        staff,
        tourQuotes: [],
      },
      '2026-12-14',
    );
    assert.equal(dayReport.todayClients.some((c) => c.customerName === 'Zulfiya Ergasheva' && c.category === 'revisit'), true);
  }
});

test('searchMultiOperatorTours supports free-text destinations and returns tickets from all 32 Uzbekistan tour companies', () => {
  assert.ok(TOUR_OPERATORS.length >= 32);

  // Free-text resort alias ("Kemer") resolves to Turkiya
  const kemerOffers = searchMultiOperatorTours({ country: 'Kemer' });
  assert.ok(kemerOffers.some((o) => o.country === 'Turkiya'));

  // Custom free-text destination ("Parij") dynamically builds offers + tickets
  const parisOffers = searchMultiOperatorTours({ country: 'Parij' });
  assert.ok(parisOffers.length >= 10);
  assert.ok(parisOffers.some((o) => o.country === 'Parij'));

  // Ticket-only mode covers all 32 Uzbekistan tour operators with flight numbers and baggage
  const ticketsOnly = searchMultiOperatorTours({
    country: 'Turkiya',
    searchMode: 'ticket_only',
  });
  assert.equal(ticketsOnly.length, TOUR_OPERATORS.length);
  assert.ok(ticketsOnly.every((o) => o.offerKind === 'ticket' && Boolean(o.flightNumber) && Boolean(o.baggage)));
});

test('callAnalytics formats duration, evaluates talk-listen imbalance, and computes seller/customer analytics', () => {
  assert.equal(formatCallDurationDetailedUz(619), '10 daqiqa-yu 19 soniya');
  assert.equal(formatCallDurationDetailedUz(120), '2 daqiqa');
  assert.equal(classifyVoiceTone(94).label, 'Juda ijobiy va professional');

  const imbalance = evaluateTalkBalance(74, 26);
  assert.equal(imbalance.isBalanced, false);
  assert.equal(imbalance.sellerPercent, 74);
  assert.equal(imbalance.clientPercent, 26);
  assert.ok(imbalance.shortcoming.includes('74%'));
  assert.ok(imbalance.shortcoming.includes('26%'));
  assert.ok(imbalance.shortcoming.toLowerCase().includes('mijozni gapirtirish'));

  const normalized = normalizeCallAiAnalysis({
    overallScore: 79.44,
    voiceToneScore: 94,
    speechClarityPercent: 91,
    sellerTalkPercent: 74,
    clientTalkPercent: 26,
    outcomeStatus: 'muvaffaqiyatli',
    customerFocusPoints: ['Mijoz narx va muddat bo‘yicha aniqlik kutyapti'],
  });
  assert.equal(normalized.overallScore, 79.4);
  assert.equal(normalized.voiceToneLabel, 'Juda ijobiy va professional');
  assert.equal(normalized.outcomeLabel, 'Muvaffaqiyatli yakunlandi');

  const recordings: VoiceRecording[] = [
    {
      id: 'v1',
      customerId: 'c1',
      customerName: 'Dilnoza Karimova',
      staffId: 'st_op',
      staffName: 'Sotuvchi Jamshid',
      staffRole: 'operator',
      businessModule: 'travel',
      speakerType: 'both',
      channel: 'mic_recording',
      audioUrl: '',
      durationSeconds: 619,
      clientText: 'Narxi qancha?',
      staffText: 'Assalomu alaykum...',
      callOutcome: 'Muvaffaqiyatli yakunlandi',
      aiAnalysis: normalized,
      createdAt: '2026-12-13T09:00:00Z',
    },
    {
      id: 'v2',
      customerId: 'c2',
      customerName: 'Madina Tursunova',
      staffId: 'st_cos',
      staffName: 'Dr. Nilufar',
      staffRole: 'cosmetologist',
      businessModule: 'clinic',
      speakerType: 'both',
      channel: 'mic_recording',
      audioUrl: '',
      durationSeconds: 300,
      clientText: 'Qachon kelaman?',
      staffText: 'Payshanba kuni soat 11:00 da',
      callOutcome: 'Muvaffaqiyatli yakunlandi',
      aiAnalysis: normalizeCallAiAnalysis({
        overallScore: 88,
        voiceToneScore: 92,
        speechClarityPercent: 95,
        sellerTalkPercent: 48,
        clientTalkPercent: 52,
        outcomeStatus: 'muvaffaqiyatli',
        customerFocusPoints: ['Allergiya tarixi tekshirildi'],
      }),
      createdAt: '2026-12-13T10:00:00Z',
    },
  ];

  // Permissions: seller sees own calls; ROP, Manager & Super Admin see all calls
  assert.equal(hasRolePermission('operator', 'view_voice_recordings'), true);
  assert.equal(hasRolePermission('operator', 'view_all_voice_recordings'), false);
  assert.equal(hasRolePermission('rop', 'view_voice_recordings'), true);
  assert.equal(hasRolePermission('rop', 'view_all_voice_recordings'), true);
  assert.equal(hasRolePermission('super_admin', 'view_all_voice_recordings'), true);

  assert.equal(filterVisibleVoiceRecordings(recordings, { id: 'st_op', role: 'operator' }).length, 1);
  assert.equal(filterVisibleVoiceRecordings(recordings, { id: 'st_rop', role: 'rop' }).length, 2);
  assert.equal(filterVisibleVoiceRecordings(recordings, { id: 'st_super', role: 'super_admin' }).length, 2);

  const bySeller = aggregateCallAnalyticsBySeller(recordings);
  assert.equal(bySeller.length, 2);
  const jamshidRow = bySeller.find((r) => r.staffId === 'st_op');
  assert.ok(jamshidRow);
  assert.equal(jamshidRow?.avgOverallScore, 79.4);
  assert.equal(jamshidRow?.imbalanceCount, 1);

  const byCustomer = aggregateCallAnalyticsByCustomer(recordings);
  assert.equal(byCustomer.length, 2);
  assert.equal(byCustomer[0].customerName, 'Madina Tursunova');
  assert.equal(byCustomer[1].focusPoints[0], 'Mijoz narx va muddat bo‘yicha aniqlik kutyapti');
});

test('parseUzbekDebtDueDate parses Uzbek month phrases, dotted dates, ISO dates, and falls back +7 days', () => {
  assert.equal(parseUzbekDebtDueDate('13 dekabrda beradi', '2026-12-06'), '2026-12-13');
  assert.equal(parseUzbekDebtDueDate('2026-12-25 gacha', '2026-12-10'), '2026-12-25');
  assert.equal(parseUzbekDebtDueDate('19.12.2026 da tolaydi', '2026-12-10'), '2026-12-19');
  assert.equal(parseUzbekDebtDueDate('15 yanvarda yopadi', '2026-12-20'), '2027-01-15');
  assert.equal(parseUzbekDebtDueDate('', '2026-12-10'), '2026-12-17');
});

test('normalizeShipNativePortalData normalizes live debts, orders without phones, applications with treatment names, standalone cash IN/OUT, and USD/UZS tickets', () => {
  const batch = normalizeShipNativePortalData(
    'primary',
    'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
    {
      treatments: [
        { id: 'tr_uuid_1', data: { name: 'Biorevitalizatsiya' } },
      ],
      cash: {
        debts: [
          { client_key: 'shaxnoza_k', client_name: 'SHAXNOZA KOSMETOLOG', owes: 450000, last_at: '2026-12-06T10:00:00Z' },
          { client_key: 'zero_client', client_name: 'Closed', owes: 0 },
        ],
        entries: [
          { id: 'e_debt_1', kind: 'debt', client_key: 'shaxnoza_k', client_name: 'SHAXNOZA KOSMETOLOG', note: '13 dekabrda beradi', at: '2026-12-06T10:00:00Z' },
          { id: 'e_in_linked', kind: 'in', amount: 300000, method: 'cash', record_id: 'ord_1', client_name: 'Farangiz', at: '2026-12-13T09:00:00Z' },
          { id: 'e_in_free', kind: 'in', amount: 250000, method: 'cash', category: 'Kassa kirimi', note: 'Naqd kirim', client_name: 'Dilnoza', at: '2026-12-13T11:00:00Z' },
          { id: 'e_out_1', kind: 'out', amount: 180000, category: 'Djolis firmasiga', note: 'Tovar tolovi', by: 'Admin', at: '2026-12-13T12:00:00Z' },
        ],
      },
      orders: [
        { id: 'ord_1', code: '101', created_at: '2026-12-13T09:00:00Z', data: { client_name: 'Farangiz', phone: '', items: 'Krem SPF 50', total: 300000, status: 'completed' } },
      ],
      applications: [
        { id: 'app_1', created_at: '2026-12-13T08:00:00Z', data: { client_name: 'sojida', phone: '+998901234567', treatment: 'tr_uuid_1', preferred_at: '2026-12-16', status: 'new' } },
      ],
      tickets: [
        { id: 'tkt_1', created_at: '2026-12-13T10:00:00Z', data: { client_name: 'Ro‘za', phone: '+998905556677', route: 'URGANCH-JIDDA', currency: 'usd', price: 600, cost: 520, holat: 'paid', flight: 'Centrum Air' } },
        { id: 'tkt_2', created_at: '2026-12-13T10:30:00Z', data: { client_name: 'Ali', phone: '+998907778899', route: 'TAS-DXB', currency: 'uzs', price: 3200000, cost: 2900000, holat: 'booked', flight: 'FlyDubai' } },
      ],
    },
    { usdToUzsRate: 12850, nowIso: '2026-12-13T12:00:00Z' },
  );

  // Active debt
  const debtPayload = batch.websitePayloads.find((p) => p.externalOrderId === 'sn_debt_primary_shaxnoza_k');
  assert.ok(debtPayload);
  assert.equal(debtPayload.debtAmount, 450000);
  assert.equal(debtPayload.dueDate, '2026-12-13');
  assert.equal(debtPayload.allowMissingPhone, true);
  assert.equal(batch.activeDebtExternalIds.size, 1);

  // Order without phone is accepted cleanly
  const ordPayload = batch.websitePayloads.find((p) => p.externalOrderId === 'sn_ord_primary_ord_1');
  assert.ok(ordPayload);
  assert.equal(ordPayload.customerName, 'Farangiz');
  assert.equal(ordPayload.amount, 300000);

  // Application resolves treatment UUID & preferred_at -> visitDate
  const appPayload = batch.websitePayloads.find((p) => p.externalOrderId === 'sn_app_primary_app_1');
  assert.ok(appPayload);
  assert.equal(appPayload.productOrService, 'Biorevitalizatsiya');
  assert.equal(appPayload.visitDate, '2026-12-16');

  // Standalone cash IN included, linked record_id cash IN deduplicated
  assert.equal(batch.websitePayloads.some((p) => p.externalOrderId === 'sn_cashin_primary_e_in_free'), true);
  assert.equal(batch.websitePayloads.some((p) => p.externalOrderId === 'sn_cashin_primary_e_in_linked'), false);

  // Expense with module inference ('store' for Djolis)
  assert.equal(batch.expenses.length, 1);
  assert.equal(batch.expenses[0].externalId, 'sn_exp_primary_e_out_1');
  assert.equal(batch.expenses[0].module, 'store');
  assert.equal(batch.expenses[0].amount, 180000);

  // Tickets USD & UZS conversion
  assert.equal(batch.tickets.length, 2);
  assert.equal(batch.tickets[0].origin, 'URGANCH');
  assert.equal(batch.tickets[0].destination, 'JIDDA');
  assert.equal(batch.tickets[0].salePrice, 600 * 12850);
  assert.equal(batch.tickets[0].commission, 80 * 12850);
  assert.equal(batch.tickets[0].status, 'issued');
  assert.equal(batch.tickets[1].salePrice, 3200000);
  assert.equal(batch.tickets[1].status, 'booked');
});

test('computeMonthRevenueForecast includes unlinked websiteOrders and matches computeFinanceSummary collectedMtd', () => {
  const sales: StoreSale[] = [
    {
      id: 'sale_linked_1',
      customerId: 'c1',
      sellerId: 'st1',
      items: [],
      subtotal: 400000,
      discountAmount: 0,
      totalAmount: 400000,
      paidAmount: 250000,
      paymentMethod: 'cash',
      createdAt: '2026-12-13T10:00:00Z',
    },
  ];
  const websiteOrders: WebsiteOrder[] = [
    {
      id: 'wo_linked',
      type: 'sale',
      customerName: 'Linked Buyer',
      phone: '+998901111111',
      productOrService: 'Krem',
      amount: 400000,
      paidAmount: 250000,
      debtAmount: 150000,
      paymentMethod: 'cash',
      status: 'completed',
      sourceUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      linkedSaleId: 'sale_linked_1',
      createdAt: '2026-12-13T10:00:00Z',
      updatedAt: '2026-12-13T10:00:00Z',
    },
    {
      id: 'wo_standalone',
      type: 'sale',
      customerName: 'Website Cash Buyer',
      phone: '',
      productOrService: 'Kassa kirimi',
      amount: 550000,
      paidAmount: 550000,
      debtAmount: 0,
      paymentMethod: 'cash',
      status: 'completed',
      sourceUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
      createdAt: '2026-12-13T12:00:00Z',
      updatedAt: '2026-12-13T12:00:00Z',
    },
  ];

  const mtdSummary = computeFinanceSummary([], [], sales, [], '2026-12', websiteOrders);
  const forecast = computeMonthRevenueForecast([], [], sales, [], '2026-12-13', websiteOrders);
  assert.equal(forecast.collectedMtd, mtdSummary.totalRevenue);
  assert.equal(forecast.collectedMtd, 800000); // 250k + 550k (linked order not double-counted)
});

test('computeDailyRegisterExpectation counts website cash receipts without double-counting linkedSaleId and uses sales.paidAmount', () => {
  const sales: StoreSale[] = [
    {
      id: 'sale_partial',
      customerId: 'c1',
      sellerId: 'st1',
      items: [],
      subtotal: 600000,
      discountAmount: 0,
      totalAmount: 600000,
      paidAmount: 200000, // Partial cash paid
      paymentMethod: 'cash',
      createdAt: '2026-12-13T09:00:00Z',
    },
  ];
  const websiteOrders: WebsiteOrder[] = [
    {
      id: 'w_dup',
      type: 'sale',
      customerName: 'Linked',
      phone: '+998901234567',
      productOrService: 'Serum',
      amount: 600000,
      paidAmount: 200000,
      debtAmount: 400000,
      paymentMethod: 'cash',
      status: 'processing',
      sourceUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      linkedSaleId: 'sale_partial',
      createdAt: '2026-12-13T09:00:00Z',
      updatedAt: '2026-12-13T09:00:00Z',
    },
    {
      id: 'w_cash_only',
      type: 'sale',
      customerName: 'Dilnoza',
      phone: '',
      productOrService: 'Kassa kirimi',
      amount: 350000,
      paidAmount: 350000,
      debtAmount: 0,
      paymentMethod: 'cash',
      status: 'completed',
      sourceUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      createdAt: '2026-12-13T11:00:00Z',
      updatedAt: '2026-12-13T11:00:00Z',
    },
    {
      id: 'w_online_card',
      type: 'sale',
      customerName: 'Farangiz',
      phone: '',
      productOrService: 'Krem',
      amount: 300000,
      paidAmount: 300000,
      debtAmount: 0,
      paymentMethod: 'online',
      status: 'completed',
      sourceUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
      createdAt: '2026-12-13T13:00:00Z',
      updatedAt: '2026-12-13T13:00:00Z',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'exp_today',
      module: 'store',
      title: 'Kuryer',
      amount: 50000,
      date: '2026-12-13',
      createdBy: 'Admin',
      createdAt: '2026-12-13T14:00:00Z',
    },
  ];

  const reg = computeDailyRegisterExpectation([], sales, expenses, '2026-12-13', websiteOrders);
  assert.equal(reg.expectedCash, 500000); // (200k partial cash + 350k standalone web cash) - 50k expense
  assert.equal(reg.cardTotal, 300000); // online website order
  assert.equal(reg.expensesCash, 50000);
});

test('extractGeminiJsonObject strips markdown fences and parseAiChatPayload falls back to plain text', async () => {
  const { extractGeminiJsonObject, normalizeAiModule, parseAiChatPayload } = await import('./crmRules.ts');
  const fenced = '```json\n{"reply":"Salom!","detectedLang":"uz","module":"travel"}\n```';
  const parsed = extractGeminiJsonObject<{ reply: string; detectedLang: string; module: string }>(fenced);
  assert.ok(parsed);
  assert.equal(parsed.reply, 'Salom!');
  assert.equal(normalizeAiModule(parsed.module), 'travel');
  assert.equal(normalizeAiModule('store'), 'store');
  assert.equal(normalizeAiModule('unknown'), 'clinic');
  assert.equal(extractGeminiJsonObject('not valid json'), null);

  const structured = parseAiChatPayload(fenced, 'uz');
  assert.ok(structured);
  assert.equal(structured.reply, 'Salom!');
  assert.equal(structured.module, 'travel');

  const plainText = parseAiChatPayload('Assalomu alaykum, qabulga yozilish uchun raqamingizni qoldiring.', 'uz');
  assert.ok(plainText);
  assert.equal(plainText.detectedLang, 'uz');
  assert.ok(plainText.reply.includes('Assalomu alaykum'));

  assert.equal(parseAiChatPayload('{"broken": ', 'uz'), null);
  assert.equal(parseAiChatPayload('   ', 'uz'), null);
});

test('COMPANY_MOTTO includes by Xojayeva and collectUnifiedDebts preserves websiteOrderId for linked website debts', async () => {
  const { COMPANY_MOTTO } = await import('./i18n.ts');
  assert.equal(
    COMPANY_MOTTO,
    'Bizning qadriyatimiz — halol xizmat, to‘g‘ri so‘z va mijoz ishonchi! by Xojayeva',
  );

  const debts = collectUnifiedDebts(
    {
      customers: [{ id: 'c1', fullName: 'Malika', phone: '+998901234567', source: 'Web-sayt', createdAt: '2026-12-10', updatedAt: '2026-12-10' }],
      appointments: [],
      sales: [
        {
          id: 'sale_web_1',
          customerId: 'c1',
          sellerId: 'st1',
          items: [{ productId: 'p1', productName: 'SPF', qty: 1, unitPrice: 300000, discountPercent: 0, lineTotal: 300000 }],
          subtotal: 300000,
          discountAmount: 0,
          totalAmount: 300000,
          paidAmount: 100000,
          dueDate: '2026-12-15',
          paymentMethod: 'card',
          createdAt: '2026-12-10T10:00:00Z',
        },
      ],
      websiteOrders: [
        {
          id: 'web_ord_1',
          type: 'sale',
          customerName: 'Malika',
          phone: '+998901234567',
          productOrService: 'SPF',
          amount: 300000,
          paidAmount: 100000,
          debtAmount: 200000,
          dueDate: '2026-12-15',
          paymentMethod: 'nasiya',
          status: 'processing',
          sourceUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
          customerId: 'c1',
          linkedSaleId: 'sale_web_1',
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-10T10:00:00Z',
        },
      ],
    },
    '2026-12-14',
  );
  assert.equal(debts.length, 1);
  assert.equal(debts[0].kind, 'website');
  assert.equal(debts[0].entityId, 'sale_web_1');
  assert.equal(debts[0].websiteOrderId, 'web_ord_1');
});

test('normalizeHandle preserves Telegram invite links while normalizing standard handles', () => {
  assert.equal(normalizeHandle('https://t.me/+YH9pYqM3O0lmOTEy'), 'https://t.me/+YH9pYqM3O0lmOTEy');
  assert.equal(normalizeHandle('t.me/+YH9pYqM3O0lmOTEy'), 'https://t.me/+YH9pYqM3O0lmOTEy');
  assert.equal(normalizeHandle('https://t.me/feya_travell'), '@feya_travell');
  assert.equal(normalizeHandle('feya.travel.uz'), '@feya.travel.uz');
});

test('removeDemoSeedCustomersFromState strips AI seed records and preserves real customer records', async () => {
  const { removeDemoSeedCustomersFromState } = await import('./crmRules.ts');
  const cleaned = removeDemoSeedCustomersFromState({
    staff: [],
    customers: [
      { id: 'cust_1', fullName: 'Dilnoza Saidova', phone: '+998901112233', source: 'Instagram', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'web_seed_1', fullName: 'Seed Web', phone: '+998901112234', source: 'Web-sayt', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'cust_real_88', fullName: 'Madina Karimova', phone: '+998909998877', source: 'Telegram', createdAt: '2026-02-01', updatedAt: '2026-02-01' },
    ],
    clinicServices: [],
    categories: [],
    appointments: [
      { id: 'appt_1', customerId: 'cust_1', serviceId: 'srv_1', cosmetologistId: 'st1', date: '2026-01-01', time: '10:00', durationMinutes: 60, status: 'scheduled', totalAmount: 100, paidAmount: 0, paymentMethod: 'cash', payments: [], createdAt: '2026-01-01' },
      { id: 'appt_real_1', customerId: 'cust_real_88', serviceId: 'srv_1', cosmetologistId: 'st1', date: '2026-02-01', time: '10:00', durationMinutes: 60, status: 'scheduled', totalAmount: 100, paidAmount: 0, paymentMethod: 'cash', payments: [], createdAt: '2026-02-01' },
    ],
    products: [],
    sales: [],
    stockMovements: [],
    tickets: [],
    expenses: [],
    tasks: [],
    leads: [],
    communications: [],
    reminders: [],
    notifications: [],
    shiftClosings: [],
    auditLogs: [],
    voiceRecordings: [],
    tourQuotes: [],
    websiteOrders: [],
    settings: {} as never,
  });
  assert.deepEqual(cleaned.customers.map((c) => c.id), ['cust_real_88']);
  assert.deepEqual(cleaned.appointments.map((a) => a.id), ['appt_real_1']);
});

test('mergeByIdIdempotent deduplicates repeated IDs and stripUndefinedDeep cleans undefined fields', async () => {
  const { mergeByIdIdempotent, stripUndefinedDeep } = await import('./crmRules.ts');
  const merged = mergeByIdIdempotent(
    [{ id: 'a', val: 1 }, { id: 'b', val: 2 }],
    [{ id: 'b', val: 20 }, { id: 'c', val: 3 }],
  );
  assert.deepEqual(merged, [
    { id: 'a', val: 1 },
    { id: 'b', val: 20 },
    { id: 'c', val: 3 },
  ]);

  const stripped = stripUndefinedDeep({
    a: 1,
    b: undefined,
    nested: { x: 'ok', y: undefined },
    list: [{ k: 1, z: undefined }],
  });
  assert.deepEqual(stripped, {
    a: 1,
    nested: { x: 'ok' },
    list: [{ k: 1 }],
  });
});

test('ingestWebsiteOrderPayload creates clean new customer instead of fallback cust_1 when phone is missing', () => {
  let seq = 100;
  const result = ingestWebsiteOrderPayload(
    {
      customerName: 'Yangi Mijoz',
      allowMissingPhone: true,
      productOrService: 'Konsultatsiya',
      amount: 0,
    },
    {
      customers: [],
      products: [],
      staff: [],
      existingOrders: [],
      defaultSiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      nowIso: '2026-12-15T10:00:00Z',
      generateId: (prefix) => `${prefix}_${++seq}`,
    },
  );
  assert.equal(result.status, 'created');
  if (result.status === 'created') {
    assert.notEqual(result.order.customerId, 'cust_1');
    assert.ok(result.newCustomer);
    assert.equal(result.order.customerId, result.newCustomer?.id);
  }
});

test('removeAllDemoSamplesFromState removes AI sample staff/catalog/expenses while keeping super_admin and real ShipNative sales', async () => {
  const { removeAllDemoSamplesFromState } = await import('./crmRules.ts');
  const cleaned = removeAllDemoSamplesFromState({
    staff: [
      { id: 'st_super', username: 'admin', email: 'aexperbook@gmail.com', fullName: 'Feya Super Admin', role: 'super_admin', assignedModule: 'all', baseSalary: 0, commissionRatePercent: 0, active: true, createdAt: '2026-01-01' },
      { id: 'st_cos1', username: 'nilufar_doc', email: 'nilufar@example.com', fullName: 'Dr. Nilufar Rashidova', role: 'cosmetologist', assignedModule: 'clinic', baseSalary: 3500000, commissionRatePercent: 35, active: true, createdAt: '2026-01-01' },
      { id: 'st_store1', username: 'sevara_store', email: 'sevara@example.com', fullName: 'Sevara Alimova', role: 'store_seller', assignedModule: 'store', baseSalary: 2500000, commissionRatePercent: 12, active: true, createdAt: '2026-01-01' },
    ],
    customers: [
      { id: 'cust_real_1', fullName: 'Qunduz', phone: '+998907004502', source: 'Web-sayt', createdAt: '2026-12-01', updatedAt: '2026-12-01' },
    ],
    clinicServices: [{ id: 'srv_1', name: 'Mezoterapiya', description: '', price: 950000, durationMinutes: 45, active: true }],
    categories: [{ id: 'cat_4', name: 'Zardoblar', description: '' }],
    products: [{ id: 'prod_1', name: 'Gialuron zardobi 30ml', categoryId: 'cat_4', brand: 'SmartCare', description: '', purchasePrice: 100, salePrice: 200, discountPercent: 0, sku: 'S1', arrivalDate: '2026-01-01', stockQty: 5, lowStockThreshold: 2, active: true, createdAt: '2026-01-01' }],
    stockMovements: [{ id: 'stk_1', productId: 'prod_1', type: 'in', quantity: 5, note: '', actorName: 'Admin', createdAt: '2026-01-01' }],
    appointments: [],
    sales: [{ id: 'sale_real_1', customerId: 'cust_real_1', sellerId: 'st_store1', items: [{ productId: 'web_order_item', productName: 'Disport', qty: 1, unitPrice: 100000, discountPercent: 0, lineTotal: 100000 }], subtotal: 100000, discountAmount: 0, totalAmount: 100000, paidAmount: 100000, paymentMethod: 'cash', createdAt: '2026-12-10' }],
    tickets: [],
    expenses: [
      { id: 'exp_1', module: 'clinic', title: 'Sample expense', amount: 100, date: '2026-12-10', createdBy: 'Aziza Rustamova', createdAt: '2026-12-10' },
      { id: 'exp_real_1', module: 'store', title: 'Taxsi uchun (Kosmetika Admin)', amount: 50000, date: '2026-12-10', createdBy: 'Kosmetika Admin', createdAt: '2026-12-10' },
    ],
    tasks: [],
    leads: [{ id: 'lead_real_1', fullName: 'Dilfuza', phone: '+998991112233', source: 'Web-sayt', module: 'clinic', stage: 'new', expectedValue: 0, assignedStaffId: 'st_store1', createdAt: '2026-12-10', updatedAt: '2026-12-10' }],
    communications: [],
    reminders: [],
    notifications: [],
    shiftClosings: [],
    auditLogs: [{ id: 'aud_1', actorId: 'st_super', actorName: 'Admin', actorRole: 'super_admin', action: 'SYSTEM_INIT', entity: 'system', summary: 'init', createdAt: '2026-01-01' }],
    voiceRecordings: [],
    tourQuotes: [],
    websiteOrders: [],
    settings: {} as never,
  });

  assert.deepEqual(cleaned.staff.map((s) => s.id), ['st_super']);
  assert.equal(cleaned.clinicServices.length, 0);
  assert.equal(cleaned.categories.length, 0);
  assert.equal(cleaned.products.length, 0);
  assert.equal(cleaned.stockMovements.length, 0);
  assert.deepEqual(cleaned.expenses.map((e) => e.id), ['exp_real_1']);
  assert.equal(cleaned.sales[0].sellerId, 'st_super');
  assert.equal(cleaned.leads[0].assignedStaffId, 'st_super');
  assert.equal(cleaned.auditLogs.length, 0);
});









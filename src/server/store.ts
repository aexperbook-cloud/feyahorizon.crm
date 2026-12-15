import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CrmDatabaseState, StaffUser } from '../types/crm.ts';

export interface StoredStaffCredential {
  staffId: string;
  salt: string;
  passwordHash: string;
}

export interface PersistedStore extends CrmDatabaseState {
  superAdminClaimed: boolean;
  adminAuthMigratedV2?: boolean;
  channelsMigratedV1?: boolean;
  voiceSeeded?: boolean;
  credentials: StoredStaffCredential[];
}

const SEED_DATA_DIR = path.resolve(process.cwd(), 'data');
const IS_SERVERLESS_ENV = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS_ENV ? path.resolve('/tmp', 'feya-crm-data') : SEED_DATA_DIR;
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
    telegramUsername: '@feya_beauty_uz',
    telegramWebhookSecret: `feya_tg_${crypto.randomBytes(6).toString('hex')}`,
    instagramUsername: '@feya.beauty.derma',
    instagramVerifyToken: `feya_ig_${crypto.randomBytes(6).toString('hex')}`,
    phoneNumber: '+998901234567',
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
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const twoDaysLater = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const threeDaysLater = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const thirtyTwoDaysAgo = new Date(Date.now() - 32 * 86400000).toISOString().slice(0, 10);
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
    {
      id: 'st_cos1',
      username: 'nilufar_doc',
      email: 'nilufar@feyabusinesscrm.uz',
      fullName: 'Dr. Nilufar Rashidova',
      role: 'cosmetologist',
      assignedModule: 'clinic',
      specialty: 'Mezoterapiya, Biorevitalizatsiya va Botoks',
      workSchedule: 'Du–Sha, 09:00–18:00',
      baseSalary: 3500000,
      commissionRatePercent: 35,
      active: true,
      createdAt: nowIso,
    },
    {
      id: 'st_cos2',
      username: 'madina_doc',
      email: 'madina@feyabusinesscrm.uz',
      fullName: 'Dr. Madina Karimova',
      role: 'cosmetologist',
      assignedModule: 'clinic',
      specialty: 'Yuz tozalash va Lazer epilyatsiyasi',
      workSchedule: 'Du–Ju, 10:00–19:00',
      baseSalary: 3200000,
      commissionRatePercent: 30,
      active: true,
      createdAt: nowIso,
    },
    {
      id: 'st_avia1',
      username: 'javohir_avia',
      email: 'javohir@feyabusinesscrm.uz',
      fullName: 'Javohir Tursunov',
      role: 'avia_cashier',
      assignedModule: 'travel',
      workSchedule: 'Du–Sha, 09:00–19:00',
      baseSalary: 2800000,
      commissionRatePercent: 15,
      active: true,
      createdAt: nowIso,
    },
    {
      id: 'st_store1',
      username: 'sevara_store',
      email: 'sevara@feyabusinesscrm.uz',
      fullName: 'Sevara Alimova',
      role: 'store_seller',
      assignedModule: 'store',
      workSchedule: 'Har kuni, 10:00–20:00',
      baseSalary: 2500000,
      commissionRatePercent: 12,
      active: true,
      createdAt: nowIso,
    },
    {
      id: 'st_acc1',
      username: 'buxgalter',
      email: 'finance@feyabusinesscrm.uz',
      fullName: 'Aziza Rustamova',
      role: 'accountant',
      assignedModule: 'finance',
      baseSalary: 4000000,
      commissionRatePercent: 0,
      active: true,
      createdAt: nowIso,
    },
  ];

  return {
    superAdminClaimed: true,
    adminAuthMigratedV2: true,
    channelsMigratedV1: true,
    voiceSeeded: true,
    credentials: [
      {
        staffId: 'st_super',
        salt: superCred.salt,
        passwordHash: superCred.hash,
      },
    ],
    staff,
    customers: [
      {
        id: 'cust_1',
        fullName: 'Dilnoza Saidova',
        phone: '+998901234567',
        telegramUsername: '@dilnoza_beauty',
        birthDate: '1994-05-14',
        source: 'Instagram',
        skinType: 'Aralash va suvsizlangan teri',
        carePrescription: 'Ertalab SPF 50+ krem, kechqurun Gialuron zardobi 30ml surtish (6 hafta kurs).',
        notes: 'VIP mijoz — klinika va do‘kondan muntazam foydalanadi.',
        assignedStaffId: 'st_cos1',
        passportSeriesNumber: 'FA4829104',
        passportExpiry: '2031-08-20',
        citizenship: 'O‘zbekiston',
        bonusPoints: 85000,
        createdAt: `${twoDaysAgo}T09:30:00.000Z`,
        updatedAt: nowIso,
      },
      {
        id: 'cust_2',
        fullName: 'Sardorbek Mirzayev',
        phone: '+998935554433',
        telegramUsername: '@sardor_travel',
        source: 'Telegram',
        skinType: 'Normal teri',
        carePrescription: 'Kundalik tozalovchi gel va SPF 50+ quyoshdan himoya.',
        notes: 'Doimiy mijoz.',
        assignedStaffId: 'st_avia1',
        passportSeriesNumber: 'FA7720193',
        passportExpiry: '2030-03-11',
        citizenship: 'O‘zbekiston',
        bonusPoints: 30000,
        createdAt: `${yesterday}T11:00:00.000Z`,
        updatedAt: nowIso,
      },
      {
        id: 'cust_3',
        fullName: 'Kamola Usmanova',
        phone: '+998977008899',
        telegramUsername: '@kamola_care',
        birthDate: '1991-11-02',
        source: 'AI Maslahatchi',
        skinType: 'Sezgir teri',
        carePrescription: 'Yuz tozalashdan keyin Peptidli tiklovchi krem (kuniga 2 mahal) va SPF 50+.',
        notes: 'Bo‘lib to‘lash (nasiya) asosida kurs olmoqda.',
        assignedStaffId: 'st_cos2',
        bonusPoints: 24000,
        createdAt: `${today}T08:15:00.000Z`,
        updatedAt: nowIso,
      },
      {
        id: 'cust_4',
        fullName: 'Madinaxon Tursunova',
        phone: '+998914455667',
        telegramUsername: '@madinaxon_vip',
        source: 'Facebook',
        skinType: 'Yog‘li va muammoli teri',
        carePrescription: 'Mezoterapiya kursi orasida Niatsinamid zardobi.',
        assignedStaffId: 'st_cos1',
        bonusPoints: 42000,
        createdAt: `${yesterday}T14:20:00.000Z`,
        updatedAt: nowIso,
      },
      {
        id: 'cust_5',
        fullName: 'Zulayho Rahimova',
        phone: '+998909876543',
        telegramUsername: '@zulayho_uz',
        source: 'Instagram',
        skinType: 'Quruq va nozik teri',
        carePrescription: 'Mezoterapiya kursidan so‘ng Gialuron zardobi va SPF 50+.',
        notes: '32 kun oldin muolajaga kelgan — VIP qayta taklif kutmoqda.',
        assignedStaffId: 'st_cos1',
        bonusPoints: 65000,
        createdAt: `${thirtyTwoDaysAgo}T10:00:00.000Z`,
        updatedAt: nowIso,
      },
    ],
    clinicServices: [
      {
        id: 'srv_1',
        name: 'Yuz tozalash (Kompleks)',
        description: 'Ultratovushli va mexanik chuqur tozalash, tinchlantiruvchi niqob.',
        price: 550000,
        durationMinutes: 60,
        active: true,
      },
      {
        id: 'srv_2',
        name: 'Mezoterapiya',
        description: 'Vitamin va peptid kokteyllari bilan terini yoshartirish.',
        price: 950000,
        durationMinutes: 45,
        active: true,
      },
      {
        id: 'srv_3',
        name: 'Lazer epilyatsiyasi',
        description: 'Diod lazer yordamida og‘riqsiz va samarali epilyatsiya.',
        price: 450000,
        durationMinutes: 45,
        active: true,
      },
      {
        id: 'srv_4',
        name: 'Biorevitalizatsiya',
        description: 'Gialuron kislotasi bilan chuqur namlantirish va teri tonusini tiklash.',
        price: 1650000,
        durationMinutes: 60,
        active: true,
      },
      {
        id: 'srv_5',
        name: 'Botoks koreksiyasi',
        description: 'Mimiq ajinlarni yumshatish va profilaktik koreksiya.',
        price: 1200000,
        durationMinutes: 45,
        active: true,
      },
    ],
    appointments: [
      {
        id: 'appt_1',
        customerId: 'cust_1',
        cosmetologistId: 'st_cos1',
        serviceId: 'srv_4',
        date: today,
        time: '10:00',
        durationMinutes: 60,
        status: 'completed',
        totalAmount: 1650000,
        paidAmount: 1650000,
        nextVisitDate: threeDaysLater,
        nextVisitNote: 'Biorevitalizatsiya 2-bosqich nazorat ko‘rigi',
        paymentMethod: 'card',
        payments: [
          {
            id: 'pay_1',
            amount: 1650000,
            method: 'card',
            paidAt: `${today}T10:55:00.000Z`,
            note: 'To‘liq to‘lov',
          },
        ],
        createdAt: `${yesterday}T14:00:00.000Z`,
      },
      {
        id: 'appt_2',
        customerId: 'cust_3',
        cosmetologistId: 'st_cos2',
        serviceId: 'srv_1',
        date: today,
        time: '14:00',
        durationMinutes: 60,
        status: 'confirmed',
        totalAmount: 550000,
        paidAmount: 250000,
        dueDate: today,
        paymentMethod: 'cash',
        payments: [
          {
            id: 'pay_2',
            amount: 250000,
            method: 'cash',
            paidAt: `${today}T09:10:00.000Z`,
            note: 'Oldindan nasiya to‘lovi',
          },
        ],
        createdAt: `${today}T09:10:00.000Z`,
      },
      {
        id: 'appt_3',
        customerId: 'cust_4',
        cosmetologistId: 'st_cos1',
        serviceId: 'srv_2',
        date: tomorrow,
        time: '11:00',
        durationMinutes: 45,
        status: 'confirmed',
        totalAmount: 950000,
        paidAmount: 350000,
        dueDate: twoDaysLater,
        nextVisitDate: today,
        nextVisitNote: 'Bugungi qayta kelish nazorati va tahlil',
        paymentMethod: 'card',
        payments: [
          {
            id: 'pay_3',
            amount: 350000,
            method: 'card',
            paidAt: `${today}T11:30:00.000Z`,
            note: 'Avans to‘lov (nasiya)',
          },
        ],
        createdAt: `${today}T11:30:00.000Z`,
      },
      {
        id: 'appt_prev_1',
        customerId: 'cust_2',
        cosmetologistId: 'st_cos2',
        serviceId: 'srv_3',
        date: threeDaysAgo,
        time: '15:00',
        durationMinutes: 45,
        status: 'completed',
        totalAmount: 700000,
        paidAmount: 700000,
        paymentMethod: 'card',
        payments: [
          {
            id: 'pay_prev_1',
            amount: 700000,
            method: 'card',
            paidAt: `${threeDaysAgo}T15:45:00.000Z`,
            note: 'To‘liq to‘lov',
          },
        ],
        createdAt: `${threeDaysAgo}T14:00:00.000Z`,
      },
      {
        id: 'appt_prev_sleepy',
        customerId: 'cust_5',
        cosmetologistId: 'st_cos1',
        serviceId: 'srv_2',
        date: thirtyTwoDaysAgo,
        time: '12:00',
        durationMinutes: 45,
        status: 'completed',
        totalAmount: 950000,
        paidAmount: 950000,
        paymentMethod: 'card',
        payments: [
          {
            id: 'pay_prev_sleepy',
            amount: 950000,
            method: 'card',
            paidAt: `${thirtyTwoDaysAgo}T12:45:00.000Z`,
            note: 'To‘liq to‘lov',
          },
        ],
        createdAt: `${thirtyTwoDaysAgo}T11:30:00.000Z`,
      },
    ],
    tickets: [
      {
        id: 'tkt_1',
        customerId: 'cust_2',
        origin: 'Toshkent (TAS)',
        destination: 'Istanbul (IST)',
        departureDate: '2026-12-18',
        returnDate: '2026-12-25',
        airline: 'Uzbekistan Airways',
        flightNumber: 'HY-271',
        ticketNumber: '250-99104218',
        salePrice: 5400000,
        supplierCost: 4920000,
        commission: 480000,
        netProfit: 480000,
        cashierId: 'st_avia1',
        status: 'issued',
        createdAt: `${today}T10:20:00.000Z`,
      },
    ],
    categories: [
      { id: 'cat_1', name: 'Yuz parvarishi', description: 'Kundalik va professional yuz parvarishi' },
      { id: 'cat_4', name: 'Zardoblar (Serum)', description: 'Konsentrlangan faol zardoblar' },
      { id: 'cat_5', name: 'Kremlar va SPF', description: 'Kunduzgi, tungi va SPF himoya kremlari' },
      { id: 'cat_6', name: 'Niqoblar', description: 'Gidrogel va tiklovchi niqoblar' },
    ],
    products: [
      {
        id: 'prod_1',
        name: 'Gialuron zardobi 30ml',
        imageUrl: '/assets/images/product_serum_1796874605647.jpg',
        categoryId: 'cat_4',
        brand: 'SmartCare Lab',
        description: 'Past molekulyar gialuron va niatsinamid asosidagi namlantiruvchi zardob.',
        purchasePrice: 210000,
        salePrice: 390000,
        discountPercent: 0,
        sku: 'SC-HYA-01',
        arrivalDate: twoDaysAgo,
        stockQty: 18,
        lowStockThreshold: 5,
        active: true,
        createdAt: `${twoDaysAgo}T10:00:00.000Z`,
      },
      {
        id: 'prod_2',
        name: 'SPF 50+ Himoya kremi 50ml',
        imageUrl: '/assets/images/product_cream_1796874606774.jpg',
        categoryId: 'cat_5',
        brand: 'SmartCare Clinical',
        description: 'Muolajalardan keyin UVA/UVB nurlaridan himoyalovchi yengil krem.',
        purchasePrice: 170000,
        salePrice: 320000,
        discountPercent: 5,
        sku: 'SC-SPF-50',
        arrivalDate: yesterday,
        stockQty: 14,
        lowStockThreshold: 5,
        active: true,
        createdAt: `${yesterday}T10:00:00.000Z`,
      },
      {
        id: 'prod_3',
        name: 'Peptidli tiklovchi niqob to‘plami',
        imageUrl: '/assets/images/product_mask_1796874605615.jpg',
        categoryId: 'cat_6',
        brand: 'SmartCare Atelier',
        description: 'Tinchlantiruvchi krem-niqob va massaj rolleri to‘plami.',
        purchasePrice: 180000,
        salePrice: 340000,
        discountPercent: 0,
        sku: 'SC-PEP-03',
        arrivalDate: today,
        stockQty: 3,
        lowStockThreshold: 5,
        active: true,
        createdAt: `${today}T08:00:00.000Z`,
      },
    ],
    stockMovements: [
      {
        id: 'stk_1',
        productId: 'prod_1',
        type: 'in',
        quantity: 20,
        note: 'Boshlang‘ich ombor kirimi',
        actorName: 'Farangiz Super Admin',
        createdAt: `${twoDaysAgo}T10:00:00.000Z`,
      },
      {
        id: 'stk_2',
        productId: 'prod_1',
        type: 'sale',
        quantity: -2,
        note: 'Sotuv #sale_1',
        actorName: 'Sevara Alimova',
        createdAt: `${today}T11:30:00.000Z`,
      },
    ],
    sales: [
      {
        id: 'sale_1',
        customerId: 'cust_1',
        sellerId: 'st_store1',
        items: [
          {
            productId: 'prod_1',
            productName: 'Gialuron zardobi 30ml',
            qty: 2,
            unitPrice: 390000,
            discountPercent: 0,
            lineTotal: 780000,
          },
        ],
        subtotal: 780000,
        discountAmount: 0,
        bonusEarned: 23400,
        totalAmount: 780000,
        paidAmount: 780000,
        paymentMethod: 'card',
        createdAt: `${today}T11:30:00.000Z`,
      },
      {
        id: 'sale_prev_1',
        customerId: 'cust_3',
        sellerId: 'st_store1',
        items: [
          {
            productId: 'prod_2',
            productName: 'SPF 50+ Himoya kremi 50ml',
            qty: 1,
            unitPrice: 320000,
            discountPercent: 5,
            lineTotal: 304000,
          },
        ],
        subtotal: 320000,
        discountAmount: 16000,
        bonusEarned: 9120,
        totalAmount: 304000,
        paidAmount: 304000,
        paymentMethod: 'cash',
        createdAt: `${yesterday}T14:20:00.000Z`,
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        module: 'clinic',
        title: 'Klinika sarf materiallari va sterilizatsiya',
        amount: 420000,
        date: today,
        createdBy: 'Aziza Rustamova',
        createdAt: `${today}T09:00:00.000Z`,
      },
      {
        id: 'exp_2',
        module: 'store',
        title: 'Do‘kon qadoqlash va sovg‘a paketlari',
        amount: 180000,
        date: yesterday,
        createdBy: 'Sevara Alimova',
        createdAt: `${yesterday}T15:00:00.000Z`,
      },
    ],
    communications: [],
    voiceRecordings: createSeedVoiceRecordings(nowIso),
    tasks: [
      {
        id: 'tsk_1',
        title: 'Biorevitalizatsiyadan keyingi nazorat qo‘ng‘irog‘i',
        description: 'Dilnoza Saidovaning muolajadan keyingi ahvoli va SPF kremdan foydalanishini tekshirish.',
        module: 'clinic',
        customerId: 'cust_1',
        assignedStaffId: 'st_cos1',
        priority: 'medium',
        status: 'todo',
        dueDate: today,
        createdBy: 'Farangiz Super Admin',
        createdAt: nowIso,
      },
      {
        id: 'tsk_2',
        title: 'Kamola Usmanova — 300 000 so‘m nasiya to‘lovi',
        description: 'Yuz tozalash muolajasidan qolgan summani yopish bo‘yicha eslatma.',
        module: 'clinic',
        customerId: 'cust_3',
        assignedStaffId: 'st_cos2',
        priority: 'high',
        status: 'in_progress',
        dueDate: today,
        createdBy: 'Farangiz Super Admin',
        createdAt: nowIso,
      },
    ],
    leads: [
      {
        id: 'lead_1',
        fullName: 'Nigora Rahimova',
        phone: '+998909887766',
        telegramUsername: '@nigora_rahimova',
        source: 'Telegram',
        module: 'travel',
        stage: 'new',
        expectedValue: 1298,
        assignedStaffId: 'st_avia1',
        interestedItem: 'Antalya 5★ Tur-paket (2 kishi, 7 kecha)',
        notes: 'Telegram orqali Turkiya (Antalya) mehmonxona va aviachipta narxlarini so‘radi. Tur-qidiruvdan paket tanlab yuborish kerak.',
        createdAt: today,
        updatedAt: nowIso,
      },
      {
        id: 'lead_2',
        fullName: 'Shahnoza Karimova',
        phone: '+998931002030',
        telegramUsername: '@shahnoza_beauty',
        source: 'Instagram',
        module: 'clinic',
        stage: 'contacted',
        expectedValue: 550000,
        assignedStaffId: 'st_cos2',
        interestedItem: 'Yuz tozalash (Kompleks)',
        notes: 'Instagram Direct orqali yozdi. Ertaga soat 15:00 konsultatsiyaga yozildi.',
        createdAt: yesterday,
        updatedAt: nowIso,
      },
      {
        id: 'lead_3',
        fullName: 'Malika Go‘zallik Studiyasi',
        phone: '+998994445566',
        telegramUsername: '@malika_studio_uz',
        source: 'Facebook',
        module: 'store',
        stage: 'proposal',
        expectedValue: 3200000,
        assignedStaffId: 'st_store1',
        interestedItem: 'SPF 50+ Himoya kremi (10 dona)',
        notes: 'Facebook reklamadan keldi — uy parvarishi kosmetikasi to‘plami tanlanmoqda.',
        createdAt: today,
        updatedAt: nowIso,
      },
    ],
    tourQuotes: [],
    websiteOrders: [
      {
        id: 'web_seed_1',
        externalOrderId: 'FEYA-WEB-1042',
        type: 'sale',
        customerName: 'Go‘zal Toshmatova',
        phone: '+998908881122',
        telegramUsername: '@guzal_shop_uz',
        productOrService: 'Gialuron zardobi 30ml + SPF 50+ to‘plami',
        amount: 710000,
        paidAmount: 260000,
        debtAmount: 450000,
        dueDate: yesterday,
        paymentMethod: 'nasiya',
        payments: [
          {
            id: 'pay_web_1',
            amount: 260000,
            method: 'card',
            paidAt: `${twoDaysAgo}T13:15:00.000Z`,
            note: 'Sayt orqali boshlang‘ich to‘lov',
          },
        ],
        status: 'processing',
        sourceUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
        notes: 'Saytdan bo‘lib to‘lash (nasiya) orqali rasmiylashtirildi.',
        createdAt: `${today}T09:40:00.000Z`,
        updatedAt: nowIso,
      },
      {
        id: 'web_seed_2',
        externalOrderId: 'KOSM-WEB-2088',
        type: 'sale',
        customerName: 'Zulfiya Qodirova',
        phone: '+998905553311',
        telegramUsername: '@zulfiya_derma',
        productOrService: 'Biorevitalizatsiya + Peptid zardobi',
        amount: 950000,
        paidAmount: 450000,
        debtAmount: 500000,
        dueDate: threeDaysLater,
        visitDate: twoDaysLater,
        paymentMethod: 'nasiya',
        payments: [
          {
            id: 'pay_web_2',
            amount: 450000,
            method: 'card',
            paidAt: `${today}T08:15:00.000Z`,
            note: 'Kosmetika sayti orqali oldindan to‘lov',
          },
        ],
        status: 'processing',
        sourceUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
        notes: 'Sayt xabari: qolgan summa klinikaga kelganda to‘lanadi, 2 kundan keyin ko‘rik.',
        createdAt: `${today}T08:20:00.000Z`,
        updatedAt: nowIso,
      },
    ],
    reminders: [
      {
        id: 'rem_seed_1',
        sourceKey: `appt_1d:appt_3:${tomorrow}`,
        customerId: 'cust_4',
        customerName: 'Madinaxon Tursunova',
        phone: '+998914455667',
        telegramUsername: '@madinaxon_vip',
        channel: 'Telegram',
        triggerType: 'appointment_1d',
        dueDate: tomorrow,
        message: `Hurmatli Madinaxon Tursunova, ertaga (${tomorrow}) soat 11:00 da "Mezoterapiya" qabulingiz belgilangan. Sizni kutamiz!`,
        status: 'pending',
        createdAt: nowIso,
      },
      {
        id: 'rem_seed_2',
        sourceKey: `debt_due:clinic:appt_2:${today}`,
        customerId: 'cust_3',
        customerName: 'Kamola Usmanova',
        phone: '+998977008899',
        telegramUsername: '@kamola_care',
        channel: 'Telegram',
        triggerType: 'debt_due',
        dueDate: today,
        message: `Hurmatli Kamola Usmanova (@kamola_care), klinikadagi Yuz tozalash muolajasi bo‘yicha 300 000 so‘m nasiya to‘lov muddati (${today}) yetib keldi.`,
        status: 'pending',
        createdAt: nowIso,
      },
      {
        id: 'rem_seed_3',
        sourceKey: `clinic_revisit_3d:appt_1:${threeDaysLater}`,
        customerId: 'cust_1',
        customerName: 'Dilnoza Saidova',
        phone: '+998901234567',
        telegramUsername: '@dilnoza_beauty',
        channel: 'Telegram',
        triggerType: 'clinic_revisit_3d',
        dueDate: threeDaysLater,
        message: `Assalomu alaykum, Dilnoza Saidova (@dilnoza_beauty)! "Biorevitalizatsiya" bo‘yicha navbatdagi qayta kelish sanangizga 3 kun qoldi (${threeDaysLater}).`,
        status: 'pending',
        createdAt: nowIso,
      },
    ],
    shiftClosings: [],
    notifications: [
      {
        id: 'notif_1',
        type: 'low_stock',
        title: 'Ombor ogohlantirishi',
        message: 'Peptidli tiklovchi niqob to‘plami qoldig‘i kam (3 dona qoldi).',
        module: 'store',
        read: false,
        createdAt: nowIso,
      },
      {
        id: 'notif_2',
        type: 'debt_created',
        title: 'Nasiya / Qarzdorlik eslatmasi',
        message: 'Kamola Usmanova (Yuz tozalash): 300 000 so‘m qoldiq to‘lov.',
        module: 'clinic',
        read: false,
        createdAt: nowIso,
      },
    ],
    auditLogs: [
      {
        id: 'aud_1',
        actorId: 'st_super',
        actorName: 'Farangiz Super Admin',
        actorRole: 'super_admin',
        action: 'SYSTEM_INIT',
        entity: 'system',
        summary: 'Feya Business CRM .uz boshlang‘ich ma’lumotlar bazasi tayyorlandi.',
        createdAt: nowIso,
      },
    ],
    settings: {
      companyName: 'Feya Business CRM .uz',
      currency: 'UZS',
      inventoryTrackingEnabled: true,
      lowStockDefaultThreshold: 5,
      clinicOpenHour: '09:00',
      clinicCloseHour: '20:00',
      loyaltyCashbackPercent: 3,
      autoRecordCalls: true,
      channels: createDefaultChannels(),
    },
  };
}

function createSeedVoiceRecordings(nowIso: string): PersistedStore['voiceRecordings'] {
  const baseMs = Date.parse(nowIso) || Date.now();
  const twoHoursAgo = new Date(baseMs - 2 * 3600 * 1000).toISOString();
  const fiveHoursAgo = new Date(baseMs - 5 * 3600 * 1000).toISOString();
  const yesterdayIso = new Date(baseMs - 26 * 3600 * 1000).toISOString();
  return [
    {
      id: 'voc_seed_1',
      customerId: 'cust_1',
      customerName: 'Dilnoza Saidova',
      customerPhone: '+998901234567',
      staffId: 'st_cos1',
      staffName: 'Dr. Nilufar Rashidova',
      staffRole: 'cosmetologist',
      businessModule: 'clinic',
      channel: 'phone_call',
      speakerType: 'both',
      audioUrl: '',
      durationSeconds: 619,
      callOutcome: 'Muvaffaqiyatli yakunlandi',
      clientText:
        'Assalomu alaykum, biorevitalizatsiya kursini davom ettirmoqchi edim. Terim biroz quruq bo‘lib qolgan, keyingi muolaja qachon va uyga qaysi kremni olsam bo‘ladi?',
      staffText:
        'Vaalaykum assalom, Dilnoza opa! Terining suvsizlanishini bartaraf etish uchun 6 haftalik Gialuron + Peptid kursini tavsiya qilaman. Muolaja 45 daqiqa davom etadi, og‘riqsiz va xavfsiz. Ertalab albatta SPF 50+ himoya kremi, kechqurun Gialuron zardobidan foydalaning. Keshbek balansingizdan 85 000 so‘mni chegirib beramiz, ertaga soat 14:00 ga yozib qo‘ydim.',
      aiAnalysis: {
        overallScore: 79.4,
        voiceToneScore: 94,
        voiceToneLabel: 'Juda ijobiy va professional',
        speechClarityPercent: 91,
        sellerTalkPercent: 74,
        clientTalkPercent: 26,
        balanceAlert:
          'Kamchilik: 74% sotuvchi gaplashgan, 26% mijoz — balansga e’tibor qaratish va ko‘proq mijozni gapirtirish kerak!',
        outcomeStatus: 'muvaffaqiyatli',
        outcomeLabel: 'Muvaffaqiyatli yakunlandi',
        customerFocusPoints: [
          'Dilnoza Saidova muolaja xavfsizligi va og‘riqsiz kechishiga alohida e’tibor beradi — natija kafolati va parvarish rejasini yozma yuboring',
          'Keyingi suhbatda kamida 3 ta ochiq savol berib mijozni ko‘proq gapirtiring (hozirda mijoz ulushi 26%)',
          '85 000 so‘m keshbek bonusi va SPF 50+ kremni birga taklif qilish qo‘shimcha savdoni oshiradi',
        ],
        strengths: [
          'Ovoz ohangi juda ijobiy va professional (94 ball)',
          'Nutq aniqligi yuqori (91%), xizmat va bonus shartlari ravon tushuntirilgan',
        ],
        weaknesses: [
          'Muloqot balansi buzilgan: 74% sotuvchi gapirgan, 26% mijoz — mijoz ehtiyojlarini ko‘proq eshitish lozim',
        ],
        aiSummaryUz:
          'Mijoz bilan 10 daqiqa-yu 19 soniya gaplashilgan va suhbat muvaffaqiyatli yakunlangan. Umumiy ball 79,4, ovoz ohangi 94 ball (juda ijobiy va professional), nutq aniqligi 91%. Biroq 74% sotuvchi va 26% mijoz gapirgani sababli muloqot balansini yaxshilab, mijozni ko‘proq gapirtirish tavsiya etiladi.',
        analyzedAt: twoHoursAgo,
      },
      createdAt: twoHoursAgo,
    },
    {
      id: 'voc_seed_2',
      customerId: 'cust_2',
      customerName: 'Sardorbek Mirzayev',
      customerPhone: '+998935554433',
      staffId: 'st_avia1',
      staffName: 'Javohir Tursunov',
      staffRole: 'avia_cashier',
      businessModule: 'travel',
      channel: 'phone_call',
      speakerType: 'both',
      audioUrl: '',
      durationSeconds: 412,
      callOutcome: 'Muvaffaqiyatli yakunlandi',
      clientText:
        'Dekabr oxirida 2 kishi bo‘lib Antalyaga uchmoqchimiz. Qaysi mehmonxonalarda issiq basseyn bor va Centrum Air yoki Turkish Airlines reysi qulayroqmi?',
      staffText:
        'Sardorbek aka, siz uchun 32 ta turoperator narxlarini solishtirib chiqdim. Rixos va Justiniano mehmonxonalarida qishki isitiladigan basseyn mavjud. Sizning byudjetingiz va parvoz vaqtingizga qarab 3 ta eng yaxshi variantni Telegramingizga rasm va YouTube sharhlari bilan yuboryapman.',
      aiAnalysis: {
        overallScore: 88.6,
        voiceToneScore: 90,
        voiceToneLabel: 'Juda ijobiy va professional',
        speechClarityPercent: 93,
        sellerTalkPercent: 52,
        clientTalkPercent: 48,
        balanceAlert: 'Muloqot balansi me’yorda (52% sotuvchi / 48% mijoz).',
        outcomeStatus: 'muvaffaqiyatli',
        outcomeLabel: 'Muvaffaqiyatli yakunlandi',
        customerFocusPoints: [
          'Sardorbek Mirzayev uchun parvoz vaqti va isitiladigan basseyn asosiy mezon',
          'Top-3 tur-paketni Telegramga rasm, bagaj (23 kg) va YouTube havolasi bilan zudlik bilan yuboring',
          'Pasport muddati (2030-03-11) mos keladi — bron paytida viza shartlarini qisqacha tasdiqlang',
        ],
        strengths: [
          'Muloqot balansi ideal (52% / 48%) — mijoz istaklari to‘liq tinglangan',
          'Aniq faktlar va taqqoslash orqali ishonch uyg‘otilgan',
        ],
        weaknesses: ['Yakuniy bron uchun aniq to‘lov vaqtini belgilab qo‘yish mumkin edi'],
        aiSummaryUz:
          'Mijoz bilan 6 daqiqa 52 soniya samarali muloqot o‘tkazilgan. Ovoz ohangi 90 ball, nutq aniqligi 93%, muloqot balansi 52% / 48% bilan namunali darajada.',
        analyzedAt: fiveHoursAgo,
      },
      createdAt: fiveHoursAgo,
    },
    {
      id: 'voc_seed_3',
      customerId: 'cust_3',
      customerName: 'Kamola Usmanova',
      customerPhone: '+998977008899',
      staffId: 'st_store1',
      staffName: 'Sevara Alimova',
      staffRole: 'store_seller',
      businessModule: 'store',
      channel: 'phone_call',
      speakerType: 'both',
      audioUrl: '',
      durationSeconds: 325,
      callOutcome: 'Qayta aloqa kerak',
      clientText:
        'Peptidli tiklovchi kremni olgan edim, terim sezgir bo‘lgani uchun qanday tartibda surtishni va qolgan 300 ming so‘m nasiya to‘lovini bugun o‘tkazishni so‘ramoqchi edim.',
      staffText:
        'Kamola opa, kremni ertalab va kechqurun toza teriga yupqa qilib surtasiz, ustidan SPF 50+ qo‘ying. Qolgan 300 000 so‘m nasiya bo‘yicha Telegramingizga karta raqami va eslatma yuboraman.',
      aiAnalysis: {
        overallScore: 74.2,
        voiceToneScore: 81,
        voiceToneLabel: 'Ijobiy va muloyim',
        speechClarityPercent: 86,
        sellerTalkPercent: 66,
        clientTalkPercent: 34,
        balanceAlert:
          'Kamchilik: 66% sotuvchi gaplashgan, 34% mijoz — mijozning teri reaksiyasi haqida ko‘proq fikr olish kerak.',
        outcomeStatus: 'qayta_aloqa',
        outcomeLabel: 'Qayta aloqa kerak',
        customerFocusPoints: [
          'Kamola Usmanovaning terisi sezgir — 3 kundan so‘ng krem ta’siri bo‘yicha qayta aloqaga chiqing',
          'Bugungi 300 000 so‘m nasiya qoldig‘i to‘langach, chekni Telegram (@kamola_care) ga yuboring',
        ],
        strengths: ['Foydalanish tartibi aniq va xushmuomalalik bilan tushuntirilgan'],
        weaknesses: ['Sotuvchi 66% vaqt gapirgan — mijozning sezgirligi haqida qo‘shimcha savol berilmagan'],
        aiSummaryUz:
          '5 daqiqa 25 soniyalik suhbatda mijozga parvarish tartibi tushuntirildi, lekin muloqot balansi biroz sotuvchi tomonga og‘gan (66% / 34%). Qayta aloqa belgilandi.',
        analyzedAt: yesterdayIso,
      },
      createdAt: yesterdayIso,
    },
  ];
}

let cachedStore: PersistedStore | null = null;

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

      if (!cachedStore.channelsMigratedV1 && cachedStore.settings?.channels) {
        if (!cachedStore.settings.channels.telegramUsername) {
          cachedStore.settings.channels.telegramUsername = '@feya_beauty_uz';
        }
        if (!cachedStore.settings.channels.instagramUsername) {
          cachedStore.settings.channels.instagramUsername = '@feya.beauty.derma';
        }
        if (!cachedStore.settings.channels.phoneNumber) {
          cachedStore.settings.channels.phoneNumber = '+998901234567';
        }
        cachedStore.channelsMigratedV1 = true;
        needsSave = true;
      }

      if (!cachedStore.voiceSeeded && cachedStore.voiceRecordings.length === 0) {
        cachedStore.voiceRecordings = createSeedVoiceRecordings(new Date().toISOString());
        cachedStore.voiceSeeded = true;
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

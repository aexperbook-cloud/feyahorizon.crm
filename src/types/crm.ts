export type UserRole =
  | 'super_admin'
  | 'rop'
  | 'admin'
  | 'manager'
  | 'operator'
  | 'cosmetologist'
  | 'avia_cashier'
  | 'store_seller'
  | 'accountant';

export type BusinessModule = 'all' | 'clinic' | 'travel' | 'store' | 'finance' | 'comms';

export type Permission =
  | 'view_super_dashboard'
  | 'view_today_ops'
  | 'view_clinic'
  | 'manage_clinic'
  | 'view_travel'
  | 'manage_travel'
  | 'view_passport_pii'
  | 'view_store'
  | 'manage_store'
  | 'view_customers'
  | 'manage_customers'
  | 'view_tasks'
  | 'manage_tasks'
  | 'view_comms'
  | 'manage_comms'
  | 'view_website'
  | 'manage_website'
  | 'view_voice_recordings'
  | 'view_all_voice_recordings'
  | 'record_voice_interaction'
  | 'view_finance'
  | 'manage_finance'
  | 'manage_staff'
  | 'manage_staff_credentials'
  | 'view_audit_logs'
  | 'manage_settings';

export interface StaffUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  assignedModule: BusinessModule;
  specialty?: string;
  workSchedule?: string;
  baseSalary?: number;
  commissionRatePercent?: number;
  active: boolean;
  hasPassword?: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  telegramUsername?: string;
  birthDate?: string;
  source: string;
  skinType?: string;
  carePrescription?: string;
  notes?: string;
  assignedStaffId?: string;
  passportSeriesNumber?: string;
  passportExpiry?: string;
  citizenship?: string;
  bonusPoints?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClinicService {
  id: string;
  name: string;
  description: string;
  price: number;
  durationMinutes: number;
  active: boolean;
}

export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'arrived'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'unpaid';

export interface AppointmentPayment {
  id: string;
  amount: number;
  method: Exclude<PaymentMethod, 'unpaid'>;
  paidAt: string;
  note?: string;
}

export interface Appointment {
  id: string;
  customerId: string;
  cosmetologistId: string;
  serviceId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  status: AppointmentStatus;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  dueDate?: string;
  nextVisitDate?: string;
  nextVisitNote?: string;
  linkedSaleId?: string;
  payments: AppointmentPayment[];
  notes?: string;
  createdAt: string;
}

export type TicketStatus =
  | 'new_inquiry'
  | 'booked'
  | 'confirmed'
  | 'issued'
  | 'cancelled'
  | 'refunded';

export interface AviaTicket {
  id: string;
  customerId: string;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  airline: string;
  flightNumber: string;
  ticketNumber: string;
  salePrice: number;
  supplierCost: number;
  commission: number;
  netProfit: number;
  cashierId: string;
  status: TicketStatus;
  pnrCode?: string;
  gdsSource?: string;
  externalId?: string;
  sourcePortal?: 'primary' | 'secondary';
  notes?: string;
  createdAt: string;
}

export type GdsProvider = 'smart_catalog' | 'amadeus' | 'sabre' | 'travelport' | 'nemo' | 'custom';

export interface GdsFlightOffer {
  id: string;
  provider: string;
  sourceMode: 'live_api' | 'catalog';
  originCode: string;
  originCity: string;
  destinationCode: string;
  destinationCity: string;
  departureDate: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  stops: number;
  airline: string;
  flightNumber: string;
  cabinClass: string;
  baggage: string;
  seatsAvailable?: number;
  supplierCostUzs: number;
  recommendedSaleUzs: number;
  estimatedCommissionUzs: number;
  currency: 'UZS' | 'USD';
}

export interface ProductCategory {
  id: string;
  name: string;
  description?: string;
}

export interface Product {
  id: string;
  name: string;
  imageUrl?: string;
  categoryId: string;
  brand: string;
  description?: string;
  purchasePrice: number;
  salePrice: number;
  discountPercent: number;
  sku: string;
  arrivalDate: string;
  stockQty: number;
  lowStockThreshold: number;
  active: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  type: 'in' | 'out' | 'sale' | 'adjustment';
  quantity: number;
  note: string;
  actorName: string;
  createdAt: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  qty: number;
  unitPrice: number;
  discountPercent: number;
  lineTotal: number;
}

export interface StoreSale {
  id: string;
  customerId: string;
  sellerId: string;
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  bonusRedeemed?: number;
  bonusEarned?: number;
  totalAmount: number;
  paidAmount?: number;
  dueDate?: string;
  notes?: string;
  paymentMethod: 'cash' | 'card' | 'transfer';
  createdAt: string;
}

export interface Expense {
  id: string;
  module: 'clinic' | 'travel' | 'store' | 'general';
  title: string;
  amount: number;
  date: string;
  externalId?: string;
  sourceUrl?: string;
  sourcePortal?: 'primary' | 'secondary';
  createdBy: string;
  createdAt: string;
}

export interface CommunicationThread {
  id: string;
  channel: 'instagram' | 'telegram' | 'phone' | 'website';
  externalContact: string;
  externalCallId?: string;
  customerId?: string;
  assignedStaffId?: string;
  status: 'open' | 'pending' | 'closed';
  direction?: 'inbound' | 'outbound';
  durationSeconds?: number;
  callOutcome?: string;
  callbackDue?: string;
  messages: {
    id: string;
    sender: 'client' | 'staff';
    text: string;
    audioUrl?: string;
    timestamp: string;
  }[];
  updatedAt: string;
}

export interface CallAiAnalysis {
  overallScore: number;
  voiceToneScore: number;
  voiceToneLabel: string;
  speechClarityPercent: number;
  sellerTalkPercent: number;
  clientTalkPercent: number;
  balanceAlert: string;
  outcomeStatus: 'muvaffaqiyatli' | 'qayta_aloqa' | 'rad_etildi' | 'javob_yoq';
  outcomeLabel: string;
  customerFocusPoints: string[];
  strengths: string[];
  weaknesses: string[];
  aiSummaryUz: string;
  analyzedAt: string;
}

export interface VoiceRecording {
  id: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  staffId: string;
  staffName: string;
  staffRole: UserRole;
  businessModule: BusinessModule;
  channel:
    | 'mic_recording'
    | 'audio_upload'
    | 'phone_call'
    | 'telegram_voice'
    | 'telegram_text'
    | 'instagram_voice'
    | 'instagram_text';
  speakerType: 'both' | 'client' | 'staff';
  audioUrl: string;
  durationSeconds: number;
  callOutcome?: string;
  clientText?: string;
  staffText?: string;
  aiAnalysis?: CallAiAnalysis;
  threadId?: string;
  externalCallId?: string;
  createdAt: string;
}

export interface CrmNotification {
  id: string;
  type:
    | 'new_customer'
    | 'new_inquiry'
    | 'voice_recording'
    | 'appointment_soon'
    | 'appointment_cancelled'
    | 'payment_received'
    | 'debt_created'
    | 'ticket_sold'
    | 'low_stock'
    | 'store_sale'
  | 'website_order'
  | 'tour_sent';
  title: string;
  message: string;
  module: BusinessModule;
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entity: string;
  entityId?: string;
  summary: string;
  createdAt: string;
}

export type WebsiteOrderType = 'inquiry' | 'sale';
export type WebsiteOrderStatus = 'new' | 'processing' | 'completed' | 'cancelled';

export interface WebsiteOrder {
  id: string;
  externalOrderId?: string;
  type: WebsiteOrderType;
  customerName: string;
  phone: string;
  telegramUsername?: string;
  productOrService: string;
  amount: number;
  paidAmount?: number;
  debtAmount?: number;
  dueDate?: string;
  visitDate?: string;
  paymentMethod?: 'cash' | 'card' | 'transfer' | 'online' | 'nasiya';
  payments?: AppointmentPayment[];
  status: WebsiteOrderStatus;
  sourceUrl: string;
  notes?: string;
  customerId?: string;
  linkedSaleId?: string;
  linkedLeadId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EasyChannelsConfig {
  telegramUsername: string;
  telegramChannelUrl?: string;
  clinicTelegramUrl?: string;
  telegramBotToken?: string;
  telegramWebhookSecret?: string;
  instagramUsername: string;
  travelInstagramUsername?: string;
  instagramAccessToken?: string;
  instagramAccountId?: string;
  instagramVerifyToken?: string;
  phoneNumber: string;
  travelPhoneNumber?: string;
  telephonyApiUrl?: string;
  telephonyApiKey?: string;
  websiteUrl: string;
  websiteAdminUrl: string;
  websiteWebhookKey?: string;
  websiteFeedUrl?: string;
  websiteFeedToken?: string;
  secondarySiteUrl?: string;
  secondaryAdminUrl?: string;
  secondaryFeedUrl?: string;
  secondaryFeedToken?: string;
  shipnativeLogin?: string;
  shipnativePassword?: string;
  gdsProvider?: GdsProvider;
  gdsAgentCode?: string;
  gdsMarkupPercent?: number;
  gdsApiUrl?: string;
  gdsApiKey?: string;
  gdsClientId?: string;
  gdsClientSecret?: string;
}

export interface IntegrationStatus {
  telegram: {
    configured: boolean;
    botUsername?: string;
    username?: string;
    channelUrl?: string;
    clinicGroupUrl?: string;
    hasApiToken?: boolean;
  };
  instagram: {
    configured: boolean;
    username?: string;
    travelUsername?: string;
    hasApiToken?: boolean;
  };
  telephony: {
    configured: boolean;
    phoneNumber?: string;
    travelPhoneNumber?: string;
    hasApiKey?: boolean;
  };
  website: {
    configured: boolean;
    siteUrl: string;
    adminUrl: string;
    webhookKey?: string;
    feedUrl?: string;
    hasFeedToken?: boolean;
    secondarySiteUrl?: string;
    secondaryAdminUrl?: string;
    secondaryFeedUrl?: string;
    hasSecondaryFeedToken?: boolean;
    hasShipnativeCredentials?: boolean;
    shipnativeLogin?: string;
  };
  gds: {
    configured: boolean;
    mode?: 'live_api' | 'catalog';
    provider?: GdsProvider;
    agentCode?: string;
    hasLiveCredentials?: boolean;
    markupPercent?: number;
  };
}

export type CrmTaskStatus = 'todo' | 'in_progress' | 'done';
export type CrmTaskPriority = 'high' | 'medium' | 'low';

export interface CrmTask {
  id: string;
  title: string;
  description?: string;
  module: BusinessModule;
  customerId?: string;
  assignedStaffId: string;
  priority: CrmTaskPriority;
  status: CrmTaskStatus;
  dueDate: string;
  sourceAlertKey?: string;
  createdBy: string;
  createdAt: string;
  completedAt?: string;
}

export type LeadStage = 'new' | 'contacted' | 'proposal' | 'won' | 'lost';

export interface TourSearchParams {
  country: string;
  departureCity?: string;
  departureDate?: string;
  nights?: number;
  adults?: number;
  children?: number;
  minStars?: number;
  mealPlan?: string;
  operatorFilter?: string;
  maxBudgetUsd?: number;
  query?: string;
  searchMode?: 'all' | 'package' | 'ticket_only';
}

export interface TourPackageOffer {
  id: string;
  offerKind?: 'package' | 'ticket';
  operatorName: string;
  country: string;
  resort: string;
  hotelName: string;
  stars: 3 | 4 | 5;
  board: 'UAI' | 'AI' | 'BB' | 'HB' | 'FB' | 'RO';
  roomType: string;
  departureCity: string;
  departureDate: string;
  returnDate: string;
  nights: number;
  adults: number;
  children: number;
  airline: string;
  flightNumber?: string;
  flightSummary: string;
  baggage?: string;
  seatsLeft?: number;
  charterType?: 'Charter' | 'Doimiy reys';
  transferIncluded: boolean;
  insuranceIncluded: boolean;
  visaSummary: string;
  netPriceUsd: number;
  imageUrl: string;
  highlights: string[];
  youtubeUrl: string;
  googleImagesUrl: string;
}

export interface TourQuote {
  id: string;
  offerId: string;
  offerKind?: 'package' | 'ticket';
  leadId?: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  telegramUsername?: string;
  operatorName: string;
  country: string;
  resort: string;
  hotelName: string;
  stars: 3 | 4 | 5;
  board: string;
  roomType: string;
  departureCity: string;
  departureDate: string;
  returnDate: string;
  nights: number;
  adults: number;
  children: number;
  airline: string;
  flightNumber?: string;
  flightSummary: string;
  baggage?: string;
  visaSummary: string;
  netPriceUsd: number;
  markupUsd: number;
  totalPriceUsd: number;
  totalPriceUzs: number;
  imageUrl: string;
  descriptionUz: string;
  includedList: string[];
  youtubeUrl: string;
  googleImagesUrl: string;
  sentViaTelegram: boolean;
  sentAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface CrmLead {
  id: string;
  fullName: string;
  phone: string;
  telegramUsername?: string;
  source: string;
  module: Exclude<BusinessModule, 'all' | 'finance' | 'comms'>;
  stage: LeadStage;
  expectedValue: number;
  assignedStaffId: string;
  interestedItem?: string;
  notes?: string;
  convertedCustomerId?: string;
  tourQuoteIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AutoReminder {
  id: string;
  sourceKey: string;
  customerId: string;
  customerName: string;
  phone: string;
  telegramUsername?: string;
  channel: 'SMS' | 'Telegram';
  triggerType:
    | 'appointment_1d'
    | 'debt_3d'
    | 'debt_due'
    | 'debt_overdue_daily'
    | 'clinic_revisit_3d'
    | 'post_care_3d';
  dueDate: string;
  message: string;
  status: 'pending' | 'sent';
  createdAt: string;
  sentAt?: string;
}

export interface StaffPayrollRow {
  staffId: string;
  fullName: string;
  role: UserRole;
  baseSalary: number;
  commissionRatePercent: number;
  treatmentsCount: number;
  treatmentsVolume: number;
  salesCount: number;
  salesVolume: number;
  commissionEarned: number;
  totalPayout: number;
}

export interface ClientPortalSummary {
  customerName: string;
  phone: string;
  skinType?: string;
  carePrescription?: string;
  cashbackBalance: number;
  tier: 'Oddiy' | 'Kumush' | 'Oltin' | 'VIP';
  remainingDebt: number;
  nextDueDate?: string;
  treatmentHistory: {
    id: string;
    serviceName: string;
    cosmetologistName: string;
    date: string;
    time: string;
    status: AppointmentStatus;
    totalAmount: number;
    paidAmount: number;
    dueDate?: string;
    nextVisitDate?: string;
  }[];
  storePurchases: {
    id: string;
    date: string;
    itemsSummary: string;
    totalAmount: number;
    paidAmount: number;
    bonusEarned: number;
  }[];
}

export interface ShiftClosing {
  id: string;
  date: string;
  expectedCash: number;
  actualCash: number;
  variance: number;
  cardTotal: number;
  transferTotal: number;
  expensesCash: number;
  note?: string;
  closedBy: string;
  createdAt: string;
}

export interface CrmSettings {
  companyName: string;
  currency: 'UZS' | 'USD';
  inventoryTrackingEnabled: boolean;
  lowStockDefaultThreshold: number;
  clinicOpenHour: string;
  clinicCloseHour: string;
  loyaltyCashbackPercent?: number;
  autoRecordCalls?: boolean;
  channels?: EasyChannelsConfig;
}

export interface CrmDatabaseState {
  staff: StaffUser[];
  customers: Customer[];
  clinicServices: ClinicService[];
  appointments: Appointment[];
  tickets: AviaTicket[];
  categories: ProductCategory[];
  products: Product[];
  stockMovements: StockMovement[];
  sales: StoreSale[];
  expenses: Expense[];
  communications: CommunicationThread[];
  voiceRecordings: VoiceRecording[];
  tasks: CrmTask[];
  leads: CrmLead[];
  tourQuotes?: TourQuote[];
  websiteOrders: WebsiteOrder[];
  reminders?: AutoReminder[];
  shiftClosings: ShiftClosing[];
  notifications: CrmNotification[];
  auditLogs: AuditLog[];
  settings: CrmSettings;
}

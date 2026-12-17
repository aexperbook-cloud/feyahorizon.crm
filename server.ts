import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { GoogleGenAI, Type, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  buildClientPortalSummary,
  buildTelephonyCallRecords,
  calculateStaffPayroll,
  calculateUnifiedCheckout,
  computeBonusCashback,
  computeDailyRegisterExpectation,
  computeSaleTotals,
  computeShiftClosingVariance,
  computeTicketEconomics,
  detectMessageLanguage,
  extractGeminiJsonObject,
  findDuplicateCustomers,
  generateAutoReminders,
  hasAppointmentConflict,
  hasRolePermission,
  ingestWebsiteOrderPayload,
  isValidGmailAddress,
  isValidNormalizedPhone,
  matchesStaffLoginIdentifier,
  normalizeHandle,
  normalizePhone,
  parseAiChatPayload,
  parseAudioUploadDataUrl,
  validateStaffCredentialsInput,
  verifySuperAdminGmailAuth,
} from './src/lib/crmRules.ts';
import {
  filterVisibleVoiceRecordings,
  formatCallDurationDetailedUz,
  normalizeCallAiAnalysis,
} from './src/lib/callAnalytics.ts';
import {
  createLocalBackupSnapshot,
  hashPassword,
  hydrateStoreFromFirestoreSnapshot,
  listLocalBackups,
  loadStore,
  newId,
  saveStore,
  verifyPassword,
  type PersistedStore,
} from './src/server/store.ts';
import {
  normalizeAmadeusOffers,
  sanitizePnrInput,
  searchSmartGdsCatalog,
  validateSafeExternalUrl,
} from './src/lib/gdsEngine.ts';
import {
  TOUR_OPERATORS,
  buildTourAutoDetails,
  buildTourQuotePricing,
  formatTourTelegramMessage,
  searchMultiOperatorTours,
} from './src/lib/tourEngine.ts';
import {
  SHIPNATIVE_PORTALS,
  pullShipNativePortal,
  type ShipNativePortalKey,
} from './src/lib/shipnativeSync.ts';
import type {
  Appointment,
  AppointmentStatus,
  AutoReminder,
  AviaTicket,
  BusinessModule,
  CommunicationThread,
  CrmLead,
  CrmTask,
  CrmTaskPriority,
  CrmTaskStatus,
  Customer,
  GdsFlightOffer,
  GdsProvider,
  IntegrationStatus,
  LeadStage,
  Permission,
  Product,
  ShiftClosing,
  StaffUser,
  TicketStatus,
  TourQuote,
  TourSearchParams,
  UserRole,
  WebsiteOrder,
  WebsiteOrderStatus,
} from './src/types/crm.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const IS_SERVERLESS_RUNTIME = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const UPLOADS_DIR = IS_SERVERLESS_RUNTIME
  ? path.resolve('/tmp', 'feya-uploads')
  : path.resolve(process.cwd(), 'public', 'uploads');
const AUDIO_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'audio');

let cachedAudioAiKey = '';
let cachedAudioAiClient: GoogleGenAI | null = null;

function createGeminiClient(apiKey: string, apiVersion?: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      timeout: 25000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getAudioGeminiClient(apiKey: string): GoogleGenAI {
  if (!cachedAudioAiClient || cachedAudioAiKey !== apiKey) {
    cachedAudioAiKey = apiKey;
    cachedAudioAiClient = createGeminiClient(apiKey, 'v1beta');
  }
  return cachedAudioAiClient;
}

async function transcribeAudioWithGemini(
  apiKey: string,
  base64Data: string,
  mimeType: string,
  promptText: string,
): Promise<string> {
  const audioAi = getAudioGeminiClient(apiKey);
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Data,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: promptText,
      },
    ],
    store: false,
  });
  return String((interaction as { output_text?: string })?.output_text ?? '').trim();
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: GenerateContentParameters,
  maxRetries = 1,
): Promise<GenerateContentResponse> {
  const modelCandidates =
    params.model === 'gemini-3.5-flash-lite'
      ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
      : [params.model];

  let lastError: unknown;
  for (let mIdx = 0; mIdx < modelCandidates.length; mIdx++) {
    const modelName = modelCandidates[mIdx];
    const hasNextModel = mIdx < modelCandidates.length - 1;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await ai.models.generateContent({ ...params, model: modelName });
      } catch (err) {
        lastError = err;
        const status = Number((err as { status?: number })?.status || 0);
        const rawMsg = err instanceof Error ? err.message : String(err || '');
        const isAuthError = status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg);
        if (isAuthError) throw err;
        const transient = status === 429 || status === 503 || status === 500 || status === 0;
        if (transient && attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        if (hasNextModel) {
          break;
        }
        throw err;
      }
    }
  }
  throw lastError;
}

function getGeminiHttpError(err: unknown): { httpStatus: number; message: string } {
  const status = Number((err as { status?: number })?.status || 0);
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      httpStatus: 502,
      message:
        'Gemini API kaliti tasdiqlanmadi. Loyihaning Settings > Secrets bo‘limidagi GEMINI_API_KEY kalitini tekshiring.',
    };
  }
  if (status === 429 || status === 503 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      httpStatus: 503,
      message: 'AI xizmati hozir band. Bir necha soniyadan so‘ng qayta urinib ko‘ring.',
    };
  }
  return {
    httpStatus: 502,
    message: 'AI xizmati vaqtincha javob bermadi. Qayta urinib ko‘ring.',
  };
}

interface SessionPayload {
  staffId: string;
  role: UserRole;
  exp: number;
}

interface AuthedRequest extends Request {
  staffUser?: StaffUser;
}

let cachedFallbackSecret = '';
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET?.trim()) {
    return process.env.SESSION_SECRET.trim();
  }
  if (!cachedFallbackSecret) {
    try {
      const superHash = loadStore().credentials?.[0]?.passwordHash || 'feya-crm-seed';
      cachedFallbackSecret = crypto
        .createHmac('sha256', 'feya_crm_session_v2')
        .update(superHash)
        .digest('hex');
    } catch {
      cachedFallbackSecret = crypto.randomBytes(32).toString('hex');
    }
  }
  return cachedFallbackSecret;
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.staffId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function appendAudit(
  store: PersistedStore,
  actor: StaffUser,
  action: string,
  entity: string,
  summary: string,
  entityId?: string,
) {
  store.auditLogs.unshift({
    id: newId('aud'),
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    entity,
    entityId,
    summary: summary.slice(0, 300),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
}

function pushNotification(
  store: PersistedStore,
  type: PersistedStore['notifications'][number]['type'],
  title: string,
  message: string,
  module: PersistedStore['notifications'][number]['module'],
) {
  store.notifications.unshift({
    id: newId('notif'),
    type,
    title,
    message,
    module,
    read: false,
    createdAt: new Date().toISOString(),
  });
  if (store.notifications.length > 200) {
    store.notifications.length = 200;
  }
}

function sanitizeCustomerForRole(customer: Customer, role: UserRole): Customer {
  if (hasRolePermission(role, 'view_passport_pii')) {
    return customer;
  }
  const { passportSeriesNumber: _p, passportExpiry: _e, citizenship: _c, ...safe } = customer;
  return safe;
}

function getIntegrationStatus(store: PersistedStore, includeWebhookKey = false): IntegrationStatus {
  const ch = store.settings.channels;
  const tgToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || ch?.telegramBotToken?.trim();
  const igToken = process.env.META_ACCESS_TOKEN?.trim() || ch?.instagramAccessToken?.trim();
  const igId = process.env.META_IG_ACCOUNT_ID?.trim() || ch?.instagramAccountId?.trim();
  const telKey = process.env.IP_TELEPHONY_API_KEY?.trim() || ch?.telephonyApiKey?.trim();

  return {
    telegram: {
      configured: Boolean(tgToken || ch?.telegramUsername),
      botUsername: process.env.TELEGRAM_BOT_USERNAME?.trim() || ch?.telegramUsername || undefined,
      username: ch?.telegramUsername || '@feya_travel_1',
      channelUrl: ch?.telegramChannelUrl || 'https://t.me/feya_travell',
      clinicGroupUrl: ch?.clinicTelegramUrl || 'https://t.me/+YH9pYqM3O0lmOTEy',
      hasApiToken: Boolean(tgToken),
    },
    instagram: {
      configured: Boolean((igToken && igId) || ch?.instagramUsername || ch?.travelInstagramUsername),
      username: ch?.instagramUsername || '@feyabeauty.dermauz',
      travelUsername: ch?.travelInstagramUsername || '@feya.travel.uz',
      hasApiToken: Boolean(igToken && igId),
    },
    telephony: {
      configured: Boolean(ch?.phoneNumber || ch?.travelPhoneNumber || telKey),
      phoneNumber: ch?.phoneNumber || '+998934273734',
      travelPhoneNumber: ch?.travelPhoneNumber || '+998995687886',
      hasApiKey: Boolean(telKey),
    },
    website: {
      configured: Boolean(ch?.websiteUrl || ch?.websiteAdminUrl || ch?.secondaryAdminUrl),
      siteUrl: ch?.websiteUrl || 'https://feya-beautiy-derma-uz.shipnative.uz',
      adminUrl: ch?.websiteAdminUrl || 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      webhookKey: includeWebhookKey ? ch?.websiteWebhookKey : undefined,
      feedUrl: ch?.websiteFeedUrl || undefined,
      hasFeedToken: Boolean(ch?.websiteFeedToken),
      secondarySiteUrl: ch?.secondarySiteUrl || 'https://kosmetika-va-kosmetologiya-say.shipnative.uz',
      secondaryAdminUrl:
        ch?.secondaryAdminUrl || 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
      secondaryFeedUrl: ch?.secondaryFeedUrl || undefined,
      hasSecondaryFeedToken: Boolean(ch?.secondaryFeedToken),
      hasShipnativeCredentials: Boolean(
        (process.env.SHIPNATIVE_LOGIN?.trim() && process.env.SHIPNATIVE_PASSWORD?.trim()) ||
          (ch?.shipnativeLogin?.trim() && ch?.shipnativePassword?.trim()),
      ),
      shipnativeLogin: process.env.SHIPNATIVE_LOGIN?.trim() || ch?.shipnativeLogin?.trim() || undefined,
    },
    gds: (() => {
      const hasEnvAmadeus = Boolean(
        process.env.AMADEUS_CLIENT_ID?.trim() && process.env.AMADEUS_CLIENT_SECRET?.trim(),
      );
      const hasEnvCustomGds = Boolean(
        process.env.GDS_API_URL?.trim() && process.env.GDS_API_KEY?.trim(),
      );
      const hasStoreAmadeus = Boolean(ch?.gdsClientId?.trim() && ch?.gdsClientSecret?.trim());
      const hasStoreCustomGds = Boolean(ch?.gdsApiUrl?.trim() && ch?.gdsApiKey?.trim());
      const hasLiveCredentials =
        hasEnvAmadeus || hasEnvCustomGds || hasStoreAmadeus || hasStoreCustomGds;
      const provider: GdsProvider =
        ch?.gdsProvider || (hasEnvAmadeus || hasStoreAmadeus ? 'amadeus' : 'smart_catalog');
      return {
        configured: true,
        mode: hasLiveCredentials ? ('live_api' as const) : ('catalog' as const),
        provider,
        agentCode: ch?.gdsAgentCode || 'TAS-FEYA-01',
        hasLiveCredentials,
        markupPercent: typeof ch?.gdsMarkupPercent === 'number' ? ch.gdsMarkupPercent : 8,
      };
    })(),
  };
}

function sanitizeSettingsForClient(settings: PersistedStore['settings']) {
  const ch = settings.channels;
  return {
    ...settings,
    channels: ch
      ? {
          telegramUsername: ch.telegramUsername || '@feya_travel_1',
          telegramChannelUrl: ch.telegramChannelUrl || 'https://t.me/feya_travell',
          clinicTelegramUrl: ch.clinicTelegramUrl || 'https://t.me/+YH9pYqM3O0lmOTEy',
          instagramUsername: ch.instagramUsername || '@feyabeauty.dermauz',
          travelInstagramUsername: ch.travelInstagramUsername || '@feya.travel.uz',
          phoneNumber: ch.phoneNumber || '+998934273734',
          travelPhoneNumber: ch.travelPhoneNumber || '+998995687886',
          websiteUrl: ch.websiteUrl || 'https://feya-beautiy-derma-uz.shipnative.uz',
          websiteAdminUrl: ch.websiteAdminUrl || 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
          websiteFeedUrl: ch.websiteFeedUrl || '',
          secondarySiteUrl:
            ch.secondarySiteUrl || 'https://kosmetika-va-kosmetologiya-say.shipnative.uz',
          secondaryAdminUrl:
            ch.secondaryAdminUrl || 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
          secondaryFeedUrl: ch.secondaryFeedUrl || '',
          shipnativeLogin: ch.shipnativeLogin || '',
          gdsProvider: ch.gdsProvider || 'smart_catalog',
          gdsAgentCode: ch.gdsAgentCode || 'TAS-FEYA-01',
          gdsMarkupPercent: typeof ch?.gdsMarkupPercent === 'number' ? ch.gdsMarkupPercent : 8,
        }
      : undefined,
  };
}

function recordWebsiteMessageThread(
  store: PersistedStore,
  order: WebsiteOrder,
  nowIso: string,
) {
  const msgParts: string[] = [];
  if (order.notes) msgParts.push(order.notes);
  if (order.visitDate) msgParts.push(`Kelish sanasi: ${order.visitDate}`);
  if (order.debtAmount && order.debtAmount > 0) {
    msgParts.push(
      `Qarz: ${order.debtAmount.toLocaleString('ru-RU')} so‘m${order.dueDate ? ` (muddat: ${order.dueDate})` : ''}`,
    );
  }
  if (msgParts.length === 0) return;

  const summaryText = `[Sayt: ${order.productOrService}] ${msgParts.join(' · ')}`.slice(0, 500);
  const handle = order.telegramUsername ? `${order.customerName} (${order.telegramUsername})` : `${order.customerName} (${order.phone})`;
  const channel: CommunicationThread['channel'] = 'website';
  store.communications = store.communications || [];
  const existing = store.communications.find(
    (t) =>
      t.channel === 'website' &&
      ((order.customerId && t.customerId === order.customerId) ||
        normalizePhone(t.externalContact) === normalizePhone(order.phone) ||
        (order.telegramUsername && t.externalContact.toLowerCase().includes(order.telegramUsername.toLowerCase()))),
  );
  if (existing) {
    const duplicate = existing.messages.some((m) => m.text === summaryText);
    if (!duplicate) {
      existing.messages.push({
        id: newId('msg'),
        sender: 'client',
        text: summaryText,
        timestamp: nowIso,
      });
      existing.status = 'open';
      existing.updatedAt = nowIso;
    }
    return;
  }

  store.communications.unshift({
    id: newId('thr'),
    channel,
    externalContact: handle,
    customerId: order.customerId,
    status: 'open',
    direction: 'inbound',
    messages: [
      {
        id: newId('msg'),
        sender: 'client',
        text: summaryText,
        timestamp: nowIso,
      },
    ],
    updatedAt: nowIso,
  });
}

function requireStaff(permission?: Permission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Kirish talab qilinadi' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Sessiya muddati tugagan yoki yaroqsiz' });
      return;
    }
    const store = loadStore();
    const user = store.staff.find((s) => s.id === session.staffId && s.active);
    if (!user) {
      res.status(401).json({ error: 'Foydalanuvchi faol emas' });
      return;
    }
    if (permission && !hasRolePermission(user.role, permission)) {
      res.status(403).json({ error: 'Ushbu bo‘limga kirish ruxsati yo‘q' });
      return;
    }
    req.staffUser = user;
    next();
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16mb' }));
  try {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.mkdirSync(AUDIO_UPLOADS_DIR, { recursive: true });
  } catch (err) {
    console.warn('Could not initialize uploads directory:', err);
  }
  app.use('/uploads', express.static(UPLOADS_DIR));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Juda ko‘p urinish. Keyinroq qayta urinib ko‘ring.' },
  });

  // --- AUTH ENDPOINTS ---
  app.get('/api/auth/status', (_req, res) => {
    const store = loadStore();
    res.json({
      needsBootstrap: !store.superAdminClaimed,
      hasAdminEnvPasscode: false,
    });
  });

  app.post('/api/auth/bootstrap', authLimiter, (req, res) => {
    const store = loadStore();
    if (store.superAdminClaimed) {
      res.status(409).json({ error: 'Super Admin paroli allaqachon o‘rnatilgan' });
      return;
    }
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || 'Feya Super Admin').trim();
    if (password.length < 6) {
      res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak' });
      return;
    }
    const superAdmin = store.staff.find((s) => s.role === 'super_admin');
    if (!superAdmin) {
      res.status(500).json({ error: 'Super Admin profili topilmadi' });
      return;
    }
    if (fullName.length >= 2) {
      superAdmin.fullName = fullName.slice(0, 120);
    }
    const { salt, hash } = hashPassword(password);
    store.credentials = store.credentials.filter((c) => c.staffId !== superAdmin.id);
    store.credentials.push({ staffId: superAdmin.id, salt, passwordHash: hash });
    store.superAdminClaimed = true;
    appendAudit(store, superAdmin, 'ADMIN_BOOTSTRAP', 'auth', 'Super Admin boshlang‘ich paroli o‘rnatildi');
    saveStore(store);

    const token = signSessionToken({
      staffId: superAdmin.id,
      role: superAdmin.role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token, user: superAdmin });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const optionalGmail = String(req.body?.gmail || '').trim().toLowerCase();
    if (!username || !password) {
      res.status(400).json({ error: 'Login va parolni kiriting' });
      return;
    }

    const store = loadStore();
    const staff = store.staff.find((s) => matchesStaffLoginIdentifier(s, username));
    if (!staff) {
      res.status(401).json({ error: 'Login yoki parol noto‘g‘ri' });
      return;
    }

    if (optionalGmail && staff.role === 'super_admin' && !isValidGmailAddress(optionalGmail)) {
      res.status(400).json({ error: 'Super Admin uchun to‘g‘ri @gmail.com pochta manzilini kiriting' });
      return;
    }

    let valid = false;
    const cred = store.credentials.find((c) => c.staffId === staff.id);
    if (cred) {
      valid = verifyPassword(password, cred.salt, cred.passwordHash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Login yoki parol noto‘g‘ri' });
      return;
    }

    const gmailTag = optionalGmail && staff.role === 'super_admin' ? ` (${optionalGmail})` : '';
    appendAudit(store, staff, 'LOGIN', 'auth', `${staff.fullName}${gmailTag} tizimga kirdi`);
    saveStore(store);

    const token = signSessionToken({
      staffId: staff.id,
      role: staff.role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token, user: optionalGmail && staff.role === 'super_admin' ? { ...staff, email: optionalGmail } : staff });
  });

  app.post('/api/auth/firebase-exchange', authLimiter, async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    const loginInput = String(req.body?.username || '').trim();
    const passwordInput = String(req.body?.password || '');
    if (!idToken) {
      res.status(400).json({ error: 'Firebase ID token yuborilmadi' });
      return;
    }
    if (!loginInput || !passwordInput) {
      res.status(400).json({
        error: 'Istalgan Gmail bilan kirish uchun ham Super Admin logini va parolini kiritish shart.',
      });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = (decoded.email || '').toLowerCase();
      if (!email || !decoded.email_verified) {
        res.status(403).json({ error: 'Tasdiqlangan @gmail.com pochta hisobi talab qilinadi' });
        return;
      }

      const store = loadStore();
      const superAdmin = store.staff.find((s) => s.role === 'super_admin' && s.active);
      if (!superAdmin) {
        res.status(403).json({ error: 'Faol Super Admin profili topilmadi.' });
        return;
      }

      let passwordMatches = false;
      const cred = store.credentials.find((c) => c.staffId === superAdmin.id);
      if (cred) {
        passwordMatches = verifyPassword(passwordInput, cred.salt, cred.passwordHash);
      }

      const authCheck = verifySuperAdminGmailAuth(
        superAdmin,
        email,
        Boolean(decoded.email_verified),
        loginInput,
        passwordMatches,
      );
      if (!authCheck.allowed) {
        res.status(403).json({ error: authCheck.error });
        return;
      }

      appendAudit(
        store,
        superAdmin,
        'GOOGLE_LOGIN',
        'auth',
        `${superAdmin.fullName} Gmail (${email}) + aniq login/parol orqali kirdi`,
      );
      saveStore(store);

      const token = signSessionToken({
        staffId: superAdmin.id,
        role: superAdmin.role,
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });
      res.json({ token, user: { ...superAdmin, email } });
    } catch (err) {
      console.error('Firebase token verification error:', err);
      res.status(401).json({ error: 'Firebase tokeni tekshirilmadi' });
    }
  });

  app.get('/api/auth/me', requireStaff(), (req: AuthedRequest, res) => {
    res.json({ user: req.staffUser });
  });

  // --- UNIFIED BOOTSTRAP PAYLOAD (RBAC FILTERED) ---
  app.get('/api/crm/bootstrap', requireStaff(), (req: AuthedRequest, res) => {
    const store = loadStore();
    const user = req.staffUser!;
    const role = user.role;

    const canSeeFinance = hasRolePermission(role, 'view_finance');
    const canSeeClinic = hasRolePermission(role, 'view_clinic');
    const canSeeTravel = hasRolePermission(role, 'view_travel');
    const canSeeStore = hasRolePermission(role, 'view_store');
    const canSeeComms = hasRolePermission(role, 'view_comms');
    const canSeeWebsite =
      hasRolePermission(role, 'view_website') || canSeeFinance || canSeeStore;
    const canSeeVoice = hasRolePermission(role, 'view_voice_recordings');
    const canSeeTasks = hasRolePermission(role, 'view_tasks');
    const canSeeAudit = hasRolePermission(role, 'view_audit_logs');
    const canManageStaff = hasRolePermission(role, 'manage_staff');

    const withCredentialFlag = (s: StaffUser): StaffUser => ({
      ...s,
      hasPassword: store.credentials.some((c) => c.staffId === s.id),
    });

    res.json({
      user,
      integrations: getIntegrationStatus(
        store,
        hasRolePermission(role, 'manage_website') || canSeeComms,
      ),
      settings: sanitizeSettingsForClient(store.settings),
      staff: canManageStaff
        ? store.staff.map(withCredentialFlag)
        : store.staff.map((s) => ({
            id: s.id,
            username: s.username,
            email: '',
            fullName: s.fullName,
            role: s.role,
            assignedModule: s.assignedModule,
            specialty: s.specialty,
            workSchedule: s.workSchedule,
            ...(canSeeFinance
              ? {
                  baseSalary: s.baseSalary,
                  commissionRatePercent: s.commissionRatePercent,
                }
              : {}),
            active: s.active,
            createdAt: s.createdAt,
          })),
      customers: store.customers.map((c) => sanitizeCustomerForRole(c, role)),
      clinicServices: canSeeClinic || canSeeFinance ? store.clinicServices : [],
      appointments: canSeeClinic || canSeeFinance ? store.appointments : [],
      tickets: canSeeTravel || canSeeFinance ? store.tickets : [],
      categories: canSeeStore || canSeeFinance || canSeeClinic ? store.categories : [],
      products: canSeeStore || canSeeFinance || canSeeClinic ? store.products : [],
      stockMovements: canSeeStore ? store.stockMovements : [],
      sales: canSeeStore || canSeeFinance ? store.sales : [],
      expenses: canSeeFinance ? store.expenses : [],
      communications: canSeeComms ? store.communications : [],
      voiceRecordings: canSeeVoice ? filterVisibleVoiceRecordings(store.voiceRecordings, user) : [],
      tasks: canSeeTasks ? store.tasks : [],
      leads: canSeeTasks ? store.leads : [],
      tourQuotes: canSeeTravel || canSeeTasks || canSeeFinance ? store.tourQuotes || [] : [],
      websiteOrders: canSeeWebsite ? store.websiteOrders : [],
      reminders: canSeeComms || canSeeFinance || canSeeClinic ? store.reminders || [] : [],
      payroll: canSeeFinance ? calculateStaffPayroll(store.staff, store.appointments, store.sales) : [],
      shiftClosings: canSeeFinance ? store.shiftClosings : [],
      notifications: store.notifications,
      auditLogs: canSeeAudit ? store.auditLogs : [],
    });
  });

  // --- CUSTOMERS & DUPLICATE DETECTION ---
  app.post('/api/crm/customers', requireStaff('manage_customers'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const fullName = String(req.body?.fullName || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();
    const forceCreate = Boolean(req.body?.forceCreate);

    if (fullName.length < 2 || !isValidNormalizedPhone(rawPhone)) {
      res.status(400).json({ error: 'Ism-familiya (kamida 2 belgi) va to‘g‘ri telefon raqamini kiriting' });
      return;
    }
    const phone = normalizePhone(rawPhone);
    const duplicates = findDuplicateCustomers(store.customers, phone, fullName);
    if (duplicates.length > 0 && !forceCreate) {
      res.status(409).json({
        error: 'Ehtimoliy dublikat mijoz topildi',
        duplicates: duplicates.map((d) => sanitizeCustomerForRole(d, actor.role)),
      });
      return;
    }

    const now = new Date().toISOString();
    const canWritePassport = hasRolePermission(actor.role, 'view_passport_pii');
    const customer: Customer = {
      id: newId('cust'),
      fullName: fullName.slice(0, 120),
      phone,
      telegramUsername: req.body?.telegramUsername ? normalizeHandle(String(req.body.telegramUsername)) : undefined,
      birthDate: req.body?.birthDate ? String(req.body.birthDate).slice(0, 20) : undefined,
      source: String(req.body?.source || 'To‘g‘ridan-to‘g‘ri').slice(0, 60),
      skinType: req.body?.skinType ? String(req.body.skinType).slice(0, 120) : undefined,
      carePrescription: req.body?.carePrescription ? String(req.body.carePrescription).slice(0, 1000) : undefined,
      notes: req.body?.notes ? String(req.body.notes).slice(0, 1000) : undefined,
      assignedStaffId: req.body?.assignedStaffId ? String(req.body.assignedStaffId) : actor.id,
      ...(canWritePassport && req.body?.passportSeriesNumber
        ? {
            passportSeriesNumber: String(req.body.passportSeriesNumber).slice(0, 40),
            passportExpiry: req.body?.passportExpiry ? String(req.body.passportExpiry).slice(0, 20) : undefined,
            citizenship: req.body?.citizenship ? String(req.body.citizenship).slice(0, 60) : undefined,
          }
        : {}),
      createdAt: now,
      updatedAt: now,
    };

    store.customers.unshift(customer);
    pushNotification(
      store,
      'new_customer',
      'Yangi mijoz qo‘shildi',
      `${customer.fullName} (${customer.phone}) yagona bazaga kiritildi.`,
      'all',
    );
    appendAudit(store, actor, 'CREATE_CUSTOMER', 'customers', `Mijoz yaratildi: ${customer.fullName}`, customer.id);
    saveStore(store);

    res.status(201).json({ customer: sanitizeCustomerForRole(customer, actor.role) });
  });

  app.patch('/api/crm/customers/:id', requireStaff('manage_customers'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const customer = store.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ error: 'Mijoz topilmadi' });
      return;
    }

    if (req.body?.fullName) customer.fullName = String(req.body.fullName).trim().slice(0, 120);
    if (req.body?.phone) {
      if (!isValidNormalizedPhone(String(req.body.phone))) {
        res.status(400).json({ error: 'Telefon raqami noto‘g‘ri' });
        return;
      }
      customer.phone = normalizePhone(String(req.body.phone));
    }
    if (req.body?.telegramUsername !== undefined) {
      customer.telegramUsername = req.body.telegramUsername
        ? normalizeHandle(String(req.body.telegramUsername))
        : undefined;
    }
    if (req.body?.birthDate !== undefined) customer.birthDate = String(req.body.birthDate || '').slice(0, 20) || undefined;
    if (req.body?.source) customer.source = String(req.body.source).slice(0, 60);
    if (req.body?.skinType !== undefined) customer.skinType = String(req.body.skinType || '').slice(0, 120) || undefined;
    if (req.body?.carePrescription !== undefined) {
      customer.carePrescription = String(req.body.carePrescription || '').slice(0, 1000) || undefined;
    }
    if (req.body?.notes !== undefined) customer.notes = String(req.body.notes || '').slice(0, 1000);
    if (req.body?.assignedStaffId) customer.assignedStaffId = String(req.body.assignedStaffId);

    if (hasRolePermission(actor.role, 'view_passport_pii')) {
      if (req.body?.passportSeriesNumber !== undefined) {
        customer.passportSeriesNumber = String(req.body.passportSeriesNumber || '').slice(0, 40) || undefined;
      }
      if (req.body?.passportExpiry !== undefined) {
        customer.passportExpiry = String(req.body.passportExpiry || '').slice(0, 20) || undefined;
      }
      if (req.body?.citizenship !== undefined) {
        customer.citizenship = String(req.body.citizenship || '').slice(0, 60) || undefined;
      }
    }

    customer.updatedAt = new Date().toISOString();
    appendAudit(store, actor, 'UPDATE_CUSTOMER', 'customers', `Mijoz yangilandi: ${customer.fullName}`, customer.id);
    saveStore(store);

    res.json({ customer: sanitizeCustomerForRole(customer, actor.role) });
  });

  app.post('/api/crm/customers/merge', requireStaff('manage_customers'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    if (!['super_admin', 'admin', 'manager'].includes(actor.role)) {
      res.status(403).json({ error: 'Dublikat mijozlarni birlashtirish faqat rahbarlarga ruxsat etilgan' });
      return;
    }
    const targetId = String(req.body?.targetId || '');
    const sourceId = String(req.body?.sourceId || '');
    const target = store.customers.find((c) => c.id === targetId);
    const source = store.customers.find((c) => c.id === sourceId);
    if (!target || !source || targetId === sourceId) {
      res.status(400).json({ error: 'Birlashtirish uchun mijozlar noto‘g‘ri tanlangan' });
      return;
    }

    for (const a of store.appointments) if (a.customerId === sourceId) a.customerId = targetId;
    for (const t of store.tickets) if (t.customerId === sourceId) t.customerId = targetId;
    for (const s of store.sales) if (s.customerId === sourceId) s.customerId = targetId;
    for (const c of store.communications) if (c.customerId === sourceId) c.customerId = targetId;

    if (!target.passportSeriesNumber && source.passportSeriesNumber) {
      target.passportSeriesNumber = source.passportSeriesNumber;
      target.passportExpiry = source.passportExpiry;
      target.citizenship = source.citizenship;
    }
    if (source.notes) {
      target.notes = [target.notes, source.notes].filter(Boolean).join('\n').slice(0, 1000);
    }
    target.updatedAt = new Date().toISOString();
    store.customers = store.customers.filter((c) => c.id !== sourceId);

    appendAudit(store, actor, 'MERGE_CUSTOMERS', 'customers', `${source.fullName} -> ${target.fullName} profiliga birlashtirildi`, targetId);
    saveStore(store);
    res.json({ customer: sanitizeCustomerForRole(target, actor.role) });
  });

  // --- CLINIC SERVICES & APPOINTMENTS ---
  app.post('/api/crm/clinic/services', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const name = String(req.body?.name || '').trim();
    const price = Math.max(0, Number(req.body?.price) || 0);
    const durationMinutes = Math.max(5, Number(req.body?.durationMinutes) || 45);
    if (name.length < 2) {
      res.status(400).json({ error: 'Xizmat nomini kiriting' });
      return;
    }
    const service = {
      id: newId('srv'),
      name: name.slice(0, 120),
      description: String(req.body?.description || '').slice(0, 600),
      price,
      durationMinutes,
      active: req.body?.active !== false,
    };
    store.clinicServices.push(service);
    appendAudit(store, actor, 'CREATE_SERVICE', 'clinic_services', `Xizmat qo‘shildi: ${service.name}`, service.id);
    saveStore(store);
    res.status(201).json({ service });
  });

  app.patch('/api/crm/clinic/services/:id', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const service = store.clinicServices.find((s) => s.id === req.params.id);
    if (!service) {
      res.status(404).json({ error: 'Xizmat topilmadi' });
      return;
    }
    if (req.body?.name) service.name = String(req.body.name).trim().slice(0, 120);
    if (req.body?.description !== undefined) service.description = String(req.body.description).slice(0, 600);
    if (req.body?.price !== undefined) service.price = Math.max(0, Number(req.body.price) || 0);
    if (req.body?.durationMinutes !== undefined) service.durationMinutes = Math.max(5, Number(req.body.durationMinutes) || 45);
    if (req.body?.active !== undefined) service.active = Boolean(req.body.active);

    appendAudit(store, actor, 'UPDATE_SERVICE', 'clinic_services', `Xizmat yangilandi: ${service.name}`, service.id);
    saveStore(store);
    res.json({ service });
  });

  app.delete('/api/crm/clinic/services/:id', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const exists = store.clinicServices.find((s) => s.id === req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Xizmat topilmadi' });
      return;
    }
    store.clinicServices = store.clinicServices.filter((s) => s.id !== req.params.id);
    appendAudit(store, actor, 'DELETE_SERVICE', 'clinic_services', `Xizmat o‘chirildi: ${exists.name}`, exists.id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/crm/clinic/appointments', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const customerId = String(req.body?.customerId || '');
    const cosmetologistId = String(req.body?.cosmetologistId || '');
    const serviceId = String(req.body?.serviceId || '');
    const date = String(req.body?.date || '');
    const time = String(req.body?.time || '');

    const customer = store.customers.find((c) => c.id === customerId);
    const cosmetologist = store.staff.find((s) => s.id === cosmetologistId);
    const service = store.clinicServices.find((s) => s.id === serviceId);
    if (!customer || !cosmetologist || !service || !date || !time) {
      res.status(400).json({ error: 'Mijoz, kosmetolog, xizmat, sana va vaqtni to‘liq kiriting' });
      return;
    }

    const conflict = hasAppointmentConflict(
      store.appointments,
      cosmetologistId,
      date,
      time,
      service.durationMinutes,
    );
    if (conflict) {
      res.status(409).json({
        error: `${cosmetologist.fullName} uchun ${date} ${time} vaqti band. Boshqa vaqt tanlang.`,
      });
      return;
    }

    const totalAmount = Math.max(0, Number(req.body?.totalAmount ?? service.price));
    const paidAmount = Math.max(0, Math.min(totalAmount, Number(req.body?.paidAmount || 0)));
    const paymentMethod = paidAmount > 0 ? (req.body?.paymentMethod || 'cash') : 'unpaid';
    const now = new Date().toISOString();

    const appointment: Appointment = {
      id: newId('appt'),
      customerId,
      cosmetologistId,
      serviceId,
      date,
      time,
      durationMinutes: service.durationMinutes,
      status: 'scheduled',
      totalAmount,
      paidAmount,
      paymentMethod,
      dueDate: req.body?.dueDate ? String(req.body.dueDate).slice(0, 20) : undefined,
      nextVisitDate: req.body?.nextVisitDate ? String(req.body.nextVisitDate).slice(0, 10) : undefined,
      nextVisitNote: req.body?.nextVisitNote ? String(req.body.nextVisitNote).trim().slice(0, 300) : undefined,
      payments:
        paidAmount > 0
          ? [
              {
                id: newId('pay'),
                amount: paidAmount,
                method: paymentMethod === 'unpaid' ? 'cash' : paymentMethod,
                paidAt: now,
                note: 'Boshlang‘ich to‘lov',
              },
            ]
          : [],
      notes: req.body?.notes ? String(req.body.notes).slice(0, 500) : undefined,
      createdAt: now,
    };

    store.appointments.unshift(appointment);
    if (totalAmount > paidAmount && paidAmount > 0) {
      pushNotification(
        store,
        'debt_created',
        'Qisman to‘lov qayd etildi',
        `${customer.fullName}: ${(totalAmount - paidAmount).toLocaleString('ru-RU')} so‘m qarzdorlik.`,
        'clinic',
      );
    }
    appendAudit(
      store,
      actor,
      'CREATE_APPOINTMENT',
      'appointments',
      `Qabul yozildi: ${customer.fullName} — ${service.name} (${date} ${time})`,
      appointment.id,
    );
    saveStore(store);
    res.status(201).json({ appointment });
  });

  app.patch('/api/crm/clinic/appointments/:id', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const appt = store.appointments.find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Qabul topilmadi' });
      return;
    }

    const nextDate = req.body?.date ? String(req.body.date) : appt.date;
    const nextTime = req.body?.time ? String(req.body.time) : appt.time;
    const nextCosm = req.body?.cosmetologistId ? String(req.body.cosmetologistId) : appt.cosmetologistId;
    const nextStatus = (req.body?.status || appt.status) as AppointmentStatus;

    if (
      nextStatus !== 'cancelled' &&
      (nextDate !== appt.date || nextTime !== appt.time || nextCosm !== appt.cosmetologistId)
    ) {
      const conflict = hasAppointmentConflict(
        store.appointments,
        nextCosm,
        nextDate,
        nextTime,
        appt.durationMinutes,
        appt.id,
      );
      if (conflict) {
        res.status(409).json({ error: 'Tanlangan vaqtda kosmetolog band' });
        return;
      }
    }

    appt.date = nextDate;
    appt.time = nextTime;
    appt.cosmetologistId = nextCosm;
    appt.status = nextStatus;
    if (req.body?.dueDate !== undefined) {
      appt.dueDate = req.body.dueDate ? String(req.body.dueDate).slice(0, 10) : undefined;
    }
    if (req.body?.nextVisitDate !== undefined) {
      appt.nextVisitDate = req.body.nextVisitDate ? String(req.body.nextVisitDate).slice(0, 10) : undefined;
    }
    if (req.body?.nextVisitNote !== undefined) {
      appt.nextVisitNote = req.body.nextVisitNote ? String(req.body.nextVisitNote).trim().slice(0, 300) : undefined;
    }

    if (nextStatus === 'cancelled') {
      const customer = store.customers.find((c) => c.id === appt.customerId);
      pushNotification(
        store,
        'appointment_cancelled',
        'Qabul bekor qilindi',
        `${customer?.fullName || 'Mijoz'} (${appt.date} ${appt.time}) qabuli bekor qilindi.`,
        'clinic',
      );
    }

    appendAudit(
      store,
      actor,
      'UPDATE_APPOINTMENT',
      'appointments',
      `Qabul holati: ${appt.status} (${appt.date} ${appt.time})`,
      appt.id,
    );
    saveStore(store);
    res.json({ appointment: appt });
  });

  app.post('/api/crm/clinic/appointments/:id/payments', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const appt = store.appointments.find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Qabul topilmadi' });
      return;
    }
    const amount = Math.max(0, Number(req.body?.amount) || 0);
    const method = req.body?.method as 'cash' | 'card' | 'transfer';
    if (amount <= 0 || !['cash', 'card', 'transfer'].includes(method)) {
      res.status(400).json({ error: 'To‘lov summasi va usulini to‘g‘ri kiriting' });
      return;
    }
    const remaining = Math.max(0, appt.totalAmount - appt.paidAmount);
    const applied = Math.min(amount, remaining || amount);
    appt.paidAmount += applied;
    appt.paymentMethod = method;
    appt.payments.push({
      id: newId('pay'),
      amount: applied,
      method,
      paidAt: new Date().toISOString(),
      note: req.body?.note ? String(req.body.note).slice(0, 200) : undefined,
    });

    const customer = store.customers.find((c) => c.id === appt.customerId);
    if (customer) {
      const cashback = computeBonusCashback(applied, store.settings.loyaltyCashbackPercent ?? 2);
      customer.bonusPoints = Math.max(0, (customer.bonusPoints || 0) + cashback);
      customer.updatedAt = new Date().toISOString();
    }
    pushNotification(
      store,
      'payment_received',
      'Klinika to‘lovi qabul qilindi',
      `${customer?.fullName || 'Mijoz'}: ${applied.toLocaleString('ru-RU')} so‘m (${method}).`,
      'clinic',
    );
    appendAudit(
      store,
      actor,
      'ADD_CLINIC_PAYMENT',
      'appointments',
      `To‘lov qo‘shildi: ${applied} (${method})`,
      appt.id,
    );
    saveStore(store);
    res.json({ appointment: appt });
  });

  // --- CUSTOMER BONUS ADJUSTMENT ---
  app.post('/api/crm/customers/:id/bonus', requireStaff('manage_customers'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const customer = store.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ error: 'Mijoz topilmadi' });
      return;
    }
    const delta = Math.round(Number(req.body?.delta) || 0);
    const reason = String(req.body?.reason || '').trim().slice(0, 140);
    if (delta === 0) {
      res.status(400).json({ error: 'Bonus qiymatini kiriting' });
      return;
    }
    const nextBalance = Math.max(0, (customer.bonusPoints || 0) + delta);
    customer.bonusPoints = nextBalance;
    customer.updatedAt = new Date().toISOString();
    appendAudit(
      store,
      actor,
      'ADJUST_CUSTOMER_BONUS',
      'customers',
      `${customer.fullName}: bonus ${delta > 0 ? '+' : ''}${delta} (${reason || 'Qo‘lda tahrir'}). Balans: ${nextBalance}`,
      customer.id,
    );
    saveStore(store);
    res.json({ customer: sanitizeCustomerForRole(customer, actor.role) });
  });

  // --- TRAVEL / AVIA KASSA ---
  app.post('/api/crm/travel/tickets', requireStaff('manage_travel'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const customerId = String(req.body?.customerId || '');
    const customer = store.customers.find((c) => c.id === customerId);
    if (!customer) {
      res.status(400).json({ error: 'Yo‘lovchini tanlang' });
      return;
    }
    const origin = String(req.body?.origin || '').trim();
    const destination = String(req.body?.destination || '').trim();
    const departureDate = String(req.body?.departureDate || '').trim();
    if (!origin || !destination || !departureDate) {
      res.status(400).json({ error: 'Yo‘nalish va uchish sanasini kiriting' });
      return;
    }

    const salePrice = Math.max(0, Number(req.body?.salePrice) || 0);
    const supplierCost = Math.max(0, Number(req.body?.supplierCost) || 0);
    const status = (req.body?.status || 'booked') as TicketStatus;
    const { commission, netProfit } = computeTicketEconomics(salePrice, supplierCost, status);

    const pnrCode = req.body?.pnrCode ? sanitizePnrInput(String(req.body.pnrCode)) : undefined;
    const gdsSource = req.body?.gdsSource ? String(req.body.gdsSource).trim().slice(0, 60) : undefined;

    const ticket: AviaTicket = {
      id: newId('tkt'),
      customerId,
      origin: origin.slice(0, 60),
      destination: destination.slice(0, 60),
      departureDate: departureDate.slice(0, 20),
      returnDate: req.body?.returnDate ? String(req.body.returnDate).slice(0, 20) : undefined,
      airline: String(req.body?.airline || 'Manual entry').slice(0, 80),
      flightNumber: String(req.body?.flightNumber || '').slice(0, 30),
      ticketNumber: String(req.body?.ticketNumber || '').slice(0, 60),
      salePrice,
      supplierCost,
      commission,
      netProfit,
      cashierId: String(req.body?.cashierId || actor.id),
      status,
      pnrCode: pnrCode || undefined,
      gdsSource,
      notes: req.body?.notes ? String(req.body.notes).slice(0, 500) : undefined,
      createdAt: new Date().toISOString(),
    };

    store.tickets.unshift(ticket);
    pushNotification(
      store,
      'ticket_sold',
      'Yangi aviachipta buyurtmasi',
      `${customer.fullName}: ${ticket.origin} → ${ticket.destination} (${ticket.status})`,
      'travel',
    );
    appendAudit(
      store,
      actor,
      'CREATE_TICKET',
      'tickets',
      `Chipta: ${ticket.origin} -> ${ticket.destination}, komissiya ${commission}`,
      ticket.id,
    );
    saveStore(store);
    res.status(201).json({ ticket });
  });

  app.patch('/api/crm/travel/tickets/:id', requireStaff('manage_travel'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const ticket = store.tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Chipta topilmadi' });
      return;
    }

    if (req.body?.airline !== undefined) ticket.airline = String(req.body.airline).slice(0, 80);
    if (req.body?.flightNumber !== undefined) ticket.flightNumber = String(req.body.flightNumber).slice(0, 30);
    if (req.body?.ticketNumber !== undefined) ticket.ticketNumber = String(req.body.ticketNumber).slice(0, 60);
    if (req.body?.pnrCode !== undefined) {
      ticket.pnrCode = sanitizePnrInput(String(req.body.pnrCode || '')) || undefined;
    }
    if (req.body?.gdsSource !== undefined) {
      ticket.gdsSource = String(req.body.gdsSource || '').trim().slice(0, 60) || undefined;
    }
    if (req.body?.returnDate !== undefined) ticket.returnDate = String(req.body.returnDate || '').slice(0, 20) || undefined;
    if (req.body?.salePrice !== undefined) ticket.salePrice = Math.max(0, Number(req.body.salePrice) || 0);
    if (req.body?.supplierCost !== undefined) ticket.supplierCost = Math.max(0, Number(req.body.supplierCost) || 0);
    if (req.body?.status) ticket.status = req.body.status as TicketStatus;

    const econ = computeTicketEconomics(ticket.salePrice, ticket.supplierCost, ticket.status);
    ticket.commission = econ.commission;
    ticket.netProfit = econ.netProfit;

    appendAudit(
      store,
      actor,
      'UPDATE_TICKET',
      'tickets',
      `Chipta yangilandi (${ticket.status}): ${ticket.origin} -> ${ticket.destination}`,
      ticket.id,
    );
    saveStore(store);
    res.json({ ticket });
  });

  const amadeusTokenCache: { token?: string; expiresAt: number; cacheKey?: string } = { expiresAt: 0 };

  async function getAmadeusAccessToken(clientId: string, clientSecret: string, baseHost: string): Promise<string> {
    const cacheKey = `${baseHost}:${clientId}`;
    if (amadeusTokenCache.token && amadeusTokenCache.cacheKey === cacheKey && Date.now() < amadeusTokenCache.expiresAt) {
      return amadeusTokenCache.token;
    }
    const tokenRes = await fetch(`${baseHost}/v1/security/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });
    if (!tokenRes.ok) {
      throw new Error(`Amadeus auth status ${tokenRes.status}`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
    if (!tokenJson.access_token) {
      throw new Error('Amadeus access_token missing');
    }
    amadeusTokenCache.token = tokenJson.access_token;
    amadeusTokenCache.cacheKey = cacheKey;
    amadeusTokenCache.expiresAt = Date.now() + Math.max(60, (tokenJson.expires_in || 1200) - 60) * 1000;
    return tokenJson.access_token;
  }

  app.post('/api/crm/travel/gds-connect', requireStaff('manage_travel'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const allowedProviders: GdsProvider[] = [
      'smart_catalog',
      'amadeus',
      'sabre',
      'travelport',
      'nemo',
      'custom',
    ];
    const rawProvider = String(req.body?.provider || 'smart_catalog') as GdsProvider;
    const provider: GdsProvider = allowedProviders.includes(rawProvider) ? rawProvider : 'smart_catalog';
    const agentCode = String(req.body?.agentCode || '')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 24);
    const markupPercent = Math.max(0, Math.min(50, Number(req.body?.markupPercent ?? 8) || 0));

    const rawApiUrl = typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : '';
    if (rawApiUrl) {
      const urlCheck = validateSafeExternalUrl(rawApiUrl);
      if (!urlCheck.valid) {
        res.status(400).json({ error: urlCheck.error || 'GDS endpoint manzili xavfsizlik talabiga mos emas' });
        return;
      }
    }

    if (!store.settings.channels) {
      store.settings.channels = {
        telegramUsername: '',
        instagramUsername: '',
        phoneNumber: '',
        websiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
        websiteAdminUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      };
    }
    const ch = store.settings.channels;
    ch.gdsProvider = provider;
    if (agentCode) ch.gdsAgentCode = agentCode;
    else if (!ch.gdsAgentCode) ch.gdsAgentCode = 'TAS-FEYA-01';
    ch.gdsMarkupPercent = markupPercent;

    if (rawApiUrl) ch.gdsApiUrl = rawApiUrl.slice(0, 300);
    if (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim()) {
      ch.gdsApiKey = req.body.apiKey.trim().slice(0, 200);
    }
    if (typeof req.body?.clientId === 'string' && req.body.clientId.trim()) {
      ch.gdsClientId = req.body.clientId.trim().slice(0, 160);
    }
    if (typeof req.body?.clientSecret === 'string' && req.body.clientSecret.trim()) {
      ch.gdsClientSecret = req.body.clientSecret.trim().slice(0, 200);
    }

    appendAudit(
      store,
      actor,
      'CONNECT_GDS',
      'settings',
      `GDS sozlandi: provayder=${ch.gdsProvider}, PCC=${ch.gdsAgentCode}, ustama=${ch.gdsMarkupPercent}%`,
    );
    saveStore(store);
    res.json({
      integrations: getIntegrationStatus(store, actor.role === 'super_admin'),
      settings: sanitizeSettingsForClient(store.settings),
    });
  });

  app.post('/api/crm/travel/gds-search', requireStaff('view_travel'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    const ch = store.settings.channels;
    const origin = String(req.body?.origin || 'TAS').trim() || 'TAS';
    const destination = String(req.body?.destination || 'IST').trim() || 'IST';
    const departureDate = String(req.body?.departureDate || new Date().toISOString().slice(0, 10)).trim();
    const adults = Math.max(1, Math.min(9, Math.floor(Number(req.body?.adults) || 1)));
    const markupPercent = typeof ch?.gdsMarkupPercent === 'number' ? ch.gdsMarkupPercent : 8;
    const activeProvider: GdsProvider = ch?.gdsProvider || 'smart_catalog';

    const amadeusId = process.env.AMADEUS_CLIENT_ID?.trim() || ch?.gdsClientId?.trim();
    const amadeusSecret = process.env.AMADEUS_CLIENT_SECRET?.trim() || ch?.gdsClientSecret?.trim();
    const gdsUrl = process.env.GDS_API_URL?.trim() || ch?.gdsApiUrl?.trim();
    const gdsKey = process.env.GDS_API_KEY?.trim() || ch?.gdsApiKey?.trim();

    if (amadeusId && amadeusSecret) {
      try {
        const amadeusHost =
          process.env.AMADEUS_ENV === 'production'
            ? 'https://api.amadeus.com'
            : 'https://test.api.amadeus.com';
        const token = await getAmadeusAccessToken(amadeusId, amadeusSecret, amadeusHost);
        const catalogMeta = searchSmartGdsCatalog({ origin, destination, departureDate, adults, markupPercent })[0];
        const query = new URLSearchParams({
          originLocationCode: catalogMeta?.originCode || origin.slice(0, 3).toUpperCase(),
          destinationLocationCode: catalogMeta?.destinationCode || destination.slice(0, 3).toUpperCase(),
          departureDate,
          adults: String(adults),
          max: '10',
        });
        const upstream = await fetch(`${amadeusHost}/v2/shopping/flight-offers?${query.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (upstream.ok) {
          const payload = await upstream.json();
          const offers = normalizeAmadeusOffers(payload, {
            origin,
            destination,
            departureDate,
            markupPercent,
          });
          if (offers.length > 0) {
            res.json({
              configured: true,
              mode: 'live_api',
              provider: 'amadeus',
              offers,
              notice: 'Amadeus jonli GDS tizimidan dolzarb tariflar olindi.',
            });
            return;
          }
        }
      } catch (err) {
        console.warn('Amadeus live query fallback to Smart Avia catalog:', err);
      }

      const fallbackOffers = searchSmartGdsCatalog({
        origin,
        destination,
        departureDate,
        adults,
        markupPercent,
        provider: 'Smart Avia GDS (Zaxira)',
      });
      res.json({
        configured: true,
        mode: 'catalog',
        provider: 'smart_catalog',
        offers: fallbackOffers,
        notice:
          'Amadeus jonli serveri hozircha javob bermadi — Smart Avia tarif katalogi ko‘rsatildi (PNR qo‘lda tasdiqlanadi).',
      });
      return;
    }

    if (gdsUrl && gdsKey) {
      const urlCheck = validateSafeExternalUrl(gdsUrl);
      if (urlCheck.valid && urlCheck.url) {
        try {
          const upstream = await fetch(urlCheck.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${gdsKey}`,
            },
            body: JSON.stringify({
              origin,
              destination,
              departureDate,
              adults,
            }),
          });
          if (upstream.ok) {
            const raw = (await upstream.json()) as { offers?: GdsFlightOffer[]; data?: unknown };
            if (Array.isArray(raw?.offers) && raw.offers.length > 0) {
              res.json({
                configured: true,
                mode: 'live_api',
                provider: activeProvider,
                offers: raw.offers,
                notice: 'Tashqi GDS shlyuzidan jonli tariflar olindi.',
              });
              return;
            }
            const amadeusNormalized = normalizeAmadeusOffers(raw, {
              origin,
              destination,
              departureDate,
              markupPercent,
            });
            if (amadeusNormalized.length > 0) {
              res.json({
                configured: true,
                mode: 'live_api',
                provider: activeProvider,
                offers: amadeusNormalized,
                notice: 'Tashqi GDS shlyuzidan jonli tariflar olindi.',
              });
              return;
            }
          }
        } catch (err) {
          console.warn('Custom GDS search fallback to Smart Avia catalog:', err);
        }
      }
    }

    const offers = searchSmartGdsCatalog({
      origin,
      destination,
      departureDate,
      adults,
      markupPercent,
    });
    res.json({
      configured: true,
      mode: 'catalog',
      provider: activeProvider,
      offers,
      notice:
        'Shartnoma tarif katalogi faol. Narx va reysni tanlab bir bosishda chipta oching (PNR terminal orqali tasdiqlanadi).',
    });
  });

  // --- COSMETICS STORE: CATEGORIES, PRODUCTS, WAREHOUSE, POS SALES, UPLOAD ---
  app.post('/api/crm/upload', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Faqat PNG, JPG yoki WEBP rasm yuklash mumkin' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Rasm hajmi 2 MB dan oshmasligi kerak' });
      return;
    }
    const safeName = `${Date.now()}_${crypto.randomBytes(5).toString('hex')}.${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, safeName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Noto‘g‘ri fayl yo‘li' });
      return;
    }
    fs.writeFileSync(resolved, buf);
    res.json({ url: `/uploads/${safeName}` });
  });

  app.post('/api/crm/store/categories', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const name = String(req.body?.name || '').trim();
    if (name.length < 2) {
      res.status(400).json({ error: 'Kategoriya nomini kiriting' });
      return;
    }
    const category = {
      id: newId('cat'),
      name: name.slice(0, 80),
      description: req.body?.description ? String(req.body.description).slice(0, 300) : undefined,
    };
    store.categories.push(category);
    appendAudit(store, actor, 'CREATE_CATEGORY', 'categories', `Kategoriya: ${category.name}`, category.id);
    saveStore(store);
    res.status(201).json({ category });
  });

  app.patch('/api/crm/store/categories/:id', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const cat = store.categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Kategoriya topilmadi' });
      return;
    }
    if (req.body?.name) cat.name = String(req.body.name).trim().slice(0, 80);
    if (req.body?.description !== undefined) cat.description = String(req.body.description).slice(0, 300);
    appendAudit(store, actor, 'UPDATE_CATEGORY', 'categories', `Kategoriya yangilandi: ${cat.name}`, cat.id);
    saveStore(store);
    res.json({ category: cat });
  });

  app.delete('/api/crm/store/categories/:id', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const cat = store.categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Kategoriya topilmadi' });
      return;
    }
    store.categories = store.categories.filter((c) => c.id !== req.params.id);
    appendAudit(store, actor, 'DELETE_CATEGORY', 'categories', `Kategoriya o‘chirildi: ${cat.name}`, cat.id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/crm/store/products', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const name = String(req.body?.name || '').trim();
    const sku = String(req.body?.sku || '').trim();
    if (name.length < 2 || !sku) {
      res.status(400).json({ error: 'Mahsulot nomi va kodini kiriting' });
      return;
    }
    const stockQty = Math.max(0, Number(req.body?.stockQty) || 0);
    const product: Product = {
      id: newId('prod'),
      name: name.slice(0, 140),
      imageUrl: req.body?.imageUrl ? String(req.body.imageUrl).slice(0, 400) : undefined,
      categoryId: String(req.body?.categoryId || store.categories[0]?.id || 'cat_1'),
      brand: String(req.body?.brand || 'FEYA').slice(0, 80),
      description: req.body?.description ? String(req.body.description).slice(0, 500) : undefined,
      purchasePrice: Math.max(0, Number(req.body?.purchasePrice) || 0),
      salePrice: Math.max(0, Number(req.body?.salePrice) || 0),
      discountPercent: Math.max(0, Math.min(100, Number(req.body?.discountPercent) || 0)),
      sku: sku.slice(0, 60),
      arrivalDate: String(req.body?.arrivalDate || new Date().toISOString().slice(0, 10)),
      stockQty,
      lowStockThreshold: Math.max(
        0,
        Number(req.body?.lowStockThreshold ?? store.settings.lowStockDefaultThreshold),
      ),
      active: req.body?.active !== false,
      createdAt: new Date().toISOString(),
    };
    store.products.unshift(product);
    if (stockQty > 0) {
      store.stockMovements.unshift({
        id: newId('stk'),
        productId: product.id,
        type: 'in',
        quantity: stockQty,
        note: 'Boshlang‘ich kirim',
        actorName: actor.fullName,
        createdAt: product.createdAt,
      });
    }
    appendAudit(store, actor, 'CREATE_PRODUCT', 'products', `Mahsulot qo‘shildi: ${product.name}`, product.id);
    saveStore(store);
    res.status(201).json({ product });
  });

  app.patch('/api/crm/store/products/:id', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const prod = store.products.find((p) => p.id === req.params.id);
    if (!prod) {
      res.status(404).json({ error: 'Mahsulot topilmadi' });
      return;
    }
    if (req.body?.name) prod.name = String(req.body.name).trim().slice(0, 140);
    if (req.body?.imageUrl !== undefined) prod.imageUrl = String(req.body.imageUrl || '').slice(0, 400) || undefined;
    if (req.body?.categoryId) prod.categoryId = String(req.body.categoryId);
    if (req.body?.brand !== undefined) prod.brand = String(req.body.brand).slice(0, 80);
    if (req.body?.description !== undefined) prod.description = String(req.body.description).slice(0, 500);
    if (req.body?.purchasePrice !== undefined) prod.purchasePrice = Math.max(0, Number(req.body.purchasePrice) || 0);
    if (req.body?.salePrice !== undefined) prod.salePrice = Math.max(0, Number(req.body.salePrice) || 0);
    if (req.body?.discountPercent !== undefined) prod.discountPercent = Math.max(0, Math.min(100, Number(req.body.discountPercent) || 0));
    if (req.body?.sku) prod.sku = String(req.body.sku).slice(0, 60);
    if (req.body?.lowStockThreshold !== undefined) prod.lowStockThreshold = Math.max(0, Number(req.body.lowStockThreshold) || 0);
    if (req.body?.active !== undefined) prod.active = Boolean(req.body.active);

    appendAudit(store, actor, 'UPDATE_PRODUCT', 'products', `Mahsulot tahrirlandi: ${prod.name}`, prod.id);
    saveStore(store);
    res.json({ product: prod });
  });

  app.post('/api/crm/store/stock', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const productId = String(req.body?.productId || '');
    const type = req.body?.type as 'in' | 'out' | 'adjustment';
    const qty = Math.abs(Math.round(Number(req.body?.quantity) || 0));
    const prod = store.products.find((p) => p.id === productId);
    if (!prod || qty <= 0 || !['in', 'out', 'adjustment'].includes(type)) {
      res.status(400).json({ error: 'Ombor harakati ma’lumotlari noto‘g‘ri' });
      return;
    }

    const delta = type === 'out' ? -qty : qty;
    if (prod.stockQty + delta < 0) {
      res.status(400).json({ error: 'Ombordagi qoldiq manfiy bo‘lishi mumkin emas' });
      return;
    }
    prod.stockQty += delta;
    const movement = {
      id: newId('stk'),
      productId: prod.id,
      type,
      quantity: delta,
      note: String(req.body?.note || (type === 'in' ? 'Ombor kirimi' : 'Ombor chiqimi')).slice(0, 200),
      actorName: actor.fullName,
      createdAt: new Date().toISOString(),
    };
    store.stockMovements.unshift(movement);
    if (prod.stockQty <= prod.lowStockThreshold) {
      pushNotification(
        store,
        'low_stock',
        'Kam qolgan mahsulot',
        `${prod.name}: atigi ${prod.stockQty} dona qoldi.`,
        'store',
      );
    }
    appendAudit(store, actor, 'STOCK_MOVEMENT', 'stock_movements', `${prod.name}: ${delta > 0 ? '+' : ''}${delta}`, prod.id);
    saveStore(store);
    res.json({ product: prod, movement });
  });

  app.post('/api/crm/store/sales', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const customerId = String(req.body?.customerId || '');
    const paymentMethod = req.body?.paymentMethod as 'cash' | 'card' | 'transfer';
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const extraDiscount = Math.max(0, Number(req.body?.extraDiscount) || 0);

    const customer = store.customers.find((c) => c.id === customerId);
    if (!customer || !['cash', 'card', 'transfer'].includes(paymentMethod)) {
      res.status(400).json({ error: 'Xaridor va to‘lov usulini tanlang' });
      return;
    }

    const cart: { product: Product; qty: number }[] = [];
    for (const item of rawItems) {
      const prod = store.products.find((p) => p.id === item.productId && p.active);
      if (!prod) {
        res.status(400).json({ error: 'Tanlangan mahsulot topilmadi' });
        return;
      }
      cart.push({ product: prod, qty: Math.round(Number(item.qty) || 0) });
    }

    const calc = computeSaleTotals(cart, extraDiscount);
    if (!calc.valid) {
      res.status(400).json({ error: calc.error });
      return;
    }

    const now = new Date().toISOString();
    const saleId = newId('sale');

    if (store.settings.inventoryTrackingEnabled) {
      for (const entry of cart) {
        entry.product.stockQty -= entry.qty;
        store.stockMovements.unshift({
          id: newId('stk'),
          productId: entry.product.id,
          type: 'sale',
          quantity: -entry.qty,
          note: `Sotuv #${saleId}`,
          actorName: actor.fullName,
          createdAt: now,
        });
        if (entry.product.stockQty <= entry.product.lowStockThreshold) {
          pushNotification(
            store,
            'low_stock',
            'Ombor ogohlantirishi',
            `${entry.product.name} qoldig‘i kam (${entry.product.stockQty} dona).`,
            'store',
          );
        }
      }
    }

    const requestedBonus = Math.max(0, Math.round(Number(req.body?.redeemBonus) || 0));
    const appliedBonus = Math.min(requestedBonus, Math.max(0, customer.bonusPoints || 0), calc.totalAmount);
    const finalTotal = Math.max(0, calc.totalAmount - appliedBonus);
    const paidAmount =
      req.body?.paidAmount !== undefined
        ? Math.max(0, Math.min(finalTotal, Math.round(Number(req.body.paidAmount) || 0)))
        : finalTotal;
    const dueDate = req.body?.dueDate ? String(req.body.dueDate).slice(0, 20) : undefined;
    const notes = req.body?.notes ? String(req.body.notes).slice(0, 400) : undefined;
    const earnedBonus = computeBonusCashback(paidAmount, store.settings.loyaltyCashbackPercent ?? 2);
    customer.bonusPoints = Math.max(0, (customer.bonusPoints || 0) - appliedBonus + earnedBonus);
    customer.updatedAt = now;

    const sale = {
      id: saleId,
      customerId,
      sellerId: actor.id,
      items: cart.map(({ product, qty }) => {
        const lineGross = product.salePrice * qty;
        const disc = Math.round((lineGross * (product.discountPercent || 0)) / 100);
        return {
          productId: product.id,
          productName: product.name,
          qty,
          unitPrice: product.salePrice,
          discountPercent: product.discountPercent,
          lineTotal: lineGross - disc,
        };
      }),
      subtotal: calc.subtotal,
      discountAmount: calc.discountAmount,
      bonusRedeemed: appliedBonus,
      bonusEarned: earnedBonus,
      totalAmount: finalTotal,
      paidAmount,
      dueDate: paidAmount < finalTotal ? dueDate : undefined,
      notes,
      paymentMethod,
      createdAt: now,
    };

    store.sales.unshift(sale);
    if (paidAmount < finalTotal) {
      pushNotification(
        store,
        'debt_created',
        'Do‘kon nasiya savdosi',
        `${customer.fullName}: ${(finalTotal - paidAmount).toLocaleString('ru-RU')} so‘m qoldiq to‘lov.`,
        'store',
      );
    }
    pushNotification(
      store,
      'store_sale',
      'Yangi do‘kon sotuvi',
      `${customer.fullName}: ${finalTotal.toLocaleString('ru-RU')} so‘m (${paymentMethod})`,
      'store',
    );
    appendAudit(
      store,
      actor,
      'CREATE_SALE',
      'sales',
      `Sotuv yakunlandi: ${finalTotal} so‘m (To‘landi: ${paidAmount}, Bonus: -${appliedBonus} / +${earnedBonus})`,
      sale.id,
    );
    saveStore(store);

    res.status(201).json({
      sale,
      products: store.products,
      customer: sanitizeCustomerForRole(customer, actor.role),
    });
  });

  app.post('/api/crm/store/sales/:id/payments', requireStaff('manage_store'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ error: 'Sotuv cheki topilmadi' });
      return;
    }
    const amount = Math.max(0, Math.round(Number(req.body?.amount) || 0));
    const method = (req.body?.method || 'cash') as 'cash' | 'card' | 'transfer';
    if (amount <= 0 || !['cash', 'card', 'transfer'].includes(method)) {
      res.status(400).json({ error: 'To‘lov summasi va usulini to‘g‘ri kiriting' });
      return;
    }
    const currentPaid =
      sale.paidAmount !== undefined ? Math.min(sale.totalAmount, Math.max(0, sale.paidAmount)) : sale.totalAmount;
    const remaining = Math.max(0, sale.totalAmount - currentPaid);
    const applied = Math.min(amount, remaining || amount);
    sale.paidAmount = currentPaid + applied;
    sale.paymentMethod = method;

    // Keep linked website order synchronized if this sale originated from WebsiteOrders
    const linkedWebOrder = store.websiteOrders.find((w) => w.linkedSaleId === sale.id);
    if (linkedWebOrder) {
      linkedWebOrder.paidAmount = Math.min(linkedWebOrder.amount, (linkedWebOrder.paidAmount || 0) + applied);
      linkedWebOrder.debtAmount = Math.max(0, linkedWebOrder.amount - linkedWebOrder.paidAmount);
      linkedWebOrder.payments = linkedWebOrder.payments || [];
      linkedWebOrder.payments.push({
        id: newId('pay'),
        amount: applied,
        method,
        paidAt: new Date().toISOString(),
        note: req.body?.note ? String(req.body.note).slice(0, 200) : 'Do‘kon orqali nasiya to‘lovi',
      });
      if (linkedWebOrder.debtAmount === 0) {
        linkedWebOrder.status = 'completed';
      }
      linkedWebOrder.updatedAt = new Date().toISOString();
    }

    const customer = store.customers.find((c) => c.id === sale.customerId);
    if (customer) {
      const cashback = computeBonusCashback(applied, store.settings.loyaltyCashbackPercent ?? 2);
      sale.bonusEarned = (sale.bonusEarned || 0) + cashback;
      customer.bonusPoints = Math.max(0, (customer.bonusPoints || 0) + cashback);
      customer.updatedAt = new Date().toISOString();
    }
    pushNotification(
      store,
      'payment_received',
      'Do‘kon nasiya to‘lovi qabul qilindi',
      `${customer?.fullName || 'Mijoz'}: ${applied.toLocaleString('ru-RU')} so‘m (${method}).`,
      'store',
    );
    appendAudit(
      store,
      actor,
      'ADD_STORE_PAYMENT',
      'sales',
      `Nasiya to‘lovi qabul qilindi: ${applied} (${method})`,
      sale.id,
    );
    saveStore(store);
    res.json({ sale });
  });

  // --- SMARTCRM UNIFIED 1-CLICK CHECKOUT (APPOINTMENT + COSMETICS + PRESCRIPTION + CASHBACK + NASIYA) ---
  app.post('/api/smartcrm/checkout/complete', requireStaff('manage_clinic'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const appointmentId = String(req.body?.appointmentId || '');
    const appt = store.appointments.find((a) => a.id === appointmentId);
    if (!appt) {
      res.status(404).json({ error: 'Klinika qabuli topilmadi' });
      return;
    }
    const customer = store.customers.find((c) => c.id === appt.customerId);
    if (!customer) {
      res.status(404).json({ error: 'Mijoz profili topilmadi' });
      return;
    }

    const paymentMethod = (req.body?.paymentMethod || 'card') as 'cash' | 'card' | 'transfer';
    if (!['cash', 'card', 'transfer'].includes(paymentMethod)) {
      res.status(400).json({ error: 'To‘lov usulini tanlang' });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const cart: { product: Product; qty: number }[] = [];
    for (const item of rawItems) {
      const prod = store.products.find((p) => p.id === item.productId && p.active);
      if (!prod) {
        res.status(400).json({ error: 'Tanlangan kosmetika mahsuloti topilmadi' });
        return;
      }
      cart.push({ product: prod, qty: Math.max(1, Math.round(Number(item.qty) || 1)) });
    }

    const calc = calculateUnifiedCheckout({
      appointmentTotal: appt.totalAmount,
      appointmentAlreadyPaid: appt.paidAmount,
      cart,
      extraStoreDiscount: Math.max(0, Number(req.body?.extraDiscount) || 0),
      customerBonusBalance: customer.bonusPoints || 0,
      redeemBonus: Math.max(0, Math.round(Number(req.body?.redeemBonus) || 0)),
      paidNow:
        req.body?.paidNow !== undefined
          ? Math.max(0, Math.round(Number(req.body.paidNow) || 0))
          : 999_999_999,
      cashbackPercent: store.settings.loyaltyCashbackPercent ?? 2,
    });

    if (!calc.valid) {
      res.status(400).json({ error: calc.error });
      return;
    }

    const now = new Date().toISOString();
    const dueDate = req.body?.dueDate ? String(req.body.dueDate).slice(0, 20) : undefined;
    const nextVisitDate = req.body?.nextVisitDate ? String(req.body.nextVisitDate).slice(0, 10) : undefined;
    const nextVisitNote = req.body?.nextVisitNote ? String(req.body.nextVisitNote).trim().slice(0, 300) : undefined;
    const carePrescription = req.body?.carePrescription
      ? String(req.body.carePrescription).trim().slice(0, 1000)
      : undefined;

    // 1. Update appointment status, payment, nextVisitDate, and optional dueDate
    appt.status = 'completed';
    if (nextVisitDate) appt.nextVisitDate = nextVisitDate;
    if (nextVisitNote) appt.nextVisitNote = nextVisitNote;
    if (calc.servicePaidApplied > 0) {
      appt.paidAmount = Math.min(appt.totalAmount, appt.paidAmount + calc.servicePaidApplied);
      appt.paymentMethod = paymentMethod;
      appt.payments.push({
        id: newId('pay'),
        amount: calc.servicePaidApplied,
        method: paymentMethod,
        paidAt: now,
        note: 'Bir bosishda yakunlash to‘lovi',
      });
    }
    if (appt.totalAmount - appt.paidAmount > 0 && dueDate) {
      appt.dueDate = dueDate;
    }

    // 2. Deduct inventory and create bundled StoreSale if cosmetics were purchased
    let createdSale = undefined;
    if (cart.length > 0) {
      const saleId = newId('sale');
      if (store.settings.inventoryTrackingEnabled) {
        for (const entry of cart) {
          entry.product.stockQty -= entry.qty;
          store.stockMovements.unshift({
            id: newId('stk'),
            productId: entry.product.id,
            type: 'sale',
            quantity: -entry.qty,
            note: `Klinika birlashgan chek #${saleId}`,
            actorName: actor.fullName,
            createdAt: now,
          });
          if (entry.product.stockQty <= entry.product.lowStockThreshold) {
            pushNotification(
              store,
              'low_stock',
              'Ombor ogohlantirishi',
              `${entry.product.name} qoldig‘i kam (${entry.product.stockQty} dona).`,
              'store',
            );
          }
        }
      }

      createdSale = {
        id: saleId,
        customerId: customer.id,
        sellerId: appt.cosmetologistId || actor.id,
        items: cart.map(({ product, qty }) => {
          const lineGross = product.salePrice * qty;
          const disc = Math.round((lineGross * (product.discountPercent || 0)) / 100);
          return {
            productId: product.id,
            productName: product.name,
            qty,
            unitPrice: product.salePrice,
            discountPercent: product.discountPercent,
            lineTotal: lineGross - disc,
          };
        }),
        subtotal: calc.storeSubtotal,
        discountAmount: calc.storeDiscount,
        bonusRedeemed: calc.redeemedBonus,
        bonusEarned: calc.earnedCashback,
        totalAmount: calc.storeNetTotal,
        paidAmount: Math.min(calc.storeNetTotal, calc.storePaidApplied),
        dueDate: calc.storePaidApplied < calc.storeNetTotal ? dueDate : undefined,
        notes: `Klinika qabuli (${appt.id}) bilan birlashtirilgan`,
        paymentMethod,
        createdAt: now,
      };
      store.sales.unshift(createdSale);
      appt.linkedSaleId = createdSale.id;
    }

    // 3. Update customer care prescription & cashback wallet
    if (carePrescription) {
      customer.carePrescription = carePrescription;
    }
    customer.bonusPoints = Math.max(0, (customer.bonusPoints || 0) - calc.redeemedBonus + calc.earnedCashback);
    customer.updatedAt = now;

    if (calc.remainingDebt > 0) {
      pushNotification(
        store,
        'debt_created',
        'Nasiya qarzdorlik shakllandi',
        `${customer.fullName}: ${calc.remainingDebt.toLocaleString('ru-RU')} so‘m qoldiq (${dueDate || 'muddat belgilanmagan'}).`,
        'clinic',
      );
    }
    pushNotification(
      store,
      'payment_received',
      'Qabul bir bosishda yakunlandi',
      `${customer.fullName}: ${calc.totalPaidApplied.toLocaleString('ru-RU')} so‘m qabul qilindi (+${calc.earnedCashback} keshbek).`,
      'clinic',
    );
    appendAudit(
      store,
      actor,
      'UNIFIED_CHECKOUT',
      'appointments',
      `Bir bosishda yakunlash (${customer.fullName}): jami ${calc.netPayable}, to‘landi ${calc.totalPaidApplied}`,
      appt.id,
    );
    saveStore(store);

    res.json({
      appointment: appt,
      sale: createdSale,
      products: store.products,
      customer: sanitizeCustomerForRole(customer, actor.role),
      summary: calc,
    });
  });

  // --- FINANCE & EXPENSES ---
  app.post('/api/crm/finance/expenses', requireStaff('manage_finance'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const title = String(req.body?.title || '').trim();
    const amount = Math.max(0, Number(req.body?.amount) || 0);
    const module = (req.body?.module || 'general') as 'clinic' | 'travel' | 'store' | 'general';
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10));
    if (title.length < 2 || amount <= 0) {
      res.status(400).json({ error: 'Xarajat nomi va musbat summasini kiriting' });
      return;
    }
    const expense = {
      id: newId('exp'),
      module,
      title: title.slice(0, 140),
      amount,
      date: date.slice(0, 20),
      createdBy: actor.fullName,
      createdAt: new Date().toISOString(),
    };
    store.expenses.unshift(expense);
    appendAudit(store, actor, 'CREATE_EXPENSE', 'expenses', `Xarajat: ${expense.title} (${amount})`, expense.id);
    saveStore(store);
    res.status(201).json({ expense });
  });

  app.delete('/api/crm/finance/expenses/:id', requireStaff('manage_finance'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const exp = store.expenses.find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Xarajat topilmadi' });
      return;
    }
    store.expenses = store.expenses.filter((e) => e.id !== req.params.id);
    appendAudit(store, actor, 'DELETE_EXPENSE', 'expenses', `Xarajat o‘chirildi: ${exp.title}`, exp.id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/crm/finance/closings', requireStaff('manage_finance'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const actualCash = Math.max(0, Number(req.body?.actualCash) || 0);
    const note = req.body?.note ? String(req.body.note).trim().slice(0, 300) : undefined;

    const reg = computeDailyRegisterExpectation(
      store.appointments,
      store.sales,
      store.expenses,
      date,
      store.websiteOrders || [],
    );
    const variance = computeShiftClosingVariance(reg.expectedCash, actualCash);

    const closing: ShiftClosing = {
      id: newId('zrep'),
      date,
      expectedCash: reg.expectedCash,
      actualCash,
      variance,
      cardTotal: reg.cardTotal,
      transferTotal: reg.transferTotal,
      expensesCash: reg.expensesCash,
      note,
      closedBy: actor.fullName,
      createdAt: new Date().toISOString(),
    };
    store.shiftClosings.unshift(closing);
    appendAudit(
      store,
      actor,
      'CLOSE_SHIFT_REGISTER',
      'finance',
      `${date} Z-hisobot yopildi: Naqd ${actualCash} (Farq: ${variance})`,
      closing.id,
    );
    saveStore(store);
    res.status(201).json({ closing });
  });

  // --- CRM TASKS & SALES PIPELINE (LEADS) ---
  app.post('/api/crm/tasks', requireStaff('manage_tasks'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const title = String(req.body?.title || '').trim();
    if (title.length < 2) {
      res.status(400).json({ error: 'Vazifa sarlavhasi kamida 2 ta belgi bo‘lishi kerak' });
      return;
    }
    const module = (req.body?.module || 'all') as BusinessModule;
    const priority = (req.body?.priority || 'medium') as CrmTaskPriority;
    const status = (req.body?.status || 'todo') as CrmTaskStatus;
    const assignedStaffId = String(req.body?.assignedStaffId || actor.id);
    const dueDate = String(req.body?.dueDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const sourceAlertKey = req.body?.sourceAlertKey ? String(req.body.sourceAlertKey).slice(0, 80) : undefined;

    if (sourceAlertKey && store.tasks.some((t) => t.sourceAlertKey === sourceAlertKey && t.status !== 'done')) {
      res.status(409).json({ error: 'Bu ogohlantirish bo‘yicha faol vazifa allaqachon mavjud' });
      return;
    }

    const task: CrmTask = {
      id: newId('tsk'),
      title: title.slice(0, 140),
      description: req.body?.description ? String(req.body.description).trim().slice(0, 400) : undefined,
      module,
      customerId: req.body?.customerId ? String(req.body.customerId) : undefined,
      assignedStaffId,
      priority: ['high', 'medium', 'low'].includes(priority) ? priority : 'medium',
      status: ['todo', 'in_progress', 'done'].includes(status) ? status : 'todo',
      dueDate,
      sourceAlertKey,
      createdBy: actor.fullName,
      createdAt: new Date().toISOString(),
    };

    store.tasks.unshift(task);
    appendAudit(store, actor, 'CREATE_TASK', 'tasks', `Vazifa yaratildi: ${task.title}`, task.id);
    saveStore(store);
    res.status(201).json({ task });
  });

  app.patch('/api/crm/tasks/:id', requireStaff('manage_tasks'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const task = store.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Vazifa topilmadi' });
      return;
    }
    if (req.body?.title && String(req.body.title).trim().length >= 2) {
      task.title = String(req.body.title).trim().slice(0, 140);
    }
    if (req.body?.status && ['todo', 'in_progress', 'done'].includes(req.body.status)) {
      task.status = req.body.status;
      task.completedAt = task.status === 'done' ? new Date().toISOString() : undefined;
    }
    if (req.body?.priority && ['high', 'medium', 'low'].includes(req.body.priority)) {
      task.priority = req.body.priority;
    }
    if (req.body?.assignedStaffId) task.assignedStaffId = String(req.body.assignedStaffId);
    if (req.body?.dueDate) task.dueDate = String(req.body.dueDate).slice(0, 10);

    appendAudit(store, actor, 'UPDATE_TASK', 'tasks', `Vazifa yangilandi: ${task.title} (${task.status})`, task.id);
    saveStore(store);
    res.json({ task });
  });

  app.delete('/api/crm/tasks/:id', requireStaff('manage_tasks'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const task = store.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Vazifa topilmadi' });
      return;
    }
    store.tasks = store.tasks.filter((t) => t.id !== req.params.id);
    appendAudit(store, actor, 'DELETE_TASK', 'tasks', `Vazifa o‘chirildi: ${task.title}`, task.id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/crm/leads', requireStaff('manage_tasks'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const fullName = String(req.body?.fullName || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();
    if (fullName.length < 2 || !isValidNormalizedPhone(rawPhone)) {
      res.status(400).json({ error: 'Lid ismi va to‘g‘ri telefon raqamini kiriting' });
      return;
    }
    const module = (['clinic', 'travel', 'store'].includes(req.body?.module)
      ? req.body.module
      : 'clinic') as CrmLead['module'];
    const rawStage = String(req.body?.stage || 'new');
    const normalizedStage = rawStage === 'arrived' ? 'proposal' : rawStage;
    const stage = (['new', 'contacted', 'proposal', 'won', 'lost'].includes(normalizedStage)
      ? normalizedStage
      : 'new') as LeadStage;
    const now = new Date().toISOString();

    const lead: CrmLead = {
      id: newId('lead'),
      fullName: fullName.slice(0, 120),
      phone: normalizePhone(rawPhone),
      telegramUsername: req.body?.telegramUsername ? normalizeHandle(String(req.body.telegramUsername)) : undefined,
      source: String(req.body?.source || 'Instagram').slice(0, 40),
      module,
      stage,
      expectedValue: Math.max(0, Number(req.body?.expectedValue) || 0),
      assignedStaffId: String(req.body?.assignedStaffId || actor.id),
      interestedItem: req.body?.interestedItem ? String(req.body.interestedItem).trim().slice(0, 140) : undefined,
      notes: req.body?.notes ? String(req.body.notes).trim().slice(0, 400) : undefined,
      createdAt: now,
      updatedAt: now,
    };
    store.leads.unshift(lead);
    appendAudit(store, actor, 'CREATE_LEAD', 'leads', `Yangi lid: ${lead.fullName} (${lead.expectedValue})`, lead.id);
    saveStore(store);
    res.status(201).json({ lead });
  });

  app.patch('/api/crm/leads/:id', requireStaff('manage_tasks'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const lead = store.leads.find((l) => l.id === req.params.id);
    if (!lead) {
      res.status(404).json({ error: 'Lid topilmadi' });
      return;
    }
    const patchStage = req.body?.stage === 'arrived' ? 'proposal' : req.body?.stage;
    if (patchStage && ['new', 'contacted', 'proposal', 'won', 'lost'].includes(patchStage)) {
      lead.stage = patchStage;
    }
    if (req.body?.telegramUsername !== undefined) {
      lead.telegramUsername = req.body.telegramUsername
        ? normalizeHandle(String(req.body.telegramUsername))
        : undefined;
    }
    if (req.body?.expectedValue !== undefined) {
      lead.expectedValue = Math.max(0, Number(req.body.expectedValue) || 0);
    }
    if (req.body?.interestedItem !== undefined) {
      lead.interestedItem = String(req.body.interestedItem || '').trim().slice(0, 140) || undefined;
    }
    if (req.body?.notes !== undefined) {
      lead.notes = String(req.body.notes).trim().slice(0, 400);
    }
    if (req.body?.assignedStaffId) {
      lead.assignedStaffId = String(req.body.assignedStaffId);
    }

    let createdCustomer: Customer | undefined;
    if (req.body?.convertToCustomer && !lead.convertedCustomerId) {
      const existing = findDuplicateCustomers(store.customers, lead.phone, lead.fullName);
      if (existing.length > 0) {
        lead.convertedCustomerId = existing[0].id;
        if (lead.telegramUsername && !existing[0].telegramUsername) {
          existing[0].telegramUsername = lead.telegramUsername;
        }
      } else {
        const now = new Date().toISOString();
        createdCustomer = {
          id: newId('cust'),
          fullName: lead.fullName,
          phone: normalizePhone(lead.phone),
          telegramUsername: lead.telegramUsername,
          source: lead.source,
          notes: lead.notes ? `Liddan o‘tkazildi: ${lead.notes}` : 'Sotuv voronkasidan mijozga aylantirildi',
          assignedStaffId: lead.assignedStaffId,
          bonusPoints: 0,
          createdAt: now,
          updatedAt: now,
        };
        store.customers.unshift(createdCustomer);
        lead.convertedCustomerId = createdCustomer.id;
      }
      lead.stage = 'won';
    }

    lead.updatedAt = new Date().toISOString();
    appendAudit(store, actor, 'UPDATE_LEAD', 'leads', `Lid yangilandi: ${lead.fullName} (${lead.stage})`, lead.id);
    saveStore(store);
    res.json({ lead, convertedCustomer: createdCustomer });
  });

  app.delete('/api/crm/leads/:id', requireStaff('manage_tasks'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const lead = store.leads.find((l) => l.id === req.params.id);
    if (!lead) {
      res.status(404).json({ error: 'Lid topilmadi' });
      return;
    }
    store.leads = store.leads.filter((l) => l.id !== req.params.id);
    appendAudit(store, actor, 'DELETE_LEAD', 'leads', `Lid o‘chirildi: ${lead.fullName}`, lead.id);
    saveStore(store);
    res.json({ ok: true });
  });

  // --- MULTI-OPERATOR TOUR SEARCH ("TUR-QIDIRUV"), QUOTES & TELEGRAM DISPATCH ---
  app.post('/api/crm/tours/search', requireStaff(), (req: AuthedRequest, res) => {
    const role = req.staffUser!.role;
    if (!hasRolePermission(role, 'view_travel') && !hasRolePermission(role, 'view_tasks')) {
      res.status(403).json({ error: 'Tur-qidiruv bo‘limiga ruxsat yo‘q' });
      return;
    }
    const params: TourSearchParams = {
      country: req.body?.country ? String(req.body.country) : 'Turkiya',
      departureCity: req.body?.departureCity ? String(req.body.departureCity) : 'Toshkent (TAS)',
      departureDate: req.body?.departureDate ? String(req.body.departureDate) : undefined,
      nights: req.body?.nights ? Number(req.body.nights) : 7,
      adults: req.body?.adults ? Number(req.body.adults) : 2,
      children: req.body?.children !== undefined ? Number(req.body.children) : 0,
      minStars: req.body?.minStars ? Number(req.body.minStars) : 0,
      mealPlan: req.body?.mealPlan ? String(req.body.mealPlan) : 'ALL',
      operatorFilter: req.body?.operatorFilter ? String(req.body.operatorFilter) : 'ALL',
      maxBudgetUsd: req.body?.maxBudgetUsd ? Number(req.body.maxBudgetUsd) : 0,
      query: req.body?.query ? String(req.body.query) : '',
      searchMode:
        req.body?.searchMode === 'package' || req.body?.searchMode === 'ticket_only'
          ? req.body.searchMode
          : 'all',
    };
    const offers = searchMultiOperatorTours(params);
    res.json({ offers, totalOperatorsQueried: TOUR_OPERATORS.length });
  });

  app.post('/api/crm/tours/quotes', requireStaff(), (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (!hasRolePermission(actor.role, 'manage_travel') && !hasRolePermission(actor.role, 'manage_tasks')) {
      res.status(403).json({ error: 'Tur-paket yaratish ruxsati yo‘q' });
      return;
    }
    const store = loadStore();
    const offer = req.body?.offer;
    const customerName = String(req.body?.customerName || '').trim();
    if (!offer || !offer.hotelName || customerName.length < 2) {
      res.status(400).json({ error: 'Tur-paket va mijoz ismini kiriting' });
      return;
    }

    const markupUsd = Math.max(0, Math.round(Number(req.body?.markupUsd) || 0));
    const pricing = buildTourQuotePricing(Number(offer.netPriceUsd) || 0, markupUsd, 12850);
    const details = buildTourAutoDetails(offer, markupUsd);

    const leadId = req.body?.leadId ? String(req.body.leadId) : undefined;
    const customerId = req.body?.customerId ? String(req.body.customerId) : undefined;
    const rawPhone = String(req.body?.customerPhone || '').trim();
    const customerPhone = rawPhone && isValidNormalizedPhone(rawPhone) ? normalizePhone(rawPhone) : rawPhone;
    const telegramUsername = req.body?.telegramUsername ? normalizeHandle(String(req.body.telegramUsername)) : undefined;

    const quote: TourQuote = {
      id: newId('tour'),
      offerId: String(offer.id || newId('offer')),
      offerKind: offer.offerKind === 'ticket' ? 'ticket' : 'package',
      leadId,
      customerId,
      customerName: customerName.slice(0, 120),
      customerPhone: customerPhone || undefined,
      telegramUsername: telegramUsername || undefined,
      operatorName: String(offer.operatorName || 'Selfie Travel'),
      country: String(offer.country || 'Turkiya'),
      resort: String(offer.resort || ''),
      hotelName: String(offer.hotelName),
      stars: Number(offer.stars) === 3 ? 3 : Number(offer.stars) === 4 ? 4 : 5,
      board: offer.board || 'AI',
      roomType: String(offer.roomType || 'Standard Room'),
      departureCity: String(offer.departureCity || 'Toshkent (TAS)'),
      departureDate: String(offer.departureDate || new Date().toISOString().slice(0, 10)),
      returnDate: String(offer.returnDate || new Date().toISOString().slice(0, 10)),
      nights: Number.isFinite(Number(offer.nights)) ? Math.max(0, Math.round(Number(offer.nights))) : 7,
      adults: Math.max(1, Number(offer.adults) || 2),
      children: Math.max(0, Number(offer.children) || 0),
      airline: String(offer.airline || 'Uzbekistan Airways'),
      flightNumber: offer.flightNumber ? String(offer.flightNumber) : undefined,
      flightSummary: String(
        offer.flightSummary || `${offer.departureCity || 'Toshkent (TAS)'} ↔ ${offer.resort || offer.country || 'Turkiya'}`,
      ),
      baggage: offer.baggage ? String(offer.baggage) : '23 kg bagaj + 8 kg qo‘l yuki',
      visaSummary: String(offer.visaSummary || 'Vizasiz / Tezkor rasmiylashtirish'),
      netPriceUsd: pricing.netPriceUsd,
      markupUsd: pricing.markupUsd,
      totalPriceUsd: pricing.totalPriceUsd,
      totalPriceUzs: pricing.totalPriceUzs,
      imageUrl: String(offer.imageUrl || '/assets/tours/antalya.jpg'),
      descriptionUz: details.descriptionUz,
      includedList: details.includedList,
      youtubeUrl: details.youtubeUrl,
      googleImagesUrl: details.googleImagesUrl,
      sentViaTelegram: false,
      createdBy: actor.fullName,
      createdAt: new Date().toISOString(),
    };

    store.tourQuotes = store.tourQuotes || [];
    store.tourQuotes.unshift(quote);

    let updatedLead: CrmLead | undefined;
    if (leadId) {
      const lead = store.leads.find((l) => l.id === leadId);
      if (lead) {
        lead.tourQuoteIds = Array.from(new Set([quote.id, ...(lead.tourQuoteIds || [])]));
        lead.interestedItem = `${quote.hotelName} (${quote.operatorName}) — $${quote.totalPriceUsd}`;
        lead.expectedValue = quote.totalPriceUsd;
        if (telegramUsername && !lead.telegramUsername) lead.telegramUsername = telegramUsername;
        if (lead.stage === 'new') lead.stage = 'contacted';
        lead.updatedAt = new Date().toISOString();
        updatedLead = lead;
      }
    }

    appendAudit(
      store,
      actor,
      'CREATE_TOUR_QUOTE',
      'tour_quotes',
      `Tur-paket qo‘shildi: ${quote.hotelName} (${quote.operatorName}) — $${quote.netPriceUsd} + $${quote.markupUsd} = $${quote.totalPriceUsd}`,
      quote.id,
    );
    saveStore(store);
    res.status(201).json({ quote, lead: updatedLead });
  });

  app.post('/api/crm/tours/quotes/:id/send', requireStaff(), async (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (!hasRolePermission(actor.role, 'manage_travel') && !hasRolePermission(actor.role, 'manage_tasks') && !hasRolePermission(actor.role, 'manage_comms')) {
      res.status(403).json({ error: 'Tur-paket yuborish ruxsati yo‘q' });
      return;
    }
    const store = loadStore();
    const quote = (store.tourQuotes || []).find((q) => q.id === req.params.id);
    if (!quote) {
      res.status(404).json({ error: 'Tur-paket taklifi topilmadi' });
      return;
    }

    const originHeader = `${req.protocol}://${req.get('host')}`;
    const baseUrl = (process.env.APP_URL || originHeader || 'https://feyabusinesscrm.uz').replace(/\/+$/, '');
    const publicUrl = `${baseUrl}/?tour=${quote.id}`;
    const message = formatTourTelegramMessage(quote, publicUrl);

    const recipientHandle = quote.telegramUsername || quote.customerPhone || quote.customerName;
    let thread = store.communications.find(
      (t) =>
        t.channel === 'telegram' &&
        ((quote.customerId && t.customerId === quote.customerId) ||
          (quote.telegramUsername && t.externalContact.toLowerCase() === quote.telegramUsername.toLowerCase())),
    );
    const now = new Date().toISOString();
    if (!thread) {
      thread = {
        id: newId('thr'),
        channel: 'telegram',
        externalContact: recipientHandle,
        customerId: quote.customerId,
        assignedStaffId: actor.id,
        status: 'open',
        messages: [],
        updatedAt: now,
      };
      store.communications.unshift(thread);
    }
    thread.messages.push({
      id: newId('msg'),
      sender: 'staff',
      text: message,
      timestamp: now,
    });
    thread.updatedAt = now;

    let deliveredViaTelegram = false;
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || store.settings.channels?.telegramBotToken?.trim();
    if (botToken && /^-?\d+$/.test(thread.externalContact)) {
      try {
        const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: thread.externalContact, text: message }),
        });
        deliveredViaTelegram = tgResp.ok;
      } catch {
        deliveredViaTelegram = false;
      }
    }

    quote.sentViaTelegram = true;
    quote.sentAt = now;
    if (quote.leadId) {
      const lead = store.leads.find((l) => l.id === quote.leadId);
      if (lead && lead.stage === 'new') {
        lead.stage = 'contacted';
        lead.updatedAt = now;
      }
    }

    pushNotification(
      store,
      'tour_sent',
      'Tur-paket Telegramga yuborildi',
      `${quote.customerName} (${recipientHandle}): ${quote.hotelName} · $${quote.totalPriceUsd}`,
      'travel',
    );
    appendAudit(
      store,
      actor,
      'SEND_TOUR_QUOTE_TELEGRAM',
      'tour_quotes',
      `Tur-paket yuborildi (${recipientHandle}): ${quote.hotelName} ($${quote.totalPriceUsd})`,
      quote.id,
    );
    saveStore(store);

    res.json({ quote, message, publicUrl, deliveredViaTelegram });
  });

  // --- EASY CHANNEL SETUP, COMMUNICATIONS CENTER & REAL WEBHOOKS ---
  app.post('/api/crm/channels/connect', requireStaff('manage_comms'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const current = store.settings.channels!;

    const tgUser =
      req.body?.telegramUsername !== undefined
        ? normalizeHandle(String(req.body.telegramUsername))
        : current.telegramUsername;
    const tgChannelUrl =
      req.body?.telegramChannelUrl !== undefined
        ? String(req.body.telegramChannelUrl).trim().slice(0, 240)
        : current.telegramChannelUrl;
    const clinicTgUrl =
      req.body?.clinicTelegramUrl !== undefined
        ? String(req.body.clinicTelegramUrl).trim().slice(0, 240)
        : current.clinicTelegramUrl;
    const igUser =
      req.body?.instagramUsername !== undefined
        ? normalizeHandle(String(req.body.instagramUsername))
        : current.instagramUsername;
    const travelIgUser =
      req.body?.travelInstagramUsername !== undefined
        ? normalizeHandle(String(req.body.travelInstagramUsername))
        : current.travelInstagramUsername;
    const rawPhone =
      req.body?.phoneNumber !== undefined ? String(req.body.phoneNumber).trim() : current.phoneNumber;
    if (rawPhone && !isValidNormalizedPhone(rawPhone)) {
      res.status(400).json({ error: 'Klinika telefon raqamini to‘g‘ri kiriting (masalan: +998934273734)' });
      return;
    }
    const normalizedPhone = rawPhone ? normalizePhone(rawPhone) : '';
    const rawTravelPhone =
      req.body?.travelPhoneNumber !== undefined
        ? String(req.body.travelPhoneNumber).trim()
        : current.travelPhoneNumber || '';
    if (rawTravelPhone && !isValidNormalizedPhone(rawTravelPhone)) {
      res.status(400).json({ error: 'Turizm telefon raqamini to‘g‘ri kiriting (masalan: +998995687886)' });
      return;
    }
    const normalizedTravelPhone = rawTravelPhone ? normalizePhone(rawTravelPhone) : '';

    const websiteUrl =
      req.body?.websiteUrl !== undefined
        ? String(req.body.websiteUrl).trim().slice(0, 240)
        : current.websiteUrl;
    const websiteAdminUrl =
      req.body?.websiteAdminUrl !== undefined
        ? String(req.body.websiteAdminUrl).trim().slice(0, 240)
        : current.websiteAdminUrl;

    current.telegramUsername = tgUser.slice(0, 80);
    if (tgChannelUrl !== undefined) current.telegramChannelUrl = tgChannelUrl;
    if (clinicTgUrl !== undefined) current.clinicTelegramUrl = clinicTgUrl;
    current.instagramUsername = igUser.slice(0, 80);
    if (travelIgUser !== undefined) current.travelInstagramUsername = travelIgUser.slice(0, 80);
    current.phoneNumber = normalizedPhone;
    if (normalizedTravelPhone) current.travelPhoneNumber = normalizedTravelPhone;
    if (websiteUrl) current.websiteUrl = websiteUrl;
    if (websiteAdminUrl) current.websiteAdminUrl = websiteAdminUrl;

    if (typeof req.body?.telegramBotToken === 'string' && req.body.telegramBotToken.trim()) {
      const candidateToken = req.body.telegramBotToken.trim().slice(0, 200);
      try {
        const meResp = await fetch(`https://api.telegram.org/bot${candidateToken}/getMe`);
        const meJson = (await meResp.json()) as { ok?: boolean; result?: { username?: string }; description?: string };
        if (!meResp.ok || !meJson.ok) {
          res.status(400).json({
            error: `Telegram Bot Token noto‘g‘ri: ${meJson.description || 'BotFather’dan yangi token oling'}`,
          });
          return;
        }
        current.telegramBotToken = candidateToken;
        if (meJson.result?.username && !current.telegramUsername) {
          current.telegramUsername = `@${meJson.result.username}`;
        }
      } catch {
        current.telegramBotToken = candidateToken;
      }
    }
    if (typeof req.body?.instagramAccessToken === 'string' && req.body.instagramAccessToken.trim()) {
      current.instagramAccessToken = req.body.instagramAccessToken.trim().slice(0, 400);
    }
    if (typeof req.body?.instagramAccountId === 'string' && req.body.instagramAccountId.trim()) {
      current.instagramAccountId = req.body.instagramAccountId.trim().slice(0, 120);
    }
    if (typeof req.body?.telephonyApiUrl === 'string' && req.body.telephonyApiUrl.trim()) {
      current.telephonyApiUrl = req.body.telephonyApiUrl.trim().slice(0, 300);
    }
    if (typeof req.body?.telephonyApiKey === 'string' && req.body.telephonyApiKey.trim()) {
      current.telephonyApiKey = req.body.telephonyApiKey.trim().slice(0, 200);
    }
    if (req.body?.websiteFeedUrl !== undefined) {
      const rawFeedUrl = String(req.body.websiteFeedUrl || '').trim();
      if (rawFeedUrl) {
        const urlCheck = validateSafeExternalUrl(rawFeedUrl);
        if (!urlCheck.valid || !urlCheck.url) {
          res.status(400).json({ error: urlCheck.error || 'Admin panel API manzili xavfsizlik talabiga mos emas' });
          return;
        }
        current.websiteFeedUrl = urlCheck.url.slice(0, 300);
      } else {
        current.websiteFeedUrl = undefined;
      }
    }
    if (typeof req.body?.websiteFeedToken === 'string' && req.body.websiteFeedToken.trim()) {
      current.websiteFeedToken = req.body.websiteFeedToken.trim().slice(0, 300);
    }
    if (req.body?.websiteSecondaryFeedUrl !== undefined) {
      const rawSecUrl = String(req.body.websiteSecondaryFeedUrl || '').trim();
      if (rawSecUrl) {
        const urlCheck = validateSafeExternalUrl(rawSecUrl);
        if (!urlCheck.valid || !urlCheck.url) {
          res.status(400).json({ error: urlCheck.error || '2-admin panel API manzili xavfsizlik talabiga mos emas' });
          return;
        }
        current.secondaryFeedUrl = urlCheck.url.slice(0, 300);
      } else {
        current.secondaryFeedUrl = undefined;
      }
    }
    if (typeof req.body?.websiteSecondaryFeedToken === 'string' && req.body.websiteSecondaryFeedToken.trim()) {
      current.secondaryFeedToken = req.body.websiteSecondaryFeedToken.trim().slice(0, 300);
    }
    if (typeof req.body?.secondarySiteUrl === 'string' && req.body.secondarySiteUrl.trim()) {
      current.secondarySiteUrl = req.body.secondarySiteUrl.trim().slice(0, 240);
    }
    if (typeof req.body?.secondaryAdminUrl === 'string' && req.body.secondaryAdminUrl.trim()) {
      current.secondaryAdminUrl = req.body.secondaryAdminUrl.trim().slice(0, 240);
    }
    if (typeof req.body?.shipnativeLogin === 'string' && req.body.shipnativeLogin.trim()) {
      current.shipnativeLogin = req.body.shipnativeLogin.trim().slice(0, 80);
    }
    if (typeof req.body?.shipnativePassword === 'string' && req.body.shipnativePassword.trim()) {
      current.shipnativePassword = req.body.shipnativePassword.trim().slice(0, 120);
    }

    let telegramWebhookSynced = false;
    const effectiveTgToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || current.telegramBotToken?.trim();
    const publicBase =
      process.env.APP_URL?.trim() ||
      (req.get('host') && !String(req.get('host')).includes('localhost')
        ? `https://${req.get('host')}`
        : '');
    if (effectiveTgToken && publicBase.startsWith('https://')) {
      try {
        const hookRes = await fetch(`https://api.telegram.org/bot${effectiveTgToken}/setWebhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: `${publicBase.replace(/\/$/, '')}/api/webhooks/telegram`,
            secret_token:
              process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || current.telegramWebhookSecret,
          }),
        });
        telegramWebhookSynced = hookRes.ok;
      } catch {
        telegramWebhookSynced = false;
      }
    }

    appendAudit(
      store,
      actor,
      'CONNECT_CHANNELS',
      'settings',
      `Kanallar saqlandi: TG=${current.telegramUsername || '—'}, IG=${current.instagramUsername || '—'}, Tel=${current.phoneNumber || '—'}`,
    );
    saveStore(store);
    res.json({
      integrations: getIntegrationStatus(store, true),
      settings: sanitizeSettingsForClient(store.settings),
      telegramWebhookSynced,
    });
  });

  app.post('/api/crm/comms/threads', requireStaff('manage_comms'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const channel = (['telegram', 'instagram', 'phone', 'website'].includes(String(req.body?.channel))
      ? req.body.channel
      : 'telegram') as CommunicationThread['channel'];
    const customerId = req.body?.customerId ? String(req.body.customerId) : undefined;
    const customer = customerId ? store.customers.find((c) => c.id === customerId) : undefined;
    const contactRaw = String(req.body?.externalContact || customer?.phone || customer?.fullName || '').trim();
    const text = String(req.body?.text || '').trim();

    if (!contactRaw || !text) {
      res.status(400).json({ error: 'Mijoz kontakti (@username yoki telefon) va xabar matnini kiriting' });
      return;
    }

    const now = new Date().toISOString();
    const externalContact =
      channel === 'phone'
        ? isValidNormalizedPhone(contactRaw)
          ? normalizePhone(contactRaw)
          : contactRaw.slice(0, 80)
        : normalizeHandle(contactRaw) || contactRaw.slice(0, 80);

    const thread: CommunicationThread = {
      id: newId('thr'),
      channel,
      externalContact,
      customerId: customer?.id,
      assignedStaffId: actor.id,
      status: 'open',
      messages: [
        {
          id: newId('msg'),
          sender: req.body?.sender === 'staff' ? 'staff' : 'client',
          text: text.slice(0, 1500),
          timestamp: now,
        },
      ],
      updatedAt: now,
    };

    store.communications.unshift(thread);
    store.voiceRecordings.unshift({
      id: newId('voc'),
      customerId: customer?.id,
      customerName: customer?.fullName || externalContact,
      customerPhone: customer?.phone,
      staffId: actor.id,
      staffName: actor.fullName,
      staffRole: actor.role,
      businessModule: 'comms',
      channel:
        channel === 'phone'
          ? 'phone_call'
          : channel === 'telegram'
            ? 'telegram_text'
            : 'instagram_text',
      speakerType: req.body?.sender === 'staff' ? 'staff' : 'client',
      audioUrl: '',
      durationSeconds: 0,
      ...(req.body?.sender === 'staff' ? { staffText: text.slice(0, 1500) } : { clientText: text.slice(0, 1500) }),
      threadId: thread.id,
      createdAt: now,
    });
    appendAudit(store, actor, 'CREATE_THREAD', 'communications', `${channel} muloqot ochildi: ${externalContact}`, thread.id);
    saveStore(store);
    res.status(201).json({ thread });
  });

  app.post('/api/crm/comms/:id/reply', requireStaff('manage_comms'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const thread = store.communications.find((t) => t.id === req.params.id);
    if (!thread) {
      res.status(404).json({ error: 'Muloqot topilmadi' });
      return;
    }
    const text = String(req.body?.text || '').trim();
    if (!text) {
      res.status(400).json({ error: 'Xabar matnini kiriting' });
      return;
    }

    let deliveredExternally = false;
    const chCfg = store.settings.channels;
    if (thread.channel === 'telegram') {
      const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || chCfg?.telegramBotToken?.trim();
      if (botToken && /^-?\d+$/.test(thread.externalContact)) {
        const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: thread.externalContact, text }),
        });
        if (!tgResp.ok) {
          res.status(502).json({ error: 'Telegram Bot API xato qaytardi' });
          return;
        }
        deliveredExternally = true;
      }
    } else if (thread.channel === 'instagram') {
      const metaToken = process.env.META_ACCESS_TOKEN?.trim() || chCfg?.instagramAccessToken?.trim();
      const igId = process.env.META_IG_ACCOUNT_ID?.trim() || chCfg?.instagramAccountId?.trim();
      if (metaToken && igId && /^\d+$/.test(thread.externalContact)) {
        const igResp = await fetch(`https://graph.facebook.com/v21.0/${igId}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${metaToken}`,
          },
          body: JSON.stringify({
            recipient: { id: thread.externalContact },
            message: { text },
          }),
        });
        if (!igResp.ok) {
          res.status(502).json({ error: 'Instagram Graph API xato qaytardi' });
          return;
        }
        deliveredExternally = true;
      }
    }

    const now = new Date().toISOString();
    const audioUrl = req.body?.audioUrl ? String(req.body.audioUrl).slice(0, 400) : undefined;
    thread.messages.push({ id: newId('msg'), sender: 'staff', text, audioUrl, timestamp: now });
    thread.updatedAt = now;

    const cust = store.customers.find((c) => c.id === thread.customerId);
    const recordingChannel =
      thread.channel === 'phone'
        ? 'phone_call'
        : thread.channel === 'telegram' || thread.channel === 'website'
          ? audioUrl
            ? 'telegram_voice'
            : 'telegram_text'
          : audioUrl
            ? 'instagram_voice'
            : 'instagram_text';

    store.voiceRecordings.unshift({
      id: newId('voc'),
      customerId: cust?.id,
      customerName: cust?.fullName || thread.externalContact,
      customerPhone: cust?.phone,
      staffId: actor.id,
      staffName: actor.fullName,
      staffRole: actor.role,
      businessModule: actor.assignedModule,
      channel: recordingChannel,
      speakerType: 'staff',
      audioUrl: audioUrl || '',
      durationSeconds: Math.max(0, Number(req.body?.durationSeconds) || 0),
      staffText: text,
      threadId: thread.id,
      createdAt: now,
    });
    if (audioUrl) {
      pushNotification(
        store,
        'voice_recording',
        'Yangi xodim ovozli javobi',
        `${actor.fullName} -> ${cust?.fullName || thread.externalContact}`,
        'comms',
      );
    }
    appendAudit(store, actor, 'SEND_REPLY', 'communications', `${thread.channel} javob yuborildi`, thread.id);
    saveStore(store);
    res.json({ thread, deliveredExternally });
  });

  app.patch('/api/crm/comms/:id', requireStaff('manage_comms'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const thread = store.communications.find((t) => t.id === req.params.id);
    if (!thread) {
      res.status(404).json({ error: 'Murojaat topilmadi' });
      return;
    }
    if (req.body?.assignedStaffId !== undefined) thread.assignedStaffId = req.body.assignedStaffId || undefined;
    if (req.body?.customerId !== undefined) thread.customerId = req.body.customerId || undefined;
    if (req.body?.status) thread.status = req.body.status;
    if (req.body?.callbackDue !== undefined) thread.callbackDue = req.body.callbackDue || undefined;
    thread.updatedAt = new Date().toISOString();
    appendAudit(store, actor, 'UPDATE_THREAD', 'communications', `Murojaat yangilandi`, thread.id);
    saveStore(store);
    res.json({ thread });
  });

  // --- VOICE RECORDINGS ARCHIVE (SUPER ADMIN) & INTERACTION CAPTURE ---
  app.post('/api/crm/upload-audio', requireStaff('record_voice_interaction'), (req: AuthedRequest, res) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const parsedAudio = parseAudioUploadDataUrl(dataUrl);
    if (!parsedAudio.valid) {
      res.status(400).json({
        error: parsedAudio.error || 'Faqat WEBM, OGG, MP3, WAV yoki M4A audio fayl yuklash mumkin',
      });
      return;
    }
    const buf = Buffer.from(parsedAudio.base64, 'base64');
    if (buf.length === 0) {
      res.status(400).json({ error: 'Yozilgan audio fayl bo‘sh' });
      return;
    }
    if (buf.length > 15 * 1024 * 1024) {
      res.status(400).json({ error: 'Audio fayl hajmi 15 MB dan oshmasligi kerak' });
      return;
    }
    const safeName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${parsedAudio.ext}`;
    const resolved = path.resolve(AUDIO_UPLOADS_DIR, safeName);
    if (!resolved.startsWith(AUDIO_UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Noto‘g‘ri fayl yo‘li' });
      return;
    }
    fs.writeFileSync(resolved, buf);
    res.json({ url: `/uploads/audio/${safeName}` });
  });

  app.get('/api/crm/voice-recordings', requireStaff('view_voice_recordings'), (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ voiceRecordings: filterVisibleVoiceRecordings(store.voiceRecordings, req.staffUser!) });
  });

  app.post('/api/crm/voice-recordings', requireStaff('record_voice_interaction'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const customerId = req.body?.customerId ? String(req.body.customerId) : undefined;
    const customer = customerId ? store.customers.find((c) => c.id === customerId) : undefined;
    const customerName = String(customer?.fullName || req.body?.customerName || '').trim();
    const customerPhone = customer?.phone || (req.body?.customerPhone ? normalizePhone(String(req.body.customerPhone)) : undefined);
    const audioUrl = String(req.body?.audioUrl || '').trim();
    const clientText = req.body?.clientText ? String(req.body.clientText).trim().slice(0, 2000) : undefined;
    const staffText = req.body?.staffText ? String(req.body.staffText).trim().slice(0, 2000) : undefined;

    const assignedStaff =
      req.body?.staffId && actor.role === 'super_admin'
        ? store.staff.find((s) => s.id === String(req.body.staffId)) || actor
        : actor;

    const speakerType = (['both', 'client', 'staff'].includes(String(req.body?.speakerType))
      ? req.body.speakerType
      : 'both') as 'both' | 'client' | 'staff';

    const channel = ([
      'mic_recording',
      'audio_upload',
      'phone_call',
      'telegram_voice',
      'telegram_text',
      'instagram_voice',
      'instagram_text',
    ].includes(String(req.body?.channel))
      ? req.body.channel
      : 'mic_recording') as PersistedStore['voiceRecordings'][number]['channel'];

    if (!customerName || (channel !== 'phone_call' && !audioUrl && !clientText && !staffText)) {
      res.status(400).json({ error: 'Mijoz nomi hamda audio yozuv yoki muloqot matnini kiriting' });
      return;
    }

    const durationSeconds = Math.max(0, Math.round(Number(req.body?.durationSeconds) || 0));
    const direction: 'inbound' | 'outbound' = req.body?.direction === 'inbound' ? 'inbound' : 'outbound';
    const now = new Date().toISOString();
    let threadId = req.body?.threadId ? String(req.body.threadId) : undefined;

    if (channel === 'phone_call' && !threadId) {
      const callOutcome = String(req.body?.callOutcome || 'Yozib olindi').slice(0, 100);
      const directionLabel = direction === 'outbound' ? 'Chiquvchi qo‘ng‘iroq' : 'Kiruvchi qo‘ng‘iroq';
      const summary = staffText || clientText || `${directionLabel} (${durationSeconds}s)`;
      const callThread: CommunicationThread = {
        id: newId('thr'),
        channel: 'phone',
        externalContact: customerPhone || customerName.slice(0, 80),
        customerId: customer?.id,
        assignedStaffId: assignedStaff.id,
        direction,
        durationSeconds,
        callOutcome,
        status: 'closed',
        messages: [
          {
            id: newId('msg'),
            sender: 'staff',
            text: summary,
            audioUrl: audioUrl || undefined,
            timestamp: now,
          },
        ],
        updatedAt: now,
      };
      store.communications.unshift(callThread);
      threadId = callThread.id;
    }

    const callOutcome = req.body?.callOutcome ? String(req.body.callOutcome).trim().slice(0, 100) : undefined;
    const aiAnalysis = req.body?.aiAnalysis ? normalizeCallAiAnalysis(req.body.aiAnalysis, now) : undefined;

    const recording = {
      id: newId('voc'),
      customerId: customer?.id,
      customerName: customerName.slice(0, 120),
      customerPhone,
      staffId: assignedStaff.id,
      staffName: assignedStaff.fullName,
      staffRole: assignedStaff.role,
      businessModule: (req.body?.businessModule || assignedStaff.assignedModule || 'all') as PersistedStore['voiceRecordings'][number]['businessModule'],
      channel,
      speakerType,
      audioUrl: audioUrl.slice(0, 500),
      durationSeconds,
      callOutcome: callOutcome || aiAnalysis?.outcomeLabel,
      clientText,
      staffText:
        staffText ||
        (channel === 'phone_call' && !audioUrl && !clientText
          ? `${assignedStaff.fullName} — avtomatik qayd etilgan qo‘ng‘iroq (${durationSeconds}s)`
          : undefined),
      aiAnalysis,
      threadId,
      createdAt: now,
    };

    store.voiceRecordings.unshift(recording);
    pushNotification(
      store,
      'voice_recording',
      channel === 'phone_call' ? 'Qo‘ng‘iroq avtomatik yozib olindi' : 'Yangi ovozli muloqot yozildi',
      `${recording.customerName} ↔ ${recording.staffName}`,
      'comms',
    );
    appendAudit(
      store,
      actor,
      'RECORD_VOICE',
      'voice_recordings',
      `Ovozli yozuv saqlandi: ${recording.customerName} (${recording.staffName})`,
      recording.id,
    );
    saveStore(store);
    res.status(201).json({ recording });
  });

  app.patch('/api/crm/voice-recordings/:id', requireStaff('record_voice_interaction'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const existing = store.voiceRecordings.find((v) => v.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Ovozli yozuv topilmadi' });
      return;
    }
    if (!hasRolePermission(actor.role, 'view_all_voice_recordings') && existing.staffId !== actor.id) {
      res.status(403).json({ error: 'Faqat o‘zingizga tegishli yozuv matnini tahrirlashingiz mumkin' });
      return;
    }

    if (req.body?.clientText !== undefined) {
      existing.clientText = String(req.body.clientText || '').trim().slice(0, 2000) || undefined;
    }
    if (req.body?.staffText !== undefined) {
      existing.staffText = String(req.body.staffText || '').trim().slice(0, 2000) || undefined;
    }
    if (req.body?.callOutcome !== undefined) {
      existing.callOutcome = String(req.body.callOutcome || '').trim().slice(0, 100) || undefined;
    }
    if (req.body?.aiAnalysis !== undefined && req.body.aiAnalysis) {
      existing.aiAnalysis = normalizeCallAiAnalysis(req.body.aiAnalysis);
    }
    if (['both', 'client', 'staff'].includes(String(req.body?.speakerType))) {
      existing.speakerType = req.body.speakerType;
    }

    if (!existing.audioUrl && !existing.clientText && !existing.staffText) {
      res.status(400).json({ error: 'Audio yozuv yoki muloqot matni bo‘lishi shart' });
      return;
    }

    appendAudit(
      store,
      actor,
      'UPDATE_VOICE',
      'voice_recordings',
      `Muloqot matni yangilandi: ${existing.customerName}`,
      existing.id,
    );
    saveStore(store);
    res.json({ recording: existing });
  });

  app.post('/api/smartcrm/analyze-call', requireStaff('record_voice_interaction'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const recordingId = String(req.body?.recordingId || '').trim();
    const recording = store.voiceRecordings.find((v) => v.id === recordingId);
    if (!recording) {
      res.status(404).json({ error: 'Qo‘ng‘iroq yozuvi topilmadi' });
      return;
    }
    if (!hasRolePermission(actor.role, 'view_all_voice_recordings') && recording.staffId !== actor.id) {
      res.status(403).json({ error: 'Faqat o‘zingizga tegishli qo‘ng‘iroqni tahlil qila olasiz' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Qo‘ng‘iroqni Sun’iy Intellekt (Gemini) bilan tahlil qilish uchun serverda GEMINI_API_KEY talab qilinadi.',
      });
      return;
    }

    try {
      // If audio file exists and no transcript yet, transcribe with gemini-3.5-transcribe first
      if ((!recording.clientText && !recording.staffText) && recording.audioUrl.startsWith('/uploads/audio/')) {
        const fileName = path.basename(recording.audioUrl);
        const resolved = path.resolve(AUDIO_UPLOADS_DIR, fileName);
        if (resolved.startsWith(AUDIO_UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
          const ext = path.extname(fileName).toLowerCase().replace('.', '');
          const mimeMap: Record<string, string> = {
            webm: 'audio/webm',
            ogg: 'audio/ogg',
            mp3: 'audio/mp3',
            wav: 'audio/wav',
            m4a: 'audio/mp4',
            aac: 'audio/aac',
            flac: 'audio/flac',
          };
          const transcript = await transcribeAudioWithGemini(
            apiKey,
            fs.readFileSync(resolved).toString('base64'),
            mimeMap[ext] || 'audio/webm',
            'Transcribe this customer-staff sales call accurately in Uzbek (Latin) or Russian, separating speaker turns if clear.',
          );
          if (transcript) {
            recording.clientText = transcript.slice(0, 2000);
          }
        }
      }

      if (!recording.clientText?.trim() && !recording.staffText?.trim()) {
        res.status(422).json({
          error:
            'Suhbatni tahlil qilish uchun audio fayldan nutq topilmadi yoki matn kiritilmagan. Qisqacha matn kiriting yoki aniqroq audio yuklang.',
        });
        return;
      }

      const customer = recording.customerId
        ? store.customers.find((c) => c.id === recording.customerId)
        : store.customers.find(
            (c) =>
              recording.customerPhone &&
              normalizePhone(c.phone) === normalizePhone(recording.customerPhone),
          );
      const custAppts = customer
        ? store.appointments.filter((a) => a.customerId === customer.id && a.status !== 'cancelled').length
        : 0;
      const custDebtUzs = customer
        ? store.appointments
            .filter((a) => a.customerId === customer.id && a.status !== 'cancelled')
            .reduce((s, a) => s + Math.max(0, a.totalAmount - a.paidAmount), 0)
        : 0;

      const ai = createGeminiClient(apiKey);

      const prompt = [
        'Siz Feya Business CRM .uz (klinika, kosmetika, turizm) kompaniyasining ROP va AI Sifat Nazorati tahlilchisisiz.',
        'Quyidagi sotuvchi va mijoz suhbatini chuqur tahlil qiling va qat’iy o‘zbek lotin alifbosida strukturalangan baho bering:',
        `- Davomiylik: ${formatCallDurationDetailedUz(recording.durationSeconds)} (${recording.durationSeconds} soniya)`,
        `- Sotuvchi: ${recording.staffName} (${recording.staffRole})`,
        `- Mijoz: ${recording.customerName}${customer?.skinType ? ` · Teri turi: ${customer.skinType}` : ''}${custAppts ? ` · Qabullar: ${custAppts} ta` : ''}${custDebtUzs > 0 ? ` · Joriy qarz: ${custDebtUzs} so‘m` : ''}`,
        `- Mijoz gapi: ${recording.clientText || '(kiritilmagan)'}`,
        `- Sotuvchi javobi: ${recording.staffText || '(kiritilmagan)'}`,
        `- Holat: ${recording.callOutcome || 'Aniqlanmagan'}`,
        'Qoidalar: overallScore (0..100, masalan 79.4), voiceToneScore (0..100), speechClarityPercent (0..100), sellerTalkPercent va clientTalkPercent yig‘indisi 100 bo‘lsin. Agar sotuvchi 60% dan ko‘p gapirgan bo‘lsa, balanceAlert da ko‘proq mijozni gapirtirish zarurligini kamchilik sifatida ayting. customerFocusPoints da aynan shu mijoz bilan nimalarga e’tibor qaratish kerakligini 3 ta aniq bandda yozing.',
      ].join('\n');

      const aiResp = await generateContentWithRetry(ai, {
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.NUMBER },
              voiceToneScore: { type: Type.INTEGER },
              voiceToneLabel: { type: Type.STRING },
              speechClarityPercent: { type: Type.INTEGER },
              sellerTalkPercent: { type: Type.INTEGER },
              clientTalkPercent: { type: Type.INTEGER },
              balanceAlert: { type: Type.STRING },
              outcomeStatus: { type: Type.STRING },
              outcomeLabel: { type: Type.STRING },
              customerFocusPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
              aiSummaryUz: { type: Type.STRING },
            },
            required: [
              'overallScore',
              'voiceToneScore',
              'voiceToneLabel',
              'speechClarityPercent',
              'sellerTalkPercent',
              'clientTalkPercent',
              'balanceAlert',
              'outcomeStatus',
              'outcomeLabel',
              'customerFocusPoints',
              'strengths',
              'weaknesses',
              'aiSummaryUz',
            ],
          },
        },
      });

      const parsedJson =
        extractGeminiJsonObject<Partial<PersistedStore['voiceRecordings'][number]['aiAnalysis']>>(
          aiResp.text ?? '{}',
        ) || {};
      recording.aiAnalysis = normalizeCallAiAnalysis(parsedJson);
      recording.callOutcome = recording.aiAnalysis.outcomeLabel;
      appendAudit(
        store,
        actor,
        'AI_ANALYZE_CALL',
        'voice_recordings',
        `AI qo‘ng‘iroq tahlili: ${recording.customerName} (${recording.aiAnalysis.overallScore} ball)`,
        recording.id,
      );
      saveStore(store);
      res.json({ recording });
    } catch (err) {
      console.error('AI call analysis error:', err);
      const mapped = getGeminiHttpError(err);
      res.status(mapped.httpStatus).json({ error: mapped.message });
    }
  });

  app.post('/api/smartcrm/transcribe-audio', requireStaff('record_voice_interaction'), async (req: AuthedRequest, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Audio ni AI orqali matnga aylantirish uchun serverda GEMINI_API_KEY talab qilinadi. Jonli mikrofon diktovkasi yoki qo‘lda yozish esa doim tayyor.',
      });
      return;
    }

    let mimeType = 'audio/webm';
    let base64Data = '';

    const dataUrl = String(req.body?.dataUrl || '').trim();
    const audioUrl = String(req.body?.audioUrl || '').trim();

    if (dataUrl) {
      const parsed = parseAudioUploadDataUrl(dataUrl);
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.error || 'Noto‘g‘ri audio ma’lumot' });
        return;
      }
      mimeType = parsed.mimeType;
      base64Data = parsed.base64;
    } else if (audioUrl.startsWith('/uploads/audio/')) {
      const fileName = path.basename(audioUrl);
      const resolved = path.resolve(AUDIO_UPLOADS_DIR, fileName);
      if (!resolved.startsWith(AUDIO_UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Audio fayl serverda topilmadi' });
        return;
      }
      const ext = path.extname(fileName).toLowerCase().replace('.', '');
      const mimeByExt: Record<string, string> = {
        webm: 'audio/webm',
        ogg: 'audio/ogg',
        mp3: 'audio/mp3',
        wav: 'audio/wav',
        m4a: 'audio/mp4',
        aac: 'audio/aac',
        flac: 'audio/flac',
      };
      mimeType = mimeByExt[ext] || 'audio/webm';
      base64Data = fs.readFileSync(resolved).toString('base64');
    } else {
      res.status(400).json({ error: 'Transkripsiya uchun audio fayl yoki yozuv topilmadi' });
      return;
    }

    if (base64Data.length > 20 * 1024 * 1024) {
      res.status(400).json({ error: 'Audio fayl juda katta (maksimum 15 MB)' });
      return;
    }

    const langHint =
      req.body?.languageHint === 'ru'
        ? 'Russian (Cyrillic script)'
        : 'Uzbek (strictly Latin script, e.g. Assalomu alaykum) or Russian (Cyrillic)';
    try {
      const transcript = await transcribeAudioWithGemini(
        apiKey,
        base64Data,
        mimeType,
        `Transcribe the spoken speech in this audio accurately in ${langHint}. Return only clean readable transcript text without markdown wrappers or explanations.`,
      );
      if (!transcript) {
        res.status(422).json({
          error: 'Audiolar ichida aniq nutq topilmadi (yozuv jimjit yoki juda past bo‘lishi mumkin).',
        });
        return;
      }
      res.json({ transcript });
    } catch (err) {
      console.error('Audio transcription error:', err);
      const mapped = getGeminiHttpError(err);
      res.status(mapped.httpStatus).json({ error: mapped.message });
    }
  });

  app.delete('/api/crm/voice-recordings/:id', requireStaff('view_voice_recordings'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const existing = store.voiceRecordings.find((v) => v.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Ovozli yozuv topilmadi' });
      return;
    }
    store.voiceRecordings = store.voiceRecordings.filter((v) => v.id !== req.params.id);
    appendAudit(
      store,
      actor,
      'DELETE_VOICE',
      'voice_recordings',
      `Ovozli yozuv o‘chirildi: ${existing.customerName}`,
      existing.id,
    );
    saveStore(store);
    res.json({ ok: true });
  });

  interface TelegramMessagePayload {
    text?: string;
    caption?: string;
    voice?: { file_url?: string; duration?: number };
    audio?: { file_url?: string; duration?: number };
    chat?: { id?: string | number };
    date?: number | string;
    from?: { first_name?: string; last_name?: string; username?: string };
  }

  const ingestTelegramMessage = (store: PersistedStore, msg: TelegramMessagePayload) => {
    const textBody =
      msg?.text ||
      msg?.caption ||
      (msg?.voice ? '[Telegram ovozli xabar]' : msg?.audio ? '[Telegram audio xabar]' : '');
    if (!msg?.chat?.id || !textBody) return false;

    const chatId = String(msg.chat.id);
    const now = msg.date ? new Date(Number(msg.date) * 1000).toISOString() : new Date().toISOString();
    let thread = store.communications.find((t) => t.channel === 'telegram' && t.externalContact === chatId);
    if (!thread) {
      thread = {
        id: newId('thr'),
        channel: 'telegram',
        externalContact: chatId,
        status: 'open',
        messages: [],
        updatedAt: now,
      };
      store.communications.unshift(thread);
    }

    const msgText = String(textBody).slice(0, 1500);
    const audioUrl = msg.voice?.file_url || msg.audio?.file_url || undefined;
    // Deduplicate identical update timestamp+text if synced repeatedly via getUpdates
    if (thread.messages.some((m) => m.sender === 'client' && m.text === msgText && m.timestamp === now)) {
      return false;
    }

    thread.messages.push({
      id: newId('msg'),
      sender: 'client',
      text: msgText,
      audioUrl: audioUrl ? String(audioUrl).slice(0, 500) : undefined,
      timestamp: now,
    });
    thread.updatedAt = now;

    const cust = store.customers.find((c) => c.id === thread.customerId);
    const assignedStaff = store.staff.find((s) => s.id === thread.assignedStaffId) || store.staff[0];
    const senderDisplay =
      cust?.fullName ||
      [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') ||
      (msg.from?.username ? `@${msg.from.username}` : chatId);

    store.voiceRecordings.unshift({
      id: newId('voc'),
      customerId: cust?.id,
      customerName: String(senderDisplay).slice(0, 120),
      customerPhone: cust?.phone,
      staffId: assignedStaff.id,
      staffName: assignedStaff.fullName,
      staffRole: assignedStaff.role,
      businessModule: 'comms',
      channel: msg.voice || msg.audio ? 'telegram_voice' : 'telegram_text',
      speakerType: 'client',
      audioUrl: audioUrl ? String(audioUrl).slice(0, 500) : '',
      durationSeconds: Math.max(0, Number(msg.voice?.duration || msg.audio?.duration) || 0),
      clientText: msgText,
      threadId: thread.id,
      createdAt: now,
    });

    pushNotification(
      store,
      'new_inquiry',
      'Yangi Telegram yozishmasi',
      `${senderDisplay}: ${msgText.slice(0, 80)}`,
      'comms',
    );
    return true;
  };

  // Real Webhook Endpoints (Telegram, Instagram, IP-Telephony, Website)
  app.post('/api/webhooks/telegram', (req, res) => {
    const store = loadStore();
    const expectedSecret =
      process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ||
      store.settings.channels?.telegramWebhookSecret?.trim();
    if (
      expectedSecret &&
      req.headers['x-telegram-bot-api-secret-token'] &&
      req.headers['x-telegram-bot-api-secret-token'] !== expectedSecret
    ) {
      res.status(401).json({ error: 'Invalid Telegram webhook secret' });
      return;
    }
    const msg = req.body?.message;
    if (!msg?.chat?.id) {
      res.json({ ok: true });
      return;
    }
    if (ingestTelegramMessage(store, msg)) {
      saveStore(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/crm/comms/sync-telegram', requireStaff('manage_comms'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    const botToken =
      process.env.TELEGRAM_BOT_TOKEN?.trim() ||
      store.settings.channels?.telegramBotToken?.trim();
    if (!botToken) {
      res.status(200).json({
        syncedCount: 0,
        configured: false,
        message:
          'Telegram Bot API tokeni hali ulanmagan («Murojaatlar» → «Kanallarni ulash» bo‘limida token kiriting).',
      });
      return;
    }
    try {
      const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates?limit=50`);
      if (tgResp.status === 409) {
        // Webhook active: either reset if requested or inform clearly without returning 502
        if (req.body?.resetWebhook) {
          await fetch(`https://api.telegram.org/bot${botToken}/deleteWebhook?drop_pending_updates=false`);
          const retryResp = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates?limit=50`);
          if (retryResp.ok) {
            const retryJson = (await retryResp.json()) as { result?: Array<{ message?: TelegramMessagePayload }> };
            const updates = Array.isArray(retryJson.result) ? retryJson.result : [];
            let syncedCount = 0;
            for (const upd of updates) {
              if (upd.message && ingestTelegramMessage(store, upd.message)) syncedCount += 1;
            }
            if (syncedCount > 0) saveStore(store);
            res.json({ syncedCount, configured: true });
            return;
          }
        }
        res.status(200).json({
          syncedCount: 0,
          configured: true,
          webhookActive: true,
          message:
            'Telegram Bot Webhook rejimida faol (yangi xabarlar avtomatik webhook orqali keladi). Qo‘lda polling uchun webhookni o‘chirish kerak bo‘ladi.',
        });
        return;
      }
      if (tgResp.status === 401) {
        res.status(400).json({
          error: 'Telegram Bot API tokeni yaroqsiz (401). BotFather’dan olingan to‘g‘ri tokenni kiriting.',
        });
        return;
      }
      if (!tgResp.ok) {
        res.status(502).json({ error: 'Telegram Bot API xabarlarni qaytarishda xatolik berdi' });
        return;
      }
      const tgJson = (await tgResp.json()) as { ok?: boolean; result?: Array<{ message?: TelegramMessagePayload }> };
      const updates = Array.isArray(tgJson.result) ? tgJson.result : [];
      let syncedCount = 0;
      for (const upd of updates) {
        if (upd.message && ingestTelegramMessage(store, upd.message)) {
          syncedCount += 1;
        }
      }
      if (syncedCount > 0) {
        appendAudit(
          store,
          req.staffUser!,
          'SYNC_TELEGRAM',
          'communications',
          `Telegramdan ${syncedCount} ta yozishma yuklandi`,
        );
        saveStore(store);
      }
      res.json({ syncedCount, configured: true });
    } catch {
      res.status(502).json({ error: 'Telegram serveri bilan bog‘lanishda xatolik' });
    }
  });

  app.get('/api/webhooks/instagram', (req, res) => {
    const store = loadStore();
    const verifyToken =
      process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() ||
      store.settings.channels?.instagramVerifyToken?.trim();
    if (
      req.query['hub.mode'] === 'subscribe' &&
      verifyToken &&
      req.query['hub.verify_token'] === verifyToken
    ) {
      res.status(200).send(String(req.query['hub.challenge'] || ''));
      return;
    }
    res.sendStatus(403);
  });

  app.post('/api/webhooks/instagram', (req, res) => {
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    const store = loadStore();
    const now = new Date().toISOString();
    let changed = false;

    for (const entry of entries) {
      const messaging = Array.isArray(entry.messaging) ? entry.messaging : [];
      for (const ev of messaging) {
        const senderId = ev.sender?.id ? String(ev.sender.id) : '';
        const attachments = Array.isArray(ev.message?.attachments) ? ev.message.attachments : [];
        const audioAttachment = attachments.find(
          (a: { type?: string; payload?: { url?: string } }) =>
            (a?.type === 'audio' || a?.type === 'voice') && a?.payload?.url,
        );
        const audioUrl = audioAttachment?.payload?.url ? String(audioAttachment.payload.url).slice(0, 500) : '';
        const text = ev.message?.text
          ? String(ev.message.text)
          : audioUrl
            ? '[Instagram ovozli xabar]'
            : attachments.length > 0
              ? '[Instagram media xabar]'
              : '';
        if (!senderId || !text) continue;

        let thread = store.communications.find((t) => t.channel === 'instagram' && t.externalContact === senderId);
        if (!thread) {
          thread = {
            id: newId('thr'),
            channel: 'instagram',
            externalContact: senderId,
            status: 'open',
            messages: [],
            updatedAt: now,
          };
          store.communications.unshift(thread);
        }

        const msgText = text.slice(0, 1500);
        thread.messages.push({
          id: newId('msg'),
          sender: 'client',
          text: msgText,
          audioUrl: audioUrl || undefined,
          timestamp: now,
        });
        thread.updatedAt = now;

        const cust = store.customers.find((c) => c.id === thread.customerId);
        const assignedStaff = store.staff.find((s) => s.id === thread.assignedStaffId) || store.staff[0];
        const senderName = cust?.fullName || (ev.sender?.username ? `@${ev.sender.username}` : senderId);

        store.voiceRecordings.unshift({
          id: newId('voc'),
          customerId: cust?.id,
          customerName: String(senderName).slice(0, 120),
          customerPhone: cust?.phone,
          staffId: assignedStaff.id,
          staffName: assignedStaff.fullName,
          staffRole: assignedStaff.role,
          businessModule: 'comms',
          channel: audioUrl ? 'instagram_voice' : 'instagram_text',
          speakerType: 'client',
          audioUrl,
          durationSeconds: 0,
          clientText: msgText,
          threadId: thread.id,
          createdAt: now,
        });

        pushNotification(
          store,
          'new_inquiry',
          'Yangi Instagram yozishmasi',
          `${senderName}: ${msgText.slice(0, 80)}`,
          'comms',
        );
        changed = true;
      }
    }
    if (changed) saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/webhooks/telephony', (req, res) => {
    const store = loadStore();
    const apiKey =
      process.env.IP_TELEPHONY_API_KEY?.trim() ||
      store.settings.channels?.telephonyApiKey?.trim();
    const authHeader = String(req.headers.authorization || '');
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const providedKey = String(req.headers['x-api-key'] || bearerKey || req.query.key || '');
    if (!apiKey || providedKey !== apiKey) {
      res.status(401).json({ error: 'IP-telefoniya API kaliti tasdiqlanmadi' });
      return;
    }

    const result = buildTelephonyCallRecords(req.body || {}, {
      customers: store.customers,
      staff: store.staff,
      existingThreads: store.communications,
      existingRecordings: store.voiceRecordings,
      autoRecordCalls: store.settings.autoRecordCalls !== false,
      nowIso: new Date().toISOString(),
      generateId: newId,
    });

    if (result.status === 'invalid') {
      res.status(400).json({ error: result.error });
      return;
    }
    if (result.status === 'deduplicated') {
      res.json({ ok: true, deduplicated: true });
      return;
    }

    store.communications.unshift(result.thread);
    if (result.voiceRecording) {
      store.voiceRecordings.unshift(result.voiceRecording);
    }

    pushNotification(
      store,
      result.voiceRecording ? 'voice_recording' : 'new_inquiry',
      result.voiceRecording ? 'Qo‘ng‘iroq avtomatik yozib olindi' : 'Telefon qo‘ng‘irog‘i',
      `${result.customerName} ↔ ${result.voiceRecording?.staffName || 'Operator'} (${result.thread.callOutcome})`,
      'comms',
    );
    saveStore(store);
    res.json({ ok: true, threadId: result.thread.id, recordingId: result.voiceRecording?.id });
  });

  // --- WEBSITE ORDERS & INQUIRIES (feya-beautiy-derma-uz.shipnative.uz) ---
  app.options('/api/webhooks/website', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-website-key, Authorization');
    res.sendStatus(204);
  });

  app.post('/api/webhooks/website', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-website-key, Authorization');
    const store = loadStore();
    const expectedKey = store.settings.channels?.websiteWebhookKey?.trim();
    const authHeader = String(req.headers.authorization || '');
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const providedKey = String(req.headers['x-website-key'] || req.query.key || bearerKey || '');
    if (expectedKey && providedKey !== expectedKey) {
      res.status(401).json({ error: 'Web-sayt webhook kaliti tasdiqlanmadi' });
      return;
    }

    const body = req.body || {};
    const rawItems: Record<string, unknown>[] = Array.isArray(body)
      ? body
      : Array.isArray(body.orders)
        ? body.orders
        : Array.isArray(body.inquiries)
          ? body.inquiries
          : Array.isArray(body.debts)
            ? body.debts
            : Array.isArray(body.items)
              ? body.items
              : Array.isArray(body.data)
                ? body.data
                : [body];

    const createdOrders: WebsiteOrder[] = [];
    let deduplicatedCount = 0;
    let firstError = '';
    const nowIso = new Date().toISOString();

    for (const item of rawItems.slice(0, 100)) {
      const result = ingestWebsiteOrderPayload(item || {}, {
        customers: store.customers,
        products: store.products,
        staff: store.staff,
        existingOrders: store.websiteOrders,
        defaultSiteUrl:
          store.settings.channels?.websiteAdminUrl ||
          store.settings.channels?.websiteUrl ||
          'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
        cashbackPercent: store.settings.loyaltyCashbackPercent ?? 2,
        nowIso,
        generateId: newId,
      });
      if (result.status === 'invalid') {
        if (!firstError) firstError = result.error;
        continue;
      }
      if (result.status === 'deduplicated') {
        deduplicatedCount += 1;
        continue;
      }
      if (result.newCustomer) store.customers.unshift(result.newCustomer);
      if (result.newLead) store.leads.unshift(result.newLead);
      if (result.newSale) store.sales.unshift(result.newSale);
      store.websiteOrders.unshift(result.order);
      recordWebsiteMessageThread(store, result.order, nowIso);
      createdOrders.push(result.order);
    }

    if (createdOrders.length === 0 && rawItems.length === 1) {
      if (deduplicatedCount > 0) {
        res.json({ ok: true, deduplicated: true });
        return;
      }
      res.status(400).json({ error: firstError || 'Web-sayt ma’lumoti noto‘g‘ri' });
      return;
    }

    if (createdOrders.length > 0) {
      for (const ord of createdOrders) {
        pushNotification(
          store,
          'website_order',
          ord.type === 'sale'
            ? (ord.debtAmount || 0) > 0
              ? 'Saytdan yangi nasiya buyurtma keldi'
              : 'Saytdan yangi sotuv keldi'
            : 'Saytdan yangi ariza keldi',
          `${ord.customerName} (${ord.phone}) · ${ord.productOrService}${ord.visitDate ? ` · Kelish: ${ord.visitDate}` : ''}${ord.amount > 0 ? ` · ${ord.amount.toLocaleString('ru-RU')} so‘m` : ''}`,
          'store',
        );
      }
      const todayStr = nowIso.slice(0, 10);
      const createdReminders = generateAutoReminders(
        {
          customers: store.customers,
          appointments: store.appointments,
          clinicServices: store.clinicServices,
          sales: store.sales,
          websiteOrders: store.websiteOrders,
          existingReminders: store.reminders || [],
        },
        todayStr,
        nowIso,
        newId,
      );
      if (createdReminders.length > 0) {
        store.reminders = [...createdReminders, ...(store.reminders || [])];
      }
      saveStore(store);
    }

    res.status(createdOrders.length > 0 ? 201 : 200).json({
      ok: true,
      order: createdOrders[0],
      importedCount: createdOrders.length,
      deduplicatedCount,
    });
  });

  const runShipNativeSync = async (
    store: PersistedStore,
    actor: StaffUser,
    options: { login?: string; password?: string; targetPanel?: string },
  ) => {
    const ch = (store.settings.channels = store.settings.channels || {
      telegramUsername: '',
      instagramUsername: '',
      phoneNumber: '',
      websiteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      websiteAdminUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
      secondarySiteUrl: 'https://kosmetika-va-kosmetologiya-say.shipnative.uz',
      secondaryAdminUrl: 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/',
    });

    const login = String(
      options.login || process.env.SHIPNATIVE_LOGIN || ch.shipnativeLogin || '',
    ).trim();
    const password = String(
      options.password || process.env.SHIPNATIVE_PASSWORD || ch.shipnativePassword || '',
    ).trim();

    if (!login || !password) {
      return { needsCredentials: true as const };
    }

    const panelKeys: ShipNativePortalKey[] =
      options.targetPanel === 'primary'
        ? ['primary']
        : options.targetPanel === 'secondary'
          ? ['secondary']
          : ['primary', 'secondary'];

    const batches = await Promise.all(
      panelKeys.map((k) => pullShipNativePortal(SHIPNATIVE_PORTALS[k], login, password)),
    );

    if (options.login && options.password) {
      ch.shipnativeLogin = login.slice(0, 80);
      ch.shipnativePassword = password.slice(0, 120);
    }

    const nowIso = new Date().toISOString();
    let importedOrdersCount = 0;
    let updatedDebtsCount = 0;
    let importedExpensesCount = 0;
    let importedTicketsCount = 0;
    let deduplicatedCount = 0;

    for (const batch of batches) {
      // Update existing debt balances or close cleared debts for this portal
      const debtPrefix = `sn_debt_${batch.portalKey}_`;
      for (const existing of store.websiteOrders) {
        if (!existing.externalOrderId || !existing.externalOrderId.startsWith(debtPrefix)) continue;
        const fresh = batch.activeDebtExternalIds.get(existing.externalOrderId);
        if (fresh) {
          const newDebt = fresh.amount;
          const paid = existing.paidAmount || 0;
          const total = Math.max(newDebt + paid, fresh.amount);
          if (
            existing.debtAmount !== newDebt ||
            existing.amount !== total ||
            (fresh.dueDate && existing.dueDate !== fresh.dueDate)
          ) {
            existing.amount = total;
            existing.debtAmount = newDebt;
            if (fresh.dueDate) existing.dueDate = fresh.dueDate;
            if (fresh.notes) existing.notes = fresh.notes.slice(0, 400);
            existing.status = newDebt > 0 ? 'processing' : 'completed';
            existing.updatedAt = nowIso;
            updatedDebtsCount += 1;
          }
        } else if ((existing.debtAmount || 0) > 0) {
          existing.debtAmount = 0;
          existing.paidAmount = existing.amount;
          existing.status = 'completed';
          existing.updatedAt = nowIso;
          updatedDebtsCount += 1;
        }
      }

      // Ingest new debts, orders, applications, requests, and standalone cash IN entries
      for (const payload of batch.websitePayloads) {
        const result = ingestWebsiteOrderPayload(payload, {
          customers: store.customers,
          products: store.products,
          staff: store.staff,
          existingOrders: store.websiteOrders,
          defaultSiteUrl: batch.portalUrl,
          cashbackPercent: store.settings.loyaltyCashbackPercent ?? 2,
          nowIso,
          generateId: newId,
        });
        if (result.status === 'invalid') continue;
        if (result.status === 'deduplicated') {
          deduplicatedCount += 1;
          continue;
        }
        if (result.newCustomer) store.customers.unshift(result.newCustomer);
        if (result.newLead) store.leads.unshift(result.newLead);
        if (result.newSale) store.sales.unshift(result.newSale);
        store.websiteOrders.unshift(result.order);
        recordWebsiteMessageThread(store, result.order, nowIso);
        importedOrdersCount += 1;
      }

      // Ingest real chiqim (cash OUT expenses)
      const existingExpenseKeys = new Set(
        store.expenses.map((e) => e.externalId).filter((v): v is string => Boolean(v)),
      );
      for (const exp of batch.expenses) {
        if (existingExpenseKeys.has(exp.externalId)) {
          deduplicatedCount += 1;
          continue;
        }
        store.expenses.unshift({
          id: newId('exp'),
          module: exp.module,
          title: exp.title,
          amount: exp.amount,
          date: exp.date,
          externalId: exp.externalId,
          sourceUrl: exp.sourceUrl,
          sourcePortal: exp.sourcePortal,
          createdBy: exp.createdBy,
          createdAt: exp.createdAt,
        });
        existingExpenseKeys.add(exp.externalId);
        importedExpensesCount += 1;
      }

      // Ingest real avia tickets
      const existingTicketKeys = new Set(
        store.tickets.map((t) => t.externalId).filter((v): v is string => Boolean(v)),
      );
      const cashierId =
        store.staff.find((s) => s.role === 'avia_cashier' && s.active)?.id || actor.id;
      for (const tkt of batch.tickets) {
        if (existingTicketKeys.has(tkt.externalId)) {
          deduplicatedCount += 1;
          continue;
        }
        const normPhone = normalizePhone(tkt.phone);
        let cust =
          (normPhone && isValidNormalizedPhone(normPhone)
            ? store.customers.find((c) => normalizePhone(c.phone) === normPhone)
            : undefined) ||
          store.customers.find(
            (c) => c.fullName.trim().toLowerCase() === tkt.customerName.toLowerCase(),
          );
        if (!cust) {
          cust = {
            id: newId('cust'),
            fullName: tkt.customerName,
            phone: normPhone && isValidNormalizedPhone(normPhone) ? normPhone : 'Ko‘rsatilmagan',
            source: 'Web-sayt',
            assignedStaffId: cashierId,
            bonusPoints: 0,
            createdAt: tkt.createdAt,
            updatedAt: nowIso,
          };
          store.customers.unshift(cust);
        }
        store.tickets.unshift({
          id: newId('tkt'),
          customerId: cust.id,
          origin: tkt.origin,
          destination: tkt.destination,
          departureDate: tkt.departureDate,
          airline: tkt.airline,
          flightNumber: tkt.flightNumber,
          ticketNumber: tkt.ticketNumber,
          salePrice: tkt.salePrice,
          supplierCost: tkt.supplierCost,
          commission: tkt.commission,
          netProfit: tkt.commission,
          cashierId,
          status: tkt.status,
          externalId: tkt.externalId,
          sourcePortal: tkt.sourcePortal,
          notes: tkt.notes,
          createdAt: tkt.createdAt,
        });
        existingTicketKeys.add(tkt.externalId);
        importedTicketsCount += 1;
      }
    }

    const createdReminders = generateAutoReminders(
      {
        customers: store.customers,
        appointments: store.appointments,
        clinicServices: store.clinicServices,
        sales: store.sales,
        websiteOrders: store.websiteOrders,
        existingReminders: store.reminders || [],
      },
      nowIso.slice(0, 10),
      nowIso,
      newId,
    );
    if (createdReminders.length > 0) {
      store.reminders = [...createdReminders, ...(store.reminders || [])];
    }

    const totalAdded = importedOrdersCount + importedExpensesCount + importedTicketsCount;
    if (totalAdded > 0 || updatedDebtsCount > 0 || (options.login && options.password)) {
      if (totalAdded > 0 || updatedDebtsCount > 0) {
        pushNotification(
          store,
          'website_order',
          `ShipNative portallaridan sinxronlandi (${totalAdded} ta yangi)`,
          `${importedOrdersCount} buyurtma/qarz/kirim, ${importedExpensesCount} chiqim, ${importedTicketsCount} avia chipta (${updatedDebtsCount} qarz yangilandi).`,
          'store',
        );
      }
      appendAudit(
        store,
        actor,
        'SYNC_SHIPNATIVE_PORTALS',
        'website_orders',
        `ShipNative sinxronizatsiyasi: +${importedOrdersCount} buyurtma/qarz/kirim, +${importedExpensesCount} chiqim, +${importedTicketsCount} chipta, ${updatedDebtsCount} yangilandi`,
      );
      saveStore(store);
    }

    return {
      needsCredentials: false as const,
      importedCount: totalAdded,
      importedOrdersCount,
      updatedDebtsCount,
      importedExpensesCount,
      importedTicketsCount,
      remindersCreated: createdReminders.length,
      deduplicatedCount,
      portalsSynced: panelKeys,
    };
  };

  app.post('/api/crm/website-orders/sync-shipnative', requireStaff('manage_website'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    try {
      const result = await runShipNativeSync(store, req.staffUser!, {
        login: req.body?.login ? String(req.body.login) : undefined,
        password: req.body?.password ? String(req.body.password) : undefined,
        targetPanel: req.body?.targetPanel ? String(req.body.targetPanel) : 'all',
      });
      if (result.needsCredentials) {
        res.status(400).json({
          needsCredentials: true,
          error: 'Ikkala ShipNative admin paneliga ulanish uchun portal login va parolini kiriting.',
        });
        return;
      }
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ShipNative portallaridan ma’lumot olib bo‘lmadi';
      const status = msg.includes('noto‘g‘ri') ? 401 : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/crm/website-orders/sync-admin', requireStaff('manage_website'), async (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const ch = store.settings.channels;
    const nowIso = new Date().toISOString();
    const defaultPrimaryAdmin =
      ch?.websiteAdminUrl || 'https://admin-feya-beautiy-derma-uz.shipnative.uz/';
    const defaultSecondaryAdmin =
      ch?.secondaryAdminUrl || 'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/';
    const rawBatches: { item: Record<string, unknown>; defaultUrl: string }[] = [];

    const extractItems = (payload: unknown): Record<string, unknown>[] => {
      if (Array.isArray(payload)) return payload as Record<string, unknown>[];
      if (!payload || typeof payload !== 'object') return [];
      const p = payload as Record<string, unknown>;
      for (const key of ['orders', 'inquiries', 'debts', 'messages', 'appointments', 'items', 'data']) {
        if (Array.isArray(p[key])) return p[key] as Record<string, unknown>[];
      }
      return [];
    };

    if (Array.isArray(req.body?.orders)) {
      const defUrl = String(req.body?.sourceUrl || defaultPrimaryAdmin);
      for (const item of req.body.orders) {
        rawBatches.push({ item: item as Record<string, unknown>, defaultUrl: defUrl });
      }
    } else if (typeof req.body?.rawJson === 'string' && req.body.rawJson.trim()) {
      try {
        const parsedJson = JSON.parse(req.body.rawJson);
        const defUrl =
          req.body?.targetPanel === 'secondary' ? defaultSecondaryAdmin : String(req.body?.sourceUrl || defaultPrimaryAdmin);
        const extracted = extractItems(parsedJson);
        const list =
          extracted.length > 0
            ? extracted
            : parsedJson && typeof parsedJson === 'object'
              ? [parsedJson as Record<string, unknown>]
              : [];
        for (const item of list) {
          rawBatches.push({ item, defaultUrl: defUrl });
        }
      } catch {
        res.status(400).json({ error: 'JSON formati noto‘g‘ri' });
        return;
      }
    } else {
      const targetPanel = String(req.body?.targetPanel || 'all');
      const feedsToPull: { url: string; token: string; defaultUrl: string; label: string }[] = [];
      const explicitUrl = String(req.body?.feedUrl || '').trim();
      const explicitToken = String(req.body?.feedToken || '').trim();

      if (explicitUrl) {
        feedsToPull.push({
          url: explicitUrl,
          token: explicitToken || ch?.websiteFeedToken || '',
          defaultUrl: targetPanel === 'secondary' ? defaultSecondaryAdmin : defaultPrimaryAdmin,
          label: targetPanel === 'secondary' ? 'Kosmetika Admin' : 'Feya Admin',
        });
      } else {
        if ((targetPanel === 'primary' || targetPanel === 'all') && ch?.websiteFeedUrl) {
          feedsToPull.push({
            url: ch.websiteFeedUrl,
            token: ch.websiteFeedToken || '',
            defaultUrl: defaultPrimaryAdmin,
            label: 'Feya Admin',
          });
        }
        if ((targetPanel === 'secondary' || targetPanel === 'all') && ch?.secondaryFeedUrl) {
          feedsToPull.push({
            url: ch.secondaryFeedUrl,
            token: ch.secondaryFeedToken || '',
            defaultUrl: defaultSecondaryAdmin,
            label: 'Kosmetika Admin',
          });
        }
      }

      if (feedsToPull.length === 0) {
        try {
          const snResult = await runShipNativeSync(store, actor, {
            login: req.body?.login ? String(req.body.login) : undefined,
            password: req.body?.password ? String(req.body.password) : undefined,
            targetPanel,
          });
          if (!snResult.needsCredentials) {
            res.json({ ok: true, ...snResult });
            return;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'ShipNative portallariga ulanib bo‘lmadi';
          res.status(msg.includes('noto‘g‘ri') ? 401 : 502).json({ error: msg });
          return;
        }
        res.status(400).json({
          needsCredentials: true,
          error: 'Avval «Avto-ulash» bo‘limida ShipNative portal login/parolini kiriting yoki JSON ma’lumot yuklang',
        });
        return;
      }

      for (const feed of feedsToPull) {
        const urlCheck = validateSafeExternalUrl(feed.url);
        if (!urlCheck.valid || !urlCheck.url) {
          res.status(400).json({ error: urlCheck.error || `${feed.label} API manzili xavfsizlik talabiga mos emas` });
          return;
        }
        try {
          const fetchHeaders: Record<string, string> = { Accept: 'application/json' };
          if (feed.token) {
            fetchHeaders.Authorization = `Bearer ${feed.token}`;
            fetchHeaders['x-api-key'] = feed.token;
          }
          const upstream = await fetch(urlCheck.url, { headers: fetchHeaders });
          if (!upstream.ok) {
            res.status(502).json({ error: `${feed.label} API javob xatosi (${upstream.status})` });
            return;
          }
          const payload = await upstream.json();
          for (const item of extractItems(payload)) {
            rawBatches.push({ item, defaultUrl: feed.defaultUrl });
          }
        } catch {
          res.status(502).json({ error: `${feed.label} API manziliga ulanib bo‘lmadi` });
          return;
        }
      }
    }

    const importedOrders: WebsiteOrder[] = [];
    let deduplicatedCount = 0;
    let skippedCount = 0;

    for (const batch of rawBatches.slice(0, 200)) {
      const result = ingestWebsiteOrderPayload(batch.item || {}, {
        customers: store.customers,
        products: store.products,
        staff: store.staff,
        existingOrders: store.websiteOrders,
        defaultSiteUrl: batch.defaultUrl,
        cashbackPercent: store.settings.loyaltyCashbackPercent ?? 2,
        nowIso,
        generateId: newId,
      });
      if (result.status === 'invalid') {
        skippedCount += 1;
        continue;
      }
      if (result.status === 'deduplicated') {
        deduplicatedCount += 1;
        continue;
      }
      if (result.newCustomer) store.customers.unshift(result.newCustomer);
      if (result.newLead) store.leads.unshift(result.newLead);
      if (result.newSale) store.sales.unshift(result.newSale);
      store.websiteOrders.unshift(result.order);
      recordWebsiteMessageThread(store, result.order, nowIso);
      importedOrders.push(result.order);
    }

    if (importedOrders.length > 0) {
      const createdReminders = generateAutoReminders(
        {
          customers: store.customers,
          appointments: store.appointments,
          clinicServices: store.clinicServices,
          sales: store.sales,
          websiteOrders: store.websiteOrders,
          existingReminders: store.reminders || [],
        },
        nowIso.slice(0, 10),
        nowIso,
        newId,
      );
      if (createdReminders.length > 0) {
        store.reminders = [...createdReminders, ...(store.reminders || [])];
      }
      pushNotification(
        store,
        'website_order',
        `Admin paneldan ${importedOrders.length} ta yozuv sinxronlandi`,
        `ShipNative admin portallaridan yangi arizalar, kelish sanalari va qarzlar CRMga tushdi.`,
        'store',
      );
      appendAudit(
        store,
        actor,
        'SYNC_WEBSITE_ADMIN',
        'website_orders',
        `Admin panel sinxronizatsiyasi: ${importedOrders.length} ta qo‘shildi, ${deduplicatedCount} ta mavjud`,
      );
      saveStore(store);
    }

    res.json({
      ok: true,
      importedCount: importedOrders.length,
      deduplicatedCount,
      skippedCount,
      orders: importedOrders,
    });
  });

  app.post('/api/crm/website-orders', requireStaff('manage_website'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const result = ingestWebsiteOrderPayload(req.body || {}, {
      customers: store.customers,
      products: store.products,
      staff: store.staff,
      existingOrders: store.websiteOrders,
      defaultSiteUrl: store.settings.channels?.websiteUrl || 'https://feya-beautiy-derma-uz.shipnative.uz',
      cashbackPercent: store.settings.loyaltyCashbackPercent ?? 2,
      nowIso: new Date().toISOString(),
      generateId: newId,
    });

    if (result.status === 'invalid') {
      res.status(400).json({ error: result.error });
      return;
    }
    if (result.status === 'deduplicated') {
      res.status(409).json({ error: 'Bu web buyurtma allaqachon CRMga kiritilgan' });
      return;
    }

    if (result.newCustomer) store.customers.unshift(result.newCustomer);
    if (result.newLead) store.leads.unshift(result.newLead);
    if (result.newSale) store.sales.unshift(result.newSale);
    store.websiteOrders.unshift(result.order);
    const nowIso = result.order.createdAt;
    recordWebsiteMessageThread(store, result.order, nowIso);
    const createdReminders = generateAutoReminders(
      {
        customers: store.customers,
        appointments: store.appointments,
        clinicServices: store.clinicServices,
        sales: store.sales,
        websiteOrders: store.websiteOrders,
        existingReminders: store.reminders || [],
      },
      nowIso.slice(0, 10),
      nowIso,
      newId,
    );
    if (createdReminders.length > 0) {
      store.reminders = [...createdReminders, ...(store.reminders || [])];
    }

    pushNotification(
      store,
      'website_order',
      result.order.type === 'sale' ? 'Web-sayt sotuvi qayd etildi' : 'Web-sayt arizasi qayd etildi',
      `${result.order.customerName} — ${result.order.productOrService}`,
      'store',
    );
    appendAudit(
      store,
      actor,
      'CREATE_WEBSITE_ORDER',
      'website_orders',
      `Web-sayt ${result.order.type === 'sale' ? 'sotuvi' : 'arizasi'}: ${result.order.customerName} (${result.order.amount})`,
      result.order.id,
    );
    saveStore(store);
    res.status(201).json({ order: result.order });
  });

  app.patch('/api/crm/website-orders/:id', requireStaff('manage_website'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const order = store.websiteOrders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Web-sayt buyurtmasi topilmadi' });
      return;
    }

    const nextStatus = req.body?.status as WebsiteOrderStatus | undefined;
    if (nextStatus && ['new', 'processing', 'completed', 'cancelled'].includes(nextStatus)) {
      order.status = nextStatus;
    }
    if (req.body?.dueDate !== undefined) {
      order.dueDate = req.body.dueDate ? String(req.body.dueDate).slice(0, 10) : undefined;
    }
    if (req.body?.visitDate !== undefined) {
      order.visitDate = req.body.visitDate ? String(req.body.visitDate).slice(0, 10) : undefined;
    }
    if (req.body?.telegramUsername !== undefined) {
      order.telegramUsername = req.body.telegramUsername ? normalizeHandle(String(req.body.telegramUsername)) : undefined;
    }

    if (req.body?.convertToSale && order.type === 'inquiry') {
      const amount = Math.max(0, Math.round(Number(req.body?.amount ?? order.amount) || 0));
      if (amount <= 0) {
        res.status(400).json({ error: 'Sotuvga o‘tkazish uchun summani kiriting' });
        return;
      }
      const paidAmount =
        req.body?.paidAmount !== undefined
          ? Math.max(0, Math.min(amount, Math.round(Number(req.body.paidAmount) || 0)))
          : amount;
      const debtAmount = Math.max(0, amount - paidAmount);
      order.type = 'sale';
      order.amount = amount;
      order.paidAmount = paidAmount;
      order.debtAmount = debtAmount;
      if (debtAmount > 0 && req.body?.dueDate) {
        order.dueDate = String(req.body.dueDate).slice(0, 10);
      }
      order.status = debtAmount > 0 ? 'processing' : 'completed';
      const now = new Date().toISOString();
      const saleId = newId('sale');
      store.sales.unshift({
        id: saleId,
        customerId: order.customerId || store.customers[0]?.id || 'cust_1',
        sellerId: actor.id,
        items: [
          {
            productId: 'web_order_item',
            productName: order.productOrService,
            qty: 1,
            unitPrice: amount,
            discountPercent: 0,
            lineTotal: amount,
          },
        ],
        subtotal: amount,
        discountAmount: 0,
        totalAmount: amount,
        paidAmount,
        dueDate: debtAmount > 0 ? order.dueDate : undefined,
        paymentMethod: 'card',
        createdAt: now,
      });
      order.linkedSaleId = saleId;
    }

    order.updatedAt = new Date().toISOString();
    appendAudit(
      store,
      actor,
      'UPDATE_WEBSITE_ORDER',
      'website_orders',
      `Web buyurtma yangilandi: ${order.customerName} (${order.status})`,
      order.id,
    );
    saveStore(store);
    res.json({ order });
  });

  app.post('/api/crm/website-orders/:id/payments', requireStaff(), (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (!hasRolePermission(actor.role, 'manage_website') && !hasRolePermission(actor.role, 'manage_finance')) {
      res.status(403).json({ error: 'Web-sayt qarzini qabul qilish ruxsati yo‘q' });
      return;
    }
    const store = loadStore();
    const order = store.websiteOrders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Web-sayt buyurtmasi topilmadi' });
      return;
    }
    const amount = Math.max(0, Math.round(Number(req.body?.amount) || 0));
    const method = (req.body?.method || 'card') as 'cash' | 'card' | 'transfer';
    if (amount <= 0 || !['cash', 'card', 'transfer'].includes(method)) {
      res.status(400).json({ error: 'To‘lov summasi va usulini to‘g‘ri kiriting' });
      return;
    }

    const currentPaid =
      order.paidAmount !== undefined
        ? Math.min(order.amount, Math.max(0, order.paidAmount))
        : order.paymentMethod === 'nasiya'
          ? 0
          : order.amount;
    const remaining = Math.max(0, order.amount - currentPaid);
    const applied = Math.min(amount, remaining || amount);
    const now = new Date().toISOString();

    order.paidAmount = currentPaid + applied;
    order.debtAmount = Math.max(0, order.amount - order.paidAmount);
    order.payments = order.payments || [];
    order.payments.push({
      id: newId('pay'),
      amount: applied,
      method,
      paidAt: now,
      note: req.body?.note ? String(req.body.note).slice(0, 200) : 'Saytdagi qarz to‘lovi',
    });
    if (order.debtAmount === 0) {
      order.status = 'completed';
    }
    order.updatedAt = now;

    // Sync linked StoreSale if present
    if (order.linkedSaleId) {
      const linkedSale = store.sales.find((s) => s.id === order.linkedSaleId);
      if (linkedSale) {
        linkedSale.paidAmount = Math.min(linkedSale.totalAmount, (linkedSale.paidAmount || 0) + applied);
      }
    }

    pushNotification(
      store,
      'payment_received',
      'Sayt qarzi to‘lovi qabul qilindi',
      `${order.customerName}: ${applied.toLocaleString('ru-RU')} so‘m (${method}).`,
      'store',
    );
    appendAudit(
      store,
      actor,
      'ADD_WEBSITE_PAYMENT',
      'website_orders',
      `Saytdagi qarz to‘landi: ${order.customerName} — ${applied} so‘m`,
      order.id,
    );
    saveStore(store);
    res.json({ order });
  });

  app.delete('/api/crm/website-orders/:id', requireStaff('manage_website'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const order = store.websiteOrders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Web-sayt buyurtmasi topilmadi' });
      return;
    }
    store.websiteOrders = store.websiteOrders.filter((o) => o.id !== req.params.id);
    appendAudit(store, actor, 'DELETE_WEBSITE_ORDER', 'website_orders', `Web yozuv o‘chirildi: ${order.customerName}`, order.id);
    saveStore(store);
    res.json({ ok: true });
  });

  // --- STAFF MANAGEMENT & SUPER ADMIN CREDENTIAL ISSUANCE ---
  app.post('/api/crm/staff', requireStaff('manage_staff_credentials'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const email = String(req.body?.email || '').trim().toLowerCase();
    const fullName = String(req.body?.fullName || '').trim();
    const password = String(req.body?.password || '');
    const role = (req.body?.role || 'operator') as UserRole;
    const assignedModule = req.body?.assignedModule || 'all';
    if (role === 'super_admin') {
      res.status(403).json({ error: 'Yangi Super Admin yaratish taqiqlangan' });
      return;
    }

    const check = validateStaffCredentialsInput(String(req.body?.username || ''), password, true);
    if (!check.valid || fullName.length < 2) {
      res.status(400).json({ error: check.error || 'Xodim ism-familiyasini to‘liq kiriting' });
      return;
    }
    const username = check.username;
    if (store.staff.some((s) => s.username.toLowerCase() === username || (email && s.email.toLowerCase() === email))) {
      res.status(409).json({ error: 'Bunday login yoki email bilan xodim mavjud' });
      return;
    }

    const staff: StaffUser = {
      id: newId('st'),
      username,
      email: email || `${username}@feya.uz`,
      fullName: fullName.slice(0, 120),
      role,
      assignedModule,
      specialty: req.body?.specialty ? String(req.body.specialty).slice(0, 160) : undefined,
      workSchedule: req.body?.workSchedule ? String(req.body.workSchedule).slice(0, 120) : undefined,
      baseSalary: req.body?.baseSalary !== undefined ? Math.max(0, Math.round(Number(req.body.baseSalary) || 0)) : undefined,
      commissionRatePercent:
        req.body?.commissionRatePercent !== undefined
          ? Math.max(0, Math.min(100, Number(req.body.commissionRatePercent) || 0))
          : undefined,
      active: true,
      hasPassword: true,
      createdAt: new Date().toISOString(),
    };
    const { salt, hash } = hashPassword(password);
    store.staff.push(staff);
    store.credentials.push({ staffId: staff.id, salt, passwordHash: hash });
    appendAudit(
      store,
      actor,
      'CREATE_STAFF',
      'staff',
      `Xodim yaratildi va login/parol berildi: ${staff.fullName} (@${staff.username})`,
      staff.id,
    );
    saveStore(store);
    res.status(201).json({ staff });
  });

  app.patch('/api/crm/staff/:id', requireStaff('manage_staff'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    const staff = store.staff.find((s) => s.id === req.params.id);
    if (!staff) {
      res.status(404).json({ error: 'Xodim topilmadi' });
      return;
    }

    const wantsCredentialChange =
      req.body?.username !== undefined ||
      req.body?.newPassword !== undefined ||
      req.body?.role !== undefined;

    if (wantsCredentialChange && !hasRolePermission(actor.role, 'manage_staff_credentials')) {
      res.status(403).json({
        error: 'Login, parol va rol berish faqat Super Admin tomonidan amalga oshiriladi',
      });
      return;
    }

    if (req.body?.username !== undefined) {
      const check = validateStaffCredentialsInput(
        String(req.body.username),
        req.body?.newPassword ? String(req.body.newPassword) : undefined,
        false,
      );
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (store.staff.some((s) => s.id !== staff.id && s.username.toLowerCase() === check.username)) {
        res.status(409).json({ error: 'Bu login boshqa xodimga biriktirilgan' });
        return;
      }
      staff.username = check.username;
    }

    if (req.body?.fullName) staff.fullName = String(req.body.fullName).trim().slice(0, 120);
    if (req.body?.email !== undefined) {
      const nextEmail = String(req.body.email || '').trim().toLowerCase();
      if (nextEmail) staff.email = nextEmail.slice(0, 120);
    }
    if (req.body?.role && staff.id !== 'st_super') {
      if (req.body.role === 'super_admin') {
        res.status(403).json({ error: 'Super Admin rolini boshqa xodimga berib bo‘lmaydi' });
        return;
      }
      staff.role = req.body.role;
    }
    if (req.body?.assignedModule) staff.assignedModule = req.body.assignedModule;
    if (req.body?.specialty !== undefined) staff.specialty = String(req.body.specialty || '').slice(0, 160) || undefined;
    if (req.body?.workSchedule !== undefined) staff.workSchedule = String(req.body.workSchedule || '').slice(0, 120) || undefined;
    if (req.body?.baseSalary !== undefined) {
      staff.baseSalary = Math.max(0, Math.round(Number(req.body.baseSalary) || 0));
    }
    if (req.body?.commissionRatePercent !== undefined) {
      staff.commissionRatePercent = Math.max(0, Math.min(100, Number(req.body.commissionRatePercent) || 0));
    }
    if (req.body?.active !== undefined && staff.id !== 'st_super') staff.active = Boolean(req.body.active);
    if (req.body?.newPassword !== undefined && String(req.body.newPassword).length > 0) {
      if (String(req.body.newPassword).length < 6) {
        res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak' });
        return;
      }
      const { salt, hash } = hashPassword(String(req.body.newPassword));
      store.credentials = store.credentials.filter((c) => c.staffId !== staff.id);
      store.credentials.push({ staffId: staff.id, salt, passwordHash: hash });
    }

    const actionSummary = wantsCredentialChange
      ? `Super Admin login/parolni yangiladi: ${staff.fullName} (@${staff.username})`
      : `Xodim yangilandi: ${staff.fullName}`;
    appendAudit(store, actor, 'UPDATE_STAFF', 'staff', actionSummary, staff.id);
    saveStore(store);
    res.json({
      staff: {
        ...staff,
        hasPassword: store.credentials.some((c) => c.staffId === staff.id),
      },
    });
  });

  // --- NOTIFICATIONS, SETTINGS, BACKUP/RESTORE ---
  app.post('/api/crm/notifications/read-all', requireStaff(), (_req: AuthedRequest, res) => {
    const store = loadStore();
    for (const n of store.notifications) n.read = true;
    saveStore(store);
    res.json({ ok: true });
  });

  app.patch('/api/crm/settings', requireStaff('manage_settings'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    if (req.body?.companyName) store.settings.companyName = String(req.body.companyName).slice(0, 100);
    if (req.body?.currency === 'UZS' || req.body?.currency === 'USD') store.settings.currency = req.body.currency;
    if (req.body?.inventoryTrackingEnabled !== undefined) {
      store.settings.inventoryTrackingEnabled = Boolean(req.body.inventoryTrackingEnabled);
    }
    if (req.body?.lowStockDefaultThreshold !== undefined) {
      store.settings.lowStockDefaultThreshold = Math.max(0, Number(req.body.lowStockDefaultThreshold) || 0);
    }
    if (req.body?.autoRecordCalls !== undefined) {
      store.settings.autoRecordCalls = Boolean(req.body.autoRecordCalls);
    }
    appendAudit(store, actor, 'UPDATE_SETTINGS', 'settings', 'Tizim sozlamalari yangilandi');
    saveStore(store);
    res.json({ settings: sanitizeSettingsForClient(store.settings) });
  });

  app.get('/api/crm/backups', requireStaff('manage_settings'), (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Zaxira ro‘yxati faqat Super Admin uchun' });
      return;
    }
    res.json({ recentBackups: listLocalBackups() });
  });

  app.post('/api/crm/backup-local', requireStaff('manage_settings'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    if (actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Server zaxirasi faqat Super Admin uchun' });
      return;
    }
    const label = String(req.body?.label || 'pre-firestore').trim() || 'pre-firestore';
    const backupInfo = createLocalBackupSnapshot(label);
    appendAudit(
      store,
      actor,
      'LOCAL_BACKUP_SNAPSHOT',
      'system',
      `Zaxira nusxa yaratildi: ${backupInfo.filename}`,
    );
    saveStore(store);
    res.json({ backupInfo, recentBackups: listLocalBackups() });
  });

  app.post('/api/crm/hydrate-from-firestore', requireStaff('manage_settings'), (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Firestore’dan tiklash faqat Super Admin uchun' });
      return;
    }
    const snapshot = req.body?.snapshot;
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ error: 'Firestore ma’lumotlari yuborilmadi' });
      return;
    }
    const updated = hydrateStoreFromFirestoreSnapshot(snapshot);
    appendAudit(
      updated,
      actor,
      'HYDRATE_FROM_FIRESTORE',
      'system',
      `Firestore bazasidan xavfsiz sinxronlandi (${updated.customers.length} mijoz, ${updated.sales.length} savdo)`,
    );
    saveStore(updated);
    res.json({
      restoredAt: new Date().toISOString(),
      counts: {
        customers: updated.customers.length,
        appointments: updated.appointments.length,
        tickets: updated.tickets.length,
        sales: updated.sales.length,
        websiteOrders: updated.websiteOrders.length,
        leads: updated.leads.length,
      },
    });
  });

  app.get('/api/crm/backup', requireStaff('manage_settings'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    if (actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Zaxira nusxa faqat Super Admin uchun' });
      return;
    }
    const { credentials: _c, ...exportable } = store;
    appendAudit(store, actor, 'EXPORT_BACKUP', 'system', 'Ma’lumotlar bazasi zaxira nusxasi yuklab olindi');
    saveStore(store);
    res.json({ backup: exportable, exportedAt: new Date().toISOString() });
  });

  app.post('/api/crm/restore', requireStaff('manage_settings'), (req: AuthedRequest, res) => {
    const store = loadStore();
    const actor = req.staffUser!;
    if (actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Tiklash faqat Super Admin uchun' });
      return;
    }
    const backup = req.body?.backup;
    if (!backup || !Array.isArray(backup.customers) || !Array.isArray(backup.products)) {
      res.status(400).json({ error: 'Zaxira fayli formati noto‘g‘ri' });
      return;
    }
    const next: PersistedStore = {
      ...store,
      customers: backup.customers,
      clinicServices: backup.clinicServices || store.clinicServices,
      appointments: backup.appointments || store.appointments,
      tickets: backup.tickets || store.tickets,
      categories: backup.categories || store.categories,
      products: backup.products,
      stockMovements: backup.stockMovements || store.stockMovements,
      sales: backup.sales || store.sales,
      expenses: backup.expenses || store.expenses,
      tasks: backup.tasks || store.tasks,
      leads: backup.leads || store.leads,
      tourQuotes: backup.tourQuotes || store.tourQuotes || [],
      websiteOrders: backup.websiteOrders || store.websiteOrders,
      reminders: backup.reminders || store.reminders,
      shiftClosings: backup.shiftClosings || store.shiftClosings,
      settings: backup.settings || store.settings,
    };
    appendAudit(next, actor, 'RESTORE_BACKUP', 'system', 'Ma’lumotlar bazasi zaxira nusxadan tiklandi');
    saveStore(next);
    res.json({ ok: true });
  });

  // --- SMARTCRM AUTO-REMINDERS (3-DAY ADVANCE + DAILY OVERDUE DEBT + CLINIC REVISIT -> TELEGRAM) ---
  app.post('/api/smartcrm/reminders/sync', requireStaff(), (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (!hasRolePermission(actor.role, 'manage_comms') && !hasRolePermission(actor.role, 'manage_finance') && !hasRolePermission(actor.role, 'manage_clinic')) {
      res.status(403).json({ error: 'Eslatmalarni boshqarish ruxsati yo‘q' });
      return;
    }
    const store = loadStore();
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const existingReminders: AutoReminder[] = store.reminders || [];
    const created = generateAutoReminders(
      {
        customers: store.customers,
        appointments: store.appointments,
        clinicServices: store.clinicServices,
        sales: store.sales,
        websiteOrders: store.websiteOrders,
        existingReminders,
      },
      todayStr,
      nowIso,
      newId,
    );
    store.reminders = [...created, ...existingReminders];
    if (created.length > 0) {
      appendAudit(
        store,
        actor,
        'SYNC_REMINDERS',
        'reminders',
        `${created.length} ta yangi avto-eslatma yaratildi (3 kun oldingi, qayta kelish va muddati o‘tgan qarzlar)`,
      );
      saveStore(store);
    }
    res.json({ createdCount: created.length, reminders: store.reminders });
  });

  app.post('/api/smartcrm/reminders/:id/send', requireStaff(), async (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (!hasRolePermission(actor.role, 'manage_comms') && !hasRolePermission(actor.role, 'manage_finance') && !hasRolePermission(actor.role, 'manage_clinic')) {
      res.status(403).json({ error: 'Eslatma yuborish ruxsati yo‘q' });
      return;
    }
    const store = loadStore();
    const reminder = (store.reminders || []).find((r) => r.id === req.params.id);
    if (!reminder) {
      res.status(404).json({ error: 'Eslatma topilmadi' });
      return;
    }

    let deliveredViaTelegram = false;
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || store.settings.channels?.telegramBotToken?.trim();
    if (reminder.channel === 'Telegram') {
      const tgThread = store.communications.find(
        (t) =>
          t.channel === 'telegram' &&
          (t.customerId === reminder.customerId ||
            (reminder.telegramUsername && t.externalContact.toLowerCase() === reminder.telegramUsername.toLowerCase())),
      );
      if (botToken && tgThread && /^-?\d+$/.test(tgThread.externalContact)) {
        try {
          const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: tgThread.externalContact, text: reminder.message }),
          });
          deliveredViaTelegram = tgResp.ok;
        } catch {
          deliveredViaTelegram = false;
        }
      }
      // Always log outgoing Telegram reminder into communication history
      const now = new Date().toISOString();
      const targetHandle = reminder.telegramUsername || reminder.phone || reminder.customerName;
      if (tgThread) {
        tgThread.messages.push({ id: newId('msg'), sender: 'staff', text: reminder.message, timestamp: now });
        tgThread.updatedAt = now;
      } else {
        store.communications.unshift({
          id: newId('thr'),
          channel: 'telegram',
          externalContact: targetHandle,
          customerId: reminder.customerId,
          assignedStaffId: actor.id,
          status: 'open',
          messages: [{ id: newId('msg'), sender: 'staff', text: reminder.message, timestamp: now }],
          updatedAt: now,
        });
      }
    }

    reminder.status = 'sent';
    reminder.sentAt = new Date().toISOString();
    appendAudit(
      store,
      actor,
      'SEND_REMINDER',
      'reminders',
      `${reminder.channel} eslatma yuborildi (${reminder.telegramUsername || reminder.phone}): ${reminder.customerName}`,
      reminder.id,
    );
    saveStore(store);
    res.json({ reminder, deliveredViaTelegram });
  });

  app.post('/api/smartcrm/reminders/send-direct', requireStaff(), async (req: AuthedRequest, res) => {
    const actor = req.staffUser!;
    if (!hasRolePermission(actor.role, 'manage_comms') && !hasRolePermission(actor.role, 'manage_finance') && !hasRolePermission(actor.role, 'manage_clinic')) {
      res.status(403).json({ error: 'Eslatma yuborish ruxsati yo‘q' });
      return;
    }
    const store = loadStore();
    const customerName = String(req.body?.customerName || '').trim();
    const message = String(req.body?.message || '').trim();
    if (!customerName || !message) {
      res.status(400).json({ error: 'Mijoz ismi va xabar matnini kiriting' });
      return;
    }
    const customerId = req.body?.customerId ? String(req.body.customerId) : newId('cust_ext');
    const phone = req.body?.phone ? normalizePhone(String(req.body.phone)) : '';
    const telegramUsername = req.body?.telegramUsername ? normalizeHandle(String(req.body.telegramUsername)) : undefined;
    const triggerType = (req.body?.triggerType || 'debt_due') as AutoReminder['triggerType'];
    const dueDate = String(req.body?.dueDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const now = new Date().toISOString();

    const tgThread = store.communications.find(
      (t) =>
        t.channel === 'telegram' &&
        (t.customerId === customerId ||
          (telegramUsername && t.externalContact.toLowerCase() === telegramUsername.toLowerCase())),
    );
    let deliveredViaTelegram = false;
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || store.settings.channels?.telegramBotToken?.trim();
    if (botToken && tgThread && /^-?\d+$/.test(tgThread.externalContact)) {
      try {
        const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: tgThread.externalContact, text: message }),
        });
        deliveredViaTelegram = tgResp.ok;
      } catch {
        deliveredViaTelegram = false;
      }
    }

    const targetHandle = telegramUsername || phone || customerName;
    if (tgThread) {
      tgThread.messages.push({ id: newId('msg'), sender: 'staff', text: message, timestamp: now });
      tgThread.updatedAt = now;
    } else {
      store.communications.unshift({
        id: newId('thr'),
        channel: 'telegram',
        externalContact: targetHandle,
        customerId,
        assignedStaffId: actor.id,
        status: 'open',
        messages: [{ id: newId('msg'), sender: 'staff', text: message, timestamp: now }],
        updatedAt: now,
      });
    }

    const reminder: AutoReminder = {
      id: newId('rem'),
      sourceKey: `direct:${customerId}:${dueDate}:${Date.now()}`,
      customerId,
      customerName,
      phone,
      telegramUsername,
      channel: 'Telegram',
      triggerType,
      dueDate,
      message,
      status: 'sent',
      sentAt: now,
      createdAt: now,
    };
    store.reminders = [reminder, ...(store.reminders || [])];
    appendAudit(
      store,
      actor,
      'SEND_DIRECT_TELEGRAM_REMINDER',
      'reminders',
      `Telegram eslatma yuborildi (${targetHandle}): ${customerName}`,
      reminder.id,
    );
    saveStore(store);
    res.json({ reminder, deliveredViaTelegram });
  });

  // --- SMARTCRM AI MASLAHATCHI (24/7 BILINGUAL UZ/RU CONSULTANT + AUTO LEAD CAPTURE) ---
  const publicPortalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Juda ko‘p so‘rov yuborildi. Birozdan so‘ng qayta urinib ko‘ring.' },
  });

  app.post('/api/smartcrm/ai-chat', publicPortalLimiter, async (req, res) => {
    const startedAt = Date.now();
    const message = String(req.body?.message || '').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    if (!message || message.length > 1500) {
      res.status(400).json({ error: 'Murojaat matnini kiriting (1-1500 belgi)' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Sun’iy Intellekt (Gemini API) kaliti server muhitida sozlanmagan. Loyihaning Settings > Secrets bo‘limida GEMINI_API_KEY ni tekshiring.',
      });
      return;
    }

    const store = loadStore();
    const detectedInputLang = detectMessageLanguage(message);
    const servicesCatalog = store.clinicServices
      .filter((s) => s.active)
      .map((s) => `- ${s.name}: ${s.price.toLocaleString('ru-RU')} so‘m (${s.durationMinutes} daq) — ${s.description}`)
      .join('\n');
    const productsCatalog = store.products
      .filter((p) => p.active && p.stockQty > 0)
      .slice(0, 30)
      .map((p) => {
        const discText = p.discountPercent > 0 ? `, chegirma ${p.discountPercent}%` : '';
        return `- ${p.name} (${p.brand}, ${p.salePrice.toLocaleString('ru-RU')} so‘m${discText}, qoldiq: ${p.stockQty})`;
      })
      .join('\n');
    const ch = store.settings.channels;
    const cashbackPct = store.settings.loyaltyCashbackPercent ?? 3;
    const tourOperatorsSummary = `${TOUR_OPERATORS.length} ta turoperator (Turkiya, Dubay/BAA, Misr, Tailand, Vyetnam, Maldiv, Gruziya, Umra turlari va Toshkent/Samarqand/Farg‘onadan avia chiptalar)`;

    const systemInstruction = [
      'Siz "Feya Business CRM .uz" (Feya Beauty & Derma klinikasi, kosmetika do‘koni va turizm/avia agentligi) ning tezkor, aniq va samimiy 24/7 AI maslahatchisisiz.',
      'TIL QOIDASI: Mijoz o‘zbek tilida yozsa faqat aniq va ravon o‘zbek lotin alifbosida javob bering. Rus tilida yozsa faqat rus tilida javob bering.',
      'TEZLIK VA ANIQLIK QOIDASI: Javobingiz qisqa, lo‘nda va amaliy bo‘lsin (2-4 ta aniq jumla yoki qisqa bandlar, taxminan 100 so‘zgacha). Faqat quyidagi real katalog va narxlarga tayaning, o‘ylab topilgan narx yozmang.',
      'VAZIFALAR:',
      '1) Teri muammosi/kosmetika/muolaja haqida so‘ralsa — agar katalogda yozuv bo‘lsa eng mos 1-2 ta muolaja va mahsulotni narxi bilan tavsiya qiling; agar katalog bo‘sh bo‘lsa umumiy professional kosmetologik maslahat bering va aniq narx/yozilish uchun administratorga yo‘naltiring.',
      `2) Sayohat, tur-paket yoki avia chipta so‘ralsa — ${tourOperatorsSummary} borligini aytib, jo‘nash sanasi va yo‘nalishini aniqlashtiring (module="travel").`,
      `3) To‘lov va imtiyozlar: Naqd/karta/o‘tkazma, bo‘lib to‘lash (nasiya) va har xariddan ${cashbackPct}% keshbek mavjud. Aloqa: Telegram ${ch?.telegramUsername || '@feya_travel_1'}, Kanal: ${ch?.telegramChannelUrl || 'https://t.me/feya_travell'}, Klinika guruhi: ${ch?.clinicTelegramUrl || 'https://t.me/+YH9pYqM3O0lmOTEy'}, Instagram (Klinika): ${ch?.instagramUsername || '@feyabeauty.dermauz'}, Instagram (Turizm): ${ch?.travelInstagramUsername || '@feya.travel.uz'}, Tel: ${ch?.phoneNumber || '+998934273734'} / ${ch?.travelPhoneNumber || '+998995687886'}. Ish vaqti: 08:00 - 20:00.`,
      '4) Mijozni qabulga/konsultatsiyaga taklif qiling va ismi + telefon raqami (+998...) ni so‘rang. Agar suhbatda ismi va telefoni berilgan bo‘lsa, ularni JSON maydonlariga aniq ajrating; bo‘lmasa bo‘sh "" qoldiring.',
      `KLINIKA MUOLAJALARI:\n${servicesCatalog || 'Katalog hozircha kiritilmagan — umumiy dermatologik konsultatsiya tavsiya qiling, narx o‘ylab topmang.'}`,
      `KOSMETIKA DO‘KONI:\n${productsCatalog || 'Katalog hozircha kiritilmagan — teri turiga mos umumiy parvarish tavsiya qiling, narx o‘ylab topmang.'}`,
      `TURIZM VA AVIA:\n${tourOperatorsSummary}`,
    ].join('\n\n');

    const conversationText = history
      .map((h: { role?: string; text?: string }) => `${h.role === 'assistant' ? 'AI' : 'Mijoz'}: ${String(h.text || '').slice(0, 450)}`)
      .concat([`Mijoz: ${message}`])
      .join('\n');

    try {
      const ai = createGeminiClient(apiKey);

      const response = await generateContentWithRetry(ai, {
        model: 'gemini-3.5-flash-lite',
        contents: conversationText,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Concise, accurate, helpful reply in Uzbek Latin or Russian matching the user language.',
              },
              detectedLang: {
                type: Type.STRING,
                description: 'Either "uz" or "ru".',
              },
              customerName: {
                type: Type.STRING,
                description: 'Client full name if provided in conversation, else empty string.',
              },
              phone: {
                type: Type.STRING,
                description: 'Client phone number (+998...) if provided in conversation, else empty string.',
              },
              interestedItem: {
                type: Type.STRING,
                description: 'Recommended or requested treatment, cosmetic product, or tour destination, else empty string.',
              },
              module: {
                type: Type.STRING,
                description: 'Either "clinic", "store", or "travel".',
              },
            },
            required: ['reply', 'detectedLang', 'customerName', 'phone', 'interestedItem', 'module'],
          },
        },
      });

      const parsed = parseAiChatPayload(response.text ?? '', detectedInputLang);
      const replyText = parsed?.reply || '';
      if (!parsed || !replyText) {
        res.status(502).json({ error: 'AI javob qaytara olmadi. Qayta urinib ko‘ring.' });
        return;
      }

      const detectedLang = parsed.detectedLang;
      const extractedName = parsed.customerName;
      const extractedPhoneRaw = parsed.phone;
      const extractedPhone = extractedPhoneRaw ? normalizePhone(extractedPhoneRaw) : '';
      const interestedItem = parsed.interestedItem.slice(0, 140) || undefined;
      const leadModule = parsed.module;

      let savedLead: CrmLead | undefined;
      if (extractedName.length >= 2 && isValidNormalizedPhone(extractedPhone)) {
        const existingLead = store.leads.find(
          (l) => normalizePhone(l.phone) === extractedPhone && l.stage === 'new',
        );
        const now = new Date().toISOString();
        if (existingLead) {
          existingLead.fullName = extractedName.slice(0, 120);
          if (interestedItem) existingLead.interestedItem = interestedItem;
          existingLead.module = leadModule;
          existingLead.updatedAt = now;
          savedLead = existingLead;
        } else {
          const matchedSrv = store.clinicServices.find(
            (s) => interestedItem && s.name.toLowerCase().includes(interestedItem.toLowerCase()),
          );
          const matchedProd = store.products.find(
            (p) => interestedItem && p.name.toLowerCase().includes(interestedItem.toLowerCase()),
          );
          const defaultStaff =
            store.staff.find((s) => s.role === 'operator' && s.active) ||
            store.staff.find((s) => s.active) ||
            store.staff[0];
          savedLead = {
            id: newId('lead'),
            fullName: extractedName.slice(0, 120),
            phone: extractedPhone,
            source: 'AI Maslahatchi',
            module: leadModule,
            stage: 'new',
            expectedValue:
              matchedSrv?.price ||
              matchedProd?.salePrice ||
              (leadModule === 'travel' ? 6500000 : 350000),
            assignedStaffId: defaultStaff.id,
            interestedItem,
            notes: `24/7 AI Maslahatchi (${detectedLang.toUpperCase()}) orqali yig‘ildi`,
            createdAt: now,
            updatedAt: now,
          };
          store.leads.unshift(savedLead);
          pushNotification(
            store,
            'new_inquiry',
            'AI Maslahatchidan yangi lid',
            `${savedLead.fullName} (${savedLead.phone}) — ${interestedItem || 'Konsultatsiya'}`,
            leadModule,
          );
        }
        saveStore(store);
      }

      res.json({
        reply: replyText,
        detectedLang,
        leadSaved: Boolean(savedLead),
        lead: savedLead,
        responseMs: Date.now() - startedAt,
      });
    } catch (err) {
      console.error('Gemini AI Maslahatchi error:', err);
      const mapped = getGeminiHttpError(err);
      res.status(mapped.httpStatus).json({ error: mapped.message });
    }
  });

  // --- SMARTCRM PUBLIC CLIENT PORTAL (PHONE-ONLY LOOKUP, PII ISOLATED) ---
  app.post('/api/portal/lookup', publicPortalLimiter, (req, res) => {
    const rawPhone = String(req.body?.phone || '').trim();
    if (!isValidNormalizedPhone(rawPhone)) {
      res.status(400).json({ error: 'Telefon raqamingizni to‘g‘ri formatda kiriting (masalan: +998901234567)' });
      return;
    }
    const phone = normalizePhone(rawPhone);
    const store = loadStore();
    const customer = store.customers.find((c) => normalizePhone(c.phone) === phone);
    if (!customer) {
      res.status(404).json({
        error: 'Ushbu telefon raqami bo‘yicha mijoz profili topilmadi. Raqamni tekshiring yoki administratorga murojaat qiling.',
      });
      return;
    }

    const portal = buildClientPortalSummary(
      customer,
      store.appointments,
      store.clinicServices,
      store.staff,
      store.sales,
      store.websiteOrders,
    );
    res.json({ portal });
  });

  // --- PUBLIC TOUR QUOTE DETAIL LINK (/?tour=<id>) ---
  app.get('/api/public/tours/:id', publicPortalLimiter, (req, res) => {
    const store = loadStore();
    const quote = (store.tourQuotes || []).find((q) => q.id === req.params.id);
    if (!quote) {
      res.status(404).json({ error: 'Tur-paket havolasi topilmadi yoki muddati tugagan' });
      return;
    }
    const { netPriceUsd: _net, markupUsd: _markup, customerPhone: _phone, ...publicQuote } = quote;
    res.json({ tour: publicQuote });
  });

  // --- SEO ROBOTS & SITEMAP ---
  const seoBaseUrl = (process.env.APP_URL || 'https://feyabusinesscrm.uz').replace(/\/+$/, '');
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /uploads/\n\nSitemap: ${seoBaseUrl}/sitemap.xml\n`,
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${seoBaseUrl}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>\n  <url>\n    <loc>${seoBaseUrl}/?portal=client</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n</urlset>\n`,
    );
  });

  // --- JSON 404 & ERROR HANDLERS FOR /api ---
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API yo‘li topilmadi' });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('Express error:', err);
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (req.path.startsWith('/api') || req.headers.accept?.includes('application/json')) {
      res.status(status).json({
        error:
          status === 413
            ? 'Yuklangan ma’lumot hajmi juda katta'
            : status === 400
              ? 'Yuborilgan ma’lumot formati noto‘g‘ri'
              : 'Serverda ichki xatolik yuz berdi',
      });
      return;
    }
    res.status(status).send('Server xatoligi');
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FEYA BUSINESS CRM server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_SERVERLESS_RUNTIME) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

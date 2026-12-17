import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Bot,
  CalendarCheck,
  ClipboardList,
  Compass,
  Globe,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  PhoneCall,
  Plane,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAutoCallRecorder, type CallTarget } from './hooks/useAutoCallRecorder.ts';
import { hasRolePermission, readApiJson } from './lib/crmRules.ts';
import { auth, logOutFirebase, testFirestoreConnection } from './lib/firebase.ts';
import { syncDiffToFirestore } from './lib/firestoreCrm.ts';
import { COMPANY_MOTTO_SIGNATURE, COMPANY_MOTTO_TEXT, ROLE_LABELS, UI_TEXT, type Lang } from './lib/i18n.ts';
import type { CrmDatabaseState, CrmLead, IntegrationStatus, Permission, StaffUser } from './types/crm.ts';
import { ActiveCallBar } from './components/ActiveCallBar.tsx';
import { AiConsultantView } from './components/AiConsultantView.tsx';
import { AviaKassaView } from './components/AviaKassaView.tsx';
import { BeautyClinicView } from './components/BeautyClinicView.tsx';
import { ClientPortalView } from './components/ClientPortalView.tsx';
import { CommsCenterView } from './components/CommsCenterView.tsx';
import { CosmeticsStoreView } from './components/CosmeticsStoreView.tsx';
import { CrmGuideModal } from './components/CrmGuideModal.tsx';
import { FinanceView } from './components/FinanceView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAWidgets.tsx';
import { DashboardSkeleton } from './components/SkeletonLoader.tsx';
import { StaffAuditView } from './components/StaffAuditView.tsx';
import { SuperDashboard } from './components/SuperDashboard.tsx';
import { TasksPipelineView } from './components/TasksPipelineView.tsx';
import { TodayClientsDebtsView } from './components/TodayClientsDebtsView.tsx';
import { ToastContainer, type ToastItem } from './components/Toast.tsx';
import { TourPublicPage } from './components/TourPublicPage.tsx';
import { TourSearchView } from './components/TourSearchView.tsx';
import { UnifiedCustomersView } from './components/UnifiedCustomersView.tsx';
import { VoiceRecorderModal } from './components/VoiceRecorderModal.tsx';
import { VoiceRecordingsView } from './components/VoiceRecordingsView.tsx';
import { WebsiteOrdersView } from './components/WebsiteOrdersView.tsx';

interface NavItem {
  id: string;
  labelKey: keyof typeof UI_TEXT.uz.nav;
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard, permission: 'view_super_dashboard' },
  { id: 'today_ops', labelKey: 'today_ops', icon: CalendarCheck, permission: 'view_today_ops' },
  { id: 'ai', labelKey: 'ai', icon: Bot, permission: 'view_tasks' },
  { id: 'tasks', labelKey: 'tasks', icon: ClipboardList, permission: 'view_tasks' },
  { id: 'tours', labelKey: 'tours', icon: Compass, permission: 'view_tasks' },
  { id: 'clinic', labelKey: 'clinic', icon: Sparkles, permission: 'view_clinic' },
  { id: 'store', labelKey: 'store', icon: ShoppingBag, permission: 'view_store' },
  { id: 'customers', labelKey: 'customers', icon: Users, permission: 'view_customers' },
  { id: 'finance', labelKey: 'finance', icon: Landmark, permission: 'view_finance' },
  { id: 'comms', labelKey: 'comms', icon: MessageSquare, permission: 'view_comms' },
  { id: 'website', labelKey: 'website', icon: Globe, permission: 'view_website' },
  { id: 'voice', labelKey: 'voice', icon: Mic, permission: 'view_voice_recordings' },
  { id: 'travel', labelKey: 'travel', icon: Plane, permission: 'view_travel' },
  { id: 'staff', labelKey: 'staff', icon: ShieldCheck, permission: 'manage_staff' },
];

export default function App() {
  // Security: auth token stays in React memory only (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<StaffUser | null>(null);
  const [publicTourId, setPublicTourId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('tour');
  });
  const [selectedTourLead, setSelectedTourLead] = useState<CrmLead | null>(null);
  const [showClientPortal, setShowClientPortal] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('portal') === 'client';
  });
  const [crmData, setCrmData] = useState<CrmDatabaseState | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    telegram: { configured: false },
    instagram: { configured: false },
    telephony: { configured: false },
    website: {
      configured: true,
      siteUrl: 'https://feya-beautiy-derma-uz.shipnative.uz',
      adminUrl: 'https://admin-feya-beautiy-derma-uz.shipnative.uz/',
    },
    gds: { configured: true, mode: 'catalog', provider: 'smart_catalog', markupPercent: 8 },
  });
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickVoiceOpen, setQuickVoiceOpen] = useState(false);
  const [quickCallOpen, setQuickCallOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [qcCustomerId, setQcCustomerId] = useState('');
  const [qcName, setQcName] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [globalQuery, setGlobalQuery] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem('feya_lang');
    return saved === 'ru' ? 'ru' : 'uz';
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      localStorage.removeItem('feya_theme');
      return localStorage.getItem('feya_theme_v2') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('feya_theme_v2', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('feya_lang', lang);
  }, [lang]);

  const prevCrmDataRef = useRef<CrmDatabaseState | null>(null);
  const firebaseVerifiedRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      firebaseVerifiedRef.current = Boolean(fbUser?.emailVerified);
      if (fbUser?.emailVerified) {
        testFirestoreConnection().catch(() => {});
      }
    });
    return () => unsub();
  }, []);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const apiFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (typeof init.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const resp = await fetch(url, { ...init, headers });
      if (resp.status === 401) {
        setToken(null);
        setUser(null);
        setCrmData(null);
      }
      return resp;
    },
    [token],
  );

  const loadWorkspace = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const resp = await apiFetch('/api/crm/bootstrap');
      const parsed = await readApiJson<CrmDatabaseState & { user: StaffUser; integrations: IntegrationStatus }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Ma’lumotlarni yuklab bo‘lmadi');
        return;
      }
      const payload = parsed.data;
      setUser(payload.user);
      setIntegrations(payload.integrations);
      const nextState: CrmDatabaseState = {
        staff: payload.staff,
        customers: payload.customers,
        clinicServices: payload.clinicServices,
        appointments: payload.appointments,
        tickets: payload.tickets,
        categories: payload.categories,
        products: payload.products,
        stockMovements: payload.stockMovements,
        sales: payload.sales,
        expenses: payload.expenses,
        communications: payload.communications,
        voiceRecordings: payload.voiceRecordings || [],
        tasks: payload.tasks || [],
        leads: payload.leads || [],
        tourQuotes: payload.tourQuotes || [],
        websiteOrders: payload.websiteOrders || [],
        reminders: payload.reminders || [],
        shiftClosings: payload.shiftClosings || [],
        notifications: payload.notifications,
        auditLogs: payload.auditLogs,
        settings: payload.settings,
      };
      setCrmData(nextState);

      if (prevCrmDataRef.current && firebaseVerifiedRef.current) {
        void syncDiffToFirestore(prevCrmDataRef.current, nextState).catch(() => {});
      }
      prevCrmDataRef.current = nextState;

      const allowed = NAV_ITEMS.filter((n) =>
        hasRolePermission(payload.user.role, n.permission),
      );
      if (allowed.length > 0) {
        setActiveTab((prevTab) =>
          allowed.some((n) => n.id === prevTab) ? prevTab : allowed[0].id,
        );
      }
    } finally {
      setLoading(false);
    }
  }, [token, apiFetch, notify]);

  useEffect(() => {
    if (token) {
      loadWorkspace();
    }
  }, [token, loadWorkspace]);

  const handleAuthenticated = (newToken: string, loggedUser: StaffUser) => {
    setShowClientPortal(false);
    setToken(newToken);
    setUser(loggedUser);
  };

  const handleLogout = async () => {
    setToken(null);
    setUser(null);
    setCrmData(null);
    prevCrmDataRef.current = null;
    await logOutFirebase().catch(() => {});
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/api/crm/notifications/read-all', { method: 'POST' });
    await loadWorkspace();
  };

  const {
    session: callSession,
    callNote,
    setCallNote,
    startAutoCall,
    toggleMute,
    finishAndSaveCall,
    cancelCall,
  } = useAutoCallRecorder({
    autoRecordEnabled: crmData?.settings?.autoRecordCalls !== false,
    apiFetch,
    onSaved: loadWorkspace,
    notify,
  });

  const handleStartAutoCall = useCallback(
    (target: CallTarget) => {
      startAutoCall(target);
    },
    [startAutoCall],
  );

  const requestBrowserPush = async () => {
    if (!('Notification' in window)) {
      notify('error', 'Brauzeringiz push bildirishnomalarni qo‘llab-quvvatlamaydi');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('Feya Business CRM .uz', {
        body: 'Muhim hodisalar bo‘yicha bildirishnomalar yoqildi.',
        icon: '/pwa-192x192.png',
      });
      notify('success', 'Brauzer bildirishnomalari yoqildi');
    } else {
      notify('error', 'Bildirishnoma ruxsati berilmadi');
    }
  };

  const visibleNavItems = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => hasRolePermission(user.role, item.permission));
  }, [user]);

  const globalResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q || !crmData) return [];
    const results: { label: string; sub: string; tab: string }[] = [];
    for (const c of crmData.customers) {
      if (c.fullName.toLowerCase().includes(q) || c.phone.includes(q)) {
        results.push({ label: c.fullName, sub: `Mijoz · ${c.phone}`, tab: 'customers' });
      }
    }
    for (const p of crmData.products) {
      if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) {
        results.push({ label: p.name, sub: `Do‘kon · ${p.sku}`, tab: 'store' });
      }
    }
    for (const s of crmData.clinicServices) {
      if (s.name.toLowerCase().includes(q)) {
        results.push({ label: s.name, sub: 'Klinika muolajasi', tab: 'clinic' });
      }
    }
    for (const t of crmData.tickets) {
      if (
        t.destination.toLowerCase().includes(q) ||
        t.ticketNumber.toLowerCase().includes(q) ||
        t.flightNumber.toLowerCase().includes(q)
      ) {
        results.push({
          label: `${t.origin} → ${t.destination}`,
          sub: `Avia · ${t.ticketNumber || t.departureDate}`,
          tab: 'travel',
        });
      }
    }
    return results.slice(0, 8);
  }, [globalQuery, crmData]);

  if (publicTourId) {
    return (
      <>
        <TourPublicPage
          tourId={publicTourId}
          onBack={() => {
            setPublicTourId(null);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              url.searchParams.delete('tour');
              window.history.replaceState({}, '', url.toString());
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!token || !user) {
    if (showClientPortal) {
      return (
        <>
          <ClientPortalView onBack={() => setShowClientPortal(false)} />
          <OfflineIndicator />
        </>
      );
    }
    return (
      <>
        <LoginScreen
          onAuthenticated={handleAuthenticated}
          onOpenPortal={() => setShowClientPortal(true)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const t = UI_TEXT[lang];
  const unreadCount = crmData?.notifications.filter((n) => !n.read).length || 0;

  return (
    <div className="min-h-screen flex overflow-x-hidden bg-[#FFEBF3] dark:bg-[#180D13] text-[#2B1622] dark:text-rose-50">
      {/* Desktop Blush-Pink & White Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-pink-300/70 dark:border-pink-950/60 bg-gradient-to-b from-[#FFDCEB] via-[#FFE5F0] to-[#FFF0F6] dark:bg-none dark:bg-[#22131B] text-[#2B1622] dark:text-rose-50 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-pink-200/80 dark:border-pink-900/50 bg-white/75 dark:bg-[#22131B]">
          <div className="w-8 h-8 rounded-lg bg-[#C94A7C] flex items-center justify-center text-white font-display font-bold text-sm shadow-xs">
            F
          </div>
          <div className="min-w-0">
            <div className="text-sm font-display font-bold tracking-tight truncate text-[#2B1622] dark:text-rose-50">
              {t.brand}
            </div>
            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 truncate">{t.subtitle}</div>
          </div>
        </div>

        <nav aria-label="Asosiy navigatsiya" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition text-left whitespace-nowrap ${
                  active
                    ? 'bg-[#C94A7C] text-white shadow-xs'
                    : 'text-[#5A3446] dark:text-pink-100/80 hover:bg-white dark:hover:bg-pink-950/40 hover:text-[#9D174D] dark:hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#9D174D]/75 dark:text-pink-300/75'}`} />
                <span className="truncate">{t.nav[item.labelKey]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-pink-200/80 dark:border-pink-900/50 bg-white/60 dark:bg-[#22131B] space-y-3">
          <PWAInstallButton />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#2B1622] dark:text-rose-50 truncate">{user.fullName}</div>
              <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 truncate">
                {ROLE_LABELS[lang][user.role]}
              </div>
            </div>
            <button
              type="button"
              aria-label={t.common.logout}
              onClick={handleLogout}
              className="p-2 rounded-lg text-[#7D5A68] hover:bg-pink-100 dark:hover:bg-pink-950/50 hover:text-red-600 dark:hover:text-red-400 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-rose-950/25 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-gradient-to-b from-[#FFDCEB] via-[#FFE5F0] to-[#FFF0F6] dark:bg-none dark:bg-[#22131B] text-[#2B1622] dark:text-rose-50 h-full flex flex-col border-r border-pink-300/80 dark:border-pink-900/60 z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-pink-200 dark:border-pink-900/50 bg-white/80 dark:bg-[#22131B]">
              <span className="font-display font-bold text-sm">{t.brand}</span>
              <button
                type="button"
                aria-label="Menyuni yopish"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#7D5A68] hover:text-[#2B1622] dark:text-pink-200 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-[#C94A7C] text-white'
                        : 'text-[#5A3446] dark:text-pink-100/80 hover:bg-white dark:hover:bg-pink-950/40'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t.nav[item.labelKey]}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-pink-200 dark:border-pink-900/50 bg-white/70 dark:bg-[#22131B] flex items-center justify-between">
              <div className="text-xs">
                <div className="font-semibold text-[#2B1622] dark:text-rose-50">{user.fullName}</div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">{ROLE_LABELS[lang][user.role]}</div>
              </div>
              <button
                type="button"
                aria-label={t.common.logout}
                onClick={handleLogout}
                className="p-2 text-[#7D5A68] hover:text-red-600 dark:hover:text-red-400"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#22131B]/95 backdrop-blur border-b border-pink-200/80 dark:border-pink-900/50 no-print">
          {/* Global Embossed Motto Strip — visible across every CRM panel */}
          <div className="w-full bg-gradient-to-r from-[#FBCFE8] via-[#FCE7F3] to-[#FBCFE8] dark:bg-none dark:bg-[#2B1722] border-b border-pink-300/80 dark:border-pink-900/50 px-3 py-1 text-center">
            <p className="font-display font-semibold text-[11px] sm:text-xs embossed-motto leading-tight">
              {COMPANY_MOTTO_TEXT}{' '}
              <span className="font-bold italic text-[#BE185D] dark:text-pink-200">
                {COMPANY_MOTTO_SIGNATURE}
              </span>
            </p>
          </div>

          <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <button
                type="button"
                aria-label="Navigatsiyani ochish"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#2B1622] dark:text-rose-50"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#7D5A68] absolute left-3 top-2.5" />
                <input
                  type="text"
                  aria-label="Global qidiruv"
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  placeholder={t.common.searchPlaceholder}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] pl-9 pr-3 py-1.5 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
                />
                {globalResults.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 shadow-lg z-40 divide-y divide-pink-100 dark:divide-pink-900/50">
                    {globalResults.map((r, i) => (
                      <button
                        key={`${r.label}_${i}`}
                        type="button"
                        onClick={() => {
                          setActiveTab(r.tab);
                          setGlobalQuery('');
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 text-xs"
                      >
                        <div className="font-medium text-[#2B1622] dark:text-rose-50">{r.label}</div>
                        <div className="text-[#7D5A68] dark:text-pink-200/75">{r.sub}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasRolePermission(user.role, 'record_voice_interaction') && crmData && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setQcCustomerId('');
                      setQcName('');
                      setQcPhone('');
                      setQuickCallOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] text-[#9D174D] dark:text-pink-300 text-xs font-medium hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Avto-qo‘ng‘iroq</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickVoiceOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white text-xs font-medium transition whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Ovoz yozish</span>
                  </button>
                </>
              )}

              <button
                type="button"
                aria-label="Foydalanish yo‘riqnomasi"
                onClick={() => setGuideOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] text-[#9D174D] dark:text-pink-300 text-xs font-medium hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Yo‘riqnoma</span>
              </button>

              <button
                type="button"
                aria-label="Tilni almashtirish"
                onClick={() => setLang((l) => (l === 'uz' ? 'ru' : 'uz'))}
                className="px-2.5 py-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 text-xs font-mono font-medium text-[#2B1622] dark:text-rose-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40"
              >
                {lang.toUpperCase()}
              </button>

              <button
                type="button"
                aria-label={darkMode ? t.common.lightMode : t.common.darkMode}
                onClick={() => setDarkMode((d) => !d)}
                className="p-2 rounded-lg border border-pink-200 dark:border-pink-900/60 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40"
              >
                {darkMode ? <Sun className="w-4 h-4 text-pink-300" /> : <Moon className="w-4 h-4 text-[#9D174D]" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  aria-label={t.common.notifications}
                  onClick={() => setNotifOpen((o) => !o)}
                  className="relative p-2 rounded-lg border border-pink-200 dark:border-pink-900/60 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40"
                >
                  <Bell className="w-4 h-4 text-[#9D174D] dark:text-pink-300" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md bg-emerald-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-pink-100 dark:border-pink-900/50 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#2B1622] dark:text-rose-50">
                        {t.common.notifications}
                      </span>
                      <div className="flex items-center gap-3 text-[11px]">
                        <button
                          type="button"
                          onClick={requestBrowserPush}
                          className="text-[#9D174D] dark:text-pink-300 hover:underline"
                        >
                          Push yoqish
                        </button>
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[#7D5A68] hover:text-[#2B1622] dark:text-pink-200/75 dark:hover:text-white"
                        >
                          {t.common.markAllRead}
                        </button>
                      </div>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-pink-100 dark:divide-pink-900/50">
                      {!crmData || crmData.notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#7D5A68]">
                          Bildirishnomalar yo‘q
                        </div>
                      ) : (
                        crmData.notifications.slice(0, 15).map((n) => (
                          <div
                            key={n.id}
                            className={`p-3.5 text-xs ${
                              n.read ? 'opacity-65' : 'bg-[#FFF5F8] dark:bg-pink-950/30'
                            }`}
                          >
                            <div className="font-semibold text-[#2B1622] dark:text-rose-50">
                              {n.title}
                            </div>
                            <div className="mt-0.5 text-[#7D5A68] dark:text-pink-200/80">
                              {n.message}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loading && !crmData ? (
            <DashboardSkeleton />
          ) : !crmData ? (
            <DashboardSkeleton />
          ) : (
            <div key={activeTab} className="page-enter">
              {activeTab === 'dashboard' && (
                <SuperDashboard
                  data={crmData}
                  onNavigate={setActiveTab}
                  canManageCredentials={user.role === 'super_admin'}
                />
              )}
              {activeTab === 'today_ops' && (
                <TodayClientsDebtsView
                  token={token}
                  data={crmData}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                />
              )}
              {activeTab === 'ai' && (
                <AiConsultantView
                  data={crmData}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'clinic' && (
                <BeautyClinicView
                  data={crmData}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                />
              )}
              {activeTab === 'travel' && (
                <AviaKassaView
                  data={crmData}
                  currentUser={user}
                  integrations={integrations}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'tours' && (
                <TourSearchView
                  token={token}
                  data={crmData}
                  preselectedLead={selectedTourLead}
                  onClearPreselectedLead={() => setSelectedTourLead(null)}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeTab === 'store' && (
                <CosmeticsStoreView
                  data={crmData}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                />
              )}
              {activeTab === 'customers' && (
                <UnifiedCustomersView
                  data={crmData}
                  currentUser={user}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                  onStartCall={handleStartAutoCall}
                />
              )}
              {activeTab === 'tasks' && (
                <TasksPipelineView
                  data={crmData}
                  currentUser={user}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                  onStartCall={handleStartAutoCall}
                  onOpenTourSearchForLead={(lead) => {
                    setSelectedTourLead(lead);
                    setActiveTab('tours');
                  }}
                />
              )}
              {activeTab === 'website' && (
                <WebsiteOrdersView
                  data={crmData}
                  integrations={integrations}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                  onStartCall={handleStartAutoCall}
                />
              )}
              {activeTab === 'comms' && (
                <CommsCenterView
                  data={crmData}
                  currentUser={user}
                  integrations={integrations}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                  onStartCall={handleStartAutoCall}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'voice' && (
                <VoiceRecordingsView
                  data={crmData}
                  currentUser={user}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                />
              )}
              {activeTab === 'finance' && (
                <FinanceView
                  data={crmData}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                />
              )}
              {activeTab === 'staff' && (
                <StaffAuditView
                  data={crmData}
                  currentUser={user}
                  apiFetch={apiFetch}
                  onRefresh={loadWorkspace}
                  notify={notify}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {quickVoiceOpen && crmData && (
        <VoiceRecorderModal
          data={crmData}
          currentUser={user}
          apiFetch={apiFetch}
          onSaved={loadWorkspace}
          notify={notify}
          onClose={() => setQuickVoiceOpen(false)}
        />
      )}

      {quickCallOpen && crmData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const selected = crmData.customers.find((c) => c.id === qcCustomerId);
              const name = selected?.fullName || qcName.trim();
              const phone = selected?.phone || qcPhone.trim();
              if (!name && !phone) {
                notify('error', 'Mijozni tanlang yoki telefon raqamini kiriting');
                return;
              }
              setQuickCallOpen(false);
              handleStartAutoCall({
                customerId: selected?.id,
                customerName: name || phone,
                customerPhone: phone || undefined,
                module: user.assignedModule === 'all' ? 'comms' : user.assignedModule,
                direction: 'outbound',
              });
            }}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                <PhoneCall className="w-5 h-5 text-[#9D174D] dark:text-pink-300" />
                Avtomatik qo‘ng‘iroq yozuvi
              </h2>
              <button
                type="button"
                aria-label="Oynani yopish"
                onClick={() => setQuickCallOpen(false)}
                className="p-1 text-[#7D5A68] hover:text-[#2B1622] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#7D5A68] dark:text-pink-200/75">
              Qo‘ng‘iroq boshlanishi bilan operator va mijoz suhbati avtomatik yozib olinadi hamda «Yozishmalar» bo‘limiga saqlanadi.
            </p>
            <div>
              <label htmlFor="qc-customer" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                Bazadagi mijoz
              </label>
              <select
                id="qc-customer"
                value={qcCustomerId}
                onChange={(e) => setQcCustomerId(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              >
                <option value="">Yangi raqam / Ro‘yxatdan tashqari</option>
                {crmData.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
            {!qcCustomerId && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qc-name" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                    Mijoz ismi
                  </label>
                  <input
                    id="qc-name"
                    type="text"
                    value={qcName}
                    onChange={(e) => setQcName(e.target.value)}
                    placeholder="Ism..."
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                  />
                </div>
                <div>
                  <label htmlFor="qc-phone" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                    Telefon raqami
                  </label>
                  <input
                    id="qc-phone"
                    type="text"
                    value={qcPhone}
                    onChange={(e) => setQcPhone(e.target.value)}
                    placeholder="+99890..."
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickCallOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#2B1622] dark:text-rose-100"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white"
              >
                Qo‘ng‘iroqni boshlash
              </button>
            </div>
          </form>
        </div>
      )}

      {callSession && (
        <ActiveCallBar
          session={callSession}
          callNote={callNote}
          onChangeNote={setCallNote}
          onToggleMute={toggleMute}
          onFinishAndSave={finishAndSaveCall}
          onCancel={cancelCall}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((tItem) => tItem.id !== id))}
      />
      {guideOpen && (
        <CrmGuideModal
          currentUserRole={user.role}
          onClose={() => setGuideOpen(false)}
          onNavigate={(tabId) => setActiveTab(tabId)}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}

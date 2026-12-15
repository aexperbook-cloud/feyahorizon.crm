import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Compass,
  Luggage,
  Plane,
  Plus,
  Search,
  Settings2,
  Shield,
  Ticket,
} from 'lucide-react';
import { formatMoney, hasRolePermission, readApiJson } from '../lib/crmRules.ts';
import {
  AIRPORT_DIRECTORY,
  GDS_PROVIDER_LABELS,
  formatAirportDisplay,
  sanitizePnrInput,
} from '../lib/gdsEngine.ts';
import type {
  CrmDatabaseState,
  GdsFlightOffer,
  GdsProvider,
  IntegrationStatus,
  StaffUser,
  TicketStatus,
} from '../types/crm.ts';

interface AviaKassaViewProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  integrations: IntegrationStatus;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onNavigate?: (tab: string) => void;
}

const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new_inquiry: 'Yangi murojaat',
  booked: 'Bron qilindi',
  confirmed: 'Tasdiqlandi',
  issued: 'Chipta chiqarildi',
  cancelled: 'Bekor qilindi',
  refunded: 'Qaytarildi',
};

export const AviaKassaView: React.FC<AviaKassaViewProps> = ({
  data,
  currentUser,
  integrations,
  apiFetch,
  onRefresh,
  notify,
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<'tickets' | 'passengers' | 'analytics'>('tickets');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showNewTicket, setShowNewTicket] = useState(false);

  // GDS Flight Search State
  const [gdsOrigin, setGdsOrigin] = useState('TAS');
  const [gdsDest, setGdsDest] = useState('IST');
  const [gdsDate, setGdsDate] = useState('2026-12-20');
  const [gdsAdults, setGdsAdults] = useState(1);
  const [gdsSearching, setGdsSearching] = useState(false);
  const [gdsOffers, setGdsOffers] = useState<GdsFlightOffer[]>([]);
  const [gdsNotice, setGdsNotice] = useState('');
  const [gdsResultMode, setGdsResultMode] = useState<'live_api' | 'catalog' | null>(null);

  // GDS Configuration Drawer State (1-step operator setup + optional live API credentials)
  const [showGdsConfig, setShowGdsConfig] = useState(false);
  const [showLiveApiFields, setShowLiveApiFields] = useState(false);
  const [gdsProvider, setGdsProvider] = useState<GdsProvider>(
    integrations.gds.provider || 'smart_catalog',
  );
  const [gdsAgentCode, setGdsAgentCode] = useState(
    integrations.gds.agentCode || data.settings.channels?.gdsAgentCode || 'TAS-FEYA-01',
  );
  const [gdsMarkup, setGdsMarkup] = useState(
    String(integrations.gds.markupPercent ?? data.settings.channels?.gdsMarkupPercent ?? 8),
  );
  const [gdsClientId, setGdsClientId] = useState('');
  const [gdsClientSecret, setGdsClientSecret] = useState('');
  const [gdsApiUrl, setGdsApiUrl] = useState('');
  const [gdsApiKey, setGdsApiKey] = useState('');
  const [savingGdsConfig, setSavingGdsConfig] = useState(false);

  // New Ticket Modal State
  const [tCust, setTCust] = useState(data.customers[0]?.id || '');
  const [tOrigin, setTOrigin] = useState('Toshkent (TAS)');
  const [tDest, setTDest] = useState('Istanbul (IST)');
  const [tDep, setTDep] = useState('2026-12-20');
  const [tRet, setTRet] = useState('');
  const [tAirline, setTAirline] = useState('Uzbekistan Airways');
  const [tFlight, setTFlight] = useState('');
  const [tNum, setTNum] = useState('');
  const [tPnr, setTPnr] = useState('');
  const [tGdsSource, setTGdsSource] = useState('');
  const [tSale, setTSale] = useState('4500000');
  const [tCost, setTCost] = useState('4100000');
  const [tStatus, setTStatus] = useState<TicketStatus>('booked');

  useEffect(() => {
    if (integrations.gds.provider) setGdsProvider(integrations.gds.provider);
    if (integrations.gds.agentCode) setGdsAgentCode(integrations.gds.agentCode);
    if (typeof integrations.gds.markupPercent === 'number') {
      setGdsMarkup(String(integrations.gds.markupPercent));
    }
  }, [integrations.gds.provider, integrations.gds.agentCode, integrations.gds.markupPercent]);

  const currency = data.settings.currency;
  const canViewPassport = hasRolePermission(currentUser.role, 'view_passport_pii');
  const canManageTravel = hasRolePermission(currentUser.role, 'manage_travel');

  const filteredTickets = useMemo(() => {
    return data.tickets.filter((t) => statusFilter === 'all' || t.status === statusFilter);
  }, [data.tickets, statusFilter]);

  const stats = useMemo(() => {
    let gross = 0;
    let commission = 0;
    let refunded = 0;
    const byAirline: Record<string, { count: number; commission: number }> = {};
    const byCashier: Record<string, { count: number; commission: number }> = {};

    for (const t of data.tickets) {
      if (t.status === 'refunded') {
        refunded += 1;
        continue;
      }
      if (t.status === 'cancelled') continue;
      gross += t.salePrice;
      commission += t.commission;

      const air = t.airline || 'Noma’lum';
      byAirline[air] = byAirline[air] || { count: 0, commission: 0 };
      byAirline[air].count += 1;
      byAirline[air].commission += t.commission;

      const cName = data.staff.find((s) => s.id === t.cashierId)?.fullName || 'Kassir';
      byCashier[cName] = byCashier[cName] || { count: 0, commission: 0 };
      byCashier[cName].count += 1;
      byCashier[cName].commission += t.commission;
    }

    return { gross, commission, refunded, byAirline, byCashier };
  }, [data.tickets, data.staff]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/travel/tickets', {
      method: 'POST',
      body: JSON.stringify({
        customerId: tCust,
        origin: tOrigin,
        destination: tDest,
        departureDate: tDep,
        returnDate: tRet || undefined,
        airline: tAirline,
        flightNumber: tFlight,
        ticketNumber: tNum,
        pnrCode: sanitizePnrInput(tPnr) || undefined,
        gdsSource: tGdsSource || undefined,
        salePrice: Number(tSale) || 0,
        supplierCost: Number(tCost) || 0,
        status: tStatus,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Chipta saqlanmadi');
      return;
    }
    notify('success', 'Aviachipta buyurtmasi saqlandi');
    setShowNewTicket(false);
    await onRefresh();
  };

  const handleTicketStatus = async (id: string, status: TicketStatus) => {
    const resp = await apiFetch(`/api/crm/travel/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Yangilashda xatolik');
      return;
    }
    notify('success', `Chipta holati: ${TICKET_STATUS_LABELS[status]}`);
    await onRefresh();
  };

  const handleGdsSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setGdsSearching(true);
    setGdsNotice('');
    try {
      const resp = await apiFetch('/api/crm/travel/gds-search', {
        method: 'POST',
        body: JSON.stringify({
          origin: gdsOrigin,
          destination: gdsDest,
          departureDate: gdsDate,
          adults: gdsAdults,
        }),
      });
      const parsed = await readApiJson<{
        configured?: boolean;
        mode?: 'live_api' | 'catalog';
        offers?: GdsFlightOffer[];
        notice?: string;
      }>(resp);
      if (!parsed.ok) {
        setGdsNotice(parsed.error || 'GDS qidiruvida xatolik yuz berdi');
        setGdsOffers([]);
        return;
      }
      const list = Array.isArray(parsed.data?.offers) ? parsed.data.offers : [];
      setGdsOffers(list);
      setGdsResultMode(parsed.data?.mode || 'catalog');
      setGdsNotice(
        parsed.data?.notice || `${list.length} ta reys varianti topildi.`,
      );
    } finally {
      setGdsSearching(false);
    }
  };

  const handleSaveGdsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGdsConfig(true);
    try {
      const resp = await apiFetch('/api/crm/travel/gds-connect', {
        method: 'POST',
        body: JSON.stringify({
          provider: gdsProvider,
          agentCode: gdsAgentCode,
          markupPercent: Number(gdsMarkup) || 0,
          clientId: gdsClientId.trim() || undefined,
          clientSecret: gdsClientSecret.trim() || undefined,
          apiUrl: gdsApiUrl.trim() || undefined,
          apiKey: gdsApiKey.trim() || undefined,
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'GDS sozlamalari saqlanmadi');
        return;
      }
      setGdsClientId('');
      setGdsClientSecret('');
      setGdsApiUrl('');
      setGdsApiKey('');
      setShowGdsConfig(false);
      notify('success', 'GDS tizimi sozlamalari saqlandi');
      await onRefresh();
    } finally {
      setSavingGdsConfig(false);
    }
  };

  const handleOpenOfferAsTicket = (offer: GdsFlightOffer) => {
    setTCust(data.customers[0]?.id || '');
    setTOrigin(formatAirportDisplay(offer.originCode));
    setTDest(formatAirportDisplay(offer.destinationCode));
    setTDep(offer.departureDate || gdsDate);
    setTRet('');
    setTAirline(offer.airline);
    setTFlight(offer.flightNumber);
    setTNum('');
    setTPnr('');
    setTGdsSource(offer.provider);
    setTCost(String(offer.supplierCostUzs));
    setTSale(String(offer.recommendedSaleUzs));
    setTStatus('booked');
    setShowNewTicket(true);
  };

  const swapAirports = () => {
    const prevOrigin = gdsOrigin;
    setGdsOrigin(gdsDest);
    setGdsDest(prevOrigin);
  };

  const activeProviderLabel =
    GDS_PROVIDER_LABELS[integrations.gds.provider || 'smart_catalog'] ||
    GDS_PROVIDER_LABELS.smart_catalog;

  return (
    <div className="space-y-6">
      <datalist id="iata-airports-list">
        {Object.values(AIRPORT_DIRECTORY).map((ap) => (
          <option key={ap.code} value={ap.code}>
            {ap.city} ({ap.code}) — {ap.country}
          </option>
        ))}
      </datalist>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <Plane className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Avia Kassa / Travel
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            GDS reyslar qidiruvi, aviachiptalar savdosi, komissiya va yo‘lovchilar bazasi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('tours')}
              className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-sm font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] transition whitespace-nowrap"
            >
              <Compass className="w-4 h-4" />
              Tur-qidiruv (32 turoperator)
            </button>
          )}
          {canManageTravel && (
            <button
              type="button"
              onClick={() => {
                setTCust(data.customers[0]?.id || '');
                setTGdsSource('Qo‘lda kiritildi');
                setTPnr('');
                setShowNewTicket(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-sm font-medium text-white transition whitespace-nowrap shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Chipta kiritish
            </button>
          )}
        </div>
      </div>

      {/* Connected GDS / Flight Search Panel */}
      <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>GDS Tizimi: Ulangan</span>
                <span className="text-xs font-normal text-emerald-700 dark:text-emerald-400">
                  · {integrations.gds.mode === 'live_api' ? 'Jonli GDS API' : 'Smart Avia Katalog'}
                </span>
              </div>
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                {activeProviderLabel} · Agent/PCC:{' '}
                <span className="font-mono font-medium text-[#5C3A47] dark:text-pink-100">
                  {integrations.gds.agentCode || 'TAS-FEYA-01'}
                </span>{' '}
                · Standart ustama:{' '}
                <span className="font-mono font-medium text-[#5C3A47] dark:text-pink-100">
                  {integrations.gds.markupPercent ?? 8}%
                </span>
              </p>
            </div>
          </div>

          {canManageTravel && (
            <button
              type="button"
              onClick={() => setShowGdsConfig((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-1.5 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 whitespace-nowrap self-start lg:self-auto"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#C94A7C]" />
              {showGdsConfig ? 'Sozlamani yopish' : 'GDS sozlash'}
            </button>
          )}
        </div>

        {/* Collapsible 1-Step GDS Config Form */}
        {showGdsConfig && canManageTravel && (
          <form
            onSubmit={handleSaveGdsConfig}
            className="rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  GDS provayder
                </label>
                <select
                  aria-label="GDS provayder"
                  value={gdsProvider}
                  onChange={(e) => setGdsProvider(e.target.value as GdsProvider)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
                >
                  {Object.entries(GDS_PROVIDER_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Agent / PCC kodi
                </label>
                <input
                  type="text"
                  aria-label="Agent yoki PCC kodi"
                  value={gdsAgentCode}
                  onChange={(e) => setGdsAgentCode(e.target.value.toUpperCase())}
                  placeholder="TAS-FEYA-01"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-mono uppercase text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Standart komissiya (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  aria-label="Standart komissiya foizi"
                  value={gdsMarkup}
                  onChange={(e) => setGdsMarkup(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowLiveApiFields((v) => !v)}
                className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
              >
                {showLiveApiFields
                  ? 'API kalitlarni yashirish'
                  : '+ Jonli Amadeus / Tashqi GDS API kalitlarini ulash (ixtiyoriy)'}
              </button>

              <button
                type="submit"
                disabled={savingGdsConfig}
                className="rounded-lg bg-[#C94A7C] hover:bg-[#B03968] disabled:opacity-60 px-4 py-1.5 text-xs font-medium text-white transition"
              >
                {savingGdsConfig ? 'Saqlanmoqda...' : 'GDS sozlamasini saqlash'}
              </button>
            </div>

            {showLiveApiFields && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-pink-200/70 dark:border-pink-900/50">
                <div>
                  <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
                    Amadeus Client ID (ixtiyoriy)
                  </label>
                  <input
                    type="text"
                    value={gdsClientId}
                    onChange={(e) => setGdsClientId(e.target.value)}
                    placeholder="Yangi Client ID kiritish..."
                    autoComplete="off"
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
                    Amadeus Client Secret (ixtiyoriy)
                  </label>
                  <input
                    type="password"
                    value={gdsClientSecret}
                    onChange={(e) => setGdsClientSecret(e.target.value)}
                    placeholder="•••••••• (faqat serverda saqlanadi)"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
                    Maxsus GDS REST Endpoint (https://...)
                  </label>
                  <input
                    type="url"
                    value={gdsApiUrl}
                    onChange={(e) => setGdsApiUrl(e.target.value)}
                    placeholder="https://api.gds-provider.com/v1/search"
                    autoComplete="off"
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
                    GDS API Key (ixtiyoriy)
                  </label>
                  <input
                    type="password"
                    value={gdsApiKey}
                    onChange={(e) => setGdsApiKey(e.target.value)}
                    placeholder="•••••••• (faqat serverda saqlanadi)"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
              </div>
            )}
          </form>
        )}

        {/* GDS Flight Search Bar */}
        <form
          onSubmit={handleGdsSearch}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_auto_auto] gap-2.5 items-end pt-1"
        >
          <div>
            <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
              Qayerdan (IATA / shahar)
            </label>
            <input
              type="text"
              list="iata-airports-list"
              aria-label="Qayerdan"
              value={gdsOrigin}
              onChange={(e) => setGdsOrigin(e.target.value)}
              placeholder="TAS"
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono uppercase text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
            />
          </div>

          <button
            type="button"
            onClick={swapAirports}
            title="Yo‘nalishlarni almashtirish"
            aria-label="Yo‘nalishlarni almashtirish"
            className="hidden lg:inline-flex items-center justify-center rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-2 text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <div>
            <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
              Qayerga (IATA / shahar)
            </label>
            <input
              type="text"
              list="iata-airports-list"
              aria-label="Qayerga"
              value={gdsDest}
              onChange={(e) => setGdsDest(e.target.value)}
              placeholder="IST"
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono uppercase text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
              Uchish sanasi
            </label>
            <input
              type="date"
              aria-label="Uchish sanasi"
              value={gdsDate}
              onChange={(e) => setGdsDate(e.target.value)}
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#7D5A68] dark:text-pink-200/75 mb-1">
              Yo‘lovchilar
            </label>
            <select
              aria-label="Yo‘lovchilar soni"
              value={gdsAdults}
              onChange={(e) => setGdsAdults(Number(e.target.value))}
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} kishi
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={gdsSearching}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] disabled:opacity-60 px-4 py-2 text-xs font-medium text-white transition whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            {gdsSearching ? 'Qidirilmoqda...' : 'Reyslarni izlash'}
          </button>
        </form>

        {/* Search Results & Transparent Notice */}
        {(gdsNotice || gdsOffers.length > 0) && (
          <div className="pt-3 border-t border-pink-100 dark:border-pink-900/50 space-y-3">
            {gdsNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#5C3A47] dark:text-pink-100">{gdsNotice}</span>
                {gdsResultMode && (
                  <span className="font-mono text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                    {gdsResultMode === 'live_api'
                      ? 'Jonli GDS API tarifi'
                      : 'Shartnoma tarifi · Qo‘lda PNR tasdiqlanadi'}
                  </span>
                )}
              </div>
            )}

            {gdsOffers.length > 0 && (
              <div className="divide-y divide-pink-100 dark:divide-pink-900/50 rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8]/60 dark:bg-[#12090E]/60 overflow-hidden">
                {gdsOffers.map((offer) => (
                  <div
                    key={offer.id}
                    className="p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30 transition"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
                      <div className="min-w-[155px]">
                        <div className="text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                          {offer.airline}
                        </div>
                        <div className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75">
                          {offer.flightNumber} · {offer.cabinClass}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div>
                          <div className="text-sm font-mono font-bold text-[#2B1622] dark:text-rose-50">
                            {offer.departureTime}
                          </div>
                          <div className="text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/75">
                            {offer.originCode}
                          </div>
                        </div>

                        <div className="text-center px-2">
                          <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {offer.duration}
                          </div>
                          <div className="text-[11px] font-medium text-[#9D174D] dark:text-pink-300">
                            {offer.stops === 0 ? 'To‘g‘ridan-to‘g‘ri' : `${offer.stops} ta qo‘nish`}
                          </div>
                        </div>

                        <div>
                          <div className="text-sm font-mono font-bold text-[#2B1622] dark:text-rose-50">
                            {offer.arrivalTime}
                          </div>
                          <div className="text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/75">
                            {offer.destinationCode}
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-[#5C3A47] dark:text-pink-100 inline-flex items-center gap-1.5">
                        <Luggage className="w-3.5 h-3.5 text-[#C94A7C] shrink-0" />
                        <span>{offer.baggage}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4">
                      <div className="text-left lg:text-right">
                        <div className="text-sm font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
                          {formatMoney(offer.recommendedSaleUzs, currency)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#7D5A68] dark:text-pink-200/75">
                          Tannarx: {formatMoney(offer.supplierCostUzs, currency)} ·{' '}
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            +{formatMoney(offer.estimatedCommissionUzs, currency)}
                          </span>
                        </div>
                      </div>

                      {canManageTravel && (
                        <button
                          type="button"
                          onClick={() => handleOpenOfferAsTicket(offer)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-xs font-medium text-white transition whitespace-nowrap"
                        >
                          <Ticket className="w-3.5 h-3.5" />
                          Chipta ochish
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60">
          {(
            [
              ['tickets', 'Chiptalar va bronlar'],
              ['passengers', 'Yo‘lovchilar bazasi'],
              ['analytics', 'Avia statistika'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                subTab === id
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'tickets' && (
          <select
            aria-label="Chipta holati filtri"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs text-[#2B1622] dark:text-rose-50"
          >
            <option value="all">Barcha holatlar</option>
            {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Tickets Table */}
      {subTab === 'tickets' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                <tr>
                  <th className="py-3 px-4 font-medium">Yo‘lovchi</th>
                  <th className="py-3 px-4 font-medium">Yo‘nalish va reys</th>
                  <th className="py-3 px-4 font-medium">Chipta № / PNR</th>
                  <th className="py-3 px-4 font-medium text-right">Sotuv narxi</th>
                  <th className="py-3 px-4 font-medium text-right">Yetkazib beruvchi</th>
                  <th className="py-3 px-4 font-medium text-right">Komissiya</th>
                  <th className="py-3 px-4 font-medium">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {filteredTickets.map((t) => {
                  const cust = data.customers.find((c) => c.id === t.customerId);
                  return (
                    <tr key={t.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#2B1622] dark:text-rose-50">
                          {cust?.fullName || 'Noma’lum'}
                        </div>
                        <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
                          {cust?.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#5C3A47] dark:text-pink-100">
                          {t.origin} → {t.destination}
                        </div>
                        <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
                          {t.airline} · {t.flightNumber || '—'} · {t.departureDate}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#5C3A47] dark:text-pink-100">
                        <div>{t.ticketNumber || '—'}</div>
                        {(t.pnrCode || t.gdsSource) && (
                          <div className="text-[11px] text-[#9D174D] dark:text-pink-300 mt-0.5">
                            {t.pnrCode ? `PNR: ${t.pnrCode}` : t.gdsSource}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#2B1622] dark:text-rose-50">
                        {formatMoney(t.salePrice, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#7D5A68] dark:text-pink-200/75">
                        {formatMoney(t.supplierCost, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(t.commission, currency)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Chipta holati ${t.id}`}
                          disabled={!canManageTravel}
                          value={t.status}
                          onChange={(e) =>
                            handleTicketStatus(t.id, e.target.value as TicketStatus)
                          }
                          className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-2 py-1 text-xs text-[#2B1622] dark:text-rose-50 disabled:opacity-60"
                        >
                          {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Passengers with PII Protection */}
      {subTab === 'passengers' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-pink-200 dark:border-pink-900/60 flex items-center gap-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
            <Shield className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
            {canViewPassport
              ? 'Pasport ma’lumotlari faqat vakolatli Avia kassa va Rahbar rollariga ko‘rsatilmoqda.'
              : 'Pasport ma’lumotlari sizning rolingiz uchun maxfiylashtirilgan.'}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                <tr>
                  <th className="py-3 px-4 font-medium">Yo‘lovchi</th>
                  <th className="py-3 px-4 font-medium">Telefon</th>
                  <th className="py-3 px-4 font-medium">Pasport ma’lumoti</th>
                  <th className="py-3 px-4 font-medium text-right">Safarlar soni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {data.customers.map((c) => {
                  const trips = data.tickets.filter((t) => t.customerId === c.id).length;
                  return (
                    <tr key={c.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                      <td className="py-3 px-4 font-medium text-[#2B1622] dark:text-rose-50">
                        {c.fullName}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#5C3A47] dark:text-pink-100">
                        {c.phone}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#7D5A68] dark:text-pink-200/75">
                        {canViewPassport
                          ? c.passportSeriesNumber
                            ? `${c.passportSeriesNumber} (${c.passportExpiry || '—'})`
                            : 'Kiritilmagan'
                          : '•••••••• (Maxfiy)'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
                        {trips}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Analytics */}
      {subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
              <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Chipta savdo aylanmasi</div>
              <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
                {formatMoney(stats.gross, currency)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
              <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Sof komissiya daromadi</div>
              <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatMoney(stats.commission, currency)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
              <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Qaytarilgan chiptalar</div>
              <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
                {stats.refunded} ta
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 mb-3">
                Aviakompaniyalar bo‘yicha
              </h3>
              <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-xs">
                {Object.entries(stats.byAirline).map(([air, v]) => (
                  <div
                    key={air}
                    className="py-2 flex items-center justify-between text-[#5C3A47] dark:text-pink-100"
                  >
                    <span>
                      {air} ({v.count} ta)
                    </span>
                    <span className="font-mono tabular-nums font-medium">
                      {formatMoney(v.commission, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 mb-3">
                Kassirlar samaradorligi
              </h3>
              <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-xs">
                {Object.entries(stats.byCashier).map(([name, v]) => (
                  <div
                    key={name}
                    className="py-2 flex items-center justify-between text-[#5C3A47] dark:text-pink-100"
                  >
                    <span>
                      {name} ({v.count} chipta)
                    </span>
                    <span className="font-mono tabular-nums font-medium">
                      {formatMoney(v.commission, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Ticket Modal */}
      {showNewTicket && canManageTravel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateTicket}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
                Yangi aviachipta rasmiylashtirish
              </h2>
              {tGdsSource && (
                <span className="text-[11px] font-mono text-[#9D174D] dark:text-pink-300">
                  {tGdsSource}
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Yo‘lovchi
              </label>
              <select
                required
                value={tCust}
                onChange={(e) => setTCust(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              >
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Qayerdan
                </label>
                <input
                  type="text"
                  required
                  value={tOrigin}
                  onChange={(e) => setTOrigin(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Qayerga
                </label>
                <input
                  type="text"
                  required
                  value={tDest}
                  onChange={(e) => setTDest(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Uchish sanasi
                </label>
                <input
                  type="date"
                  required
                  value={tDep}
                  onChange={(e) => setTDep(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Qaytish sanasi (ixtiyoriy)
                </label>
                <input
                  type="date"
                  value={tRet}
                  onChange={(e) => setTRet(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Aviakompaniya
                </label>
                <input
                  type="text"
                  value={tAirline}
                  onChange={(e) => setTAirline(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Reys №
                </label>
                <input
                  type="text"
                  value={tFlight}
                  onChange={(e) => setTFlight(e.target.value)}
                  placeholder="HY-271"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  PNR / Bron kodi
                </label>
                <input
                  type="text"
                  aria-label="PNR yoki Bron kodi"
                  value={tPnr}
                  onChange={(e) => setTPnr(sanitizePnrInput(e.target.value))}
                  placeholder="X7K9M2"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono uppercase text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Chipta №
                </label>
                <input
                  type="text"
                  value={tNum}
                  onChange={(e) => setTNum(e.target.value)}
                  placeholder="250-..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Sotuv narxi
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={tSale}
                  onChange={(e) => setTSale(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Yetkazib beruvchi
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={tCost}
                  onChange={(e) => setTCost(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Holat
                </label>
                <select
                  value={tStatus}
                  onChange={(e) => setTStatus(e.target.value as TicketStatus)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewTicket(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8]"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

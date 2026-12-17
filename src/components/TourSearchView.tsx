import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  Hotel,
  Image as ImageIcon,
  Layers,
  Luggage,
  Plane,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Ticket,
  UserCheck,
  X,
  Youtube,
} from 'lucide-react';
import type { CrmDatabaseState, CrmLead, TourPackageOffer, TourQuote } from '../types/crm';
import { formatMoney, readApiJson } from '../lib/crmRules';
import {
  TOUR_COUNTRIES,
  TOUR_OPERATORS,
  UZ_DEPARTURE_CITIES,
  buildTourQuotePricing,
  formatMultiOfferComparisonTelegram,
  searchMultiOperatorTours,
} from '../lib/tourEngine';

interface Props {
  token: string;
  data: CrmDatabaseState;
  preselectedLead?: CrmLead | null;
  onClearPreselectedLead?: () => void;
  onRefresh: () => Promise<void>;
}

const QUICK_DESTINATIONS = [
  'Barchasi',
  'Turkiya',
  'BAA (Dubay)',
  'Misr',
  'Maldiv orollari',
  'Tailand',
  'Vyetnam (Nha Trang / Phu Quoc)',
  'Gruziya',
  'Ozarbayjon (Baku)',
  'Saudiya Arabistoni (Umra)',
  'Malayziya va Bali',
];

export const TourSearchView: React.FC<Props> = ({
  token,
  data,
  preselectedLead,
  onClearPreselectedLead,
  onRefresh,
}) => {
  const defaultDate = useMemo(
    () => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    [],
  );

  const [country, setCountry] = useState('Turkiya');
  const [departureCity, setDepartureCity] = useState('Toshkent (TAS)');
  const [departureDate, setDepartureDate] = useState(defaultDate);
  const [nights, setNights] = useState(7);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [minStars, setMinStars] = useState(0);
  const [mealPlan, setMealPlan] = useState('ALL');
  const [operatorInput, setOperatorInput] = useState('');
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'all' | 'package' | 'ticket_only'>('all');
  const [sortBy, setSortBy] = useState<'price_asc' | 'stars_desc' | 'charter_first'>('price_asc');

  const [offers, setOffers] = useState<TourPackageOffer[]>(() =>
    searchMultiOperatorTours({
      country: 'Turkiya',
      departureCity: 'Toshkent (TAS)',
      departureDate: defaultDate,
      nights: 7,
      adults: 2,
      children: 0,
      searchMode: 'all',
    }),
  );
  const [searching, setSearching] = useState(false);
  const [totalOperatorsQueried, setTotalOperatorsQueried] = useState(TOUR_OPERATORS.length);

  // Wow feature #1: Side-by-side comparison board (max 3 offers)
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Selected offer for markup & quote creation
  const [selectedOffer, setSelectedOffer] = useState<TourPackageOffer | null>(null);
  const [markupUsd, setMarkupUsd] = useState(90);
  const [targetLeadId, setTargetLeadId] = useState(preselectedLead?.id || '');
  const [targetCustomerId, setTargetCustomerId] = useState('');
  const [customerName, setCustomerName] = useState(preselectedLead?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(preselectedLead?.phone || '');
  const [telegramUsername, setTelegramUsername] = useState(preselectedLead?.telegramUsername || '');

  const [activeQuote, setActiveQuote] = useState<TourQuote | null>(
    () => (data.tourQuotes && data.tourQuotes[0]) || null,
  );
  const [savingQuote, setSavingQuote] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendingComparison, setSendingComparison] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Manual tour/ticket creation modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [mKind, setMKind] = useState<'package' | 'ticket'>('package');
  const [mOperator, setMOperator] = useState('Selfie Travel');
  const [mCountry, setMCountry] = useState('Turkiya');
  const [mResort, setMResort] = useState('Antalya / Kemer');
  const [mHotelName, setMHotelName] = useState('');
  const [mStars, setMStars] = useState<3 | 4 | 5>(5);
  const [mBoard, setMBoard] = useState<TourPackageOffer['board']>('AI');
  const [mRoomType, setMRoomType] = useState('Standard Room');
  const [mDepCity, setMDepCity] = useState('Toshkent (TAS)');
  const [mDepDate, setMDepDate] = useState(defaultDate);
  const [mRetDate, setMRetDate] = useState(() =>
    new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
  );
  const [mNights, setMNights] = useState(7);
  const [mAdults, setMAdults] = useState(2);
  const [mChildren, setMChildren] = useState(0);
  const [mAirline, setMAirline] = useState('Centrum Air');
  const [mFlightNum, setMFlightNum] = useState('');
  const [mBaggage, setMBaggage] = useState('23 kg bagaj + 8 kg qo‘l yuki');
  const [mNetUsd, setMNetUsd] = useState(950);
  const [mMarkupUsd, setMMarkupUsd] = useState(90);
  const [savingManual, setSavingManual] = useState(false);

  useEffect(() => {
    if (preselectedLead) {
      setTargetLeadId(preselectedLead.id);
      setTargetCustomerId('');
      setCustomerName(preselectedLead.fullName);
      setCustomerPhone(preselectedLead.phone);
      setTelegramUsername(preselectedLead.telegramUsername || '');
    }
  }, [preselectedLead]);

  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token],
  );

  const runSearch = async (override?: Partial<{
    country: string;
    searchMode: 'all' | 'package' | 'ticket_only';
    operatorInput: string;
  }>) => {
    setSearching(true);
    setError('');
    setFeedback('');
    const effectiveCountry = override?.country !== undefined ? override.country : country;
    const effectiveOp = override?.operatorInput !== undefined ? override.operatorInput : operatorInput;

    try {
      const resp = await fetch('/api/crm/tours/search', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          country: effectiveCountry.trim() || 'Barchasi',
          departureCity: departureCity.trim() || 'Toshkent (TAS)',
          departureDate,
          nights,
          adults,
          children,
          minStars,
          mealPlan,
          operatorFilter: effectiveOp.trim() || 'ALL',
          query: query.trim(),
          searchMode: 'all',
        }),
      });
      const parsed = await readApiJson<{ offers?: TourPackageOffer[]; totalOperatorsQueried?: number; error?: string }>(resp);
      if (!parsed.ok) {
        setError(parsed.error || 'Tur-paketlarni qidirishda xatolik');
      } else {
        setOffers(parsed.data.offers || []);
        setTotalOperatorsQueried(parsed.data.totalOperatorsQueried || TOUR_OPERATORS.length);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await runSearch();
  };

  const sortedOffers = useMemo(() => {
    const list = [...offers];
    if (sortBy === 'stars_desc') {
      return list.sort((a, b) => b.stars - a.stars || a.netPriceUsd - b.netPriceUsd);
    }
    if (sortBy === 'charter_first') {
      return list.sort((a, b) => {
        const ac = a.charterType === 'Charter' ? 0 : 1;
        const bc = b.charterType === 'Charter' ? 0 : 1;
        return ac - bc || a.netPriceUsd - b.netPriceUsd;
      });
    }
    return list.sort((a, b) => a.netPriceUsd - b.netPriceUsd);
  }, [offers, sortBy]);

  const displayedOffers = useMemo(() => {
    if (searchMode === 'ticket_only') {
      return sortedOffers.filter((o) => o.offerKind === 'ticket');
    }
    if (searchMode === 'package') {
      return sortedOffers.filter((o) => o.offerKind !== 'ticket');
    }
    return sortedOffers;
  }, [sortedOffers, searchMode]);

  const compareOffers = useMemo(
    () => sortedOffers.filter((o) => compareIds.includes(o.id)),
    [sortedOffers, compareIds],
  );

  const cheapestPriceUsd = useMemo(
    () => (displayedOffers.length > 0 ? Math.min(...displayedOffers.map((o) => o.netPriceUsd)) : 0),
    [displayedOffers],
  );

  const ticketCount = useMemo(
    () => sortedOffers.filter((o) => o.offerKind === 'ticket').length,
    [sortedOffers],
  );
  const packageCount = useMemo(
    () => sortedOffers.filter((o) => o.offerKind !== 'ticket').length,
    [sortedOffers],
  );

  const toggleCompare = (offerId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(offerId)) return prev.filter((id) => id !== offerId);
      if (prev.length >= 3) return [...prev.slice(1), offerId];
      return [...prev, offerId];
    });
  };

  const handleCopyAndSendTop3 = async () => {
    const targetList = compareOffers.length > 0 ? compareOffers : sortedOffers.slice(0, 3);
    if (targetList.length === 0) return;
    const msg = formatMultiOfferComparisonTelegram(
      customerName || preselectedLead?.fullName || 'Hurmatli mijoz',
      targetList,
      markupUsd,
    );
    try {
      await navigator.clipboard?.writeText(msg);
    } catch {
      // ignore clipboard permission fallback
    }
    if (targetLeadId || targetCustomerId || telegramUsername || customerPhone) {
      setSendingComparison(true);
      try {
        const resp = await fetch('/api/smartcrm/reminders/send-direct', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            customerId: targetCustomerId || targetLeadId || 'tour_compare',
            customerName: customerName || preselectedLead?.fullName || 'Tur mijoz',
            phone: customerPhone || preselectedLead?.phone || '',
            telegramUsername: telegramUsername || preselectedLead?.telegramUsername || undefined,
            triggerType: 'debt_due',
            dueDate: departureDate,
            message: msg,
          }),
        });
        const parsed = await readApiJson<{ error?: string }>(resp);
        if (parsed.ok) {
          setFeedback(
            `Eng yaxshi ${targetList.length} ta variant solishtirmasi nusxalandi va Telegramga yuborildi (${telegramUsername || customerPhone || 'Mijoz'})!`,
          );
          await onRefresh();
          return;
        }
        setError(parsed.error || 'Telegramga yuborib bo‘lmadi, matn buferga nusxalandi');
        return;
      } catch {
        setError('Telegram bilan bog‘lanishda xatolik, matn buferga nusxalandi');
        return;
      } finally {
        setSendingComparison(false);
      }
    }
    setFeedback(`Eng yaxshi ${targetList.length} ta taklif solishtirma xabari nusxalandi — mijozga yuborishga tayyor!`);
  };

  const openSelectOffer = (offer: TourPackageOffer) => {
    setSelectedOffer(offer);
    setMarkupUsd(offer.offerKind === 'ticket' ? 35 : 90);
    setError('');
    if (preselectedLead) {
      setTargetLeadId(preselectedLead.id);
      setCustomerName(preselectedLead.fullName);
      setCustomerPhone(preselectedLead.phone);
      setTelegramUsername(preselectedLead.telegramUsername || '');
    } else if (!customerName && data.leads[0]) {
      setTargetLeadId(data.leads[0].id);
      setCustomerName(data.leads[0].fullName);
      setCustomerPhone(data.leads[0].phone);
      setTelegramUsername(data.leads[0].telegramUsername || '');
    }
  };

  const handleSelectLead = (leadId: string) => {
    setTargetLeadId(leadId);
    const l = data.leads.find((item) => item.id === leadId);
    if (l) {
      setTargetCustomerId('');
      setCustomerName(l.fullName);
      setCustomerPhone(l.phone);
      setTelegramUsername(l.telegramUsername || '');
    }
  };

  const handleSelectCustomer = (custId: string) => {
    setTargetCustomerId(custId);
    const c = data.customers.find((item) => item.id === custId);
    if (c) {
      setTargetLeadId('');
      setCustomerName(c.fullName);
      setCustomerPhone(c.phone);
      setTelegramUsername(c.telegramUsername || '');
    }
  };

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOffer) return;
    if (customerName.trim().length < 2) {
      setError('Mijoz yoki lid ismini kiriting');
      return;
    }
    setSavingQuote(true);
    setError('');
    setFeedback('');
    try {
      const resp = await fetch('/api/crm/tours/quotes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          offer: selectedOffer,
          markupUsd,
          leadId: targetLeadId || undefined,
          customerId: targetCustomerId || undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          telegramUsername: telegramUsername.trim(),
        }),
      });
      const parsed = await readApiJson<{ quote?: TourQuote; error?: string }>(resp);
      if (!parsed.ok || !parsed.data.quote) {
        setError(parsed.error || 'Tur-paketni qo‘shib bo‘lmadi');
        return;
      }
      setActiveQuote(parsed.data.quote);
      setSelectedOffer(null);
      setFeedback(
        `${parsed.data.quote.offerKind === 'ticket' ? 'Aviachipta' : 'Tur-paket'} qo‘shildi: ${parsed.data.quote.hotelName} ($${parsed.data.quote.netPriceUsd} + $${parsed.data.quote.markupUsd} ustama = $${parsed.data.quote.totalPriceUsd}). Endi «Yuborish» tugmasini bosing.`,
      );
      await onRefresh();
    } finally {
      setSavingQuote(false);
    }
  };

  const handleSendTelegram = async (quoteId: string) => {
    setSendingId(quoteId);
    setError('');
    setFeedback('');
    try {
      const resp = await fetch(`/api/crm/tours/quotes/${quoteId}/send`, {
        method: 'POST',
        headers,
      });
      const parsed = await readApiJson<{
        quote?: TourQuote;
        publicUrl?: string;
        deliveredViaTelegram?: boolean;
        error?: string;
      }>(resp);
      if (!parsed.ok || !parsed.data.quote) {
        setError(parsed.error || 'Telegramga yuborishda xatolik');
        return;
      }
      setActiveQuote(parsed.data.quote);
      setFeedback(
        `Taklif Telegramga yuborildi (${parsed.data.quote.telegramUsername || parsed.data.quote.customerPhone || parsed.data.quote.customerName})! Havola: ${parsed.data.publicUrl}`,
      );
      await onRefresh();
    } finally {
      setSendingId(null);
    }
  };

  const handleOpenManualModal = () => {
    setError('');
    setMKind('package');
    setMOperator(operatorInput.trim() || 'Selfie Travel');
    setMCountry(country && country !== 'Barchasi' ? country : 'Turkiya');
    setMResort('');
    setMHotelName('');
    setMStars(5);
    setMBoard('AI');
    setMRoomType('Standard Room');
    setMDepCity(departureCity || 'Toshkent (TAS)');
    setMDepDate(departureDate);
    const computedRet = new Date(new Date(`${departureDate}T00:00:00Z`).getTime() + Math.max(0, nights) * 86400000)
      .toISOString()
      .slice(0, 10);
    setMRetDate(computedRet);
    setMNights(nights);
    setMAdults(adults);
    setMChildren(children);
    setMAirline('Centrum Air');
    setMFlightNum('');
    setMBaggage('23 kg bagaj + 8 kg qo‘l yuki');
    setMNetUsd(950);
    setMMarkupUsd(90);
    setShowManualModal(true);
  };

  const handleSaveManualQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mHotelName.trim()) {
      setError('Mehmonxona yoki reys nomini kiriting');
      return;
    }
    if (customerName.trim().length < 2) {
      setError('Mijoz yoki lid ismini kiriting');
      return;
    }
    setSavingManual(true);
    setError('');
    setFeedback('');
    try {
      const cleanHotel = mHotelName.trim();
      const cleanCountry = mCountry.trim() || 'Turkiya';
      const cleanResort = mResort.trim() || cleanCountry;
      const isTicket = mKind === 'ticket';
      const qTerm = `${cleanHotel} ${cleanResort}`.trim();
      const manualOffer: TourPackageOffer = {
        id: `manual_${Date.now()}`,
        offerKind: mKind,
        operatorName: mOperator.trim() || 'FEYA Travel',
        country: cleanCountry,
        resort: cleanResort,
        hotelName: cleanHotel,
        stars: mStars,
        board: isTicket ? 'RO' : mBoard,
        roomType: mRoomType.trim() || (isTicket ? 'Ekonom klass' : 'Standard Room'),
        departureCity: mDepCity.trim() || 'Toshkent (TAS)',
        departureDate: mDepDate,
        returnDate: mRetDate,
        nights: isTicket ? Math.max(0, mNights) : Math.max(1, mNights),
        adults: Math.max(1, mAdults),
        children: Math.max(0, mChildren),
        airline: mAirline.trim() || 'Centrum Air',
        flightNumber: mFlightNum.trim() || undefined,
        flightSummary: `${mDepCity.trim() || 'Toshkent (TAS)'} ↔ ${cleanResort} · ${mAirline.trim() || 'Centrum Air'} ${mFlightNum.trim()}`.trim(),
        baggage: mBaggage.trim() || '23 kg bagaj + 8 kg qo‘l yuki',
        charterType: 'Charter',
        transferIncluded: !isTicket,
        insuranceIncluded: !isTicket,
        visaSummary: 'Viza va hujjatlar turoperator / FEYA Travel orqali rasmiylashtiriladi',
        netPriceUsd: Math.max(0, Math.round(Number(mNetUsd) || 0)),
        imageUrl: '/assets/tours/antalya.jpg',
        highlights: isTicket
          ? [`${mAirline.trim() || 'Aviakompaniya'} reysi`, mBaggage.trim() || '23 kg bagaj']
          : [`${mNights} kecha · ${mBoard}`, 'Transfer va sug‘urta kiritilgan'],
        youtubeUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${qTerm} tour`)}`,
        googleImagesUrl: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(qTerm)}`,
      };

      const resp = await fetch('/api/crm/tours/quotes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          offer: manualOffer,
          markupUsd: Math.max(0, Math.round(Number(mMarkupUsd) || 0)),
          leadId: targetLeadId || undefined,
          customerId: targetCustomerId || undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          telegramUsername: telegramUsername.trim(),
        }),
      });
      const parsed = await readApiJson<{ quote?: TourQuote; error?: string }>(resp);
      if (!parsed.ok || !parsed.data.quote) {
        setError(parsed.error || 'Qo‘lda tur-paket saqlanmadi');
        return;
      }
      setActiveQuote(parsed.data.quote);
      setShowManualModal(false);
      setFeedback(
        `Qo‘lda ${parsed.data.quote.offerKind === 'ticket' ? 'aviachipta' : 'tur-paket'} qo‘shildi: ${parsed.data.quote.hotelName} ($${parsed.data.quote.netPriceUsd} + $${parsed.data.quote.markupUsd} = $${parsed.data.quote.totalPriceUsd})`,
      );
      await onRefresh();
    } finally {
      setSavingManual(false);
    }
  };

  const pricingPreview = selectedOffer
    ? buildTourQuotePricing(selectedOffer.netPriceUsd, markupUsd, 12850)
    : null;
  const manualPricingPreview = buildTourQuotePricing(mNetUsd, mMarkupUsd, 12850);

  const tourQuotes = data.tourQuotes || [];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#3D1528] tracking-tight flex items-center gap-2.5">
            <Globe className="w-6 h-6 text-[#C94A7C]" />
            Tur-qidiruv & O‘zbekiston Barcha Turoperatorlari Biletlari
          </h1>
          <p className="text-sm text-[#7C4D63] mt-1">
            Istalgan davlat yoki shaharni yozing — Selfie Travel, Centrum Holidays, Easy Booking, Prestige, Asialuxe va yana 27 ta turoperatorning tur-paket va aviachiptalarini bitta ekranda ko‘ring yoki qo‘lda kiriting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-white border border-[#FBCFE8] px-3.5 py-2 rounded-xl text-xs font-semibold text-[#6E3550]">
            <Sparkles className="w-4 h-4 text-[#C94A7C]" />
            O‘zbekiston turoperatorlari: <span className="font-mono font-bold text-[#3D1528]">{totalOperatorsQueried} ta</span>
          </div>
          <button
            type="button"
            onClick={handleOpenManualModal}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-[#FFF5F8] text-[#9D174D] border border-[#F472B6] px-3.5 py-2 rounded-xl text-xs font-semibold transition shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Qo‘lda tur / chipta qo‘shish
          </button>
          <button
            type="button"
            disabled={sendingComparison || sortedOffers.length === 0}
            onClick={handleCopyAndSendTop3}
            className="inline-flex items-center gap-1.5 bg-[#C94A7C] hover:bg-[#B03968] text-white px-3.5 py-2 rounded-xl text-xs font-semibold transition shadow-xs disabled:opacity-60"
          >
            <Copy className="w-3.5 h-3.5" />
            {compareOffers.length > 0
              ? `Tanlangan ${compareOffers.length} tasini TG yuborish`
              : 'Top-3 taklifni TG yuborish'}
          </button>
        </div>
      </div>

      {/* Preselected Lead Banner */}
      {preselectedLead && (
        <div className="bg-[#FDF2F8] border border-[#F472B6] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <UserCheck className="w-5 h-5 text-[#C94A7C] shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#3D1528]">
                Lid tanlangan: {preselectedLead.fullName} ({preselectedLead.source})
              </p>
              <p className="text-xs text-[#6E3550]">
                {preselectedLead.phone} {preselectedLead.telegramUsername ? `· ${preselectedLead.telegramUsername}` : ''} · {preselectedLead.interestedItem || 'Tur-paket / Chipta so‘rovi'}
              </p>
            </div>
          </div>
          {onClearPreselectedLead && (
            <button
              type="button"
              onClick={onClearPreselectedLead}
              className="text-xs font-semibold text-[#C94A7C] hover:underline self-start sm:self-center"
            >
              Lidni bo‘shatish
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
          {error}
        </div>
      )}
      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Search Filters Card (ALL destination, departure city & operator inputs are writable AND selectable!) */}
      <form
        onSubmit={handleSearch}
        className="bg-white border border-[#FBCFE8] rounded-2xl p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_DESTINATIONS.map((dest) => {
            const active = country.toLowerCase() === dest.toLowerCase();
            return (
              <button
                key={dest}
                type="button"
                onClick={() => {
                  setCountry(dest);
                  void runSearch({ country: dest });
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition border ${
                  active
                    ? 'bg-[#C94A7C] text-white border-[#C94A7C]'
                    : 'bg-[#FFF5F8] text-[#6E3550] border-[#FBCFE8] hover:bg-[#FCE7F3]'
                }`}
              >
                {dest}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#6E3550] mb-1">
              Davlat / Shahar (yozing yoki tanlang)
            </label>
            <div className="relative">
              <input
                type="text"
                list="uz-tour-countries"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Yozing: Turkiya, Kemer, Bali, Parij..."
                className="w-full px-3 py-2.5 pr-7 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-medium text-[#3D1528] focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
              {country && (
                <button
                  type="button"
                  aria-label="Yo‘nalishni tozalash"
                  onClick={() => setCountry('')}
                  className="absolute right-2 top-2.5 text-[#7C4D63] hover:text-[#3D1528]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <datalist id="uz-tour-countries">
              <option value="Barchasi" />
              {TOUR_COUNTRIES.map((c) => (
                <option key={c.country} value={c.country} />
              ))}
              <option value="Kemer, Antalya" />
              <option value="Istanbul" />
              <option value="Sharm El-Sheikh" />
              <option value="Phuket" />
              <option value="Bali" />
              <option value="Parij" />
              <option value="Kuala-Lumpur" />
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6E3550] mb-1">
              Uchish shahri (yozing yoki tanlang)
            </label>
            <input
              type="text"
              list="uz-departure-cities"
              value={departureCity}
              onChange={(e) => setDepartureCity(e.target.value)}
              placeholder="Masalan: Toshkent (TAS), Samarqand..."
              className="w-full px-3 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-medium text-[#3D1528] focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
            />
            <datalist id="uz-departure-cities">
              {UZ_DEPARTURE_CITIES.map((city) => (
                <option key={city} value={city} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6E3550] mb-1">Uchish sanasi</label>
            <input
              type="date"
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-medium text-[#3D1528]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] mb-1">Kecha</label>
              <input
                type="number"
                min={2}
                max={21}
                value={nights}
                onChange={(e) => setNights(Number(e.target.value) || 7)}
                className="w-full px-2.5 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-mono text-[#3D1528]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] mb-1">Katta</label>
              <input
                type="number"
                min={1}
                max={8}
                value={adults}
                onChange={(e) => setAdults(Number(e.target.value) || 2)}
                className="w-full px-2.5 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-mono text-[#3D1528]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] mb-1">Bola</label>
              <input
                type="number"
                min={0}
                max={6}
                value={children}
                onChange={(e) => setChildren(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-mono text-[#3D1528]"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#6E3550] mb-1">
              Turoperator ({TOUR_OPERATORS.length} ta — yozing yoki tanlang)
            </label>
            <input
              type="text"
              list="uz-tour-operators"
              value={operatorInput}
              onChange={(e) => setOperatorInput(e.target.value)}
              placeholder="Barchasi (yozing: Selfie, Centrum, Asialuxe...)"
              className="w-full px-3 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528] focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
            />
            <datalist id="uz-tour-operators">
              <option value="" />
              {TOUR_OPERATORS.map((op) => (
                <option key={op} value={op} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] mb-1">Yulduz</label>
              <select
                value={minStars}
                onChange={(e) => setMinStars(Number(e.target.value))}
                className="w-full px-2.5 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
              >
                <option value={0}>Barchasi</option>
                <option value={4}>4★+</option>
                <option value={5}>5★</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] mb-1">Ovqatlanish</label>
              <select
                value={mealPlan}
                onChange={(e) => setMealPlan(e.target.value)}
                className="w-full px-2.5 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
              >
                <option value="ALL">Barchasi</option>
                <option value="UAI">UAI</option>
                <option value="AI">AI</option>
                <option value="FB">FB</option>
                <option value="HB">HB</option>
                <option value="BB">BB</option>
                <option value="RO">RO (Bilet)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6E3550] mb-1">Mehmonxona, reys yoki aviakompaniya</label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Masalan: Rixos, Mirada, Centrum Air, HY-271..."
              className="w-full px-3 py-2.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
            />
          </div>

          <button
            type="submit"
            disabled={searching}
            className="w-full py-2.5 px-5 bg-[#C94A7C] hover:bg-[#B03968] text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition shadow-sm"
          >
            <Search className="w-4 h-4" />
            {searching ? 'Qidirilmoqda...' : 'Qidirish'}
          </button>
        </div>

        {/* Mode tabs & quick sort */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#FCE7F3]">
          <div className="flex flex-wrap items-center gap-1.5 bg-[#FFF5F8] p-1 rounded-xl border border-[#FBCFE8]">
            {(
              [
                ['all', `Barchasi: Tur + Bilet (${sortedOffers.length})`],
                ['package', `To‘liq Tur-paketlar (${packageCount})`],
                ['ticket_only', `O‘zbekiston Aviachipta / Charter Biletlari (${ticketCount})`],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSearchMode(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  searchMode === mode
                    ? 'bg-[#C94A7C] text-white shadow-xs'
                    : 'text-[#6E3550] hover:bg-[#FCE7F3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#C94A7C]" />
            <select
              aria-label="Natijalarni tartiblash"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'price_asc' | 'stars_desc' | 'charter_first')}
              className="px-2.5 py-1.5 bg-[#FFF5F8] border border-[#FBCFE8] rounded-lg text-xs font-semibold text-[#3D1528]"
            >
              <option value="price_asc">Eng arzon narxdan</option>
              <option value="charter_first">Charter reyslar oldinda</option>
              <option value="stars_desc">Eng yuqori yulduz</option>
            </select>
          </div>
        </div>
      </form>

      {/* Wow Feature: Interactive Side-by-Side Comparison Matrix */}
      {compareOffers.length > 0 && (
        <div className="bg-white border-2 border-[#C94A7C]/40 rounded-2xl p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#C94A7C]" />
              <h2 className="text-sm sm:text-base font-bold text-[#3D1528]">
                Jonli Taqqoslash Doskasi ({compareOffers.length}/3 ta tanlangan)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAndSendTop3}
                className="px-3 py-1.5 bg-[#C94A7C] hover:bg-[#B03968] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Taqqoslamani Telegramga yuborish
              </button>
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="px-2.5 py-1.5 border border-[#FBCFE8] text-xs font-semibold text-[#6E3550] rounded-lg hover:bg-[#FFF5F8]"
              >
                Tozalash
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {compareOffers.map((co) => (
              <div
                key={co.id}
                className="rounded-xl border border-[#FBCFE8] bg-[#FFF9FB] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FCE7F3] text-[#9D174D]">
                      {co.operatorName}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleCompare(co.id)}
                      className="text-xs text-[#7C4D63] hover:text-red-600"
                    >
                      Olib tashlash
                    </button>
                  </div>
                  <div className="font-bold text-sm text-[#3D1528]">{co.hotelName}</div>
                  <div className="text-xs text-[#6E3550] space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Plane className="w-3.5 h-3.5 text-[#C94A7C] shrink-0" />
                      <span>{co.airline} ({co.flightNumber || 'Charter'})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Luggage className="w-3.5 h-3.5 text-[#7C4D63] shrink-0" />
                      <span>{co.baggage || '23 kg bagaj'} · {co.board}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Qolgan joylar: {co.seatsLeft || 4} ta</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#FCE7F3]">
                  <div className="font-mono font-bold text-base text-[#3D1528]">
                    {formatMoney(co.netPriceUsd, 'USD')}
                  </div>
                  <button
                    type="button"
                    onClick={() => openSelectOffer(co)}
                    className="px-3 py-1.5 bg-[#C94A7C] hover:bg-[#B03968] text-white text-xs font-semibold rounded-lg"
                  >
                    Tanlash
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Offer / Generated Quote Preview Card */}
      {activeQuote && (
        <div className="bg-white border-2 border-[#C94A7C]/40 rounded-2xl overflow-hidden shadow-md">
          <div className="bg-[#FDF2F8] px-5 py-3 border-b border-[#FBCFE8] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#C94A7C]" />
              <span className="text-sm font-bold text-[#3D1528]">
                Mijoz uchun tayyorlangan {activeQuote.offerKind === 'ticket' ? 'aviachipta' : 'tur-paket'}: {activeQuote.customerName}
                {activeQuote.telegramUsername ? ` (${activeQuote.telegramUsername})` : ''}
              </span>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                activeQuote.sentViaTelegram
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {activeQuote.sentViaTelegram ? 'Telegramga yuborildi' : 'Yuborishga tayyor'}
            </span>
          </div>

          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 space-y-3">
              <img
                src={activeQuote.imageUrl}
                alt={activeQuote.hotelName}
                className="w-full h-52 object-cover rounded-xl border border-[#FBCFE8]"
              />
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={activeQuote.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-semibold transition"
                >
                  <Youtube className="w-4 h-4" />
                  YouTube videolar
                </a>
                <a
                  href={activeQuote.googleImagesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 px-3 py-2 bg-[#FFF5F8] hover:bg-[#FCE7F3] text-[#9D174D] border border-[#FBCFE8] rounded-xl text-xs font-semibold transition"
                >
                  <ImageIcon className="w-4 h-4" />
                  Google rasmlar
                </a>
              </div>
              <a
                href={`/?tour=${activeQuote.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-[#FFF5F8] hover:bg-[#FCE7F3] text-[#9D174D] border border-[#FBCFE8] rounded-xl text-xs font-semibold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mijoz havolasini ochish (/?tour={activeQuote.id})
              </a>
            </div>

            <div className="lg:col-span-8 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#C94A7C]">
                      {activeQuote.operatorName} · {activeQuote.country} ({activeQuote.resort})
                    </div>
                    <h3 className="text-xl font-bold text-[#3D1528]">{activeQuote.hotelName}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold font-mono text-[#3D1528]">
                      {formatMoney(activeQuote.totalPriceUsd, 'USD')}
                    </div>
                    <div className="text-xs font-mono text-[#7C4D63]">
                      ({formatMoney(activeQuote.totalPriceUzs, 'UZS')} · Net: ${activeQuote.netPriceUsd} + Ustama: ${activeQuote.markupUsd})
                    </div>
                  </div>
                </div>

                <p className="text-sm text-[#4A2535] leading-relaxed bg-[#FFF5F8] p-3.5 rounded-xl border border-[#FBCFE8]">
                  {activeQuote.descriptionUz}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeQuote.includedList.map((inc, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs text-[#6E3550]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{inc}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#FBCFE8]">
                <div className="text-xs text-[#7C4D63]">
                  Mijoz: <strong className="text-[#3D1528]">{activeQuote.customerName}</strong> ·{' '}
                  {activeQuote.telegramUsername || activeQuote.customerPhone || 'Telefon kiritilmagan'}
                </div>
                <button
                  type="button"
                  onClick={() => handleSendTelegram(activeQuote.id)}
                  disabled={sendingId === activeQuote.id}
                  className="px-5 py-2.5 bg-[#C94A7C] hover:bg-[#B03968] text-white font-semibold text-sm rounded-xl flex items-center gap-2 transition shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  {sendingId === activeQuote.id ? 'Yuborilmoqda...' : 'Yuborish (Telegram)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Selected Offer Markup Modal / Profit Calculator */}
      {selectedOffer && pricingPreview && (
        <div className="fixed inset-0 z-50 bg-rose-950/25 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateQuote}
            className="bg-white border border-[#FBCFE8] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-[#C94A7C]">
                  {selectedOffer.operatorName} · {selectedOffer.airline} ({selectedOffer.flightNumber || 'Charter'})
                </span>
                <h3 className="text-lg font-bold text-[#3D1528]">{selectedOffer.hotelName}</h3>
                <p className="text-xs text-[#7C4D63]">
                  {selectedOffer.country} · {selectedOffer.resort} · {selectedOffer.nights} kecha · {selectedOffer.board}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOffer(null)}
                className="text-sm font-semibold text-[#7C4D63] hover:text-[#3D1528]"
              >
                Yopish
              </button>
            </div>

            <div className="space-y-2 bg-[#FFF5F8] p-3.5 rounded-xl border border-[#FBCFE8]">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] text-[#7C4D63]">Operator narxi</div>
                  <div className="text-base font-bold font-mono text-[#3D1528]">${pricingPreview.netPriceUsd}</div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#C94A7C]">Ustama ($)</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={markupUsd}
                    onChange={(e) => setMarkupUsd(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full mt-0.5 px-2.5 py-1 bg-white border border-[#F472B6] rounded-lg text-sm font-mono font-bold text-[#3D1528]"
                  />
                </div>
                <div>
                  <div className="text-[11px] text-[#7C4D63]">Mijozga narx</div>
                  <div className="text-base font-bold font-mono text-emerald-700">${pricingPreview.totalPriceUsd}</div>
                  <div className="text-[10px] font-mono text-[#6E3550]">
                    Foyda: {formatMoney(pricingPreview.markupUzs, 'UZS')}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-[#7C4D63] mr-1">Tez ustama:</span>
                {[30, 50, 90, 150, 250].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMarkupUsd(preset)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border transition ${
                      markupUsd === preset
                        ? 'bg-[#C94A7C] text-white border-[#C94A7C]'
                        : 'bg-white text-[#6E3550] border-[#FBCFE8] hover:bg-[#FCE7F3]'
                    }`}
                  >
                    +${preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Liddan tanlash</label>
                <select
                  value={targetLeadId}
                  onChange={(e) => handleSelectLead(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                >
                  <option value="">— Lid tanlanmagan —</option>
                  {data.leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.fullName} ({l.source})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Yoki bazadagi mijoz</label>
                <select
                  value={targetCustomerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                >
                  <option value="">— Mijoz tanlanmagan —</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Mijoz ismi *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nigora Rahimova"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Telefon</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+99890..."
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-mono text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Telegram @username</label>
                <input
                  type="text"
                  value={telegramUsername}
                  onChange={(e) => setTelegramUsername(e.target.value)}
                  placeholder="@username"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedOffer(null)}
                className="px-4 py-2 border border-[#FBCFE8] text-[#6E3550] rounded-xl text-sm font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={savingQuote}
                className="px-5 py-2 bg-[#C94A7C] hover:bg-[#B03968] text-white rounded-xl text-sm font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {savingQuote ? 'Saqlanmoqda...' : 'Qo‘shish'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Search Results List */}
      <div className="bg-white border border-[#FBCFE8] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-[#FBCFE8] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#3D1528]">
            Topilgan tur-paket va aviachiptalar ({displayedOffers.length} ta taklif)
          </h2>
          <span className="text-xs text-[#7C4D63]">
            {packageCount} ta paket · {ticketCount} ta charter/avia bilet
          </span>
        </div>

        <div className="divide-y divide-[#FCE7F3]">
          {displayedOffers.map((offer) => {
            const isTicket = offer.offerKind === 'ticket';
            const isCheapest = offer.netPriceUsd === cheapestPriceUsd;
            const isCompared = compareIds.includes(offer.id);
            return (
              <div
                key={offer.id}
                className="p-4 hover:bg-[#FFF9FB] transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <img
                    src={offer.imageUrl}
                    alt={offer.hotelName}
                    className="w-24 h-20 object-cover rounded-xl border border-[#FBCFE8] shrink-0"
                  />
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#FCE7F3] text-[#9D174D]">
                        {offer.operatorName}
                      </span>
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-md inline-flex items-center gap-1 ${
                          isTicket
                            ? 'bg-rose-50 text-[#9D174D] border border-pink-200'
                            : 'bg-[#FFF5F8] text-[#6E3550] border border-[#FBCFE8]'
                        }`}
                      >
                        {isTicket ? (
                          <>
                            <Ticket className="w-3 h-3" />
                            Aviachipta · {offer.charterType || 'Charter'}
                          </>
                        ) : (
                          <>
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                            {offer.stars}★ · {offer.board}
                          </>
                        )}
                      </span>
                      {isCheapest && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                          <Flame className="w-3 h-3" />
                          Eng arzon
                        </span>
                      )}
                      {offer.seatsLeft && offer.seatsLeft <= 4 && (
                        <span className="text-[11px] font-semibold text-amber-700">
                          Oxirgi {offer.seatsLeft} joy
                        </span>
                      )}
                      <span className="text-xs text-[#7C4D63]">{offer.resort}</span>
                    </div>

                    <h3 className="text-base font-bold text-[#3D1528] flex items-center gap-1.5">
                      {isTicket ? (
                        <Plane className="w-4 h-4 text-[#C94A7C]" />
                      ) : (
                        <Hotel className="w-4 h-4 text-[#C94A7C]" />
                      )}
                      {offer.hotelName}
                    </h3>

                    <div className="text-xs text-[#6E3550] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="flex items-center gap-1 font-medium">
                        <Plane className="w-3.5 h-3.5 text-[#C94A7C]" />
                        {offer.airline} {offer.flightNumber ? `(${offer.flightNumber})` : ''} · {offer.departureDate} → {offer.returnDate} ({offer.nights} kecha)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Luggage className="w-3.5 h-3.5 text-[#7C4D63]" />
                        {offer.baggage || '23 kg bagaj'}
                      </span>
                      <span>
                        {offer.adults} katta{offer.children > 0 ? ` + ${offer.children} bola` : ''}
                      </span>
                      {!isTicket && <span>Transfer + Sug‘urta kiritilgan</span>}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
                  <div className="text-left lg:text-right mr-1">
                    <div className="text-xl font-bold font-mono text-[#3D1528] tabular-nums">
                      {formatMoney(offer.netPriceUsd, 'USD')}
                    </div>
                    <div className="text-[11px] text-[#7C4D63]">
                      {isTicket ? 'Bilet narxi (borish-qaytish)' : 'Turoperator narxi'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCompare(offer.id)}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border transition ${
                      isCompared
                        ? 'bg-[#FCE7F3] text-[#9D174D] border-[#C94A7C]'
                        : 'bg-white text-[#6E3550] border-[#FBCFE8] hover:bg-[#FFF5F8]'
                    }`}
                  >
                    {isCompared ? 'Taqqoslashda' : '+ Taqqoslash'}
                  </button>
                  <a
                    href={offer.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="YouTube videolar"
                    className="p-2 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                  >
                    <Youtube className="w-4 h-4" />
                  </a>
                  <a
                    href={offer.googleImagesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Google rasmlar"
                    className="p-2 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] text-[#9D174D] hover:bg-[#FCE7F3]"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => openSelectOffer(offer)}
                    className="px-4 py-2 bg-[#C94A7C] hover:bg-[#B03968] text-white text-sm font-semibold rounded-xl transition shadow-xs"
                  >
                    Tanlash
                  </button>
                </div>
              </div>
            );
          })}
          {displayedOffers.length === 0 && (
            <div className="p-8 text-center text-sm text-[#7C4D63]">
              Tanlangan filtrlar bo‘yicha taklif topilmadi. Filtrlarni kengaytirib qayta qidiring.
            </div>
          )}
        </div>
      </div>

      {/* Previously Created Quotes Table */}
      {tourQuotes.length > 0 && (
        <div className="bg-white border border-[#FBCFE8] rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-[#FBCFE8]">
            <h2 className="text-base font-bold text-[#3D1528]">
              Saqlangan tur-paket va bilet takliflari ({tourQuotes.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FFF5F8] text-xs text-[#6E3550]">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Mijoz</th>
                  <th className="text-left px-4 py-3 font-semibold">Mehmonxona / Bilet & Operator</th>
                  <th className="text-left px-4 py-3 font-semibold">Sana / Reys</th>
                  <th className="text-right px-4 py-3 font-semibold">Net + Ustama</th>
                  <th className="text-right px-4 py-3 font-semibold">Mijoz narxi</th>
                  <th className="text-right px-4 py-3 font-semibold">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FCE7F3]">
                {tourQuotes.map((q) => (
                  <tr key={q.id} className="hover:bg-[#FFF9FB]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#3D1528]">{q.customerName}</div>
                      <div className="text-xs text-[#7C4D63]">{q.telegramUsername || q.customerPhone || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#3D1528]">{q.hotelName}</div>
                      <div className="text-xs text-[#C94A7C]">{q.operatorName} · {q.country}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6E3550] font-mono">
                      <div>{q.departureDate} ({q.nights} kecha)</div>
                      <div className="text-[11px] text-[#7C4D63]">{q.airline} {q.flightNumber || ''}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#6E3550]">
                      ${q.netPriceUsd} + ${q.markupUsd}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#3D1528]">
                      ${q.totalPriceUsd}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveQuote(q)}
                          className="px-2.5 py-1.5 border border-[#FBCFE8] rounded-lg text-xs font-semibold text-[#6E3550] hover:bg-[#FFF5F8]"
                        >
                          Ko‘rish
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendTelegram(q.id)}
                          disabled={sendingId === q.id}
                          className="px-3 py-1.5 bg-[#C94A7C] hover:bg-[#B03968] text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          {q.sentViaTelegram ? 'Qayta yuborish' : 'Yuborish'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Manual Tour / Ticket Entry Modal */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-rose-950/25 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveManualQuote}
            className="bg-white border border-[#FBCFE8] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#3D1528]">Qo‘lda tur-paket yoki aviachipta qo‘shish</h3>
                <p className="text-xs text-[#7C4D63]">
                  Katalogdan tashqari maxsus mehmonxona, charter yoki aviachipta taklifini qo‘lda kiriting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="p-1.5 rounded-lg text-[#7C4D63] hover:text-[#3D1528] hover:bg-[#FFF5F8]"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMKind('package');
                  if (mBoard === 'RO') setMBoard('AI');
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition ${
                  mKind === 'package' ? 'bg-[#C94A7C] text-white shadow-xs' : 'text-[#6E3550]'
                }`}
              >
                Tur-paket (Mehmonxona + Reys)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMKind('ticket');
                  setMBoard('RO');
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition ${
                  mKind === 'ticket' ? 'bg-[#C94A7C] text-white shadow-xs' : 'text-[#6E3550]'
                }`}
              >
                Faqat Aviachipta / Charter
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Turoperator *</label>
                <input
                  type="text"
                  list="uz-tour-operators"
                  required
                  value={mOperator}
                  onChange={(e) => setMOperator(e.target.value)}
                  placeholder="Selfie Travel"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Davlat *</label>
                <input
                  type="text"
                  list="uz-tour-countries"
                  required
                  value={mCountry}
                  onChange={(e) => setMCountry(e.target.value)}
                  placeholder="Turkiya"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Kurort / Shahar</label>
                <input
                  type="text"
                  value={mResort}
                  onChange={(e) => setMResort(e.target.value)}
                  placeholder="Kemer / Dubay / Jidda"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">
                  {mKind === 'ticket' ? 'Yo‘nalish / Aviachipta nomi *' : 'Mehmonxona nomi *'}
                </label>
                <input
                  type="text"
                  required
                  value={mHotelName}
                  onChange={(e) => setMHotelName(e.target.value)}
                  placeholder={mKind === 'ticket' ? 'Toshkent ↔ Istanbul (HY-271)' : 'Rixos Sungate 5★'}
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
              {mKind === 'package' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#6E3550] mb-1">Yulduz</label>
                    <select
                      value={mStars}
                      onChange={(e) => setMStars(Number(e.target.value) as 3 | 4 | 5)}
                      className="w-full px-2.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                    >
                      <option value={5}>5★</option>
                      <option value={4}>4★</option>
                      <option value={3}>3★</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6E3550] mb-1">Ovqat</label>
                    <select
                      value={mBoard}
                      onChange={(e) => setMBoard(e.target.value as TourPackageOffer['board'])}
                      className="w-full px-2.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                    >
                      <option value="UAI">UAI</option>
                      <option value="AI">AI</option>
                      <option value="FB">FB</option>
                      <option value="HB">HB</option>
                      <option value="BB">BB</option>
                      <option value="RO">RO</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#6E3550] mb-1">Klass</label>
                  <input
                    type="text"
                    value={mRoomType}
                    onChange={(e) => setMRoomType(e.target.value)}
                    placeholder="Ekonom / Biznes"
                    className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Uchish shahri</label>
                <input
                  type="text"
                  list="uz-departure-cities"
                  value={mDepCity}
                  onChange={(e) => setMDepCity(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Uchish sanasi</label>
                <input
                  type="date"
                  value={mDepDate}
                  onChange={(e) => setMDepDate(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Qaytish sanasi</label>
                <input
                  type="date"
                  value={mRetDate}
                  onChange={(e) => setMRetDate(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs text-[#3D1528]"
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E3550] mb-1">Kecha</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={mNights}
                    onChange={(e) => setMNights(Number(e.target.value) || 0)}
                    className="w-full px-1.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs font-mono text-[#3D1528]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E3550] mb-1">Katta</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={mAdults}
                    onChange={(e) => setMAdults(Number(e.target.value) || 1)}
                    className="w-full px-1.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs font-mono text-[#3D1528]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E3550] mb-1">Bola</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={mChildren}
                    onChange={(e) => setMChildren(Number(e.target.value) || 0)}
                    className="w-full px-1.5 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs font-mono text-[#3D1528]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Aviakompaniya</label>
                <input
                  type="text"
                  value={mAirline}
                  onChange={(e) => setMAirline(e.target.value)}
                  placeholder="Centrum Air / Uzbekistan Airways"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Reys raqami</label>
                <input
                  type="text"
                  value={mFlightNum}
                  onChange={(e) => setMFlightNum(e.target.value)}
                  placeholder="HY-271"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs font-mono text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Bagaj</label>
                <input
                  type="text"
                  value={mBaggage}
                  onChange={(e) => setMBaggage(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-xs text-[#3D1528]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-[#FFF5F8] p-3.5 rounded-xl border border-[#FBCFE8]">
              <div>
                <label className="block text-[11px] font-semibold text-[#6E3550] mb-1">Operator narxi ($)</label>
                <input
                  type="number"
                  min={0}
                  value={mNetUsd}
                  onChange={(e) => setMNetUsd(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#FBCFE8] rounded-lg text-sm font-mono font-bold text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#C94A7C] mb-1">Ustama ($)</label>
                <input
                  type="number"
                  min={0}
                  value={mMarkupUsd}
                  onChange={(e) => setMMarkupUsd(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#F472B6] rounded-lg text-sm font-mono font-bold text-[#3D1528]"
                />
              </div>
              <div>
                <div className="text-[11px] text-[#7C4D63]">Mijozga yakuniy narx</div>
                <div className="text-lg font-bold font-mono text-emerald-700">${manualPricingPreview.totalPriceUsd}</div>
                <div className="text-[10px] font-mono text-[#6E3550]">
                  {formatMoney(manualPricingPreview.totalPriceUzs, 'UZS')}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Liddan tanlash</label>
                <select
                  value={targetLeadId}
                  onChange={(e) => handleSelectLead(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                >
                  <option value="">— Lid tanlanmagan —</option>
                  {data.leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.fullName} ({l.source})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Yoki bazadagi mijoz</label>
                <select
                  value={targetCustomerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                >
                  <option value="">— Mijoz tanlanmagan —</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Mijoz ismi *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Malika Karimova"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Telefon</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+99890..."
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm font-mono text-[#3D1528]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E3550] mb-1">Telegram @username</label>
                <input
                  type="text"
                  value={telegramUsername}
                  onChange={(e) => setTelegramUsername(e.target.value)}
                  placeholder="@username"
                  className="w-full px-3 py-2 bg-[#FFF5F8] border border-[#FBCFE8] rounded-xl text-sm text-[#3D1528]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="px-4 py-2 border border-[#FBCFE8] text-[#6E3550] rounded-xl text-sm font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={savingManual}
                className="px-5 py-2 bg-[#C94A7C] hover:bg-[#B03968] text-white rounded-xl text-sm font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {savingManual ? 'Saqlanmoqda...' : 'Taklifni saqlash'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Calendar,
  Globe,
  HeartHandshake,
  KeyRound,
  Package,
  Plane,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  computeCustomerRfmProfiles,
  computeFinanceSummary,
  computeMonthRevenueForecast,
  formatMoney,
} from '../lib/crmRules.ts';
import type { CrmDatabaseState } from '../types/crm.ts';
import {
  BusinessShareDonut,
  CustomerFlowChart,
  RevenueComparisonChart,
  type ChartBucket,
} from './Charts.tsx';

type Period = 'today' | 'week' | 'month' | 'year';

interface SuperDashboardProps {
  data: CrmDatabaseState;
  onNavigate: (tab: string) => void;
  canManageCredentials?: boolean;
}

export const SuperDashboard: React.FC<SuperDashboardProps> = ({
  data,
  onNavigate,
  canManageCredentials = false,
}) => {
  const [period, setPeriod] = useState<Period>('month');
  const currency = data.settings.currency;
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);
  const yearPrefix = today.slice(0, 4);

  const todaySummary = useMemo(
    () =>
      computeFinanceSummary(
        data.appointments,
        data.tickets,
        data.sales,
        data.expenses,
        today,
        data.websiteOrders || [],
      ),
    [data, today],
  );

  const periodPrefix =
    period === 'today' ? today : period === 'month' ? monthPrefix : period === 'year' ? yearPrefix : undefined;

  const periodSummary = useMemo(
    () =>
      computeFinanceSummary(
        data.appointments,
        data.tickets,
        data.sales,
        data.expenses,
        periodPrefix,
        data.websiteOrders || [],
      ),
    [data, periodPrefix],
  );

  const monthForecast = useMemo(
    () =>
      computeMonthRevenueForecast(
        data.appointments,
        data.tickets,
        data.sales,
        data.expenses,
        today,
        data.websiteOrders || [],
      ),
    [data, today],
  );

  const rfmSummary = useMemo(() => {
    const profiles = computeCustomerRfmProfiles(
      data.customers,
      data.appointments,
      data.tickets,
      data.sales,
      today,
    );
    const atRisk = profiles.filter((p) => p.churnRisk === 'high' || p.churnRisk === 'medium');
    const vipCount = profiles.filter((p) => p.segment === 'VIP Faol').length;
    return {
      profiles,
      atRiskCount: atRisk.length,
      highRiskCount: profiles.filter((p) => p.churnRisk === 'high').length,
      vipCount,
      topAtRiskNames: atRisk
        .slice(0, 3)
        .map((p) => data.customers.find((c) => c.id === p.customerId)?.fullName)
        .filter(Boolean),
    };
  }, [data, today]);

  const clinicClientsCount = useMemo(
    () => new Set(data.appointments.map((a) => a.customerId)).size,
    [data.appointments],
  );
  const travelPassengersCount = useMemo(
    () => new Set(data.tickets.map((t) => t.customerId)).size,
    [data.tickets],
  );
  const storeBuyersCount = useMemo(
    () => new Set(data.sales.map((s) => s.customerId)).size,
    [data.sales],
  );

  const todayAppointmentsCount = data.appointments.filter(
    (a) => a.date === today && a.status !== 'cancelled',
  ).length;
  const activeStaffCount = data.staff.filter((s) => s.active).length;
  const openInquiriesCount = data.communications.filter((c) => c.status !== 'closed').length;
  const newOrdersCount =
    data.tickets.filter((t) => t.createdAt.startsWith(today)).length +
    data.sales.filter((s) => s.createdAt.startsWith(today)).length;
  const aiLeadsCount = (data.leads || []).filter((l) => l.source === 'AI Maslahatchi').length;

  const chartBuckets: ChartBucket[] = useMemo(() => {
    const countUniqueCustomers = (prefix: string) => {
      const ids = new Set<string>();
      for (const a of data.appointments) {
        if (a.status !== 'cancelled' && a.date.startsWith(prefix)) ids.add(a.customerId);
      }
      for (const s of data.sales) {
        if (s.createdAt.startsWith(prefix)) ids.add(s.customerId);
      }
      for (const t of data.tickets) {
        if (t.status !== 'cancelled' && t.createdAt.startsWith(prefix)) ids.add(t.customerId);
      }
      return ids.size;
    };

    const daysCount = period === 'today' ? 1 : period === 'week' ? 7 : period === 'month' ? 6 : 6;
    const buckets: ChartBucket[] = [];

    if (period === 'year') {
      const monthNames = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
      for (let i = 5; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const prefix = d.toISOString().slice(0, 7);
        const s = computeFinanceSummary(data.appointments, data.tickets, data.sales, data.expenses, prefix, data.websiteOrders || []);
        buckets.push({
          label: monthNames[d.getMonth()],
          clinic: s.clinicRevenue,
          travel: s.aviaCommission,
          store: s.storeRevenue,
          debt: s.totalDebt,
          customersCount: countUniqueCustomers(prefix),
        });
      }
      return buckets;
    }

    const stepDays = period === 'month' ? 5 : 1;
    for (let i = daysCount - 1; i >= 0; i--) {
      const endTs = Date.now() - i * stepDays * 86400000;
      const endDateStr = new Date(endTs).toISOString().slice(0, 10);
      if (period !== 'month') {
        const s = computeFinanceSummary(data.appointments, data.tickets, data.sales, data.expenses, endDateStr, data.websiteOrders || []);
        buckets.push({
          label: endDateStr.slice(5),
          clinic: s.clinicRevenue,
          travel: s.aviaCommission,
          store: s.storeRevenue,
          debt: s.totalDebt,
          customersCount: countUniqueCustomers(endDateStr),
        });
      } else {
        let clinic = 0;
        let travel = 0;
        let store = 0;
        let debt = 0;
        const custSet = new Set<string>();
        for (let offset = 0; offset < stepDays; offset++) {
          const dayStr = new Date(endTs - offset * 86400000).toISOString().slice(0, 10);
          const s = computeFinanceSummary(data.appointments, data.tickets, data.sales, data.expenses, dayStr, data.websiteOrders || []);
          clinic += s.clinicRevenue;
          travel += s.aviaCommission;
          store += s.storeRevenue;
          debt += s.totalDebt;
          for (const a of data.appointments) {
            if (a.status !== 'cancelled' && a.date === dayStr) custSet.add(a.customerId);
          }
          for (const sl of data.sales) {
            if (sl.createdAt.startsWith(dayStr)) custSet.add(sl.customerId);
          }
          for (const tk of data.tickets) {
            if (tk.status !== 'cancelled' && tk.createdAt.startsWith(dayStr)) custSet.add(tk.customerId);
          }
        }
        buckets.push({
          label: endDateStr.slice(5),
          clinic,
          travel,
          store,
          debt,
          customersCount: custSet.size,
        });
      }
    }
    return buckets;
  }, [data, period]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50">
            Feya Business CRM .uz — Boshqaruv Markazi
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Kosmetologiya klinikasi, do‘kon savdosi, nasiya qarzdorligi va mijozlar oqimi tahlili
          </p>
        </div>

        <div
          role="group"
          aria-label="Statistika davri"
          className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 self-start"
        >
          {(
            [
              ['today', 'Kunlik'],
              ['week', 'Haftalik'],
              ['month', 'Oylik'],
              ['year', 'Yillik'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                period === key
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs font-medium text-[#7D5A68] dark:text-pink-200/75">
            Umumiy tushum ({period === 'today' ? 'Bugun' : period === 'week' ? 'Hafta' : period === 'month' ? 'Oy' : 'Yil'})
          </div>
          <div className="mt-2 text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {formatMoney(periodSummary.totalRevenue, currency)}
          </div>
          <div className="mt-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Klinika + Do‘kon + Avia komissiya
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs font-medium text-[#7D5A68] dark:text-pink-200/75">
            Nasiya qarzdorlik (Klinika + Do‘kon + Sayt)
          </div>
          <div className="mt-2 text-2xl font-display font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(periodSummary.totalDebt, currency)}
          </div>
          <div className="mt-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Xarajatlar: {formatMoney(periodSummary.totalExpenses, currency)}
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs font-medium text-[#7D5A68] dark:text-pink-200/75">
            Sof daromad (To‘lovlar asosida)
          </div>
          <div
            className={`mt-2 text-2xl font-display font-bold font-mono tabular-nums ${
              periodSummary.netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatMoney(periodSummary.netProfit, currency)}
          </div>
          <div className="mt-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Avia aylanmasi: {formatMoney(periodSummary.aviaGrossSales, currency)}
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs font-medium text-[#7D5A68] dark:text-pink-200/75">
            Bugungi operatsiyalar
          </div>
          <div className="mt-2 text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {todayAppointmentsCount} qabul · {newOrdersCount} chek
          </div>
          <div className="mt-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Faol xodim: {activeStaffCount} · Murojaat: {openInquiriesCount}
          </div>
        </div>
      </div>

      {/* Smart CRM Intelligence Strip: Revenue Forecast + RFM Churn Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                <TrendingUp className="w-4 h-4 text-[#C94A7C]" />
                Oy Oxiri Daromad Prognozi ({monthForecast.monthPrefix})
              </span>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline inline-flex items-center gap-1"
              >
                Moliya <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-3">
              <span className="text-2xl font-display font-bold font-mono tabular-nums text-[#9D174D] dark:text-pink-300">
                {formatMoney(monthForecast.projectedTotal, currency)}
              </span>
              <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                kunlik sur’at: {formatMoney(monthForecast.dailyRunRate, currency)} / kun
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs pt-3 border-t border-pink-100 dark:border-pink-900/50">
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Yig‘ildi ({monthForecast.daysElapsed}-kun)</div>
                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatMoney(monthForecast.collectedMtd, currency)}
                </div>
              </div>
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Rejadagi qabullar</div>
                <div className="font-mono font-semibold text-[#2B1622] dark:text-rose-50">
                  {formatMoney(monthForecast.scheduledPipeline, currency)}
                </div>
              </div>
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Oylik xarajat</div>
                <div className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                  {formatMoney(monthForecast.expensesMtd, currency)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                <HeartHandshake className="w-4 h-4 text-[#C94A7C]" />
                VIP Qaytarish Radari (RFM Tahlil)
              </span>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline inline-flex items-center gap-1"
              >
                Mijozlarga o‘tish <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-3">
              <span className="text-2xl font-display font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {rfmSummary.atRiskCount} ta mijoz
              </span>
              <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                25+ kundan beri tashrif yo‘q · VIP faollar: {rfmSummary.vipCount} ta
              </span>
            </div>
            <p className="mt-3 pt-3 border-t border-pink-100 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/80">
              {rfmSummary.topAtRiskNames.length > 0
                ? `Tezkor qaytarish tavsiyasi: ${rfmSummary.topAtRiskNames.join(', ')} — «Mijozlar» bo‘limidan 1 bosishda VIP taklif vazifasi oching.`
                : 'Barcha faol mijozlar muntazam tashrif buyurmoqda. Yo‘qotish xavfi yo‘q.'}
            </p>
          </div>
        </div>
      </div>

      {/* 24/7 AI Maslahatchi & Voronka Banner */}
      <div className="rounded-xl bg-gradient-to-r from-[#FFF0F5] via-white to-[#FCE7F3] dark:from-[#2B1520] dark:via-[#22131B] dark:to-[#2B1520] text-[#2B1622] dark:text-rose-50 border border-pink-200 dark:border-pink-900/60 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/60 border border-pink-200 dark:border-pink-800 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-[#C94A7C] dark:text-pink-300" />
          </div>
          <div>
            <h2 className="text-sm font-display font-bold text-[#2B1622] dark:text-rose-50">
              24/7 AI Maslahatchi (O‘zbekcha / Ruscha) va Avto-yozuv
            </h2>
            <p className="mt-0.5 text-xs text-[#6E3550] dark:text-pink-200/80">
              AI tunda ham mijozlarga javob beradi va tayyor lidlarni sotuv voronkasiga saqlaydi. Hozir voronkada{' '}
              <span className="font-mono font-semibold text-[#9D174D] dark:text-pink-300">{aiLeadsCount} ta</span> AI lidi mavjud.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('ai')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition shadow-xs"
          >
            AI Simulyatorni ochish
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-[#12090E] border border-pink-200 dark:border-pink-800 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 px-3.5 py-2 text-xs font-semibold text-[#9D174D] dark:text-pink-200 whitespace-nowrap transition"
          >
            Voronka (Kanban)
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Three Business Modules Comparison Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                <Sparkles className="w-4 h-4 text-[#C94A7C]" />
                Go‘zallik Klinikasi
              </span>
              <button
                type="button"
                onClick={() => onNavigate('clinic')}
                className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline inline-flex items-center gap-1"
              >
                Ochish <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Klinika mijozlari</div>
                <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {clinicClientsCount}
                </div>
              </div>
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Bugungi tushum</div>
                <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(todaySummary.clinicRevenue, currency)}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-pink-100 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 flex flex-wrap items-center justify-between gap-2">
            <span>Bugungi qabullar: {todayAppointmentsCount}</span>
            <span>Qarz: {formatMoney(todaySummary.clinicDebt, currency)}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Kosmetika Do‘koni (POS)
              </span>
              <button
                type="button"
                onClick={() => onNavigate('store')}
                className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline inline-flex items-center gap-1"
              >
                Ochish <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Do‘kon xaridorlari</div>
                <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {storeBuyersCount}
                </div>
              </div>
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Bugungi savdo</div>
                <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(todaySummary.storeRevenue, currency)}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-pink-100 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 flex flex-wrap items-center justify-between gap-2">
            <span>Faol mahsulot: {data.products.filter((p) => p.active).length}</span>
            <span className="text-amber-600 dark:text-amber-400">
              Kam qolgan: {data.products.filter((p) => p.stockQty <= p.lowStockThreshold).length}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                <Plane className="w-4 h-4 text-[#C94A7C]" />
                Avia Kassa
              </span>
              <button
                type="button"
                onClick={() => onNavigate('travel')}
                className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline inline-flex items-center gap-1"
              >
                Ochish <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Jami yo‘lovchilar</div>
                <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {travelPassengersCount}
                </div>
              </div>
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Bugungi komissiya</div>
                <div className="mt-0.5 text-lg font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {formatMoney(todaySummary.aviaCommission, currency)}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-pink-100 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 flex flex-wrap items-center justify-between gap-2">
            <span>Chipta savdo: {formatMoney(todaySummary.aviaGrossSales, currency)}</span>
            <span>Chiptalar: {data.tickets.length}</span>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-display font-semibold text-[#2B1622] dark:text-rose-50">
              Daromad va Qarzdorlik dinamikasi
            </h2>
            <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">
              Real ma’lumotlar asosida
            </span>
          </div>
          <RevenueComparisonChart buckets={chartBuckets} currency={currency} />
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <h2 className="text-base font-display font-semibold text-[#2B1622] dark:text-rose-50 mb-4">
            Muolaja va Mahsulot savdosi ulushi
          </h2>
          <BusinessShareDonut
            clinic={periodSummary.clinicRevenue}
            travel={periodSummary.aviaCommission}
            store={periodSummary.storeRevenue}
            currency={currency}
          />
        </div>
      </div>

      {/* Customer Flow Chart */}
      <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-display font-semibold text-[#2B1622] dark:text-rose-50">
            Mijozlar oqimi (Faol tashrif va xaridlar soni)
          </h2>
          <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">
            Jami baza: {data.customers.length} mijoz
          </span>
        </div>
        <CustomerFlowChart buckets={chartBuckets} />
      </div>

      {/* Quick Operational Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#C94A7C]" />
              Yaqin qabullar
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('clinic')}
              className="text-xs text-[#9D174D] dark:text-pink-300 hover:underline"
            >
              Barchasi
            </button>
          </div>
          {data.appointments.length === 0 ? (
            <p className="text-sm text-[#7D5A68] py-6 text-center">Qabullar mavjud emas</p>
          ) : (
            <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-sm">
              {data.appointments.slice(0, 5).map((a) => {
                const cust = data.customers.find((c) => c.id === a.customerId);
                const srv = data.clinicServices.find((s) => s.id === a.serviceId);
                return (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-[#2B1622] dark:text-rose-50">
                        {cust?.fullName || 'Mijoz'}
                      </div>
                      <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                        {srv?.name || 'Xizmat'} · {a.date} {a.time}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs">
                      <div className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {formatMoney(a.paidAmount, currency)}
                      </div>
                      <div className="text-[#7D5A68] dark:text-pink-200/75">{a.status}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
              <Users className="w-4 h-4 text-[#C94A7C]" />
              So‘nggi faollik va audit
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs text-[#9D174D] dark:text-pink-300 hover:underline"
            >
              Mijozlar bazasi
            </button>
          </div>
          <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-sm">
            {data.auditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <div>
                  <div className="text-[#2B1622] dark:text-rose-50 font-medium">
                    {log.summary}
                  </div>
                  <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                    {log.actorName} · {log.action}
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#7D5A68] dark:text-pink-200/70 shrink-0">
                  {log.createdAt.slice(11, 16)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Website Inquiries & Sales Overview */}
      <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#C94A7C]" />
            <h2 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50">
              Web-sayt arizalari va sotuvlari (feya-beautiy-derma-uz.shipnative.uz)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('website')}
            className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline inline-flex items-center gap-1"
          >
            Barchasini ochish <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {(data.websiteOrders || []).length === 0 ? (
          <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 py-4 text-center">
            Saytdan kelgan arizalar va onlayn sotuvlar shu yerda ko‘rinadi.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(data.websiteOrders || []).slice(0, 3).map((ord) => (
              <div
                key={ord.id}
                className="rounded-lg border border-pink-200/70 dark:border-pink-900/50 bg-[#FFF5F8] dark:bg-[#12090E] p-3.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#2B1622] dark:text-rose-50 truncate">
                    {ord.customerName}
                  </span>
                  <span
                    className={
                      ord.type === 'sale'
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-[#9D174D] dark:text-pink-300 font-medium'
                    }
                  >
                    {ord.type === 'sale' ? 'Sotuv' : 'Ariza'}
                  </span>
                </div>
                <div className="text-[#5A3446] dark:text-pink-100/80 truncate">
                  {ord.productOrService}
                </div>
                <div className="flex items-center justify-between text-[#7D5A68] dark:text-pink-200/75 font-mono pt-1">
                  <span>{ord.phone}</span>
                  <span className="font-semibold text-[#2B1622] dark:text-rose-50">
                    {ord.amount > 0 ? formatMoney(ord.amount, currency) : ord.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Super Admin Staff Credential Issuance Quick Access */}
      {canManageCredentials && (() => {
        const employees = data.staff.filter((s) => s.id !== 'st_super');
        const issuedCount = employees.filter((s) => s.hasPassword).length;
        const pendingCount = employees.length - issuedCount;
        return (
          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 flex items-center justify-center text-[#9D174D] dark:text-pink-300 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                  Xodimlarga login va parol berish (Super Admin nazorati)
                </h2>
                <p className="mt-0.5 text-xs text-[#7D5A68] dark:text-pink-200/75">
                  Jami xodimlar: {employees.length} ta · Login/parol berilgan: {issuedCount} ta · Kutayotgan: {pendingCount} ta
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap self-start sm:self-center"
            >
              Login / Parol berish <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}
    </div>
  );
};

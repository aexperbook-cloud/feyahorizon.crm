import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Calculator,
  CreditCard,
  Download,
  Landmark,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  buildCsvDocument,
  calculateStaffPayroll,
  collectUnifiedDebts,
  computeDailyRegisterExpectation,
  computeFinanceSummary,
  computeMonthRevenueForecast,
  computeShiftClosingVariance,
  formatMoney,
  readApiJson,
} from '../lib/crmRules.ts';
import { ROLE_LABELS } from '../lib/i18n.ts';
import type { CrmDatabaseState } from '../types/crm.ts';

interface FinanceViewProps {
  data: CrmDatabaseState;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}

interface DebtorRow {
  kind: 'clinic' | 'store' | 'website';
  id: string;
  websiteOrderId?: string;
  customerName: string;
  phone: string;
  telegramUsername?: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  debt: number;
  dueDate: string;
  daysUntilDue: number;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  data,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'ledger' | 'nasiya' | 'payroll'>('ledger');
  const [period, setPeriod] = useState<'all' | 'today' | 'month' | 'year'>('all');
  const [showExpModal, setShowExpModal] = useState(false);
  const [showZModal, setShowZModal] = useState(false);
  const [eModule, setEModule] = useState<'clinic' | 'travel' | 'store' | 'general'>('general');
  const [eTitle, setETitle] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState(new Date().toISOString().slice(0, 10));

  const [zDate, setZDate] = useState(new Date().toISOString().slice(0, 10));
  const [zActualCash, setZActualCash] = useState('');
  const [zNote, setZNote] = useState('');

  // Nasiya Debt Payment Modal
  const [payingDebt, setPayingDebt] = useState<DebtorRow | null>(null);
  const [debtPayAmount, setDebtPayAmount] = useState('');
  const [debtPayMethod, setDebtPayMethod] = useState<'cash' | 'card' | 'transfer'>('card');

  // Auto-reminders loading states
  const [syncingReminders, setSyncingReminders] = useState(false);
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);

  const currency = data.settings.currency;
  const today = new Date().toISOString().slice(0, 10);
  const datePrefix =
    period === 'today' ? today : period === 'month' ? today.slice(0, 7) : period === 'year' ? today.slice(0, 4) : undefined;

  const summary = useMemo(
    () =>
      computeFinanceSummary(
        data.appointments,
        data.tickets,
        data.sales,
        data.expenses,
        datePrefix,
        data.websiteOrders || [],
      ),
    [data, datePrefix],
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

  const debtors: DebtorRow[] = useMemo(() => {
    return collectUnifiedDebts(data, today).map((u) => ({
      kind: u.kind,
      id: u.entityId,
      websiteOrderId: u.websiteOrderId,
      customerName: u.customerName,
      phone: u.phone,
      telegramUsername: u.telegramUsername,
      title: u.title,
      totalAmount: u.totalAmount,
      paidAmount: u.paidAmount,
      debt: u.debtAmount,
      dueDate: u.dueDate,
      daysUntilDue: u.daysUntilDue,
    }));
  }, [data, today]);

  const payrollRows = useMemo(
    () => calculateStaffPayroll(data.staff, data.appointments, data.sales, datePrefix),
    [data.staff, data.appointments, data.sales, datePrefix],
  );

  const handlePayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingDebt) return;
    const endpoint =
      payingDebt.kind === 'clinic'
        ? `/api/crm/clinic/appointments/${payingDebt.id}/payments`
        : payingDebt.kind === 'website'
          ? `/api/crm/website-orders/${payingDebt.websiteOrderId || payingDebt.id}/payments`
          : `/api/crm/store/sales/${payingDebt.id}/payments`;
    const resp = await apiFetch(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        amount: Number(debtPayAmount) || 0,
        method: debtPayMethod,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'To‘lov kiritilmadi');
      return;
    }
    notify('success', 'Nasiya to‘lovi muvaffaqiyatli qabul qilindi');
    setPayingDebt(null);
    setDebtPayAmount('');
    await onRefresh();
  };

  const handleSyncReminders = async () => {
    setSyncingReminders(true);
    try {
      const resp = await apiFetch('/api/smartcrm/reminders/sync', { method: 'POST' });
      const parsed = await readApiJson<{ createdCount?: number }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Eslatmalarni sinxronlab bo‘lmadi');
        return;
      }
      notify(
        'success',
        parsed.data.createdCount
          ? `${parsed.data.createdCount} ta yangi avto-eslatma yaratildi`
          : 'Barcha eslatmalar dolzarb holatda',
      );
      await onRefresh();
    } finally {
      setSyncingReminders(false);
    }
  };

  const handleSendReminder = async (id: string) => {
    setSendingReminderId(id);
    try {
      const resp = await apiFetch(`/api/smartcrm/reminders/${id}/send`, { method: 'POST' });
      const parsed = await readApiJson<{ deliveredViaTelegram?: boolean }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Eslatma yuborilmadi');
        return;
      }
      notify(
        'success',
        parsed.data.deliveredViaTelegram
          ? 'Eslatma Telegram orqali yuborildi'
          : 'Eslatma yuborilgan deb belgilandi',
      );
      await onRefresh();
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/finance/expenses', {
      method: 'POST',
      body: JSON.stringify({
        module: eModule,
        title: eTitle,
        amount: Number(eAmount) || 0,
        date: eDate,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Xarajat saqlanmadi');
      return;
    }
    notify('success', 'Xarajat qayd etildi');
    setShowExpModal(false);
    setETitle('');
    setEAmount('');
    await onRefresh();
  };

  const registerExpectation = useMemo(
    () =>
      computeDailyRegisterExpectation(
        data.appointments,
        data.sales,
        data.expenses,
        zDate,
        data.websiteOrders || [],
      ),
    [data.appointments, data.sales, data.expenses, data.websiteOrders, zDate],
  );

  const openZReport = () => {
    setZActualCash(String(registerExpectation.expectedCash));
    setZNote('');
    setShowZModal(true);
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/finance/closings', {
      method: 'POST',
      body: JSON.stringify({
        date: zDate,
        actualCash: Number(zActualCash) || 0,
        note: zNote || undefined,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Z-hisobot yopilmadi');
      return;
    }
    notify('success', `${zDate} kungi smena kassasi yopildi`);
    setShowZModal(false);
    await onRefresh();
  };

  const handleDeleteExpense = async (id: string) => {
    const resp = await apiFetch(`/api/crm/finance/expenses/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      notify('success', 'Xarajat o‘chirildi');
      await onRefresh();
    }
  };

  const handleExportCsv = () => {
    const headers = ['Bo‘lim', 'Ko‘rsatkich', 'Summa'];
    const rows: (string | number)[][] = [
      ['Klinika', 'Yig‘ilgan daromad', summary.clinicRevenue],
      ['Klinika', 'Klinika nasiya qarzdorligi', summary.clinicDebt],
      ['Do‘kon', 'Kosmetika savdosi', summary.storeRevenue],
      ['Do‘kon', 'Do‘kon nasiya qarzdorligi', summary.storeDebt],
      ['Avia Kassa', 'Kompaniya sof komissiyasi', summary.aviaCommission],
      ['Umumiy', 'Jami nasiya qarzdorlik', summary.totalDebt],
      ['Umumiy', 'Operatsion tushum', summary.totalRevenue],
      ['Umumiy', 'Jami xarajatlar', summary.totalExpenses],
      ['Umumiy', 'Sof foyda', summary.netProfit],
    ];
    const csv = buildCsvDocument(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartcrm-moliya-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'CSV / Excel hisobot yuklab olindi');
  };

  const reminders = data.reminders || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <Landmark className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Moliya, Nasiya va Oylik KPI
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Daromad va xarajatlar, bo‘lib to‘lash qarzdorlari, 1 kun oldingi va 3 kunlik parvarish avto-eslatmalari hamda shifokor/sotuvchi oyligi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <Download className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            CSV / Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <Printer className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            PDF / Chop etish
          </button>
          <button
            type="button"
            onClick={openZReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <Calculator className="w-3.5 h-3.5" />
            Kunlik kassa (Z-Hisobot)
          </button>
          <button
            type="button"
            onClick={() => setShowExpModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Xarajat qo‘shish
          </button>
        </div>
      </div>

      {/* Sub-tabs & Period selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60">
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
              subTab === 'ledger'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
            }`}
          >
            Moliya & Z-Hisobot
          </button>
          <button
            type="button"
            onClick={() => setSubTab('nasiya')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
              subTab === 'nasiya'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
            }`}
          >
            Nasiya va Avto-eslatmalar ({debtors.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('payroll')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
              subTab === 'payroll'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
            }`}
          >
            Oylik va KPI ({payrollRows.length})
          </button>
        </div>

        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60">
          {(
            [
              ['all', 'Barcha davr'],
              ['today', 'Bugun'],
              ['month', 'Shu oy'],
              ['year', 'Shu yil'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPeriod(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                period === k
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {/* Financial Ledger Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Klinika tushumi</div>
          <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
            {formatMoney(summary.clinicRevenue, currency)}
          </div>
          <div className="mt-1 text-xs text-amber-600 dark:text-amber-400 font-mono">
            Klinika qarzi: {formatMoney(summary.clinicDebt, currency)}
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Do‘kon savdosi</div>
          <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
            {formatMoney(summary.storeRevenue, currency)}
          </div>
          <div className="mt-1 text-xs text-amber-600 dark:text-amber-400 font-mono">
            Do‘kon nasiyasi: {formatMoney(summary.storeDebt, currency)}
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Jami Nasiya Qarzdorlik</div>
          <div className="mt-1.5 text-xl font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(summary.totalDebt, currency)}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
            Saytdagi qarzlar: {formatMoney(summary.websiteDebt, currency)} · Avia: {formatMoney(summary.aviaCommission, currency)}
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Sof daromad (Xarajatdan so‘ng)</div>
          <div
            className={`mt-1.5 text-xl font-mono font-bold tabular-nums ${
              summary.netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatMoney(summary.netProfit, currency)}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
            Xarajatlar: {formatMoney(summary.totalExpenses, currency)}
          </div>
        </div>
      </div>

      {/* TAB 1: LEDGER & Z-REPORTS */}
      {subTab === 'ledger' && (
        <div className="space-y-6">
          {/* Month-End Revenue Forecast Strip */}
          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="inline-flex items-center gap-2 font-display font-bold text-sm text-[#2B1622] dark:text-rose-50">
                <TrendingUp className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
                Oy Oxiri Daromad Prognozi ({monthForecast.monthPrefix})
              </div>
              <span className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75">
                {monthForecast.daysElapsed} / {monthForecast.daysInMonth} kun · Kunlik o‘rtacha: {formatMoney(monthForecast.dailyRunRate, currency)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-3">
                <div className="text-[#7D5A68] dark:text-pink-200/75">Kutilayotgan oy yakuni</div>
                <div className="mt-1 text-base font-mono font-bold tabular-nums text-[#9D174D] dark:text-pink-300">
                  {formatMoney(monthForecast.projectedTotal, currency)}
                </div>
              </div>
              <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-3">
                <div className="text-[#7D5A68] dark:text-pink-200/75">Oy boshidan yig‘ilgan</div>
                <div className="mt-1 text-base font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(monthForecast.collectedMtd, currency)}
                </div>
              </div>
              <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-3">
                <div className="text-[#7D5A68] dark:text-pink-200/75">Rejadagi qabullar</div>
                <div className="mt-1 text-base font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {formatMoney(monthForecast.scheduledPipeline, currency)}
                </div>
              </div>
              <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-3">
                <div className="text-[#7D5A68] dark:text-pink-200/75">Kutilayotgan nasiya</div>
                <div className="mt-1 text-base font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {formatMoney(monthForecast.nasiyaPending, currency)}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 font-semibold text-sm text-[#2B1622] dark:text-rose-50">
              Xarajatlar ro‘yxati
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-pink-200/80 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sana</th>
                    <th className="py-3 px-4 font-medium">Yo‘nalish</th>
                    <th className="py-3 px-4 font-medium">Xarajat nomi</th>
                    <th className="py-3 px-4 font-medium">Kiritdi</th>
                    <th className="py-3 px-4 font-medium text-right">Summa</th>
                    <th className="py-3 px-4 font-medium text-right no-print">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {data.expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                      <td className="py-3 px-4 font-mono text-xs text-[#5C3A47] dark:text-pink-100">{exp.date}</td>
                      <td className="py-3 px-4 text-xs uppercase text-[#7D5A68] dark:text-pink-200/75">{exp.module}</td>
                      <td className="py-3 px-4 font-medium text-[#2B1622] dark:text-rose-50">
                        {exp.title}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#7D5A68] dark:text-pink-200/75">{exp.createdBy}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#2B1622] dark:text-rose-50">
                        {formatMoney(exp.amount, currency)}
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        <button
                          type="button"
                          aria-label={`O‘chirish ${exp.title}`}
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="text-[#7D5A68] hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 font-semibold text-sm text-[#2B1622] dark:text-rose-50">
              Kunlik kassa yopish tarixi (Z-Hisobotlar)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-pink-200/80 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sana</th>
                    <th className="py-3 px-4 font-medium text-right">Kutilgan naqd</th>
                    <th className="py-3 px-4 font-medium text-right">Haqiqiy naqd</th>
                    <th className="py-3 px-4 font-medium text-right">Farq</th>
                    <th className="py-3 px-4 font-medium text-right">Karta + O‘tkazma</th>
                    <th className="py-3 px-4 font-medium">Yopgan xodim</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {(data.shiftClosings || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                        Hozircha smena yopish Z-hisobotlari kiritilmagan
                      </td>
                    </tr>
                  ) : (
                    (data.shiftClosings || []).map((z) => (
                      <tr key={z.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                        <td className="py-3 px-4 font-mono text-xs text-[#2B1622] dark:text-rose-50">
                          {z.date}
                          {z.note && (
                            <div className="font-sans text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                              {z.note}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C3A47] dark:text-pink-100">
                          {formatMoney(z.expectedCash, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#2B1622] dark:text-rose-50">
                          {formatMoney(z.actualCash, currency)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold ${
                            z.variance === 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {z.variance > 0 ? '+' : ''}
                          {formatMoney(z.variance, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#7D5A68] dark:text-pink-200/75">
                          {formatMoney(z.cardTotal + z.transferTotal, currency)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#7D5A68] dark:text-pink-200/75">
                          {z.closedBy}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NASIYA DEBTORS & AUTO-REMINDERS */}
      {subTab === 'nasiya' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 flex items-center justify-between">
              <span className="font-semibold text-sm text-[#2B1622] dark:text-rose-50">
                Nasiya va Bo‘lib to‘lash qarzdorlari ({debtors.length})
              </span>
              <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                Jami qarz: {formatMoney(debtors.reduce((s, d) => s + d.debt, 0), currency)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-pink-200/80 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Mijoz</th>
                    <th className="py-3 px-4 font-medium">Xizmat / Mahsulot</th>
                    <th className="py-3 px-4 font-medium">Muddat</th>
                    <th className="py-3 px-4 font-medium text-right">To‘landi / Jami</th>
                    <th className="py-3 px-4 font-medium text-right">Qarz qoldig‘i</th>
                    <th className="py-3 px-4 font-medium text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {debtors.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                        Qarzdor mijozlar topilmadi
                      </td>
                    </tr>
                  ) : (
                    debtors.map((d) => (
                      <tr key={`${d.kind}_${d.id}`} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#2B1622] dark:text-rose-50">{d.customerName}</div>
                          <div className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75">
                            {d.phone}
                            {d.telegramUsername && (
                              <span className="ml-1.5 text-[#9D174D] dark:text-pink-300">· {d.telegramUsername}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5C3A47] dark:text-pink-100">
                          <div>{d.title}</div>
                          {d.kind === 'website' && (
                            <span className="text-[11px] font-semibold text-[#9D174D] dark:text-pink-300">
                              Web-sayt buyurtmasi qarzi
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#5C3A47] dark:text-pink-100">
                          <div>{d.dueDate}</div>
                          {d.daysUntilDue < 0 ? (
                            <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                              {Math.abs(d.daysUntilDue)} kun o‘tgan (har kuni xabar)
                            </span>
                          ) : d.daysUntilDue === 0 ? (
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              Bugun muddati
                            </span>
                          ) : d.daysUntilDue <= 3 ? (
                            <span className="text-[11px] font-semibold text-[#9D174D] dark:text-pink-300">
                              {d.daysUntilDue} kun qoldi
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C3A47] dark:text-pink-100">
                          {formatMoney(d.paidAmount, currency)} / {formatMoney(d.totalAmount, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-amber-600 dark:text-amber-400">
                          {formatMoney(d.debt, currency)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPayingDebt(d);
                              setDebtPayAmount(String(d.debt));
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            To‘lov kiritish
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm text-[#2B1622] dark:text-rose-50">
                <BellRing className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
                SMS va Telegram Avto-eslatmalar navbati ({reminders.length})
              </div>
              <button
                type="button"
                disabled={syncingReminders}
                onClick={handleSyncReminders}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingReminders ? 'animate-spin' : ''}`} />
                Eslatmalarni sinxronlash
              </button>
            </div>
            <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
              {reminders.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                  Hozircha eslatmalar yo‘q. Ertangi qabul, 3 kunlik parvarish nazorati yoki yaqinlashgan to‘lovlarni tekshirish uchun «Eslatmalarni sinxronlash» tugmasini bosing.
                </div>
              ) : (
                reminders.map((rem) => {
                  const triggerLabel =
                    rem.triggerType === 'debt_overdue_daily'
                      ? 'Muddati o‘tgan (har kuni)'
                      : rem.triggerType === 'debt_3d'
                        ? 'Qarz muddati (3 kun oldin)'
                        : rem.triggerType === 'clinic_revisit_3d'
                          ? 'Klinika qayta kelish (3 kun oldin)'
                          : rem.triggerType === 'post_care_3d'
                            ? '3 kunlik parvarish'
                            : rem.triggerType === 'appointment_1d'
                              ? '1 kun oldingi qabul'
                              : 'Nasiya muddati';
                  return (
                    <div
                      key={rem.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-[#2B1622] dark:text-rose-50">
                          <span>{rem.customerName}</span>
                          <span className="font-mono text-[#7D5A68] dark:text-pink-200/75">{rem.phone}</span>
                          {rem.telegramUsername && (
                            <span className="font-mono text-[#9D174D] dark:text-pink-300">
                              {rem.telegramUsername}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-[#FCE7F3] dark:bg-pink-950/60 text-[#9D174D] dark:text-pink-300">
                            {rem.channel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-medium ${
                              rem.triggerType === 'debt_overdue_daily'
                                ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                : rem.triggerType === 'clinic_revisit_3d' || rem.triggerType === 'post_care_3d'
                                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                  : rem.triggerType === 'appointment_1d'
                                    ? 'bg-[#FCE7F3] dark:bg-pink-950/40 text-[#9D174D] dark:text-pink-200'
                                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {triggerLabel}
                          </span>
                          <span className="font-mono text-[#7D5A68] dark:text-pink-200/75">Muddat: {rem.dueDate}</span>
                        </div>
                        <p className="text-[#5C3A47] dark:text-pink-100/85">{rem.message}</p>
                      </div>
                      <div className="shrink-0">
                        {rem.status === 'sent' ? (
                          <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-medium">
                            Yuborildi ({rem.sentAt?.slice(0, 10)})
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={sendingReminderId === rem.id}
                            onClick={() => handleSendReminder(rem.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60 transition"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {sendingReminderId === rem.id ? 'Yuborilmoqda...' : 'Yuborish'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: STAFF PAYROLL & KPI */}
      {subTab === 'payroll' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-[#2B1622] dark:text-rose-50">
              <Users className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
              Kosmetolog va Sotuvchilar oylik maoshi hamda KPI bonusi jadvali
            </div>
            <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              Jami hisoblangan: {formatMoney(payrollRows.reduce((s, r) => s + r.totalPayout, 0), currency)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-pink-200/80 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                <tr>
                  <th className="py-3 px-4 font-medium">Xodim</th>
                  <th className="py-3 px-4 font-medium">Lavozim</th>
                  <th className="py-3 px-4 font-medium text-right">Asosiy oylik</th>
                  <th className="py-3 px-4 font-medium text-right">Muolajalar</th>
                  <th className="py-3 px-4 font-medium text-right">Do‘kon savdosi</th>
                  <th className="py-3 px-4 font-medium text-right">KPI (%)</th>
                  <th className="py-3 px-4 font-medium text-right">Bonus</th>
                  <th className="py-3 px-4 font-medium text-right">Jami maosh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {payrollRows.map((row) => (
                  <tr key={row.staffId} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                    <td className="py-3 px-4 font-medium text-[#2B1622] dark:text-rose-50">
                      {row.fullName}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#7D5A68] dark:text-pink-200/75">
                      {ROLE_LABELS.uz[row.role]}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C3A47] dark:text-pink-100">
                      {formatMoney(row.baseSalary, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C3A47] dark:text-pink-100">
                      {row.treatmentsCount} ta · {formatMoney(row.treatmentsVolume, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#5C3A47] dark:text-pink-100">
                      {row.salesCount} ta · {formatMoney(row.salesVolume, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#9D174D] dark:text-pink-300">
                      {row.commissionRatePercent}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-emerald-600 dark:text-emerald-400">
                      +{formatMoney(row.commissionEarned, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-[#2B1622] dark:text-rose-50">
                      {formatMoney(row.totalPayout, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pay Nasiya Debt Modal */}
      {payingDebt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handlePayDebt}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
              Nasiya to‘lovini qabul qilish
            </h2>
            <div className="text-xs text-[#5C3A47] dark:text-pink-100/80">
              {payingDebt.customerName} · {payingDebt.title}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                To‘lov summasi
              </label>
              <input
                type="number"
                required
                min={1}
                max={payingDebt.debt}
                value={debtPayAmount}
                onChange={(e) => setDebtPayAmount(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                To‘lov usuli
              </label>
              <select
                value={debtPayMethod}
                onChange={(e) => setDebtPayMethod(e.target.value as 'cash' | 'card' | 'transfer')}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              >
                <option value="card">Plastik karta</option>
                <option value="cash">Naqd pul</option>
                <option value="transfer">Bank o‘tkazmasi</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingDebt(null)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Tasdiqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Expense Modal */}
      {showExpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddExpense}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Yangi xarajat kiritish
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Biznes bo‘limi
                </label>
                <select
                  value={eModule}
                  onChange={(e) =>
                    setEModule(e.target.value as 'clinic' | 'travel' | 'store' | 'general')
                  }
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                >
                  <option value="general">Umumiy</option>
                  <option value="clinic">Klinika</option>
                  <option value="store">Kosmetika Do‘koni</option>
                  <option value="travel">Avia Kassa</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Sana
                </label>
                <input
                  type="date"
                  required
                  value={eDate}
                  onChange={(e) => setEDate(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Xarajat tavsifi
              </label>
              <input
                type="text"
                required
                value={eTitle}
                onChange={(e) => setETitle(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Summa
              </label>
              <input
                type="number"
                required
                min={1}
                value={eAmount}
                onChange={(e) => setEAmount(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExpModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white transition"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Z-Report Modal */}
      {showZModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCloseShift}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Kunlik kassa yopish (Z-Hisobot)
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Smena sanasi
              </label>
              <input
                type="date"
                required
                value={zDate}
                onChange={(e) => setZDate(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#7D5A68] dark:text-pink-200/75">Kutilgan naqd qoldiq:</span>
                <span className="font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {formatMoney(registerExpectation.expectedCash, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7D5A68] dark:text-pink-200/75">Plastik karta tushumi:</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(registerExpectation.cardTotal, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7D5A68] dark:text-pink-200/75">Bank o‘tkazmalari:</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(registerExpectation.transferTotal, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7D5A68] dark:text-pink-200/75">Kunlik xarajatlar:</span>
                <span className="font-mono tabular-nums text-red-600 dark:text-red-400">
                  -{formatMoney(registerExpectation.expensesCash, currency)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Kassada sanalgan haqiqiy naqd pul
              </label>
              <input
                type="number"
                required
                min={0}
                value={zActualCash}
                onChange={(e) => setZActualCash(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
              <div className="mt-1 text-xs font-mono tabular-nums text-[#7D5A68] dark:text-pink-200/75">
                Farq:{' '}
                {formatMoney(
                  computeShiftClosingVariance(registerExpectation.expectedCash, Number(zActualCash) || 0),
                  currency,
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Izoh (ixtiyoriy)
              </label>
              <input
                type="text"
                value={zNote}
                onChange={(e) => setZNote(e.target.value)}
                placeholder="Smena yakuni bo‘yicha izoh..."
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowZModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white transition"
              >
                Kassani yopish
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

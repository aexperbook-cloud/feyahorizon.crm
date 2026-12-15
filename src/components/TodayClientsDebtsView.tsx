import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  CreditCard,
  Globe,
  RefreshCw,
  Send,
  Users,
  Wallet,
} from 'lucide-react';
import type { CrmDatabaseState } from '../types/crm';
import {
  computeDailyOperationsReport,
  formatMoney,
  readApiJson,
  type UnifiedDebtEntry,
} from '../lib/crmRules';

interface Props {
  token?: string;
  data: CrmDatabaseState;
  apiFetch?: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify?: (type: 'success' | 'error', message: string) => void;
}

export const TodayClientsDebtsView: React.FC<Props> = ({
  token,
  data,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tab, setTab] = useState<'all' | 'clients' | 'revisits' | 'debts' | 'website_debts'>('all');
  const [syncing, setSyncing] = useState(false);
  const [sendingKey, setSendingKey] = useState<string | null>(null);

  const [payingDebt, setPayingDebt] = useState<UnifiedDebtEntry | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer'>('card');
  const [submittingPay, setSubmittingPay] = useState(false);

  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const report = useMemo(
    () => computeDailyOperationsReport(data, selectedDate),
    [data, selectedDate],
  );

  const doFetch = async (url: string, init: RequestInit = {}) => {
    if (apiFetch) return apiFetch(url, init);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    return fetch(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  };

  const handleSyncReminders = async () => {
    setSyncing(true);
    setError('');
    setFeedback('');
    try {
      const resp = await doFetch('/api/smartcrm/reminders/sync', { method: 'POST' });
      const parsed = await readApiJson<{ createdCount?: number; error?: string }>(resp);
      if (!parsed.ok) {
        const msg = parsed.error || 'Eslatmalarni sinxronlashda xatolik';
        setError(msg);
        notify?.('error', msg);
      } else {
        const msg = `${parsed.data.createdCount || 0} ta yangi Telegram eslatmasi shakllantirildi.`;
        setFeedback(msg);
        notify?.('success', msg);
        await onRefresh();
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSendTelegramReminder = async (debt: UnifiedDebtEntry) => {
    setSendingKey(debt.id);
    setError('');
    setFeedback('');
    const tgTag = debt.telegramUsername ? ` (${debt.telegramUsername})` : '';
    const statusText =
      debt.daysUntilDue < 0
        ? `muddatidan ${Math.abs(debt.daysUntilDue)} kun o‘tib ketdi`
        : debt.daysUntilDue === 0
          ? 'bugun to‘lov muddati'
          : `to‘lov muddatiga ${debt.daysUntilDue} kun qoldi`;
    const message = `Hurmatli ${debt.customerName}${tgTag}, "${debt.title}" bo‘yicha ${formatMoney(debt.debtAmount, 'UZS')} qarzdorligingiz ${statusText} (muddat: ${debt.dueDate}).`;
    try {
      const resp = await doFetch('/api/smartcrm/reminders/send-direct', {
        method: 'POST',
        body: JSON.stringify({
          customerId: debt.customerId || debt.entityId,
          customerName: debt.customerName,
          phone: debt.phone,
          telegramUsername: debt.telegramUsername,
          triggerType:
            debt.daysUntilDue < 0
              ? 'debt_overdue_daily'
              : debt.daysUntilDue === 0
                ? 'debt_due'
                : 'debt_3d',
          dueDate: debt.dueDate,
          message,
        }),
      });
      const parsed = await readApiJson<{ error?: string }>(resp);
      if (!parsed.ok) {
        const msg = parsed.error || 'Telegram eslatma yuborilmadi';
        setError(msg);
        notify?.('error', msg);
      } else {
        const msg = `Telegram eslatma yuborildi: ${debt.customerName} (${debt.telegramUsername || debt.phone})`;
        setFeedback(msg);
        notify?.('success', msg);
        await onRefresh();
      }
    } finally {
      setSendingKey(null);
    }
  };

  const handleSendRevisitReminder = async (clientName: string, phone: string, tg?: string, title?: string) => {
    const key = `revisit_${clientName}_${phone}`;
    setSendingKey(key);
    setError('');
    setFeedback('');
    try {
      const resp = await doFetch('/api/smartcrm/reminders/send-direct', {
        method: 'POST',
        body: JSON.stringify({
          customerName: clientName,
          phone,
          telegramUsername: tg,
          triggerType: 'clinic_revisit_3d',
          dueDate: selectedDate,
          message: `Assalomu alaykum, ${clientName}! "${title || 'Kosmetologiya'}" bo‘yicha qayta kelish sanangiz (${selectedDate}) eslatmasi. Sizni kutamiz!`,
        }),
      });
      const parsed = await readApiJson<{ error?: string }>(resp);
      if (!parsed.ok) {
        const msg = parsed.error || 'Telegram eslatma yuborilmadi';
        setError(msg);
        notify?.('error', msg);
      } else {
        const msg = `Qayta kelish eslatmasi Telegramga yuborildi: ${clientName} (${tg || phone})`;
        setFeedback(msg);
        notify?.('success', msg);
        await onRefresh();
      }
    } finally {
      setSendingKey(null);
    }
  };

  const handleSubmitDebtPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingDebt || payAmount <= 0) return;
    setSubmittingPay(true);
    setError('');
    setFeedback('');
    try {
      const endpoint =
        payingDebt.kind === 'clinic'
          ? `/api/crm/clinic/appointments/${payingDebt.entityId}/payments`
          : payingDebt.kind === 'website'
            ? `/api/crm/website-orders/${payingDebt.websiteOrderId || payingDebt.entityId}/payments`
            : `/api/crm/store/sales/${payingDebt.entityId}/payments`;

      const resp = await doFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ amount: payAmount, method: payMethod }),
      });
      const parsed = await readApiJson<{ error?: string }>(resp);
      if (!parsed.ok) {
        const msg = parsed.error || 'To‘lovni qabul qilishda xatolik';
        setError(msg);
        notify?.('error', msg);
        return;
      }
      const msg = `${payingDebt.customerName} uchun ${formatMoney(payAmount, 'UZS')} to‘lov qabul qilindi.`;
      setFeedback(msg);
      notify?.('success', msg);
      setPayingDebt(null);
      await onRefresh();
    } finally {
      setSubmittingPay(false);
    }
  };

  const filteredClients =
    tab === 'revisits'
      ? report.todayClients.filter((c) => c.category === 'revisit')
      : report.todayClients;

  const filteredDebts =
    tab === 'website_debts'
      ? report.debts.filter((d) => d.kind === 'website')
      : report.debts;

  const badgeStyle = (badge: UnifiedDebtEntry['statusBadge']) => {
    if (badge === 'overdue') return 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900';
    if (badge === 'due_today') return 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900';
    if (badge === 'due_3d') return 'bg-[#FCE7F3] dark:bg-pink-950/50 text-[#9D174D] dark:text-pink-200 border-pink-200 dark:border-pink-800';
    return 'bg-[#FFF5F8] dark:bg-[#12090E] text-[#6E3550] dark:text-pink-200 border-pink-200 dark:border-pink-900/60';
  };

  const badgeText = (d: UnifiedDebtEntry) => {
    if (d.daysUntilDue < 0) return `Muddati o‘tgan (${Math.abs(d.daysUntilDue)} kun) · Har kunlik`;
    if (d.daysUntilDue === 0) return 'Bugun muddati';
    if (d.daysUntilDue <= 3) return `${d.daysUntilDue} kun qoldi (3 kunlik ogoh)`;
    return `Muddat: ${d.dueDate}`;
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Date Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 tracking-tight flex items-center gap-2.5">
            <Calendar className="w-6 h-6 text-[#C94A7C]" />
            Bugungi mijozlar va qarzlar
          </h1>
          <p className="text-sm text-[#7D5A68] dark:text-pink-200/75 mt-1">
            Tanlangan sanadagi barcha mijozlar, klinikaga qayta kelish sanalari hamda klinika, do‘kon va web-saytdagi qarzlar nazorati.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3.5 py-2 bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 rounded-xl text-sm font-mono font-semibold text-[#2B1622] dark:text-rose-50"
          />
          <button
            type="button"
            onClick={handleSyncReminders}
            disabled={syncing}
            className="px-4 py-2 bg-[#C94A7C] hover:bg-[#B03968] text-white text-sm font-semibold rounded-xl flex items-center gap-2 transition shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            Telegram eslatmalarni sinxronlash
          </button>
        </div>
      </div>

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

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-[#7D5A68] dark:text-pink-200/75">
            <span>Sanadagi mijozlar ({selectedDate})</span>
            <Users className="w-4 h-4 text-[#C94A7C]" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#2B1622] dark:text-rose-50 mt-2">
            {report.todayClients.length} ta
          </div>
          <div className="text-xs text-[#6E3550] dark:text-pink-200/80 mt-1">
            Qayta kelishlar: {report.todayClients.filter((c) => c.category === 'revisit').length} ta
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-[#7D5A68] dark:text-pink-200/75">
            <span>Bugungi tushum</span>
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-2">
            {formatMoney(report.todayRevenueUzs, 'UZS')}
          </div>
          <div className="text-xs text-[#6E3550] dark:text-pink-200/80 mt-1">Klinika + Do‘kon + Web-sayt</div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-[#7D5A68] dark:text-pink-200/75">
            <span>Jami faol qarzdorlik</span>
            <CreditCard className="w-4 h-4 text-[#C94A7C]" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#2B1622] dark:text-rose-50 mt-2">
            {formatMoney(report.totalActiveDebt, 'UZS')}
          </div>
          <div className="text-xs text-[#6E3550] dark:text-pink-200/80 mt-1 flex items-center gap-1">
            <Globe className="w-3 h-3 text-[#C94A7C]" />
            Saytdagi qarzlar: <strong className="font-mono">{formatMoney(report.websiteDebtTotal, 'UZS')}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-red-200 dark:border-red-900/60 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-red-700 dark:text-red-300">
            <span>Muddati o‘tgan va 3 kunlik</span>
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-red-700 dark:text-red-300 mt-2">
            {report.overdueCount + report.dueSoonCount} ta
          </div>
          <div className="text-xs text-red-700/80 dark:text-red-300/80 mt-1 font-mono">
            O‘tgan: {formatMoney(report.overdueTotal, 'UZS')} · 3 kun: {formatMoney(report.dueSoonTotal, 'UZS')}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: `Barchasi (${report.todayClients.length} mijoz / ${report.debts.length} qarz)` },
          { id: 'clients', label: `Sanadagi mijozlar (${report.todayClients.length})` },
          { id: 'revisits', label: `Qayta kelish (${report.todayClients.filter((c) => c.category === 'revisit').length})` },
          { id: 'debts', label: `Barcha qarzlar (${report.debts.length})` },
          { id: 'website_debts', label: `Saytdagi qarzlar (${report.debts.filter((d) => d.kind === 'website').length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === item.id
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'bg-white dark:bg-[#22131B] text-[#6E3550] dark:text-pink-200 border border-pink-200 dark:border-pink-900/60 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Today's Clients Section */}
      {(tab === 'all' || tab === 'clients' || tab === 'revisits') && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2B1622] dark:text-rose-50">
              {selectedDate} sanasidagi mijozlar va qayta kelishlar ({filteredClients.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FFF5F8] dark:bg-[#12090E] text-xs text-[#6E3550] dark:text-pink-200/75">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Mijoz</th>
                  <th className="text-left px-4 py-3 font-semibold">Bo‘lim</th>
                  <th className="text-left px-4 py-3 font-semibold">Xizmat / Buyurtma</th>
                  <th className="text-left px-4 py-3 font-semibold">Vaqt / Mas’ul</th>
                  <th className="text-right px-4 py-3 font-semibold">Summa / Qarz</th>
                  <th className="text-right px-4 py-3 font-semibold">Holat / Telegram</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {filteredClients.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#2B1622] dark:text-rose-50">{c.customerName}</div>
                      <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
                        {c.phone} {c.telegramUsername ? `· ${c.telegramUsername}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${
                          c.category === 'revisit'
                            ? 'bg-rose-50 dark:bg-rose-950/50 text-[#9D174D] dark:text-pink-200 border-pink-200 dark:border-pink-800'
                            : c.category === 'website'
                              ? 'bg-[#FFF5F8] dark:bg-[#12090E] text-[#6E3550] dark:text-pink-200 border-pink-200 dark:border-pink-900/60'
                              : 'bg-[#FCE7F3] dark:bg-pink-950/60 text-[#9D174D] dark:text-pink-300 border-pink-200/80 dark:border-pink-900/50'
                        }`}
                      >
                        {c.categoryLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#2B1622] dark:text-rose-50">{c.title}</td>
                    <td className="px-4 py-3 text-xs text-[#6E3550]">
                      <div className="font-mono font-semibold">{c.timeOrDate}</div>
                      <div>{c.staffName}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <div className="text-xs font-bold text-[#3D1528]">
                        {c.totalAmount > 0 ? formatMoney(c.totalAmount, c.currency) : '—'}
                      </div>
                      {c.debtAmount > 0 && (
                        <div className="text-[11px] font-semibold text-red-600">
                          Qarz: {formatMoney(c.debtAmount, c.currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-xs font-semibold text-[#6E3550]">{c.statusLabel}</span>
                        {c.category === 'revisit' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSendRevisitReminder(
                                c.customerName,
                                c.phone,
                                c.telegramUsername,
                                c.title,
                              )
                            }
                            disabled={sendingKey === `revisit_${c.customerName}_${c.phone}`}
                            className="px-2.5 py-1 bg-[#C94A7C] text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" />
                            Telegram
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredClients.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#7C4D63]">
                      {selectedDate} sanasida qayd etilgan mijozlar topilmadi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Debts Section */}
      {(tab === 'all' || tab === 'debts' || tab === 'website_debts') && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-pink-200/80 dark:border-pink-900/50 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#2B1622] dark:text-rose-50 flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#C94A7C]" />
              Qarzlar ro‘yxati (3 kun oldin va muddati o‘tganida har kuni Telegram xabar)
            </h2>
            <span className="text-xs font-mono font-bold text-[#C94A7C] dark:text-pink-300">
              Jami: {formatMoney(filteredDebts.reduce((s, d) => s + d.debtAmount, 0), 'UZS')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FFF5F8] dark:bg-[#12090E] text-xs text-[#6E3550] dark:text-pink-200/75">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Mijoz & Telegram</th>
                  <th className="text-left px-4 py-3 font-semibold">Manba & Tavsif</th>
                  <th className="text-left px-4 py-3 font-semibold">Muddat holati</th>
                  <th className="text-right px-4 py-3 font-semibold">To‘langan / Qarz</th>
                  <th className="text-right px-4 py-3 font-semibold">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {filteredDebts.map((d) => (
                  <tr key={d.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#2B1622] dark:text-rose-50">{d.customerName}</div>
                      <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
                        {d.phone} {d.telegramUsername ? `· ${d.telegramUsername}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                          d.kind === 'website'
                            ? 'bg-[#FFF5F8] dark:bg-[#12090E] text-[#9D174D] dark:text-pink-200 border-pink-200 dark:border-pink-800'
                            : d.kind === 'clinic'
                              ? 'bg-[#FCE7F3] dark:bg-pink-950/60 text-[#9D174D] dark:text-pink-300 border-pink-200 dark:border-pink-900'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900'
                        }`}
                      >
                        {d.kind === 'website'
                          ? 'Web-saytdagi qarz'
                          : d.kind === 'clinic'
                            ? 'Klinika'
                            : 'Do‘kon'}
                      </span>
                      <div className="text-xs text-[#2B1622] dark:text-rose-50 mt-1">{d.title}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block text-xs font-semibold px-2.5 py-1 rounded-lg border ${badgeStyle(d.statusBadge)}`}>
                        {badgeText(d)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <div className="text-xs text-[#6E3550] dark:text-pink-200/80">
                        To‘landi: {formatMoney(d.paidAmount, 'UZS')} / {formatMoney(d.totalAmount, 'UZS')}
                      </div>
                      <div className="text-sm font-bold text-red-700 dark:text-red-400">
                        {formatMoney(d.debtAmount, 'UZS')}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleSendTelegramReminder(d)}
                          disabled={sendingKey === d.id}
                          className="px-3 py-1.5 border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] text-[#9D174D] dark:text-pink-300 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 rounded-lg text-xs font-semibold flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          Telegram
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayingDebt(d);
                            setPayAmount(d.debtAmount);
                            setPayMethod('card');
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                        >
                          To‘lov qabul qilish
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredDebts.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-[#7C4D63]">
                      Hozirda faol qarzdorlik mavjud emas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payment Settlement Modal */}
      {payingDebt && (
        <div className="fixed inset-0 z-50 bg-rose-950/25 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitDebtPayment}
            className="bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-[#2B1622] dark:text-rose-50">Qarz to‘lovini qabul qilish</h3>
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-1">
                {payingDebt.customerName} · {payingDebt.title}
              </p>
            </div>
            <div className="bg-[#FFF5F8] dark:bg-[#12090E] p-3 rounded-xl border border-pink-200 dark:border-pink-900/60 text-xs font-mono flex justify-between">
              <span>Qoldiq qarz:</span>
              <strong className="text-red-700 dark:text-red-400">{formatMoney(payingDebt.debtAmount, 'UZS')}</strong>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] dark:text-pink-100 mb-1">To‘lov summasi (so‘m)</label>
              <input
                type="number"
                min={1000}
                max={payingDebt.debtAmount}
                value={payAmount}
                onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 rounded-xl text-sm font-mono font-bold text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6E3550] dark:text-pink-100 mb-1">To‘lov usuli</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="w-full px-3 py-2 bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 rounded-xl text-sm text-[#2B1622] dark:text-rose-50"
              >
                <option value="card">Plastik karta (Uzcard / Humo)</option>
                <option value="cash">Naqd pul</option>
                <option value="transfer">Bank o‘tkazmasi</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingDebt(null)}
                className="px-4 py-2 border border-pink-200 dark:border-pink-900/60 rounded-xl text-sm font-semibold text-[#6E3550] dark:text-pink-100"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={submittingPay || payAmount <= 0}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold"
              >
                {submittingPay ? 'Saqlanmoqda...' : 'Tasdiqlash'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

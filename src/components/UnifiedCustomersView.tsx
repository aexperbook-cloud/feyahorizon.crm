import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Download,
  Gift,
  GitMerge,
  HeartHandshake,
  PhoneCall,
  Plus,
  Search,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import type { CallTarget } from '../hooks/useAutoCallRecorder.ts';
import {
  buildCsvDocument,
  computeCustomerLoyalty,
  computeCustomerRfmProfiles,
  formatMoney,
  hasRolePermission,
  normalizePhone,
  readApiJson,
  type CustomerRfmProfile,
} from '../lib/crmRules.ts';
import type { CrmDatabaseState, Customer, StaffUser } from '../types/crm.ts';

interface UnifiedCustomersViewProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onStartCall?: (target: CallTarget) => void;
}

interface TimelineEntry {
  id: string;
  date: string;
  kind: 'clinic' | 'store' | 'travel' | 'voice' | 'chat';
  title: string;
  detail: string;
  amount?: number;
}

export const UnifiedCustomersView: React.FC<UnifiedCustomersViewProps> = ({
  data,
  currentUser,
  apiFetch,
  onRefresh,
  notify,
  onStartCall,
}) => {
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<'all' | 'vip' | 'churn' | 'debt' | 'passport' | 'birthday'>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [duplicateAlert, setDuplicateAlert] = useState<Customer[] | null>(null);

  const [bonusDelta, setBonusDelta] = useState('25000');
  const [bonusReason, setBonusReason] = useState('Sodiqlik bonusi');

  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cTelegram, setCTelegram] = useState('');
  const [cBirth, setCBirth] = useState('');
  const [cSource, setCSource] = useState('Instagram');
  const [cSkinType, setCSkinType] = useState('');
  const [cPrescription, setCPrescription] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cPassport, setCPassport] = useState('');
  const [cPassportExp, setCPassportExp] = useState('');

  const canViewPassport = hasRolePermission(currentUser.role, 'view_passport_pii');
  const currency = data.settings.currency;
  const todayStr = new Date().toISOString().slice(0, 10);

  const rfmMap = useMemo(() => {
    const list = computeCustomerRfmProfiles(
      data.customers,
      data.appointments,
      data.tickets,
      data.sales,
      todayStr,
    );
    const map = new Map<string, CustomerRfmProfile>();
    for (const item of list) map.set(item.customerId, item);
    return map;
  }, [data.customers, data.appointments, data.tickets, data.sales, todayStr]);

  const enrichedCustomers = useMemo(() => {
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    return data.customers.map((c) => {
      const loyalty = computeCustomerLoyalty(c, data.appointments, data.tickets, data.sales);
      const rfm = rfmMap.get(c.id)!;
      let passportDaysLeft: number | null = null;
      if (c.passportExpiry) {
        const expMs = new Date(`${c.passportExpiry}T00:00:00Z`).getTime();
        passportDaysLeft = Math.round((expMs - todayMs) / 86400000);
      }
      let birthdaySoon = false;
      if (c.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(c.birthDate)) {
        const [, mm, dd] = c.birthDate.split('-');
        const yr = todayStr.slice(0, 4);
        let bMs = new Date(`${yr}-${mm}-${dd}T00:00:00Z`).getTime();
        let diff = Math.round((bMs - todayMs) / 86400000);
        if (diff < 0) {
          bMs = new Date(`${Number(yr) + 1}-${mm}-${dd}T00:00:00Z`).getTime();
          diff = Math.round((bMs - todayMs) / 86400000);
        }
        birthdaySoon = diff >= 0 && diff <= 30;
      }
      return { customer: c, loyalty, rfm, passportDaysLeft, birthdaySoon };
    });
  }, [data.customers, data.appointments, data.tickets, data.sales, rfmMap, todayStr]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enrichedCustomers.filter(({ customer: c, loyalty, rfm, passportDaysLeft, birthdaySoon }) => {
      if (segment === 'vip' && loyalty.tier !== 'VIP' && loyalty.tier !== 'Oltin') return false;
      if (segment === 'churn' && rfm.churnRisk === 'low') return false;
      if (segment === 'debt' && loyalty.clinicDebt <= 0) return false;
      if (segment === 'passport' && (passportDaysLeft === null || passportDaysLeft > 180)) return false;
      if (segment === 'birthday' && !birthdaySoon) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.telegramUsername || '').toLowerCase().includes(q) ||
        (c.source || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedCustomers, query, segment]);

  const selectedTimeline: TimelineEntry[] = useMemo(() => {
    if (!selectedCustomer) return [];
    const entries: TimelineEntry[] = [];
    for (const a of data.appointments) {
      if (a.customerId !== selectedCustomer.id) continue;
      const srv = data.clinicServices.find((s) => s.id === a.serviceId);
      entries.push({
        id: `appt_${a.id}`,
        date: `${a.date} ${a.time}`,
        kind: 'clinic',
        title: `Klinika: ${srv?.name || 'Muolaja'}`,
        detail: `Holati: ${a.status} · To‘lov: ${a.paymentMethod}`,
        amount: a.paidAmount,
      });
    }
    for (const s of data.sales) {
      if (s.customerId !== selectedCustomer.id) continue;
      entries.push({
        id: `sale_${s.id}`,
        date: s.createdAt.replace('T', ' ').slice(0, 16),
        kind: 'store',
        title: 'Do‘kon xaridi',
        detail: s.items.map((i) => `${i.productName} ×${i.qty}`).join(', '),
        amount: s.totalAmount,
      });
    }
    for (const t of data.tickets) {
      if (t.customerId !== selectedCustomer.id) continue;
      entries.push({
        id: `tkt_${t.id}`,
        date: t.createdAt.replace('T', ' ').slice(0, 16),
        kind: 'travel',
        title: `Avia: ${t.origin} → ${t.destination}`,
        detail: `${t.airline} · Uchish: ${t.departureDate}`,
        amount: t.salePrice,
      });
    }
    for (const v of data.voiceRecordings || []) {
      if (v.customerId !== selectedCustomer.id && v.customerPhone !== selectedCustomer.phone) continue;
      entries.push({
        id: `voc_${v.id}`,
        date: v.createdAt.replace('T', ' ').slice(0, 16),
        kind: 'voice',
        title: `Ovozli / Yozma nazorat (${v.staffName})`,
        detail: [v.clientText, v.staffText].filter(Boolean).join(' · ') || v.channel,
      });
    }
    for (const th of data.communications) {
      if (th.customerId !== selectedCustomer.id) continue;
      const lastMsg = th.messages[th.messages.length - 1];
      entries.push({
        id: `thr_${th.id}`,
        date: th.updatedAt.replace('T', ' ').slice(0, 16),
        kind: 'chat',
        title: `Aloqa (${th.channel.toUpperCase()})`,
        detail: lastMsg?.text || th.externalContact,
      });
    }
    return entries.sort((a, b) => b.date.localeCompare(a.date));
  }, [selectedCustomer, data]);

  const handleCreateRetentionTask = async (cust: Customer, rfm: CustomerRfmProfile) => {
    const resp = await apiFetch('/api/crm/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: `VIP qaytarish: ${cust.fullName}`,
        description: `${rfm.segment} (${rfm.daysSinceLastVisit ?? 0} kun). ${rfm.recommendedOfferUz}`,
        module: 'clinic',
        customerId: cust.id,
        assignedStaffId: cust.assignedStaffId || currentUser.id,
        priority: rfm.churnRisk === 'high' ? 'high' : 'medium',
        dueDate: todayStr,
        sourceAlertKey: `rfm:${cust.id}:${todayStr.slice(0, 7)}`,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Vazifa yaratilmadi');
      return;
    }
    notify('success', `${cust.fullName} uchun qaytarish vazifasi ochildi`);
    await onRefresh();
  };

  const openModal = (cust?: Customer) => {
    setDuplicateAlert(null);
    if (cust) {
      setEditingCustomer(cust);
      setCName(cust.fullName);
      setCPhone(cust.phone);
      setCTelegram(cust.telegramUsername || '');
      setCBirth(cust.birthDate || '');
      setCSource(cust.source || 'Instagram');
      setCSkinType(cust.skinType || '');
      setCPrescription(cust.carePrescription || '');
      setCNotes(cust.notes || '');
      setCPassport(cust.passportSeriesNumber || '');
      setCPassportExp(cust.passportExpiry || '');
    } else {
      setEditingCustomer(null);
      setCName('');
      setCPhone('');
      setCTelegram('');
      setCBirth('');
      setCSource('Instagram');
      setCSkinType('');
      setCPrescription('');
      setCNotes('');
      setCPassport('');
      setCPassportExp('');
    }
    setShowModal(true);
  };

  const submitCustomer = async (forceCreate = false) => {
    const url = editingCustomer
      ? `/api/crm/customers/${editingCustomer.id}`
      : '/api/crm/customers';
    const method = editingCustomer ? 'PATCH' : 'POST';

    const resp = await apiFetch(url, {
      method,
      body: JSON.stringify({
        fullName: cName,
        phone: cPhone,
        telegramUsername: cTelegram.trim() || undefined,
        birthDate: cBirth || undefined,
        source: cSource,
        skinType: cSkinType || undefined,
        carePrescription: cPrescription || undefined,
        notes: cNotes || undefined,
        ...(canViewPassport
          ? {
              passportSeriesNumber: cPassport || undefined,
              passportExpiry: cPassportExp || undefined,
            }
          : {}),
        forceCreate,
      }),
    });

    const parsed = await readApiJson<{ duplicates?: Customer[] }>(resp);
    if (resp.status === 409 && Array.isArray(parsed.data.duplicates)) {
      setDuplicateAlert(parsed.data.duplicates);
      return;
    }
    if (!parsed.ok) {
      notify('error', parsed.error || 'Mijoz saqlanmadi');
      return;
    }

    notify('success', editingCustomer ? 'Mijoz profili yangilandi' : 'Yangi mijoz qo‘shildi');
    setShowModal(false);
    setDuplicateAlert(null);
    await onRefresh();
  };

  const handleUseExistingDuplicate = async (existing: Customer) => {
    const resp = await apiFetch(`/api/crm/customers/${existing.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        notes: cNotes ? [existing.notes, cNotes].filter(Boolean).join('\n') : existing.notes,
      }),
    });
    if (resp.ok) {
      notify('success', `${existing.fullName} profiliga biriktirildi`);
      setShowModal(false);
      setDuplicateAlert(null);
      await onRefresh();
    }
  };

  const handleAdjustBonus = async (e: React.FormEvent, multiplier: 1 | -1) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const rawVal = Math.abs(Math.round(Number(bonusDelta) || 0));
    if (rawVal <= 0) return;
    const resp = await apiFetch(`/api/crm/customers/${selectedCustomer.id}/bonus`, {
      method: 'POST',
      body: JSON.stringify({
        delta: rawVal * multiplier,
        reason: bonusReason,
      }),
    });
    const parsed = await readApiJson<{ customer?: Customer }>(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Bonus yangilanmadi');
      return;
    }
    notify('success', 'Mijoz bonus balansi yangilandi');
    if (parsed.data.customer) {
      setSelectedCustomer(parsed.data.customer);
    }
    await onRefresh();
  };

  const handleExportCustomersCsv = () => {
    const headers = ['Ism-familiya', 'Telefon', 'Teri turi', 'RFM Holat', 'Manba', 'Daraja', 'Umumiy LTV', 'Keshbek balans', 'Klinika qarzi'];
    const rows = filtered.map(({ customer: c, loyalty, rfm }) => [
      c.fullName,
      c.phone,
      c.skinType || '—',
      rfm.segment,
      c.source,
      loyalty.tier,
      loyalty.totalLtv,
      loyalty.bonusBalance,
      loyalty.clinicDebt,
    ]);
    const csv = buildCsvDocument(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartcrm-mijozlar-${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Mijozlar ro‘yxati CSV ga yuklandi');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <Users className="w-6 h-6 text-[#C94A7C]" />
            Yagona Mijozlar Bazasi
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Teri turi, parvarish retsepti, RFM faollik radari, 360° muloqot tarixi va keshbek balansi bir joyda
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCustomersCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-xs font-medium text-[#2B1622] dark:text-rose-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV eksport
          </button>
          <button
            type="button"
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-sm font-medium text-white transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Mijoz qo‘shish
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#7D5A68] absolute left-3 top-3" />
          <input
            type="text"
            aria-label="Mijozlarni qidirish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ism, telefon raqami yoki manba..."
            className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] pl-9 pr-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
          />
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 self-start">
          {(
            [
              ['all', 'Barchasi'],
              ['vip', 'VIP / Oltin'],
              ['churn', 'Qaytarish kerak'],
              ['debt', 'Qarzdorlar'],
              ['passport', 'Pasport nazorati'],
              ['birthday', 'Tug‘ilgan kunlar'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSegment(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                segment === id
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-pink-100 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8]/60 dark:bg-[#12090E]/50">
              <tr>
                <th className="py-3 px-4 font-medium">Mijoz</th>
                <th className="py-3 px-4 font-medium">Telefon</th>
                <th className="py-3 px-4 font-medium">Daraja · RFM Holat</th>
                <th className="py-3 px-4 font-medium text-right">Umumiy LTV</th>
                <th className="py-3 px-4 font-medium text-right">Keshbek balans</th>
                <th className="py-3 px-4 font-medium text-right">Tashriflar</th>
                <th className="py-3 px-4 font-medium text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                    Tanlangan filtr bo‘yicha mijoz topilmadi
                  </td>
                </tr>
              ) : (
                filtered.map(({ customer: c, loyalty, rfm }) => {
                  const clinicCount = data.appointments.filter((a) => a.customerId === c.id).length;
                  const aviaCount = data.tickets.filter((t) => t.customerId === c.id).length;
                  const storeCount = data.sales.filter((s) => s.customerId === c.id).length;

                  return (
                    <tr key={c.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomer(c)}
                          className="font-medium text-[#2B1622] dark:text-rose-50 hover:text-[#9D174D] dark:hover:text-pink-300 text-left"
                        >
                          {c.fullName}
                        </button>
                        <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                          {c.skinType ? `${c.skinType} · ` : ''}{c.source}
                          {loyalty.clinicDebt > 0 && (
                            <span className="text-amber-600 dark:text-amber-400">
                              {' · '}Qarz: {formatMoney(loyalty.clinicDebt, currency)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#2B1622] dark:text-rose-100">
                        <div>{c.phone}</div>
                        {c.telegramUsername && (
                          <div className="text-[11px] text-[#9D174D] dark:text-pink-300">
                            {c.telegramUsername}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-medium text-[#9D174D] dark:text-pink-300">
                          {loyalty.tier} ·{' '}
                          <span
                            className={
                              rfm.churnRisk === 'high'
                                ? 'text-amber-700 dark:text-amber-400'
                                : rfm.churnRisk === 'medium'
                                  ? 'text-amber-600 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {rfm.segment}
                          </span>
                        </div>
                        {rfm.daysSinceLastVisit !== null && (
                          <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/70">
                            Oxirgi tashrif: {rfm.daysSinceLastVisit} kun oldin
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#2B1622] dark:text-rose-50">
                        {formatMoney(loyalty.totalLtv, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                        {formatMoney(loyalty.bonusBalance, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#7D5A68] dark:text-pink-200/75">
                        {clinicCount}K · {aviaCount}A · {storeCount}D
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {rfm.churnRisk !== 'low' && (
                          <button
                            type="button"
                            onClick={() => handleCreateRetentionTask(c, rfm)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:underline"
                          >
                            <HeartHandshake className="w-3 h-3" />
                            Qaytarish
                          </button>
                        )}
                        {onStartCall && (
                          <button
                            type="button"
                            aria-label={`Qo‘ng‘iroq qilish ${c.fullName}`}
                            onClick={() =>
                              onStartCall({
                                customerId: c.id,
                                customerName: c.fullName,
                                customerPhone: c.phone,
                                module: 'comms',
                                direction: 'outbound',
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                          >
                            <PhoneCall className="w-3 h-3" />
                            Qo‘ng‘iroq
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedCustomer(c)}
                          className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                        >
                          360° Tarix
                        </button>
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          className="text-xs font-medium text-[#7D5A68] dark:text-pink-200/80 hover:underline"
                        >
                          Tahrirlash
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Unified Customer 360 Drawer */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-rose-950/25 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-[#22131B] h-full overflow-y-auto border-l border-pink-200 dark:border-pink-900/60 p-6 space-y-6">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-display font-bold text-[#2B1622] dark:text-rose-50">
                  {selectedCustomer.fullName}
                </h2>
                <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono mt-0.5">
                  {selectedCustomer.phone}
                  {selectedCustomer.telegramUsername ? ` · ${selectedCustomer.telegramUsername}` : ''}
                  {` · ${selectedCustomer.source}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onStartCall && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartCall({
                        customerId: selectedCustomer.id,
                        customerName: selectedCustomer.fullName,
                        customerPhone: selectedCustomer.phone,
                        module: 'comms',
                        direction: 'outbound',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    Qo‘ng‘iroq
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Profilni yopish"
                  onClick={() => setSelectedCustomer(null)}
                  className="text-[#7D5A68] hover:text-[#2B1622] dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {(() => {
              const rfm = rfmMap.get(selectedCustomer.id);
              if (!rfm) return null;
              return (
                <div className="rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FCE7F3]/50 dark:bg-pink-950/30 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#9D174D] dark:text-pink-300 inline-flex items-center gap-1.5">
                      <HeartHandshake className="w-3.5 h-3.5" />
                      RFM Segmenti: {rfm.segment}
                    </span>
                    <span className="font-mono text-[#7D5A68] dark:text-pink-200/75">
                      R:{rfm.recencyScore} · F:{rfm.frequencyScore} · M:{rfm.monetaryScore}
                    </span>
                  </div>
                  <p className="text-[#2B1622] dark:text-rose-100">{rfm.recommendedOfferUz}</p>
                  {rfm.churnRisk !== 'low' && (
                    <button
                      type="button"
                      onClick={() => handleCreateRetentionTask(selectedCustomer, rfm)}
                      className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      VIP Taklif Vazifasi Yaratish
                    </button>
                  )}
                </div>
              );
            })()}

            {(selectedCustomer.skinType || selectedCustomer.carePrescription) && (
              <div className="rounded-lg border border-pink-200 dark:border-pink-900/50 bg-[#FFF5F8] dark:bg-[#12090E] p-4 space-y-2 text-xs">
                <div className="font-semibold text-[#9D174D] dark:text-pink-300 inline-flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5" />
                  Teri turi va shifokor retsepti
                </div>
                {selectedCustomer.skinType && (
                  <div className="text-[#2B1622] dark:text-rose-100">
                    <span className="font-medium">Teri turi:</span> {selectedCustomer.skinType}
                  </div>
                )}
                {selectedCustomer.carePrescription && (
                  <div className="text-[#5A3446] dark:text-pink-100/80 leading-relaxed">
                    {selectedCustomer.carePrescription}
                  </div>
                )}
              </div>
            )}

            {selectedCustomer.notes && (
              <div className="text-xs text-[#2B1622] dark:text-rose-100 bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200/70 dark:border-pink-900/50 rounded-lg p-3">
                {selectedCustomer.notes}
              </div>
            )}

            {(() => {
              const loy = computeCustomerLoyalty(
                selectedCustomer,
                data.appointments,
                data.tickets,
                data.sales,
              );
              return (
                <div className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-4 space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-[#7D5A68] dark:text-pink-200/75">Sodiqlik darajasi</div>
                      <div className="font-semibold text-[#9D174D] dark:text-pink-300 mt-0.5">
                        {loy.tier}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#7D5A68] dark:text-pink-200/75">Umumiy LTV</div>
                      <div className="font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50 mt-0.5">
                        {formatMoney(loy.totalLtv, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#7D5A68] dark:text-pink-200/75">Keshbek balans</div>
                      <div className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {formatMoney(loy.bonusBalance, currency)}
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-pink-200/70 dark:border-pink-900/50 flex flex-wrap items-center gap-2">
                    <Gift className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <input
                      type="number"
                      aria-label="Bonus summasi"
                      value={bonusDelta}
                      onChange={(e) => setBonusDelta(e.target.value)}
                      className="w-24 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2 py-1 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                    />
                    <input
                      type="text"
                      aria-label="Bonus sababi"
                      value={bonusReason}
                      onChange={(e) => setBonusReason(e.target.value)}
                      className="flex-1 min-w-[120px] rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2 py-1 text-xs text-[#2B1622] dark:text-rose-50"
                    />
                    <button
                      type="button"
                      onClick={(e) => handleAdjustBonus(e, 1)}
                      className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      +Qo‘shish
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleAdjustBonus(e, -1)}
                      className="rounded-md border border-pink-200 dark:border-pink-900/60 px-2.5 py-1 text-xs text-[#2B1622] dark:text-rose-100"
                    >
                      -Yechish
                    </button>
                  </div>
                </div>
              );
            })()}

            {canViewPassport && selectedCustomer.passportSeriesNumber && (
              <div className="text-xs border border-pink-200 dark:border-pink-900/60 rounded-lg p-3 text-[#2B1622] dark:text-rose-100">
                <span className="font-semibold">Pasport (maxfiy):</span>{' '}
                <span className="font-mono">
                  {selectedCustomer.passportSeriesNumber} · Muddati: {selectedCustomer.passportExpiry || '—'}
                </span>
              </div>
            )}

            {/* 360 Chronological Unified Timeline */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9D174D] dark:text-pink-300 mb-3 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                360° To‘liq Muloqot va Tashrif Tarixi ({selectedTimeline.length})
              </h3>
              {selectedTimeline.length === 0 ? (
                <p className="text-xs text-[#7D5A68] py-4 text-center">
                  Hozircha harakatlar qayd etilmagan
                </p>
              ) : (
                <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-xs">
                  {selectedTimeline.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#2B1622] dark:text-rose-50">{item.title}</div>
                        <div className="text-[#7D5A68] dark:text-pink-200/75 mt-0.5 line-clamp-2">
                          {item.detail}
                        </div>
                        <div className="text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/60 mt-0.5">
                          {item.date}
                        </div>
                      </div>
                      {item.amount !== undefined && (
                        <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                          {formatMoney(item.amount, currency)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Customer + Duplicate Check Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCustomer(false);
            }}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 my-6"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              {editingCustomer ? 'Mijozni tahrirlash' : 'Yangi mijoz qo‘shish'}
            </h2>

            {duplicateAlert && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4" />
                  Ehtimoliy dublikat mijoz topildi!
                </div>
                {duplicateAlert.map((dup) => (
                  <div
                    key={dup.id}
                    className="flex items-center justify-between gap-2 pt-1 border-t border-amber-200 dark:border-amber-800"
                  >
                    <span>
                      {dup.fullName} ({dup.phone})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUseExistingDuplicate(dup)}
                      className="inline-flex items-center gap-1 rounded bg-amber-700 text-white px-2.5 py-1 text-xs font-medium"
                    >
                      <GitMerge className="w-3 h-3" />
                      Mavjudiga birlashtirish
                    </button>
                  </div>
                ))}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => submitCustomer(true)}
                    className="text-xs underline text-amber-900 dark:text-amber-200"
                  >
                    Baribir yangi profil sifatida yaratish
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                  Ism-familiya
                </label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                  Telefon ({cPhone ? normalizePhone(cPhone) : '+998...'})
                </label>
                <input
                  type="text"
                  required
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="90 123 45 67"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                  Tug‘ilgan sana
                </label>
                <input
                  type="date"
                  value={cBirth}
                  onChange={(e) => setCBirth(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                  Murojaat manbasi
                </label>
                <select
                  value={cSource}
                  onChange={(e) => setCSource(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="Instagram">Instagram</option>
                  <option value="Facebook">Facebook</option>
                  <option value="Telegram">Telegram</option>
                  <option value="Telefon">Telefon qo‘ng‘iroq</option>
                  <option value="AI Maslahatchi">AI Maslahatchi</option>
                  <option value="Tavsiya">Tavsiya</option>
                  <option value="Tashrif">To‘g‘ridan-to‘g‘ri tashrif</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                Telegram username (3 kun oldingi avto-eslatmalar uchun)
              </label>
              <input
                type="text"
                value={cTelegram}
                onChange={(e) => setCTelegram(e.target.value)}
                placeholder="@username"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                  Teri turi
                </label>
                <input
                  type="text"
                  value={cSkinType}
                  onChange={(e) => setCSkinType(e.target.value)}
                  placeholder="Masalan: Quruq va sezgir / Yog‘li / Aralash"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                  Kosmetolog parvarish retsepti
                </label>
                <textarea
                  rows={2}
                  value={cPrescription}
                  onChange={(e) => setCPrescription(e.target.value)}
                  placeholder="Uy parvarishi bo‘yicha tavsiyalar..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            {canViewPassport && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-pink-100 dark:border-pink-900/50">
                <div>
                  <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                    Pasport seriya/raqami (Avia)
                  </label>
                  <input
                    type="text"
                    value={cPassport}
                    onChange={(e) => setCPassport(e.target.value)}
                    placeholder="FA..."
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                    Pasport amal qilish muddati
                  </label>
                  <input
                    type="date"
                    value={cPassportExp}
                    onChange={(e) => setCPassportExp(e.target.value)}
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                Izoh
              </label>
              <textarea
                rows={2}
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#2B1622] dark:text-rose-100"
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

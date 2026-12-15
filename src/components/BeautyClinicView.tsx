import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { calculateUnifiedCheckout, formatMoney, readApiJson } from '../lib/crmRules.ts';
import type {
  Appointment,
  AppointmentStatus,
  ClinicService,
  CrmDatabaseState,
  PaymentMethod,
} from '../types/crm.ts';

interface BeautyClinicViewProps {
  data: CrmDatabaseState;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Yozilgan',
  confirmed: 'Tasdiqlangan',
  arrived: 'Keldi',
  completed: 'Bajarildi',
  cancelled: 'Bekor qilindi',
};

const HOUR_SLOTS = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
];

export const BeautyClinicView: React.FC<BeautyClinicViewProps> = ({
  data,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'calendar' | 'services' | 'cosmetologists'>('calendar');
  const [calScope, setCalScope] = useState<'day' | 'week' | 'month'>('day');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [payingAppt, setPayingAppt] = useState<Appointment | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer'>('card');

  const [bCustomerId, setBCustomerId] = useState(data.customers[0]?.id || '');
  const cosmetologists = useMemo(
    () => data.staff.filter((s) => s.role === 'cosmetologist' && s.active),
    [data.staff],
  );
  const [bCosmetologistId, setBCosmetologistId] = useState(cosmetologists[0]?.id || '');
  const [bServiceId, setBServiceId] = useState(data.clinicServices[0]?.id || '');
  const [bDate, setBDate] = useState(selectedDate);
  const [bTime, setBTime] = useState('11:00');
  const [bPaid, setBPaid] = useState('0');
  const [bMethod, setBMethod] = useState<PaymentMethod>('cash');
  const [bNextVisitDate, setBNextVisitDate] = useState('');
  const [bNextVisitNote, setBNextVisitNote] = useState('');

  // Unified 1-click checkout modal state
  const [checkoutAppt, setCheckoutAppt] = useState<Appointment | null>(null);
  const [bundleCart, setBundleCart] = useState<{ productId: string; qty: number }[]>([]);
  const [checkoutMethod, setCheckoutMethod] = useState<'cash' | 'card' | 'transfer'>('card');
  const [checkoutRedeemBonus, setCheckoutRedeemBonus] = useState(false);
  const [checkoutPaidNow, setCheckoutPaidNow] = useState('');
  const [checkoutDueDate, setCheckoutDueDate] = useState('');
  const [checkoutNextVisitDate, setCheckoutNextVisitDate] = useState('');
  const [checkoutNextVisitNote, setCheckoutNextVisitNote] = useState('');
  const [checkoutPrescription, setCheckoutPrescription] = useState('');
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);

  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<ClinicService | null>(null);
  const [srvName, setSrvName] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvPrice, setSrvPrice] = useState('');
  const [srvDur, setSrvDur] = useState('60');

  const currency = data.settings.currency;

  const filteredAppointments = useMemo(() => {
    return data.appointments.filter((a) => {
      if (calScope === 'day') return a.date === selectedDate;
      if (calScope === 'month') return a.date.slice(0, 7) === selectedDate.slice(0, 7);
      const diff = Math.abs(
        (new Date(a.date).getTime() - new Date(selectedDate).getTime()) / 86400000,
      );
      return diff <= 6;
    });
  }, [data.appointments, calScope, selectedDate]);

  const checkoutCustomer = useMemo(
    () => (checkoutAppt ? data.customers.find((c) => c.id === checkoutAppt.customerId) : undefined),
    [checkoutAppt, data.customers],
  );

  const checkoutCartEntries = useMemo(() => {
    return bundleCart
      .map((item) => {
        const product = data.products.find((p) => p.id === item.productId);
        return product ? { product, qty: item.qty } : null;
      })
      .filter((x): x is { product: typeof data.products[number]; qty: number } => Boolean(x));
  }, [bundleCart, data.products]);

  const checkoutCalc = useMemo(() => {
    if (!checkoutAppt) return null;
    const customerBonus = Math.max(0, Math.round(checkoutCustomer?.bonusPoints ?? 0));
    const prelim = calculateUnifiedCheckout({
      appointmentTotal: checkoutAppt.totalAmount,
      appointmentAlreadyPaid: checkoutAppt.paidAmount,
      cart: checkoutCartEntries,
      customerBonusBalance: customerBonus,
      redeemBonus: checkoutRedeemBonus ? customerBonus : 0,
      paidNow: Number(checkoutPaidNow || 0),
      cashbackPercent: data.settings.loyaltyCashbackPercent ?? 2,
    });
    return prelim;
  }, [
    checkoutAppt,
    checkoutCustomer,
    checkoutCartEntries,
    checkoutRedeemBonus,
    checkoutPaidNow,
    data.settings.loyaltyCashbackPercent,
  ]);

  const openUnifiedCheckout = (appt: Appointment) => {
    const cust = data.customers.find((c) => c.id === appt.customerId);
    const remaining = Math.max(0, appt.totalAmount - appt.paidAmount);
    setCheckoutAppt(appt);
    setBundleCart([]);
    setCheckoutMethod('card');
    setCheckoutRedeemBonus(false);
    setCheckoutPaidNow(String(remaining));
    const defaultDue = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    setCheckoutDueDate(appt.dueDate || defaultDue);
    setCheckoutNextVisitDate(appt.nextVisitDate || '');
    setCheckoutNextVisitNote(appt.nextVisitNote || '');
    setCheckoutPrescription(cust?.carePrescription || '');
  };

  const adjustBundleProduct = (productId: string, delta: number) => {
    setBundleCart((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      const nextQty = (existing?.qty || 0) + delta;
      if (nextQty <= 0) {
        return prev.filter((i) => i.productId !== productId);
      }
      if (existing) {
        return prev.map((i) => (i.productId === productId ? { ...i, qty: nextQty } : i));
      }
      return [...prev, { productId, qty: nextQty }];
    });
  };

  const handleCompleteUnifiedCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutAppt || !checkoutCalc) return;
    if (!checkoutCalc.valid) {
      notify('error', checkoutCalc.error || 'Savatni tekshiring');
      return;
    }
    setCheckoutSubmitting(true);
    try {
      const customerBonus = Math.max(0, Math.round(checkoutCustomer?.bonusPoints ?? 0));
      const resp = await apiFetch('/api/smartcrm/checkout/complete', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: checkoutAppt.id,
          paymentMethod: checkoutMethod,
          items: bundleCart,
          redeemBonus: checkoutRedeemBonus ? customerBonus : 0,
          paidNow: checkoutPaidNow.trim() === '' ? checkoutCalc.netPayable : Math.max(0, Number(checkoutPaidNow) || 0),
          dueDate: checkoutCalc.remainingDebt > 0 ? checkoutDueDate : undefined,
          nextVisitDate: checkoutNextVisitDate || undefined,
          nextVisitNote: checkoutNextVisitNote.trim() || undefined,
          carePrescription: checkoutPrescription.trim() || undefined,
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Qabulni yakunlashda xatolik');
        return;
      }
      notify(
        'success',
        `Qabul yakunlandi · Chek: ${formatMoney(checkoutCalc.totalPaidApplied, currency)} (+${formatMoney(checkoutCalc.earnedCashback, currency)} keshbek)`,
      );
      setCheckoutAppt(null);
      await onRefresh();
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const srv = data.clinicServices.find((s) => s.id === bServiceId);
    const resp = await apiFetch('/api/crm/clinic/appointments', {
      method: 'POST',
      body: JSON.stringify({
        customerId: bCustomerId,
        cosmetologistId: bCosmetologistId,
        serviceId: bServiceId,
        date: bDate,
        time: bTime,
        totalAmount: srv?.price || 0,
        paidAmount: Number(bPaid) || 0,
        paymentMethod: bMethod,
        nextVisitDate: bNextVisitDate || undefined,
        nextVisitNote: bNextVisitNote.trim() || undefined,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Qabul yozilmadi');
      return;
    }
    notify('success', 'Qabul muvaffaqiyatli yozildi');
    setShowBookingModal(false);
    setBNextVisitDate('');
    setBNextVisitNote('');
    await onRefresh();
  };

  const handleUpdateNextVisitDate = async (id: string, nextVisitDate: string) => {
    const resp = await apiFetch(`/api/crm/clinic/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ nextVisitDate }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Qayta kelish sanasi saqlanmadi');
      return;
    }
    notify(
      'success',
      nextVisitDate
        ? `Qayta kelish sanasi saqlandi (${nextVisitDate}) — 3 kun oldin Telegram eslatma ketadi`
        : 'Qayta kelish sanasi olib tashlandi',
    );
    await onRefresh();
  };

  const handleStatusChange = async (id: string, status: AppointmentStatus) => {
    const resp = await apiFetch(`/api/crm/clinic/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Holat yangilanmadi');
      return;
    }
    notify('success', `Holat yangilandi: ${STATUS_LABELS[status]}`);
    await onRefresh();
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingAppt) return;
    const resp = await apiFetch(`/api/crm/clinic/appointments/${payingAppt.id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ amount: Number(payAmount), method: payMethod }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'To‘lov kiritilmadi');
      return;
    }
    notify('success', 'To‘lov qabul qilindi');
    setPayingAppt(null);
    setPayAmount('');
    await onRefresh();
  };

  const openServiceModal = (srv?: ClinicService) => {
    if (srv) {
      setEditingService(srv);
      setSrvName(srv.name);
      setSrvDesc(srv.description);
      setSrvPrice(String(srv.price));
      setSrvDur(String(srv.durationMinutes));
    } else {
      setEditingService(null);
      setSrvName('');
      setSrvDesc('');
      setSrvPrice('');
      setSrvDur('60');
    }
    setShowServiceModal(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingService
      ? `/api/crm/clinic/services/${editingService.id}`
      : '/api/crm/clinic/services';
    const method = editingService ? 'PATCH' : 'POST';
    const resp = await apiFetch(url, {
      method,
      body: JSON.stringify({
        name: srvName,
        description: srvDesc,
        price: Number(srvPrice) || 0,
        durationMinutes: Number(srvDur) || 60,
        active: true,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Saqlashda xatolik');
      return;
    }
    notify('success', editingService ? 'Xizmat yangilandi' : 'Yangi xizmat qo‘shildi');
    setShowServiceModal(false);
    await onRefresh();
  };

  const handleDeleteService = async (id: string) => {
    const resp = await apiFetch(`/api/crm/clinic/services/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      notify('success', 'Xizmat o‘chirildi');
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-white dark:bg-[#22131B] shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 flex flex-col justify-between">
            <div>
              <div className="text-xs font-semibold text-[#C94A7C] dark:text-pink-400 uppercase tracking-wider">
                Feya Business CRM .uz · Beauty Clinic
              </div>
              <h1 className="mt-1 text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50">
                Kosmetologiya klinikasi va shifokorlar taqvimi
              </h1>
              <p className="mt-1.5 text-sm text-[#7D5A68] dark:text-pink-200/75">
                Shifokorlar soatlik jadvali, band va bo‘sh vaqtlar nazorati hamda xizmat + uy parvarishi kosmetikasini bir bosishda chekka birlashtirish.
              </p>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setBCustomerId(data.customers[0]?.id || '');
                  setBCosmetologistId(cosmetologists[0]?.id || '');
                  setBServiceId(data.clinicServices[0]?.id || '');
                  setBDate(selectedDate);
                  setShowBookingModal(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-sm font-medium text-white transition whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Qabulga yozish
              </button>
              <button
                type="button"
                onClick={() => openServiceModal()}
                className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-4 py-2 text-sm font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 transition whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
                Yangi xizmat
              </button>
            </div>
          </div>
          <div className="lg:col-span-5 h-44 lg:h-auto relative">
            <img
              src="/assets/images/clinic_banner_1796874605748.jpg"
              alt="Feya Business CRM .uz Beauty Clinic muolaja xonasi"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60">
          {(
            [
              ['calendar', 'Qabul kalendari'],
              ['services', 'Xizmatlar'],
              ['cosmetologists', 'Kosmetologlar'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                subTab === id
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'calendar' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60">
              {(
                [
                  ['day', 'Kunlik'],
                  ['week', 'Haftalik'],
                  ['month', 'Oylik'],
                ] as const
              ).map(([s, l]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setCalScope(s)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                    calScope === s
                      ? 'bg-[#C94A7C] text-white'
                      : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <input
              type="date"
              aria-label="Kalendar sanasi"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs text-[#2B1622] dark:text-rose-50 font-mono focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
            />
          </div>
        )}
      </div>

      {/* Calendar: Cosmetologist Hourly Availability Matrix + Appointments Table */}
      {subTab === 'calendar' && (
        <div className="space-y-5">
          {calScope === 'day' && cosmetologists.length > 0 && (
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-display font-bold text-[#2B1622] dark:text-rose-50">
                  Kosmetolog-shifokorlar soatlik jadvali ({selectedDate})
                </h2>
                <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                  Bo‘sh katakni bosib darhol qabulga yozishingiz mumkin
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[640px]">
                  <thead>
                    <tr className="border-b border-pink-200/80 dark:border-pink-900/50 text-[#7D5A68] dark:text-pink-200/75">
                      <th className="py-2 pr-3 text-left font-mono w-20">Soat</th>
                      {cosmetologists.map((doc) => (
                        <th key={doc.id} className="py-2 px-2 text-left font-semibold text-[#2B1622] dark:text-rose-50">
                          {doc.fullName}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                    {HOUR_SLOTS.map((slotHour) => {
                      const slotMinutes = Number(slotHour.slice(0, 2)) * 60;
                      return (
                        <tr key={slotHour}>
                          <td className="py-2 pr-3 font-mono font-medium text-[#7D5A68] dark:text-pink-200/75">
                            {slotHour}
                          </td>
                          {cosmetologists.map((doc) => {
                            const booked = data.appointments.find((a) => {
                              if (a.cosmetologistId !== doc.id || a.date !== selectedDate || a.status === 'cancelled') {
                                return false;
                              }
                              const [ah, am] = a.time.split(':').map(Number);
                              const startM = ah * 60 + am;
                              const endM = startM + (a.durationMinutes || 60);
                              return slotMinutes >= startM && slotMinutes < endM;
                            });

                            if (booked) {
                              const cust = data.customers.find((c) => c.id === booked.customerId);
                              const srv = data.clinicServices.find((s) => s.id === booked.serviceId);
                              return (
                                <td key={doc.id} className="py-1.5 px-2">
                                  <div className="rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60 px-2.5 py-1.5">
                                    <div className="font-semibold text-[#9D174D] dark:text-pink-200 truncate">
                                      {cust?.fullName || 'Mijoz'}
                                    </div>
                                    <div className="text-[11px] text-[#5C3A47] dark:text-pink-200/80 truncate">
                                      {srv?.name} · {booked.time}
                                    </div>
                                  </div>
                                </td>
                              );
                            }

                            return (
                              <td key={doc.id} className="py-1.5 px-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBCustomerId(data.customers[0]?.id || '');
                                    setBCosmetologistId(doc.id);
                                    setBServiceId(data.clinicServices[0]?.id || '');
                                    setBDate(selectedDate);
                                    setBTime(slotHour);
                                    setShowBookingModal(true);
                                  }}
                                  className="w-full text-left rounded-lg border border-dashed border-pink-200 dark:border-pink-900/60 px-2.5 py-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition"
                                >
                                  Bo‘sh · + Yozish
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
            {filteredAppointments.length === 0 ? (
              <div className="p-10 text-center">
                <Calendar className="w-8 h-8 text-pink-300 dark:text-pink-800 mx-auto" />
                <p className="mt-2 text-sm text-[#7D5A68] dark:text-pink-200/75">
                  Tanlangan davrda qabullar yo‘q
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-pink-200/80 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Sana va vaqt</th>
                      <th className="py-3 px-4 font-medium">Mijoz</th>
                      <th className="py-3 px-4 font-medium">Xizmat</th>
                      <th className="py-3 px-4 font-medium">Kosmetolog</th>
                      <th className="py-3 px-4 font-medium">Qayta kelish sanasi</th>
                      <th className="py-3 px-4 font-medium">Holat</th>
                      <th className="py-3 px-4 font-medium text-right">To‘lov / Qarzdorlik</th>
                      <th className="py-3 px-4 font-medium text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                    {filteredAppointments.map((a) => {
                      const cust = data.customers.find((c) => c.id === a.customerId);
                      const srv = data.clinicServices.find((s) => s.id === a.serviceId);
                      const cosm = data.staff.find((s) => s.id === a.cosmetologistId);
                      const debt = Math.max(0, a.totalAmount - a.paidAmount);

                      return (
                        <tr key={a.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#5C3A47] dark:text-pink-100 whitespace-nowrap">
                            {a.date} · {a.time} ({a.durationMinutes} daq)
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#2B1622] dark:text-rose-50">
                              {cust?.fullName || 'Noma’lum'}
                            </div>
                            <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
                              {cust?.phone}
                              {cust?.telegramUsername && (
                                <span className="ml-1 text-[#9D174D] dark:text-pink-300">
                                  · {cust.telegramUsername}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#5C3A47] dark:text-pink-100">
                            {srv?.name || 'Xizmat'}
                          </td>
                          <td className="py-3 px-4 text-[#5C3A47] dark:text-pink-100">
                            {cosm?.fullName || '—'}
                          </td>
                          <td className="py-3 px-4">
                            <input
                              type="date"
                              aria-label={`Qayta kelish sanasi ${cust?.fullName || a.id}`}
                              value={a.nextVisitDate || ''}
                              onChange={(e) => handleUpdateNextVisitDate(a.id, e.target.value)}
                              className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2 py-1 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                            />
                            {a.nextVisitNote && (
                              <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 mt-0.5 truncate max-w-[150px]">
                                {a.nextVisitNote}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              aria-label={`Qabul holati ${cust?.fullName}`}
                              value={a.status}
                              onChange={(e) =>
                                handleStatusChange(a.id, e.target.value as AppointmentStatus)
                              }
                              className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2 py-1 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                            >
                              {Object.entries(STATUS_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                            <div className="text-[#2B1622] dark:text-rose-50">
                              {formatMoney(a.paidAmount, currency)} / {formatMoney(a.totalAmount, currency)}
                            </div>
                            {debt > 0 && a.status !== 'cancelled' && (
                              <div className="text-amber-600 dark:text-amber-400">
                                Qarz: {formatMoney(debt, currency)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            {a.status !== 'cancelled' && a.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => openUnifiedCheckout(a)}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Bir bosishda yakunlash
                              </button>
                            )}
                            {debt > 0 && a.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingAppt(a);
                                  setPayAmount(String(debt));
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2.5 py-1 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                To‘lov
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Services Catalog */}
      {subTab === 'services' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.clinicServices.map((srv) => (
            <div
              key={srv.id}
              className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 flex flex-col justify-between shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#2B1622] dark:text-rose-50">
                    {srv.name}
                  </h3>
                  <span className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75">
                    {srv.durationMinutes} daq
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#7D5A68] dark:text-pink-200/75 leading-relaxed">
                  {srv.description}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-pink-100 dark:border-pink-900/50 flex items-center justify-between">
                <span className="text-sm font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                  {formatMoney(srv.price, currency)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openServiceModal(srv)}
                    className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                  >
                    Tahrirlash
                  </button>
                  <button
                    type="button"
                    aria-label={`O‘chirish ${srv.name}`}
                    onClick={() => handleDeleteService(srv.id)}
                    className="text-[#7D5A68] hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cosmetologists Performance & Schedule */}
      {subTab === 'cosmetologists' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cosmetologists.map((doc) => {
            const docAppts = data.appointments.filter(
              (a) => a.cosmetologistId === doc.id && a.status !== 'cancelled',
            );
            const uniqueClients = new Set(docAppts.map((a) => a.customerId)).size;
            const totalRev = docAppts.reduce((s, a) => s + a.paidAmount, 0);
            return (
              <div
                key={doc.id}
                className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
                      {doc.fullName}
                    </h3>
                    <p className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
                      {doc.specialty || 'Kosmetolog'} · {doc.workSchedule || 'Jadval belgilanmagan'}
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3 pt-3 border-t border-pink-100 dark:border-pink-900/50 text-xs">
                  <div>
                    <div className="text-[#7D5A68] dark:text-pink-200/75">Qabullar</div>
                    <div className="mt-0.5 text-base font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                      {docAppts.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#7D5A68] dark:text-pink-200/75">Mijozlar</div>
                    <div className="mt-0.5 text-base font-mono font-semibold tabular-nums text-[#2B1622] dark:text-rose-50">
                      {uniqueClients}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#7D5A68] dark:text-pink-200/75">Tushum</div>
                    <div className="mt-0.5 text-base font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(totalRev, currency)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Unified 1-Click Checkout Modal */}
      {checkoutAppt && checkoutCalc && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCompleteUnifiedCheckout}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  Bir bosishda qabulni yakunlash (Xizmat + Uy parvarishi)
                </h2>
                <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                  {checkoutCustomer?.fullName || 'Mijoz'} · {checkoutAppt.date} {checkoutAppt.time}
                </p>
              </div>
              <button
                type="button"
                aria-label="Oynani yopish"
                onClick={() => setCheckoutAppt(null)}
                className="p-1.5 rounded-lg text-[#7D5A68] hover:text-[#2B1622] dark:hover:text-rose-50 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#2B1622] dark:text-rose-50">
                Uy parvarishi kosmetikalarini chekka qo‘shish (ixtiyoriy)
              </div>
              <div className="max-h-44 overflow-y-auto border border-pink-200 dark:border-pink-900/60 rounded-xl divide-y divide-pink-100 dark:divide-pink-900/50">
                {data.products
                  .filter((p) => p.active && p.stockQty > 0)
                  .map((p) => {
                    const qty = bundleCart.find((i) => i.productId === p.id)?.qty || 0;
                    return (
                      <div
                        key={p.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#2B1622] dark:text-rose-50 truncate">
                            {p.name}
                          </div>
                          <div className="text-[#7D5A68] dark:text-pink-200/75 font-mono">
                            {formatMoney(p.salePrice, currency)} · Qoldiq: {p.stockQty} dona
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => adjustBundleProduct(p.id, -1)}
                            disabled={qty === 0}
                            className="w-7 h-7 rounded-md border border-pink-200 dark:border-pink-900/60 text-xs disabled:opacity-40 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
                          >
                            -
                          </button>
                          <span className="w-6 text-center font-mono tabular-nums font-semibold">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustBundleProduct(p.id, 1)}
                            disabled={qty >= p.stockQty}
                            className="w-7 h-7 rounded-md border border-pink-200 dark:border-pink-900/60 text-xs disabled:opacity-40 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Kosmetolog uy parvarishi retsepti (Mijoz shaxsiy kabinetida ko‘rinadi)
              </label>
              <textarea
                rows={2}
                value={checkoutPrescription}
                onChange={(e) => setCheckoutPrescription(e.target.value)}
                placeholder="Masalan: Ertalab SPF 50 krem, kechqurun Gialuron zardobi..."
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            {(checkoutCustomer?.bonusPoints || 0) > 0 && (
              <label className="flex items-center justify-between gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FCE7F3] dark:bg-pink-950/40 px-3.5 py-2.5 text-xs cursor-pointer">
                <span className="font-medium text-[#9D174D] dark:text-pink-200">
                  Mijoz keshbek bonusini ishlatish ({formatMoney(checkoutCustomer?.bonusPoints || 0, currency)})
                </span>
                <input
                  type="checkbox"
                  checked={checkoutRedeemBonus}
                  onChange={(e) => setCheckoutRedeemBonus(e.target.checked)}
                />
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  To‘lov usuli
                </label>
                <select
                  value={checkoutMethod}
                  onChange={(e) => setCheckoutMethod(e.target.value as 'cash' | 'card' | 'transfer')}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                >
                  <option value="card">Plastik karta</option>
                  <option value="cash">Naqd pul</option>
                  <option value="transfer">Bank o‘tkazmasi</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Hozir to‘lanayotgan summa
                </label>
                <input
                  type="number"
                  min={0}
                  value={checkoutPaidNow}
                  onChange={(e) => setCheckoutPaidNow(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Nasiya to‘lov sanasi
                </label>
                <input
                  type="date"
                  value={checkoutDueDate}
                  onChange={(e) => setCheckoutDueDate(e.target.value)}
                  disabled={checkoutCalc.remainingDebt <= 0}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8]/60 dark:bg-[#12090E] p-3">
              <div>
                <label className="block text-xs font-medium text-[#9D174D] dark:text-pink-300 mb-1">
                  Qayta kelish sanasi (3 kun oldin Telegram eslatma)
                </label>
                <input
                  type="date"
                  value={checkoutNextVisitDate}
                  onChange={(e) => setCheckoutNextVisitDate(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Keyingi muolaja / nazorat izohi
                </label>
                <input
                  type="text"
                  value={checkoutNextVisitNote}
                  onChange={(e) => setCheckoutNextVisitNote(e.target.value)}
                  placeholder="Masalan: Mezoterapiya 2-seans..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-4 space-y-1.5 text-xs">
              <div className="flex justify-between text-[#5C3A47] dark:text-pink-100/80">
                <span>Muolaja qoldiq to‘lovi:</span>
                <span className="font-mono tabular-nums">{formatMoney(checkoutCalc.serviceTotal, currency)}</span>
              </div>
              <div className="flex justify-between text-[#5C3A47] dark:text-pink-100/80">
                <span>Qo‘shilgan kosmetika mahsulotlari:</span>
                <span className="font-mono tabular-nums">{formatMoney(checkoutCalc.storeNetTotal, currency)}</span>
              </div>
              {checkoutCalc.redeemedBonus > 0 && (
                <div className="flex justify-between text-[#9D174D] dark:text-pink-300">
                  <span>Bonus yechildi:</span>
                  <span className="font-mono tabular-nums">-{formatMoney(checkoutCalc.redeemedBonus, currency)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-[#2B1622] dark:text-rose-50 pt-1 border-t border-pink-200/80 dark:border-pink-900/50">
                <span>Jami to‘lanadigan summa:</span>
                <span className="font-mono tabular-nums">{formatMoney(checkoutCalc.netPayable, currency)}</span>
              </div>
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                <span>Yig‘iladigan keshbek:</span>
                <span className="font-mono tabular-nums">+{formatMoney(checkoutCalc.earnedCashback, currency)}</span>
              </div>
              {checkoutCalc.remainingDebt > 0 && (
                <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                  <span>Nasiya / Qoldiq qarz:</span>
                  <span className="font-mono tabular-nums">{formatMoney(checkoutCalc.remainingDebt, currency)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckoutAppt(null)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={checkoutSubmitting}
                className="px-5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60"
              >
                {checkoutSubmitting ? 'Saqlanmoqda...' : 'Chekni yopish va saqlash'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Booking Modal */}
      {showBookingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleBook}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Yangi qabulga yozish
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Mijoz
                </label>
                <select
                  required
                  value={bCustomerId}
                  onChange={(e) => setBCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                >
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Kosmetolog
                </label>
                <select
                  required
                  value={bCosmetologistId}
                  onChange={(e) => setBCosmetologistId(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                >
                  {cosmetologists.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Xizmat
              </label>
              <select
                required
                value={bServiceId}
                onChange={(e) => setBServiceId(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              >
                {data.clinicServices.filter((s) => s.active).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {formatMoney(s.price, currency)} ({s.durationMinutes} daq)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Sana
                </label>
                <input
                  type="date"
                  required
                  value={bDate}
                  onChange={(e) => setBDate(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Vaqt
                </label>
                <input
                  type="time"
                  required
                  value={bTime}
                  onChange={(e) => setBTime(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Oldindan to‘lov
                </label>
                <input
                  type="number"
                  min={0}
                  value={bPaid}
                  onChange={(e) => setBPaid(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  To‘lov usuli
                </label>
                <select
                  value={bMethod}
                  onChange={(e) => setBMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                >
                  <option value="cash">Naqd pul</option>
                  <option value="card">Plastik karta</option>
                  <option value="transfer">Bank o‘tkazmasi</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8]/60 dark:bg-[#12090E] p-3">
              <div>
                <label className="block text-xs font-medium text-[#9D174D] dark:text-pink-300 mb-1">
                  Qayta kelish sanasi (ixtiyoriy)
                </label>
                <input
                  type="date"
                  value={bNextVisitDate}
                  onChange={(e) => setBNextVisitDate(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Qayta kelish maqsadi
                </label>
                <input
                  type="text"
                  value={bNextVisitNote}
                  onChange={(e) => setBNextVisitNote(e.target.value)}
                  placeholder="Masalan: Takroriy ko‘rik"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBookingModal(false)}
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

      {/* Payment Modal */}
      {payingAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddPayment}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
              To‘lov qabul qilish
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Summa
              </label>
              <input
                type="number"
                required
                min={1}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                To‘lov usuli
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'cash' | 'card' | 'transfer')}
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
                onClick={() => setPayingAppt(null)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
              >
                Yopish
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

      {/* Service Modal */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              {editingService ? 'Xizmatni tahrirlash' : 'Yangi kosmetologiya xizmati'}
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Xizmat nomi
              </label>
              <input
                type="text"
                required
                value={srvName}
                onChange={(e) => setSrvName(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Tavsifi
              </label>
              <textarea
                rows={2}
                value={srvDesc}
                onChange={(e) => setSrvDesc(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Narxi
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={srvPrice}
                  onChange={(e) => setSrvPrice(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Davomiyligi (daqiqa)
                </label>
                <input
                  type="number"
                  required
                  min={5}
                  value={srvDur}
                  onChange={(e) => setSrvDur(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowServiceModal(false)}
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
    </div>
  );
};

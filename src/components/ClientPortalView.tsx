import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  Gift,
  Phone,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { formatMoney, readApiJson } from '../lib/crmRules.ts';
import { COMPANY_MOTTO_SIGNATURE, COMPANY_MOTTO_TEXT } from '../lib/i18n.ts';
import type { ClientPortalSummary } from '../types/crm.ts';

interface ClientPortalViewProps {
  onBack: () => void;
}

const STATUS_UZ: Record<string, string> = {
  scheduled: 'Yozilgan',
  confirmed: 'Tasdiqlangan',
  arrived: 'Keldi',
  completed: 'Yakunlangan',
  cancelled: 'Bekor qilingan',
};

export const ClientPortalView: React.FC<ClientPortalViewProps> = ({ onBack }) => {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [portal, setPortal] = useState<ClientPortalSummary | null>(null);

  const performLookup = async (targetPhone: string) => {
    setError('');
    setLoading(true);
    try {
      const resp = await fetch('/api/portal/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: targetPhone }),
      });
      const parsed = await readApiJson<{ portal?: ClientPortalSummary }>(resp);
      if (!parsed.ok || !parsed.data.portal) {
        setPortal(null);
        setError(parsed.error || 'Profil topilmadi');
        return;
      }
      setPortal(parsed.data.portal);
    } catch {
      setError('Server bilan bog‘lanishda xatolik yuz berdi. Qayta urinib ko‘ring.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    await performLookup(phone.trim());
  };

  return (
    <div className="min-h-screen bg-[#FFEBF3] dark:bg-[#180D13] text-[#2B1622] dark:text-rose-50">
      <div className="w-full bg-gradient-to-r from-[#FBCFE8] via-[#FCE7F3] to-[#FBCFE8] dark:bg-[#2B1722] border-b border-pink-300/80 dark:border-pink-900/50 px-4 py-1.5 text-center">
        <p className="font-display font-semibold text-[11px] sm:text-xs embossed-motto">
          {COMPANY_MOTTO_TEXT}{' '}
          <span className="font-bold italic text-[#BE185D] dark:text-pink-200">
            {COMPANY_MOTTO_SIGNATURE}
          </span>
        </p>
      </div>

      <header className="bg-white dark:bg-[#22131B] border-b border-pink-200/80 dark:border-pink-900/50">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#C94A7C] flex items-center justify-center font-display font-bold text-sm text-white shrink-0">
              F
            </div>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold tracking-tight truncate text-[#2B1622] dark:text-rose-50">
                Feya Business CRM .uz · Mijozlar Shaxsiy Kabineti
              </div>
              <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 truncate">
                Keshbek balansi, shifokor retsepti va muolajalar tarixi
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] hover:bg-[#FCE7F3] dark:hover:bg-pink-950/50 px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:text-pink-200 transition whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            CRM Kirishga qaytish
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 page-enter">
        <section className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl p-6 sm:p-7">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50">
            Shaxsiy kabinetga telefon raqami orqali kirish
          </h1>
          <p className="mt-1.5 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Yig‘ilgan keshbek bonuslaringiz, kosmetolog tavsiya etgan parvarish retsepti va qoldiq to‘lovlarni ko‘rish uchun telefon raqamingizni kiriting.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Phone className="w-4 h-4 text-[#7D5A68] absolute left-3.5 top-3.5" />
              <label htmlFor="portal-phone-input" className="sr-only">
                Telefon raqami
              </label>
              <input
                id="portal-phone-input"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+998 90 123 45 67"
                className="w-full rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] pl-10 pr-4 py-2.5 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C94A7C] hover:bg-[#B03968] text-white px-5 py-2.5 text-sm font-semibold transition disabled:opacity-60 whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {loading ? 'Tekshirilmoqda...' : 'Kabinetni ochish'}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
            <span>Tezkor sinov raqamlari:</span>
            <button
              type="button"
              onClick={() => {
                setPhone('+998901234567');
                performLookup('+998901234567');
              }}
              className="px-2.5 py-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-[#FCE7F3] dark:bg-pink-950/40 text-[#9D174D] dark:text-pink-300 font-mono hover:bg-pink-200/70 transition"
            >
              +998901234567 (Dilnoza Saidova)
            </button>
            <button
              type="button"
              onClick={() => {
                setPhone('+998977008899');
                performLookup('+998977008899');
              }}
              className="px-2.5 py-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-[#FCE7F3] dark:bg-pink-950/40 text-[#9D174D] dark:text-pink-300 font-mono hover:bg-pink-200/70 transition"
            >
              +998977008899 (Kamola Usmanova · Nasiya)
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}
        </section>

        {portal && (
          <div className="space-y-6 page-enter">
            {/* Loyalty + Nasiya Summary */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-7 rounded-2xl bg-gradient-to-br from-[#FFF0F5] via-white to-[#FCE7F3] dark:from-[#2B1520] dark:via-[#22131B] dark:to-[#2B1520] text-[#2B1622] dark:text-rose-50 p-6 flex flex-col justify-between border border-pink-200 dark:border-pink-900/60 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-[#C94A7C] dark:text-pink-300 font-semibold">
                      Sodiqlik va Keshbek Kartasi
                    </div>
                    <h2 className="mt-1 text-xl font-display font-bold text-[#2B1622] dark:text-rose-50">{portal.customerName}</h2>
                    <div className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75 mt-0.5">{portal.phone}</div>
                  </div>
                  <div className="px-2.5 py-1 rounded-md bg-white dark:bg-[#12090E] border border-pink-200 dark:border-pink-800 text-xs font-semibold text-[#9D174D] dark:text-pink-200 shadow-xs">
                    {portal.tier} maqomi
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-pink-200/80 dark:border-pink-900/50 flex items-end justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#6E3550] dark:text-pink-200/80 inline-flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-300" />
                      To‘plangan keshbek / bonus
                    </div>
                    <div className="mt-1 text-3xl font-display font-bold font-mono tabular-nums text-[#9D174D] dark:text-pink-300">
                      {formatMoney(portal.cashbackBalance, 'UZS')}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                    Keyingi muolaja yoki kosmetika xaridida ishlatish mumkin
                  </div>
                </div>
              </div>

              <div className="md:col-span-5 rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#7D5A68] dark:text-pink-200/75">
                    <CreditCard className="w-4 h-4 text-[#9D174D] dark:text-pink-300" />
                    Nasiya va to‘lov holati
                  </div>
                  <div
                    className={`mt-2 text-2xl font-display font-bold font-mono tabular-nums ${
                      portal.remainingDebt > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {portal.remainingDebt > 0
                      ? formatMoney(portal.remainingDebt, 'UZS')
                      : 'Qarzdorlik yo‘q'}
                  </div>
                  {portal.remainingDebt > 0 && portal.nextDueDate && (
                    <p className="mt-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
                      Navbatdagi to‘lov muddati:{' '}
                      <span className="font-mono font-semibold text-[#2B1622] dark:text-rose-50">
                        {portal.nextDueDate}
                      </span>
                    </p>
                  )}
                </div>
                <div className="mt-4 pt-3 border-t border-pink-100 dark:border-pink-900/50 flex items-center gap-2 text-xs text-[#7D5A68] dark:text-pink-200/75">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Barcha to‘lovlar kassa cheki orqali rasmiylashtirilgan</span>
                </div>
              </div>
            </div>

            {/* Care Prescription & Skin Profile */}
            <section className="rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-[#9D174D] dark:text-pink-300" />
                  Kosmetolog tavsiya etgan parvarish retsepti
                </h3>
                {portal.skinType && (
                  <span className="text-xs font-medium text-[#9D174D] dark:text-pink-300">
                    Teri turi: {portal.skinType}
                  </span>
                )}
              </div>
              <p className="text-sm leading-relaxed text-[#2B1622] dark:text-rose-100 bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200/70 dark:border-pink-900/50 rounded-xl p-4">
                {portal.carePrescription ||
                  'Hozircha shaxsiy uy parvarishi retsepti kiritilmagan. Navbatdagi qabulda shifokoringizdan so‘rang.'}
              </p>
            </section>

            {/* Treatment & Purchase History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 p-6">
                <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2 mb-4">
                  <Calendar className="w-4 h-4 text-[#9D174D] dark:text-pink-300" />
                  O‘tgan va rejalashtirilgan muolajalar
                </h3>
                {portal.treatmentHistory.length === 0 ? (
                  <p className="text-xs text-[#7D5A68] py-4 text-center">
                    Muolajalar tarixi mavjud emas
                  </p>
                ) : (
                  <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
                    {portal.treatmentHistory.map((item) => {
                      const debt = Math.max(0, item.totalAmount - item.paidAmount);
                      return (
                        <div key={item.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                          <div>
                            <div className="font-semibold text-[#2B1622] dark:text-rose-50 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-300 shrink-0" />
                              {item.serviceName}
                            </div>
                            <div className="text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                              {item.cosmetologistName} · {item.date} {item.time} · {STATUS_UZ[item.status] || item.status}
                            </div>
                            {item.nextVisitDate && (
                              <div className="mt-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300">
                                Qayta kelish sanasi: <span className="font-mono">{item.nextVisitDate}</span>
                              </div>
                            )}
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="font-semibold text-[#2B1622] dark:text-rose-50">
                              {formatMoney(item.totalAmount, 'UZS')}
                            </div>
                            <div className="text-emerald-600 dark:text-emerald-400">
                              To‘landi: {formatMoney(item.paidAmount, 'UZS')}
                            </div>
                            {debt > 0 && (
                              <div className="text-amber-600 dark:text-amber-400">
                                Qoldiq: {formatMoney(debt, 'UZS')}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 p-6">
                <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2 mb-4">
                  <ShoppingBag className="w-4 h-4 text-[#9D174D] dark:text-pink-300" />
                  Kosmetika xaridlari tarixi
                </h3>
                {portal.storePurchases.length === 0 ? (
                  <p className="text-xs text-[#7D5A68] py-4 text-center">
                    Kosmetika xaridlari topilmadi
                  </p>
                ) : (
                  <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
                    {portal.storePurchases.map((sale) => (
                      <div key={sale.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-[#2B1622] dark:text-rose-50">
                            {sale.itemsSummary}
                          </div>
                          <div className="text-[#7D5A68] dark:text-pink-200/75 font-mono mt-0.5">
                            {sale.date}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="font-semibold text-[#2B1622] dark:text-rose-50">
                            {formatMoney(sale.totalAmount, 'UZS')}
                          </div>
                          {sale.bonusEarned > 0 && (
                            <div className="text-emerald-600 dark:text-emerald-400">
                              +{formatMoney(sale.bonusEarned, 'UZS')} keshbek
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

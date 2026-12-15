import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Hotel,
  Image as ImageIcon,
  MapPin,
  Plane,
  ShieldCheck,
  Sparkles,
  Youtube,
} from 'lucide-react';
import type { TourQuote } from '../types/crm';
import { formatMoney, readApiJson } from '../lib/crmRules';
import { COMPANY_MOTTO_SIGNATURE, COMPANY_MOTTO_TEXT } from '../lib/i18n';

interface Props {
  tourId: string;
  onBack: () => void;
}

export const TourPublicPage: React.FC<Props> = ({ tourId, onBack }) => {
  const [tour, setTour] = useState<Omit<TourQuote, 'netPriceUsd' | 'markupUsd' | 'customerPhone'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const resp = await fetch(`/api/public/tours/${encodeURIComponent(tourId)}`);
        const parsed = await readApiJson<{ tour?: TourQuote; error?: string }>(resp);
        if (!cancelled) {
          if (!parsed.ok || !parsed.data.tour) {
            setError(parsed.error || 'Tur-paket havolasi topilmadi');
          } else {
            setTour(parsed.data.tour);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tourId]);

  return (
    <div className="min-h-screen bg-[#FFEBF3] text-[#3D1528]">
      <div className="w-full bg-gradient-to-r from-[#FBCFE8] via-[#FCE7F3] to-[#FBCFE8] border-b border-pink-300/80 py-1.5 px-4 text-center">
        <p className="text-[11px] sm:text-xs font-semibold embossed-motto">
          {COMPANY_MOTTO_TEXT}{' '}
          <span className="font-bold italic text-[#BE185D]">{COMPANY_MOTTO_SIGNATURE}</span>
        </p>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#C94A7C] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Feya Business CRM ga qaytish
        </button>

        {loading && (
          <div className="bg-white border border-[#FBCFE8] rounded-2xl p-10 text-center text-sm text-[#7C4D63]">
            Tur-paket ma’lumotlari yuklanmoqda...
          </div>
        )}

        {error && !loading && (
          <div className="bg-white border border-red-200 rounded-2xl p-8 text-center text-red-700">
            {error}
          </div>
        )}

        {tour && !loading && (
          <div className="bg-white border border-[#FBCFE8] rounded-3xl overflow-hidden shadow-lg">
            <div className="relative h-72 sm:h-88 w-full">
              <img
                src={tour.imageUrl}
                alt={tour.hotelName}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex flex-col justify-end p-6 text-white">
                <div className="flex items-center gap-2 text-xs font-semibold text-pink-200">
                  <MapPin className="w-4 h-4" />
                  {tour.country} · {tour.resort} · {tour.operatorName}
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold mt-1">{tour.hotelName}</h1>
                <p className="text-sm text-white/90 mt-1">
                  Hurmatli {tour.customerName} uchun maxsus tayyorlangan taklif
                </p>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FFF5F8] p-4 rounded-2xl border border-[#FBCFE8]">
                <div className="flex items-center gap-3">
                  <Calendar className="w-5 h-5 text-[#C94A7C]" />
                  <div>
                    <div className="text-[11px] text-[#7C4D63]">Sayohat sanalari</div>
                    <div className="text-sm font-bold font-mono">
                      {tour.departureDate} → {tour.returnDate}
                    </div>
                    <div className="text-xs text-[#6E3550]">{tour.nights} kecha</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Hotel className="w-5 h-5 text-[#C94A7C]" />
                  <div>
                    <div className="text-[11px] text-[#7C4D63]">
                      {tour.offerKind === 'ticket' ? 'Parvoz va bagaj' : 'Xona va ovqatlanish'}
                    </div>
                    <div className="text-sm font-bold">
                      {tour.offerKind === 'ticket'
                        ? `${tour.airline}${tour.flightNumber ? ` · ${tour.flightNumber}` : ''}`
                        : `${tour.board} · ${tour.stars}★`}
                    </div>
                    <div className="text-xs text-[#6E3550]">
                      {tour.offerKind === 'ticket' ? (tour.baggage || tour.roomType) : tour.roomType}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 sm:justify-end">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  <div className="sm:text-right">
                    <div className="text-[11px] text-[#7C4D63]">Umumiy paket narxi</div>
                    <div className="text-2xl font-bold font-mono text-[#3D1528]">
                      {formatMoney(tour.totalPriceUsd, 'USD')}
                    </div>
                    <div className="text-xs font-mono text-[#6E3550]">
                      {formatMoney(tour.totalPriceUzs, 'UZS')}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-base font-bold text-[#3D1528] flex items-center gap-2">
                  <Plane className="w-4 h-4 text-[#C94A7C]" />
                  Tur-paket tafsilotlari
                </h2>
                <p className="text-sm text-[#4A2535] leading-relaxed">{tour.descriptionUz}</p>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-base font-bold text-[#3D1528] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Paket tarkibiga kiritilgan xizmatlar
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {tour.includedList.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 text-sm text-[#3D1528] bg-[#FFF5F8] px-3.5 py-2.5 rounded-xl border border-[#FBCFE8]"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[#FBCFE8] flex flex-col sm:flex-row gap-3">
                <a
                  href={tour.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-3 px-4 bg-red-600 hover:bg-red-700 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition"
                >
                  <Youtube className="w-5 h-5" />
                  YouTube orqali videolarini ko‘rish
                </a>
                <a
                  href={tour.googleImagesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-3 px-4 bg-[#FFF0F5] hover:bg-[#FCE7F3] text-[#9D174D] border border-pink-300 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition"
                >
                  <ImageIcon className="w-5 h-5" />
                  Google orqali rasmlarni tekshirish
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

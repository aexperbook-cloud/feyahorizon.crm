import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Bot,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Compass,
  Download,
  Globe,
  Landmark,
  Lock,
  MessageSquare,
  Mic,
  Plane,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { hasRolePermission } from '../lib/crmRules.ts';
import { COMPANY_MOTTO } from '../lib/i18n.ts';
import type { Permission, UserRole } from '../types/crm.ts';

interface CrmGuideModalProps {
  currentUserRole: UserRole;
  onClose: () => void;
  onNavigate?: (tabId: string) => void;
}

interface RoleCardInfo {
  role: UserRole;
  title: string;
  badge: string;
  accentBg: string;
  accentText: string;
  who: string;
  mainDuties: string[];
  restrictedNote: string;
}

const SECTION_DEFS: { id: string; label: string; permission: Permission }[] = [
  { id: 'dashboard', label: 'Boshqaruv paneli', permission: 'view_super_dashboard' },
  { id: 'today_ops', label: 'Bugungi mijozlar va qarzlar', permission: 'view_today_ops' },
  { id: 'ai', label: 'AI Maslahatchi 24/7', permission: 'view_tasks' },
  { id: 'tasks', label: 'Sotuv voronkasi', permission: 'view_tasks' },
  { id: 'tours', label: 'Tur-qidiruv', permission: 'view_tasks' },
  { id: 'clinic', label: 'Go‘zallik klinikasi', permission: 'view_clinic' },
  { id: 'store', label: 'Kosmetika do‘koni (POS)', permission: 'view_store' },
  { id: 'customers', label: 'Mijozlar bazasi', permission: 'view_customers' },
  { id: 'finance', label: 'Moliya, Nasiya va Oylik', permission: 'view_finance' },
  { id: 'comms', label: 'Aloqa va Avto-eslatma', permission: 'view_comms' },
  { id: 'website', label: 'Web-sayt buyurtmalari', permission: 'view_website' },
  { id: 'voice', label: 'Qo‘ng‘iroqlar va AI Tahlil', permission: 'view_voice_recordings' },
  { id: 'travel', label: 'Avia Kassa', permission: 'view_travel' },
  { id: 'staff', label: 'Xodimlar va Audit', permission: 'manage_staff' },
];

const ROLE_CARDS: RoleCardInfo[] = [
  {
    role: 'super_admin',
    title: 'Super Admin (Biznes egasi)',
    badge: 'To‘liq nazorat · 14/14 bo‘lim',
    accentBg: 'bg-[#C94A7C] text-white',
    accentText: 'text-[#9D174D]',
    who: 'Klinika va biznes egasi (faqat admin + maxsus parol orqali kiradi)',
    mainDuties: [
      'Barcha tushum, sof foyda, kassa (Z-Hisobot) va qarzdorliklarni kuzatish',
      'Xodimlarga login/parol yaratish, rollar berish va oyliklarni tasdiqlash',
      'Har bir sotuvchi va mijoz kesimida AI qo‘ng‘iroqlar tahlilini ko‘rish',
    ],
    restrictedNote: 'Hech qanday cheklov yo‘q — barcha parollar va audit jurnali ochiq.',
  },
  {
    role: 'rop',
    title: 'ROP (Sotuv bo‘limi rahbari)',
    badge: 'Sotuv & Nazorat · 13 bo‘lim',
    accentBg: 'bg-[#FBCFE8] text-[#9D174D]',
    accentText: 'text-[#9D174D]',
    who: 'Sotuv menejerlari va operatorlarni boshqaruvchi rahbar',
    mainDuties: [
      'Sotuv voronkasi (Kanban), AI Maslahatchi va Tur-qidiruv natijalarini nazorat qilish',
      'Barcha sotuvchilarning qo‘ng‘iroqlaridagi AI balli va gapirish balansini (74%/26%) tahlil qilish',
      'Klinika, Do‘kon, Web-sayt va Moliya ko‘rsatkichlarini kuzatish',
    ],
    restrictedNote: 'Xodimlar parollarini o‘zgartirish va Audit jurnali yopiq.',
  },
  {
    role: 'admin',
    title: 'Administrator',
    badge: 'Kundalik boshqaruv · 13 bo‘lim',
    accentBg: 'bg-[#FCE7F3] text-[#9D174D]',
    accentText: 'text-[#9D174D]',
    who: 'Filiallardagi bosh administrator',
    mainDuties: [
      'Klinika qabullari, Do‘kon POS, Sayt buyurtmalari va Aloqa markazini boshqarish',
      'Xarajat qo‘shish, nasiya to‘lovlarini qabul qilish va kunlik kassa yopish',
      'Avia chipta va mijoz murojaatlarini taqsimlash',
    ],
    restrictedNote: 'Super Admin parollari va xodim loginlarini tahrirlash yopiq.',
  },
  {
    role: 'operator',
    title: 'Operator / Sotuvchi',
    badge: 'Murojaat & Lidlar · 10 bo‘lim',
    accentBg: 'bg-pink-100 text-[#9D174D]',
    accentText: 'text-[#9D174D]',
    who: 'Instagram, Telegram va telefon murojaatlariga javob beruvchi sotuvchi',
    mainDuties: [
      'Aloqa markazi, AI Maslahatchi va Web-sayt arizalarini qabul qilish',
      'Sotuv voronkasida lidlarni yozish, qo‘ng‘iroq qilish va Tur-qidiruvdan paket yuborish',
      'Bugungi mijozlarni tekshirish va o‘z qo‘ng‘iroqlari AI tahlilini ko‘rish',
    ],
    restrictedNote: 'Umumiy Moliya, Oylik, Xodimlar va Avia Kassa sotuvi yopiq.',
  },
  {
    role: 'cosmetologist',
    title: 'Kosmetolog-shifokor',
    badge: 'Klinika & Qabul · 5 bo‘lim',
    accentBg: 'bg-emerald-100 text-emerald-800',
    accentText: 'text-emerald-700',
    who: 'Muolaja o‘tkazuvchi shifokor-kosmetolog',
    mainDuties: [
      'Bugungi mijozlar va Go‘zallik klinikasidagi o‘z qabul taqvimini ko‘rish',
      'Qabul holatini «Keldi» / «Yakunlandi» qilish va uy parvarishi retseptini yozish',
      'Mijozlar bazasi va o‘ziga biriktirilgan vazifalarni bajarish',
    ],
    restrictedNote: 'Moliya, Do‘kon POS, Avia Kassa va Sayt buyurtmalari yopiq.',
  },
  {
    role: 'store_seller',
    title: 'Sotuvchi-konsultant (Do‘kon)',
    badge: 'POS Kassa & Sayt · 7 bo‘lim',
    accentBg: 'bg-amber-100 text-amber-800',
    accentText: 'text-amber-700',
    who: 'Kosmetika do‘koni kassiri va onlayn savdo maslahatchisi',
    mainDuties: [
      'Kosmetika do‘koni (POS) orqali savdo cheki urish, keshbek va nasiya belgilash',
      'Web-sayt buyurtmalarini qabul qilish va mijozga yetkazish/to‘lov holatini yangilash',
      'Ombor qoldig‘ini nazorat qilish va mijozlarni bazaga kiritish',
    ],
    restrictedNote: 'Klinika muolajalari, Avia Kassa va Umumiy Moliya/Oylik yopiq.',
  },
  {
    role: 'avia_cashier',
    title: 'Avia kassir',
    badge: 'Chipta & Turizm · 7 bo‘lim',
    accentBg: 'bg-sky-100 text-sky-800',
    accentText: 'text-sky-700',
    who: 'Avia chiptalar va tur-paketlar rasmiylashtiruvchi mutaxassis',
    mainDuties: [
      'Avia Kassa bo‘limida chiptalar rasmiylashtirish, GDS qidiruv va PNR chiqarish',
      'Tur-qidiruv bo‘limida 32 ta turoperatordan taklif tanlab Telegramga yuborish',
      'Mijoz pasport ma’lumotlari va muddat eslatmalarini nazorat qilish',
    ],
    restrictedNote: 'Klinika, Do‘kon POS va Umumiy Moliya/Oylik yopiq.',
  },
  {
    role: 'accountant',
    title: 'Buxgalter',
    badge: 'Hisob-kitob & Audit · 9 bo‘lim',
    accentBg: 'bg-purple-100 text-purple-800',
    accentText: 'text-purple-700',
    who: 'Moliyaviy nazorat va oylik hisob-kitob mutaxassisi',
    mainDuties: [
      'Moliya, Nasiya va Oylik KPI bo‘limida tushum, xarajat va oylik hisoblash',
      'Kunlik Z-Hisobot yopish, CSV/Excel va PDF hisobotlar chiqarish',
      'Barcha yo‘nalishlardagi savdolar va Audit jurnalini nazorat qilish',
    ],
    restrictedNote: 'Mijozlarga qo‘ng‘iroq/Aloqa va Xodim parollarini boshqarish yopiq.',
  },
];

const USAGE_STEPS = [
  {
    step: '01',
    tabId: 'staff',
    title: 'Xodimlarga bo‘lim va login bering',
    desc: '«Xodimlar va Audit» bo‘limidan har bir hodimni qo‘shing va lavozimini tanlang (masalan: Kosmetolog, Operator, Avia kassir). Tizim keraksiz bo‘limlarni avtomatik yopadi.',
    icon: ShieldCheck,
  },
  {
    step: '02',
    tabId: 'comms',
    title: 'Telegram, Instagram va Web-saytlarni ulang',
    desc: '«Aloqa va Avto-eslatma»da Telegram @username va Instagram nikini saqlang. «Web-sayt buyurtmalari»da esa ikkala sayt arizalari, xabarlari va qarzlari 1 bosishda CRMga tortiladi.',
    icon: MessageSquare,
  },
  {
    step: '03',
    tabId: 'tasks',
    title: 'AI Maslahatchi va Sotuv Voronkasini yuriting',
    desc: '24/7 AI Maslahatchi mijoz savollariga javob berib tayyor lidni «Sotuv voronkasi»ga tushiradi. Menejer «Tur-qidiruv»dan 32 turoperator chiptalarini mijozga Telegram orqali yuboradi.',
    icon: ClipboardList,
  },
  {
    step: '04',
    tabId: 'clinic',
    title: 'Klinika, Do‘kon POS va Avia Kassada savdo qiling',
    desc: 'Muolaja, kosmetika yoki avia chipta rasmiylashtirganda naqd/karta yoki nasiya tanlang. Mijoz uchun keshbek va parvarish retsepti avtomatik «Mijozlar Kabineti»ga tushadi.',
    icon: Sparkles,
  },
  {
    step: '05',
    tabId: 'finance',
    title: 'Bugungi qarzlar, avto-eslatma va Z-Hisobotni yoping',
    desc: '«Bugungi mijozlar va qarzlar» hamda «Moliya» bo‘limida qarz to‘lovlarini qabul qiling. 3 kun oldingi avto-eslatmalar Telegramdan ketadi, kun oxirida Z-Hisobot va oylik KPI tayyor bo‘ladi.',
    icon: Landmark,
  },
  {
    step: '06',
    tabId: 'voice',
    title: 'Qo‘ng‘iroqlarni Gemini AI bilan tahlil qiling',
    desc: 'Har bir qo‘ng‘iroq yozib olinadi. AI davomiylikni, 0–100 ballni, ovoz ohangini va gapirish balansini (masalan 74% sotuvchi / 26% mijoz) tahlil qilib xodimga aniq tavsiya beradi.',
    icon: Mic,
  },
];

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(' ');
  let line = '';
  let curY = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = word;
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export const CrmGuideModal: React.FC<CrmGuideModalProps> = ({
  currentUserRole,
  onClose,
  onNavigate,
}) => {
  const [guideTab, setGuideTab] = useState<'roles' | 'workflow'>('roles');
  const [downloadingPng, setDownloadingPng] = useState(false);

  const visibleRoleCount = useMemo(
    () => SECTION_DEFS.filter((s) => hasRolePermission(currentUserRole, s.permission)).length,
    [currentUserRole],
  );

  const handleDownloadInfographicPng = (mode: 'roles' | 'workflow') => {
    setDownloadingPng(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 1120;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background blush pink gradient
      const bg = ctx.createLinearGradient(0, 0, 1600, 1120);
      bg.addColorStop(0, '#FFEBF3');
      bg.addColorStop(1, '#FFF7FA');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1600, 1120);

      // Top motto ribbon
      ctx.fillStyle = '#FBCFE8';
      ctx.fillRect(0, 0, 1600, 54);
      ctx.fillStyle = '#9D174D';
      ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(COMPANY_MOTTO, 800, 34);

      // Title
      ctx.textAlign = 'left';
      ctx.fillStyle = '#2B1622';
      ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        mode === 'roles'
          ? 'Feya Business CRM .uz — Xodimlar va Bo‘limlar Xaritasi'
          : 'Feya Business CRM .uz — Dasturdan Foydalanish Yo‘riqnomasi',
        56,
        112,
      );
      ctx.fillStyle = '#7D5A68';
      ctx.font = '19px "DM Sans", sans-serif';
      ctx.fillText(
        mode === 'roles'
          ? 'Har bir lavozimga tizimda qaysi bo‘limlar ochilishi va asosiy vazifalar'
          : 'Klinika, Do‘kon POS, Avia Kassa, Sayt va AI tahlilini boshqarishning 6 qadami',
        56,
        146,
      );

      if (mode === 'roles') {
        const cols = 2;
        const cardW = 724;
        const cardH = 216;
        const gapX = 40;
        const gapY = 22;
        ROLE_CARDS.forEach((rc, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = 56 + col * (cardW + gapX);
          const y = 178 + row * (cardH + gapY);

          drawRoundedRect(ctx, x, y, cardW, cardH, 18);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#F9A8D4';
          ctx.lineWidth = 2;
          ctx.stroke();

          drawRoundedRect(ctx, x + 20, y + 18, 280, 32, 10);
          ctx.fillStyle = '#FCE7F3';
          ctx.fill();
          ctx.fillStyle = '#9D174D';
          ctx.font = 'bold 14px "DM Sans", sans-serif';
          ctx.fillText(rc.badge, x + 32, y + 39);

          ctx.fillStyle = '#2B1622';
          ctx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(rc.title, x + 20, y + 78);

          const allowedLabels = SECTION_DEFS.filter((s) =>
            hasRolePermission(rc.role, s.permission),
          )
            .map((s) => s.label)
            .join(' • ');
          ctx.fillStyle = '#5C3A47';
          ctx.font = '15px "DM Sans", sans-serif';
          const nextY = drawWrappedText(
            ctx,
            `Bo‘limlar: ${allowedLabels}`,
            x + 20,
            y + 108,
            cardW - 40,
            21,
          );
          ctx.fillStyle = '#9D174D';
          ctx.font = 'bold 14px "DM Sans", sans-serif';
          drawWrappedText(ctx, `Cheklov: ${rc.restrictedNote}`, x + 20, Math.max(nextY + 6, y + 178), cardW - 40, 20);
        });
      } else {
        const cols = 2;
        const cardW = 724;
        const cardH = 276;
        const gapX = 40;
        const gapY = 26;
        USAGE_STEPS.forEach((st, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = 56 + col * (cardW + gapX);
          const y = 186 + row * (cardH + gapY);

          drawRoundedRect(ctx, x, y, cardW, cardH, 20);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#F9A8D4';
          ctx.lineWidth = 2;
          ctx.stroke();

          drawRoundedRect(ctx, x + 24, y + 24, 58, 58, 14);
          ctx.fillStyle = '#C94A7C';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 24px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(st.step, x + 53, y + 61);
          ctx.textAlign = 'left';

          ctx.fillStyle = '#2B1622';
          ctx.font = 'bold 23px "Plus Jakarta Sans", sans-serif';
          drawWrappedText(ctx, st.title, x + 100, y + 52, cardW - 124, 28);

          ctx.fillStyle = '#5C3A47';
          ctx.font = '18px "DM Sans", sans-serif';
          drawWrappedText(ctx, st.desc, x + 24, y + 124, cardW - 48, 28);
        });
      }

      const link = document.createElement('a');
      link.download =
        mode === 'roles' ? 'feya-crm-xodimlar-rollari.png' : 'feya-crm-qollanma.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloadingPng(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Feya Business CRM Yo‘riqnomasi"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/45 backdrop-blur-xs p-3 sm:p-6"
    >
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl bg-[#FFF7FA] dark:bg-[#22131B] border border-pink-300/80 dark:border-pink-900/60 shadow-2xl overflow-hidden">
        {/* Top Motto Strip */}
        <div className="bg-gradient-to-r from-[#FBCFE8] via-[#FCE7F3] to-[#FBCFE8] dark:bg-none dark:bg-[#2B1722] border-b border-pink-300/80 px-4 py-1.5 text-center">
          <p className="font-display font-semibold text-xs text-[#9D174D] dark:text-pink-200">
            {COMPANY_MOTTO}
          </p>
        </div>

        {/* Header */}
        <div className="px-5 py-4 bg-white dark:bg-[#22131B] border-b border-pink-200/80 dark:border-pink-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#C94A7C]" />
              Dasturdan foydalanish va Xodimlar Bo‘limlari Yo‘riqnomasi
            </h2>
            <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
              Joriy hisobingizda <strong className="text-[#9D174D]">{visibleRoleCount} ta bo‘lim</strong> ochiq · Quyida har bir xodimga qaysi bo‘lim berilishi va ish tartibi ko‘rsatilgan
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingPng}
              onClick={() => handleDownloadInfographicPng(guideTab)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3.5 py-2 text-xs font-semibold text-white transition shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Rasm sifatida yuklash (PNG)
            </button>
            <button
              type="button"
              aria-label="Yo‘riqnomani yopish"
              onClick={onClose}
              className="p-2 rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#7D5A68] hover:text-[#2B1622] dark:text-pink-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual Switch Tabs */}
        <div className="px-5 pt-3 pb-2 bg-[#FFEBF3] dark:bg-[#180D13] border-b border-pink-200/80 dark:border-pink-900/50 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setGuideTab('roles')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
              guideTab === 'roles'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'bg-white text-[#5C3A47] border border-pink-200 hover:bg-[#FCE7F3]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            1. Qaysi xodimga qaysi bo‘lim? (8 ta lavozim)
          </button>
          <button
            type="button"
            onClick={() => setGuideTab('workflow')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
              guideTab === 'workflow'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'bg-white text-[#5C3A47] border border-pink-200 hover:bg-[#FCE7F3]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            2. Dasturni qanday ishlatish? (6 qadam)
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-[#FFEBF3] dark:bg-[#180D13]">
          {guideTab === 'roles' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {ROLE_CARDS.map((card) => {
                const allowedSections = SECTION_DEFS.filter((s) =>
                  hasRolePermission(card.role, s.permission),
                );
                const blockedSections = SECTION_DEFS.filter(
                  (s) => !hasRolePermission(card.role, s.permission),
                );
                const isCurrent = card.role === currentUserRole;

                return (
                  <div
                    key={card.role}
                    className={`rounded-2xl bg-white dark:bg-[#22131B] border p-5 space-y-3.5 shadow-xs ${
                      isCurrent
                        ? 'border-[#C94A7C] ring-2 ring-[#C94A7C]/20'
                        : 'border-pink-200/80 dark:border-pink-900/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-semibold ${card.accentBg}`}
                        >
                          {card.badge}
                        </span>
                        <h3 className="mt-2 text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
                          {card.title}
                        </h3>
                        <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                          {card.who}
                        </p>
                      </div>
                      {isCurrent && (
                        <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                          Sizning rolingiz
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#9D174D] mb-1.5">
                        Ochiladigan bo‘limlar:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {allowedSections.map((sec) => (
                          <span
                            key={sec.id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FFF5F8] border border-pink-200 text-[11px] font-medium text-[#2B1622]"
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                            {sec.label}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1 text-xs text-[#5C3A47] dark:text-pink-100">
                      {card.mainDuties.map((d) => (
                        <div key={d} className="flex items-start gap-2">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#C94A7C] shrink-0" />
                          <span>{d}</span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-100 px-3 py-2 text-[11px] text-[#7D5A68] flex items-start gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#C94A7C] shrink-0 mt-0.5" />
                      <span>
                        <strong>Yopiq / Cheklov:</strong> {card.restrictedNote}
                        {blockedSections.length > 0 && (
                          <span className="text-[#9D174D]">
                            {' '}
                            (Yopiq bo‘limlar: {blockedSections.map((b) => b.label).join(', ')})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {USAGE_STEPS.map((step) => {
                  const Icon = step.icon;
                  const canOpen =
                    step.tabId &&
                    SECTION_DEFS.some(
                      (s) => s.id === step.tabId && hasRolePermission(currentUserRole, s.permission),
                    );
                  return (
                    <div
                      key={step.step}
                      className="rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 p-5 flex flex-col justify-between gap-4 shadow-xs"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#C94A7C] text-white font-mono font-bold text-sm">
                            {step.step}
                          </span>
                          <div className="w-9 h-9 rounded-xl bg-[#FCE7F3] flex items-center justify-center text-[#9D174D]">
                            <Icon className="w-4 h-4" />
                          </div>
                        </div>
                        <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
                          {step.title}
                        </h3>
                        <p className="text-xs text-[#5C3A47] dark:text-pink-100/85 leading-relaxed">
                          {step.desc}
                        </p>
                      </div>
                      {canOpen && onNavigate && (
                        <button
                          type="button"
                          onClick={() => {
                            onNavigate(step.tabId);
                            onClose();
                          }}
                          className="w-full py-2 rounded-lg border border-pink-200 bg-[#FFF5F8] hover:bg-[#FCE7F3] text-xs font-semibold text-[#9D174D] transition"
                        >
                          Bo‘limni ochish →
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quick icon legend */}
              <div className="rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200/80 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="flex items-center gap-2 text-[#5C3A47]">
                  <Bot className="w-4 h-4 text-[#C94A7C] shrink-0" />
                  <span>AI 24/7 tunda lid yig‘adi</span>
                </div>
                <div className="flex items-center gap-2 text-[#5C3A47]">
                  <CalendarCheck className="w-4 h-4 text-[#C94A7C] shrink-0" />
                  <span>3 kun oldin eslatma ketadi</span>
                </div>
                <div className="flex items-center gap-2 text-[#5C3A47]">
                  <ShoppingBag className="w-4 h-4 text-[#C94A7C] shrink-0" />
                  <span>POS kassa & keshbek</span>
                </div>
                <div className="flex items-center gap-2 text-[#5C3A47]">
                  <Globe className="w-4 h-4 text-[#C94A7C] shrink-0" />
                  <span>2 ta sayt real sinxron</span>
                </div>
                <div className="flex items-center gap-2 text-[#5C3A47]">
                  <Plane className="w-4 h-4 text-[#C94A7C] shrink-0" />
                  <span>Avia + 32 turoperator</span>
                </div>
                <div className="flex items-center gap-2 text-[#5C3A47]">
                  <Mic className="w-4 h-4 text-[#C94A7C] shrink-0" />
                  <span>Qo‘ng‘iroq AI ball & balans</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

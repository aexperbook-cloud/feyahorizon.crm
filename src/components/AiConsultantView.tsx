import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Languages,
  Send,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { readApiJson } from '../lib/crmRules.ts';
import type { CrmDatabaseState, CrmLead } from '../types/crm.ts';

interface AiConsultantViewProps {
  data: CrmDatabaseState;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  lang?: 'uz' | 'ru';
  responseMs?: number;
  leadSaved?: boolean;
  lead?: CrmLead;
  timestamp: string;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  lang: 'uz',
  text: 'Assalomu alaykum! Men Feya Business CRM .uz 24/7 AI Maslahatchisiman. O‘zbek yoki rus tilida yozing — teri parvarishi, klinika muolajalari, kosmetika va tur-paketlar bo‘yicha tezkor maslahat beraman hamda ismingiz va raqamingizni qoldirsangiz, sizni avtomatik voronkaga yozib qo‘yaman.',
  timestamp: new Date().toTimeString().slice(0, 5),
};

const SAMPLE_PROMPTS = [
  {
    label: 'UZ · Teri parvarishi va tavsiya',
    text: 'Assalomu alaykum! Yuzimda quruqlik va quyosh dog‘lari bor, qaysi muolaja va kremni tavsiya qilasiz?',
  },
  {
    label: 'UZ · Avtomatik qabul + lid saqlash',
    text: 'Salom, ismim Aziza Karimova, telefon raqamim +998901112233. Mezoterapiya muolajasi va SPF krem uchun bepul konsultatsiyaga yozilmoqchiman.',
  },
  {
    label: 'UZ · Tur-paket va avia chipta',
    text: 'Antaliya yoki Dubayga 2 kishilik All Inclusive tur-paket va Toshkentdan avia chipta narxlari qancha?',
  },
  {
    label: 'RU · Автоответ и запись на русском',
    text: 'Здравствуйте! Меня зовут Светлана, телефон +998909998877. Интересует лазерная эпиляция и гиалуроновая сыворотка, хочу записаться на консультацию.',
  },
];

export const AiConsultantView: React.FC<AiConsultantViewProps> = ({
  data,
  onRefresh,
  onNavigate,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [lastSavedLead, setLastSavedLead] = useState<CrmLead | null>(null);

  const aiLeads = useMemo(
    () => (data.leads || []).filter((l) => l.source === 'AI Maslahatchi'),
    [data.leads],
  );

  const sendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? inputText).trim();
    if (!clean || sending) return;

    const nowTime = new Date().toTimeString().slice(0, 5);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: nowTime,
    };

    const historyPayload = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-8)
      .map((m) => ({ role: m.role as 'user' | 'assistant', text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInputText('');
    setSending(true);

    try {
      const resp = await fetch('/api/smartcrm/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: historyPayload,
        }),
      });
      const parsed = await readApiJson<{
        reply?: string;
        detectedLang?: 'uz' | 'ru';
        leadSaved?: boolean;
        lead?: CrmLead;
        responseMs?: number;
      }>(resp);

      if (!parsed.ok || !parsed.data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'error',
            text:
              parsed.error ||
              'Sun’iy intellekt xizmati bilan bog‘lanishda xatolik yuz berdi. Qayta urinib ko‘ring.',
            timestamp: new Date().toTimeString().slice(0, 5),
          },
        ]);
        return;
      }

      const aiMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: parsed.data.reply,
        lang: parsed.data.detectedLang || 'uz',
        responseMs: parsed.data.responseMs,
        leadSaved: parsed.data.leadSaved,
        lead: parsed.data.lead,
        timestamp: new Date().toTimeString().slice(0, 5),
      };
      setMessages((prev) => [...prev, aiMsg]);

      if (parsed.data.leadSaved && parsed.data.lead) {
        setLastSavedLead(parsed.data.lead);
        await onRefresh();
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'error',
          text: 'Tarmoq xatoligi: AI serveriga ulanib bo‘lmadi.',
          timestamp: new Date().toTimeString().slice(0, 5),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <Bot className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            AI Maslahatchi va 24/7 Avto-yozuv Tizimi
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Mijozlarga o‘zbek va rus tillarida tunu kun javob berish, mos muolaja/kosmetika tavsiya qilish va lidlarni avtomatik voronkaga saqlash
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-semibold text-white transition whitespace-nowrap self-start shadow-xs"
        >
          Yangi lidlarni ko‘rish ({aiLeads.length})
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Operational Info Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 inline-flex items-center gap-1.5">
            <Languages className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            Ko‘p tilli muloqot
          </div>
          <div className="mt-1 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
            O‘zbek (Lotin) va Rus tili avtomatik aniqlanadi
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Katalog integratsiyasi
          </div>
          <div className="mt-1 text-sm font-semibold text-[#2B1622] dark:text-rose-50 font-mono tabular-nums">
            {data.clinicServices.filter((s) => s.active).length} muolaja ·{' '}
            {data.products.filter((p) => p.active && p.stockQty > 0).length} mahsulot
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 inline-flex items-center gap-1.5">
            <UserPlus className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            AI orqali yig‘ilgan lidlar
          </div>
          <div className="mt-1 text-sm font-semibold text-[#2B1622] dark:text-rose-50 font-mono tabular-nums">
            {aiLeads.length} ta tayyor lid voronkada
          </div>
        </div>
      </div>

      {lastSavedLead && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Yangi lid saqlandi: {lastSavedLead.fullName} ({lastSavedLead.phone})
              </div>
              <div className="text-emerald-800 dark:text-emerald-300 mt-0.5">
                Qiziqishi: {lastSavedLead.interestedItem || 'Konsultatsiya'} · «Yangi lid» bosqichiga qo‘shildi.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap self-start sm:self-center"
          >
            Voronkada ko‘rish
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Chat Simulator & AI Captured Leads Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl overflow-hidden flex flex-col h-[560px]">
          <div className="px-5 py-3.5 bg-gradient-to-r from-[#FFF0F5] via-white to-[#FCE7F3] dark:from-[#2B1520] dark:via-[#22131B] dark:to-[#2B1520] border-b border-pink-200/80 dark:border-pink-900/60 text-[#2B1622] dark:text-rose-50 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/60 border border-pink-200 dark:border-pink-800 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#C94A7C] dark:text-pink-300" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#2B1622] dark:text-rose-50">24/7 AI Maslahatchi Chat-Simulyatori</div>
                <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                  Telegram, Instagram va Web-sayt tungi murojaatlari logikasi
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMessages([WELCOME_MESSAGE]);
                  setLastSavedLead(null);
                }}
                className="px-2.5 py-1 rounded-md border border-pink-200 dark:border-pink-800 bg-white dark:bg-[#12090E] text-[11px] font-medium text-[#5C3A47] dark:text-pink-200 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 transition"
              >
                Yangi suhbat
              </button>
              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#12090E] border border-pink-200 dark:border-pink-800 text-[11px] font-mono font-semibold text-[#9D174D] dark:text-pink-300">
                UZ / RU
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#FFF5F8] dark:bg-[#12090E]">
            {messages.map((msg) => {
              if (msg.role === 'error') {
                return (
                  <div
                    key={msg.id}
                    role="alert"
                    className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">AI javob bermadi</div>
                      <div className="mt-0.5">{msg.text}</div>
                    </div>
                  </div>
                );
              }
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                      isUser
                        ? 'bg-[#C94A7C] text-white'
                        : 'bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 text-[#2B1622] dark:text-rose-50'
                    }`}
                  >
                    {msg.text}
                    {msg.leadSaved && msg.lead && (
                      <div className="mt-2.5 pt-2 border-t border-pink-200/60 dark:border-pink-800 text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Lid saqlandi: {msg.lead.fullName} ({msg.lead.phone})
                      </div>
                    )}
                  </div>
                  <span className="mt-1 text-[10px] font-mono text-[#7D5A68] dark:text-pink-200/75 px-1">
                    {isUser ? 'Mijoz' : `AI (${(msg.lang || 'uz').toUpperCase()})`} · {msg.timestamp}
                    {msg.responseMs ? ` · ${(msg.responseMs / 1000).toFixed(1)}s` : ''}
                  </span>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start">
                <div className="rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/50 px-4 py-3 text-xs text-[#7D5A68] dark:text-pink-200/75">
                  AI javob tayyorlamoqda...
                </div>
              </div>
            )}
          </div>

          <div className="p-4 bg-white dark:bg-[#22131B] border-t border-pink-200 dark:border-pink-900/60 space-y-3">
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(sample.text)}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-[#FCE7F3] dark:bg-pink-950/50 text-[#9D174D] dark:text-pink-300 hover:bg-pink-200/70 dark:hover:bg-pink-900/50 transition disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex gap-2"
            >
              <label htmlFor="ai-chat-input" className="sr-only">
                Mijoz xabari
              </label>
              <input
                id="ai-chat-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Mijoz sifatida o‘zbek yoki rus tilida yozing (masalan: ismim ..., raqamim +998...)..."
                className="flex-1 rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-4 py-2.5 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C94A7C] hover:bg-[#B03968] text-white px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                Yuborish
              </button>
            </form>
          </div>
        </div>

        {/* AI Captured Leads Preview */}
        <div className="lg:col-span-4 bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-[#2B1622] dark:text-rose-50">
              AI yig‘gan yangi lidlar
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
            >
              Kanbanga o‘tish
            </button>
          </div>

          {aiLeads.length === 0 ? (
            <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 py-8 text-center">
              AI bilan muloqotda mijoz ismi va telefoni kiritilganda yangi lid shu yerda paydo bo‘ladi.
            </p>
          ) : (
            <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
              {aiLeads.slice(0, 6).map((lead) => (
                <div key={lead.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#2B1622] dark:text-rose-50 truncate">
                      {lead.fullName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FCE7F3] dark:bg-pink-950/50 text-[#9D174D] dark:text-pink-300 font-medium">
                      {lead.stage === 'new' ? 'Yangi lid' : lead.stage}
                    </span>
                  </div>
                  <div className="font-mono text-[#5C3A47] dark:text-pink-100">{lead.phone}</div>
                  {lead.interestedItem && (
                    <div className="text-[#7D5A68] dark:text-pink-200/75">
                      Qiziqish: {lead.interestedItem}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

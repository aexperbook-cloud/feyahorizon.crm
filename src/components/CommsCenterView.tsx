import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Globe,
  Instagram,
  MessageSquare,
  Mic,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  Settings2,
} from 'lucide-react';
import type { CallTarget } from '../hooks/useAutoCallRecorder.ts';
import { readApiJson } from '../lib/crmRules.ts';
import type { CommunicationThread, CrmDatabaseState, IntegrationStatus, StaffUser } from '../types/crm.ts';
import { VoiceRecorderModal } from './VoiceRecorderModal.tsx';

interface CommsCenterViewProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  integrations: IntegrationStatus;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onStartCall?: (target: CallTarget) => void;
  onNavigate?: (tab: string) => void;
}

function cleanHandlePath(raw: string): string {
  return raw.replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|instagram\.com|instagr\.am)\//i, '').replace(/^@+/, '').trim();
}

export const CommsCenterView: React.FC<CommsCenterViewProps> = ({
  data,
  currentUser,
  integrations,
  apiFetch,
  onRefresh,
  notify,
  onStartCall,
  onNavigate,
}) => {
  const [channelFilter, setChannelFilter] = useState<'all' | 'telegram' | 'instagram' | 'website' | 'phone'>('all');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(data.communications[0]?.id || null);
  const [replyText, setReplyText] = useState('');
  const [showRecorder, setShowRecorder] = useState(false);
  const [syncingTelegram, setSyncingTelegram] = useState(false);

  // Easy 1-step channel inputs (Real business handles)
  const [tgHandle, setTgHandle] = useState(
    data.settings.channels?.telegramUsername || integrations.telegram.username || '@feya_travel_1',
  );
  const [tgChannelUrl, setTgChannelUrl] = useState(
    data.settings.channels?.telegramChannelUrl || integrations.telegram.channelUrl || 'https://t.me/feya_travell',
  );
  const [clinicTgUrl, setClinicTgUrl] = useState(
    data.settings.channels?.clinicTelegramUrl || integrations.telegram.clinicGroupUrl || 'https://t.me/+YH9pYqM3O0lmOTEy',
  );
  const [igHandle, setIgHandle] = useState(
    data.settings.channels?.instagramUsername || integrations.instagram.username || '@feyabeauty.dermauz',
  );
  const [travelIgHandle, setTravelIgHandle] = useState(
    data.settings.channels?.travelInstagramUsername || integrations.instagram.travelUsername || '@feya.travel.uz',
  );
  const [phoneNum, setPhoneNum] = useState(
    data.settings.channels?.phoneNumber || integrations.telephony.phoneNumber || '+998934273734',
  );
  const [travelPhoneNum, setTravelPhoneNum] = useState(
    data.settings.channels?.travelPhoneNumber || integrations.telephony.travelPhoneNumber || '+998995687886',
  );
  const [webUrl, setWebUrl] = useState(
    data.settings.channels?.websiteUrl ||
      integrations.website?.siteUrl ||
      'https://feya-beautiy-derma-uz.shipnative.uz',
  );
  const [savingChannels, setSavingChannels] = useState(false);

  // Optional advanced API tokens (collapsed by default)
  const [showAdvancedApi, setShowAdvancedApi] = useState(false);
  const [tgBotToken, setTgBotToken] = useState('');
  const [igAccessToken, setIgAccessToken] = useState('');
  const [igAccountId, setIgAccountId] = useState('');

  // Quick New Thread modal
  const [showNewThread, setShowNewThread] = useState(false);
  const [ntChannel, setNtChannel] = useState<'telegram' | 'instagram' | 'phone' | 'website'>('telegram');
  const [ntContact, setNtContact] = useState('');
  const [ntCustomerId, setNtCustomerId] = useState('');
  const [ntText, setNtText] = useState('');

  useEffect(() => {
    if (data.settings.channels) {
      setTgHandle(data.settings.channels.telegramUsername || '@feya_travel_1');
      setTgChannelUrl(data.settings.channels.telegramChannelUrl || 'https://t.me/feya_travell');
      setClinicTgUrl(data.settings.channels.clinicTelegramUrl || 'https://t.me/+YH9pYqM3O0lmOTEy');
      setIgHandle(data.settings.channels.instagramUsername || '@feyabeauty.dermauz');
      setTravelIgHandle(data.settings.channels.travelInstagramUsername || '@feya.travel.uz');
      setPhoneNum(data.settings.channels.phoneNumber || '+998934273734');
      setTravelPhoneNum(data.settings.channels.travelPhoneNumber || '+998995687886');
      setWebUrl(
        data.settings.channels.websiteUrl || 'https://feya-beautiy-derma-uz.shipnative.uz',
      );
    }
  }, [data.settings.channels]);

  const threads = data.communications.filter(
    (t) => channelFilter === 'all' || t.channel === channelFilter,
  );
  const activeThread: CommunicationThread | null =
    threads.find((t) => t.id === activeThreadId) ||
    data.communications.find((t) => t.id === activeThreadId) ||
    threads[0] ||
    null;

  const handleSaveChannels = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingChannels(true);
    try {
      const resp = await apiFetch('/api/crm/channels/connect', {
        method: 'POST',
        body: JSON.stringify({
          telegramUsername: tgHandle,
          telegramChannelUrl: tgChannelUrl,
          clinicTelegramUrl: clinicTgUrl,
          instagramUsername: igHandle,
          travelInstagramUsername: travelIgHandle,
          phoneNumber: phoneNum,
          travelPhoneNumber: travelPhoneNum,
          websiteUrl: webUrl,
          ...(tgBotToken.trim() ? { telegramBotToken: tgBotToken.trim() } : {}),
          ...(igAccessToken.trim() ? { instagramAccessToken: igAccessToken.trim() } : {}),
          ...(igAccountId.trim() ? { instagramAccountId: igAccountId.trim() } : {}),
        }),
      });
      const parsed = await readApiJson<{ telegramWebhookSynced?: boolean }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Kanallar saqlanmadi');
        return;
      }
      setTgBotToken('');
      setIgAccessToken('');
      setIgAccountId('');
      notify(
        'success',
        parsed.data.telegramWebhookSynced
          ? 'Barcha kanallar va Telegram webhook avtomatik ulandi!'
          : 'Telegram, Instagram, Telefon va Web-sayt muvaffaqiyatli saqlandi!',
      );
      await onRefresh();
    } catch {
      notify('error', 'Server bilan bog‘lanishda xatolik yuz berdi');
    } finally {
      setSavingChannels(false);
    }
  };

  const handleSyncTelegram = async () => {
    setSyncingTelegram(true);
    try {
      const resp = await apiFetch('/api/crm/comms/sync-telegram', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const parsed = await readApiJson<{
        syncedCount?: number;
        configured?: boolean;
        webhookActive?: boolean;
        message?: string;
        error?: string;
      }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Telegramdan yuklashda xatolik');
        return;
      }
      if (!parsed.data.configured) {
        setShowAdvancedApi(true);
        notify('error', parsed.data.message || 'Telegram Bot API tokenini kiriting');
        return;
      }
      if (parsed.data.webhookActive) {
        notify('success', parsed.data.message || 'Telegram Webhook rejimida faol');
        return;
      }
      const count = parsed.data.syncedCount || 0;
      notify(
        'success',
        count > 0
          ? `Telegramdan ${count} ta yangi murojaat yuklandi!`
          : 'Telegramda yangi xabarlar topilmadi (barchasi sinxronlangan).',
      );
      if (count > 0) {
        await onRefresh();
      }
    } catch {
      notify('error', 'Telegram bilan bog‘lanishda xatolik');
    } finally {
      setSyncingTelegram(false);
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/comms/threads', {
      method: 'POST',
      body: JSON.stringify({
        channel: ntChannel,
        customerId: ntCustomerId || undefined,
        externalContact: ntContact,
        text: ntText,
      }),
    });
    const parsed = await readApiJson<{ thread?: CommunicationThread }>(resp);
    if (!parsed.ok || !parsed.data.thread) {
      notify('error', parsed.error || 'Yozishma ochilmadi');
      return;
    }
    notify('success', 'Yangi yozishma qo‘shildi');
    setShowNewThread(false);
    setNtContact('');
    setNtCustomerId('');
    setNtText('');
    setActiveThreadId(parsed.data.thread.id);
    await onRefresh();
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    const resp = await apiFetch(`/api/crm/comms/${activeThread.id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text: replyText }),
    });
    const parsed = await readApiJson<{ thread?: CommunicationThread; deliveredExternally?: boolean }>(resp);
    if (!parsed.ok || !parsed.data.thread) {
      notify('error', parsed.error || 'Xabar yuborilmadi');
      return;
    }
    setReplyText('');
    setActiveThreadId(parsed.data.thread.id);
    notify(
      'success',
      parsed.data.deliveredExternally
        ? 'Javob mijozga yuborildi'
        : 'Javob CRM muloqotiga saqlandi',
    );
    await onRefresh();
  };

  const handleAssign = async (threadId: string, staffId: string) => {
    const resp = await apiFetch(`/api/crm/comms/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedStaffId: staffId || null }),
    });
    if (resp.ok) {
      notify('success', 'Murojaat xodimga biriktirildi');
      await onRefresh();
    }
  };

  const handleLinkCustomer = async (threadId: string, customerId: string) => {
    const resp = await apiFetch(`/api/crm/comms/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ customerId: customerId || null }),
    });
    if (resp.ok) {
      notify('success', 'Murojaat mijoz profiliga bog‘landi');
      await onRefresh();
    }
  };

  const savedTg = data.settings.channels?.telegramUsername || integrations.telegram.username || '';
  const savedIg = data.settings.channels?.instagramUsername || integrations.instagram.username || '';
  const tgConnected = Boolean(integrations.telegram.configured || savedTg);
  const igConnected = Boolean(integrations.instagram.configured || savedIg);
  const tgDirty = tgHandle.trim() !== savedTg.trim();
  const igDirty = igHandle.trim() !== savedIg.trim();
  const cleanTg = cleanHandlePath(tgHandle);
  const cleanTgChannel = cleanHandlePath(tgChannelUrl);
  const cleanIg = cleanHandlePath(igHandle);
  const cleanTravelIg = cleanHandlePath(travelIgHandle);
  const adminPanelUrl =
    integrations.website?.adminUrl ||
    data.settings.channels?.websiteAdminUrl ||
    'https://admin-feya-beautiy-derma-uz.shipnative.uz/';

  const channelCounts = {
    all: data.communications.length,
    telegram: data.communications.filter((t) => t.channel === 'telegram').length,
    instagram: data.communications.filter((t) => t.channel === 'instagram').length,
    website: data.communications.filter((t) => t.channel === 'website').length,
    phone: data.communications.filter((t) => t.channel === 'phone').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <MessageSquare className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Yagona Aloqa Markazi
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Telegram, Instagram, telefon qo‘ng‘iroqlari va web-sayt murojaatlarini boshqarish (Ish vaqti: {data.settings.clinicOpenHour || '08:00'}–{data.settings.clinicCloseHour || '20:00'})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={syncingTelegram}
            onClick={handleSyncTelegram}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400 ${syncingTelegram ? 'animate-spin' : ''}`} />
            {syncingTelegram ? 'Yuklanmoqda...' : 'Telegramdan yangilash'}
          </button>
          <button
            type="button"
            onClick={() => setShowNewThread(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <Plus className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            Yangi yozishma
          </button>
          <button
            type="button"
            onClick={() => setShowRecorder(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition"
          >
            <Mic className="w-4 h-4" />
            Ovoz yozib olish
          </button>
        </div>
      </div>

      {/* Super-Easy 1-Step Channel Setup */}
      <form
        onSubmit={handleSaveChannels}
        className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
              FEYA Kanallari (Kosmetologiya va Turizm)
            </h2>
            <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
              Kosmetologiya (@feyabeauty.dermauz) va Turizm (@feya.travel.uz) sahifalari, Telegram guruh/kanallari va telefon raqamlari ulangan.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingChannels}
            className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 whitespace-nowrap self-start sm:self-center transition"
          >
            <CheckCircle2 className="w-4 h-4" />
            {savingChannels ? 'Saqlanmoqda...' : 'Saqlash va ulash'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Telegram */}
          <div className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-[#2B1622] dark:text-rose-50">
                <Send className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
                Telegram
              </span>
              <span
                className={`text-[11px] font-medium ${
                  tgDirty
                    ? 'text-amber-600 dark:text-amber-400'
                    : tgConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#7D5A68] dark:text-pink-200/70'
                }`}
              >
                {tgDirty
                  ? 'Saqlanmagan'
                  : tgConnected
                    ? integrations.telegram.hasApiToken
                      ? 'Ulangan (Bot API)'
                      : 'Ulangan'
                    : 'Kiritilmagan'}
              </span>
            </div>
            <div>
              <label htmlFor="easy-tg" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Shaxsiy / Operator Telegram
              </label>
              <input
                id="easy-tg"
                type="text"
                value={tgHandle}
                onChange={(e) => setTgHandle(e.target.value)}
                placeholder="@feya_travel_1"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label htmlFor="easy-tg-channel" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Turizm TG kanali
              </label>
              <input
                id="easy-tg-channel"
                type="text"
                value={tgChannelUrl}
                onChange={(e) => setTgChannelUrl(e.target.value)}
                placeholder="https://t.me/feya_travell"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label htmlFor="easy-tg-clinic" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Kosmetologiya TG guruhi
              </label>
              <input
                id="easy-tg-clinic"
                type="text"
                value={clinicTgUrl}
                onChange={(e) => setClinicTgUrl(e.target.value)}
                placeholder="https://t.me/+YH9pYqM3O0lmOTEy"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
              {cleanTg && (
                <a
                  href={`https://t.me/${cleanTg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                >
                  @{cleanTg} <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {cleanTgChannel && (
                <a
                  href={tgChannelUrl.startsWith('http') ? tgChannelUrl : `https://t.me/${cleanTgChannel}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                >
                  Kanal <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {clinicTgUrl && (
                <a
                  href={clinicTgUrl.startsWith('http') ? clinicTgUrl : `https://t.me/${clinicTgUrl.replace(/^@/, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                >
                  Derma guruh <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          {/* Instagram */}
          <div className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-[#2B1622] dark:text-rose-50">
                <Instagram className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
                Instagram
              </span>
              <span
                className={`text-[11px] font-medium ${
                  igDirty
                    ? 'text-amber-600 dark:text-amber-400'
                    : igConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#7D5A68] dark:text-pink-200/70'
                }`}
              >
                {igDirty
                  ? 'Saqlanmagan'
                  : igConnected
                    ? integrations.instagram.hasApiToken
                      ? 'Ulangan (Meta API)'
                      : 'Ulangan'
                    : 'Kiritilmagan'}
              </span>
            </div>
            <div>
              <label htmlFor="easy-ig" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Kosmetologiya Instagram
              </label>
              <input
                id="easy-ig"
                type="text"
                value={igHandle}
                onChange={(e) => setIgHandle(e.target.value)}
                placeholder="@feyabeauty.dermauz"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label htmlFor="easy-travel-ig" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Turizm Instagram
              </label>
              <input
                id="easy-travel-ig"
                type="text"
                value={travelIgHandle}
                onChange={(e) => setTravelIgHandle(e.target.value)}
                placeholder="@feya.travel.uz"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div className="flex flex-col gap-1 pt-1">
              {cleanIg && (
                <a
                  href={`https://instagram.com/${cleanIg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:underline truncate"
                >
                  instagram.com/{cleanIg} <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              )}
              {cleanTravelIg && (
                <a
                  href={`https://instagram.com/${cleanTravelIg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:underline truncate"
                >
                  instagram.com/{cleanTravelIg} <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              )}
            </div>
          </div>

          {/* Phone */}
          <div className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-[#2B1622] dark:text-rose-50">
                <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Telefon (Avto-yozuv)
              </span>
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                Tayyor
              </span>
            </div>
            <div>
              <label htmlFor="easy-phone" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Kosmetologiya va do‘kon
              </label>
              <input
                id="easy-phone"
                type="text"
                value={phoneNum}
                onChange={(e) => setPhoneNum(e.target.value)}
                placeholder="+998934273734"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div>
              <label htmlFor="easy-travel-phone" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                FEYA Travel raqami
              </label>
              <input
                id="easy-travel-phone"
                type="text"
                value={travelPhoneNum}
                onChange={(e) => setTravelPhoneNum(e.target.value)}
                placeholder="+998995687886"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <p className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#C94A7C]" />
              Ish vaqti: {data.settings.clinicOpenHour || '08:00'}–{data.settings.clinicCloseHour || '20:00'}
            </p>
          </div>

          {/* Website */}
          <div className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-[#2B1622] dark:text-rose-50">
                <Globe className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
                Web-sayt
              </span>
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Ulangan</span>
            </div>
            <div>
              <label htmlFor="easy-web" className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                Sayt manzili
              </label>
              <input
                id="easy-web"
                type="text"
                value={webUrl}
                onChange={(e) => setWebUrl(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>
            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">
              Saytdan kelgan arizalar «Web-sayt» bo‘limi va alohida tabda yig‘iladi.
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <a
                href={adminPanelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
              >
                Admin panel <ExternalLink className="w-3 h-3" />
              </a>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('website')}
                  className="text-[11px] font-medium text-[#5C3A47] dark:text-pink-100 hover:underline"
                >
                  Arizalar va sotuvlar →
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Optional collapsed advanced API settings */}
        <div className="pt-2 border-t border-pink-100 dark:border-pink-900/50">
          <button
            type="button"
            onClick={() => setShowAdvancedApi((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622] dark:hover:text-rose-50"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Qo‘shimcha API tokenlari (ixtiyoriy — avtomatik bot/API sinxronizatsiyasi uchun)
            <ChevronDown className={`w-3.5 h-3.5 transition ${showAdvancedApi ? 'rotate-180' : ''}`} />
          </button>

          {showAdvancedApi && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                  Telegram Bot Token {integrations.telegram.hasApiToken ? '(ulab bo‘lingan)' : '(ixtiyoriy)'}
                </label>
                <input
                  type="password"
                  value={tgBotToken}
                  onChange={(e) => setTgBotToken(e.target.value)}
                  placeholder="123456:ABC-..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-1.5 font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                  Instagram Meta Access Token {integrations.instagram.hasApiToken ? '(ulab bo‘lingan)' : '(ixtiyoriy)'}
                </label>
                <input
                  type="password"
                  value={igAccessToken}
                  onChange={(e) => setIgAccessToken(e.target.value)}
                  placeholder="EAAG..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-1.5 font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                  Instagram Account ID (ixtiyoriy)
                </label>
                <input
                  type="text"
                  value={igAccountId}
                  onChange={(e) => setIgAccountId(e.target.value)}
                  placeholder="178414..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-1.5 font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Filter */}
      <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60">
        {(
          [
            ['all', `Barchasi (${channelCounts.all})`],
            ['telegram', `Telegram (${channelCounts.telegram})`],
            ['instagram', `Instagram (${channelCounts.instagram})`],
            ['website', `Web-sayt (${channelCounts.website})`],
            ['phone', `Qo‘ng‘iroqlar (${channelCounts.phone})`],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setChannelFilter(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
              channelFilter === k
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {/* Inbox Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs max-h-[540px] overflow-y-auto">
          {threads.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#7D5A68] dark:text-pink-200/75 space-y-3">
              <p>Ushbu kanalda hozircha yozishmalar yo‘q. «Yangi yozishma» orqali boshlashingiz mumkin.</p>
              <button
                type="button"
                onClick={() => setShowNewThread(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
              >
                <Plus className="w-3.5 h-3.5" />
                Yangi yozishma qo‘shish
              </button>
            </div>
          ) : (
            <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
              {threads.map((t) => {
                const cust = data.customers.find((c) => c.id === t.customerId);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveThreadId(t.id)}
                    className={`w-full text-left p-4 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30 transition ${
                      activeThread?.id === t.id ? 'bg-[#FCE7F3] dark:bg-pink-950/40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[#2B1622] dark:text-rose-50 truncate">
                        {cust?.fullName || t.externalContact}
                      </span>
                      <span className="font-mono text-[#7D5A68] dark:text-pink-200/75 shrink-0">
                        {t.channel === 'website' ? 'web-sayt' : t.channel} · {t.updatedAt.slice(11, 16)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75 truncate">
                      {t.channel === 'phone'
                        ? `${t.direction === 'outbound' ? 'Chiquvchi' : 'Kiruvchi'} · ${t.durationSeconds || 0}s · ${t.callOutcome}`
                        : t.messages[t.messages.length - 1]?.text || 'Xabar'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          {!activeThread ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#7D5A68] dark:text-pink-200/75">
              Murojaatni ko‘rish uchun chap ro‘yxatdan tanlang
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-pink-200/80 dark:border-pink-900/50">
                <div>
                  <div className="text-sm font-semibold text-[#2B1622] dark:text-rose-50">{activeThread.externalContact}</div>
                  <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                    {activeThread.channel === 'website' ? 'WEB-SAYT' : activeThread.channel.toUpperCase()}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onStartCall && (
                    <button
                      type="button"
                      onClick={() => {
                        const cust = data.customers.find((c) => c.id === activeThread.customerId);
                        onStartCall({
                          customerId: cust?.id,
                          customerName: cust?.fullName || activeThread.externalContact,
                          customerPhone:
                            cust?.phone || (activeThread.channel === 'phone' ? activeThread.externalContact : undefined),
                          module: 'comms',
                          direction: 'outbound',
                          threadId: activeThread.id,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      <PhoneCall className="w-3 h-3" />
                      Qo‘ng‘iroq (Avto-yozuv)
                    </button>
                  )}
                  <select
                    aria-label="Xodimga biriktirish"
                    value={activeThread.assignedStaffId || ''}
                    onChange={(e) => handleAssign(activeThread.id, e.target.value)}
                    className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2 py-1 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                  >
                    <option value="">Mas’ul xodim...</option>
                    {data.staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Mijoz profiliga bog‘lash"
                    value={activeThread.customerId || ''}
                    onChange={(e) => handleLinkCustomer(activeThread.id, e.target.value)}
                    className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2 py-1 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                  >
                    <option value="">Mijozga bog‘lash...</option>
                    {data.customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {activeThread.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[80%] rounded-lg px-3 py-2 text-xs ${
                      m.sender === 'staff'
                        ? 'ml-auto bg-[#C94A7C] text-white'
                        : 'bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 text-[#2B1622] dark:text-rose-50'
                    }`}
                  >
                    <div>{m.text}</div>
                    {m.audioUrl && (
                      <audio controls preload="metadata" src={m.audioUrl} className="mt-2 w-full h-8" />
                    )}
                    <div className="mt-1 text-[10px] opacity-75 font-mono">
                      {m.timestamp.slice(11, 16)}
                    </div>
                  </div>
                ))}
              </div>

              {activeThread.channel !== 'phone' && (
                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Mijozga javob yozing..."
                    className="flex-1 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white transition"
                  >
                    Yuborish
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* New Thread Modal */}
      {showNewThread && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateThread}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Yangi Telegram / Instagram / Web / Telefon yozishmasi
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['telegram', 'Telegram'],
                  ['instagram', 'Instagram'],
                  ['website', 'Web-sayt'],
                  ['phone', 'Telefon'],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setNtChannel(k)}
                  className={`py-2 text-xs font-medium rounded-lg border transition ${
                    ntChannel === k
                      ? 'bg-[#C94A7C] text-white border-[#C94A7C]'
                      : 'border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Mijoz (bazadan ixtiyoriy)
              </label>
              <select
                value={ntCustomerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setNtCustomerId(id);
                  const c = data.customers.find((x) => x.id === id);
                  if (c && !ntContact) {
                    setNtContact(ntChannel === 'phone' ? c.phone : c.fullName);
                  }
                }}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              >
                <option value="">Ro‘yxatdan tanlash...</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                {ntChannel === 'phone'
                  ? 'Telefon raqam'
                  : ntChannel === 'telegram'
                    ? 'Telegram @username yoki ism'
                    : ntChannel === 'website'
                      ? 'Sayt mijozi (ism yoki telefon)'
                      : 'Instagram @nik yoki ism'}
              </label>
              <input
                type="text"
                required
                value={ntContact}
                onChange={(e) => setNtContact(e.target.value)}
                placeholder={
                  ntChannel === 'phone' ? '+998934273734' : '@mijoz_nik'
                }
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Xabar matni
              </label>
              <textarea
                rows={3}
                required
                value={ntText}
                onChange={(e) => setNtText(e.target.value)}
                placeholder="Mijoz murojaati yoki yozishma mazmuni..."
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewThread(false)}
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

      {showRecorder && (
        <VoiceRecorderModal
          data={data}
          currentUser={currentUser}
          apiFetch={apiFetch}
          onSaved={onRefresh}
          onClose={() => setShowRecorder(false)}
          notify={notify}
          initialCustomerId={activeThread?.customerId || ''}
          initialThreadId={activeThread?.id}
          initialCustomerName={activeThread && !activeThread.customerId ? activeThread.externalContact : ''}
        />
      )}
    </div>
  );
};

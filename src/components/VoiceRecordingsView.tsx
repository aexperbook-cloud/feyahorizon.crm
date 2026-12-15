import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Award,
  Check,
  CheckCircle2,
  ClipboardPlus,
  Clock,
  Download,
  Edit3,
  Eye,
  MessageCircle,
  Mic,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  aggregateCallAnalyticsByCustomer,
  aggregateCallAnalyticsBySeller,
  evaluateTalkBalance,
  formatCallDurationDetailedUz,
  formatCallDurationUz,
} from '../lib/callAnalytics.ts';
import { filterVoiceRecordings, hasRolePermission, isValidNormalizedPhone, readApiJson } from '../lib/crmRules.ts';
import { ROLE_LABELS } from '../lib/i18n.ts';
import type { CrmDatabaseState, StaffUser, VoiceRecording } from '../types/crm.ts';
import { VoiceRecorderModal } from './VoiceRecorderModal.tsx';

interface VoiceRecordingsViewProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}

const CHANNEL_LABELS: Record<string, string> = {
  mic_recording: 'Mikrofon yozuvi',
  audio_upload: 'Yuklangan audio',
  phone_call: 'Telefon qo‘ng‘irog‘i',
  telegram_voice: 'Telegram ovozli',
  telegram_text: 'Telegram xabar',
  instagram_voice: 'Instagram ovozli',
  instagram_text: 'Instagram Direct',
};

const SPEAKER_LABELS: Record<'both' | 'client' | 'staff', string> = {
  both: 'Mijoz + Sotuvchi suhbati',
  client: 'Mijoz xabari / ovozi',
  staff: 'Sotuvchi javobi / ovozi',
};

export const VoiceRecordingsView: React.FC<VoiceRecordingsViewProps> = ({
  data,
  currentUser,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [viewMode, setViewMode] = useState<'feed' | 'sellers' | 'customers'>('feed');
  const [channelGroup, setChannelGroup] = useState<'all' | 'voice' | 'telegram' | 'instagram'>('all');
  const [speakerFilter, setSpeakerFilter] = useState<'all' | 'both' | 'client' | 'staff'>('all');
  const [staffFilter, setStaffFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [query, setQuery] = useState('');
  const [showRecorder, setShowRecorder] = useState(false);
  const [syncingTg, setSyncingTg] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editClientText, setEditClientText] = useState('');
  const [editStaffText, setEditStaffText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  const canSeeAllSellers = hasRolePermission(currentUser.role, 'view_all_voice_recordings');
  const canSyncComms = hasRolePermission(currentUser.role, 'manage_comms');
  const items = useMemo(() => data.voiceRecordings || [], [data.voiceRecordings]);

  const filtered = useMemo(
    () =>
      filterVoiceRecordings(items, {
        channelGroup,
        speakerType: speakerFilter,
        staffId: staffFilter || undefined,
        customerId: customerFilter || undefined,
        query,
      }),
    [items, channelGroup, speakerFilter, staffFilter, customerFilter, query],
  );

  const sellerStats = useMemo(
    () => aggregateCallAnalyticsBySeller(items, data.staff),
    [items, data.staff],
  );

  const customerStats = useMemo(
    () => aggregateCallAnalyticsByCustomer(items),
    [items],
  );

  const summaryKpis = useMemo(() => {
    const analyzed = items.filter((r) => Boolean(r.aiAnalysis));
    const totalSeconds = items.reduce((sum, r) => sum + (r.durationSeconds || 0), 0);
    const avgOverall =
      analyzed.length === 0
        ? 0
        : Math.round((analyzed.reduce((s, r) => s + r.aiAnalysis!.overallScore, 0) / analyzed.length) * 10) / 10;
    const avgTone =
      analyzed.length === 0
        ? 0
        : Math.round(analyzed.reduce((s, r) => s + r.aiAnalysis!.voiceToneScore, 0) / analyzed.length);
    const avgClarity =
      analyzed.length === 0
        ? 0
        : Math.round(analyzed.reduce((s, r) => s + r.aiAnalysis!.speechClarityPercent, 0) / analyzed.length);
    const avgSellerPct =
      analyzed.length === 0
        ? 0
        : Math.round(analyzed.reduce((s, r) => s + r.aiAnalysis!.sellerTalkPercent, 0) / analyzed.length);
    const imbalanceCount = analyzed.filter((r) => r.aiAnalysis!.sellerTalkPercent > 60).length;
    return {
      totalSeconds,
      analyzedCount: analyzed.length,
      avgOverall,
      avgTone,
      avgClarity,
      avgSellerPct,
      avgClientPct: analyzed.length > 0 ? 100 - avgSellerPct : 0,
      imbalanceCount,
    };
  }, [items]);

  const uniqueCustomersList = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of items) {
      if (r.customerId) map.set(r.customerId, r.customerName);
    }
    return Array.from(map.entries());
  }, [items]);

  const handleSyncTelegram = async () => {
    setSyncingTg(true);
    try {
      const resp = await apiFetch('/api/crm/comms/sync-telegram', { method: 'POST' });
      const parsed = await readApiJson<{ syncedCount?: number; configured?: boolean; message?: string }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Telegram yozishmalarini yuklab bo‘lmadi');
        return;
      }
      if (parsed.data.configured === false) {
        notify(
          'success',
          parsed.data.message || 'Telegram bot tokeni ulanmagan — yozishmalar faqat mahalliy rejimda',
        );
        return;
      }
      notify('success', `Telegramdan ${parsed.data.syncedCount || 0} ta yozishma tekshirildi`);
      await onRefresh();
    } finally {
      setSyncingTg(false);
    }
  };

  const handleDelete = async (id: string) => {
    const resp = await apiFetch(`/api/crm/voice-recordings/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      notify('success', 'Yozishma o‘chirildi');
      await onRefresh();
    } else {
      notify('error', 'Yozishmani o‘chirib bo‘lmadi');
    }
  };

  const startEditingTranscript = (rec: VoiceRecording) => {
    setEditingId(rec.id);
    setEditClientText(rec.clientText || '');
    setEditStaffText(rec.staffText || '');
  };

  const handleSaveTranscript = async (id: string) => {
    setSavingEdit(true);
    try {
      const resp = await apiFetch(`/api/crm/voice-recordings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          clientText: editClientText.trim(),
          staffText: editStaffText.trim(),
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Matn saqlanmadi');
        return;
      }
      notify('success', 'Muloqot matni saqlandi');
      setEditingId(null);
      await onRefresh();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTranscribeExisting = async (rec: VoiceRecording) => {
    if (!rec.audioUrl) return;
    setTranscribingId(rec.id);
    try {
      const resp = await apiFetch('/api/smartcrm/transcribe-audio', {
        method: 'POST',
        body: JSON.stringify({ audioUrl: rec.audioUrl, languageHint: 'uz' }),
      });
      const parsed = await readApiJson<{ transcript?: string }>(resp);
      if (!parsed.ok || !parsed.data.transcript) {
        notify('error', parsed.error || 'Audio matnga aylantirilmadi');
        return;
      }
      const patchResp = await apiFetch(`/api/crm/voice-recordings/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          clientText: [rec.clientText, parsed.data.transcript].filter(Boolean).join('\n'),
        }),
      });
      const patchParsed = await readApiJson(patchResp);
      if (patchParsed.ok) {
        notify('success', 'Audio matnga aylantirildi va saqlandi');
        await onRefresh();
      }
    } finally {
      setTranscribingId(null);
    }
  };

  const handleAnalyzeCallWithAi = async (rec: VoiceRecording) => {
    setAnalyzingId(rec.id);
    try {
      const resp = await apiFetch('/api/smartcrm/analyze-call', {
        method: 'POST',
        body: JSON.stringify({ recordingId: rec.id }),
      });
      const parsed = await readApiJson<{ recording?: VoiceRecording }>(resp);
      if (!parsed.ok || !parsed.data.recording) {
        notify('error', parsed.error || 'AI qo‘ng‘iroq tahlili bajarilmadi');
        return;
      }
      notify(
        'success',
        `${rec.customerName} bilan suhbat AI tomonidan baholandi (${parsed.data.recording.aiAnalysis?.overallScore ?? 0} ball)`,
      );
      await onRefresh();
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleConvertToLead = async (rec: VoiceRecording) => {
    if (!rec.customerPhone || !isValidNormalizedPhone(rec.customerPhone)) {
      notify('error', 'Lid yaratish uchun mijoz telefon raqami ko‘rsatilgan bo‘lishi kerak');
      return;
    }
    const resp = await apiFetch('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({
        fullName: rec.customerName,
        phone: rec.customerPhone,
        source: rec.channel.startsWith('telegram')
          ? 'Telegram'
          : rec.channel.startsWith('instagram')
            ? 'Instagram'
            : 'Telefon',
        module: rec.businessModule === 'store' || rec.businessModule === 'travel' ? rec.businessModule : 'clinic',
        stage: 'new',
        expectedValue: 450000,
        assignedStaffId: rec.staffId,
        notes: [rec.clientText, rec.staffText].filter(Boolean).join(' · ').slice(0, 350),
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Lid yaratilmadi');
      return;
    }
    notify('success', `${rec.customerName} sotuv voronkasiga qo‘shildi`);
    await onRefresh();
  };

  const handleCreateTaskFromVoice = async (rec: VoiceRecording) => {
    const resp = await apiFetch('/api/crm/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: `Qayta aloqa: ${rec.customerName}`,
        description:
          rec.aiAnalysis?.customerFocusPoints[0] ||
          [rec.clientText, rec.staffText].filter(Boolean).join(' · ') ||
          'Ovozli yozuv bo‘yicha tekshiruv',
        module: rec.businessModule || 'comms',
        customerId: rec.customerId,
        assignedStaffId: rec.staffId,
        priority: 'high',
        dueDate: new Date().toISOString().slice(0, 10),
        sourceAlertKey: `voice:${rec.id}`,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Vazifa yaratilmadi');
      return;
    }
    notify('success', `Vazifa yaratildi: ${rec.customerName}`);
    await onRefresh();
  };

  const openSellerFeed = (staffId: string) => {
    setStaffFilter(staffId);
    setCustomerFilter('');
    setViewMode('feed');
  };

  const openCustomerFeed = (custId: string | undefined, custName: string) => {
    if (custId) {
      setCustomerFilter(custId);
      setQuery('');
    } else {
      setCustomerFilter('');
      setQuery(custName);
    }
    setStaffFilter('');
    setViewMode('feed');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <AudioLines className="w-6 h-6 text-[#9D174D] dark:text-pink-300" />
            Qo‘ng‘iroqlar va AI Sifat Tahlili
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            {canSeeAllSellers
              ? 'ROP va Biznes egasi nazorati: har bir sotuvchi hamda mijoz kesimida AI ball, ovoz ohangi, nutq aniqligi va muloqot balansi'
              : 'Shaxsiy kabinet: sizning mijozlar bilan suhbatlaringiz bo‘yicha AI ball, muloqot balansi va tavsiyalar'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {canSyncComms && (
            <button
              type="button"
              disabled={syncingTg}
              onClick={handleSyncTelegram}
              className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-xs font-medium text-[#2B1622] dark:text-rose-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingTg ? 'animate-spin' : ''}`} />
              Telegramdan yuklash
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowRecorder(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition"
          >
            <Mic className="w-4 h-4" />
            Yangi qo‘ng‘iroq / tahlil
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Jami suhbatlar va vaqt</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {items.length} ta
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Davomiyligi:{' '}
            <span className="font-semibold text-[#9D174D] dark:text-pink-300">
              {formatCallDurationUz(summaryKpis.totalSeconds)}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">O‘rtacha AI Ball</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-[#9D174D] dark:text-pink-300">
            {summaryKpis.analyzedCount > 0 ? `${summaryKpis.avgOverall} / 100` : '—'}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Ovoz ohangi: <strong className="text-[#2B1622] dark:text-rose-50">{summaryKpis.avgTone}</strong> · Aniqlik:{' '}
            <strong className="text-[#2B1622] dark:text-rose-50">{summaryKpis.avgClarity}%</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Muloqot balansi (O‘rtacha)</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {summaryKpis.analyzedCount > 0
              ? `${summaryKpis.avgSellerPct}% sotuvchi · ${summaryKpis.avgClientPct}% mijoz`
              : '—'}
          </div>
          <div className="mt-1 text-xs">
            {summaryKpis.imbalanceCount > 0 ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                {summaryKpis.imbalanceCount} ta suhbatda sotuvchi ko‘p gapirgan
              </span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">Balans me’yorda</span>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Qamrov (Kesimlar)</div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {sellerStats.length} sotuvchi · {customerStats.length} mijoz
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            AI tahlil qilingan: {summaryKpis.analyzedCount} ta suhbat
          </div>
        </div>
      </div>

      {/* View Switcher: Feed vs Per-Seller (ROP) vs Per-Customer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Qo‘ng‘iroqlar tahlili bo‘limlari"
          className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-xl bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'feed'}
            onClick={() => setViewMode('feed')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition ${
              viewMode === 'feed'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
            }`}
          >
            <AudioLines className="w-3.5 h-3.5" />
            Qo‘ng‘iroqlar va AI Tahlil ({items.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'sellers'}
            onClick={() => setViewMode('sellers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition ${
              viewMode === 'sellers'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Sotuvchilar kesimida {canSeeAllSellers ? '(ROP)' : ''} ({sellerStats.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'customers'}
            onClick={() => setViewMode('customers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition ${
              viewMode === 'customers'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Mijozlar kesimida ({customerStats.length})
          </button>
        </div>

        {(staffFilter || customerFilter || query) && viewMode === 'feed' && (
          <button
            type="button"
            onClick={() => {
              setStaffFilter('');
              setCustomerFilter('');
              setQuery('');
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3]"
          >
            <X className="w-3.5 h-3.5" />
            Filtrni tozalash
          </button>
        )}
      </div>

      {/* PER-SELLER BREAKDOWN (Sotuvchilar kesimida — ROP / Biznes egasi / Sotuvchi) */}
      {viewMode === 'sellers' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-pink-100 dark:border-pink-900/50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
                Har bir sotuvchi kesimida AI sifat nazorati
              </h2>
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                Ovoz ohangi, nutq aniqligi, muloqot balansi va mijozni gapirtirish ko‘rsatkichi
              </p>
            </div>
          </div>

          {sellerStats.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#7D5A68] dark:text-pink-200/75">
              Hozircha sotuvchilar bo‘yicha qo‘ng‘iroq ma’lumotlari yo‘q.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sotuvchi / Mutaxassis</th>
                    <th className="py-3 px-4 font-medium">Suhbatlar</th>
                    <th className="py-3 px-4 font-medium">AI Ball</th>
                    <th className="py-3 px-4 font-medium">Ovoz ohangi</th>
                    <th className="py-3 px-4 font-medium">Nutq aniqligi</th>
                    <th className="py-3 px-4 font-medium">Muloqot balansi</th>
                    <th className="py-3 px-4 font-medium">Asosiy AI tavsiya</th>
                    <th className="py-3 px-4 font-medium text-right">Ko‘rish</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {sellerStats.map((row) => {
                    const balance = evaluateTalkBalance(row.avgSellerTalkPercent, row.avgClientTalkPercent);
                    return (
                      <tr key={row.staffId} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#2B1622] dark:text-rose-50">{row.staffName}</div>
                          <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                            {ROLE_LABELS.uz[row.staffRole]}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="font-mono font-semibold text-[#2B1622] dark:text-rose-50">
                            {row.totalCalls} ta ({row.successfulCalls} muvaffaqiyatli)
                          </div>
                          <div className="text-[#7D5A68] dark:text-pink-200/75">
                            {formatCallDurationUz(row.totalDurationSeconds)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-[#9D174D] dark:text-pink-300">
                          {row.analyzedCalls > 0 ? `${row.avgOverallScore} ball` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                          {row.analyzedCalls > 0 ? `${row.avgVoiceToneScore} ball` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#2B1622] dark:text-rose-50 font-semibold">
                          {row.analyzedCalls > 0 ? `${row.avgSpeechClarityPercent}%` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs min-w-[190px]">
                          {row.analyzedCalls > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between font-mono text-[11px]">
                                <span className="text-[#9D174D] dark:text-pink-300 font-semibold">
                                  Sotuvchi {row.avgSellerTalkPercent}%
                                </span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                  Mijoz {row.avgClientTalkPercent}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-emerald-500/25 overflow-hidden flex">
                                <div
                                  className={balance.isBalanced ? 'bg-[#C94A7C]' : 'bg-amber-500'}
                                  style={{ width: `${row.avgSellerTalkPercent}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#5A3446] dark:text-pink-100/80 max-w-xs">
                          {row.topFocusAdvice}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openSellerFeed(row.staffId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Suhbatlar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PER-CUSTOMER BREAKDOWN (Mijozlar kesimida) */}
      {viewMode === 'customers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {customerStats.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-8 text-center text-sm text-[#7D5A68]">
              Mijozlar kesimida qo‘ng‘iroq yozuvlari hali mavjud emas.
            </div>
          ) : (
            customerStats.map((c) => (
              <div
                key={c.customerKey}
                className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
                        {c.customerName}
                      </h3>
                      {c.lastScore !== null && (
                        <span className="rounded-md bg-[#FCE7F3] dark:bg-pink-950/60 px-2 py-0.5 font-mono text-xs font-bold text-[#9D174D] dark:text-pink-300">
                          {c.lastScore} ball
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-[#7D5A68] dark:text-pink-200/75 flex flex-wrap items-center gap-2">
                      {c.customerPhone && <span className="font-mono">{c.customerPhone}</span>}
                      <span>· {c.callCount} ta suhbat</span>
                      <span>· {formatCallDurationUz(c.totalDurationSeconds)}</span>
                      <span>· Mijoz gaplashishi: {c.avgClientTalkPercent}%</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCustomerFeed(c.customerId, c.customerName)}
                    className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Qo‘ng‘iroqlarni ko‘rish
                  </button>
                </div>

                <div className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200/70 dark:border-pink-900/50 p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-[#9D174D] dark:text-pink-300 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Aynan shu mijoz bilan nimalarga e’tibor qaratish kerak (AI):
                  </div>
                  {c.focusPoints.length > 0 ? (
                    <ul className="space-y-1.5 text-xs text-[#2B1622] dark:text-rose-50 list-disc pl-4">
                      {c.focusPoints.map((pt, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {pt}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                      Ushbu mijoz suhbatida «AI Tahlil qilish» tugmasini bosib tavsiyalarni oling.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                  <span>Sotuvchilar: {c.sellerNames.join(', ')}</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">{c.latestOutcomeLabel}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CALLS FEED WITH FULL AI SCORES */}
      {viewMode === 'feed' && (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3]/80 dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60">
              {(
                [
                  ['all', 'Barchasi'],
                  ['voice', 'Qo‘ng‘iroq / Ovozli'],
                  ['telegram', 'Telegram'],
                  ['instagram', 'Instagram'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setChannelGroup(k)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                    channelGroup === k
                      ? 'bg-[#C94A7C] text-white shadow-xs'
                      : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Ishtirokchi turi"
                value={speakerFilter}
                onChange={(e) => setSpeakerFilter(e.target.value as 'all' | 'both' | 'client' | 'staff')}
                className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
              >
                <option value="all">Barcha tomonlar</option>
                <option value="both">Mijoz + Sotuvchi</option>
                <option value="client">Faqat mijoz</option>
                <option value="staff">Faqat sotuvchi</option>
              </select>

              {canSeeAllSellers && (
                <select
                  aria-label="Sotuvchi bo‘yicha filtr"
                  value={staffFilter}
                  onChange={(e) => setStaffFilter(e.target.value)}
                  className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
                >
                  <option value="">Barcha sotuvchilar</option>
                  {data.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Mijoz bo‘yicha filtr"
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value)}
                className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
              >
                <option value="">Barcha mijozlar</option>
                {uniqueCustomersList.map(([cid, cname]) => (
                  <option key={cid} value={cid}>
                    {cname}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7D5A68] absolute left-3 top-2.5" />
                <input
                  type="text"
                  aria-label="Yozishmalarni qidirish"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Mijoz, sotuvchi yoki matn..."
                  className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] pl-8 pr-3 py-1.5 text-xs text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>
          </div>

          {/* Recordings List */}
          {filtered.length === 0 ? (
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-12 text-center space-y-3">
              <p className="text-sm text-[#7D5A68] dark:text-pink-200/75">
                Hozircha bu filtr bo‘yicha qo‘ng‘iroq yoki yozuvlar topilmadi.
              </p>
              <button
                type="button"
                onClick={() => setShowRecorder(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-4 py-2 text-xs font-medium text-[#9D174D] dark:text-pink-200 hover:bg-[#FCE7F3]"
              >
                <Mic className="w-3.5 h-3.5" />
                Yangi yozuv va AI tahlil yaratish
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((rec) => {
                const isEditing = editingId === rec.id;
                const ai = rec.aiAnalysis;
                const balance = ai
                  ? evaluateTalkBalance(ai.sellerTalkPercent, ai.clientTalkPercent)
                  : null;

                return (
                  <div
                    key={rec.id}
                    className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                          <span>{rec.customerName}</span>
                          {rec.customerPhone && (
                            <span className="font-mono text-xs font-normal text-[#7D5A68] dark:text-pink-200/75">
                              {rec.customerPhone}
                            </span>
                          )}
                          <span className="text-pink-300 dark:text-pink-700">↔</span>
                          <span className="text-[#9D174D] dark:text-pink-300">{rec.staffName}</span>
                          <span className="text-xs font-normal text-[#7D5A68] dark:text-pink-200/75">
                            ({ROLE_LABELS.uz[rec.staffRole]})
                          </span>
                          {(ai?.outcomeLabel || rec.callOutcome) && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                ai?.outcomeStatus === 'rad_etildi'
                                  ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                                  : ai?.outcomeStatus === 'qayta_aloqa'
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              {ai?.outcomeLabel || rec.callOutcome}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
                          <span>{SPEAKER_LABELS[rec.speakerType]}</span>
                          <span>·</span>
                          <span className="font-medium text-[#2B1622] dark:text-rose-100">
                            {CHANNEL_LABELS[rec.channel] || rec.channel}
                          </span>
                          {rec.durationSeconds > 0 && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-[#9D174D] dark:text-pink-300">
                                <Clock className="w-3 h-3" />
                                {formatCallDurationDetailedUz(rec.durationSeconds)} gaplashilgan
                              </span>
                            </>
                          )}
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {rec.createdAt.replace('T', ' ').slice(0, 16)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={analyzingId === rec.id}
                          onClick={() => handleAnalyzeCallWithAi(rec)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60 transition"
                        >
                          <Sparkles className="w-3 h-3" />
                          {analyzingId === rec.id
                            ? 'AI tahlil...'
                            : ai
                              ? 'AI Qayta tahlil'
                              : 'AI Tahlil qilish'}
                        </button>
                        {rec.audioUrl && (
                          <button
                            type="button"
                            disabled={transcribingId === rec.id}
                            onClick={() => handleTranscribeExisting(rec)}
                            className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-2.5 py-1.5 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] disabled:opacity-50"
                          >
                            <Sparkles className="w-3 h-3" />
                            {transcribingId === rec.id ? 'Matnlanmoqda...' : 'AI Matn'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingId(null) : startEditingTranscript(rec))}
                          className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 px-2.5 py-1.5 text-[11px] font-medium text-[#2B1622] dark:text-rose-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40"
                        >
                          <Edit3 className="w-3 h-3" />
                          {isEditing ? 'Yopish' : 'Matn'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConvertToLead(rec)}
                          className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 px-2.5 py-1.5 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3]"
                        >
                          <UserPlus className="w-3 h-3" />
                          Lid
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCreateTaskFromVoice(rec)}
                          className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        >
                          <ClipboardPlus className="w-3 h-3" />
                          Vazifa
                        </button>
                        {rec.audioUrl && (
                          <a
                            href={rec.audioUrl}
                            download
                            aria-label={`Yuklab olish ${rec.customerName}`}
                            className="p-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#7D5A68] dark:text-pink-200/80 hover:bg-[#FCE7F3]"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                        )}
                        {(canSeeAllSellers || rec.staffId === currentUser.id) && (
                          <button
                            type="button"
                            aria-label={`O‘chirish ${rec.customerName}`}
                            onClick={() => handleDelete(rec.id)}
                            className="p-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#7D5A68] hover:text-red-600 hover:border-red-200"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* AI QUALITY SCORE & TALK BALANCE PANEL */}
                    {ai && balance && (
                      <div className="rounded-xl border border-pink-200/90 dark:border-pink-900/60 bg-[#FFF5F8]/80 dark:bg-[#160B11] p-4 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                          <div className="rounded-lg bg-white dark:bg-[#22131B] border border-pink-100 dark:border-pink-900/50 p-3">
                            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">Umumiy AI Ball</div>
                            <div className="mt-1 flex items-baseline gap-1.5">
                              <span className="text-2xl font-display font-bold font-mono tabular-nums text-[#9D174D] dark:text-pink-300">
                                {ai.overallScore}
                              </span>
                              <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">/ 100 ball</span>
                            </div>
                          </div>

                          <div className="rounded-lg bg-white dark:bg-[#22131B] border border-pink-100 dark:border-pink-900/50 p-3">
                            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">Ovoz ohangi</div>
                            <div className="mt-1 flex items-baseline gap-2">
                              <span className="text-2xl font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                {ai.voiceToneScore}
                              </span>
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                {ai.voiceToneLabel}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-lg bg-white dark:bg-[#22131B] border border-pink-100 dark:border-pink-900/50 p-3">
                            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">Nutq aniqligi</div>
                            <div className="mt-1 flex items-baseline gap-2">
                              <span className="text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
                                {ai.speechClarityPercent}%
                              </span>
                              <span className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                                {ai.speechClarityPercent >= 85 ? 'Aniq va ravon' : 'Yaxshilash mumkin'}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-lg bg-white dark:bg-[#22131B] border border-pink-100 dark:border-pink-900/50 p-3 space-y-1.5">
                            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">Muloqot balansi</div>
                            <div className="flex items-center justify-between text-xs font-mono font-bold">
                              <span className="text-[#9D174D] dark:text-pink-300">
                                {ai.sellerTalkPercent}% sotuvchi
                              </span>
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {ai.clientTalkPercent}% mijoz
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-emerald-500/25 overflow-hidden flex">
                              <div
                                className={balance.isBalanced ? 'bg-[#C94A7C]' : 'bg-amber-500'}
                                style={{ width: `${ai.sellerTalkPercent}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Balance Warning / Status */}
                        <div
                          className={`rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                            balance.isBalanced
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                              : 'bg-amber-50/95 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                          }`}
                        >
                          {balance.isBalanced ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          )}
                          <div className="leading-relaxed">
                            <span className="font-semibold">{balance.statusLabel}: </span>
                            {ai.balanceAlert || balance.shortcoming}
                          </div>
                        </div>

                        {/* AI Customer Focus Points & Summary */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                          <div className="lg:col-span-7 rounded-lg bg-white dark:bg-[#22131B] border border-pink-100 dark:border-pink-900/50 p-3.5 space-y-2">
                            <div className="font-semibold text-[#9D174D] dark:text-pink-300 inline-flex items-center gap-1.5">
                              <MessageCircle className="w-3.5 h-3.5" />
                              Aynan shu mijoz bilan nimalarga e’tibor qaratish kerak (Sun’iy intellekt tahlili)
                            </div>
                            {ai.aiSummaryUz && (
                              <p className="text-[#5A3446] dark:text-pink-100/85 leading-relaxed">
                                {ai.aiSummaryUz}
                              </p>
                            )}
                            {ai.customerFocusPoints.length > 0 && (
                              <ul className="space-y-1 text-[#2B1622] dark:text-rose-50 list-disc pl-4">
                                {ai.customerFocusPoints.map((pt, i) => (
                                  <li key={i} className="leading-relaxed">
                                    {pt}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <div className="lg:col-span-5 rounded-lg bg-white dark:bg-[#22131B] border border-pink-100 dark:border-pink-900/50 p-3.5 space-y-2.5">
                            {ai.strengths.length > 0 && (
                              <div>
                                <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                                  Kuchli tomonlar:
                                </div>
                                <ul className="space-y-1 text-[#5A3446] dark:text-pink-100/85 list-disc pl-4">
                                  {ai.strengths.map((st, i) => (
                                    <li key={i}>{st}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {ai.weaknesses.length > 0 && (
                              <div>
                                <div className="font-semibold text-amber-700 dark:text-amber-300 mb-1">
                                  Yaxshilash zarur (Kamchiliklar):
                                </div>
                                <ul className="space-y-1 text-[#5A3446] dark:text-pink-100/85 list-disc pl-4">
                                  {ai.weaknesses.map((wk, i) => (
                                    <li key={i}>{wk}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {rec.audioUrl && (
                      <audio controls preload="metadata" src={rec.audioUrl} className="w-full h-10" />
                    )}

                    {isEditing ? (
                      <div className="space-y-3 rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-3.5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div>
                            <label className="block font-semibold text-[#2B1622] dark:text-rose-100 mb-1">
                              Mijoz murojaati (matn)
                            </label>
                            <textarea
                              rows={2}
                              value={editClientText}
                              onChange={(e) => setEditClientText(e.target.value)}
                              placeholder="Mijoz gapini kiriting..."
                              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-[#9D174D] dark:text-pink-300 mb-1">
                              Sotuvchi javobi / izohi (matn)
                            </label>
                            <textarea
                              rows={2}
                              value={editStaffText}
                              onChange={(e) => setEditStaffText(e.target.value)}
                              placeholder="Sotuvchi javobini kiriting..."
                              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 px-3 py-1.5 text-xs text-[#7D5A68]"
                          >
                            <X className="w-3.5 h-3.5" />
                            Bekor
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveTranscript(rec.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {savingEdit ? 'Saqlanmoqda...' : 'Matnni saqlash'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      (rec.clientText || rec.staffText) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200/70 dark:border-pink-900/50 p-3">
                            <div className="font-semibold text-[#2B1622] dark:text-rose-100 inline-flex items-center gap-1.5 mb-1">
                              <User className="w-3.5 h-3.5 text-[#7D5A68] dark:text-pink-300" />
                              Mijoz gapi / murojaati
                            </div>
                            <p className="text-[#5A3446] dark:text-pink-100/80 leading-relaxed">
                              {rec.clientText || '—'}
                            </p>
                          </div>
                          <div className="rounded-lg bg-[#FCE7F3]/60 dark:bg-pink-950/35 border border-pink-200 dark:border-pink-900/60 p-3">
                            <div className="font-semibold text-[#9D174D] dark:text-pink-300 inline-flex items-center gap-1.5 mb-1">
                              <UserCheck className="w-3.5 h-3.5 text-[#9D174D] dark:text-pink-300" />
                              Sotuvchi javobi / izohi
                            </div>
                            <p className="text-[#2B1622] dark:text-rose-50 leading-relaxed">
                              {rec.staffText || '—'}
                            </p>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {showRecorder && (
        <VoiceRecorderModal
          data={data}
          currentUser={currentUser}
          apiFetch={apiFetch}
          onSaved={onRefresh}
          onClose={() => setShowRecorder(false)}
          notify={notify}
        />
      )}
    </div>
  );
};

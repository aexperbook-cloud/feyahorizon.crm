import { hasRolePermission } from './crmRules.ts';
import type { CallAiAnalysis, StaffUser, UserRole, VoiceRecording } from '../types/crm.ts';

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function formatCallDurationUz(secondsInput: number): string {
  const total = Math.max(0, Math.round(Number(secondsInput) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs} soniya`;
  if (secs === 0) return `${mins} daqiqa`;
  return `${mins} daqiqa ${secs} soniya`;
}

export function formatCallDurationDetailedUz(secondsInput: number): string {
  const total = Math.max(0, Math.round(Number(secondsInput) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs} soniya`;
  if (secs === 0) return `${mins} daqiqa`;
  return `${mins} daqiqa-yu ${secs} soniya`;
}

export function classifyVoiceTone(scoreInput: number): {
  score: number;
  label: string;
  tier: 'excellent' | 'good' | 'neutral' | 'weak';
} {
  const score = Math.round(clampNumber(Number(scoreInput) || 0, 0, 100));
  if (score >= 85) {
    return { score, label: 'Juda ijobiy va professional', tier: 'excellent' };
  }
  if (score >= 70) {
    return { score, label: 'Ijobiy va muloyim', tier: 'good' };
  }
  if (score >= 50) {
    return { score, label: 'Neytral, biroz sovuq ohang', tier: 'neutral' };
  }
  return { score, label: 'Asabiy yoki ishonchsiz ohang', tier: 'weak' };
}

export interface TalkBalanceEvaluation {
  sellerPercent: number;
  clientPercent: number;
  isBalanced: boolean;
  statusLabel: string;
  shortcoming: string;
}

export function evaluateTalkBalance(
  sellerTalkPercentInput: number,
  clientTalkPercentInput?: number,
): TalkBalanceEvaluation {
  const rawSeller = Number(sellerTalkPercentInput);
  const rawClient = clientTalkPercentInput !== undefined ? Number(clientTalkPercentInput) : undefined;

  let sellerPercent = 50;
  let clientPercent = 50;

  if (Number.isFinite(rawSeller) && rawClient !== undefined && Number.isFinite(rawClient) && rawSeller + rawClient > 0) {
    sellerPercent = Math.round(clampNumber((rawSeller / (rawSeller + rawClient)) * 100, 0, 100));
    clientPercent = 100 - sellerPercent;
  } else if (Number.isFinite(rawSeller)) {
    sellerPercent = Math.round(clampNumber(rawSeller, 0, 100));
    clientPercent = 100 - sellerPercent;
  }

  if (sellerPercent > 60) {
    return {
      sellerPercent,
      clientPercent,
      isBalanced: false,
      statusLabel: 'Balans buzilgan (Sotuvchi ko‘p gapirgan)',
      shortcoming: `Kamchilik: ${sellerPercent}% sotuvchi gaplashgan, ${clientPercent}% mijoz — balansga e’tibor qarating, ko‘proq mijozni gapirtirish kerak!`,
    };
  }
  if (sellerPercent < 25) {
    return {
      sellerPercent,
      clientPercent,
      isBalanced: false,
      statusLabel: 'Sotuvchi tashabbusi past',
      shortcoming: `Kamchilik: Sotuvchi ulushi bor-yo‘g‘i ${sellerPercent}% — mijozga yo‘naltiruvchi savol va aniq takliflar berish kerak.`,
    };
  }
  return {
    sellerPercent,
    clientPercent,
    isBalanced: true,
    statusLabel: 'Me’yoriy muloqot balansi',
    shortcoming: `Muloqot balansi yaxshi (${sellerPercent}% sotuvchi / ${clientPercent}% mijoz).`,
  };
}

const OUTCOME_LABELS: Record<CallAiAnalysis['outcomeStatus'], string> = {
  muvaffaqiyatli: 'Muvaffaqiyatli yakunlandi',
  qayta_aloqa: 'Qayta aloqa kerak',
  rad_etildi: 'Rad etildi / E’tiroz',
  javob_yoq: 'Javob berilmadi',
};

export function normalizeCallAiAnalysis(
  raw: Partial<CallAiAnalysis> | null | undefined,
  nowIso = new Date().toISOString(),
): CallAiAnalysis {
  const voiceTone = classifyVoiceTone(Number(raw?.voiceToneScore ?? 80));
  const clarity = Math.round(clampNumber(Number(raw?.speechClarityPercent ?? 85), 0, 100));
  const balance = evaluateTalkBalance(
    Number(raw?.sellerTalkPercent ?? 55),
    raw?.clientTalkPercent !== undefined ? Number(raw.clientTalkPercent) : undefined,
  );
  const rawOverall = Number(raw?.overallScore);
  const computedFallbackOverall =
    Math.round(
      ((voiceTone.score * 0.35 + clarity * 0.35 + (balance.isBalanced ? 85 : 55) * 0.3)) * 10,
    ) / 10;
  const overallScore =
    Number.isFinite(rawOverall) && rawOverall >= 0
      ? Math.round(clampNumber(rawOverall, 0, 100) * 10) / 10
      : computedFallbackOverall;

  const outcomeStatus: CallAiAnalysis['outcomeStatus'] =
    raw?.outcomeStatus && raw.outcomeStatus in OUTCOME_LABELS ? raw.outcomeStatus : 'muvaffaqiyatli';

  const cleanList = (arr: unknown, limit = 5): string[] =>
    Array.isArray(arr)
      ? arr
          .map((item) => String(item || '').trim())
          .filter(Boolean)
          .slice(0, limit)
      : [];

  return {
    overallScore,
    voiceToneScore: voiceTone.score,
    voiceToneLabel: String(raw?.voiceToneLabel || voiceTone.label).trim() || voiceTone.label,
    speechClarityPercent: clarity,
    sellerTalkPercent: balance.sellerPercent,
    clientTalkPercent: balance.clientPercent,
    balanceAlert: String(raw?.balanceAlert || balance.shortcoming).trim() || balance.shortcoming,
    outcomeStatus,
    outcomeLabel: String(raw?.outcomeLabel || OUTCOME_LABELS[outcomeStatus]).trim() || OUTCOME_LABELS[outcomeStatus],
    customerFocusPoints: cleanList(raw?.customerFocusPoints, 6),
    strengths: cleanList(raw?.strengths, 4),
    weaknesses: cleanList(raw?.weaknesses, 4),
    aiSummaryUz: String(raw?.aiSummaryUz || '').trim().slice(0, 700),
    analyzedAt: String(raw?.analyzedAt || nowIso),
  };
}

export function filterVisibleVoiceRecordings<T extends { staffId: string }>(
  recordings: T[],
  user: Pick<StaffUser, 'id' | 'role'>,
): T[] {
  if (hasRolePermission(user.role, 'view_all_voice_recordings')) {
    return recordings;
  }
  return recordings.filter((rec) => rec.staffId === user.id);
}

export interface SellerCallAnalyticsRow {
  staffId: string;
  staffName: string;
  staffRole: UserRole;
  totalCalls: number;
  analyzedCalls: number;
  successfulCalls: number;
  totalDurationSeconds: number;
  avgOverallScore: number;
  avgVoiceToneScore: number;
  avgSpeechClarityPercent: number;
  avgSellerTalkPercent: number;
  avgClientTalkPercent: number;
  imbalanceCount: number;
  topFocusAdvice: string;
}

export function aggregateCallAnalyticsBySeller(
  recordings: VoiceRecording[],
  staffList: Pick<StaffUser, 'id' | 'fullName' | 'role'>[] = [],
): SellerCallAnalyticsRow[] {
  const byStaff = new Map<string, VoiceRecording[]>();
  for (const rec of recordings) {
    const key = rec.staffId || rec.staffName;
    const arr = byStaff.get(key) || [];
    arr.push(rec);
    byStaff.set(key, arr);
  }

  const rows: SellerCallAnalyticsRow[] = [];
  for (const [staffId, recs] of byStaff.entries()) {
    const matchedStaff = staffList.find((s) => s.id === staffId);
    const analyzed = recs.filter((r) => Boolean(r.aiAnalysis));
    const totalDurationSeconds = recs.reduce((s, r) => s + (Number(r.durationSeconds) || 0), 0);
    const successfulCalls = recs.filter(
      (r) =>
        r.aiAnalysis?.outcomeStatus === 'muvaffaqiyatli' ||
        (r.callOutcome || '').toLowerCase().includes('muvaffaqiyat'),
    ).length;

    const avg = (getter: (a: CallAiAnalysis) => number) =>
      analyzed.length === 0
        ? 0
        : Math.round((analyzed.reduce((sum, r) => sum + getter(r.aiAnalysis!), 0) / analyzed.length) * 10) / 10;

    const avgSellerTalkPercent = Math.round(avg((a) => a.sellerTalkPercent));
    const avgClientTalkPercent = analyzed.length > 0 ? 100 - avgSellerTalkPercent : 0;
    const imbalanceCount = analyzed.filter((r) => (r.aiAnalysis?.sellerTalkPercent || 0) > 60).length;

    const latestWeakness =
      analyzed.find((r) => (r.aiAnalysis?.weaknesses?.length || 0) > 0)?.aiAnalysis?.weaknesses[0] ||
      (imbalanceCount > 0
        ? 'Ko‘proq ochiq savol berib mijozni gapirtirish kerak'
        : analyzed.length > 0
          ? 'Muloqot sifati barqaror'
          : 'AI tahlil kutilmoqda');

    rows.push({
      staffId,
      staffName: matchedStaff?.fullName || recs[0].staffName,
      staffRole: matchedStaff?.role || recs[0].staffRole,
      totalCalls: recs.length,
      analyzedCalls: analyzed.length,
      successfulCalls,
      totalDurationSeconds,
      avgOverallScore: avg((a) => a.overallScore),
      avgVoiceToneScore: Math.round(avg((a) => a.voiceToneScore)),
      avgSpeechClarityPercent: Math.round(avg((a) => a.speechClarityPercent)),
      avgSellerTalkPercent,
      avgClientTalkPercent,
      imbalanceCount,
      topFocusAdvice: latestWeakness,
    });
  }

  return rows.sort((a, b) => b.totalCalls - a.totalCalls || b.avgOverallScore - a.avgOverallScore);
}

export interface CustomerCallAnalyticsRow {
  customerKey: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  callCount: number;
  totalDurationSeconds: number;
  lastCallAt: string;
  avgOverallScore: number;
  lastScore: number | null;
  avgClientTalkPercent: number;
  latestOutcomeLabel: string;
  focusPoints: string[];
  sellerNames: string[];
}

export function aggregateCallAnalyticsByCustomer(recordings: VoiceRecording[]): CustomerCallAnalyticsRow[] {
  const byCust = new Map<string, VoiceRecording[]>();
  for (const rec of recordings) {
    const key = rec.customerId || rec.customerName.trim().toLowerCase();
    const arr = byCust.get(key) || [];
    arr.push(rec);
    byCust.set(key, arr);
  }

  const rows: CustomerCallAnalyticsRow[] = [];
  for (const [customerKey, rawList] of byCust.entries()) {
    const recs = [...rawList].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = recs[0];
    const analyzed = recs.filter((r) => Boolean(r.aiAnalysis));
    const totalDurationSeconds = recs.reduce((s, r) => s + (Number(r.durationSeconds) || 0), 0);
    const avgOverallScore =
      analyzed.length === 0
        ? 0
        : Math.round((analyzed.reduce((s, r) => s + r.aiAnalysis!.overallScore, 0) / analyzed.length) * 10) / 10;
    const avgClientTalkPercent =
      analyzed.length === 0
        ? 0
        : Math.round(analyzed.reduce((s, r) => s + r.aiAnalysis!.clientTalkPercent, 0) / analyzed.length);

    const focusSet = new Set<string>();
    for (const r of analyzed) {
      for (const pt of r.aiAnalysis!.customerFocusPoints) {
        if (pt.trim()) focusSet.add(pt.trim());
      }
    }
    const sellerNames = Array.from(new Set(recs.map((r) => r.staffName).filter(Boolean)));

    rows.push({
      customerKey,
      customerId: latest.customerId,
      customerName: latest.customerName,
      customerPhone: latest.customerPhone,
      callCount: recs.length,
      totalDurationSeconds,
      lastCallAt: latest.createdAt,
      avgOverallScore,
      lastScore: latest.aiAnalysis ? latest.aiAnalysis.overallScore : null,
      avgClientTalkPercent,
      latestOutcomeLabel: latest.aiAnalysis?.outcomeLabel || latest.callOutcome || 'Qayd etilgan',
      focusPoints: Array.from(focusSet).slice(0, 6),
      sellerNames,
    });
  }

  return rows.sort((a, b) => b.lastCallAt.localeCompare(a.lastCallAt));
}

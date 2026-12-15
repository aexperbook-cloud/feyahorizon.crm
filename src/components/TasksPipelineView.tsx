import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  PhoneCall,
  Plus,
  Send,
  Trash2,
  TrendingUp,
  UserPlus,
  X,
  Youtube,
} from 'lucide-react';
import type { CallTarget } from '../hooks/useAutoCallRecorder.ts';
import { detectSmartCrmAlerts, formatMoney, readApiJson } from '../lib/crmRules.ts';
import type {
  BusinessModule,
  CrmDatabaseState,
  CrmLead,
  CrmTask,
  CrmTaskPriority,
  CrmTaskStatus,
  LeadStage,
  StaffUser,
} from '../types/crm.ts';

interface TasksPipelineViewProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onStartCall?: (target: CallTarget) => void;
  onOpenTourSearchForLead?: (lead: CrmLead) => void;
}

const MODULE_LABELS: Record<BusinessModule, string> = {
  all: 'Umumiy',
  clinic: 'Klinika',
  travel: 'Avia Kassa',
  store: 'Kosmetika Do‘koni',
  finance: 'Moliya',
  comms: 'Aloqa',
};

const PRIORITY_LABELS: Record<CrmTaskPriority, string> = {
  high: 'Yuqori',
  medium: 'O‘rta',
  low: 'Oddiy',
};

const TASK_STATUS_LABELS: Record<CrmTaskStatus, string> = {
  todo: 'Yangi',
  in_progress: 'Jarayonda',
  done: 'Bajarildi',
};

const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'Yangi lid',
  contacted: 'Konsultatsiyaga yozildi',
  proposal: 'Muolajaga keldi',
  won: 'Doimiy mijoz',
  lost: 'Rad etildi',
};

const ACTIVE_PIPELINE_STAGES: LeadStage[] = ['new', 'contacted', 'proposal', 'won'];

export const TasksPipelineView: React.FC<TasksPipelineViewProps> = ({
  data,
  currentUser,
  apiFetch,
  onRefresh,
  notify,
  onStartCall,
  onOpenTourSearchForLead,
}) => {
  const [subTab, setSubTab] = useState<'leads' | 'tasks'>('leads');
  const [statusFilter, setStatusFilter] = useState<'all' | CrmTaskStatus>('all');
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [sendingQuoteId, setSendingQuoteId] = useState<string | null>(null);
  const [alertsExpanded, setAlertsExpanded] = useState(true);

  // New Task Form
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tModule, setTModule] = useState<BusinessModule>('clinic');
  const [tCustomerId, setTCustomerId] = useState('');
  const [tStaffId, setTStaffId] = useState(currentUser.id);
  const [tPriority, setTPriority] = useState<CrmTaskPriority>('medium');
  const [tDueDate, setTDueDate] = useState(new Date().toISOString().slice(0, 10));

  // New Lead Form
  const [lName, setLName] = useState('');
  const [lPhone, setLPhone] = useState('');
  const [lTelegram, setLTelegram] = useState('');
  const [lSource, setLSource] = useState('Instagram');
  const [lModule, setLModule] = useState<'clinic' | 'travel' | 'store'>('clinic');
  const [lInterested, setLInterested] = useState('');
  const [lValue, setLValue] = useState('500000');
  const [lStaffId, setLStaffId] = useState(currentUser.id);
  const [lNotes, setLNotes] = useState('');

  const todayStr = new Date().toISOString().slice(0, 10);
  const currency = data.settings.currency;
  const tasks = data.tasks || [];
  const leads = data.leads || [];
  const selectedLead = useMemo(
    () => (selectedLeadId ? leads.find((l) => l.id === selectedLeadId) || null : null),
    [leads, selectedLeadId],
  );
  const selectedLeadQuotes = useMemo(() => {
    if (!selectedLead) return [];
    return (data.tourQuotes || []).filter(
      (q) => q.leadId === selectedLead.id || (selectedLead.phone && q.customerPhone === selectedLead.phone),
    );
  }, [selectedLead, data.tourQuotes]);

  const smartAlerts = useMemo(
    () =>
      detectSmartCrmAlerts(
        {
          customers: data.customers,
          appointments: data.appointments,
          products: data.products,
          staff: data.staff,
          tasks,
        },
        todayStr,
      ),
    [data.customers, data.appointments, data.products, data.staff, tasks, todayStr],
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => statusFilter === 'all' || t.status === statusFilter);
  }, [tasks, statusFilter]);

  const openTasksCount = useMemo(
    () => tasks.filter((t) => t.status !== 'done').length,
    [tasks],
  );

  const pipelinePotential = useMemo(
    () =>
      leads
        .filter((l) => l.stage === 'new' || l.stage === 'contacted' || l.stage === 'proposal')
        .reduce((acc, l) => acc + l.expectedValue, 0),
    [leads],
  );

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: tTitle,
        description: tDesc || undefined,
        module: tModule,
        customerId: tCustomerId || undefined,
        assignedStaffId: tStaffId,
        priority: tPriority,
        dueDate: tDueDate,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Vazifa yaratilmadi');
      return;
    }
    notify('success', 'Yangi vazifa qo‘shildi');
    setShowTaskModal(false);
    setTTitle('');
    setTDesc('');
    await onRefresh();
  };

  const handleCreateTaskFromAlert = async (alert: ReturnType<typeof detectSmartCrmAlerts>[number]) => {
    const resp = await apiFetch('/api/crm/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: alert.title,
        description: alert.description,
        module: alert.module,
        customerId: alert.customerId,
        assignedStaffId: alert.suggestedStaffId || currentUser.id,
        priority: alert.priority,
        dueDate: alert.dueDate,
        sourceAlertKey: alert.key,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Vazifa yaratilmadi');
      return;
    }
    notify('success', 'Ogohlantirish vazifaga aylantirildi');
    await onRefresh();
  };

  const handleUpdateTaskStatus = async (task: CrmTask, status: CrmTaskStatus) => {
    const resp = await apiFetch(`/api/crm/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Holat yangilanmadi');
      return;
    }
    notify('success', `Vazifa holati: ${TASK_STATUS_LABELS[status]}`);
    await onRefresh();
  };

  const handleDeleteTask = async (id: string) => {
    const resp = await apiFetch(`/api/crm/tasks/${id}`, { method: 'DELETE' });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Vazifani o‘chirib bo‘lmadi');
      return;
    }
    notify('success', 'Vazifa o‘chirildi');
    await onRefresh();
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/api/crm/leads', {
      method: 'POST',
      body: JSON.stringify({
        fullName: lName,
        phone: lPhone,
        telegramUsername: lTelegram.trim() || undefined,
        source: lSource,
        module: lModule,
        interestedItem: lInterested || undefined,
        expectedValue: Number(lValue) || 0,
        assignedStaffId: lStaffId,
        notes: lNotes || undefined,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Lid saqlanmadi');
      return;
    }
    notify('success', 'Yangi sotuv lidi yaratildi');
    setShowLeadModal(false);
    setLName('');
    setLPhone('');
    setLTelegram('');
    setLInterested('');
    setLNotes('');
    await onRefresh();
  };

  const handleSendLeadQuoteTelegram = async (quoteId: string, tg?: string) => {
    setSendingQuoteId(quoteId);
    try {
      const resp = await apiFetch(`/api/crm/tours/quotes/${quoteId}/send`, {
        method: 'POST',
        body: JSON.stringify({ telegramUsername: tg }),
      });
      const parsed = await readApiJson<{ deliveredViaTelegram?: boolean }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Tur-paket Telegramga yuborilmadi');
        return;
      }
      notify(
        'success',
        parsed.data.deliveredViaTelegram
          ? 'Tur-paket rasmi va havolasi Telegramga yuborildi'
          : 'Tur-paket Telegram xabari sifatida qayd etildi va havola tayyor',
      );
      await onRefresh();
    } finally {
      setSendingQuoteId(null);
    }
  };

  const handleUpdateLead = async (
    lead: CrmLead,
    patch: { stage?: LeadStage; convertToCustomer?: boolean },
  ) => {
    const resp = await apiFetch(`/api/crm/leads/${lead.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Lid yangilanmadi');
      return;
    }
    notify(
      'success',
      patch.convertToCustomer
        ? `${lead.fullName} mijozlar bazasiga o‘tkazildi`
        : `Bosqich yangilandi: ${patch.stage ? LEAD_STAGE_LABELS[patch.stage] : ''}`,
    );
    await onRefresh();
  };

  const handleDeleteLead = async (id: string) => {
    const resp = await apiFetch(`/api/crm/leads/${id}`, { method: 'DELETE' });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Lidni o‘chirib bo‘lmadi');
      return;
    }
    if (selectedLeadId === id) {
      setSelectedLeadId(null);
    }
    notify('success', 'Lid o‘chirildi');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Sotuv Voronkasi (Kanban) va Vazifalar
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            AI yig‘gan va kelib tushgan lidlarni bir bosishda qo‘ng‘iroq qilish, bosqichdan bosqichga o‘tkazish va nazorat qilish
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLeadModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shadow-xs"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Yangi lid
          </button>
          <button
            type="button"
            onClick={() => setShowTaskModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#C94A7C]" />
            Yangi vazifa
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Voronkadagi kutilayotgan tushum</div>
          <div className="mt-1.5 text-2xl font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(pipelinePotential, currency)}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Faol lidlar: {leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost').length} ta
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Faol vazifalar</div>
          <div className="mt-1.5 text-2xl font-mono font-bold tabular-nums text-[#2B1622] dark:text-rose-50">
            {openTasksCount}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Jami: {tasks.length} ta topshiriq
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Aqlli CRM ogohlantirishlar</div>
          <div className="mt-1.5 text-2xl font-mono font-bold tabular-nums text-[#9D174D] dark:text-pink-300">
            {smartAlerts.length}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Qarzdorlik, pasport muddati, tug‘ilgan kun va ombor
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60">
          <button
            type="button"
            onClick={() => setSubTab('leads')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
              subTab === 'leads'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#7D5A68] dark:text-pink-200/75'
            }`}
          >
            Sotuv voronkasi ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tasks')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
              subTab === 'tasks'
                ? 'bg-[#C94A7C] text-white shadow-xs'
                : 'text-[#7D5A68] dark:text-pink-200/75'
            }`}
          >
            Vazifalar ({openTasksCount})
          </button>
        </div>

        {subTab === 'tasks' && (
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60">
            {(
              [
                ['all', 'Barchasi'],
                ['todo', 'Yangi'],
                ['in_progress', 'Jarayonda'],
                ['done', 'Bajarildi'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-2.5 py-1 text-xs rounded-md transition ${
                  statusFilter === k
                    ? 'bg-[#FCE7F3] dark:bg-pink-950/50 text-[#9D174D] dark:text-pink-300 font-semibold'
                    : 'text-[#7D5A68] dark:text-pink-200/75'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* LEADS KANBAN TAB */}
      {subTab === 'leads' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {ACTIVE_PIPELINE_STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.stage === stage);
            const stageTotal = stageLeads.reduce((s, l) => s + l.expectedValue, 0);
            const nextStageIdx = ACTIVE_PIPELINE_STAGES.indexOf(stage) + 1;
            const nextStage = ACTIVE_PIPELINE_STAGES[nextStageIdx];

            return (
              <div
                key={stage}
                className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-pink-100 dark:border-pink-900/50 pb-2.5">
                  <div>
                    <h2 className="text-sm font-display font-bold text-[#2B1622] dark:text-rose-50">
                      {LEAD_STAGE_LABELS[stage]}
                    </h2>
                    <div className="text-xs font-mono tabular-nums text-[#7D5A68] dark:text-pink-200/75">
                      {stageLeads.length} ta · {formatMoney(stageTotal, currency)}
                    </div>
                  </div>
                </div>

                {stageLeads.length === 0 ? (
                  <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 py-6 text-center">
                    Bu bosqichda lidlar yo‘q
                  </p>
                ) : (
                  <div className="space-y-3">
                    {stageLeads.map((lead) => (
                      <div
                        key={lead.id}
                        className="rounded-lg border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8] dark:bg-[#12090E] p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedLeadId(lead.id)}
                              className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 hover:text-[#C94A7C] dark:hover:text-pink-300 truncate block text-left"
                            >
                              {lead.fullName}
                            </button>
                            <div className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75">
                              {lead.phone}
                              {lead.telegramUsername && (
                                <span className="ml-1.5 text-[#9D174D] dark:text-pink-300">
                                  · {lead.telegramUsername}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Lidni o‘chirish ${lead.fullName}`}
                            onClick={() => handleDeleteLead(lead.id)}
                            className="text-pink-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                          <span
                            className={`px-2 py-0.5 rounded font-medium ${
                              lead.source === 'Instagram'
                                ? 'bg-pink-100 dark:bg-pink-950/70 text-[#9D174D] dark:text-pink-200'
                                : lead.source === 'Facebook'
                                  ? 'bg-[#FFF5F8] dark:bg-[#12090E] text-[#6E3550] dark:text-pink-200 border border-pink-200 dark:border-pink-900/60'
                                  : lead.source === 'Telegram'
                                    ? 'bg-rose-50 dark:bg-rose-950/40 text-[#9D174D] dark:text-pink-200 border border-pink-200/80 dark:border-pink-900/60'
                                    : 'bg-[#FCE7F3] dark:bg-pink-950/60 text-[#9D174D] dark:text-pink-300'
                            }`}
                          >
                            {lead.source}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatMoney(lead.expectedValue, currency)}
                          </span>
                        </div>

                        {lead.interestedItem && (
                          <div className="text-xs font-medium text-[#9D174D] dark:text-pink-300">
                            Xizmat/Tovar: {lead.interestedItem}
                          </div>
                        )}

                        {lead.notes && (
                          <p className="text-xs text-[#5C3A47] dark:text-pink-100 line-clamp-2">
                            {lead.notes}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedLeadId(lead.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#FCE7F3] dark:bg-pink-950/60 border border-pink-200 dark:border-pink-900/60 px-2.5 py-1 text-[11px] font-semibold text-[#9D174D] dark:text-pink-200 hover:bg-pink-200/70"
                          >
                            Batafsil
                          </button>
                          {onOpenTourSearchForLead && (
                            <button
                              type="button"
                              onClick={() => onOpenTourSearchForLead(lead)}
                              className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3]"
                            >
                              <Compass className="w-3 h-3" />
                              Tur-qidiruv
                            </button>
                          )}
                          {onStartCall && (
                            <button
                              type="button"
                              onClick={() =>
                                onStartCall({
                                  customerId: lead.convertedCustomerId,
                                  customerName: lead.fullName,
                                  customerPhone: lead.phone,
                                  module: lead.module,
                                  direction: 'outbound',
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/50"
                            >
                              <PhoneCall className="w-3 h-3" />
                              Qo‘ng‘iroq
                            </button>
                          )}
                          {nextStage && (
                            <button
                              type="button"
                              onClick={() => handleUpdateLead(lead, { stage: nextStage })}
                              className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1 text-[11px] font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/50"
                            >
                              {LEAD_STAGE_LABELS[nextStage]}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                          {!lead.convertedCustomerId ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateLead(lead, { convertToCustomer: true })}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white"
                            >
                              <UserPlus className="w-3 h-3" />
                              Mijozga o‘tkazish
                            </button>
                          ) : (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                              Bazaga qo‘shilgan
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TASKS TAB */}
      {subTab === 'tasks' && (
        <div className="space-y-5">
          {smartAlerts.length > 0 && (
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-pink-200 dark:border-pink-900/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Avtomatik CRM tavsiyalari ({smartAlerts.length})
                </div>
                <button
                  type="button"
                  onClick={() => setAlertsExpanded((v) => !v)}
                  className="text-xs text-[#9D174D] dark:text-pink-300 hover:underline"
                >
                  {alertsExpanded ? 'Yashirish' : 'Ko‘rsatish'}
                </button>
              </div>
              {alertsExpanded && (
                <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {smartAlerts.slice(0, 6).map((alert) => (
                    <div
                      key={alert.key}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#2B1622] dark:text-rose-50">
                          {alert.title}
                        </div>
                        <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                          {alert.description} · {MODULE_LABELS[alert.module]} · Muhimlik: {PRIORITY_LABELS[alert.priority]}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCreateTaskFromAlert(alert)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FCE7F3] dark:bg-pink-950/50 px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-pink-200/70 dark:hover:bg-pink-900/50 whitespace-nowrap self-start sm:self-center"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Vazifa yaratish
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Vazifa</th>
                    <th className="py-3 px-4 font-medium">Bo‘lim / Mijoz</th>
                    <th className="py-3 px-4 font-medium">Mas’ul</th>
                    <th className="py-3 px-4 font-medium">Muddat</th>
                    <th className="py-3 px-4 font-medium">Holat</th>
                    <th className="py-3 px-4 font-medium text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                        Tanlangan filtr bo‘yicha vazifalar topilmadi
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((task) => {
                      const staff = data.staff.find((s) => s.id === task.assignedStaffId);
                      const cust = data.customers.find((c) => c.id === task.customerId);
                      const isOverdue = task.status !== 'done' && task.dueDate < todayStr;
                      return (
                        <tr key={task.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                          <td className="py-3 px-4">
                            <div
                              className={`font-medium ${
                                task.status === 'done'
                                  ? 'line-through text-pink-300 dark:text-pink-700'
                                  : 'text-[#2B1622] dark:text-rose-50'
                              }`}
                            >
                              {task.title}
                            </div>
                            {task.description && (
                              <div className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5 line-clamp-1">
                                {task.description}
                              </div>
                            )}
                            <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                              Muhimlik:{' '}
                              <span
                                className={
                                  task.priority === 'high'
                                    ? 'text-red-600 dark:text-red-400 font-semibold'
                                    : 'text-[#5C3A47] dark:text-pink-100'
                                }
                              >
                                {PRIORITY_LABELS[task.priority]}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#5C3A47] dark:text-pink-100">
                            <div>{MODULE_LABELS[task.module]}</div>
                            {cust && (
                              <div className="text-[#7D5A68] dark:text-pink-200/75">{cust.fullName}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#5C3A47] dark:text-pink-100">
                            {staff?.fullName || task.createdBy}
                          </td>
                          <td
                            className={`py-3 px-4 font-mono text-xs tabular-nums ${
                              isOverdue
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-[#5C3A47] dark:text-pink-100'
                            }`}
                          >
                            {task.dueDate}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              aria-label={`Vazifa holati ${task.title}`}
                              value={task.status}
                              onChange={(e) =>
                                handleUpdateTaskStatus(task, e.target.value as CrmTaskStatus)
                              }
                              className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-2.5 py-1 text-xs text-[#2B1622] dark:text-rose-50"
                            >
                              {Object.entries(TASK_STATUS_LABELS).map(([k, l]) => (
                                <option key={k} value={k}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              aria-label={`Vazifani o‘chirish ${task.title}`}
                              onClick={() => handleDeleteTask(task.id)}
                              className="text-pink-400 hover:text-red-600 p-1"
                            >
                              <Trash2 className="w-4 h-4" />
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
        </div>
      )}

      {/* Create Task Modal */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Yangi CRM vazifa yaratish
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Vazifa sarlavhasi
              </label>
              <input
                type="text"
                required
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
                placeholder="Masalan: Mijozga qayta qo‘ng‘iroq qilish"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Biznes yo‘nalishi
                </label>
                <select
                  value={tModule}
                  onChange={(e) => setTModule(e.target.value as BusinessModule)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="clinic">Klinika</option>
                  <option value="store">Kosmetika do‘koni</option>
                  <option value="travel">Avia Kassa</option>
                  <option value="all">Umumiy</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Muhimlik darajasi
                </label>
                <select
                  value={tPriority}
                  onChange={(e) => setTPriority(e.target.value as CrmTaskPriority)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="high">Yuqori</option>
                  <option value="medium">O‘rta</option>
                  <option value="low">Oddiy</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Mas’ul xodim
                </label>
                <select
                  value={tStaffId}
                  onChange={(e) => setTStaffId(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  {data.staff
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Bajarish muddati
                </label>
                <input
                  type="date"
                  required
                  value={tDueDate}
                  onChange={(e) => setTDueDate(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Mijoz (ixtiyoriy)
              </label>
              <select
                value={tCustomerId}
                onChange={(e) => setTCustomerId(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              >
                <option value="">Mijoz tanlanmagan</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Tavsif
              </label>
              <textarea
                rows={2}
                value={tDesc}
                onChange={(e) => setTDesc(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTaskModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100"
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

      {/* Create Lead Modal */}
      {showLeadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateLead}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Sotuv voronkasiga yangi lid qo‘shish
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Ism-familiya
                </label>
                <input
                  type="text"
                  required
                  value={lName}
                  onChange={(e) => setLName(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Telefon
                </label>
                <input
                  type="text"
                  required
                  value={lPhone}
                  onChange={(e) => setLPhone(e.target.value)}
                  placeholder="90 123 45 67"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Yo‘nalish
                </label>
                <select
                  value={lModule}
                  onChange={(e) => setLModule(e.target.value as 'clinic' | 'travel' | 'store')}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="clinic">Klinika</option>
                  <option value="store">Kosmetika Do‘koni</option>
                  <option value="travel">Avia Kassa</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Manba
                </label>
                <select
                  value={lSource}
                  onChange={(e) => setLSource(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="Instagram">Instagram</option>
                  <option value="Facebook">Facebook</option>
                  <option value="Telegram">Telegram</option>
                  <option value="AI Maslahatchi">AI Maslahatchi</option>
                  <option value="Telefon">Telefon</option>
                  <option value="Web-sayt">Web-sayt</option>
                  <option value="Tavsiya">Tavsiya</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Telegram username (avto-eslatma va tur-paket yuborish uchun)
              </label>
              <input
                type="text"
                value={lTelegram}
                onChange={(e) => setLTelegram(e.target.value)}
                placeholder="@username"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Qiziqqan xizmat, mahsulot yoki tur yo‘nalishi
              </label>
              <input
                type="text"
                value={lInterested}
                onChange={(e) => setLInterested(e.target.value)}
                placeholder="Masalan: Antaliya 5★ tur yoki Mezoterapiya"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Kutilayotgan summa
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={lValue}
                  onChange={(e) => setLValue(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Mas’ul xodim
                </label>
                <select
                  value={lStaffId}
                  onChange={(e) => setLStaffId(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  {data.staff
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Izoh
              </label>
              <textarea
                rows={2}
                value={lNotes}
                onChange={(e) => setLNotes(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLeadModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100"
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

      {/* Full Lead Details Drawer / Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex justify-end bg-rose-950/25 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white dark:bg-[#22131B] h-full overflow-y-auto border-l border-pink-200 dark:border-pink-900/60 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-[#FCE7F3] dark:bg-pink-950/60 text-[#9D174D] dark:text-pink-200 font-semibold">
                    {selectedLead.source}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-pink-50 dark:bg-pink-950/40 text-[#7D5A68] dark:text-pink-200/80 font-medium">
                    {LEAD_STAGE_LABELS[selectedLead.stage]}
                  </span>
                </div>
                <h2 className="mt-1.5 text-xl font-display font-bold text-[#2B1622] dark:text-rose-50">
                  {selectedLead.fullName}
                </h2>
                <div className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/80 mt-0.5">
                  {selectedLead.phone}
                  {selectedLead.telegramUsername && (
                    <span className="ml-2 text-[#9D174D] dark:text-pink-300 font-semibold">
                      · Telegram: {selectedLead.telegramUsername}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Lid tafsilotlarini yopish"
                onClick={() => setSelectedLeadId(null)}
                className="p-1.5 rounded-lg text-[#7D5A68] hover:text-[#2B1622] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-4 text-xs">
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Qiziqqan yo‘nalish</div>
                <div className="mt-0.5 font-semibold text-[#2B1622] dark:text-rose-50">
                  {selectedLead.interestedItem || MODULE_LABELS[selectedLead.module]}
                </div>
              </div>
              <div>
                <div className="text-[#7D5A68] dark:text-pink-200/75">Kutilayotgan summa</div>
                <div className="mt-0.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {formatMoney(selectedLead.expectedValue, currency)}
                </div>
              </div>
            </div>

            {selectedLead.notes && (
              <div className="rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8]/70 dark:bg-[#12090E] p-3.5 text-xs text-[#5C3A47] dark:text-pink-100 leading-relaxed">
                {selectedLead.notes}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {onOpenTourSearchForLead && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedLead;
                    setSelectedLeadId(null);
                    onOpenTourSearchForLead(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-semibold text-white transition"
                >
                  <Compass className="w-4 h-4" />
                  Tur-qidiruvdan paket tanlash (32 turoperator)
                </button>
              )}
              {onStartCall && (
                <button
                  type="button"
                  onClick={() =>
                    onStartCall({
                      customerId: selectedLead.convertedCustomerId,
                      customerName: selectedLead.fullName,
                      customerPhone: selectedLead.phone,
                      module: selectedLead.module,
                      direction: 'outbound',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-xs font-medium text-[#9D174D] dark:text-pink-300"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Qo‘ng‘iroq qilish
                </button>
              )}
              {!selectedLead.convertedCustomerId && (
                <button
                  type="button"
                  onClick={() => handleUpdateLead(selectedLead, { convertToCustomer: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-xs font-medium text-white"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Mijozlar bazasiga o‘tkazish
                </button>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-pink-100 dark:border-pink-900/50">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-bold text-[#2B1622] dark:text-rose-50">
                  Lidga biriktirilgan tur-paketlar ({selectedLeadQuotes.length})
                </h3>
              </div>

              {selectedLeadQuotes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-pink-200 dark:border-pink-900/60 p-5 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                  Hozircha tur-paket tanlanmagan. Yuqoridagi «Tur-qidiruvdan paket tanlash» tugmasi orqali 32 ta turoperatordan eng qulay narxni qo‘shing.
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedLeadQuotes.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] overflow-hidden"
                    >
                      <div className="flex flex-col sm:flex-row">
                        <img
                          src={q.imageUrl || '/assets/images/feya_login_hero_1796874606049.jpg'}
                          alt={q.hotelName}
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.dataset.fallback) {
                              img.dataset.fallback = '1';
                              img.src = '/assets/images/feya_login_hero_1796874606049.jpg';
                            }
                          }}
                          className="w-full sm:w-36 h-28 sm:h-auto object-cover shrink-0"
                        />
                        <div className="p-3.5 flex-1 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-[#2B1622] dark:text-rose-50">
                                {q.hotelName} ({q.stars}★)
                              </div>
                              <div className="text-[#7D5A68] dark:text-pink-200/75">
                                {q.country} · {q.resort} · {q.operatorName}
                              </div>
                            </div>
                            <div className="text-right font-mono shrink-0">
                              <div className="font-bold text-sm text-emerald-700 dark:text-emerald-400">
                                ${q.totalPriceUsd.toLocaleString('en-US')}
                              </div>
                              <div className="text-[11px] text-[#7D5A68]">
                                Netto ${q.netPriceUsd} + ${q.markupUsd}
                              </div>
                            </div>
                          </div>

                          <div className="text-[#5C3A47] dark:text-pink-100 whitespace-pre-line text-[11px] bg-white/80 dark:bg-[#22131B] rounded-lg p-2.5 border border-pink-100 dark:border-pink-900/40">
                            {q.descriptionUz}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={sendingQuoteId === q.id}
                              onClick={() =>
                                handleSendLeadQuoteTelegram(
                                  q.id,
                                  q.telegramUsername || selectedLead.telegramUsername,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60"
                            >
                              <Send className="w-3 h-3" />
                              {q.sentViaTelegram ? 'Qayta yuborish' : 'Yuborish (Telegram)'}
                            </button>
                            <a
                              href={`/?tour=${encodeURIComponent(q.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1.5 text-[11px] font-medium text-[#9D174D] dark:text-pink-300"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Batafsil havola
                            </a>
                            <a
                              href={q.youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1.5 text-[11px] font-medium text-red-600 dark:text-red-400"
                            >
                              <Youtube className="w-3 h-3" />
                              YouTube
                            </a>
                            <a
                              href={q.googleImagesUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1.5 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FFF5F8]"
                            >
                              <ImageIcon className="w-3 h-3" />
                              Google rasmlar
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

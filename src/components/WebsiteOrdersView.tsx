import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CallTarget } from '../hooks/useAutoCallRecorder.ts';
import { formatMoney, readApiJson } from '../lib/crmRules.ts';
import type {
  CrmDatabaseState,
  IntegrationStatus,
  WebsiteOrder,
  WebsiteOrderStatus,
  WebsiteOrderType,
} from '../types/crm.ts';

interface WebsiteOrdersViewProps {
  data: CrmDatabaseState;
  integrations: IntegrationStatus;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
  onStartCall?: (target: CallTarget) => void;
}

const STATUS_LABELS: Record<WebsiteOrderStatus, string> = {
  new: 'Yangi',
  processing: 'Jarayonda',
  completed: 'Tasdiqlangan',
  cancelled: 'Bekor qilingan',
};

export const WebsiteOrdersView: React.FC<WebsiteOrdersViewProps> = ({
  data,
  integrations,
  apiFetch,
  onRefresh,
  notify,
  onStartCall,
}) => {
  const [filterType, setFilterType] = useState<'all' | WebsiteOrderType | 'debt'>('all');
  const [query, setQuery] = useState('');
  const [showBridge, setShowBridge] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const [formType, setFormType] = useState<WebsiteOrderType>('sale');
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formTelegram, setFormTelegram] = useState('');
  const [formProduct, setFormProduct] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formPaidAmount, setFormPaidAmount] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formVisitDate, setFormVisitDate] = useState('');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const [payingOrder, setPayingOrder] = useState<WebsiteOrder | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer'>('card');
  const [sendingTgId, setSendingTgId] = useState<string | null>(null);

  const [feedUrl, setFeedUrl] = useState(integrations.website?.feedUrl || '');
  const [feedToken, setFeedToken] = useState('');
  const [secondaryFeedUrl, setSecondaryFeedUrl] = useState(integrations.website?.secondaryFeedUrl || '');
  const [secondaryFeedToken, setSecondaryFeedToken] = useState('');
  const [snLogin, setSnLogin] = useState(integrations.website?.shipnativeLogin || 'admin');
  const [snPassword, setSnPassword] = useState('');
  const [snTarget, setSnTarget] = useState<'all' | 'primary' | 'secondary'>('all');
  const [rawJsonImport, setRawJsonImport] = useState('');
  const [rawJsonTarget, setRawJsonTarget] = useState<'primary' | 'secondary'>('secondary');
  const [syncingAdmin, setSyncingAdmin] = useState(false);

  const orders = data.websiteOrders || [];
  const currency = data.settings.currency;
  const adminUrl =
    integrations.website?.adminUrl || 'https://admin-feya-beautiy-derma-uz.shipnative.uz/';
  const secondaryAdminUrl =
    integrations.website?.secondaryAdminUrl ||
    'https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/';
  const webhookKey = integrations.website?.webhookKey || '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = `${origin}/api/webhooks/website${webhookKey ? `?key=${webhookKey}` : ''}`;

  const inquiriesCount = orders.filter((o) => o.type === 'inquiry').length;
  const newInquiriesCount = orders.filter(
    (o) => o.type === 'inquiry' && o.status === 'new',
  ).length;
  const salesList = orders.filter((o) => o.type === 'sale');
  const salesTotal = salesList
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.amount, 0);

  const getOrderDebt = (o: WebsiteOrder) => {
    if (o.status === 'cancelled') return 0;
    if (typeof o.debtAmount === 'number') return Math.max(0, o.debtAmount);
    if (typeof o.paidAmount === 'number') return Math.max(0, o.amount - o.paidAmount);
    return 0;
  };
  const debtOrders = orders.filter((o) => getOrderDebt(o) > 0);
  const totalWebsiteDebt = debtOrders.reduce((s, o) => s + getOrderDebt(o), 0);
  const syncedExpensesCount = (data.expenses || []).filter((e) => Boolean(e.externalId || e.sourcePortal)).length;
  const syncedTicketsCount = (data.tickets || []).filter((t) => Boolean(t.externalId || t.sourcePortal)).length;
  const hasShipnativeSaved = Boolean(integrations.website?.hasShipnativeCredentials);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (filterType === 'debt' && getOrderDebt(o) <= 0) return false;
      if (filterType !== 'all' && filterType !== 'debt' && o.type !== filterType) return false;
      if (!q) return true;
      return (
        o.customerName.toLowerCase().includes(q) ||
        o.phone.includes(q) ||
        (o.telegramUsername || '').toLowerCase().includes(q) ||
        o.productOrService.toLowerCase().includes(q)
      );
    });
  }, [orders, filterType, query]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => notify('success', `${label} nusxalandi`))
      .catch(() => notify('error', 'Nusxa olib bo‘lmadi'));
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalNum = Number(formAmount) || 0;
    const paidNum =
      formType === 'sale'
        ? formPaidAmount.trim() !== ''
          ? Math.max(0, Number(formPaidAmount) || 0)
          : totalNum
        : 0;
    const resp = await apiFetch('/api/crm/website-orders', {
      method: 'POST',
      body: JSON.stringify({
        type: formType,
        customerName: formName,
        phone: formPhone,
        telegramUsername: formTelegram.trim() || undefined,
        productOrService: formProduct,
        amount: totalNum,
        paidAmount: formType === 'sale' ? paidNum : undefined,
        dueDate: formType === 'sale' && totalNum > paidNum ? formDueDate || undefined : undefined,
        visitDate: formVisitDate || undefined,
        notes: formNotes || undefined,
        sourceUrl: formSourceUrl || adminUrl,
      }),
    });
    const parsed = await readApiJson<{ order?: WebsiteOrder }>(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Web-sayt yozuvi saqlanmadi');
      return;
    }
    notify(
      'success',
      formType === 'sale'
        ? 'Web-sayt sotuvi CRM va moliyaga qo‘shildi'
        : 'Web-sayt arizasi CRM va voronkaga qo‘shildi',
    );
    setShowModal(false);
    setFormName('');
    setFormPhone('');
    setFormTelegram('');
    setFormProduct('');
    setFormAmount('');
    setFormPaidAmount('');
    setFormDueDate('');
    setFormVisitDate('');
    setFormSourceUrl('');
    setFormNotes('');
    await onRefresh();
  };

  const handlePayOrderDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingOrder) return;
    const resp = await apiFetch(`/api/crm/website-orders/${payingOrder.id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ amount: Number(payAmount) || 0, method: payMethod }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Sayt qarziga to‘lov kiritilmadi');
      return;
    }
    notify('success', 'Sayt qarzi bo‘yicha to‘lov qabul qilindi');
    setPayingOrder(null);
    setPayAmount('');
    await onRefresh();
  };

  const handleSendDebtTelegram = async (ord: WebsiteOrder) => {
    const debt = getOrderDebt(ord);
    if (debt <= 0) return;
    setSendingTgId(ord.id);
    try {
      const resp = await apiFetch('/api/smartcrm/reminders/send-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: ord.customerId || ord.id,
          customerName: ord.customerName,
          phone: ord.phone,
          telegramUsername: ord.telegramUsername,
          triggerType: 'debt_due',
          dueDate: ord.dueDate || ord.createdAt.slice(0, 10),
          message: `Hurmatli ${ord.customerName}, sayt buyurtmangiz (${ord.productOrService}) bo‘yicha ${formatMoney(debt, currency)} qarz qoldig‘i mavjud (muddat: ${ord.dueDate || 'belgilanmagan'}).`,
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Telegram eslatma yuborilmadi');
        return;
      }
      notify(
        'success',
        `Telegram eslatma yuborildi: ${ord.telegramUsername || ord.phone}`,
      );
      await onRefresh();
    } finally {
      setSendingTgId(null);
    }
  };

  const handleSendVisitTelegram = async (ord: WebsiteOrder) => {
    if (!ord.visitDate) return;
    setSendingTgId(`visit_${ord.id}`);
    try {
      const resp = await apiFetch('/api/smartcrm/reminders/send-direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: ord.customerId || ord.id,
          customerName: ord.customerName,
          phone: ord.phone,
          telegramUsername: ord.telegramUsername,
          triggerType: 'clinic_revisit_3d',
          dueDate: ord.visitDate,
          message: `Assalomu alaykum, ${ord.customerName}! "${ord.productOrService}" bo‘yicha belgilangan kelish sanangiz (${ord.visitDate}) haqida eslatma. Sizni klinikamizda kutamiz!`,
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Kelish eslatmasi yuborilmadi');
        return;
      }
      notify(
        'success',
        `Kelish eslatmasi Telegramga yuborildi: ${ord.telegramUsername || ord.phone}`,
      );
      await onRefresh();
    } finally {
      setSendingTgId(null);
    }
  };

  const handleStatusChange = async (order: WebsiteOrder, status: WebsiteOrderStatus) => {
    const resp = await apiFetch(`/api/crm/website-orders/${order.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (resp.ok) {
      notify('success', `Holat yangilandi: ${STATUS_LABELS[status]}`);
      await onRefresh();
    } else {
      notify('error', 'Holatni yangilab bo‘lmadi');
    }
  };

  const handleConvertToSale = async (order: WebsiteOrder) => {
    const amount = order.amount > 0 ? order.amount : 390000;
    const resp = await apiFetch(`/api/crm/website-orders/${order.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ convertToSale: true, amount }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Sotuvga o‘tkazib bo‘lmadi');
      return;
    }
    notify('success', `${order.customerName} arizasi sotuvga o‘tkazildi`);
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    const resp = await apiFetch(`/api/crm/website-orders/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      notify('success', 'Web-sayt yozuvi o‘chirildi');
      await onRefresh();
    }
  };

  const formatSyncSuccessMsg = (d: {
    importedCount?: number;
    importedOrdersCount?: number;
    updatedDebtsCount?: number;
    importedExpensesCount?: number;
    importedTicketsCount?: number;
    remindersCreated?: number;
  }) => {
    const parts: string[] = [];
    if (d.importedOrdersCount) parts.push(`${d.importedOrdersCount} buyurtma/qarz`);
    if (d.updatedDebtsCount) parts.push(`${d.updatedDebtsCount} qarz yangilandi`);
    if (d.importedExpensesCount) parts.push(`${d.importedExpensesCount} chiqim`);
    if (d.importedTicketsCount) parts.push(`${d.importedTicketsCount} chipta`);
    if (d.remindersCreated) parts.push(`${d.remindersCreated} TG eslatma`);
    if (parts.length === 0) {
      return `Portallar tekshirildi: barcha ma’lumotlar dolzarb (${d.importedCount || 0} yangi)`;
    }
    return `Sinxronlandi: ${parts.join(', ')}`;
  };

  const handleSyncShipNative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snLogin.trim() || (!snPassword && !hasShipnativeSaved)) {
      notify('error', 'Iltimos, ShipNative admin paneli login va parolini kiriting');
      return;
    }
    setSyncingAdmin(true);
    try {
      const resp = await apiFetch('/api/crm/website-orders/sync-shipnative', {
        method: 'POST',
        body: JSON.stringify({
          login: snLogin.trim(),
          password: snPassword || undefined,
          targetPanel: snTarget,
        }),
      });
      const parsed = await readApiJson<{
        needsCredentials?: boolean;
        importedCount?: number;
        importedOrdersCount?: number;
        updatedDebtsCount?: number;
        importedExpensesCount?: number;
        importedTicketsCount?: number;
        remindersCreated?: number;
      }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'ShipNative portallaridan sinxronlab bo‘lmadi');
        return;
      }
      setSnPassword('');
      notify('success', formatSyncSuccessMsg(parsed.data));
      await onRefresh();
    } catch {
      notify('error', 'Server bilan bog‘lanishda xatolik yuz berdi');
    } finally {
      setSyncingAdmin(false);
    }
  };

  const handleSaveAndSyncFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncingAdmin(true);
    try {
      const saveResp = await apiFetch('/api/crm/channels/connect', {
        method: 'POST',
        body: JSON.stringify({
          websiteFeedUrl: feedUrl.trim(),
          websiteFeedToken: feedToken.trim() || undefined,
          websiteSecondaryFeedUrl: secondaryFeedUrl.trim(),
          websiteSecondaryFeedToken: secondaryFeedToken.trim() || undefined,
        }),
      });
      const saveParsed = await readApiJson(saveResp);
      if (!saveParsed.ok) {
        notify('error', saveParsed.error || 'Admin API manzili saqlanmadi');
        return;
      }
      if (!feedUrl.trim() && !secondaryFeedUrl.trim()) {
        notify('success', 'Admin API sinxronizatsiya manzillari tozalandi');
        await onRefresh();
        return;
      }
      const syncResp = await apiFetch('/api/crm/website-orders/sync-admin', {
        method: 'POST',
        body: JSON.stringify({
          targetPanel: 'all',
        }),
      });
      const syncParsed = await readApiJson<{
        importedCount?: number;
        importedOrdersCount?: number;
        updatedDebtsCount?: number;
        importedExpensesCount?: number;
        importedTicketsCount?: number;
        remindersCreated?: number;
      }>(syncResp);
      if (!syncParsed.ok) {
        notify('error', syncParsed.error || 'Admin paneldan sinxronlab bo‘lmadi');
        return;
      }
      notify('success', formatSyncSuccessMsg(syncParsed.data));
      setFeedToken('');
      setSecondaryFeedToken('');
      await onRefresh();
    } catch {
      notify('error', 'Server bilan bog‘lanishda xatolik yuz berdi');
    } finally {
      setSyncingAdmin(false);
    }
  };

  const handleQuickPullAdmin = async () => {
    const hasPrimary = Boolean(integrations.website?.feedUrl || feedUrl.trim());
    const hasSecondary = Boolean(integrations.website?.secondaryFeedUrl || secondaryFeedUrl.trim());
    if (!hasShipnativeSaved && !hasPrimary && !hasSecondary) {
      setShowBridge(true);
      notify('error', 'Ikkala ShipNative portalidan jonli yuklash uchun «Avto-ulash» bo‘limida portal login va parolini kiriting');
      return;
    }
    setSyncingAdmin(true);
    try {
      const syncResp = await apiFetch('/api/crm/website-orders/sync-admin', {
        method: 'POST',
        body: JSON.stringify({ targetPanel: 'all' }),
      });
      const syncParsed = await readApiJson<{
        needsCredentials?: boolean;
        importedCount?: number;
        importedOrdersCount?: number;
        updatedDebtsCount?: number;
        importedExpensesCount?: number;
        importedTicketsCount?: number;
        remindersCreated?: number;
      }>(syncResp);
      if (!syncParsed.ok) {
        if (syncParsed.data?.needsCredentials) setShowBridge(true);
        notify('error', syncParsed.error || 'Sinxronlashda xatolik');
        return;
      }
      notify('success', formatSyncSuccessMsg(syncParsed.data));
      await onRefresh();
    } catch {
      notify('error', 'Server bilan bog‘lanishda xatolik yuz berdi');
    } finally {
      setSyncingAdmin(false);
    }
  };

  const handleImportAdminJson = async () => {
    if (!rawJsonImport.trim()) return;
    setSyncingAdmin(true);
    try {
      const resp = await apiFetch('/api/crm/website-orders/sync-admin', {
        method: 'POST',
        body: JSON.stringify({ rawJson: rawJsonImport, targetPanel: rawJsonTarget }),
      });
      const parsed = await readApiJson<{ importedCount?: number; skippedCount?: number }>(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'JSON yuklashda xatolik');
        return;
      }
      notify(
        'success',
        `${parsed.data.importedCount || 0} ta ariza/qarz/kelish yuklandi`,
      );
      setRawJsonImport('');
      await onRefresh();
    } finally {
      setSyncingAdmin(false);
    }
  };

  const embedSnippet = `<script>
// Feya va Kosmetika ShipNative portallaridan ariza, qarz, xabar va kelish sanasini CRMga yuborish
fetch("${webhookUrl}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    type: "sale", // ariza bo'lsa "inquiry", sotuv/qarz bo'lsa "sale"
    customerName: "Mijoz ismi",
    phone: "+998901234567",
    telegramUsername: "@mijoz_tg",
    productOrService: "Mahsulot yoki muolaja nomi",
    amount: 700000,
    paidAmount: 200000, // qolgan 500 000 so'm avtomatik Saytdagi qarzlar + 3 kunlik TG eslatmaga tushadi
    dueDate: "2026-12-20",
    visitDate: "2026-12-16", // mijoz kelish sanasi (3 kun oldin Telegram eslatma boradi)
    message: "Mijoz xabari yoki izohi",
    sourceUrl: "${secondaryAdminUrl}"
  })
});
</script>`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <Globe className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Web-sayt Arizalari, Qarzlar va Kelish Sxemasi
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Portallar: <span className="font-mono">admin-feya-beautiy-derma-uz.shipnative.uz</span> va{' '}
            <span className="font-mono">admin-kosmetika-va-kosmetologiya-say.shipnative.uz</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={adminUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            Feya Admin
          </a>
          <a
            href={secondaryAdminUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            Kosmetika Admin
          </a>
          <button
            type="button"
            disabled={syncingAdmin}
            onClick={handleQuickPullAdmin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400 ${syncingAdmin ? 'animate-spin' : ''}`} />
            Sinxronlash
          </button>
          <button
            type="button"
            onClick={() => setShowBridge((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 whitespace-nowrap transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#C94A7C] dark:text-pink-400" />
            Avto-ulash
          </button>
          <button
            type="button"
            onClick={() => {
              setFormType('sale');
              setFormSourceUrl(adminUrl);
              setShowModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Saytdan qo‘shish
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Web-sayt arizalari</div>
          <div className="mt-1.5 text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {inquiriesCount}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Yangi ko‘rib chiqilmagan: {newInquiriesCount} ta
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Web-sayt sotuvlari</div>
          <div className="mt-1.5 text-2xl font-display font-bold font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {salesList.length}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Do‘kon va moliya hisobotiga avtomatik qo‘shiladi
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Web-sayt umumiy tushumi</div>
          <div className="mt-1.5 text-2xl font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(salesTotal, currency)}
          </div>
          <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            Chiqim: {syncedExpensesCount} ta · Avia: {syncedTicketsCount} ta
          </div>
        </div>

        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 shadow-xs">
          <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">Saytdagi qarzlar (Nasiya)</div>
          <div className="mt-1.5 text-2xl font-display font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(totalWebsiteDebt, currency)}
          </div>
          <div className="mt-1 text-xs text-[#7D5A68] dark:text-pink-200/75">
            Qarzdor buyurtmalar: {debtOrders.length} ta (3 kun oldin eslatma)
          </div>
        </div>
      </div>

      {/* Collapsible Easy Bridge */}
      {showBridge && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-5 shadow-xs">
          {/* ShipNative 2-Portal Direct Login & Live Sync */}
          <form
            onSubmit={handleSyncShipNative}
            className="rounded-xl bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#C94A7C]" />
                  2 ta ShipNative portalni jonli ulash (Qarz, Ariza, Kirim-Chiqim va Chiptalar)
                </h2>
                <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                  Ikkala admin paneldagi real qarzlar, arizalar, kelish sanalari, kirim-chiqimlar va chiptalarni CRMga avtomatik tortadi.
                </p>
              </div>
              {hasShipnativeSaved && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Ulangan ({integrations.website?.shipnativeLogin || 'admin'})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Portal logini
                </label>
                <input
                  type="text"
                  required
                  value={snLogin}
                  onChange={(e) => setSnLogin(e.target.value)}
                  placeholder="admin"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Portal paroli
                </label>
                <input
                  type="password"
                  required={!hasShipnativeSaved}
                  value={snPassword}
                  onChange={(e) => setSnPassword(e.target.value)}
                  placeholder={hasShipnativeSaved ? 'Saqlangan (yangilash...)' : 'Portal paroli'}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Portallar
                </label>
                <select
                  aria-label="Sinxronlanadigan portallar"
                  value={snTarget}
                  onChange={(e) => setSnTarget(e.target.value as 'all' | 'primary' | 'secondary')}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
                >
                  <option value="all">Ikkala portal (Feya + Kosmetika)</option>
                  <option value="primary">Faqat Feya Derma Admin</option>
                  <option value="secondary">Faqat Kosmetika Admin</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={syncingAdmin}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingAdmin ? 'animate-spin' : ''}`} />
                  Jonli ulash va sinxronlash
                </button>
              </div>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50">
                Web-saytdan avtomatik qabul qilish havolasi (tayyor API)
              </h2>
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                Barcha API kalitlari CRM tomonidan avtomatik yaratilgan. Ushbu havolani saytingiz admin paneliga (Webhook bo‘limiga) qo‘ying.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(webhookUrl, 'Webhook havolasi')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3 py-1.5 text-xs font-medium text-white transition"
            >
              <Copy className="w-3.5 h-3.5" />
              Havolani nusxalash
            </button>
          </div>
          <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50 break-all">
            {webhookUrl}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5C3A47] dark:text-pink-100">
              Sayt formasi uchun tayyor JavaScript kod:
            </span>
            <button
              type="button"
              onClick={() => handleCopy(embedSnippet, 'Sayt kodi')}
              className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
            >
              Kodni nusxalash
            </button>
          </div>
          <pre className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200 dark:border-pink-900/60 p-3 text-[11px] font-mono text-[#5C3A47] dark:text-pink-100 overflow-x-auto">
            {embedSnippet}
          </pre>

          <form
            onSubmit={handleSaveAndSyncFeed}
            className="pt-3 border-t border-pink-100 dark:border-pink-900/50 space-y-3"
          >
            <div className="text-xs font-semibold text-[#2B1622] dark:text-rose-50">
              1-Portal ({adminUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}) qo‘shimcha Feed API
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                placeholder="https://admin-feya-beautiy-derma-uz.shipnative.uz/api/orders"
                className="md:col-span-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
              />
              <input
                type="password"
                value={feedToken}
                onChange={(e) => setFeedToken(e.target.value)}
                placeholder={integrations.website?.hasFeedToken ? '1-Token saqlangan (yangilash...)' : '1-Portal API token (ixtiyoriy)'}
                className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>

            <div className="text-xs font-semibold text-[#2B1622] dark:text-rose-50 pt-1">
              2-Portal ({secondaryAdminUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}) qarz, xabar va kelish sanalari API
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                value={secondaryFeedUrl}
                onChange={(e) => setSecondaryFeedUrl(e.target.value)}
                placeholder="https://admin-kosmetika-va-kosmetologiya-say.shipnative.uz/api/orders"
                className="md:col-span-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
              />
              <input
                type="password"
                value={secondaryFeedToken}
                onChange={(e) => setSecondaryFeedToken(e.target.value)}
                placeholder={integrations.website?.hasSecondaryFeedToken ? '2-Token saqlangan (yangilash...)' : '2-Portal API token (ixtiyoriy)'}
                className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-xs font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">
                Ikkala saytdan kelgan arizalar Voronka va Murojaatlarga, qarz va kelish sanalari esa «Bugungi mijozlar va qarzlar» + 3 kunlik Telegram eslatmaga tushadi.
              </span>
              <button
                type="submit"
                disabled={syncingAdmin}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingAdmin ? 'animate-spin' : ''}`} />
                Saqlash va sinxronlash
              </button>
            </div>
          </form>

          <div className="pt-3 border-t border-pink-100 dark:border-pink-900/50 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#2B1622] dark:text-rose-50">
                Admin paneldan JSON eksportni tezkor yuklash (ariza, xabar, kelish sanasi va qarzlar)
              </label>
              <select
                aria-label="Qaysi admin portaldan yuklash"
                value={rawJsonTarget}
                onChange={(e) => setRawJsonTarget(e.target.value as 'primary' | 'secondary')}
                className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-2.5 py-1 text-[11px] text-[#2B1622] dark:text-rose-50"
              >
                <option value="secondary">Kosmetika Admin (admin-kosmetika-va-kosmetologiya-say)</option>
                <option value="primary">Feya Admin (admin-feya-beautiy-derma-uz)</option>
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                rows={2}
                value={rawJsonImport}
                onChange={(e) => setRawJsonImport(e.target.value)}
                placeholder='[{"customerName":"Zulfiya","phone":"+998931112233","telegramUsername":"@zulfiya_derma","type":"sale","amount":800000,"paidAmount":300000,"dueDate":"2026-12-15","visitDate":"2026-12-16","message":"Soch va teri ko‘rigi","productOrService":"Kosmetologiya"}]'
                className="flex-1 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-2.5 text-[11px] font-mono text-[#2B1622] dark:text-rose-50"
              />
              <button
                type="button"
                disabled={syncingAdmin || !rawJsonImport.trim()}
                onClick={handleImportAdminJson}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 self-start sm:self-end"
              >
                JSON yuklash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-pink-950/50 border border-pink-200 dark:border-pink-900/60">
          {(
            [
              ['all', `Barchasi (${orders.length})`],
              ['inquiry', `Arizalar (${inquiriesCount})`],
              ['sale', `Sotuvlar (${salesList.length})`],
              ['debt', `Saytdagi qarzlar (${debtOrders.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterType(k)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition ${
                filterType === k
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#5C3A47] dark:text-pink-100/80 hover:text-[#2B1622] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#7D5A68] absolute left-3 top-2.5" />
          <input
            type="text"
            aria-label="Web-sayt buyurtmalarini qidirish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Mijoz, telefon yoki mahsulot..."
            className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] pl-8 pr-3 py-1.5 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-pink-200/80 dark:border-pink-900/50 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
              <tr>
                <th className="py-3 px-4 font-medium">Mijoz</th>
                <th className="py-3 px-4 font-medium">Turi</th>
                <th className="py-3 px-4 font-medium">Mahsulot / Ariza mazmuni</th>
                <th className="py-3 px-4 font-medium">Summa</th>
                <th className="py-3 px-4 font-medium">Holat</th>
                <th className="py-3 px-4 font-medium text-right">Boshqaruv</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-[#7D5A68] dark:text-pink-200/75">
                    Hozircha saytdan kelgan ariza yoki sotuv yo‘q. Yuqoridagi «Saytdan qo‘shish» yoki «Avto-ulash» tugmasi orqali ShipNative portallarini ulang.
                  </td>
                </tr>
              ) : (
                filtered.map((ord) => {
                  const debt = getOrderDebt(ord);
                  const paid = Math.max(0, ord.amount - debt);
                  return (
                  <tr key={ord.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#2B1622] dark:text-rose-50">
                        {ord.customerName}
                      </div>
                      <div className="text-xs font-mono text-[#7D5A68] dark:text-pink-200/75">
                        {ord.phone}
                        {ord.telegramUsername && (
                          <span className="ml-1.5 text-[#9D174D] dark:text-pink-300 font-semibold">
                            · {ord.telegramUsername}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/60">
                        {ord.createdAt.replace('T', ' ').slice(0, 16)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-medium ${
                          ord.type === 'sale'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-[#9D174D] dark:text-pink-300'
                        }`}
                      >
                        {ord.type === 'sale' ? 'Onlayn sotuv' : 'Sayt arizasi'}
                      </span>
                      <div className="text-[10px] font-mono text-[#7D5A68] dark:text-pink-200/70 mt-0.5">
                        {ord.sourceUrl?.includes('kosmetika')
                          ? 'Kosmetika Admin'
                          : 'Feya Derma Admin'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5C3A47] dark:text-pink-100 max-w-xs">
                      <div className="font-medium">{ord.productOrService}</div>
                      {ord.visitDate && (
                        <div className="text-[11px] font-mono font-semibold text-[#9D174D] dark:text-pink-300 mt-0.5">
                          Kelish sanasi: {ord.visitDate}
                        </div>
                      )}
                      {ord.notes && (
                        <div className="text-[#7D5A68] dark:text-pink-200/75 truncate">
                          {ord.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">
                      <div className="font-semibold text-[#2B1622] dark:text-rose-50">
                        {ord.amount > 0 ? formatMoney(ord.amount, currency) : '—'}
                      </div>
                      {debt > 0 && (
                        <div className="text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                          Qarz: {formatMoney(debt, currency)} · To‘landi: {formatMoney(paid, currency)}
                          {ord.dueDate ? ` · Muddat: ${ord.dueDate}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Holat ${ord.customerName}`}
                        value={ord.status}
                        onChange={(e) =>
                          handleStatusChange(ord, e.target.value as WebsiteOrderStatus)
                        }
                        className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2.5 py-1 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                      >
                        {Object.entries(STATUS_LABELS).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {ord.visitDate && (
                        <button
                          type="button"
                          disabled={sendingTgId === `visit_${ord.id}`}
                          onClick={() => handleSendVisitTelegram(ord)}
                          className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-pink-950/40 px-2.5 py-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] disabled:opacity-60"
                        >
                          <Send className="w-3 h-3" />
                          TG Kelish
                        </button>
                      )}
                      {debt > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPayingOrder(ord);
                              setPayAmount(String(debt));
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white"
                          >
                            <CreditCard className="w-3 h-3" />
                            To‘lov
                          </button>
                          <button
                            type="button"
                            disabled={sendingTgId === ord.id}
                            onClick={() => handleSendDebtTelegram(ord)}
                            className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2.5 py-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] disabled:opacity-60"
                          >
                            <Send className="w-3 h-3" />
                            TG Qarz
                          </button>
                        </>
                      )}
                      {onStartCall && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartCall({
                              customerId: ord.customerId,
                              customerName: ord.customerName,
                              customerPhone: ord.phone,
                              module: 'store',
                              direction: 'outbound',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2.5 py-1 text-[11px] font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40"
                        >
                          <PhoneCall className="w-3 h-3" />
                          Qo‘ng‘iroq
                        </button>
                      )}
                      {ord.type === 'inquiry' && (
                        <button
                          type="button"
                          onClick={() => handleConvertToSale(ord)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          <ShoppingBag className="w-3 h-3" />
                          Sotuvga o‘tkazish
                        </button>
                      )}
                      {ord.type === 'sale' && debt === 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          To‘langan
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`O‘chirish ${ord.customerName}`}
                        onClick={() => handleDelete(ord.id)}
                        className="p-1 text-[#7D5A68] hover:text-red-600 align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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

      {/* Add Website Order/Inquiry Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateOrder}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Web-sayt arizasi yoki sotuvini qo‘shish
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormType('inquiry')}
                className={`py-2 text-xs font-medium rounded-lg border transition ${
                  formType === 'inquiry'
                    ? 'bg-[#C94A7C] text-white border-[#C94A7C]'
                    : 'border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30'
                }`}
              >
                Sayt arizasi
              </button>
              <button
                type="button"
                onClick={() => setFormType('sale')}
                className={`py-2 text-xs font-medium rounded-lg border transition ${
                  formType === 'sale'
                    ? 'bg-[#C94A7C] text-white border-[#C94A7C]'
                    : 'border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30'
                }`}
              >
                Onlayn sotuv
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Mijoz ismi
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Malika..."
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Telefon raqami
                </label>
                <input
                  type="text"
                  required
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="+998901234567"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Telegram username (ixtiyoriy, avto-eslatma uchun)
              </label>
              <input
                type="text"
                value={formTelegram}
                onChange={(e) => setFormTelegram(e.target.value)}
                placeholder="@username"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Mahsulot yoki xizmat nomi
              </label>
              <input
                type="text"
                required
                value={formProduct}
                onChange={(e) => setFormProduct(e.target.value)}
                placeholder="Gialuron zardobi (Hyaluronic Serum 30ml)"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  {formType === 'sale' ? 'Sotuv summasi' : 'Taxminiy summa'}
                </label>
                <input
                  type="number"
                  min={0}
                  required={formType === 'sale'}
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="390000"
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
                />
              </div>
              {formType === 'sale' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                      To‘langan summa (bo‘sh = to‘liq)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formPaidAmount}
                      onChange={(e) => setFormPaidAmount(e.target.value)}
                      placeholder={formAmount || 'To‘liq'}
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                      Nasiya muddati
                    </label>
                    <input
                      type="date"
                      value={formDueDate}
                      onChange={(e) => setFormDueDate(e.target.value)}
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Qaysi portal / manba
                </label>
                <select
                  value={formSourceUrl || adminUrl}
                  onChange={(e) => setFormSourceUrl(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50"
                >
                  <option value={adminUrl}>Feya Derma Admin (admin-feya-beautiy-derma-uz)</option>
                  <option value={secondaryAdminUrl}>Kosmetika Admin (admin-kosmetika-va-kosmetologiya-say)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Mijoz kelish sanasi (3 kun oldin TG eslatma)
                </label>
                <input
                  type="date"
                  value={formVisitDate}
                  onChange={(e) => setFormVisitDate(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Xabar yoki izoh (ixtiyoriy)
              </label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Mijoz xabari, yetkazib berish manzili yoki qo‘shimcha izoh..."
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]/40"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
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

      {/* Website Order Debt Payment Modal */}
      {payingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
          <form
            onSubmit={handlePayOrderDebt}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
              Sayt qarzi uchun to‘lov qabul qilish
            </h2>
            <div className="text-xs text-[#5C3A47] dark:text-pink-100/80">
              {payingOrder.customerName} · {payingOrder.productOrService}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Summa
              </label>
              <input
                type="number"
                required
                min={1}
                max={getOrderDebt(payingOrder)}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                To‘lov usuli
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'cash' | 'card' | 'transfer')}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              >
                <option value="card">Plastik karta</option>
                <option value="cash">Naqd pul</option>
                <option value="transfer">Bank o‘tkazmasi</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingOrder(null)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100"
              >
                Bekor qilish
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
    </div>
  );
};

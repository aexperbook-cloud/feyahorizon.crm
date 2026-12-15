import React, { useMemo, useState } from 'react';
import { AlertTriangle, Package, Plus, ShoppingBag, Trash2, Upload } from 'lucide-react';
import { computeSaleTotals, formatMoney, readApiJson } from '../lib/crmRules.ts';
import type { CrmDatabaseState, Product } from '../types/crm.ts';

interface CosmeticsStoreViewProps {
  data: CrmDatabaseState;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}

export const CosmeticsStoreView: React.FC<CosmeticsStoreViewProps> = ({
  data,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'pos' | 'products' | 'categories' | 'stats'>('pos');
  const [catFilter, setCatFilter] = useState<string>('all');

  const [saleCustomerId, setSaleCustomerId] = useState(data.customers[0]?.id || '');
  const [saleMethod, setSaleMethod] = useState<'cash' | 'card' | 'transfer'>('card');
  const [extraDiscount, setExtraDiscount] = useState('0');
  const [redeemBonusChecked, setRedeemBonusChecked] = useState(false);
  const [isNasiya, setIsNasiya] = useState(false);
  const [paidNowInput, setPaidNowInput] = useState('');
  const [nasiyaDueDate, setNasiyaDueDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [saleNotes, setSaleNotes] = useState('');
  const [cart, setCart] = useState<{ productId: string; qty: number }[]>([]);

  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [pName, setPName] = useState('');
  const [pCat, setPCat] = useState(data.categories[0]?.id || '');
  const [pBrand, setPBrand] = useState('Feya Beauty Atelier');
  const [pSku, setPSku] = useState('');
  const [pBuy, setPBuy] = useState('');
  const [pSale, setPSale] = useState('');
  const [pDisc, setPDisc] = useState('0');
  const [pStock, setPStock] = useState('10');
  const [pLow, setPLow] = useState('5');
  const [pImg, setPImg] = useState('');
  const [uploading, setUploading] = useState(false);

  const [stockProd, setStockProd] = useState<Product | null>(null);
  const [stockType, setStockType] = useState<'in' | 'out'>('in');
  const [stockQty, setStockQty] = useState('5');
  const [stockNote, setStockNote] = useState('');

  const [newCatName, setNewCatName] = useState('');

  const currency = data.settings.currency;

  const lowStockProducts = useMemo(
    () => data.products.filter((p) => p.active && p.stockQty <= p.lowStockThreshold),
    [data.products],
  );

  const cartEntries = useMemo(() => {
    return cart
      .map((item) => {
        const product = data.products.find((p) => p.id === item.productId);
        return product ? { product, qty: item.qty } : null;
      })
      .filter((x): x is { product: Product; qty: number } => Boolean(x));
  }, [cart, data.products]);

  const saleCalc = useMemo(
    () => computeSaleTotals(cartEntries, Number(extraDiscount) || 0),
    [cartEntries, extraDiscount],
  );

  const selectedBuyer = useMemo(
    () => data.customers.find((c) => c.id === saleCustomerId),
    [data.customers, saleCustomerId],
  );
  const availableBonus = Math.max(0, Math.round(selectedBuyer?.bonusPoints ?? 0));
  const appliedBonus = redeemBonusChecked ? Math.min(availableBonus, saleCalc.totalAmount) : 0;
  const finalPayable = Math.max(0, saleCalc.totalAmount - appliedBonus);
  const effectivePaid = isNasiya
    ? Math.min(finalPayable, Math.max(0, Number(paidNowInput || 0)))
    : finalPayable;
  const remainingNasiya = Math.max(0, finalPayable - effectivePaid);

  const addToCart = (productId: string) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === productId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [...prev, { productId, qty: 1 }];
    });
  };

  const handleCheckout = async () => {
    if (!saleCalc.valid) {
      notify('error', saleCalc.error || 'Savatni tekshiring');
      return;
    }
    const resp = await apiFetch('/api/crm/store/sales', {
      method: 'POST',
      body: JSON.stringify({
        customerId: saleCustomerId,
        paymentMethod: saleMethod,
        extraDiscount: Number(extraDiscount) || 0,
        redeemBonus: appliedBonus,
        paidAmount: isNasiya ? effectivePaid : finalPayable,
        dueDate: isNasiya && remainingNasiya > 0 ? nasiyaDueDate : undefined,
        notes: saleNotes.trim() || undefined,
        items: cart,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Sotuv yakunlanmadi');
      return;
    }
    notify(
      'success',
      remainingNasiya > 0
        ? `Nasiya sotuv saqlandi: to‘landi ${formatMoney(effectivePaid, currency)}, qoldiq ${formatMoney(remainingNasiya, currency)}`
        : `Sotuv yakunlandi: ${formatMoney(finalPayable, currency)}`,
    );
    setCart([]);
    setExtraDiscount('0');
    setRedeemBonusChecked(false);
    setIsNasiya(false);
    setPaidNowInput('');
    setSaleNotes('');
    await onRefresh();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const resp = await apiFetch('/api/crm/upload', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, dataUrl: String(reader.result || '') }),
        });
        const parsed = await readApiJson<{ url?: string }>(resp);
        if (!parsed.ok || !parsed.data.url) {
          notify('error', parsed.error || 'Rasm yuklanmadi');
        } else {
          setPImg(parsed.data.url);
          notify('success', 'Mahsulot rasmi yuklandi');
        }
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const openProdModal = (prod?: Product) => {
    if (prod) {
      setEditingProd(prod);
      setPName(prod.name);
      setPCat(prod.categoryId);
      setPBrand(prod.brand);
      setPSku(prod.sku);
      setPBuy(String(prod.purchasePrice));
      setPSale(String(prod.salePrice));
      setPDisc(String(prod.discountPercent));
      setPStock(String(prod.stockQty));
      setPLow(String(prod.lowStockThreshold));
      setPImg(prod.imageUrl || '');
    } else {
      setEditingProd(null);
      setPName('');
      setPCat(data.categories[0]?.id || '');
      setPBrand('Feya Beauty Atelier');
      setPSku(`CRM-${Math.floor(100 + Math.random() * 900)}`);
      setPBuy('');
      setPSale('');
      setPDisc('0');
      setPStock('10');
      setPLow('5');
      setPImg('');
    }
    setShowProdModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingProd
      ? `/api/crm/store/products/${editingProd.id}`
      : '/api/crm/store/products';
    const method = editingProd ? 'PATCH' : 'POST';
    const resp = await apiFetch(url, {
      method,
      body: JSON.stringify({
        name: pName,
        categoryId: pCat,
        brand: pBrand,
        sku: pSku,
        purchasePrice: Number(pBuy) || 0,
        salePrice: Number(pSale) || 0,
        discountPercent: Number(pDisc) || 0,
        stockQty: Number(pStock) || 0,
        lowStockThreshold: Number(pLow) || 5,
        imageUrl: pImg || undefined,
        active: true,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Mahsulot saqlanmadi');
      return;
    }
    notify('success', editingProd ? 'Mahsulot yangilandi' : 'Mahsulot qo‘shildi');
    setShowProdModal(false);
    await onRefresh();
  };

  const handleStockAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockProd) return;
    const resp = await apiFetch('/api/crm/store/stock', {
      method: 'POST',
      body: JSON.stringify({
        productId: stockProd.id,
        type: stockType,
        quantity: Number(stockQty) || 0,
        note: stockNote,
      }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Ombor yangilanmadi');
      return;
    }
    notify('success', 'Ombor qoldig‘i yangilandi');
    setStockProd(null);
    setStockNote('');
    await onRefresh();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const resp = await apiFetch('/api/crm/store/categories', {
      method: 'POST',
      body: JSON.stringify({ name: newCatName }),
    });
    const parsed = await readApiJson(resp);
    if (!parsed.ok) {
      notify('error', parsed.error || 'Kategoriya qo‘shilmadi');
      return;
    }
    notify('success', 'Kategoriya qo‘shildi');
    setNewCatName('');
    await onRefresh();
  };

  const handleDeleteCategory = async (id: string) => {
    const resp = await apiFetch(`/api/crm/store/categories/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      notify('success', 'Kategoriya o‘chirildi');
      await onRefresh();
    }
  };

  const topProducts = useMemo(() => {
    const map: Record<string, { name: string; qty: number; rev: number }> = {};
    for (const s of data.sales) {
      for (const item of s.items) {
        map[item.productId] = map[item.productId] || {
          name: item.productName,
          qty: 0,
          rev: 0,
        };
        map[item.productId].qty += item.qty;
        map[item.productId].rev += item.lineTotal;
      }
    }
    return Object.values(map).sort((a, b) => b.rev - a.rev);
  }, [data.sales]);

  const filteredProducts = data.products.filter(
    (p) => catFilter === 'all' || p.categoryId === catFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50 inline-flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-[#C94A7C] dark:text-pink-400" />
            Kosmetika Do‘koni (POS) va Ombor
          </h1>
          <p className="mt-1 text-sm text-[#7D5A68] dark:text-pink-200/75">
            Kassa savdosi, nasiya / bo‘lib to‘lash, keshbek yechish va tugayotgan mahsulotlar nazorati
          </p>
        </div>

        <button
          type="button"
          onClick={() => openProdModal()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-4 py-2 text-sm font-medium text-white transition whitespace-nowrap self-start shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Yangi mahsulot
        </button>
      </div>

      {lowStockProducts.length > 0 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-amber-900 dark:text-amber-200">
                Omborda tugayotgan mahsulotlar ({lowStockProducts.length} ta):
              </span>{' '}
              <span className="text-amber-800 dark:text-amber-300">
                {lowStockProducts.map((p) => `${p.name} (${p.stockQty} dona)`).join(' · ')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('products')}
            className="text-amber-900 dark:text-amber-200 font-semibold hover:underline whitespace-nowrap self-start sm:self-center"
          >
            Omborni ko‘rish
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex max-w-full items-center gap-1 p-1 rounded-lg bg-[#FCE7F3] dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60">
          {(
            [
              ['pos', 'Savdo / Kassa'],
              ['products', 'Mahsulotlar va ombor'],
              ['categories', 'Kategoriyalar'],
              ['stats', 'Do‘kon statistikasi'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                subTab === id
                  ? 'bg-[#C94A7C] text-white shadow-xs'
                  : 'text-[#7D5A68] dark:text-pink-200/75 hover:text-[#2B1622]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(subTab === 'pos' || subTab === 'products') && (
          <select
            aria-label="Kategoriya filtri"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs text-[#2B1622] dark:text-rose-50"
          >
            <option value="all">Barcha kategoriyalar</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* POS View */}
      {subTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProducts
              .filter((p) => p.active)
              .map((p) => (
                <div
                  key={p.id}
                  className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] bg-[#FFF5F8] dark:bg-[#12090E] relative overflow-hidden">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-pink-300 dark:text-pink-900">
                          <Package className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    <div className="p-4">
                      <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                        {p.brand} · {p.sku}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#2B1622] dark:text-rose-50 line-clamp-2">
                        {p.name}
                      </h3>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-[#2B1622] dark:text-rose-50">
                          {formatMoney(p.salePrice, currency)}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            p.stockQty <= p.lowStockThreshold
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-[#7D5A68] dark:text-pink-200/75'
                          }`}
                        >
                          Qoldiq: {p.stockQty}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="px-4 pb-4">
                    <button
                      type="button"
                      disabled={p.stockQty <= 0}
                      onClick={() => addToCart(p.id)}
                      className="w-full rounded-lg bg-[#C94A7C] hover:bg-[#B03968] py-2 text-xs font-medium text-white transition disabled:opacity-40"
                    >
                      {p.stockQty > 0 ? 'Savatga qo‘shish' : 'Omborda tugagan'}
                    </button>
                  </div>
                </div>
              ))}
          </div>

          <div className="lg:col-span-4 bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
              Kassa cheki
            </h2>

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Xaridor
              </label>
              <select
                value={saleCustomerId}
                onChange={(e) => {
                  setSaleCustomerId(e.target.value);
                  setRedeemBonusChecked(false);
                }}
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              >
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
              {availableBonus > 0 && (
                <label className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FCE7F3] dark:bg-pink-950/40 px-3 py-2 text-xs cursor-pointer">
                  <span className="text-[#9D174D] dark:text-pink-200 font-medium">
                    Keshbek ishlatish ({formatMoney(availableBonus, currency)})
                  </span>
                  <input
                    type="checkbox"
                    checked={redeemBonusChecked}
                    onChange={(e) => setRedeemBonusChecked(e.target.checked)}
                    className="accent-[#C94A7C]"
                  />
                </label>
              )}
            </div>

            {cartEntries.length === 0 ? (
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 py-6 text-center border border-dashed border-pink-200 dark:border-pink-900/60 rounded-lg">
                Savat bo‘sh. Chapdan mahsulot tanlang.
              </p>
            ) : (
              <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-xs">
                {cartEntries.map(({ product, qty }) => (
                  <div key={product.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[#2B1622] dark:text-rose-50 truncate">
                        {product.name}
                      </div>
                      <div className="text-[#7D5A68] dark:text-pink-200/75 font-mono">
                        {formatMoney(product.salePrice, currency)} × {qty}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((i) =>
                                i.productId === product.id ? { ...i, qty: i.qty - 1 } : i,
                              )
                              .filter((i) => i.qty > 0),
                          )
                        }
                        className="w-6 h-6 rounded border border-pink-200 dark:border-pink-900/60 text-xs text-[#5C3A47] dark:text-pink-100"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-mono tabular-nums text-[#2B1622] dark:text-rose-50">{qty}</span>
                      <button
                        type="button"
                        onClick={() => addToCart(product.id)}
                        className="w-6 h-6 rounded border border-pink-200 dark:border-pink-900/60 text-xs text-[#5C3A47] dark:text-pink-100"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  Qo‘shimcha chegirma
                </label>
                <input
                  type="number"
                  min={0}
                  value={extraDiscount}
                  onChange={(e) => setExtraDiscount(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-1.5 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                  To‘lov usuli
                </label>
                <select
                  value={saleMethod}
                  onChange={(e) => setSaleMethod(e.target.value as 'cash' | 'card' | 'transfer')}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-1.5 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="card">Plastik karta</option>
                  <option value="cash">Naqd pul</option>
                  <option value="transfer">Bank o‘tkazmasi</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] p-3 space-y-2.5">
              <label className="flex items-center justify-between text-xs font-medium text-[#2B1622] dark:text-rose-50 cursor-pointer">
                <span>Nasiya / Bo‘lib to‘lash</span>
                <input
                  type="checkbox"
                  checked={isNasiya}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsNasiya(checked);
                    if (checked) {
                      setPaidNowInput(String(Math.round(finalPayable * 0.5)));
                    }
                  }}
                  className="accent-[#C94A7C]"
                />
              </label>

              {isNasiya && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                      Boshlang‘ich to‘lov
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={finalPayable}
                      value={paidNowInput}
                      onChange={(e) => setPaidNowInput(e.target.value)}
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#7D5A68] dark:text-pink-200/75 mb-1">
                      To‘lov muddati
                    </label>
                    <input
                      type="date"
                      value={nasiyaDueDate}
                      onChange={(e) => setNasiyaDueDate(e.target.value)}
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1.5 text-xs font-mono text-[#2B1622] dark:text-rose-50"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="text"
                      value={saleNotes}
                      onChange={(e) => setSaleNotes(e.target.value)}
                      placeholder="Nasiya izohi (ixtiyoriy)"
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-1.5 text-xs text-[#2B1622] dark:text-rose-50"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-pink-200 dark:border-pink-900/60 space-y-1 text-xs">
              <div className="flex justify-between text-[#7D5A68] dark:text-pink-200/75">
                <span>Oraliq summa</span>
                <span className="font-mono tabular-nums">{formatMoney(saleCalc.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-[#7D5A68] dark:text-pink-200/75">
                <span>Chegirma</span>
                <span className="font-mono tabular-nums">-{formatMoney(saleCalc.discountAmount, currency)}</span>
              </div>
              {appliedBonus > 0 && (
                <div className="flex justify-between text-[#9D174D] dark:text-pink-300">
                  <span>Bonus yechildi</span>
                  <span className="font-mono tabular-nums">-{formatMoney(appliedBonus, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-[#2B1622] dark:text-rose-50 pt-1">
                <span>Yakuniy summa</span>
                <span className="font-mono tabular-nums">{formatMoney(finalPayable, currency)}</span>
              </div>
              {isNasiya && remainingNasiya > 0 && (
                <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                  <span>Nasiya qarz qoldig‘i</span>
                  <span className="font-mono tabular-nums">{formatMoney(remainingNasiya, currency)}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={cartEntries.length === 0}
              onClick={handleCheckout}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 py-2.5 text-sm font-semibold text-white transition disabled:opacity-40"
            >
              Sotuvni yakunlash
            </button>
          </div>
        </div>
      )}

      {/* Products & Warehouse Table */}
      {subTab === 'products' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-pink-200 dark:border-pink-900/60 text-xs text-[#7D5A68] dark:text-pink-200/75 bg-[#FFF5F8] dark:bg-[#12090E]">
                <tr>
                  <th className="py-3 px-4 font-medium">Mahsulot</th>
                  <th className="py-3 px-4 font-medium">Kod / Brend</th>
                  <th className="py-3 px-4 font-medium text-right">Xarid narxi</th>
                  <th className="py-3 px-4 font-medium text-right">Sotuv narxi</th>
                  <th className="py-3 px-4 font-medium text-right">Qoldiq</th>
                  <th className="py-3 px-4 font-medium text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100 dark:divide-pink-900/50">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FFF5F8] dark:hover:bg-pink-950/30">
                    <td className="py-3 px-4 font-medium text-[#2B1622] dark:text-rose-50">
                      {p.name}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#7D5A68] dark:text-pink-200/75 font-mono">
                      {p.sku} · {p.brand}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#7D5A68] dark:text-pink-200/75">
                      {formatMoney(p.purchasePrice, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#2B1622] dark:text-rose-50">
                      {formatMoney(p.salePrice, currency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold ${
                        p.stockQty <= p.lowStockThreshold
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-[#2B1622] dark:text-rose-50'
                      }`}
                    >
                      {p.stockQty} dona
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setStockProd(p)}
                        className="text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:underline"
                      >
                        Kirim/Chiqim
                      </button>
                      <button
                        type="button"
                        onClick={() => openProdModal(p)}
                        className="text-xs font-medium text-[#5C3A47] dark:text-pink-100 hover:underline"
                      >
                        Tahrirlash
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories CRUD */}
      {subTab === 'categories' && (
        <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5 space-y-4">
          <form onSubmit={handleAddCategory} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Yangi kategoriya nomi..."
              className="flex-1 min-w-[220px] rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white"
            >
              Qo‘shish
            </button>
          </form>

          <div className="divide-y divide-pink-100 dark:divide-pink-900/50">
            {data.categories.map((cat) => (
              <div key={cat.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-[#2B1622] dark:text-rose-50">{cat.name}</div>
                  <div className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                    {data.products.filter((p) => p.categoryId === cat.id).length} ta mahsulot
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Kategoriyani o‘chirish ${cat.name}`}
                  onClick={() => handleDeleteCategory(cat.id)}
                  className="text-pink-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Store Statistics */}
      {subTab === 'stats' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 mb-3">
              Eng ko‘p daromad keltirgan mahsulotlar
            </h3>
            {topProducts.length === 0 ? (
              <p className="text-xs text-[#7D5A68] dark:text-pink-200/75">Hali sotuvlar yo‘q</p>
            ) : (
              <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-xs">
                {topProducts.map((tp) => (
                  <div key={tp.name} className="py-2.5 flex items-center justify-between text-[#5C3A47] dark:text-pink-100">
                    <span>{tp.name} ({tp.qty} dona)</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {formatMoney(tp.rev, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#2B1622] dark:text-rose-50 mb-3">
              Ombor kirim-chiqim tarixi
            </h3>
            <div className="divide-y divide-pink-100 dark:divide-pink-900/50 text-xs max-h-64 overflow-y-auto">
              {data.stockMovements.slice(0, 15).map((m) => {
                const prod = data.products.find((p) => p.id === m.productId);
                return (
                  <div key={m.id} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-medium text-[#2B1622] dark:text-rose-50">
                        {prod?.name || m.productId}
                      </div>
                      <div className="text-[#7D5A68] dark:text-pink-200/75">
                        {m.note} · {m.actorName}
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        m.quantity >= 0 ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Product Modal */}
      {showProdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              {editingProd ? 'Mahsulotni tahrirlash' : 'Yangi kosmetika mahsuloti'}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Nomi</label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Kategoriya</label>
                <select
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Brend</label>
                <input
                  type="text"
                  value={pBrand}
                  onChange={(e) => setPBrand(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Mahsulot kodi (SKU)</label>
                <input
                  type="text"
                  required
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Xarid narxi</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={pBuy}
                  onChange={(e) => setPBuy(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Sotuv narxi</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={pSale}
                  onChange={(e) => setPSale(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Chegirma (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={pDisc}
                  onChange={(e) => setPDisc(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>

            {!editingProd && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Boshlang‘ich soni</label>
                  <input
                    type="number"
                    min={0}
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Kam qoldiq chegarasi</label>
                  <input
                    type="number"
                    min={0}
                    value={pLow}
                    onChange={(e) => setPLow(e.target.value)}
                    className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">
                Mahsulot rasmini yuklash (PNG, JPG, WEBP)
              </label>
              <label className="flex items-center gap-2 cursor-pointer rounded-lg border border-dashed border-pink-300 dark:border-pink-800 px-3 py-2.5 text-xs text-[#5C3A47] dark:text-pink-100 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40">
                <Upload className="w-4 h-4 text-[#C94A7C] dark:text-pink-400" />
                <span>{uploading ? 'Yuklanmoqda...' : pImg ? 'Rasm yuklangan (yangilash)' : 'Kompyuter yoki telefondan tanlang'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProdModal(false)}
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

      {/* Stock Adjustment Modal */}
      {stockProd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1622]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleStockAdjust}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold text-[#2B1622] dark:text-rose-50">
              Ombor harakati: {stockProd.name}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Turi</label>
                <select
                  value={stockType}
                  onChange={(e) => setStockType(e.target.value as 'in' | 'out')}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
                >
                  <option value="in">Kirim (+)</option>
                  <option value="out">Chiqim (-)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Miqdor</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C3A47] dark:text-pink-100 mb-1">Izoh</label>
              <input
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="Masalan: Yangi partiya kirimi"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStockProd(null)}
                className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#5C3A47] dark:text-pink-100"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white"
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

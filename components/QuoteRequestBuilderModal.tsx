import React, { useState } from 'react';
import { Lang } from '../types';
import { PRODUCTS_DB } from '../constants';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';

interface QuoteItem {
  id: string;
  isCustom: boolean;
  productId?: string;
  name: string;
  variantOrSpecs: string;
  quantity: number;
  width?: string;
  height?: string;
  notes?: string;
}

interface QuoteRequestBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
}

export const QuoteRequestBuilderModal: React.FC<QuoteRequestBuilderModalProps> = ({
  isOpen,
  onClose,
  lang
}) => {
  const isAr = lang === 'ar';

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [urgency, setUrgency] = useState<'normal' | 'express' | 'urgent'>('normal');

  // Selected Quote Items list
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>([]);

  // Form states for adding items
  const [addType, setAddType] = useState<'store' | 'custom'>('store');
  const [selectedProductId, setSelectedProductId] = useState<string>(PRODUCTS_DB[0]?.id || '');
  const [customName, setCustomName] = useState('');
  const [customSpecs, setCustomSpecs] = useState('');
  const [customQuantity, setCustomQuantity] = useState<number>(1);
  const [customWidth, setCustomWidth] = useState('');
  const [customHeight, setCustomHeight] = useState('');
  const [itemNotes, setItemNotes] = useState('');

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (addType === 'store') {
      const prod = PRODUCTS_DB.find(p => p.id === selectedProductId);
      if (!prod) return;
      const newItem: QuoteItem = {
        id: 'qi-' + Date.now(),
        isCustom: false,
        productId: prod.id,
        name: isAr ? prod.nameAr : prod.nameTr,
        variantOrSpecs: isAr ? prod.descAr : prod.descTr,
        quantity: customQuantity || 1,
        notes: itemNotes
      };
      setQuoteItems(prev => [...prev, newItem]);
    } else {
      if (!customName.trim()) return;
      const newItem: QuoteItem = {
        id: 'qi-' + Date.now(),
        isCustom: true,
        name: customName.trim(),
        variantOrSpecs: customSpecs.trim() || (isAr ? 'طلب مخصص حسب المواصفات' : 'Özel Sipariş Detayı'),
        quantity: customQuantity || 1,
        width: customWidth,
        height: customHeight,
        notes: itemNotes
      };
      setQuoteItems(prev => [...prev, newItem]);
      setCustomName('');
      setCustomSpecs('');
      setCustomWidth('');
      setCustomHeight('');
    }

    setItemNotes('');
  };

  const handleRemoveItem = (id: string) => {
    setQuoteItems(prev => prev.filter(item => item.id !== id));
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setQuoteItems(prev => prev.map(item => {
      if (item.id === id) {
        const nextQ = Math.max(1, item.quantity + delta);
        return { ...item, quantity: nextQ };
      }
      return item;
    }));
  };

  const handleSendQuoteToPlatform = () => {
    if (quoteItems.length === 0) return;

    const urgencyLabels = {
      normal: isAr ? 'عادي (خلال 3-5 أيام)' : 'Normal (3-5 gün)',
      express: isAr ? 'مستعجل (خلال 24-48 ساعة) ⚡' : 'Hızlı (24-48 saat) ⚡',
      urgent: isAr ? 'عاجل جداً (تسليم بنفس اليوم) 🔥' : 'Çok Acil (Aynı Gün) 🔥'
    };

    const quoteReq = {
      id: `quote_${Date.now()}`,
      customerName: customerName.trim() || (isAr ? 'عميل المنصة' : 'Müşteri'),
      customerPhone: customerPhone.trim(),
      urgency: urgencyLabels[urgency],
      items: quoteItems,
      createdAt: new Date().toISOString()
    };

    try {
      const existing = JSON.parse(localStorage.getItem('alaa_quote_requests') || '[]');
      existing.unshift(quoteReq);
      localStorage.setItem('alaa_quote_requests', JSON.stringify(existing));
    } catch (_) {}

    alert(isAr ? 'تم إرسال طلب عرض السعر المخصص بنجاح إلى إدارة المنصة! سيتم مراجعته والتواصل معك قريباً. 🎉' : 'Teklif talebiniz başarıyla platform yönetimine iletildi! 🎉');
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl w-[95vw] md:w-[750px] p-0 overflow-hidden rounded-3xl border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88vh]">
        
        {/* Header Bar */}
        <DialogHeader className="bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 text-white p-5 md:p-6 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 pe-8">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/20 border border-orange-500/40 text-orange-400 flex items-center justify-center text-xl shrink-0">
              <i className="fas fa-calculator"></i>
            </div>
            <div>
              <DialogTitle className="text-base md:text-lg font-black text-white flex items-center gap-2">
                <span>{isAr ? 'منشئ طلب عرض السعر المخصص (الفاتورة الشخصية)' : 'Özel Fiyat Teklifi Oluşturma'}</span>
                <Badge variant="amber">📊</Badge>
              </DialogTitle>
              <p className="text-xs text-slate-300 font-semibold mt-1">
                {isAr 
                  ? 'اختر المنتجات أو أضف منتجاتك المخصصة لتجميعها في قائمة طلب وتلقي أفضل خصم وإعادة إرسالها للشركة' 
                  : 'Sitedeki veya özel ürünlerinizi ekleyin, listeyi WhatsApp ile teklif olarak gönderin.'}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Modal Content Body */}
        <div className="p-5 md:p-6 space-y-6 overflow-y-auto custom-scrollbar flex-1 text-start" dir={isAr ? 'rtl' : 'ltr'}>
          
          {/* Customer Info Inputs */}
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-4">
            <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <i className="fas fa-user-tag text-orange-500"></i>
              <span>{isAr ? '١. بيانات مقدم طلب عرض السعر:' : '1. Teklif İsteyen Bilgileri:'}</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'الاسم الكريم:' : 'Adınız Soyadınız:'}
                </label>
                <Input
                  type="text"
                  placeholder={isAr ? 'مثال: علاء / شركة الفاتح' : 'Örn: Ahmet Yılmaz'}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'رقم التلفون / الواتساب:' : 'Telefon / WhatsApp:'}
                </label>
                <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500 transition-all overflow-hidden h-10" dir="ltr">
                  <span className="px-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-extrabold text-xs border-r border-slate-200 dark:border-slate-700 h-full flex items-center justify-center shrink-0 font-mono select-none">
                    +90
                  </span>
                  <input
                    type="tel"
                    placeholder="5xx xxx xx xx"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full h-full bg-transparent text-xs font-bold text-slate-800 dark:text-white px-3 outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'سرعة التنفيذ المطلوبة:' : 'Teslimat Aciliyeti:'}
                </label>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as any)}
                  className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500 outline-none cursor-pointer"
                >
                  <option value="normal">{isAr ? 'عادي (3-5 أيام)' : 'Normal (3-5 Gün)'}</option>
                  <option value="express">{isAr ? 'مستعجل (24-48 ساعة) ⚡' : 'Hızlı (24-48 Saat) ⚡'}</option>
                  <option value="urgent">{isAr ? 'عاجل جداً (تسليم بنفس اليوم) 🔥' : 'Çok Acil (Aynı Gün) 🔥'}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Add Item Form */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 flex-wrap gap-2">
              <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <i className="fas fa-plus-circle text-orange-500"></i>
                <span>{isAr ? '٢. إضافة منتج جديد لقائمة عرض السعر:' : '2. Teklif Listesine Ürün Ekle:'}</span>
              </h4>

              {/* Mode Toggle Switcher */}
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <Button
                  type="button"
                  variant={addType === 'store' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setAddType('store')}
                  className="text-[11px] h-7 px-3"
                >
                  {isAr ? 'من منتجات المتجر' : 'Mağaza Ürünlerinden'}
                </Button>
                <Button
                  type="button"
                  variant={addType === 'custom' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setAddType('custom')}
                  className="text-[11px] h-7 px-3"
                >
                  {isAr ? 'طلب منتج خاص غير مدرج ✏️' : 'Özel Ürün Talebi ✏️'}
                </Button>
              </div>
            </div>

            <form onSubmit={handleAddItem} className="space-y-3">
              {addType === 'store' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'اختر المنتج المتاح بالمتجر:' : 'Mağazadaki Ürünü Seçin:'}
                    </label>
                    <select
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="w-full h-10 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold focus:ring-2 focus:ring-orange-500 outline-none cursor-pointer"
                    >
                      {PRODUCTS_DB.map(p => (
                        <option key={p.id} value={p.id}>
                          {isAr ? p.nameAr : p.nameTr} — {p.price} TL
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'الكمية المطلوبة:' : 'Miktar:'}
                    </label>
                    <Input
                      type="number"
                      min="1"
                      required
                      value={customQuantity}
                      onChange={(e) => setCustomQuantity(Number(e.target.value))}
                      className="font-black text-orange-600 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'اسم المنتج الخاص / نوع المطبوعة:' : 'Özel Ürün Adı / Hizmet:'}
                      </label>
                      <Input
                        type="text"
                        required
                        placeholder={isAr ? 'مثال: أكياس قماشية بشعار مطرز أو لوحة مضيئة خاصة' : 'Örn: Özel Boyut Işıklı Tabela'}
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'الكمية المطلوب تسعيرها:' : 'İstenen Miktar:'}
                      </label>
                      <Input
                        type="number"
                        min="1"
                        required
                        value={customQuantity}
                        onChange={(e) => setCustomQuantity(Number(e.target.value))}
                        className="font-black text-orange-600 bg-slate-50 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'العرض (سم):' : 'Genişlik (cm):'}
                      </label>
                      <Input
                        type="text"
                        placeholder="e.g. 150"
                        value={customWidth}
                        onChange={(e) => setCustomWidth(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'الارتفاع (سم):' : 'Yükseklik (cm):'}
                      </label>
                      <Input
                        type="text"
                        placeholder="e.g. 80"
                        value={customHeight}
                        onChange={(e) => setCustomHeight(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isAr ? 'المواصفات والألوان:' : 'Özellikler & Renk:'}
                      </label>
                      <Input
                        type="text"
                        placeholder={isAr ? 'نوع الورق، الإضاءة، السُمك...' : 'Örn: 3mm Pleksi, Beyaz LED'}
                        value={customSpecs}
                        onChange={(e) => setCustomSpecs(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <Input
                  type="text"
                  placeholder={isAr ? 'ملاحظة خاصة بهذا العنصر (اختياري)...' : 'Bu ürün için özel not (opsiyonel)...'}
                  value={itemNotes}
                  onChange={(e) => setItemNotes(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-800 flex-1"
                />
                <Button
                  type="submit"
                  variant="dark"
                  size="sm"
                  className="shrink-0 flex items-center gap-1.5"
                >
                  <i className="fas fa-plus"></i>
                  <span>{isAr ? 'إضافة للقائمة' : 'Listeye Ekle'}</span>
                </Button>
              </div>
            </form>
          </div>

          {/* Added Items List (Personal Invoice Layout) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <i className="fas fa-list-check text-emerald-600"></i>
                <span>{isAr ? '٣. قائمة المنتجات المضافة في الفاتورة الشخصية:' : '3. Teklif Listesindeki Ürünler:'}</span>
              </h4>
              <Badge variant="secondary">
                {quoteItems.length} {isAr ? 'صنف' : 'ürün'}
              </Badge>
            </div>

            {quoteItems.length === 0 ? (
              <div className="py-8 text-center text-slate-400">
                <i className="fas fa-box-open text-3xl mb-2 block text-slate-300"></i>
                <p className="text-xs font-bold">{isAr ? 'القائمة فارغة حالياً. أضف منتجاتك أعلاه.' : 'Teklif listeniz henüz boş.'}</p>
              </div>
            ) : (
              <div className="space-y-2">
                {quoteItems.map((item, index) => (
                  <div key={item.id} className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-orange-500 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h5 className="text-xs font-black text-slate-800 truncate">{item.name}</h5>
                          {item.isCustom && (
                            <Badge variant="outline" className="bg-purple-100 text-purple-700 border-purple-200">
                              {isAr ? 'طلب خاص' : 'Özel'}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500 font-semibold truncate mt-0.5">
                          {item.variantOrSpecs} {item.width ? `(${item.width}×${item.height} سم)` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {/* Quantity Controls */}
                      <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleUpdateQuantity(item.id, -1)}
                          className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black p-0"
                        >
                          -
                        </Button>
                        <span className="text-xs font-black font-mono px-1.5">{item.quantity}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleUpdateQuantity(item.id, 1)}
                          className="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black p-0"
                        >
                          +
                        </Button>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 w-7 h-7 p-0"
                        title={isAr ? 'حذف' : 'Sil'}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 p-4 md:p-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 font-semibold flex items-center gap-1.5">
            <i className="fas fa-paper-plane text-orange-600 text-base"></i>
            <span>{isAr ? 'سيتم إرسال الطلب منسقاً مباشرة لإدارة المنصة' : 'Teklif talebiniz doğrudan platform yönetimine iletilecektir.'}</span>
          </div>

          <Button
            type="button"
            disabled={quoteItems.length === 0}
            onClick={handleSendQuoteToPlatform}
            size="lg"
            className="w-full sm:w-auto"
          >
            <i className="fas fa-paper-plane text-base"></i>
            <span>{isAr ? 'إرسال طلب عرض السعر للمنصة 📤' : 'Teklif Talebini Gönder 📤'}</span>
          </Button>
        </div>

      </DialogContent>
    </Dialog>
  );
};


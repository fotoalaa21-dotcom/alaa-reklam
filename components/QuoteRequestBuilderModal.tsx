import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Lang, Product, User } from '../types';
import { CONTACT_INFO } from '../constants';
import { semanticSearchProducts } from '../searchUtils';
import { getProductName } from '../translations';
const defaultPrintFallbackImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-offset-print.png';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { checkRateLimit, CONTACT_RATE_LIMIT_CONFIG } from '../utils/rateLimiter';
import { loadFormDraft, useFormDraft } from '../hooks/useFormDraft';

const QUOTE_DRAFT_KEY = 'alaa_quote_builder_draft_v1';

interface QuoteDraftState {
  urgency: 'normal' | 'express' | 'urgent';
  quoteItems: QuoteItem[];
  searchQuery: string;
  itemQuantity: number;
  itemWidth: string;
  itemHeight: string;
  itemSpecs: string;
  itemNotes: string;
}

interface QuoteItem {
  id: string;
  isCustom: boolean;
  productId?: string;
  name: string;
  categoryName?: string;
  quantity: number;
  width?: string;
  height?: string;
  specs?: string;
  notes?: string;
  imageUrls?: string[]; // Reference images for this item
}

interface QuoteRequestBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  currentUser?: User | null;
  onOpenAuth?: () => void;
}

export const QuoteRequestBuilderModal: React.FC<QuoteRequestBuilderModalProps> = ({
  isOpen,
  onClose,
  lang,
  currentUser,
  onOpenAuth,
}) => {
  const isAr = lang === 'ar';

  const initialDraft = useMemo(() => loadFormDraft<QuoteDraftState>(QUOTE_DRAFT_KEY), []);

  // Customer Contact Info (never persisted in draft — populated from user profile)
  const [customerName, setCustomerName] = useState(() => {
    if (currentUser) {
      return `${currentUser.name || ''} ${currentUser.lastName || ''}`.trim();
    }
    return '';
  });
  const [customerPhone, setCustomerPhone] = useState(() => {
    if (currentUser?.phone) {
      return currentUser.phone.replace(/^\+90\s*/, '').replace(/^0/, '');
    }
    return '';
  });
  const [urgency, setUrgency] = useState<'normal' | 'express' | 'urgent'>(
    initialDraft?.urgency === 'express' || initialDraft?.urgency === 'urgent' ? initialDraft.urgency : 'normal'
  );

  useEffect(() => {
    if (currentUser) {
      if (!customerName) {
        setCustomerName(`${currentUser.name || ''} ${currentUser.lastName || ''}`.trim());
      }
      if (!customerPhone && currentUser.phone) {
        setCustomerPhone(currentUser.phone.replace(/^\+90\s*/, '').replace(/^0/, ''));
      }
    }
  }, [currentUser]);

  // Selected Quote Items list
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>(() =>
    Array.isArray(initialDraft?.quoteItems) ? initialDraft.quoteItems : []
  );

  // Smart Search & Manual Input State
  const [searchQuery, setSearchQuery] = useState(() => initialDraft?.searchQuery || '');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isSearchingOpen, setIsSearchingOpen] = useState(false);

  // Item specs & details
  const [itemQuantity, setItemQuantity] = useState<number>(() =>
    typeof initialDraft?.itemQuantity === 'number' && initialDraft.itemQuantity >= 1 ? initialDraft.itemQuantity : 1
  );
  const [itemWidth, setItemWidth] = useState(() => initialDraft?.itemWidth || '');
  const [itemHeight, setItemHeight] = useState(() => initialDraft?.itemHeight || '');
  const [itemSpecs, setItemSpecs] = useState(() => initialDraft?.itemSpecs || '');
  const [itemNotes, setItemNotes] = useState(() => initialDraft?.itemNotes || '');

  // Persist only non-personal quote details temporarily in sessionStorage (exclude personal info & base64 images)
  const draftPayload = useMemo(
    () => ({
      urgency,
      quoteItems: quoteItems.map(({ imageUrls: _imgs, ...rest }) => rest),
      searchQuery,
      itemQuantity,
      itemWidth,
      itemHeight,
      itemSpecs,
      itemNotes,
    }),
    [urgency, quoteItems, searchQuery, itemQuantity, itemWidth, itemHeight, itemSpecs, itemNotes]
  );
  const { clearDraft } = useFormDraft(QUOTE_DRAFT_KEY, draftPayload, isOpen);
  
  // Reference Images
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Success / Feedback State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);

  // Filter products by search query using central smart search engine
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return semanticSearchProducts(searchQuery, lang).slice(0, 6);
  }, [searchQuery, lang]);

  // Handle image upload from file or camera
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingImage(true);
    const newImgs: string[] = [];

    Array.from(files).forEach((file) => {
      // Validate file type
      if (!file.type.startsWith('image/')) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          newImgs.push(event.target.result as string);
          if (newImgs.length === files.length) {
            setAttachedImages((prev) => [...prev, ...newImgs].slice(0, 4));
            setIsUploadingImage(false);
          }
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemoveImage = (index: number) => {
    setAttachedImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Select existing product from search
  const handleSelectProduct = (prod: Product) => {
    setSelectedProduct(prod);
    setSearchQuery(getProductName(prod, lang));
    setIsSearchingOpen(false);
  };

  // Clear current product selection to write freely
  const handleClearSelection = () => {
    setSelectedProduct(null);
    setSearchQuery('');
  };

  // Add Item to the Quote
  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();

    const nameToUse = selectedProduct
      ? isAr
        ? selectedProduct.nameAr
        : selectedProduct.nameTr
      : searchQuery.trim();

    if (!nameToUse) {
      setFormError(isAr ? 'يرجى كتابة اسم المنتج أو اختياره من البحث' : 'Lütfen ürün adını yazın veya aramadan seçin');
      return;
    }
    setFormError(null);

    const newItem: QuoteItem = {
      id: `qi-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      isCustom: !selectedProduct,
      productId: selectedProduct?.id,
      name: nameToUse,
      categoryName: selectedProduct?.subCatName,
      quantity: Math.max(1, itemQuantity || 1),
      width: itemWidth.trim() || undefined,
      height: itemHeight.trim() || undefined,
      specs: itemSpecs.trim() || (selectedProduct ? (isAr ? selectedProduct.descAr : selectedProduct.descTr) : undefined),
      notes: itemNotes.trim() || undefined,
      imageUrls: attachedImages.length > 0 ? [...attachedImages] : undefined,
    };

    setQuoteItems((prev) => [...prev, newItem]);

    // Reset Form Fields
    setSelectedProduct(null);
    setSearchQuery('');
    setItemQuantity(1);
    setItemWidth('');
    setItemHeight('');
    setItemSpecs('');
    setItemNotes('');
    setAttachedImages([]);
  };

  const handleRemoveItem = (id: string) => {
    setQuoteItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setQuoteItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const nextQ = Math.max(1, item.quantity + delta);
          return { ...item, quantity: nextQ };
        }
        return item;
      })
    );
  };

  // Build WhatsApp Text Message
  const getWhatsAppMessage = () => {
    const urgencyLabels = {
      normal: isAr ? 'عادي (خلال 3-5 أيام)' : 'Normal (3-5 gün)',
      express: isAr ? 'مستعجل (خلال 24-48 ساعة) ⚡' : 'Hızlı (24-48 saat) ⚡',
      urgent: isAr ? 'عاجل جداً (تسليم بنفس اليوم) 🔥' : 'Çok Acil (Aynı Gün) 🔥',
    };

    let msg = isAr ? `*📋 طلب عرض سعر جديد من منصة ألاء:*\n\n` : `*📋 Yeni Fiyat Teklifi Talebi:*\n\n`;
    msg += isAr ? `👤 *العميل:* ${customerName.trim() || 'عميل المتجر'}\n` : `👤 *Müşteri:* ${customerName.trim() || 'Ziyaretçi'}\n`;
    if (customerPhone.trim()) {
      msg += isAr ? `📱 *الهاتف:* +90 ${customerPhone.trim()}\n` : `📱 *Telefon:* +90 ${customerPhone.trim()}\n`;
    }
    msg += isAr ? `⏱️ *وقت التسليم المطلوب:* ${urgencyLabels[urgency]}\n\n` : `⏱️ *Aciliyet:* ${urgencyLabels[urgency]}\n\n`;
    msg += isAr ? `*📦 قائمة المنتجات والمواصفات:*\n` : `*📦 Ürün Listesi ve Detaylar:*\n`;

    quoteItems.forEach((item, index) => {
      msg += `\n${index + 1}. *${item.name}* ${item.isCustom ? (isAr ? '_(طلب مخصص)_' : '_(Özel Talep)_') : ''}\n`;
      msg += isAr ? `   • الكمية: *${item.quantity}*\n` : `   • Miktar: *${item.quantity}*\n`;
      if (item.width || item.height) {
        msg += isAr ? `   • القياس: ${item.width || '؟'} × ${item.height || '؟'} سم\n` : `   • Ebat: ${item.width || '-'} × ${item.height || '-'} cm\n`;
      }
      if (item.specs) {
        msg += isAr ? `   • المواصفات: ${item.specs}\n` : `   • Özellikler: ${item.specs}\n`;
      }
      if (item.notes) {
        msg += isAr ? `   • ملاحظة: ${item.notes}\n` : `   • Not: ${item.notes}\n`;
      }
      if (item.imageUrls && item.imageUrls.length > 0) {
        msg += isAr ? `   • 📷 مرفق نماذج وصور تصميمية مع الطلب\n` : `   • 📷 Referans görsel eklenmiştir\n`;
      }
    });

    msg += isAr ? `\nيرجى تزويدنا بأفضل سعر ومدة التنفيذ المتاحة. شكراً!` : `\nLütfen en uygun fiyat ve termin süresini iletiniz. Teşekkürler!`;
    return encodeURIComponent(msg);
  };

  const handleSendQuoteToPlatform = () => {
    if (quoteItems.length === 0) return;

    if (!currentUser) {
      setFormError(isAr ? 'عذراً، يجب تسجيل الدخول أولاً لتثبيت وإرسال طلب عرض السعر ومتابعته.' : 'Lütfen teklif talebini göndermek ve takip etmek için önce giriş yapınız.');
      if (onOpenAuth) {
        onClose();
        onOpenAuth();
      }
      return;
    }

    if (!privacyAccepted) {
      setFormError(
        isAr
          ? 'يرجى الموافقة على سياسة الخصوصية وحماية البيانات (KVKK) قبل إرسال طلب عرض السعر.'
          : 'Lütfen teklif talebini göndermeden önce Gizlilik Politikası ve KVKK onayını işaretleyiniz.'
      );
      return;
    }

    // 🛡️ Client-Side Anti-Spam Rate Limit Check
    const rateCheck = checkRateLimit(customerPhone || customerName || 'quote_user', CONTACT_RATE_LIMIT_CONFIG, lang);
    if (!rateCheck.allowed) {
      setFormError(rateCheck.errorMessage || (isAr ? 'يرجى الانتظار قليلاً قبل إعادة المحاولة' : 'Lütfen biraz bekleyin'));
      return;
    }
    setFormError(null);

    setIsSubmitting(true);

    const urgencyLabels = {
      normal: isAr ? 'عادي (خلال 3-5 أيام)' : 'Normal (3-5 gün)',
      express: isAr ? 'مستعجل (خلال 24-48 ساعة) ⚡' : 'Hızlı (24-48 saat) ⚡',
      urgent: isAr ? 'عاجل جداً (تسليم بنفس اليوم) 🔥' : 'Çok Acil (Aynı Gün) 🔥',
    };

    const quoteReq = {
      id: `quote_${Date.now()}`,
      userId: currentUser.id || 'user',
      customerName: customerName.trim() || `${currentUser.name || ''} ${currentUser.lastName || ''}`.trim() || (isAr ? 'عميل المنصة' : 'Müşteri'),
      customerPhone: customerPhone.trim() || currentUser.phone || '',
      customerEmail: currentUser.email || '',
      urgency: urgencyLabels[urgency],
      items: quoteItems,
      createdAt: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(localStorage.getItem('alaa_quote_requests') || '[]');
      existing.unshift(quoteReq);
      localStorage.setItem('alaa_quote_requests', JSON.stringify(existing));
      const primaryItem = quoteItems[0] as any;
      window.dispatchEvent(
        new CustomEvent('alaa-lead-tracked', {
          detail: {
            id: quoteReq.id,
            nameAr: primaryItem?.productName || (isAr ? 'طلب تسعير مخصص' : 'Özel Fiyat Teklifi'),
            nameTr: primaryItem?.productName || 'Özel Fiyat Teklifi',
            price: 0,
            image: primaryItem?.image || '',
          },
        })
      );
    } catch (_) {}

    setIsSubmitting(false);
    clearDraft();

    // Open WhatsApp directly with formatted request
    const waUrl = `https://wa.me/${CONTACT_INFO.whatsapp}?text=${getWhatsAppMessage()}`;
    window.open(waUrl, '_blank');

    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl w-[95vw] md:w-[750px] p-0 overflow-hidden rounded-3xl border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88dvh]">
        {/* Header Bar */}
        <DialogHeader className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 text-white p-5 md:p-6 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 pe-8">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center text-lg shrink-0">
              <i className="fas fa-file-invoice-dollar"></i>
            </div>
            <div>
              <DialogTitle className="text-base md:text-lg font-black text-white flex items-center gap-2">
                <span>{isAr ? 'طلب عرض سعر' : 'Fiyat Teklifi Al'}</span>
                <Badge variant="amber" className="text-[10px] py-0.5">
                  {isAr ? 'مباشر وسريع' : 'Hızlı'}
                </Badge>
              </DialogTitle>
              <p className="text-xs text-slate-300 font-semibold mt-1">
                {isAr
                  ? 'ابحث عن أي منتج أو اكتب طلبك ومواصفاتك بحرية مع إرفاق صور النماذج المطلوبة'
                  : 'Mevcut ürünleri arayın veya özel talebinizi görsel ekleyerek serbestçe iletin.'}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Modal Body: Gated by Authentication */}
        {!currentUser ? (
          <div className="p-8 md:p-12 text-center space-y-6 flex-1 flex flex-col items-center justify-center" dir={isAr ? 'rtl' : 'ltr'}>
            <div className="w-20 h-20 rounded-3xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center text-3xl shadow-lg">
              <i className="fas fa-user-lock"></i>
            </div>
            <div className="max-w-md space-y-2">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                {isAr ? 'يجب تسجيل الدخول لطلب عرض السعر 🔒' : 'Fiyat Teklifi İçin Giriş Yapılmalıdır 🔒'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                {isAr 
                  ? 'عذراً، لا يمكن إنشاء أو تقديم طلب عرض أسعار مخصص دون تسجيل الدخول. يتم ربط عروض الأسعار بحسابك المعتمد لضمان دقة الحسابات وسرعة التواصل وإتاحة متابعة الأسعار مباشرة.'
                  : 'Fiyat teklifi oluşturabilmek ve takip edebilmek için lütfen önce hesabınıza giriş yapın veya yeni bir hesap oluşturun.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2 w-full max-w-xs">
              <Button
                type="button"
                variant="default"
                onClick={() => {
                  onClose();
                  if (onOpenAuth) onOpenAuth();
                }}
                className="w-full py-3 text-xs font-black shadow-lg shadow-orange-500/25"
              >
                <i className="fas fa-sign-in-alt me-2"></i>
                <span>{isAr ? 'تسجيل الدخول / إنشاء حساب' : 'Giriş Yap / Kayıt Ol'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="w-full py-2.5 text-xs font-bold"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Scrollable Modal Content Body */}
            <div className="p-5 md:p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1 text-start" dir={isAr ? 'rtl' : 'ltr'}>
              {formError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <i className="fas fa-exclamation-circle text-rose-600"></i>
                    <span>{formError}</span>
                  </div>
                  <button type="button" onClick={() => setFormError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">✕</button>
                </div>
              )}
              {/* User Verified Status Bar */}
              <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 p-3 rounded-2xl flex items-center justify-between gap-2 text-start">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                  <i className="fas fa-check-circle text-emerald-600 text-sm"></i>
                  <span>
                    {isAr ? 'طلب عرض السعر بحساب:' : 'Teklif talebi hesabı:'}{' '}
                    <strong className="font-black text-emerald-900 dark:text-emerald-200">{currentUser.name} {currentUser.lastName || ''}</strong>
                    {currentUser.phone && <span className="text-[11px] text-emerald-700 font-mono ms-1.5">({currentUser.phone})</span>}
                  </span>
                </div>
                <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-black px-2 py-0.5 rounded-lg shrink-0">
                  {isAr ? 'حساب معتمد ✅' : 'Onaylı Üye ✅'}
                </span>
              </div>

          {/* Customer Info Card */}
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <i className="fas fa-user text-amber-500"></i>
              <span>{isAr ? 'بيانات التواصل (اختياري):' : 'İletişim Bilgileri (Opsiyonel):'}</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'الاسم أو اسم الشركة:' : 'Adınız / Firma Adı:'}
                </label>
                <Input
                  type="text"
                  placeholder={isAr ? 'مثال: شركة النور' : 'Örn: ABC Reklam'}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'رقم الهاتف / واتساب:' : 'Telefon / WhatsApp:'}
                </label>
                <div
                  className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus-within:border-amber-500 focus-within:ring-1 focus-within:ring-amber-500 transition-all overflow-hidden h-9"
                  dir="ltr"
                >
                  <span className="px-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-extrabold text-xs border-r border-slate-200 dark:border-slate-700 h-full flex items-center justify-center shrink-0 font-mono select-none">
                    +90
                  </span>
                  <input
                    type="tel"
                    placeholder="5xx xxx xx xx"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full h-full bg-transparent text-xs font-bold text-slate-800 dark:text-white px-2.5 outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'سرعة التسليم:' : 'Teslimat Aciliyeti:'}
                </label>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as any)}
                  className="w-full h-9 px-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:ring-1 focus:ring-amber-500 outline-none cursor-pointer"
                >
                  <option value="normal">{isAr ? 'عادي (3-5 أيام)' : 'Normal (3-5 Gün)'}</option>
                  <option value="express">{isAr ? 'مستعجل (24-48 ساعة) ⚡' : 'Hızlı (24-48 Saat) ⚡'}</option>
                  <option value="urgent">{isAr ? 'عاجل جداً (تسليم بنفس اليوم) 🔥' : 'Çok Acil (Aynı Gün) 🔥'}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Smart Search & Item Details Input Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <i className="fas fa-search-plus text-amber-500"></i>
                <span>{isAr ? 'إضافة صنف أو طلب مخصص:' : 'Ürün Arayın veya Özel Talep Yazın:'}</span>
              </h4>
              {selectedProduct && (
                <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300 flex items-center gap-1">
                  <i className="fas fa-check-circle text-[10px]"></i>
                  <span>{isAr ? 'منتج من المتجر' : 'Mağaza Ürünü'}</span>
                </Badge>
              )}
            </div>

            <form onSubmit={handleAddItem} className="space-y-3.5">
              {/* Smart Search & Free Text Bar */}
              <div className="relative">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isAr ? 'اسم المنتج أو الطلب (ابحث أو اكتب بحرية):' : 'Ürün / Talep Adı (Arayın veya serbestçe yazın):'}
                </label>
                <div className="relative flex items-center">
                  <i className="fas fa-search absolute ltr:left-3 rtl:right-3 text-slate-400 text-xs pointer-events-none"></i>
                  <input
                    type="text"
                    required
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setIsSearchingOpen(true);
                      if (selectedProduct) setSelectedProduct(null);
                    }}
                    onFocus={() => setIsSearchingOpen(true)}
                    placeholder={
                      isAr
                        ? 'مثال: بنر إعلاني، كروت شخصية، لوحة أكريليك، أو اكتب فكرتك...'
                        : 'Örn: Vinil Branda, Kartvizit, Işıklı Tabela veya özel isteğinizi yazın...'
                    }
                    className="w-full h-10 rtl:pr-9 rtl:pl-10 ltr:pl-9 ltr:pr-10 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 transition"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="absolute ltr:right-3 rtl:left-3 text-slate-400 hover:text-slate-600 p-1 text-xs cursor-pointer"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  )}
                </div>

                {/* Smart Search Dropdown Suggestions */}
                {isSearchingOpen && searchResults.length > 0 && (
                  <div className="absolute z-50 w-full mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                    <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold text-slate-500 flex justify-between items-center">
                      <span>{isAr ? 'منتجات مقترحة من المتجر:' : 'Mağazadan Önerilen Ürünler:'}</span>
                      <span>{searchResults.length} {isAr ? 'نتائج' : 'sonuç'}</span>
                    </div>
                    {searchResults.map((prod) => (
                      <button
                        type="button"
                        key={prod.id}
                        onClick={() => handleSelectProduct(prod)}
                        className="w-full text-start p-2.5 hover:bg-amber-50/70 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-3 transition"
                      >
                        <img
                          src={prod.image || prod.images?.[0] || defaultPrintFallbackImg}
                          alt={prod.nameAr}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 object-cover rounded-lg bg-slate-100 shrink-0 border border-slate-200"
                         loading="lazy" decoding="async" width={36} height={36}/>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                            {getProductName(prod, lang)}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {isAr ? prod.descAr : prod.descTr}
                          </p>
                        </div>
                        <span dir="ltr" className="text-xs font-extrabold text-amber-600 shrink-0 font-mono inline-block">
                          {prod.price} TL
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setIsSearchingOpen(false)}
                      className="w-full p-2 bg-slate-50 dark:bg-slate-800/50 text-center text-[11px] font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
                    >
                      {isAr ? `✓ اعتماد "${searchQuery}" كطلب مخصص حر` : `✓ "${searchQuery}" olarak özel kaydet`}
                    </button>
                  </div>
                )}
              </div>

              {/* Quantity, Dimensions & Specs */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'الكمية المطلوبة:' : 'Miktar:'}
                  </label>
                  <Input
                    type="number"
                    min="1"
                    required
                    value={itemQuantity}
                    onChange={(e) => setItemQuantity(Number(e.target.value))}
                    className="h-9 font-black text-amber-600 bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'العرض (سم) اختياري:' : 'Genişlik (cm):'}
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. 100"
                    value={itemWidth}
                    onChange={(e) => setItemWidth(e.target.value)}
                    className="h-9 bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'الارتفاع (سم) اختياري:' : 'Yükseklik (cm):'}
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. 70"
                    value={itemHeight}
                    onChange={(e) => setItemHeight(e.target.value)}
                    className="h-9 bg-slate-50 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'المواصفات والنوع:' : 'Özellikler & Detay:'}
                  </label>
                  <Input
                    type="text"
                    placeholder={isAr ? 'سماكة، لون، نوع خامة...' : 'Kalınlık, malzeme...'}
                    value={itemSpecs}
                    onChange={(e) => setItemSpecs(e.target.value)}
                    className="h-9 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Reference Images Attachment Section */}
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <i className="fas fa-camera text-amber-500"></i>
                    <span>{isAr ? 'إرفاق صور أو تصاميم توضيحية (اختياري):' : 'Referans Görsel / Tasarım Ekle (Opsiyonel):'}</span>
                  </span>
                  <span className="text-[10px] font-bold text-slate-400">
                    {attachedImages.length}/4 {isAr ? 'صور' : 'görsel'}
                  </span>
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageFileChange}
                  accept="image/*"
                  multiple
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {attachedImages.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).map((imgUrl, idx) => (
                    <div key={idx} className="relative group w-14 h-14 rounded-lg overflow-hidden border border-slate-300 shadow-2xs">
                      <img src={imgUrl.trim()} alt="Ref" className="w-full h-full object-cover"  loading="lazy" decoding="async" width={400} height={400}/>
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        className="absolute inset-0 bg-rose-900/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      >
                        <i className="fas fa-trash-alt text-xs"></i>
                      </button>
                    </div>
                  ))}

                  {attachedImages.length < 4 && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingImage}
                      className="w-14 h-14 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-amber-500 bg-white dark:bg-slate-900 text-slate-500 hover:text-amber-600 flex flex-col items-center justify-center gap-0.5 transition cursor-pointer"
                    >
                      <i className="fas fa-plus text-xs"></i>
                      <span className="text-[11px] font-bold">{isAr ? 'رفع صورة' : 'Görsel'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Notes & Add Button */}
              <div className="flex items-center justify-between gap-2.5 pt-1">
                <Input
                  type="text"
                  placeholder={isAr ? 'ملاحظة إضافية خاصة بهذا الصنف...' : 'Bu ürün için ilave açıklama...'}
                  value={itemNotes}
                  onChange={(e) => setItemNotes(e.target.value)}
                  className="h-9 bg-slate-50 dark:bg-slate-800 flex-1 text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  className="shrink-0 h-9 px-4 flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <i className="fas fa-plus"></i>
                  <span>{isAr ? 'إضافة للقائمة' : 'Listeye Ekle'}</span>
                </Button>
              </div>
            </form>
          </div>

          {/* Added Items List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <i className="fas fa-list-check text-emerald-600"></i>
                <span>{isAr ? 'قائمة الأصناف المطلوبة في عرض السعر:' : 'Teklif Listesindeki Ürünler:'}</span>
              </h4>
              <Badge variant="secondary" className="font-mono">
                {quoteItems.length} {isAr ? 'أصناف' : 'ürün'}
              </Badge>
            </div>

            {quoteItems.length === 0 ? (
              <div className="py-6 text-center text-slate-400">
                <i className="fas fa-box-open text-2xl mb-1.5 block text-slate-300"></i>
                <p className="text-xs font-bold">
                  {isAr ? 'لم تتم إضافة أي أصناف حتى الآن. ابحث أو اكتب طلبك أعلاه.' : 'Listeniz henüz boş. Yukarıdan ürün ekleyin.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {quoteItems.map((item, index) => (
                  <div
                    key={item.id}
                    className="bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h5 className="text-xs font-black text-slate-800 dark:text-white truncate">
                            {item.name}
                          </h5>
                          {item.isCustom ? (
                            <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200 text-[11px] py-0">
                              {isAr ? 'طلب مخصص' : 'Özel'}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] py-0">
                              {isAr ? 'متجر' : 'Mağaza'}
                            </Badge>
                          )}
                          {item.imageUrls && item.imageUrls.length > 0 && (
                            <span className="text-[10px] text-amber-600 font-bold flex items-center gap-0.5">
                              <i className="fas fa-image"></i>
                              <span>{item.imageUrls.length}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500 font-semibold truncate mt-0.5">
                          {item.specs ? `${item.specs} ` : ''}
                          {item.width ? `(${item.width}×${item.height || item.width} ${isAr ? 'سم' : 'cm'})` : ''}
                          {item.notes ? ` • ${item.notes}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {/* Quantity Controls */}
                      <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateQuantity(item.id, -1)}
                          className="w-5 h-5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black flex items-center justify-center cursor-pointer hover:bg-slate-200"
                        >
                          -
                        </button>
                        <span className="text-xs font-black font-mono px-1.5">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQuantity(item.id, 1)}
                          className="w-5 h-5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black flex items-center justify-center cursor-pointer hover:bg-slate-200"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1 rounded-lg text-xs cursor-pointer"
                        title={isAr ? 'حذف' : 'Sil'}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer (Authenticated Only) */}
        <div className="bg-slate-50 dark:bg-slate-850 p-4 md:p-5 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0" dir={isAr ? 'rtl' : 'ltr'}>
          <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none text-start">
            <input
              type="checkbox"
              checked={privacyAccepted}
              onChange={(e) => setPrivacyAccepted(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-orange-600 shrink-0 cursor-pointer"
            />
            <span className="leading-relaxed">
              {isAr ? (
                <>
                  أوافق على معالجة بيانات عرض السعر والتواصل معي وفق{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('alaa-navigate-page', { detail: 'legal-privacy' }));
                    }}
                    className="text-orange-700 font-bold underline cursor-pointer"
                  >
                    سياسة الخصوصية
                  </button>{' '}
                  و{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('alaa-navigate-page', { detail: 'legal-kvkk' }));
                    }}
                    className="text-orange-700 font-bold underline cursor-pointer"
                  >
                    حماية البيانات (KVKK)
                  </button>.
                </>
              ) : (
                <>
                  Teklif ve iletişim amacıyla verilerimin{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('alaa-navigate-page', { detail: 'legal-privacy' }));
                    }}
                    className="text-orange-700 font-bold underline cursor-pointer"
                  >
                    Gizlilik Politikası
                  </button>{' '}
                  ve{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('alaa-navigate-page', { detail: 'legal-kvkk' }));
                    }}
                    className="text-orange-700 font-bold underline cursor-pointer"
                  >
                    KVKK Metni
                  </button>{' '}
                  kapsamında işlenmesini kabul ediyorum.
                </>
              )}
            </span>
          </label>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-600 font-semibold flex items-center gap-1.5">
              <i className="fab fa-whatsapp text-emerald-600 text-base"></i>
              <span>
                {isAr
                  ? 'سيتم حفظ عرض السعر في حسابك وإرسال نسخة مباشرة لفريق المبيعات عبر الواتساب'
                  : 'Talep detayları hesabınıza kaydedilecek ve WhatsApp üzerinden satış ekibine iletilecektir.'}
              </span>
            </div>

            <Button
              type="button"
              disabled={quoteItems.length === 0 || isSubmitting}
              onClick={handleSendQuoteToPlatform}
              size="lg"
              className="w-full sm:w-auto font-black shadow-md shadow-amber-500/20 cursor-pointer"
            >
              <i className="fab fa-whatsapp text-base"></i>
              <span>{isAr ? 'إرسال وتثبيت طلب عرض السعر 📤' : 'Fiyat Teklifi Gönder 📤'}</span>
            </Button>
          </div>
        </div>
      </>
    )}
  </DialogContent>
</Dialog>
  );
};

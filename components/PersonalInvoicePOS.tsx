import React, { useState } from 'react';
import { Product, Order, CartItem, Lang, User } from '../types';
import { PRODUCTS_DB } from '../constants';
import { auth } from '../firebase';
import {
  saveOrderToFirestore
} from '../adminFirebaseService';
import { formatOrderId } from '../utils/orderUtils';
import { getProductDefaultImage } from '../utils/productImageHelper';

const COMMON_SUGGESTIONS = [
  { nameAr: "لوحة أكرليك نيون مضيئة", nameTr: "Işıklı Akrilik Neon Tabela", price: 1200, width: 100, height: 50 },
  { nameAr: "حروف بارزة مضيئة (3D)", nameTr: "Işıklı Kutu Harf Tabela", price: 1500, width: 120, height: 60 },
  { nameAr: "يافطة فينيل فلكس مضيء", nameTr: "Işıklı Vinil Germe Tabela", price: 800, width: 200, height: 100 },
  { nameAr: "يافطة فينيل فلكس غير مضيء", nameTr: "Işıksız Vinil Germe Tabela", price: 500, width: 200, height: 100 },
  { nameAr: "استكر لاصق للمحلات والزجاج", nameTr: "Cam Sticker & Folyo Baskı", price: 350, width: 100, height: 100 },
  { nameAr: "تغليف واجهات مش (ثقوب)", nameTr: "Mesh Cephe Giydirme", price: 450, width: 300, height: 200 },
  { nameAr: "بنر إعلاني مسلفن", nameTr: "Afiş & Banner Baskı", price: 200, width: 100, height: 100 },
  { nameAr: "رول اب ستاند مع الطباعة", nameTr: "Roll-Up Stand Baskılı", price: 650, width: 85, height: 200 },
  { nameAr: "لوحة لوكس خشب محفورة بالليزر", nameTr: "Ahşap Lazer Kesim Tabela", price: 1100, width: 100, height: 60 },
  { nameAr: "لوحة لوكس مضاءة دبل", nameTr: "Çift Taraflı Işıklı Tabela", price: 1400, width: 80, height: 80 },
  { nameAr: "لوحة معدنية ألومنيوم ديبوند", nameTr: "Debond Alüminyum Tabela", price: 950, width: 150, height: 80 },
  { nameAr: "لوحة فوم (فوركس / ديكوتا)", nameTr: "Foreks Dekota Tabela", price: 400, width: 100, height: 100 },
  { nameAr: "تصميم لوغو احترافي", nameTr: "Profesyonel Logo Tasarımı", price: 500 },
  { nameAr: "كروت فيزيت فاخرة", nameTr: "Lüks Kartvizit Baskı", price: 300 },
  { nameAr: "بروشورات إعلانية دبل", nameTr: "Reklam Broşürü", price: 450 },
  { nameAr: "خدمة تركيب وتثبيت ميداني", nameTr: "Saha Montaj Hizmeti", price: 250 }
];

interface PersonalInvoicePOSProps {
  lang: Lang;
  users: User[];
  onOrderCreated: (order: Order) => void;
}

export const PersonalInvoicePOS: React.FC<PersonalInvoicePOSProps> = ({
  lang,
  users,
  onOrderCreated
}) => {
  const isAr = lang === 'ar';

  // Customer State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [detailedAddress, setDetailedAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  
  // Quick User Select
  const [selectedUserId, setSelectedUserId] = useState<string>('');

  // Cart / Items State
  const [items, setItems] = useState<CartItem[]>([]);

  // Item Addition Mode: 'catalog' | 'custom'
  const [addMode, setAddMode] = useState<'catalog' | 'custom'>('catalog');

  // Catalog Item Addition Form
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [catalogQty, setCatalogQty] = useState<number>(1);
  const [catalogCustomPrice, setCatalogCustomPrice] = useState<string>('');
  const [catalogNote, setCatalogNote] = useState<string>('');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<number | 'all'>('all');

  // Custom Item Addition Form
  const [customName, setCustomName] = useState<string>('');
  const [customPrice, setCustomPrice] = useState<string>('');
  const [customQty, setCustomQty] = useState<number>(1);
  const [customWidth, setCustomWidth] = useState<string>('');
  const [customHeight, setCustomHeight] = useState<string>('');
  const [customNote, setCustomNote] = useState<string>('');
  const [showCustomSuggestions, setShowCustomSuggestions] = useState<boolean>(false);

  // Financial Options
  const [taxMode, setTaxMode] = useState<'none' | 'included' | 'add10'>('none');
  const [cashDiscount, setCashDiscount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'deposit' | 'transfer'>('cash');
  const [depositAmount, setDepositAmount] = useState<number>(0);

  // Status State
  const [isSaving, setIsSaving] = useState(false);
  const [posError, setPosError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [isDetectingLoc, setIsDetectingLoc] = useState(false);

  // Auto-detect address using Geolocation + Reverse Geocoding + IP fallback
  const handleAutoDetectAddress = async () => {
    setIsDetectingLoc(true);

    const reverseGeocode = async (lat: number, lon: number) => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=${lang === 'ar' ? 'ar' : 'tr'}`);
        if (res.ok) {
          const data = await res.json();
          const address = data.address;
          if (address) {
            const city = address.city || address.province || address.state || address.region || address.country || '';
            const district = address.suburb || address.town || address.district || address.county || '';
            const road = address.road || address.neighbourhood || '';
            const formatted = [city, district, road].filter(Boolean).join(' - ');
            if (formatted) return formatted;
          }
        }
      } catch (e) {
        console.error('Reverse geocode error:', e);
      }
      return null;
    };

    const tryIPLocation = async () => {
      try {
        const res = await fetch('https://ipapi.co/json/');
        if (res.ok) {
          const data = await res.json();
          if (data.city) {
            return `${data.city} - ${data.region || ''} (${data.country_name || 'Türkiye'})`;
          }
        }
      } catch (_) {}
      return null;
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const geoAddr = await reverseGeocode(lat, lon);
          if (geoAddr) {
            setDetailedAddress(geoAddr);
          } else {
            setDetailedAddress(`موقع جغرافي: ${lat.toFixed(4)}, ${lon.toFixed(4)}`);
          }
          setIsDetectingLoc(false);
        },
        async (err) => {
          console.warn('Geolocation failed:', err);
          const ipAddr = await tryIPLocation();
          setDetailedAddress(ipAddr || (isAr ? 'إسطنبول - الفاتح (تسليم مباشر)' : 'İstanbul - Fatih'));
          setIsDetectingLoc(false);
        },
        {
          enableHighAccuracy: true, // هذا الخيار يجبر المتصفح على استخدام الـ GPS أو أبراج التغطية بدقة عالية
          timeout: 10000,           // وقت الانتظار بالأجزاء من الثانية
          maximumAge: 0             // عدم استخدام موقع قديم مخزن في الكاش
        }
      );
    } else {
      const ipAddr = await tryIPLocation();
      setDetailedAddress(ipAddr || (isAr ? 'إسطنبول - الفاتح (تسليم مباشر)' : 'İstanbul - Fatih'));
      setIsDetectingLoc(false);
    }
  };

  // Handle Quick User Pick
  const handleSelectUser = (uId: string) => {
    setSelectedUserId(uId);
    if (!uId) return;
    const found = users.find(u => u.id === uId);
    if (found) {
      setCustomerName(found.name + (found.lastName ? ` ${found.lastName}` : ''));
      setCustomerPhone(found.phone || '');
      setCustomerEmail(found.email || '');
      setDetailedAddress(found.address || '');
    }
  };

  // Add Catalog Product
  const handleAddCatalogItem = () => {
    const product = PRODUCTS_DB.find(p => p.id === selectedProductId);
    if (!product) return;

    const baseUnitPrice = catalogCustomPrice ? parseFloat(catalogCustomPrice) : (product.price || 150);
    const qty = Math.max(1, catalogQty);
    const totalPrice = baseUnitPrice * qty;

    const newItem: CartItem = {
      id: `pos-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      productId: product.id,
      productName: isAr ? product.nameAr : product.nameTr,
      price: totalPrice,
      quantity: qty,
      image: product.image,
      note: catalogNote ? catalogNote : undefined
    };

    setItems(prev => [...prev, newItem]);
    
    // Reset catalog form
    setCatalogQty(1);
    setCatalogCustomPrice('');
    setCatalogNote('');
  };

  const getCustomItemCalculatedPrice = () => {
    const priceNum = parseFloat(customPrice) || 0;
    const qty = Math.max(1, customQty);
    const w = parseFloat(customWidth);
    const h = parseFloat(customHeight);
    
    if (w && h) {
      const area = (w * h) / 10000;
      return Number((priceNum * area * qty).toFixed(2));
    }
    return Number((priceNum * qty).toFixed(2));
  };

  // Add Custom Item (For Field Measurements like 120x80cm signs, stickers, etc.)
  const handleAddCustomItem = () => {
    if (!customName.trim()) return;

    const priceNum = parseFloat(customPrice) || 100;
    const qty = Math.max(1, customQty);
    const w = parseFloat(customWidth) || undefined;
    const h = parseFloat(customHeight) || undefined;
    
    let specsText = customNote.trim();
    if (w && h) {
      specsText = `[قياسات ميدانية: ${w}×${h} سم] ${specsText}`.trim();
    }

    const calculatedPrice = (w && h)
      ? Number((priceNum * ((w * h) / 10000) * qty).toFixed(2))
      : Number((priceNum * qty).toFixed(2));

    const newItem: CartItem = {
      id: `custom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      productId: 'custom-field-service',
      productName: customName.trim(),
      price: calculatedPrice,
      quantity: qty,
      width: w,
      height: h,
      area: w && h ? (w * h) / 10000 : undefined,
      image: 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1797086706/alaa_reklam/catalog/categories/prod_serv_kesif_v2.jpg',
      note: specsText || undefined
    };

    setItems(prev => [...prev, newItem]);

    // Reset custom form
    setCustomName('');
    setCustomPrice('');
    setCustomQty(1);
    setCustomWidth('');
    setCustomHeight('');
    setCustomNote('');
  };

  // Remove Item
  const handleRemoveItem = (id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
  };

  // Calculate Totals
  const subtotal = items.reduce((sum, item) => sum + (item.price || 0), 0);
  
  let taxAmount = 0;
  if (taxMode === 'add10') {
    taxAmount = Math.round(subtotal * 0.10);
  }

  const discountVal = Math.max(0, Math.min(subtotal + taxAmount, cashDiscount));
  const finalTotal = Math.max(0, subtotal + taxAmount - discountVal);

  // Submit Order / Generate Personal Invoice
  const handleCreateOrder = async () => {
    setPosError(null);
    if (!customerName.trim()) {
      setPosError(isAr ? 'يرجى إدخال اسم الزبون أو الجهة المطلوبة' : 'Lütfen müşteri adını girin');
      return;
    }

    if (items.length === 0) {
      setPosError(isAr ? 'يرجى إضافة منتج واحد على الأقل للطلب' : 'Lütfen en az bir ürün ekleyin');
      return;
    }

    setIsSaving(true);
    try {
      const orderId = `${Math.floor(100000 + Math.random() * 900000)}`;
      const now = new Date();
      const formattedDate = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

      let paymentStatusText: 'paid' | 'pending' = 'paid';
      let fullNote = `[فاتورة شخصية / طلب كاش ميداني]`;
      if (paymentMethod === 'deposit') {
        paymentStatusText = 'pending';
        fullNote += ` (تم دفع عربون كاش: ${depositAmount} TL | المتبقي عند التسليم: ${finalTotal - depositAmount} TL)`;
      } else if (paymentMethod === 'transfer') {
        paymentStatusText = 'paid';
        fullNote += ` (طريقة الدفع: تحويل بنكي / بوسطة)`;
      } else {
        paymentStatusText = 'paid';
        fullNote += ` (تم الدفع كاش بالكامل عند الزيارة)`;
      }

      if (orderNotes.trim()) {
        fullNote += ` - ملاحظات الزيارة: ${orderNotes.trim()}`;
      }

      const newOrder: Order = {
        id: orderId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || '',
        customerEmail: customerEmail.trim() || 'cash@alaareklam.com',
        detailedAddress: detailedAddress.trim() || 'تسليم مباشر / زيارة ميدانية',
        date: formattedDate,
        status: 'received',
        paymentStatus: paymentStatusText,
        items: items,
        totalAmount: finalTotal,
        note: fullNote,
        confirmed: true
      };

      let savedPosOrder = newOrder;
      try {
        const idToken = await auth.currentUser?.getIdToken();
        const posIdempotencyKey = (typeof crypto !== 'undefined' && crypto.randomUUID)
          ? crypto.randomUUID()
          : `pos_idem_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

        const createRes = await fetch("/api/create-order", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": posIdempotencyKey,
            ...(idToken ? { "Authorization": `Bearer ${idToken}` } : {})
          },
          body: JSON.stringify({
            order: { ...newOrder, idempotencyKey: posIdempotencyKey },
            isPosOrder: true
          })
        });
        if (createRes.ok) {
          const createData = await createRes.json();
          if (createData.order) {
            savedPosOrder = createData.order;
          }
        } else {
          const errData = await createRes.json().catch(() => ({}));
          throw new Error(errData.error || (isAr ? 'فشل حفظ طلب POS على السيرفر' : 'POS siparişi kaydedilemedi'));
        }
      } catch (saveErr: any) {
        console.error("Error creating POS order:", saveErr);
        setPosError(saveErr.message || (isAr ? 'حدث خطأ أثناء حفظ الفاتورة، يرجى التأكد من صلاحيات الأدمن' : 'Fatura kaydedilirken hata oluştu'));
        setIsSaving(false);
        return;
      }

      setCreatedOrder(savedPosOrder);
      setIsSaving(false);

      // Trigger Tax Invoice Modal opening in parent
      onOrderCreated(savedPosOrder);
    } catch (err) {
      console.error('Error saving POS order:', err);
      setPosError(isAr ? 'حدث خطأ أثناء حفظ الفاتورة، يرجى المحاولة مجدداً' : 'Fatura kaydedilirken hata oluştu');
      setIsSaving(false);
    }
  };

  // WhatsApp Link Generator for Direct Receipt
  const getWhatsAppReceiptLink = (order: Order) => {
    const cleanPhone = order.customerPhone.replace(/\D/g, '');
    const recipientPhone = cleanPhone.length >= 10 ? cleanPhone : '905360618314';

    let msg = `*مطبعة وشركة علاء ريكلام (Alaa Reklam)* 🏢\n`;
    msg += `📄 *فاتورة طلب شخصي - رقم: #${order.id}*\n`;
    msg += `👤 *العميل:* ${order.customerName}\n`;
    msg += `📅 *التاريخ:* ${order.date}\n`;
    msg += `------------------------------------\n`;
    msg += `📦 *المنتجات والخدمات المطلوب تنفيذها:*\n`;

    order.items.forEach((item, index) => {
      msg += `${index + 1}. *${item.productName}* x${item.quantity}\n`;
      if (item.width && item.height) {
        msg += `   📐 القياس: ${item.width}cm × ${item.height}cm\n`;
      }
      if (item.note) {
        msg += `   📝 ملاحظة: ${item.note}\n`;
      }
      msg += `   💰 السعر: ${item.price} TL\n`;
    });

    msg += `------------------------------------\n`;
    msg += `💵 *الإجمالي الصافي:* *${order.totalAmount} TL*\n`;
    if (order.note) {
      msg += `📌 *الحالة والدفع:* ${order.note}\n`;
    }
    msg += `\nشكرًا لثقتكم بشركة علاء ريكلام للحلول الإعلانية والطباعة! ✨\n🌐 https://alaareklam.com`;

    return `https://wa.me/${recipientPhone}?text=${encodeURIComponent(msg)}`;
  };

  const handleResetPOS = () => {
    setItems([]);
    setSelectedProductId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setDetailedAddress('');
    setOrderNotes('');
    setCashDiscount(0);
    setDepositAmount(0);
    setTaxMode('none');
    setCreatedOrder(null);
    setSelectedUserId('');
    setCustomName('');
    setCustomPrice('');
    setCustomQty(1);
    setCustomWidth('');
    setCustomHeight('');
    setCustomNote('');
  };

  return (
    <div className="space-y-6 text-start animate-fade-in font-sans">
      
      {/* Header Info Bar */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 shadow-lg border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center font-black text-lg">
            <i className="fas fa-file-invoice"></i>
          </div>
          <div>
            <h3 className="font-black text-sm text-white flex items-center gap-2">
              <span>{isAr ? 'منظومة إدخال الطلبات والفواتير الميدانية' : 'Saha & Personel Sipariş Faturası'}</span>
              <span className="text-[10px] font-extrabold bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/30">
                POS
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 font-bold">
              {isAr ? 'ابدأ بإضافة منتجات الكتالوج أو الخدمات المخصصة. الحساب الحالي يبدأ من 0 TL.' : 'Katalogdan veya özel ölçülü ürün ekleyebilirsiniz.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
          <div className="text-end bg-slate-800/80 px-4 py-2 rounded-2xl border border-slate-700/60">
            <span className="block text-[11px] text-slate-400 font-bold">{isAr ? 'إجمالي العناصر' : 'Toplam Öğe'}</span>
            <span className="font-black text-xs text-amber-400 font-mono">{items.length} {isAr ? 'منتجات' : 'ürün'} (<span dir="ltr" className="inline-block">{finalTotal} TL</span>)</span>
          </div>

          <button
            type="button"
            onClick={handleResetPOS}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-black text-xs px-4 py-2.5 rounded-2xl border border-slate-700 transition flex items-center gap-2 cursor-pointer active:scale-95"
            title={isAr ? 'تفريغ الصفحة والبدء من 0 TL' : 'Formu Sıfırla'}
          >
            <i className="fas fa-redo-alt text-amber-400 text-xs"></i>
            <span>{isAr ? 'إعادة تعيين (0 TL)' : 'Sıfırla (0 TL)'}</span>
          </button>
        </div>
      </div>
      
      {/* Top Quick Actions Bar if order was generated */}
      {createdOrder && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black">
              <i className="fas fa-check"></i>
            </div>
            <div>
              <h4 className="text-xs font-black text-emerald-950">
                {isAr ? `تم حفظ الفاتورة بنجاح (#${createdOrder.id})` : `Fatura başarıyla kaydedildi (#${createdOrder.id})`}
              </h4>
              <p className="text-[11px] text-emerald-700 font-bold">
                {isAr ? `المبلغ الإجمالي: ${createdOrder.totalAmount} TL` : `Toplam Tutar: ${createdOrder.totalAmount} TL`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOrderCreated(createdOrder)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
          >
            <i className="fas fa-print"></i>
            <span>{isAr ? 'عرض الفاتورة المعتمدة 📄' : 'Faturayı Görüntüle 📄'}</span>
          </button>
        </div>
      )}

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 2 Cols: Client Info & Item Adder */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* 1. Client Information Box */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                <i className="fas fa-user-edit text-amber-600"></i>
                <span>{isAr ? 'بيانات الزبون' : 'Müşteri Bilgileri'}</span>
              </h3>

              {/* Quick Select from Users DB */}
              {users.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400 font-bold hidden sm:inline">{isAr ? 'اختر عميل مسجل:' : 'Kayıtlı Müşteri:'}</span>
                  <select
                    value={selectedUserId}
                    onChange={(e) => handleSelectUser(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-amber-500"
                  >
                    <option value="">{isAr ? '-- زبون جديد / غير مسجل --' : '-- Yeni Müşteri --'}</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} {u.lastName || ''} ({u.phone || 'بدون رقم'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">
                  {isAr ? 'اسم الزبون / الشركة *' : 'Müşteri / Firma Adı *'}
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder=""
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 outline-none transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">
                  {isAr ? 'رقم الهاتف للتواصل' : 'Telefon Numarası'}
                </label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0538xxxxxxx"
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 outline-none font-mono transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-black text-slate-700">
                    {isAr ? 'العنوان / موقع المحل (اختياري)' : 'Adres / Konum (İsteğe Bağlı)'}
                  </label>
                  <button
                    type="button"
                    disabled={isDetectingLoc}
                    onClick={handleAutoDetectAddress}
                    className="text-[10px] font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1.5 cursor-pointer bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-300 shadow-xs transition"
                  >
                    <i className={`fas ${isDetectingLoc ? 'fa-spinner fa-spin text-amber-600' : 'fa-location-arrow text-amber-600'} text-[10px]`}></i>
                    <span>{isDetectingLoc ? (isAr ? 'جاري التحديد... ⏳' : 'Konum alınıyor...') : (isAr ? 'تحديد تلقائي 📍' : 'Konum Seç')}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={detailedAddress}
                  onChange={(e) => setDetailedAddress(e.target.value)}
                  placeholder={isAr ? 'مثال: مرسين - طوروسلار - حي دميرطاش' : 'Örn: Mersin - Toroslar - Demirtaş Mah.'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 outline-none transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">
                  {isAr ? 'ملاحظات الزيارة والقياسات' : 'Saha Notları / Ölçü Detayları'}
                </label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder={isAr ? 'مثال: تم أخذ المقاسات ميدانياً وتحديد الألوان' : 'Örn: Ölçüler yerinde alındı'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-800 focus:bg-white focus:border-amber-500 outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* 2. Product & Measurement Entry Box */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                <i className="fas fa-cart-plus text-amber-600"></i>
                <span>{isAr ? 'إضافة المنتجات والخدمات للفاتورة' : 'Faturaya Ürün & Hizmet Ekle'}</span>
              </h3>

              {/* Mode Toggle */}
              <div className="flex bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setAddMode('catalog')}
                  className={`px-3 py-1 rounded-xl text-xs font-black transition cursor-pointer ${
                    addMode === 'catalog' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isAr ? '🛍️ من الكتالوج' : '🛍️ Katalogdan'}
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('custom')}
                  className={`px-3 py-1 rounded-xl text-xs font-black transition cursor-pointer ${
                    addMode === 'custom' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isAr ? '📐 قياس / خدمة مخصصة' : '📐 Özel Ölçü / Hizmet'}
                </button>
              </div>
            </div>

            {/* Mode 1: Catalog Selection with Smart Search Only */}
            {addMode === 'catalog' && (() => {
              const searchLower = catalogSearch.toLowerCase().trim();
              const filteredProducts = PRODUCTS_DB.filter((p) => {
                return (
                  !searchLower ||
                  p.nameAr.toLowerCase().includes(searchLower) ||
                  p.nameTr.toLowerCase().includes(searchLower) ||
                  p.id.toLowerCase().includes(searchLower) ||
                  (typeof p.keywords === 'string' && p.keywords.toLowerCase().includes(searchLower)) ||
                  (Array.isArray(p.keywords) && p.keywords.some(k => k.toLowerCase().includes(searchLower)))
                );
              });

              const selectedProd = PRODUCTS_DB.find((p) => p.id === selectedProductId) || null;

              return (
                <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-4 text-start">
                  {/* Smart Search Bar & Select Menu */}
                  <div className="space-y-3">
                    <label className="text-xs font-black text-slate-900 flex items-center gap-2">
                      <i className="fas fa-search text-amber-500"></i>
                      <span>{isAr ? 'البحث الذكي واختيار المنتج:' : 'Akıllı Ürün Arama & Seçim:'}</span>
                    </label>

                    {/* Search Input with floating suggestions */}
                    <div className="relative">
                      <i className="fas fa-search absolute ltr:left-3.5 rtl:right-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                      <input
                        type="text"
                        placeholder={isAr ? 'ابحث بالاسم أو الكود (مثال: كروت، استكر، بروشور...)' : 'Ürün adı veya kodunda ara...'}
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl ltr:pl-10 rtl:pr-10 ltr:pr-8 rtl:pl-8 py-3 text-xs font-bold text-slate-800 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition shadow-xs"
                      />
                      {catalogSearch && (
                        <button
                          type="button"
                          onClick={() => setCatalogSearch('')}
                          className="absolute ltr:right-3.5 rtl:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1"
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      )}

                      {/* Floating Suggestions Dropdown - ONLY appears when typing */}
                      {catalogSearch.trim().length > 0 && (
                        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-amber-400 rounded-2xl shadow-xl z-30 max-h-60 overflow-y-auto p-2 space-y-1 animate-fade-in custom-scrollbar">
                          {filteredProducts.length === 0 ? (
                            <div className="p-3 text-center text-xs text-slate-500 font-bold">
                              {isAr ? 'لم يتم العثور على نتائج مطابقة' : 'Sonuç bulunamadı'}
                            </div>
                          ) : (
                            filteredProducts.slice(0, 8).map((p) => (
                              <div
                                key={p.id}
                                onClick={() => {
                                  setSelectedProductId(p.id);
                                  setCatalogCustomPrice(String(p.price || 150));
                                  setCatalogSearch('');
                                }}
                                className="p-2.5 rounded-xl hover:bg-amber-50 cursor-pointer flex items-center justify-between transition gap-2 border border-transparent hover:border-amber-200"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <img src={getProductDefaultImage(p)} alt={p.nameAr} className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0" loading="lazy" decoding="async"  width={32} height={32}/>
                                  <div className="min-w-0">
                                    <div className="text-xs font-black text-slate-800 truncate">{isAr ? p.nameAr : p.nameTr}</div>
                                    <div className="text-[10px] text-slate-400 font-mono">#{p.id}</div>
                                  </div>
                                </div>
                                <span dir="ltr" className="text-xs font-black text-amber-600 font-mono shrink-0">{p.price || 150} TL</span>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    {/* Direct Clean Select Menu */}
                    <div>
                      <select
                        value={selectedProductId}
                        onChange={(e) => {
                          setSelectedProductId(e.target.value);
                          const p = PRODUCTS_DB.find(prod => prod.id === e.target.value);
                          if (p) {
                            setCatalogCustomPrice(String(p.price || 150));
                          }
                        }}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-3 text-xs font-bold text-slate-800 outline-none focus:border-amber-500 cursor-pointer shadow-xs"
                      >
                        <option value="">
                          {isAr ? '-- اختر منتجاً من قائمة الكتالوج --' : '-- Katalogdan Ürün Seçin --'}
                        </option>
                        {filteredProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {isAr ? p.nameAr : p.nameTr} ({p.price || 150} TL)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Selected Product Configuration Panel */}
                  {selectedProd && (
                    <div className="bg-white p-4 rounded-2xl border border-amber-500/40 shadow-xs space-y-3.5 animate-fade-in">
                      <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                        <img
                          src={getProductDefaultImage(selectedProd)}
                          alt={isAr ? selectedProd.nameAr : selectedProd.nameTr}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0" loading="lazy" decoding="async"  width={48} height={48}/>
                        <div className="flex-1 min-w-0">
                          <span className="text-[10px] font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            {isAr ? 'المنتج المحدد' : 'Seçilen Ürün'}
                          </span>
                          <h4 className="text-xs sm:text-sm font-black text-slate-900 truncate mt-0.5">
                            {isAr ? selectedProd.nameAr : selectedProd.nameTr}
                          </h4>
                          <span className="text-[11px] font-extrabold text-slate-500">
                            {isAr ? 'السعر الافتراضي:' : 'Birim Fiyat:'} <span dir="ltr" className="text-emerald-600 font-mono font-black inline-block">{selectedProd.price || 150} TL</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedProductId('')}
                          className="text-slate-400 hover:text-red-500 text-xs p-1"
                          title={isAr ? 'إلغاء التحديد' : 'Kaldır'}
                        >
                          <i className="fas fa-times-circle text-base"></i>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {/* Quantity Counter */}
                        <div>
                          <label className="block text-[11px] font-black text-slate-700 mb-1">
                            {isAr ? 'الكمية المطلوبة:' : 'Adet:'}
                          </label>
                          <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                            <button
                              type="button"
                              onClick={() => setCatalogQty(Math.max(1, catalogQty - 1))}
                              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={catalogQty}
                              onChange={(e) => setCatalogQty(parseInt(e.target.value) || 1)}
                              className="w-full text-center bg-transparent py-2 text-xs font-black font-mono text-slate-900 outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setCatalogQty(catalogQty + 1)}
                              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Custom Price Override */}
                        <div>
                          <label className="block text-[11px] font-black text-slate-700 mb-1">
                            {isAr ? 'تعديل سعر الوحدة (اختياري TL):' : 'Özel Fiyat (TL):'}
                          </label>
                          <input
                            type="number"
                            placeholder={`${selectedProd.price || 150} TL`}
                            value={catalogCustomPrice}
                            onChange={(e) => setCatalogCustomPrice(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-900 outline-none focus:border-amber-500"
                          />
                        </div>

                        {/* Special Note */}
                        <div>
                          <label className="block text-[11px] font-black text-slate-700 mb-1">
                            {isAr ? 'ملاحظة خاصة بالقطعة:' : 'Özel Not:'}
                          </label>
                          <input
                            type="text"
                            placeholder={isAr ? 'مثال: سلوفان لميع، قص ليزر' : 'Örn: Parlak selefonlu'}
                            value={catalogNote}
                            onChange={(e) => setCatalogNote(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>

                      {/* Add Button */}
                      <button
                        type="button"
                        onClick={handleAddCatalogItem}
                        className="w-full bg-slate-900 hover:bg-amber-600 text-white font-black text-xs py-3.5 rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer group"
                      >
                        <i className="fas fa-plus-circle text-amber-400 group-hover:text-white text-sm"></i>
                        <span>
                          {isAr
                            ? `إضافة "${selectedProd.nameAr}" للفاتورة (${
                                (parseFloat(catalogCustomPrice) || selectedProd.price || 150) * catalogQty
                              } TL)`
                            : 'Ürünü Faturaya Ekle'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Mode 2: Custom Field Service / Measurements */}
            {addMode === 'custom' && (
              <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 relative">
                    <label className="block text-[11px] font-black text-amber-900 mb-1">
                      {isAr ? 'اسم المنتج / الخدمة الميدانية *' : 'Özel Ürün / Hizmet Adı *'}
                    </label>
                    <input
                      type="text"
                      placeholder={isAr ? 'مثال: لوحة أكرليك نيون مضاءة + تركيب' : 'Örn: Işıklı Pleksi Tabela'}
                      value={customName}
                      onFocus={() => setShowCustomSuggestions(true)}
                      onBlur={() => {
                        // Small timeout to allow clicking a suggestion before closing
                        setTimeout(() => setShowCustomSuggestions(false), 250);
                      }}
                      onChange={(e) => setCustomName(e.target.value)}
                      className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                    />

                    {/* Autocomplete Suggestions Dropdown */}
                    {showCustomSuggestions && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-amber-300 rounded-2xl shadow-xl z-50 max-h-56 overflow-y-auto p-2 space-y-1 animate-fade-in custom-scrollbar text-start">
                        <div className="text-[10px] text-slate-400 font-bold px-2 py-1 border-b border-slate-100 flex justify-between items-center">
                          <span>{isAr ? '💡 مساعد الخيارات السريعة:' : '💡 Akıllı Asistan Önerileri:'}</span>
                          <span className="text-[11px] bg-amber-50 text-amber-700 px-1.5 py-0.2 rounded font-extrabold">{isAr ? 'مقترحات' : 'Öneriler'}</span>
                        </div>
                        {(() => {
                          const q = customName.toLowerCase().trim();
                          const filtered = q === '' 
                            ? COMMON_SUGGESTIONS 
                            : COMMON_SUGGESTIONS.filter(item => 
                                item.nameAr.toLowerCase().includes(q) || 
                                item.nameTr.toLowerCase().includes(q)
                              );

                          if (filtered.length === 0) {
                            return (
                              <div className="p-3 text-center text-[11px] text-slate-500 font-bold">
                                {isAr ? 'لم يتم العثور على نتائج، تابع الكتابة...' : 'Sonuç bulunamadı'}
                              </div>
                            );
                          }

                          return filtered.map((s, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onMouseDown={() => {
                                setCustomName(isAr ? s.nameAr : s.nameTr);
                                if (s.price) setCustomPrice(String(s.price));
                                if (s.width) setCustomWidth(String(s.width));
                                if (s.height) setCustomHeight(String(s.height));
                                setShowCustomSuggestions(false);
                              }}
                              className="w-full text-start p-2 rounded-xl hover:bg-amber-50/70 cursor-pointer flex items-center justify-between transition gap-2 border border-transparent hover:border-amber-100"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-black text-slate-800 truncate">
                                  {isAr ? s.nameAr : s.nameTr}
                                </div>
                                {s.width && s.height && (
                                  <div className="text-[11px] text-amber-600 font-bold font-mono">
                                    📐 {s.width}×{s.height} cm ({(s.width * s.height / 10000).toFixed(2)} m²)
                                  </div>
                                )}
                              </div>
                              {s.price && (
                                <span dir="ltr" className="text-[10px] font-black text-emerald-600 font-mono bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 shrink-0 inline-block">
                                  {s.price} TL
                                </span>
                              )}
                            </button>
                          ));
                        })()}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-amber-900 mb-1">
                      {customWidth && customHeight 
                        ? (isAr ? 'سعر المتر المربع (TL) *' : 'Metrekare Fiyatı (TL) *')
                        : (isAr ? 'السعر الافرادي (TL) *' : 'Birim Fiyat (TL) *')
                      }
                    </label>
                    <input
                      type="number"
                      placeholder="0.00"
                      value={customPrice}
                      onChange={(e) => setCustomPrice(e.target.value)}
                      className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-800 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-black text-amber-900 mb-1">
                      {isAr ? 'العرض (سم):' : 'Genişlik (cm):'}
                    </label>
                    <input
                      type="number"
                      placeholder="120"
                      value={customWidth}
                      onChange={(e) => setCustomWidth(e.target.value)}
                      className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-800 outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-amber-900 mb-1">
                      {isAr ? 'الارتفاع (سم):' : 'Yükseklik (cm):'}
                    </label>
                    <input
                      type="number"
                      placeholder="80"
                      value={customHeight}
                      onChange={(e) => setCustomHeight(e.target.value)}
                      className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-800 outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-amber-900 mb-1">
                      {isAr ? 'الكمية:' : 'Adet:'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={customQty || ''}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setCustomQty(isNaN(val) ? 0 : Math.max(0, val));
                      }}
                      onBlur={() => {
                        if (!customQty || customQty < 1) setCustomQty(1);
                      }}
                      className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-800 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {/* Real-time Calculation Helper Info Badge */}
                {customWidth && customHeight && customPrice && (
                  <div className="bg-amber-100/60 border border-amber-300 rounded-xl p-2.5 text-[11px] text-amber-900 font-bold space-y-1 animate-fade-in text-start">
                    <div className="flex items-center gap-1.5 text-amber-800">
                      <i className="fas fa-calculator text-amber-600"></i>
                      <span>{isAr ? 'تفاصيل الحساب التلقائي بالمتر المربع:' : 'Otomatik Metrekare Hesabı Detayları:'}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[10px] bg-white/70 p-2 rounded-lg font-mono">
                      <div>
                        <span className="block text-slate-400 font-sans text-[11px]">{isAr ? 'المساحة الإجمالية' : 'Toplam Alan'}</span>
                        <span className="font-extrabold text-slate-800">{(parseFloat(customWidth) * parseFloat(customHeight) / 10000).toFixed(2)} m²</span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-sans text-[11px]">{isAr ? 'سعر المتر' : 'M² Fiyatı'}</span>
                        <span dir="ltr" className="font-extrabold text-slate-800">{customPrice} TL</span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-sans text-[11px]">{isAr ? 'الكمية' : 'Adet'}</span>
                        <span className="font-extrabold text-slate-800">x{customQty}</span>
                      </div>
                      <div className="bg-amber-600/15 rounded px-1.5 py-0.5 border border-amber-600/20">
                        <span className="block text-amber-700 font-sans text-[11px]">{isAr ? 'السعر الإجمالي' : 'Toplam Tutar'}</span>
                        <span dir="ltr" className="font-black text-amber-950">{getCustomItemCalculatedPrice()} TL</span>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-black text-amber-900 mb-1">
                    {isAr ? 'تفاصيل ومواصفات إضافية:' : 'Ek Detaylar:'}
                  </label>
                  <input
                    type="text"
                    placeholder={isAr ? 'مثال: وجهين، شريط إضاءة LED أبيض مع محول 12V' : 'Örn: Çift taraflı LED trafolu'}
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAddCustomItem}
                  className="w-full bg-amber-600 hover:bg-amber-700 text-white font-black text-xs py-2.5 rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  <i className="fas fa-plus-circle text-white"></i>
                  <span>
                    {isAr 
                      ? `إضافة الخدمة الميدانية بقيمة (${getCustomItemCalculatedPrice()} TL)` 
                      : `Özel Ölçülü Hizmeti Ekle (${getCustomItemCalculatedPrice()} TL)`
                    }
                  </span>
                </button>
              </div>
            )}

            {/* Added Items List Table */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <div className="bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700 flex justify-between items-center">
                <span>{isAr ? 'قائمة المنتجات المضافة بالفاتورة:' : 'Eklenen Ürünler:'}</span>
                <span className="text-[11px] font-mono bg-white px-2 py-0.5 rounded text-slate-600 border border-slate-200">
                  {items.length} {isAr ? 'عنصر' : 'öğe'}
                </span>
              </div>

              {items.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <i className="fas fa-box-open text-3xl text-slate-300"></i>
                  <p className="text-xs text-slate-400">
                    {isAr ? 'لم تقم بإضافة أي منتج للطلب بعد' : 'Henüz ürün eklenmedi'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {items.map((item, idx) => (
                    <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition">
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center text-[10px] font-black shrink-0">
                          {idx + 1}
                        </span>
                        <div>
                          <h4 className="font-extrabold text-xs text-slate-800">{item.productName}</h4>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 font-bold mt-0.5">
                            <span dir="ltr">{item.quantity} × {Number((item.price / item.quantity).toFixed(2))} TL</span>
                            {item.width && item.height && (
                              <span className="text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded font-mono">
                                📐 {item.width}x{item.height}cm
                              </span>
                            )}
                            {item.note && (
                              <span className="text-slate-400 italic">({item.note})</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span dir="ltr" className="font-black text-xs text-slate-900 font-mono inline-block">
                          {item.price} TL
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-50 flex items-center justify-center transition cursor-pointer"
                          title={isAr ? 'حذف' : 'Sil'}
                        >
                          <i className="fas fa-trash-alt text-xs"></i>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

        </div>

        {/* Right 1 Col: Totals, Cash Discounts & Action */}
        <div className="space-y-6">
          
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-5 sticky top-20">
            <h3 className="font-black text-slate-800 text-sm border-b border-slate-100 pb-3 flex items-center gap-2">
              <i className="fas fa-calculator text-amber-600"></i>
              <span>{isAr ? 'الحساب الإجمالي وطريقة الدفع' : 'Ödeme & Toplam Hesap'}</span>
            </h3>

            {/* Service / Price Mode Settings */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black text-slate-700">
                {isAr ? 'رسوم الخدمة أو النسبة الإضافية:' : 'Ek Ücret Durumu:'}
              </label>
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setTaxMode('none')}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    taxMode === 'none' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {isAr ? 'سعر عادي' : 'Standart'}
                </button>
                <button
                  type="button"
                  onClick={() => setTaxMode('included')}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    taxMode === 'included' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {isAr ? 'السعر الصافي' : 'Net'}
                </button>
                <button
                  type="button"
                  onClick={() => setTaxMode('add10')}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    taxMode === 'add10' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {isAr ? '+ 10% خدمة' : '+ %10 Hizmet'}
                </button>
              </div>
            </div>

            {/* Cash Discount */}
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">
                {isAr ? 'خصم كاش مباشر (TL):' : 'Nakit İndirimi (TL):'}
              </label>
              <input
                type="number"
                min={0}
                value={cashDiscount || ''}
                onChange={(e) => setCashDiscount(parseFloat(e.target.value) || 0)}
                placeholder="0 TL"
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2 text-xs font-bold font-mono text-emerald-600 focus:bg-white focus:border-emerald-500 outline-none transition"
              />
            </div>

            {/* Payment Method Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-black text-slate-700">
                {isAr ? 'طريقة دفع الحساب:' : 'Ödeme Tipi:'}
              </label>
              <div className="space-y-1.5">
                <label className={`flex items-center justify-between p-2.5 rounded-2xl border text-xs font-bold cursor-pointer transition ${
                  paymentMethod === 'cash' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="posPayment"
                      checked={paymentMethod === 'cash'}
                      onChange={() => setPaymentMethod('cash')}
                      className="accent-emerald-600"
                    />
                    <span>💵 {isAr ? 'مدفوع كاش بالكامل (نقدي)' : 'Nakit Ödendi'}</span>
                  </div>
                </label>

                <label className={`flex items-center justify-between p-2.5 rounded-2xl border text-xs font-bold cursor-pointer transition ${
                  paymentMethod === 'deposit' ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="posPayment"
                      checked={paymentMethod === 'deposit'}
                      onChange={() => setPaymentMethod('deposit')}
                      className="accent-amber-600"
                    />
                    <span>💳 {isAr ? 'عربون كاش + الباقي عند الاستلام' : 'Kapora + Kalan Teslimde'}</span>
                  </div>
                </label>

                {paymentMethod === 'deposit' && (
                  <div className="ps-6 rtl:pr-6 pt-1">
                    <input
                      type="number"
                      value={depositAmount || ''}
                      onChange={(e) => setDepositAmount(parseFloat(e.target.value) || 0)}
                      placeholder={isAr ? 'مقدار العربون المدفوع (TL)' : 'Ödenen Kapora Tutarı (TL)'}
                      className="w-full bg-white border border-amber-300 rounded-xl px-3 py-1.5 text-xs font-bold font-mono text-amber-800 outline-none"
                    />
                  </div>
                )}

                <label className={`flex items-center justify-between p-2.5 rounded-2xl border text-xs font-bold cursor-pointer transition ${
                  paymentMethod === 'transfer' ? 'bg-blue-50 border-blue-300 text-slate-900' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="posPayment"
                      checked={paymentMethod === 'transfer'}
                      onChange={() => setPaymentMethod('transfer')}
                      className="accent-blue-600"
                    />
                    <span>🏦 {isAr ? 'حوالة بنكية / بوسطة' : 'Banka Havalesi / EFT'}</span>
                  </div>
                </label>
              </div>
            </div>

            {/* Financial Summary */}
            <div className="bg-slate-50 p-4 rounded-2xl space-y-2 text-xs border border-slate-200/80">
              <div className="flex justify-between text-slate-500 font-bold">
                <span>{isAr ? 'المجموع الفرعي:' : 'Ara Toplam:'}</span>
                <span dir="ltr" className="font-mono text-slate-800">{subtotal} TL</span>
              </div>

              {taxAmount > 0 && (
                <div className="flex justify-between text-slate-500 font-bold">
                  <span>{isAr ? 'رسوم خدمة (10%):' : 'Hizmet Bedeli (%10):'}</span>
                  <span dir="ltr" className="font-mono text-slate-800">+{taxAmount} TL</span>
                </div>
              )}

              {discountVal > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>{isAr ? 'خصم الكاش:' : 'Nakit İndirimi:'}</span>
                  <span dir="ltr" className="font-mono">-{discountVal} TL</span>
                </div>
              )}

              <div className="border-t border-slate-200 pt-2 flex justify-between items-center text-slate-900 font-black">
                <span className="text-sm">{isAr ? 'المبلغ الإجمالي:' : 'Genel Toplam:'}</span>
                <span dir="ltr" className="text-lg font-mono text-amber-600">{finalTotal} TL</span>
              </div>
            </div>

            {posError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2">
                <span>⚠️ {posError}</span>
                <button type="button" onClick={() => setPosError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">✕</button>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="button"
              disabled={isSaving}
              onClick={handleCreateOrder}
              className="w-full bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-black text-xs py-3.5 px-4 rounded-2xl shadow-lg hover:shadow-xl transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <i className="fas fa-spinner fa-spin text-sm"></i>
                  <span>{isAr ? 'جاري تثبيت الطلب وحفظ الفاتورة...' : 'Kaydediliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-file-invoice-dollar text-sm"></i>
                  <span>{isAr ? 'إصدار وتأكيد الفاتورة الشخصية 📄' : 'Kişisel Faturayı Onayla & Oluştur 📄'}</span>
                </>
              )}
            </button>

            {/* Created Order Actions */}
            {createdOrder && (
              <div className="pt-2 border-t border-slate-100 text-center space-y-2 animate-scale-up">
                <div className="bg-emerald-50 text-emerald-800 text-xs font-bold p-2.5 rounded-xl border border-emerald-200">
                  🎉 {isAr ? `تم حفظ الفاتورة للطلب #${createdOrder.id} بنجاح في المنصة!` : `Fatura #${createdOrder.id} oluşturuldu!`}
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs py-2.5 px-3 rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <i className="fas fa-print text-sm text-amber-400"></i>
                  <span>{isAr ? 'طباعة الفاتورة الإلكترونية مباشرة 🖨️' : 'Faturayı Doğrudan Yazdır 🖨️'}</span>
                </button>
              </div>
            )}

          </div>

        </div>

      </div>

    </div>
  );
};

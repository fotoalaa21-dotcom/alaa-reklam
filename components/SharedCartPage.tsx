import React, { useEffect, useState } from 'react';
import { Lang, SharedCollection, CartItem } from '../types';
import { getSharedCollectionFromFirestore } from '../firebaseService';
import { CONTACT_INFO } from '../constants';
import { getSafeImageSrc } from '../utils/productImageHelper';

interface SharedCartPageProps {
  lang: Lang;
  collectionId: string;
  setPage: (p: string) => void;
  addToCart: (item: CartItem) => void;
  setCart?: React.Dispatch<React.SetStateAction<CartItem[]>>;
}

export const SharedCartPage: React.FC<SharedCartPageProps> = ({
  lang,
  collectionId,
  setPage,
  addToCart,
  setCart,
}) => {
  const isAr = lang === 'ar';
  const [collectionData, setCollectionData] = useState<SharedCollection | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);
  const [addedToast, setAddedToast] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    async function fetchCollection() {
      if (!collectionId) {
        setLoading(false);
        setError(true);
        return;
      }
      setLoading(true);
      try {
        const data = await getSharedCollectionFromFirestore(collectionId);
        if (isMounted) {
          if (data) {
            setCollectionData(data);
          } else {
            setError(true);
          }
          setLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          setError(true);
          setLoading(false);
        }
      }
    }
    fetchCollection();
    return () => {
      isMounted = false;
    };
  }, [collectionId]);

  const handleAddAllToCart = () => {
    if (!collectionData || !collectionData.items || collectionData.items.length === 0) return;

    if (setCart) {
      setCart(prevCart => {
        const newCart = [...prevCart];
        collectionData.items.forEach(newItem => {
          const existingIdx = newCart.findIndex(
            ci => ci.productId === newItem.productId && ci.variantName === newItem.variantName
          );
          if (existingIdx > -1) {
            const currentQty = newCart[existingIdx].quantity || 1;
            const updatedQty = currentQty + (newItem.quantity || 1);
            const unitPrice = (newCart[existingIdx].price || 0) / currentQty;
            newCart[existingIdx] = {
              ...newCart[existingIdx],
              quantity: updatedQty,
              price: Math.round(unitPrice * updatedQty),
              selected: true
            };
          } else {
            newCart.push({
              ...newItem,
              id: 'cart_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
              selected: true
            });
          }
        });
        return newCart;
      });
    } else {
      collectionData.items.forEach(item => addToCart(item));
    }

    setAddedToast(true);
    setTimeout(() => {
      setPage('cart-page');
    }, 1200);
  };

  const handleWhatsAppInquiry = () => {
    if (!collectionData) return;
    const shareText = isAr 
      ? `مرحباً، أستفسر عن المجموعة: *${collectionData.name}* المرسلة من *${collectionData.creatorName}*.\nرابط العرض: ${window.location.href}`
      : `Merhaba, *${collectionData.creatorName}* tarafından gönderilen *${collectionData.name}* koleksiyonu hakkında bilgi almak istiyorum.\nLink: ${window.location.href}`;
    window.open(`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(shareText)}`, '_blank');
  };

  if (loading) {
    return (
      <div className="container mx-auto max-w-4xl px-4 py-16 flex flex-col items-center justify-center min-h-[400px] text-center">
        <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-sm font-black text-slate-700">
          {isAr ? 'جاري تحميل المجموعة...' : 'Koleksiyon yükleniyor...'}
        </p>
      </div>
    );
  }

  if (error || !collectionData) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center text-2xl mx-auto shadow-2xs">
          <i className="fas fa-folder-open"></i>
        </div>
        <h2 className="text-lg font-black text-slate-900">
          {isAr ? 'المجموعة غير موجودة أو تم حذفها' : 'Koleksiyon bulunamadı veya silindi'}
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          {isAr 
            ? 'تأكد من صحة الرابط أو اطلب من الشخص الذي شاركه معك إرسال الرابط الجديد.' 
            : 'Lütfen bağlantıyı kontrol edin veya paylaşan kişiden tekrar göndermesini isteyin.'}
        </p>
        <button
          onClick={() => setPage('shop')}
          className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs px-6 py-3 rounded-xl shadow-md transition cursor-pointer"
        >
          {isAr ? 'تصفح المتجر 🛍️' : 'Mağazayı İncele 🛍️'}
        </button>
      </div>
    );
  }

  const totalItemCount = collectionData.items.reduce((sum, i) => sum + (i.quantity || 1), 0);
  const totalAmount = collectionData.items.reduce((sum, i) => sum + (i.price || 0), 0);

  return (
    <div className="container mx-auto max-w-3xl px-3 sm:px-4 py-6 sm:py-10 font-sans pb-28 md:pb-12 text-start">
      
      {/* Toast Notification */}
      {addedToast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white font-black text-xs px-6 py-3 rounded-2xl shadow-2xl z-[6000] flex items-center gap-2 animate-bounce">
          <i className="fas fa-check-circle text-base"></i>
          <span>{isAr ? 'تمت إضافة جميع منتجات المجموعة إلى سلتك بنجاح!' : 'Tüm koleksiyon ürünleri sepetinize eklendi!'}</span>
        </div>
      )}

      {/* Hero Branding Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-3xl p-5 sm:p-7 shadow-xl relative overflow-hidden mb-6">
        <div className="absolute top-0 end-0 -translate-y-6 translate-x-6 w-32 h-32 bg-orange-500/10 rounded-full blur-2xl pointer-events-none"></div>
        
        <div className="relative z-10 space-y-3">
          
          {/* Badge: Shared by ... */}
          <div className="inline-flex items-center gap-2 bg-orange-500/20 border border-orange-500/40 text-orange-400 font-extrabold text-[11px] px-3 py-1 rounded-full">
            <i className="fas fa-user-circle"></i>
            <span>{isAr ? `شاركة معك: ${collectionData.creatorName}` : `Paylaşan: ${collectionData.creatorName}`}</span>
          </div>

          {/* Collection Title */}
          <h1 className="text-xl sm:text-2xl font-black leading-snug tracking-tight text-white">
            {collectionData.name}
          </h1>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 font-medium pt-1 border-t border-slate-700/60">
            <span className="flex items-center gap-1.5">
              <i className="fas fa-box text-orange-400"></i>
              {isAr ? `${collectionData.items.length} منتجات (${totalItemCount} قطعة)` : `${collectionData.items.length} ürün (${totalItemCount} adet)`}
            </span>
            <span className="flex items-center gap-1.5 font-mono text-orange-400 font-black text-sm">
              <i className="fas fa-tag"></i>
              {totalAmount.toLocaleString('en-US')}{''} TL
            </span>
            <span className="text-[10px] text-slate-400 ms-auto">
              {new Date(collectionData.createdAt).toLocaleDateString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR')}
            </span>
          </div>

        </div>
      </div>

      {/* Main Content Area */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:p-6 space-y-4 mb-6">
        
        <h2 className="text-xs font-black uppercase text-slate-400 tracking-wider flex items-center gap-2 border-b border-slate-100 pb-2">
          <i className="fas fa-list-ul text-orange-500"></i>
          <span>{isAr ? 'قائمة المنتجات المحددة في هذه المجموعة' : 'Koleksiyondaki Ürün Listesi'}</span>
        </h2>

        <div className="space-y-3">
          {collectionData.items.map((item, idx) => (
            <div 
              key={item.id || idx}
              className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 flex items-center gap-3.5 hover:border-slate-300 transition"
            >
              <img 
                src={getSafeImageSrc(item.image)} 
                alt={item.productName} 
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-slate-200/90 shrink-0 bg-white" loading="lazy" decoding="async"  width={64} height={64}/>

              <div className="flex-1 min-w-0 space-y-1">
                <h3 className="text-xs sm:text-sm font-black text-slate-800 truncate">
                  {item.productName}
                </h3>

                {item.variantName && (
                  <p className="text-[11px] font-bold text-slate-500">
                    {item.variantName} {item.width && item.height ? `(${item.width}×${item.height} cm)` : ''}
                  </p>
                )}

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-500 font-medium text-[11px]">
                    {isAr ? `الكمية: ${item.quantity}` : `Adet: ${item.quantity}`}
                  </span>
                  <span className="font-black text-orange-600 font-mono text-sm">
                    {(item.price || 0).toLocaleString('en-US')}{''} TL
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Summary Footer */}
        <div className="bg-slate-100/80 rounded-2xl p-4 flex items-center justify-between border border-slate-200/80 font-sans">
          <div>
            <p className="text-[10px] text-slate-400 font-medium uppercase">{isAr ? 'إجمالي قيمة العرض' : 'Toplam Teklif Tutarı'}</p>
            <p dir="ltr" className="text-lg font-black text-slate-900 font-mono">{totalAmount.toLocaleString('en-US')}{''} TL</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage('contact')}
              className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center text-base hover:bg-blue-700 transition cursor-pointer shadow-xs"
              title={isAr ? 'استفسار والدعم المباشر' : 'Canlı Destek'}
            >
              <i className="fas fa-headset"></i>
            </button>
          </div>
        </div>

      </div>

      {/* Main Call to Action: Add All to My Cart */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={handleAddAllToCart}
          className="w-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white font-black text-sm py-4 px-6 rounded-2xl shadow-xl shadow-orange-500/20 flex items-center justify-center gap-3 transition cursor-pointer active:scale-98"
        >
          <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-xs">
            <i className="fas fa-cart-plus"></i>
          </div>
          <span>{isAr ? 'إضافة هذه المجموعة بالكامل إلى سلتي 🛒' : 'Bu Koleksiyonu Sepetime Ekle 🛒'}</span>
        </button>

        <p className="text-[11px] text-slate-400 text-center font-medium">
          {isAr 
            ? 'سيتم نسخ جميع المنتجات والكميات المحددة إلى سلتك مباشرة لتأكيد الطلب.' 
            : 'Tüm ürünler ve seçilen adetler doğrudan sepetinize eklenecektir.'}
        </p>
      </div>

    </div>
  );
};

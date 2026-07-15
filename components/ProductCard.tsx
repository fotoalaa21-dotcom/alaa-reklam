
import React from 'react';
import { Lang, Product, CartItem, User } from '../types';
import { getProductRatingData } from '../ratings';

interface ProductCardProps {
  product: Product;
  lang: Lang;
  onOpenModal: (p: Product) => void;
  onOpenOptionModal?: (p: Product) => void;
  isFavorite?: boolean;
  toggleFavorite?: (id: string) => void;
  addToCart?: (item: CartItem) => void;
  currentUser?: User | null;
}

const ProductCard: React.FC<ProductCardProps> = ({ product, lang, onOpenModal, onOpenOptionModal, isFavorite = false, toggleFavorite, addToCart, currentUser }) => {
  const [ratingData, setRatingData] = React.useState(() => getProductRatingData(product.id, lang));
  const requiresSpecs = (product.variants && product.variants.length > 0) || product.pricingMode === 'area';

  React.useEffect(() => {
    const handleUpdate = () => {
      setRatingData(getProductRatingData(product.id, lang));
    };
    window.addEventListener('rating-updated', handleUpdate);
    return () => {
      window.removeEventListener('rating-updated', handleUpdate);
    };
  }, [product.id, lang]);

  // Calculate price display
  let priceDisplay = '';
  let basePrice = 0;

  if (product.variants && product.variants.some(v => v.price)) {
    const prices = product.variants.map(v => v.price).filter((p): p is number => p !== undefined);
    if (prices.length > 0) {
      basePrice = Math.min(...prices);
      priceDisplay = lang === 'ar' ? `${basePrice} TL يبدأ` : `${basePrice} TL Başlıyor`;
    }
  } else if (product.price) {
    basePrice = product.price;
    priceDisplay = `${product.price} TL`;
  }

  // --- Smart Badge Logic (Expanded Strategy) ---

  // 1. 🔥 Best Sellers (High Volume / Daily Use)
  const bestSellerIds = [
    'CYP',          // Eco Card
    'BRO-A5',       // Flyer A5
    'ROLLUP',       // Rollup Banner
    'LBL-PAPER',    // Paper Stickers
    'PRO-PEN',      // Pens
    'BAG-KRAFT',    // Kraft Bags
    'PAPER-BAG',    // Paper Bags (Added)
    'WIPES',        // Wet Wipes
    'STICK-SUGAR',  // Sugar Sticks
    'MUG',          // Mugs
    'STAMP',        // Stamps
    'RECEIPT',      // Invoices
    'YELKEN-SERIES' // Flags
  ];
  const isBestseller = bestSellerIds.includes(product.id) || product.note?.includes('الأكثر');

  // 2. ⭐ Advantage/Featured (High Value / Luxury / Special Offers)
  const advantageIds = [
    'NFC-CARD',     // NFC Card
    'VIP',          // VIP Card
    'BOX-CUSTOM',   // Custom Boxes
    'NEON-CUST',    // Neon Signs
    'KHT-SERIES',   // 3D Letters (Added)
    'LB-SERIES',    // Lightbox
    'O-SEK',        // Thick Card
    'EPX-NAME',     // Epoxy Name
    'PLAQUE',       // Plaques
    'DSG-ID',       // Full Identity
    'LOGO',         // Logo Design (Added)
    'WIPES-OFFER'   // Wipes Offer
  ];
  const isAdvantage = advantageIds.includes(product.id);

  // 3. ✨ New Arrivals (Tech / Trends / Modern Decor)
  const newIds = [
    'DTF-UV',       // UV DTF Stickers (Trend)
    'WALL-3D',      // 3D Wallpaper
    'DIG-ADS',      // Digital Ads
    'EPX-CAR',      // Epoxy Car
    'NFC-CARD',     // NFC is also New/Tech
    'SMART-CARD',
    'DEC-MAR',      // Marble PVC
    'MENU',         // Menu (New Designs)
    'INVIT'         // Wedding Invitations
  ];
  const isNew = newIds.includes(product.id);

  // 4. 🚚 Free Shipping Logic (Bottom Strip)
  // Rule: Price > 3000 TL AND NOT Heavy/Bulky Category
  // Excluded Categories: Signs(2), Rigid(4), Stands(6), Billboard(7), Install(26)
  const heavyCategories = [2, 4, 6, 7, 26];
  const isFreeShipping = (basePrice >= 3000 && !heavyCategories.includes(product.catId)) || product.id === 'NFC-CARD';

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.src = "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa";
    e.currentTarget.onerror = null; 
  };

  return (
    <div 
      onClick={() => onOpenModal(product)}
      className="bg-white rounded-lg md:rounded-xl shadow-sm hover:shadow-xl transition-all duration-300 border border-gray-100 cursor-pointer group overflow-hidden flex flex-col h-full product-card relative"
    >
      {/* Top Left Badges (Stacked with nice spacing) */}
      <div className="absolute top-2 left-2 z-20 flex flex-col gap-1.5 items-start">
        {isNew && (
            <div className="bg-gradient-to-r from-cyan-500 to-blue-500 text-white text-[10px] font-bold px-2 py-1 rounded-r-full rounded-tl-full shadow-md flex items-center gap-1 animate-fade-in ring-1 ring-white/50">
                <i className="fas fa-sparkles text-yellow-200 text-xs"></i>
                {lang === 'ar' ? 'وصل حديثاً' : 'Yeni'}
            </div>
        )}
        {isAdvantage && (
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-[10px] font-bold px-2 py-1 rounded-r-full rounded-tl-full shadow-md flex items-center gap-1 animate-fade-in ring-1 ring-white/50">
                <i className="fas fa-star text-yellow-300 text-xs"></i>
                {lang === 'ar' ? 'منتج مميز' : 'Fırsat Ürünü'}
            </div>
        )}
        {isBestseller && (
            <div className="bg-gradient-to-r from-orange-500 to-red-500 text-white text-[10px] font-bold px-2 py-1 rounded-r-full rounded-tl-full shadow-md flex items-center gap-1 animate-fade-in ring-1 ring-white/50">
                <i className="fas fa-fire-alt text-yellow-200 text-xs"></i>
                {lang === 'ar' ? 'الأكثر مبيعاً' : 'Çok Satan'}
            </div>
        )}
      </div>

      {/* Favorite Heart Button */}
      <button 
        onClick={(e) => {
            e.stopPropagation(); // Stop click from opening modal
            toggleFavorite && toggleFavorite(product.id);
        }}
        className={`absolute top-2 right-2 w-9 h-9 rounded-full flex items-center justify-center shadow-md z-30 transition transform hover:scale-110 active:scale-95 border ${isFavorite ? 'bg-white text-rose-600 border-rose-200' : 'bg-white text-slate-600 hover:text-rose-500 border-slate-200/90 hover:bg-slate-50'}`}
      >
        <i className={`${isFavorite ? 'fas' : 'far'} fa-heart text-lg ${isFavorite ? 'animate-bounce-slow text-rose-600' : 'text-slate-500'}`}></i>
      </button>



      {/* Image Container */}
      <div className="relative h-48 md:h-60 overflow-hidden bg-slate-100 group-hover:opacity-95 transition">
        {/* Real life stock photo (at full brightness and opacity) */}
        <img 
          src={product.image} 
          alt={product.id} 
          onError={handleImageError}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover group-hover:scale-105 transition duration-700 select-none opacity-100" 
        />

        {/* Floating Accent Shadow Mask */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/20 via-transparent to-transparent z-20 pointer-events-none"></div>
        
        {/* Bottom Grey Strip */}
        {isFreeShipping ? (
            <div className="absolute bottom-0 left-0 w-full bg-slate-900/90 backdrop-blur-sm text-white text-[10px] md:text-xs font-bold text-center py-1.5 z-30 shadow-sm flex items-center justify-center gap-1 border-t border-white/5">
                <i className="fas fa-truck text-cyan-400"></i>
                {lang === 'ar' ? 'شحن مجاني' : 'Kargo Bedava'}
            </div>
        ) : (
             <div className="absolute bottom-0 left-0 w-full bg-blue-600/95 backdrop-blur-sm text-white text-[10px] md:text-xs font-bold text-center py-1.5 z-30 opacity-0 group-hover:opacity-100 transition duration-300 translate-y-full group-hover:translate-y-0 flex items-center justify-center gap-1">
                <i className="fas fa-eye text-white animate-pulse"></i>
                {lang === 'ar' ? 'شاهد التفاصيل والقياسات' : 'Detayları ve Ölçüleri Gör'}
             </div>
        )}
      </div>
      
      {/* Content Container */}
      <div className="p-3 md:p-4 flex flex-col flex-grow">
        <h3 className="font-bold text-gray-800 text-sm md:text-base mb-1 leading-tight group-hover:text-blue-600 transition line-clamp-2 h-10 flex items-center">
          {lang === 'ar' ? product.nameAr : product.nameTr}
        </h3>
        
        <div className="mt-auto pt-3 flex flex-col gap-2.5 border-t border-gray-50">
          <div className="flex justify-between items-center">
            <span className="text-xs text-gray-400 font-bold">
              {product.pricingMode === 'area' ? (lang === 'ar' ? 'حسب القياس' : 'Ölçüye Göre') : (lang === 'ar' ? 'سعر القطعة' : 'Birim Fiyatı')}
            </span>
            <span className="text-base md:text-lg font-black text-blue-700">{priceDisplay}</span>
          </div>
          
          {requiresSpecs ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (onOpenOptionModal) {
                  onOpenOptionModal(product);
                } else {
                  onOpenModal(product);
                }
              }}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-all duration-300 flex items-center justify-center gap-1.5 shadow-xs hover:shadow-md cursor-pointer animate-fade-in"
            >
              <i className="fas fa-shopping-basket text-xs"></i>
              <span>{lang === 'ar' ? 'أضف منتج 🛒' : 'Ürün Ekle 🛒'}</span>
            </button>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (addToCart && product?.id) {
                  addToCart({
                    id: (product.id || "") + "_" + Date.now(),
                    productId: product.id || "",
                    productName: lang === 'ar' ? (product.nameAr || "منتج") : (product.nameTr || "Ürün"),
                    price: typeof product.price === 'number' ? product.price : 0,
                    quantity: 1,
                    image: product.image || ""
                  });
                }
              }}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-3 rounded-lg text-xs transition-all duration-300 flex items-center justify-center gap-1.5 shadow-xs hover:shadow-md cursor-pointer"
            >
              <i className="fas fa-shopping-basket text-xs"></i>
              <span>{lang === 'ar' ? 'أضف منتج 🛒' : 'Ürün Ekle 🛒'}</span>
            </button>
          )}
        </div>

        {/* Rating Stars (Dynamic & Interactive via Modal) */}
        <div className="flex items-center gap-1.5 mt-2 justify-end">
            <span className="text-xs font-bold text-amber-500 font-mono">{ratingData.average.toFixed(1)}</span>
            <div className="flex text-yellow-400 text-[10px] gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => {
                    const diff = ratingData.average - star + 1;
                    let starClass = 'far fa-star text-slate-300';
                    if (diff >= 0.8) {
                        starClass = 'fas fa-star';
                    } else if (diff >= 0.3) {
                        starClass = 'fas fa-star-half-alt';
                    }
                    return (
                        <i 
                          key={star} 
                          className={starClass}
                        ></i>
                    );
                })}
            </div>
            <span className="text-[10px] text-gray-400">({ratingData.count})</span>
        </div>
      </div>
    </div>
  );
};

export default React.memo(ProductCard);

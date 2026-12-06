import React, { useState, useEffect } from 'react';
import { Lang, Product } from '../types';
import { CATEGORIES } from '../constants';
import {
  getSmartRecommendedProducts,
  getRecentlyViewedProducts,
  getUserInterestProfile,
  trackUserBehavior
} from '../recommendationEngine';
import { getProductUrl, isModifiedClick } from '../utils/urlRoutes';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface SmartRecommendationsWidgetProps {
  lang: Lang;
  allProducts: Product[];
  onSelectProduct: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
  onToggleFavorite?: (product: Product) => void;
  favoriteIds?: string[];
}

export const SmartRecommendationsWidget: React.FC<SmartRecommendationsWidgetProps> = ({
  lang,
  allProducts,
  onSelectProduct,
  onAddToCart,
  onToggleFavorite,
  favoriteIds = []
}) => {
  const [activeTab, setActiveTab] = useState<'recommended' | 'recently_viewed'>('recommended');
  const [recommendedList, setRecommendedList] = useState<Product[]>([]);
  const [recentlyViewedList, setRecentlyViewedList] = useState<Product[]>([]);
  const [topCategoryName, setTopCategoryName] = useState<string>('');

  useEffect(() => {
    if (!allProducts || allProducts.length === 0) return;

    // Load smart recommendations (8 items)
    const recs = getSmartRecommendedProducts(allProducts, 8);
    setRecommendedList(recs);

    // Load recently viewed
    const recents = getRecentlyViewedProducts(allProducts, 8);
    setRecentlyViewedList(recents);

    // Get top interested category
    const profile = getUserInterestProfile();
    const catScores = profile.categoryScores;
    let topCatId: number | null = null;
    let maxScore = -1;

    Object.entries(catScores).forEach(([idStr, score]) => {
      if (score > maxScore) {
        maxScore = score;
        topCatId = Number(idStr);
      }
    });

    if (topCatId !== null) {
      const foundCat = CATEGORIES.find(c => c.id === topCatId);
      if (foundCat) {
        setTopCategoryName(lang === 'ar' ? foundCat.nameAr : foundCat.nameTr);
      }
    } else {
      // Default highlight category
      const defaultCat = CATEGORIES.find(c => c.id === 2 || c.id === 3);
      if (defaultCat) {
        setTopCategoryName(lang === 'ar' ? defaultCat.nameAr : defaultCat.nameTr);
      }
    }
  }, [allProducts, lang]);

  const displayList = activeTab === 'recommended' ? recommendedList : recentlyViewedList;

  if (recommendedList.length === 0 && recentlyViewedList.length === 0) return null;

  return (
    <section className="my-10 text-start font-sans">
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white rounded-3xl p-5 md:p-8 shadow-2xl border border-slate-800 relative overflow-hidden">
        {/* Subtle Luxury Background Glows */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-900/80 pb-5 mb-6 relative z-10">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-800 text-amber-300 border border-amber-400/30 rounded-full text-xs font-black mb-2 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
              <i className="fas fa-star text-[11px] text-amber-400"></i>
              <span>{lang === 'ar' ? 'مختارات خاصة بك' : 'Sizin İçin Seçtiklerimiz'}</span>
            </div>
            <h3 className="text-xl md:text-2xl font-black flex items-center gap-2 text-white tracking-tight">
              <span>{lang === 'ar' ? 'منتجات مميزة تناسب احتياجك' : 'İhtiyacınıza Uygun Ürünler'}</span>
            </h3>
            <p className="text-xs text-indigo-200/80 mt-1 max-w-xl leading-relaxed">
              {lang === 'ar'
                ? topCategoryName
                  ? `تشكيلة مختارة بعناية من منتجات (${topCategoryName}) والأقسام ذات الصلة لتلبية متطلبات مشروعك.`
                  : 'تشكيلة مختارة بعناية من منتجات (اللوحات والأرمات) والأقسام ذات الصلة لتلبية متطلبات مشروعك.'
                : 'Sizin için özenle seçilmiş ürün ve baskı çözümleri.'}
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="flex items-center gap-2 bg-slate-950/90 p-1.5 rounded-2xl border border-slate-800 self-start md:self-auto shrink-0 shadow-inner">
            <button
              type="button"
              onClick={() => setActiveTab('recommended')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'recommended'
                  ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-md'
                  : 'text-indigo-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <i className="fas fa-th-large text-amber-300 text-xs"></i>
              <span>{lang === 'ar' ? 'مقترحات لك' : 'Öneriler'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('recently_viewed')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 ${
                activeTab === 'recently_viewed'
                  ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-md'
                  : 'text-indigo-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <i className="fas fa-history text-indigo-300 text-xs"></i>
              <span>{lang === 'ar' ? 'شاهدتها مؤخراً' : 'Son Bakılanlar'}</span>
              <span className="bg-amber-400 text-slate-950 font-mono text-[10px] px-1.5 py-0.2 rounded-full font-black">
                {recentlyViewedList.length}
              </span>
            </button>
          </div>
        </div>

        {/* Empty State if recently viewed is active but empty */}
        {activeTab === 'recently_viewed' && recentlyViewedList.length === 0 ? (
          <div className="py-12 text-center text-slate-300 bg-slate-800/50 rounded-2xl border border-slate-900/60 p-6 space-y-2">
            <i className="fas fa-eye text-3xl text-indigo-400/60 mb-2 block"></i>
            <h4 className="text-sm font-black text-white">
              {lang === 'ar' ? 'لم تقم بتصفح منتجات مؤخراً بعد' : 'Henüz incelenen ürün bulunmuyor'}
            </h4>
            <p className="text-xs text-indigo-200/60">
              {lang === 'ar' ? 'تصفح منتجاتنا وسيتم حفظ العناصر التي تشاهدها هنا للوصول السريع إليها!' : 'Ürünlerimizi inceledikçe son baktıklarınız burada listelenecektir.'}
            </p>
          </div>
        ) : (
          /* Product Cards Carousel Grid */
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4 relative z-10">
            {displayList.map((product) => {
              const isFav = favoriteIds.includes(product.id);
              const title = lang === 'ar' ? product.nameAr : product.nameTr;
              const desc = lang === 'ar' ? product.descAr : (product.descTr || product.descAr);
              const productUrl = getProductUrl(product, lang);

              return (
                <a
                  key={product.id}
                  href={productUrl}
                  onClick={(e) => {
                    trackUserBehavior({ action: 'view', productId: product.id, catId: product.catId });
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                    onSelectProduct(product);
                  }}
                  className="bg-slate-800/90 hover:bg-slate-800 border border-slate-700 hover:border-amber-400/60 rounded-2xl p-3 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl flex flex-col justify-between group cursor-pointer no-underline text-inherit"
                >
                  <div>
                    {/* Image Container */}
                    <div className="relative aspect-square w-full p-0 rounded-xl overflow-hidden bg-slate-950 mb-3">
                      <img
                        src={getProductDefaultImage(product)}
                        alt={title}
                        className="w-full h-full object-cover object-center block group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        width={400}
                        height={400}
                      />

                      {/* Card Tag */}
                      <div className="absolute top-2 right-2 bg-slate-900/90 text-amber-300 text-[10px] font-black px-2 py-0.5 rounded-full backdrop-blur-md border border-amber-400/40 flex items-center gap-1 shadow-xs">
                        <i className="fas fa-star text-[11px] text-amber-400"></i>
                        <span>{lang === 'ar' ? 'موصى به' : 'Tavsiye'}</span>
                      </div>

                      {/* Favorite Toggle Button */}
                      {onToggleFavorite && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            trackUserBehavior({ action: 'favorite', productId: product.id, catId: product.catId });
                            onToggleFavorite(product);
                          }}
                          className={`absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center transition backdrop-blur-md ${
                            isFav
                              ? 'bg-rose-500 text-white'
                              : 'bg-slate-900/70 text-slate-300 hover:bg-slate-900 hover:text-white'
                          }`}
                        >
                          <i className={`fa-heart text-xs ${isFav ? 'fas' : 'far'}`}></i>
                        </button>
                      )}
                    </div>

                    {/* Title & Description */}
                    <h4 className="font-extrabold text-white text-xs sm:text-sm line-clamp-1 group-hover:text-amber-300 transition">
                      {title}
                    </h4>
                    <p className="text-[11px] text-indigo-200/75 line-clamp-2 mt-1 leading-relaxed">
                      {desc}
                    </p>
                  </div>

                  {/* Price & Action */}
                  <div className="mt-3 pt-2.5 border-t border-slate-900/80 flex items-center justify-between gap-1">
                    <div>
                      <span className="text-[10px] text-slate-400 block">{lang === 'ar' ? 'السعر التقديري:' : 'Tahmini:'}</span>
                      <span className="text-xs sm:text-sm font-black text-amber-400 font-mono">
                        {product.price ? <span dir="ltr" className="inline-block">{product.price} TL</span> : (lang === 'ar' ? 'حسب القياس' : 'Ölçüye Göre')}
                      </span>
                    </div>

                    {onAddToCart && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          trackUserBehavior({ action: 'add_to_cart', productId: product.id, catId: product.catId });
                          onAddToCart(product);
                        }}
                        className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs px-3 py-1.5 rounded-xl transition flex items-center gap-1 shadow-sm cursor-pointer"
                      >
                        <i className="fas fa-cart-plus text-xs"></i>
                        <span>{lang === 'ar' ? 'طلب' : 'Ekle'}</span>
                      </button>
                    )}
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

export default SmartRecommendationsWidget;

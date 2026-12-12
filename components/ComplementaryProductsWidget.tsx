import React from 'react';
import { Lang, Product } from '../types';
import { getComplementaryProducts, trackUserBehavior } from '../recommendationEngine';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { getProductName } from '../translations';
import { useCurrency } from '../CurrencyContext';

interface ComplementaryProductsWidgetProps {
  lang: Lang;
  currentProduct: Product;
  allProducts: Product[];
  onSelectProduct: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
}

export const ComplementaryProductsWidget: React.FC<ComplementaryProductsWidgetProps> = ({
  lang,
  currentProduct,
  allProducts,
  onSelectProduct,
  onAddToCart
}) => {
  const { formatPrice } = useCurrency();
  const complementaryList = getComplementaryProducts(currentProduct, allProducts, 4);

  if (complementaryList.length === 0) return null;

  return (
    <div className="bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-amber-500/10 border border-amber-300/60 rounded-3xl p-5 my-6 text-start font-sans">
      <div className="flex items-center justify-between mb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase bg-amber-500 text-white px-2.5 py-0.5 rounded-full tracking-wider">
            {lang === 'ar' ? 'توصيات ذكية متكاملة 💡' : lang === 'en' ? 'Smart Pairing 💡' : 'Birlikte Alınabilecek Ürünler 💡'}
          </span>
          <h4 className="text-base font-black text-slate-900 mt-1 flex items-center gap-1.5">
            <span>
              {lang === 'ar'
                ? 'زبائن اشتروا هذا المنتج طلبوا أيضاً:'
                : lang === 'en'
                ? 'Customers who ordered this also added:'
                : 'Bu Ürünü Alan Müşteriler Şunları da Aldı:'}
            </span>
          </h4>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {complementaryList.map((product) => {
          const title = getProductName(product, lang);

          return (
            <div
              key={product.id}
              onClick={() => {
                trackUserBehavior({ action: 'view', productId: product.id, catId: product.catId });
                onSelectProduct(product);
              }}
              className="bg-white border border-amber-200/80 hover:border-amber-400 rounded-2xl p-2.5 transition duration-200 hover:shadow-md cursor-pointer flex flex-col justify-between group"
            >
              <div>
                <div className="relative aspect-square w-full p-0 rounded-xl overflow-hidden bg-slate-100 mb-2">
                  <img
                    src={getProductDefaultImage(product)}
                    alt={title}
                    className="w-full h-full object-cover object-center block group-hover:scale-105 transition duration-300"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    width={400}
                    height={400}
                  />
                </div>
                <h5 className="font-extrabold text-slate-800 text-xs line-clamp-1 group-hover:text-amber-600 transition">
                  {title}
                </h5>
                <p className="text-[11px] text-amber-700 font-bold font-mono mt-0.5">
                  {product.price
                    ? formatPrice(product.price)
                    : lang === 'ar'
                    ? 'حسب القياس'
                    : lang === 'en'
                    ? 'Custom Size'
                    : 'Ölçüye Göre'}
                </p>
              </div>

              {onAddToCart && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    trackUserBehavior({ action: 'add_to_cart', productId: product.id, catId: product.catId });
                    onAddToCart(product);
                  }}
                  className="mt-2 w-full bg-slate-100 hover:bg-amber-500 hover:text-white text-slate-700 text-[10px] font-black py-1.5 px-2 rounded-xl transition flex items-center justify-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-plus text-[11px]"></i>
                  <span>{lang === 'ar' ? 'إضافة للطلب' : lang === 'en' ? 'Add' : 'Ekle'}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ComplementaryProductsWidget;

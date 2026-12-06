import React from 'react';
import { Lang } from '../types';
import { ProductSubFolder } from '../utils/productFolderGrouping';
import { useCurrency } from '../CurrencyContext';
import { getOptimizedImageUrl, getResponsiveImageSrcSet } from '../utils/cloudinary';
import { isPlaceholderImage } from '../utils/productImageHelper';
import { getCategoryUrl, isModifiedClick } from '../utils/urlRoutes';

interface ProductFolderCardProps {
  folder: ProductSubFolder;
  lang: Lang;
  categoryId?: number;
  href?: string;
  onOpenFolder: (folderId: string) => void;
}

const ProductFolderCard: React.FC<ProductFolderCardProps> = ({
  folder,
  lang,
  categoryId = 0,
  href,
  onOpenFolder,
}) => {
  const isAr = lang === 'ar';
  const { formatPrice } = useCurrency();
  const count = folder.products.length;
  const hasCover = Boolean(folder.coverImage && !isPlaceholderImage(folder.coverImage));
  const formattedMinPrice = folder.minPrice > 0 ? formatPrice(folder.minPrice) : '';
  const folderUrl = href || getCategoryUrl(categoryId, lang, folder.id);

  return (
    <a
      href={folderUrl}
      onClick={(e) => {
        if (isModifiedClick(e)) return;
        e.preventDefault();
        onOpenFolder(folder.id);
      }}
      className="group relative flex flex-col h-full cursor-pointer select-none pt-1.5 no-underline text-inherit"
    >
      {/* Stacked Card Tab Effect at the Top (Visual cue speaks for itself without extra text) */}
      <div className="mx-3 h-2 rounded-t-xl bg-amber-200/80 border-x border-t border-amber-300/90 transition-transform duration-200 group-hover:-translate-y-0.5" />
      <div className="mx-1.5 h-1.5 rounded-t-xl bg-orange-200/90 border-x border-t border-orange-300 transition-transform duration-200 group-hover:-translate-y-0.5" />

      {/* Main Card Body */}
      <div className="bg-white rounded-2xl shadow-2xs group-hover:shadow-lg transition-all duration-300 border-2 border-orange-300/90 group-hover:border-orange-500 overflow-hidden flex flex-col flex-1 relative">
        {/* Visual Frame (Matches ProductCard aspect-square Full-Bleed) */}
        <div className={`relative aspect-square w-full overflow-hidden bg-gradient-to-b from-orange-50/90 via-amber-50/40 to-slate-50 ${hasCover ? 'p-0' : 'p-2.5'} flex flex-col items-center justify-center border-b border-orange-100 group-hover:from-orange-100/70 transition duration-300`}>
          {hasCover ? (
            <img
              src={getOptimizedImageUrl(folder.coverImage, { width: 500, quality: 'auto', crop: 'limit' })}
              srcSet={getResponsiveImageSrcSet(folder.coverImage, [320, 500, 720], { crop: 'limit' })}
              sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 250px"
              width={500}
              height={500}
              alt={isAr ? folder.titleAr : folder.titleTr}
              className="w-full h-full object-cover object-center block group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="w-full h-full rounded-xl border border-dashed border-orange-200/90 bg-white/90 flex flex-col items-center justify-center p-2.5 text-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform duration-300 shrink-0">
                <i className={`fas ${folder.icon || 'fa-layer-group'} text-base`}></i>
              </div>

              {/* Preview Chips of Sizes/Dimensions Inside */}
              {folder.previewBadges.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1 max-w-full px-1">
                  {folder.previewBadges.slice(0, 4).map((chip, idx) => (
                    <span
                      key={idx}
                      dir="ltr"
                      className="px-1.5 py-0.5 rounded-md bg-orange-50 border border-orange-200/80 text-orange-950 text-[9px] font-extrabold truncate max-w-[95px]"
                    >
                      {chip}
                    </span>
                  ))}
                  {count > 4 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[9px] font-black">
                      +{count - 4}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Content Area */}
        <div className="p-2.5 sm:p-3 flex flex-col flex-1 justify-between gap-2 bg-gradient-to-b from-white to-orange-50/20">
          <div>
            <h3 className="text-[11.5px] sm:text-xs font-black text-slate-900 group-hover:text-orange-600 transition-colors line-clamp-2 leading-snug">
              {isAr ? folder.titleAr : folder.titleTr}
            </h3>
            <p className="text-[9.5px] font-bold text-slate-500 line-clamp-2 mt-1 leading-relaxed">
              {isAr ? folder.subtitleAr : folder.subtitleTr}
            </p>
          </div>

          {/* Footer: Starting Price + Clean Circular Arrow Button */}
          <div className="pt-2 border-t border-orange-100/80 flex items-center justify-between gap-1.5 mt-auto">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-full bg-orange-50 group-hover:bg-orange-500 text-orange-600 group-hover:text-white border border-orange-200 group-hover:border-orange-500 flex items-center justify-center shadow-2xs transition shrink-0"
            >
              <i className={`fas ${isAr ? 'fa-arrow-left' : 'fa-arrow-right'} text-[11px]`}></i>
            </span>

            <div className="flex flex-col items-end min-w-0">
              <span dir="ltr" className="text-xs sm:text-sm font-black text-orange-600 truncate">
                {formattedMinPrice || (isAr ? 'حسب المقاس' : 'Özel Fiyat')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </a>
  );
};

export default React.memo(ProductFolderCard);

import React from 'react';
import { Lang } from '../types';

export interface ShippingDeliveryEstimateBoxProps {
  isShipping?: boolean; // true = شحن مع شركة الشحن, false = تسليم مباشر / استلام من المعمل
  daysCount?: number | string; // e.g. 1
  deliveryDateStr: string; // e.g. "الخميس 22 أكتوبر"
  lang?: Lang;
  className?: string;
  isCompact?: boolean;
}

export const ShippingDeliveryEstimateBox: React.FC<ShippingDeliveryEstimateBoxProps> = ({
  isShipping = true,
  daysCount = 1,
  deliveryDateStr,
  lang = 'ar',
  className = '',
  isCompact = false
}) => {
  const isAr = lang === 'ar';
  const isTr = lang === 'tr';

  const formattedDaysText = isAr
    ? `خلال ${daysCount} من الأيام`
    : isTr
    ? `${daysCount} gün içinde`
    : `Within ${daysCount} days`;

  const line1Label = isAr
    ? (isShipping ? 'وقت الشحن المَتوقّع:' : 'وقت التجهيز المَتوقّع:')
    : isTr
    ? (isShipping ? 'Tahmini Kargo Süresi:' : 'Tahmini Hazırlık Süresi:')
    : (isShipping ? 'Est. Shipping Time:' : 'Est. Prep Time:');

  const line2Label = isAr
    ? (isShipping ? 'تاريخ التسليم المَتوقّع:' : 'تاريخ الاستلام المَتوقّع:')
    : isTr
    ? (isShipping ? 'Tahmini Teslimat Tarihi:' : 'Tahmini Teslim Alım:')
    : (isShipping ? 'Est. Delivery Date:' : 'Est. Pickup Date:');

  const textSizeClass = isCompact ? 'text-[11px]' : 'text-xs sm:text-[13px]';

  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 items-center gap-2 sm:gap-3 py-1 text-start font-sans select-text ${className}`}
    >
      {/* Item 1: وقت الشحن / وقت التجهيز المتوقع */}
      <div className={`flex items-center gap-1.5 flex-wrap ${textSizeClass} sm:pe-3 sm:border-e sm:border-slate-200/80`}>
        <span className="text-slate-500 font-normal shrink-0">
          {line1Label}
        </span>
        <span className="font-bold text-slate-900 font-sans">
          {formattedDaysText}
        </span>
      </div>

      {/* Item 2: تاريخ التسليم / تاريخ الاستلام المتوقع */}
      <div className={`flex items-center gap-1.5 flex-wrap ${textSizeClass}`}>
        <span className="text-slate-500 font-normal shrink-0">
          {line2Label}
        </span>
        <span className="font-bold text-slate-900 font-sans">
          {deliveryDateStr}
        </span>
      </div>
    </div>
  );
};

export default ShippingDeliveryEstimateBox;

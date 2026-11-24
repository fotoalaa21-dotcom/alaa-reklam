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

  // Format days text matching user screenshot: "خلال 1 من الأيام"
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
    ? (isShipping ? 'Tahmini Teslimat Tarihi:' : 'Tahmini Teslim Alıntı Tarihi:')
    : (isShipping ? 'Est. Delivery Date:' : 'Est. Pickup Date:');

  const textSizeClass = isCompact ? 'text-xs' : 'text-xs md:text-sm';

  return (
    <div className={`space-y-1.5 py-1 text-start font-sans select-text ${className}`}>
      {/* Line 1: وقت الشحن المتوقع / وقت التجهيز المتوقع */}
      <div className={`flex items-center gap-2 ${textSizeClass}`}>
        <span className="text-slate-500 font-normal shrink-0">
          {line1Label}
        </span>
        <span className="font-bold text-slate-900 font-sans">
          {formattedDaysText}
        </span>
      </div>

      {/* Line 2: تاريخ التسليم المتوقع / تاريخ الاستلام المتوقع */}
      <div className={`flex items-center gap-2 ${textSizeClass}`}>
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

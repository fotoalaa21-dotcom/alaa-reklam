import React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export interface MarqueeItem {
  id: string | number;
  titleAr: string;
  titleTr: string;
  icon: string;
  badgeAr?: string;
  badgeTr?: string;
}

export interface MarqueeAlongSvgPathProps {
  className?: string;
  items?: MarqueeItem[];
  lang?: "ar" | "tr";
  speed?: number;
}

const DEFAULT_SERVICES_ROW1: MarqueeItem[] = [
  { id: 1, titleAr: "لوحات نيون ورريدات", titleTr: "Neon & Led Tabela", icon: "fas fa-lightbulb", badgeAr: "الأكثر طلباً", badgeTr: "Çok Satan" },
  { id: 2, titleAr: "طباعة أوفست وديجيتال", titleTr: "Ofset & Dijital Baskı", icon: "fas fa-print", badgeAr: "جودة فائقة", badgeTr: "Yüksek Kalite" },
  { id: 3, titleAr: "كروت فيزيت فاخرة", titleTr: "Lüks Kartvizit", icon: "fas fa-id-card", badgeAr: "تنفيذ 24 ساعة", badgeTr: "24 Saat Teslimat" },
  { id: 4, titleAr: "تغليف وستيكرات السيارات", titleTr: "Araç Giydirme & Kaplama", icon: "fas fa-car", badgeAr: "ضمان 100%", badgeTr: "%100 Garanti" },
  { id: 5, titleAr: "هدايا ودروع تذكارية", titleTr: "Promosyon & Plaket", icon: "fas fa-gift", badgeAr: "تصميم خاص", badgeTr: "Özel Tasarım" },
  { id: 6, titleAr: "تطوير مواقع وبرمجيات", titleTr: "Web Tasarım & Yazılım", icon: "fas fa-laptop-code", badgeAr: "Alaa Pro", badgeTr: "Alaa Pro" }
];

const DEFAULT_SERVICES_ROW2: MarqueeItem[] = [
  { id: 7, titleAr: "أرمات وفليكس واجهات", titleTr: "Işıklı Tabela & Tente", icon: "fas fa-store", badgeAr: "تركيب متكامل", badgeTr: "Montaj Desteği" },
  { id: 8, titleAr: "بروشورات وكتالوجات", titleTr: "Broşür & Katalog", icon: "fas fa-book-open", badgeAr: "طباعة فاخرة", badgeTr: "Lüks Baskı" },
  { id: 9, titleAr: "أكياس ورقية وقماشية", titleTr: "Karton & Bez Çanta", icon: "fas fa-shopping-bag", badgeAr: "صديقة للبيئة", badgeTr: "Eko Ambalaj" },
  { id: 10, titleAr: "أظرف ودفاتر فواتير", titleTr: "Zarf & Fatura Koçanı", icon: "fas fa-file-invoice", badgeAr: "هوية رسمية", badgeTr: "Kurumsal Kimlik" },
  { id: 11, titleAr: "استوديو تصوير واختبار", titleTr: "Fotoğraf & Ürün Çekimi", icon: "fas fa-camera", badgeAr: "احترافي 4K", badgeTr: "4K Kalite" },
  { id: 12, titleAr: "شحن سريع دولي ومحلي", titleTr: "Alaa Logistics Kargo", icon: "fas fa-shipping-fast", badgeAr: "Alaa Logistics", badgeTr: "Hızlı Kargo" }
];

export function MarqueeAlongSvgPath({
  className,
  items = DEFAULT_SERVICES_ROW1,
  lang = "ar",
  speed = 18
}: MarqueeAlongSvgPathProps) {
  const isAr = lang === "ar";

  return (
    <div className={cn("relative w-full overflow-hidden py-5 sm:py-6 bg-gradient-to-r from-orange-500/10 via-amber-500/15 to-orange-500/10 rounded-3xl border border-orange-300/80 dark:border-orange-500/30 shadow-lg select-none backdrop-blur-sm", className)}>
      {/* Animated Glowing Light Beam Background */}
      <motion.div 
        className="absolute inset-0 bg-gradient-to-r from-transparent via-orange-400/20 to-transparent pointer-events-none"
        animate={{ x: ["-100%", "100%"] }}
        transition={{ repeat: Infinity, duration: 5, ease: "linear" }}
      />

      {/* Decorative Wave SVG Path Background */}
      <div className="absolute inset-0 pointer-events-none opacity-25 dark:opacity-35 flex items-center justify-center">
        <svg
          viewBox="0 0 1200 160"
          className="w-full h-full stroke-orange-500 fill-none"
          preserveAspectRatio="none"
        >
          <motion.path
            d="M 0 80 Q 300 20, 600 80 T 1200 80"
            strokeWidth="3"
            strokeDasharray="10 10"
            animate={{ strokeDashoffset: [0, -40] }}
            transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
          />
        </svg>
      </div>

      <div className="relative z-10 flex flex-col gap-3.5">
        {/* Header Ribbon */}
        <div className="flex items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
            </span>
            <span className="text-xs sm:text-sm font-black uppercase tracking-wider bg-gradient-to-r from-orange-600 via-amber-600 to-orange-600 bg-clip-text text-transparent">
              {isAr ? "⚡ خدمات وتخصصات علاء ريكلام المباشرة" : "⚡ Alaa Reklam Öne Çıkan Hizmetler"}
            </span>
          </div>
          <span className="text-[11px] font-black text-orange-600 dark:text-orange-400 bg-orange-100 dark:bg-orange-900/40 px-2.5 py-0.5 rounded-full border border-orange-200 dark:border-orange-500/30">
            {isAr ? "تحريك مباشر 🚀" : "Canlı Akış 🚀"}
          </span>
        </div>

        {/* ROW 1: Moving Left-to-Right */}
        <div className="flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
          <motion.div
            className="flex shrink-0 items-center gap-3 sm:gap-4 pe-4"
            animate={{ x: isAr ? ["0%", "50%"] : ["0%", "-50%"] }}
            transition={{
              ease: "linear",
              duration: speed,
              repeat: Infinity,
            }}
          >
            {[...items, ...items, ...items, ...items].map((item, idx) => (
              <motion.div
                key={`row1-${item.id}-${idx}`}
                whileHover={{ scale: 1.08, y: -2 }}
                className="group relative flex items-center gap-2.5 sm:gap-3 bg-white/95 dark:bg-slate-800/95 hover:bg-gradient-to-r hover:from-orange-500 hover:to-amber-500 hover:text-white border border-orange-200 dark:border-slate-700 rounded-2xl px-3.5 sm:px-4 py-2 sm:py-2.5 shadow-sm hover:shadow-xl hover:shadow-orange-500/30 transition-all duration-300 cursor-pointer shrink-0"
              >
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 group-hover:bg-white group-hover:text-orange-600 flex items-center justify-center text-xs sm:text-sm font-black transition-colors shrink-0 shadow-xs">
                  <i className={item.icon}></i>
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 group-hover:text-white transition-colors whitespace-nowrap">
                    {isAr ? item.titleAr : item.titleTr}
                  </span>
                  {(item.badgeAr || item.badgeTr) && (
                    <span className="text-[11px] font-extrabold text-orange-600 dark:text-orange-400 group-hover:text-amber-100 transition-colors">
                      {isAr ? item.badgeAr : item.badgeTr}
                    </span>
                  )}
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>

        {/* ROW 2: Moving Right-to-Left (Reverse Direction) */}
        <div className="flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
          <motion.div
            className="flex shrink-0 items-center gap-3 sm:gap-4 pe-4"
            animate={{ x: isAr ? ["-50%", "0%"] : ["-50%", "0%"] }}
            transition={{
              ease: "linear",
              duration: speed * 1.1,
              repeat: Infinity,
            }}
          >
            {[...DEFAULT_SERVICES_ROW2, ...DEFAULT_SERVICES_ROW2, ...DEFAULT_SERVICES_ROW2, ...DEFAULT_SERVICES_ROW2].map((item, idx) => (
              <motion.div
                key={`row2-${item.id}-${idx}`}
                whileHover={{ scale: 1.08, y: -2 }}
                className="group relative flex items-center gap-2.5 sm:gap-3 bg-white/95 dark:bg-slate-800/95 hover:bg-gradient-to-r hover:from-amber-500 hover:to-orange-500 hover:text-white border border-amber-200 dark:border-slate-700 rounded-2xl px-3.5 sm:px-4 py-2 sm:py-2.5 shadow-sm hover:shadow-xl hover:shadow-orange-500/30 transition-all duration-300 cursor-pointer shrink-0"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 group-hover:bg-white group-hover:text-orange-600 flex items-center justify-center text-xs sm:text-sm font-black transition-colors shrink-0 shadow-xs">
                  <i className={item.icon}></i>
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 group-hover:text-white transition-colors whitespace-nowrap">
                    {isAr ? item.titleAr : item.titleTr}
                  </span>
                  {(item.badgeAr || item.badgeTr) && (
                    <span className="text-[11px] font-extrabold text-amber-600 dark:text-amber-400 group-hover:text-orange-100 transition-colors">
                      {isAr ? item.badgeAr : item.badgeTr}
                    </span>
                  )}
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export default MarqueeAlongSvgPath;

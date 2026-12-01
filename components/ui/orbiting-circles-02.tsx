import React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { 
  Printer, 
  Palette, 
  Layers, 
  Truck, 
  Sparkles, 
  Box, 
  ShieldCheck, 
  Scissors, 
  Award
} from "lucide-react";

export interface OrbitingCirclesProps {
  className?: string;
  children?: React.ReactNode;
  reverse?: boolean;
  duration?: number;
  delay?: number;
  radius?: number;
  path?: boolean;
  iconSize?: number;
  speed?: number;
}

export function OrbitingCircles({
  className,
  children,
  reverse = false,
  duration = 20,
  delay = 0,
  radius = 160,
  path = true,
  speed = 1,
  ...props
}: OrbitingCirclesProps) {
  const calculatedDuration = duration / speed;

  return (
    <>
      {path && (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          version="1.1"
          className="pointer-events-none absolute inset-0 h-full w-full stroke-orange-500/20"
        >
          <circle
            className="stroke-orange-500/30 dark:stroke-orange-400/20"
            cx="50%"
            cy="50%"
            r={radius}
            fill="none"
            strokeDasharray="4 4"
          />
        </svg>
      )}

      <motion.div
        style={
          {
            "--radius": `${radius}px`,
          } as React.CSSProperties
        }
        initial={{ rotate: 0 }}
        animate={{ rotate: reverse ? -360 : 360 }}
        transition={{
          repeat: Infinity,
          ease: "linear",
          duration: calculatedDuration,
          delay: -delay,
        }}
        className={cn(
          "absolute flex h-full w-full transform-gpu items-center justify-center rounded-full pointer-events-none",
          className
        )}
        {...props}
      >
        <div
          style={{
            transform: `translate(var(--radius))`,
          }}
          className="pointer-events-auto flex items-center justify-center"
        >
          <motion.div
            animate={{ rotate: reverse ? 360 : -360 }}
            transition={{
              repeat: Infinity,
              ease: "linear",
              duration: calculatedDuration,
              delay: -delay,
            }}
          >
            {children}
          </motion.div>
        </div>
      </motion.div>
    </>
  );
}

export function OrbitingCirclesGlobe({ lang = "ar" }: { lang?: "ar" | "tr" }) {
  const isAr = lang === "ar";

  return (
    <div className="relative flex h-[380px] sm:h-[430px] w-full max-w-[440px] mx-auto items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-b from-orange-50/90 via-white to-amber-50/70 dark:from-slate-900/90 dark:via-slate-900 dark:to-slate-800/90 border border-orange-200/80 dark:border-slate-800 shadow-2xl shadow-orange-500/10 backdrop-blur-md p-4 select-none">
      {/* Dynamic Animated Radar Waves Emitting from Center */}
      <motion.div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-orange-500/40 pointer-events-none"
        initial={{ width: 40, height: 40, opacity: 0.8 }}
        animate={{ width: 360, height: 360, opacity: 0 }}
        transition={{ repeat: Infinity, duration: 3.5, ease: "easeOut" }}
      />
      <motion.div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-500/30 pointer-events-none"
        initial={{ width: 40, height: 40, opacity: 0.8 }}
        animate={{ width: 360, height: 360, opacity: 0 }}
        transition={{ repeat: Infinity, duration: 3.5, delay: 1.75, ease: "easeOut" }}
      />

      {/* Animated Glowing Ambient Orbs */}
      <motion.div 
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-gradient-to-tr from-orange-500/20 to-amber-400/20 rounded-full blur-3xl pointer-events-none"
        animate={{ scale: [1, 1.25, 1], opacity: [0.5, 0.8, 0.5] }}
        transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
      />

      {/* FLOATING ANIMATED BADGES (Top-Left, Top-Right, Bottom) */}
      <motion.div
        className="absolute top-3 left-3 z-20 flex items-center gap-1.5 bg-white/90 dark:bg-slate-800/90 border border-orange-200 dark:border-orange-500/30 px-2.5 py-1 rounded-full shadow-lg text-[10px] font-black text-slate-800 dark:text-slate-100"
        animate={{ y: [0, -6, 0] }}
        transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
        {isAr ? "⚡ شحن Alaa Logistics" : "⚡ Hızlı Kargo"}
      </motion.div>

      <motion.div
        className="absolute top-3 right-3 z-20 flex items-center gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 text-white px-2.5 py-1 rounded-full shadow-lg shadow-orange-500/30 text-[10px] font-black"
        animate={{ y: [0, 6, 0] }}
        transition={{ repeat: Infinity, duration: 3.5, delay: 0.5, ease: "easeInOut" }}
      >
        <Sparkles className="w-3 h-3 animate-spin" />
        {isAr ? "دقة قص الليزر" : "Lazer Hassasiyeti"}
      </motion.div>

      <motion.div
        className="absolute bottom-3 z-20 flex items-center gap-2 bg-slate-900/90 text-white border border-orange-500/30 px-3 py-1.5 rounded-2xl shadow-xl text-[10px] font-black"
        animate={{ scale: [0.95, 1.05, 0.95] }}
        transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
      >
        <span className="flex h-2 w-2 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500"></span>
        </span>
        {isAr ? "🔥 أكثر من 120,000 مطبوعة منفذة" : "🔥 120,000+ Tamamlanan Baskı"}
      </motion.div>

      {/* Central Core: Alaa Reklam Pulse Badge */}
      <motion.div 
        className="z-10 flex flex-col items-center justify-center text-center p-3.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border-2 border-orange-500/40 shadow-2xl shadow-orange-500/20 backdrop-blur-md transition-all duration-300 hover:scale-110 cursor-pointer group"
        animate={{ y: [0, -3, 0] }}
        transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
      >
        <div className="w-13 h-13 rounded-2xl bg-gradient-to-tr from-orange-500 via-amber-500 to-orange-600 text-white flex items-center justify-center shadow-lg shadow-orange-500/40 mb-1.5 group-hover:rotate-12 transition-transform">
          <Printer className="w-7 h-7 animate-pulse" />
        </div>
        <span className="text-xs font-black bg-gradient-to-r from-orange-600 via-amber-600 to-orange-600 bg-clip-text text-transparent">
          {isAr ? "علاء ريكلام 🚀" : "Alaa Reklam 🚀"}
        </span>
        <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 mt-0.5">
          {isAr ? "ابتكار الطباعة واللوحات" : "Baskı & Reklam Çözümleri"}
        </span>
      </motion.div>

      {/* Inner Orbit (Radius 75 - Fast 10s) */}
      <OrbitingCircles radius={75} duration={10} delay={0}>
        <motion.div 
          whileHover={{ scale: 1.25, rotate: 12 }}
          className="w-8.5 h-8.5 rounded-xl bg-white dark:bg-slate-800 text-orange-500 shadow-lg border border-orange-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "تصميم وجرافيك" : "Tasarım & Grafik"}
        >
          <Palette className="w-4.5 h-4.5" />
        </motion.div>
      </OrbitingCircles>
      <OrbitingCircles radius={75} duration={10} delay={5}>
        <motion.div 
          whileHover={{ scale: 1.25, rotate: -12 }}
          className="w-8.5 h-8.5 rounded-xl bg-white dark:bg-slate-800 text-amber-500 shadow-lg border border-orange-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "طباعة طبقات متعددة" : "Çok Katmanlı Baskı"}
        >
          <Layers className="w-4.5 h-4.5" />
        </motion.div>
      </OrbitingCircles>

      {/* Middle Orbit (Radius 120 - Medium 15s Reverse) */}
      <OrbitingCircles radius={120} duration={15} reverse delay={0}>
        <motion.div 
          whileHover={{ scale: 1.3 }}
          className="w-9.5 h-9.5 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white shadow-xl shadow-orange-500/30 flex items-center justify-center cursor-pointer" 
          title={isAr ? "شحن سريع Alaa Logistics" : "Alaa Logistics Hızlı Kargo"}
        >
          <Truck className="w-5 h-5" />
        </motion.div>
      </OrbitingCircles>
      <OrbitingCircles radius={120} duration={15} reverse delay={5}>
        <motion.div 
          whileHover={{ scale: 1.3 }}
          className="w-9.5 h-9.5 rounded-2xl bg-white dark:bg-slate-800 text-orange-600 shadow-xl border border-orange-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "جودة عالية وسرعة" : "Yüksek Kalite & Hız"}
        >
          <Sparkles className="w-5 h-5" />
        </motion.div>
      </OrbitingCircles>
      <OrbitingCircles radius={120} duration={15} reverse delay={10}>
        <motion.div 
          whileHover={{ scale: 1.3 }}
          className="w-9.5 h-9.5 rounded-2xl bg-white dark:bg-slate-800 text-rose-500 shadow-xl border border-orange-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "تغليف هدايا فاخر" : "Lüks Ambalaj"}
        >
          <Box className="w-5 h-5" />
        </motion.div>
      </OrbitingCircles>

      {/* Outer Orbit (Radius 165 - Smooth 20s) */}
      <OrbitingCircles radius={165} duration={20} delay={0}>
        <motion.div 
          whileHover={{ scale: 1.3 }}
          className="w-10.5 h-10.5 rounded-2xl bg-white dark:bg-slate-800 text-emerald-600 shadow-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "ضمان الجودة 100%" : "%100 Kalite Garantisi"}
        >
          <ShieldCheck className="w-5.5 h-5.5" />
        </motion.div>
      </OrbitingCircles>
      <OrbitingCircles radius={165} duration={20} delay={6.6}>
        <motion.div 
          whileHover={{ scale: 1.3 }}
          className="w-10.5 h-10.5 rounded-2xl bg-white dark:bg-slate-800 text-indigo-600 shadow-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "قص وحفر ليزري دقيق" : "Hassas Lazer Kesim"}
        >
          <Scissors className="w-5.5 h-5.5" />
        </motion.div>
      </OrbitingCircles>
      <OrbitingCircles radius={165} duration={20} delay={13.3}>
        <motion.div 
          whileHover={{ scale: 1.3 }}
          className="w-10.5 h-10.5 rounded-2xl bg-white dark:bg-slate-800 text-amber-600 shadow-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer" 
          title={isAr ? "خبرة تفوق 27 عاماً" : "27+ Yıllık Deneyim"}
        >
          <Award className="w-5.5 h-5.5" />
        </motion.div>
      </OrbitingCircles>
    </div>
  );
}

export default OrbitingCirclesGlobe;

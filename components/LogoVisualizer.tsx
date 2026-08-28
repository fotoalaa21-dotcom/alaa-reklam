import React, { useState, useRef, useEffect } from 'react';
import { Lang } from '../types';

interface LogoVisualizerProps {
  productImage: string;
  productName: string;
  lang: Lang;
}

export const LogoVisualizer: React.FC<LogoVisualizerProps> = ({
  productImage,
  productName,
  lang
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(0.3);
  const [rotation, setRotation] = useState<number>(0);
  const [opacity, setOpacity] = useState<number>(0.95);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [logoPos, setLogoPos] = useState({ x: 150, y: 150 });
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const logoImageRef = useRef<HTMLImageElement | null>(null);

  // Load background product image
  useEffect(() => {
    const bgImg = new Image();
    bgImg.crossOrigin = "anonymous";
    bgImg.src = productImage;
    bgImg.onload = () => {
      bgImageRef.current = bgImg;
      drawCanvas();
    };
  }, [productImage]);

  // Load custom logo image when uploaded
  useEffect(() => {
    if (!logoSrc) {
      logoImageRef.current = null;
      drawCanvas();
      return;
    }
    const logoImg = new Image();
    logoImg.src = logoSrc;
    logoImg.onload = () => {
      logoImageRef.current = logoImg;
      drawCanvas();
    };
  }, [logoSrc]);

  // Handle re-draw whenever parameters change
  useEffect(() => {
    drawCanvas();
  }, [scale, rotation, opacity, logoPos]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Draw background product image
    if (bgImageRef.current) {
      // Draw background fitted to canvas
      ctx.drawImage(bgImageRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      // Fallback color
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lang === 'ar' ? 'جاري تحميل المنتج...' : 'Ürün yükleniyor...', canvas.width / 2, canvas.height / 2);
    }

    // 2. Draw custom logo overlay
    if (logoImageRef.current) {
      ctx.save();
      
      // Set opacity
      ctx.globalAlpha = opacity;
      
      // Translate to logo position
      ctx.translate(logoPos.x, logoPos.y);
      
      // Rotate
      ctx.rotate((rotation * Math.PI) / 180);
      
      // Compute width & height based on scale and aspect ratio
      const origW = logoImageRef.current.width || 100;
      const origH = logoImageRef.current.height || 100;
      const drawW = canvas.width * scale;
      const drawH = drawW * (origH / origW);
      
      // Draw centered at (0, 0)
      ctx.drawImage(
        logoImageRef.current,
        -drawW / 2,
        -drawH / 2,
        drawW,
        drawH
      );
      
      ctx.restore();
    } else {
      // Draw visual placeholder badge instructions if no logo is uploaded
      ctx.save();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      
      const badgeW = 140;
      const badgeH = 50;
      const badgeX = canvas.width / 2 - badgeW / 2;
      const badgeY = canvas.height / 2 - badgeH / 2;
      
      // Round rect
      ctx.beginPath();
      ctx.roundRect?.(badgeX, badgeY, badgeW, badgeH, 8);
      ctx.stroke();
      
      ctx.fillStyle = 'rgba(249, 115, 22, 0.08)';
      ctx.fill();
      
      ctx.fillStyle = '#f97316';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        lang === 'ar' ? 'ضع شعارك هنا' : 'Logonuzu Buraya Yerleştirin',
        canvas.width / 2,
        canvas.height / 2 + 4
      );
      ctx.restore();
    }
  };

  // Upload Logo handler
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        if (uploadEvent.target?.result) {
          setLogoSrc(uploadEvent.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Drag interaction handler
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Simple proximity test to initiate dragging
    setIsDragging(true);
    setDragStart({ x: x - logoPos.x, y: y - logoPos.y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDragging) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setLogoPos({
      x: x - dragStart.x,
      y: y - dragStart.y
    });
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  // Touch handlers for mobile support
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || e.touches.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;

    setIsDragging(true);
    setDragStart({ x: x - logoPos.x, y: y - logoPos.y });
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDragging || e.touches.length === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;

    setLogoPos({
      x: x - dragStart.x,
      y: y - dragStart.y
    });
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-700/60 mt-4 transition-all duration-300">
      <div className="flex items-center gap-2 mb-3">
        <i className="fas fa-magic text-orange-500 animate-pulse text-sm"></i>
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
          {lang === 'ar' ? 'تخيل شعارك على المنتج (ستوديو التصميم الثنائي)' : 'Logonuzu Üzerinde Görün (2D Stüdyo)'}
        </h4>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        
        {/* Canvas Area */}
        <div className="md:col-span-7 flex justify-center">
          <div className="relative border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden shadow-sm bg-white dark:bg-slate-900">
            <canvas
              ref={canvasRef}
              width={340}
              height={340}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUpOrLeave}
              onMouseLeave={handleMouseUpOrLeave}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleMouseUpOrLeave}
              className="cursor-move block max-w-full"
            />
            {isDragging && (
              <div className="absolute top-2 start-2 bg-orange-500/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                {lang === 'ar' ? 'اسحب للتحريك 🖐️' : 'Taşımak için Sürükle 🖐️'}
              </div>
            )}
          </div>
        </div>

        {/* Control Sliders & Uploader */}
        <div className="md:col-span-5 space-y-3">
          
          {/* File Uploader */}
          <div>
            <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              {lang === 'ar' ? 'تحميل شعارك (PNG / JPG):' : 'Logonuzu Yükleyin:'}
            </span>
            <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl py-2 px-3 bg-white dark:bg-slate-900 cursor-pointer hover:border-orange-500 hover:bg-orange-50/10 transition group text-center">
              <i className="fas fa-cloud-upload-alt text-slate-400 group-hover:text-orange-500 text-lg mb-1"></i>
              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 group-hover:text-orange-600">
                {logoSrc ? (lang === 'ar' ? '✓ تم تغيير الشعار' : '✓ Logo Değiştirildi') : (lang === 'ar' ? 'اختر ملف الشعار' : 'Logo Dosyası Seç')}
              </span>
              <input 
                type="file" 
                accept="image/*" 
                onChange={handleLogoUpload} 
                className="hidden" 
              />
            </label>
          </div>

          {logoSrc && (
            <div className="space-y-2.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-850">
              
              {/* Scale Slider */}
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  <span>{lang === 'ar' ? 'حجم الشعار' : 'Logo Boyutu'}</span>
                  <span>{Math.round(scale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="0.8"
                  step="0.01"
                  value={scale}
                  onChange={(e) => setScale(parseFloat(e.target.value))}
                  className="w-full accent-orange-500 cursor-pointer bg-slate-200 dark:bg-slate-700 rounded-lg h-1"
                />
              </div>

              {/* Rotation Slider */}
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  <span>{lang === 'ar' ? 'تدوير الشعار' : 'Döndürme'}</span>
                  <span>{rotation}°</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={rotation}
                  onChange={(e) => setRotation(parseInt(e.target.value, 10) || 0)}
                  className="w-full accent-orange-500 cursor-pointer bg-slate-200 dark:bg-slate-700 rounded-lg h-1"
                />
              </div>

              {/* Opacity Slider */}
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  <span>{lang === 'ar' ? 'الشفافية والدمج' : 'Opaklık / Karıştırma'}</span>
                  <span>{Math.round(opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="1.0"
                  step="0.02"
                  value={opacity}
                  onChange={(e) => setOpacity(parseFloat(e.target.value))}
                  className="w-full accent-orange-500 cursor-pointer bg-slate-200 dark:bg-slate-700 rounded-lg h-1"
                />
              </div>

              {/* Reset Button */}
              <button
                type="button"
                onClick={() => {
                  setLogoSrc(null);
                  setScale(0.3);
                  setRotation(0);
                  setOpacity(0.95);
                  setLogoPos({ x: 150, y: 150 });
                }}
                className="w-full py-1 bg-red-50 hover:bg-red-100 text-red-600 text-[10px] font-bold rounded-lg border border-red-200/50 transition flex items-center justify-center gap-1"
              >
                <i className="fas fa-undo"></i>
                <span>{lang === 'ar' ? 'إزالة الشعار' : 'Logoyu Kaldır'}</span>
              </button>

            </div>
          )}

        </div>

      </div>

    </div>
  );
};

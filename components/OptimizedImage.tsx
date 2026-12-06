import React, { useState } from 'react';
import { getOptimizedImageUrl, getResponsiveImageSrcSet, ImageOptimizationOptions } from '../utils/cloudinary';
import defaultBrandFallbackImg from '../src/assets/images/portfolio_corporate_offset_print_1796293618848.jpg';

interface OptimizedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string | null;
  alt?: string;
  className?: string;
  containerClassName?: string;
  optimizationOptions?: ImageOptimizationOptions;
  fallbackSrc?: string;
  showShimmer?: boolean;
}

export const OptimizedImage: React.FC<OptimizedImageProps> = ({
  src,
  alt = 'Alaa Reklam',
  className = 'w-full h-full object-cover',
  containerClassName = 'relative overflow-hidden',
  optimizationOptions,
  fallbackSrc = defaultBrandFallbackImg,
  showShimmer = true,
  width,
  height,
  srcSet,
  sizes,
  onLoad,
  onError,
  ...rest
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  const activeRawSrc = hasError ? fallbackSrc : src;
  const optimizedSrc = getOptimizedImageUrl(activeRawSrc, optimizationOptions);
  const autoSrcSet = srcSet || getResponsiveImageSrcSet(activeRawSrc, [360, 640, 1024], optimizationOptions);
  const resolvedWidth = width ?? optimizationOptions?.width ?? 600;
  const resolvedHeight = height ?? optimizationOptions?.height ?? 600;

  return (
    <div className={`${containerClassName} relative overflow-hidden bg-slate-100/70`}>
      {/* 🌟 Shimmer Skeleton Loader */}
      {!isLoaded && showShimmer && (
        <div className="absolute inset-0 z-10 animate-shimmer flex items-center justify-center bg-slate-100">
          <div className="w-8 h-8 rounded-full border-2 border-amber-500/20 border-t-amber-500 animate-spin opacity-40"></div>
        </div>
      )}

      {/* 🖼️ High-Speed Image */}
      <img
        src={optimizedSrc}
        srcSet={autoSrcSet}
        sizes={sizes || '(max-width: 640px) 92vw, (max-width: 1024px) 48vw, 400px'}
        width={resolvedWidth}
        height={resolvedHeight}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          setIsLoaded(true);
          onLoad?.(e);
        }}
        onError={(e) => {
          setHasError(true);
          setIsLoaded(true);
          onError?.(e);
        }}
        className={`transition-all duration-500 ease-out select-none ${
          isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.02]'
        } ${className}`}
        {...rest}
      />
    </div>
  );
};

export default OptimizedImage;

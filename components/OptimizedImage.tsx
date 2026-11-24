import React, { useState } from 'react';
import { getOptimizedImageUrl, ImageOptimizationOptions } from '../utils/cloudinary';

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
  fallbackSrc = 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=800&q=80',
  showShimmer = true,
  onLoad,
  onError,
  ...rest
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  const optimizedSrc = getOptimizedImageUrl(hasError ? fallbackSrc : src, optimizationOptions);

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

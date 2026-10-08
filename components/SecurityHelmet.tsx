import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Lang } from '../types';

interface SecurityHelmetProps {
  lang?: Lang;
  title?: string;
  description?: string;
}

export const SecurityHelmet: React.FC<SecurityHelmetProps> = ({
  lang = 'ar',
  title = 'Alaa Reklam | علاء ريكلام - حلول الطباعة والإعلان المتكاملة',
  description = 'منصة شركة العلاء المتكاملة: تصفح أكثر من 26 قسماً متخصصاً و400 منتج في عالم الطباعة والدعاية والإعلان في تركيا.'
}) => {
  return (
    <Helmet>
      {/* Primary HTML Attributes */}
      <html lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} />
      <title>{title}</title>
      <meta name="description" content={description} />

      {/* Production Security Meta Headers */}
      <meta httpEquiv="X-Content-Type-Options" content="nosniff" />
      <meta httpEquiv="X-XSS-Protection" content="1; mode=block" />
      <meta name="referrer" content="strict-origin-when-cross-origin" />
      
      {/* Content Security Policy for client-side evaluation */}
      <meta
        httpEquiv="Content-Security-Policy"
        content="default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; img-src 'self' https: data: blob:; font-src 'self' https: data:; connect-src 'self' https: wss:; frame-src 'self' https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'self' 'unsafe-inline' https:;"
      />

      {/* Cross-Origin Resource & Embedder Policies */}
      <meta httpEquiv="Cross-Origin-Opener-Policy" content="same-origin-allow-popups" />
    </Helmet>
  );
};

export default SecurityHelmet;

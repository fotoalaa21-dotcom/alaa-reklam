import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Lang, Product } from '../types';

export interface SEOProps {
  lang?: Lang;
  title?: string;
  description?: string;
  keywords?: string | string[];
  image?: string;
  url?: string;
  type?: 'website' | 'article' | 'product';
  price?: number;
  currency?: string;
  availability?: 'in stock' | 'out of stock' | 'preorder';
  canonicalUrl?: string;
  productObj?: Product | null;
}

export const SEOHelmet: React.FC<SEOProps> = ({
  lang = 'ar',
  title,
  description,
  keywords,
  image = 'https://images.unsplash.com/photo-1562577309-4932fdd64cd1?auto=format&fit=crop&w=1200&q=80',
  url,
  type = 'website',
  price,
  currency = 'TRY',
  availability = 'in stock',
  canonicalUrl,
  productObj
}) => {
  const defaultTitle = lang === 'ar'
    ? 'Alaa Reklam | علاء ريكلام - حلول الطباعة والإعلان المتكاملة في تركيا'
    : 'Alaa Reklam | Profesyonel Baskı ve Reklam Çözümleri Mersin';

  const defaultDesc = lang === 'ar'
    ? 'منصة شركة العلاء المتكاملة للطباعة والدعاية والإعلان: تصفح أكثر من 26 قسماً و400 منتج بأعلى جودة وأفضل الأسعار، شحن لجميع الولايات التركية.'
    : 'Alaa Reklam: 26+ uzman kategori ve 400+ ürün ile Türkiye genelinde profesyonel dijital baskı, tabela, kurumsal kimlik ve promosyon çözümleri.';

  const defaultKeywords = lang === 'ar'
    ? 'طباعة, دعاية وإعلان, لوحات, فينيل, كروت فيزيت, بروشورات, تركيا, مرسين, شركة العلاء'
    : 'baskı, reklam, tabela, folyo, kartvizit, broşür, türkiye, mersin, dijital baskı, alaa reklam';

  const metaTitle = title ? `${title} | Alaa Reklam` : defaultTitle;
  const metaDesc = description || defaultDesc;
  const formattedKeywords = Array.isArray(keywords) ? keywords.join(', ') : keywords;
  const metaKeywords = formattedKeywords ? `${formattedKeywords}, ${defaultKeywords}` : defaultKeywords;
  const currentUrl = url || (typeof window !== 'undefined' ? window.location.href : 'https://alaa-reklam.com');
  const canonical = canonicalUrl || currentUrl;

  // Generate language alternative URLs for hreflang tags
  const getLanguageUrl = (targetLang: string) => {
    if (typeof window === 'undefined') return 'https://alaa-reklam.com';
    const origin = window.location.origin;
    const pathname = window.location.pathname;
    
    // Strip existing language segment if present
    const segments = pathname.split('/').filter(Boolean);
    if (['ar', 'tr', 'en'].includes(segments[0])) {
      segments.shift();
    }
    
    const remainingPath = segments.join('/');
    const prefix = targetLang === 'x-default' ? 'ar' : targetLang;
    return `${origin}/${prefix}/${remainingPath}${window.location.search}`;
  };

  // Structured Data (JSON-LD)
  const productJsonLd = type === 'product' && productObj ? {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": lang === 'ar' ? productObj.nameAr : productObj.nameTr,
    "image": productObj.image || image,
    "description": lang === 'ar' ? productObj.descAr || metaDesc : productObj.descTr || metaDesc,
    "sku": productObj.id,
    "offers": {
      "@type": "Offer",
      "url": canonical,
      "priceCurrency": currency,
      "price": String(price || productObj.price || 150),
      "availability": availability === 'in stock' ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      "priceValidUntil": "2027-12-31"
    }
  } : null;

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": lang === 'ar' ? 'الرئيسية' : 'Anasayfa',
        "item": typeof window !== 'undefined' ? `${window.location.origin}/${lang}/` : `https://alaa-reklam.com/${lang}/`
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": lang === 'ar' ? 'المتجر' : 'Mağaza',
        "item": typeof window !== 'undefined' ? `${window.location.origin}/${lang}/shop` : `https://alaa-reklam.com/${lang}/shop`
      },
      ...(type === 'product' && productObj ? [{
        "@type": "ListItem",
        "position": 3,
        "name": lang === 'ar' ? productObj.nameAr : productObj.nameTr,
        "item": canonical
      }] : [])
    ]
  };

  return (
    <Helmet>
      {/* 🌐 HTML & Core Meta */}
      <html lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} />
      <title>{metaTitle}</title>
      <meta name="description" content={metaDesc} />
      <meta name="keywords" content={metaKeywords} />
      <link rel="canonical" href={canonical} />

      {/* 🌐 hreflang Tags (ar, tr, en, x-default) */}
      <link rel="alternate" hrefLang="ar" href={getLanguageUrl('ar')} />
      <link rel="alternate" hrefLang="tr" href={getLanguageUrl('tr')} />
      <link rel="alternate" hrefLang="en" href={getLanguageUrl('en')} />
      <link rel="alternate" hrefLang="x-default" href={getLanguageUrl('x-default')} />

      {/* 🔍 Open Graph / Facebook / WhatsApp */}
      <meta property="og:type" content={type} />
      <meta property="og:title" content={metaTitle} />
      <meta property="og:description" content={metaDesc} />
      <meta property="og:image" content={image} />
      <meta property="og:url" content={currentUrl} />
      <meta property="og:site_name" content="Alaa Reklam" />
      <meta property="og:locale" content={lang === 'ar' ? 'ar_AR' : 'tr_TR'} />

      {/* 🐦 Twitter Cards */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={metaTitle} />
      <meta name="twitter:description" content={metaDesc} />
      <meta name="twitter:image" content={image} />

      {/* 🏷️ Product Schema Attributes (if type is product) */}
      {type === 'product' && price && (
        <meta property="product:price:amount" content={String(price)} />
      )}
      {type === 'product' && (
        <meta property="product:price:currency" content={currency} />
      )}
      {type === 'product' && (
        <meta property="product:availability" content={availability} />
      )}

      {/* 📐 Structured Data (JSON-LD schemas) */}
      <script type="application/ld+json">
        {JSON.stringify(breadcrumbJsonLd)}
      </script>
      {productJsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(productJsonLd)}
        </script>
      )}

      {/* 🛡️ Production Security Headers */}
      <meta httpEquiv="X-Content-Type-Options" content="nosniff" />
      <meta httpEquiv="X-XSS-Protection" content="1; mode=block" />
      <meta name="referrer" content="strict-origin-when-cross-origin" />
      <meta
        httpEquiv="Content-Security-Policy"
        content="default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; img-src 'self' https: data: blob:; font-src 'self' https: data:; connect-src 'self' https: wss:; frame-src 'self' https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'self' 'unsafe-inline' https:;"
      />
      <meta httpEquiv="Cross-Origin-Opener-Policy" content="same-origin-allow-popups" />
    </Helmet>
  );
};

export default SEOHelmet;

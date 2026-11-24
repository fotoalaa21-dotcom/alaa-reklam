import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Lang, Product } from '../types';
import { useCompanyProfile } from '../utils/companyProfile';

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
  image,
  url,
  type = 'website',
  price,
  currency = 'TRY',
  availability = 'in stock',
  canonicalUrl,
  productObj
}) => {
  const company = useCompanyProfile();
  const defaultTitle = lang === 'ar'
    ? 'Alaa Reklam | علاء ريكلام - حلول الطباعة والإعلان المتكاملة في تركيا'
    : 'Alaa Reklam | Profesyonel Baskı ve Reklam Çözümleri Mersin';

  const defaultDesc = lang === 'ar'
    ? 'منصة شركة العلاء المتكاملة للطباعة والدعاية والإعلان: تصفح جميع الأقسام والخدمات بأعلى جودة وأفضل الأسعار، شحن لجميع الولايات التركية.'
    : 'Alaa Reklam: Uzman kategoriler ve geniş ürün yelpazesi ile Türkiye genelinde profesyonel dijital baskı, tabela, kurumsal kimlik ve promosyon çözümleri.';

  const defaultKeywords = lang === 'ar'
    ? 'طباعة, دعاية وإعلان, لوحات, فينيل, كروت فيزيت, بروشورات, تركيا, مرسين, شركة العلاء'
    : 'baskı, reklam, tabela, folyo, kartvizit, broşür, türkiye, mersin, dijital baskı, alaa reklam';

  const metaTitle = title ? `${title} | Alaa Reklam` : defaultTitle;
  const metaDesc = description || defaultDesc;
  const formattedKeywords = Array.isArray(keywords) ? keywords.join(', ') : keywords;
  const metaKeywords = formattedKeywords ? `${formattedKeywords}, ${defaultKeywords}` : defaultKeywords;
  const rawSiteBaseUrl = ((import.meta as any).env?.VITE_SITE_URL || 'https://alaa-reklam.com').replace(/\/+$/, '');
  const siteBaseUrl = rawSiteBaseUrl.startsWith('http://localhost')
    ? 'https://alaa-reklam.com'
    : rawSiteBaseUrl.replace(/^http:\/\//i, 'https://');
  const resolvedOgImage = image
    ? (image.startsWith('http') ? image : `${siteBaseUrl}${image.startsWith('/') ? '' : '/'}${image}`)
    : `${siteBaseUrl}/og-banner.png`;
  const rawPath = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : `/${lang}/`;
  const currentUrl = url
    ? (url.startsWith('http') ? url.replace(/^http:\/\/(?!localhost)/i, 'https://') : `${siteBaseUrl}${url.startsWith('/') ? '' : '/'}${url}`)
    : `${siteBaseUrl}${rawPath.startsWith('/') ? '' : '/'}${rawPath}`;
  const canonical = canonicalUrl
    ? (canonicalUrl.startsWith('http') ? canonicalUrl.replace(/^http:\/\/(?!localhost)/i, 'https://') : `${siteBaseUrl}${canonicalUrl.startsWith('/') ? '' : '/'}${canonicalUrl}`)
    : currentUrl;

  // Generate language alternative URLs for hreflang tags
  const getLanguageUrl = (targetLang: string) => {
    if (typeof window === 'undefined') return siteBaseUrl;
    const origin = siteBaseUrl || window.location.origin;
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
    "image": productObj.image || resolvedOgImage,
    "description": lang === 'ar' ? productObj.descAr || metaDesc : productObj.descTr || metaDesc,
    "sku": productObj.id,
    "offers": {
      "@type": "Offer",
      "url": canonical,
      "priceCurrency": "TRY",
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
        "item": `${siteBaseUrl}/${lang}/`
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": lang === 'ar' ? 'المتجر' : 'Mağaza',
        "item": `${siteBaseUrl}/${lang}/shop`
      },
      ...(type === 'product' && productObj ? [{
        "@type": "ListItem",
        "position": 3,
        "name": lang === 'ar' ? productObj.nameAr : productObj.nameTr,
        "item": canonical
      }] : [])
    ]
  };

  const formattedPhone = company.phone.startsWith('+') ? company.phone : `+${company.phone.replace(/^\+/, '')}`;

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": "https://alaa-reklam.com/#organization",
    "name": "Alaa Reklam | علاء ريكلام",
    "image": resolvedOgImage,
    "telephone": formattedPhone,
    "email": company.email,
    "url": siteBaseUrl,
    "priceRange": "₺₺",
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "Demirtaş, 203. Cad. NO: 133",
      "addressLocality": "Toroslar",
      "addressRegion": "Mersin",
      "postalCode": "33090",
      "addressCountry": "TR"
    },
    "geo": {
      "@type": "GeoCoordinates",
      "latitude": 36.8121,
      "longitude": 34.6415
    },
    "openingHoursSpecification": [
      {
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
        "opens": "09:00",
        "closes": "19:00"
      }
    ],
    "sameAs": [
      "https://www.instagram.com/alaareklam",
      "https://wa.me/905360618314"
    ],
    "availableLanguage": ["Arabic", "Turkish", "English"]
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
      <meta property="og:image" content={resolvedOgImage} />
      <meta property="og:url" content={currentUrl} />
      <meta property="og:site_name" content="Alaa Reklam" />
      <meta property="og:locale" content={lang === 'ar' ? 'ar_AR' : 'tr_TR'} />
      <meta property="og:locale:alternate" content={lang === 'ar' ? 'tr_TR' : 'ar_AR'} />

      {/* 🐦 Twitter Cards */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={metaTitle} />
      <meta name="twitter:description" content={metaDesc} />
      <meta name="twitter:image" content={resolvedOgImage} />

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
        {JSON.stringify(localBusinessJsonLd)}
      </script>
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
      <meta name="referrer" content="strict-origin-when-cross-origin" />
      <meta httpEquiv="Cross-Origin-Opener-Policy" content="same-origin-allow-popups" />
    </Helmet>
  );
};

export default SEOHelmet;

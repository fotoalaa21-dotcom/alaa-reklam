import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Lang, Product } from '../types';
import { useCompanyProfile } from '../utils/companyProfile';

export interface SEOFAQItem {
  question: string;
  answer: string;
}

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
  ratingValue?: number;
  reviewCount?: number;
  faqItems?: SEOFAQItem[];
  noindex?: boolean;
  googleSiteVerification?: string;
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
  productObj,
  ratingValue,
  reviewCount,
  faqItems,
  noindex = false,
  googleSiteVerification,
}) => {
  const company = useCompanyProfile();

  const pick = <T,>(ar: T, tr: T, en: T): T =>
    lang === 'ar' ? ar : lang === 'en' ? en : tr;

  const defaultTitle = pick(
    'علاء ريكلام | مطبعة ولوحات إعلانية في مرسين — شحن لكل تركيا',
    'Alaa Reklam | Mersin Dijital Baskı, Tabela ve Ambalaj Merkezi',
    'Alaa Reklam | Commercial Printing, Signage & Packaging in Turkey'
  );

  const defaultDesc = pick(
    'مطبعة ومصنع علاء ريكلام في مرسين: طباعة كروت فيزيت، بروشورات، ستيكرات، علب تغليف، ولوحات إعلانية مضيئة بأسعار المصنع وشحن سريع لجميع ولايات تركيا.',
    'Alaa Reklam Mersin: Kartvizit, broşür, etiket, özel kutu ambalaj ve ışıklı tabela üretimi. Doğrudan fabrika fiyatları ve tüm Türkiye’ye hızlı kargo.',
    'Alaa Reklam print & signage factory in Mersin, Turkey: business cards, brochures, custom packaging, vinyl stickers, and LED signage with fast nationwide shipping.'
  );

  const defaultKeywords = pick(
    'علاء ريكلام, مطبعة مرسين, طباعة كروت فيزيت, لوحات إعلانية, حروف بارزة, طباعة بروشورات, ستيكرات فينيل, علب تغليف, طباعة تركيا',
    'alaa reklam, mersin matbaa, dijital baskı, tabela, kutu harf, kartvizit, broşür, etiket, ambalaj kutu, türkiye baskı',
    'alaa reklam, printing turkey, mersin print shop, custom signage, business cards, brochures, vinyl stickers, custom packaging, led letters'
  );

  const metaTitle = title ? `${title} | Alaa Reklam` : defaultTitle;
  const metaDesc = (description || defaultDesc).slice(0, 165);
  const formattedKeywords = Array.isArray(keywords) ? keywords.join(', ') : keywords;
  const metaKeywords = formattedKeywords ? `${formattedKeywords}, ${defaultKeywords}` : defaultKeywords;

  const rawSiteBaseUrl = ((import.meta as any).env?.VITE_SITE_URL || 'https://alaa-reklam.com').replace(/\/+$/, '');
  const siteBaseUrl = rawSiteBaseUrl.startsWith('http://localhost')
    ? 'https://alaa-reklam.com'
    : rawSiteBaseUrl.replace(/^http:\/\//i, 'https://');

  const resolvedOgImage = image
    ? (image.startsWith('http') ? image : `${siteBaseUrl}${image.startsWith('/') ? '' : '/'}${image}`)
    : `${siteBaseUrl}/og-banner.png`;

  // Clean canonical path: omit tracking/filter query parameters (?utm_*, ?q=, ?fbclid=, etc.) to avoid duplicate indexing
  const cleanPathname = typeof window !== 'undefined'
    ? (window.location.pathname || `/${lang}/`).replace(/\/{2,}/g, '/')
    : `/${lang}/`;
  const currentUrl = url
    ? (url.startsWith('http') ? url.replace(/^http:\/\/(?!localhost)/i, 'https://') : `${siteBaseUrl}${url.startsWith('/') ? '' : '/'}${url}`)
    : `${siteBaseUrl}${cleanPathname.startsWith('/') ? '' : '/'}${cleanPathname}`;

  const canonical = canonicalUrl
    ? (canonicalUrl.startsWith('http') ? canonicalUrl.replace(/^http:\/\/(?!localhost)/i, 'https://') : `${siteBaseUrl}${canonicalUrl.startsWith('/') ? '' : '/'}${canonicalUrl}`)
    : currentUrl;

  const resolvedGscVerification = (() => {
    const direct = (googleSiteVerification || '').trim();
    if (direct) return direct;
    const envVal = String((import.meta as any).env?.VITE_GOOGLE_SITE_VERIFICATION || '').trim();
    if (envVal) return envVal;
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('alaa_site_config');
        if (raw) {
          const parsed = JSON.parse(raw);
          const stored = String(
            parsed?.systemSettings?.analytics?.googleSiteVerification ||
            parsed?.analytics?.googleSiteVerification ||
            ''
          ).trim();
          if (stored) return stored;
        }
      } catch (_) {}
    }
    return '';
  })();

  const ogLocale = pick('ar_AR', 'tr_TR', 'en_US');
  const alternateLocales = ['ar_AR', 'tr_TR', 'en_US'].filter((loc) => loc !== ogLocale);

  // Generate clean language alternative URLs for hreflang tags (without tracking query params)
  const getLanguageUrl = (targetLang: string) => {
    if (typeof window === 'undefined') return `${siteBaseUrl}/${targetLang === 'x-default' ? 'ar' : targetLang}/`;
    const origin = siteBaseUrl || window.location.origin;
    const pathname = window.location.pathname;

    const segments = pathname.split('/').filter(Boolean);
    if (['ar', 'tr', 'en'].includes(segments[0])) {
      segments.shift();
    }

    const remainingPath = segments.join('/');
    const prefix = targetLang === 'x-default' ? 'ar' : targetLang;
    return `${origin}/${prefix}/${remainingPath}`;
  };

  const resolvedProductName = productObj
    ? pick(productObj.nameAr, productObj.nameTr, productObj.nameEn || productObj.nameTr || productObj.nameAr)
    : '';
  const resolvedProductDesc = productObj
    ? pick(
        productObj.descAr || metaDesc,
        productObj.descTr || metaDesc,
        productObj.descEn || productObj.descTr || metaDesc
      )
    : metaDesc;

  const validNumericPrice = Number(price || productObj?.price || 0);

  // Structured Data: Product (JSON-LD)
  const productJsonLd = type === 'product' && productObj ? {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": resolvedProductName,
    "image": productObj.images && productObj.images.length > 0 ? productObj.images : [productObj.image || resolvedOgImage],
    "description": resolvedProductDesc,
    "sku": productObj.sku || productObj.id,
    "brand": {
      "@type": "Brand",
      "name": "Alaa Reklam"
    },
    "offers": {
      "@type": "Offer",
      "url": canonical,
      "priceCurrency": currency || "TRY",
      "price": String(validNumericPrice > 0 ? validNumericPrice : 150),
      "itemCondition": "https://schema.org/NewCondition",
      "availability": availability === 'in stock'
        ? "https://schema.org/InStock"
        : availability === 'preorder'
          ? "https://schema.org/PreOrder"
          : "https://schema.org/OutOfStock",
      "priceValidUntil": "2027-12-31",
      "seller": {
        "@type": "Organization",
        "name": "Alaa Reklam"
      }
    },
    ...(ratingValue && reviewCount && reviewCount > 0 ? {
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": Number(ratingValue).toFixed(1),
        "reviewCount": Math.floor(reviewCount),
        "bestRating": "5",
        "worstRating": "1"
      }
    } : {})
  } : null;

  // Structured Data: BreadcrumbList (JSON-LD)
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": pick('الرئيسية', 'Ana Sayfa', 'Home'),
        "item": `${siteBaseUrl}/${lang}/`
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": pick('المتجر', 'Mağaza', 'Shop'),
        "item": `${siteBaseUrl}/${lang}/shop`
      },
      ...(type === 'product' && productObj ? [{
        "@type": "ListItem",
        "position": 3,
        "name": resolvedProductName,
        "item": canonical
      }] : [])
    ]
  };

  // Structured Data: WebSite with SearchAction (JSON-LD)
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteBaseUrl}/#website`,
    "name": "Alaa Reklam | علاء ريكلام",
    "url": siteBaseUrl,
    "inLanguage": ["ar", "tr", "en"],
    "potentialAction": {
      "@type": "SearchAction",
      "target": `${siteBaseUrl}/${lang}/shop?q={search_term_string}`,
      "query-input": "required name=search_term_string"
    }
  };

  // Structured Data: FAQPage (JSON-LD, emitted when FAQ items are provided)
  const faqJsonLd = faqItems && faqItems.length > 0 ? {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": faqItems.slice(0, 12).map((item) => ({
      "@type": "Question",
      "name": item.question,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": item.answer
      }
    }))
  } : null;

  const formattedPhone = company.phone.startsWith('+') ? company.phone : `+${company.phone.replace(/^\+/, '')}`;

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${siteBaseUrl}/#organization`,
    "name": "Alaa Reklam | علاء ريكلام",
    "description": defaultDesc,
    "image": resolvedOgImage,
    "logo": `${siteBaseUrl}/icon-512.png`,
    "telephone": formattedPhone,
    "email": company.email,
    "url": siteBaseUrl,
    "priceRange": "₺₺",
    "areaServed": {
      "@type": "Country",
      "name": "Turkey"
    },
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
      <meta
        name="robots"
        content={noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'}
      />
      {resolvedGscVerification && (
        <meta name="google-site-verification" content={resolvedGscVerification} />
      )}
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
      <meta property="og:image:alt" content={metaTitle} />
      <meta property="og:url" content={currentUrl} />
      <meta property="og:site_name" content="Alaa Reklam" />
      <meta property="og:locale" content={ogLocale} />
      {alternateLocales.map((alt) => (
        <meta key={alt} property="og:locale:alternate" content={alt} />
      ))}

      {/* 🐦 Twitter Cards */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={metaTitle} />
      <meta name="twitter:description" content={metaDesc} />
      <meta name="twitter:image" content={resolvedOgImage} />
      <meta name="twitter:image:alt" content={metaTitle} />

      {/* 🏷️ Product Schema Attributes (if type is product) */}
      {type === 'product' && validNumericPrice > 0 && (
        <meta property="product:price:amount" content={String(validNumericPrice)} />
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
        {JSON.stringify(websiteJsonLd)}
      </script>
      <script type="application/ld+json">
        {JSON.stringify(breadcrumbJsonLd)}
      </script>
      {productJsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(productJsonLd)}
        </script>
      )}
      {faqJsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(faqJsonLd)}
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

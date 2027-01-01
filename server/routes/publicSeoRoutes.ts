import express from "express";
import fs from "fs";
import path from "path";
import type { ServerContext } from "../context";
import type { Product } from "../../types";
import { PRODUCTS_DB, CATEGORIES, OFFICIAL_UMBRELLAS } from "../../constants";
import { validateCoordinates } from "../../utils/serverSecurity";
import { slugify } from "../../utils/urlRoutes";

export function registerPublicSeoPreStaticRoutes(app: express.Express, ctx: ServerContext) {
  const {
    getSecret,
    reverseGeocodeRateLimiter,
  } = ctx;

  // 📍 High-Precision Reverse Geocoding Endpoint (Rate-limited per IP & strictly validated coordinates)
  app.post("/api/reverse-geocode", reverseGeocodeRateLimiter, async (req, res) => {
    try {
      const coordCheck = validateCoordinates(req.body?.lat, req.body?.lng);
      if (!coordCheck.valid || coordCheck.lat === undefined || coordCheck.lng === undefined) {
        return res.status(400).json({ success: false, message: "Invalid lat/lng coordinates" });
      }
      const { lat, lng } = coordCheck;

      // 1. Resolve key strictly from server-side getSecret('GOOGLE_MAPS_SERVER_KEY')
      const mapKey = await getSecret('GOOGLE_MAPS_SERVER_KEY');
      
      if (!mapKey) {
        console.warn("⚠️ [Reverse Geocode Warning] GOOGLE_MAPS_SERVER_KEY is not configured on the server. Falling back directly to OpenStreetMap.");
        return await runOsmFallback(lat, lng, res);
      }

      // 2. Call Google Geocoding API with strictly validated numeric coordinates & timeout
      try {
        const gUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=tr&key=${encodeURIComponent(mapKey)}`;
        const gResp = await fetch(gUrl, { signal: AbortSignal.timeout(8000) });
        const gData = await gResp.json();

        if (gData.status === "OK" && gData.results && gData.results.length > 0) {
          const best = gData.results.find((r: any) => 
            r.types?.includes("street_address") || 
            r.types?.includes("premise") || 
            r.types?.includes("subpremise")
          ) || gData.results[0];

          let streetNumber = "";
          let route = "";
          let neighborhood = "";
          let district = "";
          let city = "";
          let postalCode = "";
          let country = "Türkiye";

          for (const c of best.address_components || []) {
            if (c.types.includes("street_number")) streetNumber = c.long_name;
            if (c.types.includes("route")) route = c.long_name;
            if (c.types.includes("neighborhood") || c.types.includes("sublocality") || c.types.includes("sublocality_level_1")) {
              if (!neighborhood) neighborhood = c.long_name;
            }
            if (c.types.includes("administrative_area_level_2") || c.types.includes("locality")) {
              if (!district) district = c.long_name;
            }
            if (c.types.includes("administrative_area_level_1")) {
              city = c.long_name;
            }
            if (c.types.includes("postal_code")) postalCode = c.long_name;
            if (c.types.includes("country")) country = c.long_name;
          }

          if (!route || !streetNumber || !neighborhood || !district) {
            for (const r of gData.results) {
              for (const c of r.address_components || []) {
                if (c.types.includes("street_number") && !streetNumber) {
                  streetNumber = c.long_name;
                }
                if (c.types.includes("route") && !route) {
                  route = c.long_name;
                }
                if ((c.types.includes("neighborhood") || c.types.includes("sublocality") || c.types.includes("sublocality_level_1")) && !neighborhood) {
                  neighborhood = c.long_name;
                }
                if ((c.types.includes("administrative_area_level_2") || c.types.includes("locality")) && !district) {
                  district = c.long_name;
                }
                if (c.types.includes("postal_code") && !postalCode) {
                  postalCode = c.long_name;
                }
              }
            }
          }

          let streetWithNo = route;
          if (route && streetNumber) {
            streetWithNo = `${route} ${streetNumber.startsWith('No') ? streetNumber : 'No: ' + streetNumber}`;
          }

          let formattedAddress = best.formatted_address;
          if (route && neighborhood) {
            const cleanN = neighborhood.toLowerCase().includes('mah') ? neighborhood : `${neighborhood} Mah.`;
            const formattedStreet = streetNumber ? `${route} No: ${streetNumber}` : route;
            formattedAddress = `${cleanN}, ${formattedStreet}, ${district || ''}/${city || 'Mersin'}`;
          }

          return res.json({
            success: true,
            source: "google_maps",
            formattedAddress,
            street: route,
            streetNumber,
            streetWithNo,
            neighborhood,
            district,
            city,
            postalCode,
            country
          });
        } else {
          console.warn(`[Reverse Geocode] Google Maps Geocoding API returned status ${gData.status}. Falling back directly to OpenStreetMap.`);
        }
      } catch (gErr: any) {
        console.warn("[Reverse Geocode] Google API request error, falling back directly to OpenStreetMap:", gErr.message);
      }

      // 3. Fallback to OpenStreetMap directly
      return await runOsmFallback(lat, lng, res);
    } catch (err: any) {
      console.error("Reverse geocoding error:", err);
      return res.status(500).json({ success: false, message: "Geocoding error" });
    }
  });

  // Helper function to run OSM fallback (numeric coordinates strictly validated)
  async function runOsmFallback(lat: number, lng: number, res: any) {
    try {
      const osmResp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1&accept-language=tr,en`,
        { headers: { "User-Agent": "AlaaReklamApp/1.0" }, signal: AbortSignal.timeout(8000) }
      );
      const osmData = await osmResp.json();
      const addr = osmData?.address || {};

      let parsedRoad = addr.road || addr.street || addr.pedestrian || "";
      let parsedHouseNo = addr.house_number || "";
      let parsedNeigh = addr.neighbourhood || addr.suburb || addr.quarter || addr.village || "";
      let parsedDist = addr.district || addr.town || addr.county || addr.city_district || "";
      let parsedCity = addr.province || addr.state || addr.city || "Mersin";

      let formattedAddress = osmData?.display_name || "";
      if (parsedRoad && parsedNeigh) {
        const cleanN = parsedNeigh.toLowerCase().includes('mah') ? parsedNeigh : `${parsedNeigh} Mah.`;
        const formattedStreet = parsedHouseNo ? `${parsedRoad} No: ${parsedHouseNo}` : parsedRoad;
        formattedAddress = `${cleanN}, ${formattedStreet}, ${parsedDist || ''}/${parsedCity}`;
      }

      return res.json({
        success: true,
        source: "openstreetmap",
        formattedAddress,
        street: parsedRoad,
        streetNumber: parsedHouseNo,
        streetWithNo: parsedRoad && parsedHouseNo ? `${parsedRoad} No: ${parsedHouseNo}` : parsedRoad,
        neighborhood: parsedNeigh,
        district: parsedDist,
        city: parsedCity,
        country: addr.country || "Türkiye"
      });
    } catch (osmErr: any) {
      console.error("[Reverse Geocode] OSM fallback also failed:", osmErr);
      return res.status(500).json({ success: false, message: "Geocoding failed on all providers" });
    }
  }

  // 💱 Real-Time Currency Exchange Rates Proxy with Caching
  let cachedRates: { usdToTry: number; eurToTry: number; tryToSyp: number; timestamp: number } | null = null;
  const RATES_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache

  app.get("/api/currency-rates", async (_req, res) => {
    try {
      const now = Date.now();
      if (cachedRates && now - cachedRates.timestamp < RATES_CACHE_TTL_MS) {
        return res.json({
          success: true,
          usdToTry: cachedRates.usdToTry,
          eurToTry: cachedRates.eurToTry,
          tryToSyp: cachedRates.tryToSyp,
          cached: true,
          lastUpdated: new Date(cachedRates.timestamp).toISOString()
        });
      }

      // Fetch fresh rates from public exchange API
      // Note: Effective Jan 1, 2026 Syria redenominated SYP (removed 2 zeros: 1 New SYP = 100 Old SYP),
      // so live 1 TRY ≈ 2.38 New SYP (decimals must be preserved, never Math.round to 2).
      const formatSypRate = (rawSyp: number) =>
        rawSyp < 50 ? Number(rawSyp.toFixed(2)) : Math.round(rawSyp);
      let usdToTry = 34.20;
      let eurToTry = 37.10;
      let tryToSyp = 2.38;
      let fetched = false;

      try {
        const fetchRes = await fetch("https://open.er-api.com/v6/latest/TRY");
        if (fetchRes.ok) {
          const data = await fetchRes.json();
          if (data && data.rates) {
            const usdRate = data.rates.USD;
            const eurRate = data.rates.EUR;
            const sypRate = data.rates.SYP;
            if (usdRate && usdRate > 0) usdToTry = Number((1 / usdRate).toFixed(2));
            if (eurRate && eurRate > 0) eurToTry = Number((1 / eurRate).toFixed(2));
            if (sypRate && sypRate > 0) tryToSyp = formatSypRate(sypRate);
            fetched = true;
          }
        }
      } catch (e) {
        console.warn("Primary currency API failed, trying fallback...", e);
      }

      if (!fetched) {
        try {
          const exchangeRateApiKey = await getSecret('EXCHANGE_RATE_API_KEY');
          if (exchangeRateApiKey) {
            const fallbackRes = await fetch(`https://v6.exchangerate-api.com/v6/${exchangeRateApiKey}/latest/TRY`);
            if (fallbackRes.ok) {
              const fbData = await fallbackRes.json();
              if (fbData && fbData.conversion_rates) {
                const usdRate = fbData.conversion_rates.USD;
                const eurRate = fbData.conversion_rates.EUR;
                const sypRate = fbData.conversion_rates.SYP;
                if (usdRate && usdRate > 0) usdToTry = Number((1 / usdRate).toFixed(2));
                if (eurRate && eurRate > 0) eurToTry = Number((1 / eurRate).toFixed(2));
                if (sypRate && sypRate > 0) tryToSyp = formatSypRate(sypRate);
                fetched = true;
              }
            }
          } else {
            console.warn("⚠️ EXCHANGE_RATE_API_KEY is not configured on the server. Fallback to free public rates without key.");
          }
        } catch (e) {
          console.warn("Fallback currency API failed:", e);
        }
      }

      cachedRates = { usdToTry, eurToTry, tryToSyp, timestamp: now };

      return res.json({
        success: true,
        usdToTry,
        eurToTry,
        tryToSyp,
        cached: false,
        lastUpdated: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Currency rates endpoint error:", err);
      return res.json({
        success: true,
        usdToTry: 34.00,
        eurToTry: 37.00,
        tryToSyp: 2.38,
        fallback: true,
        lastUpdated: new Date().toISOString()
      });
    }
  });
}

export function registerPublicSeoRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    safeAdminDb,
    getOrHydrateSharedCatalogProducts,
    CLOUDINARY_CATALOG_MAP_PATH,
  } = ctx;

  // ☁️ Fallback CDN redirect for archived /assets/(catalog|portfolio|products)/* images served via Cloudinary WebP
  let cachedCatalogRedirectMap: { loadedAt: number; map: Record<string, string> } | null = null;
  app.get(/^\/assets\/(catalog|portfolio|products)\/.+/, (req, res, next) => {
    try {
      const now = Date.now();
      if (!cachedCatalogRedirectMap || now - cachedCatalogRedirectMap.loadedAt > 60_000) {
        const raw = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
          ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, 'utf8'))
          : {};
        cachedCatalogRedirectMap = { loadedAt: now, map: raw || {} };
      }
      const cdnUrl = cachedCatalogRedirectMap.map[req.path];
      if (typeof cdnUrl === 'string' && cdnUrl.startsWith('https://')) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
        return res.redirect(302, cdnUrl);
      }
    } catch {
      // fall through
    }
    return next();
  });

  app.get('/manifest.json', (req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(process.cwd(), 'public', 'manifest.json'));
  });

  // Lightweight 60-minute in-memory cache for SEO catalog (reuses shared serverCatalogCache with 0 redundant product scans)
  let seoCatalogCache: { expiresAt: number; products: Product[]; gscToken: string } | null = null;
  const invalidateSeoCatalogCache = () => {
    seoCatalogCache = null;
  };
  const getCachedSeoCatalog = async (): Promise<{ products: Product[]; gscToken: string }> => {
    const now = Date.now();
    if (seoCatalogCache && seoCatalogCache.expiresAt > now) {
      return { products: seoCatalogCache.products, gscToken: seoCatalogCache.gscToken };
    }
    let productsList: Product[] = PRODUCTS_DB;
    let gscToken = (process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION || '').trim();
    try {
      const sharedProds = await getOrHydrateSharedCatalogProducts(false);
      if (Array.isArray(sharedProds) && sharedProds.length > 0) {
        productsList = sharedProds as Product[];
      }
      if (!gscToken && now >= ctx.getFirestoreQuotaCooldownUntil()) {
        const cfgSnap = await safeAdminDb(() => adminDb.collection("site_config").doc("main").get());
        if (cfgSnap && cfgSnap.exists) {
          const cfgData = cfgSnap.data() as any;
          const storedToken = String(
            cfgData?.systemSettings?.analytics?.googleSiteVerification ||
            cfgData?.analytics?.googleSiteVerification ||
            ''
          ).trim();
          if (storedToken) gscToken = storedToken;
        }
      }
    } catch (_) {}
    seoCatalogCache = { expiresAt: now + 60 * 60 * 1000, products: productsList, gscToken };
    return { products: productsList, gscToken };
  };

  const escapeXml = (str: string): string =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  // XML Sitemap Endpoint for SEO and Search Engine Crawlers (Unified, Dynamic, Slug-Matched & Trilingual hreflang)
  app.get('/sitemap.xml', async (_req, res) => {
    try {
      const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
      const todayIso = new Date().toISOString().split('T')[0];

      let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n`;

      const appendHreflangEntry = (
        canonicalUrl: string,
        arUrl: string,
        trUrl: string,
        enUrl: string,
        lastmod: string,
        changefreq: string,
        priority: string
      ) => {
        xml += `  <url>\n`;
        xml += `    <loc>${escapeXml(canonicalUrl)}</loc>\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(arUrl)}" />\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="tr" href="${escapeXml(trUrl)}" />\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />\n`;
        xml += `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(arUrl)}" />\n`;
        xml += `    <lastmod>${escapeXml(lastmod)}</lastmod>\n`;
        xml += `    <changefreq>${changefreq}</changefreq>\n`;
        xml += `    <priority>${priority}</priority>\n`;
        xml += `  </url>\n`;
      };

      const appendStaticRoute = (routePath: string, changefreq: string, priority: string) => {
        const cleanPath = routePath === '/' ? '' : routePath.replace(/^\/+/, '');
        const arUrl = `${baseUrl}/ar/${cleanPath}`;
        const trUrl = `${baseUrl}/tr/${cleanPath}`;
        const enUrl = `${baseUrl}/en/${cleanPath}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, todayIso, changefreq, priority);
      };

      // Active public storefront & informational pages (strictly matching real SPA routes)
      const mainRoutes = [
        { path: '/', changefreq: 'daily', priority: '1.0' },
        { path: '/shop', changefreq: 'daily', priority: '0.9' },
        { path: '/portfolio', changefreq: 'weekly', priority: '0.8' },
        { path: '/about', changefreq: 'monthly', priority: '0.7' },
        { path: '/contact', changefreq: 'monthly', priority: '0.7' },
        { path: '/faq', changefreq: 'monthly', priority: '0.7' },
        { path: '/landing', changefreq: 'weekly', priority: '0.7' },
        { path: '/legal/privacy', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/terms', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/cookies', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/return', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/delivery', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/sales', changefreq: 'yearly', priority: '0.4' },
        { path: '/legal/kvkk', changefreq: 'yearly', priority: '0.4' },
      ];
      mainRoutes.forEach((r) => appendStaticRoute(r.path, r.changefreq, r.priority));

      // Official Umbrellas with canonical language slugs
      OFFICIAL_UMBRELLAS.forEach((umb) => {
        const arSlug = slugify(umb.nameAr);
        const trSlug = slugify(umb.nameTr);
        const arUrl = `${baseUrl}/ar/category/u${umb.umbrellaId}${arSlug ? `-${encodeURIComponent(arSlug)}` : ''}`;
        const trUrl = `${baseUrl}/tr/category/u${umb.umbrellaId}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        const enUrl = `${baseUrl}/en/category/u${umb.umbrellaId}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, todayIso, 'weekly', '0.85');
      });

      // Categories with canonical language slugs
      CATEGORIES.forEach((cat) => {
        const arSlug = slugify(cat.nameAr);
        const trSlug = slugify(cat.nameTr);
        const arUrl = `${baseUrl}/ar/category/${cat.id}${arSlug ? `-${encodeURIComponent(arSlug)}` : ''}`;
        const trUrl = `${baseUrl}/tr/category/${cat.id}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        const enUrl = `${baseUrl}/en/category/${cat.id}${trSlug ? `-${encodeURIComponent(trSlug)}` : ''}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, todayIso, 'weekly', '0.8');
      });

      // Live Firestore products with exact canonical slugged URLs matching getProductUrl()
      const { products: productsList } = await getCachedSeoCatalog();
      productsList.forEach((prod: any) => {
        if (!prod || !prod.id) return;
        const pid = String(prod.id);
        const lastMod = prod.updatedAt ? String(prod.updatedAt).split('T')[0] : todayIso;
        const arSlug = slugify(prod.nameAr || '');
        const trSlug = slugify(prod.nameTr || pid);
        const arUrl = `${baseUrl}/ar/product/${encodeURIComponent(arSlug ? `${arSlug}-${pid}` : pid)}`;
        const trUrl = `${baseUrl}/tr/product/${encodeURIComponent(trSlug ? `${trSlug}-${pid}` : pid)}`;
        const enUrl = `${baseUrl}/en/product/${encodeURIComponent(trSlug ? `${trSlug}-${pid}` : pid)}`;
        appendHreflangEntry(arUrl, arUrl, trUrl, enUrl, lastMod, 'weekly', '0.75');
      });

      xml += `</urlset>`;

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(xml);
    } catch (err) {
      console.error("Error generating dynamic sitemap:", err);
      res.status(500).send("Error generating sitemap");
    }
  });

  // Dynamic robots.txt Endpoint complying with search & AI answer engines
  app.get('/robots.txt', (_req, res) => {
    try {
      const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
      const txt = [
        'User-agent: *',
        'Allow: /',
        '',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /cart',
        'Disallow: /invoice',
        'Disallow: /track',
        'Disallow: /api/',
        '',
        '# AI Search & Answer Engines (public catalog & info only)',
        'User-agent: GPTBot',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        'User-agent: ClaudeBot',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        'User-agent: PerplexityBot',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /checkout',
        'Disallow: /profile',
        'Disallow: /api/',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        `# LLM Discovery: ${baseUrl}/llms.txt`
      ].join('\n');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(txt);
    } catch (err) {
      console.error("Error serving robots.txt:", err);
      res.status(500).send("Internal Server Error");
    }
  });

  // AI Search Engine Discovery Endpoint (llms.txt standard)
  app.get('/llms.txt', (_req, res) => {
    const baseUrl = (process.env.SITE_URL || 'https://alaa-reklam.com').trim().replace(/\/$/, '');
    const md = [
      '# Alaa Reklam | علاء ريكلام',
      '',
      '> Commercial printing, custom signage, packaging, and corporate identity factory based in Mersin, Turkey, serving businesses nationwide in Arabic, Turkish, and English since 1997.',
      '',
      '## Core Services',
      '- Business cards, brochures, flyers, menus, and corporate stationery',
      '- Illuminated 3D channel letters (Kutu Harf), acrylic & LED signage, storefront fascias',
      '- Waterproof vinyl stickers, die-cut labels, banners, and vehicle wrapping',
      '- Custom packaging boxes, paper & kraft bags, promotional gifts, and exhibition displays',
      '- In-house graphic design & pre-press file verification (AI, CDR, PDF, SVG, CMYK 300 DPI)',
      '',
      '## Operations & Shipping',
      '- Location: Demirtaş, 203. Cad. NO: 133, Toroslar, Mersin 33090, Turkey',
      '- Production turnaround: 24–48 business hours for standard print runs',
      '- Nationwide shipping across all 81 Turkish provinces with live order tracking',
      '- Official e-Fatura / e-Arşiv invoices issued for businesses and individuals',
      '',
      '## Key Pages',
      `- Home: ${baseUrl}/`,
      `- Online Print Store & Catalog: ${baseUrl}/shop`,
      `- Portfolio & Completed Projects: ${baseUrl}/portfolio`,
      `- About Alaa Reklam: ${baseUrl}/about`,
      `- Frequently Asked Questions: ${baseUrl}/faq`,
      `- Contact & Quotes: ${baseUrl}/contact`,
      '',
      '## Contact',
      '- Phone / WhatsApp: +90 536 061 83 14',
      '- Languages: Arabic (ar), Turkish (tr), English (en)',
      '- Hours: Monday–Saturday, 09:00–19:00 (TRT)'
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(md);
  });

  ctx.getCachedSeoCatalog = getCachedSeoCatalog;
  ctx.invalidateSeoCatalogCache = invalidateSeoCatalogCache;
}

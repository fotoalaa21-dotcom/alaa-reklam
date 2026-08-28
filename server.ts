import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import * as XLSX from "xlsx";
import { initializeApp as initAdminApp, getApps as getAdminApps } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";

if (getAdminApps().length === 0) {
  initAdminApp({
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam'
  });
}
const adminDb = getAdminFirestore();

async function startServer() {
  const app = express();
  const PORT = 3000;


  // Crucial middleware to parse json bodies
  app.use(express.json({ limit: '10mb' }));

  // Dynamic SEO Robots.txt
  app.get("/robots.txt", (req, res) => {
    res.type("text/plain");
    const host = req.get('host') || 'alaa-reklam.com';
    res.send(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: https://${host}/sitemap.xml`);
  });

  // 📊 Google Sheets CSV Live Proxy Endpoint with Universal Parsing
  app.post("/api/proxy-sheet-csv", async (req, res) => {
    try {
      const { url } = req.body;
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: "يرجى إدخال رابط جدول بيانات صالح" });
      }

      let inputUrl = url.trim();
      const urlsToTry: { url: string; isBinary?: boolean }[] = [];

      // Extract GID if present
      const gidMatch = inputUrl.match(/[#&?]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      const cacheBust = `&_t=${Date.now()}`;

      // 1. Direct CSV / Published URL
      if (inputUrl.includes('/pub?output=csv') || inputUrl.includes('/export?format=csv') || inputUrl.includes('out:csv')) {
        urlsToTry.push({ url: `${inputUrl}${inputUrl.includes('?') ? '&' : '?'}_t=${Date.now()}` });
      }

      // 2. Published Web Sheet (d/e/2PACX-...)
      const pubMatch = inputUrl.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]+)/);
      if (pubMatch) {
        const pubId = pubMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=tsv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=xlsx${gidParam}${cacheBust}`, isBinary: true });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/e/${pubId}/pubhtml?_t=${Date.now()}` });
      }

      // 3. Drive File Link (drive.google.com/file/d/...) or open?id=...
      const driveMatch = inputUrl.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9-_]+)/);
      if (driveMatch) {
        const driveId = driveMatch[1];
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${driveId}/gviz/tq?tqx=out:csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${driveId}/export?format=csv${gidParam}${cacheBust}` });
        urlsToTry.push({ url: `https://drive.google.com/uc?export=download&id=${driveId}&_t=${Date.now()}`, isBinary: true });
      }

      // 4. Standard Google Sheets doc ID (/spreadsheets/d/...)
      const sheetIdMatch = inputUrl.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]+)/);
      if (sheetIdMatch) {
        const sheetId = sheetIdMatch[1];
        // Priority 1: Google Visualization CSV (most permissive for shared links)
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidParam}${cacheBust}` });
        // Priority 2: Standard Export CSV
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}${cacheBust}` });
        // Priority 3: Standard Export TSV
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=tsv${gidParam}${cacheBust}` });
        // Priority 4: Standard Export XLSX binary
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx&_t=${Date.now()}`, isBinary: true });
        // Priority 5: GViz JSON
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json${gidParam}${cacheBust}` });
      }

      // 5. If user pasted just a Google Sheet ID directly
      if (/^[a-zA-Z0-9-_]{30,60}$/.test(inputUrl)) {
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${inputUrl}/gviz/tq?tqx=out:csv&_t=${Date.now()}` });
        urlsToTry.push({ url: `https://docs.google.com/spreadsheets/d/${inputUrl}/export?format=csv&_t=${Date.now()}` });
      }

      // Fallback: try raw inputUrl as well
      if (!urlsToTry.some(u => u.url === inputUrl)) {
        urlsToTry.push({ url: inputUrl });
      }

      let lastError = '';
      for (const item of urlsToTry) {
        try {
          const fetchCtrl = new AbortController();
          const fetchTimeout = setTimeout(() => fetchCtrl.abort(), 7000); // 7s max per URL attempt

          const response = await fetch(item.url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
              'Accept': item.isBinary ? '*/*' : 'text/csv,text/plain,text/html,application/json,*/*'
            },
            redirect: 'follow',
            signal: fetchCtrl.signal
          }).finally(() => clearTimeout(fetchTimeout));

          if (!response.ok) {
            lastError = `Status ${response.status}: ${response.statusText}`;
            continue;
          }

          // Case A: Binary XLSX/buffer
          if (item.isBinary) {
            const arrayBuf = await response.arrayBuffer();
            if (arrayBuf && arrayBuf.byteLength > 100) {
              try {
                const wb = XLSX.read(new Uint8Array(arrayBuf), { type: 'array' });
                if (wb.SheetNames && wb.SheetNames.length > 0) {
                  const ws = wb.Sheets[wb.SheetNames[0]];
                  const csvText = XLSX.utils.sheet_to_csv(ws);
                  if (csvText && csvText.trim().length > 10) {
                    return res.json({ success: true, csvText });
                  }
                }
              } catch (parseErr) {
                // Not a valid workbook, continue
              }
            }
          }

          const text = await response.text();
          const trimmed = text.trim();

          // Case B: GViz JSON response: google.visualization.Query.setResponse({...})
          if (trimmed.includes('google.visualization.Query.setResponse(')) {
            try {
              const jsonStr = trimmed.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
              const parsed = JSON.parse(jsonStr);
              if (parsed.table && parsed.table.rows) {
                const matrix: any[][] = [];
                // Headers
                const headers = (parsed.table.cols || []).map((c: any) => c.label || c.id || '');
                matrix.push(headers);
                // Rows
                parsed.table.rows.forEach((r: any) => {
                  const rowValues = (r.c || []).map((cell: any) => (cell ? (cell.v !== undefined ? cell.v : (cell.f || '')) : ''));
                  matrix.push(rowValues);
                });
                const ws = XLSX.utils.aoa_to_sheet(matrix);
                const csvText = XLSX.utils.sheet_to_csv(ws);
                if (csvText && csvText.trim().length > 10) {
                  return res.json({ success: true, csvText });
                }
              }
            } catch (jsonErr) {
              // Ignore and continue
            }
          }

          // Case C: HTML Table (e.g. /pubhtml or published Google Sheet)
          if (trimmed.includes('<table') && trimmed.includes('</table>')) {
            try {
              const wb = XLSX.read(trimmed, { type: 'string' });
              if (wb.SheetNames && wb.SheetNames.length > 0) {
                const ws = wb.Sheets[wb.SheetNames[0]];
                const csvText = XLSX.utils.sheet_to_csv(ws);
                if (csvText && csvText.trim().length > 10) {
                  return res.json({ success: true, csvText });
                }
              }
            } catch (htmlErr) {
              // Ignore and continue
            }
          }

          // Case D: Pure CSV / TSV text (check it's not an HTML login/error page)
          if (!trimmed.startsWith('<!DOCTYPE') && !trimmed.startsWith('<html') && trimmed.length > 0) {
            return res.json({ success: true, csvText: trimmed });
          }

          // If it was an HTML page with Google Accounts Login, it means sheet is private
          if (trimmed.includes('accounts.google.com') || trimmed.includes('ServiceLogin') || trimmed.includes('Sign in')) {
            lastError = 'الجدول محمي وخاص (يتطلب تسجيل الدخول). يرجى تغيير إذن المشاركة إلى "أي شخص لديه الرابط يمكنه العرض".';
          }
        } catch (e: any) {
          lastError = e.message;
        }
      }

      return res.status(400).json({
        error: lastError || `تعذر جلب الجدول. تأكد من ضبط إذن مشاركة جدول Google على: (أي شخص لديه الرابط يمكنه العرض - Anyone with the link can view).`
      });
    } catch (err: any) {
      console.error("Error in /api/proxy-sheet-csv:", err);
      return res.status(500).json({ error: err.message || "فشل جلب بيانات جدول جوجل" });
    }
  });

  // Dynamic SEO Sitemap.xml
  app.get("/sitemap.xml", (req, res) => {
    res.type("application/xml");
    const host = req.get('host') || 'alaa-reklam.com';
    const baseUrl = `https://${host}`;
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${baseUrl}/#products</loc>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${baseUrl}/#calculator</loc>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>`;
    res.send(sitemap);
  });

  // Client error logging endpoint
  app.post("/api/log-error", (req, res) => {
    const { error, info, page, userAgent } = req.body;
    console.error("🔴 Client Error Logged:", { error, info, page, userAgent, time: new Date().toISOString() });
    res.json({ success: true });
  });

  // 🎡 IN-MEMORY FALLBACK STORE FOR SPIN WHEEL
  let memorySpinConfig = {
    enabledAfterLogin: true,
    enabledAfterPurchase: true,
    spinsAllowedPerPeriod: 10,
    periodInDays: 1,
    prizes: [
      { id: "prize_1", discountAmount: 10, probability: 40, minOrderValue: 100, label: "خصم 10 TL" },
      { id: "prize_2", discountAmount: 25, probability: 30, minOrderValue: 250, label: "خصم 25 TL" },
      { id: "prize_3", discountAmount: 50, probability: 20, minOrderValue: 500, label: "خصم 50 TL" },
      { id: "prize_4", discountAmount: 100, probability: 10, minOrderValue: 1000, label: "خصم 100 TL" }
    ]
  };
  const memorySpinHistory: Array<{ userId: string; timestampMs: number; prizeId: string; couponCode: string; triggerType: string }> = [];

  // Helper to safely execute adminDb operations
  const safeAdminDb = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };

  // 🎡 SPIN WHEEL CONFIG ENDPOINTS
  app.get("/api/spin-wheel-config", async (req, res) => {
    const snap = await safeAdminDb(async () => {
      const docRef = adminDb.collection("spin_wheel_config").doc("default");
      return await docRef.get();
    });
    if (snap && snap.exists) {
      memorySpinConfig = snap.data() as any;
    }
    return res.json({ success: true, config: memorySpinConfig });
  });

  app.post("/api/spin-wheel-config", async (req, res) => {
    try {
      const { config } = req.body;
      if (!config || !Array.isArray(config.prizes)) {
        return res.status(400).json({ error: "Invalid config object" });
      }
      memorySpinConfig = { ...memorySpinConfig, ...config };
      await safeAdminDb(async () => {
        const docRef = adminDb.collection("spin_wheel_config").doc("default");
        await docRef.set(config, { merge: true });
      });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Error saving config" });
    }
  });

  // 🎡 SECURE SPIN WHEEL ENDPOINT
  app.post("/api/spin-wheel", async (req, res) => {
    try {
      const { userId, triggerType } = req.body;
      if (!userId) {
        return res.status(400).json({ success: false, reason: "userId is required" });
      }

      let config = memorySpinConfig;
      const snap = await safeAdminDb(async () => {
        const docRef = adminDb.collection("spin_wheel_config").doc("default");
        return await docRef.get();
      });
      if (snap && snap.exists) {
        config = snap.data() as any;
        memorySpinConfig = config;
      }

      // Check event trigger activation
      if (triggerType === 'afterLogin' && !config.enabledAfterLogin) {
        return res.status(400).json({ success: false, reason: "Spin wheel is disabled after login" });
      }
      if (triggerType === 'afterPurchase' && !config.enabledAfterPurchase) {
        return res.status(400).json({ success: false, reason: "Spin wheel is disabled after purchase" });
      }

      // 2. Check spin history for user within periodInDays
      const periodInDays = Number(config.periodInDays) || 1;
      const spinsAllowed = Number(config.spinsAllowedPerPeriod) || 10;
      const cutoffMs = Date.now() - (periodInDays * 24 * 60 * 60 * 1000);

      let recentSpinsCount = 0;
      const historySnap = await safeAdminDb(async () => {
        return await adminDb
          .collection("spin_wheel_history")
          .where("userId", "==", userId)
          .get();
      });

      if (historySnap) {
        historySnap.forEach((doc) => {
          const data = doc.data();
          const ts = data.timestampMs || (data.timestamp ? new Date(data.timestamp).getTime() : 0);
          if (ts >= cutoffMs) {
            recentSpinsCount++;
          }
        });
      } else {
        recentSpinsCount = memorySpinHistory.filter(h => h.userId === userId && h.timestampMs >= cutoffMs).length;
      }

      if (recentSpinsCount >= spinsAllowed) {
        return res.status(429).json({
          success: false,
          reason: "لقد استنفدت عدد مرات اللف المسموحة لهذه الفترة.",
          remainingSpins: 0
        });
      }

      // 3. Server-side Weighted Random prize selection
      const prizes = config.prizes || [];
      if (prizes.length === 0) {
        return res.status(500).json({ success: false, reason: "No prizes configured" });
      }

      const totalProb = prizes.reduce((sum: number, p: any) => sum + (Number(p.probability) || 0), 0) || 100;
      const rand = Math.random() * totalProb;

      let cumulative = 0;
      let winningIndex = 0;
      for (let i = 0; i < prizes.length; i++) {
        cumulative += Number(prizes[i].probability) || 0;
        if (rand <= cumulative) {
          winningIndex = i;
          break;
        }
      }
      const winningPrize = prizes[winningIndex];

      // 4. Generate unique coupon
      const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
      const couponCode = `SPIN-${randomSuffix}`;
      const expiryDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const newCoupon = {
        id: couponCode,
        code: couponCode,
        discountAmount: Number(winningPrize.discountAmount) || 0,
        discountPercent: 0,
        discountType: 'fixed' as const,
        isActive: true,
        minOrderAmount: Number(winningPrize.minOrderValue) || 0,
        createdDate: new Date().toISOString(),
        expiryDate: expiryDate,
        titleAr: `جائزة عجلة الحظ - خصم ${winningPrize.discountAmount} TL`,
        titleTr: `Çark Felek Ödülü - ${winningPrize.discountAmount} TL İndirim`,
        badgeAr: 'جائزة عجلة الحظ 🎡',
        badgeTr: 'Şans Çarkı Ödülü 🎡',
        descriptionAr: `كوبون خصم بقيمة ${winningPrize.discountAmount} TL للطلبات بقيمة ${winningPrize.minOrderValue} TL أو أكثر`,
        descriptionTr: `${winningPrize.minOrderValue} TL üzeri siparişlerde ${winningPrize.discountAmount} TL indirim`,
        userId: userId,
      };

      // Save coupon to Firestore if possible
      await safeAdminDb(async () => {
        await adminDb.collection("coupons").doc(couponCode).set(newCoupon);
      });

      // Save spin history record
      const historyRec = {
        userId,
        timestamp: new Date().toISOString(),
        timestampMs: Date.now(),
        prizeId: winningPrize.id || `prize_${winningIndex}`,
        couponCode,
        triggerType: triggerType || 'general'
      };
      memorySpinHistory.push(historyRec);
      await safeAdminDb(async () => {
        await adminDb.collection("spin_wheel_history").add(historyRec);
      });

      return res.json({
        success: true,
        prizeIndex: winningIndex,
        prize: winningPrize,
        coupon: newCoupon
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, reason: err.message || "Spin processing failed" });
    }
  });


  // Reusable multi-model Gemini text generator with automatic fallback & retry
  async function generateGeminiText(ai: GoogleGenAI, contents: any, systemInstruction?: string): Promise<string> {
    const models = ['gemini-3.7-flash', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.1-pro-preview'];
    let lastError: any = null;
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents,
            config: systemInstruction ? { systemInstruction } : undefined,
          });
          if (response && response.text) {
            return response.text;
          }
        } catch (err: any) {
          lastError = err;
          const status = err?.status || err?.code || '';
          const isUnavailable = status === 503 || status === 'UNAVAILABLE' || (err?.message && err.message.includes('high demand'));
          if (isUnavailable && attempt === 0) {
            // Short backoff before trying next attempt
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          console.warn(`ℹ️ Model ${model} generation attempt note: ${err?.message || err}`);
          break; // proceed to next model
        }
      }
    }
    throw lastError || new Error("AI generation unavailable");
  }

  // AI Chat proxy endpoint (keeps GEMINI_API_KEY secure on server)
  app.post("/api/ai-chat", async (req, res) => {
    try {
      const { prompt, systemInstruction, imageBase64, mimeType } = req.body;
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not set on the server" });
      }

      const ai = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
      let contents: any = prompt || "";
      if (imageBase64) {
        const cleanBase64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
        contents = [
          {
            inlineData: {
              mimeType: mimeType || "image/jpeg",
              data: cleanBase64,
            },
          },
          prompt || "Analyze this image",
        ];
      }

      const text = await generateGeminiText(
        ai, 
        contents, 
        systemInstruction || "أنت المساعد الذكي لمطبعة ومتجر ريكلام العلاء (Alaa Reklam)..."
      );

      return res.json({ text });
    } catch (err: any) {
      console.error("Error in /api/ai-chat:", err?.message || err);
      return res.json({ 
        text: "أهلاً بك في ريكلام العلاء! يسعدنا خدمتكم في كافة أعمال الطباعة، الأرمات، اللوحات الإعلانية، والهدايا الدعائية. كيف يمكننا مساعدتك اليوم؟" 
      });
    }
  });

  // AI Daily Executive Summary Endpoint
  app.post("/api/daily-admin-summary", async (req, res) => {
    try {
      const { 
        pendingCount = 0, 
        productionCount = 0, 
        deliveryCount = 0, 
        openComplaintsCount = 0, 
        topComplaints = [], 
        missingPriceCount = 0, 
        todaySales = 0, 
        newUsersCount = 0 
      } = req.body;

      const apiKey = process.env.GEMINI_API_KEY;
      let summaryText = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          const prompt = `بيانات شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين) لهذا اليوم:
- الطلبات قيد الانتظار: ${pendingCount}
- الطلبات قيد التصنيع والطباعة: ${productionCount}
- الطلبات قيد الشحن والتسليم: ${deliveryCount}
- الشكاوى المفتوحة: ${openComplaintsCount}
${topComplaints && topComplaints.length > 0 ? `- أهم الشكاوى: ${topComplaints.join(' | ')}` : ''}
- منتجات تنقصها أسعار محددة: ${missingPriceCount}
- إجمالي مبيعات اليوم: ${todaySales} TL
- الزبائن الجدد اليوم: ${newUsersCount}

يرجى كتابة ملخص إداري تنفيذي قصير، مشجع، ومباشر (فقرة أو فقرتين كحد أقصى) موجه لصاحب الشركة، يبرز أهم النقاط والمهام العاجلة التي تتطلب انتباهه اليوم بطريقة ذكية وعملية.`;

          summaryText = await generateGeminiText(
            ai, 
            prompt, 
            "أنت مساعد تنفيذي ذكي لمدير شركة Alaa Reklam للمطبوعات والإعلانات. أسلوبك ملهم، مهني، وموجز يركز على الأولويات والمهام العاجلة."
          );
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Summary] Multi-model attempt unavailable, using smart executive template:", apiErr?.message || apiErr);
        }
      }

      // If AI model is temporarily experiencing high demand / quota limit, provide smart instant summary
      if (!summaryText) {
        summaryText = `📊 **التقرير التنفيذي اليومي لشركة ريكلام العلاء:**\n` +
          `• النشاط والطلبيات: يوجد حالياً **${pendingCount}** طلبات بانتظار المراجعة، و **${productionCount}** طلبات قيد الطباعة والتجهيز، و **${deliveryCount}** طلبات قيد التسليم.\n` +
          `• المبيعات والأداء: حقق المتجر اليوم مبيعات إجمالية بقيمة **${todaySales} ₺** مع تسجيل **${newUsersCount}** عملاء جدد.\n` +
          `• التوصية الإدارية: ${openComplaintsCount > 0 ? `يرجى مراجعة ${openComplaintsCount} شكاوى معلقة لإرضاء الزبائن فوراً.` : 'سير العمل ممتاز ومستقر، يُوصى بتسريع إنهاء طلبات الطباعة الجاهزة لتسليمها بالموعد المحدد.'}`;
      }

      return res.json({ summary: summaryText });
    } catch (err: any) {
      console.error("Error in /api/daily-admin-summary:", err?.message || err);
      return res.json({ 
        summary: "📊 الملخص اليومي: كافة العمليات التشغيلية جاهزة ومستقرة، يمكنك متابعة جدول الطلبات وإدارة الإنتاج بكل سهولة." 
      });
    }
  });

  // AI Product Description Generation Endpoint
  app.post("/api/generate-product-description", async (req, res) => {
    try {
      const { productName, category, keywords, lang } = req.body;
      if (!productName) {
        return res.status(400).json({ error: "productName is required" });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      let description = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          const languageInstruction = lang === 'tr' ? 'اللغة التركية (Türkçe)' : 'اللغة العربية';
          const prompt = `اسم المنتج: ${productName}
${category ? `الفئة: ${category}` : ''}
${keywords ? `الكلمات المفتاحية: ${keywords}` : ''}

اكتب وصفاً تسويقياً احترافياً وجذاباً للمنتج (فقرة واحدة فقط، بين 40 إلى 80 كلمة) بالـ ${languageInstruction}، بأسلوب يعكس خدمات شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين). يركز الوصف على إبراز قيمة وفائدة المنتج للزبون وجودة الطباعة والتصميم. اكتب الوصف مباشرة بدون أقواس أو مقدمات.`;

          description = await generateGeminiText(
            ai, 
            prompt, 
            "أنت كاتب محتوى تسويقي محترف وخبير في الدعاية والإعلان لشركة Alaa Reklam في مرسين."
          );
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Description] Using smart fallback description:", apiErr?.message || apiErr);
        }
      }

      if (!description) {
        if (lang === 'tr') {
          description = `${productName}, Alaa Reklam kalitesiyle en yüksek standartlarda üretilmektedir. Canlı baskı kalitesi, dayanıklı malzeme ve profesyonel tasarım anlayışıyla işletmenizin prestijini artırın.`;
        } else {
          description = `يتميز ${productName} بجودة طباعة فائقة ودقة عالية تلبي أعلى معايير الاحترافية لدى ريكلام العلاء. خامات متينة ومظهر مميز يعكس هوية علامتك التجارية بأفضل صورة.`;
        }
      }

      return res.json({ description });
    } catch (err: any) {
      console.error("Error in /api/generate-product-description:", err?.message || err);
      return res.json({ 
        description: "منتج عالي الجودة من ريكلام العلاء مع خيارات طباعة مخصصة وتشطيب احترافي." 
      });
    }
  });

  // AI Complaint Reply Suggestion Endpoint
  app.post("/api/suggest-complaint-reply", async (req, res) => {
    try {
      const { complaintSubject, complaintMessage, orderDetails } = req.body;
      const apiKey = process.env.GEMINI_API_KEY;
      let reply = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          const prompt = `موضوع الشكوى: ${complaintSubject || 'بدون عنوان'}
نص الشكوى: ${complaintMessage || ''}
${orderDetails ? `تفاصيل الطلب المرتبط: ${JSON.stringify(orderDetails)}` : ''}

يرجى اقتراح رد أولي احترافي ومتعاطف ومناسب للزبون باسم شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين). اكتب الرد بنفس لغة الشكوى (العربية أو التركية) بدون أي تعليقات جانبية أو أقواس، واجعله جاهزاً للإرسال المباشر.`;

          reply = await generateGeminiText(
            ai, 
            prompt, 
            "أنت موظف خدمة العملاء الممتاز في شركة Alaa Reklam (مطبعة ودعاية وإعلان في مرسين). أسلوبك ودود، متعاطف، يعتذر بلباقة عند وجود مشكلة ويعد بمتابعتها وحلها بأسرع وقت."
          );
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Complaint Reply] Using smart fallback reply:", apiErr?.message || apiErr);
        }
      }

      if (!reply) {
        reply = "أهلاً بك عميلنا العزيز، نشكرك على تواصلك ونعتذر بصدق عن أي إزعاج. تم تحويل ملاحظتك إلى قسم الجودة والإدارة لمتابعتها فوراً ومعالجة الأمر بما يضمن رضاكم التام.";
      }

      return res.json({ reply });
    } catch (err: any) {
      console.error("Error in /api/suggest-complaint-reply:", err?.message || err);
      return res.json({ 
        reply: "شكراً لتواصلك معنا. نحن نعمل على معالجة طلبك وسنقوم بموافاتك بالحل في أقرب وقت." 
      });
    }
  });

  // AI Product Image Generation Endpoint with Attribute Assembly & Enriched Visual Prompt
  app.post("/api/generate-product-image", async (req, res) => {
    try {
      const { productName, productDescription, category, weight, color, type, material, attributes } = req.body;

      // 1. Explicit console.log printing received values at the beginning of the handler
      console.log('🤖 [Server AI Gen] Received Payload:', {
        productName,
        category,
        type,
        material,
        productDescription
      });

      if (!productName || typeof productName !== 'string' || !productName.trim()) {
        return res.status(400).json({ error: "productName is required" });
      }

      const cleanProductName = productName.trim();

      // Build complete descriptive prompt with strong repetition and weighting for productName
      const promptParts: string[] = [];
      promptParts.push(`PRIMARY SUBJECT: ${cleanProductName}`);
      promptParts.push(`High quality professional studio commercial product photography featuring strictly ${cleanProductName}`);
      promptParts.push(`Clear detailed close-up display of ${cleanProductName}`);

      if (category) promptParts.push(`Category: ${category}`);
      if (type) promptParts.push(`Product Type: ${type}`);
      if (material) promptParts.push(`Material: ${material}`);
      if (weight) promptParts.push(`Weight/Thickness: ${weight}`);
      if (color) promptParts.push(`Color: ${color}`);

      if (attributes && typeof attributes === 'object') {
        const attrDetails = Object.entries(attributes).map(([k, v]) => `${k}: ${v}`).join(', ');
        if (attrDetails) promptParts.push(`Specifications: ${attrDetails}`);
      }

      if (productDescription && productDescription.trim().length > 5) {
        promptParts.push(`Product Details: ${productDescription.trim()}`);
      } else {
        // Build dynamic visual description based on category and productName
        const combined = `${category || ''} ${cleanProductName}`.toLowerCase();
        let dynamicVisualPrompt = 'High-resolution commercial advertising print product mockup with sharp crisp typography and modern professional finish';
        
        if (/علم|أعلام|شراع|bayrak|flag|feather flag|sail flag/.test(combined)) {
          dynamicVisualPrompt = 'Sleek promotional teardrop sail flag or feather banner mockup standing outdoors or in studio on a clean base displaying crisp custom print';
        } else if (/لوح|أرم|علام|يافط|إشار|افت|sign|lightbox|billboard/.test(combined)) {
          dynamicVisualPrompt = 'Mounted commercial shop storefront sign board mockup with professional exterior lighting and clean signage presentation';
        } else if (/بطاق|كارت|business card|card/.test(combined)) {
          dynamicVisualPrompt = 'Stack of sleek modern business cards neatly arranged on a clean office surface with crisp typography';
        } else if (/لاصق|استيكر|فينيل|sticker|vinyl|decal/.test(combined)) {
          dynamicVisualPrompt = 'Die-cut vinyl stickers and custom decals displayed on a smooth neutral background with vibrant sharp printed colors';
        } else if (/ملابس|تيشيرت|قميص|زي|أزياء|uniform|t-shirt|shirt|apparel/.test(combined)) {
          dynamicVisualPrompt = 'Neatly folded custom corporate apparel or t-shirt mockup with crisp printed logo branding';
        } else if (/ورق|بروشور|فلاير|كتالوج|مطوي|flyer|brochure|catalog/.test(combined)) {
          dynamicVisualPrompt = 'High quality tri-fold marketing brochure or promotional flyer mockup lying flat on a minimalist backdrop';
        } else if (/علب|تغليف|كرتون|صندوق|box|packaging|carton/.test(combined)) {
          dynamicVisualPrompt = 'Custom printed product packaging box with clean sharp edges and professional branding';
        }

        promptParts.push(dynamicVisualPrompt);
      }

      // Contextual realistic background & lighting defaults
      promptParts.push('Presented realistically on a clean white background or studio setting, soft professional studio lighting, depth of field, sharp focus, 8k ultra-realistic advertising mockup');

      const fullPrompt = promptParts.join('. ');

      // 2. Explicit console.log printing fullPrompt before API call
      console.log('🎨 [Server AI Gen] Full Prompt for AI Image Generation:', fullPrompt);

      const apiKey = process.env.GEMINI_API_KEY;
      let imageBase64 = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              }
            }
          });

          // Attempt image generation models using modern @google/genai standard
          const apiCall = (async () => {
            const modelsToTry = ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'];
            for (const modelName of modelsToTry) {
              try {
                const imgRes = await ai.models.generateContent({
                  model: modelName,
                  contents: {
                    parts: [
                      {
                        text: fullPrompt,
                      },
                    ],
                  },
                  config: {
                    imageConfig: {
                      aspectRatio: '1:1',
                    },
                  },
                });

                if (imgRes.candidates?.[0]?.content?.parts) {
                  for (const part of imgRes.candidates[0].content.parts) {
                    if (part.inlineData?.data) {
                      const mime = part.inlineData.mimeType || 'image/png';
                      return `data:${mime};base64,${part.inlineData.data}`;
                    }
                  }
                }
              } catch (err: any) {
                // Graceful fallback without breaking server flow
                console.log(`ℹ️ [AI Image] Model ${modelName} unavailable (${err?.status || err?.code || 'rate-limited'}), trying next...`);
              }
            }
            return null;
          })();

          const timeoutCall = new Promise<null>((resolve) => setTimeout(() => resolve(null), 25000));
          const result = await Promise.race([apiCall, timeoutCall]);
          if (result) {
            imageBase64 = result;
          }
        } catch (err: any) {
          console.warn("⚠️ [Server AI Gen] API call failed, using high-res mockup fallback:", err?.message || err);
        }
      }

      console.log('⚡ [Server AI Gen] Process finished. Image available:', Boolean(imageBase64));

      // Fallback realistic product photography matching keywords if Imagen is unavailable
      if (!imageBase64) {
        const queryLower = `${cleanProductName} ${category} ${productDescription}`.toLowerCase();
        
        let realisticPhotoUrl = "https://images.unsplash.com/photo-1542744094-3a31b272c490?w=800&q=80"; // default studio branding photo
        
        if (queryLower.includes('علم') || queryLower.includes('bayrak') || queryLower.includes('flag') || queryLower.includes('شراع')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1528605248644-14dd04022da1?w=800&q=80"; // corporate flag / sail flag
        } else if (queryLower.includes('لوحة') || queryLower.includes('tabela') || queryLower.includes('أكرليك') || queryLower.includes('sign') || queryLower.includes('شعار') || queryLower.includes('نيون') || queryLower.includes('neon')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1563986768609-322da13575f3?w=800&q=80"; // 3d illuminated acrylic sign
        } else if (queryLower.includes('علب') || queryLower.includes('kutu') || queryLower.includes('تغليف') || queryLower.includes('box') || queryLower.includes('صندوق')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1589939705384-5185137a7f0f?w=800&q=80"; // luxury packaging box
        } else if (queryLower.includes('كيس') || queryLower.includes('poşet') || queryLower.includes('bag') || queryLower.includes('حقيبة')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1598532163257-ae3c6b2524b6?w=800&q=80"; // printed shopping bag
        } else if (queryLower.includes('كرت') || queryLower.includes('kartvizit') || queryLower.includes('بطاقة') || queryLower.includes('card')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1586281380349-632531db7ed4?w=800&q=80"; // gold foil business card
        } else if (queryLower.includes('رول') || queryLower.includes('rollup') || queryLower.includes('بنر') || queryLower.includes('banner')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&q=80"; // exhibition rollup banner
        } else if (queryLower.includes('بروشور') || queryLower.includes('فلاير') || queryLower.includes('brochure') || queryLower.includes('ورق') || queryLower.includes('كتالوج')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1561070791-2526d30994b5?w=800&q=80"; // brochure flyer showcase
        } else if (queryLower.includes('ستيكر') || queryLower.includes('لاصق') || queryLower.includes('sticker') || queryLower.includes('etiket')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&q=80"; // custom die-cut vinyl stickers
        } else if (queryLower.includes('تيشيرت') || queryLower.includes('قميص') || queryLower.includes('tshirt') || queryLower.includes('لباس') || queryLower.includes('مريول') || queryLower.includes('أزياء')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=800&q=80"; // printed apparel / t-shirt
        } else if (queryLower.includes('كوب') || queryLower.includes('فنجان') || queryLower.includes('mug') || queryLower.includes('bardak')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=800&q=80"; // ceramic printed mug
        } else if (queryLower.includes('ختم') || queryLower.includes('طابع') || queryLower.includes('stamp') || queryLower.includes('mühür')) {
          realisticPhotoUrl = "https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=800&q=80"; // official legal stamp
        }

        imageBase64 = realisticPhotoUrl;
      }

      return res.json({ success: true, imageBase64, usedPrompt: fullPrompt });
    } catch (err: any) {
      console.error("Error in /api/generate-product-image:", err);
      return res.status(500).json({ error: err.message || "Image generation service error" });
    }
  });

  // Server-side price security recalculation endpoint
  app.post("/api/recalculate-order", async (req, res) => {
    try {
      const { items, discountPercent, deliveryFee } = req.body;
      if (!Array.isArray(items)) {
        return res.status(400).json({ error: "Invalid items list" });
      }

      let subtotal = 0;
      for (const item of items) {
        const itemPrice = Number(item.price) || 0;
        const itemQty = Number(item.quantity) || 1;
        subtotal += itemPrice * itemQty;
      }

      const discount = Math.min(100, Math.max(0, Number(discountPercent) || 0));
      const fee = Math.max(0, Number(deliveryFee) || 0);
      const discountedSubtotal = Math.max(0, Math.round(subtotal * (1 - discount / 100)));
      const finalTotal = discountedSubtotal + fee;

      return res.json({ subtotal, discountPercent: discount, deliveryFee: fee, finalTotal });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to recalculate total" });
    }
  });

  // API Route to send order notifications via Resend
  app.post("/api/send-email", async (req, res) => {
    try {
      const { order, lang } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const RESEND_API_KEY = process.env.RESEND_API_KEY;
      if (!RESEND_API_KEY) {
        console.warn("RESEND_API_KEY missing on server");
      }

      const isAr = lang === 'ar';
      const subject = isAr 
        ? `🔔 طلب جديد من متجر ريكلام العلاء: ${order.id}` 
        : `🔔 Alaa Reklam Mağazasından Yeni Sipariş: ${order.id}`;

      // Construct a premium, highly detailed HTML Email Template
      const detailedAddressStr = `${order.street || ''} ${order.neighborhood || ''} ${order.district || ''} ${order.city || ''}`;
      
      let itemsHtml = "";
      for (const item of order.items) {
        const itemTotal = item.price * item.quantity;
        const widthText = item.width ? `${item.width}cm` : '';
        const heightText = item.height ? `${item.height}cm` : '';
        const dims = widthText && heightText ? `(${widthText} x ${heightText})` : '';
        
        let uploadLink = '';
        if (item.fileUrl) {
          uploadLink = `
            <div style="margin-top: 8px; background: #fffbeb; padding: 6px 10px; border-radius: 6px; border: 1px solid #fef3c7; display: inline-block;">
              <a href="${item.fileUrl}" target="_blank" style="color: #b45309; text-decoration: none; font-weight: bold; font-size: 12px;">
                📂 عرض ملف التصميم المرفق / Design File
              </a>
            </div>
          `;
        }

        itemsHtml += `
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; margin-bottom: 12px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
              <tr>
                ${item.image ? `
                <td width="70" valign="top" style="padding-right: 12px; padding-left: 12px;">
                  <img src="${item.image}" alt="${item.productName}" width="60" height="60" style="border-radius: 8px; object-fit: cover; border: 1px solid #cbd5e1;" />
                </td>
                ` : ''}
                <td valign="top">
                  <div style="font-weight: bold; font-size: 14px; color: #1e293b; margin-bottom: 4px;">
                    ${item.productName} ${dims}
                  </div>
                  ${item.variantName ? `<div style="font-size: 12px; color: #64748b; margin-bottom: 2px;">الخيار / Variant: <b>${item.variantName}</b></div>` : ''}
                  ${item.note ? `<div style="font-size: 12px; color: #b45309; margin-bottom: 2px;">📝 ملاحظة: ${item.note}</div>` : ''}
                  <div style="font-size: 12px; color: #475569; margin-top: 4px;">
                    الكمية / Adet: <b>${item.quantity}</b> &nbsp;|&nbsp; السعر / Fiyat: <b>${item.price} TL</b>
                  </div>
                  ${uploadLink}
                </td>
                <td width="100" align="${isAr ? 'left' : 'right'}" valign="top" style="font-weight: bold; color: #1e3a8a; font-size: 14px;">
                  ${itemTotal} TL
                </td>
              </tr>
            </table>
          </div>
        `;
      }

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #1e3a8a, #0f172a); color: #ffffff; padding: 30px; text-align: center; }
            .badge { display: inline-block; padding: 6px 12px; border-radius: 9999px; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-top: 10px; }
            .badge-paid { background-color: #dcfce7; color: #166534; }
            .badge-pending { background-color: #fef3c7; color: #92400e; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #1e3a8a; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
            .info-table td { padding: 8px 0; font-size: 13px; color: #334155; }
            .info-table td.label { font-weight: bold; color: #64748b; width: 35%; }
            .total-card { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 18px; margin-top: 25px; }
            .total-row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; color: #1e3a8a; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">متجر ريكلام العلاء / Alaa Reklam</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">إشعار بطلب جديد / Yeni Sipariş Bildirimi</p>
              <div class="badge ${order.paymentStatus === 'paid' ? 'badge-paid' : 'badge-pending'}">
                ${order.paymentStatus === 'paid' ? (isAr ? 'تم الدفع وتأكيد الطلب' : 'Ödendi / Onaylandı') : (isAr ? 'بانتظار التحقق من الدفع' : 'Ödeme Bekliyor')}
              </div>
            </div>

            <div class="content">
              <div class="section-title">${isAr ? '📝 تفاصيل الطلب الأساسية' : '📝 Sipariş Genel Bilgileri'}</div>
              <table class="info-table" style="direction: ${isAr ? 'rtl' : 'ltr'};">
                <tr>
                  <td class="label">${isAr ? 'رقم الطلب:' : 'Sipariş Kodu:'}</td>
                  <td style="font-weight: bold; font-size: 15px; color: #1e3a8a;">${order.id}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'الرقم المرجعي للفاتورة:' : 'Fatura Kodu:'}</td>
                  <td>${order.invoiceId || 'N/A'}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'تاريخ الطلب:' : 'Sipariş Tarihi:'}</td>
                  <td>${order.date}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'حالة الدفع وبوابة السداد:' : 'Ödeme Bilgisi:'}</td>
                  <td><b>${order.note || ''}</b></td>
                </tr>
              </table>

              <div class="section-title">${isAr ? '👤 بيانات العميل والشحن' : '👤 Müşteri ve Teslimat Bilgileri'}</div>
              <table class="info-table" style="direction: ${isAr ? 'rtl' : 'ltr'};">
                <tr>
                  <td class="label">${isAr ? 'اسم العميل الكامل:' : 'Müşteri Adı Soyadı:'}</td>
                  <td style="font-weight: bold;">${order.customerName}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'رقم الهاتف:' : 'Telefon No:'}</td>
                  <td><a href="tel:${order.customerPhone}" style="color: #1e3a8a; text-decoration: none; font-weight: bold;">${order.customerPhone}</a></td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'البريد الإلكتروني:' : 'E-posta Adresi:'}</td>
                  <td>${order.customerEmail || 'N/A'}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'المدينة والمديرية:' : 'İl / İlçe:'}</td>
                  <td>${order.city || ''} / ${order.district || ''}</td>
                </tr>
                <tr>
                  <td class="label">${isAr ? 'العنوان التفصيلي:' : 'Detaylı Adres:'}</td>
                  <td>
                    ${detailedAddressStr}
                    ${order.neighborhood ? `<br/> حي: ${order.neighborhood}` : ''}
                    ${order.street ? `<br/> شارع: ${order.street}` : ''}
                    ${order.buildingNo ? `<br/> بناء رقم: ${order.buildingNo}` : ''}
                    ${order.doorNo ? ` - باب: ${order.doorNo}` : ''}
                  </td>
                </tr>
              </table>

              <div class="section-title">${isAr ? '🛍️ المنتجات المطلوبة' : '🛍️ Sipariş Edilen Ürünler'}</div>
              <div>
                ${itemsHtml}
              </div>

              <div class="total-card">
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
                  <tr style="font-size: 14px; color: #475569;">
                    <td>${isAr ? 'المجموع الفرعي:' : 'Ara Toplam:'}</td>
                    <td align="${isAr ? 'left' : 'right'}" style="font-weight: bold; padding-bottom: 6px;">${order.totalAmount} TL</td>
                  </tr>
                  <tr style="font-size: 18px; color: #1e3a8a; font-weight: bold; border-top: 1px dashed #bfdbfe;">
                    <td style="padding-top: 10px;">${isAr ? 'الإجمالي الكلي:' : 'Genel Toplam:'}</td>
                    <td align="${isAr ? 'left' : 'right'}" style="padding-top: 10px; font-size: 20px; color: #111827;">${order.totalAmount} TL</td>
                  </tr>
                </table>
              </div>

              ${order.note ? `
                <div style="margin-top: 20px; padding: 12px; background: #f8fafc; border-left: 4px solid #1e3a8a; font-size: 13px; border-radius: 4px;">
                  <b>${isAr ? 'ملاحظة عامة على الطلب:' : 'Müşteri Notu:'}</b><br/>
                  ${order.note}
                </div>
              ` : ''}
            </div>

            <div class="footer">
              <p style="margin: 0 0 5px;">هذا البريد الإلكتروني مرسل تلقائياً من متجر ريكلام العلاء.</p>
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `;

      // Recipients: Send to both the store owner and the customer's registered email
      const recipients: string[] = ["fotoalaa21@gmail.com"];
      if (order.customerEmail && order.customerEmail.includes("@") && !order.customerEmail.endsWith("@alaa.com")) {
        const customerEmail = order.customerEmail.trim();
        if (customerEmail && !recipients.includes(customerEmail)) {
          recipients.push(customerEmail);
        }
      }

      // API call to Resend using built-in fetch
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Alaa Reklam <onboarding@resend.dev>",
          to: recipients,
          subject: subject,
          html: htmlContent,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error("Resend API failed response:", errorData);
        return res.status(response.status).json({ error: errorData });
      }

      const responseData = await response.json();
      return res.json({ success: true, data: responseData });
    } catch (err: any) {
      console.error("Unhandled error in send-email API:", err);
      return res.status(500).json({ error: err.message || "Internal server error" });
    }
  });

  // API Route to send shipping tracking notification via Resend
  app.post("/api/send-shipping-email", async (req, res) => {
    try {
      const { order, lang, carrier, trackingNumber } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const RESEND_API_KEY = process.env.RESEND_API_KEY;
      if (!RESEND_API_KEY) {
        console.warn("RESEND_API_KEY missing on server");
      }

      const isAr = lang === 'ar';
      const subject = isAr 
        ? `🚚 تم شحن طلبك من متجر ريكلام العلاء: ${order.id}` 
        : `🚚 Siparişiniz Kargoya Verildi - Alaa Reklam: ${order.id}`;

      let trackingUrl = "";
      if (carrier === "Aras") {
        trackingUrl = `https://kargotakip.araskargo.com.tr/?code=${trackingNumber}`;
      } else if (carrier === "Yurtiçi") {
        trackingUrl = `https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=${trackingNumber}`;
      } else if (carrier === "MNG") {
        trackingUrl = `https://www.mngkargo.com.tr/gonderitakip?gonderino=${trackingNumber}`;
      } else if (carrier === "PTT") {
        trackingUrl = `https://gonderitakip.ptt.gov.tr/Track/ActiveTrack?id=${trackingNumber}`;
      }

      const trackingTextAr = carrier === 'Internal' 
        ? "شحنتك يتم تسليمها عبر التوصيل الداخلي الخاص بالشركة." 
        : `شركة الشحن: ${carrier} | رقم التتبع: ${trackingNumber}`;
      const trackingTextTr = carrier === 'Internal' 
        ? "Kargonuz şirket içi özel kuryemiz ile teslim edilmektedir." 
        : `Kargo Firması: ${carrier} | Takip Numarası: ${trackingNumber}`;

      const trackingButtonHtml = (carrier !== 'Internal' && trackingUrl) ? `
        <div style="margin-top: 25px; text-align: center;">
          <a href="${trackingUrl}" target="_blank" style="background-color: #ea580c; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 15px; padding: 12px 30px; border-radius: 9999px; display: inline-block; box-shadow: 0 4px 6px -1px rgba(234, 88, 12, 0.2);">
            ${isAr ? 'تتبع شحنتي 🚚' : 'Paketimi Takip Et 🚚'}
          </a>
        </div>
      ` : '';

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #ea580c, #1e3a8a); color: #ffffff; padding: 30px; text-align: center; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #ea580c; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; font-size: 14px; color: #1e293b; text-align: center; line-height: 1.6; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">تم شحن طلبك بنجاح! / Siparişiniz Kargolandı!</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">متجر ريكلام العلاء / Alaa Reklam</p>
            </div>

            <div class="content">
              <div class="info-box">
                <p style="font-size: 16px; font-weight: bold; margin-top: 0; color: #111827;">
                  ${isAr ? `مرحباً ${order.customerName}،` : `Merhaba ${order.customerName},`}
                </p>
                <p>
                  ${isAr 
                    ? `يسعدنا إبلاغك بأنه قد تم تسليم طلبك رقم (${order.id}) لشركة الشحن وبات في طريقه إليك الآن!` 
                    : `Siparişiniz (${order.id}) kargo firmasına teslim edilmiştir ve şu anda size doğru yola çıkmıştır!`}
                </p>
                <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px; margin: 15px 0; font-weight: bold; color: #1e3a8a;">
                  ${isAr ? trackingTextAr : trackingTextTr}
                </div>
                ${trackingButtonHtml}
              </div>

              <div class="section-title">${isAr ? '📦 تفاصيل العنوان' : '📦 Adres Detayları'}</div>
              <p style="font-size: 13px; color: #475569; line-height: 1.5;">
                ${order.customerName}<br/>
                ${order.city || ''} / ${order.district || ''}<br/>
                ${order.street || ''} ${order.neighborhood || ''} ${order.buildingNo || ''} ${order.doorNo || ''}
              </p>
            </div>

            <div class="footer">
              <p style="margin: 0 0 5px;">هذا البريد الإلكتروني مرسل تلقائياً من متجر ريكلام العلاء.</p>
              <p style="margin: 0;">&copy; ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `;

      const recipients: string[] = ["fotoalaa21@gmail.com"];
      if (order.customerEmail && order.customerEmail.includes("@") && !order.customerEmail.endsWith("@alaa.com")) {
        const customerEmail = order.customerEmail.trim();
        if (customerEmail && !recipients.includes(customerEmail)) {
          recipients.push(customerEmail);
        }
      }

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Alaa Reklam <onboarding@resend.dev>",
          to: recipients,
          subject: subject,
          html: htmlContent,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error("Resend API failed response:", errorData);
        return res.status(response.status).json({ error: errorData });
      }

      const responseData = await response.json();
      return res.json({ success: true, data: responseData });
    } catch (err: any) {
      console.error("Unhandled error in send-shipping-email API:", err);
      return res.status(500).json({ error: err.message || "Internal server error" });
    }
  });

  // API Route to send order status updates via Resend
  app.post("/api/send-status-email", async (req, res) => {
    try {
      const { order, lang, status } = req.body;
      if (!order) {
        return res.status(400).json({ error: "Order object is required" });
      }

      const RESEND_API_KEY = process.env.RESEND_API_KEY;
      if (!RESEND_API_KEY) {
        console.warn("RESEND_API_KEY missing on server");
      }
      const isAr = lang === 'ar';
      
      const statusNamesAr: Record<string, string> = {
        received: 'تم استلام طلبكم وهو قيد التدقيق',
        review: 'بدأنا في مرحلة تصميم وتجهيز طلبكم',
        production: 'طلبكم الآن في مرحلة الطباعة والإنتاج الفعلي',
        packaging: 'طلبكم جاهز للشحن وهو في مرحلة التغليف الآن',
        delivery: 'تم تسليم طلبكم لشركة الشحن ليوصلكم بأسرع وقت',
        delivered: 'تم تسليم طلبكم بنجاح! يسعدنا تقييمكم للخدمة 🎉'
      };

      const statusNamesTr: Record<string, string> = {
        received: 'Siparişiniz alındı ve inceleme aşamasında',
        review: 'Tasarım ve grafik hazırlık aşamasına başlandı',
        production: 'Siparişiniz şu an baskı ve üretim sürecindedir',
        packaging: 'Siparişiniz paketlendi ve kargoya hazır hale getirildi',
        delivery: 'Siparişiniz kargo firmasına teslim edilmiştir',
        delivered: 'Siparişiniz başarıyla teslim edildi! Değerlendirmenizi bekliyoruz 🎉'
      };

      const statusName = isAr ? statusNamesAr[status] || status : statusNamesTr[status] || status;
      const subject = isAr 
        ? `🔔 تحديث هام لطلبك رقم ${order.id}: ${statusName}` 
        : `🔔 Sipariş Durum Güncellemesi #${order.id}: ${statusName}`;

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${subject}</title>
          <style>
            body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f1f5f9; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
            .card { background: #ffffff; max-width: 650px; margin: 20px auto; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            .header { background: linear-gradient(135deg, #1e3a8a, #3b82f6); color: #ffffff; padding: 30px; text-align: center; }
            .content { padding: 30px; }
            .section-title { font-size: 16px; font-weight: bold; color: #1e3a8a; border-bottom: 2px solid #f1f5f9; padding-bottom: 6px; margin-top: 25px; margin-bottom: 15px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; font-size: 14px; color: #1e293b; text-align: center; line-height: 1.6; }
            .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body style="direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'left'};">
          <div class="card">
            <div class="header">
              <h1 style="margin: 0; font-size: 22px;">تحديث حالة الطلب / Sipariş Durum Güncellemesi</h1>
              <p style="margin: 5px 0 0; opacity: 0.9; font-size: 14px;">متجر ريكلام العلاء / Alaa Reklam</p>
            </div>

            <div class="content">
              <p style="font-size: 16px; font-weight: bold; color: #1e293b;">
                ${isAr ? `عزيزي العميل ${order.customerName}، تم تحديث حالة طلبك رقم ${order.id} إلى:` : `Değerli Müşterimiz ${order.customerName}, #${order.id} numaralı siparişinizin yeni durumu:`}
              </p>

              <div class="info-box" style="margin: 25px 0; border-left: 4px solid #3b82f6; border-right: 4px solid #3b82f6;">
                <span style="font-size: 18px; font-weight: 900; color: #1e3a8a; display: block; margin-bottom: 5px;">
                  ${statusName}
                </span>
                <span style="font-size: 12px; color: #64748b; font-weight: bold;">
                  ${isAr ? 'تاريخ التحديث:' : 'Güncelleme Tarihi:'} ${new Date().toLocaleDateString(isAr ? 'ar-EG' : 'tr-TR')}
                </span>
              </div>

              <p style="font-size: 13px; color: #475569; line-height: 1.6;">
                ${isAr 
                  ? 'يمكنك متابعة حالة طلبك والتصميم أولاً بأول، وتتبع الشحنة من خلال تسجيل الدخول إلى حسابك الشخصي في المتجر.' 
                  : 'Siparişinizin durumunu, tasarım süreçlerini ve kargo takibini mağazamızdaki üye profilinize giriş yaparak dilediğiniz an canlı takip edebilirsiniz.'}
              </p>

              <div style="margin-top: 25px; text-align: center;">
                <a href="${req.headers.origin || 'https://alaa-reklam.com'}" style="background-color: #1e3a8a; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 14px; padding: 12px 25px; border-radius: 12px; display: inline-block;">
                  ${isAr ? 'الانتقال إلى حسابي ومتابعة الطلب ↗' : 'Profilime Git ve Siparişi Takip Et ↗'}
                </a>
              </div>
            </div>

            <div class="footer">
              <p style="margin: 0;">© ${new Date().getFullYear()} Alaa Reklam. All rights reserved.</p>
              <p style="margin: 5px 0 0;">Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin</p>
            </div>
          </div>
        </body>
        </html>
      `;

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Alaa Reklam <onboarding@resend.dev>",
          to: [order.customerEmail || "fotoalaa21@gmail.com"],
          subject: subject,
          html: htmlContent,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error("Resend API failed response on status email:", errorData);
        return res.status(response.status).json({ error: errorData });
      }

      const responseData = await response.json();
      return res.json({ success: true, data: responseData });
    } catch (err: any) {
      console.error("Unhandled error in send-status-email API:", err);
      return res.status(500).json({ error: err.message || "Internal server error" });
    }
  });

  // Serve public static files (manifest.json, icon.svg, PWA assets) directly with proper headers
  app.use(express.static(path.join(process.cwd(), 'public'), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('manifest.json')) {
        res.setHeader('Content-Type', 'application/manifest+json');
      }
    }
  }));

  app.get('/manifest.json', (req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json');
    res.sendFile(path.join(process.cwd(), 'public', 'manifest.json'));
  });

  // Vite middleware setup for full development and production support
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: "0.0.0.0",
        port: 3000,
        allowedHosts: true as const,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();

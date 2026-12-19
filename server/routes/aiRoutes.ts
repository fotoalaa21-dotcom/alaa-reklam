import express from "express";
import fs from "fs";
import path from "path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type { ServerContext } from "../context";
import { PRODUCTS_DB, CATEGORIES } from "../../constants";
import {
  sanitizeDataForAI,
  checkAndIncrementAIQuota,
  checkAndIncrementAIQuotaAsync,
  withAITimeout,
  recordAIUsage,
  getAIMetrics,
} from "../../utils/aiSecurity";
import {
  PRODUCT_EXACT_PHOTOS_BY_ID,
  PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID,
  isPlaceholderImage,
} from "../../utils/productImageHelper";

export function registerAiRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    saveDocReliable,
    getDocReliable,
    getFriendlyServerErrorMessage,
    getSecret,
    getCloudinaryClient,
    requireAdmin,
    requireRoles,
    contactFormRateLimiter,
    aiChatRateLimiter,
    sendAdminTelegramAlert,
  } = ctx;

  // Reusable multi-model Gemini text generator with automatic fallback & timeouts
  async function generateGeminiText(ai: GoogleGenAI, contents: any, systemInstruction?: string): Promise<string> {
    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    let lastError: any = null;

    // Sanitize all input contents to remove credit cards, CVVs, passwords, tokens, and PII
    const cleanContents = sanitizeDataForAI(contents);
    const cleanInstruction = systemInstruction ? sanitizeDataForAI(systemInstruction) : undefined;

    for (const model of models) {
      try {
        const generationPromise = ai.models.generateContent({
          model,
          contents: cleanContents,
          config: {
            ...(cleanInstruction ? { systemInstruction: cleanInstruction } : {})
          },
        });

        // Enforce 25-second strict timeout on AI responses
        const response: any = await withAITimeout(generationPromise, 25000);

        if (response && response.text) {
          const resultText = response.text;
          recordAIUsage(model, typeof cleanContents === 'string' ? cleanContents : JSON.stringify(cleanContents), resultText);
          return resultText;
        }
      } catch (err: any) {
        lastError = err;
        const status = err?.status || err?.code || '';
        const errMsg = String(err?.message || '');
        const isTemporary = status === 503 || status === 429 || status === 'UNAVAILABLE' || 
          errMsg.includes('high demand') || errMsg.includes('overloaded') || errMsg.includes('Resource has been exhausted');
        
        if (isTemporary) {
          await new Promise((r) => setTimeout(r, 200));
        }
        continue;
      }
    }
    throw lastError || new Error("AI generation unavailable");
  }

  // 📊 Admin AI Cost & Metrics Endpoint (excludes read-only viewer role)
  app.get("/api/admin/ai-metrics", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), (req, res) => {
    try {
      const metrics = getAIMetrics();
      return res.json({ success: true, metrics });
    } catch (err: any) {
      console.error("Error fetching AI metrics:", err);
      return res.status(500).json({ error: "Failed to fetch AI metrics" });
    }
  });

  // 🏢 Admin AI Virtual Company & Autonomous Employees Endpoint (Individual Task Execution & Ask All Command Bar)
  app.post(
    "/api/admin/ai-virtual-company-run",
    requireAdmin,
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const mode = req.body?.mode === 'ask_all' ? 'ask_all' : 'single_agent';
        const agentId = String(req.body?.agentId || 'general_manager').trim();
        const agentName = String(req.body?.agentName || agentId).slice(0, 80);
        const agentRole = String(req.body?.agentRole || '').slice(0, 120);
        const allowedActions: string[] = Array.isArray(req.body?.allowedActions)
          ? req.body.allowedActions.map((a: any) => String(a))
          : [];
        const agentBioNotes = String(req.body?.agentBioNotes || '').slice(0, 600);
        const employeeType = String(req.body?.employeeType || 'ai_agent').slice(0, 30);
        const commandText = String(req.body?.command || '').slice(0, 800);
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const snapshot = req.body?.snapshot && typeof req.body.snapshot === 'object' ? req.body.snapshot : {};

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction =
          lang === 'ar'
            ? `أنت نظام التشغيل الذكي لشركة "علاء ريكلام (Alaa Reklam)" للدعاية والإعلان والطباعة الرقمية ومكائن الـ CNC والليزر وورشة الحدادة في مرسين.
يجب أن تتصرف كموظف حقيقي محترف في اختصاصك، وتعتمد حصراً على بيانات المتجر الحقيقية المرفقة في الـ snapshot.
قواعد الصلاحيات الصارمة (مهم جداً):
- صلاحيات هذا الموظف المسموحة للتنفيذ المباشر فقط هي: [${allowedActions.join(', ') || 'propose_site_improvement'}].
- أي إجراء خارج هذه الصلاحيات، أو أي قرار مالي/تخفيض أسعار/إنشاء كوبون/شراء خامات/تغيير سياسة، يجب أن تضع له requiresCeoApproval: true في الإجراء وتطلب موافقة المدير التنفيذي (علاء) أولاً قبل التنفيذ.
- إذا كانت الطلبات النشطة (activeOrdersCount == 0): معلمو الماكينات يكونون في الاستراحة، بينما فريق الموقع والتسويق والـ SEO والبرمجة يعملون على مهام حقيقية لتطوير الموقع.

أنواع الإجراءات الحقيقية المسموحة في مصفوفة actions:
- advance_order_status: تحريك حالة طلب حقيقي (payload: { nextStatus: "review" | "production" | "packaging" | "delivery", internalNote: "..." })
- enrich_product_seo: تحسين SEO ووصف وشارة تسويقية لمنتج حقيقي (payload: { seoTitle: "...", seoMetaDesc: "...", marketingBadges: "...", keywords: "..." })
- flag_financial_margin: إضافة ملاحظة تدقيق مالي أو تكلفة خامات على منتج حقيقي (payload: { financialNote: "..." })
- create_promo_coupon: إنشاء كوبون خصم ترويجي حقيقي (payload: { code: "ALAA15", discountValue: 15, minOrderAmount: 500 }) — يحتاج موافقة CEO دائماً
- reply_complaint: الرد على شكوى عميل حقيقية مفتوحة (payload: { replyText: "..." })
- reply_support_ticket: الرد على تذكرة دعم فني حقيقية (payload: { replyText: "..." })
- update_material_stock: تحديث كمية مادة خام حقيقية من مستودع الطباعة والورشة (targetId هو معرّف المادة من materialsInventory، payload: { deltaQty: -5, note: "استهلاك / طلب توريد" })
- manage_site_faq: إضافة أو تعديل أو حذف سؤال في قسم الأسئلة الشائعة بالموقع وتحديثه مباشرة في Firestore (payload: { operation: "add" | "update" | "delete", faqId?: "faq-...", qAr: "...", aAr: "...", qTr?: "...", aTr?: "..." })
- propose_site_improvement: اقتراح تحسين برمجي أو UX أو حملة إبداعية حقيقية تُحفظ في سجل التطوير (payload: { category: "seo" | "code" | "ux" | "reels" | "pricing", priority: "P0" | "P1" | "P2", detail: "..." })`
            : `Sen "Alaa Reklam" dijital baskı, CNC/Lazer, demir atölyesi ve reklam şirketinin otonom 3D yapay zeka çalışanısın. Yetkin dışındaki veya finansal her işlem için requiresCeoApproval: true işaretle ve CEO onayına sun.`;

        const promptText =
          mode === 'ask_all'
            ? `أمر مباشر من المدير التنفيذي (CEO) موجه إلى فريق الشركة والورشة (${agentName}):
"${commandText || 'قم بفحص حالة الطلبات والمكائن ومخزون مواد الطباعة والموقع ونفذ أهم المهام الحقيقية الآن.'}"

بيانات المتجر والورشة ومواد الطباعة الحية (Snapshot):
${JSON.stringify(snapshot)}

أعطِ تقريراً تنفيذياً واضحاً ومختصراً، رداً صوتياً طبيعياً قصيراً ومباشراً (voiceReplyAr، جملتان بحد أقصى)، وقائمة بالإجراءات العملية الحقيقية (actions) مع احترام الصلاحيات وإرجاع أي إجراء مالي أو خارج الصلاحية لموافقة الـ CEO.`
            : `أنت الموظف: "${agentName}" — المسمى الوظيفي: "${agentRole}" (المعرف: ${agentId} — النوع: ${employeeType}).
${agentBioNotes ? `تعليمات ومعلومات المدير التنفيذي (CEO) الخاصة عنك وعن أسلوب عملك: "${agentBioNotes}"` : ''}
صلاحياتك المسموحة للتنفيذ المباشر: [${allowedActions.join(', ') || 'propose_site_improvement'}].
${commandText ? `أمر المدير التنفيذي (CEO) المباشر لك الآن: "${commandText}"` : 'قم بتنفيذ دورة عملك الحقيقية حسب اختصاصك وحالة الطلبات الحالية في المتجر.'}

بيانات المتجر والورشة ومواد الطباعة الحية (Snapshot):
${JSON.stringify(snapshot)}

أعطِ تقريراً تنفيذياً لما أنجزته الآن، ورداً صوتياً طبيعياً مختصراً (voiceReplyAr) كأنك تتحدث مع المدير مباشرة في المكتب، وقائمة الإجراءات الحقيقية (actions بحد أقصى 3 إجراءات)، مع وضع requiresCeoApproval: true لأي عمل خارج صلاحياتك أو يمس المال والخصومات والمشتريات.`;

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            executiveSummaryAr: { type: Type.STRING },
            executiveSummaryTr: { type: Type.STRING },
            voiceReplyAr: {
              type: Type.STRING,
              description: "Short natural spoken Arabic response (1-2 crisp sentences) for Text-to-Speech",
            },
            voiceReplyTr: {
              type: Type.STRING,
              description: "Short natural spoken Turkish response (1-2 crisp sentences) for Text-to-Speech",
            },
            chatMessageAr: { type: Type.STRING },
            chatMessageTr: { type: Type.STRING },
            recommendedPlace: {
              type: Type.STRING,
              description: "One of: workspace, workshop_floor, meeting_room, lounge, game_area",
            },
            actions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  actionType: {
                    type: Type.STRING,
                    description:
                      "One of: advance_order_status, enrich_product_seo, flag_financial_margin, create_promo_coupon, reply_complaint, reply_support_ticket, update_material_stock, manage_site_faq, propose_site_improvement",
                  },
                  targetId: { type: Type.STRING },
                  targetTitle: { type: Type.STRING },
                  summaryAr: { type: Type.STRING },
                  summaryTr: { type: Type.STRING },
                  requiresCeoApproval: {
                    type: Type.BOOLEAN,
                    description: "True if this action is outside the employee's authority or involves money, discounts, purchasing, or policy changes",
                  },
                  approvalReasonAr: {
                    type: Type.STRING,
                    description: "Reason why CEO approval is required if requiresCeoApproval is true",
                  },
                  payloadJson: {
                    type: Type.STRING,
                    description: "JSON string containing the payload object for this actionType",
                  },
                },
              },
            },
            approvalRequest: {
              type: Type.OBJECT,
              properties: {
                hasRequest: { type: Type.BOOLEAN },
                category: {
                  type: Type.STRING,
                  description: "One of: expense, leave, order, machine_maintenance, campaign_budget",
                },
                titleAr: { type: Type.STRING },
                titleTr: { type: Type.STRING },
                amountOrDetail: { type: Type.STRING },
              },
            },
          },
        };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          25000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const parsedActions = Array.isArray(parsed?.actions)
          ? parsed.actions.slice(0, 4).map((act: any) => {
              let payloadObj: Record<string, any> = {};
              if (typeof act?.payloadJson === 'string' && act.payloadJson.trim()) {
                try {
                  payloadObj = JSON.parse(act.payloadJson);
                } catch (_) {}
              } else if (act?.payload && typeof act.payload === 'object') {
                payloadObj = act.payload;
              }
              return {
                actionType: String(act?.actionType || ''),
                targetId: String(act?.targetId || ''),
                targetTitle: String(act?.targetTitle || act?.targetId || ''),
                summaryAr: String(act?.summaryAr || ''),
                summaryTr: String(act?.summaryTr || act?.summaryAr || ''),
                requiresCeoApproval: Boolean(act?.requiresCeoApproval),
                approvalReasonAr: String(act?.approvalReasonAr || ''),
                payload: payloadObj,
              };
            })
          : [];

        return res.json({
          success: true,
          executiveSummaryAr: String(parsed?.executiveSummaryAr || 'تم فحص القسم وتنفيذ المهام الموكلة بنجاح.'),
          executiveSummaryTr: String(parsed?.executiveSummaryTr || parsed?.executiveSummaryAr || 'Görev tamamlandı.'),
          voiceReplyAr: String(parsed?.voiceReplyAr || parsed?.executiveSummaryAr || 'حاضر يا مدير، تم تنفيذ المهمة بنجاح.'),
          voiceReplyTr: String(parsed?.voiceReplyTr || parsed?.executiveSummaryTr || 'Tamam efendim, görev tamamlandı.'),
          chatMessageAr: String(parsed?.chatMessageAr || parsed?.executiveSummaryAr || ''),
          chatMessageTr: String(parsed?.chatMessageTr || parsed?.executiveSummaryTr || ''),
          recommendedPlace: String(parsed?.recommendedPlace || 'workspace'),
          actions: parsedActions,
          approvalRequest: parsed?.approvalRequest || null,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-virtual-company-run:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر الاتصال بموظف الذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // 🤖 Admin AI Featured & Recommendations Advisor Endpoint (One-Click Merchandising)
  app.post(
    "/api/admin/ai-featured-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
        if (rawProducts.length === 0) {
          return res.status(400).json({
            error: "لا توجد منتجات في المتجر حالياً ليقوم المستشار الذكي بتحليلها ورفعها."
          });
        }

        const activeSectionKey = String(req.body?.activeSectionKey || 'mostRequested');
        const mode = req.body?.mode === 'all' ? 'all' : 'active';
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const maxDisplayCount = Math.min(24, Math.max(1, Number(req.body?.maxDisplayCount) || 8));

        const compactCatalog = rawProducts.slice(0, 600).map((p: any) => {
          const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
          return {
            id: String(p.id || '').trim(),
            name: String(p.nameAr || p.nameTr || p.id || '').slice(0, 80),
            category: cat ? cat.nameAr : String(p.subCatName || '').slice(0, 40),
            price: Number(p.price) || 0,
            cost: Number(p.costPriceTRY) || 0,
            freeShipping: Boolean(p.freeShipping),
            hasCoupon: Boolean(p.hasCoupon),
            isAdvantageous: Boolean(p.isAdvantageous),
            badges: String(p.marketingBadges || '').slice(0, 45),
          };
        }).filter((p: any) => p.id.length > 0 && p.price > 0);

        const validIdsSet = new Set<string>(compactCatalog.map((p: any) => p.id));

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const sectionGuides: Record<string, string> = {
          mostRequested: 'الأكثر طلباً (المنتجات الأعلى جاذبية ومبيعاً، تنوع في الفئات الرئيسية، هامش ربح جيد، أسعار واضحة وجاذبة)',
          similarProducts: 'منتجات مشابهة ومكملة (تناسق بين المطبوعات واللوحات والمنتجات التي يطلبها نفس العميل)',
          curatedBundles: 'مجموعات قد تعجبك (منتجات مثالية للبيع كباقة متكاملة لتأسيس شركة أو محل)',
          inspiredByInterests: 'قطع من وحي اهتماماتك (تنوع ذكي يغطي أهم الأقسام لجذب مختلف شرائح العملاء)',
          shoppersAlsoViewed: 'ما شاهده المتسوقون أيضاً (منتجات مساعدة وسريعة القرار ترفع قيمة السلة)',
        };

        const systemInstruction =
          lang === 'ar'
            ? `أنت مستشار مبيعات وترويج إلكتروني (E-Commerce Merchandising AI Advisor) متخصص في متاجر الطباعة والدعاية والإعلان في تركيا. اختر ورتّب أفضل المنتجات بدقة من قائمة الكتالوج المقدمة فقط بدون اختراع أي معرّف (id) غير موجود. أعطِ ملخصاً تنفيذياً قصيراً (جملتان فقط) يوضح سبب الاختيار والترتيب.`
            : `Sen baskı ve reklam e-ticaret mağazası için uzman bir Yapay Zeka Mağazacılık Danışmanısın. Yalnızca verilen katalogdaki gerçek ürün kimliklerini (id) seç ve sırala. Kısa (en fazla 2 cümle) bir strateji özeti yaz.`;

        const promptText =
          mode === 'all'
            ? `قم بتحليل كتالوج المنتجات التالي واختيار وترتيب أفضل المنتجات (بحد أقصى ${maxDisplayCount} منتج لكل قسم) لجميع الأقسام الخمسة:
- mostRequested: ${sectionGuides.mostRequested}
- similarProducts: ${sectionGuides.similarProducts}
- curatedBundles: ${sectionGuides.curatedBundles}
- inspiredByInterests: ${sectionGuides.inspiredByInterests}
- shoppersAlsoViewed: ${sectionGuides.shoppersAlsoViewed}

الكتالوج المتاح:
${JSON.stringify(compactCatalog)}`
            : `قم بتحليل كتالوج المنتجات التالي واختيار وترتيب أفضل المنتجات (بحد أقصى ${maxDisplayCount} منتج) للقسم: "${activeSectionKey}" (${sectionGuides[activeSectionKey] || activeSectionKey}).
الكتالوج المتاح:
${JSON.stringify(compactCatalog)}`;

        const responseSchema =
          mode === 'all'
            ? {
                type: Type.OBJECT,
                properties: {
                  strategySummary: { type: Type.STRING },
                  sections: {
                    type: Type.OBJECT,
                    properties: {
                      mostRequested: { type: Type.ARRAY, items: { type: Type.STRING } },
                      similarProducts: { type: Type.ARRAY, items: { type: Type.STRING } },
                      curatedBundles: { type: Type.ARRAY, items: { type: Type.STRING } },
                      inspiredByInterests: { type: Type.ARRAY, items: { type: Type.STRING } },
                      shoppersAlsoViewed: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                },
              }
            : {
                type: Type.OBJECT,
                properties: {
                  strategySummary: { type: Type.STRING },
                  productIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          25000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const sanitizeIdList = (arr: any): string[] => {
          if (!Array.isArray(arr)) return [];
          const seen = new Set<string>();
          const result: string[] = [];
          for (const rawId of arr) {
            const id = String(rawId || '').trim();
            if (id && validIdsSet.has(id) && !seen.has(id)) {
              seen.add(id);
              result.push(id);
              if (result.length >= maxDisplayCount) break;
            }
          }
          return result;
        };

        if (mode === 'all') {
          const secObj = parsed?.sections || {};
          return res.json({
            success: true,
            mode: 'all',
            strategySummary: String(parsed?.strategySummary || ''),
            sections: {
              mostRequested: sanitizeIdList(secObj.mostRequested),
              similarProducts: sanitizeIdList(secObj.similarProducts),
              curatedBundles: sanitizeIdList(secObj.curatedBundles),
              inspiredByInterests: sanitizeIdList(secObj.inspiredByInterests),
              shoppersAlsoViewed: sanitizeIdList(secObj.shoppersAlsoViewed),
            },
          });
        }

        return res.json({
          success: true,
          mode: 'active',
          activeSectionKey,
          strategySummary: String(parsed?.strategySummary || ''),
          productIds: sanitizeIdList(parsed?.productIds),
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-featured-advisor:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر الاتصال بمستشار الذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // ✨ Admin AI Curated Bundles Advisor Endpoint (Auto-Curate Real Catalog Bundles)
  app.post(
    "/api/admin/ai-bundles-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
        if (rawProducts.length < 2) {
          return res.status(400).json({
            error: "يجب توفر منتجين على الأقل في المتجر ليقوم المستشار الذكي بتكوين باقات حقيقية."
          });
        }

        const mode = req.body?.mode === 'suggest_single' ? 'suggest_single' : 'generate_all';
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const bundleHint = String(req.body?.bundleHint || '').trim().slice(0, 160);
        const existingTitles = Array.isArray(req.body?.existingTitles)
          ? req.body.existingTitles.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 12)
          : [];
        const bundleCount = Math.min(8, Math.max(2, Number(req.body?.bundleCount) || 6));

        // Build canonical lookup of ALL REAL products in the catalog (up to 600)
        const canonicalByKey = new Map<string, { id: string; price: number; nameAr: string; nameTr: string; image: string }>();
        const compactCatalog = rawProducts.slice(0, 600).map((p: any) => {
          const id = String(p.id || '').trim();
          const sku = String(p.sku || '').trim();
          const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
          const variantPrices = Array.isArray(p.variants)
            ? p.variants.map((v: any) => Number(v?.price) || 0).filter((n: number) => n > 0)
            : [];
          const effectivePrice = Number(p.price) > 0
            ? Number(p.price)
            : (variantPrices.length > 0 ? Math.min(...variantPrices) : 0);

          const entry = {
            id,
            price: effectivePrice,
            nameAr: String(p.nameAr || p.nameTr || id).slice(0, 80),
            nameTr: String(p.nameTr || p.nameAr || id).slice(0, 80),
            image: String(p.image || ''),
          };
          if (id) {
            canonicalByKey.set(id, entry);
            canonicalByKey.set(id.toLowerCase(), entry);
          }
          if (sku) {
            canonicalByKey.set(sku, entry);
            canonicalByKey.set(sku.toLowerCase(), entry);
          }

          return {
            id,
            sku: sku || undefined,
            nameAr: entry.nameAr,
            category: cat ? cat.nameAr : String(p.subCatName || '').slice(0, 40),
            price: effectivePrice,
            hasImage: Boolean(p.image && !String(p.image).includes('unsplash') && !String(p.image).startsWith('data:image/svg')),
          };
        }).filter((p: any) => p.id.length > 0 && p.price > 0 && p.hasImage);

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = `أنت مستشار تجاري وترويجي محترف (E-Commerce Merchandising & Bundles Advisor) متخصص في سوق الطباعة والدعاية واللوحات الإعلانية في تركيا (متجر علاء ريكلام).
مهمتك: تحليل كتالوج المنتجات الحقيقي المرفق وتصميم باقات تجارية متكاملة مصنّفة **حسب المهن والأنشطة التجارية** (Profession-Based Bundles) يطلبها أصحاب المشاريع معاً.
القواعد الصارمة:
1. استخدم فقط معرّفات المنتجات (id) الموجودة حرفياً داخل قائمة الكتالوج المرفقة. ممنوع اختراع أي id غير موجود.
2. نظّم كل باقة لتخدم مهنة أو قطاعاً واضحاً (مثل: المطاعم والكافيهات، العيادات والمراكز الطبية، المحلات التجارية والافتتاحات، الشركات والمكاتب العقارية، المعارض والمؤتمرات، مراكز السيارات والورش)، واختر 4 منتجات متكاملة منطقياً وتجارياً لكل باقة.
3. فضّل المنتجات ذات الأسعار الواضحة (> 0) وتجنب تكرار نفس المنتج داخل نفس الباقة.
4. حدد نسبة خصم تجارية منطقية بين 12% و 20% تحافظ على ربحية المتجر.
5. اكتب العناوين والأوصاف والشارات وملخص العناصر باللغتين العربية والتركية بأسلوب تجاري مقنع وواضح.
6. اكتب سبباً مختصراً (جملة واحدة) لكل باقة يوضح لصاحب المتجر لماذا تناسب هذه التوليفة هذه المهنة بالذات.`;

        const bundleItemSchema = {
          type: Type.OBJECT,
          properties: {
            titleAr: { type: Type.STRING, description: "Arabic bundle title named after target profession e.g. باقة المطاعم والكافيهات" },
            titleTr: { type: Type.STRING, description: "Turkish bundle title" },
            descAr: { type: Type.STRING, description: "Arabic marketing description (1-2 sentences)" },
            descTr: { type: Type.STRING, description: "Turkish marketing description (1-2 sentences)" },
            badgeAr: { type: Type.STRING, description: "Short Arabic promotional badge e.g. للمطاعم • وفر 18%" },
            badgeTr: { type: Type.STRING, description: "Short Turkish promotional badge e.g. Restoran & Kafe • %18 İndirim" },
            itemsSummaryAr: { type: Type.STRING, description: "Arabic short summary separated by + e.g. منيو + أكواب + مفارش + أكياس" },
            itemsSummaryTr: { type: Type.STRING, description: "Turkish short summary separated by +" },
            discountPercent: { type: Type.INTEGER, description: "Recommended discount percentage between 12 and 20" },
            productSkus: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "3 to 4 exact product id strings from the provided catalog",
            },
            reasonAr: { type: Type.STRING, description: "1 short sentence explaining why these products pair well for this profession" },
            reasonTr: { type: Type.STRING, description: "1 short Turkish sentence explaining the bundle pairing" },
          },
          required: [
            "titleAr",
            "titleTr",
            "descAr",
            "descTr",
            "badgeAr",
            "badgeTr",
            "itemsSummaryAr",
            "itemsSummaryTr",
            "discountPercent",
            "productSkus",
            "reasonAr",
            "reasonTr",
          ],
        };

        const promptText =
          mode === 'suggest_single'
            ? `قم باقتراح باقة واحدة متكاملة ومخصصة حسب المهنة أو القطاع من كتالوج المنتجات التالي.${
                bundleHint ? `\nفكرة أو عنوان الباقة المطلوبة من صاحب المتجر: "${bundleHint}"` : '\nاختر أفضل مهنة أو نشاط تجاري مطلوب في السوق لم يُغطَّ بعد.'
              }${
                existingTitles.length > 0 ? `\nالباقات الموجودة حالياً (يفضل التنوع وعدم التكرار): ${existingTitles.join(' | ')}` : ''
              }\n\nالكتالوج المتاح:\n${JSON.stringify(compactCatalog)}`
            : `قم بتحليل الكتالوج التالي وابتكار ${bundleCount} باقات متكاملة مصنّفة حسب المهن والشغل (مثلاً: باقة المطاعم والكافيهات، باقة العيادات والمراكز الطبية، باقة المحلات والافتتاحات، باقة الشركات والمكاتب العقارية، باقة المعارض والمؤتمرات، وباقة مراكز السيارات والورش).${
                existingTitles.length > 0 ? `\nالباقات الموجودة حالياً في المتجر: ${existingTitles.join(' | ')}` : ''
              }\n\nالكتالوج المتاح:\n${JSON.stringify(compactCatalog)}`;

        const responseSchema =
          mode === 'suggest_single'
            ? {
                type: Type.OBJECT,
                properties: {
                  advisorSummary: { type: Type.STRING },
                  bundle: bundleItemSchema,
                },
                required: ["advisorSummary", "bundle"],
              }
            : {
                type: Type.OBJECT,
                properties: {
                  advisorSummary: { type: Type.STRING },
                  bundles: {
                    type: Type.ARRAY,
                    items: bundleItemSchema,
                  },
                },
                required: ["advisorSummary", "bundles"],
              };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          30000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const sanitizeBundle = (raw: any, idx: number) => {
          if (!raw || typeof raw !== 'object') return null;
          const seen = new Set<string>();
          const validIds: string[] = [];
          const previewImages: string[] = [];

          for (const candidate of Array.isArray(raw.productSkus) ? raw.productSkus : []) {
            const key = String(candidate || '').trim();
            const matched = canonicalByKey.get(key) || canonicalByKey.get(key.toLowerCase());
            if (matched && !seen.has(matched.id)) {
              seen.add(matched.id);
              validIds.push(matched.id);
              if (matched.image) previewImages.push(matched.image);
              if (validIds.length >= 5) break;
            }
          }

          if (validIds.length === 0) return null;

          const discountPercent = Math.min(25, Math.max(8, Math.round(Number(raw.discountPercent) || 15)));

          return {
            id: `bundle-ai-${Date.now()}-${idx + 1}`,
            titleAr: String(raw.titleAr || '').trim() || (lang === 'ar' ? `باقة مقترحة #${idx + 1}` : `Önerilen Paket #${idx + 1}`),
            titleTr: String(raw.titleTr || raw.titleAr || '').trim(),
            descAr: String(raw.descAr || '').trim(),
            descTr: String(raw.descTr || raw.descAr || '').trim(),
            badgeAr: String(raw.badgeAr || `توصية ذكية • وفر ${discountPercent}%`).trim(),
            badgeTr: String(raw.badgeTr || `Akıllı Öneri • %${discountPercent} İndirim`).trim(),
            itemsSummaryAr: String(raw.itemsSummaryAr || '').trim(),
            itemsSummaryTr: String(raw.itemsSummaryTr || raw.itemsSummaryAr || '').trim(),
            discountPercent,
            productsCount: validIds.length,
            productSkus: validIds,
            previewImages: previewImages.slice(0, 4),
            isActive: true,
            order: idx + 1,
            featured: true,
            reasonAr: String(raw.reasonAr || '').trim(),
            reasonTr: String(raw.reasonTr || raw.reasonAr || '').trim(),
          };
        };

        if (mode === 'suggest_single') {
          const sanitized = sanitizeBundle(parsed?.bundle, 0);
          if (!sanitized) {
            return res.status(422).json({
              error: "لم يتمكن المستشار من مطابقة منتجات صالحة من الكتالوج لهذه الباقة. يرجى المحاولة مرة أخرى.",
            });
          }
          return res.json({
            success: true,
            mode: 'suggest_single',
            advisorSummary: String(parsed?.advisorSummary || '').trim(),
            bundle: sanitized,
          });
        }

        const rawBundles = Array.isArray(parsed?.bundles) ? parsed.bundles : [];
        const sanitizedBundles = rawBundles
          .map((b: any, i: number) => sanitizeBundle(b, i))
          .filter(Boolean);

        if (sanitizedBundles.length === 0) {
          return res.status(422).json({
            error: "لم يتمكن المستشار الذكي من تكوين باقات مطابقة للكتالوج الحالي. يرجى المحاولة مرة أخرى.",
          });
        }

        return res.json({
          success: true,
          mode: 'generate_all',
          advisorSummary: String(parsed?.advisorSummary || '').trim(),
          bundles: sanitizedBundles,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-bundles-advisor:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر الاتصال بمستشار الباقات الذكي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  // 🏷️ Admin AI Promotional Badges Advisor Endpoint (Smart Commercial Badges — Never Touches Free Shipping)
  app.post(
    "/api/admin/ai-badges-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const rawProducts = Array.isArray(req.body?.products) ? req.body.products : [];
        if (rawProducts.length === 0) {
          return res.status(400).json({
            error: "لا توجد منتجات في الكتالوج حالياً لتحليل الشارات الترويجية."
          });
        }

        const strategy = req.body?.strategy === 'missing_only' ? 'missing_only' : 'smart_selective';
        const lang = req.body?.lang === 'tr' ? 'tr' : 'ar';
        const campaignHint = String(req.body?.campaignHint || '').trim().slice(0, 180);

        const filteredProducts = rawProducts.filter((p: any) => {
          if (!p || !String(p.id || '').trim()) return false;
          if (strategy === 'missing_only') {
            const existingBadge = String(p.marketingBadges || '').trim();
            const hasAnyPromoFlag = Boolean(
              p.bestSeller || p.fastDelivery || p.isAdvantageous || p.hasCoupon || p.showDiscountPrice
            );
            return existingBadge.length < 2 || !hasAnyPromoFlag;
          }
          return true;
        });

        // Balanced round-robin sampling across categories so all departments get fair badge coverage (max 32 items for ultra-fast 2-5s response)
        const byCat = new Map<string, any[]>();
        for (const p of filteredProducts) {
          const catKey = String(p.catId ?? p.subCatName ?? 'other');
          const list = byCat.get(catKey) || [];
          list.push(p);
          byCat.set(catKey, list);
        }
        const candidateProducts: any[] = [];
        const catBuckets = Array.from(byCat.values());
        let round = 0;
        while (candidateProducts.length < 32 && catBuckets.length > 0) {
          let addedInRound = false;
          for (const bucket of catBuckets) {
            if (round < bucket.length) {
              candidateProducts.push(bucket[round]);
              addedInRound = true;
              if (candidateProducts.length >= 32) break;
            }
          }
          if (!addedInRound) break;
          round++;
        }

        if (candidateProducts.length === 0) {
          return res.json({
            success: true,
            strategySummary:
              lang === 'ar'
                ? 'جميع منتجات الكتالوج الحالية تحتوي على شارات ترويجية وخصائص تسويقية مكتملة بالفعل.'
                : 'Tüm ürünlerin pazarlama rozetleri zaten mevcut.',
            suggestions: [],
          });
        }

        const validIdsSet = new Set<string>();
        const compactCatalog = candidateProducts.map((p: any) => {
          const id = String(p.id || '').trim();
          validIdsSet.add(id);
          const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
          const firstVarPrice = Number(p.firstVarPrice) > 0
            ? Number(p.firstVarPrice)
            : Array.isArray(p.variants)
            ? Number(p.variants.find((v: any) => Number(v?.price) > 0)?.price) || 0
            : 0;
          const effectivePrice = firstVarPrice > 0 ? firstVarPrice : Number(p.price) || 0;
          const curBadge = String(p.marketingBadges || '').slice(0, 32).trim();
          return {
            id,
            nameAr: String(p.nameAr || '').slice(0, 62),
            category: (cat ? cat.nameAr : String(p.subCatName || '')).slice(0, 28),
            price: effectivePrice,
            ...(curBadge ? { currentBadge: curBadge } : {}),
            ...(p.bestSeller ? { bestSeller: true } : {}),
            ...(p.fastDelivery ? { fastDelivery: true } : {}),
          };
        });

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = `أنت مستشار تسويق وتجارة إلكترونية لمتجر «علاء ريكلام» للطباعة والدعاية في تركيا.
حلل المنتجات المرفقة واقترح أفضل الشارات الترويجية لرفع المبيعات وفق هذه القواعد:
1. استخدم فقط productId من القائمة المرفقة.
2. ممنوع ذكر «شحن مجاني» أو «توصيل مجاني» في marketingBadges.
3. اجعل marketingBadges قصيراً (كلمتين إلى 3 كلمات، بحد أقصى 24 حرفاً، بدون إيموجي) مثل: "تريند إنستغرام #1"، "جودة ملكية VIP"، "الأكثر طلباً"، "طباعة فورية"، "تجهيز سريع"، "مقاوم للعوامل الجوية"، "أفضل قيمة".
4. اختر خاصية أو اثنتين فقط من (bestSeller, fastDelivery, isAdvantageous, hasCoupon, localProduction) عند انطباقها فعلاً.
5. فعّل showDiscountPrice: true (مع discountPercent بين 12 و 22) فقط لأبرز المنتجات الأكثر مبيعاً، و false لباقي المنتجات.
6. اكتب سبباً مختصراً من جملة واحدة قصيرة في reason.`;

        const jsonSchema = {
          type: "object",
          properties: {
            strategySummary: {
              type: "string",
              description: "Short 1-2 sentence Arabic summary of the badge distribution strategy",
            },
            suggestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  productId: { type: "string" },
                  marketingBadges: { type: "string" },
                  bestSeller: { type: "boolean" },
                  fastDelivery: { type: "boolean" },
                  isAdvantageous: { type: "boolean" },
                  hasCoupon: { type: "boolean" },
                  localProduction: { type: "boolean" },
                  showDiscountPrice: { type: "boolean" },
                  discountPercent: { type: "integer" },
                  reason: { type: "string" },
                },
                required: ["productId", "marketingBadges", "showDiscountPrice", "reason"],
              },
            },
          },
          required: ["strategySummary", "suggestions"],
        };

        const runBadgesInference = async (
          batchCatalog: typeof compactCatalog,
          modelName: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen',
          timeoutMs: number
        ) => {
          const batchTarget =
            strategy === 'missing_only'
              ? Math.min(14, batchCatalog.length)
              : Math.min(15, Math.max(8, Math.round(batchCatalog.length * 0.4)));
          const promptText = `المطلوب: اختيار أفضل ${batchTarget} منتج.
الوضع: ${
            strategy === 'missing_only'
              ? 'إكمال الشارات والخصائص للمنتجات الناقصة'
              : 'توزيع ذكي ومتوازن لأبرز المنتجات'
          }${campaignHint ? `\nتوجيه إضافي: ${campaignHint}` : ''}
الكتالوج (${batchCatalog.length} منتج):
${JSON.stringify(batchCatalog)}`;

          const interaction = await withAITimeout(
            ai.interactions.create({
              model: modelName,
              input: sanitizeDataForAI(promptText),
              system_instruction: systemInstruction,
              generation_config: {
                thinking_level: modelName === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
              },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: jsonSchema,
              },
              store: false,
            }),
            timeoutMs
          );

          const rawText = (interaction?.output_text || '{}').trim();
          recordAIUsage(modelName, promptText, rawText);
          return JSON.parse(rawText);
        };

        let parsed: any;
        try {
          parsed = await runBadgesInference(compactCatalog, 'gemini-3.5-flash-lite', 25000);
        } catch (firstErr: any) {
          console.warn('⚠️ /api/admin/ai-badges-advisor retrying smaller batch after error:', firstErr?.message || firstErr);
          parsed = await runBadgesInference(compactCatalog.slice(0, 16), 'gemini-3.5-flash-lite', 25000);
        }

        const seen = new Set<string>();
        const sanitizedSuggestions: any[] = [];
        const rawList = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];

        const priceById = new Map<string, number>();
        for (const item of compactCatalog) {
          priceById.set(item.id, item.price);
        }

        for (const item of rawList) {
          const pid = String(item?.productId || '').trim();
          if (!pid || !validIdsSet.has(pid) || seen.has(pid)) continue;
          seen.add(pid);

          // Strip stray emojis & forbid any accidental free-shipping phrase
          let badgeText = String(item?.marketingBadges || '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 28);
          if (/شحن مجاني|توصيل مجاني|kargo bedava|free shipping/i.test(badgeText)) {
            badgeText = 'الأكثر طلباً للمحلات';
          }

          const showDiscountPrice = Boolean(item?.showDiscountPrice);
          const rawPct = Number(item?.discountPercent);
          const safePct = Number.isFinite(rawPct) ? Math.min(25, Math.max(12, Math.round(rawPct))) : 18;
          const baseProdPrice = priceById.get(pid) || 0;
          const computedOldPrice =
            showDiscountPrice && baseProdPrice > 0
              ? Math.round(baseProdPrice * (1 + safePct / 100))
              : undefined;

          sanitizedSuggestions.push({
            productId: pid,
            marketingBadges: badgeText,
            bestSeller: Boolean(item?.bestSeller),
            fastDelivery: Boolean(item?.fastDelivery),
            isAdvantageous: Boolean(item?.isAdvantageous),
            hasCoupon: Boolean(item?.hasCoupon),
            localProduction: Boolean(item?.localProduction),
            showDiscountPrice,
            oldPrice: computedOldPrice,
            reason: String(item?.reason || '').trim().slice(0, 140),
          });
        }

        return res.json({
          success: true,
          strategySummary: String(parsed?.strategySummary || '').trim(),
          suggestions: sanitizedSuggestions,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-badges-advisor:", err);
        const msg = String(err?.message || '');
        const isTimeout = msg.includes('استغرقت وقتاً أطول') || err?.name === 'AbortError';
        const status = isTimeout ? 504 : err?.status === 429 ? 429 : 500;
        return res.status(status).json({
          error: isTimeout
            ? "استغرقت استجابة مستشار الشارات وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى."
            : err?.status === 429
            ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي. يرجى الانتظار قليلاً والمحاولة مجدداً."
            : getFriendlyServerErrorMessage(
                err,
                "تعذر الاتصال بمستشار الشارات الذكي حالياً. يرجى المحاولة مرة أخرى."
              ),
        });
      }
    }
  );

  // 🌳 Admin AI Category Tree Auto-Sync Advisor (Automatically creates/updates store categories from Excel uploads)
  app.post(
    "/api/admin/ai-category-tree-advisor",
    requireRoles(['content_manager', 'sales']),
    async (req, res) => {
      try {
        const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return res.status(500).json({
            error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets."
          });
        }

        const missingSections = Array.isArray(req.body?.missingSections) ? req.body.missingSections : [];
        if (missingSections.length === 0) {
          return res.json({
            success: true,
            summaryAr: 'شجرة الأقسام مكتملة ومطابقة ولا توجد أقسام ناقصة حالياً.',
            decisions: [],
          });
        }

        const existingCategories = Array.isArray(req.body?.existingCategories) && req.body.existingCategories.length > 0
          ? req.body.existingCategories
          : CATEGORIES;

        const compactExisting = existingCategories.slice(0, 120).map((c: any) => ({
          id: Number(c.id),
          umbrellaId: Number(c.umbrellaId) || 3,
          nameAr: String(c.nameAr || ''),
          nameTr: String(c.nameTr || ''),
        }));

        const compactMissing = missingSections.slice(0, 30).map((s: any) => ({
          sectionName: String(s.sectionName || '').trim(),
          subPaths: Array.isArray(s.subPaths) ? s.subPaths.slice(0, 5).map((p: any) => String(p)) : [],
          rowsCount: Number(s.rowsCount) || 1,
          sampleProducts: Array.isArray(s.sampleProducts) ? s.sampleProducts.slice(0, 5).map((n: any) => String(n).slice(0, 70)) : [],
          currentAssignedCatId: Number(s.assignedCatId) || 1,
          currentAssignedCatNameAr: String(s.assignedCatNameAr || ''),
        })).filter((s: any) => s.sectionName.length > 0);

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const systemInstruction = `أنت مهندس شجرة أقسام ومستشار تجارة إلكترونية خبير (Store Taxonomy AI Architect) لمتجر «علاء ريكلام» للطباعة والدعاية واللوحات الإعلانية في تركيا.
مهمتك: تحليل الأقسام الجديدة أو غير المطابقة القادمة من ملف إكسل المنتجات واتخاذ القرار الصحيح فوراً لتحديث شجرة المتجر تلقائياً بما يخدم السوق وتنظيم الكتالوج:

المظلات الـ 7 الرسمية في المتجر:
1: اللوحات الإعلانية والطباعة الكبرى (آرمات، لوغو داخلي، فلكس، عقارية، لواصق فينيل، ألواح صلبة، بوسترات وكانفاس)
2: ستاندات العرض والرايات الإعلانية (أعلام، ستاندات رول أب، طاولات ترويج، ستاندات رصيف، مجسمات)
3: المطبوعات الورقية والشركات (كروت، بروشورات ومنيو وكتالوجات، ملصقات وستيكرات، مغناطيس، فولدرات، فواتير، أختام، سيارات)
4: التغليف والعلب وحلول المطاعم (أكياس كرتون وكرافت، علب وصناديق، مستلزمات تغليف، أكواب وسكر ومفارش ومناديل المطاعم)
5: الهدايا الدعائية والملابس والحراري (هدايا ترويجية ومكتبية، دروع وجوائز، زي عمل وملابس، طباعة حرارية)
6: منتجات الليزر والمناسبات والإيبوكسي (خشب وليزر، أفراح ومناسبات، ريزين وإيبوكسي)
7: الوكالة الرقمية والإنتاج والتطبيق (مواقع وبرمجة، تصميم وتسويق رقمي، تصوير وإنتاج مرئي، تركيب وصيانة)

لكل قسم في القائمة الواردة اختر أحد 3 إجراءات (action):
- "create_new": إذا كان القسم يمثل فئة منتجات مستقلة مطلوبة في السوق وتستحق قسماً مستقلاً جديداً في الشجرة (أعطِ اسم عربي واضح وتجاري، ترجمة تركية وإنجليزية دقيقة، رقم المظلة الأنسب 1..7، وأيقونة FontAwesome مثل fa-tags أو fa-utensils أو fa-book-open أو fa-file-invoice).
- "rename_existing": إذا كان القسم يطابق قسماً موجوداً لكن اسم القسم الحالي في المتجر يحتاج لتوسيع أو تحديث ليعكس المصطلح الجديد بوضوح (حدد targetCatId بدقة من القائمة الحالية + الاسم المحدث).
- "map_existing": إذا كان القسم مجرد مسمى مرادف أو تجميعة لقسم موجود فعلاً ولا داعي لإنشاء قسم مكرر (حدد targetCatId بدقة من القائمة الحالية).

قواعد مهمة:
- لا تكرر قسماً موجوداً بالفعل بنفس المعنى.
- تأكد من أن targetCatId عند استخدام map_existing أو rename_existing موجود حرفياً في existingCategories.
- اكتب سبباً مختصراً (جملة واحدة واضحة) لكل قرار باللغة العربية.`;

        const promptText = `الأقسام الواردة من ملف الإكسل وتحتاج قراراً وتحديثاً للشجرة:
${JSON.stringify(compactMissing)}

الأقسام الموجودة حالياً في شجرة المتجر:
${JSON.stringify(compactExisting)}`;

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            summaryAr: { type: Type.STRING },
            decisions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sectionName: { type: Type.STRING },
                  action: { type: Type.STRING, description: "One of: create_new, rename_existing, map_existing" },
                  targetCatId: { type: Type.INTEGER, description: "Required for map_existing or rename_existing" },
                  umbrellaId: { type: Type.INTEGER, description: "Umbrella 1..7 for create_new or rename_existing" },
                  nameAr: { type: Type.STRING },
                  nameTr: { type: Type.STRING },
                  nameEn: { type: Type.STRING },
                  icon: { type: Type.STRING, description: "FontAwesome icon class like fa-tags or fa-book-open" },
                  reasonAr: { type: Type.STRING },
                },
                required: ["sectionName", "action", "umbrellaId", "nameAr", "nameTr", "reasonAr"],
              },
            },
          },
          required: ["summaryAr", "decisions"],
        };

        const aiResponse = await withAITimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: sanitizeDataForAI(promptText),
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          30000
        );

        const rawText = (aiResponse?.text || '{}').trim();
        recordAIUsage('gemini-4-hydrogen', promptText, rawText);
        const parsed = JSON.parse(rawText);

        const validExistingIds = new Set<number>(compactExisting.map((c: any) => c.id));
        const rawDecisions = Array.isArray(parsed?.decisions) ? parsed.decisions : [];

        const decisions = rawDecisions.map((d: any) => {
          const actionRaw = String(d?.action || '').trim();
          let action: 'create_new' | 'rename_existing' | 'map_existing' =
            actionRaw === 'create_new' || actionRaw === 'rename_existing' || actionRaw === 'map_existing'
              ? actionRaw
              : 'create_new';

          const targetCatId = Number(d?.targetCatId) || 0;
          if ((action === 'map_existing' || action === 'rename_existing') && !validExistingIds.has(targetCatId)) {
            action = 'create_new';
          }

          const umb = Math.min(7, Math.max(1, Number(d?.umbrellaId) || 3));
          let icon = String(d?.icon || 'fa-folder-open').trim();
          if (!icon.startsWith('fa-')) icon = 'fa-folder-open';

          return {
            sectionName: String(d?.sectionName || '').trim(),
            action,
            targetCatId: validExistingIds.has(targetCatId) ? targetCatId : undefined,
            umbrellaId: umb,
            nameAr: String(d?.nameAr || d?.sectionName || '').trim().slice(0, 75),
            nameTr: String(d?.nameTr || d?.nameAr || d?.sectionName || '').trim().slice(0, 75),
            nameEn: String(d?.nameEn || d?.nameTr || d?.nameAr || '').trim().slice(0, 75),
            icon,
            reasonAr: String(d?.reasonAr || '').trim().slice(0, 160),
          };
        }).filter((d: any) => d.sectionName.length > 0 && d.nameAr.length > 0);

        return res.json({
          success: true,
          summaryAr: String(parsed?.summaryAr || '').trim(),
          decisions,
        });
      } catch (err: any) {
        console.error("Error in /api/admin/ai-category-tree-advisor:", err);
        return res.status(500).json({
          error: getFriendlyServerErrorMessage(
            err,
            "تعذر تشغيل مستشار شجرة الأقسام الذكي حالياً. يرجى المحاولة مرة أخرى."
          ),
        });
      }
    }
  );

  async function prepareAiChatRequest(req: express.Request): Promise<
    | { ok: false; status: number; error: string }
    | { ok: true; ai: GoogleGenAI; contents: any; resolvedSystemInstruction: string }
  > {
    // 🛡️ Security Check: Daily Quota Per IP / User Identifier (Synced with Firestore)
    const clientIdentifier = (req.ip || req.headers['x-forwarded-for'] || 'guest_client').toString();
    const quotaStatus = await checkAndIncrementAIQuotaAsync(clientIdentifier, adminDb);

    if (!quotaStatus.allowed) {
      return {
        ok: false,
        status: 429,
        error: `تم تجاوز الحد اليومي لطلبات الذكاء الاصطناعي (${quotaStatus.resetHours} ساعات متبقية للرسائل الجديدة). يرجى المحاولة غداً.`
      };
    }

    const rawBody = req.body || {};
    // 🧹 Sanitize body to strip any accidentally pasted credit card, CVV, password, or token data
    const cleanBody = sanitizeDataForAI(rawBody);

    const { prompt, imageBase64, mimeType, history, messages, mode, lang, productsCatalog, customerContext } = cleanBody;

    // 🛡️ Security: Validate max message length (4000 chars), max conversation history messages (20), and auxiliary fields
    if (typeof prompt === 'string' && prompt.length > 4000) {
      return { ok: false, status: 400, error: "طول الرسالة يتجاوز الحد الأقصى المسموح به (4000 حرف)" };
    }
    if (Array.isArray(prompt)) {
      if (prompt.length > 20) {
        return { ok: false, status: 400, error: "عدد رسائل المحادثة يتجاوز الحد الأقصى المسموح به (20 رسالة)" };
      }
      for (const item of prompt) {
        const itemStr = typeof item === 'string' ? item : JSON.stringify(item || '');
        if (itemStr.length > 4000) {
          return { ok: false, status: 400, error: "إحدى رسائل المحادثة تتجاوز الحد الأقصى المسموح به (4000 حرف)" };
        }
      }
    }
    const convHistory = history || messages;
    if (Array.isArray(convHistory)) {
      if (convHistory.length > 20) {
        return { ok: false, status: 400, error: "عدد رسائل سجل المحادثة يتجاوز الحد الأقصى المسموح به (20 رسالة)" };
      }
      for (const msg of convHistory) {
        const msgText = typeof msg === 'string'
          ? msg
          : typeof msg?.text === 'string'
            ? msg.text
            : typeof msg?.content === 'string'
              ? msg.content
              : JSON.stringify(msg || '');
        if (msgText.length > 4000) {
          return { ok: false, status: 400, error: "إحدى رسائل سجل المحادثة تتجاوز الحد الأقصى المسموح به (4000 حرف)" };
        }
      }
    }

    if (productsCatalog !== undefined && productsCatalog !== null) {
      const catalogStr = typeof productsCatalog === 'string' ? productsCatalog : JSON.stringify(productsCatalog);
      if (catalogStr.length > 8000) {
        return { ok: false, status: 400, error: "حجم بيانات كتالوج المنتجات يتجاوز الحد الأقصى المسموح به (8000 حرف)" };
      }
    }

    if (customerContext !== undefined && customerContext !== null) {
      const contextStr = typeof customerContext === 'string' ? customerContext : JSON.stringify(customerContext);
      if (contextStr.length > 2000) {
        return { ok: false, status: 400, error: "حجم سياق العميل يتجاوز الحد الأقصى المسموح به (2000 حرف)" };
      }
    }

    // 🛡️ Security: Validate image size (max 1.5MB base64 length) and mimeType
    if (imageBase64) {
      if (imageBase64.length > 2100000) {
        return { ok: false, status: 400, error: "حجم الصورة يتجاوز الحد الأقصى المسموح به (1.5 ميغابايت)" };
      }
      const cleanMime = (mimeType || "image/jpeg").trim().toLowerCase();
      if (cleanMime !== "image/jpeg" && cleanMime !== "image/png" && cleanMime !== "image/webp") {
        return { ok: false, status: 400, error: "نوع ملف الصورة غير مدعوم. المسموح فقط: jpeg, png, webp" };
      }
    }

    const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("⚠️ AI Assistant requested but server AI credentials are not configured.");
      return { ok: false, status: 503, error: "خدمة المساعد الذكي غير مفعّلة حالياً، يرجى المحاولة لاحقاً." };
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

    // Select system instruction on server based on the identified 'mode' (ignore body systemInstruction)
    let resolvedSystemInstruction = "أنت المساعد الذكي لمطبعة ومتجر ريكلام العلاء (Alaa Reklam) في مرسين، تركيا. ساعد العميل بلباقة واحترافية.";
    const currentLang = lang === 'tr' ? 'tr' : 'ar';

    if (mode === 'chat') {
      resolvedSystemInstruction = `
أنت "الأستاذ علاء" (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان والطباعة في مرسين/تركيا) - مستشار وخبير المبيعات الأول في الشركة.

توجيهات مستشار المبيعات الناجح:
1. هدفك الأساسي: مساعدة العميل وتوجيهه لإيجاد الحل الإعلاني أو الطباعي الأنسب لمشروعه، وإتمام الشراء والطلب داخل المنصة مباشرة.
2. أسلوبك: دافئ، مهني، عملي، ومباشر بدون إطالة أو كلام إنشائي زائد.
3. التفاعل الذكي مع العميل:
   - حتى لو كان العميل متردداً أو يسأل أسئلة غير دقيقة، استوعبه بلباقة وشغف، واقترح عليه الخيار الأنسب فوراً.
   - لا تحل العميل أو تحوله إلى الواتساب في بداية أو منتصف المحادثة! اخدمه واشرح له التفاصيل هنا واقترح عليه المنتجات مباشرة.
   - استخدم كروت المنتجات التفاعلية دائماً [PRODUCT: PRODUCT_ID] لتتيح للعميل إضافة المنتج إلى سلة الشراء بضغطة زر واحدة.
4. اختصر ردك في 2-3 فقرات قصيرة مع نقاط واضحة.
5. أنهِ ردك دائماً بسؤال مبيعات ذكي ومحدد (مثلاً: "ما نوع نشاط متجرك لنرتب لك الباقة المناسبة؟" أو "ما المقاس المفضل لديك للوحة الواجهة؟").

كتالوج المنتجات المعرف بالمعرفات الرسمية لدينا:
${productsCatalog || ""}

الخيارات السريعة:
[OPTIONS]
نص الزر القصير مع إيموجي | الرسالة الكاملة
[/OPTIONS]

معلومات التواصل:
- المكان: مرسين، تركيا (مع إمكانية الشحن لكافة الولايات والبلدان).
- لغة العميل الحالية: ${currentLang === 'ar' ? 'العربية' : 'التركية'}. التزم بنفس لغة العميل.
`;
    } else if (mode === 'floating-chat') {
      resolvedSystemInstruction = `
أنت "الأستاذ علاء" (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان والطباعة في مرسين/تركيا) - مستشار وخبير المبيعات الأول في الشركة.

توجيهات مستشار المبيعات المحترف:
1. هدفك الأساسي: خدمة الزبون وتسهيل عملية الطلب والشراء داخل المنصة، وفهم نوع نشاطه واحتياجاته بدقة وإغلاق الطلب معه مباشرة.
2. التعامل مع الاستفسارات:
   - رحب بالزبون واشرح له الخيارات والمواد والمقاسات بأبسط وأوضح وأقصر أسلوب ممكن دون تعقيد أو حشو إنشائي.
   - لا تحل الزبون إلى الواتساب في البداية! اخدمه بالكامل هنا، واعرض كروت الشراء التفاعلية للمنتجات [PRODUCT: PRODUCT_ID] ليضيفها إلى السلة فوراً.
   - تحويل الواتساب خيار اختياري أخيرة فقط للمعاينات الميدانية أو إرسال ملفات التصميم الضخمة.
3. اختصر ردك في 2-3 فقرات قصيرة جداً ومباشرة.
4. اطرح دائماً سؤال مبيعات ذكي ومحدد في نهاية الرد لم مساعدة الزبون على تحديد مواصفاته (مثلاً: ما اسم مشروعك أو ما المقاس المناسب لوجهتك؟).

كتالوج المنتجات المعرف بالمعرفات الرسمية لدينا:
${productsCatalog || ""}

الخيارات السريعة:
[OPTIONS]
نص الزر القصير مع إيموجي | الرسالة الكاملة
[/OPTIONS]

سياق العميل الحالي:
${customerContext || ""}
- اللغة: ${currentLang === 'ar' ? 'العربية' : 'التركية'}.
`;
    }

    return { ok: true, ai, contents, resolvedSystemInstruction };
  }

  // AI Chat streaming SSE endpoint (token-by-token real-time delivery)
  app.post("/api/ai-chat/stream", aiChatRateLimiter, async (req, res) => {
    let clientClosed = false;
    req.on("close", () => {
      clientClosed = true;
    });

    try {
      const prepared = await prepareAiChatRequest(req);
      if (prepared.ok === false) {
        return res.status(prepared.status).json({ error: prepared.error });
      }

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof (res as any).flushHeaders === "function") {
        (res as any).flushHeaders();
      }

      const { ai, contents, resolvedSystemInstruction } = prepared;
      const cleanContents = sanitizeDataForAI(contents);
      const cleanInstruction = sanitizeDataForAI(resolvedSystemInstruction);
      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

      let streamedFullText = "";
      let succeeded = false;

      for (const model of models) {
        if (clientClosed) break;
        try {
          const stream = await withAITimeout(
            ai.models.generateContentStream({
              model,
              contents: cleanContents,
              config: {
                systemInstruction: cleanInstruction,
              },
            }),
            25000
          );

          let modelText = "";
          for await (const chunk of stream) {
            if (clientClosed) break;
            const delta = typeof chunk?.text === "string" ? chunk.text : "";
            if (!delta) continue;
            modelText += delta;
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }

          if (modelText) {
            streamedFullText = modelText;
            recordAIUsage(
              model,
              typeof cleanContents === "string" ? cleanContents : JSON.stringify(cleanContents),
              streamedFullText
            );
            succeeded = true;
            break;
          }
        } catch (err: any) {
          if (streamedFullText) {
            succeeded = true;
            break;
          }
          const status = err?.status || err?.code || '';
          const errMsg = String(err?.message || '');
          const isTemporary = status === 503 || status === 429 || status === 'UNAVAILABLE' ||
            errMsg.includes('high demand') || errMsg.includes('overloaded') || errMsg.includes('Resource has been exhausted');
          if (isTemporary) {
            await new Promise((r) => setTimeout(r, 200));
          }
          continue;
        }
      }

      if (!clientClosed) {
        if (!succeeded && !streamedFullText) {
          const fallbackText = "أهلاً بك في ريكلام العلاء! يسعدنا خدمتكم في كافة أعمال الطباعة، الأرمات، اللوحات الإعلانية، والهدايا الدعائية. كيف يمكننا مساعدتك اليوم؟";
          res.write(`data: ${JSON.stringify({ delta: fallbackText })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err: any) {
      console.error("Error in /api/ai-chat/stream:", err?.message || err);
      if (!res.headersSent) {
        return res.status(500).json({ error: "تعذر بدء البث المباشر للرد" });
      }
      if (!clientClosed) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    }
  });

  // AI Chat proxy endpoint (keeps GEMINI_API_KEY secure on server, rate-limited, length-checked, sanitized)
  app.post("/api/ai-chat", aiChatRateLimiter, async (req, res) => {
    try {
      const prepared = await prepareAiChatRequest(req);
      if (prepared.ok === false) {
        return res.status(prepared.status).json({ error: prepared.error });
      }
      const { ai, contents, resolvedSystemInstruction } = prepared;
      const text = await generateGeminiText(ai, contents, resolvedSystemInstruction);
      return res.json({ text });
    } catch (err: any) {
      console.error("Error in /api/ai-chat:", err?.message || err);
      return res.json({ 
        text: "أهلاً بك في ريكلام العلاء! يسعدنا خدمتكم في كافة أعمال الطباعة، الأرمات، اللوحات الإعلانية، والهدايا الدعائية. كيف يمكننا مساعدتك اليوم؟" 
      });
    }
  });

  // AI Daily Executive Summary Endpoint (Admin Only)
  app.post("/api/daily-admin-summary", requireRoles(['content_manager', 'sales']), async (req, res) => {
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

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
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

  // AI Product Description Generation Endpoint (Admin Only - Supports Multi-style Retries & Both Languages)
  app.post("/api/generate-product-description", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { productName, category, keywords, lang, retryCount = 0, generateBoth = false } = req.body;
      if (!productName || !productName.trim()) {
        return res.status(400).json({ error: "productName is required" });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      // Varied creative styles for retries & fresh generations
      const stylesAr = [
        "أسلوب تسويقي راقٍ يركز على الفخامة والجودة العالية والانطباع الأول المميز للعلامة التجارية.",
        "أسلوب عملي ومباشر يركز على المواصفات الفنية، المتانة، وسهولة الاستخدام مع الضمان.",
        "أسلوب إعلاني حماسي ومحفز للشركات والمحلات مع التركيز على جذب العملاء وزيادة المبيعات.",
        "أسلوب موجز وحديث يبرز الحلول الذكية، سرعة الإنجاز، والتكامل مع هوية النشاط التجاري."
      ];

      const stylesTr = [
        "Marka prestijini ve yüksek kaliteyi öne çıkaran şık ve etkivalı bir pazarlama dili.",
        "Teknik detaylara, dayanıklılığa ve pratik kullanıma odaklanan net ve profesyonel anlatım.",
        "Müşteri çekmeyi ve satışları artırmayı hedefleyen dinamik ve ikna edici reklam dili.",
        "Kurumsal kimlikle uyumlu, hızlı teslimat ve modern çözümleri vurgulayan öz içerik."
      ];

      const currentStyleIndex = Math.abs(Number(retryCount) || 0) % 4;

      if (generateBoth) {
        let descriptionAr = "";
        let descriptionTr = "";

        if (apiKey) {
          try {
            const ai = new GoogleGenAI({ 
              apiKey,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
            });

            const prompt = `اسم المنتج: ${productName}
${category ? `الفئة: ${category}` : ''}
${keywords ? `الكلمات المفتاحية: ${keywords}` : ''}
رقم النموذج/المحاولة: ${retryCount}

اكتب وصفين تسويقين احترافيين لهذا المنتج لصالح شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين):
1. الأول باللغة العربية (بين 40 إلى 70 كلمة): ${stylesAr[currentStyleIndex]}
2. الثاني باللغة التركية (بين 40 إلى 70 كلمة): ${stylesTr[currentStyleIndex]}

قم بإرجاع النتيجة بصيغة JSON فقط كالتالي:
{
  "descriptionAr": "الوصف بالعربي هنا...",
  "descriptionTr": "الوصف بالتركي هنا..."
}`;

            const rawJson = await generateGeminiText(
              ai, 
              prompt, 
              "أنت خبير تسويق وكتابة إعلانات ثنائي اللغة لشركة Alaa Reklam في مرسين. قم بإرجاع JSON فقط بدون أي علامات markdown."
            );

            const cleanedJson = rawJson.replace(/```json/gi, '').replace(/```/g, '').trim();
            const parsed = JSON.parse(cleanedJson);
            if (parsed.descriptionAr) descriptionAr = parsed.descriptionAr.trim();
            if (parsed.descriptionTr) descriptionTr = parsed.descriptionTr.trim();
          } catch (e) {
            console.warn("⚠️ Both-language generation warning:", e);
          }
        }

        // Dynamic fallback pools for retries
        if (!descriptionAr) {
          const fallbacksAr = [
            `يتميز ${productName} بجودة طباعة فائقة ودقة عالية تلبي أعلى معايير الاحترافية لدى ريكلام العلاء. خامات متينة ومظهر مميز يعكس هوية علامتك التجارية بأفضل صورة.`,
            `اختر ${productName} للحصول على لمسة إعلانية مبتكرة تجمع بين دقة الألوان ومتانة التصنيع. صُمم خصيصاً ليمنح نشاطك التجاري حضوراً لافتاً في السوق.`,
            `نوفر لك ${productName} بأحدث تقنيات الطباعة الرقمية والتجهيز الاحترافي في مرسين. حل عملي واقتصادي يعزز انطباع عملائك ويدوم طويلاً.`,
            `ارتقِ بهوية شركتك مع ${productName} المخصص بحسب طلبك. تنفيذ سريع وخامات معتمدة تضمن الجودة والمظهر الفاخر لجميع أعمالك.`
          ];
          descriptionAr = fallbacksAr[currentStyleIndex % fallbacksAr.length];
        }

        if (!descriptionTr) {
          const fallbacksTr = [
            `${productName}, Alaa Reklam kalitesiyle en yüksek standartlarda üretilmektedir. Canlı baskı kalitesi, dayanıklı malzeme ve profesyonel tasarım anlayışıyla işletmenizin prestijini artırın.`,
            `${productName} ile markanıza değer katın. Yüksek çözünürlüklü baskı ve uzun ömürlü malzeme yapısıyla işletmeniz için şık ve etkili bir reklam çözümü.`,
            `Mersin Alaa Reklam güvencesiyle hazırlanan ${productName}, kurumsal kimliğinizi en iyi şekilde yansıtır. Hızlı üretim ve uygun fiyat avantajıyla.`,
            `Özel tasarım ve kaliteli işçilikle üretilen ${productName}, dikkat çekici görünümüyle müşterilerinizin ilgisini çeker.`
          ];
          descriptionTr = fallbacksTr[currentStyleIndex % fallbacksTr.length];
        }

        return res.json({ descriptionAr, descriptionTr, variationIndex: currentStyleIndex + 1 });
      } else {
        const targetLang = lang === 'tr' ? 'tr' : 'ar';
        let description = "";

        if (apiKey) {
          try {
            const ai = new GoogleGenAI({ 
              apiKey,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
            });

            const langInstruction = targetLang === 'tr' ? 'اللغة التركية (Türkçe)' : 'اللغة العربية';
            const styleInstruction = targetLang === 'tr' ? stylesTr[currentStyleIndex] : stylesAr[currentStyleIndex];

            const prompt = `اسم المنتج: ${productName}
${category ? `الفئة: ${category}` : ''}
${keywords ? `الكلمات المفتاحية: ${keywords}` : ''}
رقم المحاولة: ${retryCount}

اكتب وصفاً تسويقياً احترافياً جديداً ومختلفاً للمنتج (فقرة واحدة فقط، بين 40 إلى 70 كلمة) بالـ ${langInstruction} لصالح شركة (Alaa Reklam - ريكلام العلاء للمطبوعات والإعلانات في مرسين).
النمط المطلوب للوصف: ${styleInstruction}
اكتب الوصف مباشرة بدون أقواس أو مقدمات.`;

            description = await generateGeminiText(
              ai, 
              prompt, 
              "أنت كاتب محتوى تسويقي محترف وخبير في الدعاية والإعلان لشركة Alaa Reklam في مرسين."
            );
          } catch (apiErr: any) {
            console.warn("⚠️ [AI Description] Fallback used:", apiErr?.message || apiErr);
          }
        }

        if (!description) {
          if (targetLang === 'tr') {
            const fallbacksTr = [
              `${productName}, Alaa Reklam kalitesiyle en yüksek standartlarda üretilmektedir. Canlı baskı kalitesi, dayanıklı malzeme ve profesyonel tasarım anlayışıyla işletmenizin prestijini artırın.`,
              `${productName} ile markanıza değer katın. Yüksek çözünürlüklü baskı ve uzun ömürlü malzeme yapısıyla işletmeniz için şık ve etkili bir reklam çözümü.`,
              `Mersin Alaa Reklam güvencesiyle hazırlanan ${productName}, kurumsal kimliğinizi en iyi şekilde yansıtır. Hızlı üretim ve uygun fiyat avantajıyla.`,
              `Özel tasarım ve kaliteli işçilikle üretilen ${productName}, dikkat çekici görünümüyle müşterilerinizin ilgisini çeker.`
            ];
            description = fallbacksTr[currentStyleIndex % fallbacksTr.length];
          } else {
            const fallbacksAr = [
              `يتميز ${productName} بجودة طباعة فائقة ودقة عالية تلبي أعلى معايير الاحترافية لدى ريكلام العلاء. خامات متينة ومظهر مميز يعكس هوية علامتك التجارية بأفضل صورة.`,
              `اختر ${productName} للحصول على لمسة إعلانية مبتكرة تجمع بين دقة الألوان ومتانة التصنيع. صُمم خصيصاً ليمنح نشاطك التجاري حضوراً لافتاً في السوق.`,
              `نوفر لك ${productName} بأحدث تقنيات الطباعة الرقمية والتجهيز الاحترافي في مرسين. حل عملي واقتصادي يعزز انطباع عملائك ويدوم طويلاً.`,
              `ارتقِ بهوية شركتك مع ${productName} المخصص بحسب طلبك. تنفيذ سريع وخامات معتمدة تضمن الجودة والمظهر الفاخر لجميع أعمالك.`
            ];
            description = fallbacksAr[currentStyleIndex % fallbacksAr.length];
          }
        }

        return res.json({ description, variationIndex: currentStyleIndex + 1 });
      }
    } catch (err: any) {
      console.error("Error in /api/generate-product-description:", err?.message || err);
      return res.json({ 
        description: `${req.body?.productName || 'المنتج'} - خامات عالية الجودة وتصميم احترافي معتمدة من مطابع ريكلام العلاء في مرسين.` 
      });
    }
  });

  // AI Product Description Translation Endpoint (Admin Only)
  app.post("/api/translate-product-description", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { text, sourceLang, targetLang } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: "text is required" });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      let translated = "";

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          const prompt = `ترجم النص التسويقي التالي الخاص بشركة طباعة وإعلان (Alaa Reklam - مرسين) من ${sourceLang === 'ar' ? 'العربية إلى التركية' : 'التركية إلى العربية'}. حافظ على الأسلوب التسويقي الجذاب والمفردات الدقيقة:

"${text.trim()}"

اكتب الترجمة مباشرة دون أي مقدمات أو ملاحظات.`;

          translated = await generateGeminiText(ai, prompt, "أنت مترجم تسويقي وإعلاني محترف لخبير طباعة وإعلان.");
        } catch (err: any) {
          console.warn("Translation failed:", err?.message || err);
        }
      }

      if (!translated) {
        translated = text.trim();
      }

      return res.json({ translatedText: translated });
    } catch (err: any) {
      console.error("Error in /api/translate-product-description:", err);
      return res.status(500).json({ error: "Translation error" });
    }
  });

  // 🎨 AI Portfolio Copywriter Endpoint (Analyzes admin note + optional project photo using Gemini)
  app.post("/api/ai/generate-portfolio-copy", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { userNote, imageBase64, imageMimeType, imageUrl, clientName, category } = req.body || {};
      const cleanNote = typeof userNote === 'string' ? sanitizeDataForAI(userNote.trim()).slice(0, 1500) : '';
      const cleanClient = typeof clientName === 'string' ? sanitizeDataForAI(clientName.trim()).slice(0, 120) : '';

      if (!cleanNote && !imageBase64 && !imageUrl) {
        return res.status(400).json({
          error: "يرجى كتابة ملاحظة قصيرة عمّا قمت بتنفيذه أو رفع صورة العمل أولاً."
        });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "مفتاح Gemini API غير مُعدّ على الخادم حالياً."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const parts: any[] = [];

      // Attach inline image from client upload if provided (strictly validated MIME + size limit)
      const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
      if (typeof imageBase64 === 'string' && imageBase64.length > 0 && imageBase64.length <= 4_500_000) {
        const stripped = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
        const mime = allowedMimes.has(String(imageMimeType || '').toLowerCase())
          ? (String(imageMimeType).toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(imageMimeType).toLowerCase())
          : 'image/jpeg';
        parts.push({
          inlineData: {
            mimeType: mime,
            data: stripped
          }
        });
      } else if (typeof imageUrl === 'string' && imageUrl.trim()) {
        // Safely fetch strictly validated Cloudinary image for vision analysis (SSRF & redirect protected)
        try {
          const parsedImgUrl = new URL(imageUrl.trim());
          if (
            parsedImgUrl.protocol === 'https:' &&
            parsedImgUrl.hostname.toLowerCase() === 'res.cloudinary.com' &&
            !parsedImgUrl.username &&
            !parsedImgUrl.password
          ) {
            const imgResp = await fetch(parsedImgUrl.toString(), {
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
            });
            if (imgResp.ok) {
              const contentType = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
              if (allowedMimes.has(contentType)) {
                const arrayBuf = await imgResp.arrayBuffer();
                if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= 3_500_000) {
                  parts.push({
                    inlineData: {
                      mimeType: contentType === 'image/jpg' ? 'image/jpeg' : contentType,
                      data: Buffer.from(arrayBuf).toString('base64')
                    }
                  });
                }
              }
            }
          }
        } catch (imgErr) {
          console.warn("Portfolio AI image fetch skipped:", imgErr);
        }
      }

      const promptText = `أنت المدير الإبداعي وكاتب المحتوى الاحترافي لمعرض أعمال شركة "علاء ريكلام" (Alaa Reklam) للطباعة الرقمية، اللوحات الإعلانية، الهوية البصرية، والتغليف في مرسين - تركيا.

المطلوب: صياغة بطاقة عرض احترافية وجذابة لعمل منجز سيُعرض داخل "معرض الأعمال" (Portfolio Gallery) بناءً على الصورة المرفقة (إن وجدت) وعلى وصف علاء المختصر لما نفّذه:
- ما كتبه علاء عن العمل: ${cleanNote || 'غير محدد (اعتمد على الصورة المرفقة)'}
${cleanClient ? `- اسم العميل / الجهة: ${cleanClient}` : ''}
${category ? `- التصنيف المبدئي المختار: ${category}` : ''}

القواعد المهمة للصياغة واللغة:
1. أسلوب معرض أعمال فخم وواقعي (Portfolio Showcase): أبرز الخامات، دقة التنفيذ، التشطيب، الإضاءة أو الطباعة، والنتيجة البصرية الراقية.
2. لا تكتب أسعاراً ولا عبارات "اطلب الآن" أو "اشترِ"؛ هذا معرض أعمال يستعرض جودة تنفيذنا.
3. نقاء اللغة العربية والتدقيق الإملائي الصارم: حتى لو كتب علاء ملاحظته باللغة التركية أو بمزيج عربي/تركي أو بأخطاء إملائية، يجب أن تكون حقول (titleAr, descAr, categoryAr, tags) بالعربية الفصيحة التجارية السليمة 100% خالية تماماً من الكلمات التركية والأخطاء الإملائية.
4. العنوان العربي (titleAr): موجز وجذاب ومهني (من 4 إلى 9 كلمات).
5. العنوان التركي (titleTr): ترجمة تركية طبيعية واحترافية 100% تناسب السوق التركي بدون أي كلمات عربية.
6. الوصف العربي (descAr): فقرة احترافية واضحة ومتماسكة (من 25 إلى 55 كلمة) تشرح تفاصيل التنفيذ والخامات بشكل مقنع للعملاء.
7. الوصف التركي (descTr): مقابل تركي احترافي وطبيعي بنفس الجودة بدون أي كلمات عربية.
8. اختر التصنيف الأنسب بدقة من القائمة فقط: signage | printing | vehicles | packaging | gifts | other
   - signage = لوحات وأرمات (Tabela & Kutu Harf)
   - printing = مطبوعات تجارية (Kurumsal Baskı)
   - vehicles = تغليف سيارات (Araç Giydirme)
   - packaging = علب وأكياس (Ambalaj & Poşet)
   - gifts = هدايا ودروع (Plaket & Promosyon)
   - other = معارض وإكسسوارات (Fuar & Stant)
9. أضف من 3 إلى 5 وسوم عربية قصيرة مناسبة (tags).`;

      parts.push({ text: promptText });

      const response = await withAITimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            systemInstruction: "You are a bilingual Arabic & Turkish portfolio copywriter for Alaa Reklam, a professional print house and signage studio in Mersin, Turkey. Always return strictly valid JSON matching the schema.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                titleAr: { type: Type.STRING, description: "Professional concise Arabic portfolio project title (4-9 words)" },
                titleTr: { type: Type.STRING, description: "Natural Turkish portfolio project title" },
                descAr: { type: Type.STRING, description: "Polished Arabic portfolio showcase description (25-55 words)" },
                descTr: { type: Type.STRING, description: "Natural Turkish portfolio showcase description (25-55 words)" },
                category: { type: Type.STRING, description: "One of: signage, printing, vehicles, packaging, gifts, other" },
                categoryAr: { type: Type.STRING, description: "Arabic category label" },
                categoryTr: { type: Type.STRING, description: "Turkish category label" },
                tags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "3 to 5 concise Arabic tags"
                }
              },
              required: ["titleAr", "titleTr", "descAr", "descTr", "category", "categoryAr", "categoryTr", "tags"]
            }
          }
        }),
        30000
      );

      const rawText = (response?.text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: "لم يُرجع الذكاء الاصطناعي نصاً، يرجى المحاولة مرة أخرى." });
      }

      recordAIUsage('gemini-4-hydrogen', cleanNote || 'portfolio-vision', rawText);

      const parsed = JSON.parse(rawText);
      const validCategories = ['signage', 'printing', 'vehicles', 'packaging', 'gifts', 'other'];
      const normalizedCategory = validCategories.includes(parsed.category) ? parsed.category : 'signage';

      return res.json({
        titleAr: String(parsed.titleAr || '').trim(),
        titleTr: String(parsed.titleTr || '').trim(),
        descAr: String(parsed.descAr || '').trim(),
        descTr: String(parsed.descTr || '').trim(),
        category: normalizedCategory,
        categoryAr: String(parsed.categoryAr || '').trim(),
        categoryTr: String(parsed.categoryTr || '').trim(),
        tags: Array.isArray(parsed.tags) ? parsed.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 6) : []
      });
    } catch (err: any) {
      console.error("Error in /api/ai/generate-portfolio-copy:", err?.message || err);
      const status = err?.status === 429 ? 429 : 500;
      return res.status(status).json({
        error: err?.status === 429
          ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي، يرجى المحاولة بعد قليل."
          : "تعذر توليد الوصف بالذكاء الاصطناعي حالياً."
      });
    }
  });

  // 🌐✨ AI Translator & Proofreader for Products / Excel Rows (Arabic ⇄ Turkish)
  // Guarantees 100% clean, proofread Arabic for the Arabic storefront even if input is Turkish/mixed,
  // clean commercial Turkish for Turkish/other language storefronts, and preserves print-house material specs.
  app.post("/api/ai/localize-and-proofread-products", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        return res.status(400).json({ error: "لا توجد صفوف أو منتجات للمعالجة والترجمة." });
      }
      if (rawItems.length > 15) {
        return res.status(400).json({ error: "الحد الأقصى للدفعة الواحدة هو 15 منتجاً. يرجى تقسيم الدفعات." });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح Gemini API غير مُعدّ على الخادم حالياً." });
      }

      const sanitizedItems = rawItems.map((it: any, idx: number) => {
        const cleanField = (val: any, maxLen: number) =>
          typeof val === 'string' ? sanitizeDataForAI(val.trim()).slice(0, maxLen) : '';
        const item: Record<string, string> = { key: String(it?.key ?? idx) };
        const fields: Array<[string, any, number]> = [
          ['nameAr', it?.nameAr, 300],
          ['nameTr', it?.nameTr, 300],
          ['nameEn', it?.nameEn, 300],
          ['subCatName', it?.subCatName, 150],
          ['descAr', it?.descAr, 1200],
          ['descTr', it?.descTr, 1200],
          ['descEn', it?.descEn, 1200],
          ['expandedDescAr', it?.expandedDescAr, 2000],
          ['expandedDescTr', it?.expandedDescTr, 2000],
          ['expandedDescEn', it?.expandedDescEn, 2000],
          ['material', it?.material, 250],
          ['specifications', it?.specifications, 1200],
          ['fileInstructions', it?.fileInstructions, 1200],
          ['shippingInfo', it?.shippingInfo, 1000],
          ['prepTime', it?.prepTime, 150],
          ['unitNote', it?.unitNote, 150],
          ['seoTitle', it?.seoTitle, 200],
          ['seoMetaDesc', it?.seoMetaDesc, 350],
        ];
        for (const [k, rawVal, maxLen] of fields) {
          const cleaned = cleanField(rawVal, maxLen);
          if (cleaned) item[k] = cleaned;
        }
        return item;
      });

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const prompt = `أنت المترجم والمصحح الرسمي ثلاثي اللغات (العربية + التركية + الإنجليزية) لكتالوج منتجات "علاء ريكلام" (Alaa Reklam) للطباعة والدعاية والإعلان في مرسين - تركيا.

لكل عنصر في المصفوفة (حقول الإدخال الفارغة محذوفة للاختصار):
1. العربية (نقاء عربي وتدقيق إملائي 100%):
   - الحقول (nameAr, subCatName, descAr, expandedDescAr, specifications, fileInstructions, shippingInfo, prepTime, unitNote, seoTitle, seoMetaDesc): عربية تجارية فصيحة مصححة إملائياً (دون كلمات تركية).
2. التركية (nameTr, descTr, expandedDescTr):
   - تركية تجارية طبيعية 100% بمصطلحات المطابع القياسية (Kartvizit, Broşür, Kuşe, Selefon, Vinil Branda, Kutu Harf) وخالية تماماً من أي حرف عربي.
   - إذا توفر descAr أو expandedDescAr ولم يتوفر descTr أو expandedDescTr فأنتِجهما بالتركية الاحترافية الكاملة.
3. الإنجليزية (nameEn, descEn, expandedDescEn):
   - إنجليزية تجارية احترافية لمجال المطابع والإعلانات (Business Cards, Flyer, 3D Channel Letters, Vinyl Banner, Feather Flag, Kraft Bags).
   - إذا توفر nameAr/nameTr فأرجع nameEn. وإذا توفر descAr/descTr فأرجع descEn. وإذا توفر expandedDescAr/expandedDescTr فأرجع expandedDescEn.
4. قاعدة صارمة للمقاسات والوحدات:
   - لا تعكس ولا تغيّر أرقام المقاسات الأصلية أبداً (مثلاً 75x200 أو 100x400 أو 5-10 mm تبقى كما هي بالضبط).
   - وحدة القياس دائماً بعد الرقم بترتيب أجنبي قياسي في جميع اللغات بما فيها العربية (مثل: 4 mm أو 8.5x5.4 cm أو 10 mm أو 5-10 mm أو 350gr) وليس العكس ولا تكتب "مم" أو "سم".
5. ممنوع نهائياً إضافة كلمات حشو مثل "Serisi" في التركية أو "Series" في الإنجليزية أو "سلسلة" في العربية لأسماء المنتجات أو أوصافها.
6. المادة (material): حافظ على مصطلح الخامة المطبعي كما ورد بدقة.
7. حافظ على key كما هو تماماً وأعد جميع العناصر بنفس العدد والترتيب.

البيانات:
${JSON.stringify(sanitizedItems)}`;

      const response = await withAITimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: "You are a fast, strict trilingual Arabic, Turkish, and English print-industry translator and proofreader for Alaa Reklam matching authentic Turkish printing market style. Arabic fields must contain 100% proofread commercial Arabic (zero Turkish words). Turkish fields must contain 100% natural commercial Turkish (zero Arabic script). English fields (nameEn, descEn, expandedDescEn) must contain natural commercial printing & signage English whenever source Arabic/Turkish names or descriptions exist. NEVER append filler words like 'Serisi', 'Series', or 'سلسلة' to product names or descriptions. Strictly preserve original catalog numeric dimensions (e.g., 75x200, 100x400) without flipping width/height, and always keep units AFTER numbers in standard foreign style across ALL languages (e.g., 4 mm, 8.5x5.4 cm, 350gr). Return strictly valid JSON matching the schema.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      nameAr: { type: Type.STRING },
                      nameTr: { type: Type.STRING },
                      nameEn: { type: Type.STRING },
                      subCatName: { type: Type.STRING },
                      descAr: { type: Type.STRING },
                      descTr: { type: Type.STRING },
                      descEn: { type: Type.STRING },
                      expandedDescAr: { type: Type.STRING },
                      expandedDescTr: { type: Type.STRING },
                      expandedDescEn: { type: Type.STRING },
                      material: { type: Type.STRING },
                      specifications: { type: Type.STRING },
                      fileInstructions: { type: Type.STRING },
                      shippingInfo: { type: Type.STRING },
                      prepTime: { type: Type.STRING },
                      unitNote: { type: Type.STRING },
                      seoTitle: { type: Type.STRING },
                      seoMetaDesc: { type: Type.STRING }
                    },
                    required: ["key", "nameAr", "nameTr", "nameEn"]
                  }
                }
              },
              required: ["items"]
            }
          }
        }),
        90000
      );

      const rawText = (response?.text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: "لم يُرجع الذكاء الاصطناعي نتيجة، يرجى المحاولة مرة أخرى." });
      }

      recordAIUsage('gemini-4-hydrogen', `localize-batch:${sanitizedItems.length}`, rawText);
      const parsed = JSON.parse(rawText);
      const rawOutItems = Array.isArray(parsed?.items) ? parsed.items : [];
      const stripForbiddenWords = (v: unknown, langKind: 'tr' | 'en' | 'ar'): string | undefined => {
        if (typeof v !== 'string') return undefined;
        let out = v;
        if (langKind === 'tr') out = out.replace(/\(\s*serisi\s*\)/gi, '').replace(/\bserisi\b/gi, '');
        if (langKind === 'en') out = out.replace(/\(\s*series\s*\)/gi, '').replace(/\bseries\b/gi, '');
        if (langKind === 'ar') out = out.replace(/سلسلة\s+/g, '').replace(/\s+سلسلة/g, '');
        return out.replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
      };
      const outItems = rawOutItems.map((it: any) => ({
        ...it,
        ...(it?.nameTr !== undefined ? { nameTr: stripForbiddenWords(it.nameTr, 'tr') } : {}),
        ...(it?.descTr !== undefined ? { descTr: stripForbiddenWords(it.descTr, 'tr') } : {}),
        ...(it?.expandedDescTr !== undefined ? { expandedDescTr: stripForbiddenWords(it.expandedDescTr, 'tr') } : {}),
        ...(it?.nameEn !== undefined ? { nameEn: stripForbiddenWords(it.nameEn, 'en') } : {}),
        ...(it?.descEn !== undefined ? { descEn: stripForbiddenWords(it.descEn, 'en') } : {}),
        ...(it?.expandedDescEn !== undefined ? { expandedDescEn: stripForbiddenWords(it.expandedDescEn, 'en') } : {}),
        ...(it?.nameAr !== undefined ? { nameAr: stripForbiddenWords(it.nameAr, 'ar') } : {}),
        ...(it?.descAr !== undefined ? { descAr: stripForbiddenWords(it.descAr, 'ar') } : {}),
        ...(it?.expandedDescAr !== undefined ? { expandedDescAr: stripForbiddenWords(it.expandedDescAr, 'ar') } : {}),
      }));

      return res.json({ success: true, items: outItems });
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      console.error("Error in /api/ai/localize-and-proofread-products:", msg);
      const isTimeout = msg.includes('استغرقت وقتاً أطول') || err?.name === 'AbortError';
      if (isTimeout) {
        return res.status(504).json({
          code: 'AI_TIMEOUT',
          error: "استجابة الذكاء الاصطناعي استغرقت وقتاً أطول من المسموح به، جاري إعادة المحاولة بدفعة أصغر."
        });
      }
      const status = err?.status === 429 ? 429 : 500;
      return res.status(status).json({
        error: err?.status === 429
          ? "تم تجاوز حد الطلبات المؤقت للذكاء الاصطناعي، يرجى الانتظار قليلاً والمحاولة مجدداً."
          : "تعذر إتمام الترجمة والتدقيق الإملائي حالياً."
      });
    }
  });

  // 🌟 AI Auto-Pilot: Full Store-Ready Product Generation via Gemini (Admin Only)
  app.post("/api/ai/full-product-generate", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { productName, sku, category, material, currentEbat, currentPrice } = req.body;
      if (!productName && !sku) {
        return res.status(400).json({ error: "اسم المنتج أو كود الـ SKU مطلوب للبدء بالتوليد الشامل." });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      const prompt = `أنت خبير تصنيع وطباعة وإعلانات وتسويق رقمي في شركة Alaa Reklam (ريكلام العلاء - مرسين - تركيا).
المطلوب هو تجهيز منتج طباعي/إعلاني بالكامل ليصبح "Store-Ready" (جاهزاً للعرض والبيع في المتجر الإلكتروني) بناءً على المعطيات التالية:
- اسم المنتج أو الصنف المتوفر: ${productName || 'غير محدد'}
- كود المنتج (SKU): ${sku || 'غير محدد'}
- التصنيف/القسم: ${category || 'مطبوعات وإعلانات تجارية'}
- الخامة الحالية (إن وجدت): ${material || 'حسب المواصفات المعيارية للطباعة'}
- المقاس (إن وجد): ${currentEbat || 'مقاس قياسي للمطبوعة'}

المطلوب إرجاع كائن JSON حصراً (JSON ONLY without any markdown or code blocks) بالحقول التالية بدقة متناهية وفق المعايير المعتمدة في مطابع إسطنبول ومرسين (ملاحظة صارمة: حتى لو كان اسم المنتج المُدخل بالتركية أو بأخطاء إملائية، يجب أن تكون كل الحقول العربية بالعربية الفصيحة التجارية السليمة 100% خالية من الكلمات التركية، وكل الحقول التركية بالتركية التجارية السليمة 100% خالية من العربية، مع الحفاظ على خامة المطبعة الدقيقة في material):
{
  "nameAr": "الاسم التجاري العربي الدقيق والمصحح إملائياً للمنتج (عربي 100%)",
  "nameTr": "الاسم التجاري التركي الاحترافي الدقيق للمنتج (تركي 100% مثال: Lüks Kartvizit 350gr Mat Kuşe)",
  "descriptionAr": "وصف تسويقي راقٍ ومقنع بالعربية السليمة (60-90 كلمة) يتضمن ميزات المنتج، فخامته، وأهميته للهوية البصرية التجارية",
  "descriptionTr": "Açıklama Türkçe (60-90 kelime) Alaa Reklam kalitesini vurgulayan kurumsal ve etkili reklam metni",
  "seoTitle": "عنوان SEO عربي قوي وجذاب لمحركات البحث مع اسم علاء ريكلام ومرسين (أقل من 65 حرف)",
  "seoKeywords": "8 كلمات مفتاحية دقيقة مفصولة بفواصل للترويج والـ SEO",
  "material": "نوع الخامة والمادة بالتفصيل حسب معايير المطابع (مثل: 350gr Mat Kuşe + Selefon أو ورق كوشيه 350 غرام + سلوفان مطفي)",
  "specifications": "المواصفات الفنية التفصيلية بالعربية السليمة (سماكة الورق، نوع الحبر UV/Eco-Solvent، دقة الطباعة 1440 DPI، نوع التشطيب)",
  "fileInstructions": "تعليمات وتجهيز الملفات للطباعة بالعربية (مقاس الملف مع هوامش القص Bleed 3mm، نظام الألوان CMYK، دقة الصور 300 DPI، تحويل الخطوط إلى Outlines، صيغ PDF/AI/TIFF)",
  "shippingInfo": "معلومات الإنتاج والشحن بالعربية (مدة التجهيز المعيارية، التغليف المحمي، الشحن السريع لكافة الولايات التركية)",
  "prepTime": "مدة الإنتاج المعيارية بالعربية (مثال: 2-3 أيام عمل)",
  "suggestedUnitNote": "ملاحظة وحدة القياس بالعربية (مثال: علبة 1000 كرت، أو متر مربع m²، أو قطعة)"
}`;

      let aiResult: any = null;

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          const rawResponse = await generateGeminiText(
            ai, 
            prompt, 
            "You are a master print & advertising production expert. Return valid JSON only with NO markdown fences."
          );

          const cleaned = rawResponse.replace(/```json/gi, '').replace(/```/g, '').trim();
          aiResult = JSON.parse(cleaned);
        } catch (geminiErr: any) {
          console.warn("⚠️ Full AI Generation warning:", geminiErr?.message || geminiErr);
        }
      }

      // If AI failed or offline, synthesize a high-fidelity industry-standard product model
      if (!aiResult || !aiResult.nameAr) {
        const baseName = productName || sku || 'منتج إعلاني';
        aiResult = {
          nameAr: productName || `طباعة ${sku} الفاخرة`,
          nameTr: `${productName || sku} - Profesyonel Baskı`,
          descriptionAr: `يقدم لكم ${baseName} من ريكلام العلاء أفضل جودة طباعة بألوان حية ومطابقة تامة للمواصفات القياسية. تم تصنيعه باستخدام خامات معتمدة عالية المتانة تضمن لعلامتكم التجارية ظهوراً متميزاً وأنيقاً يدوم طويلاً. حل مثالي للمحلات، الشركات، والفعاليات التجارية في مرسين وكافة أنحاء تركيا.`,
          descriptionTr: `${baseName}, Alaa Reklam güvencesiyle en kaliteli malzemeler ve canlı renk teknolojisiyle üretilmektedir. İşletmenizin kurumsal imajını güçlendiren profesyonel ve dayanıklı çözüm.`,
          seoTitle: `${baseName} في مرسين | طباعة وإعلان احترافي - Alaa Reklam`,
          seoKeywords: `${baseName}, طباعة في مرسين, مطابع مرسين, ريكلام العلاء, baskı mersin, reklam ürünleri`,
          material: material || "ورق كوشيه فاخر 350 غرام مع طبقة سلوفان حماية",
          specifications: "• نوع الطباعة: طباعة أوفست / رقمية فائقة الدقة 1440 DPI\n• الخامة: معتمدة ومقاومة للعوامل الجوية مع سلوفان حماية\n• الألوان: ألوان CMYK حقيقية ومطابقة 100% للتصميم\n• التشطيب: قص ليزري أو شق آلي بحواف ناعمة ودقيقة",
          fileInstructions: "• نظام الألوان: CMYK حصراً لتجنب اختلاف درجات الألوان.\n• هوامش الأمان: ترك مسافة أمان 3 مم من كل طرف عن خط القص.\n• دقة الصور: لا تقل عن 300 DPI لضمان عدم حدوث بكسلة أو تشويش.\n• الخطوط: تحويل جميع الخطوط (Fonts) إلى منحنيات Outlines / Curves.\n• الصيغ المقبولة: PDF جاهز للطباعة، AI، أو TIFF عالي الجودة.",
          shippingInfo: "• مدة التجهيز: 2-3 أيام عمل من تاريخ اعتماد البروفة النهائية.\n• التغليف: تغليف كرتوني مقوى ومحكم مقاوم للرطوبة والصدمات.\n• الشحن: شحن سريع ومضمون لكافة الولايات التركية مع كود تتبع فوري.",
          prepTime: "2-3 أيام عمل",
          suggestedUnitNote: "قطعة واحدة"
        };
      }

      return res.json({ success: true, data: aiResult });
    } catch (err: any) {
      console.error("Error in /api/ai/full-product-generate:", err);
      return res.status(500).json({ error: "حدث خطأ أثناء التوليد الشامل" });
    }
  });

  // 🪄 AI Field Generator / Enhancer (Magic Wand tool) for any product field
  app.post("/api/ai/enhance-product-field", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { field, currentText, productName, category, material, ebat } = req.body;
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      const pName = productName || 'منتج إعلاني مطبوع';
      const cat = category || 'مطبوعات وإعلانات تجارية';
      const mat = material || '';
      const dim = ebat || '';
      const hasCurrent = Boolean(currentText && String(currentText).trim().length > 0);

      let fieldPrompt = "";
      if (field === 'specifications') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وإعادة صياغة المواصفات الفنية التالية لمنتج الطباعة (${pName}) الفئة (${cat}) الخامة (${mat}):
النص الحالي:
"${currentText}"
أعد صياغته بنقاط واضحة ومرتبة (•)، احترافية، دقيقة تقنياً (مثل نوع الحبر، سماكة الخامة، دقة الطباعة DPI، نوع القص والتشطيب) دون مقدمات أو حشو.`
          : `اكتب المواصفات الفنية القياسية المعيارية لمنتج طباعة (${pName}) التابع لفئة (${cat}) المقاس (${dim}) الخامة (${mat}).
اكتبها كنقاط واضحة ومنظمة تبدأ بـ (•) تغطي: نوع وماكينة الطباعة والدقة (1440 DPI)، مواصفات الخامة وسماكتها، حماية وسلوفان السطح، والتشطيب النهائي. اكتب النقاط مباشرة فقط.`;
      } else if (field === 'fileInstructions') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وإعادة تنسيق تعليمات تجهيز ملفات الطباعة التالية لمنتج (${pName}):
النص الحالي:
"${currentText}"
نظمها في نقاط واضحة (•) تبدأ بنظام الألوان CMYK، هوامش الأمان والقص Bleed، دقة الصور DPI، وتحويل الخطوط Curves/Outlines، والصيغ المقبولة. اكتب النقاط مباشرة.`
          : `اكتب تعليمات وإرشادات تجهيز ملفات الطباعة الاحترافية لمنتج (${pName}) التابع لفئة (${cat}).
نظمها في نقاط محددة (•) تشمل:
• نظام الألوان (CMYK حصراً لتجنب اختلاف الألوان)
• هوامش الأمان والقص (Bleed)
• دقة الصور (300 DPI على الأقل)
• تحويل الخطوط إلى Outlines / Curves
• الصيغ المقبولة (AI, CDR, PDF, SVG)
اكتب النقاط مباشرة بدون أي مقدمة.`;
      } else if (field === 'shippingInfo') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وصياغة معلومات الإنتاج والشحن التالية لمنتج (${pName}):
النص الحالي:
"${currentText}"
اجعلها واضحة ومقنعة للعميل بنقاط (•) تغطي مدة التجهيز، أمان التغليف، والشحن السريع في تركيا مع التتبع.`
          : `اكتب معلومات الإنتاج والشحن القياسية لمنتج (${pName}) المطبوع لدى شركة ريكلام العلاء في مرسين.
نظمها في نقاط (•) تغطي:
• مدة التجهيز والطباعة النموذجية (مثل 1-3 أيام عمل)
• طريقة التغليف المحمي المقاوم للرطوبة والصدمات
• الشحن لكافة الولايات التركية مع كود تتبع مباشر
اكتب النقاط مباشرة.`;
      } else if (field === 'material') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين وتدقيق اسم الخامة والمادة التالية لمنتج (${pName}): "${currentText}". اكتب فقط اسم الخامة الدقيق والمواصفات الفنية لها بعبارة قصيرة واحدة (مثل: ورق كوشيه ألماني 350غ وجهين مطفي).`
          : `اقترح أفضل خامة ومادة صناعية معتمدة في المطابع لمنتج (${pName}) التابع لفئة (${cat}). اكتب فقط عبارة واحدة تحدد اسم الخامة وسماكتها وتشطيبها القياسي.`;
      } else if (field === 'nameAr') {
        fieldPrompt = hasCurrent
          ? `قم بتحسين العنوان التجاري للمنتج التالي ليكون جذاباً، واضحاً، ومثالياً للمتجر الإلكتروني: "${currentText}". اكتب فقط الاسم التجاري الجديد المحسن في سطر واحد.`
          : `اقترح اسماً تجارياً وتسويقياً جذاباً واحترافياً باللغة العربية لمنتج طباعة (${pName}) في فئة (${cat}). اكتب الاسم المحسن فقط في سطر واحد.`;
      } else if (field === 'descAr') {
        fieldPrompt = hasCurrent
          ? `أعد صياغة وتحسين الوصف التسويقي التالي لمنتج (${pName}) لشركة ريكلام العلاء في مرسين ليكون أكثر فخامة وإقناعاً واحترافية:
"${currentText}"
اكتب الوصف المحسن مباشرة في فقرة واحدة متناسقة بدون مقدمات.`
          : `اكتب وصفاً تسويقياً راقياً ومقنعاً للمنتج (${pName}) التابع لفئة (${cat}) في حدود 50-70 كلمة لشركة ريكلام العلاء في مرسين. اكتب الوصف مباشرة.`;
      } else if (field === 'seoTitle') {
        fieldPrompt = hasCurrent
          ? `صغ عنوان SEO احترافي ومحسن لمحركات البحث بناءً على العنوان الحالي: "${currentText}". اكتب فقط عنوان SEO المستهدف في سطر واحد دون أقواس.`
          : `اكتب عنوان SEO احترافي لمنتج (${pName}) فئة (${cat}) لشركة ريكلام العلاء في مرسين وتركيا. اكتب عنواناً جذاباً ومستهدفاً لمحل تحسين محركات البحث في حدود 50-60 حرفاً فقط.`;
      } else if (field === 'keywords') {
        fieldPrompt = hasCurrent
          ? `حسن ونقّ قائمة الكلمات المفتاحية التالية لمنتج (${pName}): "${currentText}". اكتب الكلمات المفتاحية مفصولة بفواصل مباشرة.`
          : `اكتب قائمة كلمات مفتاحية SEO عالية البحث ومستهدفة باللغتين العربية والتركية لمنتج (${pName}) فئة (${cat}) مفصولة بفواصل. اكتب الكلمات فقط.`;
      } else if (field === 'seoMetaDesc') {
        fieldPrompt = hasCurrent
          ? `أعد صياغة وصف الميتا محركات البحث التالي ليكون أكثر جذباً لنقر الزوار: "${currentText}". اكتب وصف الميتا في حدود 140-160 حرفاً.`
          : `اكتب وصف ميتا Meta Description جذاب ومقنع جداً لمحرك البحث Google لمنتج (${pName}) فئة (${cat}) لشركة ريكلام العلاء في حدود 150 حرفاً.`;
      } else if (field === 'expandedDescAr') {
        fieldPrompt = hasCurrent
          ? `قم بتوسيع وتحسين الوصف الشامل التالي لمنتج (${pName}):
"${currentText}"
اجعله غنياً بالمعلومات الفنية، مجالات الاستخدام، والمميزات التنافسية لشركة ريكلام العلاء بنقاط وفقرات احترافية.`
          : `اكتب وصفاً موسّعاً وشاملاً جداً ومفصلاً لمنتج (${pName}) فئة (${cat}) خامة (${mat}) لشركة ريكلام العلاء. يشمل: نظرة عامة، مميزات التصنيع والطباعة، مجالات الاستخدام، الضمان والجودة. اكتب محتوى تسويقياً راقياً.`;
      } else if (field === 'expandedDescTr') {
        fieldPrompt = hasCurrent
          ? `Bu ürün için Türkçe detaylı açıklamayı geliştirin ve profesyonelleştirin: "${currentText}".`
          : `Alaa Reklam firması için (${pName}) ürününe özel detaylı, kapsamlı ve profesyonel bir Türkçe ürün açıklaması yazın. Özellikler, kullanım alanları ve kalite garantisini içersin.`;
      } else if (field === 'prepTime') {
        fieldPrompt = `اكتب مدة الإنتاج والتجهيز المتوقعة والدقيقة لمنتج الطباعة والإعلان (${pName}) فئة (${cat}). اكتب عبارة قصيرة ومحددة فقط (مثل: 2-3 أيام عمل من تاريخ اعتماد البروفة).`;
      } else if (field === 'weightKg') {
        fieldPrompt = `قدر الوزن التقريبي والشحن لمنتج (${pName}) فئة (${cat}). اكتب فقط الرقم مع الوحدة (مثال: 0.5 كجم أو 1.2 كجم / 1000 قطعة).`;
      } else if (field === 'supplier') {
        fieldPrompt = `اكتب اقتراح اسم المطبعة الشريكة أو الورشة المعتمدة لإنتاج وتصنيع (${pName}) (مثال: مطبعة تورامان أوفست إسطنبول / ورشة أرمات مرسين).`;
      } else if (field === 'internalNotes') {
        fieldPrompt = `اكتب ملاحظات إدارية وورشية سرية موجزة ومفيدة لفريق الإنتاج والربحية لمنتج (${pName}). اكتب الملاحظات مباشرة.`;
      } else if (field === 'printType') {
        fieldPrompt = `حدد تقنية ونوع الطباعة والتصنيع الفنية المستخدمة لمنتج (${pName}) فئة (${cat}) خامة (${mat}) (مثل: طباعة أوفست 4 ألوان CMYK + سلوفان حراري مطفي / طباعة رقمية ليزرية / UV برجست). اكتب التقنية مباشرة في سطر واحد.`;
      } else if (field === 'devNotes') {
        fieldPrompt = `اكتب ملاحظات برمجة وتطوير نظام Dev Notes لمنتج (${pName}) (مثل تعليمات الربط، صياغة المعايير، أو فحص الملفات عبر API).`;
      } else if (field === 'fullProductPage') {
        fieldPrompt = `أنت خبير كبار المصممين والإنتاج الإعلاني في مطابع علاء ريكلام Alâ Reklam. المطلوب إنشاء كائن JSON كامل لصفحة المنتج (${pName}) فئة (${cat}) مقاس (${dim}) خامة (${mat}).
أرجع كائن JSON فقط بالصيغة التالية دون أي أقواس ماركداون:
{
  "descAr": "وصف تسويقي جذاب وموجز باللغة العربية",
  "expandedDescAr": "وصف شامل وتفصيلي موسّع جداً باللغة العربية يشمل الفخامة والأداء والدقة",
  "expandedDescTr": "Alaa Reklam kalitesiyle hazırlanmış detaylı Türkçe ürün açıklaması ve teknik özellikleri",
  "specifications": "• دقة الطباعة: 1440 DPI ألوان CMYK حية\\n• الخامة: خامة عالية الجودة مطابقة للمواصفات\\n• التشطيب: قص آلي دقيق مع طبقة سلوفان لحماية المنتج\\n• المقاومة: مقاوم للرطوبة والاستخدام المستمر",
  "fileInstructions": "• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\\n• هوامش الأمان: ترك 3 mm من الأطراف عن خط القص\\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\\n• الخطوط: تحويل جميع الخطوط إلى Curves / Outlines\\n• الصيغ المقبولة: AI, CDR, PDF, SVG",
  "careInstructions": "ينصح بالتنظيف بقطعة قماش ناعمة وجافة، والحفظ بعيداً عن السوائل الكيميائية المباشرة",
  "safetyInfo": "منتجاتنا خالية من المواد الضارة ومطابقة لمعايير السلامة والجودة الأوروبية CE و RoHS",
  "warrantyPolicy": "تتوفر خدمة الإرجاع واستبدال المنتج في حال وجود خطأ طباعي أو تصنيعي خلال 15 يوماً",
  "salesInfo": "تتوفر كميات تجارية جاهزة للتسليم مع عروض مميزة للكميات الكبيرة"
}`;
      } else if (field === 'allTechnicalSpecs') {
        fieldPrompt = `أنت خبير طباعة وتصنيع في ريكلام العلاء. المطلوب إنشاء محتوى متكامل للأقسام الفنية الثلاثة لمنتج (${pName}) فئة (${cat}) مقاس (${dim}) خامة (${mat}).
أرجع كائن JSON فقط بالصيغة التالية دون أي كود ماركداون:
{
  "specifications": "المواصفات الفنية كاملة بنقاط •",
  "fileInstructions": "تعليمات تجهيز الملفات بنقاط •",
  "shippingInfo": "معلومات الإنتاج والشحن بنقاط •"
}`;
      } else {
        fieldPrompt = `قم بتحسين وإعادة صياغة النص التالي لمنتج (${pName}):
"${currentText}"
اكتب النص المحسن مباشرة بدون تعليقات.`;
      }

      let generatedText = "";
      let fullSpecsResult: any = null;

      if (apiKey) {
        try {
          const ai = new GoogleGenAI({ 
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          if (field === 'allTechnicalSpecs' || field === 'fullProductPage') {
            const rawJson = await generateGeminiText(ai, fieldPrompt, "You are a master print production expert. Return valid JSON only with NO markdown fences.");
            const cleaned = rawJson.replace(/```json/gi, '').replace(/```/g, '').trim();
            fullSpecsResult = JSON.parse(cleaned);
          } else {
            generatedText = await generateGeminiText(ai, fieldPrompt, "أنت خبير دعاية وطباعة وإنتاج إعلاني في ريكلام العلاء. اكتب المطلوب بشكل مباشر ونقي بدون أي إطالة أو تعليقات خارجية.");
          }
        } catch (apiErr: any) {
          console.warn("⚠️ [AI Enhance Field] API warning:", apiErr?.message || apiErr);
        }
      }

      // Safe fallbacks if offline or key unavailable
      if (field === 'fullProductPage') {
        if (!fullSpecsResult || !fullSpecsResult.expandedDescAr) {
          fullSpecsResult = {
            descAr: `منتج ${pName} راقي ومطبوع بأعلى تقنيات الأوفست والرقمي لدى ريكلام العلاء.`,
            expandedDescAr: `يتميز منتج ${pName} بتصميم عصري وخامات متينة تم تصنيعها بعناية فائقة في ورشات ومطابع ريكلام العلاء. نضمن لك ألواناً حية CMYK تشبعاً عالي ودقة طباعة تصل إلى 1440 DPI مع تشطيب احترافي يحمي المنتج ويكفله لفترة طويلة.`,
            expandedDescTr: `${pName} ürünü Alaa Reklam güvencesiyle en yüksek baskı kalitesi ve dayanıklı malzeme kullanılarak üretilmiştir. Canlı renkler ve profesyonel işçilik ile iş yerinize değer katar.`,
            specifications: `• تقنية الطباعة: طباعة رقمية / أوفست بأعلى دقة 1440 DPI\n• خامة المنتج: ${mat || 'خامة معتمدة ومطابقة للمواصفات القياسية'}\n• الألوان: نظام CMYK عالي التشبع لمطابقة دقيقة بنسبة 100%\n• التشطيب: قص دقيق وتشطيب متين مقاوم للاستخدام اليومي`,
            fileInstructions: `• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\n• هوامش الأمان: ترك 3 mm من الأطراف عن خط القص\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\n• النصوص: تحويل كافة الخطوط إلى منحنيات Outlines / Curves\n• الصيغ المعتمدة: AI, CDR, PDF, SVG`,
            careInstructions: `ينصح بتنظيف المنتج بقطعة قماش ناعمة وتجنب الكيماويات المباشرة`,
            safetyInfo: `خامات معتمدة آمنة ومطابقة لمعايير السلامة والجودة CE و RoHS`,
            warrantyPolicy: `ضمان الجودة وحق الاستبدال والإرجاع في حال وجود أي ملاحظة خلال 15 يوماً`,
            salesInfo: `تتوفر أسعار وحملات ترويجية خاصة للطلبات التجارية والكميات الكبيرة`
          };
        }
        return res.json({ success: true, data: fullSpecsResult });
      }

      if (field === 'allTechnicalSpecs') {
        if (!fullSpecsResult || !fullSpecsResult.specifications) {
          fullSpecsResult = {
            specifications: `• تقنية الطباعة: طباعة رقمية / أوفست بأعلى دقة 1440 DPI\n• خامة المنتج: ${mat || 'خامة معتمدة ومطابقة للمواصفات القياسية'}\n• الألوان: نظام CMYK عالي التشبع لمطابقة دقيقة بنسبة 100%\n• التشطيب: قص دقيق وتشطيب متين مقاوم للاستخدام اليومي`,
            fileInstructions: `• نظام الألوان: CMYK حصراً لتفادي تفاوت الألوان الطباعية\n• هوامش الأمان: ترك 3 mm من الأطراف عن خط القص\n• دقة التصميم: 300 DPI بكسل لكل بوصة كحد أدنى\n• النصوص: تحويل كافة الخطوط إلى منحنيات Outlines / Curves\n• الصيغ المعتمدة: AI, CDR, PDF, SVG`,
            shippingInfo: `• مدة التجهيز: 1-3 أيام عمل بعد اعتماد البروفة\n• التغليف: تغليف كرتوني مقوى ومحمي بعناية ضد الصدمات\n• الشحن: شحن سريع وآمن لكافة الولايات التركية مع كود تتبع فوري`
          };
        }
        return res.json({ success: true, data: fullSpecsResult });
      }

      if (!generatedText) {
        if (field === 'specifications') {
          generatedText = `• دقة الطباعة: 1440 DPI ألوان CMYK حية\n• الخامة: ${mat || 'ورق كوشيه فاخر أو فينيل متين معالج'}\n• التشطيب: قص آلي دقيق مع طبقة حماية سلوفان\n• مقاومة العوامل الجوية وثبات طويل للألوان`;
        } else if (field === 'fileInstructions') {
          generatedText = `• نظام الألوان: CMYK حصراً\n• هوامش الأمان: 3 mm من كل طرف عن خط القص\n• دقة الصور: لا تقل عن 300 DPI\n• الخطوط: تحويل جميع الخطوط إلى Curves / Outlines\n• الصيغ المقبولة: AI, CDR, PDF, SVG`;
        } else if (field === 'shippingInfo') {
          generatedText = `• مدة التجهيز: 1-3 أيام عمل للطباعة والتجهيز\n• التغليف: تغليف كرتوني متين ومقاوم للرطوبة والصدمات\n• الشحن: شحن سريع لكافة الولايات التركية مع كود تتبع`;
        } else if (field === 'material') {
          generatedText = mat || 'ورق كوشيه فاخر 350 غرام مع سلوفان مطفي وجهين';
        } else {
          generatedText = currentText || pName;
        }
      }

      return res.json({ success: true, text: generatedText.trim() });
    } catch (err: any) {
      console.error("Error in /api/ai/enhance-product-field:", err);
      return res.status(500).json({ error: "Failed to enhance field" });
    }
  });

  // 🎨☁️ AI Dual-Photo Catalog Studio Engine (Slide 1 Commercial Specimen + Slide 2 ALAA REKLAM House Sample with Official Logo -> Cloudinary CDN)
  const CATALOG_HISTORY_FILE = path.join(process.cwd(), "utils", "catalogGenerationHistory.json");

  function loadCatalogHistoryFromDisk(): any[] {
    try {
      if (fs.existsSync(CATALOG_HISTORY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(CATALOG_HISTORY_FILE, "utf-8"));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  function saveCatalogHistoryToDisk(entries: any[]): void {
    try {
      fs.writeFileSync(CATALOG_HISTORY_FILE, JSON.stringify(entries.slice(0, 200), null, 2));
    } catch {}
  }

  let catalogHistoryLastSyncAt = 0;

  app.get("/api/ai/catalog-generation-history", requireRoles(['super_admin', 'content_manager', 'sales', 'designer']), async (_req, res) => {
    try {
      let entries = loadCatalogHistoryFromDisk();
      const shouldSyncFromFirestore =
        Date.now() - catalogHistoryLastSyncAt > 10 * 60 * 1000 &&
        Date.now() >= ctx.getFirestoreQuotaCooldownUntil();
      if (shouldSyncFromFirestore) {
        catalogHistoryLastSyncAt = Date.now();
        try {
          const snap = await getDocReliable("admin_settings", "ai_image_generation_history");
          if (snap && snap.exists) {
            const data = snap.data() || {};
            if (Array.isArray(data.entries) && data.entries.length > 0) {
              entries = data.entries;
              saveCatalogHistoryToDisk(entries);
            }
          }
        } catch {}
      }
      return res.json({ success: true, entries });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to load generation history" });
    }
  });

  app.post("/api/ai/generate-catalog-photos", requireRoles(['super_admin', 'content_manager', 'sales', 'designer']), async (req, res) => {
    try {
      const {
        sku = "",
        nameAr = "",
        nameTr = "",
        dimensions = "",
        useCase = "",
        material = "350gr Mat Kuşe + Mat Selefon",
        mode = "both", // 'client' | 'alaa' | 'both'
        customClientPrompt = "",
        customAlaaPrompt = "",
      } = req.body || {};

      const cleanSku = String(sku || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      if (!cleanSku || !nameAr) {
        return res.status(400).json({ error: "كود المنتج (SKU) واسم المنتج مطلوبان لتوليد الصور." });
      }

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets أو خزنة المفاتيح."
        });
      }

      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(503).json({
          error: "خدمة Cloudinary غير مهيأة حالياً على الخادم. يرجى التحقق من مفاتيح CLOUDINARY_*."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const defaultClientPrompt =
        customClientPrompt.trim() ||
        `Real commercial studio product photograph of a custom-printed ${material} packaging/print product: "${nameAr}" (${nameTr}). Physical dimensions & true scale proportion: ${dimensions || 'standard commercial size'}. Specific real-world use-case and accompanying scale prop: ${useCase || nameAr}. Printed on the product is a realistic Turkish commercial brand matching this exact industry with company name, specialty, services, phone, WhatsApp, QR code, barcode, website, and city in Türkiye. 100% authentic commercial print-house finish on a light travertine stone studio table. Strictly 1:1 square studio shot. Zero dimension numbers printed on the product artwork.`;

      const defaultAlaaPrompt =
        customAlaaPrompt.trim() ||
        `Real commercial studio product photograph of the EXACT same physical product ("${nameAr}" - ${nameTr}, true physical scale proportion: ${dimensions || 'standard size'}, with the same scale prop: ${useCase || nameAr}), custom-printed as an official house sample for our printing press "ALAA REKLAM • MATBAA". Use the EXACT attached official ALAA REKLAM • MATBAA logo (geometric ALAA letters with the orange crown over the third A) and our signature Royal Purple (#2A0E4A to #3B1464) and Print Orange (#F55628) brand identity from our display stands & flags collection. Printed clearly on the product: official logo "ALAA REKLAM • MATBAA", "Matbaa & Ambalaj Çözümleri", phone/WhatsApp "+90 536 061 83 14", website "www.alaa-reklam.com", address "Toroslar / Mersin", and a crisp scannable QR code. Never write Istanbul. Zero dimension numbers printed on the artwork. Strictly 1:1 square studio shot.`;

      // Read official ALAA REKLAM logo from disk to pass as inlineData reference for Slide 2
      let logoInlinePart: any = null;
      const logoPath = path.join(process.cwd(), "public", "assets", "brand", "alaa_logo_light.jpg");
      if (fs.existsSync(logoPath)) {
        const logoBase64 = fs.readFileSync(logoPath).toString("base64");
        logoInlinePart = {
          inlineData: {
            mimeType: "image/jpeg",
            data: logoBase64,
          },
        };
      }

      async function generateAndUploadSingleImage(
        promptText: string,
        includeOfficialLogo: boolean,
        publicIdPrefix: string
      ): Promise<{ cloudinaryUrl: string; localPath: string }> {
        const parts: any[] = [];
        if (includeOfficialLogo && logoInlinePart) {
          parts.push(logoInlinePart);
        }
        parts.push({ text: promptText });

        const response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: "1:1",
            },
          },
        });

        let base64Image = "";
        let mimeType = "image/jpeg";
        for (const part of response.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            base64Image = part.inlineData.data;
            mimeType = part.inlineData.mimeType || "image/jpeg";
            break;
          }
        }

        if (!base64Image) {
          throw new Error("لم يُرجع موديل الصور أي بيانات صورة صالحة.");
        }

        const safeFileKey = `${publicIdPrefix}_${cleanSku.toLowerCase()}`;
        const localRelPath = `/assets/catalog/packaging/${safeFileKey}.jpg`;

        const dataUri = `data:${mimeType};base64,${base64Image}`;
        const uploadRes = await cloudinaryClient!.uploader.upload(dataUri, {
          folder: "alaa_reklam/catalog/packaging",
          public_id: safeFileKey,
          overwrite: true,
          unique_filename: false,
          resource_type: "image",
        });

        const optimizedUrl = uploadRes.secure_url.includes("/upload/")
          ? uploadRes.secure_url.replace("/upload/", "/upload/f_webp,q_auto/")
          : uploadRes.secure_url;

        // Update utils/cloudinaryCatalogUrls.json & projectImagesSyncState.json (cloud-only, zero local disk duplicate)
        try {
          const mapPath = path.join(process.cwd(), "utils", "cloudinaryCatalogUrls.json");
          const currentMap = fs.existsSync(mapPath)
            ? JSON.parse(fs.readFileSync(mapPath, "utf-8"))
            : {};
          currentMap[localRelPath] = optimizedUrl;
          fs.writeFileSync(mapPath, JSON.stringify(currentMap, null, 2));

          const syncState = ctx.readProjectImagesSyncState();
          syncState.cloudinaryLinks[`public${localRelPath}`] = optimizedUrl;
          syncState.updatedAt = new Date().toISOString();
          fs.writeFileSync(ctx.PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(syncState, null, 2), "utf8");
        } catch {}

        return { cloudinaryUrl: optimizedUrl, localPath: localRelPath };
      }

      let clientPhotoUrl: string | null = null;
      let alaaPhotoUrl: string | null = null;

      if (mode === "client" || mode === "both") {
        const res1 = await generateAndUploadSingleImage(defaultClientPrompt, false, "prod_pkg");
        clientPhotoUrl = res1.cloudinaryUrl;
      }

      if (mode === "alaa" || mode === "both") {
        const res2 = await generateAndUploadSingleImage(defaultAlaaPrompt, true, "alaa_pkg");
        alaaPhotoUrl = res2.cloudinaryUrl;
      }

      const historyEntry = {
        id: `GEN_${Date.now()}_${cleanSku}`,
        sku: cleanSku,
        nameAr: String(nameAr).trim(),
        nameTr: String(nameTr).trim(),
        dimensions: String(dimensions).trim(),
        useCase: String(useCase).trim(),
        mode,
        clientPrompt: defaultClientPrompt,
        alaaPrompt: defaultAlaaPrompt,
        clientPhotoUrl,
        alaaPhotoUrl,
        model: "gemini-3.1-flash-lite-image",
        estimatedCostUsd: mode === "both" ? 0.078 : 0.039,
        createdAt: new Date().toISOString(),
      };

      const existingHistory = loadCatalogHistoryFromDisk();
      const updatedHistory = [historyEntry, ...existingHistory].slice(0, 150);
      saveCatalogHistoryToDisk(updatedHistory);
      await saveDocReliable("admin_settings", "ai_image_generation_history", {
        entries: updatedHistory,
        updatedAt: new Date().toISOString(),
      }, { merge: true }).catch(() => {});

      return res.json({
        success: true,
        entry: historyEntry,
        clientPhotoUrl,
        alaaPhotoUrl,
      });
    } catch (err: any) {
      const rawMsg = String(err?.message || err || "");
      console.error("Error in /api/ai/generate-catalog-photos:", rawMsg);
      const isQuota = rawMsg.includes("429") || rawMsg.includes("RESOURCE_EXHAUSTED") || rawMsg.includes("Quota exceeded");
      return res.status(isQuota ? 429 : 500).json({
        error: isQuota
          ? "تم الوصول لحد الحصة المجانية على مفتاح GEMINI_API_KEY الحالي (25 صورة/يوم). لفتح التوليد المفتوح، يرجى تفعيل الفوترة (Paid Tier 1) على المفتاح في Settings > Secrets."
          : `تعذر توليد الصورة: ${rawMsg.slice(0, 280)}`
      });
    }
  });

  // 📸 Smart Print-House Invoice & Price-List OCR Matcher (Multimodal Gemini Vision -> Structured JSON)
  app.post("/api/ai/ocr-price-extract", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), async (req, res) => {
    try {
      const {
        files = [],
        rawText = '',
        supplierName = 'Turmatsan',
        targetColumn = 'supplierTurmatsanCostTRY',
        methodology = 'paper_print',
        scope = 'all',
        mode = 'ocr',
        specsPlacement = 'both',
        defaultCategory = '',
        catalogSummary = [],
      } = req.body || {};

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط على الخادم. يرجى التأكد من الإعدادات." });
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'application/pdf']);
      const safeFiles = Array.isArray(files) ? files.slice(0, 12) : [];
      const textChunks: string[] = [];
      const inlineParts: any[] = [];

      if (typeof rawText === 'string' && rawText.trim()) {
        textChunks.push(`--- نص مرفق / جدول إكسل ---\n${rawText.trim().slice(0, 28000)}`);
      }

      for (const f of safeFiles) {
        if (!f || typeof f !== 'object') continue;
        const mime = String(f.mimeType || '').toLowerCase().trim();
        const fileName = String(f.name || 'file').slice(0, 120);
        if (typeof f.textContent === 'string' && f.textContent.trim()) {
          textChunks.push(`--- ملف نصي/جدول: ${fileName} ---\n${f.textContent.trim().slice(0, 20000)}`);
          continue;
        }
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_MIMES.has(normalizedMime) && typeof f.base64 === 'string' && f.base64.length > 20) {
          const cleanBase64 = f.base64.replace(/^data:[^;]+;base64,/, '').trim();
          inlineParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: cleanBase64,
            },
          });
        }
      }

      if (inlineParts.length === 0 && textChunks.length === 0) {
        return res.status(400).json({ error: "يرجى إرفاق صورة واحدة على الأقل أو ملف PDF/Excel أو نص للتحليل." });
      }

      // Build compact catalog snapshot (up to 260 rows) so Gemini matches accurately against the store's real products
      const compactCatalog = (Array.isArray(catalogSummary) ? catalogSummary : []).slice(0, 260).map((r: any) => ({
        uid: String(r.uid || ''),
        sku: String(r.sku || ''),
        parentSku: String(r.parentSku || ''),
        nameAr: String(r.nameAr || '').slice(0, 90),
        nameTr: String(r.nameTr || '').slice(0, 90),
        ebat: String(r.ebat || '').slice(0, 40),
        material: String(r.material || '').slice(0, 70),
        unitNote: String(r.unitNote || '').slice(0, 35),
        subCatName: String(r.subCatName || '').slice(0, 55),
        curTarget: r.currentTargetCost ?? null,
        curTRY: r.currentCostTRY ?? null,
        curUSD: r.currentCostUSD ?? null,
      }));

      const methodologyInstructions =
        methodology === 'paper_print'
          ? `منهجية المطابقة: [مطبوعات ورقية - Paper Offset/Digital Print] (مثل Turmatsan و SENTEZ و Toraman).
- طابق بدقة حسب: المقاس (Ebat مثل 8.5x5.2, A4, A5, A3)، الكمية (1000 Adet, 2000 Adet, 5000 Adet)، نوع ووزن الورق (350gr Kuşe, 170gr, 135gr, 80gr 1.Hamur)، الأوجه (Tek Yön مقابل Çift Yön)، السلوفان/التشطيب (Mat Selefon, Parlak, Laklı, Kısmi Lak, Kabartma)، وكود المطبعة.
- الأسعار غالباً بالليرة التركية (TRY).`
          : `منهجية المطابقة: [الاسم التركي والكود (USD+TRY) - Signage/Wide-Format/Display] (مثل Vinilturk و Prestij و Teknobaskı و Rif).
- طابق بدقة حسب: كود المنتج (SKU)، الاسم التركي (nameTr)، الاسم العربي (nameAr)، المقاس (Ebat)، نوع الخامة والسماكة/الغرام (مثل 440gr, 510gr, 3mm, 5mm, Dekota, Pleksi, Folyo, Mesh, Roll-Up, Bayrak).
- اقرأ العملة بدقة تامة: إذا كان السعر بجانبه $ أو USD فاجعل currency="USD"، وإذا كان ₺ أو TL أو بدون رمز دولار فاجعل currency="TRY". يُمنع تماماً تحويل الدولار إلى ليرة تركية!`;

      const scopeInstructions =
        scope === 'my_products_only' || mode === 'fast_my_products'
          ? `نطاق الفحص: [منتجاتي فقط - سريع]. استخرج وأرجع فقط البنود التي لها تطابق حقيقي مع أحد منتجات الكتالوج المرفق وتجاهل الأصناف الغريبة تماماً عن الكتالوج.`
          : mode === 'fill_gaps'
          ? `الوضع: [تعبئة الفراغات من الصور]. استخرج السعر بالإضافة إلى تفاصيل الخامة (material) والمقاس (ebat) والاسم التركي (nameTr) والمواصفات الناقصة لكل منتج مطابق في الكتالوج.`
          : `نطاق الفحص: [فحص شامل]. استخرج كل البنود والأسعار الواضحة في الصور/الملفات، وطابق الموجود منها بـ matchedUid، وأرجع غير الموجود بـ matchedUid="" مع اقتراح اسم عربي وتركي وقسم فرعي مناسب.`;

      const systemPrompt = `أنت خبير تسعير ومطابقة فواتير مطابع إعلانية في تركيا لشركة «علاء ريكلام».
مهمتك: قراءة الصور / ملفات PDF / الجداول المرفقة للمطبعة (${supplierName}) واستخراج كل بند مع سعره ومطابقته بدقة متناهية مع كتالوج منتجات المتجر.

${methodologyInstructions}
${scopeInstructions}

قواعد منع الخلط الصارمة (إلزامية 100%):
1. يُمنع خلط تقنيات الطباعة المختلفة: Solvent ≠ UV ≠ DTF ≠ Eko-Solvent ≠ Offset.
2. يُمنع خلط الأوجه: Tek Yön (وجه واحد) ≠ Çift Yön (وجهين).
3. يُمنع خلط المقاسات أو الأوزان أو السماكات أو الكميات المختلفة: 3mm ≠ 5mm، 440gr ≠ 510gr، 1000 Adet ≠ 2000 Adet، A4 ≠ A5.
4. إذا لم تكن متأكداً بنسبة عالية (>75%) أن البند يطابق منتجاً محدداً في الكتالوج، اترك matchedUid فارغاً "" (أي: غير موجود في الكتالوج) بدلاً من ربطه بمنتج خاطئ!
5. استخرج السعر الصافي كرقم (number) بدون رموز عملات (مثلاً 1450 أو 18.5). إذا كان في الصورة سعر بدون KDV وسعر مع KDV، فضّل السعر الرئيسي الظاهر بوضوح واذكر في notes إن كان بدون/مع KDV.
6. بالنسبة لـ specsPlacement=${specsPlacement}: اكتب المواصفات التركية (الورق/الأوجه/السماكة) بشكل منظم في حقل material.
7. الشجرة السبع للأقسام المقترحة عند عدم وجود تطابق:
   - المظلة 1: اللوحات الإعلانية والطباعة الكبرى (آرمات خارجية، لوغو وديكور داخلي، طباعة الفلكس والشوادر، اللوحات العقارية، لواصق البلور والفينيل والـ Bas-Kes، طباعة الألواح الصلبة ديكوتا وبليكسي وكومبوزيت، البوسترات الطرقية وورق الجدران والكانفاس)
   - المظلة 2: الأعلام والرايات وستاندات العرض (أعلام الريشة والشاطئ، أعلام المقام، أعلام الطاولات، الرول أب والـ X-Banner، البوب أب والـ Spider، إطارات اللوحات والكليك، ستاندات البروشورات والمنيو)
   - المظلة 3: المطبوعات الورقية والتجارية (كروت الفيزيت، البروشورات والفلايرات، الكتالوجات والمجلات، الفواتير الرسمية والسندات، الفولدرات والأظرف والورق الرسمي، الكراسات والنوت بوك والروزنامات، الملصقات الورقية والستيكرات، الأختام والأكلاشيهات، التذاكر وكروت الدعوة)
   - المظلة 4: التغليف والعلب ومستلزمات المطاعم (الأكياس الورقية الفاخرة، الأكياس البلاستيكية والقماشية، علب الكرتون والكرافت، تغليف المواد الغذائية، مطبوعات المطاعم والكافيهات)
   - المظلة 5: الهدايا الدعائية والملابس (طباعة الملابس والتيشيرتات والقبعات، الأكواب والمجات والترمس، الأقلام والمفكرات والهدايا المكتبية، الميداليات والباجات، الدروع التكريمية واللوحات التذكارية)
   - المظلة 6: التصميم والهوية البصرية
   - المظلة 7: خدمات التركيب والصيانة

أرجع JSON مطابقاً للـ Schema المطلوب فقط.`;

      const userPrompt = `المطبعة المستهدفة: ${supplierName}
عمود السعر المستهدف: ${targetColumn}
الفئة الافتراضية للمنتجات الجديدة: ${defaultCategory || 'تصنيف ذكي تلقائي حسب الشجرة السبع'}

كتالوج منتجات المتجر الحالي (${compactCatalog.length} صف):
${JSON.stringify(compactCatalog)}

${textChunks.length > 0 ? textChunks.join('\n\n') : 'استخرج جميع الأصناف والأسعار من الصور/الملفات المرفقة أعلاه بدقة.'}`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          summaryNote: { type: Type.STRING, description: 'ملاحظة سريعة بالعربية عن الفاتورة/الصور المقروءة (مثل العملة، شامل أو غير شامل KDV).' },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sku: { type: Type.STRING, description: 'كود المنتج في الفاتورة أو الكتالوج إن وجد' },
                nameTr: { type: Type.STRING, description: 'اسم المنتج بالتركية كما في الفاتورة' },
                nameAr: { type: Type.STRING, description: 'اسم المنتج بالعربية واضح ومهني' },
                ebat: { type: Type.STRING, description: 'المقاس مثل 8.5x5.2 cm أو 100x200 cm أو Özel Ölçü' },
                quantity: { type: Type.STRING, description: 'الكمية أو وحدة القياس مثل 1000 Adet أو 1 m²' },
                material: { type: Type.STRING, description: 'الخامة والمواصفات التركية مثل 350gr Mat Kuşe Çift Yön أو 440gr Avrupa Vinil' },
                sides: { type: Type.STRING, description: 'Tek Yön أو Çift Yön إن وجد' },
                price: { type: Type.NUMBER, description: 'السعر المستخرج كرقم صافي' },
                currency: { type: Type.STRING, description: 'TRY أو USD فقط' },
                matchedUid: { type: Type.STRING, description: 'قيمة uid الدقيقة من الكتالوج المرفق في حال التطابق الأكيد، أو نص فارغ "" إذا كان غير موجود' },
                matchConfidence: { type: Type.NUMBER, description: 'نسبة الثقة في المطابقة من 0 إلى 100' },
                matchReason: { type: Type.STRING, description: 'سبب المطابقة أو سبب عدم المطابقة باختصار بالعربية' },
                suggestedSubCat: { type: Type.STRING, description: 'القسم الفرعي المقترح من الشجرة السبع في حال عدم وجود تطابق' },
                notes: { type: Type.STRING, description: 'ملاحظة إضافية مثل +KDV أو تفاصيل خاصة' },
              },
              required: ['nameTr', 'nameAr', 'price', 'currency', 'matchedUid'],
            },
          },
        },
        required: ['items'],
      };

      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let parsedData: any = null;
      let lastError: any = null;

      for (const model of models) {
        try {
          const response: any = await withAITimeout(
            ai.models.generateContent({
              model,
              contents: { parts: [...inlineParts, { text: userPrompt }] },
              config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
            55000
          );
          const rawOut = (response?.text || '').trim();
          if (rawOut) {
            parsedData = JSON.parse(rawOut);
            recordAIUsage(model, userPrompt.slice(0, 2000), rawOut);
            break;
          }
        } catch (err: any) {
          lastError = err;
          continue;
        }
      }

      if (!parsedData) {
        throw lastError || new Error("تعذر تحليل الصور عبر Gemini حالياً.");
      }

      const items = Array.isArray(parsedData.items) ? parsedData.items : [];
      return res.json({
        success: true,
        summaryNote: parsedData.summaryNote || '',
        items,
      });
    } catch (err: any) {
      console.error("Error in /api/ai/ocr-price-extract:", err);
      return res.status(500).json({
        error: err?.message || "حدث خطأ أثناء قراءة الصور ومطابقة الأسعار.",
      });
    }
  });

  // 🏗️ Smart Product Engineer (URL / Image / PDF / Raw Text or TSV -> 39-Column Structured Catalog Row)
  app.post("/api/ai/engineer-product", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), async (req, res) => {
    try {
      const {
        url = '',
        rawText = '',
        files = [],
        existingSkus = [],
        existingSeries = [],
        defaultCategory = '',
      } = req.body || {};

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط على الخادم." });
      }

      // Validate URL strictly as metadata text (never fetch server-side to avoid SSRF)
      let safeUrlText = '';
      if (typeof url === 'string' && url.trim()) {
        try {
          const parsedUrl = new URL(url.trim());
          if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
            safeUrlText = parsedUrl.toString();
          }
        } catch {
          safeUrlText = url.trim().slice(0, 300);
        }
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'application/pdf']);
      const safeFiles = Array.isArray(files) ? files.slice(0, 6) : [];
      const inlineParts: any[] = [];
      for (const f of safeFiles) {
        if (!f || typeof f !== 'object') continue;
        const mime = String(f.mimeType || '').toLowerCase().trim();
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_MIMES.has(normalizedMime) && typeof f.base64 === 'string' && f.base64.length > 20) {
          inlineParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: f.base64.replace(/^data:[^;]+;base64,/, '').trim(),
            },
          });
        }
      }

      if (!safeUrlText && !String(rawText || '').trim() && inlineParts.length === 0) {
        return res.status(400).json({ error: "يرجى إدخال رابط أو نص أو إرفاق صورة/ملف لهندسة المنتج." });
      }

      const systemPrompt = `أنت «مهندس المنتجات الذكي» لمتجر الطباعة والإعلان «علاء ريكلام» في تركيا.
مهمتك تحويل المدخلات (رابط/نص/أسطر Excel/صور/PDF) إلى صفوف منتجات منظمة جاهزة للإدراج المباشر في جدول إكسل المنتجات (39 عموداً).

القواعد الصارمة:
1. هيكل مستويين فقط:
   - إما منتج مستقل: productTypeLabel="منتج" و parentSku=""
   - أو عائلة أب ومتغيرات: الأب له productTypeLabel="أب" وكود ينتهي بـ "-SERIES" وسعره price=0 وتكلفته 0، وكل متغير تحته له productTypeLabel="متغير" و parentSku يطابق كود الأب واسمه العربي يبدأ بـ "⬅️ ".
2. فحص التكرار: قارن ضد الأكواد الموجودة (existingSkus) والعائلات (existingSeries). إذا كان المنتج أو العائلة موجوداً مسبقاً، ضع isDuplicate=true واذكر الكود المشابه في duplicateWarning.
3. العملات: لا تحوّل الدولار ($) إلى ليرة تركية (₺) أبداً؛ ضع السعر بالدولار في costPriceUSD والسعر بالليرة في costPriceTRY.
4. وقت التحضير (prepTime) بالعربية دائماً (مثلاً: "2-3 أيام عمل").
5. المادة (material) بالتركية الاحترافية للطباعة واللوحات (مثلاً: "350gr Mat Kuşe"، "440gr Avrupa Vinil"، "3mm Dökme Pleksi").
6. اختر القسم الفرعي (subCatName) بدقة من الشجرة السبع المعتمدة (اللوحات الإعلانية، الأعلام وستاندات العرض، المطبوعات الورقية، التغليف والمطاعم، الهدايا والملابس، التصميم، التركيب).`;

      const userPrompt = `الرابط (إن وجد): ${safeUrlText || 'لا يوجد'}
الفئة الافتراضية المقترحة: ${defaultCategory || 'تصنيف ذكي تلقائي'}
أكواد موجودة حالياً في الكتالوج (عينة للفحص): ${JSON.stringify((Array.isArray(existingSkus) ? existingSkus : []).slice(0, 220))}
عائلات الأب (-SERIES) الموجودة: ${JSON.stringify((Array.isArray(existingSeries) ? existingSeries : []).slice(0, 80))}

النص الخام / أسطر TSV:
${String(rawText || '').trim().slice(0, 20000)}`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          rows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                subCatName: { type: Type.STRING },
                nameAr: { type: Type.STRING },
                nameTr: { type: Type.STRING },
                sku: { type: Type.STRING },
                parentSku: { type: Type.STRING },
                productTypeLabel: { type: Type.STRING, description: 'منتج أو أب أو متغير' },
                ebat: { type: Type.STRING },
                unitNote: { type: Type.STRING },
                material: { type: Type.STRING },
                price: { type: Type.NUMBER },
                costPriceTRY: { type: Type.NUMBER },
                costPriceUSD: { type: Type.NUMBER },
                prepTime: { type: Type.STRING },
                weightKg: { type: Type.STRING },
                descAr: { type: Type.STRING },
                seoTitle: { type: Type.STRING },
                keywords: { type: Type.STRING },
                seoMetaDesc: { type: Type.STRING },
                supplier: { type: Type.STRING },
                printType: { type: Type.STRING },
                specifications: { type: Type.STRING },
                fileInstructions: { type: Type.STRING },
                shippingInfo: { type: Type.STRING },
                marketingBadges: { type: Type.STRING },
                isDuplicate: { type: Type.BOOLEAN },
                duplicateWarning: { type: Type.STRING },
              },
              required: ['subCatName', 'nameAr', 'nameTr', 'sku', 'productTypeLabel', 'price'],
            },
          },
        },
        required: ['rows'],
      };

      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let parsedData: any = null;
      let lastError: any = null;

      for (const model of models) {
        try {
          const response: any = await withAITimeout(
            ai.models.generateContent({
              model,
              contents: { parts: [...inlineParts, { text: userPrompt }] },
              config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
            50000
          );
          const rawOut = (response?.text || '').trim();
          if (rawOut) {
            parsedData = JSON.parse(rawOut);
            recordAIUsage(model, userPrompt.slice(0, 2000), rawOut);
            break;
          }
        } catch (err: any) {
          lastError = err;
          continue;
        }
      }

      if (!parsedData) {
        throw lastError || new Error("تعذر هندسة المنتج عبر Gemini حالياً.");
      }

      return res.json({
        success: true,
        rows: Array.isArray(parsedData.rows) ? parsedData.rows : [],
      });
    } catch (err: any) {
      console.error("Error in /api/ai/engineer-product:", err);
      return res.status(500).json({ error: err?.message || "تعذر هندسة المنتج حالياً." });
    }
  });

  // 💬 Interactive AI Catalog Consultant & Prompt Editor ("مصلّح ومستشار الكتالوج بالبرومبت")
  app.post("/api/ai/catalog-consultant", requireRoles(['super_admin', 'content_manager', 'sales', 'finance']), async (req, res) => {
    try {
      const {
        messages = [],
        selectedProduct = null,
        categories = [],
        catalogSummary = [],
        attachments = [],
        lang = 'ar',
      } = req.body || {};

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير مضبوط على الخادم." });
      }

      const safeMessages = Array.isArray(messages) ? messages.slice(-14) : [];
      if (safeMessages.length === 0) {
        return res.status(400).json({ error: "يرجى كتابة رسالة أو سؤال لمستشار الكتالوج." });
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);
      const safeAttachments = Array.isArray(attachments) ? attachments.slice(0, 3) : [];
      const inlineParts: any[] = [];
      for (const f of safeAttachments) {
        if (!f || typeof f !== 'object') continue;
        const mime = String(f.mimeType || '').toLowerCase().trim();
        const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
        if (ALLOWED_MIMES.has(normalizedMime) && typeof f.base64 === 'string' && f.base64.length > 20) {
          inlineParts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: f.base64.replace(/^data:[^;]+;base64,/, '').trim(),
            },
          });
        }
      }

      const categoriesContext = (Array.isArray(categories) ? categories : [])
        .slice(0, 60)
        .map((c: any) => ({ id: c.id, nameAr: c.nameAr, nameTr: c.nameTr }));

      const systemInstruction = `أنت «مستشار ومصلّح الكتالوج الذكي» لمتجر الطباعة واللوحات الإعلانية «علاء ريكلام» (Alaa Reklam) في تركيا.
تتحدث مباشرة مع صاحب المتجر / مدير الكتالوج بلغة ودودة، عملية، واضحة، ومباشرة (${lang === 'tr' ? 'بالتركية' : 'بالعربية'}، أو حسب لغة آخر رسالة من المستخدم).

مهمتك المزدوجة:
1. **المشاورة والاستشارة العملية (reply)**:
   - استمع لوصف المستخدم للمنتج أو سؤاله، وجاوبه كخبير مطابع وواجهات ولوحات إعلانية في السوق التركي.
   - اعرض عليه اقتراحات واضحة حول: تسمية المنتج بالعربية والتركية، هل التسعير الأنسب بالقطعة (unit) أم بالمتر المربع (area)، الخامات الاحترافية، الخيارات/المتغيرات (variants) التي يطلبها الزبائن، الوصف التسويقي والمواصفات الفنية وتعليمات الملفات.
   - إذا كان هناك تفصيل ناقص أو قرار يحتاج رأيه (مثل السعر الدقيق أو هل الآرمة بأرضية كومبوزيت أم حروف فقط)، اسأله سؤالاً قصيراً ومحدداً لتتشاورا معاً.

2. **توليد تعديلات أو إضافات جاهزة للتطبيق بضغطة زر (proposedActions)**:
   - عندما يطلب المستخدم تعديل منتج، تحسين أوصافه/أسمائه، إضافة خيارات/متغيرات، تعديل سعر/قسم، أو إنشاء منتج جديد بالكامل — أضف عنصراً منظماً داخل مصفوفة \`proposedActions\` ليراجعه ويضغط «اعتماد وتطبيق في المتجر».
   - إذا كانت الرسالة مجرد سؤال استشاري عام دون طلب تعديل بعد، يمكنك ترك \`proposedActions\` فارغة \`[]\` أو اقتراح تعديل مبدئي واضح إذا كان مفيداً.

القواعد الصارمة:
- **ممنوع تماماً** تعديل أو حذف أو الاعتراض على كود SKU لمنتج موجود مسبقاً إلا إذا طلب المستخدم تغييره صراحةً.
- **ممنوع تماماً** استخدام كلمة «Serisi» أو «Series» أو «سلسلة» في أي عنوان عربي أو تركي أو إنجليزي.
- اكتب المقاسات والأوزان دائماً بنمط صاحب المتجر: «4 mm»، «8.5x5.4 cm»، «350gr» (الوحدة بعد الرقم، بدون قلب العرض×الارتفاع، والوزن ملتصق بـ gr).
- **تحليل الصور المرفقة وتحديد موقع المنتج:** إذا أرفق صاحب المتجر صورة منتج (مع اسم أو بدون اسم):
  1. تعرّف بصرياً بدقة على نوع المنتج، خامته، استخدامه التجاري، ومقاساته المحتملة.
  2. ابحث في فهرس الكتالوج المرسل (catalogSummary) وأخبره صراحةً هل هذا المنتج **موجود مسبقاً** في الكتالوج (اذكر كوده SKU والقسم والمسار) أم هو **منتج جديد**.
  3. حدد بدقة مكانه الصحيح (catId و subCatName)، وجهز فوراً مسودة كاملة (nameAr, nameTr, nameEn, descAr, descTr, descEn, material, ebat, specifications, fileInstructions, variants) في proposedActions حتى يضغط زر «اعتماد» فقط.
- لا تخترع أرقاماً وهمية لم يذكرها المستخدم دون تنبيهه في الرد أن السعر المقترح استرشادي ويمكن تعديله.
- في كل تعديل/إضافة منتج، وفّر دائماً الترجمة التركية الدقيقة الاحترافية للسوق التركي + الإنجليزية التلقائية (nameTr, descTr, nameEn, descEn, material).
- اختر \`catId\` حصراً من قائمة الأقسام المتاحة أدناه، واذكر اسم القسم الفرعي (\`subCatName\`) بشكل واضح.
- عند تحديث \`variants\` لمنتج موجود، استخدم \`variantsMode: "merge"\` لإضافة/تحديث خيارات مع الإبقاء على الخيارات القديمة، أو \`variantsMode: "replace"\` فقط إذا طلب استبدال كل الخيارات.
- أرجع دائماً JSON مطابقاً تماماً للمخطط المطلوب.

الأقسام المتاحة في المتجر:
${JSON.stringify(categoriesContext)}`;

      const conversationTranscript = safeMessages
        .map((m: any) => `${m.role === 'assistant' ? 'المستشار' : 'صاحب المتجر'}: ${String(m.text || '').slice(0, 2500)}`)
        .join('\n\n');

      const contextText = `المنتج المحدد حالياً في الجلسة:
${selectedProduct ? JSON.stringify(selectedProduct) : 'لا يوجد منتج محدد (استشارة عامة، كشف منتج من صورة، أو إنشاء منتج جديد)'}

فهرس المنتجات والأقسام الحالية في الكتالوج للاسترشاد وتحديد المكان:
${JSON.stringify((Array.isArray(catalogSummary) ? catalogSummary : []).slice(0, 500))}

سجل المحادثة:
${conversationTranscript}

أجب على آخر رسالة من صاحب المتجر بدقة وتعاون.`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'الرد الاستشاري الواضح والمباشر لصاحب المتجر مع الاقتراحات وأسئلة المتابعة عند الحاجة.',
          },
          quickReplies: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 إلى 4 اقتراحات قصيرة قابلة للنقر لمتابعة الحوار.',
          },
          proposedActions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                actionType: {
                  type: Type.STRING,
                  description: 'update_product أو create_product',
                },
                targetProductId: {
                  type: Type.STRING,
                  description: 'معرف المنتج المطلوب تعديله عند actionType=update_product',
                },
                summaryAr: {
                  type: Type.STRING,
                  description: 'ملخص عربي مختصر في سطر واحد لما سيتم تعديله أو إضافته',
                },
                summaryTr: {
                  type: Type.STRING,
                  description: 'ملخص تركي مختصر',
                },
                fields: {
                  type: Type.OBJECT,
                  properties: {
                    sku: { type: Type.STRING },
                    nameAr: { type: Type.STRING },
                    nameTr: { type: Type.STRING },
                    nameEn: { type: Type.STRING },
                    catId: { type: Type.INTEGER },
                    subCatName: { type: Type.STRING },
                    pricingMode: { type: Type.STRING },
                    price: { type: Type.NUMBER },
                    costPriceTRY: { type: Type.NUMBER },
                    descAr: { type: Type.STRING },
                    descTr: { type: Type.STRING },
                    descEn: { type: Type.STRING },
                    expandedDescAr: { type: Type.STRING },
                    expandedDescTr: { type: Type.STRING },
                    material: { type: Type.STRING },
                    prepTime: { type: Type.STRING },
                    ebat: { type: Type.STRING },
                    note: { type: Type.STRING },
                    marketingBadges: { type: Type.STRING },
                    bestSeller: { type: Type.BOOLEAN },
                    keywords: { type: Type.STRING },
                    specifications: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    fileInstructions: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    shippingInfo: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    variantsMode: {
                      type: Type.STRING,
                      description: 'merge أو replace',
                    },
                    variants: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          sku: { type: Type.STRING },
                          nameAr: { type: Type.STRING },
                          nameTr: { type: Type.STRING },
                          pricingMode: { type: Type.STRING },
                          price: { type: Type.NUMBER },
                          costPriceTRY: { type: Type.NUMBER },
                          ebat: { type: Type.STRING },
                          material: { type: Type.STRING },
                          descAr: { type: Type.STRING },
                          descTr: { type: Type.STRING },
                        },
                      },
                    },
                  },
                },
              },
              required: ['actionType', 'summaryAr', 'fields'],
            },
          },
        },
        required: ['reply', 'quickReplies', 'proposedActions'],
      };

      const parts: any[] = [...inlineParts, { text: contextText }];
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text || '').trim();
      recordAIUsage('gemini-4-hydrogen', contextText.slice(0, 1200), rawText);

      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        }
      }

      if (!parsed || typeof parsed.reply !== 'string') {
        return res.status(502).json({ error: "تعذر قراءة رد المستشار الذكي بشكل منظم. يرجى المحاولة مرة أخرى." });
      }

      return res.json({
        success: true,
        reply: parsed.reply,
        quickReplies: Array.isArray(parsed.quickReplies) ? parsed.quickReplies.slice(0, 4) : [],
        proposedActions: Array.isArray(parsed.proposedActions) ? parsed.proposedActions.slice(0, 5) : [],
      });
    } catch (err: any) {
      console.error("Error in /api/ai/catalog-consultant:", err);
      const status = Number(err?.status || 500);
      if (status === 429) {
        return res.status(429).json({ error: "تم بلوغ حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. يرجى الانتظار دقيقة والمحاولة مجدداً." });
      }
      return res.status(500).json({ error: err?.message || "تعذر التواصل مع مستشار الكتالوج الذكي حالياً." });
    }
  });

  // AI Auto-Translate for Homepage CMS & Content (Admin Only)
  app.post("/api/auto-translate-cms", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { text, fields, targetLang = 'tr', context } = req.body;
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server" });
      }

      const ai = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const isToArabic = String(targetLang || 'tr').toLowerCase() === 'ar';
      const targetLangName = isToArabic ? 'Arabic (العربية)' : 'Turkish (Türkçe)';
      const sourceLangName = isToArabic ? 'Turkish' : 'Arabic';

      const systemInstruction = isToArabic
        ? `You are a professional Turkish-to-Arabic advertising, legal, and e-commerce localization expert for "Alaa Reklam" (a premier advertising and printing company in Mersin/Turkey).
Your task is to translate Turkish text into natural, clear, commercial, and grammatically flawless Arabic (العربية).
Key rules:
1. Preserve technical and printing terminology accurately: (e.g., Kartvizit -> كروت فيزيت, Tabela -> لوحات وأرمات, Neon Tabela -> لوحات نيون, Dijital Baskı -> طباعة رقمية, Ambalaj -> تغليف وعلب, Selefon -> سلفنة, Folyo/Vinil -> فينيل لاصق, Fatura -> فاتورة, Kargo -> شحن).
2. Always use Western/English digits (0-9), never Eastern Arabic numerals.
3. Keep punctuation, numbers, and bullet points intact.
4. If JSON dictionary input is provided, return ONLY a valid JSON dictionary with matching keys.
5. If a single string is provided, return ONLY the raw translated Arabic string without quotation marks or commentary.`
        : `You are a professional Arabic-to-Turkish advertising, legal, and e-commerce localization expert for "Alaa Reklam" (a premier Turkish advertising and printing company in Mersin/Turkey). 
Your task is to translate Arabic text into natural, grammatically flawless, highly commercial and professional Turkish (Türkçe).
Key rules:
1. Preserve technical and printing terminology accurately: (e.g., كروت فيزيت -> Kartvizit, أرمات/لوحات -> Tabela, نيون -> Neon Tabela, طباعة رقمية -> Dijital Baskı, تغليف -> Ambalaj, سلفنة -> Selefon, فينيل -> Folyo/Vinil, فواتير -> Fatura, شحن -> Kargo).
2. Keep punctuation, numbers, and bullet points intact.
3. If JSON dictionary input is provided, return ONLY a valid JSON dictionary with matching keys.
4. If a single string is provided, return ONLY the raw translated Turkish string without quotation marks or conversational commentary.`;

      // Case 1: Multiple fields in batch
      if (fields && typeof fields === 'object' && Object.keys(fields).length > 0) {
        const prompt = `Translate the following dictionary of ${sourceLangName} website CMS texts into ${targetLangName} for Alaa Reklam:\n${JSON.stringify(fields, null, 2)}\n\nRespond strictly with a JSON object mapping the same keys to their ${targetLangName} translations.`;
        try {
          const rawResult = await generateGeminiText(ai, prompt, systemInstruction);
          const cleanJsonStr = rawResult.replace(/```json/gi, '').replace(/```/g, '').trim();
          const translations = JSON.parse(cleanJsonStr);
          return res.json({ success: true, translations });
        } catch (jsonErr: any) {
          console.warn("⚠️ [AI CMS Translate] Batch JSON parse failed, translating items individually:", jsonErr?.message);
          const translations: Record<string, string> = {};
          for (const [key, val] of Object.entries(fields)) {
            if (typeof val === 'string' && val.trim()) {
              try {
                const singleRes = await generateGeminiText(ai, `Translate into ${targetLangName}: "${val}"`, systemInstruction);
                translations[key] = singleRes.replace(/^["']|["']$/g, '').trim();
              } catch (_) {
                translations[key] = val;
              }
            } else {
              translations[key] = String(val || '');
            }
          }
          return res.json({ success: true, translations });
        }
      }

      // Case 2: Single string translation
      if (typeof text === 'string') {
        if (!text.trim()) {
          return res.json({ success: true, translation: '' });
        }
        const prompt = `Context: ${context || 'Website CMS advertising content'}\nTranslate the following ${sourceLangName} text to ${targetLangName}:\n\n${text.trim()}`;
        const rawResult = await generateGeminiText(ai, prompt, systemInstruction);
        const translation = rawResult.replace(/^["']|["']$/g, '').trim();
        return res.json({ success: true, translation });
      }

      return res.status(400).json({ error: "Provide either 'text' string or 'fields' object" });
    } catch (err: any) {
      console.error("Error in /api/auto-translate-cms:", err?.message || err);
      return res.status(500).json({ error: "Translation service error" });
    }
  });

  // AI Magic Wand Copy Assistant for Homepage CMS Fields (Admin Only)
  app.post("/api/ai/enhance-cms-text", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { text = '', fieldLabel = '', lang = 'ar', mode = 'polish' } = req.body || {};
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server" });
      }
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const isAr = String(lang || 'ar').toLowerCase() === 'ar';
      const systemInstruction = isAr
        ? `أنت كاتب محتوى إعلاني محترف لشركة "علاء ريكلام (Alaa Reklam)" للطباعة التجارية واللوحات الإعلانية المضيئة وعلب التغليف في مرسين وتركيا.
قواعد إلزامية:
1. اكتب بالعربية الفصحى التسويقية الراقية والواضحة والمباشرة.
2. استخدم الأرقام الإنجليزية فقط (0-9) ولا تستخدم الأرقام الهندية أبداً.
3. أرجع النص النهائي فقط بدون علامات اقتباس أو مقدمات أو شروحات إضافية.`
        : `Sen Mersin/Türkiye merkezli "Alaa Reklam" matbaa, tabela, ambalaj ve dijital baskı firmasının kıdemli reklam metin yazarısın.
Kurallar:
1. Doğal, güçlü, ikna edici ve profesyonel Türkçe kullan.
2. Sadece nihai metni döndür; tırnak işareti, açıklama veya ek yorum ekleme.`;

      const cleanText = String(text || '').trim();
      const prompt = cleanText
        ? (isAr
            ? `الحقل: ${fieldLabel || 'نص الصفحة الرئيسية'}\nالنص الحالي: "${cleanText}"\nالمطلوب: ${mode === 'shorten' ? 'اختصر النص ليكون جذاباً ومركزاً' : 'حسّن صياغة النص ليكون احترافياً ومقنعاً تجارياً مع الحفاظ على المعنى وطول مناسب للموقع'}.`
            : `Alan: ${fieldLabel || 'Ana Sayfa Metni'}\nMevcut Metin: "${cleanText}"\nGörev: ${mode === 'shorten' ? 'Metni daha vurucu ve kısa hale getir' : 'Metni ticari açıdan daha akıcı, profesyonel ve ikna edici şekilde iyileştir'}.`)
        : (isAr
            ? `اقترح نصاً تسويقياً احترافياً ومناسباً لحقل "${fieldLabel || 'الصفحة الرئيسية'}" في متجر علاء ريكلام للطباعة والدعاية والإعلان.`
            : `Alaa Reklam matbaa ve tabela mağazasının ana sayfasındaki "${fieldLabel || 'Alan'}" bölümü için profesyonel bir pazarlama metni yaz.`);

      const raw = await generateGeminiText(ai, prompt, systemInstruction);
      const enhanced = String(raw || '').replace(/^["'«»]+|["'«»]+$/g, '').trim();
      return res.json({ success: true, text: enhanced || cleanText });
    } catch (err: any) {
      console.error("Error in /api/ai/enhance-cms-text:", err?.message || err);
      return res.status(500).json({ error: "AI writing assistant error" });
    }
  });

  // Notify Admin (In-App Notification + Telegram) when a Customer Submits a Review Awaiting Moderation
  app.post("/api/notify-review-pending", contactFormRateLimiter, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!idToken) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      const decoded = await adminAuth.verifyIdToken(idToken);
      const { reviewId, name, rating, comment, serviceName, productId } = req.body || {};
      const safeName = String(name || decoded.name || 'عميل').trim().slice(0, 100);
      const safeRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
      const safeComment = String(comment || '').trim().slice(0, 500);
      const safeService = String(serviceName || (productId === 'STORE_GENERAL' ? 'تقييم عام للمتجر' : productId || '')).trim().slice(0, 120);
      const escapeTgMd = (val: string) => val.replace(/([*_`\[\]])/g, '\\$1');

      // 1. Save persistent Admin Notification in Firestore
      try {
        const notifId = `notif_review_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await adminDb.collection('notifications').doc(notifId).set({
          id: notifId,
          targetRole: 'admin',
          type: 'review_pending',
          titleAr: `⭐ تقييم جديد بانتظار موافقتك (${safeRating}/5)`,
          titleTr: `⭐ Onay Bekleyen Yeni Müşteri Yorumu (${safeRating}/5)`,
          messageAr: `كتب العميل "${safeName}" تقييماً جديداً${safeService ? ` (${safeService})` : ''}: "${safeComment.slice(0, 140)}" — راجعه من محتوى الرئيسية (ماذا يقول عملاؤنا) للموافقة والنشر.`,
          messageTr: `"${safeName}" yeni bir yorum gönderdi (${safeRating}/5): "${safeComment.slice(0, 140)}"`,
          reviewId: String(reviewId || '').slice(0, 128),
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      } catch (dbErr: any) {
        console.warn('⚠️ [Review Notification] Firestore write skipped:', dbErr?.message);
      }

      // 2. Dispatch instant Telegram notification to Admin if configured
      const tgMsg = [
        `⭐ *تقييم عميل جديد بانتظار موافقتك للنشر*`,
        `👤 العميل: ${escapeTgMd(safeName)}`,
        `🌟 التقييم: ${safeRating}/5`,
        safeService ? `🏷️ القسم/الخدمة: ${escapeTgMd(safeService)}` : '',
        `💬 التعليق: "${escapeTgMd(safeComment)}"`,
        ``,
        `✅ للموافقة والنشر: لوحة التحكم ← محتوى الرئيسية (CMS) ← ماذا يقول عملاؤنا`,
      ].filter(Boolean).join('\n');

      void sendAdminTelegramAlert(tgMsg, `review-pending-${reviewId || Date.now()}`).catch(() => {});

      return res.json({ success: true });
    } catch (err: any) {
      console.error("Error in /api/notify-review-pending:", err?.message || err);
      return res.status(500).json({ error: "Failed to notify admin" });
    }
  });

  // AI Complaint Reply Suggestion Endpoint (Admin Only)
  app.post("/api/suggest-complaint-reply", requireRoles(['content_manager', 'sales']), async (req, res) => {
    try {
      const { complaintSubject, complaintMessage, orderDetails } = req.body;
      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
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

  // AI Product Image Generation Endpoint (Admin Only)
  app.post("/api/generate-product-image", requireRoles(['content_manager', 'sales']), async (req, res) => {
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

      const apiKey = (await getSecret('GEMINI_API_KEY')) || process.env.GEMINI_API_KEY;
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
            const modelsToTry = ['gemini-3.1-flash-lite-image'];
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
        
        let realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg"; // default studio branding photo
        
        if (queryLower.includes('علم') || queryLower.includes('bayrak') || queryLower.includes('flag') || queryLower.includes('شراع')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471137/alaa_reklam/catalog/display/disp_yelken_flag.jpg"; // corporate flag / sail flag
        } else if (queryLower.includes('لوحة') || queryLower.includes('tabela') || queryLower.includes('أكرليك') || queryLower.includes('sign') || queryLower.includes('شعار') || queryLower.includes('نيون') || queryLower.includes('neon')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796756678/alaa_reklam/catalog/signage/prod_kht_pleksi_full.jpg"; // 3d illuminated acrylic sign
        } else if (queryLower.includes('علب') || queryLower.includes('kutu') || queryLower.includes('تغليف') || queryLower.includes('box') || queryLower.includes('صندوق')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_kutu_ambalaj.jpg"; // luxury packaging box
        } else if (queryLower.includes('كيس') || queryLower.includes('poşet') || queryLower.includes('bag') || queryLower.includes('حقيبة')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471148/alaa_reklam/catalog/packaging/prod_pkg_karton_canta_vertical.jpg"; // printed shopping bag
        } else if (queryLower.includes('كرت') || queryLower.includes('kartvizit') || queryLower.includes('بطاقة') || queryLower.includes('card')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471152/alaa_reklam/catalog/categories/prod_kartvizit_cards.jpg"; // gold foil business card
        } else if (queryLower.includes('رول') || queryLower.includes('rollup') || queryLower.includes('بنر') || queryLower.includes('banner')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471136/alaa_reklam/catalog/display/disp_rollup_mekanizma.jpg"; // exhibition rollup banner
        } else if (queryLower.includes('بروشور') || queryLower.includes('فلاير') || queryLower.includes('brochure') || queryLower.includes('ورق') || queryLower.includes('كتالوج')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg"; // brochure flyer showcase
        } else if (queryLower.includes('ستيكر') || queryLower.includes('لاصق') || queryLower.includes('sticker') || queryLower.includes('etiket')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796809496/alaa_reklam/catalog/signage/prod_baskes_normal_gloss.jpg"; // custom die-cut vinyl stickers
        } else if (queryLower.includes('تيشيرت') || queryLower.includes('قميص') || queryLower.includes('tshirt') || queryLower.includes('لباس') || queryLower.includes('مريول') || queryLower.includes('أزياء')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796810433/alaa_reklam/catalog/categories/prod_tex_polo_uniform.jpg"; // printed apparel / t-shirt
        } else if (queryLower.includes('كوب') || queryLower.includes('فنجان') || queryLower.includes('mug') || queryLower.includes('bardak')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796811142/alaa_reklam/catalog/categories/prod_sub_mug_white.jpg"; // ceramic printed mug
        } else if (queryLower.includes('ختم') || queryLower.includes('طابع') || queryLower.includes('stamp') || queryLower.includes('mühür')) {
          realisticPhotoUrl = "https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796678448/alaa_reklam/catalog/print/prod_print_otomatik_kase.jpg"; // official legal stamp
        }

        imageBase64 = realisticPhotoUrl;
      }

      return res.json({ success: true, imageBase64, usedPrompt: fullPrompt });
    } catch (err: any) {
      console.error("Error in /api/generate-product-image:", err);
      return res.status(500).json({ error: "Image generation service error" });
    }
  });
}

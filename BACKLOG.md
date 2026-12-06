# خارطة الطريق وقائمة المهام المنظمة — علاء ريكلام (Backlog)

مرجع مركزي منظم للأخطاء، متطلبات الإطلاق، الميزات القادمة، والتحسينات التقنية مرتبة حسب الأولوية.

---

## 🔴 P0 — إعدادات خارجية مطلوبة قبل الإطلاق العام (External Launch Checklist)
مهام تعتمد على حسابات خارجية خارج الكود:
- [ ] **تفعيل بوابة الدفع الحية (Stripe / PayTR)**: إضافة المفاتيح الحية (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` أو مفاتيح PayTR) في إعدادات الخادم وتفعيل الدفع الإلكتروني الفعلي.
- [ ] **ربط مراقبة التوقف الخارجية (Uptime Monitoring)**: إنشاء فحص مجاني كل 5 دقائق عبر UptimeRobot أو Google Cloud Monitoring على الرابط `https://<YOUR-DOMAIN>/api/health` مع تنبيه فوري للبريد أو تيليجرام.
- [ ] **تفعيل حماية الفرع (GitHub Branch Protection)**: تفعيل قاعدة Require Pull Request & Require Status Checks (`Pre-Deploy Verification`) على فرع `main` في إعدادات GitHub.
- [ ] **تفعيل النشر التلقائي (CD Secrets)**: إضافة `GCP_PROJECT_ID` و `GCP_SA_KEY` و `PRODUCTION_SITE_URL` في GitHub Secrets لتفعيل `.github/workflows/deploy.yml`.
- [ ] **ربط Sentry لتتبع الأخطاء (اختياري لكن موصى به)**: ربط مشروع Sentry لالتقاط Source Maps وأخطاء المتصفح بتفصيل أعلى.

---

## 🟠 P1 — تحسينات وميزات قيد التخطيط (Upcoming Product Features)
- [x] **استعادة ومزامنة الطلبات المرتبطة بالحساب (Order History Sync)**: مزامنة طلبات العميل عبر الأجهزة (دمج `userId` و `uid` + ربط الطلبات السابقة بالبريد الموثّق `/api/orders/claim-history` + زر مزامنة فوري).
- [x] **سجل أخطاء النظام والمتصفح (Admin Error Log Tab)**: عرض سجل الأخطاء المباشر (`/api/admin/observability`) داخل تبويب `9. سجل الأخطاء` في إعدادات المنظومة مع إمكانية التحديث والمسح الفوري.
- [x] **تنبيهات تيليجرام الفورية للطلبات الجديدة وأعطال السيرفر (5xx)**: إرسال تنبيه فوري عبر بوت تيليجرام الإداري عند كل طلب جديد أو طفرة أخطاء 5xx مع زر اختبار مباشر في لوحة التحكم.

---

## 🟡 P2 — جودة البرمجيات والاختبارات (Quality & Testing)
- [ ] **اختبارات متصفح حقيقية (Playwright E2E)**: إضافة اختبارات متصفح آلية تغطي رحلة العميل الكاملة: تصفح المنتجات → إضافة للسلة → تطبيق كوبون → إنشاء طلب → تتبع الطلب.
- [x] **اختبارات تكامل لمسارات الدفع Webhook وحسابات الأسعار**: إضافة اختبارات محاكاة لتوقيعات Webhook وحماية الأسعار من التلاعب (`scripts/test-production-config.ts` و `scripts/test-security-hardening.ts`).

---

## 🔵 P3 — الدين التقني وتحسين البنية (Technical Debt)
- [ ] **تقسيم `server.ts` إلى وحدات أصغر (Modular Routers)**: فصل المسارات (الطلبات، الدفع، الذكاء الاصطناعي، المراقبة، Google Sheets) في مجلد `server/routes/` لسهولة الصيانة والمراجعة.
- [ ] **متابعة تحديث حزمة `firebase` SDK**: الترقية فور صدور إصدار رسمي يعالج الاعتماديات العابرة (`undici`) دون كسر التوافق.
- [ ] **تقليل تخزين البيانات غير الضرورية في `localStorage`**: الاعتماد التدريجي على جلسة Firestore للعملاء المسجلين بدلاً من التخزين المحلي.

---

## ✅ المنجز مؤخراً (Completed Log)
- [x] **التدقيق الأمني الشامل (20-Point Security Audit) + 19 اختبار أمني آلي (`npm run test:security`)**.
- [x] **فحص وإصلاح الأداء والسرعة الشامل (12-Point Performance Audit: WebP Hero images, Brotli `.br`, Font Subsetting, Cache-First SW)**.
- [x] **فحص وإصلاح واجهة وتجربة المستخدم (15-Point UI/UX Design Audit: RTL/LTR Logical Spacing, Arabic Line-Height, Drawers Scroll-Lock & Escape)**.
- [x] **تنبيهات تيليجرام الفورية (الطلبات الجديدة + طفرات 5xx + اختبار مباشر في لوحة التحكم)** (`utils/telegramAlert.ts`).
- [x] **مزامنة طلبات العملاء بين الأجهزة (`/api/orders/claim-history` + دمج `userId`/`uid` + زر مزامنة)**.
- [x] **إضافة خيار إلغاء الاشتراك التسويقي (`Unsubscribe`) + حذف الحساب النهائي**.
- [x] **إضافة نظام المراقبة وسجل الأخطاء (`utils/observability.ts` + تبويب `9. سجل الأخطاء` + تنبيه طفرة أخطاء 5xx عبر البريد وتيليجرام)**.
- [x] **ترقية CI/CD (`.github/workflows/ci.yml` + `deploy.yml` + `scripts/ci-check.sh`)** لتشغيل جميع الاختبارات قبل النشر تلقائياً.
- [x] **إضافة قوالب مراجعة الكود (`PULL_REQUEST_TEMPLATE.md` + `CODEOWNERS`) ودليل التراجع (`docs/ROLLBACK_RUNBOOK.md`)**.

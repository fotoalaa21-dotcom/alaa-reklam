# دليل التشغيل والمراقبة والنسخ الاحتياطي والنشر (Ops Checklist) — علاء ريكلام

هذا الدليل يوضح الخطوات العملية لإعداد مراقبة الجاهزية المستمرة، وحماية الفرع الرئيسي في GitHub، وتهيئة المتغيرات السرية المطلوبة للنشر التلقائي الآمن على Google Cloud Run.

---

## 1. إعداد مراقبة الجاهزية عبر UptimeRobot على `/api/health`

تم تصميم نقطة الفحص `GET /api/health` لتكون خفيفة وسريعة وتتحقق من اتصال قاعدة البيانات (Firestore) خلال مهلة قصيرة دون كشف أي مفاتيح أو مسارات داخلية أو تفاصيل أخطاء:
- عند جاهزية الخادم وقاعدة البيانات: يرجّع **`HTTP 200`** مع الحالة `"status": "ok"` و`"firestore": "ok"`.
- عند تعذّر الوصول إلى Firestore: يرجّع **`HTTP 503`** مع الحالة `"status": "degraded"` و`"firestore": "denied"`.

### خطوات الإعداد في UptimeRobot:
1. سجّل الدخول إلى لوحة **UptimeRobot** واضغط **Add New Monitor**.
2. اختر نوع المراقبة: **`HTTP(s)`** (أو **Keyword** إذا أردت التحقق من النص أيضاً).
3. في حقل **Friendly Name** أدخل: `Alaa Reklam Production Health`.
4. في حقل **URL (or IP)** أدخل رابط الإنتاج متبوعاً بـ `/api/health` (مثال: `https://YOUR_PRODUCTION_DOMAIN/api/health`).
5. اضبط **Monitoring Interval** على: **`5 minutes`**.
6. في حال اختيار مراقبة **Keyword**:
   - **Keyword**: `"firestore":"ok"` (أو `"status":"ok"`).
   - **Alert When**: `Keyword Not Exists`.
7. اربط جهات التنبيه (**Alert Contacts**): البريد الإلكتروني الرسمي وتيليجرام/ويب هوك الإدارة لتلقي إشعار فوري عند رجوع `503` أو انقطاع الخدمة.
8. فعّل خيار إرسال إشعار عند عودة الخدمة (**Send notifications when monitor goes back up**).

---

## 2. إعداد حماية الفرع الرئيسي (Branch Protection على `main`)

لضمان عدم وصول أي كود غير مفحوص أو مكسور إلى بيئة الإنتاج:
1. افتح مستودع المشروع على **GitHub** ثم انتقل إلى:
   **Settings → Branches → Branch protection rules** (أو **Rules → Rulesets**).
2. اضغط **Add branch protection rule** واكتب في **Branch name pattern**: `main`.
3. فعّل الخيارات التالية:
   - ✅ **Require a pull request before merging** (يُفضّل تفعيل **Require approvals** بموافقة واحدة على الأقل).
   - ✅ **Require status checks to pass before merging**.
   - ✅ **Require branches to be up to date before merging**.
   - في قائمة **Status checks that are required**، ابحث وأضف الفحص:
     **`Pre-Deploy Verification`**
     *(يطابق تماماً اسم الـ job في `.github/workflows/deploy.yml` والمشغّل لـ `npm run ci`)*.
   - ✅ **Do not allow bypassing the above settings** (تطبيق القاعدة حتى على مدراء المستودع).
   - ❌ اترك **Allow force pushes** و**Allow deletions** غير مفعّلين لحماية سجل النشر.
4. احفظ التغييرات عبر **Create / Save changes**.

---

## 3. أسماء الـ GitHub Secrets المطلوبة للنشر

تُضاف هذه الأسرار داخل المستودع من المسار:
**Settings → Secrets and variables → Actions → Repository secrets**

| اسم السر (Secret Name) | الغرض منه | ملاحظات أمان |
| :--- | :--- | :--- |
| `GCP_PROJECT_ID` | معرّف مشروع Google Cloud المستضاف عليه التطبيق وخدمة Cloud Run | يُكتب المعرّف الصحيح فقط ولا يُوضع في الكود المصدري |
| `GCP_SA_KEY` | ملف اعتماد JSON لحساب الخدمة (Service Account) المخوّل بالنشر على Cloud Run وArtifact Registry | يُمنح أقل صلاحيات لازمة فقط (`Cloud Run Admin`, `Service Account User`, `Storage/Artifact Registry`) ويُدوّر دورياً |
| `PRODUCTION_SITE_URL` | الرابط الأساسي لبيئة الإنتاج (مثال بدون `/` في النهاية) للتحقق التلقائي من `/api/health` بعد النشر | يُستخدم في خطوة *Post-Deploy Health Verification* بعد كل نشر |

> **تنبيه أمني:** لا تقم أبداً بوضع قيم هذه الأسرار أو أي مفاتيح API داخل ملفات المشروع أو سجل Git أو رسائل التنبيه. يتم جلب أسرار التشغيل الداخلية من خزنة البيئة الآمنة على السيرفر.

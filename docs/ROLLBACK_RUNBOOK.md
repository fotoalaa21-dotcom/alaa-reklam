# دليل التراجع السريع عن الإصدارات (Rollback Runbook)

يوضح هذا الدليل الخطوات العملية للرجوع الآمن والسريع إلى آخر إصدار مستقر في حال ظهور مشكلة بعد أي تحديث على **علاء ريكلام (Alaa Reklam)**.

---

## 1. معرفة الإصدار الحالي الذي يعمل الآن
تحقّق أولاً من رقم الإصدار الحالي عبر نقطة الفحص:
```bash
curl -s https://<YOUR-DOMAIN>/api/health
```
ستظهر نتيجة مثل:
```json
{
  "status": "ok",
  "firestore": "ok",
  "uptimeSec": 420,
  "release": "v2026.12.1",
  "timestamp": "..."
}
```

---

## 2. التراجع الفوري على Google Cloud Run (خلال أقل من 30 ثانية)
هذا أسرع حل لإعادة الموقع للعمل فوراً دون انتظار بناء جديد:

1. استعرض قائمة الإصدارات السابقة (Revisions):
```bash
gcloud run revisions list --service=alaa-reklam --region=europe-west2
```
2. وجّه 100% من الزوار فوراً إلى آخر إصدار مستقر (`<PREVIOUS_REVISION>`):
```bash
gcloud run services update-traffic alaa-reklam \
  --region=europe-west2 \
  --to-revisions=<PREVIOUS_REVISION>=100
```
3. تحقق من عودة الخدمة:
```bash
curl -s https://<YOUR-DOMAIN>/api/health
```

---

## 3. التراجع في الكود عبر Git (Code Rollback)
بعد استقرار الموقع، أعد الكود في المستودع بشكل نظيف دون حذف التاريخ:

- **للتراجع عن آخر Commit:**
```bash
git revert HEAD --no-edit
git push origin main
```
- **أو لإطلاق إصدار سابق محفوظ بوسم (Tag):**
```bash
git tag -l
git checkout v2026.12.0
```
ثم أعد تشغيل `npm run ci` للتأكد من نجاح جميع الاختبارات قبل النشر مجدداً.

---

## 4. استرجاع كتالوج المنتجات من النسخ الاحتياطية (Catalog Rollback)
النظام يحتفظ تلقائياً بنسخ احتياطية للمنتجات داخل مجموعة Firestore باسم `products_backups`:
- يمكن لمدير النظام (`super_admin`) استرجاع أي نسخة احتياطية سابقة عبر نقطة الـ API المحمية:
  - `POST /api/products/restore-backup` (مع Bearer Token لـ `super_admin` ومعرّف النسخة الاحتياطية `backupId`).

---

## 5. التراجع عن قواعد أمان Firestore (Firestore Rules Rollback)
في حال تسبب تعديل في `firestore.rules` برفض قراءة أو كتابة مشروعة:
1. استعد النسخة السابقة من الملف عبر Git:
```bash
git checkout HEAD~1 -- firestore.rules
```
2. أعد نشر القواعد فوراً عبر لوحة Firebase Console (تبويب **Firestore → Rules → Release history**) أو عبر أمر النشر:
```bash
firebase deploy --only firestore:rules
```

---

## 6. قائمة التحقق قبل كل نشر جديد (Release Hygiene)
- [ ] إنشاء وسم إصدار واضح قبل النشر: `git tag vYYYY.MM.N && git push origin vYYYY.MM.N`
- [ ] التأكد من اجتياز `npm run ci` بالكامل (Lint + Typecheck + Unit/Security/Observability + Build + Smoke).
- [ ] مراقبة `/api/health` و `/api/admin/observability` لمدة 10 دقائق بعد النشر.

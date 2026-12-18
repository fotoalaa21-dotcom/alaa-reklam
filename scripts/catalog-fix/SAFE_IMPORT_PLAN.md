# خطة الاستيراد الآمن للكتالوج إلى Firebase Firestore

## 1. أين تعمل الأداة الآن؟
تعمل الأداة محلياً بالكامل داخل مجلد `scripts/catalog-fix/` على نسخة مستقلة من البيانات (`staging/catalog_source_copy.json`)، ولا تلمس `Firebase` أو `Cloudinary` أو `server/data/catalog_snapshot.json` نهائياً.

## 2. مخرجات المرحلة المحلية (`scripts/catalog-fix/output/`)
- `catalog_test_5.json`: مقارنة قبل/بعد للـ 5 منتجات التجريبية (`AYVG`, `PRO-OPN`, `DEKOTA-5MM-SERIES`, `SHAWARMA-SOS-BOX`, `WIPE-LUX`).
- `catalog_staged_full.json`: النسخة التجريبية الكاملة للـ 477 منتجاً بعد تطبيق الإصلاحات الآمنة.
- `integrity_diff_report.json`: تقرير التحقق الآلي من سلامة الأسعار، المعرفات، الصور، التصنيفات، والمواصفات.
- `missing_fields_report.md` و `.json`: تقرير الحقول الناقصة التي تحتاج مدخلات من الإدارة دون تخمين.
- `long_names_review.md` و `.csv`: جدول الـ 62 اسماً طويلاً (الأصلي مقابل المقترح) للمراجعة قبل أي تعديل.
- `variants_arabic_review.csv`: جدول المتغيرات الـ 98 للمراجعة (مع تنبيه بخصوص قاعدة `shouldUseTurkishTechnicalVariantLabel`).
- `catalog_google_sheets_ready.csv`: نسخة جاهزة للرفع إلى **Google Sheets** بترميز UTF-8 BOM.

## 3. طريقة اختبار الـ 5 منتجات التجريبية محلياً
```bash
npx tsx scripts/catalog-fix/fix-catalog-local.ts
npx tsx scripts/catalog-fix/safe-import-plan.ts
```

## 4. خطة الاستيراد الآمن إلى Firestore (بعد موافقتك فقط)
1. أخذ نسخة احتياطية كاملة في Firestore (`products_backups`) قبل أي كتابة.
2. قراءة الوثائق المستهدفة من Firestore لحفظ حقول التكاليف والموردين داخل `variants`.
3. استخدام دالة المشروع الرسمية `saveProductsBatchToFirestore` (`firebaseService.ts` السطر `3450`) على دفعات من **25 منتجاً** مع `{ merge: true }` للحقول النصية فقط (`nameAr`, `nameTr`, `nameEn`, `descTr`, `expandedDescTr`).
4. دفع التحديث لكاش الخادم عبر `pushCatalogSnapshotToServer` (`POST /api/products/cache-snapshot`) ليصل للموقع فوراً.

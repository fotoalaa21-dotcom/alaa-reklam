## ملخص التغيير / Summary
- ما الذي يضيفه أو يصلحه هذا التحديث؟
- رابط المهمة في `BACKLOG.md` (إن وجد):

## نوع التغيير / Type of Change
- [ ] ميزة جديدة (Feature)
- [ ] إصلاح خطأ (Bug Fix)
- [ ] تحسين أمني (Security Hardening)
- [ ] تحسين أداء / واجهة (Performance / UI)
- [ ] تحديث بنية تحتية / CI-CD (DevOps)

## قائمة التحقق الإلزامية قبل الدمج / Mandatory Pre-Merge Review Checklist
- [ ] اجتاز جميع الاختبارات بنجاح (`npm run ci` يشمل `lint` + `typecheck` + `test:unit` + `build` + `test:smoke`).
- [ ] لا توجد أي مفاتيح API أو أسرار أو أرقام IBAN وهمية داخل الكود أو ملفات العميل.
- [ ] أي مسار API جديد محمي بالتحقق من الصلاحيات (RBAC / Auth) و Rate Limiting وفحص المدخلات.
- [ ] في حال تعديل `firestore.rules`، تم التحقق من الصلاحيات وتحديث `firebase-blueprint.json`.
- [ ] تم اختبار الواجهة على الموبايل و iPad والديسكتوب باللغتين العربية والتركية (RTL/LTR) دون تداخل.
- [ ] خطة التراجع (Rollback) واضحة عند حدوث أي مشكلة بعد النشر (راجع `docs/ROLLBACK_RUNBOOK.md`).

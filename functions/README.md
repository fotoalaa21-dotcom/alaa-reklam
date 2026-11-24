# 📲 دالة إشعارات واتساب التلقائية لتحديثات الطلبات (Firebase Cloud Functions)

تقوم هذه الدالة البرمجية (`onOrderStatusChanged`) بمراقبة مجموعة الطلبات `orders/{orderId}` في Firestore لحظياً وبشكل تلقائي. عند تغير حالة أي طلب (مثال: من **قيد المراجعة** إلى **قيد الإنتاج والطباعة** أو **تم التسليم بنجاح**)، تقوم الدالة فوراً بـ:
1. توليد رسالة واتساب احترافية ومخصصة باللغة العربية والتركية تحتوي على:
   - اسم العميل ورقم الطلب `#12345`
   - الحالة الجديدة المحدثة
   - ملخص المنتجات وقيمة الفاتورة
   - رقم بوليصة الشحن واسم شركة النقل (في حال الشحن والتسليم)
   - رابط متابعة حي ومباشر لتفاصيل التصميم والطلب
   - معلومات التواصل مع الدعم الفني
2. إرسال الإشعار فورياً عبر أحد مزودي خدمة واتساب:
   - **Meta WhatsApp Cloud API (الرسمي من فيسبوك)**
   - **UltraMsg API**
   - **Twilio WhatsApp API**
   - **Resend API (كبديل فوري وتنبيه بريدي فوري)**
3. تسجيل عملية الإرسال بدقة في سجل تدقيق الطلبات `order_audit_logs` وداخل وثيقة الطلب نفسه `orders/{orderId}`.

---

## 🚀 النشر إلى Firebase Cloud Functions (Deployment)

1. التوجه لمجلد functions وتثبيت الحزم:
```bash
cd functions
npm install
```

2. ضبط المتغيرات السرية لمزود الخدمة (Secret Environment Variables):
```bash
# خيار 1: Meta WhatsApp Cloud API
firebase functions:secrets:set WHATSAPP_ACCESS_TOKEN
firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID

# خيار 2: UltraMsg
firebase functions:config:set ultramsg.instance_id="YOUR_INSTANCE" ultramsg.token="YOUR_TOKEN"

# خيار 3: Twilio
firebase functions:config:set twilio.sid="YOUR_SID" twilio.token="YOUR_TOKEN" twilio.whatsapp_from="YOUR_NUMBER"

# خيار 4: Resend API (مفعل تلقائياً كبديل فوري)
firebase functions:secrets:set RESEND_API_KEY
```

3. نشر الدالة إلى السحابة:
```bash
firebase deploy --only functions
```

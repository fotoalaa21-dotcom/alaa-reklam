import React, { useState, useEffect } from 'react';
import { Lang } from '../types';
import { resolveCloudinaryCatalogUrl } from '../utils/productImageHelper';
import { authFetch } from '../utils/authFetch';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { AdminProjectImagesArchiver } from './AdminProjectImagesArchiver';

interface AdminBrandStudioProps {
  lang: Lang;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface BrandAssetItem {
  id: string;
  productId?: string;
  section: 'print_paper' | 'display_flags' | 'banners' | 'catalog' | 'logos';
  titleAr: string;
  titleTr: string;
  subtitleAr: string;
  subtitleTr: string;
  usageAr: string;
  usageTr: string;
  imageUrl: string;
  downloadName: string;
  surfaceBg: string;
  badgeAr: string;
  badgeTr: string;
  liveInStore?: boolean;
}

const ALL_BRAND_ASSETS: BrandAssetItem[] = [
  // --- SECTION 4 SLIDE 2: ALAA REKLAM MATBAA EXACT HOUSE SPECIMENS (BATCH D — BAGS, SHIPPING & COFFEE DOYPACK) ---
  {
    id: 'alaa_pkg_karton_canta_horizontal',
    productId: 'CAN16-SERIES',
    section: 'catalog',
    titleAr: 'حقيبة كرتون أفقية عريضة بحبل قطني — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Yatay Geniş Lüks Karton Çanta — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس الحقيبة الأفقية العريضة بحبال بنفسجية وبطانة علوية بنفسجية مطبوعة باسم ALAA REKLAM MATBAA والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı yatay geniş ipli karton çantanın ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لحقائب الكرتون الأفقية CAN16 / CAN17 / CAN18',
    usageTr: 'Yatay karton çanta serileri 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_karton_canta_horizontal.jpg',
    downloadName: 'ALAA_House_Karton_Canta_Horizontal.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_kargo_poseti',
    productId: 'KARGO-POSETI',
    section: 'catalog',
    titleAr: 'أكياس شحن تجارة إلكترونية لاصقة — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Baskılı Kargo Poşeti — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس كيس الشحن اللاصق بشريط الإغلاق الأحمر بجانب قارئ الباركود مطبوع بهوية ALAA REKLAM MATBAA والـ QR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı kendinden yapışkanlı kargo poşetinin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KARGO-POSETI',
    usageTr: 'KARGO-POSETI ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_kargo_poseti.jpg',
    downloadName: 'ALAA_House_Kargo_Poseti.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_nylon_poset',
    productId: 'POSET-NY',
    section: 'catalog',
    titleAr: 'أكياس نايلون متاجر بقبضة يد مقواة — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Takviyeli Mağaza Poşeti — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس كيس النايلون اللامع السميك بقبضة مقواة مطبوع باسم ALAA REKLAM MATBAA مع كيس مطوي وQR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı takviyeli el geçme mağaza poşetinin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج POSET-NY / BAG-NYLON',
    usageTr: 'POSET-NY / BAG-NYLON 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_nylon_poset.jpg',
    downloadName: 'ALAA_House_Nylon_Store_Bag.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_doypack_coffee',
    productId: 'KAHVE-PK',
    section: 'catalog',
    titleAr: 'أكياس قهوة دويباك بسحاب وصمام هواء — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Kilitli & Valfli Kahve Doypack — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس كيس القهوة دويباك المطفي بسحاب وصمام هواء بجانب فنجان الإسبريسو مطبوع بهوية ALAA REKLAM MATBAA وQR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı kilitli ve valfli kahve doypack poşetinin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KAHVE-PK / BAG-POUCH',
    usageTr: 'KAHVE-PK / BAG-POUCH 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_doypack_coffee.jpg',
    downloadName: 'ALAA_House_Coffee_Doypack.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },

  // --- SECTION 4 SLIDE 2: ALAA REKLAM MATBAA EXACT HOUSE SPECIMENS (BATCH C — 6 BOXES, COASTER & VERTICAL BAG) ---
  {
    id: 'alaa_pkg_coaster',
    productId: 'COASTER',
    section: 'catalog',
    titleAr: 'قواعد كاسات كرتون ماص 1.5mm — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Kare Bardak Altlığı (Coaster) — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس قواعد الكاسات الكرتونية السميكة الماصة للسوائل مطبوعة بهوية ALAA REKLAM MATBAA والرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı 1.5mm sıvı emici kare bardak altlığının ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج COASTER',
    usageTr: 'COASTER ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_coaster.jpg',
    downloadName: 'ALAA_House_Coaster.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_mini_lokum_box',
    productId: 'KUTU-LOKUM-50',
    section: 'catalog',
    titleAr: 'علب حلقوم وضيافة ميني صغيرة — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Mini Lokum & İkram Kutusu — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس علبة الحلقوم الميني الصغيرة بجانب فنجان القهوة مطبوعة باسم ALAA REKLAM MATBAA والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı mini lokum ve ikram kutusunun ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتجات KUTU-LOKUM-50 و KAHKE',
    usageTr: 'KUTU-LOKUM-50 & KAHKE ürünleri 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_mini_lokum_box.jpg',
    downloadName: 'ALAA_House_Mini_Lokum_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_kt_small',
    productId: 'KT1',
    section: 'catalog',
    titleAr: 'علب منتجات صغيرة KT1–KT3 — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Küçük Boy Ürün Kutusu (KT1–KT3) — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس العلبة الطولية الصغيرة 350gr بريستول بجانب عبوة السيروم مطبوعة باسم ALAA REKLAM MATBAA والباركود والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı küçük boy KT1-KT3 ürün kutusunun ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لعلب المقاسات الصغيرة KT1 - KT3',
    usageTr: 'KT1 - KT3 kutuları 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_kt_small.jpg',
    downloadName: 'ALAA_House_KT_Small_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_kt_medium',
    productId: 'KT5',
    section: 'catalog',
    titleAr: 'علب منتجات متوسطة KT4–KT8 — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Orta Boy Ürün Kutusu (KT4–KT8) — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس العلبة المتوسطة 350gr بريستول مفتوحة ومغلقة بجانب الشمعة مطبوعة باسم ALAA REKLAM MATBAA والباركود والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı orta boy KT4-KT8 ürün kutusunun ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لعلب المقاسات المتوسطة KT4 - KT8 و BOX-CARTON',
    usageTr: 'KT4 - KT8 & BOX-CARTON 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_kt_medium.jpg',
    downloadName: 'ALAA_House_KT_Medium_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_kt_large',
    productId: 'KT11',
    section: 'catalog',
    titleAr: 'علب منتجات كبيرة عريضة KT9–KT14 — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Büyük Boy Ürün Kutusu (KT9–KT14) — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس العلبة الكبيرة العريضة 400gr للملابس والهدايا مطبوعة بهوية ALAA REKLAM MATBAA والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı büyük boy KT9-KT14 hediye kutusunun ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لعلب المقاسات الكبيرة KT9 - KT14 و BOX-CUSTOM',
    usageTr: 'KT9 - KT14 & BOX-CUSTOM 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_kt_large.jpg',
    downloadName: 'ALAA_House_KT_Large_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_karton_canta_vertical',
    productId: 'PAPER-BAG',
    section: 'catalog',
    titleAr: 'حقيبة كرتون عمودية بحبل قطني — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Dikey İpli Lüks Karton Çanta — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس الحقيبة الكرتونية العمودية بحبال بنفسجية وكسرة جانبية مطبوعة باسم ALAA REKLAM MATBAA والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı dikey ipli karton çantanın ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج PAPER-BAG وحقائب الكرتون العمودية CAN*',
    usageTr: 'PAPER-BAG & dikey CAN* çantalar 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_karton_canta_vertical.jpg',
    downloadName: 'ALAA_House_Karton_Canta_Vertical.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },

  // --- SECTION 4 SLIDE 2: ALAA REKLAM MATBAA EXACT HOUSE SPECIMENS (BATCH B — 6 HORECA PRODUCTS) ---
  {
    id: 'alaa_pkg_cup_carrier',
    productId: 'BARDAK-TUTUCU',
    section: 'catalog',
    titleAr: 'حامل أكواب ثنائي بيد علوية — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: '2\'li Karton Bardak Taşıyıcı — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس حامل الأكواب الثنائي وهو يحمل كوبين قهوة مطبوع باسم ALAA REKLAM MATBAA مع الرقم والـ QR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı 2\'li karton bardak taşıyıcının ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج BARDAK-TUTUCU',
    usageTr: 'BARDAK-TUTUCU ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_cup_carrier.jpg',
    downloadName: 'ALAA_House_Cup_Carrier.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_cutlery_pouch',
    productId: 'CATAL-KILIF',
    section: 'catalog',
    titleAr: 'جراب ملاعق وشوك ورقي — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Çatal Bıçak Kılıfı — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس الجراب الطولي للملاعق والشوك وبداخله شوكة وسكين ومنديل مطبوع بهوية ALAA REKLAM MATBAA مع QR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı çatal bıçak kılıfının ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج CATAL-KILIF',
    usageTr: 'CATAL-KILIF ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_cutlery_pouch.jpg',
    downloadName: 'ALAA_House_Cutlery_Pouch.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_placemat_white',
    productId: 'SERVIS-2840-KUSE-SERIES',
    section: 'catalog',
    titleAr: 'مفرش طاولة أبيض وكوشيه — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Beyaz/Kuşe Amerikan Servis — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس مفرش الطاولة الأبيض كامل المقاس أسفل الطبق والشوكة والسكين مطبوع باسم ALAA REKLAM MATBAA وQR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı beyaz/kuşe Amerikan servisin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لسلاسل مفارش الطاولة البيضاء والكوشيه',
    usageTr: 'Tüm beyaz/kuşe Amerikan Servis serileri 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_placemat_white.jpg',
    downloadName: 'ALAA_House_Placemat_White.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_placemat_kraft',
    productId: 'SERVIS-3449-KRAFT-SERIES',
    section: 'catalog',
    titleAr: 'مفرش طاولة كرافت بني طبيعي — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Kraft Amerikan Servis — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس مفرش الطاولة الكرافت العريض مطبوع بلونين باسم ALAA REKLAM MATBAA مع الرقم والـ QR — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı kahverengi kraft Amerikan servisin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمفارش الطاولة الكرافت',
    usageTr: 'Kraft Amerikan Servis serisi 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_placemat_kraft.jpg',
    downloadName: 'ALAA_House_Placemat_Kraft.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_sandwich_paper',
    productId: 'SANDWICH-PP',
    section: 'catalog',
    titleAr: 'ورق لف سندويش وشاورما غذائي — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Yağlı Sandviç & Dürüm Kağıdı — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس ورق السولفيت العازل للزيوت يلف سندويشاً ساخناً بنمط شعار ALAA REKLAM MATBAA — يظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı yağlı sülfit dürüm kağıdının ALAA REKLAM MATBAA desenli 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج SANDWICH-PP / WAX-PAPER',
    usageTr: 'SANDWICH-PP / WAX-PAPER ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_sandwich_paper.jpg',
    downloadName: 'ALAA_House_Sandwich_Paper.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_stick_sugar',
    productId: 'STICK-SEKER',
    section: 'catalog',
    titleAr: 'أصابع سكر أبيض وكرافت — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Baskılı Stick Şeker — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس أصابع السكر النحيفة البيضاء والكرافت بجانب فنجان القهوة التركية مطبوعة باسم ALAA REKLAM MATBAA وQR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı beyaz ve kraft stick şekerlerin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج STICK-SEKER / STICK-SUGAR',
    usageTr: 'STICK-SEKER ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_stick_sugar.jpg',
    downloadName: 'ALAA_House_Stick_Sugar.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },

  // --- SECTION 4 SLIDE 2: ALAA REKLAM MATBAA EXACT HOUSE SPECIMENS (BATCH A — 6 CORE PACKAGING PRODUCTS) ---
  {
    id: 'alaa_pkg_pizza_box',
    productId: 'Pizza',
    section: 'catalog',
    titleAr: 'علبة بيتزا E-Dalga — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Oluklu Pizza Kutusu — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس علبة البيتزا المضلعة بفتحات التهوية مطبوعة بهوية ALAA REKLAM MATBAA (البنفسجي الملكي والبرتقالي) مع الرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı E-dalga oluklu pizza kutusunun ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج Pizza',
    usageTr: 'Pizza ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_pizza_box.jpg',
    downloadName: 'ALAA_House_Pizza_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_burger_fries',
    productId: 'Patates',
    section: 'catalog',
    titleAr: 'علب برجر وبطاطس — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Hamburger & Patates Kutusu — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس علبة البرجر وعلبة البطاطس الكرتونية مطبوعة بهوية ALAA REKLAM MATBAA مع الرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Aynı hamburger ve patates kutularının ALAA REKLAM MATBAA logolu 2. galeri numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج Patates',
    usageTr: 'Patates ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_burger_fries.jpg',
    downloadName: 'ALAA_House_Burger_Fries.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_paper_cup',
    productId: 'BARDAK',
    section: 'catalog',
    titleAr: 'أكواب قهوة كرتون 3 مقاسات — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Baskılı Karton Bardak — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس الأكواب الكرتونية بالمقاسات الثلاثة مطبوعة بشعار ALAA REKLAM MATBAA والرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: '3 boy karton bardağın ALAA REKLAM MATBAA logolu 2. galeri numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج BARDAK / CUP',
    usageTr: 'BARDAK / CUP ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_paper_cup.jpg',
    downloadName: 'ALAA_House_Paper_Cups.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_pet_cup',
    productId: 'PET-BARDAK',
    section: 'catalog',
    titleAr: 'كاسات PET شفافة بغطاء قبة — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Şeffaf PET Bardak — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس كاسات PET الشفافة بالطباعة المباشرة عليها باسم ALAA REKLAM MATBAA والرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Bombeli kapaklı şeffaf PET bardağın ALAA REKLAM MATBAA logolu 2. galeri numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج PET-BARDAK',
    usageTr: 'PET-BARDAK ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_pet_cup.jpg',
    downloadName: 'ALAA_House_PET_Cups.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_wet_wipes',
    productId: 'IM-610-C-SERIES',
    section: 'catalog',
    titleAr: 'مناديل معطرة تريبلكس — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Baskılı Islak Mendil — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس المناديل المعطرة بتغليف التريبلكس المكبوس حرارياً مطبوعة بهوية ALAA REKLAM MATBAA مع الرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Triplex ıslak mendillerin ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لجميع سلاسل المناديل المعطرة (IM-* / WIPES)',
    usageTr: 'Tüm Islak Mendil serileri 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_wet_wipes.jpg',
    downloadName: 'ALAA_House_Wet_Wipes.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_pkg_kraft_bag',
    productId: 'KRAFT-BAG',
    section: 'catalog',
    titleAr: 'أكياس ورق كرافت بني 90gr — نسخة مطبعتنا ALAA REKLAM MATBAA (الصورة الثانية)',
    titleTr: 'Kraft Kağıt Çanta — ALAA REKLAM MATBAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس كيس الكرافت البني الطبيعي بيد مجدولة مطبوع بلونين بشعار ALAA REKLAM MATBAA والرقم والـ QR — تظهر كصورة ثانية في المعرض',
    subtitleTr: 'Doğal kahverengi kraft çantanın ALAA REKLAM MATBAA logolu 2. galeri kurumsal numunesi',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KRAFT-BAG / BAG-KRAFT',
    usageTr: 'KRAFT-BAG ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/packaging/alaa_pkg_kraft_bag.jpg',
    downloadName: 'ALAA_House_Kraft_Bag.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },

  // --- SECTION 4: PACKAGING, BOXES & HORECA (AMBALAJ, KUTU & RESTORAN — BATCH 4: BAGS, SHIPPING, COFFEE & TAPE) ---
  {
    id: 'prod_pkg_karton_canta_horizontal',
    productId: 'CAN16-SERIES',
    section: 'catalog',
    titleAr: 'حقائب كرتون فاخرة أفقية عريضة بحبل قطني (Yatay Geniş Lüks Karton Çanta)',
    titleTr: 'Yatay Geniş İpli Lüks Karton Çanta (250gr Mat Selefonlu)',
    subtitleAr: 'نموذج أحذية وجلديات واقعي (Mira Shoes & Leather) يُبرز العرض الأفقي الواسع للحقيبة بجانب علبة حذاء ووشاح مع الطباعة الجانبية وQR',
    subtitleTr: 'Ayakkabı kutusu yanında gerçek yatay geniş oran, kalın örgü kordon sap ve yan körük QR baskısı',
    usageAr: 'مربوط بحقائب الكرتون الأفقية CAN16 / CAN17 / CAN18 / S16–S18',
    usageTr: 'Tüm yatay karton çanta serilerine (CAN16-18) bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_karton_canta_horizontal.jpg',
    downloadName: 'ALAA_Packaging_Karton_Canta_Horizontal.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'حقيبة أفقية بمقاس حقيقي ★',
    badgeTr: 'Yatay Karton Çanta ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_kargo_poseti',
    productId: 'KARGO-POSETI',
    section: 'catalog',
    titleAr: 'أكياس شحن تجارة إلكترونية لاصقة ومطبوعة (Baskılı Cepli Kargo Poşeti)',
    titleTr: 'Baskılı Kendinden Yapışkanlı E-Ticaret Kargo Poşeti',
    subtitleAr: 'نموذج متجر إلكتروني واقعي (Kuva Wear) يُظهر شريط اللصق الأحمر العازل وبطانة الأمان الداخلية الرمادية مع كيس مغلق بجانب قارئ الباركود',
    subtitleTr: 'Kırmızı silikon yapışkan bant, iç güvenlik katmanı ve barkod okuyucu yanında gerçek kargo poşeti',
    usageAr: 'مربوط 1-لـ-1 بأكياس الشحن KARGO-POSETI',
    usageTr: 'KARGO-POSETI ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_kargo_poseti.jpg',
    downloadName: 'ALAA_Packaging_Kargo_Poseti.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف شحن حقيقي 100% ★',
    badgeTr: 'Gerçek Kargo Poşeti ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_nylon_poset',
    productId: 'POSET-NY',
    section: 'catalog',
    titleAr: 'أكياس نايلون مطبوعة للمتاجر بقبضة يد مقواة (El Geçme Takviyeli Naylon Mağaza Poşeti)',
    titleTr: 'Baskılı El Geçme Takviyeli Mağaza Poşeti (LDPE)',
    subtitleAr: 'نموذج صيدلية ومتجر تجميل واقعي (Nova Pharma & Dermo) يُظهر سماكة النايلون الأبيض اللامع ومقبض اليد المقوى بالحرارة مع كيس مطوي وQR',
    subtitleTr: 'Isıl takviyeli el geçme sap, parlak kalın LDPE doku ve çift yön ticari baskı',
    usageAr: 'مربوط بأكياس النايلون للمتاجر POSET-NY و BAG-NYLON',
    usageTr: 'POSET-NY & BAG-NYLON ürünlerine bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_nylon_poset.jpg',
    downloadName: 'ALAA_Packaging_Nylon_Store_Bag.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف متاجر حقيقي 100% ★',
    badgeTr: 'Gerçek Mağaza Poşeti ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_doypack_coffee',
    productId: 'KAHVE-PK',
    section: 'catalog',
    titleAr: 'أكياس قهوة ومكسرات دويباك بسحاب وصمام هواء (Kilitli ve Valfli Kahve Doypack Poşeti)',
    titleTr: 'Kilitli ve Valfli Kahve / Kuruyemiş Doypack Ambalajı',
    subtitleAr: 'نموذج محمصة قهوة واقعي (Barista Craft Roastery) يُظهر صمام التفريغ الدائري والسحاب العلوي والقاعدة القائمة بجانب فنجان إسبريسو وحبوب البن',
    subtitleTr: 'Tek yönlü hava valfi, üst fermuar kilidi, açma çentiği ve arka bilgi etiketiyle gerçek kahve doypack',
    usageAr: 'مربوط بأكياس القهوة والمكسرات KAHVE-PK و BAG-POUCH',
    usageTr: 'KAHVE-PK & BAG-POUCH ürünlerine bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_doypack_coffee.jpg',
    downloadName: 'ALAA_Packaging_Coffee_Doypack.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف قهوة حقيقي 100% ★',
    badgeTr: 'Gerçek Kahve Doypack ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_pelur_paper',
    productId: 'PELUR',
    section: 'catalog',
    titleAr: 'ورق لف الهدايا بيلور حريري شبه شفاف مطبوع بالشعار (Baskılı Pelur Kağıdı — 20gr)',
    titleTr: 'Logolu Baskılı Pelur Sargı Kağıdı (20gr Yarı Şeffaf)',
    subtitleAr: 'نموذج بوتيك واقعي (Laura Studio) يُظهر شفافية وخفة ورق البيلور المطبوع بنمط الشعار المتكرر وهو يغلف وشاحاً داخل علبة هدايا',
    subtitleTr: '20gr ince yarı şeffaf doku, tekrar eden marka desenli pelur kağıdı ve kutu içi hediye sarımı',
    usageAr: 'مربوط 1-لـ-1 بمنتج PELUR',
    usageTr: 'PELUR ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_pelur_paper.jpg',
    downloadName: 'ALAA_Packaging_Pelur_Tissue_Paper.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف هدايا حقيقي 100% ★',
    badgeTr: 'Gerçek Pelur Kağıdı ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_koli_bandi',
    productId: 'TAPE',
    section: 'catalog',
    titleAr: 'شريط لاصق مطبوع بشعار الشركة للطرود والكراتين (Baskılı Koli Bandı — 45mm)',
    titleTr: 'Logolu Baskılı Koli Bandı (45mm x 100m BOPP)',
    subtitleAr: 'نموذج شحن وسيراميك واقعي (Anatolia Seramik) يعرض 3 بكرات شريط لاصق لامع بجانب كرتونة شحن مغلقة بنفس الشريط المطبوع بالهاتف والـ QR',
    subtitleTr: '3 adet baskılı koli bandı rulosu ve aynı bantla mühürlenmiş oluklu kargo kolisi — net flekso baskı',
    usageAr: 'مربوط بمنتجات الشريط اللاصق TAPE و PKG-TAPE و KOLI-BANDI',
    usageTr: 'TAPE / PKG-TAPE / KOLI-BANDI ürünlerine bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_koli_bandi.jpg',
    downloadName: 'ALAA_Packaging_Printed_Packing_Tape.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف شحن حقيقي 100% ★',
    badgeTr: 'Gerçek Koli Bandı ★',
    liveInStore: true,
  },

  // --- SECTION 4: PACKAGING, BOXES & HORECA (AMBALAJ, KUTU & RESTORAN — BATCH 3: SIZE-PROPORTIONED BOXES & BAGS) ---
  {
    id: 'prod_pkg_coaster',
    productId: 'COASTER',
    section: 'catalog',
    titleAr: 'قواعد كاسات كرتون ماص سميك 1.5mm مربعة (Baskılı Karton Bardak Altlığı — Coaster)',
    titleTr: 'Baskılı 1.5mm Sıvı Emici Kare Bardak Altlığı (Coaster)',
    subtitleAr: 'نموذج مقهى واقعي (Kafiro Coffee Roasters) يُظهر سماكة الكرتون الماص المسامي وحجمه المربع الدقيق تحت فنجان الكابتشينو مع الوجه الخلفي وQR',
    subtitleTr: '1.5mm kalın sıvı emici hamur kenarları, kahve fincanı altında gerçek 9x9cm oranı ve çift yön QR baskı',
    usageAr: 'مربوط 1-لـ-1 بمنتج COASTER',
    usageTr: 'COASTER ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_coaster.jpg',
    downloadName: 'ALAA_HoReCa_Coaster_Square.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف بمقاس حقيقي 100% ★',
    badgeTr: 'Gerçek Ölçü %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_mini_lokum_box',
    productId: 'KUTU-LOKUM-50',
    section: 'catalog',
    titleAr: 'علب حلقوم وضيافة ميني صغيرة 300gr بريستول (Mini Lokum & İkram Kutusu)',
    titleTr: 'Mini Baskılı Lokum & İkram Kutusu (300gr Gıda Bristol)',
    subtitleAr: 'نموذج محل حلويات واقعي (Hacı Zade Lokum) يبرز الحجم الصغير الميني بحجم راحة اليد بجانب فنجان القهوة التركية مع علبة مفتوحة بحلقوم الفستق',
    subtitleTr: 'Türk kahvesi fincanı yanında gerçek mini 8x8x4cm boyutu, beyaz bristol kenarları ve QR adres baskısı',
    usageAr: 'مربوط بمنتجات KUTU-LOKUM-50 و KAHKE',
    usageTr: 'KUTU-LOKUM-50 & KAHKE ürünlerine bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_mini_lokum_box.jpg',
    downloadName: 'ALAA_Packaging_Mini_Lokum_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف بمقاس حقيقي 100% ★',
    badgeTr: 'Gerçek Ölçü %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_kt_small',
    productId: 'KT1',
    section: 'catalog',
    titleAr: 'علب منتجات صغيرة طولية 350gr بريستول — مقاسات KT1 إلى KT3 (Küçük Boy Ürün Kutusu)',
    titleTr: 'Küçük Boy Ürün Kutusu — KT1 / KT2 / KT3 (350gr Mat Bristol)',
    subtitleAr: 'نموذج سيروم ومستحضرات تجميل واقعي (Dermaflora Botanicals) بجانب عبوة سيروم 30ml لإظهار الحجم الصغير الدقيق مع الباركود والـ QR',
    subtitleTr: '30ml serum şişesi yanında gerçek küçük/ince KT1-KT3 kutu oranı, temiz beyaz bristol katlama ve QR',
    usageAr: 'مربوط تلقائياً بعلب المقاسات الصغيرة KT1 - KT3',
    usageTr: 'KT1 - KT3 küçük boy standart kutulara otomatik bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_kt_small.jpg',
    downloadName: 'ALAA_Packaging_KT_Small_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مقاس صغير KT1–KT3 ★',
    badgeTr: 'Küçük Boy KT1–KT3 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_kt_medium',
    productId: 'KT5',
    section: 'catalog',
    titleAr: 'علب منتجات متوسطة مربعة 350gr بريستول — مقاسات KT4 إلى KT8 (Orta Boy Ürün Kutusu)',
    titleTr: 'Orta Boy Ürün Kutusu — KT4 - KT8 (350gr Mat Bristol)',
    subtitleAr: 'نموذج شموع وعطور واقعي (Sola Home & Scent) مفتوحة ومغلقة بجانب علبة الشمعة الزجاجية لإظهار المقاس المتوسط الحقيقي وبطانة البريستول البيضاء',
    subtitleTr: 'Kokulu mum kavanozu yanında gerçek orta boy KT4-KT8 kutu ölçüsü, açık iç beyaz bristol ve QR barkod',
    usageAr: 'مربوط تلقائياً بعلب المقاسات المتوسطة KT4 - KT8 و BOX-CARTON',
    usageTr: 'KT4 - KT8 orta boy standart kutulara otomatik bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_kt_medium.jpg',
    downloadName: 'ALAA_Packaging_KT_Medium_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مقاس متوسط KT4–KT8 ★',
    badgeTr: 'Orta Boy KT4–KT8 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_kt_large',
    productId: 'KT11',
    section: 'catalog',
    titleAr: 'علب منتجات كبيرة عريضة 400gr للملابس والهدايا — مقاسات KT9 إلى KT14 (Büyük Boy Hediye Kutusu)',
    titleTr: 'Büyük Boy Tekstil & Hediye Kutusu — KT9 - KT14 (400gr Mat Bristol)',
    subtitleAr: 'نموذج بوتيك أزياء واقعي (Atelier Nora) بعلبة عريضة مفتوحة بداخلها شال وورق بيلور بجانب نظارة لإظهار المقاس الكبير الحقيقي للعلبة',
    subtitleTr: 'Şal ve pelur kağıdı ile gerçek büyük boy KT9-KT14 geniş kutu ölçeği, yan yüzey adres ve QR baskısı',
    usageAr: 'مربوط تلقائياً بعلب المقاسات الكبيرة KT9 - KT14 و BOX-CUSTOM',
    usageTr: 'KT9 - KT14 büyük boy standart kutulara otomatik bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_kt_large.jpg',
    downloadName: 'ALAA_Packaging_KT_Large_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مقاس كبير KT9–KT14 ★',
    badgeTr: 'Büyük Boy KT9–KT14 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_karton_canta_vertical',
    productId: 'PAPER-BAG',
    section: 'catalog',
    titleAr: 'حقائب كرتون فاخرة عمودية بحبل قطني 250gr بريستول (Dikey İpli Lüks Karton Çanta)',
    titleTr: 'Dikey İpli Lüks Karton Çanta (250gr Mat Selefonlu Bristol)',
    subtitleAr: 'نموذج بوتيك أزياء واقعي (Moda Vera Boutique) يُبرز الحبل القطني المجدول والكسرة الجانبية المطبوعة بالـ QR والهاتف بجانب ملابس وهاتف لبيان المقاس',
    subtitleTr: 'Örgü pamuk ip saplı, mat selefonlu dikey butik karton çanta — yan körükte adres, telefon ve QR',
    usageAr: 'مربوط بمنتج PAPER-BAG وسلسلة حقائب الكرتون العمودية CAN*',
    usageTr: 'PAPER-BAG ve CAN* dikey karton çanta serisine bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_karton_canta_vertical.jpg',
    downloadName: 'ALAA_Packaging_Karton_Canta_Vertical.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'حقيبة بوتيك فاخرة ★',
    badgeTr: 'Lüks Karton Çanta ★',
    liveInStore: true,
  },

  // --- SECTION 4: PACKAGING, BOXES & HORECA (AMBALAJ, KUTU & RESTORAN — BATCH 2: SIZE-PROPORTIONED HORECA) ---
  {
    id: 'prod_pkg_cup_carrier',
    productId: 'BARDAK-TUTUCU',
    section: 'catalog',
    titleAr: 'حامل أكواب قهوة كرتون ثنائي بيد علوية (2\'li Karton Bardak Taşıyıcı)',
    titleTr: '2\'li Baskılı Karton Bardak Taşıyıcı (Tutma Saplı)',
    subtitleAr: 'نموذج مقهى واقعي (Mona Coffee Roasters) يُظهر أبعاد الحامل الثنائي وهو يحمل كوبين ساخنين بشكل متوازن مع يد علوية وطباعة تجارية',
    subtitleTr: 'İki adet sıcak kahve bardağını dengeli taşıyan gerçek 2\'li karton taşıyıcı oranları ve ofset baskı',
    usageAr: 'مربوط 1-لـ-1 بمنتج BARDAK-TUTUCU',
    usageTr: 'BARDAK-TUTUCU ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_cup_carrier.jpg',
    downloadName: 'ALAA_HoReCa_Cup_Carrier_2li.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم بمقاس حقيقي ★',
    badgeTr: 'Gerçek Ölçü HoReCa ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_cutlery_pouch',
    productId: 'CATAL-KILIF',
    section: 'catalog',
    titleAr: 'جراب ملاعق وشوك ورقي مطبوع بمقاس طولي 7×25 (Baskılı Çatal Bıçak Kılıfı)',
    titleTr: 'Baskılı Çatal Bıçak Kılıfı (Peçeteli — 7x25cm Oran)',
    subtitleAr: 'نموذج مطعم أسماك واقعي (Boğaziçi Balık & Meze) يُبرز طول ونحافة الجراب الورقي الحقيقي وبداخله شوكة وسكين ومنديل بجانب الطبق',
    subtitleTr: 'Gerçek ince-uzun çatal bıçak kılıfı formu, içinde çatal-bıçak ve peçete ile masa üstü gerçek oran',
    usageAr: 'مربوط 1-لـ-1 بمنتج CATAL-KILIF',
    usageTr: 'CATAL-KILIF ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_cutlery_pouch.jpg',
    downloadName: 'ALAA_HoReCa_Cutlery_Pouch.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم بمقاس حقيقي ★',
    badgeTr: 'Gerçek Ölçü HoReCa ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_placemat_white',
    productId: 'SERVIS-2840-KUSE-SERIES',
    section: 'catalog',
    titleAr: 'مفارش طاولة مطاعم ورق أبيض وكوشيه مطبوعة (Baskılı Amerikan Servis — Beyaz/Kuşe)',
    titleTr: 'Baskılı Amerikan Servis (1. Hamur & Kuşe Beyaz Kağıt)',
    subtitleAr: 'نموذج مطعم واقعي (Galata Mutfağı) يُظهر مساحة المفرش الكاملة أسفل الطبق والشوكة والسكين وكوب الماء مع تصميم قائمة وQR',
    subtitleTr: 'Tabak, çatal-bıçak ve bardak altında gerçek genişliğini gösteren beyaz/kuşe Amerikan servis baskısı',
    usageAr: 'مربوط بسلاسل مفارش الطاولة البيضاء والكوشيه (SERVIS-*-80 / SERVIS-*-KUSE / SRV3)',
    usageTr: 'Tüm beyaz/kuşe Amerikan Servis serilerine bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_placemat_white.jpg',
    downloadName: 'ALAA_HoReCa_Placemat_White.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم بمقاس حقيقي ★',
    badgeTr: 'Gerçek Ölçü HoReCa ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_placemat_kraft',
    productId: 'SERVIS-3449-KRAFT-SERIES',
    section: 'catalog',
    titleAr: 'مفارش طاولة ورق كرافت بني طبيعي عريض للمطاعم (Kraft Amerikan Servis)',
    titleTr: 'Baskılı Kahverengi Kraft Amerikan Servis (Geniş Boy)',
    subtitleAr: 'نموذج ستيك هاوس واقعي (Smokehouse Steak & Burger) يُبرز المقاس العريض لمفرش الكرافت الطبيعي البني على طاولة خشبية داكنة',
    subtitleTr: 'Doğal kahverengi kraft dokusu ve geniş masa kaplama ölçüsüyle gerçek restoran Amerikan servisi',
    usageAr: 'مربوط 1-لـ-1 بسلسلة SERVIS-3449-KRAFT-SERIES',
    usageTr: 'SERVIS-3449-KRAFT-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_placemat_kraft.jpg',
    downloadName: 'ALAA_HoReCa_Placemat_Kraft.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم بمقاس حقيقي ★',
    badgeTr: 'Gerçek Ölçü HoReCa ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_sandwich_paper',
    productId: 'SANDWICH-PP',
    section: 'catalog',
    titleAr: 'ورق لف سندويش وشاورما غذائي عازل للزيوت مطبوع (Yağlı Sülfit Sandviç & Dürüm Kağıdı)',
    titleTr: 'Baskılı Yağlı Sandviç & Dürüm Kağıdı (Gıdaya Uygun Sülfit)',
    subtitleAr: 'نموذج مطعم شاورما ودونر واقعي (Usta Döner & Wrap) يُظهر السندويش الملفوف فعلياً بورق السولفيت المطبوع فوق ورقة مفتوحة بنمط الشعار',
    subtitleTr: 'Sarılmış sıcak dürüm ve altında açık sülfit kağıt ile gerçek yağ geçirmez baskılı ambalaj dokusu',
    usageAr: 'مربوط 1-لـ-1 بمنتج SANDWICH-PP',
    usageTr: 'SANDWICH-PP ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_sandwich_paper.jpg',
    downloadName: 'ALAA_HoReCa_Sandwich_Wrap_Paper.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم بمقاس حقيقي ★',
    badgeTr: 'Gerçek Ölçü HoReCa ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_stick_sugar',
    productId: 'STICK-SEKER',
    section: 'catalog',
    titleAr: 'أصابع سكر مطبوعة للمقاهي والمطاعم أبيض وكرافت (Baskılı Stick Şeker)',
    titleTr: 'Baskılı Stick Şeker (Beyaz & Kraft Kuşe Ambalaj)',
    subtitleAr: 'نموذج كافيه واقعي (Luna Cafe & Patisserie) يُظهر الحجم الدقيق لأصابع السكر النحيفة بجانب فنجان القهوة التركية مع الكبس الحراري',
    subtitleTr: 'Türk kahvesi fincanı yanında gerçek ince stick şeker ölçülerini gösteren beyaz ve kraft baskı',
    usageAr: 'مربوط 1-لـ-1 بمنتج STICK-SEKER',
    usageTr: 'STICK-SEKER ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_stick_sugar.jpg',
    downloadName: 'ALAA_HoReCa_Stick_Sugar.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم بمقاس حقيقي ★',
    badgeTr: 'Gerçek Ölçü HoReCa ★',
    liveInStore: true,
  },

  // --- SECTION 4: PACKAGING, BOXES & HORECA (AMBALAJ, KUTU & RESTORAN — BATCH 1) ---
  {
    id: 'prod_pkg_pizza_box',
    productId: 'Pizza',
    section: 'catalog',
    titleAr: 'علبة بيتزا كرتون مضلع E-Dalga بفتحات تهوية (Baskılı Oluklu Pizza Kutusu)',
    titleTr: 'Baskılı Oluklu Pizza Kutusu (E-Dalga Gıdaya Uygun)',
    subtitleAr: 'نموذج مطعم بيتزا واقعي (Napoli Taş Fırın Pizza) يُظهر طبقات الكرتون المضلع E-Dalga وفتحات البخار الجانبية وقفل الغطاء وQR',
    subtitleTr: 'Gerçek E-dalga oluklu mukavva kenarları, buhar delikleri ve 2 renk ticari ofset baskı — QR & iletişim',
    usageAr: 'مربوط 1-لـ-1 بمنتج Pizza',
    usageTr: 'Pizza ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_pizza_box.jpg',
    downloadName: 'ALAA_Packaging_Pizza_Box.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم حقيقي 100% ★',
    badgeTr: 'Gerçek HoReCa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_burger_fries',
    productId: 'Patates',
    section: 'catalog',
    titleAr: 'علب برجر وبطاطس كرتون غذائي عازل للزيوت 250gr (Hamburger & Patates Kutusu)',
    titleTr: 'Hamburger ve Patates Kızartması Kutusu (250gr Yağ Geçirmez)',
    subtitleAr: 'نموذج مطعم برجر واقعي (Craft Burger House) يُبرز طيّة علبة البرجر بقفل الإغلاق وعلبة البطاطس المطبوعة على كرتون غذائي مطفي',
    subtitleTr: '250gr gıdaya uygun mat karton hamburger kutusu ve patates kutusu — gerçek kilitli kesim ve QR',
    usageAr: 'مربوط 1-لـ-1 بمنتج Patates',
    usageTr: 'Patates ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_burger_fries.jpg',
    downloadName: 'ALAA_Packaging_Burger_Fries.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم حقيقي 100% ★',
    badgeTr: 'Gerçek HoReCa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_paper_cup',
    productId: 'BARDAK',
    section: 'catalog',
    titleAr: 'أكواب قهوة وشاي كرتون معزولة بشعار (Baskılı Karton Bardak)',
    titleTr: 'Baskılı Karton Bardak (7oz / 8oz / 12oz Sıcak İçecek)',
    subtitleAr: 'نموذج مقهى واقعي (Roast & Co. Coffee) يعرض 3 مقاسات متدرجة بأغطية سوداء وبيضاء وحافة شرب ملفوفة وطباعة واضحة مع QR',
    subtitleTr: '3 farklı boyutta sıcak içecek karton bardak, siyah-beyaz kapaklar ve net ofset baskı — QR & sosyal medya',
    usageAr: 'مربوط 1-لـ-1 بمنتج BARDAK',
    usageTr: 'BARDAK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_paper_cup.jpg',
    downloadName: 'ALAA_HoReCa_Paper_Coffee_Cup.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم حقيقي 100% ★',
    badgeTr: 'Gerçek HoReCa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_pet_cup',
    productId: 'PET-BARDAK',
    section: 'catalog',
    titleAr: 'كاسات بلاستيك شفافة كريستال بغطاء قبة للعصائر والآيس كوفي (Baskılı PET Bardak)',
    titleTr: 'Baskılı Şeffaf PET Bardak (Bombeli Kapaklı 12oz / 14oz)',
    subtitleAr: 'نموذج بار عصائر واقعي (Mint & Berry) يُظهر شفافية البلاستيك الكريستالي مع غطاء القبة والطباعة المباشرة على الكوب بدون ملصق',
    subtitleTr: 'Kristal şeffaf PET bardak, bombeli kapak ve doğrudan bardak üzerine net baskı — QR & logo',
    usageAr: 'مربوط 1-لـ-1 بمنتج PET-BARDAK',
    usageTr: 'PET-BARDAK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_pet_cup.jpg',
    downloadName: 'ALAA_HoReCa_PET_Iced_Cup.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم حقيقي 100% ★',
    badgeTr: 'Gerçek HoReCa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_wet_wipes',
    productId: 'IM-610-C-SERIES',
    section: 'catalog',
    titleAr: 'مناديل معطرة مطبوعة للمطاعم والمقاهي (Baskılı Islak Mendil — Triplex)',
    titleTr: 'Baskılı Restoran Islak Mendil (Triplex Ambalaj — Çok Renk)',
    subtitleAr: 'نموذج مطعم واقعي (Anadolu Ocakbaşı) يُظهر الكبس الحراري المحبب للأطراف وتغليف التريبلكس المعقم مع طباعة ملونة وQR',
    subtitleTr: 'Gerçek ısıl yapıştırma tırtıklı triplex ambalaj ve canlı CMYK restoran ıslak mendil baskısı',
    usageAr: 'مربوط بجميع سلاسل المناديل المعطرة (IM-* / OFFER-10K-SERIES / WIPE-LUX)',
    usageTr: 'Tüm Islak Mendil serilerine (IM-* / WIPE-LUX) bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_wet_wipes.jpg',
    downloadName: 'ALAA_HoReCa_Wet_Wipes.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم حقيقي 100% ★',
    badgeTr: 'Gerçek HoReCa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pkg_kraft_bag',
    productId: 'KRAFT-BAG',
    section: 'catalog',
    titleAr: 'أكياس ورق كرافت بني طبيعي بيد مجدولة 90gr (Burgu Saplı Kraft Torba)',
    titleTr: 'Burgu Saplı Kahverengi Kraft Torba (90gr Baskılı)',
    subtitleAr: 'نموذج مخبز وكافيه واقعي (Artisan Fırın & Pastane) يُبرز نسيج ورق الكرافت البني واليد المجدولة وثنيات الجوانب والطباعة التجارية',
    subtitleTr: 'Doğal 90gr kahverengi kraft kağıt doku, burgu sap, körüklü yan katlama ve 2 renk baskı',
    usageAr: 'مربوط 1-لـ-1 بمنتج KRAFT-BAG',
    usageTr: 'KRAFT-BAG ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/packaging/prod_pkg_kraft_bag.jpg',
    downloadName: 'ALAA_Packaging_Kraft_Bag.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'تغليف مطاعم حقيقي 100% ★',
    badgeTr: 'Gerçek HoReCa %100 ★',
    liveInStore: true,
  },

  // --- SECTION 2: PAPER & CORPORATE PRINTING (MATBAA & KARTVİZİT — 100% COMMERCIAL PRINT-HOUSE SPECIMENS) ---
  {
    id: 'prod_kart_mat_lak',
    productId: 'O-SEK-SVKBLK',
    section: 'print_paper',
    titleAr: 'كرت نافر بارز 3D + مات سلوفان + زوايا مدورة قياسية (Mat Selefon + Kabartma Lak + Oval Kesim)',
    titleTr: '700gr Mat Selefon + Oval Kesim + 3D Kabartma Lak Kartvizit',
    subtitleAr: 'نموذج عيادة أسنان واقعي (Dr. Melis Karahan) بحواف ورق أبيض طبيعية وزوايا مدورة قياسية وبروز 3D لامع ملموس مع الظلال بوجهين وQR',
    subtitleTr: 'Standart oval köşe, beyaz kağıt kenarı, kadife mat selefon ve belirgin 3D kabartma lak — çift yön',
    usageAr: 'مربوط بمنتجات الكروت النافرة (O-SEK-SVKBLK / O-COK / CYML4-CYML-YKBL / EKO-SEK)',
    usageTr: 'Kabartma Lak & Oval Kesim kartvizit ürünlerine bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_mat_lak.jpg?v=v5',
    downloadName: 'ALAA_Kartvizit_Kabartma_Oval.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مطبعي حقيقي 100% ★',
    badgeTr: 'Gerçek Matbaa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_kart_ozel_kesim',
    productId: 'S-COK-KKBL',
    section: 'print_paper',
    titleAr: 'كرت فيزيت قص خاص على شكل الشعار + مات + نافر (Özel Kesim + Kabartma Lak)',
    titleTr: '350gr Mat Selefon + Kabartma Lak + Özel Kesim Kartvizit',
    subtitleAr: 'نموذج واقعي (Zirve Tekstil) بقالب قص خاص يتبع انحناء الشعار وحواف ورق بيضاء نظيفة ولك نافر لامع على الشعار بوجهين وQR',
    subtitleTr: 'Gerçek özel bıçak kesim form, temiz beyaz kağıt kenarları ve kabartma laklı arma — çift yön',
    usageAr: 'مربوط بمنتجات القص الخاص (S-COK-KKBL / S-COK-KKBL-x2)',
    usageTr: 'Özel Kesim kartvizit ürünlerine (S-COK-KKBL) özel bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_ozel_kesim.jpg',
    downloadName: 'ALAA_Kartvizit_Ozel_Kesim.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'قص خاص حقيقي 100% ★',
    badgeTr: 'Gerçek Özel Kesim %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_kart_gold_foil',
    productId: 'AY-AYV',
    section: 'print_paper',
    titleAr: 'كرت ختم ذهبي حراري لامع كالمرآة + غوفره (Gerçek Sıcak Altın Yaldız + Gofre)',
    titleTr: 'Gerçek Sıcak Altın Yaldız Varak + Gofre Baskılı Kartvizit',
    subtitleAr: 'نموذج كافيه ومطعم فاخر (Pera Bistro) برقائق ذهب حراري عاكسة للضوء مع بروز غوفره وحواف ورق بيضاء مقصوصة بدقة بوجهين وQR',
    subtitleTr: 'Ayna parlaklığında gerçek sıcak altın varak yaldız + gofre kabartma ve temiz beyaz kenar — çift yön',
    usageAr: 'مربوط بمنتجات الختم الذهبي الحراري والغوفره (AY-AYV / AYVG)',
    usageTr: 'Altın Yaldız & Gofre ürünlerine (AY-AYV / AYVG) özel bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_gold_foil.jpg?v=v2',
    downloadName: 'ALAA_Kartvizit_Altin_Yaldiz_Gofre.jpg',
    surfaceBg: 'bg-stone-900',
    badgeAr: 'ذهب حراري عاكس 100% ★',
    badgeTr: 'Gerçek Altın Varak %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_kart_vip_multi',
    productId: 'VIP',
    section: 'print_paper',
    titleAr: 'كرت VIP فاخر متعدد التقنيات (مات سلوفان + ختم ذهبي حراري + نافر UV + قص خاص)',
    titleTr: 'VIP Çoklu Teknik Kartvizit (Mat Selefon + Altın Varak + Kabartma Lak + Özel Kesim)',
    subtitleAr: 'نموذج واقعي (Royal VIP Transfer) بحواف ورق أبيض طبيعية يجمع السلفان المطفي والختم الذهبي الحراري واللك النافر والقص المشطوف بوجهين وQR',
    subtitleTr: 'Temiz beyaz kenarlı gerçek VIP kartvizit: Mat selefon, sıcak altın varak, 3D kabartma lak ve özel kesim',
    usageAr: 'مربوط بمنتج VIP وواجهة قسم الكروت الرئيسية',
    usageTr: 'VIP ürününe ve Kartvizit vitrinine özel bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_vip_multi.jpg?v=v2',
    downloadName: 'ALAA_Kartvizit_VIP_Gercek.jpg',
    surfaceBg: 'bg-stone-900',
    badgeAr: 'VIP مطبعي حقيقي ★',
    badgeTr: 'Gerçek VIP Baskı ★',
    liveInStore: true,
  },
  {
    id: 'prod_kart_parlak',
    productId: 'CYP-YP',
    section: 'print_paper',
    titleAr: 'كرت فيزيت سلفان لامع زجاجي بألوان حية (Parlak Selefon)',
    titleTr: '350gr Parlak Selefon Çift Yön Kartvizit',
    subtitleAr: 'تصوير ماكرو (نموذج Vela Roastery) يُظهر انعكاس الضوء اللامع على السلفان الزجاجي والألوان المشبعة مع الوجهين وQR المنيو',
    subtitleTr: 'Canlı ofset renkler ve yüksek parlak selefon ışık yansıması — çift yön QR ve adresli gerçek numune',
    usageAr: 'مربوط بمنتجات السلفان اللامع (CYP-YP / NK-TYP)',
    usageTr: 'Parlak Selefon kartvizit ürünlerine (CYP-YP / NK-TYP) bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_parlak.jpg?v=v2',
    downloadName: 'ALAA_Kartvizit_Parlak_Selefon.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مطبعي حقيقي 100% ★',
    badgeTr: 'Gerçek Matbaa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_kart_fantazi_tuale',
    productId: 'F-SEK-FY',
    section: 'print_paper',
    titleAr: 'كرت فيزيت ورق فانتزي وتوال مقمش مقصوص بدقة (Fantazi Dokulu / İtalyan Tuale)',
    titleTr: '560gr Fantazi Dokulu / İtalyan Tuale Kağıt Kartvizit',
    subtitleAr: 'نموذج مكتب محاماة واقعي (Av. Kerem Yılmaz) بحواف مقصوصة بدقة واستقامة 100% وملمس كتان التوال المقمش داخل سطح الورق فقط بوجهين وQR',
    subtitleTr: 'Giyotin kesim keskin düz kenarlar, selefonsuz doğal dokulu İtalyan tuale kağıt yüzeyi — çift yön',
    usageAr: 'مربوط بمنتجات ورق الفانتزي والتوال (F-SEK-FY / FAN-FTY)',
    usageTr: 'Fantezi & Tuale kağıt ürünlerine (F-SEK-FY / FAN-FTY) bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_fantazi_tuale.jpg?v=v3',
    downloadName: 'ALAA_Kartvizit_Fantazi_Tuale.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مطبعي حقيقي 100% ★',
    badgeTr: 'Gerçek Matbaa %100 ★',
    liveInStore: true,
  },
  {
    id: 'prod_kart_sivamali_kalin',
    productId: 'TANK',
    section: 'print_paper',
    titleAr: 'كرت فيزيت تانك سميك 800gr بحواف ورق أبيض طبيعية (800gr Tank Sıvamalı Kalın)',
    titleTr: '800gr Tank Sıvamalı Kalın Kartvizit (Doğal Beyaz Bristol Kenar)',
    subtitleAr: 'نموذج شركة إنشاءات واقعي (Atlas İnşaat) من زاوية جانبية تبرز سماكة الـ 800 غرام الحقيقية بحواف ورق أبيض طبيعية مع لك نافر بوجهين وQR',
    subtitleTr: 'Doğal beyaz bristol kenarlı gerçek 800gr tank sıvama kalınlığı ve kabartma laklı logo — çift yön',
    usageAr: 'مربوط بمنتجات الكرت السميك (TANK / S-SEK-SVKBLA)',
    usageTr: 'TANK 800gr & 700gr kalın kartvizit ürünlerine bağlandı',
    imageUrl: '/assets/catalog/print/prod_kart_sivamali_kalin.jpg?v=v3',
    downloadName: 'ALAA_Kartvizit_Tank_800gr_WhiteEdge.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'سماكة حقيقية 800gr ★',
    badgeTr: 'Gerçek 800gr Kalınlık ★',
    liveInStore: true,
  },
  {
    id: 'prod_brosur_kirimli',
    productId: '115-A4-SERIES',
    section: 'print_paper',
    titleAr: 'بروشورات مطوية ثنائي وثلاثي وفلايرات إعلانية (Broşür ve El İlanı)',
    titleTr: 'Kırımlı Broşür (2-3 Kırım) ve El İlanı Baskı',
    subtitleAr: 'بروشورات مطوية قائمة بألوان بنفسجية ملكية وبرتقالية حية + فلايرات عروض جاهزة للتوزيع',
    subtitleTr: 'Canlı ofset baskılı kırımlı broşürler ve el ilanları — Online Sipariş & Hızlı Kargo',
    usageAr: 'مربوط 1-لـ-1 بمنتج 115-A4-SERIES وواجهة البروشورات',
    usageTr: '115-A4-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_brosur_kirimli.jpg',
    downloadName: 'ALAA_Brosur_ve_El_Ilani.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — ماكرو مطبوعات ★',
    badgeTr: 'Yeni — Makro Matbaa ★',
    liveInStore: true,
  },
  // --- UMBRELLA 3 CORPORATE PRINT BATCH 1 (6 FLAGSHIP CATEGORIES — STRICT 1-TO-1) ---
  {
    id: 'prod_print_cepli_dosya_vip',
    productId: 'DOSYA-LAK-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر النخبة للشركات VIP 350gr مات مع جيب ولك نافر (Cepli Sunum Dosyası)',
    titleTr: '350gr Mat Selefon + Kabartma Laklı Cepli Sunum Dosyası (22.5x31 cm)',
    subtitleAr: 'نموذج شركة معمارية (Mimara Yapı & Mimarlık) سلفان مات مخملي مع شعار لك نافر 3D وجيب داخلي مع فتحة كرت فيزيت',
    subtitleTr: 'Kadife mat selefon, 3D kabartma laklı logo ve kartvizit yuvalı iç cep — gerçek ofset numune',
    usageAr: 'مربوط 1-لـ-1 بمنتج DOSYA-LAK-SERIES (الفولدرات وحافظات العقود)',
    usageTr: 'DOSYA-LAK-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_print_cepli_dosya_vip.jpg',
    downloadName: 'ALAA_Cepli_Sunum_Dosyasi_VIP.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — المظلة 3 ★',
    badgeTr: 'Yeni — Matbaa ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_antetli_a4',
    productId: 'ANT4-PRT-4-0-1596',
    section: 'print_paper',
    titleAr: 'ورق المراسلات والترويسة الرسمي للشركات A4 أبيض 80gr (Antetli Kağıt)',
    titleTr: 'A4 80gr 1. Hamur Kurumsal Antetli Kağıt (21x29.7 cm)',
    subtitleAr: 'نموذج مكتب محاماة واستشارات (Boğaziçi Hukuk) ورق 80gr أبيض ناصع بطباعة أوفست دقيقة لترويسة الشركة والتذييل',
    subtitleTr: 'Temiz 80gr 1. hamur beyaz kağıt üzerine net ofset kurumsal başlık ve iletişim alt bilgisi',
    usageAr: 'مربوط 1-لـ-1 بمنتج ANT4-PRT-4-0-1596 (أوراق المراسلات والترويسة)',
    usageTr: 'ANT4-PRT-4-0-1596 ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_print_antetli_a4.jpg',
    downloadName: 'ALAA_Antetli_Kagit_A4.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — المظلة 3 ★',
    badgeTr: 'Yeni — Matbaa ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_diplomat_zarf',
    productId: 'Z2',
    section: 'print_paper',
    titleAr: 'ظرف المراسلات الدبلوماسي الفاخر للشركات ملون بالكامل 10.5×24 cm (Diplomat Zarf)',
    titleTr: '10.5x24 cm Renkli Kurumsal Diplomat Zarf (Silikonlu Bantlı)',
    subtitleAr: 'نموذج شركة لوجستية (Atlas Lojistik) ورق 110gr أبيض بطباعة CMYK كاملة مع QR ولصق سيليكوني خلفي',
    subtitleTr: '110gr 1. hamur kağıt, tam renkli CMYK ofset baskı, QR kod ve silikonlu yapışkan kapak',
    usageAr: 'مربوط 1-لـ-1 بمنتج Z2 (الأظرف الرسمية الدبلوماسية)',
    usageTr: 'Z2 ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_print_diplomat_zarf.jpg',
    downloadName: 'ALAA_Diplomat_Zarf_CMYK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — المظلة 3 ★',
    badgeTr: 'Yeni — Matbaa ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_otokopili_a5',
    productId: 'MAK-1420-SERIES',
    section: 'print_paper',
    titleAr: 'دفاتر فواتير وطلبات مكربنة A5 ذاتية النسخ مع ترقيم (Otokopili Makbuz)',
    titleTr: 'A5 (14x20 cm) Numaralı Otokopili Sipariş & Tahsilat Makbuzu',
    subtitleAr: 'دفتر مكربن 54gr مع خط تقطيع علوي وترقيم أحمر متسلسل يُظهر النسخة البيضاء الأصلية والصفراء والوردية',
    subtitleTr: 'Üstten perforajlı, kırmızı seri numaralı, beyaz-sarı-pembe çok nüshalı 54gr otokopili koçan',
    usageAr: 'مربوط 1-لـ-1 بمنتج MAK-1420-SERIES (دفاتر الفواتير المكربنة)',
    usageTr: 'MAK-1420-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_print_otokopili_a5.jpg',
    downloadName: 'ALAA_Otokopili_Makbuz_A5.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — المظلة 3 ★',
    badgeTr: 'Yeni — Matbaa ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_fridge_magnet',
    productId: 'MAG2',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد الترويجي اللامع للمطاعم والتوصيل 46×68 mm (Buzdolabı Magneti)',
    titleTr: '46x68 mm Oval Köşe Parlak Selefonlu Buzdolabı Magneti',
    subtitleAr: 'نموذج مطعم واقعي (Lezzet Kebap & Pide) مثبت على باب ثلاجة ستانلس مع لمعان السلفان ورمز QR للمنيو',
    subtitleTr: 'Paslanmaz buzdolabı üzerinde yüksek parlak selefonlu, oval köşeli ve QR menülü restoran magneti',
    usageAr: 'مربوط 1-لـ-1 بمنتج MAG2 (مغناطيس البراد)',
    usageTr: 'MAG2 ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_print_fridge_magnet.jpg',
    downloadName: 'ALAA_Buzdolabi_Magneti_46x68.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — المظلة 3 ★',
    badgeTr: 'Yeni — Matbaa ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_otomatik_kase',
    productId: 'DIK-KASE-M',
    section: 'print_paper',
    titleAr: 'ختم الشركات الرسمي القياسي الأوتوماتيكي 51×19 mm حبر ذاتي (Otomatik Firma Kaşesi)',
    titleTr: '51x19 mm Otomatik Kendinden Mürekkepli Firma Kaşesi (4 Satır)',
    subtitleAr: 'ختم أوتوماتيكي احترافي بجانب بصمة حبر أزرق فائقة الوضوح على ورق رسمي لاسم الشركة والرقم الضريبي',
    subtitleTr: 'Lazer kazımalı lastik, net mavi mürekkep baskısı ile kurumsal otomatik şirket kaşesi',
    usageAr: 'مربوط 1-لـ-1 بمنتج DIK-KASE-M (الأختام الأوتوماتيكية)',
    usageTr: 'DIK-KASE-M ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/print/prod_print_otomatik_kase.jpg',
    downloadName: 'ALAA_Otomatik_Firma_Kasesi_51x19.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — نموذج تجاري ★',
    badgeTr: '1. Fotoğraf — Ticari ★',
    liveInStore: true,
  },
  // --- UMBRELLA 3 CORPORATE PRINT BATCH 1 — SLIDE 2: ALAA REKLAM • MATBAA OFFICIAL HOUSE SPECIMENS ---
  {
    id: 'alaa_print_cepli_dosya_vip',
    productId: 'DOSYA-LAK-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر النخبة للشركات VIP 350gr — نسخة مطبعتنا ALAA REKLAM • MATBAA (الصورة الثانية)',
    titleTr: '350gr Mat & Kabartma Laklı Sunum Dosyası — ALAA REKLAM • MATBAA (2. Fotoğraf)',
    subtitleAr: 'نفس الفولدر بجيوب ولك نافر 3D بهوية ALAA REKLAM • MATBAA الملكية (البنفسجي والبرتقالي) مع كرت الشركة وبيانات مرسين',
    subtitleTr: 'Resmi ALAA REKLAM • MATBAA logosu, 3D kabartma lak ve Mersin iletişim bilgileriyle 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DOSYA-LAK-SERIES',
    usageTr: 'DOSYA-LAK-SERIES ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_cepli_dosya_vip.jpg',
    downloadName: 'ALAA_House_Cepli_Dosya_VIP.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_antetli_a4',
    productId: 'ANT4-PRT-4-0-1596',
    section: 'print_paper',
    titleAr: 'ورق المراسلات والترويسة A4 80gr — نسخة مطبعتنا ALAA REKLAM • MATBAA (الصورة الثانية)',
    titleTr: 'A4 80gr Antetli Kağıt — ALAA REKLAM • MATBAA (2. Fotoğraf)',
    subtitleAr: 'نفس ورق الترويسة الرسمي A4 بشعار ALAA REKLAM • MATBAA الرسمي وعنوان ديميرتاش مرسين ورمز QR',
    subtitleTr: 'Resmi ALAA REKLAM • MATBAA logosu, Mersin adresi ve QR koduyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج ANT4-PRT-4-0-1596',
    usageTr: 'ANT4-PRT-4-0-1596 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_antetli_a4.jpg',
    downloadName: 'ALAA_House_Antetli_A4.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_diplomat_zarf',
    productId: 'Z2',
    section: 'print_paper',
    titleAr: 'ظرف دبلوماسي ملون 10.5×24 cm — نسخة مطبعتنا ALAA REKLAM • MATBAA (الصورة الثانية)',
    titleTr: 'Renkli Diplomat Zarf 10.5x24 cm — ALAA REKLAM • MATBAA (2. Fotoğraf)',
    subtitleAr: 'نفس الظرف الدبلوماسي 110gr بشعار ALAA REKLAM • MATBAA وشريط الهوية البنفسجي والبرتقالي وQR',
    subtitleTr: 'Resmi ALAA REKLAM • MATBAA kurumsal şeridi, Mersin bilgisi ve QR koduyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج Z2',
    usageTr: 'Z2 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_diplomat_zarf.jpg',
    downloadName: 'ALAA_House_Diplomat_Zarf.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_otokopili_a5',
    productId: 'MAK-1420-SERIES',
    section: 'print_paper',
    titleAr: 'دفتر فواتير مكربن A5 مع ترقيم — نسخة مطبعتنا ALAA REKLAM • MATBAA (الصورة الثانية)',
    titleTr: 'A5 Numaralı Otokopili Makbuz — ALAA REKLAM • MATBAA (2. Fotoğraf)',
    subtitleAr: 'نفس الدفتر المكربن A5 بثلاث نسخ (أبيض/أصفر/وردي) وترقيم أحمر بشعار ALAA REKLAM • MATBAA الرسمي',
    subtitleTr: 'Resmi ALAA REKLAM • MATBAA başlıklı, kırmızı numaralı 3 nüshalı otokopili koçan 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MAK-1420-SERIES',
    usageTr: 'MAK-1420-SERIES ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_otokopili_a5.jpg',
    downloadName: 'ALAA_House_Otokopili_A5.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_fridge_magnet',
    productId: 'MAG2',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد اللامع 46×68 mm — نسخة مطبعتنا ALAA REKLAM • MATBAA (الصورة الثانية)',
    titleTr: '46x68 mm Parlak Buzdolabı Magneti — ALAA REKLAM • MATBAA (2. Fotoğraf)',
    subtitleAr: 'نفس مغناطيس البراد اللامع مثبت على الثلاجة بهوية ALAA REKLAM • MATBAA البنفسجية والبرتقالية وQR الموقع',
    subtitleTr: 'Resmi ALAA REKLAM • MATBAA kurumsal tasarımı ve QR koduyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MAG2',
    usageTr: 'MAG2 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_fridge_magnet.jpg',
    downloadName: 'ALAA_House_Fridge_Magnet.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_otomatik_kase',
    productId: 'DIK-KASE-M',
    section: 'print_paper',
    titleAr: 'ختم الشركات الأوتوماتيكي 51×19 mm — نسخة مطبعتنا ALAA REKLAM • MATBAA (الصورة الثانية)',
    titleTr: '51x19 mm Otomatik Firma Kaşesi — ALAA REKLAM • MATBAA (2. Fotoğraf)',
    subtitleAr: 'نفس الختم الأوتوماتيكي مع بصمة حبر رسمية واضحة باسم ALAA REKLAM • MATBAA وعنوان مرسين ورقم التواصل',
    subtitleTr: 'Resmi ALAA REKLAM • MATBAA Mersin adresli net mavi mühür baskısıyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DIK-KASE-M',
    usageTr: 'DIK-KASE-M ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_otomatik_kase.jpg',
    downloadName: 'ALAA_House_Otomatik_Kase.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  // --- UMBRELLA 3 CORPORATE PRINT BATCH 2 (3 PRODUCTS × 2 DESIGNS = 6 DUAL GALLERY PHOTOS) ---
  {
    id: 'prod_print_kapi_aski_hotel',
    productId: 'ASK1-KA2',
    section: 'print_paper',
    titleAr: 'كرت تعليق الغرف والفنادق الفاخر 10.5×24 cm مات ونافر (Kapı Askı Kartı)',
    titleTr: '10.5x24 cm Mat Selefon + Kabartma Laklı Otel Kapı Askı Kartı',
    subtitleAr: 'نموذج فندق فاخر (Sultan Suites Hotel) سلفان مات زمردي مع شعار نافر وQR على مقبض باب فندقي',
    subtitleTr: 'Zümrüt mat selefon, 3D kabartma lak ve QR kodlu lüks otel kapı askı kartı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج ASK1-KA2 (كروت تعليق الأبواب)',
    usageTr: 'ASK1-KA2 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kapi_aski_hotel.jpg',
    downloadName: 'ALAA_Kapi_Aski_Karti_Hotel.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — نموذج تجاري ★',
    badgeTr: '1. Fotoğraf — Ticari ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kapi_aski',
    productId: 'ASK1-KA2',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب 10.5×24 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '10.5x24 cm Kapı Askı Kartı — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس كرت تعليق الأبواب المات والنافر بشعار ALAA المحدّث النظيف (بدون تكرار) مع رقم مرسين وQR',
    subtitleTr: 'Temiz yenilenmiş ALAA logosu, +90 53 606 18 314 ve QR kodlu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج ASK1-KA2',
    usageTr: 'ASK1-KA2 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kapi_aski.jpg',
    downloadName: 'ALAA_House_Kapi_Aski_Karti.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kup_bloknot_cube',
    productId: 'KUP-BLOKNOT-SERIES',
    section: 'print_paper',
    titleAr: 'مكعب الملاحظات المكتبي الترويجي 250 ورقة 7.8×7.8 cm بعلبة مطبوعة (Küp Bloknot)',
    titleTr: '7.8x7.8 cm 250 Yaprak Kutulu Küp Bloknot (80gr 1. Hamur)',
    subtitleAr: 'نموذج شركة هندسية (Nova Mühendislik) مع علبة كرتون ملونة مقصوصة وطباعة شعار على أوراق الملاحظات',
    subtitleTr: 'Baskılı özel kesim kutulu ve iç yaprak logolu 250 yaprak küp bloknot (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج KUP-BLOKNOT-SERIES',
    usageTr: 'KUP-BLOKNOT-SERIES ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kup_bloknot_cube.jpg',
    downloadName: 'ALAA_Kup_Bloknot_Cube.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — نموذج تجاري ★',
    badgeTr: '1. Fotoğraf — Ticari ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kup_bloknot',
    productId: 'KUP-BLOKNOT-SERIES',
    section: 'print_paper',
    titleAr: 'مكعب الملاحظات المكتبي 250 ورقة — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '250 Yaprak Kutulu Küp Bloknot — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس مكعب الملاحظات بهوية ALAA البنفسجية والبرتقالية والشعار النظيف المحدّث مع QR على جانب العلبة',
    subtitleTr: 'Temiz yenilenmiş ALAA logosu, yan QR kod ve iç yaprak baskısıyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KUP-BLOKNOT-SERIES',
    usageTr: 'KUP-BLOKNOT-SERIES ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kup_bloknot.jpg',
    downloadName: 'ALAA_House_Kup_Bloknot.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_oto_kokusu_auto',
    productId: 'OK-68-O',
    section: 'print_paper',
    titleAr: 'معطر سيارة ترويجي 6×8 cm قص خاص على شكل شعارك (Oto Kokusu)',
    titleTr: '6x8 cm Özel Kesim Promosyon Oto Kokusu (Çift Yön Renkli)',
    subtitleAr: 'نموذج مركز عناية سيارات (Pro Detail) بخامة ورق قطني ماص سميك وحبل مطاطي معلق على مرآة السيارة',
    subtitleTr: 'Emici karton dokulu, özel kesim ve lastikli ipli oto kokusu (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج OK-68-O (معطرات السيارات)',
    usageTr: 'OK-68-O ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_oto_kokusu_auto.jpg',
    downloadName: 'ALAA_Oto_Kokusu_Auto.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — نموذج تجاري ★',
    badgeTr: '1. Fotoğraf — Ticari ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_oto_kokusu',
    productId: 'OK-68-O',
    section: 'print_paper',
    titleAr: 'معطر سيارة ترويجي 6×8 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '6x8 cm Özel Kesim Oto Kokusu — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس معطر السيارة بخامة الورق القطني السميك بشعار ALAA المحدّث النظيف ورقم التواصل والـ QR',
    subtitleTr: 'Temiz yenilenmiş ALAA logosu, telefon ve QR koduyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج OK-68-O',
    usageTr: 'OK-68-O ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_oto_kokusu.jpg',
    downloadName: 'ALAA_House_Oto_Kokusu.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  // --- CAT 10: FRIDGE MAGNETS (MAG1 DIE-CUT, MAG-56 5x6, MAG-68 WIDE LANDSCAPE MENU — DUAL GALLERY) ---
  {
    id: 'prod_print_magnet_mag1_diecut',
    productId: 'MAG1',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد الإبداعي بقص خاص على شكل شعارك 46×68 mm (Özel Kesim Magnet)',
    titleTr: '46x68 mm Özel Kontür Kesim Parlak Buzdolabı Magneti',
    subtitleAr: 'نموذج توصيل مياه (Toros Su) بقالب قص خاص على شكل قارورة/قطرة مياه وسلفان لامع وQR',
    subtitleTr: 'Damacana formunda gerçek özel kontür kesim, parlak selefon ve QR kodlu magnet (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MAG1 (قص خاص)',
    usageTr: 'MAG1 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_magnet_mag1_diecut.jpg',
    downloadName: 'ALAA_Magnet_MAG1_DieCut.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — قص خاص ★',
    badgeTr: '1. Fotoğraf — Özel Kesim ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_magnet_mag1',
    productId: 'MAG1',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد بقص خاص 46×68 mm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '46x68 mm Özel Kesim Magnet — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'قص خاص على شكل درع وتاج ملكي بهوية ALAA البنفسجية والبرتقالية والشعار النظيف وQR',
    subtitleTr: 'Taç formlu özel kontür kesim, temiz ALAA logosu ve QR koduyla 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MAG1',
    usageTr: 'MAG1 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_magnet_mag1.jpg',
    downloadName: 'ALAA_House_Magnet_MAG1.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_magnet_mag56_delivery',
    productId: 'MAG-56',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد الكبير لأرقام التوصيل 5×6 cm قص خاص لامع (MAG-56)',
    titleTr: '5x6 cm Özel Kesim Parlak Selefonlu Büyük Boy Servis Magneti',
    subtitleAr: 'نموذج صيانة وخدمات طوارئ 24/7 (Akdeniz Teknik) بمقاس 5×6 وقص علوي مقوّس وسلفان لامع',
    subtitleTr: '5x6 cm özel üst kavisli kesim, parlak selefon ve QR kodlu teknik servis magneti (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MAG-56',
    usageTr: 'MAG-56 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_magnet_mag56_delivery.jpg',
    downloadName: 'ALAA_Magnet_MAG56_Delivery.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — نموذج تجاري ★',
    badgeTr: '1. Fotoğraf — Ticari ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_magnet_mag56',
    productId: 'MAG-56',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد الكبير 5×6 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '5x6 cm Büyük Boy Magnet — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نفس المقاس 5×6 بقص علوي مقوّس بهوية ALAA النظيفة وخط الطلب السريع وQR الموقع',
    subtitleTr: '5x6 cm kavisli kesim, temiz ALAA logosu ve hızlı sipariş hattı ile 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MAG-56',
    usageTr: 'MAG-56 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_magnet_mag56.jpg',
    downloadName: 'ALAA_House_Magnet_MAG56.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_magnet_mag68_menu',
    productId: 'MAG-68',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد العريض لقوائم الطعام 6×8 cm عرضي لامع (MAG-68)',
    titleTr: '6x8 cm Yatay Geniş Menü Buzdolabı Magneti (Parlak Selefon)',
    subtitleAr: 'تصميم عرضي عريض لمنيو مطعم بيتزا وبرجر (Milano Pizza) بعمودين للوجبات ورقم التوصيل وQR',
    subtitleTr: 'Yatay 8x6 cm geniş formatlı iki sütunlu restoran menü magneti ve QR kod (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MAG-68 (عريض/عرضي)',
    usageTr: 'MAG-68 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_magnet_mag68_menu.jpg',
    downloadName: 'ALAA_Magnet_MAG68_Menu_Horizontal.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — عريض عرضي ★',
    badgeTr: '1. Fotoğraf — Yatay ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_magnet_mag68',
    productId: 'MAG-68',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد العريض 6×8 cm عرضي — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '6x8 cm Yatay Geniş Magnet — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'تصميم عرضي أنيق مقسوم لعمودين بشعار ALAA النظيف وقائمة خدمات المطبعة والـ QR',
    subtitleTr: 'Yatay geniş formatta temiz ALAA logosu, hizmet listesi ve QR kodlu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MAG-68',
    usageTr: 'MAG-68 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_magnet_mag68.jpg',
    downloadName: 'ALAA_House_Magnet_MAG68_Horizontal.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_magnet_mag1010_calendar',
    productId: 'MAG-1010',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد المربع الجامبو للتقويم 10×10 cm (MAG-1010)',
    titleTr: '10x10 cm Jumbo Kare Takvimli Buzdolabı Magneti',
    subtitleAr: 'نموذج تقويم 2026 لصيدلية/عيادة (Şifa Eczanesi) بمقاس مربع متساوي 10×10 سم وسلفان لامع — اكتمال قسم المغناطيس 100%',
    subtitleTr: '10x10 cm tam kare parlak selefonlu 2026 takvimli eczane magneti (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MAG-1010 (مربع 10×10)',
    usageTr: 'MAG-1010 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_magnet_mag1010_calendar.jpg',
    downloadName: 'ALAA_Magnet_MAG1010_Calendar_Square.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — مربع 10×10 ★',
    badgeTr: '1. Fotoğraf — 10x10 Kare ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_magnet_mag1010',
    productId: 'MAG-1010',
    section: 'print_paper',
    titleAr: 'مغناطيس البراد المربع الجامبو 10×10 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '10x10 cm Jumbo Kare Takvimli Magnet — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'تصميم مربع 10×10 بتقويم 2026 كامل بشعار ALAA النظيف البنفسجي والبرتقالي ورقم واتساب والـ QR',
    subtitleTr: '10x10 cm kare formatta temiz ALAA logosu, 2026 takvimi ve QR kodlu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MAG-1010',
    usageTr: 'MAG-1010 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_magnet_mag1010.jpg',
    downloadName: 'ALAA_House_Magnet_MAG1010_Square.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kapi_aski_ka1_glossy',
    productId: 'KA1',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب الدعائي الطولي 12×27 cm كوشيه لامع 130غ (KA1)',
    titleTr: '12x27 cm 130gr Parlak Kuşe Tanıtım Kapı Askısı',
    subtitleAr: 'نموذج دعاية توصيل للمنازل والعمارات بمقاس طولي رشيق 12×27 سم على ورق كوشيه 130غ لامع وفتحة تعليق علوية',
    subtitleTr: '12x27 cm ince uzun 130gr parlak kuşe kampanya kapı askısı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج KA1',
    usageTr: 'KA1 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kapi_aski_ka1_glossy.jpg',
    downloadName: 'ALAA_Kapi_Askisi_KA1_Glossy.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — طولي 12×27 ★',
    badgeTr: '1. Fotoğraf — 12x27 Parlak ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kapi_aski_ka1',
    productId: 'KA1',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب 12×27 cm لامع — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '12x27 cm Parlak Kapı Askısı — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'تصميم طولي 12×27 لامع بعروض الطباعة والدعاية من ALAA بشعارنا النظيف بدون تكرار وQR الموقع',
    subtitleTr: '12x27 cm parlak kuşe, temiz ALAA logosu ve kampanya vurgulu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KA1',
    usageTr: 'KA1 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kapi_aski_ka1.jpg',
    downloadName: 'ALAA_House_Kapi_Askisi_KA1.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kapi_aski_ask2_700gr',
    productId: 'ASK2-KA3',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب الملكي الفاخر 700 غرام سلفان مات + لاك بارز (ASK2-KA3)',
    titleTr: '10.5x24 cm 700gr Sıvamalı Mat Selefon + Kabartma Laklı VIP Kapı Askısı',
    subtitleAr: 'نموذج فندق فاخر بحافة بريستول بيضاء سميكة 700 غرام، سلفان مات مخملي، ولاك بارز لامع (Lütfen Rahatsız Etmeyiniz)',
    subtitleTr: '700gr kalın beyaz bristol kenarlı, mat selefon ve kabartma laklı VIP otel kapı askısı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج ASK2-KA3',
    usageTr: 'ASK2-KA3 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kapi_aski_ask2_700gr.jpg',
    downloadName: 'ALAA_Kapi_Askisi_ASK2_700gr_VIP.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — سماكة 700غ VIP ★',
    badgeTr: '1. Fotoğraf — 700gr VIP ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kapi_aski_ask2',
    productId: 'ASK2-KA3',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب الملكي 700 غرام — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '700gr VIP Kapı Askısı — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'سماكة 700 غرام حقيقية بحافة بيضاء، بنفسجي ملكي مات، شعار ALAA النظيف باللاك البارز اللامع وعنوان مرسين',
    subtitleTr: '700gr kalın beyaz kenarlı, mat selefon ve kabartma laklı temiz ALAA logosu (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج ASK2-KA3',
    usageTr: 'ASK2-KA3 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kapi_aski_ask2.jpg',
    downloadName: 'ALAA_House_Kapi_Askisi_ASK2_700gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kapi_aski_ask3_jumbo',
    productId: 'ASK3',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب والمنيو المعلق الجامبو 21×26 cm لامع وجهين (ASK3)',
    titleTr: '21x26 cm Jumbo Büyük Boy Kapı Askılık & Menü (200gr Çift Yön Parlak)',
    subtitleAr: 'نموذج منيو مطعم عريض وجامبو 21×26 سم (Napoli Pizza & Burger) بلمعان كوشيه 200غ وجهين وفتحة مقبض — اكتمال قسم كروت التعليق 100%',
    subtitleTr: '21x26 cm geniş jumbo boy, 200gr çift yön parlak selefonlu restoran menü kapı askısı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج ASK3 (جامبو 21×26)',
    usageTr: 'ASK3 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kapi_aski_ask3_jumbo.jpg',
    downloadName: 'ALAA_Kapi_Askisi_ASK3_Jumbo_Menu.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — جامبو 21×26 ★',
    badgeTr: '1. Fotoğraf — 21x26 Jumbo ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kapi_aski_ask3',
    productId: 'ASK3',
    section: 'print_paper',
    titleAr: 'كرت تعليق الأبواب الجامبو 21×26 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '21x26 cm Jumbo Kapı Askılık — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'نموذج كتالوج خدمات مطبعة علاء ريكلام وجهين لامع بمقاس 21×26 العريض وشعار ALAA النظيف والـ QR',
    subtitleTr: '21x26 cm jumbo çift yön parlak, temiz ALAA logosu ve hizmet kataloğu ile 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج ASK3',
    usageTr: 'ASK3 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kapi_aski_ask3.jpg',
    downloadName: 'ALAA_House_Kapi_Askisi_ASK3_Jumbo.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_antetli_a5_corp',
    productId: 'PRT-4-0-4917',
    section: 'print_paper',
    titleAr: 'ورق المراسلات والترويسة الرسمي A5 أبيض 80 غرام — باقة 2000 ورقة (PRT-4-0-4917)',
    titleTr: 'A5 (15x21 cm) Antetli Kağıt 80gr 1. Hamur (2000 Adet)',
    subtitleAr: 'نموذج مكتب هندسي ومعماري (Toros Mimarlık) بمقاس A5 المدمج 15×21 سم وورق أبيض ناصع 80غ غير مطلي',
    subtitleTr: 'A5 (15x21 cm) 80gr 1. hamur kurumsal ofis antetli kağıt numunesi (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج PRT-4-0-4917',
    usageTr: 'PRT-4-0-4917 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_antetli_a5_corp.jpg',
    downloadName: 'ALAA_Antetli_A5_Corp_2000.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — A5 شركات ★',
    badgeTr: '1. Fotoğraf — A5 Kurumsal ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_antetli_a5_corp',
    productId: 'PRT-4-0-4917',
    section: 'print_paper',
    titleAr: 'ورق الترويسة الرسمي A5 80 غرام — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'A5 Antetli Kağıt 80gr — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ورق A5 مدمج 80غ بشعار ALAA النظيف وعلامة مائية ناعمة وتذييل عنوان مرسين والموقع',
    subtitleTr: 'A5 80gr 1. hamur, temiz ALAA logosu, filigran ve Mersin iletişim bilgileri (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج PRT-4-0-4917',
    usageTr: 'PRT-4-0-4917 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_antetli_a5_corp.jpg',
    downloadName: 'ALAA_House_Antetli_A5_Corp.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_antetli_a5_medical',
    productId: 'ANT1',
    section: 'print_paper',
    titleAr: 'ورق الروشتات الطبية والمراسلات الرسمي A5 أبيض 80غ — باقة 4000 ورقة (ANT1)',
    titleTr: 'A5 (15x21 cm) Klinik Reçete & Antetli Kağıt 80gr 1. Hamur (4000 Adet)',
    subtitleAr: 'نموذج روشتة عيادة أسنان وطب (Akdeniz Sağlık & Diş Kliniği) برزمة كمية كبيرة 4000 ورقة ورمز Rx الطبي — اكتمال قسم الترويسة 100%',
    subtitleTr: '4000 adet yüksek hacimli A5 80gr 1. hamur doktor reçete ve klinik antetli kağıdı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج ANT1 (روشتات A5)',
    usageTr: 'ANT1 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_antetli_a5_medical.jpg',
    downloadName: 'ALAA_Antetli_A5_Medical_4000.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — روشتات طبية A5 ★',
    badgeTr: '1. Fotoğraf — A5 Reçete ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_antetli_a5_medical',
    productId: 'ANT1',
    section: 'print_paper',
    titleAr: 'ورق المراسلات والنماذج A5 باقة 4000 ورقة — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'A5 Antetli & Bilgi Notu (4000 Adet) — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'رزمة ضخمة 4000 ورقة A5 بتصميم رسمي نظيف بشعار ALAA وحقول التاريخ والشركة وQR التواصل',
    subtitleTr: '4000 adet toplu paket A5 80gr, temiz ALAA logosu ve QR kodlu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج ANT1',
    usageTr: 'ANT1 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_antetli_a5_medical.jpg',
    downloadName: 'ALAA_House_Antetli_A5_4000.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_sertifika_kuse_a4',
    productId: 'SERTIFIKA-KUSE',
    section: 'print_paper',
    titleAr: 'شهادات التقدير والتكريم الرسمية A4 عرضي كوشيه سميك 350 غرام (SERTIFIKA-KUSE)',
    titleTr: 'A4 Yatay 350gr Kuşe Resmi Başarı & Katılım Sertifikası (10 Adet)',
    subtitleAr: 'نموذج شهادة أكاديمية تدريب (Akdeniz Teknoloji Akademisi) بالوضع العرضي على ورق كوشيه 350غ أملس متين',
    subtitleTr: 'A4 yatay 350gr pürüzsüz kuşe resmi akademi başarı sertifikası (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج SERTIFIKA-KUSE',
    usageTr: 'SERTIFIKA-KUSE ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_sertifika_kuse_a4.jpg',
    downloadName: 'ALAA_Sertifika_Kuse_350gr_A4.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — كوشيه 350غ ★',
    badgeTr: '1. Fotoğraf — 350gr Kuşe ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_sertifika_kuse',
    productId: 'SERTIFIKA-KUSE',
    section: 'print_paper',
    titleAr: 'شهادات التقدير الرسمية A4 كوشيه 350غ — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'A4 350gr Kuşe Sertifika — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'شهادة شكر وتقدير عرضية A4 بإطار بنفسجي وبرتقالي وشعار ALAA النظيف وتوقيع الإدارة وعنوان مرسين',
    subtitleTr: 'A4 yatay 350gr kuşe, temiz ALAA logosu ve kurumsal çerçeveli 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج SERTIFIKA-KUSE',
    usageTr: 'SERTIFIKA-KUSE ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_sertifika_kuse.jpg',
    downloadName: 'ALAA_House_Sertifika_Kuse_350gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_sertifika_tuale_vip',
    productId: 'SERTIFIKA-TUALE',
    section: 'print_paper',
    titleAr: 'شهادات التقدير والتكريم الملكية VIP ورق مقمش توال إيطالي 280غ (SERTIFIKA-TUALE)',
    titleTr: 'A4 Yatay 280gr İtalyan Tuale Dokulu VIP Onur & Takdir Belgesi',
    subtitleAr: 'ملمس قماشي مضلع واضح لورق التوال الإيطالي 280غ بلون عاجي دافئ — نموذج جامعة توروس للشهادات الملكية',
    subtitleTr: '280gr krem dokulu İtalyan tuale kağıt, üniversite onur ve takdir belgesi (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج SERTIFIKA-TUALE',
    usageTr: 'SERTIFIKA-TUALE ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_sertifika_tuale_vip.jpg',
    downloadName: 'ALAA_Sertifika_Tuale_VIP_280gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — توال مقمش VIP ★',
    badgeTr: '1. Fotoğraf — Tuale VIP ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_sertifika_tuale',
    productId: 'SERTIFIKA-TUALE',
    section: 'print_paper',
    titleAr: 'شهادات التقدير الملكية VIP ورق توال 280غ — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '280gr Tuale Dokulu VIP Sertifika — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ورق توال إيطالي مقمش بملمس قماشي فاخر وإطار زخرفي ملكي وختم تاج نافر وشعار ALAA النظيف',
    subtitleTr: '280gr dokulu tuale kağıt, temiz ALAA logosu ve VIP çerçeveli 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج SERTIFIKA-TUALE',
    usageTr: 'SERTIFIKA-TUALE ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_sertifika_tuale.jpg',
    downloadName: 'ALAA_House_Sertifika_Tuale_VIP.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_kalem_exec',
    productId: 'KASE-KALEM',
    section: 'print_paper',
    titleAr: 'قلم الختم الفاخر 2 في 1 قلم حبر جاف وختم اسم مدمج 33×8 mm (KASE-KALEM)',
    titleTr: 'İsme Özel Metal Kalem Kaşe 2\'si 1 Arada (33x8 mm Stamp Writer)',
    subtitleAr: 'قلم معدني أسود وكروم مفتوح يظهر آلية الختم الداخلية مع بصمة حبر زرقاء دقيقة لطبيب أخصائي',
    subtitleTr: 'Açık mekanizmalı siyah-krom metal kalem kaşe ve net doktor kaşe baskısı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج KASE-KALEM',
    usageTr: 'KASE-KALEM ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_kalem_exec.jpg',
    downloadName: 'ALAA_Kase_Kalem_Executive.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — قلم ختم معدني ★',
    badgeTr: '1. Fotoğraf — Kalem Kaşe ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_kalem',
    productId: 'KASE-KALEM',
    section: 'print_paper',
    titleAr: 'قلم الختم الفاخر 2 في 1 — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Metal Kalem Kaşe 33x8 mm — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'قلم ختم معدني بنفسجي ملكي وكروم مع آلية الزنبرك وبصمة ختم ALAA MATBAA REKLAM الواضحة على ورق الشركة',
    subtitleTr: 'Kraliyet moru metal kalem kaşe ve net ALAA MATBAA REKLAM kaşe baskısı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KASE-KALEM',
    usageTr: 'KASE-KALEM ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_kalem.jpg',
    downloadName: 'ALAA_House_Kase_Kalem.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_dik_s_pocket',
    productId: 'DIK-KASE-S',
    section: 'print_paper',
    titleAr: 'ختم الجيب الشخصي الأوتوماتيكي للاسم والتوقيع 26×10 mm (DIK-KASE-S)',
    titleTr: 'Küçük Boy Otomatik Cep Kaşesi 26x10 mm (İsim & Telefon)',
    subtitleAr: 'ختم جيب مدمج صغير الحجم باللون الأحمر والأسود مع بصمة زرقاء واضحة لاسم محامي ورقم هاتفه بجانب سن القلم',
    subtitleTr: '26x10 mm küçük boy kırmızı-siyah cep kaşesi ve net 2 satırlı baskı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج DIK-KASE-S',
    usageTr: 'DIK-KASE-S ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_dik_s_pocket.jpg',
    downloadName: 'ALAA_Kase_Pocket_26x10_S.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — جيب 26×10 ★',
    badgeTr: '1. Fotoğraf — 26x10 Cep ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_dik_s',
    productId: 'DIK-KASE-S',
    section: 'print_paper',
    titleAr: 'ختم الجيب الصغير 26×10 mm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Küçük Boy Kaşe 26x10 mm — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ختم جيب بنفسجي ملكي وأسود مع بصمة ALAA REKLAM ورقم الهاتف على ترويسة شركتنا النظيفة',
    subtitleTr: 'Kraliyet moru 26x10 mm küçük kaşe, temiz ALAA logosu ve telefon baskısı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DIK-KASE-S',
    usageTr: 'DIK-KASE-S ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_dik_s.jpg',
    downloadName: 'ALAA_House_Kase_26x10_S.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_dik_l_wide',
    productId: 'DIK-KASE-L',
    section: 'print_paper',
    titleAr: 'ختم الشركات العريض الشامل الأوتوماتيكي 58×22 mm لـ 6 أسطر وآيبان (DIK-KASE-L)',
    titleTr: 'Büyük Boy Geniş Otomatik Firma Kaşesi 58x22 mm (5-6 Satır + IBAN)',
    subtitleAr: 'ختم مكتبي عريض متين لشركة شحن ولوجستيك بـ 5 أسطر تشمل الشعار والعنوان والرقم الضريبي ورقم الآيبان',
    subtitleTr: '58x22 mm geniş gövde, logo + adres + vergi no + IBAN içeren 5 satırlı firma kaşesi (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج DIK-KASE-L',
    usageTr: 'DIK-KASE-L ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_dik_l_wide.jpg',
    downloadName: 'ALAA_Kase_Wide_58x22_L.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — عريض 58×22 ★',
    badgeTr: '1. Fotoğraf — 58x22 Büyük ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_dik_l',
    productId: 'DIK-KASE-L',
    section: 'print_paper',
    titleAr: 'ختم الشركات العريض 58×22 mm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Büyük Boy Firma Kaşesi 58x22 mm — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ختم عريض بنفسجي ملكي مع نافذة عرض علوية وبصمة 5 أسطر كاملة لعنوان مرسين وواتساب وموقع ALAA',
    subtitleTr: '58x22 mm kraliyet moru geniş kaşe ve 5 satırlı ALAA Mersin kurumsal baskısı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DIK-KASE-L',
    usageTr: 'DIK-KASE-L ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_dik_l.jpg',
    downloadName: 'ALAA_House_Kase_58x22_L.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_doktor_med',
    productId: 'KASE-DOKTOR',
    section: 'print_paper',
    titleAr: 'ختم الأطباء والممرضين والكوادر الطبية الأوتوماتيكي 38×14 mm (KASE-DOKTOR)',
    titleTr: 'Doktor, Diş Hekimi & Hemşire İsim ve Unvan Kaşesi 38x14 mm',
    subtitleAr: 'ختم طبي أبيض وسماوي على روشتة رسمية مع سماعة طبيب وبصمة زرقاء واضحة للاسم والتخصص ورقم التسجيل الطبي',
    subtitleTr: 'Reçete üzerinde stetoskoplu klinik çekim — doktor adı, uzmanlık ve diploma tescil no (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج KASE-DOKTOR',
    usageTr: 'KASE-DOKTOR ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_doktor_med.jpg',
    downloadName: 'ALAA_Kase_Doktor_38x14.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — ختم طبي ★',
    badgeTr: '1. Fotoğraf — Doktor Kaşesi ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_doktor',
    productId: 'KASE-DOKTOR',
    section: 'print_paper',
    titleAr: 'ختم الأطباء والكوادر الطبية 38×14 mm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Doktor & Klinik Kaşesi 38x14 mm — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ختم أبيض وبنفسجي ملكي بجوار سماعة طبية وقلم فضي وبصمة إنتاج أختام الأطباء والعيادات من ALAA',
    subtitleTr: 'Beyaz-mor klinik kaşesi, temiz ALAA logosu ve doktor kaşe üretimi baskısı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج KASE-DOKTOR',
    usageTr: 'KASE-DOKTOR ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_doktor.jpg',
    downloadName: 'ALAA_House_Kase_Doktor.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_okul_textile',
    productId: 'OKUL-KASE',
    section: 'print_paper',
    titleAr: 'ختم الملابس والأقمشة والمدارس 38×14 mm حبر نسيجي مقاوم للغسيل (OKUL-KASE)',
    titleTr: 'Kıyafet ve Okul Tekstil Kaşesi 38x14 mm (Yıkanabilir Kumaş Mürekkebi)',
    subtitleAr: 'ختم ملابس سماوي وأبيض مطبوع مباشرة على ياقة قميص مدرسي قطني بحبر نسيجي أسود مقاوم للغسيل',
    subtitleTr: 'Beyaz okul polo yakasına doğrudan basılmış yıkanabilir siyah tekstil mürekkepli kaşe (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج OKUL-KASE',
    usageTr: 'OKUL-KASE ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_okul_textile.jpg',
    downloadName: 'ALAA_Kase_Okul_Textile.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — حبر نسيجي ★',
    badgeTr: '1. Fotoğraf — Tekstil Kaşe ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_okul',
    productId: 'OKUL-KASE',
    section: 'print_paper',
    titleAr: 'ختم الملابس والأقمشة 38×14 mm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Kıyafet & Tekstil Kaşesi — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ختم أقمشة بنفسجي ملكي على قماش قطني أبيض مع بصمة ALAA TEKSTİL KAŞE وكرت الشعار النظيف',
    subtitleTr: 'Kraliyet moru tekstil kaşesi, kumaş baskı numunesi ve temiz ALAA kartı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج OKUL-KASE',
    usageTr: 'OKUL-KASE ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_okul.jpg',
    downloadName: 'ALAA_House_Kase_Okul_Textile.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_round_r24',
    productId: 'MOBI-R24',
    section: 'print_paper',
    titleAr: 'ختم الفحص والاعتماد الدائري الصغير R24 قطر 24 mm أوتوماتيك (MOBI-R24)',
    titleTr: 'Yuvarlak Otomatik Kontrol & Onay Kaşesi R24 (Çap 24 mm)',
    subtitleAr: 'ختم دائري صغير مدمج أخضر زمردي قطر 24 مم على نموذج مراقبة جودة مع بصمة دائرية KALİTE KONTROL • ONAYLANDI',
    subtitleTr: '24 mm çaplı yeşil yuvarlak R24 kaşe ve net Kalite Kontrol Onaylandı baskısı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MOBI-R24',
    usageTr: 'MOBI-R24 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_round_r24.jpg',
    downloadName: 'ALAA_Kase_Round_R24.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — دائري 24 مم ★',
    badgeTr: '1. Fotoğraf — Yuvarlak R24 ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_round_r24',
    productId: 'MOBI-R24',
    section: 'print_paper',
    titleAr: 'الختم الدائري الصغير R24 (24 mm) — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Yuvarlak Kaşe R24 (24 mm) — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ختم دائري صغير بنفسجي ملكي مع بصمة اعتماد ALAA MATBAA • MERSİN • ONAYLI بجانب سن القلم',
    subtitleTr: '24 mm kraliyet moru yuvarlak kaşe, temiz ALAA logosu ve Onaylı mühür baskısı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MOBI-R24',
    usageTr: 'MOBI-R24 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_round_r24.jpg',
    downloadName: 'ALAA_House_Kase_Round_R24.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_round_r30',
    productId: 'MOBI-R30',
    section: 'print_paper',
    titleAr: 'الختم الدائري الرسمي المتوسط R30 قطر 30 mm أوتوماتيك (MOBI-R30)',
    titleTr: 'Yuvarlak Resmi Orta Boy Kaşe R30 (Çap 30 mm)',
    subtitleAr: 'ختم دائري رسمي وسط أحمر وأسود قطر 30 مم مع نافذة علوية وبصمة دائرية لجمعية ثقافية (Mersin Kültür ve Sanat Derneği)',
    subtitleTr: '30 mm çaplı kırmızı-siyah R30 yuvarlak resmi dernek mührü ve net baskı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MOBI-R30',
    usageTr: 'MOBI-R30 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_round_r30.jpg',
    downloadName: 'ALAA_Kase_Round_R30.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — دائري 30 مم ★',
    badgeTr: '1. Fotoğraf — Yuvarlak R30 ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_kase_round_r30',
    productId: 'MOBI-R30',
    section: 'print_paper',
    titleAr: 'الختم الدائري الرسمي R30 (30 mm) — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Yuvarlak Resmi Kaşe R30 (30 mm) — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ختم دائري وسط بنفسجي ملكي بشعار ALAA داخل الغطاء العلوي وبصمة دائرية كاملة لعلاء ريكلام مرسين',
    subtitleTr: '30 mm kraliyet moru yuvarlak kaşe, üst pencerede ALAA logosu ve kurumsal mühür (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج MOBI-R30',
    usageTr: 'MOBI-R30 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_kase_round_r30.jpg',
    downloadName: 'ALAA_House_Kase_Round_R30.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_dosya_nkd250_glossy',
    productId: 'NKD250',
    section: 'print_paper',
    titleAr: 'فولدر ملفات شركات انطلاقة سريعة 250غ سلوفان لامع مع جيب (NKD250)',
    titleTr: '250gr Bristol Parlak Selefonlu Cepli Dosya (250 Adet Başlangıç Paketi)',
    subtitleAr: 'نموذج شركة تقنية وبرمجيات (Nova Yazılım) بتغليف سلوفان لامع واضح وجيب داخلي أبيض بحامل كرت شخصي',
    subtitleTr: '250gr parlak selefonlu, iç beyaz cepli ve kartvizit yuvalı kurumsal dosya (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج NKD250',
    usageTr: 'NKD250 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_dosya_nkd250_glossy.jpg',
    downloadName: 'ALAA_Dosya_NKD250_Glossy.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — 250غ لامع ★',
    badgeTr: '1. Fotoğraf — 250gr Parlak ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_dosya_nkd250',
    productId: 'NKD250',
    section: 'print_paper',
    titleAr: 'فولدر 250غ سلوفان لامع مع جيب — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '250gr Parlak Cepli Dosya — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'فولدر لامع بنفسجي ملكي وبرتقالي بشعار ALAA النظيف ومفتوح مع جيب أبيض يحمل كرت علاء ريكلام',
    subtitleTr: 'Parlak selefonlu kraliyet moru kapak, temiz ALAA logosu ve kartvizit cepli 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج NKD250',
    usageTr: 'NKD250 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_dosya_nkd250.jpg',
    downloadName: 'ALAA_House_Dosya_NKD250.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_dosya_bristol_300',
    productId: 'DOSYA-BRST-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر وحافظة العقود الاقتصادية كرتون بريستول 300غ بدون سلوفان (DOSYA-BRST-SERIES)',
    titleTr: '300gr Bristol Selefonsuz Ekonomik Cepli Dosya (Tek Yön Renkli)',
    subtitleAr: 'ملمس كرتون بريستول 300غ الطبيعي بدون لمعة — نموذج مكتب استشارات مالية وقانونية مع جيب داخلي للعقود',
    subtitleTr: '300gr selefonsuz doğal bristol karton dokulu sözleşme ve evrak dosyası (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج DOSYA-BRST-SERIES',
    usageTr: 'DOSYA-BRST-SERIES ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_dosya_bristol_300.jpg',
    downloadName: 'ALAA_Dosya_Bristol_300gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — بريستول 300غ ★',
    badgeTr: '1. Fotoğraf — 300gr Bristol ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_dosya_bristol',
    productId: 'DOSYA-BRST-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر بريستول 300غ اقتصادي — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '300gr Bristol Cepli Dosya — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'كرتون بريستول أبيض طبيعي بدون سلوفان مع شريط جانبي بنفسجي وبرتقالي وشعار ALAA النظيف وجيب داخلي',
    subtitleTr: '300gr selefonsuz beyaz bristol, temiz ALAA logosu ve iç cepli 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DOSYA-BRST-SERIES',
    usageTr: 'DOSYA-BRST-SERIES ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_dosya_bristol.jpg',
    downloadName: 'ALAA_House_Dosya_Bristol_300gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_dosya_std_350',
    productId: 'DOSYA-STD-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر الشركات الرسمي الفاخر 350غ مسلفن مع جيب وكرت (DOSYA-STD-SERIES)',
    titleTr: '350gr Kuşe / Bristol Mat Selefonlu Resmi Sunum Dosyası',
    subtitleAr: 'ورق سميك 350غ بتغليف مات مخملي ناعم — نموذج شركة إنشاءات (Toros Yapı) مع جيب داخلي وكتالوج وكرت شخصي',
    subtitleTr: '350gr kalın mat selefonlu, iç cepli ve kartvizit yuvalı kurumsal sunum dosyası (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج DOSYA-STD-SERIES',
    usageTr: 'DOSYA-STD-SERIES ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_dosya_std_350.jpg',
    downloadName: 'ALAA_Dosya_Standard_350gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — رسمي 350غ ★',
    badgeTr: '1. Fotoğraf — 350gr Resmi ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_dosya_std_350',
    productId: 'DOSYA-STD-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر الشركات الرسمي 350غ مسلفن — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '350gr Sunum Dosyası — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'فولدر 350غ مات مخملي بنفسجي ملكي بشعار ALAA النظيف ومفتوح بجيب أبيض يحمل كرت علاء ريكلام',
    subtitleTr: '350gr kadife mat selefon, temiz ALAA logosu ve kartvizitli iç cep (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DOSYA-STD-SERIES',
    usageTr: 'DOSYA-STD-SERIES ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_dosya_std_350.jpg',
    downloadName: 'ALAA_House_Dosya_Standard_350gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_dosya_2yon_double',
    productId: 'DOSYA-2YON-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر الشركات الشامل 350غ طباعة ملونة وجهين داخلي وخارجي (DOSYA-2YON-SERIES)',
    titleTr: 'Çift Yön Baskılı Cepli Dosya 350gr Kuşe / Bristol (İç ve Dış Tam Renkli)',
    subtitleAr: 'فولدر مفتوح بالكامل يبرز الطباعة الملونة داخل الفولدر وعلى الجيب الداخلي بالكامل — نموذج شركة طاقة شمسية',
    subtitleTr: 'İç ve dış yüzey + iç cep dahil tam renkli çift yön kurumsal sunum dosyası (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج DOSYA-2YON-SERIES',
    usageTr: 'DOSYA-2YON-SERIES ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_dosya_2yon_double.jpg',
    downloadName: 'ALAA_Dosya_DoubleSided_2Yon.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — وجهين ملون ★',
    badgeTr: '1. Fotoğraf — Çift Yön ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_dosya_2yon',
    productId: 'DOSYA-2YON-SERIES',
    section: 'print_paper',
    titleAr: 'فولدر ملون وجهين داخلي وخارجي 350غ — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Çift Yön Renkli Cepli Dosya — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'طباعة بنفسجي ملكي وبرتقالي بالكامل من الخارج والداخل وعلى الجيب الداخلي بشعار ALAA النظيف',
    subtitleTr: 'İç ve dış tam kraliyet moru-turuncu baskılı, temiz ALAA logolu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DOSYA-2YON-SERIES',
    usageTr: 'DOSYA-2YON-SERIES ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_dosya_2yon.jpg',
    downloadName: 'ALAA_House_Dosya_DoubleSided.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_dosya_cyml4d_400vip',
    productId: 'CYML4D',
    section: 'print_paper',
    titleAr: 'فولدر القابضة والمشاريع الكبرى VIP فائق السماكة 400غ وجهين ونافر (CYML4D)',
    titleTr: '400gr Kuşe Çift Yön Mat Selefon + Kabartma Laklı VIP Holding Dosyası',
    subtitleAr: 'أفخم فولدر بسماكة 400غ فائقة لا تنثني مع سلفان مات ولاك نافر ثلاثي الأبعاد وداخل ملون — اكتمال قسم الفولدرات 100%',
    subtitleTr: '400gr ekstra kalın, çift yön mat selefon ve kabartma laklı lüks holding dosyası (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج CYML4D',
    usageTr: 'CYML4D ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_dosya_cyml4d_400vip.jpg',
    downloadName: 'ALAA_Dosya_CYML4D_400gr_VIP.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — VIP 400غ ★',
    badgeTr: '1. Fotoğraf — 400gr VIP ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_dosya_cyml4d',
    productId: 'CYML4D',
    section: 'print_paper',
    titleAr: 'فولدر القابضة VIP 400غ وجهين ونافر — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '400gr VIP Çift Yön Kabartma Laklı Dosya — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'سماكة 400غ حقيقية بلون بنفسجي ملكي مات وخطوط لاك بارز لامع وداخل بنفسجي مطبوع بالكامل بشعار ALAA النظيف',
    subtitleTr: '400gr kalın, iç-dış mor mat selefon ve kabartma laklı temiz ALAA logosu (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج CYML4D',
    usageTr: 'CYML4D ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_dosya_cyml4d.jpg',
    downloadName: 'ALAA_House_Dosya_CYML4D_400gr.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_zarf_z3_a4_color',
    productId: 'Z3',
    section: 'print_paper',
    titleAr: 'ظرف كيس العقود والكتالوجات الفاخر مقاس A4 ملون بالكامل 24×32 cm (Z3)',
    titleTr: 'A4 (24x32 cm) Renkli Baskılı Torba Zarf 110gr 1. Hamur Silikon Bantlı',
    subtitleAr: 'ظرف كيس طولي A4 ملون CMYK بالكامل يتسع لأوراق A4 دون طي مع إظهار الشريط اللاصق الذاتي (Silikon Bantlı)',
    subtitleTr: 'A4 (24x32 cm) tam renkli baskılı, 110gr 1. hamur silikon bantlı kurumsal torba zarf (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج Z3',
    usageTr: 'Z3 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_zarf_z3_a4_color.jpg',
    downloadName: 'ALAA_Zarf_Z3_A4_Color.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — كيس A4 ملون ★',
    badgeTr: '1. Fotoğraf — A4 Renkli ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_zarf_z3',
    productId: 'Z3',
    section: 'print_paper',
    titleAr: 'ظرف كيس A4 ملون بالكامل 24×32 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'A4 Renkli Torba Zarf 24x32 cm — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ظرف كيس A4 أبيض 110غ بألوان بنفسجي وبرتقالي وشعار ALAA النظيف والـ QR مع شريط لاصق ذاتي خلفي',
    subtitleTr: '24x32 cm 110gr tam renkli, temiz ALAA logolu ve silikon bantlı 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج Z3',
    usageTr: 'Z3 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_zarf_z3.jpg',
    downloadName: 'ALAA_House_Zarf_Z3_A4.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_zarf_tz1_a5_mono',
    productId: 'TZ1',
    section: 'print_paper',
    titleAr: 'ظرف كيس المستندات والكتيبات متوسط مقاس A5 17×25 cm لون واحد (TZ1)',
    titleTr: 'A5 (17x25 cm) Beyaz Torba Zarf 110gr Tek Renk Baskılı (500 Adet)',
    subtitleAr: 'ظرف كيس أبيض مقاس A5 متوسط مطبوع بلون واحد كحلي لمكتب محاماة مع لسان علوي وشريط لاصق ذاتي',
    subtitleTr: 'A5 (17x25 cm) 110gr tek renk lacivert baskılı hukuk bürosu torba zarfı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج TZ1',
    usageTr: 'TZ1 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_zarf_tz1_a5_mono.jpg',
    downloadName: 'ALAA_Zarf_TZ1_A5_Mono.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — A5 لون واحد ★',
    badgeTr: '1. Fotoğraf — A5 Tek Renk ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_zarf_tz1',
    productId: 'TZ1',
    section: 'print_paper',
    titleAr: 'ظرف كيس A5 17×25 cm لون واحد — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'A5 Torba Zarf 17x25 cm Tek Renk — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'طباعة لون واحد بنفسجي ملكي بشعار ALAA النظيف على ظرف A5 أبيض 110غ مع إظهار شريط اللصق الذاتي',
    subtitleTr: '17x25 cm 110gr tek renk mor baskılı, temiz ALAA logolu ve silikon bantlı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج TZ1',
    usageTr: 'TZ1 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_zarf_tz1.jpg',
    downloadName: 'ALAA_House_Zarf_TZ1_A5.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_zarf_tz2_a4_mono',
    productId: 'TZ2',
    section: 'print_paper',
    titleAr: 'ظرف كيس العقود والملفات الكبير مقاس A4 24×32 cm لون واحد أسود (TZ2)',
    titleTr: 'A4 (24x32 cm) Beyaz Torba Zarf 110gr Tek Renk Siyah Baskılı (500 Adet)',
    subtitleAr: 'ظرف كيس A4 كبير يتسع لعقد A4 كامل دون طي مطبوع بلون واحد أسود لمكتب تدقيق مع شريط سيليكون ذاتي',
    subtitleTr: 'A4 (24x32 cm) 110gr tek renk siyah baskılı sözleşme torba zarfı (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج TZ2',
    usageTr: 'TZ2 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_zarf_tz2_a4_mono.jpg',
    downloadName: 'ALAA_Zarf_TZ2_A4_Mono.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — A4 لون واحد ★',
    badgeTr: '1. Fotoğraf — A4 Tek Renk ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_zarf_tz2',
    productId: 'TZ2',
    section: 'print_paper',
    titleAr: 'ظرف كيس A4 24×32 cm لون واحد أسود — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'A4 Torba Zarf 24x32 cm Tek Renk — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'طباعة لون واحد أسود ناصع بشعار ALAA النظيف والـ QR على ظرف A4 كبير 110غ مع أوراق A4 وشريط لصق',
    subtitleTr: '24x32 cm 110gr tek renk siyah baskılı, temiz ALAA logolu ve QR kodlu (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج TZ2',
    usageTr: 'TZ2 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_zarf_tz2.jpg',
    downloadName: 'ALAA_House_Zarf_TZ2_A4.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_zarf_tz3_giant_xray',
    productId: 'TZ3',
    section: 'print_paper',
    titleAr: 'ظرف كيس المجلدات والأشعة العملاق 26×35 cm لون واحد (TZ3)',
    titleTr: 'Büyük Boy (26x35 cm) Beyaz Torba Zarf 110gr Tek Renk Baskılı (Röntgen & Dosya)',
    subtitleAr: 'أكبر مقاس ظرف كيس 26×35 سم لمركز أشعة ورنين مع فيلم أشعة وملف مريض يبرز السعة العملاقة وشريط اللصق',
    subtitleTr: '26x35 cm dev boy röntgen ve kalın dosya uyumlu 110gr tek renk torba zarf (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج TZ3',
    usageTr: 'TZ3 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_zarf_tz3_giant_xray.jpg',
    downloadName: 'ALAA_Zarf_TZ3_Giant_26x35.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — عملاق 26×35 ★',
    badgeTr: '1. Fotoğraf — Dev 26x35 ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_zarf_tz3',
    productId: 'TZ3',
    section: 'print_paper',
    titleAr: 'ظرف كيس المجلدات العملاق 26×35 cm — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Dev Boy Torba Zarf 26x35 cm — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ظرف عملاق 26×35 سم مطبوع بلون واحد بنفسجي بشعار ALAA النظيف ويتسع لفولدر شركات A4 كامل بدون ثني',
    subtitleTr: '26x35 cm dev boy, içine tam cepli dosya sığan tek renk mor ALAA zarfı (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج TZ3',
    usageTr: 'TZ3 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_zarf_tz3.jpg',
    downloadName: 'ALAA_House_Zarf_TZ3_Giant.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_zarf_dz1_dip_500',
    productId: 'DZ1',
    section: 'print_paper',
    titleAr: 'ظرف مراسلات رسمي دبلوماسي 10.5×24 cm لون واحد أسود — باقة 500 ظرف (DZ1)',
    titleTr: '10.5x24 cm Diplomat Zarf 110gr 1. Hamur Tek Renk Siyah Baskılı (500 Adet)',
    subtitleAr: 'ظرف دبلوماسي أبيض 110غ للشيكات والمراسلات الرسمية مطبوع بلون واحد أسود لشركة إنشاءات مع شريط لصق ذاتي',
    subtitleTr: '10.5x24 cm 110gr tek renk siyah baskılı, silikon bantlı diplomat zarf (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج DZ1',
    usageTr: 'DZ1 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_zarf_dz1_dip_500.jpg',
    downloadName: 'ALAA_Zarf_DZ1_Diplomat_500.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — دبلوماسي 500 ★',
    badgeTr: '1. Fotoğraf — Diplomat 500 ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_zarf_dz1',
    productId: 'DZ1',
    section: 'print_paper',
    titleAr: 'ظرف دبلوماسي 10.5×24 cm باقة 500 — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: 'Diplomat Zarf 500 Adet Tek Renk — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'ظرف دبلوماسي 110غ طباعة لون واحد أسود ناصع مع شريط لصق ذاتي وعنوان علاء ريكلام مرسين',
    subtitleTr: '10.5x24 cm 110gr tek renk siyah baskılı ALAA kurumsal numune (2. Fotoğraf)',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج DZ1',
    usageTr: 'DZ1 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_zarf_dz1.jpg',
    downloadName: 'ALAA_House_Zarf_DZ1_500.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_zarf_z1_dip_1000',
    productId: 'Z1-DZ2',
    section: 'print_paper',
    titleAr: 'ظرف المراسلات الدبلوماسي الرسمي للشركات لون واحد أسود — باقة 1000 ظرف (Z1 / DZ2)',
    titleTr: '10.5x24 cm Tek Renk Siyah Baskılı Kurumsal Diplomat Zarf (1000 Adet)',
    subtitleAr: 'باقة جملة 1000 ظرف دبلوماسي أبيض 110غ بلون واحد أسود لشركة شحن وتخليص جمركي — اكتمال قسم الظروف 100%',
    subtitleTr: '1000 adet yüksek hacimli 110gr tek renk siyah kurumsal diplomat zarf (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج Z1-DZ2',
    usageTr: 'Z1-DZ2 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_zarf_z1_dip_1000.jpg',
    downloadName: 'ALAA_Zarf_Z1_Diplomat_1000.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — باقة 1000 ظرف ★',
    badgeTr: '1. Fotoğraf — 1000 Adet ★',
    liveInStore: true,
  },
  {
    id: 'alaa_print_zarf_z1',
    productId: 'Z1-DZ2',
    section: 'print_paper',
    titleAr: 'ظرف دبلوماسي 1000 ظرف لون واحد أسود — نسخة مطبعتنا ALAA الرسمية (الصورة الثانية)',
    titleTr: '1000 Adet Diplomat Zarf — ALAA Kurumsal Numune (2. Fotoğraf)',
    subtitleAr: 'رزمة 1000 ظرف أبيض 110غ بشعار ALAA النظيف بلون أسود أحادي وQR وشريط لصق ذاتي',
    subtitleTr: '1000 adet paket, tek renk siyah temiz ALAA logosu ve QR kodlu 2. galeri fotoğrafı',
    usageAr: 'الصورة الثانية (Slide 2) لمنتج Z1-DZ2',
    usageTr: 'Z1-DZ2 ürünü 2. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/alaa_print_zarf_z1.jpg',
    downloadName: 'ALAA_House_Zarf_Z1_1000.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة ثانية باسم ALAA ★',
    badgeTr: 'ALAA 2. Fotoğraf ★',
    liveInStore: true,
  },
  {
    id: 'prod_print_kase_round_r40',
    productId: 'MOBI-R40',
    section: 'print_paper',
    titleAr: 'الختم الدائري الرسمي الكبير المعتمد R40 قطر 40 mm أوتوماتيك (MOBI-R40)',
    titleTr: 'Yuvarlak Resmi Büyük Kaşe R40 (Çap 40 mm Otomatik)',
    subtitleAr: 'ختم دائري كبير رسمي R40 قطر 40 مم (Mobistamps / Sırdaş) مع بصمة ختم مدرسة وكلية مرسين الواضحة',
    subtitleTr: '40 mm çaplı büyük yuvarlak R40 resmi kurum ve okul mührü (1. Fotoğraf)',
    usageAr: 'الصورة الأولى (Slide 1) لمنتج MOBI-R40',
    usageTr: 'MOBI-R40 ürünü 1. galeri fotoğrafı',
    imageUrl: '/assets/catalog/print/prod_print_kase_round_r40.jpg',
    downloadName: 'ALAA_Kase_Round_R40.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'صورة 1 — دائري 40 مم ★',
    badgeTr: '1. Fotoğraf — Yuvarlak R40 ★',
    liveInStore: true,
  },

  // --- FINAL 4 UMBRELLA 2 PRODUCTS (BATCH 5 — 35/35 = 100% COMPLETE!) ---
  {
    id: 'prod_kirlangic_rasel',
    productId: 'KIRLANGIC-RASEL-SERIES',
    section: 'display_flags',
    titleAr: 'أعلام ورايات ذيل السنونو المعلقة قماش راشيل خارجي',
    titleTr: 'Dış Mekan Raşel Kırlangıç Bayrak Serisi',
    subtitleAr: 'تصوير شارع تجاري مشمس — رايات ذيل السنونو راشيل خارجي • DIŞ MEKAN RAŞEL BAYRAK • +90 53 606 18 314',
    subtitleTr: 'Cadde direk tipi dış mekan raşel kırlangıç bayraklar — HIZLI KARGO • +90 53 606 18 314',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج KIRLANGIC-RASEL-SERIES فقط',
    usageTr: 'Sadece KIRLANGIC-RASEL-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_kirlangic_rasel.jpg',
    downloadName: 'ALAA_KIRLANGIC_RASEL.jpg',
    surfaceBg: 'bg-sky-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_kumas_baski_metre',
    productId: 'KUMAS-BASKI-SERIES',
    section: 'display_flags',
    titleAr: 'أقمشة إعلانية مطبوعة بالمتر المربع بدون خياطة',
    titleTr: 'Dijital Tekstil Kumaş Baskı Serisi (m²)',
    subtitleAr: 'تصوير حقيقي داخل صالة الطباعة الرقمية — رول قماش سبليميشن عريض • RAŞEL • SATEN • ALPACA',
    subtitleTr: 'Gerçek baskı atölyesi çekimi — rulo dijital tekstil kumaş baskısı (m²)',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج KUMAS-BASKI-SERIES فقط',
    usageTr: 'Sadece KUMAS-BASKI-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_kumas_baski_metre.jpg',
    downloadName: 'ALAA_KUMAS_BASKI_METRE.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_dev_el_maket_cnc',
    productId: 'HAND-SERIES',
    section: 'display_flags',
    titleAr: 'مجسم اليد العملاقة المحمولة للدعاية ديكوتا 5 مم مقصوص CNC',
    titleTr: 'Elde Taşınan Dev El ve Ürün Maketi (5mm Dekota CNC)',
    subtitleAr: 'تصوير ترويجي حي في شارع تجاري — BURADAYIZ! BÜYÜK AÇILIŞ FIRSATI • +90 53 606 18 314',
    subtitleTr: 'Cadde tanıtım çekimi — elde taşınan 5mm CNC kontur kesim dev el maketi',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج HAND-SERIES فقط',
    usageTr: 'Sadece HAND-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_dev_el_maket_cnc.jpg',
    downloadName: 'ALAA_HAND_SERIES_CNC.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_3d_fiberglas_maket',
    productId: 'TRD-3D-FIBER-HAND',
    section: 'display_flags',
    titleAr: 'مجسم اليد والمنتجات العملاقة ثلاثية الأبعاد فايبر جلاس للمحلات',
    titleTr: '3D Fiberglas Dev Ürün Maketi Standı (180 cm)',
    subtitleAr: 'تصوير خارجي أمام بلازا تجارية — مجسم فايبرجلاس ثلاثي الأبعاد لامع • 3D FİBERGLAS MAKET',
    subtitleTr: 'AVM önü dış mekan çekimi — parlak boyalı 3D fiberglas dev ürün maketi',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج TRD-3D-FIBER-HAND فقط',
    usageTr: 'Sadece TRD-3D-FIBER-HAND ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_3d_fiberglas_maket.jpg',
    downloadName: 'ALAA_3D_FIBERGLAS_MAKET.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },

  // --- ROYAL PURPLE + ORANGE 1-TO-1 BESPOKE PRODUCTS (BATCH 4) ---
  {
    id: 'prod_plaj_bayrak_3m',
    productId: 'PRJ-PLAJ-3M',
    section: 'display_flags',
    titleAr: 'طقم علم ريشة مدمج 75×200 سم مع سارية 3 متر والقاعدة',
    titleTr: '3 Metrelik Plaj Bayrağı Takım (75x200 cm)',
    subtitleAr: 'تصوير واقعي أمام كافيه عصري — بدون أي كتابة مقاسات على القماش • ONLINE SİPARİŞ & HIZLI KARGO • +90 53 606 18 314',
    subtitleTr: 'Butik kafe önü gerçek çekim — ölçü yazısız kurumsal baskı • +90 53 606 18 314',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-PLAJ-3M فقط',
    usageTr: 'Sadece PRJ-PLAJ-3M ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_plaj_bayrak_3m.jpg?v=v2',
    downloadName: 'ALAA_PRJ_PLAJ_3M.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'محدّث — بدون أرقام مقاس 1:1 ★',
    badgeTr: 'Güncel — Ölçü Yazısız 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_plaj_bayrak_5m',
    productId: 'PRJ-PLAJ-5M',
    section: 'display_flags',
    titleAr: 'طقم علم ريشة عملاق 100×400 سم مع سارية 5 متر والقاعدة',
    titleTr: '5 Metrelik Dev Plaj Bayrağı Takım (100x400 cm)',
    subtitleAr: 'تصوير زاوية واسعة أمام بلازا زجاجية وسيارة SUV لإبراز الارتفاع العملاق طبيعياً بدون كتابة أرقام أمتار',
    subtitleTr: 'Geniş açı dev çekim — ölçü yazısız MARKANIZA DEĞER KATAN BASKI & REKLAM GÜCÜ',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-PLAJ-5M فقط',
    usageTr: 'Sadece PRJ-PLAJ-5M ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_plaj_bayrak_5m.jpg?v=v2',
    downloadName: 'ALAA_PRJ_PLAJ_5M.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'محدّث — بدون أرقام مقاس 1:1 ★',
    badgeTr: 'Güncel — Ölçü Yazısız 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_arac_bayrak',
    productId: 'ARAC-BAYRAK',
    section: 'display_flags',
    titleAr: 'أعلام السيارات الدعائية والرسمية بحامل النافذة 30×45 سم',
    titleTr: 'Araç Bayrağı & Cam Aparatı (30x45 cm)',
    subtitleAr: 'تصوير واقعي مقرب على نافذة سيارة سيدان بيضاء في شارع تركي — ALAA REKLAM MATBAA • ONLINE SİPARİŞ',
    subtitleTr: 'Beyaz araç cam aparatı gerçek çekimi — ALAA REKLAM MATBAA • ONLINE SİPARİŞ',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج ARAC-BAYRAK فقط',
    usageTr: 'Sadece ARAC-BAYRAK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_arac_bayrak.jpg',
    downloadName: 'ALAA_ARAC_BAYRAK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_masa_ortusu_baski',
    productId: 'MASA-ORTUSU-BASKI',
    section: 'display_flags',
    titleAr: 'شرشف طاولات المعارض ومنصات الخطابة بالشعار',
    titleTr: 'Baskılı Fuar Masa Örtüsü ve Kürsü Bayrağı',
    subtitleAr: 'تصوير صالة معارض دولية — شرشف بنفسجي ملكي بحافة برتقالية + راية منصة خطابة وكتالوجات مطبوعة',
    subtitleTr: 'Uluslararası fuar salonu — Kraliyet Moru baskılı masa örtüsü ve kürsü bayrağı',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج MASA-ORTUSU-BASKI فقط',
    usageTr: 'Sadece MASA-ORTUSU-BASKI ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_masa_ortusu_baski.jpg',
    downloadName: 'ALAA_MASA_ORTUSU_BASKI.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_ucgen_sus_bayrak',
    productId: 'PRJ-UCGEN-SUS',
    section: 'display_flags',
    titleAr: 'حبال أعلام زينة مثلثات للشوارع والافتتاحات 20×35 سم',
    titleTr: 'İpe Dizili Üçgen Meydan Süsleme Bayrağı (20x35 cm)',
    subtitleAr: 'تصوير شارع افتتاح حيوي — مثلثات بنفسجية وبرتقالية وبيضاء بشعار ALAA و BÜYÜK AÇILIŞ و %20 İNDİRİM',
    subtitleTr: 'Açılış caddesi çekimi — BÜYÜK AÇILIŞ • ALAA REKLAM • %20 İNDİRİM üçgen süsleme',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-UCGEN-SUS فقط',
    usageTr: 'Sadece PRJ-UCGEN-SUS ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_ucgen_sus_bayrak.jpg',
    downloadName: 'ALAA_PRJ_UCGEN_SUS.jpg',
    surfaceBg: 'bg-sky-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_ozel_teshir_standi',
    productId: 'SKYL8T53BK',
    section: 'display_flags',
    titleAr: 'ستاند عرض منتجات مخصص للمحلات والصيدليات (تفصيل خاص)',
    titleTr: 'Özel Ürün Teşhir Standı (Mağaza & Eczane)',
    subtitleAr: 'تصوير داخل صيدلية/متجر تجميل فاخر — 4 رفوف بإضاءة LED وهيدر CNC ملكي ÖZEL TEŞHİR STANDI',
    subtitleTr: 'Modern eczane & kozmetik mağazası çekimi — LED aydınlatmalı özel tasarım teşhir standı',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج SKYL8T53BK فقط',
    usageTr: 'Sadece SKYL8T53BK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_ozel_teshir_standi.jpg',
    downloadName: 'ALAA_SKYL8T53BK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },

  // --- ROYAL PURPLE + ORANGE 1-TO-1 BESPOKE PRODUCTS (BATCH 3) ---
  {
    id: 'prod_ac_kapa_cerceve',
    productId: 'AC-KAPA-CERCEVE',
    section: 'display_flags',
    titleAr: 'إطار ألمنيوم جداري كليك سهل الفتح للبوسترات',
    titleTr: 'Alüminyum Aç-Kapa Çerçeve (Click Frame)',
    subtitleAr: 'تصوير داخلي واقعي لإطار ألمنيوم كليك — HIZLI AFİŞ DEĞİŞİMİ • PROFESYONEL SUNUM • +90 53 606 18 314',
    subtitleTr: 'Duvar tipi alüminyum aç-kapa çerçeve — HIZLI AFİŞ DEĞİŞİMİ • PROFESYONEL SUNUM',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج AC-KAPA-CERCEVE فقط',
    usageTr: 'Sadece AC-KAPA-CERCEVE ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_ac_kapa_cerceve.jpg',
    downloadName: 'ALAA_AC_KAPA_CERCEVE.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_ayakli_poster_pano',
    productId: 'AYAKLI-POSTER-PANO',
    section: 'display_flags',
    titleAr: 'ستاند بوستر أرضي بوجهين مرتفع للمولات والمعارض',
    titleTr: 'Ayaklı Çift Taraflı Poster Standı / Pano',
    subtitleAr: 'تصوير مول حقيقي — MARKANIZA DEĞER KATAN BASKI GÜCÜ • ONLINE SİPARİŞ • WORLDWIDE SHIPPING',
    subtitleTr: 'AVM içi çift taraflı dikey poster standı — MARKANIZA DEĞER KATAN BASKI GÜCÜ',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج AYAKLI-POSTER-PANO فقط',
    usageTr: 'Sadece AYAKLI-POSTER-PANO ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_ayakli_poster_pano.jpg',
    downloadName: 'ALAA_AYAKLI_POSTER_PANO.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_logolu_paspas',
    productId: 'LOGOLU-PASPAS',
    section: 'display_flags',
    titleAr: 'سجادة وممسحة مدخل المحلات والشركات بالشعار',
    titleTr: 'Logolu Kapı Önü Giriş Paspası',
    subtitleAr: 'تصوير مدخل زجاجي فاخر — سجادة مدخل بنفسجية ملكية بحواف مطاطية وشعار ALAA REKLAM • HOŞ GELDİNİZ',
    subtitleTr: 'Kurumsal cam giriş çekimi — Kraliyet Moru logolu ağır hizmet paspası • HOŞ GELDİNİZ',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج LOGOLU-PASPAS فقط',
    usageTr: 'Sadece LOGOLU-PASPAS ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_logolu_paspas.jpg',
    downloadName: 'ALAA_LOGOLU_PASPAS.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_sisme_balon',
    productId: 'SISME-BALON-SERIES',
    section: 'display_flags',
    titleAr: 'البالون الهوائي الراقص للافتتاحات (Gel Gel Balon)',
    titleTr: 'Şişme Gel Gel Balon (Açılış Balonu)',
    subtitleAr: 'تصوير خارجي حقيقي أمام واجهة افتتاح — بالون راقص HOŞ GELDİNİZ بالبنفسجي والبرتقالي',
    subtitleTr: 'Açılış dış mekan çekimi — HOŞ GELDİNİZ şişme gel gel balon',
    usageAr: 'مربوط بخيار البالون الراقص (GEL-BALON) لمنتج SISME-BALON-SERIES',
    usageTr: 'SISME-BALON-SERIES Gel Gel Balon varyantına bağlandı',
    imageUrl: '/assets/catalog/display/prod_sisme_balon.jpg',
    downloadName: 'ALAA_SISME_GEL_BALON.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'خيار فرعي 1/2 — بالون راقص ★',
    badgeTr: 'Varyant 1/2 — Gel Balon ★',
    liveInStore: true,
  },
  {
    id: 'disp_sisme_kemer',
    productId: 'SISME-BALON-SERIES',
    section: 'display_flags',
    titleAr: 'بوابة وقوس هوائي عملاق للافتتاحات والماراثونات (Şişme Kemer)',
    titleTr: 'Şişme Açılış Kemeri / Şişme Tak (SISME-KEMER)',
    subtitleAr: 'قوس وبوابة افتتاح هوائية منفردة BÜYÜK AÇILIŞ • HOŞ GELDİNİZ بالبنفسجي الملكي والبرتقالي بدون أرقام مقاس',
    subtitleTr: 'Tekil şişme açılış kemeri — BÜYÜK AÇILIŞ • HOŞ GELDİNİZ • +90 53 606 18 314',
    usageAr: 'مربوط بخيار البوابة الهوائية (SISME-KEMER) لمنتج SISME-BALON-SERIES',
    usageTr: 'SISME-BALON-SERIES Şişme Kemer varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_sisme_kemer.jpg',
    downloadName: 'ALAA_SISME_KEMER.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'خيار فرعي 2/2 — بوابة هوائية ★',
    badgeTr: 'Varyant 2/2 — Şişme Kemer ★',
    liveInStore: true,
  },
  {
    id: 'prod_insta_frame',
    productId: 'TRD-INSTA-FRAME',
    section: 'display_flags',
    titleAr: 'إطار التصوير الإعلاني إنستغرام للمعارض 70×100 سم',
    titleTr: 'Instagram Hatıra Fotoğraf Çerçevesi (70x100 cm)',
    subtitleAr: 'لوح PVC 5مم مفرغ الوسط بحواف CNC — @fotoalaareklam • Mersin, Türkiye • #AlaaReklam #Matbaa',
    subtitleTr: '5mm CNC kesim boşluklu fotoğraf çerçevesi — @fotoalaareklam • #AlaaReklam #Matbaa',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج TRD-INSTA-FRAME فقط',
    usageTr: 'Sadece TRD-INSTA-FRAME ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_insta_frame.jpg',
    downloadName: 'ALAA_TRD_INSTA_FRAME.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pos_cutout',
    productId: 'POS-CUTOUT',
    section: 'display_flags',
    titleAr: 'ستاند مجسم بالحجم الطبيعي مقصوص CNC ديكوتا 170×60',
    titleTr: 'Ayaklı Dekota / Kartonet Maket Standı (170x60 cm)',
    subtitleAr: 'مجسم مقصوص بالحجم الطبيعي مع مسند خلفي حقيقي — %20 AÇILIŞ İNDİRİMİ • +90 53 606 18 314',
    subtitleTr: 'Gerçek boyutlu CNC kontur kesim ayaklı maket — %20 AÇILIŞ İNDİRİMİ',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج POS-CUTOUT فقط',
    usageTr: 'Sadece POS-CUTOUT ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_pos_cutout.jpg',
    downloadName: 'ALAA_POS_CUTOUT.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },

  // --- ROYAL PURPLE + ORANGE 1-TO-1 BESPOKE PRODUCTS (BATCH 2) ---
  {
    id: 'prod_damla_bayrak',
    productId: 'PRJ-DAMLA',
    section: 'display_flags',
    titleAr: 'طقم علم الدمعة (قطرة الماء) المشدود كامل',
    titleTr: 'Damla Yelken Bayrak Takım',
    subtitleAr: 'الهوية الجديدة: البنفسجي الملكي الغامق #2A0E4A + #5E239D + البرتقالي #F55628 • MARKANIZI ZİRVEYE TAŞIYIN',
    subtitleTr: 'Yeni Kraliyet Moru (#2A0E4A / #5E239D) & Turuncu (#F55628) — MARKANIZI ZİRVEYE TAŞIYIN',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-DAMLA فقط',
    usageTr: 'Sadece PRJ-DAMLA ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_damla_bayrak.jpg',
    downloadName: 'ALAA_PRJ_DAMLA.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_l_yelken_bayrak',
    productId: 'PRJ-LBAYRAK',
    section: 'display_flags',
    titleAr: 'طقم علم حرف L المستطيل المشدود 75×250 سم',
    titleTr: 'L Tipi Yelken Bayrak Takım (75x250 cm)',
    subtitleAr: 'بنفسجي ملكي + برتقالي في ضوء الغروب الذهبي • YENİ NESİL DİJİTAL BASKI • ONLINE SİPARİŞ',
    subtitleTr: 'Altın saat dış mekan çekimi — YENİ NESİL DİJİTAL BASKI • ONLINE SİPARİŞ',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-LBAYRAK فقط',
    usageTr: 'Sadece PRJ-LBAYRAK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_l_yelken_bayrak.jpg',
    downloadName: 'ALAA_PRJ_LBAYRAK.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_ayakli_menu_stand',
    productId: 'AYAKLI-MENU-STAND',
    section: 'display_flags',
    titleAr: 'ستاند منيو مطاعم وإرشاد أرضي مائل من الألمنيوم',
    titleTr: 'Ayaklı Menü Pano ve Yönlendirme Standı (A3)',
    subtitleAr: 'تصوير لوبي رخامي فاخر — ستاند ألمنيوم مائل بتصميم منيو بنفسجي ملكي وبرتقالي',
    subtitleTr: 'Lüks mermer lobi çekimi — Kraliyet Moru kurumsal menü & yönlendirme tasarımı',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج AYAKLI-MENU-STAND فقط',
    usageTr: 'Sadece AYAKLI-MENU-STAND ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_ayakli_menu_stand.jpg',
    downloadName: 'ALAA_AYAKLI_MENU_STAND.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_pleksi_foyluk',
    productId: 'PLEKSI-FOYLUK',
    section: 'display_flags',
    titleAr: 'حامل منيو وأسعار أكريليك شفاف للطاولات (T & L)',
    titleTr: 'Pleksi Masaüstü Menü Tutucu / Fiyatlık (T ve L Tipi)',
    subtitleAr: 'تصوير منتج منفرد لحامل أكريليك شفاف L مع بطاقة ALAA REKLAM MATBAA ورمز QR والواتساب +90 53 606 18 314',
    subtitleTr: 'Tekil şeffaf L tipi pleksi stant — ALAA REKLAM MATBAA QR Menü & Online Sipariş',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PLEKSI-FOYLUK فقط',
    usageTr: 'Sadece PLEKSI-FOYLUK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_pleksi_foyluk.jpg?v=v2',
    downloadName: 'ALAA_PLEKSI_FOYLUK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مصحّح — منتج منفرد 1:1 ★',
    badgeTr: 'Güncel — Tekil Ürün 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_sans_carki',
    productId: 'SANS-CARKI',
    section: 'display_flags',
    titleAr: 'ستاند عجلة الحظ الترويجية للمعارض والافتتاحات',
    titleTr: 'Baskılı Şans Çarkı / Çarkıfelek Standı',
    subtitleAr: 'تصوير مول حقيقي — عجلة حظ ملكية بالبنفسجي الغامق والحيوي والبرتقالي مع جوائز تركية حقيقية',
    subtitleTr: 'AVM/Etkinlik gerçek çekimi — Kraliyet Moru & Turuncu şans çarkı ve ödül dilimleri',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج SANS-CARKI فقط',
    usageTr: 'Sadece SANS-CARKI ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_sans_carki.jpg',
    downloadName: 'ALAA_SANS_CARKI.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_a_pano_stand',
    productId: 'A-PANO-STAND',
    section: 'display_flags',
    titleAr: 'ستاند رصيف ألمنيوم قابل للطي بوجهين (A-Pano)',
    titleTr: 'Çift Taraflı Alüminyum A-Pano Kaldırım Standı',
    subtitleAr: 'تصوير شارع أوروبي/تركي راقٍ — AÇILIŞA ÖZEL BÜYÜK FIRSAT • +90 53 606 18 314',
    subtitleTr: 'Gerçek cadde çekimi — AÇILIŞA ÖZEL BÜYÜK FIRSAT • +90 53 606 18 314',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج A-PANO-STAND فقط',
    usageTr: 'Sadece A-PANO-STAND ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_a_pano_stand.jpg',
    downloadName: 'ALAA_A_PANO_STAND.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'جديد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Yeni — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },

  // --- UMBRELLA 2 BATCH 1 (13 PREVIOUS 1:1 PRODUCTS) ---
  {
    id: 'prod_orumcek_stand',
    productId: 'ORUMCEK-STAND',
    section: 'display_flags',
    titleAr: 'ستاند بوب أب مسرح معارض ومؤتمرات عنكبوتي',
    titleTr: 'Örümcek Stand (Pop-Up Stand 3x3)',
    subtitleAr: 'جدار معارض منحنٍ بإضاءتين + طاولة حقيبة بعجلات + عبارات تسويقية',
    subtitleTr: '3x3 oval fuar duvarı, spot ışıkları ve tekerlekli çanta bankosu',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج ORUMCEK-STAND فقط',
    usageTr: 'Sadece ORUMCEK-STAND ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_orumcek_stand.jpg?v=royal',
    downloadName: 'ALAA_ORUMCEK_STAND.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'موحّد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Güncel — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_xbanner_stand',
    productId: 'XBANNER-SERIES',
    section: 'display_flags',
    titleAr: 'ستاند إكس بنر طقم كامل مع الطباعة (80×180 سم)',
    titleTr: 'X-Banner Stand Baskılı Takım (#18-XBANNER)',
    subtitleAr: 'هيكل X خلفي مرئي بوضوح بهوية البنفسجي الملكي والبرتقالي وتصميم إعلاني مميز',
    subtitleTr: 'Arka X gergi ayakları, 4 kuşgözü ve Kraliyet Moru kampanya tasarımı',
    usageAr: 'مربوط بخيار الطقم الكامل (#18-XBANNER) لمنتج XBANNER-SERIES',
    usageTr: 'XBANNER-SERIES Baskılı Takım varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/prod_xbanner_stand.jpg?v=royal',
    downloadName: 'ALAA_XBANNER_STAND.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 1/2 — طقم كامل ★',
    badgeTr: 'Varyant 1/2 — Tam Takım ★',
    liveInStore: true,
  },
  {
    id: 'disp_xbanner_mekanizma',
    productId: 'XBANNER-SERIES',
    section: 'display_flags',
    titleAr: 'هيكل ستاند إكس بنر فارغ بدون طباعة (#21-XMEK)',
    titleTr: 'X-Banner Sadece Mekanizma (Baskısız — #21-XMEK)',
    subtitleAr: 'هيكل فايبرجلاس وألمنيوم أسود مطفي فارغ مع خطاطيف الزوايا الأربع وحقيبة القماش بدون بوستر مطبوع',
    subtitleTr: 'Baskısız siyah fiber X-Banner iskeleti, 4 köşe kancası ve taşıma kılıfı',
    usageAr: 'مربوط بخيار الهيكل الفارغ (#21-XMEK) لمنتج XBANNER-SERIES',
    usageTr: 'XBANNER-SERIES Sadece Mekanizma varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_xbanner_mekanizma.jpg',
    downloadName: 'ALAA_XBANNER_MEKANIZMA_ONLY.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 2/2 — هيكل فقط ★',
    badgeTr: 'Varyant 2/2 — Sadece Mekanizma ★',
    liveInStore: true,
  },
  {
    id: 'prod_l_masa_bayrak',
    productId: 'PRJ-LMASA',
    section: 'display_flags',
    titleAr: 'علم طاولة عمودي مشدود على شكل حرف L (8×28 سم)',
    titleTr: 'L Tipi Masa Bayrağı Takım (8x28 cm)',
    subtitleAr: 'سارية كروم مفردة بذراع أفقي L تحفظ العلم مشدوداً دائماً',
    subtitleTr: 'Tek krom direk ve yatay kol ile her zaman gergin saten bayrak',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-LMASA فقط',
    usageTr: 'Sadece PRJ-LMASA ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_l_masa_bayrak.jpg?v=royal',
    downloadName: 'ALAA_PRJ_LMASA.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'موحّد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Güncel — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_t_masa_bayrak',
    productId: 'PRJ-TMASA',
    section: 'display_flags',
    titleAr: 'علم طاولة مزدوج عمودي على شكل حرف T (8×28 سم ×2)',
    titleTr: 'T Tipi Masa Bayrağı Takım (8x28 cm x2)',
    subtitleAr: 'عمود كروم مركزي بذراع T متناظر بالبنفسجي الملكي والأبيض والبرتقالي',
    subtitleTr: 'Simetrik T bar üzerinde Kraliyet Moru & Beyaz ikili saten bayrak',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج PRJ-TMASA فقط',
    usageTr: 'Sadece PRJ-TMASA ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_t_masa_bayrak.jpg?v=royal',
    downloadName: 'ALAA_PRJ_TMASA.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'موحّد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Güncel — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_gonder_bayrak',
    productId: 'GONDER-SERIES',
    section: 'display_flags',
    titleAr: 'أعلام السواري الخارجية للمباني والشركات',
    titleTr: 'Gönder Bayrağı Serisi (Dış Mekan Direk)',
    subtitleAr: 'تصوير سارية ألمنيوم منفردة ترفرف بعلم راشيل بنفسجي ملكي مع شعار ALAA REKLAM MATBAA والشحن الدولي',
    subtitleTr: 'Kurumsal bina önünde tekil Kraliyet Moru gönder bayrağı',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج GONDER-SERIES فقط',
    usageTr: 'Sadece GONDER-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_gonder_bayrak.jpg?v=v2',
    downloadName: 'ALAA_GONDER_BAYRAK.jpg',
    surfaceBg: 'bg-sky-100',
    badgeAr: 'مصحّح — منتج منفرد 1:1 ★',
    badgeTr: 'Güncel — Tekil Ürün 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'prod_ayakli_brosurluk',
    productId: 'AYAKLI-BROSURLUK',
    section: 'display_flags',
    titleAr: 'ستاند عرض البروشورات والكتالوجات الأرضي (Z-Stand A4)',
    titleTr: 'Ayaklı Broşürlük / Katalog Standı (Z-Stand A4)',
    subtitleAr: 'حامل Z ألمنيوم متعدد الطوابق مع بروشورات مطبوعة حقيقية',
    subtitleTr: 'Katlanabilir alüminyum gövde ve A4 katalog rafları',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج AYAKLI-BROSURLUK فقط',
    usageTr: 'Sadece AYAKLI-BROSURLUK ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/prod_ayakli_brosurluk.jpg?v=royal',
    downloadName: 'ALAA_AYAKLI_BROSURLUK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'موحّد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Güncel — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'rollup_sample',
    productId: 'ROLLUP-SERIES',
    section: 'display_flags',
    titleAr: 'ستاند رول أب بنر ألمنيوم كامل مع الطباعة (85×200 / 100×200)',
    titleTr: 'Roll-Up Banner Stand Baskılı Takım',
    subtitleAr: 'النسخة الملكية المحدّثة بالبنفسجي الغامق والبرتقالي والشعار المتوّج الجديد',
    subtitleTr: 'Kraliyet Moru & Turuncu resmi kimlikle güncellenmiş baskılı takım',
    usageAr: 'مربوط بخيارات الطقم الكامل لمنتج ROLLUP-SERIES',
    usageTr: 'ROLLUP-SERIES baskılı takım varyantlarına bağlandı',
    imageUrl: '/assets/products/rollup_alaa_sample.jpg?v=royal',
    downloadName: 'ALAA_ROLLUP_SERIES.jpg',
    surfaceBg: 'bg-slate-100',
    badgeAr: 'خيار فرعي — طقم كامل ★',
    badgeTr: 'Varyant — Baskılı Takım ★',
    liveInStore: true,
  },
  {
    id: 'disp_rollup_mekanizma',
    productId: 'ROLLUP-SERIES',
    section: 'display_flags',
    titleAr: 'هيكل وماكينة رول أب ألمنيوم فارغة بدون طباعة (#20)',
    titleTr: 'Roll-Up Banner Sadece Mekanizma (Baskısız)',
    subtitleAr: 'كاسيت الألمنيوم القابل للسحب مع عمود التثبيت والعارضة العلوية وحقيبة القماش السوداء بدون طباعة',
    subtitleTr: 'Baskısız alüminyum kaset, katlanabilir arka direk ve siyah taşıma çantası',
    usageAr: 'مربوط بخيار الهيكل الفارغ (#20) لمنتج ROLLUP-SERIES',
    usageTr: 'ROLLUP-SERIES Sadece Mekanizma (#20) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_rollup_mekanizma.jpg',
    downloadName: 'ALAA_ROLLUP_MEKANIZMA_ONLY.jpg',
    surfaceBg: 'bg-slate-100',
    badgeAr: 'خيار فرعي — هيكل فقط ★',
    badgeTr: 'Varyant — Sadece Mekanizma ★',
    liveInStore: true,
  },
  {
    id: 'disp_yelken_flag',
    productId: 'YELKEN-SERIES',
    section: 'display_flags',
    titleAr: 'علم شراع وريشة إعلاني طقم كامل مع السارية والقاعدة (#38)',
    titleTr: 'Yelken Bayrak Takım (Direk + Bidon + Kumaş)',
    subtitleAr: 'تصوير علم شراع منفرد بقاعدة مياه ثقيلة وبيانات ALAA REKLAM MATBAA الكاملة',
    subtitleTr: 'Tekil su bidonlu yelken bayrak takımı — tam kurumsal baskı',
    usageAr: 'مربوط بخيار الطقم الكامل (#38) لمنتج YELKEN-SERIES',
    usageTr: 'YELKEN-SERIES Takım (#38) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_yelken_flag.jpg?v=v2',
    downloadName: 'ALAA_YELKEN_SERIES.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'خيار فرعي 1/2 — طقم كامل ★',
    badgeTr: 'Varyant 1/2 — Tam Takım ★',
    liveInStore: true,
  },
  {
    id: 'disp_yelken_kumas',
    productId: 'YELKEN-SERIES',
    section: 'display_flags',
    titleAr: 'غيار قماش علم ريشة مطبوع فقط بدون سارية وقاعدة (#39)',
    titleTr: 'Yelken Bayrak Sadece Kumaş (Direksiz / Bidonsuz)',
    subtitleAr: 'قماش راشيل مطبوع مع جيب السارية الأسود المقوّى وحلقة التثبيت فقط بدون سارية أو قاعدة',
    subtitleTr: 'Sadece baskılı raşel yelken kumaşı ve siyah direk kılıfı — direksiz',
    usageAr: 'مربوط بخيار غيار القماش (#39) لمنتج YELKEN-SERIES',
    usageTr: 'YELKEN-SERIES Sadece Kumaş (#39) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_yelken_kumas.jpg',
    downloadName: 'ALAA_YELKEN_KUMAS_ONLY.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 2/2 — قماش فقط ★',
    badgeTr: 'Varyant 2/2 — Sadece Kumaş ★',
    liveInStore: true,
  },
  {
    id: 'disp_makam_flag',
    productId: 'MAKAM-SERIES',
    section: 'display_flags',
    titleAr: 'طقم علم مقام رسمي بسارية ذهبية جولد وهدب ذهبي (#48)',
    titleTr: 'Gold Makam Bayrağı Takımı (Pirinç Direk + Saten)',
    subtitleAr: 'خيار 1/5: علم مقام ساتان مبطن فاخر بسارية ذهبية جولد وهدب ذهبي بجانب مكتب المدير التنفيذي',
    subtitleTr: 'Yönetici ofisinde tekil Kraliyet Moru saten makam bayrağı ve gold pirinç direk',
    usageAr: 'مربوط بالخيار الذهبي (#48) لمنتج MAKAM-SERIES',
    usageTr: 'MAKAM-SERIES Gold Takım (#48) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_makam_flag.jpg?v=v2',
    downloadName: 'ALAA_MAKAM_GOLD_TAKIM.jpg',
    surfaceBg: 'bg-stone-900',
    badgeAr: 'خيار فرعي 1/5 — طقم ذهبي ★',
    badgeTr: 'Varyant 1/5 — Gold Takım ★',
    liveInStore: true,
  },
  {
    id: 'disp_makam_krom_takim',
    productId: 'MAKAM-SERIES',
    section: 'display_flags',
    titleAr: 'طقم علم مقام رسمي بسارية كروم فضي لامع (#90)',
    titleTr: 'Krom Makam Bayrağı Takımı (Krom Direk + Saten)',
    subtitleAr: 'خيار 2/5: علم مقام ساتان بنفسجي ملكي على سارية كروم ستانلس فضية بقاعدة ثقيلة وحربة فضية',
    subtitleTr: 'Parlak paslanmaz krom makam direği ve Kraliyet Moru çift kat saten makam bayrağı',
    usageAr: 'مربوط بالخيار الفضي الكروم (#90) لمنتج MAKAM-SERIES',
    usageTr: 'MAKAM-SERIES Krom Takım (#90) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_makam_krom_takim.jpg',
    downloadName: 'ALAA_MAKAM_KROM_TAKIM.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 2/5 — طقم كروم ★',
    badgeTr: 'Varyant 2/5 — Krom Takım ★',
    liveInStore: true,
  },
  {
    id: 'disp_makam_kumas',
    productId: 'MAKAM-SERIES',
    section: 'display_flags',
    titleAr: 'غيار قماش علم مقام ساتان مبطن فقط بدون سارية (#79)',
    titleTr: 'Makam Bayrağı Sadece Kumaş (Direksiz)',
    subtitleAr: 'خيار 3/5: قماش علم مقام ساتان مبطن بهدب ذهبي مفرود على المكتب بدون أي سارية أو قاعدة',
    subtitleTr: 'Sadece çift kat tela destekli saçaklı saten makam bayrağı kumaşı — direksiz',
    usageAr: 'مربوط بخيار غيار القماش (#79) لمنتج MAKAM-SERIES',
    usageTr: 'MAKAM-SERIES Sadece Kumaş (#79) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_makam_kumas.jpg',
    downloadName: 'ALAA_MAKAM_KUMAS_ONLY.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 3/5 — قماش فقط ★',
    badgeTr: 'Varyant 3/5 — Sadece Kumaş ★',
    liveInStore: true,
  },
  {
    id: 'disp_makam_krom_direk',
    productId: 'MAKAM-SERIES',
    section: 'display_flags',
    titleAr: 'سارية وحامل علم مقام ستانلس كروم فضي فقط بدون قماش (PRJ-KROM-DIREK)',
    titleTr: 'Krom Makam Bayrak Direği (Sadece Direk)',
    subtitleAr: 'خيار 4/5: سارية مقام ستانلس كروم فضي فارغة مع القاعدة الثقيلة والعارضة والحربة بدون قماش',
    subtitleTr: 'Sadece parlak paslanmaz krom makam direği, T aparatı ve ağırlıklı taban — kumaşsız',
    usageAr: 'مربوط بخيار سارية الكروم (PRJ-KROM-DIREK) لمنتج MAKAM-SERIES',
    usageTr: 'MAKAM-SERIES Krom Direk (PRJ-KROM-DIREK) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_makam_krom_direk.jpg',
    downloadName: 'ALAA_MAKAM_KROM_DIREK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 4/5 — سارية كروم ★',
    badgeTr: 'Varyant 4/5 — Krom Direk ★',
    liveInStore: true,
  },
  {
    id: 'disp_makam_gold_direk',
    productId: 'MAKAM-SERIES',
    section: 'display_flags',
    titleAr: 'سارية وحامل علم مقام ذهبي جولد فقط بدون قماش (PRJ-GOLD-DIREK)',
    titleTr: 'Gold Makam Bayrak Direği (Sadece Pirinç Direk)',
    subtitleAr: 'خيار 5/5: سارية مقام نحاس ذهبي جولد فارغة مع القاعدة الثقيلة والعارضة والحربة بدون قماش',
    subtitleTr: 'Sadece parlak sarı pirinç (gold) makam direği, T aparatı ve taban — kumaşsız',
    usageAr: 'مربوط بخيار السارية الذهبية (PRJ-GOLD-DIREK) لمنتج MAKAM-SERIES',
    usageTr: 'MAKAM-SERIES Gold Direk (PRJ-GOLD-DIREK) varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_makam_gold_direk.jpg',
    downloadName: 'ALAA_MAKAM_GOLD_DIREK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 5/5 — سارية ذهبية ★',
    badgeTr: 'Varyant 5/5 — Gold Direk ★',
    liveInStore: true,
  },
  {
    id: 'disp_masa_flag',
    productId: 'MASA-SERIES',
    section: 'display_flags',
    titleAr: 'علم طاولة مفرد بقاعدة كروم أحادية (1 علم — 15×22.5 سم)',
    titleTr: 'Tekli Masa Bayrağı Takımı (1 Bayrak)',
    subtitleAr: 'خيار 1 علم: قاعدة كروم مفردة مع علم ساتان مزدوج بنفسجي ملكي وبيانات ALAA REKLAM MATBAA',
    subtitleTr: 'Tekli krom direkli saten masa bayrağı — tam kurumsal logo ve iletişim bilgisi',
    usageAr: 'مربوط بالخيار الفردي لمنتج MASA-SERIES',
    usageTr: 'MASA-SERIES Tekli varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_masa_flag.jpg?v=v2',
    downloadName: 'ALAA_MASA_1LI.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 1/5 — مفرد ★',
    badgeTr: 'Varyant 1/5 — Tekli ★',
    liveInStore: true,
  },
  {
    id: 'disp_masa_flag_2',
    productId: 'MASA-SERIES',
    section: 'display_flags',
    titleAr: 'علم طاولة ثنائي بقاعدة كروم مزدوجة (2 علم — 15×22.5 سم)',
    titleTr: 'İkili Masa Bayrağı Takımı (2 Bayrak)',
    subtitleAr: 'خيار 2 علم: قاعدة كروم مزدوجة تحمل علمين ساتان متقابلين بهوية ALAA REKLAM MATBAA',
    subtitleTr: 'İkili krom direkli çiftli masa bayrağı — MASA-SERIES varyantı',
    usageAr: 'مربوط بالخيار الثنائي لمنتج MASA-SERIES',
    usageTr: 'MASA-SERIES İkili varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_masa_flag_2.jpg',
    downloadName: 'ALAA_MASA_2LI.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 2/5 — ثنائي ★',
    badgeTr: 'Varyant 2/5 — İkili ★',
    liveInStore: true,
  },
  {
    id: 'disp_masa_flag_3',
    productId: 'MASA-SERIES',
    section: 'display_flags',
    titleAr: 'علم طاولة ثلاثي بقاعدة كروم ثلاثية (3 أعلام — 15×22.5 سم)',
    titleTr: 'Üçlü Masa Bayrağı Takımı (3 Bayrak)',
    subtitleAr: 'خيار 3 أعلام: قاعدة كروم ثلاثية تحمل 3 أعلام ساتان مزدوجة بهوية ALAA REKLAM MATBAA',
    subtitleTr: 'Üçlü krom direkli masa bayrağı — MASA-SERIES varyantı',
    usageAr: 'مربوط بالخيار الثلاثي لمنتج MASA-SERIES',
    usageTr: 'MASA-SERIES Üçlü varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_masa_flag_3.jpg',
    downloadName: 'ALAA_MASA_3LU.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 3/5 — ثلاثي ★',
    badgeTr: 'Varyant 3/5 — Üçlü ★',
    liveInStore: true,
  },
  {
    id: 'disp_masa_flag_4',
    productId: 'MASA-SERIES',
    section: 'display_flags',
    titleAr: 'علم طاولة رباعي بقاعدة كروم رباعية (4 أعلام — 15×22.5 سم)',
    titleTr: 'Dörtlü Masa Bayrağı Takımı (4 Bayrak)',
    subtitleAr: 'خيار 4 أعلام: قاعدة كروم رباعية تحمل 4 أعلام ساتان مزدوجة بهوية ALAA REKLAM MATBAA',
    subtitleTr: 'Dörtlü krom direkli masa bayrağı — MASA-SERIES varyantı',
    usageAr: 'مربوط بالخيار الرباعي لمنتج MASA-SERIES',
    usageTr: 'MASA-SERIES Dörtlü varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_masa_flag_4.jpg',
    downloadName: 'ALAA_MASA_4LU.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 4/5 — رباعي ★',
    badgeTr: 'Varyant 4/5 — Dörtlü ★',
    liveInStore: true,
  },
  {
    id: 'disp_masa_flag_cloth',
    productId: 'MASA-SERIES',
    section: 'display_flags',
    titleAr: 'غيار قماش علم طاولة ساتان مزدوج فقط بدون قاعدة (15×22.5 سم)',
    titleTr: 'Sadece Masa Bayrağı Kumaşı (Direksiz / Tabansız)',
    subtitleAr: 'خيار غيار القماش فقط: قماش ساتان مزدوج مع جيب سارية أبيض مخيط بدون أي قاعدة معدنية',
    subtitleTr: 'Direksiz ve tabansız sadece saten masa bayrağı kumaşı — MASA-SERIES varyantı',
    usageAr: 'مربوط بخيار غيار القماش لمنتج MASA-SERIES',
    usageTr: 'MASA-SERIES Sadece Kumaş varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_masa_flag_cloth.jpg',
    downloadName: 'ALAA_MASA_KUMAS_ONLY.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 5/5 — قماش فقط ★',
    badgeTr: 'Varyant 5/5 — Sadece Kumaş ★',
    liveInStore: true,
  },
  {
    id: 'disp_gonder_kirlangic',
    productId: 'KIRLANGIC-SATEN-SERIES',
    section: 'display_flags',
    titleAr: 'أعلام ورايات ذيل السنونو المعلقة ساتان لامع',
    titleTr: 'Saten Kırlangıç Bayrak Serisi',
    subtitleAr: 'تصوير معماري داخلي في صالة معارض لأعلام ذيل السنونو الساتان بالبنفسجي الملكي والأبيض والبرتقالي',
    subtitleTr: 'Fuar koridorunda asılı Kraliyet Moru & Beyaz saten kırlangıç bayraklar',
    usageAr: 'مربوط 1-لـ-1 حصرياً بمنتج KIRLANGIC-SATEN-SERIES فقط',
    usageTr: 'Sadece KIRLANGIC-SATEN-SERIES ürününe özel 1:1 bağlandı',
    imageUrl: '/assets/catalog/display/disp_gonder_kirlangic.jpg?v=royal',
    downloadName: 'ALAA_KIRLANGIC_SATEN.jpg',
    surfaceBg: 'bg-slate-100',
    badgeAr: 'موحّد — بنفسجي ملكي 1:1 ★',
    badgeTr: 'Güncel — Kraliyet Moru 1:1 ★',
    liveInStore: true,
  },
  {
    id: 'disp_promo_counter',
    productId: 'TANITIM-STAND-SERIES',
    section: 'display_flags',
    titleAr: 'طاولة وكاونتر ترويج بيضاوي (فاصوليا — FASULYE-STAND)',
    titleTr: 'Oval (Fasulye) Tanıtım Standı',
    subtitleAr: 'تصوير واقعي داخل مول/معرض لطاولة الفاصوليا البيضاوية مع هيدر علوي',
    subtitleTr: 'AVM/Fuar gerçek çekimi — oval fasulye tadım standı',
    usageAr: 'مربوط بخيار الفاصوليا (FASULYE-STAND) لمنتج TANITIM-STAND-SERIES',
    usageTr: 'TANITIM-STAND-SERIES Fasulye varyantına bağlandı',
    imageUrl: '/assets/catalog/display/disp_promo_counter.jpg?v=royal',
    downloadName: 'ALAA_TANITIM_FASULYE.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 1/2 — فاصوليا ★',
    badgeTr: 'Varyant 1/2 — Fasulye ★',
    liveInStore: true,
  },
  {
    id: 'disp_promo_kare',
    productId: 'TANITIM-STAND-SERIES',
    section: 'display_flags',
    titleAr: 'طاولة وكاونتر ترويج مربعة (بانسيت — KARE-STAND)',
    titleTr: 'Kare (Panset) Tanıtım Standı',
    subtitleAr: 'كاونتر ترويج مربع بواجهة مستقيمة وزوايا قائمة مع لوحة هيدر علوية بهوية ALAA REKLAM MATBAA',
    subtitleTr: 'Düz kare ön panelli ve üst alınlıklı panset tanıtım standı',
    usageAr: 'مربوط بخيار الكاونتر المربع (KARE-STAND) لمنتج TANITIM-STAND-SERIES',
    usageTr: 'TANITIM-STAND-SERIES Kare varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_promo_kare.jpg',
    downloadName: 'ALAA_TANITIM_KARE.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 2/2 — مربع ★',
    badgeTr: 'Varyant 2/2 — Kare Stand ★',
    liveInStore: true,
  },
  {
    id: 'disp_duba_tiktak',
    productId: 'DUBA-SERIES',
    section: 'display_flags',
    titleAr: 'ستاند دوبا رصيف بلاستيك بقاعدة مياه (DUBA-PLASTIK)',
    titleTr: 'Plastik Su Hazneli Reklam Dubası (DUBA-PLASTIK)',
    subtitleAr: 'تصوير شارع واقعي — دوبا رصيف بلاستيك بنوابض وقاعدة مياه بهوية البنفسجي الملكي والبرتقالي',
    subtitleTr: 'Mağaza önü gerçek çekim — tekil plastik su hazneli reklam dubası',
    usageAr: 'مربوط بخيار البلاستيك (DUBA-PLASTIK) لمنتج DUBA-SERIES',
    usageTr: 'DUBA-SERIES Plastik varyantına bağlandı',
    imageUrl: '/assets/catalog/display/disp_duba_tiktak.jpg?v=royal',
    downloadName: 'ALAA_DUBA_PLASTIK.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 1/2 — بلاستيك ★',
    badgeTr: 'Varyant 1/2 — Plastik ★',
    liveInStore: true,
  },
  {
    id: 'disp_duba_kompozit',
    productId: 'DUBA-SERIES',
    section: 'display_flags',
    titleAr: 'ستاند دوبا كومبوزيت معدني بقص CNC خاص (DUBA-KOMPOZIT)',
    titleTr: 'Özel CNC Kesimli Kompozit Reklam Dubası (DUBA-KOMPOZIT)',
    subtitleAr: 'لوح ألكوبوند كومبوزيت مقصوص بقص CNC خاص على شكل التاج فوق قاعدة ثقيلة بطباعة UV فاخرة',
    subtitleTr: 'Taç formlu özel CNC kontur kesim alüminyum kompozit reklam dubası',
    usageAr: 'مربوط بخيار الكومبوزيت CNC (DUBA-KOMPOZIT) لمنتج DUBA-SERIES',
    usageTr: 'DUBA-SERIES Kompozit CNC varyantına özel bağlandı',
    imageUrl: '/assets/catalog/display/disp_duba_kompozit.jpg',
    downloadName: 'ALAA_DUBA_KOMPOZIT_CNC.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'خيار فرعي 2/2 — كومبوزيت CNC ★',
    badgeTr: 'Varyant 2/2 — Kompozit CNC ★',
    liveInStore: true,
  },

  // --- MASTER PROMOTIONAL BANNER ---
  {
    id: 'promo_banner_main',
    section: 'banners',
    titleAr: 'البنر الإعلاني الرسمي الشامل (16:9)',
    titleTr: 'Resmi Ana Reklam & E-Ticaret Bannerı (16:9)',
    subtitleAr: 'MARKANIZA DEĞER KATAN BASKI & REKLAM GÜCÜ • +90 53 606 18 314 • @fotoalaareklam',
    subtitleTr: 'MARKANIZA DEĞER KATAN BASKI & REKLAM GÜCÜ • +90 53 606 18 314 • @fotoalaareklam',
    usageAr: 'غلاف السوشيال ميديا، الإعلانات الممولة، والبنر الترويجي للشحن الدولي',
    usageTr: 'Sosyal medya kapak, sponsorlu reklamlar, uluslararası kargo tanıtım bannerı',
    imageUrl: '/assets/brand/alaa_promo_banner_main.jpg?v=royal',
    downloadName: 'ALAA_REKLAM_MATBAA_Main_Promo_Banner.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
    liveInStore: true,
  },

  // --- OTHER CORE CATALOG PHOTOS ---
  {
    id: 'prod_tabela_signage',
    section: 'catalog',
    titleAr: 'اللوحات الإعلانية والواجهات المضيئة (Tabela ve Cephe)',
    titleTr: 'Tabela ve Reklam Panoları (3D LED Cephe)',
    subtitleAr: 'تصوير معماري واقعي لواجهة ألكوبوند بنفسجي ملكي مع حروف بارزة LED بيضاء وبرتقالية',
    subtitleTr: 'Kraliyet Moru kompozit cephe ve ışıklı 3D LED kutu harf uygulaması',
    usageAr: 'واجهة الموقع الرئيسية وقسم اللوحات',
    usageTr: 'Ana sayfa vitrini ve tabela kategorisi',
    imageUrl: '/assets/catalog/prod_tabela_signage.jpg?v=royal',
    downloadName: 'ALAA_Catalog_Tabela_ve_Cephe.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
    liveInStore: true,
  },
  {
    id: 'prod_kartvizit_cards',
    section: 'catalog',
    titleAr: 'بطاقات العمل والكروت الفاخرة (Kartvizit)',
    titleTr: 'Kartvizit ve Kartlar (Özel Baskı)',
    subtitleAr: 'كروت 700 غرام بحواف برتقالية ومطبوعات بارزة',
    subtitleTr: 'Turuncu kenarlı kalın kartvizit ve kabartma baskı',
    usageAr: 'واجهة الموقع الرئيسية وقسم الكروت',
    usageTr: 'Ana sayfa vitrini ve kartvizit kategorisi',
    imageUrl: '/assets/catalog/prod_kartvizit_cards.jpg',
    downloadName: 'ALAA_Catalog_Kartvizit_ve_Kartlar.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مربوط بالمتجر ✓',
    badgeTr: 'Mağazada Aktif ✓',
    liveInStore: true,
  },
  {
    id: 'prod_kutu_ambalaj',
    section: 'catalog',
    titleAr: 'العلب وصناديق التغليف والشحن (Kutu ve Ambalaj)',
    titleTr: 'Kutu ve Ambalaj Sistemleri',
    subtitleAr: 'علب مغناطيسية بنفسجية ملكية + كراتين شحن برتقالية + حقيبة ورقية فاخرة',
    subtitleTr: 'Kraliyet Moru mıknatıslı kutu, turuncu kargo kutusu ve karton çanta',
    usageAr: 'واجهة الموقع الرئيسية وقسم التغليف',
    usageTr: 'Ana sayfa vitrini ve ambalaj kategorisi',
    imageUrl: '/assets/catalog/prod_kutu_ambalaj.jpg?v=royal',
    downloadName: 'ALAA_Catalog_Kutu_ve_Ambalaj.jpg',
    surfaceBg: 'bg-slate-100',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
    liveInStore: true,
  },
  {
    id: 'prod_brosur_kurumsal',
    section: 'catalog',
    titleAr: 'البروشورات والكتالوجات والمطبوعات الرسمية',
    titleTr: 'Broşür, Katalog, Antetli Kağıt, Zarf ve Dosya',
    subtitleAr: 'بروشور ثلاثي، ملف شركات، ورق رسمي، ظروف ودفتر',
    subtitleTr: 'Kırımlı broşür, cepli dosya, antetli kağıt ve katalog',
    usageAr: 'واجهة الموقع الرئيسية وقسم المطبوعات الورقية',
    usageTr: 'Ana sayfa vitrini ve kurumsal matbaa',
    imageUrl: '/assets/catalog/prod_brosur_kurumsal.jpg',
    downloadName: 'ALAA_Catalog_Brosur_ve_Kurumsal.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'مربوط بالمتجر ✓',
    badgeTr: 'Mağazada Aktif ✓',
    liveInStore: true,
  },

  // --- STAGE 1: OFFICIAL LOGOS (ROYAL PURPLE + ORANGE EDITION) ---
  {
    id: 'logo_light',
    section: 'logos',
    titleAr: 'الشعار الرئيسي — النسخة الفاتحة الملكية',
    titleTr: 'Ana Logo — Açık Zemin (Kraliyet Moru)',
    subtitleAr: 'ALAA • REKLAM • MATBAA | البنفسجي الملكي الغامق والبرتقالي على أبيض ناصع',
    subtitleTr: 'ALAA • REKLAM • MATBAA | Beyaz zemin üzerinde Kraliyet Moru & Turuncu',
    usageAr: 'الموقع الإلكتروني، الفواتير، الأوراق الرسمية، الكتالوج المطبوع',
    usageTr: 'Web sitesi, faturalar, antetli kağıt, basılı katalog',
    imageUrl: '/assets/brand/alaa_logo_light.jpg?v=royal',
    downloadName: 'ALAA_REKLAM_MATBAA_Logo_Light.jpg',
    surfaceBg: 'bg-white',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
  },
  {
    id: 'logo_dark',
    section: 'logos',
    titleAr: 'الشعار الرئيسي — النسخة الداكنة الملكية',
    titleTr: 'Ana Logo — Koyu Zemin (Kraliyet Moru)',
    subtitleAr: 'خلفية بنفسجي ملكي غامق (#2A0E4A–#3B1464) مع أبيض ناصع وبرتقالي طباعي',
    subtitleTr: 'Koyu Kraliyet Moru (#2A0E4A–#3B1464) üzerinde beyaz ve turuncu',
    usageAr: 'البنرات الإعلانية، الواجهة الداكنة، التوقيع الإلكتروني، اللوحات المضيئة',
    usageTr: 'Reklam bannerları, koyu alanlar, ışıklı tabela, sosyal medya',
    imageUrl: '/assets/brand/alaa_logo_dark.jpg?v=royal',
    downloadName: 'ALAA_REKLAM_MATBAA_Logo_Dark.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
  },
  {
    id: 'brand_icon',
    section: 'logos',
    titleAr: 'الأيقونة المربعة الملكية (الرمز المختصر)',
    titleTr: 'Kare Marka İkonu (Kraliyet Moru Avatar)',
    subtitleAr: 'شعار ALAA المتوّج بالبيكسلات البرتقالية على بنفسجي ملكي غامق',
    subtitleTr: 'Kraliyet Moru üzerinde taçlı ve pikselli ALAA amblemi',
    usageAr: 'مفعّل في الهيدر والفوتر — وجاهز لواتساب وإنستغرام وتيك توك وبوت تيليجرام',
    usageTr: 'Header ve Footer’da aktif — WhatsApp, Instagram, TikTok ve Telegram için hazır',
    imageUrl: '/assets/brand/alaa_brand_icon.jpg?v=royal',
    downloadName: 'ALAA_REKLAM_Avatar_Icon.jpg',
    surfaceBg: 'bg-[#2A0E4A]',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
    liveInStore: true,
  },
  {
    id: 'brand_sheet',
    section: 'logos',
    titleAr: 'عرض تطبيقي واقعي على المطبوعات الملكية',
    titleTr: 'Gerçek Baskı Uygulama Önizlemesi (Kraliyet Moru)',
    subtitleAr: 'كروت بنفسجية بحواف برتقالية + ملف شركات + ورق رسمي + علبة تغليف ملكية',
    subtitleTr: 'Turuncu kenarlı Kraliyet Moru kartvizit + kurumsal dosya + lüks kutu',
    usageAr: 'ملف عرض الهوية البصرية الكاملة للشركات والعملاء',
    usageTr: 'Kurumsal sunum ve marka kimliği görseli',
    imageUrl: '/assets/brand/alaa_brand_sheet.jpg?v=royal',
    downloadName: 'ALAA_REKLAM_Brand_Mockup.jpg',
    surfaceBg: 'bg-stone-100',
    badgeAr: 'موحّد — بنفسجي ملكي ★',
    badgeTr: 'Güncel — Kraliyet Moru ★',
  },
];

// Next Catalog Umbrellas ready for 1-to-1 Royal Purple + Orange production (Umbrella 2 is 35/35 = 100% DONE!)
const NEXT_CATALOG_UMBRELLAS = [
  { id: 'UMBRELLA-1', ar: 'اللوحات والواجهات المضيئة والطباعة الرقمية (Tabela & Cephe)', tr: 'Tabela, Cephe & Dijital Baskı' },
  { id: 'UMBRELLA-3', ar: 'المطبوعات الورقية والكروت والبروشورات (Matbaa & Kurumsal)', tr: 'Kartvizit, Broşür & Kurumsal Matbaa' },
  { id: 'UMBRELLA-4', ar: 'العلب والتغليف والأكياس والهدايا (Ambalaj & Kutu)', tr: 'Kutu, Ambalaj & Çanta' },
  { id: 'UMBRELLA-5', ar: 'الهدايا الدعائية والمنسوجات (Promosyon & Tekstil)', tr: 'Promosyon Ürünleri & Tekstil' },
  { id: 'UMBRELLA-6', ar: 'قص الليزر والأكريليك والإيبوكسي والدعوات (Lazer & Epoksi)', tr: 'Lazer Kesim, Pleksi & Davetiye' },
];

// Official Updated Brand Color Palette — Dark Royal Purple + Vibrant Amethyst + Print Orange (NO NAVY!)
const BRAND_COLORS = [
  { hex: '#2A0E4A', nameAr: 'البنفسجي الملكي الغامق (الأساسي)', nameTr: 'Koyu Kraliyet Moru (Ana)', textClass: 'text-white' },
  { hex: '#3B1464', nameAr: 'البنفسجي الملكي العميق', nameTr: 'Derin Kraliyet Moru', textClass: 'text-white' },
  { hex: '#5E239D', nameAr: 'البنفسجي الحيوي (اللمسات)', nameTr: 'Canlı Ametist Moru (Vurgu)', textClass: 'text-white' },
  { hex: '#F55628', nameAr: 'البرتقالي الطباعي الحيوي', nameTr: 'Canlı Baskı Turuncusu', textClass: 'text-white' },
];

interface CatalogGenPreset {
  sku: string;
  nameAr: string;
  nameTr: string;
  dimensions: string;
  useCase: string;
  material: string;
}

const MISSING_PACKAGING_PRESETS: CatalogGenPreset[] = [
  {
    sku: 'KT1',
    nameAr: 'علبة صابون وقطرات كرتونية مقاس 1',
    nameTr: 'Sabun & Bitkisel Damla Kutusu Ebat 1 (KT1)',
    dimensions: '17.2x21.4 cm مفرود (مقاس علبة مجمعة صغيرة ~ 6.5x9x3 cm)',
    useCase: 'بجانبها قالب صابون زيت زيتون طبيعي مغلف بشريط ورقي وقطارة أعشاب صغيرة 10ml لإظهار المقاس الصغير KT1 بدقة',
    material: '350gr ورق كرتون بريستول مطفي + سلوفان مطفي',
  },
  {
    sku: 'KT3',
    nameAr: 'علبة عطور وشاي متوسطة مقاس 3',
    nameTr: 'Orta Boy Parfüm & Bitki Çayı Kutusu Ebat 3 (KT3)',
    dimensions: '21.4x25.8 cm مفرود (مقاس علبة متوسطة ~ 8x12x4.5 cm)',
    useCase: 'بجانبها زجاجة عطر زجاجية فاخرة 50ml ببخاخ ذهبي لإظهار مقاس علبة العطور المتوسطة KT3 بدقة',
    material: '350gr ورق كرتون بريستول مطفي + سلوفان مطفي',
  },
  {
    sku: 'KT5',
    nameAr: 'علبة كريمات ومستحضرات تجميل مقاس 5',
    nameTr: 'Krem & Kozmetik Kavanoz Kutusu Ebat 5 (KT5)',
    dimensions: '22x28 cm مفرود (علبة مربعة لمرطبان كريم 50ml)',
    useCase: 'بجانبها مرطبان كريم بشرة زجاجي بغطاء خشبي/ذهبي 50ml لإظهار تناسب مقاس KT5',
    material: '350gr ورق كرتون بريستول مطفي + سلوفان مطفي',
  },
  {
    sku: 'KT6',
    nameAr: 'علبة إكسسوارات وهدايا ومكملات مقاس 6',
    nameTr: 'Aksesuar & Takviye Gıda Kutusu Ebat 6 (KT6)',
    dimensions: '24x30 cm مفرود (علبة متوسطة مستطيلة)',
    useCase: 'بجانبها عبوة فيتامينات/مكملات زجاجية داكنة 120 كبسولة لإظهار مقاس KT6',
    material: '350gr ورق كرتون بريستول مطفي + سلوفان مطفي',
  },
  {
    sku: 'CAN1',
    nameAr: 'كيس كرتون فاخر صغير للمجوهرات والعطور مقاس 1',
    nameTr: 'Küçük Boy Lüks Karton Çanta Ebat 1 (17x25x7 cm)',
    dimensions: '17x25x7 cm (عمودي صغير بحبل قطني)',
    useCase: 'بجانبه علبة مجوهرات/ساعة صغيرة لإظهار المقاس الصغير 17x25 سم',
    material: '250gr ورق بريستول فاخر + سلوفان مطفي + حبل قطني',
  },
  {
    sku: 'CAN2',
    nameAr: 'كيس كرتون فاخر عمودي متوسط مقاس 2',
    nameTr: 'Orta Boy Dikey Lüks Karton Çanta Ebat 2 (23x32x6 cm)',
    dimensions: '23x32x6 cm (عمودي متوسط بحبل قطني)',
    useCase: 'بجانبه كتاب/كتالوج A4 لإظهار مقاس الحقيبة 23x32 سم بدقة',
    material: '250gr ورق بريستول فاخر + سلوفان مطفي + حبل قطني',
  },
  {
    sku: 'IM-67-C-SERIES',
    nameAr: 'مناديل معطرة ميني مربعة 6×7 سم',
    nameTr: 'Mini Kare Islak Mendil 6x7 cm (Kuşe CMYK)',
    dimensions: '6x7 cm (مقاس ميني مربع صغير)',
    useCase: 'بجانب فنجان قهوة تركية صغير لإظهار المقاس الميني المربع 6×7 سم',
    material: 'ورق كوشيه سلوفان ثلاثي الطبقات (Triplex)',
  },
  {
    sku: 'IM-5414-C-SERIES',
    nameAr: 'مناديل معطرة طولية رفيعة 5.4×14 سم',
    nameTr: 'İnce Uzun Islak Mendil 5.4x14 cm (Kuşe CMYK)',
    dimensions: '5.4x14 cm (مقاس طولي رفيع أنيق)',
    useCase: 'بجانب شوكة وسكين مطعم لإظهار الشكل الطولي الرفيع 5.4×14 سم',
    material: 'ورق كوشيه سلوفان ثلاثي الطبقات (Triplex)',
  },
  {
    sku: 'IM-714-C-SERIES',
    nameAr: 'مناديل معطرة جامبو كبيرة 7×14 سم',
    nameTr: 'Jumbo Büyük Boy Islak Mendil 7x14 cm',
    dimensions: '7x14 cm (مقاس جامبو عريض للمطاعم)',
    useCase: 'بجانب طبق شواء وكأس عصير لإظهار الحجم الجامبو الكبير 7×14 سم',
    material: 'ورق كوشيه سلوفان ثلاثي الطبقات (Triplex)',
  },
  {
    sku: 'SERVIS-2840-KUSE-SERIES',
    nameAr: 'مفرش طاولة مطاعم ورقي مقاس صغير 28×40 سم',
    nameTr: 'Küçük Boy Amerikan Servis 28x40 cm (Kuşe)',
    dimensions: '28x40 cm (مقاس مدمج للكافيهات والوجبات السريعة)',
    useCase: 'عليه طبق فطور/حلى صغير وفنجان لاتيه لإظهار المقاس المدمج 28×40 سم',
    material: 'ورق كوشيه أبيض مطبوع CMYK',
  },
];

interface CatalogHistoryEntry {
  id: string;
  sku: string;
  nameAr: string;
  nameTr: string;
  dimensions: string;
  useCase: string;
  mode: string;
  clientPrompt: string;
  alaaPrompt: string;
  clientPhotoUrl: string | null;
  alaaPhotoUrl: string | null;
  model: string;
  estimatedCostUsd: number;
  createdAt: string;
}

export const AdminBrandStudio: React.FC<AdminBrandStudioProps> = ({ lang, showToast }) => {
  const isAr = lang === 'ar';
  const [activeFilter, setActiveFilter] = useState<'print_paper' | 'display_flags' | 'all' | 'banners' | 'catalog' | 'logos'>('catalog');
  const [lightboxAsset, setLightboxAsset] = useState<BrandAssetItem | null>(null);
  const [showOriginalCompare, setShowOriginalCompare] = useState(false);

  // AI Dual-Photo Generator & History State
  const [genSku, setGenSku] = useState(MISSING_PACKAGING_PRESETS[0].sku);
  const [genNameAr, setGenNameAr] = useState(MISSING_PACKAGING_PRESETS[0].nameAr);
  const [genNameTr, setGenNameTr] = useState(MISSING_PACKAGING_PRESETS[0].nameTr);
  const [genDimensions, setGenDimensions] = useState(MISSING_PACKAGING_PRESETS[0].dimensions);
  const [genUseCase, setGenUseCase] = useState(MISSING_PACKAGING_PRESETS[0].useCase);
  const [genMaterial, setGenMaterial] = useState(MISSING_PACKAGING_PRESETS[0].material);
  const [genMode, setGenMode] = useState<'both' | 'client' | 'alaa'>('both');
  const [customClientPrompt, setCustomClientPrompt] = useState('');
  const [customAlaaPrompt, setCustomAlaaPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genHistory, setGenHistory] = useState<CatalogHistoryEntry[]>([]);
  const [showGenPanel, setShowGenPanel] = useState(false);
  const [showDriveArchiver, setShowDriveArchiver] = useState(true);

  useEffect(() => {
    let mounted = true;
    authFetch('/api/ai/catalog-generation-history')
      .then((r) => r.json())
      .then((data) => {
        if (mounted && Array.isArray(data?.entries)) {
          setGenHistory(data.entries);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectPreset = (preset: CatalogGenPreset) => {
    setGenSku(preset.sku);
    setGenNameAr(preset.nameAr);
    setGenNameTr(preset.nameTr);
    setGenDimensions(preset.dimensions);
    setGenUseCase(preset.useCase);
    setGenMaterial(preset.material);
    setCustomClientPrompt('');
    setCustomAlaaPrompt('');
  };

  const handleGenerateDualPhotos = async () => {
    if (!genSku.trim() || !genNameAr.trim()) {
      showToast?.(isAr ? 'يرجى تحديد كود المنتج (SKU) واسمه أولاً' : 'Lütfen SKU ve ürün adını girin', 'error');
      return;
    }
    setIsGenerating(true);
    try {
      const resp = await authFetch('/api/ai/generate-catalog-photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku: genSku.trim(),
          nameAr: genNameAr.trim(),
          nameTr: genNameTr.trim(),
          dimensions: genDimensions.trim(),
          useCase: genUseCase.trim(),
          material: genMaterial.trim(),
          mode: genMode,
          customClientPrompt: customClientPrompt.trim(),
          customAlaaPrompt: customAlaaPrompt.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        showToast?.(data?.error || (isAr ? 'تعذر توليد الصور حالياً' : 'Görsel üretilemedi'), 'error');
        setIsGenerating(false);
        return;
      }

      if (data.entry) {
        setGenHistory((prev) => [data.entry, ...prev]);
      }

      // Also persist the newly uploaded Cloudinary URLs directly onto the product document in Firestore if it exists
      const cleanId = genSku.trim().toUpperCase();
      const candidateDocIds = [cleanId, `${cleanId}-SERIES`];
      for (const docId of candidateDocIds) {
        try {
          const imagesArr: string[] = [];
          if (data.clientPhotoUrl) imagesArr.push(data.clientPhotoUrl);
          if (data.alaaPhotoUrl) imagesArr.push(data.alaaPhotoUrl);
          if (imagesArr.length > 0) {
            await updateDoc(doc(db, 'products', docId), {
              ...(data.clientPhotoUrl ? { image: data.clientPhotoUrl } : {}),
              images: imagesArr,
            });
          }
        } catch {}
      }

      showToast?.(
        isAr
          ? `تم توليد ورفع صور المنتج (${cleanId}) إلى Cloudinary وحفظها بنجاح ✓`
          : `${cleanId} görselleri üretildi ve Cloudinary'ye yüklendi ✓`,
        'success'
      );
    } catch (err: any) {
      showToast?.(err?.message || (isAr ? 'حدث خطأ أثناء الاتصال بالخادم' : 'Sunucu hatası'), 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const approvedAssets = ALL_BRAND_ASSETS.filter(
    (item) => !item.imageUrl.includes('/alaa_pkg_')
  ).map((item) => ({
    ...item,
    imageUrl: resolveCloudinaryCatalogUrl(item.imageUrl) || item.imageUrl,
  }));

  const sectionCounts = {
    all: approvedAssets.length,
    catalog: approvedAssets.filter((i) => i.section === 'catalog').length,
    print_paper: approvedAssets.filter((i) => i.section === 'print_paper').length,
    display_flags: approvedAssets.filter((i) => i.section === 'display_flags').length,
    banners: approvedAssets.filter((i) => i.section === 'banners').length,
    logos: approvedAssets.filter((i) => i.section === 'logos').length,
  };
  const cloudinaryHostedCount = approvedAssets.filter((i) =>
    i.imageUrl.startsWith('https://res.cloudinary.com/')
  ).length;
  const localCompressedCount = Math.max(0, approvedAssets.length - cloudinaryHostedCount);

  const visibleAssets =
    activeFilter === 'all'
      ? approvedAssets
      : approvedAssets.filter((item) => item.section === activeFilter);

  const handleCopyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      showToast?.(isAr ? `تم نسخ ${hex}` : `Kopyalandı: ${hex}`, 'success');
    } catch {
      showToast?.(hex, 'info');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Executive Studio Header — High-Contrast Brand Surface */}
      <div className="bg-[#230B3E] rounded-2xl p-6 border border-[#4A1C7A]/70">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-purple-200/85 tabular-nums">
              <span>ALAA REKLAM MATBAA</span>
              <span aria-hidden="true" className="text-purple-400/60">·</span>
              <span>
                {isAr ? `${sectionCounts.all} صورة معتمدة` : `${sectionCounts.all} onaylı görsel`}
              </span>
              <span aria-hidden="true" className="text-purple-400/60">·</span>
              <span className="text-emerald-300 font-semibold">
                {isAr ? `${cloudinaryHostedCount} على Cloudinary` : `${cloudinaryHostedCount} Cloudinary`}
              </span>
              {localCompressedCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-purple-400/60">·</span>
                  <span className="text-amber-200">
                    {isAr ? `${localCompressedCount} محلي مضغوط` : `${localCompressedCount} yerel sıkıştırılmış`}
                  </span>
                </>
              )}
            </div>

            <h2 className="text-2xl md:text-[26px] font-extrabold tracking-tight text-white leading-snug">
              {isAr ? 'استوديو الهوية البصرية والكتالوج' : 'Marka & Katalog Stüdyosu'}
            </h2>

            <p className="text-xs sm:text-sm text-purple-100/80 max-w-2xl leading-relaxed">
              {isAr
                ? 'إدارة صور الكتالوج المعتمدة، توليد الصور المزدوجة بالشعار الرسمي، ومزامنة الأرشيف مع Google Drive وCloudinary بدون تكرار.'
                : 'Onaylı katalog görsellerini yönetin, çift stüdyo fotoğrafı üretin ve arşivi Google Drive ile Cloudinary’ye tekrarsız yedekleyin.'}
            </p>
          </div>

          {/* Primary & Secondary Workspace Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDriveArchiver((v) => !v)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer border ${
                showDriveArchiver
                  ? 'bg-white text-[#230B3E] border-white'
                  : 'bg-[#F55628] hover:bg-[#e0481d] text-white border-transparent'
              }`}
            >
              <i className="fab fa-google-drive"></i>
              <span>
                {showDriveArchiver
                  ? isAr
                    ? 'إغلاق أرشيف Drive وCloudinary'
                    : 'Drive & Cloudinary Arşivini Kapat'
                  : isAr
                  ? 'أرشيف Drive وCloudinary'
                  : 'Drive & Cloudinary Arşivi'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowGenPanel((v) => !v)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer border ${
                showGenPanel
                  ? 'bg-white text-[#230B3E] border-white'
                  : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
              }`}
            >
              <i className="fas fa-wand-magic-sparkles"></i>
              <span>
                {showGenPanel
                  ? isAr
                    ? 'إخفاء محرك التوليد'
                    : 'Üretim Motorunu Gizle'
                  : isAr
                  ? 'محرك التوليد والسجل'
                  : 'AI Üretim Motoru'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowOriginalCompare((v) => !v)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer border ${
                showOriginalCompare
                  ? 'bg-white text-[#230B3E] border-white'
                  : 'bg-white/10 hover:bg-white/20 text-purple-100 border-white/15'
              }`}
            >
              <i className="fas fa-columns"></i>
              <span>
                {showOriginalCompare
                  ? isAr
                    ? 'إخفاء المقارنة'
                    : 'Karşılaştırmayı Gizle'
                  : isAr
                  ? 'مقارنة الشعار'
                  : 'Logo Karşılaştır'}
              </span>
            </button>
          </div>
        </div>

        {/* Single-Row Segmented Filter Tabs */}
        <div className="mt-5 pt-4 border-t border-white/10">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'all', labelAr: 'الكل', labelTr: 'Tümü', count: sectionCounts.all },
              { id: 'print_paper', labelAr: 'المطبوعات الورقية والكروت', labelTr: 'Matbaa & Kartvizit', count: sectionCounts.print_paper },
              { id: 'display_flags', labelAr: 'الستاندات والأعلام', labelTr: 'Display & Bayrak', count: sectionCounts.display_flags },
              { id: 'catalog', labelAr: 'التغليف والعلب والمطاعم', labelTr: 'Ambalaj & HoReCa', count: sectionCounts.catalog },
              { id: 'banners', labelAr: 'البنرات', labelTr: 'Bannerlar', count: sectionCounts.banners },
              { id: 'logos', labelAr: 'الشعارات والأيقونات', labelTr: 'Logolar', count: sectionCounts.logos },
            ].map((tab) => {
              const isActiveTab = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id as any)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 tabular-nums ${
                    isActiveTab
                      ? 'bg-white text-[#230B3E]'
                      : 'text-purple-100/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{isAr ? tab.labelAr : tab.labelTr}</span>
                  <span
                    className={`text-[11px] font-mono ${
                      isActiveTab ? 'text-[#F55628] font-extrabold' : 'text-purple-300/80'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 📁☁️ Google Drive + Cloudinary Dual-Platform Project Images Archiver */}
      {showDriveArchiver && (
        <AdminProjectImagesArchiver
          lang={lang}
          showToast={showToast}
          defaultPromptsByPath={Object.fromEntries(
            ALL_BRAND_ASSETS.filter((item) => item.imageUrl.startsWith('/assets/')).map((item) => [
              `public${item.imageUrl}`,
              [
                item.productId ? `[${item.productId}] ${item.titleAr}` : item.titleAr,
                item.subtitleAr,
                item.usageAr ? `الاستخدام: ${item.usageAr}` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            ])
          )}
        />
      )}

      {/* 🎨☁️ Server-Side Gemini API Dual-Photo Generator + Cloudinary Auto-Uploader + Prompt Log */}
      {showGenPanel && (
        <div className="bg-white rounded-2xl border-2 border-[#5E239D]/30 p-5 md:p-6 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#5E239D] bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200 mb-1.5">
                <i className="fas fa-bolt text-[#F55628]"></i>
                <span>
                  {isAr
                    ? 'محرك توليد الصورتين بمفتاح GEMINI_API_KEY الخاص بك ← رفع تلقائي إلى Cloudinary (sn4easxh)'
                    : 'Kendi GEMINI_API_KEY Anahtarınızla Çift Fotoğraf Üretimi -> Otomatik Cloudinary Yükleme'}
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-slate-900">
                {isAr
                  ? 'توليد صورة المنتج حسب مقاسه ووصفه + الصورة الثانية بشعار ALAA REKLAM • MATBAA الأصلي'
                  : 'Ürün Ölçüsüne Göre Müşteri Numunesi (1. Foto) + Orijinal ALAA REKLAM Logolu Numune (2. Foto)'}
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
              <img src="/assets/brand/alaa_logo_light.jpg" alt="Official Logo" className="h-7 w-auto rounded object-contain border border-slate-200 bg-white px-1" />
              <span>{isAr ? 'مربوط تلقائياً بشعارك الرسمي ومرسين' : 'Orijinal Logo & Mersin Bağlı'}</span>
            </div>
          </div>

          {/* Quick Presets for Unphotographed Packaging SKUs */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              {isAr
                ? 'اختر منتجاً من المقاسات التي تنتظر صورتها الخاصة (أو اكتب أي كود SKU أدناه):'
                : 'Fotoğraf جekimi Bekleyen Ürün Ebatları (Hızlı Seçim):'}
            </label>
            <div className="flex flex-wrap gap-2">
              {MISSING_PACKAGING_PRESETS.map((p) => (
                <button
                  key={p.sku}
                  type="button"
                  onClick={() => handleSelectPreset(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                    genSku === p.sku
                      ? 'bg-[#2A0E4A] text-white border-[#2A0E4A] shadow-xs'
                      : 'bg-slate-50 hover:bg-purple-50 text-slate-800 border-slate-200'
                  }`}
                >
                  <span className="font-mono text-[#F55628]">{p.sku}</span>
                  <span>{isAr ? p.nameAr : p.nameTr}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Product Specifics Form */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isAr ? 'كود المنتج (SKU / ID)' : 'Ürün Kodu (SKU)'}
              </label>
              <input
                type="text"
                value={genSku}
                onChange={(e) => setGenSku(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900"
                placeholder="KT1"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isAr ? 'اسم المنتج (عربي)' : 'Ürün Adı (Arapça)'}
              </label>
              <input
                type="text"
                value={genNameAr}
                onChange={(e) => setGenNameAr(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isAr ? 'المقاس الحقيقي والنسبة' : 'Gerçek Ölçü & Oran'}
              </label>
              <input
                type="text"
                value={genDimensions}
                onChange={(e) => setGenDimensions(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isAr
                  ? 'تخصص المنتج والعنصر المجاور لإظهار المقاس للزبون (مثل: قالب صابون لـ KT1، زجاجة عطر لـ KT3)'
                  : 'Ürün Kullanım Amacı ve Ölçek Gösteren Yan Obje'}
              </label>
              <input
                type="text"
                value={genUseCase}
                onChange={(e) => setGenUseCase(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isAr ? 'وضع التوليد' : 'Üretim Modu'}
              </label>
              <select
                value={genMode}
                onChange={(e) => setGenMode(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 bg-white"
              >
                <option value="both">
                  {isAr ? 'الصورتان معاً (صورة العميل + صورة ALAA REKLAM)' : 'Her İki Fotoğraf (Müşteri + ALAA REKLAM)'}
                </option>
                <option value="client">
                  {isAr ? 'الصورة 1 فقط (نموذج شركة العميل حسب المقاس)' : 'Sadece 1. Fotoğraf (Müşteri Numunesi)'}
                </option>
                <option value="alaa">
                  {isAr ? 'الصورة 2 فقط (بشعار ALAA REKLAM • MATBAA الأصلي)' : 'Sadece 2. Fotoğraf (Orijinal ALAA Logolu)'}
                </option>
              </select>
            </div>
          </div>

          {/* Optional Custom Prompt Overrides */}
          <details className="bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs">
            <summary className="font-bold text-slate-700 cursor-pointer">
              {isAr ? 'تخصيص نص البرومبت يدوياً (اختياري — يتم توليده تلقائياً حسب المقاس والوصف أعلاه)' : 'Prompt Metnini Özelleştir (İsteğe Bağlı)'}
            </summary>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isAr ? 'برومبت الصورة 1 (نموذج العميل):' : '1. Fotoğraf Promptu:'}
                </label>
                <textarea
                  rows={3}
                  value={customClientPrompt}
                  onChange={(e) => setCustomClientPrompt(e.target.value)}
                  placeholder={isAr ? 'اتركه فارغاً لاستخدام البرومبت الهندسي التلقائي المطابق للمقاس...' : 'Otomatik ölçekli prompt için boş bırakın...'}
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isAr ? 'برومبت الصورة 2 (نسخة ALAA REKLAM مع الشعار المرفق):' : '2. Fotoğraf Promptu (ALAA REKLAM):'}
                </label>
                <textarea
                  rows={3}
                  value={customAlaaPrompt}
                  onChange={(e) => setCustomAlaaPrompt(e.target.value)}
                  placeholder={isAr ? 'اتركه فارغاً لدمج شعار ALAA REKLAM • MATBAA وألوان البنفسجي والبرتقالي ومرسين تلقائياً...' : 'Otomatik ALAA REKLAM Mersin kimliği için boş bırakın...'}
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-500">
              {isAr
                ? 'التكلفة التقديرية: ~$0.039 للصورة الواحدة (~$0.078 للصورتين معاً) • يُرفع تلقائياً إلى Cloudinary ويُحفظ في المنتج وسجل البرومبتات.'
                : 'Tahmini Maliyet: ~$0.039 / fotoğraf • Otomatik olarak Cloudinary ve ürün kartına kaydedilir.'}
            </div>
            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGenerateDualPhotos}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2A0E4A] to-[#5E239D] hover:from-[#3B1464] hover:to-[#6d2ab5] disabled:opacity-50 text-white text-xs font-extrabold shadow-sm flex items-center gap-2 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <i className="fas fa-spinner fa-spin text-[#F55628]"></i>
                  <span>{isAr ? 'جاري التوليد والرفع إلى Cloudinary...' : 'Üretiliyor ve Cloudinary’ye Yükleniyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-wand-magic-sparkles text-[#F55628]"></i>
                  <span>
                    {isAr
                      ? `توليد ورفع صور (${genSku}) إلى Cloudinary الآن`
                      : `${genSku} Görsellerini Üret ve Cloudinary'ye Yükle`}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Generation History & Prompts Log */}
          {genHistory.length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-[#2A0E4A] flex items-center gap-2">
                  <i className="fas fa-history text-[#F55628]"></i>
                  <span>
                    {isAr
                      ? `سجل التوليد والبرومبتات المحفوظة (${genHistory.length})`
                      : `Üretim Geçmişi ve Kayıtlı Promptlar (${genHistory.length})`}
                  </span>
                </h4>
              </div>
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {genHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col md:flex-row gap-4 items-start justify-between"
                  >
                    <div className="flex items-center gap-3 shrink-0">
                      {item.clientPhotoUrl && (
                        <a href={item.clientPhotoUrl} target="_blank" rel="noopener noreferrer" className="block">
                          <img
                            src={item.clientPhotoUrl}
                            alt={item.sku}
                            className="w-20 h-20 rounded-lg object-cover border border-slate-300 bg-white"
                          />
                        </a>
                      )}
                      {item.alaaPhotoUrl && (
                        <a href={item.alaaPhotoUrl} target="_blank" rel="noopener noreferrer" className="block">
                          <img
                            src={item.alaaPhotoUrl}
                            alt={`${item.sku} ALAA`}
                            className="w-20 h-20 rounded-lg object-cover border-2 border-[#5E239D] bg-white"
                          />
                        </a>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#2A0E4A] text-orange-300 font-mono font-bold">
                          {item.sku}
                        </span>
                        <span className="font-extrabold text-slate-900">{item.nameAr}</span>
                        <span className="text-slate-500">({item.dimensions})</span>
                        <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          Cloudinary ✓
                        </span>
                      </div>
                      <details className="text-[11px] text-slate-600 pt-1">
                        <summary className="cursor-pointer font-bold text-[#5E239D]">
                          {isAr ? 'عرض البرومبتات المحفوظة وروابط Cloudinary' : 'Kayıtlı Promptları ve Linkleri Gör'}
                        </summary>
                        <div className="mt-2 space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200 font-mono text-[10px]">
                          {item.clientPrompt && (
                            <div>
                              <strong className="text-slate-900">Slide 1 Prompt:</strong> {item.clientPrompt}
                            </div>
                          )}
                          {item.alaaPrompt && (
                            <div>
                              <strong className="text-[#5E239D]">Slide 2 (ALAA REKLAM) Prompt:</strong> {item.alaaPrompt}
                            </div>
                          )}
                        </div>
                      </details>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Original Reference Comparison Drawer */}
      {showOriginalCompare && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isAr ? 'الشعار الأصلي المرفق منك مقابل التطوير الرسمي' : 'Orijinal Logo ve Yeni Resmi Kimlik Karşılaştırması'}
            </h3>
            <span className="text-xs font-medium text-slate-500">ALAA REKLAM → ALAA REKLAM MATBAA</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 flex items-center justify-center h-56">
              <img
                src="/assets/aistudio/Untitl6666e___d-1_12adc3b0.png"
                alt="Original ALAA REKLAM logo"
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="rounded-xl border border-purple-200 bg-white p-4 flex items-center justify-center h-56">
              <img
                src="/assets/brand/alaa_logo_light.jpg"
                alt="Upgraded ALAA REKLAM MATBAA logo"
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Official Royal Purple + Orange Brand Palette */}
      <div className="bg-white rounded-2xl border border-purple-200/80 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-sm font-extrabold text-[#2A0E4A]">
            {isAr ? 'لوحة الألوان الرسمية المعتمدة — البنفسجي الملكي والبرتقالي (اضغط للنسخ)' : 'Resmi Marka Renk Paleti — Kraliyet Moru & Turuncu'}
          </h3>
          <span className="text-xs text-[#5E239D] font-mono font-bold">DARK ROYAL PURPLE × ORANGE</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {BRAND_COLORS.map((color) => (
            <button
              key={color.hex}
              type="button"
              onClick={() => handleCopyHex(color.hex)}
              style={{ backgroundColor: color.hex }}
              className={`rounded-xl p-4 text-start transition-transform hover:scale-[1.01] cursor-pointer shadow-xs ${color.textClass}`}
            >
              <div className="font-mono text-sm font-extrabold">{color.hex}</div>
              <div className="text-xs opacity-95 mt-1 font-medium">
                {isAr ? color.nameAr : color.nameTr}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Assets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {visibleAssets.map((asset) => {
          const isWideBanner = asset.section === 'banners';
          const isCloudinaryHosted = asset.imageUrl.startsWith('https://res.cloudinary.com/');
          return (
            <div
              key={asset.id}
              className={`bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col ${
                isWideBanner ? 'lg:col-span-2' : ''
              }`}
            >
              <div
                onClick={() => setLightboxAsset(asset)}
                className={`relative ${asset.surfaceBg} cursor-zoom-in group overflow-hidden border-b border-slate-100 flex items-center justify-center ${
                  isWideBanner ? 'h-80 md:h-[420px] p-3' : 'h-72 p-3'
                }`}
              >
                <img
                  src={asset.imageUrl}
                  alt={isAr ? asset.titleAr : asset.titleTr}
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full object-contain rounded-lg transition-transform duration-300 group-hover:scale-[1.02]"
                />
                {asset.productId && (
                  <div className="absolute top-3 start-3 px-2.5 py-1 rounded-lg bg-[#2A0E4A]/90 text-orange-300 font-mono text-[10px] font-bold backdrop-blur-xs">
                    {asset.productId}
                  </div>
                )}
                {isCloudinaryHosted && (
                  <div className="absolute bottom-3 start-3 px-2 py-0.5 rounded-md bg-sky-600/90 text-white text-[10px] font-bold backdrop-blur-xs flex items-center gap-1">
                    <i className="fas fa-cloud"></i>
                    <span>Cloudinary CDN ✓</span>
                  </div>
                )}
                <div
                  className={`absolute top-3 end-3 px-2.5 py-1 rounded-lg text-white text-[11px] font-bold backdrop-blur-xs ${
                    asset.badgeAr.includes('بنفسجي') ? 'bg-[#5E239D]/95' : asset.liveInStore ? 'bg-emerald-600/90' : 'bg-slate-900/80'
                  }`}
                >
                  {isAr ? asset.badgeAr : asset.badgeTr}
                </div>
                <div className="absolute bottom-3 end-3 px-2.5 py-1.5 rounded-lg bg-black/65 text-white text-xs font-semibold opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5">
                  <i className="fas fa-search-plus"></i>
                  <span>{isAr ? 'تكبير' : 'Büyüt'}</span>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {isAr ? asset.titleAr : asset.titleTr}
                  </h3>
                  <p className="text-xs font-semibold text-[#5E239D]">
                    {isAr ? asset.subtitleAr : asset.subtitleTr}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed pt-1">
                    <span className="font-bold text-slate-800">{isAr ? 'الربط: ' : 'Bağlantı: '}</span>
                    {isAr ? asset.usageAr : asset.usageTr}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setLightboxAsset(asset)}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-expand"></i>
                    <span>{isAr ? 'معاينة كاملة' : 'Tam Ekran'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyHex(asset.imageUrl)}
                    className="py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    title={asset.imageUrl}
                  >
                    <i className="fas fa-link"></i>
                    <span>{isAr ? 'نسخ رابط السحابة' : 'Bulut Linki'}</span>
                  </button>
                  <a
                    href={asset.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={asset.downloadName}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#2A0E4A] hover:bg-[#3B1464] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                  >
                    <i className="fas fa-download"></i>
                    <span>{isAr ? 'تحميل' : 'İndir'}</span>
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Umbrella 2 Complete Celebration + Next Umbrellas Roadmap */}
      <div className="bg-purple-50/50 rounded-2xl border border-purple-200/80 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <h3 className="text-sm font-extrabold text-[#2A0E4A]">
            {isAr
              ? '🎉 قسم «ستاندات العرض والرايات الإعلانية» مكتمل 100% — الأقسام التالية الجاهزة للانطلاق'
              : '🎉 Display & Bayrak Bölümü %100 Tamamlandı — Sıradaki Katalog Bölümleri'}
          </h3>
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
            {isAr ? '35 / 35 منتج 1:1 مكتمل ✓' : '35 / 35 Ürün 1:1 Tamamlandı ✓'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {NEXT_CATALOG_UMBRELLAS.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-xl px-3.5 py-2.5 border border-purple-100 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-800 truncate">{isAr ? item.ar : item.tr}</div>
                <div className="text-[11px] text-slate-500 font-mono truncate">{item.id}</div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-50 text-[#5E239D] border border-purple-200 shrink-0">
                {isAr ? 'القسم التالي' : 'Sıradaki'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {lightboxAsset && (
        <div
          onClick={() => setLightboxAsset(null)}
          className="fixed inset-0 z-[120] bg-[#160728]/92 backdrop-blur-sm flex items-center justify-center p-4 md:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-5xl w-full overflow-hidden shadow-2xl border border-purple-200"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  {isAr ? lightboxAsset.titleAr : lightboxAsset.titleTr}
                </h4>
                <p className="text-xs text-[#5E239D]">
                  {isAr ? lightboxAsset.subtitleAr : lightboxAsset.subtitleTr}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxAsset.imageUrl}
                  download={lightboxAsset.downloadName}
                  className="px-3.5 py-2 rounded-lg bg-[#2A0E4A] text-white text-xs font-bold hover:bg-[#3B1464] flex items-center gap-1.5"
                >
                  <i className="fas fa-download"></i>
                  <span>{isAr ? 'تحميل' : 'İndir'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxAsset(null)}
                  className="w-9 h-9 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center cursor-pointer"
                  aria-label="Close preview"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>
            <div className={`${lightboxAsset.surfaceBg} p-6 flex items-center justify-center max-h-[78vh]`}>
              <img
                src={lightboxAsset.imageUrl}
                alt={isAr ? lightboxAsset.titleAr : lightboxAsset.titleTr}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBrandStudio;

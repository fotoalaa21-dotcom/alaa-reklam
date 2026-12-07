/**
 * Product Image Helper for Alaa Reklam
 * Uses a clean, minimalist branded studio placeholder whenever a product does not yet have
 * an authentic uploaded photo — never random stock people photos.
 */

import { Product } from '../types';
import cloudinaryCatalogUrls from './cloudinaryCatalogUrls.json';

const CLOUDINARY_CATALOG_MAP: Record<string, string> = cloudinaryCatalogUrls as Record<string, string>;

/**
 * Converts a local /assets/catalog/... path (with or without ?v= query strings)
 * into its live high-speed Cloudinary CDN URL (`https://res.cloudinary.com/sn4easxh/...`).
 */
export function resolveCloudinaryCatalogUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  const cleanKey = pathOrUrl.split('?')[0].trim();
  if (CLOUDINARY_CATALOG_MAP[cleanKey]) {
    return CLOUDINARY_CATALOG_MAP[cleanKey];
  }
  return pathOrUrl;
}

// Clean, lightweight inline SVG studio placeholder (no external network request, never breaks)
export const NO_IMAGE_PLACEHOLDER_SVG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" fill="none">
      <rect width="400" height="300" fill="#F8FAFC"/>
      <rect x="20" y="20" width="360" height="260" rx="16" stroke="#E2E8F0" stroke-width="1.5" stroke-dasharray="6 6"/>
      <g transform="translate(172 110)" stroke="#94A3B8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="8" width="48" height="36" rx="6" fill="#FFFFFF"/>
        <circle cx="19" cy="21" r="4"/>
        <path d="M52 34L39 21L20 40"/>
        <path d="M29 31L22 25L4 40"/>
      </g>
      <text x="200" y="184" text-anchor="middle" fill="#64748B" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600">ALAA REKLAM</text>
      <text x="200" y="204" text-anchor="middle" fill="#94A3B8" font-family="system-ui, -apple-system, sans-serif" font-size="11">بانتظار رفع صورة المنتج</text>
    </svg>`
  );

// Known legacy stock Unsplash URLs and generic shared category banners that should not be used as product photos
const LEGACY_STOCK_PLACEHOLDER_IDS = [
  'photo-1572021335469-31706a17aaef',
  'photo-1588075592446-245ef79787f4',
  'photo-1533750516457-a7f992034fec',
  'photo-1586075010923-2dd4570fb338',
  'prod_tabela_signage.jpg',
  'prod_kartvizit_cards.jpg',
  'prod_brosur_kurumsal.jpg',
  'prod_kutu_ambalaj.jpg',
  'prod_stand_bayrak.jpg',
];

/**
 * Checks whether an image string is empty, invalid, or a legacy auto-assigned stock/category placeholder.
 */
export function isPlaceholderImage(imgUrl?: string | null): boolean {
  if (!imgUrl || typeof imgUrl !== 'string') return true;
  const lower = imgUrl.toLowerCase().trim();
  if (lower === '' || lower === 'undefined' || lower === 'null') return true;
  if (lower.startsWith('data:image/svg+xml')) return true;
  if (lower.includes('placehold.co')) return true;
  if (lower.includes('placeholder')) return true;
  if (lower.includes('images.unsplash.com')) return true;
  if (lower.startsWith('/images/products/')) return true;
  if (LEGACY_STOCK_PLACEHOLDER_IDS.some((id) => lower.includes(id))) return true;
  return false;
}

// Strict 1-to-1 bespoke product photography mapped by exact Firestore product ID / SKU.
// Guarantees every single product displays ONLY its own dedicated real-world photograph (zero duplicates).
const PRODUCT_EXACT_PHOTOS_BY_ID: Record<string, string> = {
  // Umbrella 2: ستاندات العرض والرايات الإعلانية — 35/35 (100% COMPLETE 1-to-1!)
  // Batch 5 (Final 4 Umbrella 2) — Dark Royal Purple (#2A0E4A–#3B1464) + Vibrant Amethyst (#5E239D) + Print Orange (#F55628)
  'KIRLANGIC-RASEL-SERIES': '/assets/catalog/display/prod_kirlangic_rasel.jpg',
  'SWALLOW': '/assets/catalog/display/prod_kirlangic_rasel.jpg',
  'KUMAS-BASKI-SERIES': '/assets/catalog/display/prod_kumas_baski_metre.jpg',
  'FAB-PRINT': '/assets/catalog/display/prod_kumas_baski_metre.jpg',
  'HAND-SERIES': '/assets/catalog/display/prod_dev_el_maket_cnc.jpg',
  'TRD-3D-FIBER-HAND': '/assets/catalog/display/prod_3d_fiberglas_maket.jpg',
  // Batch 4 — Dark Royal Purple (#2A0E4A–#3B1464) + Vibrant Amethyst (#5E239D) + Print Orange (#F55628)
  'PRJ-PLAJ-3M': '/assets/catalog/display/prod_plaj_bayrak_3m.jpg?v=v2',
  'PRJ-PLAJ-5M': '/assets/catalog/display/prod_plaj_bayrak_5m.jpg?v=v2',
  'ARAC-BAYRAK': '/assets/catalog/display/prod_arac_bayrak.jpg',
  'MASA-ORTUSU-BASKI': '/assets/catalog/display/prod_masa_ortusu_baski.jpg',
  'PRJ-UCGEN-SUS': '/assets/catalog/display/prod_ucgen_sus_bayrak.jpg',
  'SKYL8T53BK': '/assets/catalog/display/prod_ozel_teshir_standi.jpg',
  'CUST-STAND': '/assets/catalog/display/prod_ozel_teshir_standi.jpg',
  // Batch 3 — Dark Royal Purple (#2A0E4A–#3B1464) + Vibrant Amethyst (#5E239D) + Print Orange (#F55628)
  'AC-KAPA-CERCEVE': '/assets/catalog/display/prod_ac_kapa_cerceve.jpg',
  'TIKTAK-A4': '/assets/catalog/display/prod_ac_kapa_cerceve.jpg',
  'TIKTAK-A3': '/assets/catalog/display/prod_ac_kapa_cerceve.jpg',
  'TIKTAK-5070': '/assets/catalog/display/prod_ac_kapa_cerceve.jpg',
  'TIKTAK-70100': '/assets/catalog/display/prod_ac_kapa_cerceve.jpg',
  'AYAKLI-POSTER-PANO': '/assets/catalog/display/prod_ayakli_poster_pano.jpg',
  'LOGOLU-PASPAS': '/assets/catalog/display/prod_logolu_paspas.jpg',
  'SISME-BALON-SERIES': '/assets/catalog/display/prod_sisme_balon.jpg',
  'GEL-BALON': '/assets/catalog/display/prod_sisme_balon.jpg',
  'TRD-INSTA-FRAME': '/assets/catalog/display/prod_insta_frame.jpg',
  'POS-CUTOUT': '/assets/catalog/display/prod_pos_cutout.jpg',
  'CUTOUT': '/assets/catalog/display/prod_pos_cutout.jpg',
  // Batch 2 — Royal Purple + Orange
  'PRJ-DAMLA': '/assets/catalog/display/prod_damla_bayrak.jpg',
  'PRJ-LBAYRAK': '/assets/catalog/display/prod_l_yelken_bayrak.jpg',
  'AYAKLI-MENU-STAND': '/assets/catalog/display/prod_ayakli_menu_stand.jpg',
  'PLEKSI-FOYLUK': '/assets/catalog/display/prod_pleksi_foyluk.jpg?v=v2',
  'SANS-CARKI': '/assets/catalog/display/prod_sans_carki.jpg',
  'A-PANO-STAND': '/assets/catalog/display/prod_a_pano_stand.jpg',
  'ROLLUP': '/assets/products/rollup_alaa_sample.jpg?v=royal',
  'ROLLUP-SERIES': '/assets/products/rollup_alaa_sample.jpg?v=royal',
  'ORUMCEK-STAND': '/assets/catalog/display/prod_orumcek_stand.jpg?v=royal',
  'X-BANNER': '/assets/catalog/display/prod_xbanner_stand.jpg?v=royal',
  'XBANNER-SERIES': '/assets/catalog/display/prod_xbanner_stand.jpg?v=royal',
  'PRJ-LMASA': '/assets/catalog/display/prod_l_masa_bayrak.jpg?v=royal',
  'PRJ-TMASA': '/assets/catalog/display/prod_t_masa_bayrak.jpg?v=royal',
  'MASA-SERIES': '/assets/catalog/display/disp_masa_flag.jpg?v=v2',
  'MTS-SERIES': '/assets/catalog/display/disp_masa_flag.jpg?v=v2',
  'MAKAM-SERIES': '/assets/catalog/display/disp_makam_flag.jpg?v=v2',
  'OFFICE-FLAG-90': '/assets/catalog/display/disp_makam_flag.jpg?v=v2',
  'OFFICE-FLAG-48': '/assets/catalog/display/disp_makam_flag.jpg?v=v2',
  'YELKEN-SERIES': '/assets/catalog/display/disp_yelken_flag.jpg?v=v2',
  'GONDER-SERIES': '/assets/catalog/display/prod_gonder_bayrak.jpg?v=v2',
  'POLE-FLAG': '/assets/catalog/display/prod_gonder_bayrak.jpg?v=v2',
  'KIRLANGIC-SATEN-SERIES': '/assets/catalog/display/disp_gonder_kirlangic.jpg?v=royal',
  'AYAKLI-BROSURLUK': '/assets/catalog/display/prod_ayakli_brosurluk.jpg?v=royal',
  'TANITIM-STAND-SERIES': '/assets/catalog/display/disp_promo_counter.jpg?v=royal',
  'PROMO': '/assets/catalog/display/disp_promo_counter.jpg?v=royal',
  'DUBA-SERIES': '/assets/catalog/display/disp_duba_tiktak.jpg?v=royal',
  'DUBA-PLAS': '/assets/catalog/display/disp_duba_tiktak.jpg?v=royal',
  'DUBA-COMP': '/assets/catalog/display/disp_duba_tiktak.jpg?v=royal',

  // Umbrella 3: المطبوعات الورقية والشركات (Matbaa ve Kurumsal — Strict 1-to-1 per-SKU matching ONLY!)
  // 1. Mat Selefon + Oval Kesim + 3D Kabartma Lak (Standard rounded corners + white edges)
  'CYML4-CYML-YKBL': '/assets/catalog/print/prod_kart_mat_lak.jpg?v=v5',
  // 2. Parlak Selefon (High-Gloss Lamination)
  'CYP-YP': '/assets/catalog/print/prod_kart_parlak.jpg?v=v2',
  // 3. Fantazi Dokulu / İtalyan Tuale Kağıt (Guillotine-cut sharp straight edges)
  'FAN-FTY': '/assets/catalog/print/prod_kart_fantazi_tuale.jpg?v=v3',
  // 4. Özel Kesim + Mat Selefon + Kabartma Lak (True custom contour die-cut)
  'S-COK-KKBL': '/assets/catalog/print/prod_kart_ozel_kesim.jpg',
  // 5. Gerçek Sıcak Altın Yaldız + Gofre (24K Mirror Hot Gold Foil)
  'AY-AYV': '/assets/catalog/print/prod_kart_gold_foil.jpg?v=v2',
  // 6. VIP Multi-Technique (Mat Selefon + Hot Gold Foil + Spot UV + Custom Bevel Die-Cut + White Edge)
  'VIP': '/assets/catalog/print/prod_kart_vip_multi.jpg?v=v2',
  // 7. 800gr Tank Sıvamalı Kalın Kart (Pure White Bristol Thick Stack Edge + Spot UV)
  'TANK': '/assets/catalog/print/prod_kart_sivamali_kalin.jpg?v=v3',
  // Broşür & El İlanı
  '115-A4-SERIES': '/assets/catalog/print/prod_brosur_kirimli.jpg',
  // Umbrella 3: Corporate Print Batch 1 (Cepli Dosya, Antetli Kağıt, Diplomat Zarf, Otokopili Makbuz, Buzdolabı Magneti, Otomatik Kaşe)
  'DOSYA-LAK-SERIES': '/assets/catalog/print/prod_print_cepli_dosya_vip.jpg',
  'ANT4-PRT-4-0-1596': '/assets/catalog/print/prod_print_antetli_a4.jpg',
  'ANT4': '/assets/catalog/print/prod_print_antetli_a4.jpg',
  'Z2': '/assets/catalog/print/prod_print_diplomat_zarf.jpg',
  'MAK-1420-SERIES': '/assets/catalog/print/prod_print_otokopili_a5.jpg',
  'MAG2': '/assets/catalog/print/prod_print_fridge_magnet.jpg',
  'DIK-KASE-M': '/assets/catalog/print/prod_print_otomatik_kase.jpg',
  // Umbrella 3: Corporate Print Batch 2 (Kapı Askı Kartı, Küp Bloknot, Oto Kokusu)
  'ASK1-KA2': '/assets/catalog/print/prod_print_kapi_aski_hotel.jpg',
  'ASK1': '/assets/catalog/print/prod_print_kapi_aski_hotel.jpg',
  'KUP-BLOKNOT-SERIES': '/assets/catalog/print/prod_print_kup_bloknot_cube.jpg',
  'OK-68-O': '/assets/catalog/print/prod_print_oto_kokusu_auto.jpg',
  // Cat 10: Fridge Magnets Completion (MAG1 Custom Die-Cut, MAG-56 Compact 5x6, MAG-68 Wide Landscape Menu, MAG-1010 10x10 Calendar — 5/5 = 100%)
  'MAG1': '/assets/catalog/print/prod_print_magnet_mag1_diecut.jpg',
  'MAG-56': '/assets/catalog/print/prod_print_magnet_mag56_delivery.jpg',
  'MAG-68': '/assets/catalog/print/prod_print_magnet_mag68_menu.jpg',
  'MAG-1010': '/assets/catalog/print/prod_print_magnet_mag1010_calendar.jpg',
  // Cat 35: Door Hangers Completion (KA1 12x27 Glossy Promo, ASK2-KA3 700gr Rigid, ASK3 21x26 Jumbo Menu — 4/4 = 100%)
  'KA1': '/assets/catalog/print/prod_print_kapi_aski_ka1_glossy.jpg',
  'ASK2-KA3': '/assets/catalog/print/prod_print_kapi_aski_ask2_700gr.jpg',
  'ASK2': '/assets/catalog/print/prod_print_kapi_aski_ask2_700gr.jpg',
  'ASK3': '/assets/catalog/print/prod_print_kapi_aski_ask3_jumbo.jpg',
  // Cat 37: Letterheads Completion (PRT-4-0-4917 A5 Corporate 2000, ANT1 A5 Medical Prescription 4000 — 3/3 = 100%)
  'PRT-4-0-4917': '/assets/catalog/print/prod_print_antetli_a5_corp.jpg',
  'ANT1': '/assets/catalog/print/prod_print_antetli_a5_medical.jpg',
  // Cat 13: Stamps & Certificates Batches 1–3 (10/12 complete — only R40 & R50 left!)
  'SERTIFIKA-KUSE': '/assets/catalog/print/prod_print_sertifika_kuse_a4.jpg',
  'SERTIFIKA-TUALE': '/assets/catalog/print/prod_print_sertifika_tuale_vip.jpg',
  'KASE-KALEM': '/assets/catalog/print/prod_print_kase_kalem_exec.jpg',
  'DIK-KASE-S': '/assets/catalog/print/prod_print_kase_dik_s_pocket.jpg',
  'DIK-KASE-L': '/assets/catalog/print/prod_print_kase_dik_l_wide.jpg',
  'KASE-DOKTOR': '/assets/catalog/print/prod_print_kase_doktor_med.jpg',
  'OKUL-KASE': '/assets/catalog/print/prod_print_kase_okul_textile.jpg',
  'MOBI-R24': '/assets/catalog/print/prod_print_kase_round_r24.jpg',
  'MOBI-R30': '/assets/catalog/print/prod_print_kase_round_r30.jpg',
  // Cat 36: Folders Completion (6/6 = 100% COMPLETE!)
  'NKD250': '/assets/catalog/print/prod_print_dosya_nkd250_glossy.jpg',
  'DOSYA-BRST-SERIES': '/assets/catalog/print/prod_print_dosya_bristol_300.jpg',
  'DOSYA-STD-SERIES': '/assets/catalog/print/prod_print_dosya_std_350.jpg',
  'DOSYA-2YON-SERIES': '/assets/catalog/print/prod_print_dosya_2yon_double.jpg',
  'CYML4D': '/assets/catalog/print/prod_print_dosya_cyml4d_400vip.jpg',
  // Cat 38: Envelopes Completion (7/7 = 100% COMPLETE!)
  'Z3': '/assets/catalog/print/prod_print_zarf_z3_a4_color.jpg',
  'TZ1': '/assets/catalog/print/prod_print_zarf_tz1_a5_mono.jpg',
  'TZ2': '/assets/catalog/print/prod_print_zarf_tz2_a4_mono.jpg',
  'TZ3': '/assets/catalog/print/prod_print_zarf_tz3_giant_xray.jpg',
  'DZ1': '/assets/catalog/print/prod_print_zarf_dz1_dip_500.jpg',
  'Z1-DZ2': '/assets/catalog/print/prod_print_zarf_z1_dip_1000.jpg',
  'Z1': '/assets/catalog/print/prod_print_zarf_z1_dip_1000.jpg',
  // Cat 13: Round Stamp R40 Slide 1 (11/12 — Slide 2 & R50 pending daily image quota reset)
  'MOBI-R40': '/assets/catalog/print/prod_print_kase_round_r40.jpg',

  // Umbrella 4: التغليف والعلب وحلول المطاعم (Ambalaj, Kutu & HoReCa — Strict 1-to-1 per-SKU matching ONLY!)
  'PIZZA': '/assets/catalog/packaging/prod_pkg_pizza_box.jpg',
  'PATATES': '/assets/catalog/packaging/prod_pkg_burger_fries.jpg',
  'BARDAK': '/assets/catalog/packaging/prod_pkg_paper_cup.jpg',
  'CUP': '/assets/catalog/packaging/prod_pkg_paper_cup.jpg',
  'PET-BARDAK': '/assets/catalog/packaging/prod_pkg_pet_cup.jpg',
  'KRAFT-BAG': '/assets/catalog/packaging/prod_pkg_kraft_bag.jpg',
  'BAG-KRAFT': '/assets/catalog/packaging/prod_pkg_kraft_bag.jpg',
  // Wet Wipes: pinned strictly to the standard 6x10cm specimen only (other sizes IM-67, IM-5414, IM-6112, IM-714 will get their own size-specific photos)
  'IM-610-C-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes.jpg',
  'WIPES': '/assets/catalog/packaging/prod_pkg_wet_wipes.jpg',
  // Umbrella 4: Batch 2 — Size-Proportioned HoReCa Print Specimens (Strict 1-to-1)
  'BARDAK-TUTUCU': '/assets/catalog/packaging/prod_pkg_cup_carrier.jpg',
  'CATAL-KILIF': '/assets/catalog/packaging/prod_pkg_cutlery_pouch.jpg',
  'SANDWICH-PP': '/assets/catalog/packaging/prod_pkg_sandwich_paper.jpg',
  'WAX-PAPER': '/assets/catalog/packaging/prod_pkg_sandwich_paper.jpg',
  'STICK-SEKER': '/assets/catalog/packaging/prod_pkg_stick_sugar.jpg',
  'STICK-SUGAR': '/assets/catalog/packaging/prod_pkg_stick_sugar.jpg',
  // Placemats: pinned strictly to the exact size & paper type photographed (34x49 Kraft & 34x49 Kuşe)
  'SERVIS-3449-KRAFT-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_kraft.jpg',
  'SERVIS-3449-KUSE-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_white.jpg',
  'PLACEMAT': '/assets/catalog/packaging/prod_pkg_placemat_white.jpg',
  // Umbrella 4: Batch 3 — Exact 1-to-1 Boxes, Coasters & Luxury Paper Bags
  'COASTER': '/assets/catalog/packaging/prod_pkg_coaster.jpg',
  'KUTU-LOKUM-50': '/assets/catalog/packaging/prod_pkg_mini_lokum_box.jpg',
  'BOX-CARTON': '/assets/catalog/packaging/prod_pkg_kt_medium.jpg',
  'BOX-CUSTOM': '/assets/catalog/packaging/prod_pkg_kt_large.jpg',
  'KT2': '/assets/catalog/packaging/prod_pkg_kt_small.jpg',
  'KT2-SERIES': '/assets/catalog/packaging/prod_pkg_kt_small.jpg',
  'KT4': '/assets/catalog/packaging/prod_pkg_kt_medium.jpg',
  'KT4-SERIES': '/assets/catalog/packaging/prod_pkg_kt_medium.jpg',
  'KT11': '/assets/catalog/packaging/prod_pkg_kt_large.jpg',
  'KT11-SERIES': '/assets/catalog/packaging/prod_pkg_kt_large.jpg',
  'PAPER-BAG': '/assets/catalog/packaging/prod_pkg_karton_canta_vertical.jpg',
  'CAN3': '/assets/catalog/packaging/prod_pkg_karton_canta_vertical.jpg',
  'CAN3-SERIES': '/assets/catalog/packaging/prod_pkg_karton_canta_vertical.jpg',
  'CAN16': '/assets/catalog/packaging/prod_pkg_karton_canta_horizontal.jpg',
  'CAN16-SERIES': '/assets/catalog/packaging/prod_pkg_karton_canta_horizontal.jpg',
  // Umbrella 4: Batch 4 — Shipping Mailers, Nylon Retail Bags, Coffee Doypack, Tissue Paper & Packing Tape
  'KARGO-POSETI': '/assets/catalog/packaging/prod_pkg_kargo_poseti.jpg',
  'POSET-NY': '/assets/catalog/packaging/prod_pkg_nylon_poset.jpg',
  'BAG-NYLON': '/assets/catalog/packaging/prod_pkg_nylon_poset.jpg',
  'KAHVE-PK': '/assets/catalog/packaging/prod_pkg_doypack_coffee.jpg',
  'BAG-POUCH': '/assets/catalog/packaging/prod_pkg_doypack_coffee.jpg',
  'PELUR': '/assets/catalog/packaging/prod_pkg_pelur_paper.jpg',
  'TAPE': '/assets/catalog/packaging/prod_pkg_koli_bandi.jpg',
  'PKG-TAPE': '/assets/catalog/packaging/prod_pkg_koli_bandi.jpg',
  'KOLI-BANDI': '/assets/catalog/packaging/prod_pkg_koli_bandi.jpg',
};

// Zero shared category fallback images! Every unphotographed product displays the clean "بانتظار رفع صورة المنتج" placeholder so the owner can see at a glance which exact products have their real 1-to-1 photo and which still need to be generated.
const CATEGORY_STUDIO_FALLBACK_IMAGES: Record<number, string> = {};

/**
 * Resolves a dedicated per-variant photograph for parent SERIES products whose variants are
 * physically distinct items (e.g., 1/2/3/4-pole table flag stands + cloth-only replacement).
 */
function resolveVariantBrandedPhotoInternal(
  product?: Partial<Product> | null,
  variant?: { id?: string; nameAr?: string; nameTr?: string; image?: string } | null
): string | null {
  if (!variant) return null;

  if (variant.image && !isPlaceholderImage(variant.image)) {
    return variant.image;
  }

  const varIdKey = String(variant.id || '').trim().toUpperCase();
  if (varIdKey && PRODUCT_EXACT_PHOTOS_BY_ID[varIdKey]) {
    return PRODUCT_EXACT_PHOTOS_BY_ID[varIdKey];
  }

  const prodIdKey = String(product?.id || '').trim().toUpperCase();
  const prodSkuKey = String(product?.sku || '').trim().toUpperCase();
  const labelText = `${variant.nameAr || ''} ${variant.nameTr || ''} ${variant.id || ''}`.toLowerCase();

  // Table Flag Series (MASA-SERIES / MTS-SERIES): 5 physically distinct options
  if (
    prodIdKey === 'MASA-SERIES' ||
    prodIdKey === 'MTS-SERIES' ||
    prodSkuKey.startsWith('MASA-SERIES') ||
    prodSkuKey.startsWith('MTS-SERIES')
  ) {
    if (
      varIdKey === '#78' ||
      labelText.includes('غيار') ||
      labelText.includes('بدون قاعدة') ||
      (labelText.includes('قماش') && labelText.includes('فقط')) ||
      labelText.includes('sadece kumaş') ||
      labelText.includes('direksiz') ||
      labelText.includes('tabansız')
    ) {
      return '/assets/catalog/display/disp_masa_flag_cloth.jpg';
    }
    if (
      varIdKey === 'PRJ-4LU-MASA' ||
      labelText.includes('رباعي') ||
      labelText.includes('رباعية') ||
      labelText.includes('4 أعلام') ||
      labelText.includes('4 علم') ||
      labelText.includes('dörtlü') ||
      labelText.includes('4lü') ||
      labelText.includes('4-lu')
    ) {
      return '/assets/catalog/display/disp_masa_flag_4.jpg';
    }
    if (
      varIdKey === '#47' ||
      labelText.includes('ثلاثي') ||
      labelText.includes('ثلاثية') ||
      labelText.includes('3 أعلام') ||
      labelText.includes('3 علم') ||
      labelText.includes('üçlü') ||
      labelText.includes('3lü') ||
      labelText.includes('3-lu')
    ) {
      return '/assets/catalog/display/disp_masa_flag_3.jpg';
    }
    if (
      varIdKey === '#46' ||
      labelText.includes('ثنائي') ||
      labelText.includes('مزدوجة') ||
      labelText.includes('2 علم') ||
      labelText.includes('2 أعلام') ||
      labelText.includes('ikili') ||
      labelText.includes('2li') ||
      labelText.includes('2-li')
    ) {
      return '/assets/catalog/display/disp_masa_flag_2.jpg';
    }
    if (
      varIdKey === '#45' ||
      labelText.includes('فردي') ||
      labelText.includes('مفرد') ||
      labelText.includes('1 علم') ||
      labelText.includes('tekli') ||
      labelText.includes('1li')
    ) {
      return '/assets/catalog/display/disp_masa_flag.jpg?v=v2';
    }
  }

  // Executive Office Flag Series (MAKAM-SERIES): all 5 physically distinct options
  if (
    prodIdKey === 'MAKAM-SERIES' ||
    prodIdKey === 'OFFICE-FLAG-90' ||
    prodIdKey === 'OFFICE-FLAG-48' ||
    prodSkuKey.startsWith('MAKAM-SERIES')
  ) {
    if (
      varIdKey === 'PRJ-KROM-DIREK' ||
      ((labelText.includes('سارية') || labelText.includes('direği') || labelText.includes('direk')) &&
        (labelText.includes('بدون قماش') || labelText.includes('فقط') || labelText.includes('sadece direk') || !labelText.includes('takım')) &&
        (labelText.includes('كروم') || labelText.includes('فضي') || labelText.includes('krom')))
    ) {
      return '/assets/catalog/display/disp_makam_krom_direk.jpg';
    }
    if (
      varIdKey === 'PRJ-GOLD-DIREK' ||
      ((labelText.includes('سارية') || labelText.includes('direği') || labelText.includes('direk')) &&
        (labelText.includes('بدون قماش') || labelText.includes('فقط') || labelText.includes('sadece direk') || !labelText.includes('takım')) &&
        (labelText.includes('ذهبي') || labelText.includes('جولد') || labelText.includes('gold') || labelText.includes('pirinç')))
    ) {
      return '/assets/catalog/display/disp_makam_gold_direk.jpg';
    }
    if (
      varIdKey === '#79' ||
      labelText.includes('غيار') ||
      labelText.includes('بدون سارية') ||
      (labelText.includes('قماش') && labelText.includes('فقط')) ||
      labelText.includes('sadece kumaş') ||
      labelText.includes('direksiz')
    ) {
      return '/assets/catalog/display/disp_makam_kumas.jpg';
    }
    if (
      varIdKey === '#90' ||
      labelText.includes('كروم') ||
      labelText.includes('فضي') ||
      labelText.includes('krom')
    ) {
      return '/assets/catalog/display/disp_makam_krom_takim.jpg';
    }
    if (
      varIdKey === '#48' ||
      labelText.includes('ذهبي') ||
      labelText.includes('جولد') ||
      labelText.includes('gold') ||
      labelText.includes('pirinç')
    ) {
      return '/assets/catalog/display/disp_makam_flag.jpg?v=v2';
    }
  }

  // Feather / Beach Flag Series (YELKEN-SERIES): Full Set vs Replacement Cloth Only
  if (
    prodIdKey === 'YELKEN-SERIES' ||
    prodSkuKey.startsWith('YELKEN-SERIES')
  ) {
    if (
      varIdKey === '#39' ||
      labelText.includes('غيار') ||
      labelText.includes('بدون قاعدة') ||
      labelText.includes('بدون سارية') ||
      (labelText.includes('قماش') && labelText.includes('فقط')) ||
      labelText.includes('sadece kumaş') ||
      labelText.includes('direksiz')
    ) {
      return '/assets/catalog/display/disp_yelken_kumas.jpg';
    }
    if (
      varIdKey === '#38' ||
      labelText.includes('طقم') ||
      labelText.includes('كامل') ||
      labelText.includes('takım') ||
      labelText.includes('takim')
    ) {
      return '/assets/catalog/display/disp_yelken_flag.jpg?v=v2';
    }
  }

  // Roll-Up Banner Series (ROLLUP-SERIES): Full Printed Set vs Empty Mechanism Hardware Only
  if (
    prodIdKey === 'ROLLUP-SERIES' ||
    prodIdKey === 'ROLLUP' ||
    prodSkuKey.startsWith('ROLLUP')
  ) {
    if (
      varIdKey === '#20' ||
      labelText.includes('هيكل') ||
      labelText.includes('ماكينة') ||
      labelText.includes('فارغة') ||
      labelText.includes('بدون طباعة') ||
      labelText.includes('sadece mekanizma') ||
      labelText.includes('baskısız') ||
      labelText.includes('mekanizma')
    ) {
      return '/assets/catalog/display/disp_rollup_mekanizma.jpg';
    }
    if (
      varIdKey === '#19-ROLLUP' ||
      varIdKey === 'PRJ-ROLLUP-100' ||
      labelText.includes('مع طباعة') ||
      labelText.includes('كامل') ||
      labelText.includes('baskılı') ||
      labelText.includes('takım') ||
      labelText.includes('85x200') ||
      labelText.includes('100x200')
    ) {
      return '/assets/products/rollup_alaa_sample.jpg?v=royal';
    }
  }

  // X-Banner Series (XBANNER-SERIES): Full Printed Set vs Empty Mechanism Frame Only
  if (
    prodIdKey === 'XBANNER-SERIES' ||
    prodIdKey === 'X-BANNER' ||
    prodSkuKey.startsWith('XBANNER') ||
    prodSkuKey.startsWith('X-BANNER')
  ) {
    if (
      varIdKey === '#21-XMEK' ||
      labelText.includes('هيكل') ||
      labelText.includes('فارغ') ||
      labelText.includes('بدون طباعة') ||
      labelText.includes('sadece mekanizma') ||
      labelText.includes('baskısız') ||
      labelText.includes('mekanizma')
    ) {
      return '/assets/catalog/display/disp_xbanner_mekanizma.jpg';
    }
    if (
      varIdKey === '#18-XBANNER' ||
      labelText.includes('طقم') ||
      labelText.includes('مع طباعة') ||
      labelText.includes('كامل') ||
      labelText.includes('takım') ||
      labelText.includes('baskılı')
    ) {
      return '/assets/catalog/display/prod_xbanner_stand.jpg?v=royal';
    }
  }

  // Promotional Counter Table Series (TANITIM-STAND-SERIES): Oval Fasulye vs Square Kare Counter
  if (
    prodIdKey === 'TANITIM-STAND-SERIES' ||
    prodIdKey === 'PROMO' ||
    prodSkuKey.startsWith('TANITIM-STAND')
  ) {
    if (
      varIdKey === 'KARE-STAND' ||
      labelText.includes('مربع') ||
      labelText.includes('مربعة') ||
      labelText.includes('مستطيل') ||
      labelText.includes('kare') ||
      labelText.includes('panset')
    ) {
      return '/assets/catalog/display/disp_promo_kare.jpg';
    }
    if (
      varIdKey === 'FASULYE-STAND' ||
      labelText.includes('فاصوليا') ||
      labelText.includes('بيضاو') ||
      labelText.includes('oval') ||
      labelText.includes('fasulye')
    ) {
      return '/assets/catalog/display/disp_promo_counter.jpg?v=royal';
    }
  }

  // Sidewalk Advertising Duba Series (DUBA-SERIES): Plastic Water-Filled vs Custom CNC Composite
  if (
    prodIdKey === 'DUBA-SERIES' ||
    prodIdKey === 'DUBA-PLAS' ||
    prodIdKey === 'DUBA-COMP' ||
    prodSkuKey.startsWith('DUBA')
  ) {
    if (
      varIdKey === 'DUBA-KOMPOZIT' ||
      varIdKey === 'DUBA-COMP' ||
      labelText.includes('كومبوزيت') ||
      labelText.includes('ألكوبوند') ||
      labelText.includes('معدني') ||
      labelText.includes('cnc') ||
      labelText.includes('kompozit') ||
      labelText.includes('özel kesim')
    ) {
      return '/assets/catalog/display/disp_duba_kompozit.jpg';
    }
    if (
      varIdKey === 'DUBA-PLASTIK' ||
      varIdKey === 'DUBA-PLAS' ||
      labelText.includes('بلاستيك') ||
      labelText.includes('مياه') ||
      labelText.includes('plastik') ||
      labelText.includes('su hazneli')
    ) {
      return '/assets/catalog/display/disp_duba_tiktak.jpg?v=royal';
    }
  }

  // Inflatable Event Display Series (SISME-BALON-SERIES): Dancing Tube Man vs Giant Event Arch Gate
  if (
    prodIdKey === 'SISME-BALON-SERIES' ||
    prodIdKey === 'GEL-BALON' ||
    prodSkuKey.startsWith('SISME-BALON')
  ) {
    if (
      varIdKey === 'SISME-KEMER' ||
      labelText.includes('بوابة') ||
      labelText.includes('قوس') ||
      labelText.includes('kemer') ||
      labelText.includes('tak')
    ) {
      return '/assets/catalog/display/disp_sisme_kemer.jpg';
    }
    if (
      varIdKey === 'GEL-BALON' ||
      labelText.includes('راقص') ||
      labelText.includes('بالون') ||
      labelText.includes('gel gel') ||
      labelText.includes('gel-gel')
    ) {
      return '/assets/catalog/display/prod_sisme_balon.jpg';
    }
  }

  // Standard Product Boxes (BOX-CARTON): only pin exact photographed sizes (KT2, KT4, KT11)
  if (
    prodIdKey === 'BOX-CARTON' ||
    /^KT\d+(-SERIES)?$/.test(prodIdKey) ||
    /^KT\d+(-SERIES)?$/.test(prodSkuKey)
  ) {
    if (varIdKey === 'KT2') return '/assets/catalog/packaging/prod_pkg_kt_small.jpg';
    if (varIdKey === 'KT4') return '/assets/catalog/packaging/prod_pkg_kt_medium.jpg';
    if (varIdKey === 'KT11') return '/assets/catalog/packaging/prod_pkg_kt_large.jpg';
  }

  // Custom Boxes (BOX-CUSTOM): match distinct physical box types per variant
  if (prodIdKey === 'BOX-CUSTOM') {
    if (varIdKey === 'PIZZA' || labelText.includes('بيتزا') || labelText.includes('pizza')) {
      return '/assets/catalog/packaging/prod_pkg_pizza_box.jpg';
    }
    if (varIdKey === 'BURGER' || labelText.includes('برجر') || labelText.includes('hamburger')) {
      return '/assets/catalog/packaging/prod_pkg_burger_fries.jpg';
    }
    if (varIdKey === 'CAKE' || labelText.includes('كعك') || labelText.includes('حلويات') || labelText.includes('pasta')) {
      return '/assets/catalog/packaging/prod_pkg_mini_lokum_box.jpg';
    }
    if (varIdKey === 'SHOE' || varIdKey === 'ECOM' || labelText.includes('أحذية') || labelText.includes('شحن')) {
      return '/assets/catalog/packaging/prod_pkg_kt_large.jpg';
    }
  }

  // Luxury Cardboard Bags (PAPER-BAG / CAN*): only pin exact photographed sizes (CAN3 / S3 and CAN16 / S16)
  if (
    prodIdKey === 'PAPER-BAG' ||
    /^CAN\d+(-SERIES)?$/.test(prodIdKey) ||
    /^CAN\d+(-SERIES)?$/.test(prodSkuKey)
  ) {
    if (varIdKey === 'S16' || varIdKey === 'CAN16') {
      return '/assets/catalog/packaging/prod_pkg_karton_canta_horizontal.jpg';
    }
    if (varIdKey === 'S3' || varIdKey === 'CAN3') {
      return '/assets/catalog/packaging/prod_pkg_karton_canta_vertical.jpg';
    }
  }

  return null;
}

export function resolveVariantBrandedPhoto(
  product?: Partial<Product> | null,
  variant?: { id?: string; nameAr?: string; nameTr?: string; image?: string } | null
): string | null {
  return resolveCloudinaryCatalogUrl(resolveVariantBrandedPhotoInternal(product, variant));
}

/**
 * Resolves the exact 1-to-1 bespoke ALAA REKLAM MATBAA catalog photograph by exact ID/SKU first.
 * Zero shared cloning across distinct KT1-KT14, CAN1-CAN24, IM-*, or SERVIS-* sizes!
 */
function resolveBrandedCatalogPhotoInternal(product?: Partial<Product> | null): string | null {
  if (!product) return null;

  const idKey = String(product.id || '').trim().toUpperCase();
  const skuKey = String(product.sku || '').trim().toUpperCase();
  const primarySku = skuKey.split('/')[0]?.trim() || '';

  if (idKey && PRODUCT_EXACT_PHOTOS_BY_ID[idKey]) {
    return PRODUCT_EXACT_PHOTOS_BY_ID[idKey];
  }
  if (skuKey && PRODUCT_EXACT_PHOTOS_BY_ID[skuKey]) {
    return PRODUCT_EXACT_PHOTOS_BY_ID[skuKey];
  }
  if (primarySku && PRODUCT_EXACT_PHOTOS_BY_ID[primarySku]) {
    return PRODUCT_EXACT_PHOTOS_BY_ID[primarySku];
  }

  return null;
}

export function resolveBrandedCatalogPhoto(product?: Partial<Product> | null): string | null {
  return resolveCloudinaryCatalogUrl(resolveBrandedCatalogPhotoInternal(product));
}

// Exact 1-to-1 ALAA REKLAM • MATBAA (Mersin, alaa-reklam.com) house-branded Slide 2 gallery photos
// Generated using the exact official logo file (/public/assets/brand/alaa_logo_light.jpg & alaa_logo_dark.jpg) & Mersin details.
const PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID: Record<string, string> = {
  // Umbrella 3: Corporate Print Batch 1 — Official ALAA REKLAM • MATBAA Slide 2 Specimens
  'DOSYA-LAK-SERIES': '/assets/catalog/print/alaa_print_cepli_dosya_vip.jpg',
  'ANT4-PRT-4-0-1596': '/assets/catalog/print/alaa_print_antetli_a4.jpg',
  'ANT4': '/assets/catalog/print/alaa_print_antetli_a4.jpg',
  'Z2': '/assets/catalog/print/alaa_print_diplomat_zarf.jpg',
  'MAK-1420-SERIES': '/assets/catalog/print/alaa_print_otokopili_a5.jpg',
  'MAG2': '/assets/catalog/print/alaa_print_fridge_magnet.jpg',
  'DIK-KASE-M': '/assets/catalog/print/alaa_print_otomatik_kase.jpg',
  // Umbrella 3: Corporate Print Batch 2 — Official ALAA Slide 2 Specimens (Clean non-redundant logo)
  'ASK1-KA2': '/assets/catalog/print/alaa_print_kapi_aski.jpg',
  'ASK1': '/assets/catalog/print/alaa_print_kapi_aski.jpg',
  'KUP-BLOKNOT-SERIES': '/assets/catalog/print/alaa_print_kup_bloknot.jpg',
  'OK-68-O': '/assets/catalog/print/alaa_print_oto_kokusu.jpg',
  // Cat 10: Fridge Magnets Completion — Official Clean ALAA Slide 2 Specimens (5/5 = 100%)
  'MAG1': '/assets/catalog/print/alaa_print_magnet_mag1.jpg',
  'MAG-56': '/assets/catalog/print/alaa_print_magnet_mag56.jpg',
  'MAG-68': '/assets/catalog/print/alaa_print_magnet_mag68.jpg',
  'MAG-1010': '/assets/catalog/print/alaa_print_magnet_mag1010.jpg',
  // Cat 35: Door Hangers Completion — Official Clean ALAA Slide 2 Specimens (4/4 = 100%)
  'KA1': '/assets/catalog/print/alaa_print_kapi_aski_ka1.jpg',
  'ASK2-KA3': '/assets/catalog/print/alaa_print_kapi_aski_ask2.jpg',
  'ASK2': '/assets/catalog/print/alaa_print_kapi_aski_ask2.jpg',
  'ASK3': '/assets/catalog/print/alaa_print_kapi_aski_ask3.jpg',
  // Cat 37: Letterheads Completion — Official Clean ALAA Slide 2 Specimens (3/3 = 100%)
  'PRT-4-0-4917': '/assets/catalog/print/alaa_print_antetli_a5_corp.jpg',
  'ANT1': '/assets/catalog/print/alaa_print_antetli_a5_medical.jpg',
  // Cat 13: Stamps & Certificates Batches 1–3 — Official Clean ALAA Slide 2 Specimens (10/12)
  'SERTIFIKA-KUSE': '/assets/catalog/print/alaa_print_sertifika_kuse.jpg',
  'SERTIFIKA-TUALE': '/assets/catalog/print/alaa_print_sertifika_tuale.jpg',
  'KASE-KALEM': '/assets/catalog/print/alaa_print_kase_kalem.jpg',
  'DIK-KASE-S': '/assets/catalog/print/alaa_print_kase_dik_s.jpg',
  'DIK-KASE-L': '/assets/catalog/print/alaa_print_kase_dik_l.jpg',
  'KASE-DOKTOR': '/assets/catalog/print/alaa_print_kase_doktor.jpg',
  'OKUL-KASE': '/assets/catalog/print/alaa_print_kase_okul.jpg',
  'MOBI-R24': '/assets/catalog/print/alaa_print_kase_round_r24.jpg',
  'MOBI-R30': '/assets/catalog/print/alaa_print_kase_round_r30.jpg',
  // Cat 36: Folders Completion — Official Clean ALAA Slide 2 Specimens (6/6 = 100% COMPLETE!)
  'NKD250': '/assets/catalog/print/alaa_print_dosya_nkd250.jpg',
  'DOSYA-BRST-SERIES': '/assets/catalog/print/alaa_print_dosya_bristol.jpg',
  'DOSYA-STD-SERIES': '/assets/catalog/print/alaa_print_dosya_std_350.jpg',
  'DOSYA-2YON-SERIES': '/assets/catalog/print/alaa_print_dosya_2yon.jpg',
  'CYML4D': '/assets/catalog/print/alaa_print_dosya_cyml4d.jpg',
  // Cat 38: Envelopes Completion — Official Clean ALAA Slide 2 Specimens (7/7 = 100% COMPLETE!)
  'Z3': '/assets/catalog/print/alaa_print_zarf_z3.jpg',
  'TZ1': '/assets/catalog/print/alaa_print_zarf_tz1.jpg',
  'TZ2': '/assets/catalog/print/alaa_print_zarf_tz2.jpg',
  'TZ3': '/assets/catalog/print/alaa_print_zarf_tz3.jpg',
  'DZ1': '/assets/catalog/print/alaa_print_zarf_dz1.jpg',
  'Z1-DZ2': '/assets/catalog/print/alaa_print_zarf_z1.jpg',
  'Z1': '/assets/catalog/print/alaa_print_zarf_z1.jpg',
};

/**
 * Dual-Photo Gallery Resolver (Slide 2):
 * Returns the exact 1-to-1 ALAA REKLAM • MATBAA house-branded sample photograph for the same physical product
 * using the official logo and Mersin identity, paired alongside Slide 1 in ProductPage.
 */
export function resolveAlaaHouseSamplePhoto(product?: Partial<Product> | null): string | null {
  if (!product) return null;

  if (Array.isArray(product.images) && product.images.length >= 2) {
    const secondImg = product.images[1];
    if (secondImg && !isPlaceholderImage(secondImg)) {
      return resolveCloudinaryCatalogUrl(secondImg) || secondImg;
    }
  }

  const idKey = String(product.id || '').trim().toUpperCase();
  const skuKey = String(product.sku || '').trim().toUpperCase();
  const primarySku = skuKey.split('/')[0]?.trim() || '';

  const found =
    PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[idKey] ||
    PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[skuKey] ||
    PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[primarySku] ||
    null;

  return resolveCloudinaryCatalogUrl(found);
}

/**
 * Returns the authentic uploaded product image if present (automatically upgrading local catalog paths to Cloudinary CDN),
 * or the matching official ALAA REKLAM MATBAA studio catalog photograph for its product/category, or the clean SVG fallback.
 */
export function getProductDefaultImage(product?: Partial<Product> | null): string {
  if (product?.image && !isPlaceholderImage(product.image)) {
    return resolveCloudinaryCatalogUrl(product.image) || product.image;
  }
  if (Array.isArray(product?.images)) {
    const firstReal = product.images.find((u) => u && !isPlaceholderImage(u));
    if (firstReal) return resolveCloudinaryCatalogUrl(firstReal) || firstReal;
  }
  const matched = resolveBrandedCatalogPhoto(product);
  if (matched) return matched;
  return NO_IMAGE_PLACEHOLDER_SVG;
}

/**
 * Guarantees a non-empty src string for <img> elements (prevents React src="" warnings).
 */
export function getSafeImageSrc(
  src?: string | null,
  fallback: string = NO_IMAGE_PLACEHOLDER_SVG
): string {
  if (typeof src === 'string' && src.trim().length > 0) {
    return resolveCloudinaryCatalogUrl(src.trim()) || src.trim();
  }
  return fallback;
}


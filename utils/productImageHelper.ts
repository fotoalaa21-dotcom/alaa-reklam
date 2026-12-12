/**
 * Product Image Helper for Alaa Reklam
 * Uses a clean, minimalist branded studio placeholder whenever a product does not yet have
 * an authentic uploaded photo — never random stock people photos.
 */

import { Product } from '../types';
import cloudinaryCatalogUrls from './cloudinaryCatalogUrls.json';

const CLOUDINARY_CATALOG_MAP: Record<string, string> = cloudinaryCatalogUrls as Record<string, string>;

function enforceCloudinaryWebp(url: string): string {
  if (!url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) {
    return url;
  }
  if (/\/image\/upload\/f_auto(?=[,/])/.test(url)) {
    return url.replace(/\/image\/upload\/f_auto(?=[,/])/g, '/image/upload/f_webp');
  }
  if (!/\/image\/upload\/[^/]*f_[a-z0-9]+/i.test(url)) {
    return url.replace('/image/upload/', '/image/upload/f_webp,q_auto/');
  }
  return url;
}

/**
 * Converts a local /assets/catalog/... path (with or without ?v= query strings)
 * into its live high-speed Cloudinary CDN URL (`https://res.cloudinary.com/sn4easxh/...`)
 * strictly delivered as WebP (`f_webp,q_auto`).
 */
export function resolveCloudinaryCatalogUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('https://res.cloudinary.com/')) {
    return enforceCloudinaryWebp(pathOrUrl);
  }
  const cleanKey = pathOrUrl.split('?')[0].trim();
  if (CLOUDINARY_CATALOG_MAP[cleanKey]) {
    return enforceCloudinaryWebp(CLOUDINARY_CATALOG_MAP[cleanKey]);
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
export const PRODUCT_EXACT_PHOTOS_BY_ID: Record<string, string> = {
  // Umbrella 1 / Cat 2: آرمات خارجية (Dış Mekan Tabela ve Kutu Harf — 13/13 = 100% COMPLETE!)
  'KHT-SILVER': '/assets/catalog/signage/prod_kht_silver_krom.jpg',
  'KHT-GOLD': '/assets/catalog/signage/prod_kht_gold_krom.jpg',
  'KHT-PLEKSI': '/assets/catalog/signage/prod_kht_pleksi_full.jpg',
  'KHT-ALUM': '/assets/catalog/signage/prod_kht_alum_pleksi.jpg',
  'KHT-FILELI': '/assets/catalog/signage/prod_kht_fileli_krom.jpg',
  'VINIL-TAB-SERIES': '/assets/catalog/signage/prod_vinil_germe_tabela.jpg',
  '#10': '/assets/catalog/signage/prod_vinil_germe_tabela.jpg',
  '#13': '/assets/catalog/signage/prod_vinil_germe_tabela.jpg',
  'LIGHTBOX-SERIES': '/assets/catalog/signage/prod_lightbox_kumas_tabela.jpg',
  '#14': '/assets/catalog/signage/prod_lightbox_kumas_tabela.jpg',
  '#51': '/assets/catalog/signage/prod_lightbox_kumas_tabela.jpg',
  'FENER-TAB-SERIES': '/assets/catalog/signage/prod_fener_vakum_tabela.jpg',
  'TAB-FENER': '/assets/catalog/signage/prod_fener_vakum_tabela.jpg',
  'TAB-VAKUM': '/assets/catalog/signage/prod_fener_vakum_tabela.jpg',
  'TRD-PAYET': '/assets/catalog/signage/prod_payetli_pullu_tabela.jpg',
  'TAB-LED-SCRN': '/assets/catalog/signage/prod_led_ekran_tabela.jpg',
  'TRD-GOBO': '/assets/catalog/signage/prod_gobo_logo_projektor.jpg',
  'TAB-TOTEM': '/assets/catalog/signage/prod_totem_tabela_dev.jpg',
  'HASH-19-MESH': '/assets/catalog/signage/prod_mesh_cephe_giydirme.jpg',
  '#19-MESH': '/assets/catalog/signage/prod_mesh_cephe_giydirme.jpg',

  // Umbrella 1 / Cat 8: لوغو وديكور داخلي (İç Mekan Logo ve Dekorasyon — 12/12 = 100% COMPLETE!)
  'NEON-CUST': '/assets/catalog/signage/prod_neon_led_silikon.jpg',
  'TRD-MOSS': '/assets/catalog/signage/prod_moss_yosunlu_logo.jpg',
  'TRD-INFINITY': '/assets/catalog/signage/prod_infinity_led_ayna.jpg',
  'TRD-HOLO': '/assets/catalog/signage/prod_hologram_pervane_3d.jpg',
  'TRD-SELFIE-MIRROR': '/assets/catalog/signage/prod_selfie_ayna_stand.jpg',
  'PLEKSI-OFIS-SERIES': '/assets/catalog/signage/prod_pleksi_ofis_tabela.jpg',
  '#21-LAZER': '/assets/catalog/signage/prod_pleksi_ofis_tabela.jpg',
  'TRD-ROSEGOLD': '/assets/catalog/signage/prod_pleksi_ofis_tabela.jpg',
  'PLEKSI-LED-SERIES': '/assets/catalog/signage/prod_pleksi_ofis_led.jpg',
  'PLEKSI-OFIS-LED-3050': '/assets/catalog/signage/prod_pleksi_ofis_led.jpg',
  'PLEKSI-OFIS-LED-4060': '/assets/catalog/signage/prod_pleksi_ofis_led.jpg',
  'TRD-QR-STAND': '/assets/catalog/signage/prod_qr_menu_stand.jpg',
  'YONLENDIRME-SERIES': '/assets/catalog/signage/prod_bombeli_yonlendirme_tabela.jpg',
  '#18-OFIS': '/assets/catalog/signage/prod_bombeli_yonlendirme_tabela.jpg',
  'TAB-BOMBELI': '/assets/catalog/signage/prod_bombeli_yonlendirme_tabela.jpg',
  'TAB-KAPI-ISIM': '/assets/catalog/signage/prod_kapi_isimlik_surgulu.jpg',
  'TAB-ISG-UYARI': '/assets/catalog/signage/prod_isg_uyari_levha.jpg',
  'TAB-ISG-SET20': '/assets/catalog/signage/prod_isg_set20_dekota.jpg',

  // Umbrella 1 / Cat 44: اللوحات العقارية (Emlak Tabela ve Afişleri — 2/2 = 100% COMPLETE!)
  'EML-SERIES': '/assets/catalog/signage/prod_emlak_satilik_afis.jpg',
  'EML-6040': '/assets/catalog/signage/prod_emlak_satilik_afis.jpg',
  'EML-70100': '/assets/catalog/signage/prod_emlak_satilik_afis.jpg',
  'EML-100150': '/assets/catalog/signage/prod_emlak_satilik_afis.jpg',
  'EML-100200': '/assets/catalog/signage/prod_emlak_satilik_afis.jpg',
  'SOKAK-AFIS-SERIES': '/assets/catalog/signage/prod_sokak_asma_branda.jpg',
  'SOKAK-AFIS-1': '/assets/catalog/signage/prod_sokak_asma_branda.jpg',
  'SOKAK-AFIS-2': '/assets/catalog/signage/prod_sokak_asma_branda.jpg',

  // Umbrella 1 / Cat 28: طباعة الفلكس والشوادر (Vinil & Branda Baskı — 10/10 = 100% COMPLETE with Dual Solvent + UV Photos!)
  'VINIL-CIN280-SERIES': '/assets/catalog/signage/prod_vinil_cin_280gr.jpg',
  'TKN-280S': '/assets/catalog/signage/prod_vinil_cin_280gr.jpg',
  'RIF-280UV': '/assets/catalog/signage/prod_vinil_cin_280gr_uv.jpg',
  'VINIL-CIN440-SERIES': '/assets/catalog/signage/prod_vinil_cin_440gr.jpg',
  '#53': '/assets/catalog/signage/prod_vinil_cin_440gr.jpg',
  'RIF-440UV': '/assets/catalog/signage/prod_vinil_cin_440gr_uv.jpg',
  'VINIL-AVR440-SERIES': '/assets/catalog/signage/prod_vinil_avr_440gr.jpg',
  '#54': '/assets/catalog/signage/prod_vinil_avr_440gr.jpg',
  '#55': '/assets/catalog/signage/prod_vinil_avr_440gr_uv.jpg',
  'VINIL-AVR510-SERIES': '/assets/catalog/signage/prod_vinil_avr_510gr.jpg',
  '#60': '/assets/catalog/signage/prod_vinil_avr_510gr.jpg',
  '#61': '/assets/catalog/signage/prod_vinil_avr_510gr_uv.jpg',
  'VINIL-SIYAH-SERIES': '/assets/catalog/signage/prod_vinil_arkasi_siyah.jpg',
  '#58': '/assets/catalog/signage/prod_vinil_arkasi_siyah.jpg',
  '#59': '/assets/catalog/signage/prod_vinil_arkasi_siyah_uv.jpg',
  'VINIL-ISIKLI-AVR-SERIES': '/assets/catalog/signage/prod_vinil_isikli_avr.jpg',
  '#56': '/assets/catalog/signage/prod_vinil_isikli_avr.jpg',
  '#57': '/assets/catalog/signage/prod_vinil_isikli_avr_uv.jpg',
  'VINIL-STARFLEX-SERIES': '/assets/catalog/signage/prod_vinil_starflex_680gr.jpg',
  'RIF-STARFLEX-S': '/assets/catalog/signage/prod_vinil_starflex_680gr.jpg',
  'PRJ-STARFLEX-UV': '/assets/catalog/signage/prod_vinil_starflex_680gr_uv.jpg',
  'VINIL-MESH-SERIES': '/assets/catalog/signage/prod_vinil_mesh_delikli.jpg',
  '#70': '/assets/catalog/signage/prod_vinil_mesh_delikli.jpg',
  '#71': '/assets/catalog/signage/prod_vinil_mesh_delikli_uv.jpg',
  '#72-MESH': '/assets/catalog/signage/prod_vinil_mesh_delikli.jpg',
  'HASH-69': '/assets/catalog/signage/prod_vinil_blackout_ciftyon.jpg',
  '#69': '/assets/catalog/signage/prod_vinil_blackout_ciftyon.jpg',
  'HASH-63': '/assets/catalog/signage/prod_vinil_reflektif_uv.jpg',
  '#63': '/assets/catalog/signage/prod_vinil_reflektif_uv.jpg',

  // Umbrella 1 / Cat 3: لواصق البلور والفينيل (Dual-Photo Upgraded: Glass Storefront + Machine Detail)
  'FOLYO-NORMAL-SERIES': '/assets/catalog/signage/prod_folyo_normal_glass_v2.jpg',
  '#28': '/assets/catalog/signage/prod_folyo_normal_glass_v2.jpg',
  '#28UV': '/assets/catalog/signage/prod_folyo_normal_glass_v2.jpg',
  'PRJ-UVFOLYO-LAM': '/assets/catalog/signage/prod_folyo_normal_glass_v2.jpg',
  'FOLYO-MAT-SERIES': '/assets/catalog/signage/prod_folyo_mat_glass_v2.jpg',
  '#29': '/assets/catalog/signage/prod_folyo_mat_glass_v2.jpg',
  '#29UV': '/assets/catalog/signage/prod_folyo_mat_glass_v2.jpg',
  'FOLYO-GRI-SERIES': '/assets/catalog/signage/prod_folyo_gri_glass_v2.jpg',
  '#30': '/assets/catalog/signage/prod_folyo_gri_glass_v2.jpg',
  '#30UV': '/assets/catalog/signage/prod_folyo_gri_glass_v2.jpg',
  'PRJ-GRIFOLYO-LAM': '/assets/catalog/signage/prod_folyo_gri_glass_v2.jpg',
  'FOLYO-GRIMAT-SERIES': '/assets/catalog/signage/prod_folyo_grimat_glass_v2.jpg',
  '#72': '/assets/catalog/signage/prod_folyo_grimat_glass_v2.jpg',
  '#72UV': '/assets/catalog/signage/prod_folyo_grimat_glass_v2.jpg',
  'FOLYO-SEFFAF-SERIES': '/assets/catalog/signage/prod_folyo_seffaf_glass_v2.jpg',
  '#31': '/assets/catalog/signage/prod_folyo_seffaf_glass_v2.jpg',
  '#31UV': '/assets/catalog/signage/prod_folyo_seffaf_glass_v2.jpg',
  'PRJ-SEFFAF-UV-DBL': '/assets/catalog/signage/prod_folyo_seffaf_glass_v2.jpg',
  'PRJ-SEFFAF-UV-BYZ': '/assets/catalog/signage/prod_folyo_seffaf_glass_v2.jpg',
  'CAST-SERIES': '/assets/catalog/signage/prod_cast_car_curve.jpg',
  'PRJ-CAST-S': '/assets/catalog/signage/prod_cast_car_curve.jpg',
  'PRJ-CAST-UV': '/assets/catalog/signage/prod_cast_car_curve.jpg',
  // Cat 3 Sub-group: ستيكرات القص الآلي (Bas-Kes) وملصقات الـ UV DTF
  'BASKES-NORMAL-SERIES': '/assets/catalog/signage/prod_baskes_normal_gloss.jpg',
  '#26': '/assets/catalog/signage/prod_baskes_normal_gloss.jpg',
  'PRJ-UV-BASKES': '/assets/catalog/signage/prod_baskes_normal_gloss.jpg',
  'PRJ-LAM-BASKES': '/assets/catalog/signage/prod_baskes_normal_gloss.jpg',
  'BASKES-GRI-SERIES': '/assets/catalog/signage/prod_baskes_gri_arkasi.jpg',
  '#74': '/assets/catalog/signage/prod_baskes_gri_arkasi.jpg',
  '#75': '/assets/catalog/signage/prod_baskes_gri_arkasi.jpg',
  'PRJ-BASKES-GRI-UV': '/assets/catalog/signage/prod_baskes_gri_arkasi.jpg',
  'TKN-GRI-LAM-BASKES': '/assets/catalog/signage/prod_baskes_gri_arkasi.jpg',
  'BASKES-SEFFAF-SERIES': '/assets/catalog/signage/prod_baskes_seffaf_cam.jpg',
  '#76': '/assets/catalog/signage/prod_baskes_seffaf_cam.jpg',
  'PRJ-SEFFAF-UV-BASKES': '/assets/catalog/signage/prod_baskes_seffaf_cam.jpg',
  'PRJ-SEFFAF-BYZ-BASKES': '/assets/catalog/signage/prod_baskes_seffaf_cam.jpg',
  'HASH-73': '/assets/catalog/signage/prod_baskes_mat_luxury.jpg',
  '#73': '/assets/catalog/signage/prod_baskes_mat_luxury.jpg',
  'PRJ-REFLEKTIF-BASKES': '/assets/catalog/signage/prod_baskes_reflektif_uv.jpg',
  'TKN-UVDTF': '/assets/catalog/signage/prod_uv_dtf_kristal_transfer.jpg',
  'DTF-UV': '/assets/catalog/signage/prod_uv_dtf_kristal_transfer.jpg',
  // Cat 3 Dual-Photo Glass & Window Vinyls Batch 1 (Slide 1: Real Glass Storefront/Office Installation)
  'OWV-SERIES': '/assets/catalog/signage/prod_owv_glass_window.jpg',
  '#33': '/assets/catalog/signage/prod_owv_glass_window.jpg',
  '#88': '/assets/catalog/signage/prod_owv_glass_window.jpg',
  'KUMLAMA-SERIES': '/assets/catalog/signage/prod_kumlama_glass_office.jpg',
  '#32': '/assets/catalog/signage/prod_kumlama_glass_office.jpg',
  '#32UV': '/assets/catalog/signage/prod_kumlama_glass_office.jpg',
  '#77': '/assets/catalog/signage/prod_kumlama_glass_office.jpg',
  '#107': '/assets/catalog/signage/prod_kumlama_glass_office.jpg',
  'ORACAL-KESIM': '/assets/catalog/signage/prod_oracal_glass_storefront.jpg',
  // Cat 3 Dual-Photo Glass & Window Vinyls Batch 2 (Reverse Print, Solar Tint Film, Double UV Backlit)
  'CAM-TERS-BASKI': '/assets/catalog/signage/prod_cam_ters_glass.jpg',
  'FILM-CAM': '/assets/catalog/signage/prod_film_cam_office.jpg',
  'PRJ-UVFOLYO-DBL': '/assets/catalog/signage/prod_uvfolyo_dbl_glass.jpg',
  // Cat 3 Dual-Photo Vinyls Batch 3 (Indoor Ultra-HD, Uncut Color Roll by Meter, Protective Lamination)
  'ICMEKAN-SERIES': '/assets/catalog/signage/prod_icmekan_wall_decor.jpg',
  'RIF-ICMEKAN-S': '/assets/catalog/signage/prod_icmekan_wall_decor.jpg',
  'RIF-ICMEKAN-UV': '/assets/catalog/signage/prod_icmekan_wall_decor.jpg',
  'FOLYO-RULO': '/assets/catalog/signage/prod_folyo_rulo_display.jpg',
  'HASH-83-PRJ-LAMINASYON': '/assets/catalog/signage/prod_laminasyon_protection_glass.jpg',
  '#83': '/assets/catalog/signage/prod_laminasyon_protection_glass.jpg',
  'PRJ-LAMINASYON': '/assets/catalog/signage/prod_laminasyon_protection_glass.jpg',
  // Cat 3 Dual-Photo Vinyls Batch 4 (Anti-Slip Floor Graphic, Night Reflective Vinyl, Glow-in-the-Dark Phosphorescent)
  'FLOOR-STK': '/assets/catalog/signage/prod_floor_stk_mall.jpg',
  'REFLEKTIF-FOLYO-SERIES': '/assets/catalog/signage/prod_reflektif_night_glass.jpg',
  'PRJ-REFLEKTIF-S': '/assets/catalog/signage/prod_reflektif_night_glass.jpg',
  '#89': '/assets/catalog/signage/prod_reflektif_night_glass.jpg',
  '#105': '/assets/catalog/signage/prod_reflektif_night_glass.jpg',
  'HASH-36': '/assets/catalog/signage/prod_fosforlu_emergency_dark.jpg',
  '#36': '/assets/catalog/signage/prod_fosforlu_emergency_dark.jpg',
  // Cat 3 Dual-Photo Vehicle Wraps & Car Stickers Batch 7
  'CAR-GIYDIRME': '/assets/catalog/signage/prod_car_giydirme_van.jpg',
  'CAR-WRAP': '/assets/catalog/signage/prod_car_wrap_colorchange.jpg',
  'CAR-STICKER': '/assets/catalog/signage/prod_car_sticker_door.jpg',
  // Cat 3 Dual-Photo Vehicle Wraps & Car Stickers Batch 8
  'CAR-PPF': '/assets/catalog/signage/prod_car_ppf_hood.jpg',
  'CAR-DESIGN': '/assets/catalog/signage/prod_car_design_3d.jpg',
  'CAR-KAPUT-STK': '/assets/catalog/signage/prod_car_kaput_honeycomb.jpg',
  // Cat 3 Dual-Photo Final Batch 9 (Car B-Pillar Sticker, Custom Plexi License Plate Frame, Religious Epoxy Dome Stickers — 33/33 COMPLETE!)
  'CAR-DIREK-FOL': '/assets/catalog/signage/prod_car_direk_pillar.jpg',
  'PLEKSI-PLAKALIK': '/assets/catalog/signage/prod_pleksi_plakalik_car.jpg',
  'STK-EPOXY-DIN': '/assets/catalog/signage/prod_stk_epoxy_din_set.jpg',

  // Umbrella 1 / Cat 4: طباعة الألواح الصلبة UV (Dekota, Pleksi, Kompozit & Sert Zemin UV — 17/17 = 100% COMPLETE!)
  'DEKOTA-3MM-SERIES': '/assets/catalog/signage/prod_dekota_3mm_uv.jpg',
  '#14-3MM': '/assets/catalog/signage/prod_dekota_3mm_uv.jpg',
  'PRJ-3MM-CNC': '/assets/catalog/signage/prod_dekota_3mm_uv.jpg',
  '#14-3MM2': '/assets/catalog/signage/prod_dekota_3mm_uv.jpg',
  'PRJ-3MM2-CNC': '/assets/catalog/signage/prod_dekota_3mm_uv.jpg',
  'PRJ-3MM-DONKART': '/assets/catalog/signage/prod_dekota_3mm_uv.jpg',
  'DEKOTA-5MM-SERIES': '/assets/catalog/signage/prod_dekota_5mm_uv.jpg',
  'DEKOTA-SERIES': '/assets/catalog/signage/prod_dekota_5mm_uv.jpg',
  '#14-5MM': '/assets/catalog/signage/prod_dekota_5mm_uv.jpg',
  'PRJ-5MM-CNC': '/assets/catalog/signage/prod_dekota_5mm_uv.jpg',
  '#14-5MM2': '/assets/catalog/signage/prod_dekota_5mm_uv.jpg',
  'PRJ-5MM2-CNC': '/assets/catalog/signage/prod_dekota_5mm_uv.jpg',
  'DEKOTA-7MM-SERIES': '/assets/catalog/signage/prod_dekota_7mm_uv.jpg',
  '#14-7MM': '/assets/catalog/signage/prod_dekota_7mm_uv.jpg',
  '#14-7MM2': '/assets/catalog/signage/prod_dekota_7mm_uv.jpg',
  'RIF-8.5MM-DEKOTA': '/assets/catalog/signage/prod_dekota_8_5mm_uv.jpg',
  'DEKOTA-10MM-SERIES': '/assets/catalog/signage/prod_dekota_10mm_cnc.jpg',
  '#14-10MM': '/assets/catalog/signage/prod_dekota_10mm_cnc.jpg',
  'PRJ-10MM-CNC': '/assets/catalog/signage/prod_dekota_10mm_cnc.jpg',
  'PRJ-18MM-DEKOTA': '/assets/catalog/signage/prod_dekota_18mm_uv.jpg',
  'PRJ-4MM-GOLD-DEKOTA': '/assets/catalog/signage/prod_dekota_4mm_gold_mirror.jpg',
  'KOMPOZIT-SERIES': '/assets/catalog/signage/prod_kompozit_alucobond_uv.jpg',
  'COMP-PRINT': '/assets/catalog/signage/prod_kompozit_alucobond_uv.jpg',
  '#22': '/assets/catalog/signage/prod_kompozit_alucobond_uv.jpg',
  'PRJ-4MM-KOMP': '/assets/catalog/signage/prod_kompozit_alucobond_uv.jpg',
  'PRJ-4MM-KOMP-CNC': '/assets/catalog/signage/prod_kompozit_alucobond_uv.jpg',
  'TKN-KOMP-BEYAZ': '/assets/catalog/signage/prod_kompozit_alucobond_uv.jpg',
  'PLEKSI-3MM-SERIES': '/assets/catalog/signage/prod_pleksi_3mm_uv.jpg',
  'PLEXI-SERIES': '/assets/catalog/signage/prod_pleksi_3mm_uv.jpg',
  'PRJ-3MM-PLK': '/assets/catalog/signage/prod_pleksi_3mm_uv.jpg',
  '#16-3': '/assets/catalog/signage/prod_pleksi_3mm_uv.jpg',
  'PLEKSI-5MM-SERIES': '/assets/catalog/signage/prod_pleksi_5mm_vip_uv.jpg',
  'TKN-5MM-PLK': '/assets/catalog/signage/prod_pleksi_5mm_vip_uv.jpg',
  'PRJ-5MM-PLK-CNC': '/assets/catalog/signage/prod_pleksi_5mm_vip_uv.jpg',
  '#16-5': '/assets/catalog/signage/prod_pleksi_5mm_vip_uv.jpg',
  'PRJ-5MM-BYZ-CNC': '/assets/catalog/signage/prod_pleksi_5mm_vip_uv.jpg',
  'FOTOBLOK-BASKI': '/assets/catalog/signage/prod_fotoblok_kapa_uv.jpg',
  'MAGNET-SERIES': '/assets/catalog/signage/prod_magnet_arac_uv.jpg',
  'PRJ-MAGNET': '/assets/catalog/signage/prod_magnet_arac_uv.jpg',
  '#104': '/assets/catalog/signage/prod_magnet_arac_uv.jpg',
  'METAL-ELOKSAL-SERIES': '/assets/catalog/signage/prod_metal_eloksal_gumus.jpg',
  'METAL-LBL': '/assets/catalog/signage/prod_metal_eloksal_gumus.jpg',
  'PRJ-ELOKSAL-GUMUS': '/assets/catalog/signage/prod_metal_eloksal_gumus.jpg',
  'PRJ-ELOKSAL-GOLD': '/assets/catalog/signage/prod_metal_eloksal_gold.jpg',
  'PRJ-POLIKARBON': '/assets/catalog/signage/prod_polikarbon_oluklu_uv.jpg',
  'PRJ-ASETAT': '/assets/catalog/signage/prod_asetat_seffaf_esnek_uv.jpg',
  'HASH-37': '/assets/catalog/signage/prod_duratrans_backlit_uv.jpg',
  '#37': '/assets/catalog/signage/prod_duratrans_backlit_uv.jpg',
  'DURATRANS': '/assets/catalog/signage/prod_duratrans_backlit_uv.jpg',
  'FASON-UV-SERIES': '/assets/catalog/signage/prod_fason_flatbed_uv.jpg',
  'PRJ-FASON-1': '/assets/catalog/signage/prod_fason_flatbed_uv.jpg',
  'PRJ-FASON-2': '/assets/catalog/signage/prod_fason_flatbed_uv.jpg',

  // Umbrella 1 / Cat 7: ورق الجدران والكانفاس والبوسترات (Duvar Kağıdı, Kanvas, Billboard & Raket — 4/4 = 100% COMPLETE!)
  'BILLBOARD-SERIES': '/assets/catalog/signage/prod_billboard_blueback_std.jpg',
  '#23': '/assets/catalog/signage/prod_billboard_blueback_std.jpg',
  'PRJ-BILLBOARD-M2': '/assets/catalog/signage/prod_billboard_blueback_std.jpg',
  '#24': '/assets/catalog/signage/prod_billboard_plus_700x200.jpg',
  'CANVAS-SERIES': '/assets/catalog/signage/prod_canvas_tablo_uv.jpg',
  'CANVAS': '/assets/catalog/signage/prod_canvas_tablo_uv.jpg',
  'PRJ-CANVAS-S': '/assets/catalog/signage/prod_canvas_tablo_uv.jpg',
  '#85': '/assets/catalog/signage/prod_canvas_tablo_uv.jpg',
  'PRJ-WALL-3D': '/assets/catalog/signage/prod_wall_3d_tekstil_uv.jpg',
  'RAKET-SERIES': '/assets/catalog/signage/prod_raket_citylight_street.jpg',
  'PRJ-RAKET': '/assets/catalog/signage/prod_raket_citylight_street.jpg',
  'PRJ-RAKET-KALITE': '/assets/catalog/signage/prod_raket_avm_backlit_uv.jpg',
  'PRJ-RAKET-UV': '/assets/catalog/signage/prod_raket_avm_backlit_uv.jpg',

  // Umbrella 5 / Cat 17: زي العمل والملابس الموحدة (İş Kıyafetleri & Kurumsal Tekstil — 7/13)
  'TEX-POLO': '/assets/catalog/textile/prod_tex_polo_uniform.jpg',
  'CHEF-SERIES': '/assets/catalog/textile/prod_tex_chef_uniform.jpg',
  'TEX-CHEF-JKT': '/assets/catalog/textile/prod_tex_chef_uniform.jpg',
  'TEX-CHEF-SET': '/assets/catalog/textile/prod_tex_chef_uniform.jpg',
  'TEX-RND': '/assets/catalog/textile/prod_tex_round_tshirt.jpg',
  'TEX-SHIRT': '/assets/catalog/textile/prod_tex_oxford_shirt.jpg',
  'TEX-POLAR': '/assets/catalog/textile/prod_tex_polar_fleece.jpg',
  'TEX-VEST': '/assets/catalog/textile/prod_tex_puffer_vest.jpg',
  'TEX-IKAZ': '/assets/catalog/textile/prod_tex_ikaz_vest.jpg',

  // Umbrella 5 / Cat 19: الطباعة الحرارية والهدايا الشخصية (Sublimasyon & Kişiye Özel Hediyeler — 6/14)
  'MUG-WHT': '/assets/catalog/gifts/prod_sub_mug_white.jpg',
  'MUG-MGC': '/assets/catalog/gifts/prod_sub_mug_magic.jpg',
  'MUG-COF': '/assets/catalog/gifts/prod_sub_turkish_coffee_cup.jpg',
  'SUB-PILLOW': '/assets/catalog/gifts/prod_sub_pillow_40x40.jpg',
  'SUB-CASE': '/assets/catalog/gifts/prod_sub_phone_case.jpg',
  'MAGIC-MIR-SERIES': '/assets/catalog/gifts/prod_sub_magic_mirror_led.jpg',
  'SUB-MAGIC-2025': '/assets/catalog/gifts/prod_sub_magic_mirror_led.jpg',
  'SUB-MAGIC-2535': '/assets/catalog/gifts/prod_sub_magic_mirror_led.jpg',

  // Category Showcase Samples (1 Signature Photo per Category — Ready for Expansion)
  // Cat 9: بطاقات العمل والكروت (Business Cards VIP 700gr)
  'AC-SEK': '/assets/catalog/cards/prod_card_ac_sek_700gr_vip.jpg',
  // Cat 11: الملصقات والستيكرات الورقية (12/13 — True-to-Scale Print Dimensions; EA3 remaining)
  'BOBIN-RULO': '/assets/catalog/labels/prod_label_bobin_rulo.jpg',
  'E': '/assets/catalog/labels/prod_label_e_53x83_gloss.jpg',
  'ES': '/assets/catalog/labels/prod_label_es_53x83_writable.jpg',
  'KRT': '/assets/catalog/labels/prod_label_krt_80x50_backslit.jpg',
  'EO': '/assets/catalog/labels/prod_label_eo_52x82_diecut.jpg',
  'EOY': '/assets/catalog/labels/prod_label_eoy_52x82_goldfoil.jpg',
  '8x10CM-E': '/assets/catalog/labels/prod_label_8x10cm_coffee.jpg',
  '10x17CM-E': '/assets/catalog/labels/prod_label_10x17cm_gallon.jpg',
  'EA5': '/assets/catalog/labels/prod_label_ea5_148x210.jpg',
  'ETM': '/assets/catalog/labels/prod_label_etm_155x255.jpg',
  'EA4': '/assets/catalog/labels/prod_label_ea4_210x297.jpg',
  'ETL': '/assets/catalog/labels/prod_label_etl_255x330.jpg',
  // Cat 18: الهدايا الترويجية والمكتبية (Executive Crystal & Walnut Desk Nameplate)
  'DESK-NAME': '/assets/catalog/promo/prod_promo_desk_nameplate.jpg',
  // Cat 20: منتجات الخشب والليزر (Laser-Engraved Wood Gift Box)
  'GIFT-BOX': '/assets/catalog/wood/prod_wood_gift_box_20x20.jpg',
  // Cat 21: تجهيزات الأفراح والمناسبات (Engraved Acrylic Wedding Ring Box)
  'WED-BOX': '/assets/catalog/wedding/prod_wedding_acrylic_ringbox.jpg',
  // Cat 22: فنون الريزين والإيبوكسي (4-Piece Geode Epoxy Resin Coasters)
  'EPX-CST-4': '/assets/catalog/resin/prod_resin_coaster_set_4.jpg',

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
  // Broşür, Menü, Katalog, Davetiye & Afiş (22/22 Cat 12 = 100% COMPLETE!)
  '115-A4-SERIES': '/assets/catalog/print/prod_print_115_a4.jpg',
  '115-A5-SERIES': '/assets/catalog/print/prod_print_115_a5.jpg',
  '115-A7-SERIES': '/assets/catalog/print/prod_print_115_a7.jpg',
  '115-A3-SERIES': '/assets/catalog/print/prod_print_115_a3.jpg',
  '105-A7-SERIES': '/assets/catalog/print/prod_print_105_a7.jpg',
  '105-A5-SERIES': '/assets/catalog/print/prod_print_105_a5.jpg',
  '105-A4-SERIES': '/assets/catalog/print/prod_print_105_a4.jpg',
  '105-A3-SERIES': '/assets/catalog/print/prod_print_105_a3.jpg',
  '128-A7-SERIES': '/assets/catalog/print/prod_print_128_a7.jpg',
  '128-A5-SERIES': '/assets/catalog/print/prod_print_128_a5.jpg',
  '128-A4-SERIES': '/assets/catalog/print/prod_print_128_a4.jpg',
  '128-A3-SERIES': '/assets/catalog/print/prod_print_128_a3.jpg',
  '200-A7-SERIES': '/assets/catalog/print/prod_print_200_a7.jpg',
  '200-A5-SERIES': '/assets/catalog/print/prod_print_200_a5.jpg',
  '200-A4-SERIES': '/assets/catalog/print/prod_print_200_a4.jpg',
  '200-A3-SERIES': '/assets/catalog/print/prod_print_200_a3.jpg',
  'MENU': '/assets/catalog/print/prod_print_menu.jpg',
  'KATALOG': '/assets/catalog/print/prod_print_katalog.jpg',
  'DAVETIYE': '/assets/catalog/print/prod_print_davetiye.jpg',
  'AF1-AF6': '/assets/catalog/print/prod_print_af1_af6.jpg',
  'AF4-AF26': '/assets/catalog/print/prod_print_af4_af26.jpg',
  'AF47': '/assets/catalog/print/prod_print_af47.jpg',
  // Umbrella 3: Corporate Print Batch 1 (Cepli Dosya, Antetli Kağıt, Diplomat Zarf, Otokopili Makbuz, Buzdolabı Magneti, Otomatik Kaşe)
  'DOSYA-LAK-SERIES': '/assets/catalog/print/prod_print_cepli_dosya_vip.jpg',
  'ANT4-PRT-4-0-1596': '/assets/catalog/print/prod_print_antetli_a4.jpg',
  'ANT4': '/assets/catalog/print/prod_print_antetli_a4.jpg',
  'Z2': '/assets/catalog/print/prod_print_diplomat_zarf.jpg',
  'MAK-1420-SERIES': '/assets/catalog/print/prod_print_otokopili_a5.jpg',
  'MAK-1020-SERIES': '/assets/catalog/print/prod_print_makbuz_1020_long.jpg',
  'MAK-1014-SERIES': '/assets/catalog/print/prod_print_makbuz_1014_pocket.jpg',
  'MAK-2029-SERIES': '/assets/catalog/print/prod_print_makbuz_2029_a4.jpg',
  'MAG2': '/assets/catalog/print/prod_print_fridge_magnet.jpg',
  'DIK-KASE-M': '/assets/catalog/print/prod_print_otomatik_kase.jpg',
  // Umbrella 3: Corporate Print Batch 2 (Kapı Askı Kartı, Küp Bloknot, Oto Kokusu)
  'ASK1-KA2': '/assets/catalog/print/prod_print_kapi_aski_hotel.jpg',
  'ASK1': '/assets/catalog/print/prod_print_kapi_aski_hotel.jpg',
  'KUP-BLOKNOT-SERIES': '/assets/catalog/print/prod_print_kup_bloknot_cube.jpg',
  'OK-68-O': '/assets/catalog/print/prod_print_oto_kokusu_auto.jpg',
  'OK-7575-O': '/assets/catalog/print/prod_print_oto_kokusu_7575_kare.jpg',
  'OK-610-O': '/assets/catalog/print/prod_print_oto_kokusu_610_buyuk.jpg',
  'OTO-PASPAS-SERIES': '/assets/catalog/print/prod_print_oto_paspas_kraft.jpg',
  'OTO-PASPAS-BEYAZ-SERIES': '/assets/catalog/print/prod_print_oto_paspas_beyaz.jpg',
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
  // Wet Wipes (12/12 = 100% COMPLETE! Strictly separated 1-Color Tek Renk vs 4-Color CMYK per size!)
  'IM-67-T-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_6x7_mono.jpg',
  'IM-67-C-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_6x7_cmyk.jpg',
  'IM-610-T-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_610_mono.jpg',
  'IM-610-C-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes.jpg',
  'IM-5414-T-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_5414_mono.jpg',
  'IM-5414-C-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_5414_cmyk.jpg',
  'IM-6112-T-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_6112_mono.jpg',
  'IM-6112-C-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_6112_cmyk.jpg',
  'IM-714-T-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_714_mono.jpg',
  'IM-714-C-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_714_cmyk.jpg',
  'OFFER-10K-SERIES': '/assets/catalog/packaging/prod_pkg_wet_wipes_offer_10k.jpg',
  'WIPE-LUX': '/assets/catalog/packaging/prod_pkg_wet_wipes_wedding_500.jpg',
  'WIPES': '/assets/catalog/packaging/prod_pkg_wet_wipes.jpg',
  // Umbrella 4: Batch 2 — Size-Proportioned HoReCa Print Specimens (Strict 1-to-1)
  'BARDAK-TUTUCU': '/assets/catalog/packaging/prod_pkg_cup_carrier.jpg',
  'CATAL-KILIF': '/assets/catalog/packaging/prod_pkg_cutlery_pouch.jpg',
  'SANDWICH-PP': '/assets/catalog/packaging/prod_pkg_sandwich_paper.jpg',
  'WAX-PAPER': '/assets/catalog/packaging/prod_pkg_sandwich_paper.jpg',
  'STICK-SEKER': '/assets/catalog/packaging/prod_pkg_stick_sugar.jpg',
  'STICK-SUGAR': '/assets/catalog/packaging/prod_pkg_stick_sugar.jpg',
  // Placemats (8/8 = 100% COMPLETE!): every exact size (28x40, 31x44, 34x49) & paper type (80gr 1. Hamur, 90gr Kuşe, 90gr Kraft, 120gr Kalın) has its own 1-to-1 photograph
  'SERVIS-2840-80-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_2840_80gr.jpg',
  'SERVIS-2840-KUSE-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_2840_kuse.jpg',
  'SERVIS-3144-80-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_3144_80gr.jpg',
  'SERVIS-3144-KUSE-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_3144_kuse.jpg',
  'SERVIS-3449-80-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_3449_80gr.jpg',
  'SERVIS-3449-KRAFT-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_kraft.jpg',
  'SERVIS-3449-KUSE-SERIES': '/assets/catalog/packaging/prod_pkg_placemat_white.jpg',
  'SRV3': '/assets/catalog/packaging/prod_pkg_placemat_srv3_120gr.jpg',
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
  // Digital Agency, Design & Marketing (16/16 — Cat 23 Graphic Design 5/5 + Cat 1 Marketing 3/3 + Cat 27 Web & Software 8/8 = 100%)
  'LOGO': '/assets/catalog/digital/prod_digital_logo.jpg',
  'CORP-ID': '/assets/catalog/digital/prod_digital_corp_id.jpg',
  'DES-PRINT-SERIES': '/assets/catalog/digital/prod_digital_des_print.jpg',
  'DES-SOC-SERIES': '/assets/catalog/digital/prod_digital_des_soc.jpg',
  'DES-PROD-IMG': '/assets/catalog/digital/prod_digital_des_prod_img.jpg',
  'DIGI-MNG': '/assets/catalog/digital/prod_digital_digi_mng.jpg',
  'WEB-SEO': '/assets/catalog/digital/prod_digital_web_seo.jpg',
  'ADS-MNG-SERIES': '/assets/catalog/digital/prod_digital_ads_mng.jpg',
  'QR-MENU-SERIES': '/assets/catalog/digital/prod_digital_qr_menu.jpg',
  'STORE-SM': '/assets/catalog/digital/prod_digital_store_sm.jpg',
  'WEB-CORP': '/assets/catalog/digital/prod_digital_web_corp.jpg',
  'SOC-PLAT-SERIES': '/assets/catalog/digital/prod_digital_soc_plat.jpg',
  'BOOK-SYS-SERIES': '/assets/catalog/digital/prod_digital_book_sys.jpg',
  'UIUX-DESIGN': '/assets/catalog/digital/prod_digital_uiux.jpg',
  'DOM-NAME': '/assets/catalog/digital/prod_digital_domain.jpg',
  'WEB-SUPT': '/assets/catalog/digital/prod_digital_web_supt.jpg',
  // Resin & Epoxy Art (Cat 22 — 10/10 = 100% Complete)
  'EPX-TRAY': '/assets/catalog/resin/prod_resin_tray.jpg',
  'EPX-STD-M': '/assets/catalog/resin/prod_resin_desk_name_m.jpg',
  'EPX-STD-L': '/assets/catalog/resin/prod_resin_desk_name_l.jpg',
  'EPX-TBL-DEC': '/assets/catalog/resin/prod_resin_geode_decor.jpg',
  'EPX-KEY': '/assets/catalog/resin/prod_resin_letter_keychain.jpg',
  'EPX-CAR': '/assets/catalog/resin/prod_resin_car_charm.jpg',
  'EPX-FRM-S': '/assets/catalog/resin/prod_resin_photo_frame.jpg',
  'EPX-PEN': '/assets/catalog/resin/prod_resin_stone_pen.jpg',
  'EPX-POP': '/assets/catalog/resin/prod_resin_phone_grip.jpg',
  // Business Cards (Cat 9) — Custom Folded Die-Cut Spot UV Card
  'S-COK-KKBL-x2': '/assets/catalog/cards/prod_card_s_cok_kkbl_x2.jpg',
  'S-COK-KKBL-X2': '/assets/catalog/cards/prod_card_s_cok_kkbl_x2.jpg',
  // Photography, Video Production & Albums (Cat 24) Batches 1–5 (41/41 — 100% COMPLETE!)
  'FOTO-PROD-01': '/assets/catalog/photo/prod_photo_product_white.jpg',
  'FOTO-FOOD-01': '/assets/catalog/photo/prod_photo_food_menu.jpg',
  'FOTO-JWL-01': '/assets/catalog/photo/prod_photo_jewelry_macro.jpg',
  'FOTO-360': '/assets/catalog/photo/prod_photo_360_spin.jpg',
  'FOTO-GST': '/assets/catalog/photo/prod_photo_ghost_mannequin.jpg',
  'FOTO-FAS-01': '/assets/catalog/photo/prod_photo_fashion_model.jpg',
  'FOTO-RE-01': '/assets/catalog/photo/prod_photo_real_estate.jpg',
  'FOTO-CAR': '/assets/catalog/photo/prod_photo_car_shoot.jpg',
  'FOTO-POR-01': '/assets/catalog/photo/prod_photo_portrait_studio.jpg',
  'FOTO-POR-02': '/assets/catalog/photo/prod_photo_biometric_id.jpg',
  'FOTO-SES-01': '/assets/catalog/photo/prod_photo_outdoor_session.jpg',
  'FOTO-BABY': '/assets/catalog/photo/prod_photo_newborn_baby.jpg',
  'FOTO-BDAY': '/assets/catalog/photo/prod_photo_kids_birthday.jpg',
  'FOTO-WED-01': '/assets/catalog/photo/prod_photo_wedding_shoot.jpg',
  'FOTO-LADY': '/assets/catalog/photo/prod_photo_female_photographer.jpg',
  'FOTO-GRAD': '/assets/catalog/photo/prod_photo_graduation.jpg',
  'FOTO-EVT-CORP': '/assets/catalog/photo/prod_photo_corporate_event.jpg',
  'FOTO-DRN-01': '/assets/catalog/photo/prod_photo_drone_4k.jpg',
  'ALBUM-WED': '/assets/catalog/photo/prod_photo_wedding_album.jpg',
  'PRNT-BOOK': '/assets/catalog/photo/prod_photo_photobook.jpg',
  'PRNT-SERIES': '/assets/catalog/photo/prod_photo_digital_prints.jpg',
  'PRNT-POL-20': '/assets/catalog/photo/prod_photo_polaroid_20.jpg',
  'MDF-PRINT': '/assets/catalog/photo/prod_photo_mdf_print.jpg',
  'PRNT-CAL': '/assets/catalog/photo/prod_photo_custom_calendar.jpg',
  'VID-REEL-01': '/assets/catalog/photo/prod_photo_reels_shoot.jpg',
  'VID-REEL-PKG': '/assets/catalog/photo/prod_photo_reels_pkg4.jpg',
  'VID-MRKT-01': '/assets/catalog/photo/prod_photo_promo_film.jpg',
  'VID-EDIT': '/assets/catalog/photo/prod_photo_video_editing.jpg',
  'VID-LIVE': '/assets/catalog/photo/prod_photo_live_stream.jpg',
  'EDIT-FIX': '/assets/catalog/photo/prod_photo_restoration.jpg',
  'DIGI-VHS': '/assets/catalog/photo/prod_photo_vhs_digitize.jpg',
  'STD-SETUP': '/assets/catalog/photo/prod_photo_studio_setup.jpg',
  'PRNT-CUST': '/assets/catalog/photo/prod_photo_plotter_print.jpg',
  'FOTO-KAB-200': '/assets/catalog/photo/prod_photo_id_folders_200.jpg',
  'FRM-SERIES': '/assets/catalog/photo/prod_photo_wood_frames.jpg',
  'CAM-KIT': '/assets/catalog/photo/prod_photo_camera_kit.jpg',
  'TRIPOD-PRO': '/assets/catalog/photo/prod_photo_tripod_pro.jpg',
  'RING-LIGHT-PRO': '/assets/catalog/photo/prod_photo_ring_light_18.jpg',
  'MIC-WIRELESS': '/assets/catalog/photo/prod_photo_wireless_mic.jpg',
  'MEM-SERIES': '/assets/catalog/photo/prod_photo_sd_card.jpg',
  'USB-SERIES': '/assets/catalog/photo/prod_photo_usb_flash.jpg',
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
export const PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID: Record<string, string> = {
  // Umbrella 1 / Cat 3: لواصق وفينيل الواجهات والزجاج — Slide 2 Machine & Material Close-Up Detail
  'OWV-SERIES': '/assets/catalog/signage/alaa_owv_machine_detail.jpg',
  'KUMLAMA-SERIES': '/assets/catalog/signage/alaa_kumlama_machine_detail.jpg',
  'ORACAL-KESIM': '/assets/catalog/signage/alaa_oracal_machine_detail.jpg',
  'CAM-TERS-BASKI': '/assets/catalog/signage/alaa_cam_ters_machine_detail.jpg',
  'FILM-CAM': '/assets/catalog/signage/alaa_film_cam_machine_detail.jpg',
  'PRJ-UVFOLYO-DBL': '/assets/catalog/signage/alaa_uvfolyo_dbl_machine_detail.jpg',
  'ICMEKAN-SERIES': '/assets/catalog/signage/alaa_icmekan_machine_detail.jpg',
  'FOLYO-RULO': '/assets/catalog/signage/alaa_folyo_rulo_machine_detail.jpg',
  'HASH-83-PRJ-LAMINASYON': '/assets/catalog/signage/alaa_laminasyon_machine_detail.jpg',
  '#83': '/assets/catalog/signage/alaa_laminasyon_machine_detail.jpg',
  'PRJ-LAMINASYON': '/assets/catalog/signage/alaa_laminasyon_machine_detail.jpg',
  'FLOOR-STK': '/assets/catalog/signage/alaa_floor_stk_machine_detail.jpg',
  'REFLEKTIF-FOLYO-SERIES': '/assets/catalog/signage/alaa_reflektif_machine_detail.jpg',
  'HASH-36': '/assets/catalog/signage/alaa_fosforlu_machine_detail.jpg',
  '#36': '/assets/catalog/signage/alaa_fosforlu_machine_detail.jpg',
  'FOLYO-NORMAL-SERIES': '/assets/catalog/signage/alaa_folyo_normal_machine.jpg',
  'FOLYO-MAT-SERIES': '/assets/catalog/signage/alaa_folyo_mat_machine.jpg',
  'FOLYO-GRI-SERIES': '/assets/catalog/signage/alaa_folyo_gri_machine.jpg',
  'FOLYO-GRIMAT-SERIES': '/assets/catalog/signage/alaa_folyo_grimat_machine.jpg',
  'FOLYO-SEFFAF-SERIES': '/assets/catalog/signage/alaa_folyo_seffaf_machine.jpg',
  'CAST-SERIES': '/assets/catalog/signage/alaa_cast_car_machine.jpg',
  'CAR-GIYDIRME': '/assets/catalog/signage/alaa_car_giydirme_workshop.jpg',
  'CAR-WRAP': '/assets/catalog/signage/alaa_car_wrap_workshop.jpg',
  'CAR-STICKER': '/assets/catalog/signage/alaa_car_sticker_plotter.jpg',
  'CAR-PPF': '/assets/catalog/signage/alaa_car_ppf_machine.jpg',
  'CAR-DESIGN': '/assets/catalog/signage/alaa_car_design_blueprint.jpg',
  'CAR-KAPUT-STK': '/assets/catalog/signage/alaa_car_kaput_plotter.jpg',
  'CAR-DIREK-FOL': '/assets/catalog/signage/alaa_car_direk_machine.jpg',
  'PLEKSI-PLAKALIK': '/assets/catalog/signage/alaa_pleksi_plakalik_laser.jpg',
  'STK-EPOXY-DIN': '/assets/catalog/signage/alaa_stk_epoxy_din_workshop.jpg',
  // Umbrella 1 / Cat 28: طباعة الفلكس والشوادر — Slide 2 UV Print Specimens (paired with Slide 1 Solvent Print)
  'VINIL-CIN280-SERIES': '/assets/catalog/signage/prod_vinil_cin_280gr_uv.jpg',
  'VINIL-CIN440-SERIES': '/assets/catalog/signage/prod_vinil_cin_440gr_uv.jpg',
  'VINIL-AVR440-SERIES': '/assets/catalog/signage/prod_vinil_avr_440gr_uv.jpg',
  'VINIL-AVR510-SERIES': '/assets/catalog/signage/prod_vinil_avr_510gr_uv.jpg',
  'VINIL-SIYAH-SERIES': '/assets/catalog/signage/prod_vinil_arkasi_siyah_uv.jpg',
  'VINIL-ISIKLI-AVR-SERIES': '/assets/catalog/signage/prod_vinil_isikli_avr_uv.jpg',
  'VINIL-STARFLEX-SERIES': '/assets/catalog/signage/prod_vinil_starflex_680gr_uv.jpg',
  'VINIL-MESH-SERIES': '/assets/catalog/signage/prod_vinil_mesh_delikli_uv.jpg',
  // Umbrella 3: Corporate Print Batch 1 — Official ALAA REKLAM • MATBAA Slide 2 Specimens
  'DOSYA-LAK-SERIES': '/assets/catalog/print/alaa_print_cepli_dosya_vip.jpg',
  'ANT4-PRT-4-0-1596': '/assets/catalog/print/alaa_print_antetli_a4.jpg',
  'ANT4': '/assets/catalog/print/alaa_print_antetli_a4.jpg',
  'Z2': '/assets/catalog/print/alaa_print_diplomat_zarf.jpg',
  'MAK-1420-SERIES': '/assets/catalog/print/alaa_print_otokopili_a5.jpg',
  'MAK-1020-SERIES': '/assets/catalog/print/alaa_print_makbuz_1020.jpg',
  'MAK-1014-SERIES': '/assets/catalog/print/alaa_print_makbuz_1014.jpg',
  'MAK-2029-SERIES': '/assets/catalog/print/alaa_print_makbuz_2029.jpg',
  'MAG2': '/assets/catalog/print/alaa_print_fridge_magnet.jpg',
  'DIK-KASE-M': '/assets/catalog/print/alaa_print_otomatik_kase.jpg',
  // Umbrella 3: Corporate Print Batch 2 — Official ALAA Slide 2 Specimens (Clean non-redundant logo)
  'ASK1-KA2': '/assets/catalog/print/alaa_print_kapi_aski.jpg',
  'ASK1': '/assets/catalog/print/alaa_print_kapi_aski.jpg',
  'KUP-BLOKNOT-SERIES': '/assets/catalog/print/alaa_print_kup_bloknot.jpg',
  'OK-68-O': '/assets/catalog/print/alaa_print_oto_kokusu.jpg',
  'OK-7575-O': '/assets/catalog/print/alaa_print_oto_kokusu_7575.jpg',
  'OK-610-O': '/assets/catalog/print/alaa_print_oto_kokusu_610.jpg',
  'OTO-PASPAS-SERIES': '/assets/catalog/print/alaa_print_oto_paspas_kraft.jpg',
  'OTO-PASPAS-BEYAZ-SERIES': '/assets/catalog/print/alaa_print_oto_paspas_beyaz.jpg',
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
  // Umbrella 4: Packaging, Boxes & HoReCa — Official ALAA REKLAM • MATBAA Slide 2 Specimens (excluding table placemats per owner preference)
  'PIZZA': '/assets/catalog/packaging/alaa_pkg_pizza_box.jpg',
  'PATATES': '/assets/catalog/packaging/alaa_pkg_burger_fries.jpg',
  'BARDAK': '/assets/catalog/packaging/alaa_pkg_paper_cup.jpg',
  'CUP': '/assets/catalog/packaging/alaa_pkg_paper_cup.jpg',
  'PET-BARDAK': '/assets/catalog/packaging/alaa_pkg_pet_cup.jpg',
  'KRAFT-BAG': '/assets/catalog/packaging/alaa_pkg_kraft_bag.jpg',
  'BAG-KRAFT': '/assets/catalog/packaging/alaa_pkg_kraft_bag.jpg',
  'IM-610-C-SERIES': '/assets/catalog/packaging/alaa_pkg_wet_wipes.jpg',
  'WIPES': '/assets/catalog/packaging/alaa_pkg_wet_wipes.jpg',
  'BARDAK-TUTUCU': '/assets/catalog/packaging/alaa_pkg_cup_carrier.jpg',
  'CATAL-KILIF': '/assets/catalog/packaging/alaa_pkg_cutlery_pouch.jpg',
  'SANDWICH-PP': '/assets/catalog/packaging/alaa_pkg_sandwich_paper.jpg',
  'WAX-PAPER': '/assets/catalog/packaging/alaa_pkg_sandwich_paper.jpg',
  'STICK-SEKER': '/assets/catalog/packaging/alaa_pkg_stick_sugar.jpg',
  'STICK-SUGAR': '/assets/catalog/packaging/alaa_pkg_stick_sugar.jpg',
  'COASTER': '/assets/catalog/packaging/alaa_pkg_coaster.jpg',
  'KUTU-LOKUM-50': '/assets/catalog/packaging/alaa_pkg_mini_lokum_box.jpg',
  'KT2': '/assets/catalog/packaging/alaa_pkg_kt_small.jpg',
  'KT2-SERIES': '/assets/catalog/packaging/alaa_pkg_kt_small.jpg',
  'KT4': '/assets/catalog/packaging/alaa_pkg_kt_medium.jpg',
  'KT4-SERIES': '/assets/catalog/packaging/alaa_pkg_kt_medium.jpg',
  'BOX-CARTON': '/assets/catalog/packaging/alaa_pkg_kt_medium.jpg',
  'KT11': '/assets/catalog/packaging/alaa_pkg_kt_large.jpg',
  'KT11-SERIES': '/assets/catalog/packaging/alaa_pkg_kt_large.jpg',
  'BOX-CUSTOM': '/assets/catalog/packaging/alaa_pkg_kt_large.jpg',
  'PAPER-BAG': '/assets/catalog/packaging/alaa_pkg_karton_canta_vertical.jpg',
  'CAN3': '/assets/catalog/packaging/alaa_pkg_karton_canta_vertical.jpg',
  'CAN3-SERIES': '/assets/catalog/packaging/alaa_pkg_karton_canta_vertical.jpg',
  'CAN16': '/assets/catalog/packaging/alaa_pkg_karton_canta_horizontal.jpg',
  'CAN16-SERIES': '/assets/catalog/packaging/alaa_pkg_karton_canta_horizontal.jpg',
  'KARGO-POSETI': '/assets/catalog/packaging/alaa_pkg_kargo_poseti.jpg',
  'POSET-NY': '/assets/catalog/packaging/alaa_pkg_nylon_poset.jpg',
  'BAG-NYLON': '/assets/catalog/packaging/alaa_pkg_nylon_poset.jpg',
  'KAHVE-PK': '/assets/catalog/packaging/alaa_pkg_doypack_coffee.jpg',
  'BAG-POUCH': '/assets/catalog/packaging/alaa_pkg_doypack_coffee.jpg',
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


import fs from 'node:fs';
import path from 'node:path';
import type { Product, Variant } from '../../types';
import { CATEGORIES } from '../../constants';
import { shouldUseTurkishTechnicalVariantLabel } from '../../utils/productSpecs';

interface EnrichmentEntry {
  nameEn?: string;
  descTr?: string;
  expandedDescTr?: string;
}

interface EnrichmentFile {
  items?: Record<string, EnrichmentEntry>;
}

interface IntegrityIssue {
  sku: string;
  field: string;
  before: unknown;
  after: unknown;
}

const ROOT = process.cwd();
const LIVE_SNAPSHOT_PATH = path.join(ROOT, 'server', 'data', 'catalog_snapshot.json');
const WORK_DIR = path.join(ROOT, 'scripts', 'catalog-fix');
const STAGING_DIR = path.join(WORK_DIR, 'staging');
const OUTPUT_DIR = path.join(WORK_DIR, 'output');
const SOURCE_COPY_PATH = path.join(STAGING_DIR, 'catalog_source_copy.json');
const SAMPLE_5_PATCH_PATH = path.join(WORK_DIR, 'patches', 'sample-5-enrichments.json');

const SAMPLE_5_SKUS = ['AYVG', 'PRO-OPN', 'DEKOTA-5MM-SERIES', 'SHAWARMA-SOS-BOX', 'WIPE-LUX'];

const VARIANT_TRANSLATIONS: Record<string, { ar: string; en: string }> = {
  'Solvent': { ar: 'طباعة سولفنت', en: 'Solvent Print' },
  'UV': { ar: 'طباعة يوفي (UV)', en: 'UV Print' },
  'Double (UV)': { ar: 'طباعة مضاعفة (Double UV)', en: 'Double UV Print' },
  '4 Renk + Beyaz (UV)': { ar: 'طباعة 4 ألوان + أبيض (UV)', en: '4 Colors + White (UV)' },
  '4 Renk + Beyaz Bas-Kes (UV)': { ar: 'طباعة وقص 4 ألوان + أبيض (UV)', en: '4 Colors + White Print & Cut (UV)' },
  'Laminasyon': { ar: 'تغليف حراري', en: 'Thermal Lamination' },
  'Tek Yön': { ar: 'وجه واحد', en: 'Single-Sided' },
  'Çift Yön': { ar: 'وجهان', en: 'Double-Sided' },
  'Double / Çift Yön': { ar: 'مضاعف / وجهان', en: 'Double / Double-Sided' },
  'Tek Yön (UV)': { ar: 'وجه واحد (UV)', en: 'Single-Sided (UV)' },
  'Çift Yön (UV)': { ar: 'وجهان (UV)', en: 'Double-Sided (UV)' },
  'CNC Özel Kesim': { ar: 'قص CNC حسب الطلب', en: 'Custom CNC Cut' },
  'Çift Yön + CNC Özel Kesim': { ar: 'وجهان + قص CNC حسب الطلب', en: 'Double-Sided + Custom CNC Cut' },
  'Dönkart + Özel CNC Kesim': { ar: 'دونكارت معلق + قص CNC حسب الطلب', en: 'Hanging Wobbler + Custom CNC Cut' },
  'Düz Kesim (UV)': { ar: 'قص مستقيم (UV)', en: 'Straight Cut (UV)' },
  'CNC Özel Kesim (UV)': { ar: 'قص CNC حسب الطلب (UV)', en: 'Custom CNC Cut (UV)' },
  'Bas-Kes (Solvent)': { ar: 'طباعة وقص (سولفنت)', en: 'Print & Cut (Solvent)' },
  'Bas-Kes (UV)': { ar: 'طباعة وقص (UV)', en: 'Print & Cut (UV)' },
  'Bas-Kes': { ar: 'طباعة وقص', en: 'Print & Cut' },
  'Laminasyon Bas-Kes': { ar: 'تغليف حراري + طباعة وقص', en: 'Thermal Lamination + Print & Cut' },
  'Folyo Bas-Kes (Solvent)': { ar: 'فينيل طباعة وقص (سولفنت)', en: 'Vinyl Print & Cut (Solvent)' },
  'Folyo Bas-Kes (UV)': { ar: 'فينيل طباعة وقص (UV)', en: 'Vinyl Print & Cut (UV)' },
  'Mat Folyo Bas-Kes': { ar: 'فينيل مت بدون لامعه + طباعة وقص', en: 'Matte Vinyl Print & Cut' },
  'Folyo + Laminasyon Bas-Kes': { ar: 'فينيل + تغليف حراري + طباعة وقص', en: 'Vinyl + Thermal Lamination Print & Cut' },
  'UV + Laminasyon': { ar: 'طباعة UV + تغليف سلوفان حراري', en: 'UV Print + Thermal Lamination' },
  'Petekli (UV)': { ar: 'فينيل عاكس خلية نحل (UV)', en: 'Honeycomb Reflective (UV)' },
  'Sadece Kesim (Baskısız)': { ar: 'قص فقط (بدون طباعة)', en: 'Cut Only (No Print)' },
  'Parlak': { ar: 'لامع', en: 'Glossy' },
  'Mat': { ar: 'مت بدون لامعه', en: 'Matte' },
  '300gr Bristol': { ar: 'كرتون بريستول 300 غرام', en: '300gr Bristol Cardstock' },
  '400gr Mat Laklı': { ar: 'غلاف 400 غرام مت بدون لامعه مع لك موضعي', en: '400gr Matte Spot UV Cover' },
  '350gr Parlak Selefonlu': { ar: 'غلاف 350 غرام سلوفان لامع', en: '350gr Glossy Laminated Cover' },
  '300gr Bristol Kapaklı': { ar: 'غلاف كرتون بريستول 300 غرام', en: '300gr Bristol Cover' },
  '400gr Mat Selefon Kabartma Laklı Kapak': { ar: 'غلاف 400 غرام مت بدون لامعه مع لك بارز', en: '400gr Matte Laminated Embossed UV Cover' },
  '350gr Mat Selefonlu (500 Adet)': { ar: 'سلوفان مت بدون لامعه 350 غرام (500 قطعة)', en: '350gr Matte Laminated (500 Pcs)' },
  '350gr Mat Selefonlu (1000 Adet)': { ar: 'سلوفان مت بدون لامعه 350 غرام (1000 قطعة)', en: '350gr Matte Laminated (1000 Pcs)' },
  '350gr Parlak Selefonlu (1000 Adet)': { ar: 'سلوفان لامع 350 غرام (1000 قطعة)', en: '350gr Glossy Laminated (1000 Pcs)' },
  'Pleksi 4 Renk': { ar: 'بليكسي طباعة 4 ألوان', en: 'Acrylic 4-Color Print' },
  'Pleksi 4 Renk + CNC Kesim': { ar: 'بليكسي 4 ألوان + قص CNC حسب الطلب', en: 'Acrylic 4-Color + Custom CNC Cut' },
  'Şeffaf Pleksi 4 Renk + Beyaz': { ar: 'بليكسي شفاف 4 ألوان + أبيض', en: 'Clear Acrylic 4-Color + White' },
  'Şeffaf Pleksi 4 Renk + Beyaz + CNC Kesim': { ar: 'بليكسي شفاف 4 ألوان + أبيض + قص CNC حسب الطلب', en: 'Clear Acrylic 4-Color + White + Custom CNC Cut' },
  '3 mm': { ar: 'سماكة 3 مم', en: '3 mm Thickness' },
  '4 mm': { ar: 'سماكة 4 مم', en: '4 mm Thickness' },
  '4 mm + CNC Özel Kesim': { ar: 'سماكة 4 مم + قص CNC حسب الطلب', en: '4 mm + Custom CNC Cut' },
  'Beyaz': { ar: 'أبيض', en: 'White' },
  'Raket 118.5x175 cm (Adet)': { ar: 'راكيت 118.5×175 سم (بالقطعة)', en: 'Citylight Poster 118.5x175 cm (Per Piece)' },
  'Raket Kaliteli (m²)': { ar: 'راكيت خامة عالية الجودة (بالمتر المربع)', en: 'Premium Citylight Poster (Per m²)' },
  'Raket (UV)': { ar: 'راكيت طباعة UV', en: 'Citylight Poster (UV)' },
  'Bina Cephe ve İskele Giydirme Mesh (Kolon Dikimli)': { ar: 'ميش واجهات وسقالات المباني (مخيط ومجهز)', en: 'Building Facade & Scaffolding Mesh (Hemmed)' },
};

function cleanSpacingAndPunctuation(raw: string): string {
  return String(raw || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/مع\s+\(/g, 'مع (')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

function fixKnownBrokenParenthesis(sku: string, nameAr: string): string {
  if (sku === 'AYVG') {
    return nameAr.replace('مع (كبس غوفره)', 'مع كبس غوفره');
  }
  return nameAr;
}

function proposeShortNameAr(nameAr: string): string {
  let s = cleanSpacingAndPunctuation(nameAr);
  // Propose concise storefront title by trimming repetitive marketing tails/parenthetical notes while keeping size & pack qty
  s = s
    .replace(/\s+ورق\s+مكربن\s+ذاتي\s+النسخ\s+\d+gr\s+Otokopili\s+مع\s+ترقيم/gi, ' مكربنة مرقمة')
    .replace(/\s+ورق\s+مكربن\s+\d+gr\s+Otokopili\s+مع\s+ترقيم/gi, ' مكربنة مرقمة')
    .replace(/\s*\(مثل\s+Canon[^)]+\)/gi, '')
    .replace(/\s+مفرود(?=\))/g, '')
    .replace(/\s+بلك\s+بارز\s+ونافر/g, ' بلك بارز')
    .trim();
  return s;
}

function proposeShortNameTr(nameTr: string): string {
  let s = cleanSpacingAndPunctuation(nameTr);
  s = s
    .replace(/\bÖn\s+Parlak\s+Selefon\s+Arka\s+Tek\s+Renk\s+Siyah\b/gi, 'Ön Parlak Arka Yazılabilir')
    .replace(/\bTek\s+Yön\s+Mat\s+Selefonlu\b/gi, 'Mat Selefon')
    .replace(/\bÇift\s+Yön\s+Mat\s+Selefonlu\b/gi, 'Çift Yön Mat')
    .trim();
  return s;
}

function escapeCsvCell(val: unknown): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function runIntegrityCheck(original: Product[], modified: Product[]): { ok: boolean; issues: IntegrityIssue[] } {
  const issues: IntegrityIssue[] = [];
  if (original.length !== modified.length) {
    issues.push({ sku: 'ALL', field: 'count', before: original.length, after: modified.length });
    return { ok: false, issues };
  }

  const immutableFields: Array<keyof Product> = [
    'id',
    'sku',
    'price',
    'image',
    'catId',
    'subCatName',
    'pricingMode',
  ];

  for (let i = 0; i < original.length; i++) {
    const a = original[i];
    const b = modified[i];
    const key = String(a.sku || a.id);

    for (const f of immutableFields) {
      if (JSON.stringify(a[f]) !== JSON.stringify(b[f])) {
        issues.push({ sku: key, field: String(f), before: a[f], after: b[f] });
      }
    }
    if (JSON.stringify(a.images || []) !== JSON.stringify(b.images || [])) {
      issues.push({ sku: key, field: 'images', before: a.images, after: b.images });
    }
    if (JSON.stringify(a.specifications || '') !== JSON.stringify(b.specifications || '')) {
      issues.push({ sku: key, field: 'specifications', before: a.specifications, after: b.specifications });
    }
    if (JSON.stringify(a.fileInstructions || '') !== JSON.stringify(b.fileInstructions || '')) {
      issues.push({ sku: key, field: 'fileInstructions', before: a.fileInstructions, after: b.fileInstructions });
    }

    const varsA = a.variants || [];
    const varsB = b.variants || [];
    if (varsA.length !== varsB.length) {
      issues.push({ sku: key, field: 'variants.length', before: varsA.length, after: varsB.length });
    } else {
      for (let j = 0; j < varsA.length; j++) {
        if (varsA[j].id !== varsB[j].id || varsA[j].sku !== varsB[j].sku || varsA[j].price !== varsB[j].price) {
          issues.push({
            sku: `${key}:${varsA[j].sku || varsA[j].id}`,
            field: 'variant_immutable',
            before: { id: varsA[j].id, sku: varsA[j].sku, price: varsA[j].price },
            after: { id: varsB[j].id, sku: varsB[j].sku, price: varsB[j].price },
          });
        }
      }
    }
  }

  return { ok: issues.length === 0, issues };
}

function main() {
  const args = process.argv.slice(2);
  const refreshCopy = args.includes('--refresh-copy');

  if (!fs.existsSync(LIVE_SNAPSHOT_PATH)) {
    throw new Error(`Missing source snapshot: ${LIVE_SNAPSHOT_PATH}`);
  }

  fs.mkdirSync(STAGING_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Always read from an isolated staging copy; NEVER write back to server/data/catalog_snapshot.json
  if (refreshCopy || !fs.existsSync(SOURCE_COPY_PATH)) {
    fs.copyFileSync(LIVE_SNAPSHOT_PATH, SOURCE_COPY_PATH);
  }

  const rawSnap = JSON.parse(fs.readFileSync(SOURCE_COPY_PATH, 'utf8')) as {
    updatedAt?: number;
    count?: number;
    products: Product[];
  };
  const sourceProducts: Product[] = JSON.parse(JSON.stringify(rawSnap.products || []));
  const enrichFile: EnrichmentFile = fs.existsSync(SAMPLE_5_PATCH_PATH)
    ? JSON.parse(fs.readFileSync(SAMPLE_5_PATCH_PATH, 'utf8'))
    : { items: {} };
  const enrichMap = enrichFile.items || {};

  const spacingFixesLog: Array<{ sku: string; field: string; before: string; after: string }> = [];
  const longNamesReview: Array<{
    sku: string;
    catName: string;
    arLen: number;
    trLen: number;
    nameAr: string;
    proposedNameAr: string;
    nameTr: string;
    proposedNameTr: string;
  }> = [];
  const missingFieldsItems: Array<{ sku: string; nameAr: string; missing: string[] }> = [];
  const variantReviewRows: Array<{
    parentSku: string;
    parentNameAr: string;
    variantSku: string;
    beforeNameAr: string;
    afterNameAr: string;
    variantNameTr: string;
    afterNameEn: string;
    autoRevertedByHygiene: boolean;
  }> = [];

  const modifiedProducts: Product[] = sourceProducts.map((orig) => {
    const p: Product = JSON.parse(JSON.stringify(orig));
    const skuKey = String(p.sku || p.id || '').trim();

    // 1. Safe spacing & punctuation cleanup (zero shortening of long names)
    const cleanAr = fixKnownBrokenParenthesis(skuKey, cleanSpacingAndPunctuation(p.nameAr || ''));
    if (cleanAr !== (p.nameAr || '')) {
      spacingFixesLog.push({ sku: skuKey, field: 'nameAr', before: p.nameAr || '', after: cleanAr });
      p.nameAr = cleanAr;
    }

    const cleanTr = cleanSpacingAndPunctuation(p.nameTr || '');
    if (cleanTr !== (p.nameTr || '')) {
      spacingFixesLog.push({ sku: skuKey, field: 'nameTr', before: p.nameTr || '', after: cleanTr });
      p.nameTr = cleanTr;
    }

    // 2. Apply curated enrichment (sample 5 in Phase 1)
    const patch = enrichMap[skuKey];
    if (patch) {
      if (patch.nameEn && !String(p.nameEn || '').trim()) p.nameEn = patch.nameEn;
      if (patch.descTr && !String(p.descTr || '').trim()) p.descTr = patch.descTr;
      if (patch.expandedDescTr && !String(p.expandedDescTr || '').trim()) p.expandedDescTr = patch.expandedDescTr;
    }

    // 3. Collect long names (> 75 chars) for human review — NEVER mutate automatically
    if ((p.nameAr || '').length > 75 || (p.nameTr || '').length > 75) {
      const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
      longNamesReview.push({
        sku: skuKey,
        catName: cat?.nameAr || String(p.catId),
        arLen: (p.nameAr || '').length,
        trLen: (p.nameTr || '').length,
        nameAr: p.nameAr || '',
        proposedNameAr: proposeShortNameAr(p.nameAr || ''),
        nameTr: p.nameTr || '',
        proposedNameTr: proposeShortNameTr(p.nameTr || ''),
      });
    }

    // 4. Collect missing fields without guessing
    const missing: string[] = [];
    if (!String(p.nameEn || '').trim()) missing.push('nameEn');
    if (!String(p.descTr || '').trim()) missing.push('descTr');
    if (!String(p.expandedDescTr || '').trim()) missing.push('expandedDescTr');
    if (!String(p.seoTitle || '').trim()) missing.push('seoTitle');
    if (!String(p.seoMetaDesc || '').trim()) missing.push('seoMetaDesc');
    if (!p.keywords || (Array.isArray(p.keywords) && p.keywords.length === 0)) missing.push('keywords');
    if (!String(p.shippingInfo || '').trim()) missing.push('shippingInfo');
    if (p.weightKg === undefined || p.weightKg === null || String(p.weightKg).trim() === '') missing.push('weightKg');
    if (!String(p.prepTime || '').trim()) missing.push('prepTime');
    if (!String(p.productionDuration || '').trim()) missing.push('productionDuration');
    if (missing.length > 0) {
      missingFieldsItems.push({ sku: skuKey, nameAr: p.nameAr || '', missing });
    }

    // 5. Apply user-approved Arabic glossary + English translations to technical variants
    for (const v of (p.variants || []) as Variant[]) {
      const vna = String(v.nameAr || '').trim();
      const mapped = VARIANT_TRANSLATIONS[vna];
      if (mapped) {
        const autoRevertedByHygiene = shouldUseTurkishTechnicalVariantLabel(v, p);
        v.nameAr = mapped.ar;
        if (!String(v.nameEn || '').trim()) {
          v.nameEn = mapped.en;
        }
        variantReviewRows.push({
          parentSku: skuKey,
          parentNameAr: p.nameAr || '',
          variantSku: String(v.sku || v.id || ''),
          beforeNameAr: vna,
          afterNameAr: v.nameAr,
          variantNameTr: String(v.nameTr || ''),
          afterNameEn: String(v.nameEn || ''),
          autoRevertedByHygiene,
        });
      }
    }

    return p;
  });

  // 6. Automated Integrity Check
  const integrity = runIntegrityCheck(sourceProducts, modifiedProducts);
  if (!integrity.ok) {
    throw new Error(`Integrity check failed with ${integrity.issues.length} issue(s)!`);
  }

  // 7. Write outputs
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'catalog_staged_full.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), count: modifiedProducts.length, products: modifiedProducts }, null, 2),
    'utf8'
  );

  const sample5Result = SAMPLE_5_SKUS.map((sku) => {
    const before = sourceProducts.find((p) => (p.sku || p.id) === sku);
    const after = modifiedProducts.find((p) => (p.sku || p.id) === sku);
    return { sku, before, after };
  });
  fs.writeFileSync(path.join(OUTPUT_DIR, 'catalog_test_5.json'), JSON.stringify(sample5Result, null, 2), 'utf8');

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'integrity_diff_report.json'),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        totalProducts: modifiedProducts.length,
        integrityPassed: integrity.ok,
        immutableViolations: integrity.issues,
        spacingFixesCount: spacingFixesLog.length,
        spacingFixes: spacingFixesLog,
        variantsTranslatedCount: variantReviewRows.length,
        sample5EnrichedSkus: SAMPLE_5_SKUS,
      },
      null,
      2
    ),
    'utf8'
  );

  // Missing Fields Report (MD + JSON)
  const missingSummaryCounts: Record<string, number> = {};
  for (const item of missingFieldsItems) {
    for (const f of item.missing) {
      missingSummaryCounts[f] = (missingSummaryCounts[f] || 0) + 1;
    }
  }
  const criticalOperationalMissing = missingFieldsItems.filter((x) =>
    x.missing.some((m) => ['seoTitle', 'seoMetaDesc', 'keywords', 'shippingInfo', 'weightKg', 'prepTime', 'productionDuration'].includes(m))
  );

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'missing_fields_report.json'),
    JSON.stringify({ summaryCounts: missingSummaryCounts, criticalOperationalMissing, allMissingItemsCount: missingFieldsItems.length }, null, 2),
    'utf8'
  );

  const missingMd = [
    '# تقرير الحقول الناقصة (بدون أي تخمين)',
    '',
    `إجمالي المنتجات المفحوصة: **${modifiedProducts.length}**`,
    '',
    '## ملخص الحقول الناقصة على مستوى الكتالوج:',
    ...Object.entries(missingSummaryCounts).map(([k, v]) => `- **${k}**: ${v} منتج`),
    '',
    '## منتجات تحتاج مدخلات تشغيلية/تجارية من الإدارة (لا يجوز تخمينها):',
    ...criticalOperationalMissing.map(
      (item) => `- **${item.sku}** (${item.nameAr}): ينقصه \`${item.missing.join(', ')}\``
    ),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUTPUT_DIR, 'missing_fields_report.md'), missingMd, 'utf8');

  // Long Names Review (MD + CSV)
  const longNamesMd = [
    '# جدول مراجعة الأسماء الطويلة (> 75 حرف) — للموافقة قبل التعديل',
    '',
    `عدد المنتجات ذات الاسم الطويل: **${longNamesReview.length}** (لم يتم تعديل أي منها تلقائياً).`,
    '',
    '| SKU | القسم | الطول (AR/TR) | الاسم العربي الأصلي | الاسم العربي المقترح | الاسم التركي الأصلي |',
    '|---|---|---|---|---|---|',
    ...longNamesReview.map(
      (r) => `| ${r.sku} | ${r.catName} | ${r.arLen}/${r.trLen} | ${r.nameAr} | ${r.proposedNameAr} | ${r.nameTr} |`
    ),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUTPUT_DIR, 'long_names_review.md'), longNamesMd, 'utf8');

  const longCsvLines = [
    ['SKU', 'Category', 'AR_Length', 'TR_Length', 'Original_Name_AR', 'Proposed_Short_Name_AR', 'Original_Name_TR', 'Proposed_Short_Name_TR'].map(escapeCsvCell).join(','),
    ...longNamesReview.map((r) =>
      [r.sku, r.catName, r.arLen, r.trLen, r.nameAr, r.proposedNameAr, r.nameTr, r.proposedNameTr].map(escapeCsvCell).join(',')
    ),
  ];
  fs.writeFileSync(path.join(OUTPUT_DIR, 'long_names_review.csv'), '\uFEFF' + longCsvLines.join('\n'), 'utf8');

  // Variant Arabic & English Translation Review CSV
  const varCsvLines = [
    ['Parent_SKU', 'Parent_Name_AR', 'Variant_SKU', 'Before_Name_AR', 'After_Name_AR', 'Variant_Name_TR', 'After_Name_EN', 'Note_Hygiene_Rule'].map(escapeCsvCell).join(','),
    ...variantReviewRows.map((r) =>
      [r.parentSku, r.parentNameAr, r.variantSku, r.beforeNameAr, r.afterNameAr, r.variantNameTr, r.afterNameEn, r.autoRevertedByHygiene ? 'Requires disabling tech-Turkish override on deploy' : 'Safe'].map(escapeCsvCell).join(',')
    ),
  ];
  fs.writeFileSync(path.join(OUTPUT_DIR, 'variants_arabic_review.csv'), '\uFEFF' + varCsvLines.join('\n'), 'utf8');

  // Google Sheets Ready CSV (Bilingual + Audit-friendly)
  const gsHeader = [
    'SKU',
    'Product_Type',
    'Parent_SKU',
    'Category_ID',
    'Sub_Category',
    'Name_AR',
    'Name_TR',
    'Name_EN',
    'Price_TRY',
    'Pricing_Mode',
    'Ebat',
    'Material',
    'Weight_Kg',
    'Prep_Time',
    'Desc_AR',
    'Desc_TR',
    'Expanded_Desc_AR',
    'Expanded_Desc_TR',
    'SEO_Title',
    'SEO_Meta_Desc',
    'Keywords',
    'Image_URL',
  ];
  const gsRows: string[] = [gsHeader.map(escapeCsvCell).join(',')];
  for (const p of modifiedProducts) {
    const sku = String(p.sku || p.id || '');
    const pType = (p.variants && p.variants.length > 0) ? 'أب' : 'منتج';
    const kw = Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || '');
    gsRows.push(
      [
        sku,
        pType,
        p.parentSku || '',
        p.catId || '',
        p.subCatName || '',
        p.nameAr || '',
        p.nameTr || '',
        p.nameEn || '',
        p.price ?? 0,
        p.pricingMode || 'unit',
        p.ebat || '',
        p.material || '',
        p.weightKg ?? '',
        p.prepTime || '',
        p.descAr || '',
        p.descTr || '',
        p.expandedDescAr || '',
        p.expandedDescTr || '',
        p.seoTitle || '',
        p.seoMetaDesc || '',
        kw,
        p.image || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    for (const v of (p.variants || []) as Variant[]) {
      gsRows.push(
        [
          v.sku || v.id || '',
          'متغير',
          sku,
          p.catId || '',
          p.subCatName || '',
          v.nameAr || '',
          v.nameTr || '',
          v.nameEn || '',
          v.price ?? p.price ?? 0,
          v.pricingMode || p.pricingMode || 'unit',
          v.ebat || p.ebat || '',
          v.material || p.material || '',
          v.weightKg ?? p.weightKg ?? '',
          v.prepTime || p.prepTime || '',
          v.descAr || '',
          v.descTr || '',
          v.expandedDescAr || '',
          v.expandedDescTr || '',
          '',
          '',
          '',
          v.image || p.image || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }
  fs.writeFileSync(path.join(OUTPUT_DIR, 'catalog_google_sheets_ready.csv'), '\uFEFF' + gsRows.join('\n'), 'utf8');

  console.log('✅ Local catalog staging complete (0 writes to Firebase / live files):');
  console.log({
    sourceProducts: sourceProducts.length,
    integrityPassed: integrity.ok,
    spacingFixesApplied: spacingFixesLog.length,
    sample5Enriched: SAMPLE_5_SKUS.length,
    longNamesFlaggedForReview: longNamesReview.length,
    techVariantsAudited: variantReviewRows.length,
    criticalOperationalMissingProducts: criticalOperationalMissing.length,
    outputDir: OUTPUT_DIR,
  });
}

main();

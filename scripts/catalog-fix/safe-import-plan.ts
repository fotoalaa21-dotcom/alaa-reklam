import fs from 'node:fs';
import path from 'node:path';
import type { Product, Variant } from '../../types';

/**
 * Safe Firestore Import Plan Script (DRY-RUN BY DEFAULT)
 *
 * Why this script exists instead of blindly dumping snapshot JSON to Firestore:
 * 1. `server/data/catalog_snapshot.json` strips sensitive supplier cost keys (`SENSITIVE_CATALOG_KEYS`).
 * 2. In Firestore, `setDoc(ref, data, { merge: true })` merges top-level fields,
 *    BUT overwrites array fields like `variants` as a whole array!
 * 3. Therefore, when updating `variants`, we MUST read the live Firestore document first
 *    and patch ONLY safe text fields (`nameAr`, `nameTr`, `nameEn`, `descTr`) on matching variants
 *    so supplier/cost fields inside live variants are 100% preserved.
 * 4. After Firestore batch commit (25 docs per batch), push the updated public catalog
 *    to `POST /api/products/cache-snapshot` so RAM + disk snapshot + storefront update immediately.
 */

const ROOT = process.cwd();
const STAGED_FULL_PATH = path.join(ROOT, 'scripts', 'catalog-fix', 'output', 'catalog_staged_full.json');
const SOURCE_COPY_PATH = path.join(ROOT, 'scripts', 'catalog-fix', 'staging', 'catalog_source_copy.json');

interface PlannedFieldUpdate {
  id: string;
  sku: string;
  changedTopFields: string[];
  changedVariantSkus: string[];
}

function buildSafeDiffPlan(source: Product[], staged: Product[]): PlannedFieldUpdate[] {
  const sourceById = new Map<string, Product>();
  for (const p of source) {
    sourceById.set(String(p.id || p.sku), p);
  }

  const plan: PlannedFieldUpdate[] = [];
  const allowedTextFields: Array<keyof Product> = [
    'nameAr',
    'nameTr',
    'nameEn',
    'descAr',
    'descTr',
    'expandedDescAr',
    'expandedDescTr',
    'seoTitle',
    'seoMetaDesc',
  ];

  for (const next of staged) {
    const id = String(next.id || next.sku);
    const prev = sourceById.get(id);
    if (!prev) continue;

    const changedTopFields: string[] = [];
    for (const f of allowedTextFields) {
      if ((prev[f] || '') !== (next[f] || '')) {
        changedTopFields.push(String(f));
      }
    }

    const changedVariantSkus: string[] = [];
    const prevVars = prev.variants || [];
    const nextVars = next.variants || [];
    for (let i = 0; i < nextVars.length; i++) {
      const nv = nextVars[i] as Variant;
      const pv = prevVars.find((x) => (x.sku || x.id) === (nv.sku || nv.id));
      if (pv && ((pv.nameAr || '') !== (nv.nameAr || '') || (pv.nameTr || '') !== (nv.nameTr || '') || (pv.nameEn || '') !== (nv.nameEn || ''))) {
        changedVariantSkus.push(String(nv.sku || nv.id));
      }
    }

    if (changedTopFields.length > 0 || changedVariantSkus.length > 0) {
      plan.push({
        id,
        sku: String(next.sku || next.id),
        changedTopFields,
        changedVariantSkus,
      });
    }
  }

  return plan;
}

function main() {
  const args = process.argv.slice(2);
  const confirmLiveWrite = args.includes('--confirm-live-write');

  if (!fs.existsSync(STAGED_FULL_PATH) || !fs.existsSync(SOURCE_COPY_PATH)) {
    console.error('Run `npx tsx scripts/catalog-fix/fix-catalog-local.ts` first to generate staged output.');
    process.exit(1);
  }

  const sourceJson = JSON.parse(fs.readFileSync(SOURCE_COPY_PATH, 'utf8')) as { products: Product[] };
  const stagedJson = JSON.parse(fs.readFileSync(STAGED_FULL_PATH, 'utf8')) as { products: Product[] };

  const plan = buildSafeDiffPlan(sourceJson.products || [], stagedJson.products || []);
  const batchSize = 25;
  const totalBatches = Math.ceil(plan.length / batchSize);

  console.log('=== SAFE FIRESTORE IMPORT PLAN (DRY RUN) ===');
  console.log(`Products with pending changes: ${plan.length}`);
  console.log(`Batch size (matching firebaseService.saveProductsBatchToFirestore): ${batchSize}`);
  console.log(`Estimated batches: ${totalBatches}`);
  console.log('Sample planned updates:', plan.slice(0, 10));

  if (!confirmLiveWrite) {
    console.log('\n🛑 DRY-RUN MODE: No writes were executed to Firebase Firestore or server cache.');
    console.log('Live write remains locked until explicit user approval.');
    return;
  }

  console.error('Live write execution is intentionally disabled in this staging template until final approval.');
  process.exit(1);
}

main();

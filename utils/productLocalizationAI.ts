import { authFetch } from './authFetch';

export interface LocalizableProductPayload {
  key: string;
  nameAr?: string;
  nameTr?: string;
  subCatName?: string;
  descAr?: string;
  descTr?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  material?: string;
  specifications?: string;
  fileInstructions?: string;
  shippingInfo?: string;
  prepTime?: string;
  unitNote?: string;
  seoTitle?: string;
  seoMetaDesc?: string;
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;
const LATIN_WORD_REGEX = /[A-Za-zÇĞİÖŞÜçğıöşü]{3,}/;
const TURKISH_DIACRITIC_REGEX = /[çğıİöşüÇĞÖŞÜ]/;

const normalizeTextField = (val?: string | string[]): string => {
  if (!val) return '';
  return Array.isArray(val) ? val.filter(Boolean).join('\n') : String(val);
};

/**
 * Checks if a text expected to be in Arabic is missing Arabic script or contains Turkish text.
 */
export const isTextMissingArabicOrTurkish = (text?: string | string[]): boolean => {
  const s = normalizeTextField(text).trim();
  if (!s) return false;
  if (!ARABIC_CHAR_REGEX.test(s) && LATIN_WORD_REGEX.test(s)) return true;
  if (TURKISH_DIACRITIC_REGEX.test(s)) return true;
  return false;
};

/**
 * Checks if a text expected to be in Turkish contains Arabic script.
 */
export const isTextContainingArabic = (text?: string | string[]): boolean => {
  const s = normalizeTextField(text).trim();
  if (!s) return false;
  return ARABIC_CHAR_REGEX.test(s);
};

/**
 * Returns true if a product or Excel row has any Turkish leaking into Arabic fields,
 * Arabic leaking into Turkish fields, or missing paired translation.
 */
export const detectNeedsLocalization = (item: {
  nameAr?: string;
  nameTr?: string;
  subCatName?: string;
  descAr?: string;
  descTr?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  specifications?: string | string[];
  fileInstructions?: string | string[];
  shippingInfo?: string | string[];
  prepTime?: string;
  unitNote?: string;
}): boolean => {
  const nameAr = (item.nameAr || '').trim();
  const nameTr = (item.nameTr || '').trim();
  const descAr = (item.descAr || '').trim();
  const descTr = (item.descTr || '').trim();

  // Name checks
  if (!nameAr || !ARABIC_CHAR_REGEX.test(nameAr)) return true;
  if (!nameTr || isTextContainingArabic(nameTr)) return true;
  if (TURKISH_DIACRITIC_REGEX.test(nameAr)) return true;

  // Description checks
  if (descAr && isTextMissingArabicOrTurkish(descAr)) return true;
  if (descAr && (!descTr || isTextContainingArabic(descTr) || descTr === nameTr)) return true;
  if (descTr && !descAr) return true;

  // Expanded descriptions
  if (item.expandedDescAr && isTextMissingArabicOrTurkish(item.expandedDescAr)) return true;
  if (item.expandedDescAr && (!item.expandedDescTr || isTextContainingArabic(item.expandedDescTr))) return true;
  if (item.expandedDescTr && !item.expandedDescAr) return true;

  // Secondary Arabic-facing storefront fields (note: `material` is intentionally allowed in Turkish or Arabic)
  const arFields: Array<string | string[] | undefined> = [
    item.subCatName,
    item.specifications,
    item.fileInstructions,
    item.shippingInfo,
    item.prepTime,
    item.unitNote,
  ];
  if (arFields.some((val) => isTextMissingArabicOrTurkish(val))) return true;

  return false;
};

/**
 * Calls the server-side Gemini Translator & Proofreader endpoint in batches of up to 10 items.
 * Returns a Map keyed by item.key with proofread & translated fields.
 */
export async function localizeAndProofreadBatch(
  items: LocalizableProductPayload[],
  onProgress?: (done: number, total: number) => void
): Promise<Map<string, LocalizableProductPayload>> {
  const resultMap = new Map<string, LocalizableProductPayload>();
  if (!items || items.length === 0) return resultMap;

  const BATCH_SIZE = 10;
  let processed = 0;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const chunk = items.slice(i, i + BATCH_SIZE).map((it) => ({
      ...it,
      specifications: normalizeTextField(it.specifications),
      fileInstructions: normalizeTextField(it.fileInstructions),
      shippingInfo: normalizeTextField(it.shippingInfo),
    }));
    const res = await authFetch('/api/ai/localize-and-proofread-products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: chunk }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success || !Array.isArray(data?.items)) {
      throw new Error(data?.error || 'تعذر إتمام الترجمة والتدقيق الإملائي بالذكاء الاصطناعي.');
    }

    for (const out of data.items) {
      if (out && out.key !== undefined) {
        resultMap.set(String(out.key), out);
      }
    }

    processed = Math.min(items.length, i + chunk.length);
    if (onProgress) onProgress(processed, items.length);
  }

  return resultMap;
}

import { authFetch } from './authFetch';

export interface LocalizableProductPayload {
  key: string;
  nameAr?: string;
  nameTr?: string;
  nameEn?: string;
  subCatName?: string;
  descAr?: string;
  descTr?: string;
  descEn?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  expandedDescEn?: string;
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
  nameEn?: string;
  subCatName?: string;
  descAr?: string;
  descTr?: string;
  descEn?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  expandedDescEn?: string;
  specifications?: string | string[];
  fileInstructions?: string | string[];
  shippingInfo?: string | string[];
  prepTime?: string;
  unitNote?: string;
}): boolean => {
  const nameAr = (item.nameAr || '').trim();
  const nameTr = (item.nameTr || '').trim();
  const nameEn = (item.nameEn || '').trim();
  const descAr = (item.descAr || '').trim();
  const descTr = (item.descTr || '').trim();
  const descEn = (item.descEn || '').trim();

  // Name checks (AR / TR / EN)
  if (!nameAr || !ARABIC_CHAR_REGEX.test(nameAr)) return true;
  if (!nameTr || isTextContainingArabic(nameTr)) return true;
  if (!nameEn || isTextContainingArabic(nameEn)) return true;
  if (TURKISH_DIACRITIC_REGEX.test(nameAr)) return true;

  // Description checks (AR / TR / EN)
  if (descAr && isTextMissingArabicOrTurkish(descAr)) return true;
  if (descAr && (!descTr || isTextContainingArabic(descTr) || descTr === nameTr)) return true;
  if (descAr && (!descEn || isTextContainingArabic(descEn))) return true;
  if (descTr && !descAr) return true;

  // Expanded descriptions (AR / TR / EN)
  if (item.expandedDescAr && isTextMissingArabicOrTurkish(item.expandedDescAr)) return true;
  if (item.expandedDescAr && (!item.expandedDescTr || isTextContainingArabic(item.expandedDescTr))) return true;
  if (item.expandedDescAr && (!item.expandedDescEn || isTextContainingArabic(item.expandedDescEn))) return true;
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

const estimatePayloadChars = (it: LocalizableProductPayload): number => {
  return (
    (it.nameAr?.length || 0) +
    (it.nameTr?.length || 0) +
    (it.nameEn?.length || 0) +
    (it.subCatName?.length || 0) +
    (it.descAr?.length || 0) +
    (it.descTr?.length || 0) +
    (it.descEn?.length || 0) +
    (it.expandedDescAr?.length || 0) +
    (it.expandedDescTr?.length || 0) +
    (it.expandedDescEn?.length || 0) +
    (it.material?.length || 0) +
    (it.specifications?.length || 0) +
    (it.fileInstructions?.length || 0) +
    (it.shippingInfo?.length || 0) +
    (it.prepTime?.length || 0) +
    (it.unitNote?.length || 0) +
    (it.seoTitle?.length || 0) +
    (it.seoMetaDesc?.length || 0)
  );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calls the server-side Gemini Translator & Proofreader endpoint in compact adaptive batches
 * with automatic split-and-retry on timeouts/transient failures so large catalogs (200+ rows)
 * complete smoothly and quickly.
 */
export async function localizeAndProofreadBatch(
  items: LocalizableProductPayload[],
  onProgress?: (done: number, total: number) => void
): Promise<Map<string, LocalizableProductPayload>> {
  const resultMap = new Map<string, LocalizableProductPayload>();
  if (!items || items.length === 0) return resultMap;

  const normalizedItems: LocalizableProductPayload[] = items.map((it) => ({
    ...it,
    specifications: normalizeTextField(it.specifications),
    fileInstructions: normalizeTextField(it.fileInstructions),
    shippingInfo: normalizeTextField(it.shippingInfo),
  }));

  // Build adaptive chunks: max 4 items OR ~5,500 total text chars per request
  const MAX_BATCH_ITEMS = 4;
  const MAX_BATCH_CHARS = 5500;
  const chunks: LocalizableProductPayload[][] = [];
  let currentChunk: LocalizableProductPayload[] = [];
  let currentChars = 0;

  for (const item of normalizedItems) {
    const itemChars = estimatePayloadChars(item);
    if (
      currentChunk.length > 0 &&
      (currentChunk.length >= MAX_BATCH_ITEMS || currentChars + itemChars > MAX_BATCH_CHARS)
    ) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentChars = 0;
    }
    currentChunk.push(item);
    currentChars += itemChars;
  }
  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  let processed = 0;
  const reportDelta = (count: number) => {
    processed = Math.min(normalizedItems.length, processed + count);
    if (onProgress) onProgress(processed, normalizedItems.length);
  };

  const requestChunk = async (
    chunk: LocalizableProductPayload[],
    attempt = 0
  ): Promise<LocalizableProductPayload[]> => {
    let res: Response;
    try {
      res = await authFetch('/api/ai/localize-and-proofread-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: chunk }),
      });
    } catch (networkErr: any) {
      if (chunk.length > 1) {
        const mid = Math.ceil(chunk.length / 2);
        const left = await requestChunk(chunk.slice(0, mid), 0);
        const right = await requestChunk(chunk.slice(mid), 0);
        return [...left, ...right];
      }
      if (attempt < 1) {
        await sleep(1500);
        return requestChunk(chunk, attempt + 1);
      }
      throw new Error(networkErr?.message || 'تعذر الاتصال بالخادم أثناء الترجمة بالذكاء الاصطناعي.');
    }

    const data = await res.json().catch(() => ({}));

    if (res.ok && data?.success && Array.isArray(data?.items)) {
      return data.items;
    }

    // Handle rate limit with brief backoff
    if (res.status === 429 && attempt < 2) {
      await sleep(2500 * (attempt + 1));
      return requestChunk(chunk, attempt + 1);
    }

    // Handle timeouts / transient server errors by splitting batch in half and retrying
    const isRetryable =
      res.status === 504 ||
      res.status === 408 ||
      res.status === 502 ||
      res.status === 503 ||
      res.status === 500 ||
      data?.code === 'AI_TIMEOUT';

    if (isRetryable) {
      if (chunk.length > 1) {
        const mid = Math.ceil(chunk.length / 2);
        const left = await requestChunk(chunk.slice(0, mid), 0);
        const right = await requestChunk(chunk.slice(mid), 0);
        return [...left, ...right];
      }
      if (attempt < 1) {
        await sleep(1500);
        return requestChunk(chunk, attempt + 1);
      }
    }

    throw new Error(data?.error || 'تعذر إتمام الترجمة والتدقيق الإملائي بالذكاء الاصطناعي.');
  };

  // Process up to 2 small chunks in parallel for fast bulk localization (200+ rows)
  const CONCURRENCY = 2;
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < chunks.length) {
      const idx = nextIndex++;
      const chunk = chunks[idx];
      const outItems = await requestChunk(chunk);
      for (const out of outItems) {
        if (out && out.key !== undefined) {
          resultMap.set(String(out.key), out);
        }
      }
      reportDelta(chunk.length);
    }
  };

  const workerCount = Math.min(CONCURRENCY, chunks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return resultMap;
}

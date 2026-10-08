import { authFetch } from './authFetch';

export interface ProductDataInputs {
  productName: string;
  productDescription?: string;
  category?: string;
  weight?: string;
  color?: string;
  type?: string;
  material?: string;
  attributes?: Record<string, string>;
}

/**
  * Assembles product data and attributes into a complete descriptive Prompt
  * Example: "كرت ختم فويل ذهبي بوزن 700 غرام، خلفية بيضاء، عرض واقعي على طاولة مكتبية"
  */
export function assembleProductPrompt(inputs: ProductDataInputs): string {
  const parts: string[] = [];

  const name = inputs.productName || 'منتج مطبوعات مخصص';
  parts.push(`صورة فوتوغرافية إعلانية احترافية للمنتج: ${name}`);

  if (inputs.category) {
    parts.push(`الفئة: ${inputs.category}`);
  }
  if (inputs.type) {
    parts.push(`النوع/التصنيف: ${inputs.type}`);
  }
  if (inputs.material) {
    parts.push(`المادة والخامة: ${inputs.material}`);
  }
  if (inputs.weight) {
    parts.push(`الوزن والسمك: ${inputs.weight}`);
  }
  if (inputs.color) {
    parts.push(`اللون: ${inputs.color}`);
  }

  if (inputs.attributes && Object.keys(inputs.attributes).length > 0) {
    const attrStr = Object.entries(inputs.attributes)
      .map(([k, v]) => `${k}: ${v}`)
      .join('، ');
    parts.push(`المواصفات والخصائص: ${attrStr}`);
  }

  // If description is short or missing, add realistic visual defaults
  if (inputs.productDescription && inputs.productDescription.trim().length > 5) {
    parts.push(`الوصف والتفاصيل: ${inputs.productDescription.trim()}`);
  } else {
    parts.push('المظهر البصري: لمسات ذهبية فاخرة بصمة فويل، حواف حادة، خامة ورقية أو أكرليك عالية الجودة');
  }

  // Context & background visual defaults
  parts.push('السياق والخلفية: عرض واقعي على طاولة مكتبية أنيقة أو خلفية استوديو بيضاء ناصعة مع إضاءة احترافية خفيفة وظلال واقعية');

  return parts.join('، ');
}

/**
 * Calls AI Image Generation API with full product details and returns the image URL/Base64
 */
export async function generateProductAIImage(inputs: ProductDataInputs): Promise<string> {
  const assembledPrompt = assembleProductPrompt(inputs);
  console.log('🎨 [AI Image Prompt Assembled]:', assembledPrompt);

  const res = await authFetch('/api/generate-product-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      productName: inputs.productName,
      productDescription: inputs.productDescription || '',
      category: inputs.category || '',
      weight: inputs.weight || '',
      color: inputs.color || '',
      type: inputs.type || '',
      material: inputs.material || '',
      attributes: inputs.attributes || {},
      fullPrompt: assembledPrompt
    })
  });

  const data = await res.json();
  if (!res.ok || !data.imageBase64) {
    throw new Error(data.error || 'تعذر توليد الصورة بالذكاء الاصطناعي');
  }

  return data.imageBase64;
}

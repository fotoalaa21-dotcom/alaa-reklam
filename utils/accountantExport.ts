import { Lang, Order, Product } from '../types';

export type KdvCalculationMode = 'inclusive' | 'exclusive';

export interface AccountantExportOptions {
  monthKey: string; // YYYY-MM (Europe/Istanbul)
  kdvRatePercent: number; // e.g. 20
  kdvMode: KdvCalculationMode; // 'inclusive' (KDV Dahil) | 'exclusive' (KDV Hariç)
  paidOnly: boolean;
}

export interface AccountantOrderRow {
  orderId: string;
  invoiceId: string;
  dateFormatted: string; // YYYY-MM-DD HH:mm (Istanbul)
  customerName: string;
  customerPhone: string;
  paymentStatus: string;
  orderStatus: string;
  paymentMethod: string;
  itemsSummary: string;
  itemsCount: number;
  suppliers: string;
  subtotalBeforeKdv: number;
  kdvAmount: number;
  deliveryFee: number;
  discountAmount: number;
  grandTotal: number;
  supplierCost: number;
  estimatedProfit: number;
}

export interface AccountantSupplierSummary {
  supplierName: string;
  ordersCount: number;
  unitsCount: number;
  totalCostTRY: number;
}

export interface AccountantMonthlyReport {
  monthKey: string;
  kdvRatePercent: number;
  kdvMode: KdvCalculationMode;
  paidOnly: boolean;
  generatedAt: string;
  rows: AccountantOrderRow[];
  suppliers: AccountantSupplierSummary[];
  totals: {
    ordersCount: number;
    itemsCount: number;
    subtotalBeforeKdv: number;
    kdvAmount: number;
    deliveryFee: number;
    discountAmount: number;
    grandTotal: number;
    supplierCost: number;
    estimatedProfit: number;
  };
}

const ISTANBUL_TZ = 'Europe/Istanbul';

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function parseOrderDate(order: Order): Date | null {
  const raw = order.createdAt || order.date;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getIstanbulMonthKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ISTANBUL_TZ,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // Fallback below
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatIstanbulDateTime(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: ISTANBUL_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function getAvailableAccountantMonths(orders: Order[]): string[] {
  const set = new Set<string>();
  set.add(getIstanbulMonthKey(new Date()));
  for (const o of orders) {
    const d = parseOrderDate(o);
    if (d) set.add(getIstanbulMonthKey(d));
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getOrderGrandTotalTRY(o: Order): number {
  const raw = Number(o.totalAmount ?? o.total ?? o.totalPrice ?? 0);
  return Number.isFinite(raw) ? round2(raw) : 0;
}

function buildProductLookup(products: Product[]): Map<string, Product> {
  const map = new Map<string, Product>();
  for (const p of products) {
    if (p.id) map.set(p.id, p);
    if (p.sku) map.set(p.sku, p);
  }
  return map;
}

export function buildAccountantMonthlyReport(
  orders: Order[],
  products: Product[],
  options: AccountantExportOptions
): AccountantMonthlyReport {
  const rate = Math.max(0, Math.min(100, Number(options.kdvRatePercent) || 0));
  const productMap = buildProductLookup(products);

  const supplierMap = new Map<
    string,
    { orderIds: Set<string>; unitsCount: number; totalCostTRY: number }
  >();

  const rows: AccountantOrderRow[] = [];

  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    if (options.paidOnly && o.paymentStatus !== 'paid') continue;

    const d = parseOrderDate(o);
    if (!d) continue;
    if (getIstanbulMonthKey(d) !== options.monthKey) continue;

    const grandTotal = getOrderGrandTotalTRY(o);
    const deliveryFee = round2(Number(o.deliveryFee || 0));
    const discountAmount = round2(Number(o.discountAmount || 0) + Number(o.pointsDiscount || 0));

    let subtotalBeforeKdv = grandTotal;
    let kdvAmount = 0;

    if (rate > 0) {
      if (options.kdvMode === 'inclusive') {
        subtotalBeforeKdv = round2(grandTotal / (1 + rate / 100));
        kdvAmount = round2(grandTotal - subtotalBeforeKdv);
      } else {
        subtotalBeforeKdv = grandTotal;
        kdvAmount = round2(grandTotal * (rate / 100));
      }
    }

    const items = Array.isArray(o.items) ? o.items : [];
    let itemsCount = 0;
    let orderSupplierCost = 0;
    const orderSuppliers = new Set<string>();
    const itemTitles: string[] = [];

    for (const rawItem of items) {
      const it = rawItem as typeof rawItem & {
        supplierCost?: number;
        costPrice?: number;
        costPriceTRY?: number;
        supplier?: string;
      };
      const qty = Math.max(1, Number(it.quantity || 1));
      itemsCount += qty;

      const label = it.productName || it.nameAr || it.nameTr || it.title || it.productId || '-';
      itemTitles.push(`${label} x${qty}`);

      const matchingProd = productMap.get(it.productId);
      const directCost = Number(it.supplierCost || it.costPrice || it.costPriceTRY || 0);
      const prodCost = Number(
        matchingProd?.costPriceTRY ||
          matchingProd?.supplier1CostTRY ||
          (matchingProd as (Product & { costPrice?: number }) | undefined)?.costPrice ||
          0
      );
      const unitCost = directCost > 0 ? directCost : prodCost > 0 ? prodCost : 0;
      const lineCost = round2(unitCost * qty);
      orderSupplierCost = round2(orderSupplierCost + lineCost);

      const supName = (
        it.supplier ||
        matchingProd?.supplier ||
        matchingProd?.supplier1Name ||
        ''
      ).trim();

      if (supName) {
        orderSuppliers.add(supName);
      }

      if (supName || lineCost > 0) {
        const key = supName || 'غير محدد / Belirtilmemiş';
        const prev = supplierMap.get(key) || {
          orderIds: new Set<string>(),
          unitsCount: 0,
          totalCostTRY: 0,
        };
        prev.orderIds.add(o.id);
        prev.unitsCount += qty;
        prev.totalCostTRY = round2(prev.totalCostTRY + lineCost);
        supplierMap.set(key, prev);
      }
    }

    const estimatedProfit = round2(subtotalBeforeKdv - orderSupplierCost);

    rows.push({
      orderId: o.id || '-',
      invoiceId: o.invoiceId || '-',
      dateFormatted: formatIstanbulDateTime(d),
      customerName: o.customerName || '-',
      customerPhone: o.customerPhone || '-',
      paymentStatus: o.paymentStatus || 'pending',
      orderStatus: o.status || '-',
      paymentMethod: o.paymentMethod || '-',
      itemsSummary: itemTitles.join(' | ') || '-',
      itemsCount,
      suppliers: Array.from(orderSuppliers).join(', ') || '-',
      subtotalBeforeKdv,
      kdvAmount,
      deliveryFee,
      discountAmount,
      grandTotal: options.kdvMode === 'exclusive' ? round2(grandTotal + kdvAmount) : grandTotal,
      supplierCost: orderSupplierCost,
      estimatedProfit,
    });
  }

  // Sort chronologically ascending (accountant ledger order)
  rows.sort((a, b) => a.dateFormatted.localeCompare(b.dateFormatted));

  const totals = rows.reduce(
    (acc, r) => {
      acc.ordersCount += 1;
      acc.itemsCount += r.itemsCount;
      acc.subtotalBeforeKdv = round2(acc.subtotalBeforeKdv + r.subtotalBeforeKdv);
      acc.kdvAmount = round2(acc.kdvAmount + r.kdvAmount);
      acc.deliveryFee = round2(acc.deliveryFee + r.deliveryFee);
      acc.discountAmount = round2(acc.discountAmount + r.discountAmount);
      acc.grandTotal = round2(acc.grandTotal + r.grandTotal);
      acc.supplierCost = round2(acc.supplierCost + r.supplierCost);
      acc.estimatedProfit = round2(acc.estimatedProfit + r.estimatedProfit);
      return acc;
    },
    {
      ordersCount: 0,
      itemsCount: 0,
      subtotalBeforeKdv: 0,
      kdvAmount: 0,
      deliveryFee: 0,
      discountAmount: 0,
      grandTotal: 0,
      supplierCost: 0,
      estimatedProfit: 0,
    }
  );

  const suppliers: AccountantSupplierSummary[] = Array.from(supplierMap.entries())
    .map(([supplierName, data]) => ({
      supplierName,
      ordersCount: data.orderIds.size,
      unitsCount: data.unitsCount,
      totalCostTRY: data.totalCostTRY,
    }))
    .sort((a, b) => b.totalCostTRY - a.totalCostTRY);

  return {
    monthKey: options.monthKey,
    kdvRatePercent: rate,
    kdvMode: options.kdvMode,
    paidOnly: options.paidOnly,
    generatedAt: formatIstanbulDateTime(new Date()),
    rows,
    suppliers,
    totals,
  };
}

/**
 * Prevents spreadsheet formula injection (CSV/XLSX) when untrusted customer/product strings
 * start with =, +, -, @, tab, or carriage return.
 */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string | number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvField(value: string | number | null | undefined): string {
  const safe = sanitizeSpreadsheetCell(value);
  const str = String(safe);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getColumnLabels(lang: Lang, kdvRate: number) {
  const isAr = lang === 'ar';
  return {
    orderId: isAr ? 'رقم الطلب' : 'Sipariş No',
    invoiceId: isAr ? 'رقم الفاتورة' : 'Fatura No',
    date: isAr ? 'التاريخ والوقت' : 'Tarih / Saat',
    customerName: isAr ? 'اسم العميل' : 'Müşteri Adı',
    customerPhone: isAr ? 'الهاتف' : 'Telefon',
    paymentStatus: isAr ? 'حالة الدفع' : 'Ödeme Durumu',
    paymentMethod: isAr ? 'طريقة الدفع' : 'Ödeme Yöntemi',
    itemsCount: isAr ? 'عدد القطع' : 'Adet',
    itemsSummary: isAr ? 'تفاصيل المنتجات' : 'Ürün Detayları',
    suppliers: isAr ? 'الموردون' : 'Tedarikçiler',
    subtotalBeforeKdv: isAr ? 'الصافي قبل الضريبة (TL)' : 'KDV Hariç Matrah (TL)',
    kdvAmount: isAr ? `الضريبة KDV ${kdvRate}% (TL)` : `KDV %${kdvRate} (TL)`,
    deliveryFee: isAr ? 'الشحن (TL)' : 'Kargo (TL)',
    discountAmount: isAr ? 'الخصم (TL)' : 'İndirim (TL)',
    grandTotal: isAr ? 'الإجمالي النهائي (TL)' : 'Genel Toplam (TL)',
    supplierCost: isAr ? 'تكلفة الموردين/المواد (TL)' : 'Tedarikçi/Malzeme Maliyeti (TL)',
    estimatedProfit: isAr ? 'الربح الصافي التقديري (TL)' : 'Tahmini Net Kâr (TL)',
    totalsLabel: isAr ? 'الإجمالي الشهري' : 'AYLIK TOPLAM',
    supplierName: isAr ? 'اسم المورد' : 'Tedarikçi Adı',
    ordersCount: isAr ? 'عدد الطلبات' : 'Sipariş Sayısı',
    unitsCount: isAr ? 'إجمالي القطع' : 'Toplam Adet',
    totalCost: isAr ? 'إجمالي التكلفة (TL)' : 'Toplam Maliyet (TL)',
  };
}

export function buildAccountantCsv(report: AccountantMonthlyReport, lang: Lang): string {
  const L = getColumnLabels(lang, report.kdvRatePercent);
  const headers = [
    L.orderId,
    L.invoiceId,
    L.date,
    L.customerName,
    L.customerPhone,
    L.paymentStatus,
    L.paymentMethod,
    L.itemsCount,
    L.itemsSummary,
    L.suppliers,
    L.subtotalBeforeKdv,
    L.kdvAmount,
    L.deliveryFee,
    L.discountAmount,
    L.grandTotal,
    L.supplierCost,
    L.estimatedProfit,
  ];

  const lines: string[] = [headers.map(escapeCsvField).join(',')];

  for (const r of report.rows) {
    lines.push(
      [
        r.orderId,
        r.invoiceId,
        r.dateFormatted,
        r.customerName,
        r.customerPhone,
        r.paymentStatus,
        r.paymentMethod,
        r.itemsCount,
        r.itemsSummary,
        r.suppliers,
        r.subtotalBeforeKdv.toFixed(2),
        r.kdvAmount.toFixed(2),
        r.deliveryFee.toFixed(2),
        r.discountAmount.toFixed(2),
        r.grandTotal.toFixed(2),
        r.supplierCost.toFixed(2),
        r.estimatedProfit.toFixed(2),
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }

  // Summary row
  lines.push(
    [
      L.totalsLabel,
      `${report.monthKey}`,
      `${report.totals.ordersCount}`,
      '',
      '',
      '',
      '',
      report.totals.itemsCount,
      '',
      '',
      report.totals.subtotalBeforeKdv.toFixed(2),
      report.totals.kdvAmount.toFixed(2),
      report.totals.deliveryFee.toFixed(2),
      report.totals.discountAmount.toFixed(2),
      report.totals.grandTotal.toFixed(2),
      report.totals.supplierCost.toFixed(2),
      report.totals.estimatedProfit.toFixed(2),
    ]
      .map(escapeCsvField)
      .join(',')
  );

  // Suppliers breakdown section
  if (report.suppliers.length > 0) {
    lines.push('');
    lines.push([L.supplierName, L.ordersCount, L.unitsCount, L.totalCost].map(escapeCsvField).join(','));
    for (const s of report.suppliers) {
      lines.push(
        [s.supplierName, s.ordersCount, s.unitsCount, s.totalCostTRY.toFixed(2)]
          .map(escapeCsvField)
          .join(',')
      );
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadAccountantCsv(report: AccountantMonthlyReport, lang: Lang): void {
  const csv = buildAccountantCsv(report, lang);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `alaa-reklam-muhasebe-${report.monthKey}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadAccountantXlsx(
  report: AccountantMonthlyReport,
  lang: Lang
): Promise<void> {
  const XLSX = await import('xlsx');
  const isAr = lang === 'ar';
  const L = getColumnLabels(lang, report.kdvRatePercent);

  // Sheet 1: Orders & KDV
  const ordersSheetData: Array<Array<string | number>> = [
    [
      L.orderId,
      L.invoiceId,
      L.date,
      L.customerName,
      L.customerPhone,
      L.paymentStatus,
      L.paymentMethod,
      L.itemsCount,
      L.itemsSummary,
      L.suppliers,
      L.subtotalBeforeKdv,
      L.kdvAmount,
      L.deliveryFee,
      L.discountAmount,
      L.grandTotal,
      L.supplierCost,
      L.estimatedProfit,
    ],
    ...report.rows.map((r) => [
      sanitizeSpreadsheetCell(r.orderId),
      sanitizeSpreadsheetCell(r.invoiceId),
      sanitizeSpreadsheetCell(r.dateFormatted),
      sanitizeSpreadsheetCell(r.customerName),
      sanitizeSpreadsheetCell(r.customerPhone),
      sanitizeSpreadsheetCell(r.paymentStatus),
      sanitizeSpreadsheetCell(r.paymentMethod),
      r.itemsCount,
      sanitizeSpreadsheetCell(r.itemsSummary),
      sanitizeSpreadsheetCell(r.suppliers),
      r.subtotalBeforeKdv,
      r.kdvAmount,
      r.deliveryFee,
      r.discountAmount,
      r.grandTotal,
      r.supplierCost,
      r.estimatedProfit,
    ]),
    [
      L.totalsLabel,
      report.monthKey,
      `${report.totals.ordersCount}`,
      '',
      '',
      '',
      '',
      report.totals.itemsCount,
      '',
      '',
      report.totals.subtotalBeforeKdv,
      report.totals.kdvAmount,
      report.totals.deliveryFee,
      report.totals.discountAmount,
      report.totals.grandTotal,
      report.totals.supplierCost,
      report.totals.estimatedProfit,
    ],
  ];

  const wsOrders = XLSX.utils.aoa_to_sheet(ordersSheetData);
  wsOrders['!cols'] = [
    { wch: 16 },
    { wch: 14 },
    { wch: 18 },
    { wch: 22 },
    { wch: 16 },
    { wch: 13 },
    { wch: 15 },
    { wch: 10 },
    { wch: 36 },
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 13 },
    { wch: 13 },
    { wch: 18 },
    { wch: 20 },
    { wch: 20 },
  ];

  // Sheet 2: Summary & Suppliers
  const summarySheetData: Array<Array<string | number>> = [
    [isAr ? 'كشف المحاسبة الشهري — علاء ريكلام' : 'Aylık Muhasebe Raporu — Alaa Reklam', report.monthKey],
    [isAr ? 'تاريخ التوليد' : 'Oluşturma Tarihi', report.generatedAt],
    [
      isAr ? 'نطاق الطلبات' : 'Sipariş Kapsamı',
      report.paidOnly
        ? isAr
          ? 'الطلبات المدفوعة فقط'
          : 'Sadece Ödenmiş Siparişler'
        : isAr
          ? 'كل الطلبات (عدا الملغاة)'
          : 'Tüm Siparişler (İptaller Hariç)',
    ],
    [
      isAr ? 'طريقة حساب الضريبة (KDV)' : 'KDV Hesaplama Yöntemi',
      report.kdvMode === 'inclusive'
        ? isAr
          ? `شامل الضريبة (${report.kdvRatePercent}%)`
          : `KDV Dahil (%${report.kdvRatePercent})`
        : isAr
          ? `غير شامل الضريبة (${report.kdvRatePercent}%)`
          : `KDV Hariç (%${report.kdvRatePercent})`,
    ],
    [],
    [isAr ? 'البند المالي' : 'Finansal Kalem', isAr ? 'القيمة (TL)' : 'Tutar (TL)'],
    [isAr ? 'عدد الطلبات' : 'Toplam Sipariş Sayısı', report.totals.ordersCount],
    [isAr ? 'إجمالي القطع' : 'Toplam Ürün Adedi', report.totals.itemsCount],
    [L.subtotalBeforeKdv, report.totals.subtotalBeforeKdv],
    [L.kdvAmount, report.totals.kdvAmount],
    [L.deliveryFee, report.totals.deliveryFee],
    [L.discountAmount, report.totals.discountAmount],
    [L.grandTotal, report.totals.grandTotal],
    [L.supplierCost, report.totals.supplierCost],
    [L.estimatedProfit, report.totals.estimatedProfit],
    [],
    [isAr ? 'تفصيل تكاليف الموردين' : 'Tedarikçi Maliyet Dağılımı', '', '', ''],
    [L.supplierName, L.ordersCount, L.unitsCount, L.totalCost],
    ...report.suppliers.map((s) => [
      sanitizeSpreadsheetCell(s.supplierName),
      s.ordersCount,
      s.unitsCount,
      s.totalCostTRY,
    ]),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetData);
  wsSummary['!cols'] = [{ wch: 34 }, { wch: 18 }, { wch: 16 }, { wch: 20 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsOrders, isAr ? 'الطلبات والضريبة' : 'Siparisler_KDV');
  XLSX.utils.book_append_sheet(wb, wsSummary, isAr ? 'الملخص والموردين' : 'Ozet_Tedarikci');

  XLSX.writeFile(wb, `alaa-reklam-muhasebe-${report.monthKey}.xlsx`);
}

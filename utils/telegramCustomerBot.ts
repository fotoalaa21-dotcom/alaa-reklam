import { CONTACT_INFO, CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import { Category, Product, UmbrellaGroup } from '../types';
import {
  answerTelegramCallbackQuery,
  dispatchTelegramMessage,
  escapeTelegramHtml,
  formatOrderCardForTelegramCustomer,
  isValidTelegramChatId,
} from './telegramAlert';

export type BotLang = 'ar' | 'tr' | 'en';

export type SessionMode =
  | 'idle'
  | 'awaiting_search'
  | 'awaiting_quote'
  | 'awaiting_track'
  | 'awaiting_track_verify_last4'
  | 'awaiting_track_verify_phone'
  | 'awaiting_phone';

export interface CustomerSessionState {
  lang: BotLang;
  langManuallySet?: boolean;
  mode: SessionMode;
  selectedUmbrellaId?: number;
  pendingTrackPhone?: string;
  pendingTrackOrderId?: string;
  verifiedTelegramPhone?: string;
  updatedAt: number;
}

export interface TelegramQuoteRequest {
  id: string;
  chatId: string;
  customerName: string;
  username: string;
  umbrellaName?: string;
  details: string;
  lang: BotLang;
  createdAt: string;
}

const customerSessions = new Map<string, CustomerSessionState>();
const recentQuotes: TelegramQuoteRequest[] = [];

interface LiveCatalogCache {
  products: Product[];
  categories: Category[];
  fetchedAt: number;
  source: 'firestore+static' | 'static';
}

let catalogCache: LiveCatalogCache | null = null;
const CATALOG_TTL_MS = 30 * 60 * 1000; // 30 minutes cache (reuses shared server catalog cache)

export function detectTelegramDeviceLang(deviceLanguageCode?: string, textSample?: string): BotLang {
  const sample = String(textSample || '').trim();
  // If user typed a non-command text message with clear Arabic or Turkish characters, honor the text language
  if (sample && !sample.startsWith('/') && !sample.startsWith('CMD_') && !sample.startsWith('CAT_') && !sample.startsWith('LANG_')) {
    if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
    if (/[ğüşıöçĞÜŞİÖÇ]|\b(merhaba|fiyat|tabela|baskı|kartvizit|sipariş)\b/i.test(sample)) return 'tr';
  }

  const lc = String(deviceLanguageCode || '').trim().toLowerCase();
  if (lc.startsWith('tr')) return 'tr';
  if (lc.startsWith('ar')) return 'ar';
  if (lc.length >= 2) return 'en';
  return 'ar';
}

export function getCustomerSession(chatId: string, deviceLanguageCode?: string): CustomerSessionState {
  const existing = customerSessions.get(chatId);
  if (existing) {
    existing.updatedAt = Date.now();
    if (!existing.langManuallySet && deviceLanguageCode) {
      existing.lang = detectTelegramDeviceLang(deviceLanguageCode);
    }
    return existing;
  }
  const detectedLang = detectTelegramDeviceLang(deviceLanguageCode);
  const fresh: CustomerSessionState = {
    lang: detectedLang,
    langManuallySet: false,
    mode: 'idle',
    updatedAt: Date.now(),
  };
  customerSessions.set(chatId, fresh);
  return fresh;
}

export function autoSyncCustomerDeviceLang(
  chatId: string,
  deviceLanguageCode?: string,
  textSample?: string
): BotLang {
  const session = getCustomerSession(chatId, deviceLanguageCode);
  if (!session.langManuallySet) {
    session.lang = detectTelegramDeviceLang(deviceLanguageCode, textSample);
  }
  return session.lang;
}

export function setCustomerLang(chatId: string, lang: BotLang): CustomerSessionState {
  const session = getCustomerSession(chatId);
  session.lang = lang;
  session.langManuallySet = true;
  session.mode = 'idle';
  return session;
}

export interface TelegramStaffMember {
  id: string;
  name: string;
  email: string;
  phone?: string;
  telegramChatId: string;
  role: string;
  department?: string;
  isActive: boolean;
}

export interface TelegramRegisteredUser {
  chatId: string;
  name: string;
  username: string;
  phone: string;
  lang: BotLang;
  role: string; // 'super_admin' | 'sales' | 'designer' | 'production' | 'support' | 'finance' | 'customer'
  isStaffActive: boolean;
  firstSeenAt: string;
  lastActiveAt: string;
}

let syncedStaffDirectory: TelegramStaffMember[] = [];
const registeredTelegramUsers = new Map<string, TelegramRegisteredUser>();

export function setTelegramRegisteredUsers(list: TelegramRegisteredUser[]): void {
  if (!Array.isArray(list)) return;
  for (const item of list) {
    if (item && typeof item.chatId === 'string' && item.chatId.trim()) {
      registeredTelegramUsers.set(item.chatId.trim(), item);
    }
  }
}

export function getTelegramRegisteredUsers(): TelegramRegisteredUser[] {
  return Array.from(registeredTelegramUsers.values()).sort((a, b) =>
    String(b.lastActiveAt || '').localeCompare(String(a.lastActiveAt || ''))
  );
}

export function upsertTelegramRegisteredUser(params: {
  chatId: string;
  name?: string;
  username?: string;
  phone?: string;
  lang?: BotLang;
  primaryAdminChatId?: string;
}): TelegramRegisteredUser {
  const cleanId = String(params.chatId || '').trim();
  const now = new Date().toISOString();
  const existing = registeredTelegramUsers.get(cleanId);
  const isPrimaryAdmin =
    Boolean(params.primaryAdminChatId) && cleanId === String(params.primaryAdminChatId).trim();

  const record: TelegramRegisteredUser = {
    chatId: cleanId,
    name: (params.name || existing?.name || 'عميل تيليجرام').slice(0, 80),
    username: (params.username || existing?.username || '').replace(/^@/, '').slice(0, 80),
    phone: (params.phone || existing?.phone || '').slice(0, 40),
    lang: params.lang || existing?.lang || 'ar',
    role: isPrimaryAdmin ? 'super_admin' : existing?.role || 'customer',
    isStaffActive: isPrimaryAdmin ? true : existing?.isStaffActive ?? false,
    firstSeenAt: existing?.firstSeenAt || now,
    lastActiveAt: now,
  };

  registeredTelegramUsers.set(cleanId, record);
  return record;
}

export function updateTelegramUserRoleFromStore(params: {
  chatId: string;
  role: string;
  isStaffActive: boolean;
  name?: string;
  phone?: string;
}): TelegramRegisteredUser | null {
  const cleanId = String(params.chatId || '').trim();
  if (!cleanId) return null;
  const now = new Date().toISOString();
  const existing = registeredTelegramUsers.get(cleanId);
  const normalizedRole =
    !params.isStaffActive || params.role === 'customer' ? 'customer' : params.role;

  const updated: TelegramRegisteredUser = {
    chatId: cleanId,
    name: (params.name || existing?.name || 'عضو تيليجرام').slice(0, 80),
    username: existing?.username || '',
    phone: (params.phone || existing?.phone || '').slice(0, 40),
    lang: existing?.lang || 'ar',
    role: normalizedRole,
    isStaffActive: Boolean(params.isStaffActive && normalizedRole !== 'customer'),
    firstSeenAt: existing?.firstSeenAt || now,
    lastActiveAt: now,
  };
  registeredTelegramUsers.set(cleanId, updated);
  return updated;
}

export function setTelegramStaffDirectory(list: TelegramStaffMember[]): void {
  if (!Array.isArray(list)) return;
  syncedStaffDirectory = list.filter((e) => e && typeof e.telegramChatId === 'string' && e.telegramChatId.trim().length > 0);
}

export function getTelegramStaffDirectory(): TelegramStaffMember[] {
  return syncedStaffDirectory;
}

export function getRoleArabicLabel(role: string): string {
  switch (String(role || '').toLowerCase()) {
    case 'super_admin':
    case 'admin':
      return '👑 مدير عام (Super Admin)';
    case 'sales':
    case 'cashier':
      return '💼 موظف مبيعات وكاشير (Sales)';
    case 'designer':
      return '🎨 مصمم جرافيك (Designer)';
    case 'production':
    case 'printer':
      return '🏭 مسؤول المطبعة والإنتاج (Production)';
    case 'support':
      return '🎧 دعم فني وخدمة عملاء (Support)';
    case 'finance':
      return '💰 محاسب ومالية (Finance)';
    case 'content_manager':
      return '📝 مدير محتوى ومنتجات (Content)';
    case 'warehouse':
      return '📦 مستودع وشحن (Warehouse)';
    default:
      return `👤 موظف (${role})`;
  }
}

export function classifyTelegramUser(
  chatId: string,
  primaryAdminChatId: string
): {
  classification: 'manager' | 'staff' | 'customer';
  isStaffOrAdmin: boolean;
  role: string;
  roleLabelAr: string;
  staffName?: string;
} {
  const cleanChatId = String(chatId || '').trim();
  if (cleanChatId && primaryAdminChatId && cleanChatId === String(primaryAdminChatId).trim()) {
    return {
      classification: 'manager',
      isStaffOrAdmin: true,
      role: 'super_admin',
      roleLabelAr: '👑 مدير عام (Manager — علاء)',
      staffName: 'علاء المدير العام',
    };
  }

  // 1. Check direct store-assigned role in registeredTelegramUsers
  const regUser = registeredTelegramUsers.get(cleanChatId);
  if (regUser && regUser.isStaffActive && regUser.role && regUser.role !== 'customer') {
    const isManagerRole = ['super_admin', 'admin'].includes(String(regUser.role).toLowerCase());
    return {
      classification: isManagerRole ? 'manager' : 'staff',
      isStaffOrAdmin: true,
      role: regUser.role,
      roleLabelAr: getRoleArabicLabel(regUser.role),
      staffName: regUser.name,
    };
  }

  // 2. Check synced Employees table directory
  const matchedEmp = syncedStaffDirectory.find(
    (emp) => emp.isActive && String(emp.telegramChatId).trim() === cleanChatId
  );
  if (matchedEmp) {
    const isManagerRole = ['super_admin', 'admin'].includes(String(matchedEmp.role).toLowerCase());
    return {
      classification: isManagerRole ? 'manager' : 'staff',
      isStaffOrAdmin: true,
      role: matchedEmp.role,
      roleLabelAr: getRoleArabicLabel(matchedEmp.role),
      staffName: matchedEmp.name,
    };
  }

  const staffEnv = String(process.env.TELEGRAM_STAFF_CHAT_IDS || '').trim();
  if (staffEnv) {
    const staffList = staffEnv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (staffList.includes(cleanChatId)) {
      return {
        classification: 'staff',
        isStaffOrAdmin: true,
        role: 'staff',
        roleLabelAr: '👤 موظف معتمد',
      };
    }
  }

  return {
    classification: 'customer',
    isStaffOrAdmin: false,
    role: 'customer',
    roleLabelAr: '🛍️ زبون (Customer)',
  };
}

export function isAuthorizedStaffOrAdmin(chatId: string, primaryAdminChatId: string): boolean {
  return classifyTelegramUser(chatId, primaryAdminChatId).isStaffOrAdmin;
}

export function getUmbrellaTitle(u: UmbrellaGroup, lang: BotLang): string {
  if (lang === 'tr') return u.shortNameTr || u.nameTr;
  if (lang === 'en') return u.nameEn || u.nameTr;
  return u.shortNameAr || u.nameAr;
}

export function getProductTitle(p: Product, lang: BotLang): string {
  const clean = (val: string, kind: BotLang) => {
    let out = val || '';
    if (kind === 'tr') out = out.replace(/\(\s*serisi\s*\)/gi, '').replace(/\bserisi\b/gi, '');
    else if (kind === 'en') out = out.replace(/\(\s*series\s*\)/gi, '').replace(/\bseries\b/gi, '');
    else out = out.replace(/سلسلة\s+/g, '').replace(/\s+سلسلة/g, '');
    return out.replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
  };
  if (lang === 'tr') return clean(p.nameTr || p.nameAr, 'tr');
  if (lang === 'en') return clean((p as any).nameEn || p.nameTr || p.nameAr, 'en');
  return clean(p.nameAr || p.nameTr, 'ar');
}

export function buildMainMenuKeyboard(
  lang: BotLang,
  isStaff: boolean,
  siteUrl: string = 'https://alaa-reklam.com'
): Record<string, unknown> {
  const cleanUrl = siteUrl && /^https?:\/\//i.test(siteUrl) ? siteUrl : 'https://alaa-reklam.com';
  const labels = {
    ar: {
      cats: '🗂️ أقسام المتجر والمنتجات والأسعار',
      bestsellers: '🔥 الأكثر مبيعاً وعروض التوفير للشركات',
      search: '🔍 بحث عن منتج أو خدمة',
      quote: '📝 طلب عرض سعر فوري',
      track: '📦 تتبع حالة طلبي',
      langBtn: '🌐 اللغة (AR / TR / EN)',
      shopNow: '🛒 فتح المتجر والطلب المباشر الآن',
      admin: '👑 لوحة المدير والموظفين',
    },
    tr: {
      cats: '🗂️ Mağaza Bölümleri & Güncel Fiyatlar',
      bestsellers: '🔥 Çok Satanlar & Kurumsal Paketler',
      search: '🔍 Ürün veya Hizmet Ara',
      quote: '📝 Hızlı Fiyat Teklifi İste',
      track: '📦 Sipariş Durumu Takibi',
      langBtn: '🌐 Dil / اللغة / Language',
      shopNow: '🛒 Online Mağazayı Aç ve Sipariş Ver',
      admin: '👑 Yönetici ve Personel Paneli',
    },
    en: {
      cats: '🗂️ Store Categories & Live Prices',
      bestsellers: '🔥 Best Sellers & Business Packages',
      search: '🔍 Search Products & Services',
      quote: '📝 Request Instant Price Quote',
      track: '📦 Track My Order Status',
      langBtn: '🌐 Language / اللغة / Dil',
      shopNow: '🛒 Open Online Store & Order Now',
      admin: '👑 Admin & Staff Dashboard',
    },
  }[lang];

  const rows: Array<Array<Record<string, string>>> = [
    [{ text: labels.cats, callback_data: 'CMD_CATS' }],
    [{ text: labels.bestsellers, callback_data: 'CMD_BESTSELLERS' }],
    [
      { text: labels.search, callback_data: 'CMD_SEARCH' },
      { text: labels.quote, callback_data: 'CMD_QUOTE' },
    ],
    [
      { text: labels.track, callback_data: 'CMD_TRACK' },
      { text: labels.langBtn, callback_data: 'CMD_LANG' },
    ],
    [{ text: labels.shopNow, url: cleanUrl }],
  ];

  if (isStaff) {
    rows.push([{ text: labels.admin, callback_data: 'CMD_ADMIN' }]);
  }

  return { inline_keyboard: rows };
}

export const OFFICIAL_BOT_BRAND_TITLE = 'ALAA REKLAM | مطبعة ووكالة علاء ريكلام';

export interface TelegramBotProfileSettings {
  botName: string;
  botNameTr: string;
  shortDescription: string;
  shortDescriptionTr: string;
  description: string;
  descriptionTr: string;
  customWelcomeNote: string;
  supportWebsite: string;
  enableCustomerBot: boolean;
  enableOrderAlerts: boolean;
  defaultLanguage: 'auto' | 'ar' | 'tr' | 'en';
}

let botProfileSettings: TelegramBotProfileSettings = {
  botName: OFFICIAL_BOT_BRAND_TITLE,
  botNameTr: 'ALAA REKLAM | Dijital Baskı & Tabela Fabrikası',
  shortDescription:
    'ALAA REKLAM | مطبعة ووكالة علاء ريكلام — طباعة رقمية وأوفست، لوحات إعلانية، عروض أسعار وتتبع الطلبات | Baskı & Tabela',
  shortDescriptionTr:
    'ALAA REKLAM — Dijital Baskı, Ofset Matbaa, Işıklı Tabela, Pleksi & Kurumsal Reklam Fabrikası',
  description: [
    '🖨️ ALAA REKLAM | مطبعة ووكالة علاء ريكلام',
    'المنصة الرسمية للطباعة الرقمية، اللوحات الإعلانية، وخدمات الشركات في تركيا.',
    '',
    '✅ تصفح الكتالوج والأسعار المحدثة مباشرة من المتجر',
    '✅ طلب عرض سعر فوري للمقاسات والكميات الخاصة',
    '✅ تتبع حالة الطلبات ومراحل الطباعة والشحن لحظة بلحظة',
    '✅ يدعم العربية والتركية والإنكليزية (AR / TR / EN)',
    '',
    '🇹🇷 ALAA REKLAM Resmi Telegram Platformu — Başlamak için START butonuna tıklayın.',
  ].join('\n'),
  descriptionTr: [
    '🖨️ ALAA REKLAM | Dijital Baskı, Matbaa ve Tabela Fabrikası',
    'Türkiye geneli doğrudan fabrika fiyatlarıyla baskı, tabela ve kurumsal reklam platformu.',
    '',
    '✅ Tüm ürün kataloğunu ve güncel fiyatları anında inceleyin',
    '✅ Özel ölçü ve adetler için hızlı fiyat teklifi alın',
    '✅ Siparişinizin baskı ve kargo durumunu canlı takip edin',
    '',
    '👇 Başlamak için aşağıdaki START (Başlat) butonuna tıklayın.',
  ].join('\n'),
  customWelcomeNote: '',
  supportWebsite: 'https://alaa-reklam.com',
  enableCustomerBot: true,
  enableOrderAlerts: true,
  defaultLanguage: 'auto',
};

export function getTelegramBotProfileSettings(): TelegramBotProfileSettings {
  return { ...botProfileSettings };
}

export function setTelegramBotProfileSettings(updates: Partial<TelegramBotProfileSettings>): TelegramBotProfileSettings {
  if (typeof updates.botName === 'string' && updates.botName.trim()) {
    botProfileSettings.botName = updates.botName.trim().slice(0, 64);
  }
  if (typeof updates.botNameTr === 'string') {
    botProfileSettings.botNameTr = updates.botNameTr.trim().slice(0, 64);
  }
  if (typeof updates.shortDescription === 'string') {
    botProfileSettings.shortDescription = updates.shortDescription.trim().slice(0, 120);
  }
  if (typeof updates.shortDescriptionTr === 'string') {
    botProfileSettings.shortDescriptionTr = updates.shortDescriptionTr.trim().slice(0, 120);
  }
  if (typeof updates.description === 'string') {
    botProfileSettings.description = updates.description.trim().slice(0, 512);
  }
  if (typeof updates.descriptionTr === 'string') {
    botProfileSettings.descriptionTr = updates.descriptionTr.trim().slice(0, 512);
  }
  if (typeof updates.customWelcomeNote === 'string') {
    botProfileSettings.customWelcomeNote = updates.customWelcomeNote.trim().slice(0, 300);
  }
  if (typeof updates.supportWebsite === 'string') {
    const cleanUrl = updates.supportWebsite.trim().slice(0, 200);
    if (!cleanUrl || /^https?:\/\//i.test(cleanUrl)) {
      botProfileSettings.supportWebsite = cleanUrl || 'https://alaa-reklam.com';
    }
  }
  if (typeof updates.enableCustomerBot === 'boolean') {
    botProfileSettings.enableCustomerBot = updates.enableCustomerBot;
  }
  if (typeof updates.enableOrderAlerts === 'boolean') {
    botProfileSettings.enableOrderAlerts = updates.enableOrderAlerts;
  }
  if (
    updates.defaultLanguage === 'auto' ||
    updates.defaultLanguage === 'ar' ||
    updates.defaultLanguage === 'tr' ||
    updates.defaultLanguage === 'en'
  ) {
    botProfileSettings.defaultLanguage = updates.defaultLanguage;
  }
  return { ...botProfileSettings };
}

export function buildWelcomeHtml(senderName: string, lang: BotLang, isStaff: boolean, siteUrl: string): string {
  const safeName = escapeTelegramHtml(senderName || (lang === 'tr' ? 'Değerli Müşterimiz' : lang === 'en' ? 'Valued Customer' : 'عميلنا العزيز'));
  const resolvedSiteUrl = botProfileSettings.supportWebsite && /^https?:\/\//i.test(botProfileSettings.supportWebsite)
    ? botProfileSettings.supportWebsite
    : siteUrl || 'https://alaa-reklam.com';
  const safeUrl = escapeTelegramHtml(resolvedSiteUrl);
  const activeTitle = escapeTelegramHtml(
    lang === 'tr'
      ? (botProfileSettings.botNameTr || botProfileSettings.botName || OFFICIAL_BOT_BRAND_TITLE)
      : (botProfileSettings.botName || OFFICIAL_BOT_BRAND_TITLE)
  );
  const customBanner = botProfileSettings.customWelcomeNote
    ? `\n📢 <b>${escapeTelegramHtml(botProfileSettings.customWelcomeNote)}</b>\n`
    : '';

  if (lang === 'tr') {
    const lines = [
      `<b>${activeTitle}</b>${customBanner}`,
      `👋 Merhaba <b>${safeName}</b>! <b>ALAA REKLAM</b> Fabrika Doğrudan Satış & Dijital Baskı Platformuna Hoş Geldiniz! 🎨🖨️`,
      ``,
      `🔥 <b>Neden ALAA REKLAM?</b>`,
      `• 🏭 <b>Doğrudan Üretici Fiyatları:</b> Aracı olmadan matbaa, tabela, pleksi ve kutu üretimi.`,
      `• ⚡ <b>Hızlı Üretim & Türkiye Geneli Kargo:</b> Siparişiniz baskıdan kargoya adım adım takip edilir.`,
      `• 🗂️ <b>Tüm Ürünler & Fiyatlar:</b> Aşağıdaki menüden ürünleri inceleyin veya özel ölçü fiyat teklifi alın!`,
    ];
    if (isStaff) {
      lines.push(``, `👑 <i>Yönetici / Personel yetkiniz aktif — Aşağıdaki yönetim panelini kullanabilirsiniz.</i>`);
    }
    lines.push(``, `🛒 <a href="${safeUrl}">Online Mağazadan Hemen Sipariş Ver — ALAA REKLAM</a>`);
    return lines.join('\n');
  }

  if (lang === 'en') {
    const lines = [
      `<b>${activeTitle}</b>${customBanner}`,
      `👋 Welcome <b>${safeName}</b> to <b>ALAA REKLAM</b> — Direct Factory Printing Press & Signage Store! 🎨🖨️`,
      ``,
      `🔥 <b>Why Order From ALAA REKLAM?</b>`,
      `• 🏭 <b>Direct Factory Prices:</b> Offset printing, 3D LED signage, banners, boxes & corporate identity.`,
      `• ⚡ <b>Fast Turnaround & Live Tracking:</b> Track your order from production to delivery.`,
      `• 🗂️ <b>Explore & Order:</b> Browse our live catalog or request a custom quote in seconds below!`,
    ];
    if (isStaff) {
      lines.push(``, `👑 <i>Admin / Staff privileges active — You have access to the Admin Control Panel below.</i>`);
    }
    lines.push(``, `🛒 <a href="${safeUrl}">Shop & Order Directly Online — ALAA REKLAM</a>`);
    return lines.join('\n');
  }

  const lines = [
    `<b>${activeTitle}</b>${customBanner}`,
    `👋 أهلاً بك <b>${safeName}</b> في متجر ومصنع <b>علاء ريكلام (ALAA REKLAM)</b> المباشر للطباعة الرقمية واللوحات الإعلانية! 🎨🖨️`,
    ``,
    `🔥 <b>لماذا تطلب مطبوعاتك ولوحاتك من علاء ريكلام؟</b>`,
    `• 🏭 <b>سعر المصنع مباشرة بدون وسيط:</b> طباعة كروت، بروشورات، علب، أكياس، بانر، ولوحات حروف بارزة مضيئة بأعلى جودة في تركيا.`,
    `• ⚡ <b>تنفيذ سريع وشحن لكافة الولايات:</b> تصفح الأسعار فوراً أو اطلب تسعيرة خاصة لمقاساتك بثوانٍ.`,
    `• 📦 <b>متابعة لحظة بلحظة:</b> من استلام التصميم والطباعة حتى الشحن لباب محلك أو شركتك.`,
  ];
  if (isStaff) {
    lines.push(``, `👑 <i>صلاحية المدير والموظفين مفعّلة لحسابك — يمكنك فتح لوحة الإدارة من الزر أدناه.</i>`);
  }
  lines.push(``, `🛒 <a href="${safeUrl}">تصفح المتجر الإلكتروني واطلب مباشرة — ALAA REKLAM</a>`);
  return lines.join('\n');
}

export async function loadLiveStoreCatalog(
  fetchFirestoreProductsAndCategories?: () => Promise<{ products?: Product[]; categories?: Category[] } | null>,
  forceRefresh = false
): Promise<LiveCatalogCache> {
  const now = Date.now();
  if (!forceRefresh && catalogCache && now - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache;
  }

  let mergedProducts: Product[] = [...PRODUCTS_DB];
  let mergedCategories: Category[] = [...CATEGORIES];
  let source: 'firestore+static' | 'static' = 'static';

  if (fetchFirestoreProductsAndCategories) {
    try {
      const live = await fetchFirestoreProductsAndCategories();
      if (live?.products && Array.isArray(live.products) && live.products.length > 0) {
        const byId = new Map<number, Product>();
        for (const p of PRODUCTS_DB) byId.set(Number(p.id), p);
        for (const lp of live.products) {
          if (lp && lp.id !== undefined) {
            byId.set(Number(lp.id), { ...byId.get(Number(lp.id)), ...lp });
          }
        }
        mergedProducts = Array.from(byId.values()).filter((p) => !(p as any).isHidden);
        source = 'firestore+static';
      }
      if (live?.categories && Array.isArray(live.categories) && live.categories.length > 0) {
        const catById = new Map<number, Category>();
        for (const c of CATEGORIES) catById.set(Number(c.id), c);
        for (const lc of live.categories) {
          if (lc && lc.id !== undefined) {
            catById.set(Number(lc.id), { ...catById.get(Number(lc.id)), ...lc });
          }
        }
        mergedCategories = Array.from(catById.values());
      }
    } catch {
      // Fallback to static PRODUCTS_DB & CATEGORIES seamlessly
    }
  }

  catalogCache = {
    products: mergedProducts,
    categories: mergedCategories,
    fetchedAt: now,
    source,
  };
  return catalogCache;
}

export function buildCategoriesMenuPayload(
  catalog: LiveCatalogCache,
  lang: BotLang
): { html: string; replyMarkup: Record<string, unknown> } {
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];

  for (let i = 0; i < OFFICIAL_UMBRELLAS.length; i += 2) {
    const pair = OFFICIAL_UMBRELLAS.slice(i, i + 2);
    const row = pair.map((u) => {
      const count = catalog.products.filter(
        (p) => Number((p as any).umbrellaId) === u.umbrellaId || u.catIds.includes(Number(p.catId))
      ).length;
      const title = getUmbrellaTitle(u, lang);
      return {
        text: `📁 ${title} (${count})`,
        callback_data: `CAT_${u.umbrellaId}`,
      };
    });
    rows.push(row);
  }

  const backLabel =
    lang === 'tr' ? '🏠 Ana Menüye Dön' : lang === 'en' ? '🏠 Back to Main Menu' : '🏠 القائمة الرئيسية';
  rows.push([{ text: backLabel, callback_data: 'CMD_MENU' }]);

  const header =
    lang === 'tr'
      ? [
          `<b>${OFFICIAL_BOT_BRAND_TITLE}</b>`,
          `🗂️ <b>Mağaza Bölümleri (${catalog.products.length} Ürün & Hizmet)</b>`,
          `<i>Web sitesi veritabanından otomatik senkronize edilmiştir.</i>`,
          ``,
          `Ürünleri ve başlangıç fiyatlarını görmek için bir bölüm seçin:`,
        ].join('\n')
      : lang === 'en'
      ? [
          `<b>${OFFICIAL_BOT_BRAND_TITLE}</b>`,
          `🗂️ <b>Store Sections (${catalog.products.length} Products & Services)</b>`,
          `<i>Automatically synced with the live store database.</i>`,
          ``,
          `Tap any section below to view its products and starting prices:`,
        ].join('\n')
      : [
          `<b>${OFFICIAL_BOT_BRAND_TITLE}</b>`,
          `🗂️ <b>أقسام المتجر والمنتجات (${catalog.products.length} منتج وخدمة)</b>`,
          `<i>مسحوبة ومحدثة تلقائياً من قاعدة بيانات الموقع الإلكتروني.</i>`,
          ``,
          `اضغط على أي قسم أدناه لاستعراض المنتجات والأسعار وطلب عرض سعر:`,
        ].join('\n');

  return {
    html: header,
    replyMarkup: { inline_keyboard: rows },
  };
}

export function buildUmbrellaProductsPayload(
  umbrellaId: number,
  catalog: LiveCatalogCache,
  lang: BotLang,
  siteUrl: string
): { html: string; replyMarkup: Record<string, unknown> } {
  const umbrella = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === umbrellaId) || OFFICIAL_UMBRELLAS[0];
  const products = catalog.products.filter(
    (p) => Number((p as any).umbrellaId) === umbrella.umbrellaId || umbrella.catIds.includes(Number(p.catId))
  );

  const title = escapeTelegramHtml(getUmbrellaTitle(umbrella, lang));
  const itemsLines = products.slice(0, 12).map((p, idx) => {
    const pName = escapeTelegramHtml(getProductTitle(p, lang));
    const priceVal = Number(p.price || 0);
    const priceLabel =
      priceVal > 0
        ? `<b>${priceVal.toLocaleString('en-US')} TL</b>`
        : lang === 'tr'
        ? '<i>Özel Fiyat</i>'
        : lang === 'en'
        ? '<i>Custom Quote</i>'
        : '<i>حسب المقاس</i>';
    return `${idx + 1}. <b>${pName}</b> — ${priceLabel}`;
  });

  // Build clickable product photo buttons (up to 6 products, 2 per row) so customer can tap any product to see its photo & specs!
  const productPhotoRows: Array<Array<Record<string, string>>> = [];
  const clickableProducts = products.slice(0, 6);
  for (let i = 0; i < clickableProducts.length; i += 2) {
    const pair = clickableProducts.slice(i, i + 2);
    productPhotoRows.push(
      pair.map((p) => {
        const shortName = getProductTitle(p, lang).slice(0, 22);
        const priceVal = Number(p.price || 0);
        const priceSuffix = priceVal > 0 ? ` (${priceVal} TL)` : '';
        return {
          text: `📸 ${shortName}${priceSuffix}`,
          callback_data: `PROD_${p.id}`,
        };
      })
    );
  }

  const quoteBtnText =
    lang === 'tr'
      ? '📝 Bu Bölümden Fiyat Teklifi İste'
      : lang === 'en'
      ? '📝 Request Price Quote for This Section'
      : '📝 طلب عرض سعر من هذا القسم';
  const backCatsText =
    lang === 'tr' ? '🔙 Tüm Bölümler' : lang === 'en' ? '🔙 All Sections' : '🔙 رجوع للأقسام';
  const homeText =
    lang === 'tr' ? '🏠 Ana Menü' : lang === 'en' ? '🏠 Main Menu' : '🏠 القائمة الرئيسية';

  const safeUrl = escapeTelegramHtml(siteUrl || 'https://alaa-reklam.com');

  const html =
    lang === 'tr'
      ? [
          `📁 <b>${title}</b> (${products.length} Ürün)`,
          ``,
          itemsLines.join('\n') || 'Bu bölümde ürünler güncelleniyor.',
          ``,
          `📸 <i>Ürün fotoğrafını, detaylarını görmek ve hemen sipariş vermek için aşağıdaki ürün butonuna tıklayın:</i>`,
        ].join('\n')
      : lang === 'en'
      ? [
          `📁 <b>${title}</b> (${products.length} Products)`,
          ``,
          itemsLines.join('\n') || 'Products in this section are being updated.',
          ``,
          `📸 <i>Tap any product button below to view its photo, details, and order directly:</i>`,
        ].join('\n')
      : [
          `📁 <b>${title}</b> (${products.length} منتج وخدمة)`,
          ``,
          itemsLines.join('\n') || 'جاري تحديث منتجات هذا القسم.',
          ``,
          `📸 <i>اضغط على أي منتج من الأزرار بالأسفل لعرض صورته وتفاصيله وسعره مع زر الشراء المباشر:</i>`,
        ].join('\n');

  const shopSectionText =
    lang === 'tr'
      ? '🛒 Bu Bölümü Mağazada Gör & Hemen Sipariş Ver'
      : lang === 'en'
      ? '🛒 View Photos & Order Online in Store'
      : '🛒 مشاهدة القسم كامل والشراء المباشر من المتجر';

  const cleanUrl = siteUrl && /^https?:\/\//i.test(siteUrl) ? siteUrl : 'https://alaa-reklam.com';

  return {
    html,
    replyMarkup: {
      inline_keyboard: [
        ...productPhotoRows,
        [{ text: quoteBtnText, callback_data: `QUOTE_CAT_${umbrella.umbrellaId}` }],
        [{ text: shopSectionText, url: cleanUrl }],
        [
          { text: backCatsText, callback_data: 'CMD_CATS' },
          { text: homeText, callback_data: 'CMD_MENU' },
        ],
      ],
    },
  };
}

export function buildProductPhotoCardPayload(
  productId: number,
  catalog: LiveCatalogCache,
  lang: BotLang,
  siteUrl: string
): { photoUrl: string; htmlCaption: string; replyMarkup: Record<string, unknown> } | null {
  const product = catalog.products.find((p) => Number(p.id) === Number(productId));
  if (!product) return null;

  const cleanBaseUrl = (siteUrl && /^https?:\/\//i.test(siteUrl) ? siteUrl : 'https://alaa-reklam.com').replace(/\/$/, '');
  const productUrl = `${cleanBaseUrl}/?product=${encodeURIComponent(String(product.id))}`;
  const rawImg = String(
    product.image ||
      (product as any).img ||
      (Array.isArray((product as any).images) ? (product as any).images[0] : '') ||
      ''
  ).trim();
  const photoUrl = /^https?:\/\//i.test(rawImg)
    ? rawImg
    : rawImg.startsWith('/')
    ? `${cleanBaseUrl}${rawImg}`
    : '';

  const title = escapeTelegramHtml(getProductTitle(product, lang));
  const desc = escapeTelegramHtml(
    lang === 'tr'
      ? product.descTr || product.descAr || ''
      : lang === 'en'
      ? (product as any).descEn || product.descTr || product.descAr || ''
      : product.descAr || product.descTr || ''
  ).slice(0, 260);

  const featuresList: string[] = Array.isArray(
    lang === 'tr' ? (product as any).featuresTr : (product as any).featuresAr
  )
    ? (lang === 'tr' ? (product as any).featuresTr : (product as any).featuresAr).slice(0, 4)
    : [];
  const featuresLines = featuresList.map((f) => `✅ ${escapeTelegramHtml(f)}`).join('\n');

  const priceVal = Number(product.price || 0);
  const priceLine =
    priceVal > 0
      ? lang === 'tr'
        ? `💰 <b>Fabrika Satış Fiyatı:</b> <b>${priceVal.toLocaleString('en-US')} TL</b>`
        : lang === 'en'
        ? `💰 <b>Direct Factory Price:</b> <b>${priceVal.toLocaleString('en-US')} TL</b>`
        : `💰 <b>سعر المصنع المباشر:</b> <b>${priceVal.toLocaleString('en-US')} TL</b>`
      : lang === 'tr'
      ? `💰 <b>Fiyat:</b> <i>Özel Ölçü ve Adete Göre Hızlı Fiyatlandırma</i>`
      : lang === 'en'
      ? `💰 <b>Price:</b> <i>Custom Pricing Based on Dimensions & Quantity</i>`
      : `💰 <b>السعر:</b> <i>تسعير فوري خاص حسب المقاس والكمية</i>`;

  const htmlCaption = [
    `🛍️ <b>${title}</b>`,
    desc ? `\n${desc}` : '',
    featuresLines ? `\n${featuresLines}` : '',
    ``,
    priceLine,
    `🏭 <i>ALAA REKLAM — ${
      lang === 'tr'
        ? 'Yüksek Kalite Garantisi & Türkiye Geneli Kargo'
        : lang === 'en'
        ? 'Premium Quality Guarantee & Nationwide Delivery'
        : 'ضمان أعلى جودة طباعة وتصنيع مع شحن لكافة الولايات'
    }</i>`,
  ]
    .filter(Boolean)
    .join('\n');

  const buyBtnText =
    lang === 'tr'
      ? '🛒 Bu Ürünü Mağazadan Hemen Sipariş Ver'
      : lang === 'en'
      ? '🛒 Buy & Order This Product Online Now'
      : '🛒 شراء وطلب هذا المنتج مباشرة من المتجر';
  const quoteBtnText =
    lang === 'tr'
      ? '📝 Özel Ölçü / Toplu Adet Fiyatı İste'
      : lang === 'en'
      ? '📝 Request Custom Size / Bulk Price Quote'
      : '📝 طلب عرض سعر لمقاس أو كمية خاصة';
  const catsBtnText =
    lang === 'tr' ? '🗂️ Diğer Ürünler' : lang === 'en' ? '🗂️ More Products' : '🗂️ تصفح بقية المنتجات';
  const homeBtnText =
    lang === 'tr' ? '🏠 Ana Menü' : lang === 'en' ? '🏠 Main Menu' : '🏠 القائمة الرئيسية';

  const umbrellaId = Number((product as any).umbrellaId) || 1;

  return {
    photoUrl,
    htmlCaption,
    replyMarkup: {
      inline_keyboard: [
        [{ text: buyBtnText, url: productUrl }],
        [{ text: quoteBtnText, callback_data: `QUOTE_CAT_${umbrellaId}` }],
        [
          { text: catsBtnText, callback_data: `CAT_${umbrellaId}` },
          { text: homeBtnText, callback_data: 'CMD_MENU' },
        ],
      ],
    },
  };
}

export function buildBestsellersPayload(
  catalog: LiveCatalogCache,
  lang: BotLang,
  siteUrl: string
): { html: string; replyMarkup: Record<string, unknown> } {
  const cleanUrl = siteUrl && /^https?:\/\//i.test(siteUrl) ? siteUrl : 'https://alaa-reklam.com';
  const featured = catalog.products
    .filter((p) => Boolean((p as any).isPopular || (p as any).isFeatured || (p as any).badgeAr) || Number(p.price) > 0)
    .slice(0, 8);

  const listLines = featured.map((p, idx) => {
    const pName = escapeTelegramHtml(getProductTitle(p, lang));
    const priceVal = Number(p.price || 0);
    const priceLabel =
      priceVal > 0
        ? `<b>${priceVal.toLocaleString('en-US')} TL</b>`
        : lang === 'tr'
        ? '<i>Özel Ölçü Fiyatı</i>'
        : lang === 'en'
        ? '<i>Custom Quote</i>'
        : '<i>تسعير فوري حسب المقاس</i>';
    return `🔥 ${idx + 1}. <b>${pName}</b> — ${priceLabel}`;
  });

  const productPhotoRows: Array<Array<Record<string, string>>> = [];
  const clickableFeatured = featured.slice(0, 6);
  for (let i = 0; i < clickableFeatured.length; i += 2) {
    const pair = clickableFeatured.slice(i, i + 2);
    productPhotoRows.push(
      pair.map((p) => {
        const shortName = getProductTitle(p, lang).slice(0, 22);
        const priceVal = Number(p.price || 0);
        const priceSuffix = priceVal > 0 ? ` (${priceVal} TL)` : '';
        return {
          text: `📸 ${shortName}${priceSuffix}`,
          callback_data: `PROD_${p.id}`,
        };
      })
    );
  }

  const html =
    lang === 'tr'
      ? [
          `🔥 <b>En Çok Satan Ürünler & Kurumsal Tasarruf Paketleri — ALAA REKLAM</b>`,
          `<i>Fabrika doğrudan üretim fiyatlarıyla en çok tercih edilen baskı ve tabela ürünlerimiz:</i>`,
          ``,
          listLines.join('\n'),
          ``,
          `🎁 <b>Avantajlarımız:</b>`,
          `✅ Toplu siparişlerde özel indirim & ücretsiz tasarım kontrolü`,
          `✅ Hızlı üretim ve tüm Türkiye'ye güvenli kargo`,
          ``,
          `📸 <i>Ürün fotoğrafını ve detaylarını görmek için aşağıdaki ürün butonuna tıklayın:</i>`,
        ].join('\n')
      : lang === 'en'
      ? [
          `🔥 <b>Best Sellers & Business Savings Packages — ALAA REKLAM</b>`,
          `<i>Our most popular printing & signage products at direct factory prices:</i>`,
          ``,
          listLines.join('\n'),
          ``,
          `🎁 <b>Why Buy Now?</b>`,
          `✅ Bulk order discounts & free print-file preflight check`,
          `✅ Fast production & nationwide delivery`,
          ``,
          `📸 <i>Tap any product button below to view its photo, specs, and direct order link:</i>`,
        ].join('\n')
      : [
          `🔥 <b>الأكثر مبيعاً وعروض التوفير للشركات والمطاعم — ALAA REKLAM</b>`,
          `<i>أقوى المنتجات الطباعية واللوحات الإعلانية الأكثر طلباً بسعر المصنع مباشرة:</i>`,
          ``,
          listLines.join('\n'),
          ``,
          `🎁 <b>مميزات الطلب المباشر من مصنع علاء ريكلام:</b>`,
          `✅ خصم خاص للكميات وباقات تأسيس الشركات والمطاعم`,
          `✅ فحص وتدقيق ملفات الطباعة مجاناً قبل التنفيذ لضمان أعلى دقة`,
          `✅ شحن سريع وآمن لكافة الولايات التركية`,
          ``,
          `📸 <i>اضغط على أي منتج بالأسفل لمشاهدة صورته الحقيقية وتفاصيله والشراء المباشر:</i>`,
        ].join('\n');

  const quoteBtn =
    lang === 'tr'
      ? '📝 Hemen Özel Fiyat Teklifi Al'
      : lang === 'en'
      ? '📝 Get Instant Custom Price Quote'
      : '📝 اطلب عرض سعر خاص أو كمية الآن';
  const catsBtn =
    lang === 'tr'
      ? '🗂️ Tüm Bölümleri Gör'
      : lang === 'en'
      ? '🗂️ Browse All Categories'
      : '🗂️ تصفح جميع أقسام المتجر';
  const shopBtn =
    lang === 'tr'
      ? '🛒 Online Mağazadan Hemen Satın Al'
      : lang === 'en'
      ? '🛒 Buy Directly from Online Store'
      : '🛒 فتح المتجر والشراء المباشر الآن';
  const homeBtn =
    lang === 'tr' ? '🏠 Ana Menü' : lang === 'en' ? '🏠 Main Menu' : '🏠 القائمة الرئيسية';

  return {
    html,
    replyMarkup: {
      inline_keyboard: [
        ...productPhotoRows,
        [{ text: quoteBtn, callback_data: 'CMD_QUOTE' }],
        [{ text: shopBtn, url: cleanUrl }],
        [
          { text: catsBtn, callback_data: 'CMD_CATS' },
          { text: homeBtn, callback_data: 'CMD_MENU' },
        ],
      ],
    },
  };
}

export function searchCatalogProducts(query: string, catalog: LiveCatalogCache): Product[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const terms = normalized.split(/\s+/).filter((t) => t.length >= 2);
  if (terms.length === 0) return [];

  const scored: Array<{ product: Product; score: number }> = [];
  for (const p of catalog.products) {
    const haystack = [
      p.nameAr,
      p.nameTr,
      (p as any).nameEn,
      p.descAr,
      p.descTr,
      ...(Array.isArray((p as any).featuresAr) ? (p as any).featuresAr : []),
      ...(Array.isArray((p as any).featuresTr) ? (p as any).featuresTr : []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    let score = 0;
    for (const term of terms) {
      if (
        String(p.nameAr || '').toLowerCase().includes(term) ||
        String(p.nameTr || '').toLowerCase().includes(term)
      ) {
        score += 5;
      } else if (haystack.includes(term)) {
        score += 2;
      }
    }
    if (score > 0) {
      scored.push({ product: p, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 8).map((s) => s.product);
}

export function recordTelegramQuoteRequest(req: Omit<TelegramQuoteRequest, 'id' | 'createdAt'>): TelegramQuoteRequest {
  const quote: TelegramQuoteRequest = {
    ...req,
    id: `QT-${Math.floor(1000 + Math.random() * 9000)}`,
    createdAt: new Date().toISOString(),
  };
  recentQuotes.unshift(quote);
  if (recentQuotes.length > 50) {
    recentQuotes.length = 50;
  }
  return quote;
}

export function getRecentTelegramQuotes(): TelegramQuoteRequest[] {
  return recentQuotes;
}

export interface TelegramBrandingSyncResult {
  ok: boolean;
  syncedFields: string[];
  warnings: string[];
}

export interface LiveTelegramBotBranding {
  username: string;
  firstName: string;
  botName: string;
  botNameTr: string;
  shortDescription: string;
  shortDescriptionTr: string;
  description: string;
  descriptionTr: string;
}

export async function fetchLiveTelegramBotBranding(botToken: string): Promise<LiveTelegramBotBranding | null> {
  const token = String(botToken || '').trim();
  if (!token) return null;

  const callTg = async (method: string, body?: Record<string, unknown>): Promise<any> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => null);
      return data?.ok ? data.result : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const [me, nameDefault, nameTr, shortDefault, shortTr, descDefault, descTr] = await Promise.all([
    callTg('getMe'),
    callTg('getMyName', {}),
    callTg('getMyName', { language_code: 'tr' }),
    callTg('getMyShortDescription', {}),
    callTg('getMyShortDescription', { language_code: 'tr' }),
    callTg('getMyDescription', {}),
    callTg('getMyDescription', { language_code: 'tr' }),
  ]);

  if (!me) return null;

  return {
    username: String(me.username || ''),
    firstName: String(me.first_name || ''),
    botName: String(nameDefault?.name || me.first_name || ''),
    botNameTr: String(nameTr?.name || ''),
    shortDescription: String(shortDefault?.short_description || ''),
    shortDescriptionTr: String(shortTr?.short_description || ''),
    description: String(descDefault?.description || ''),
    descriptionTr: String(descTr?.description || ''),
  };
}

export async function syncTelegramBotOfficialBranding(botToken: string): Promise<TelegramBrandingSyncResult> {
  const token = String(botToken || '').trim();
  if (!token) {
    return { ok: false, syncedFields: [], warnings: ['Bot token not configured'] };
  }

  const syncedFields: string[] = [];
  const warnings: string[] = [];

  const postTg = async (label: string, method: string, body: Record<string, unknown>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
      if (resp.ok && data?.ok) {
        if (!syncedFields.includes(label)) syncedFields.push(label);
      } else {
        const desc = data?.description || `HTTP ${resp.status}`;
        warnings.push(`${label}: ${desc}`);
      }
    } catch (err: any) {
      warnings.push(`${label}: ${err?.message || 'network timeout'}`);
    } finally {
      clearTimeout(timer);
    }
  };

  // 1. Set official visible bot name (Default + AR + TR)
  const baseName = botProfileSettings.botName || OFFICIAL_BOT_BRAND_TITLE;
  const trName = botProfileSettings.botNameTr || baseName;
  await postTg('name', 'setMyName', { name: baseName });
  await postTg('name_ar', 'setMyName', { name: baseName, language_code: 'ar' });
  await postTg('name_tr', 'setMyName', { name: trName, language_code: 'tr' });

  // 2. Set official short description (About / profile bio)
  const baseShort = botProfileSettings.shortDescription || '';
  const trShort = botProfileSettings.shortDescriptionTr || baseShort;
  await postTg('short_description', 'setMyShortDescription', { short_description: baseShort });
  await postTg('short_description_ar', 'setMyShortDescription', { short_description: baseShort, language_code: 'ar' });
  await postTg('short_description_tr', 'setMyShortDescription', { short_description: trShort, language_code: 'tr' });

  // 3. Set official description (welcome screen before pressing Start)
  const baseDesc = botProfileSettings.description || '';
  const trDesc = botProfileSettings.descriptionTr || baseDesc;
  await postTg('description', 'setMyDescription', { description: baseDesc });
  await postTg('description_ar', 'setMyDescription', { description: baseDesc, language_code: 'ar' });
  await postTg('description_tr', 'setMyDescription', { description: trDesc, language_code: 'tr' });

  // 4. Set official Telegram menu commands localized by device language (ar / tr / en)
  const arCommands = [
    { command: 'start', description: '🏠 القائمة الرئيسية — ALAA REKLAM | مطبعة ووكالة علاء ريكلام' },
    { command: 'categories', description: '🗂️ أقسام المتجر والمنتجات والأسعار' },
    { command: 'offers', description: '🔥 الأكثر مبيعاً وعروض التوفير للشركات' },
    { command: 'search', description: '🔍 بحث عن منتج أو خدمة طباعية' },
    { command: 'quote', description: '📝 طلب عرض سعر فوري' },
    { command: 'track', description: '📦 تتبع حالة طلبي' },
    { command: 'lang', description: '🌐 تغيير اللغة (العربية / Türkçe / English)' },
    { command: 'myid', description: '🆔 عرض معرّف تيليجرام (Chat ID) والصلاحية' },
  ];
  const trCommands = [
    { command: 'start', description: '🏠 Ana Menü — ALAA REKLAM Baskı & Tabela' },
    { command: 'categories', description: '🗂️ Mağaza Bölümleri & Güncel Fiyatlar' },
    { command: 'offers', description: '🔥 Çok Satanlar & Kurumsal Paketler' },
    { command: 'search', description: '🔍 Ürün veya Hizmet Ara' },
    { command: 'quote', description: '📝 Hızlı Fiyat Teklifi İste' },
    { command: 'track', description: '📦 Sipariş Durumu Takibi' },
    { command: 'lang', description: '🌐 Dil Seçimi (Türkçe / العربية / English)' },
    { command: 'myid', description: '🆔 Telegram Chat ID ve Yetki Bilgisi' },
  ];
  const enCommands = [
    { command: 'start', description: '🏠 Main Menu — ALAA REKLAM Printing & Signage' },
    { command: 'categories', description: '🗂️ Store Categories & Live Prices' },
    { command: 'offers', description: '🔥 Best Sellers & Business Packages' },
    { command: 'search', description: '🔍 Search Products & Services' },
    { command: 'quote', description: '📝 Request Instant Price Quote' },
    { command: 'track', description: '📦 Track My Order Status' },
    { command: 'lang', description: '🌐 Change Language (English / العربية / Türkçe)' },
    { command: 'myid', description: '🆔 Show Telegram Chat ID & Role' },
  ];

  await postTg('commands', 'setMyCommands', { commands: arCommands });
  await postTg('commands_ar', 'setMyCommands', { commands: arCommands, language_code: 'ar' });
  await postTg('commands_tr', 'setMyCommands', { commands: trCommands, language_code: 'tr' });
  await postTg('commands_en', 'setMyCommands', { commands: enCommands, language_code: 'en' });

  return {
    ok: syncedFields.length > 0 && warnings.length === 0,
    syncedFields,
    warnings,
  };
}

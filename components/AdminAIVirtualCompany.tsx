import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Lang,
  Order,
  Product,
  Complaint,
  SupportMessage,
  ContactMessage,
  Coupon,
  OrderStatus,
  ActivityLog,
  SiteFAQItem,
  User,
} from '../types';
import { authFetch } from '../utils/authFetch';
import { formatOrderId } from '../utils/orderUtils';
import { formatTimeLatin } from '../utils/localeFormat';
import { useSiteConfig } from '../SiteConfigContext';
import {
  updateOrderFieldsInFirestore,
  saveProductToFirestore,
  saveSupportMessage,
  getSiteConfigFromFirestore,
  listenToRecentUsers,
} from '../firebaseService';
import {
  updateComplaintInFirestore,
  saveCouponToFirestore,
  saveActivityLogToFirestore,
  saveSiteConfigToFirestore
} from '../adminFirebaseService';
import {
  VirtualOffice3D,
  detectWeak3DDevice,
  CameraPresetId,
  VirtualEmployee3DData,
  NavigationMode,
  WalkControlState,
  WalkTeleportTarget,
} from './VirtualOffice3D';
import { TalkingHeadAvatarStage } from './TalkingHeadAvatarStage';
import {
  SKIN_TONE_PRESETS,
  HAIR_COLOR_PRESETS,
  LIP_COLOR_PRESETS,
  AvatarHairStyle,
  AvatarOutfitStyle,
  AvatarBodyShape,
  AvatarFaceShape,
  getDefaultSkinToneForEmployee,
  processUploadedFacePhoto,
  processUploadedAvatarPhoto,
  processUploadedOutfitPhoto,
} from '../utils/avatarFaceMapper';

export type VirtualOfficePlaceId =
  | 'workspace'
  | 'workshop_floor'
  | 'meeting_room'
  | 'lounge'
  | 'game_area';

export type DepartmentId =
  | 'executive'
  | 'workshop_machines'
  | 'technology'
  | 'marketing'
  | 'finance_hr_support';

export type WorkshopMachineType =
  | 'prepress_rip'
  | 'offset_press'
  | 'banner_uv_printer'
  | 'uv_dtf_printer'
  | 'dtf_heatpress'
  | 'plotter_laminator'
  | 'laser_cutter'
  | 'cnc_router'
  | 'blacksmith_welding'
  | 'materials_warehouse';

export type EmployeeEntityType = 'ai_agent' | 'human' | 'ceo';

export interface VirtualCompanyEmployee {
  id: string;
  customNameAr: string;
  customNameTr: string;
  roleTitleAr: string;
  roleTitleTr: string;
  employeeType?: EmployeeEntityType;
  bodyGender?: 'M' | 'F';
  bioNotesAr?: string;
  avatarGlbUrl?: string;
  facePhotoUrl?: string;
  outfitPhotoUrl?: string;
  fullPhotoUrl?: string;
  faceCropVersion?: number;
  faceZoom?: number;
  faceOffsetY?: number;
  faceShape?: AvatarFaceShape;
  skinTone?: string;
  hairStyle?: AvatarHairStyle;
  outfitStyle?: AvatarOutfitStyle;
  bodyShape?: AvatarBodyShape;
  lipColor?: string;
  showGlasses?: boolean;
  showEarrings?: boolean;
  externalWorkUrl?: string;
  externalWorkLabelAr?: string;
  department: DepartmentId;
  departmentNameAr: string;
  departmentNameTr: string;
  icon: string;
  avatarHairColor: string;
  avatarShirtColor: string;
  linkedAdminTab: string;
  linkedTabLabelAr: string;
  linkedTabLabelTr: string;
  place: VirtualOfficePlaceId;
  deskIndex: number;
  machineType?: WorkshopMachineType;
  machineNameAr?: string;
  machineNameTr?: string;
  machineSpecsAr?: string;
  status: 'working' | 'in_meeting' | 'on_break' | 'standby';
  autoExecute: boolean;
  allowedActions: string[];
  permissionsLabelAr: string[];
  tasksAr: string[];
  tasksTr: string[];
  quickPromptsAr: string[];
  lastReportAr?: string;
  lastReportTr?: string;
  lastRunAt?: string;
  totalTasksDone: number;
}

const ADMIN_TAB_OPTIONS: { id: string; labelAr: string; labelTr: string }[] = [
  { id: 'dashboard', labelAr: 'لوحة القيادة الرئيسية', labelTr: 'Ana Yönetim Paneli' },
  { id: 'orders', labelAr: 'إدارة الطلبات والشحن', labelTr: 'Sipariş & Kargo Yönetimi' },
  { id: 'print_files', labelAr: 'ملفات الطباعة والمونتاج', labelTr: 'Baskı Dosyaları & Montaj' },
  { id: 'kanban', labelAr: 'لوحة الإنتاج (Kanban)', labelTr: 'Üretim Panosu (Kanban)' },
  { id: 'manufacturing', labelAr: 'الورشة والليزر والـ CNC والحدادة', labelTr: 'Lazer, CNC & Demir Atölye' },
  { id: 'products', labelAr: 'المنتجات وتحسين الـ SEO', labelTr: 'Ürünler & SEO Yönetimi' },
  { id: 'coupons', labelAr: 'الكوبونات والعروض', labelTr: 'Kuponlar & Kampanyalar' },
  { id: 'portfolio', labelAr: 'معرض الأعمال والـ Reels', labelTr: 'Portfolyo & Reels' },
  { id: 'financial_reports', labelAr: 'التقارير المالية والأرباح', labelTr: 'Finansal Raporlar' },
  { id: 'invoices', labelAr: 'الفواتير الضريبية (KDV)', labelTr: 'Faturalar (KDV)' },
  { id: 'messages', labelAr: 'رسائل العملاء والشكاوى', labelTr: 'Müşteri Mesajları' },
  { id: 'complaints', labelAr: 'تذاكر الشكاوى', labelTr: 'Şikayet Talepleri' },
  { id: 'chats', labelAr: 'المحادثات المباشرة', labelTr: 'Canlı Sohbetler' },
  { id: 'users', labelAr: 'العملاء المسجلون', labelTr: 'Kayıtlı Müşteriler' },
  { id: 'analytics_hub', labelAr: 'التحليلات والـ Google Analytics', labelTr: 'Analitik Merkezi' },
  { id: 'system_logs', labelAr: 'سجل النظام والأخطاء', labelTr: 'Sistem Kayıtları' },
  { id: 'system_settings', labelAr: 'إعدادات الموقع العامة', labelTr: 'Sistem Ayarları' },
];

const isSafeExternalUrl = (url?: string): boolean => {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
};

const isSafeAvatarUrl = (url?: string): boolean => {
  if (!url) return false;
  return /^(https?:\/\/|blob:|\/avatars\/)/i.test(url.trim());
};

const FEMALE_EXACT_NAMES = new Set([
  'سارة',
  'ساره',
  'نور',
  'ليلى',
  'منى',
  'ريم',
  'هبة',
  'فاطمة',
  'زينب',
  'مريم',
  'هدى',
  'رنا',
  'دانا',
  'لين',
  'sara',
  'nur',
  'leyla',
  'ayşe',
  'fatma',
  'zeynep',
  'merve',
]);

const getEmployeeBodyGender = (emp: VirtualCompanyEmployee): 'M' | 'F' => {
  if (emp.bodyGender === 'F' || emp.bodyGender === 'M') return emp.bodyGender;
  if (emp.avatarGlbUrl?.includes('brunette.glb')) return 'F';
  if (emp.avatarGlbUrl?.includes('avatarsdk.glb')) return 'M';
  if (emp.id === 'customer_support_sales' || emp.id === 'whatsapp_quote_specialist') return 'F';
  const tokens = `${emp.customNameAr} ${emp.customNameTr}`
    .toLowerCase()
    .split(/[\s()،,.\-_]+/)
    .filter(Boolean);
  if (tokens.some((t) => FEMALE_EXACT_NAMES.has(t))) {
    return 'F';
  }
  return 'M';
};

export interface PrintMaterialItem {
  id: string;
  nameAr: string;
  nameTr: string;
  category: 'paper' | 'roll' | 'rigid' | 'ink' | 'steel_led' | 'packaging';
  qty: number;
  minQty: number;
  unitAr: string;
  unitTr: string;
  machineRef: string;
}

export interface SiteImprovementProposal {
  id: string;
  agentNameAr: string;
  category: 'seo' | 'code' | 'ux' | 'reels' | 'pricing';
  priority: 'P0' | 'P1' | 'P2';
  titleAr: string;
  detailAr: string;
  createdAt: string;
  applied?: boolean;
}

export interface InternalChatMessage {
  id: string;
  senderId: string;
  senderNameAr: string;
  senderRoleAr: string;
  department: DepartmentId | 'ceo';
  textAr: string;
  textTr: string;
  timestamp: string;
  linkedTab?: string;
}

export interface ApprovalItem {
  id: string;
  agentId: string;
  agentNameAr: string;
  category: 'expense' | 'leave' | 'order' | 'machine_maintenance' | 'campaign_budget';
  titleAr: string;
  titleTr: string;
  detailAr: string;
  outOfScope?: boolean;
  reasonAr?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  concreteAction?: {
    actionType: string;
    targetId: string;
    targetTitle: string;
    summaryAr: string;
    payload: Record<string, any>;
  };
}

// Actions that ALWAYS require explicit CEO approval (financial, coupons, margin changes)
const CEO_ALWAYS_APPROVAL_ACTIONS = new Set<string>([
  'create_promo_coupon',
  'flag_financial_margin',
]);

interface AdminAIVirtualCompanyProps {
  lang: Lang;
  orders: Order[];
  products: Product[];
  complaints: Complaint[];
  supportMessages: SupportMessage[];
  contactMessages: ContactMessage[];
  coupons: Coupon[];
  currentUserEmail?: string;
  onNavigateToTab: (tab: string) => void;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

// =========================================================================
// 17 Lean, Profit & Customer-Focused Print, Signage, Materials & E-Commerce Specialists
// =========================================================================
const DEFAULT_VIRTUAL_EMPLOYEES: VirtualCompanyEmployee[] = [
  // --- PRODUCTION, PREPRESS, PRINTING, CUTTING, WELDING, MATERIALS & DELIVERY (8) ---
  {
    id: 'prepress_designer',
    customNameAr: 'مهند (تجهيز الطباعة CMYK)',
    customNameTr: 'Mühend (Baskı Öncesi / Grafik)',
    roleTitleAr: 'مصمم جرافيك ومونتاج ما قبل الطباعة (Prepress Master)',
    roleTitleTr: 'Grafik Tasarım & Baskı Öncesi (Prepress)',
    employeeType: 'ai_agent',
    bioNotesAr: 'خبير تجهيز ملفات الطباعة CMYK بدقة 300 DPI، ضبط هوامش القص Bleed، ومونتاج الكروت والعلب بدون هدر ورق.',
    externalWorkUrl: 'https://drive.google.com',
    externalWorkLabelAr: 'مجلد ملفات التصميم (Google Drive)',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-bezier-curve',
    avatarHairColor: '#1e293b',
    avatarShirtColor: '#0891b2',
    linkedAdminTab: 'print_files',
    linkedTabLabelAr: 'ملفات الطباعة والمونتاج',
    linkedTabLabelTr: 'Baskı Dosyaları & Montaj',
    place: 'workshop_floor',
    deskIndex: 0,
    machineType: 'prepress_rip',
    machineNameAr: '🖥️ محطة المونتاج وفحص الألوان (Prepress CMYK & RIP)',
    machineNameTr: '🖥️ Prepress CMYK & RIP İstasyonu',
    machineSpecsAr: 'فحص الدقة 300 DPI • هوامش القص Bleed • خطوط التكسير Vector • مطابقة ألوان CMYK',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة الطلب لمرحلة الطباعة بعد فحص CMYK فقط'],
    tasksAr: [
      'فحص ملفات العملاء قبل الطباعة (CMYK / 300 DPI / Bleed) لمنع أي هدر أو خطأ لوني',
      'تجهيز شيتات المونتاج (Imposition) للكروت والعلب وخطوط قص الليزر والـ CNC',
    ],
    tasksTr: ['Baskı öncesi CMYK, 300 DPI ve bıçak izi kontrolü'],
    quickPromptsAr: [
      'افحص الطلبات الجديدة وجهّز قائمة التحقق قبل الطباعة',
      'اقترح قوالب مونتاج سريعة لتقليل هدر الورق والأكريليك',
    ],
    totalTasksDone: 31,
  },
  {
    id: 'offset_print_operator',
    customNameAr: 'المعلم حسن (الأوفست)',
    customNameTr: 'Usta Hasan (Ofset Baskı)',
    roleTitleAr: 'معلم طباعة الأوفست والكروت والعلب (Offset Master)',
    roleTitleTr: '4 Renk Ofset Baskı Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-print',
    avatarHairColor: '#334155',
    avatarShirtColor: '#0284c7',
    linkedAdminTab: 'print_files',
    linkedTabLabelAr: 'خط طباعة الأوفست والورق',
    linkedTabLabelTr: 'Ofset Baskı Hattı',
    place: 'workshop_floor',
    deskIndex: 1,
    machineType: 'offset_press',
    machineNameAr: '🖨️ ماكينة الأوفست 4 ألوان (Heidelberg 4-Color Offset)',
    machineNameTr: '🖨️ Heidelberg 4 Renk Ofset Makinesi',
    machineSpecsAr: 'كروت فيزيت • بروشورات • منيو • علب تغليف • أكياس ورقية • سلفان ومقص ورق',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة طلبات الأوفست في خط الإنتاج فقط'],
    tasksAr: [
      'تشغيل ماكينة الأوفست 4 ألوان لطباعة الكروت والبروشورات والعلب بأعلى سرعة وثبات لوني',
      'متابعة السلفان (مطفي/لامع) ومقص الورق الهيدروليكي وتحديث حالة الطلبات للإنتاج',
    ],
    tasksTr: ['Kartvizit, broşür, kutu ofset baskı ve selefon/giyotin işlemleri'],
    quickPromptsAr: [
      'افحص طلبات الأوفست والكروت وحرّك الجاهز للإنتاج',
      'تحقق من رصيد ورق الكوشيه 350غ وأحبار الأوفست',
    ],
    totalTasksDone: 44,
  },
  {
    id: 'banner_uv_operator',
    customNameAr: 'المعلم بلال (البانر والـ UV)',
    customNameTr: 'Usta Bilal (Branda & UV)',
    roleTitleAr: 'معلم طباعة البانر والفينيل والـ UV (Large Format)',
    roleTitleTr: '3.20m Branda, Folyo & UV Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-scroll',
    avatarHairColor: '#1e1b4b',
    avatarShirtColor: '#2563eb',
    linkedAdminTab: 'kanban',
    linkedTabLabelAr: 'لوحة إنتاج البانر والـ UV',
    linkedTabLabelTr: 'Branda & UV Üretim Panosu',
    place: 'workshop_floor',
    deskIndex: 2,
    machineType: 'banner_uv_printer',
    machineNameAr: '🎞️ طابعة البانر 3.20م وطابعة الـ UV المسطحة',
    machineNameTr: '🎞️ 3.20m Branda & Flatbed UV Makinesi',
    machineSpecsAr: 'بانر 440غ • فينيل لاصق • ون واي فيجن • طباعة UV مباشرة على الأكريليك والخشب والمعدن',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة طلبات البانر والـ UV في خط الإنتاج فقط'],
    tasksAr: [
      'طباعة رولات البانر والفينيل والستيكر اللاصق والـ One-Way Vision بـ 3.20 متر',
      'الطباعة المباشرة بالـ UV وكبس الحلقات واللحام الحراري للوحات السريعة',
    ],
    tasksTr: ['3.20m branda, folyo, sticker ve UV baskı üretimi'],
    quickPromptsAr: [
      'جهّز طلبات البانر والفينيل والستيكرات للطباعة الآن',
      'افحص رولات البانر 440غ والفينيل وأحبار الـ UV',
    ],
    totalTasksDone: 39,
  },
  {
    id: 'uv_dtf_operator',
    customNameAr: 'المعلم سامر (UV و UV-DTF)',
    customNameTr: 'Usta Samer (UV & UV-DTF)',
    roleTitleAr: 'معلم طابعة UV Flatbed والـ UV-DTF والهدايا',
    roleTitleTr: 'Flatbed UV & UV-DTF Baskı Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-wand-magic-sparkles',
    avatarHairColor: '#312e81',
    avatarShirtColor: '#7c3aed',
    linkedAdminTab: 'kanban',
    linkedTabLabelAr: 'خط إنتاج UV و UV-DTF',
    linkedTabLabelTr: 'UV & UV-DTF Üretim',
    place: 'workshop_floor',
    deskIndex: 8,
    machineType: 'uv_dtf_printer',
    machineNameAr: '✨ طابعة UV Flatbed + UV-DTF AB Film (CMYK+W+Varnish)',
    machineNameTr: '✨ UV Flatbed & UV-DTF AB Film Makinesi',
    machineSpecsAr: 'ستيكر بارز UV-DTF • طباعة مباشرة على الأكريليك والزجاج والمعدن والكاسات والأقلام والدروع والهدايا',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تجهيز وتحديث طلبات الـ UV والـ UV-DTF والهدايا الدعائية'],
    tasksAr: [
      'تشغيل طابعة UV Flatbed والـ UV-DTF لطباعة الاستيكر البارز (Crystal Transfer) والهدايا والأكريليك',
      'ضبط طبقة الحبر الأبيض والورنيش اللامع (Spot UV / Varnish) وتجهيز ملفات الإنتاج',
    ],
    tasksTr: ['UV Flatbed, UV-DTF AB Film, promosyon ve plaket baskısı'],
    quickPromptsAr: [
      'جهّز طلبات الـ UV والـ UV-DTF والهدايا الدعائية للطباعة',
      'افحص رصيد أفلام UV-DTF AB وأحبار الأبيض والورنيش',
    ],
    totalTasksDone: 28,
  },
  {
    id: 'dtf_heatpress_operator',
    customNameAr: 'المعلم حسام (DTF والمكبس)',
    customNameTr: 'Usta Hüsam (DTF & Pres)',
    roleTitleAr: 'معلم طباعة DTF للأقمشة والمكبس الحراري',
    roleTitleTr: 'Tekstil DTF & Transfer Pres Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-shirt',
    avatarHairColor: '#1f2937',
    avatarShirtColor: '#ea580c',
    linkedAdminTab: 'kanban',
    linkedTabLabelAr: 'خط طباعة DTF والتيشيرتات',
    linkedTabLabelTr: 'DTF & Tekstil Baskı',
    place: 'workshop_floor',
    deskIndex: 9,
    machineType: 'dtf_heatpress',
    machineNameAr: '👕 خط DTF 60cm + مجفف البودرة + مكبس حراري مزدوج',
    machineNameTr: '👕 60cm DTF + Tozlama Fırını + Çiftli Transfer Pres',
    machineSpecsAr: 'طباعة DTF على التيشيرتات • اليونيفورم • الهوديز • القبعات • الحقائب القماشية • كبس حراري عالي الثبات',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تجهيز طلبات طباعة DTF والملابس الدعائية واليونيفورم'],
    tasksAr: [
      'طباعة أفلام DTF بحبر CMYK+White مع رش وتجفيف البودرة الحرارية TPU بدقة',
      'كبس التيشيرتات ويونيفورم الشركات والقبعات والأكياس القماشية على المكبس الحراري الهيدروليكي',
    ],
    tasksTr: ['Tişört, iş kıyafeti, şapka ve bez çanta DTF baskı ve pres'],
    quickPromptsAr: [
      'جهّز طلبات طباعة DTF والتيشيرتات واليونيفورم الآن',
      'تحقق من رصيد رولات DTF والبودرة اللاصقة والحبر الأبيض',
    ],
    totalTasksDone: 24,
  },
  {
    id: 'plotter_laminator_operator',
    customNameAr: 'المعلم نبيل (بلوتر وسلفان)',
    customNameTr: 'Usta Nebil (Plotter & Laminasyon)',
    roleTitleAr: 'معلم الكتر بلوتر قص الفينيل واللامينيتور',
    roleTitleTr: 'Folyo Kesim Plotter & Laminasyon Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-scissors',
    avatarHairColor: '#292524',
    avatarShirtColor: '#0d9488',
    linkedAdminTab: 'print_files',
    linkedTabLabelAr: 'قسم القص البلوتر والسلفان',
    linkedTabLabelTr: 'Plotter Kesim & Laminasyon',
    place: 'workshop_floor',
    deskIndex: 10,
    machineType: 'plotter_laminator',
    machineNameAr: '✂️ كتر بلوتر 160سم (Die-Cut) + ماكينة لامينيتور حراري',
    machineNameTr: '✂️ 160cm Optik Gözlü Plotter & Sıcak Laminasyon',
    machineSpecsAr: 'قص ستيكرات Die-Cut بالعين السحرية • فينيل زجاج وسيارات • سلفان حراري مات/لامع لحماية اللوحات',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تجهيز وتفريغ قص الاستيكرات والفينيل والتغليف الحراري'],
    tasksAr: [
      'تشغيل الكتر بلوتر بالعين الضوئية لقص الاستيكرات والملصقات وفينيل السيارات والواجهات',
      'تغليف اللوحات والمطبوعات باللامينيتور الحراري (مات/لامع) لحماية الألوان من الشمس والخدش',
    ],
    tasksTr: ['Optik gözlü etiket kesim, folyo ayıklama ve laminasyon'],
    quickPromptsAr: [
      'جهّز ملفات قص الستيكر والفينيل على الكتر بلوتر الآن',
      'افحص رصيد رولات الفينيل والسلفان الحراري',
    ],
    totalTasksDone: 22,
  },
  {
    id: 'legal_counsel',
    customNameAr: 'أ. وليد (المستشار القانوني)',
    customNameTr: 'Av. Velid (Hukuk Müşaviri)',
    roleTitleAr: 'المستشار القانوني والمحامي (العقود و KVKK)',
    roleTitleTr: 'Hukuk Müşaviri & Sözleşme Uzmanı (KVKK)',
    department: 'executive',
    departmentNameAr: 'الإدارة العليا والقانونية',
    departmentNameTr: 'Üst Yönetim & Hukuk',
    icon: 'fa-scale-balanced',
    avatarHairColor: '#334155',
    avatarShirtColor: '#b45309',
    linkedAdminTab: 'system_settings',
    linkedTabLabelAr: 'العقود والسياسات والـ KVKK',
    linkedTabLabelTr: 'Sözleşmeler & KVKK Ayarları',
    place: 'workspace',
    deskIndex: 3,
    status: 'working',
    autoExecute: false,
    allowedActions: ['create_site_proposal'],
    permissionsLabelAr: ['صياغة العقود ومراجعة سياسات KVKK وحماية الشركة قانونياً (بموافقة الـ CEO)'],
    tasksAr: [
      'صياغة عقود توريد وتركيب اللوحات الإعلانية والشروط التجارية لحماية حقوق شركة علاء ريكلام',
      'تدقيق الامتثال لقانون حماية البيانات التركي KVKK / GDPR وسياسات الاسترجاع والضمان والفواتير',
    ],
    tasksTr: ['Ticari sözleşmeler, montaj taahhütnameleri ve KVKK uyumluluğu'],
    quickPromptsAr: [
      'صُغ لي عقد توريد وتركيب لوحة إعلانية جاهز للتوقيع مع عميل شركة',
      'راجع شروط الاستخدام وسياسة الخصوصية KVKK والضمان في الموقع',
      'جهّز نص إخلاء مسؤولية قانونية لملفات الطباعة المرسلة من العملاء',
    ],
    totalTasksDone: 16,
  },
  {
    id: 'laser_cutter_operator',
    customNameAr: 'الأسطى مراد (الليزر والأكريليك)',
    customNameTr: 'Usta Murat (Lazer & Pleksi)',
    roleTitleAr: 'معلم قص الليزر والأكريليك وحروف الـ LED',
    roleTitleTr: 'Lazer Kesim & Pleksi Kutu Harf Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-bolt',
    avatarHairColor: '#0f172a',
    avatarShirtColor: '#dc2626',
    linkedAdminTab: 'manufacturing',
    linkedTabLabelAr: 'خط الليزر والأكريليك والـ LED',
    linkedTabLabelTr: 'Lazer & Pleksi Kutu Harf Hattı',
    place: 'workshop_floor',
    deskIndex: 3,
    machineType: 'laser_cutter',
    machineNameAr: '⚡ ماكينة قص وحفر الليزر (CO2 & Fiber Laser)',
    machineNameTr: '⚡ CO2 & Fiber Lazer Kesim Makinesi',
    machineSpecsAr: 'قص أكريليك بليكسي 3-10مم • تجميع حروف بارزة مضيئة LED • حفر دروع وميداليات',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة طلبات الليزر والأكريليك في الورشة فقط'],
    tasksAr: [
      'قص ألواح الأكريليك (Pleksi) بدقة ليزرية وتشكيل وتجميع الحروف البارزة المضيئة',
      'توزيع وتوصيل شرائط الـ LED 12V واختبار الإضاءة قبل تسليم اللوحة',
    ],
    tasksTr: ['Pleksi lazer kesim, kutu harf yapımı ve 12V LED montajı'],
    quickPromptsAr: [
      'راجع طلبات الحروف البارزة والأكريليك وابدأ القص',
      'افحص رصيد ألواح البليكسي وشرائط الـ LED 12V',
    ],
    totalTasksDone: 34,
  },
  {
    id: 'cnc_router_operator',
    customNameAr: 'الأسطى كمال (روتر CNC)',
    customNameTr: 'Usta Kemal (CNC Router)',
    roleTitleAr: 'معلم روتر الـ CNC والألكوبوند والفوركس',
    roleTitleTr: '200x400 CNC Router & Kompozit Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-gears',
    avatarHairColor: '#3f2e21',
    avatarShirtColor: '#d97706',
    linkedAdminTab: 'manufacturing',
    linkedTabLabelAr: 'خط روتر الـ CNC والألكوبوند',
    linkedTabLabelTr: 'CNC Router & Kompozit Hattı',
    place: 'workshop_floor',
    deskIndex: 4,
    machineType: 'cnc_router',
    machineNameAr: '⚙️ ماكينة روتر الـ CNC العملاقة (200×400 cm)',
    machineNameTr: '⚙️ 200x400 cm CNC Router',
    machineSpecsAr: 'تفريز وقص ألكوبوند (Kompozit) • مجاري ثني V-Groove • فوركس Dekota وخشب وألمنيوم',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة طلبات روتر CNC والألكوبوند فقط'],
    tasksAr: [
      'قص وتفريز ألواح الألكوبوند (Kompozit) لواجهات المحلات مع تقليل الهدر (Nesting)',
      'قص الفوركس (Dekota) والخشب والألمنيوم وتجهيز القطع لورشة الحدادة',
    ],
    tasksTr: ['Kompozit derz açma, CNC kesim ve fire azaltma'],
    quickPromptsAr: [
      'افحص طلبات الألكوبوند والفوركس وجهّز مخطط القص',
      'تحقق من رصيد ألواح الألكوبوند وريش الـ CNC',
    ],
    totalTasksDone: 28,
  },
  {
    id: 'blacksmith_welder',
    customNameAr: 'الأسطى أبو محمود (الحدادة والتركيب)',
    customNameTr: 'Usta Ebu Mahmut (Demir & Montaj)',
    roleTitleAr: 'معلم الحدادة واللحام والشاسيهات والتركيب الميداني',
    roleTitleTr: 'Demir Karkas, Kaynak & Montaj Ustası',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-fire-flame-curved',
    avatarHairColor: '#1c1917',
    avatarShirtColor: '#ea580c',
    linkedAdminTab: 'manufacturing',
    linkedTabLabelAr: 'ورشة الحدادة والشاسيهات',
    linkedTabLabelTr: 'Demir Karkas & Montaj',
    place: 'workshop_floor',
    deskIndex: 5,
    machineType: 'blacksmith_welding',
    machineNameAr: '🔥 ورشة الحدادة واللحام MIG وتفصيل الشاسيهات',
    machineNameTr: '🔥 Demir Doğrama & Gazaltı Kaynak',
    machineSpecsAr: 'تيوبات حديد 40×40 • شاسيهات لوحات وتوتيم • جلخ ودهان Antipas • تركيب ميداني',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة شاسيهات الحديد والتركيب الميداني فقط'],
    tasksAr: [
      'قص ولحام شاسيهات الحديد (Kutu Profil) للوحات الإعلانية والأبراج ودهان الأساس Antipas',
      'تلبيس الألكوبوند وشد البانر وتجهيز اللوحة للشحن أو التركيب الميداني',
    ],
    tasksTr: ['Tabela karkas imalatı, gazaltı kaynak, antipas ve montaj'],
    quickPromptsAr: [
      'افحص طلبات اللوحات الحديدية والتوتيم وجهز الشاسيهات',
      'تأكد من مخزون تيوبات الحديد 40×40 ودهان Antipas',
    ],
    totalTasksDone: 26,
  },
  {
    id: 'materials_warehouse_master',
    customNameAr: 'أبو خالد (مستودع الخامات والتغليف)',
    customNameTr: 'Ebu Halit (Malzeme & Paketleme)',
    roleTitleAr: 'أمين مستودع مواد الطباعة والتغليف والشحن',
    roleTitleTr: 'Baskı Malzemeleri, Depo & Kargo Sorumlusu',
    department: 'workshop_machines',
    departmentNameAr: 'صالة المطبعة والإنتاج والمواد',
    departmentNameTr: 'Matbaa, Üretim & Malzeme',
    icon: 'fa-boxes-stacked',
    avatarHairColor: '#44403c',
    avatarShirtColor: '#0f766e',
    linkedAdminTab: 'orders',
    linkedTabLabelAr: 'المخزون والتغليف والشحن',
    linkedTabLabelTr: 'Stok, Paketleme & Kargo',
    place: 'workshop_floor',
    deskIndex: 6,
    machineType: 'materials_warehouse',
    machineNameAr: '📦 مستودع خامات الطباعة ومنصة التغليف والشحن',
    machineNameTr: '📦 Malzeme Deposu & Kargo İstasyonu',
    machineSpecsAr: 'ورق كوشيه • سلفان • رولات بانر وفينيل • أكريليك وألكوبوند • أحبار • كراتين شحن Kargo',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status', 'update_material_stock'],
    permissionsLabelAr: ['تجهيز الشحن', 'تسجيل سحب استهلاك يومي للخامات (≤5 وحدات — التوريد والشراء يرجع للـ CEO)'],
    tasksAr: [
      'مراقبة مخزون مواد الطباعة والورشة وإصدار تنبيهات فورية قبل نفاد أي خامة',
      'تغليف الطلبات الجاهزة وتجهيز بوليصات الشحن السريع لجميع ولايات تركيا',
    ],
    tasksTr: ['Sarf malzeme stok takibi, eksik bildirimi ve kargo paketleme'],
    quickPromptsAr: [
      'اعمل جرد كامل لمواد الطباعة ونبهني على أي خامة قريبة من النفاد',
      'افحص الطلبات الجاهزة للتغليف والشحن اليوم',
    ],
    totalTasksDone: 37,
  },

  // --- MANAGEMENT, OPERATIONS, FINANCE, MARKETING, SEO, TECH & SUPPORT (8) ---
  {
    id: 'general_manager',
    customNameAr: 'رامي (المدير العام والمبيعات)',
    customNameTr: 'Rami (Genel Müdür & Satış)',
    roleTitleAr: 'المدير العام ومسؤول التسعير وإغلاق الصفقات',
    roleTitleTr: 'Genel Müdür & Teklif/Satış',
    department: 'executive',
    departmentNameAr: 'الإدارة والعمليات والمالية',
    departmentNameTr: 'Yönetim & Operasyon',
    icon: 'fa-user-tie',
    avatarHairColor: '#1e293b',
    avatarShirtColor: '#ea580c',
    linkedAdminTab: 'dashboard',
    linkedTabLabelAr: 'لوحة القيادة الرئيسية',
    linkedTabLabelTr: 'Ana Yönetim Paneli',
    place: 'workspace',
    deskIndex: 0,
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status', 'manage_site_faq', 'propose_site_improvement'],
    permissionsLabelAr: ['تنسيق الطلبات وتعديل الأسئلة الشائعة ومقترحات التطوير', 'القرارات المالية والخصومات ترجع للـ CEO أولاً'],
    tasksAr: [
      'توزيع المهام بين المكتب والورشة وضمان أسرع وقت تسليم وأعلى هامش ربح',
      'تجهيز عروض الأسعار الاحترافية وإغلاق صفقات اللوحات والمطبوعات التجارية',
    ],
    tasksTr: ['Tüm birimlerin koordinasyonu, hızlı fiyat teklifi ve kâr yönetimi'],
    quickPromptsAr: [
      'أعطني ملخصاً تنفيذياً سريعاً عن وضع المتجر والطلبات والأرباح اليوم',
      'وزّع أولويات الفريق اليوم لزيادة المبيعات وسرعة الإنتاج',
    ],
    totalTasksDone: 42,
  },
  {
    id: 'coo_operations',
    customNameAr: 'عمر (مدير العمليات والطلبات)',
    customNameTr: 'Ömer (Operasyon & Sipariş)',
    roleTitleAr: 'مدير العمليات وجدولة الطلبات (COO)',
    roleTitleTr: 'Operasyon & Sipariş Koordinatörü',
    department: 'executive',
    departmentNameAr: 'الإدارة والعمليات والمالية',
    departmentNameTr: 'Yönetim & Operasyon',
    icon: 'fa-diagram-project',
    avatarHairColor: '#0f172a',
    avatarShirtColor: '#b45309',
    linkedAdminTab: 'orders',
    linkedTabLabelAr: 'إدارة الطلبات الحية',
    linkedTabLabelTr: 'Canlı Sipariş Yönetimi',
    place: 'workspace',
    deskIndex: 1,
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['جدولة وتحريك مراحل الطلبات بين المكائن فقط'],
    tasksAr: [
      'استلام طلبات المتجر الحية وتوجيه كل طلب فوراً للماكينة المختصة',
      'تحريك حالات الطلبات (مراجعة ← إنتاج ← تغليف ← شحن) دون أي تأخير',
    ],
    tasksTr: ['Siparişleri ilgili makinelere yönlendirme ve teslimat takibi'],
    quickPromptsAr: [
      'افحص جميع الطلبات النشطة وحرّك الطلبات الجاهزة للمرحلة التالية',
      'ما هي الطلبات المستعجلة اليوم وأي ماكينة عليها ضغط؟',
    ],
    totalTasksDone: 48,
  },
  {
    id: 'accountant_cfo',
    customNameAr: 'سامي (المالية والمحاسبة)',
    customNameTr: 'Sami (Finans & Muhasebe)',
    roleTitleAr: 'المدير المالي والمحاسب وحماية الأرباح (CFO)',
    roleTitleTr: 'CFO, Mali İşler & Kârlılık',
    department: 'finance_hr_support',
    departmentNameAr: 'الإدارة والعمليات والمالية',
    departmentNameTr: 'Finans & Muhasebe',
    icon: 'fa-sack-dollar',
    avatarHairColor: '#334155',
    avatarShirtColor: '#059669',
    linkedAdminTab: 'financial_reports',
    linkedTabLabelAr: 'التقارير المالية والفواتير',
    linkedTabLabelTr: 'Finansal Raporlar & Fatura',
    place: 'workspace',
    deskIndex: 2,
    status: 'working',
    autoExecute: true,
    allowedActions: ['propose_site_improvement'],
    permissionsLabelAr: ['إعداد التقارير المالية والتنبيهات', 'تعديل الأسعار أو الهوامش أو المصاريف يرجع للـ CEO أولاً'],
    tasksAr: [
      'مراجعة هوامش الربح وتكاليف الخامات (costPriceTRY) مقابل سعر الصرف USD/EUR',
      'متابعة الفواتير الضريبية (KDV) وتدقيق أي منتج بهامش ربح منخفض',
    ],
    tasksTr: ['Kâr marjı koruma, döviz kuru analizi ve e-fatura takibi'],
    quickPromptsAr: [
      'دقق أسعار المنتجات في الكتالوج ونبهني لأي منتج هامش ربحه ضعيف',
      'احسب ملخص الإيرادات والمصروفات المتوقعة لطلبات اليوم',
    ],
    totalTasksDone: 35,
  },
  {
    id: 'seo_copywriter',
    customNameAr: 'أحمد (خبير الـ SEO والمحتوى)',
    customNameTr: 'Ahmet (SEO & İçerik Yazarı)',
    roleTitleAr: 'خبير الـ SEO وكتابة أوصاف المنتجات (عربي/تركي)',
    roleTitleTr: 'SEO Uzmanı & Ürün İçerik Yazarı',
    department: 'marketing',
    departmentNameAr: 'التسويق والنمو والإبداع',
    departmentNameTr: 'Pazarlama & SEO',
    icon: 'fa-pen-nib',
    avatarHairColor: '#1f2937',
    avatarShirtColor: '#0d9488',
    linkedAdminTab: 'products',
    linkedTabLabelAr: 'المنتجات وتحسين الـ SEO',
    linkedTabLabelTr: 'Ürünler & SEO Yönetimi',
    place: 'workspace',
    deskIndex: 3,
    status: 'working',
    autoExecute: true,
    allowedActions: ['enrich_product_seo', 'manage_site_faq', 'propose_site_improvement'],
    permissionsLabelAr: ['تحسين SEO وأوصاف المنتجات', 'إضافة وتعديل الأسئلة الشائعة في الموقع'],
    tasksAr: [
      'تحسين عناوين وأوصاف الـ SEO والشارات التسويقية للمنتجات الحقيقية في Firestore تلقائياً',
      'إضافة وتعديل الأسئلة الشائعة حسب منتجات المطبعة بالعربية والتركية مباشرة على الموقع',
    ],
    tasksTr: ['Ürün SEO başlık/açıklama optimizasyonu ve SSS içerik yönetimi'],
    quickPromptsAr: [
      'حسّن الـ SEO والأوصاف والشارات للمنتجات التي ينقصها SEO الآن',
      'راجع الأسئلة الشائعة بالموقع وأضف سؤالاً جديداً يوضح مزايا طباعة اللوحات المضيئة والستيكرات',
    ],
    totalTasksDone: 52,
  },
  {
    id: 'growth_media_buyer',
    customNameAr: 'كريم (النمو والإعلانات)',
    customNameTr: 'Kerim (Büyüme & Reklam)',
    roleTitleAr: 'مدير النمو والإعلانات الممولة والكوبونات',
    roleTitleTr: 'Büyüme, Meta/Google Ads & Kuponlar',
    department: 'marketing',
    departmentNameAr: 'التسويق والنمو والإبداع',
    departmentNameTr: 'Pazarlama & SEO',
    icon: 'fa-chart-line',
    avatarHairColor: '#312e81',
    avatarShirtColor: '#db2777',
    linkedAdminTab: 'coupons',
    linkedTabLabelAr: 'الكوبونات وحملات النمو',
    linkedTabLabelTr: 'Kuponlar & Büyüme Kampanyaları',
    place: 'workspace',
    deskIndex: 4,
    status: 'working',
    autoExecute: true,
    allowedActions: ['propose_site_improvement'],
    permissionsLabelAr: ['تخطيط الحملات الإعلانية', 'إنشاء الكوبونات أو الخصومات أو الميزانيات يرجع للـ CEO أولاً'],
    tasksAr: [
      'إنشاء كوبونات وعروض ذكية لجلب طلبات جديدة فوراً عند هدوء المبيعات',
      'تخطيط حملات Meta Ads و Google Ads لمحلات مرسين وتركيا بأعلى عائد ROAS',
    ],
    tasksTr: ['Yüksek ROAS reklam kampanyaları ve promosyon kupon stratejileri'],
    quickPromptsAr: [
      'أنشئ كوبون خصم ذكي جديد لتحفيز الطلبات اليوم',
      'اقترح حملة إعلانية سريعة للمطاعم والمحلات الجديدة في مرسين',
    ],
    totalTasksDone: 29,
  },
  {
    id: 'video_reels_creator',
    customNameAr: 'زياد (صانع الـ Reels والإبداع)',
    customNameTr: 'Ziyad (Reels & Kreatif)',
    roleTitleAr: 'المونتير وصانع محتوى الـ Reels ومعرض الأعمال',
    roleTitleTr: 'Video Editör & Reels İçerik Üreticisi',
    department: 'marketing',
    departmentNameAr: 'التسويق والنمو والإبداع',
    departmentNameTr: 'Pazarlama & SEO',
    icon: 'fa-clapperboard',
    avatarHairColor: '#581c87',
    avatarShirtColor: '#7c3aed',
    linkedAdminTab: 'portfolio',
    linkedTabLabelAr: 'معرض الأعمال والـ Reels',
    linkedTabLabelTr: 'Portfolyo & Reels Vitrin',
    place: 'workspace',
    deskIndex: 5,
    status: 'working',
    autoExecute: true,
    allowedActions: ['propose_site_improvement'],
    permissionsLabelAr: ['تأليف سيناريوهات الـ Reels وأفكار معرض الأعمال فقط'],
    tasksAr: [
      'كتابة سيناريوهات Reels و TikTok إبداعية توثق قص الليزر والـ CNC وتركيب اللوحات المضيئة',
      'تطوير أفكار بصرية مبتكرة تبرز قوة المصنع وتجذب زبائن الشركات',
    ],
    tasksTr: ['Atölye, lazer/CNC ve tabela montajı için viral Reels senaryoları'],
    quickPromptsAr: [
      'اكتب لي 3 أفكار وسيناريوهات Reels قصيرة نصورها اليوم داخل المطبعة والورشة',
      'اقترح تحسينات إبداعية لمعرض أعمال اللوحات الإعلانية',
    ],
    totalTasksDone: 24,
  },
  {
    id: 'web_engineer',
    customNameAr: 'طارق (مهندس وتطوير الموقع)',
    customNameTr: 'Tarık (Web & Sistem Mühendisi)',
    roleTitleAr: 'مهندس الموقع وتطوير المتجر وفحص الأخطاء',
    roleTitleTr: 'Full-Stack Web & Performans Mühendisi',
    department: 'technology',
    departmentNameAr: 'التكنولوجيا وتطوير الموقع',
    departmentNameTr: 'Teknoloji & Geliştirme',
    icon: 'fa-code',
    avatarHairColor: '#0f172a',
    avatarShirtColor: '#2563eb',
    linkedAdminTab: 'system_logs',
    linkedTabLabelAr: 'سجل الأخطاء والمراقبة',
    linkedTabLabelTr: 'Hata Kayıtları & Performans',
    place: 'workspace',
    deskIndex: 6,
    status: 'working',
    autoExecute: true,
    allowedActions: ['propose_site_improvement'],
    permissionsLabelAr: ['فحص الأخطاء واقتراح تحسينات الكود/UX فقط'],
    tasksAr: [
      'مراقبة أخطاء المتجر وسرعة التحميل واقتراح تحسينات كود وتجربة مستخدم (UX) حقيقية',
      'العمل المستمر في أوقات الفراغ على رفع معدل تحويل الزوار إلى طلبات',
    ],
    tasksTr: ['Hata takibi, hız optimizasyonu ve dönüşüm artırıcı kod önerileri'],
    quickPromptsAr: [
      'افحص الموقع واقترح 3 تحسينات برمجية وتجربة مستخدم ترفع المبيعات فوراً',
      'تحقق من استقرار السيرفر وسجل الأخطاء الآن',
    ],
    totalTasksDone: 33,
  },
  {
    id: 'customer_support_sales',
    customNameAr: 'سارة (خدمة العملاء والمبيعات)',
    customNameTr: 'Sara (Müşteri Destek & Satış)',
    roleTitleAr: 'خدمة العملاء والرد الفوري على الرسائل والشكاوى',
    roleTitleTr: 'Müşteri Destek & WhatsApp Satış',
    employeeType: 'ai_agent',
    bioNotesAr: 'مسؤولة عن إسعاد العملاء، الرد السريع على تذاكر الدعم والشكاوى بلطف واحترافية، ومتابعة الطلبات حتى الرضا التام.',
    externalWorkUrl: 'https://web.whatsapp.com',
    externalWorkLabelAr: 'واتساب خدمة العملاء',
    department: 'finance_hr_support',
    departmentNameAr: 'الإدارة والعمليات والمالية',
    departmentNameTr: 'Müşteri Destek',
    icon: 'fa-headset',
    bodyGender: 'F',
    avatarGlbUrl: '/avatars/brunette.glb',
    facePhotoUrl: '/avatars/real_face_79.png',
    outfitPhotoUrl: '/avatars/real_outfit_79.png',
    fullPhotoUrl: '/assets/aistudio/Screenshot_79_ec7ba85a.png',
    faceCropVersion: 3,
    faceShape: 'oval_slim',
    skinTone: '#f5d6c3',
    avatarHairColor: '#141110',
    avatarShirtColor: '#949599',
    hairStyle: 'bun',
    outfitStyle: 'dress',
    bodyShape: 'slim_feminine',
    lipColor: '#d91b26',
    showGlasses: false,
    showEarrings: true,
    linkedAdminTab: 'messages',
    linkedTabLabelAr: 'الرسائل وتذاكر الشكاوى',
    linkedTabLabelTr: 'Mesajlar & Destek Talepleri',
    place: 'workspace',
    deskIndex: 7,
    status: 'working',
    autoExecute: true,
    allowedActions: ['reply_complaint', 'reply_support_ticket', 'manage_site_faq'],
    permissionsLabelAr: ['الرد على تذاكر الدعم والشكاوى وتحديث الأسئلة الشائعة (التعويضات/الخصومات ترجع للـ CEO)'],
    tasksAr: [
      'الرد الفوري المحترف على جميع تذاكر الدعم وشكاوى العملاء المفتوحة في Firestore',
      'تحديث وإضافة الأسئلة الشائعة بناءً على أكثر استفسارات العملاء تكراراً',
    ],
    tasksTr: ['Açık şikayet ve destek mesajlarına anında çözüm ve SSS güncelleme'],
    quickPromptsAr: [
      'افحص الشكاوى وتذاكر الدعم المفتوحة ورد عليها بأسلوب احترافي الآن',
      'أضف سؤالاً شائعاً جديداً حول شحن اللوحات الإعلانية وأسعار الجملة للمطاعم',
    ],
    totalTasksDone: 46,
  },
  {
    id: 'whatsapp_quote_specialist',
    customNameAr: 'نور (الواتساب وعروض الأسعار)',
    customNameTr: 'Nur (WhatsApp & Hızlı Teklif)',
    roleTitleAr: 'منسّقة الواتساب وعروض الأسعار الفورية للعملاء',
    roleTitleTr: 'WhatsApp Müşteri & Hızlı Fiyat Teklifi',
    employeeType: 'ai_agent',
    bioNotesAr: 'تستقبل استفسارات الواتساب وتجهّز عروض أسعار سريعة ومقنعة لطلبات الطباعة واللوحات الإعلانية وتحوّل الزوار إلى عملاء دائمين.',
    externalWorkUrl: 'https://web.whatsapp.com',
    externalWorkLabelAr: 'واتساب بيزنس وعروض الأسعار',
    department: 'finance_hr_support',
    departmentNameAr: 'خدمة العملاء والمبيعات السريعة',
    departmentNameTr: 'WhatsApp Satış & Teklif',
    icon: 'fa-comments-dollar',
    bodyGender: 'F',
    avatarGlbUrl: '/avatars/brunette.glb',
    facePhotoUrl: '/avatars/real_face_79.png',
    outfitPhotoUrl: '/avatars/real_outfit_79.png',
    fullPhotoUrl: '/assets/aistudio/Screenshot_79_ec7ba85a.png',
    faceCropVersion: 3,
    faceShape: 'oval_slim',
    skinTone: '#f5d6c3',
    avatarHairColor: '#141110',
    avatarShirtColor: '#949599',
    hairStyle: 'bun',
    outfitStyle: 'dress',
    bodyShape: 'slim_feminine',
    lipColor: '#d91b26',
    showGlasses: false,
    showEarrings: true,
    linkedAdminTab: 'chats',
    linkedTabLabelAr: 'المحادثات وعروض الأسعار',
    linkedTabLabelTr: 'Canlı Sohbet & Teklifler',
    place: 'workspace',
    deskIndex: 8,
    status: 'working',
    autoExecute: true,
    allowedActions: ['reply_support_ticket', 'manage_site_faq', 'propose_site_improvement'],
    permissionsLabelAr: ['الرد على استفسارات الأسعار وتحديث الأسئلة الشائعة (الخصومات الخاصة ترجع للـ CEO)'],
    tasksAr: [
      'تجهيز ردود وعروض أسعار سريعة لعملاء الواتساب والموقع للوحات والكروت والبانر',
      'متابعة العملاء بعد إرسال عرض السعر لتأكيد الطلب وإرساله لخط الإنتاج',
    ],
    tasksTr: ['WhatsApp ve site müşterilerine hızlı fiyat teklifi ve sipariş takibi'],
    quickPromptsAr: [
      'جهّز رسالة عرض سعر احترافية لعميل يطلب لوحة مضيئة + 1000 كرت فيزيت',
      'اكتب رسائل متابعة للعملاء الذين سألوا عن السعر ولم يطلبوا بعد',
    ],
    totalTasksDone: 32,
  },
  {
    id: 'delivery_installation_lead',
    customNameAr: 'فادي (الشحن Kargo والتركيب)',
    customNameTr: 'Fadi (Kargo & Saha Montaj)',
    roleTitleAr: 'منسّق الشحن Kargo ومتابعة التركيب الميداني للعملاء',
    roleTitleTr: 'Kargo Takip & Saha Montaj Koordinatörü',
    employeeType: 'ai_agent',
    bioNotesAr: 'يتابع شحن الطلبات عبر Yurtiçi/Aras Kargo في كل ولايات تركيا وينسّق مواعيد تركيب اللوحات الإعلانية في مرسين مع العملاء.',
    externalWorkUrl: 'https://www.yurticikargo.com',
    externalWorkLabelAr: 'بوابة تتبع الشحن (Yurtiçi Kargo)',
    department: 'workshop_machines',
    departmentNameAr: 'الشحن والتوصيل والتركيب الميداني',
    departmentNameTr: 'Kargo & Saha Montaj',
    icon: 'fa-truck-fast',
    avatarHairColor: '#1e293b',
    avatarShirtColor: '#0284c7',
    linkedAdminTab: 'orders',
    linkedTabLabelAr: 'الطلبات وتحديث الشحن',
    linkedTabLabelTr: 'Sipariş & Kargo Takip',
    place: 'workshop_floor',
    deskIndex: 7,
    machineType: 'materials_warehouse',
    machineNameAr: '🚚 منصة الشحن السريع Kargo وجدولة التركيب الميداني',
    machineNameTr: '🚚 Hızlı Kargo & Saha Montaj Planlama',
    machineSpecsAr: 'بوليصات شحن لكل تركيا • تتبع التسليم • تنسيق مواعيد تركيب اللوحات في مرسين',
    status: 'working',
    autoExecute: true,
    allowedActions: ['advance_order_status'],
    permissionsLabelAr: ['تحديث حالة الشحن والتسليم للطلبات الجاهزة فقط'],
    tasksAr: [
      'متابعة الطلبات المغلفة وإصدار تنبيهات التسليم والشحن لجميع ولايات تركيا',
      'جدولة مواعيد التركيب الميداني للوحات الإعلانية والتواصل مع العميل قبل الوصول',
    ],
    tasksTr: ['Kargo çıkışlarını yönetme ve saha tabela montaj randevularını planlama'],
    quickPromptsAr: [
      'افحص الطلبات الجاهزة للشحن وحدّث حالتها إلى مرحلة التوصيل',
      'جهّز جدول التركيب الميداني ورسائل إشعار العملاء برقم الشحنة',
    ],
    totalTasksDone: 27,
  },
];

// Default off-site / external work links for the other specialists so every employee has a real live external tool link
const DEFAULT_EXTERNAL_LINKS_BY_ID: Record<string, { url: string; labelAr: string; bioAr: string }> = {
  offset_print_operator: {
    url: 'https://www.pantone.com/color-finder',
    labelAr: 'مرجع ألوان Pantone و CMYK',
    bioAr: 'معلم أوفست محترف مسؤول عن الكروت، البروشورات، المنيو، والعلب بأعلى دقة لونية وسرعة إنتاج.',
  },
  banner_uv_operator: {
    url: 'https://www.google.com/search?q=3.20m+banner+uv+print+profiles',
    labelAr: 'ملفات ألوان البانر والـ UV',
    bioAr: 'معلم طابعات الرول 3.20م والـ UV المسطحة للبانر والفينيل والستيكر والون واي فيجن.',
  },
  laser_cutter_operator: {
    url: 'https://www.makercase.com',
    labelAr: 'أدوات قوالب قص الليزر والأكريليك',
    bioAr: 'معلم قص وحفر الليزر وتفصيل الأكريليك (Pleksi) وتجميع الحروف البارزة المضيئة LED.',
  },
  cnc_router_operator: {
    url: 'https://deepnest.io',
    labelAr: 'أداة تقليل الهدر Nesting للـ CNC',
    bioAr: 'معلم روتر CNC 200x400 لقص وتفريز الألكوبوند والفوركس والخشب بأقل نسبة هدر خامات.',
  },
  blacksmith_welder: {
    url: 'https://maps.google.com/?q=Mersin',
    labelAr: 'خريطة مواقع التركيب الميداني (مرسين)',
    bioAr: 'معلم الحدادة واللحام وتفصيل شاسيهات الحديد للوحات الإعلانية والتوتيم والتركيب الميداني.',
  },
  materials_warehouse_master: {
    url: 'https://sheets.google.com',
    labelAr: 'جدول جرد الخامات والموردين',
    bioAr: 'أمين مستودع خامات الطباعة والقص والتغليف؛ يراقب الحدود الدنيا وينبه قبل النفاد.',
  },
  general_manager: {
    url: 'https://analytics.google.com',
    labelAr: 'لوحة الأداء والمؤشرات (Google Analytics)',
    bioAr: 'المدير العام المنسّق بين المكتب والورشة والمبيعات لحماية الأرباح وتسريع تسليم الطلبات.',
  },
  coo_operations: {
    url: 'https://trello.com',
    labelAr: 'لوحة جدولة العمليات اليومية',
    bioAr: 'مدير العمليات المسؤول عن توجيه كل طلب جديد إلى الماكينة المختصة دون أي تأخير.',
  },
  accountant_cfo: {
    url: 'https://earsivportal.efatura.gov.tr',
    labelAr: 'بوابة الفواتير الإلكترونية (e-Fatura GİB)',
    bioAr: 'المدير المالي والمحاسب؛ يحمي هوامش الربح، يراقب سعر الصرف USD/EUR، ويجهز الفواتير الضريبية KDV.',
  },
  seo_copywriter: {
    url: 'https://search.google.com/search-console',
    labelAr: 'Google Search Console (ترتيب البحث)',
    bioAr: 'خبير SEO وكتابة محتوى بيعي عربي/تركي لرفع ترتيب منتجات علاء ريكلام في الصفحة الأولى بـ Google.',
  },
  growth_media_buyer: {
    url: 'https://adsmanager.facebook.com',
    labelAr: 'مدير إعلانات Meta Ads Manager',
    bioAr: 'مدير النمو والإعلانات الممولة على Meta و Google لتحقيق أعلى عائد مبيعات (ROAS).',
  },
  video_reels_creator: {
    url: 'https://business.facebook.com/latest/home',
    labelAr: 'استوديو نشر Reels (Meta Business)',
    bioAr: 'صانع فيديوهات Reels و TikTok لتصوير قص الليزر واللوحات المضيئة داخل الورشة وجذب العملاء.',
  },
  web_engineer: {
    url: 'https://pagespeed.web.dev',
    labelAr: 'فحص سرعة وأداء الموقع (PageSpeed)',
    bioAr: 'مهندس المتجر المسؤول عن السرعة، إصلاح الأخطاء، واقتراح تحسينات UX لرفع المبيعات.',
  },
};

DEFAULT_VIRTUAL_EMPLOYEES.forEach((emp) => {
  const extra = DEFAULT_EXTERNAL_LINKS_BY_ID[emp.id];
  if (extra) {
    if (!emp.externalWorkUrl) emp.externalWorkUrl = extra.url;
    if (!emp.externalWorkLabelAr) emp.externalWorkLabelAr = extra.labelAr;
    if (!emp.bioNotesAr) emp.bioNotesAr = extra.bioAr;
  }
  if (!emp.employeeType) emp.employeeType = 'ai_agent';
});

// =========================================================================
// Real Printing, Signage & Workshop Materials Inventory
// =========================================================================
const DEFAULT_PRINT_MATERIALS: PrintMaterialItem[] = [
  { id: 'mat_couche_350', nameAr: 'ورق كوشيه 350غ (70×100) — كروت وبروشورات', nameTr: '350gr Kuşe Kağıt (70x100)', category: 'paper', qty: 42, minQty: 15, unitAr: 'رزمة', unitTr: 'paket', machineRef: 'offset_press' },
  { id: 'mat_lamination', nameAr: 'رولات سلفان مطفي ولامع (Selefon)', nameTr: 'Mat / Parlak Selefon Rulo', category: 'paper', qty: 9, minQty: 4, unitAr: 'رول', unitTr: 'rulo', machineRef: 'offset_press' },
  { id: 'mat_banner_440', nameAr: 'رول بانر فليكس 440غ (عرض 3.20م)', nameTr: '440gr Dökme Branda (3.20m)', category: 'roll', qty: 14, minQty: 5, unitAr: 'رول', unitTr: 'rulo', machineRef: 'banner_uv_printer' },
  { id: 'mat_vinyl_sticker', nameAr: 'رول فينيل لاصق ستيكر أبيض/شفاف (Folyo)', nameTr: 'Yapışkanlı Folyo / Sticker Rulo', category: 'roll', qty: 18, minQty: 6, unitAr: 'رول', unitTr: 'rulo', machineRef: 'banner_uv_printer' },
  { id: 'mat_ink_cmyk_uv', nameAr: 'أحبار CMYK أوفست وأحبار UV / Eco-Solvent', nameTr: 'Ofset CMYK & UV Mürekkep Seti', category: 'ink', qty: 11, minQty: 5, unitAr: 'طقم لتر', unitTr: 'litre set', machineRef: 'banner_uv_printer' },
  { id: 'mat_acrylic_pleksi', nameAr: 'ألواح أكريليك بليكسي 3مم و 5مم (Pleksi)', nameTr: '3mm / 5mm Pleksi Levha', category: 'rigid', qty: 24, minQty: 8, unitAr: 'لوح', unitTr: 'plaka', machineRef: 'laser_cutter' },
  { id: 'mat_alucobond', nameAr: 'ألواح ألكوبوند كومبوزيت (Alucobond 125×320)', nameTr: 'Kompozit Panel (Alucobond)', category: 'rigid', qty: 16, minQty: 6, unitAr: 'لوح', unitTr: 'plaka', machineRef: 'cnc_router' },
  { id: 'mat_led_modules', nameAr: 'شرائط LED 12V خارجي ضد الماء + محولات Trafo', nameTr: 'Su Geçirmez 12V Modül LED & Trafo', category: 'steel_led', qty: 65, minQty: 20, unitAr: 'باكيت', unitTr: 'paket', machineRef: 'laser_cutter' },
  { id: 'mat_steel_tubes', nameAr: 'تيوبات حديد 40×40مم + أسلاك لحام + دهان Antipas', nameTr: '40x40 Demir Profil & Antipas', category: 'steel_led', qty: 30, minQty: 10, unitAr: 'سيخ 6م', unitTr: 'boy (6m)', machineRef: 'blacksmith_welding' },
  { id: 'mat_uv_dtf_ab', nameAr: 'رول أفلام UV-DTF (AB Film) + ورنيش Varnish وحبر أبيض', nameTr: 'UV-DTF AB Film & Beyaz/Vernik', category: 'roll', qty: 12, minQty: 4, unitAr: 'طقم رول', unitTr: 'set rulo', machineRef: 'uv_dtf_printer' },
  { id: 'mat_dtf_film_powder', nameAr: 'رول DTF للأقمشة 60سم + بودرة TPU لاصقة + أحبار DTF', nameTr: '60cm Tekstil DTF Film & TPU Toz', category: 'roll', qty: 15, minQty: 5, unitAr: 'رول + كغ', unitTr: 'rulo + kg', machineRef: 'dtf_heatpress' },
  { id: 'mat_plotter_vinyl', nameAr: 'رولات فينيل بلوتر ألوان + سلفان حراري لامع/مات 160سم', nameTr: 'Kesim Folyosu & 160cm Laminasyon', category: 'roll', qty: 16, minQty: 5, unitAr: 'رول', unitTr: 'rulo', machineRef: 'plotter_laminator' },
  { id: 'mat_kargo_boxes', nameAr: 'كراتين تغليف وعلب شحن محمية (Kargo)', nameTr: 'Kargo Paketleme Kolileri', category: 'packaging', qty: 85, minQty: 25, unitAr: 'كرتونة', unitTr: 'koli', machineRef: 'materials_warehouse' },
];

const STORAGE_KEY_EMP = 'alaa_3d_hq_employees_v4';
const STORAGE_KEY_MAT = 'alaa_3d_hq_materials_v4';
const STORAGE_KEY_PROPOSALS = 'alaa_3d_hq_proposals_v4';
const STORAGE_KEY_CHAT = 'alaa_3d_hq_chat_v4';
const STORAGE_KEY_APPROVALS = 'alaa_3d_hq_approvals_v4';

// Detect which workshop machines are needed based on REAL active Firestore orders
function detectRequiredMachinesFromOrders(activeOrders: Order[]): Set<WorkshopMachineType> {
  const needed = new Set<WorkshopMachineType>();
  if (activeOrders.length === 0) return needed;

  // Whenever there is at least 1 active order, Prepress & Materials/Packaging are involved
  needed.add('prepress_rip');
  needed.add('materials_warehouse');

  let matchedSpecific = false;
  activeOrders.forEach((order) => {
    const textBlob = [
      order.notes || '',
      order.note || '',
      ...(Array.isArray(order.items)
        ? order.items.map((it: any) => `${it.nameAr || ''} ${it.nameTr || ''} ${it.name || ''} ${it.category || ''}`)
        : []),
    ]
      .join(' ')
      .toLowerCase();

    if (/كرت|كروت|بروشور|فلاير|منيو|علب|تغليف|كيس|ورق|أوفست|kartvizit|broşür|kutu|menu|matbaa/.test(textBlob)) {
      needed.add('offset_press');
      matchedSpecific = true;
    }
    if (/بانر|فليكس|يافط|سيار|رول|واجهة قماش|branda|mesh|one way/.test(textBlob)) {
      needed.add('banner_uv_printer');
      matchedSpecific = true;
    }
    if (/uv|يو في|uv-dtf|uv dtf|كريستال|بارز|هدية|هدايا|كأس|كوب|مج|درع|قلم|promosyon|plaket|kupa/.test(textBlob)) {
      needed.add('uv_dtf_printer');
      matchedSpecific = true;
    }
    if (/dtf|تيشيرت|تيشرت|قماش|يونيفورم|ملابس|هودي|قبعة|كاب|كبس|حراري|tişört|tekstil|forma|şapka|bez çanta/.test(textBlob)) {
      needed.add('dtf_heatpress');
      matchedSpecific = true;
    }
    if (/بلوتر|ستيكر|ملصق|فينيل|فويل|تغليف حراري|سلفان|لامينيتور|قص فينيل|plotter|folyo|etiket|sticker|laminasyon|selefon/.test(textBlob)) {
      needed.add('plotter_laminator');
      matchedSpecific = true;
    }
    if (/ليزر|أكريليك|اكريليك|بليكسي|حروف|بارز|مضيئ|مضيء|ليد|led|pleksi|lazer|kutu harf|neon/.test(textBlob)) {
      needed.add('laser_cutter');
      matchedSpecific = true;
    }
    if (/ألكوبوند|الكوبوند|كومبوزيت|فوركس|ديكوتا|cnc|خشب|kompozit|forex|dekota|router|alucobond/.test(textBlob)) {
      needed.add('cnc_router');
      matchedSpecific = true;
    }
    if (/لوح|شاسيه|حديد|توتيم|لحام|تركيب|برج|واجهة|tabela|karkas|totem|demir|montaj/.test(textBlob)) {
      needed.add('blacksmith_welding');
      matchedSpecific = true;
    }
  });

  // If orders exist without specific print keywords, engage core production lines (Offset + Banner + UV-DTF)
  if (!matchedSpecific) {
    needed.add('offset_press');
    needed.add('banner_uv_printer');
    needed.add('uv_dtf_printer');
  }
  return needed;
}

export const AdminAIVirtualCompany: React.FC<AdminAIVirtualCompanyProps> = ({
  lang,
  orders,
  products,
  complaints,
  supportMessages,
  contactMessages,
  coupons,
  currentUserEmail,
  onNavigateToTab,
  onShowToast,
}) => {
  const isAr = lang === 'ar';
  const { siteConfig } = useSiteConfig();

  // Persistent States (merges all 17 defaults + saved overrides + custom CEO-created employees)
  const [employees, setEmployees] = useState<VirtualCompanyEmployee[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_EMP);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const mergedDefaults = DEFAULT_VIRTUAL_EMPLOYEES.map((def) => {
            const found = parsed.find((p: any) => p.id === def.id);
            if (!found) return def;

            const isFemaleEmp = def.id === 'whatsapp_quote_specialist' || def.id === 'customer_support_sales';
            const isLegacyGreenOrIndigoShirt =
              isFemaleEmp && (found.avatarShirtColor === '#16a34a' || found.avatarShirtColor === '#4f46e5');
            const isLegacyPurpleHair =
              isFemaleEmp && (found.avatarHairColor === '#4a1d3f' || found.avatarHairColor === '#831843');
            const needsRealPhotoUpgrade = isFemaleEmp && found.faceCropVersion !== 3;

            return {
              ...def,
              customNameAr: found.customNameAr || def.customNameAr,
              customNameTr: found.customNameTr || def.customNameTr,
              roleTitleAr: found.roleTitleAr || def.roleTitleAr,
              roleTitleTr: found.roleTitleTr || def.roleTitleTr,
              employeeType: found.employeeType || def.employeeType || 'ai_agent',
              bodyGender: found.bodyGender === 'F' || found.bodyGender === 'M' ? found.bodyGender : def.bodyGender,
              bioNotesAr: typeof found.bioNotesAr === 'string' ? found.bioNotesAr : def.bioNotesAr,
              avatarGlbUrl:
                typeof found.avatarGlbUrl === 'string' && !found.avatarGlbUrl.startsWith('blob:')
                  ? found.avatarGlbUrl
                  : def.avatarGlbUrl,
              facePhotoUrl: needsRealPhotoUpgrade
                ? def.facePhotoUrl
                : typeof found.facePhotoUrl === 'string'
                ? found.facePhotoUrl
                : def.facePhotoUrl,
              outfitPhotoUrl: needsRealPhotoUpgrade
                ? def.outfitPhotoUrl
                : typeof found.outfitPhotoUrl === 'string'
                ? found.outfitPhotoUrl
                : def.outfitPhotoUrl,
              fullPhotoUrl: needsRealPhotoUpgrade
                ? def.fullPhotoUrl
                : typeof found.fullPhotoUrl === 'string'
                ? found.fullPhotoUrl
                : def.fullPhotoUrl,
              faceCropVersion: 3,
              faceZoom: typeof found.faceZoom === 'number' ? found.faceZoom : def.faceZoom,
              faceOffsetY: typeof found.faceOffsetY === 'number' ? found.faceOffsetY : def.faceOffsetY,
              faceShape: found.faceShape || def.faceShape,
              skinTone:
                typeof found.skinTone === 'string' && !isLegacyGreenOrIndigoShirt ? found.skinTone : def.skinTone,
              avatarHairColor:
                typeof found.avatarHairColor === 'string' && !isLegacyPurpleHair
                  ? found.avatarHairColor
                  : def.avatarHairColor,
              avatarShirtColor:
                typeof found.avatarShirtColor === 'string' && !isLegacyGreenOrIndigoShirt && !needsRealPhotoUpgrade
                  ? found.avatarShirtColor
                  : def.avatarShirtColor,
              hairStyle: found.hairStyle || def.hairStyle,
              outfitStyle: found.outfitStyle || def.outfitStyle,
              bodyShape: found.bodyShape || def.bodyShape,
              lipColor: typeof found.lipColor === 'string' ? found.lipColor : def.lipColor,
              showGlasses: needsRealPhotoUpgrade
                ? false
                : typeof found.showGlasses === 'boolean'
                ? found.showGlasses
                : def.showGlasses,
              showEarrings: typeof found.showEarrings === 'boolean' ? found.showEarrings : def.showEarrings,
              externalWorkUrl: typeof found.externalWorkUrl === 'string' ? found.externalWorkUrl : def.externalWorkUrl,
              externalWorkLabelAr:
                typeof found.externalWorkLabelAr === 'string' ? found.externalWorkLabelAr : def.externalWorkLabelAr,
              linkedAdminTab: found.linkedAdminTab || def.linkedAdminTab,
              linkedTabLabelAr: found.linkedTabLabelAr || def.linkedTabLabelAr,
              linkedTabLabelTr: found.linkedTabLabelTr || def.linkedTabLabelTr,
              autoExecute: typeof found.autoExecute === 'boolean' ? found.autoExecute : def.autoExecute,
              tasksAr: Array.isArray(found.tasksAr) && found.tasksAr.length > 0 ? found.tasksAr : def.tasksAr,
              lastReportAr: found.lastReportAr,
              lastReportTr: found.lastReportTr,
              lastRunAt: found.lastRunAt,
              totalTasksDone: typeof found.totalTasksDone === 'number' ? found.totalTasksDone : def.totalTasksDone,
            };
          });
          const customOnes = parsed
            .filter((p: any) => p && typeof p.id === 'string' && !DEFAULT_VIRTUAL_EMPLOYEES.some((d) => d.id === p.id))
            .map((c: any) => ({
              ...c,
              avatarGlbUrl: typeof c.avatarGlbUrl === 'string' && !c.avatarGlbUrl.startsWith('blob:') ? c.avatarGlbUrl : undefined,
            }));
          return [...mergedDefaults, ...customOnes];
        }
      }
    } catch (_) {}
    return DEFAULT_VIRTUAL_EMPLOYEES;
  });

  const [materials, setMaterials] = useState<PrintMaterialItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_MAT);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Auto-merge newly added advertising materials (UV-DTF, DTF, Plotter/Laminator) without losing saved quantities
          const merged = DEFAULT_PRINT_MATERIALS.map((def) => parsed.find((p: any) => p.id === def.id) || def);
          const extras = parsed.filter((p: any) => p && !DEFAULT_PRINT_MATERIALS.some((d) => d.id === p.id));
          return [...merged, ...extras];
        }
      }
    } catch (_) {}
    return DEFAULT_PRINT_MATERIALS;
  });

  const [siteProposals, setSiteProposals] = useState<SiteImprovementProposal[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PROPOSALS);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [
      {
        id: 'prop_init_1',
        agentNameAr: 'أحمد (خبير الـ SEO)',
        category: 'seo',
        priority: 'P1',
        titleAr: 'إكمال عناوين وأوصاف SEO للمنتجات الناقصة',
        detailAr: 'اضغط تشغيل دورة تطوير الموقع ليقوم أحمد بتحديث SEO المنتجات الناقصة مباشرة في قاعدة البيانات.',
        createdAt: new Date().toISOString(),
      },
    ];
  });

  const [chatMessages, setChatMessages] = useState<InternalChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CHAT);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [
      {
        id: 'chat_welcome',
        senderId: 'general_manager',
        senderNameAr: 'رامي (المدير العام)',
        senderRoleAr: 'المدير العام والمبيعات',
        department: 'executive',
        textAr: 'أهلاً بك في المكتب ثلاثي الأبعاد (3D) لشركة علاء ريكلام! اضغط على أي موظف أو معلم ماكينة لمحادثته صوتاً أو كتابةً وتنفيذ الأوامر مباشرة.',
        textTr: 'Alaa Reklam 3D Sanal Ofisine hoş geldiniz! Herhangi bir çalışana tıklayarak sesli veya yazılı komut verebilirsiniz.',
        timestamp: new Date().toISOString(),
        linkedTab: 'dashboard',
      },
    ];
  });

  const [approvals, setApprovals] = useState<ApprovalItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_APPROVALS);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [];
  });

  // UI & 3D Scene States
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [cameraPresetNonce, setCameraPresetNonce] = useState(0);
  const [focusEmployeeNonce, setFocusEmployeeNonce] = useState(0);
  const [navigationMode, setNavigationMode] = useState<NavigationMode>('orbit');
  const walkControlRef = useRef<WalkControlState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
  });
  const [showBubbles, setShowBubbles] = useState(true);
  const [enableShadows, setEnableShadows] = useState<boolean>(() => !detectWeak3DDevice());
  const [showFullscreenOpsPanels, setShowFullscreenOpsPanels] = useState(true);
  const [recentUsers, setRecentUsers] = useState<User[]>([]);
  const [recentUsersLoading, setRecentUsersLoading] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [speakingAgentId, setSpeakingAgentId] = useState<string | null>(null);
  const [speakingText, setSpeakingText] = useState('');
  const [speakingNonce, setSpeakingNonce] = useState(0);
  const [ceoFacePhotoUrl, setCeoFacePhotoUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('alaa_ceo_face_photo_v1') || '';
    } catch {
      return '';
    }
  });
  const [runningAgentId, setRunningAgentId] = useState<string | null>(null);
  const [autoPilotOrders, setAutoPilotOrders] = useState(true);
  const autoDispatchedOrdersRef = useRef<Set<string>>(new Set());
  const [workshopModeOverride, setWorkshopModeOverride] = useState<'auto' | 'force_work' | 'force_break'>('auto');
  const [manualActiveAgents, setManualActiveAgents] = useState<Record<string, number>>({});
  const [activeMeetingIds, setActiveMeetingIds] = useState<string[]>([]);

  // Active Drawers / Modals
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [employeeDrawerTab, setEmployeeDrawerTab] = useState<'chat' | 'work' | 'settings'>('chat');
  const [activeUtilityDrawer, setActiveUtilityDrawer] = useState<'materials' | 'chat' | 'proposals' | 'approvals' | 'roster' | null>(null);

  // Walk Mode Mini-Map & Teleport State
  const [walkPos, setWalkPos] = useState<{ x: number; z: number; yaw: number }>({ x: 0, z: -2.2, yaw: 0 });
  const [walkTeleportTarget, setWalkTeleportTarget] = useState<WalkTeleportTarget | null>(null);

  // Add Custom Employee / AI Agent Form State
  const [showAddEmployeeForm, setShowAddEmployeeForm] = useState(false);
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpRole, setNewEmpRole] = useState('');
  const [newEmpType, setNewEmpType] = useState<EmployeeEntityType>('ai_agent');
  const [newEmpDept, setNewEmpDept] = useState<DepartmentId>('finance_hr_support');
  const [newEmpTab, setNewEmpTab] = useState('orders');
  const [newEmpExtUrl, setNewEmpExtUrl] = useState('');
  const [newEmpBio, setNewEmpBio] = useState('');

  // Command & Voice Input States
  const [commandInput, setCommandInput] = useState('');
  const [directInput, setDirectInput] = useState('');
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceTargetMode, setVoiceTargetMode] = useState<'global' | 'selected'>('global');
  const [editingName, setEditingName] = useState(false);
  const [tempNameInput, setTempNameInput] = useState('');
  const [newTaskInput, setNewTaskInput] = useState('');
  const recognitionRef = useRef<any>(null);

  // Persist to localStorage
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_EMP, JSON.stringify(employees)); } catch (_) {}
  }, [employees]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_MAT, JSON.stringify(materials)); } catch (_) {}
  }, [materials]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_PROPOSALS, JSON.stringify(siteProposals.slice(0, 30))); } catch (_) {}
  }, [siteProposals]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_CHAT, JSON.stringify(chatMessages.slice(-45))); } catch (_) {}
  }, [chatMessages]);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_APPROVALS, JSON.stringify(approvals.slice(0, 30))); } catch (_) {}
  }, [approvals]);

  // =========================================================================
  // REAL LIVE ORDER & STORE ANALYTICS (Drives 3D Employee Behavior!)
  // =========================================================================
  const activeOrders = useMemo(
    () =>
      orders.filter((o) => {
        const st = String(o.status || '').toLowerCase();
        return st !== 'delivered' && st !== 'completed' && st !== 'cancelled' && st !== 'canceled';
      }),
    [orders]
  );

  const requiredMachines = useMemo(() => detectRequiredMachinesFromOrders(activeOrders), [activeOrders]);
  const missingSeoProducts = useMemo(() => products.filter((p) => !p.seoTitle || !p.seoMetaDesc), [products]);
  const lowMaterials = useMemo(() => materials.filter((m) => m.qty <= m.minQty), [materials]);
  const openComplaintsCount = useMemo(() => complaints.filter((c) => c.status === 'open').length, [complaints]);
  const unreadTicketsCount = useMemo(() => supportMessages.filter((m) => m.senderId !== 'admin' && !m.read).length, [supportMessages]);
  const pendingApprovalsCount = useMemo(() => approvals.filter((a) => a.status === 'pending').length, [approvals]);

  const isZeroOrderGrowthMode = activeOrders.length === 0 && workshopModeOverride === 'auto';

  // Compute live 3D place, status & smart live bubble for every employee directly from Firestore state!
  const employees3D: VirtualEmployee3DData[] = useMemo(() => {
    const now = Date.now();
    return employees.map((emp, idx) => {
      const isInMeeting = activeMeetingIds.includes(emp.id);
      const isManuallySummoned = Boolean(manualActiveAgents[emp.id] && manualActiveAgents[emp.id] > now);
      const isThinking = runningAgentId === emp.id || runningAgentId === 'ask_all';

      let place: VirtualOfficePlaceId = emp.department === 'workshop_machines' ? 'workshop_floor' : 'workspace';
      let status: VirtualCompanyEmployee['status'] = 'working';

      if (isInMeeting) {
        place = 'meeting_room';
        status = 'in_meeting';
      } else if (emp.department === 'workshop_machines') {
        const machineNeededByOrder = emp.machineType ? requiredMachines.has(emp.machineType) : false;
        const lowMatAlertForWarehouse = emp.id === 'materials_warehouse_master' && lowMaterials.length > 0;

        if (isThinking || isManuallySummoned || workshopModeOverride === 'force_work') {
          place = 'workshop_floor';
          status = 'working';
        } else if (workshopModeOverride === 'force_break') {
          place = idx % 2 === 0 ? 'game_area' : 'lounge';
          status = 'on_break';
        } else if (activeOrders.length === 0 && !lowMatAlertForWarehouse) {
          // CORE RULE: orders == 0 -> Workshop masters relax in Lounge / Ping-Pong!
          place = idx % 2 === 0 ? 'game_area' : 'lounge';
          status = 'on_break';
        } else if (machineNeededByOrder || lowMatAlertForWarehouse) {
          place = 'workshop_floor';
          status = 'working';
        } else {
          // Orders exist, but not for this specific machine -> standby in coffee lounge
          place = 'lounge';
          status = 'on_break';
        }
      } else {
        // Office / Website / Marketing / SEO / Finance / Tech Team ALWAYS works on real store tasks!
        place = 'workspace';
        status = 'working';
      }

      // Dynamic Live Website Bubble Text
      const hasPendingCeoApproval = approvals.some((a) => a.status === 'pending' && a.agentId === emp.id);
      let liveBubble = '';
      if (isThinking) {
        liveBubble = isAr ? '⚡ جاري تنفيذ أمرك بالذكاء الاصطناعي...' : '⚡ Komut yürütülüyor...';
      } else if (speakingAgentId === emp.id) {
        liveBubble = isAr ? '🔊 يتحدث معك الآن...' : '🔊 Konuşuyor...';
      } else if (hasPendingCeoApproval) {
        liveBubble = isAr ? '🔒 بانتظار موافقة الـ CEO قبل التنفيذ!' : '🔒 CEO onayı bekleniyor!';
      } else if (place === 'meeting_room') {
        liveBubble = isAr ? '📋 في اجتماع تنسيق الآن' : '📋 Toplantıda';
      } else if (place === 'game_area') {
        liveBubble = isAr ? '🏓 استراحة بينغ بونغ (بانتظار طلب)' : '🏓 Mola (Sipariş bekliyor)';
      } else if (place === 'lounge') {
        liveBubble = isAr ? '☕ استراحة قهوة (جاهز للاستدعاء)' : '☕ Kahve molası (Hazır)';
      } else {
        // Working bubble tailored to real live Firestore data
        switch (emp.id) {
          case 'prepress_designer':
            liveBubble = activeOrders.length > 0
              ? (isAr ? `🎨 تجهيز ملفات CMYK لـ ${activeOrders.length} طلب` : `🎨 ${activeOrders.length} sipariş baskı hazırlığı`)
              : (isAr ? '🎨 فحص قوالب الطباعة والألوان' : '🎨 Şablon ve renk kontrolü');
            break;
          case 'offset_print_operator':
            liveBubble = isAr ? `🖨️ أوفست شغالة (${activeOrders.length} طلب نشط)` : `🖨️ Ofset aktif (${activeOrders.length})`;
            break;
          case 'banner_uv_operator':
            liveBubble = isAr ? `🎞️ طباعة بانر/فينيل 3.20م (${activeOrders.length} طلب)` : `🎞️ 3.20m Branda baskıda`;
            break;
          case 'uv_dtf_operator':
            liveBubble = isAr ? `✨ طباعة UV Flatbed و UV-DTF (${activeOrders.length} طلب)` : `✨ UV & UV-DTF baskıda`;
            break;
          case 'dtf_heatpress_operator':
            liveBubble = isAr ? `👕 طباعة DTF وكبس حراري للأقمشة` : `👕 DTF & Pres üretimde`;
            break;
          case 'plotter_laminator_operator':
            liveBubble = isAr ? `✂️ قص بلوتر ستيكر وتغليف سلفان` : `✂️ Plotter & Laminasyon`;
            break;
          case 'legal_counsel':
            liveBubble = isAr ? '⚖️ مراجعة العقود وامتثال KVKK وحماية الشركة' : '⚖️ Sözleşme & KVKK inceleme';
            break;
          case 'laser_cutter_operator':
            liveBubble = isAr ? '⚡ قص أكريليك وتجميع حروف LED' : '⚡ Lazer & Pleksi kesimde';
            break;
          case 'cnc_router_operator':
            liveBubble = isAr ? '⚙️ تفريز ألكوبوند على روتر CNC' : '⚙️ CNC Kompozit kesimde';
            break;
          case 'blacksmith_welder':
            liveBubble = isAr ? '🔥 لحام شاسيهات حديد وتجهيز تركيب' : '🔥 Karkas kaynak atölyesi';
            break;
          case 'materials_warehouse_master':
            liveBubble = lowMaterials.length > 0
              ? (isAr ? `⚠️ تنبيه: ${lowMaterials.length} خامة قريبة من النفاد!` : `⚠️ ${lowMaterials.length} kritik stok!`)
              : (isAr ? `📦 مراقبة ${materials.length} خامة طباعة وشحن` : `📦 ${materials.length} malzeme takipte`);
            break;
          case 'seo_copywriter':
            liveBubble = missingSeoProducts.length > 0
              ? (isAr ? `✍️ تحسين SEO لـ ${missingSeoProducts.length} منتج` : `✍️ ${missingSeoProducts.length} ürün SEO`)
              : (isAr ? `✅ كل المنتجات (${products.length}) محسّنة SEO` : `✅ SEO tamam (${products.length})`);
            break;
          case 'growth_media_buyer':
            liveBubble = isAr
              ? `📈 ${coupons.filter((c) => c.isActive).length} كوبون نشط • تخطيط إعلانات`
              : `📈 ${coupons.filter((c) => c.isActive).length} aktif kupon`;
            break;
          case 'video_reels_creator':
            liveBubble = isAr ? '🎬 تجهيز أفكار Reels للمطبعة والورشة' : '🎬 Reels içerik hazırlığı';
            break;
          case 'web_engineer':
            liveBubble = isAr ? `💻 تطوير الموقع (${siteProposals.length} مقترح)` : `💻 Site geliştirme aktif`;
            break;
          case 'accountant_cfo':
            liveBubble = isAr ? `💰 تدقيق هوامش ${products.length} منتج والـ KDV` : `💰 Kârlılık & KDV takibi`;
            break;
          case 'customer_support_sales':
            liveBubble = openComplaintsCount + unreadTicketsCount > 0
              ? (isAr ? `💬 الرد على ${openComplaintsCount + unreadTicketsCount} رسالة/شكوى` : `💬 ${openComplaintsCount + unreadTicketsCount} açık talep`)
              : (isAr ? '🎧 جاهزة للرد على عملاء المتجر' : '🎧 Müşteri desteği hazır');
            break;
          case 'coo_operations':
            liveBubble = activeOrders.length > 0
              ? (isAr ? `🚚 جدولة ${activeOrders.length} طلب على المكائن` : `🚚 ${activeOrders.length} sipariş planlanıyor`)
              : (isAr ? '📋 مراقبة وصول الطلبات الجديدة' : '📋 Yeni sipariş takibi');
            break;
          case 'whatsapp_quote_specialist':
            liveBubble = unreadTicketsCount > 0
              ? (isAr ? `💬 تجهيز عروض أسعار لـ ${unreadTicketsCount} محادثة` : `💬 ${unreadTicketsCount} teklif talebi`)
              : (isAr ? '📱 جاهزة لعروض أسعار الواتساب الفورية' : '📱 WhatsApp hızlı teklif hazır');
            break;
          case 'delivery_installation_lead':
            liveBubble = activeOrders.length > 0
              ? (isAr ? `🚚 تنسيق شحن Kargo وتركيب (${activeOrders.length} طلب)` : `🚚 Kargo & montaj (${activeOrders.length})`)
              : (isAr ? '🚚 جاهز للشحن والتركيب الميداني' : '🚚 Kargo & montaj hazır');
            break;
          default:
            liveBubble = emp.id === 'general_manager'
              ? activeOrders.length > 0
                ? (isAr ? `👑 إدارة ${activeOrders.length} طلب نشط` : `👑 ${activeOrders.length} aktif sipariş`)
                : (isAr ? '👑 قيادة تطوير الموقع وجلب المبيعات' : '👑 Site geliştirme & satış')
              : (isAr ? `⚡ ${emp.roleTitleAr}` : `⚡ ${emp.roleTitleTr}`);
        }
      }

      return {
        id: emp.id,
        name: isAr ? emp.customNameAr : emp.customNameTr,
        role: isAr ? emp.roleTitleAr : emp.roleTitleTr,
        department: emp.department,
        place,
        status,
        hairColor: emp.avatarHairColor,
        shirtColor: emp.avatarShirtColor,
        machineType: emp.machineType,
        deskIndex: emp.deskIndex,
        liveBubble,
        isBusyThinking: isThinking,
        isSpeaking: speakingAgentId === emp.id,
        needsApproval: hasPendingCeoApproval,
        avatarGlbUrl: emp.avatarGlbUrl,
        bodyGender: getEmployeeBodyGender(emp),
        skinTone: emp.skinTone || getDefaultSkinToneForEmployee(emp.id),
        facePhotoUrl: emp.facePhotoUrl,
        outfitPhotoUrl: emp.outfitPhotoUrl,
        fullPhotoUrl: emp.fullPhotoUrl,
        faceZoom: emp.faceZoom,
        faceOffsetY: emp.faceOffsetY,
        faceShape: emp.faceShape,
        hairStyle: emp.hairStyle,
        outfitStyle: emp.outfitStyle,
        bodyShape: emp.bodyShape,
        lipColor: emp.lipColor,
        showGlasses: emp.showGlasses,
        showEarrings: emp.showEarrings,
        employeeType: emp.employeeType || 'ai_agent',
      };
    });
  }, [
    employees,
    approvals,
    activeOrders.length,
    requiredMachines,
    workshopModeOverride,
    manualActiveAgents,
    activeMeetingIds,
    runningAgentId,
    speakingAgentId,
    lowMaterials.length,
    materials.length,
    missingSeoProducts.length,
    products.length,
    coupons,
    siteProposals.length,
    openComplaintsCount,
    unreadTicketsCount,
    isAr,
  ]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || null,
    [employees, selectedEmployeeId]
  );

  // =========================================================================
  // FULLSCREEN HANDLING
  // =========================================================================
  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      try {
        if (next && containerRef.current?.requestFullscreen) {
          containerRef.current.requestFullscreen().catch(() => {});
        } else if (!next && document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (_) {}
      return next;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  // =========================================================================
  // VOICE SYNTHESIS (TTS — Employee Speaks Back in Arabic/Turkish)
  // =========================================================================
  const speakEmployeeReply = useCallback(
    (agentId: string, text: string) => {
      if (!text) return;
      setSpeakingText(text);
      setSpeakingNonce((n) => n + 1);

      if (!voiceReplyEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        // Still animate TalkingHead Oculus Viseme lip-sync briefly even when TTS audio is muted
        setSpeakingAgentId(agentId);
        const visualMs = Math.min(7000, Math.max(2200, text.length * 55));
        window.setTimeout(() => {
          setSpeakingAgentId((prev) => (prev === agentId ? null : prev));
        }, visualMs);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = isAr ? 'ar-SA' : 'tr-TR';
        utterance.rate = 1.03;
        setSpeakingAgentId(agentId);
        utterance.onstart = () => setSpeakingAgentId(agentId);
        utterance.onend = () => setSpeakingAgentId(null);
        utterance.onerror = () => setSpeakingAgentId(null);
        window.speechSynthesis.speak(utterance);
      } catch (_) {
        setSpeakingAgentId(null);
      }
    },
    [voiceReplyEnabled, isAr]
  );

  // =========================================================================
  // REAL CONCRETE FIRESTORE & WAREHOUSE ACTIONS EXECUTOR
  // =========================================================================
  const executeConcreteAction = useCallback(
    async (agent: VirtualCompanyEmployee, act: any): Promise<boolean> => {
      const payload = act?.payload || {};
      try {
        if (act.actionType === 'advance_order_status') {
          const targetOrder = orders.find((o) => o.id === act.targetId || formatOrderId(o.id) === act.targetId);
          if (!targetOrder) return false;
          const allowedStatuses: OrderStatus[] = ['review', 'production', 'packaging', 'delivery'];
          const nextStatus: OrderStatus = allowedStatuses.includes(payload.nextStatus)
            ? payload.nextStatus
            : 'production';
          await updateOrderFieldsInFirestore(targetOrder.id, {
            status: nextStatus,
            notes: `${targetOrder.notes ? targetOrder.notes + '\n' : ''}🤖 [${agent.customNameAr}]: ${payload.internalNote || act.summaryAr}`,
          });
        } else if (act.actionType === 'enrich_product_seo') {
          const targetProd = products.find((p) => p.id === act.targetId);
          if (!targetProd) return false;
          await saveProductToFirestore({
            ...targetProd,
            seoTitle: payload.seoTitle || targetProd.seoTitle || targetProd.nameAr,
            seoMetaDesc: payload.seoMetaDesc || targetProd.seoMetaDesc || targetProd.descAr,
            marketingBadges: payload.marketingBadges || targetProd.marketingBadges || 'جودة مصنع علاء ريكلام',
            keywords: payload.keywords || targetProd.keywords || '',
          });
        } else if (act.actionType === 'flag_financial_margin') {
          const targetProd = products.find((p) => p.id === act.targetId);
          if (!targetProd) return false;
          await saveProductToFirestore({
            ...targetProd,
            internalNotes: `${targetProd.internalNotes ? targetProd.internalNotes + ' | ' : ''}💰 [${agent.customNameAr}]: ${payload.financialNote || act.summaryAr}`,
          });
        } else if (act.actionType === 'create_promo_coupon') {
          const rawCode = String(payload.code || `ALAA${Math.floor(10 + Math.random() * 89)}`)
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '');
          const discountVal = Math.min(35, Math.max(5, Number(payload.discountValue) || 10));
          const newCoupon: Coupon = {
            id: `vc_cpn_${Date.now()}`,
            code: rawCode,
            discountType: 'percent',
            discountPercent: discountVal,
            minOrderAmount: Number(payload.minOrderAmount) || 500,
            isActive: true,
            expiryDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
          };
          await saveCouponToFirestore(newCoupon);
        } else if (act.actionType === 'reply_complaint') {
          const targetComp = complaints.find((c) => c.id === act.targetId);
          if (!targetComp) return false;
          await updateComplaintInFirestore(targetComp.id, {
            status: 'resolved',
            adminReply: String(payload.replyText || act.summaryAr),
            adminReplyAt: new Date().toISOString(),
          });
        } else if (act.actionType === 'reply_support_ticket') {
          if (!act.targetId) return false;
          await saveSupportMessage({
            id: `vc_msg_${Date.now()}`,
            userId: String(act.targetId),
            recipientId: String(act.targetId),
            senderId: 'admin',
            senderName: agent.customNameAr,
            text: String(payload.replyText || act.summaryAr),
            timestamp: new Date().toISOString(),
            read: false,
          });
        } else if (act.actionType === 'update_material_stock') {
          const matId = String(act.targetId || '');
          const delta = Number(payload.deltaQty) || 0;
          if (!matId) return false;
          setMaterials((prev) =>
            prev.map((m) => (m.id === matId ? { ...m, qty: Math.max(0, m.qty + delta) } : m))
          );
        } else if (act.actionType === 'manage_site_faq') {
          const op = String(payload.operation || 'add').toLowerCase();
          const latestConfig = await getSiteConfigFromFirestore();
          const currentItems: SiteFAQItem[] = Array.isArray(latestConfig.faq?.items)
            ? [...latestConfig.faq.items]
            : [];
          const faqId = String(payload.faqId || act.targetId || '').trim();
          const qAr = String(payload.qAr || '').trim();
          const aAr = String(payload.aAr || '').trim();
          const qTr = String(payload.qTr || qAr).trim();
          const aTr = String(payload.aTr || aAr).trim();

          let nextItems = currentItems;
          if (op === 'delete') {
            nextItems = currentItems.filter(
              (item) => item.id !== faqId && (!qAr || item.qAr.trim() !== qAr)
            );
            if (nextItems.length === currentItems.length) return false;
          } else if (op === 'update') {
            const matchIdx = currentItems.findIndex(
              (item) =>
                (faqId && item.id === faqId) ||
                (qAr && item.qAr.trim().includes(qAr.slice(0, 20)))
            );
            if (matchIdx >= 0) {
              nextItems[matchIdx] = {
                ...nextItems[matchIdx],
                qAr: qAr || nextItems[matchIdx].qAr,
                aAr: aAr || nextItems[matchIdx].aAr,
                qTr: payload.qTr ? qTr : nextItems[matchIdx].qTr,
                aTr: payload.aTr ? aTr : nextItems[matchIdx].aTr,
              };
            } else if (qAr && aAr) {
              nextItems.push({
                id: faqId || `faq_ai_${Date.now()}`,
                qAr,
                qTr,
                aAr,
                aTr,
              });
            } else {
              return false;
            }
          } else {
            if (!qAr || !aAr) return false;
            nextItems.push({
              id: faqId || `faq_ai_${Date.now()}`,
              qAr,
              qTr,
              aAr,
              aTr,
            });
          }

          await saveSiteConfigToFirestore({
            ...latestConfig,
            faq: {
              ...latestConfig.faq,
              items: nextItems,
            },
          });
        } else if (act.actionType === 'propose_site_improvement') {
          const prop: SiteImprovementProposal = {
            id: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            agentNameAr: agent.customNameAr,
            category: payload.category || 'ux',
            priority: payload.priority || 'P1',
            titleAr: act.targetTitle || act.summaryAr || 'تحسين مقترح للموقع',
            detailAr: String(payload.detail || act.summaryAr),
            createdAt: new Date().toISOString(),
          };
          setSiteProposals((prev) => [prop, ...prev.slice(0, 29)]);
        } else {
          return false;
        }

        const logEntry: ActivityLog = {
          id: `vc3d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          actionType: act.actionType,
          adminEmail: currentUserEmail || 'ceo@alaareklam.com',
          userName: `${agent.customNameAr} (${agent.roleTitleAr})`,
          timestamp: new Date().toISOString(),
          details: `🏢 [3D HQ - ${agent.customNameAr}] ${act.summaryAr}`,
          detailsAr: `🏢 [${agent.customNameAr}] ${act.summaryAr}`,
          type: 'info',
          targetId: act.targetId,
        };
        await saveActivityLogToFirestore(logEntry).catch(() => {});
        return true;
      } catch (e) {
        console.error('Action execution error:', e);
        return false;
      }
    },
    [orders, products, complaints, currentUserEmail]
  );

  // Build live store + materials snapshot for Gemini API
  const buildLiveSnapshot = useCallback(() => {
    return {
      activeOrdersCount: activeOrders.length,
      companyMode: activeOrders.length === 0 ? 'IDLE_GROWTH_MODE_NO_ACTIVE_ORDERS' : 'ACTIVE_PRODUCTION_MODE',
      ordersSummary: {
        totalOrders: orders.length,
        activeCount: activeOrders.length,
        receivedCount: orders.filter((o) => o.status === 'received').length,
        productionCount: orders.filter((o) => o.status === 'production').length,
        packagingCount: orders.filter((o) => o.status === 'packaging').length,
        recentActiveOrders: activeOrders.slice(0, 10).map((o) => ({
          id: o.id,
          shortId: formatOrderId(o.id),
          customerName: o.customerName || 'عميل',
          status: o.status,
          total: o.total,
          items: Array.isArray(o.items) ? o.items.map((i: any) => i.nameAr || i.nameTr || i.name).slice(0, 4) : [],
        })),
      },
      materialsInventory: materials.map((m) => ({
        id: m.id,
        nameAr: m.nameAr,
        qty: m.qty,
        minQty: m.minQty,
        unit: m.unitAr,
        isLow: m.qty <= m.minQty,
      })),
      catalogSample: products.slice(0, 15).map((p) => ({
        id: p.id,
        nameAr: p.nameAr,
        price: p.price || 0,
        costPriceTRY: p.costPriceTRY || 0,
        hasSeo: Boolean(p.seoTitle && p.seoMetaDesc),
      })),
      openComplaints: complaints
        .filter((c) => c.status === 'open')
        .slice(0, 6)
        .map((c) => ({ id: c.id, subject: c.subject, message: String(c.message || '').slice(0, 120) })),
      unreadSupportTickets: supportMessages
        .filter((m) => m.senderId !== 'admin' && !m.read)
        .slice(0, 6)
        .map((m) => ({ ticketId: m.userId || m.senderId, senderName: m.senderName, text: String(m.text || '').slice(0, 120) })),
      activeCouponsCount: coupons.filter((c) => c.isActive).length,
      unreadContactsCount: contactMessages.filter((c) => c.status === 'unread').length,
      currentFaqs: (siteConfig?.faq?.items || []).slice(0, 20).map((f) => ({
        id: f.id,
        qAr: f.qAr,
        aAr: String(f.aAr || '').slice(0, 140),
      })),
    };
  }, [activeOrders, orders, materials, products, complaints, supportMessages, coupons, contactMessages, siteConfig]);

  // =========================================================================
  // RUN REAL GEMINI COMMAND ON ANY 3D EMPLOYEE (Summons them to Machine/Desk!)
  // =========================================================================
  const handleRunCommand = useCallback(
    async (targetAgentId: string, customCommand?: string) => {
      if (runningAgentId) return;
      setRunningAgentId(targetAgentId);

      const isAskAll = targetAgentId === 'ask_all';
      const targetAgent = isAskAll
        ? employees[0]
        : employees.find((e) => e.id === targetAgentId) || employees[0];

      // Immediately summon this workshop master to their 3D machine for 3 minutes when commanded!
      if (!isAskAll && targetAgent.department === 'workshop_machines') {
        setManualActiveAgents((prev) => ({ ...prev, [targetAgent.id]: Date.now() + 180000 }));
      } else if (isAskAll) {
        const summonMap: Record<string, number> = {};
        employees.forEach((e) => {
          if (e.department === 'workshop_machines') summonMap[e.id] = Date.now() + 180000;
        });
        setManualActiveAgents((prev) => ({ ...prev, ...summonMap }));
      }

      try {
        const snapshot = buildLiveSnapshot();
        const directive = customCommand?.trim()
          ? customCommand.trim()
          : `نفذ أهم مهمة حقيقية في اختصاصك الآن بناءً على حالة الطلبات (${activeOrders.length} طلب نشط) والمخزون والموقع.`;

        const res = await authFetch('/api/admin/ai-virtual-company-run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: isAskAll ? 'ask_all' : 'single_agent',
            agentId: targetAgent.id,
            agentName: isAskAll
              ? 'جميع موظفي الشركة وصالة المطبعة والورشة'
              : `${targetAgent.customNameAr} (${targetAgent.roleTitleAr})`,
            agentRole: targetAgent.roleTitleAr,
            agentBioNotes: isAskAll ? '' : (targetAgent.bioNotesAr || ''),
            employeeType: isAskAll ? 'ai_agent' : (targetAgent.employeeType || 'ai_agent'),
            allowedActions: isAskAll
              ? ['advance_order_status', 'enrich_product_seo', 'reply_complaint', 'reply_support_ticket', 'manage_site_faq', 'propose_site_improvement']
              : targetAgent.allowedActions,
            command: directive,
            lang,
            snapshot,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'تعذر تنفيذ الأمر عبر Gemini API');
        }

        const returnedActions: any[] = Array.isArray(data.actions) ? data.actions : [];
        let executedCount = 0;
        let queuedForCeoCount = 0;

        for (const act of returnedActions) {
          const isAllowedByRole = isAskAll
            ? !CEO_ALWAYS_APPROVAL_ACTIONS.has(act.actionType)
            : targetAgent.allowedActions.includes(act.actionType);
          const isLargeStockChange =
            act.actionType === 'update_material_stock' && Math.abs(Number(act.payload?.deltaQty) || 0) > 5;
          const isSensitiveFinancial = CEO_ALWAYS_APPROVAL_ACTIONS.has(act.actionType) || isLargeStockChange;
          const flaggedByAi = Boolean(act.requiresCeoApproval);
          const mustAskCeo = !targetAgent.autoExecute || !isAllowedByRole || isSensitiveFinancial || flaggedByAi;

          if (!mustAskCeo) {
            const ok = await executeConcreteAction(targetAgent, act);
            if (ok) executedCount++;
          } else {
            queuedForCeoCount++;
            const reasonText =
              act.approvalReasonAr ||
              (!isAllowedByRole
                ? `إجراء (${act.actionType}) خارج نطاق صلاحيات ${targetAgent.customNameAr} — يتطلب اعتماد الـ CEO أولاً`
                : isSensitiveFinancial
                ? 'إجراء مالي / كوبون خصم / تعديل مخزون كبير — محجوب تلقائياً حتى موافقة الـ CEO'
                : 'التنفيذ المباشر موقوف لهذا الموظف — بانتظار موافقة الـ CEO');

            setApprovals((prev) => [
              {
                id: `apr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                agentId: targetAgent.id,
                agentNameAr: targetAgent.customNameAr,
                category: isSensitiveFinancial ? 'expense' : 'order',
                titleAr: act.summaryAr || act.targetTitle,
                titleTr: act.summaryTr || act.summaryAr,
                detailAr: `الهدف: ${act.targetTitle}`,
                outOfScope: !isAllowedByRole || isSensitiveFinancial || flaggedByAi,
                reasonAr: reasonText,
                status: 'pending',
                createdAt: new Date().toISOString(),
                concreteAction: act,
              },
              ...prev,
            ]);
          }
        }

        if (data.approvalRequest?.hasRequest && data.approvalRequest?.titleAr) {
          queuedForCeoCount++;
          setApprovals((prev) => [
            {
              id: `apr_req_${Date.now()}`,
              agentId: targetAgent.id,
              agentNameAr: targetAgent.customNameAr,
              category: data.approvalRequest.category || 'expense',
              titleAr: String(data.approvalRequest.titleAr),
              titleTr: String(data.approvalRequest.titleTr || data.approvalRequest.titleAr),
              detailAr: String(data.approvalRequest.amountOrDetail || 'بانتظار موافقة الـ CEO'),
              outOfScope: true,
              reasonAr: 'طلب رسمي مرفوع للـ CEO للموافقة قبل التنفيذ',
              status: 'pending',
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        }

        const summaryText = isAr
          ? String(data.executiveSummaryAr || 'تم تنفيذ المهمة بنجاح.')
          : String(data.executiveSummaryTr || data.executiveSummaryAr || 'Tamamlandı.');

        const spokenReply = isAr
          ? String(data.voiceReplyAr || summaryText)
          : String(data.voiceReplyTr || summaryText);

        setChatMessages((prev) => [
          ...prev,
          {
            id: `chat_${Date.now()}`,
            senderId: targetAgent.id,
            senderNameAr: isAskAll ? '🏢 فريق علاء ريكلام' : targetAgent.customNameAr,
            senderRoleAr: targetAgent.roleTitleAr,
            department: targetAgent.department,
            textAr:
              queuedForCeoCount > 0
                ? `🔒 [بانتظار موافقة CEO] ${String(data.chatMessageAr || summaryText)}`
                : String(data.chatMessageAr || summaryText),
            textTr: String(data.chatMessageTr || summaryText),
            timestamp: new Date().toISOString(),
            linkedTab: targetAgent.linkedAdminTab,
          },
        ]);

        const nowIso = new Date().toISOString();
        setEmployees((prev) =>
          prev.map((emp) =>
            isAskAll || emp.id === targetAgent.id
              ? {
                  ...emp,
                  lastReportAr: emp.id === targetAgent.id ? String(data.executiveSummaryAr) : emp.lastReportAr,
                  lastReportTr: emp.id === targetAgent.id ? String(data.executiveSummaryTr) : emp.lastReportTr,
                  lastRunAt: nowIso,
                  totalTasksDone: (emp.totalTasksDone || 0) + (emp.id === targetAgent.id ? Math.max(1, executedCount) : 1),
                }
              : emp
          )
        );

        // Speak the natural voice reply aloud!
        speakEmployeeReply(targetAgent.id, spokenReply);

        if (queuedForCeoCount > 0) {
          setActiveUtilityDrawer('approvals');
          onShowToast?.(
            isAr
              ? `🔒 ${targetAgent.customNameAr}: أوقفنا ${queuedForCeoCount} إجراء خارج صلاحياته وبانتظار موافقتك (CEO)!`
              : `🔒 ${queuedForCeoCount} işlem CEO onayı bekliyor!`,
            'info'
          );
        } else {
          onShowToast?.(
            isAr
              ? `✅ ${targetAgent.customNameAr}: تم التنفيذ (${executedCount} إجراء فعلي في المتجر)`
              : `✅ ${targetAgent.customNameTr}: Tamamlandı (${executedCount} işlem)`,
            'success'
          );
        }
      } catch (err: any) {
        onShowToast?.(err?.message || (isAr ? 'تعذر تشغيل الموظف الذكي' : 'Hata oluştu'), 'error');
      } finally {
        setRunningAgentId(null);
      }
    },
    [runningAgentId, employees, buildLiveSnapshot, activeOrders.length, lang, executeConcreteAction, isAr, speakEmployeeReply, onShowToast]
  );

  // =========================================================================
  // REAL AUTO-PILOT ORDER DISPATCH & PRODUCTION PREPARATION ENGINE
  // Automatically dispatches & prepares new pending Firestore orders to exact machines!
  // =========================================================================
  useEffect(() => {
    if (!autoPilotOrders || activeOrders.length === 0) return;

    const freshPending = activeOrders.filter((o) => {
      const st = String(o.status || '').toLowerCase();
      return (st === 'pending' || st === 'review') && !autoDispatchedOrdersRef.current.has(o.id);
    });
    if (freshPending.length === 0) return;

    const nowIso = new Date().toISOString();
    const machineNamesAr: Record<WorkshopMachineType, string> = {
      prepress_rip: 'التصميم والفرز (CMYK)',
      offset_press: 'الأوفست 4 ألوان',
      banner_uv_printer: 'البانر والفينيل 3.20م',
      uv_dtf_printer: 'UV Flatbed و UV-DTF',
      dtf_heatpress: 'DTF والمكبس الحراري',
      plotter_laminator: 'الكتر بلوتر واللامينيتور',
      laser_cutter: 'الليزر والأكريليك',
      cnc_router: 'روتر CNC والألكوبوند',
      blacksmith_welding: 'ورشة الحدادة والشاسيهات',
      materials_warehouse: 'مستودع الخامات والشحن',
    };

    const newMessages: InternalChatMessage[] = [];
    const newApprovals: ApprovalItem[] = [];
    const activatedAgents: Record<string, number> = {};

    freshPending.slice(0, 3).forEach((ord) => {
      autoDispatchedOrdersRef.current.add(ord.id);
      const neededForOrder = Array.from(detectRequiredMachinesFromOrders([ord]));
      const neededLabels = neededForOrder.map((m) => machineNamesAr[m] || m).join(' + ');
      const shortId = formatOrderId(ord.id);
      const itemSummary = Array.isArray(ord.items) && ord.items.length > 0
        ? ord.items.map((it: any) => `${it.nameAr || it.name || 'منتج'} ×${it.quantity || 1}`).join('، ')
        : (ord.notes || ord.note || 'طلب طباعة وإعلان');

      // Wake up the exact responsible machine operators in 3D!
      employees.forEach((e) => {
        if (e.machineType && neededForOrder.includes(e.machineType)) {
          activatedAgents[e.id] = Date.now() + 180000;
        }
      });

      newMessages.push({
        id: `auto_prep_${ord.id}_${Date.now()}`,
        senderId: 'coo_operations',
        senderNameAr: 'عمر (مدير العمليات والطلبات)',
        senderRoleAr: 'مدير العمليات والتسليم (COO)',
        department: 'executive',
        textAr: `⚡ [تجهيز تلقائي للطلب #${shortId}] العميل: ${ord.customerName || 'عميل'} • المطلوب: ${itemSummary} • تم توزيع بطاقة الإنتاج آلياً على: ${neededLabels}. طارق يجهّز ملفات CMYK الآن.`,
        textTr: `⚡ [Otomatik Hazırlık #${shortId}] Üretim hattına atandı: ${neededLabels}`,
        timestamp: nowIso,
        linkedTab: 'orders',
      });

      newApprovals.push({
        id: `apr_auto_${ord.id}_${Date.now()}`,
        agentId: 'coo_operations',
        agentNameAr: 'عمر (مدير العمليات) + المعلمون',
        category: 'order',
        titleAr: `بدء تنفيذ الطلب #${shortId} على المكائن (${neededLabels})`,
        titleTr: `Sipariş #${shortId} Üretime Başlat (${neededLabels})`,
        detailAr: `تم فحص وتجهيز طلب العميل (${ord.customerName || 'عميل'}): ${itemSummary}. وافق لتحويل حالته إلى «قيد الإنتاج» في قاعدة البيانات.`,
        reasonAr: `تجهيز تلقائي لطلب جديد وتوزيعه على: ${neededLabels}`,
        createdAt: nowIso,
        status: 'pending',
        concreteAction: {
          actionType: 'advance_order_status',
          targetId: ord.id,
          targetTitle: `الطلب #${shortId}`,
          summaryAr: `تحويل الطلب #${shortId} إلى مرحلة الإنتاج`,
          payload: { nextStatus: 'production' },
        },
      });
    });

    if (Object.keys(activatedAgents).length > 0) {
      setManualActiveAgents((prev) => ({ ...prev, ...activatedAgents }));
    }
    if (newMessages.length > 0) {
      setChatMessages((prev) => [...prev, ...newMessages].slice(-45));
    }
    if (newApprovals.length > 0) {
      setApprovals((prev) => {
        const existingTargetIds = new Set(
          prev.filter((a) => a.status === 'pending' && a.concreteAction?.targetId).map((a) => a.concreteAction!.targetId)
        );
        const filtered = newApprovals.filter((a) => !a.concreteAction?.targetId || !existingTargetIds.has(a.concreteAction.targetId));
        return filtered.length > 0 ? [...filtered, ...prev].slice(0, 30) : prev;
      });
    }
  }, [autoPilotOrders, activeOrders, employees, currentUserEmail]);

  // One-click "Run Smart Team Cycle" (prepares active orders OR runs SEO/Legal/Store improvement when orders == 0!)
  const handleRunIdleSiteGrowthSprint = async () => {
    if (runningAgentId) return;
    if (activeOrders.length > 0) {
      setSelectedEmployeeId('coo_operations');
      setFocusEmployeeNonce((n) => n + 1);
      await handleRunCommand(
        'coo_operations',
        `لدينا ${activeOrders.length} طلب نشط في الموقع. افحص الطلبات الآن، وزّعها على الماكينات الصحيحة (الأوفست، البانر، UV-DTF، DTF والمكبس، البلوتر، الليزر، CNC، الحدادة)، وتأكد من توفر الخامات، وجهّز خطة تنفيذ وتسليم سريعة.`
      );
      return;
    }
    setSelectedEmployeeId('seo_copywriter');
    setFocusEmployeeNonce((n) => n + 1);
    await handleRunCommand(
      'seo_copywriter',
      'لا توجد طلبات حالياً (orders == 0). اختر منتجاً ناقص SEO من الكتالوج وحسّن عنوانه ووصفه التسويقي وشاراته مباشرة في Firestore، واقترح تحسيناً لزيادة مبيعات الموقع.'
    );
  };

  // =========================================================================
  // REAL VOICE RECOGNITION (Web Speech API — Talk Directly to Any 3D Employee)
  // =========================================================================
  const handleToggleVoiceRecognition = (mode: 'global' | 'selected') => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onShowToast?.(
        isAr ? 'متصفحك لا يدعم الإدخال الصوتي المباشر. استخدم Chrome أو Edge.' : 'Tarayıcınız sesli girişi desteklemiyor.',
        'info'
      );
      return;
    }

    if (isListeningVoice && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
      setIsListeningVoice(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = isAr ? 'ar-SA' : 'tr-TR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setVoiceTargetMode(mode);
      setIsListeningVoice(true);

      rec.onresult = (event: any) => {
        const transcript = String(event?.results?.[0]?.[0]?.transcript || '').trim();
        setIsListeningVoice(false);
        if (!transcript) return;

        if (mode === 'selected' && selectedEmployee) {
          setDirectInput(transcript);
          handleRunCommand(selectedEmployee.id, transcript);
        } else {
          setCommandInput(transcript);
          handleRunCommand(selectedEmployee ? selectedEmployee.id : 'ask_all', transcript);
        }
      };

      rec.onerror = () => {
        setIsListeningVoice(false);
      };
      rec.onend = () => {
        setIsListeningVoice(false);
      };
      rec.start();
    } catch (_) {
      setIsListeningVoice(false);
    }
  };

  const handleSelect3DEmployee = useCallback((empId: string) => {
    setSelectedEmployeeId(empId);
    setFocusEmployeeNonce((n) => n + 1);
    setActiveUtilityDrawer(null);
    setEditingName(false);
  }, []);

  const handleSelectPreset = (preset: CameraPresetId) => {
    // Keep Walk Mode active if user is already walking — VirtualOffice3D teleports smoothly to that room's walkSpot!
    setCameraPreset(preset);
    setCameraPresetNonce((n) => n + 1);
  };

  const handleTeleportWalk = (x: number, z: number, yaw = 0) => {
    setNavigationMode('walk');
    setWalkTeleportTarget({ x, z, yaw, nonce: Date.now() });
  };

  const handleUpdateSelectedEmployee = useCallback(
    (patch: Partial<VirtualCompanyEmployee>) => {
      if (!selectedEmployeeId) return;
      setEmployees((prev) =>
        prev.map((emp) => (emp.id === selectedEmployeeId ? { ...emp, ...patch } : emp))
      );
    },
    [selectedEmployeeId]
  );

  const handleUploadGlbAvatar = (file: File) => {
    if (!selectedEmployee) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      onShowToast?.(isAr ? 'يرجى اختيار ملف 3D بصيغة .glb من Ready Player Me' : 'Lütfen .glb dosyası seçin', 'error');
      return;
    }
    if (selectedEmployee.avatarGlbUrl?.startsWith('blob:')) {
      try { URL.revokeObjectURL(selectedEmployee.avatarGlbUrl); } catch (_) {}
    }
    const blobUrl = URL.createObjectURL(file);
    handleUpdateSelectedEmployee({ avatarGlbUrl: blobUrl });
    onShowToast?.(isAr ? '✅ تم تحميل شخصية الـ 3D البشرية (Ready Player Me + TalkingHead) بنجاح!' : '✅ 3D Avatar yüklendi!', 'success');
  };

  const handleUploadFacePhoto = async (file: File) => {
    if (!selectedEmployee) return;
    if (!file.type.startsWith('image/')) {
      onShowToast?.(isAr ? 'يرجى اختيار صورة (JPG أو PNG أو WebP)' : 'Lütfen bir fotoğraf seçin', 'error');
      return;
    }
    try {
      const processed = await processUploadedAvatarPhoto(file);
      handleUpdateSelectedEmployee({
        facePhotoUrl: processed.facePhotoUrl,
        outfitPhotoUrl: processed.outfitPhotoUrl,
        fullPhotoUrl: processed.fullPhotoUrl,
        avatarShirtColor: processed.sampledOutfitHex || selectedEmployee.avatarShirtColor,
        faceCropVersion: 3,
      });
      onShowToast?.(
        isAr
          ? '📸 تم استخراج وتركيب الوجه الحقيقي واللبس الحقيقي على مجسم الموظف الـ 3D فوراً!'
          : '📸 Gerçek yüz ve kıyafet 3D karaktere uygulandı!',
        'success'
      );
    } catch {
      onShowToast?.(isAr ? 'تعذّر قراءة الصورة، جرّب صورة أخرى' : 'Fotoğraf yüklenemedi', 'error');
    }
  };

  const handleUploadOutfitPhoto = async (file: File) => {
    if (!selectedEmployee) return;
    if (!file.type.startsWith('image/')) {
      onShowToast?.(isAr ? 'يرجى اختيار صورة لباس/فستان (JPG أو PNG أو WebP)' : 'Lütfen bir kıyafet fotoğrafı seçin', 'error');
      return;
    }
    try {
      const res = await processUploadedOutfitPhoto(file);
      handleUpdateSelectedEmployee({
        outfitPhotoUrl: res.outfitPhotoUrl,
        avatarShirtColor: res.sampledOutfitHex || selectedEmployee.avatarShirtColor,
        faceCropVersion: 3,
      });
      onShowToast?.(
        isAr
          ? '👗 تم تركيب قماش وتصميم اللبس الحقيقي على الفستان/اللباس الـ 3D بنجاح!'
          : '👗 Gerçek kıyafet dokusu 3D modele uygulandı!',
        'success'
      );
    } catch {
      onShowToast?.(isAr ? 'تعذّر قراءة صورة اللبس' : 'Kıyafet fotoğrafı yüklenemedi', 'error');
    }
  };

  const handleApplyAttachedRealPhoto = useCallback(() => {
    if (!selectedEmployee) return;
    handleUpdateSelectedEmployee({
      bodyGender: 'F',
      avatarGlbUrl: '/avatars/brunette.glb',
      facePhotoUrl: '/avatars/real_face_79.png',
      outfitPhotoUrl: '/avatars/real_outfit_79.png',
      fullPhotoUrl: '/assets/aistudio/Screenshot_79_ec7ba85a.png',
      faceCropVersion: 3,
      faceShape: 'oval_slim',
      faceZoom: 1.0,
      faceOffsetY: 0.0,
      skinTone: '#f5d6c3',
      avatarHairColor: '#141110',
      hairStyle: 'bun',
      avatarShirtColor: '#949599',
      outfitStyle: 'dress',
      bodyShape: 'slim_feminine',
      lipColor: '#d91b26',
      showGlasses: false,
      showEarrings: true,
    });
    onShowToast?.(
      isAr
        ? '✨ تم تطبيق الوجه الحقيقي والفستان الرمادي الحقيقي من الصورة المرفقة على الشخصية 3D!'
        : '✨ Gerçek yüz ve gri elbise 3D karaktere uygulandı!',
      'success'
    );
  }, [selectedEmployee, handleUpdateSelectedEmployee, onShowToast, isAr]);

  const handleUploadCeoFacePhoto = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    try {
      const dataUrl = await processUploadedFacePhoto(file);
      setCeoFacePhotoUrl(dataUrl);
      try { localStorage.setItem('alaa_ceo_face_photo_v1', dataUrl); } catch (_) {}
      onShowToast?.(
        isAr
          ? '👑 تم تركيب صورتك الحقيقية على شخصية المدير التنفيذي (CEO) في المكتب الرئيسي!'
          : '👑 CEO fotoğrafınız ana ofis karakterine uygulandı!',
        'success'
      );
    } catch {
      onShowToast?.(isAr ? 'تعذّر قراءة الصورة' : 'Fotoğraf yüklenemedi', 'error');
    }
  };

  const handleCreateCustomEmployee = () => {
    const cleanName = newEmpName.trim();
    const cleanRole = newEmpRole.trim();
    if (!cleanName || !cleanRole) {
      onShowToast?.(isAr ? 'يرجى كتابة اسم الموظف واختصاصه أولاً' : 'İsim ve görev giriniz', 'info');
      return;
    }
    const tabMeta = ADMIN_TAB_OPTIONS.find((t) => t.id === newEmpTab) || ADMIN_TAB_OPTIONS[0];
    const isWorkshop = newEmpDept === 'workshop_machines';
    const colors = ['#0d9488', '#2563eb', '#7c3aed', '#ea580c', '#059669', '#db2777'];
    const shirtColor = colors[employees.length % colors.length];
    const newId = `custom_emp_${Date.now()}`;

    const newEmployee: VirtualCompanyEmployee = {
      id: newId,
      customNameAr: cleanName,
      customNameTr: cleanName,
      roleTitleAr: cleanRole,
      roleTitleTr: cleanRole,
      employeeType: newEmpType,
      bioNotesAr: newEmpBio.trim() || `مسؤول عن ${cleanRole} ومتابعة العملاء وتطوير العمل في علاء ريكلام.`,
      externalWorkUrl: isSafeExternalUrl(newEmpExtUrl) ? newEmpExtUrl.trim() : '',
      externalWorkLabelAr: isSafeExternalUrl(newEmpExtUrl) ? `رابط عمل ${cleanName}` : '',
      department: newEmpDept,
      departmentNameAr: isWorkshop ? 'صالة المطبعة والإنتاج' : 'الإدارة وخدمة العملاء',
      departmentNameTr: isWorkshop ? 'Üretim & Atölye' : 'Yönetim & Destek',
      icon: newEmpType === 'ceo' ? 'fa-crown' : newEmpType === 'human' ? 'fa-user-check' : 'fa-robot',
      avatarHairColor: '#1e293b',
      avatarShirtColor: shirtColor,
      linkedAdminTab: tabMeta.id,
      linkedTabLabelAr: tabMeta.labelAr,
      linkedTabLabelTr: tabMeta.labelTr,
      place: isWorkshop ? 'workshop_floor' : 'workspace',
      deskIndex: employees.length % 9,
      status: 'working',
      autoExecute: true,
      allowedActions: ['propose_site_improvement', 'reply_support_ticket'],
      permissionsLabelAr: ['اقتراح التحسينات والرد على العملاء فقط (القرارات المالية ترجع للـ CEO)'],
      tasksAr: [cleanRole],
      tasksTr: [cleanRole],
      quickPromptsAr: [`نفّذ أهم مهمة في اختصاصك (${cleanRole}) الآن`],
      totalTasksDone: 0,
    };

    setEmployees((prev) => [...prev, newEmployee]);
    setNewEmpName('');
    setNewEmpRole('');
    setNewEmpExtUrl('');
    setNewEmpBio('');
    setShowAddEmployeeForm(false);
    setSelectedEmployeeId(newId);
    setEmployeeDrawerTab('settings');
    setFocusEmployeeNonce((n) => n + 1);
    onShowToast?.(isAr ? `✅ تمت إضافة "${cleanName}" إلى مكتب علاء ريكلام 3D!` : `✅ "${cleanName}" eklendi!`, 'success');
  };

  const handleDeleteCustomEmployee = (empId: string) => {
    if (!empId.startsWith('custom_')) return;
    setEmployees((prev) => prev.filter((e) => e.id !== empId));
    setSelectedEmployeeId(null);
    onShowToast?.(isAr ? 'تمت إزالة الموظف المخصص' : 'Özel çalışan kaldırıldı', 'info');
  };

  const handleToggleWalkMode = () => {
    setNavigationMode((prev) => {
      const next = prev === 'walk' ? 'orbit' : 'walk';
      if (next === 'walk') {
        onShowToast?.(
          isAr
            ? '🚶 وضع التجول الحر مفعّل: امشِ بـ WASD أو اضغط أي غرفة في الخريطة المصغّرة للانتقال فوراً!'
            : '🚶 Yürüme modu aktif: WASD ile yürüyün veya haritadan oda seçin',
          'info'
        );
      }
      return next;
    });
  };

  const setWalkKey = (key: keyof WalkControlState, pressed: boolean) => {
    walkControlRef.current[key] = pressed;
  };

  const handleApproveItem = async (item: ApprovalItem, approve: boolean) => {
    if (approve && item.concreteAction) {
      const emp = employees.find((e) => e.id === item.agentId) || employees[0];
      await executeConcreteAction(emp, item.concreteAction);
    }
    setApprovals((prev) =>
      prev.map((a) => (a.id === item.id ? { ...a, status: approve ? 'approved' : 'rejected' } : a))
    );
    onShowToast?.(
      approve
        ? (isAr ? '✅ تمت الموافقة وتنفيذ الإجراء' : '✅ Onaylandı')
        : (isAr ? 'تم رفض الطلب' : 'Reddedildi'),
      approve ? 'success' : 'info'
    );
  };

  const handleSaveEmployeeName = () => {
    if (!selectedEmployee || !tempNameInput.trim()) return;
    const clean = tempNameInput.trim();
    setEmployees((prev) =>
      prev.map((e) =>
        e.id === selectedEmployee.id
          ? { ...e, customNameAr: isAr ? clean : e.customNameAr, customNameTr: !isAr ? clean : e.customNameTr }
          : e
      )
    );
    setEditingName(false);
    onShowToast?.(isAr ? '✅ تم تحديث اسم الموظف في المشهد 3D' : '✅ İsim güncellendi', 'success');
  };

  const handleAddCustomTask = () => {
    if (!selectedEmployee || !newTaskInput.trim()) return;
    const t = newTaskInput.trim();
    setEmployees((prev) =>
      prev.map((e) =>
        e.id === selectedEmployee.id ? { ...e, tasksAr: [t, ...e.tasksAr], tasksTr: [t, ...e.tasksTr] } : e
      )
    );
    setNewTaskInput('');
  };

  const handleToggleMeeting = () => {
    if (activeMeetingIds.length > 0) {
      setActiveMeetingIds([]);
      onShowToast?.(isAr ? '✅ انتهى الاجتماع وعاد الفريق للعمل' : '✅ Toplantı sona erdi', 'info');
    } else {
      setActiveMeetingIds(['general_manager', 'coo_operations', 'seo_copywriter', 'accountant_cfo', 'prepress_designer', 'materials_warehouse_master']);
      handleSelectPreset('office');
      onShowToast?.(isAr ? '📋 تم استدعاء القادة إلى غرفة الاجتماعات 3D' : '📋 Liderler toplantı odasına çağrıldı', 'success');
    }
  };

  const workshopWorkingCount = employees3D.filter((e) => e.department === 'workshop_machines' && e.status === 'working').length;
  const breakCount = employees3D.filter((e) => e.place === 'game_area' || e.place === 'lounge').length;

  // On-demand recent users listener: ONLY active while fullscreen operations room is open (limit 10, auto-unsubscribes on close)
  useEffect(() => {
    if (!isFullscreen) {
      setRecentUsers([]);
      setRecentUsersLoading(false);
      return;
    }
    setRecentUsersLoading(true);
    const unsubscribe = listenToRecentUsers((list) => {
      setRecentUsers(list);
      setRecentUsersLoading(false);
    }, 10);
    return () => {
      unsubscribe();
    };
  }, [isFullscreen]);

  // Zero-read live orders breakdown derived directly from existing `orders` prop
  const opsOrdersSummary = useMemo(() => {
    const received = orders.filter((o) => o.status === 'received').length;
    const production = orders.filter((o) => o.status === 'production').length;
    const packaging = orders.filter((o) => o.status === 'packaging').length;
    const latestFive = [...orders]
      .sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')))
      .slice(0, 5);
    return { received, production, packaging, latestFive };
  }, [orders]);

  return (
    <div
      ref={containerRef}
      dir={isAr ? 'rtl' : 'ltr'}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[9999] bg-slate-950 flex flex-col overflow-hidden'
          : 'relative w-full h-[78vh] min-h-[600px] rounded-2xl overflow-hidden border border-slate-300 shadow-2xl bg-slate-900'
      }
    >
      {/* ===================================================================== */}
      {/* FULL-BLEED 3D INTERACTIVE CANVAS (100% Unobstructed Center)           */}
      {/* ===================================================================== */}
      <div className="absolute inset-0">
        <VirtualOffice3D
          employees={employees3D}
          activeOrdersCount={activeOrders.length}
          selectedEmployeeId={selectedEmployeeId}
          cameraPreset={cameraPreset}
          cameraPresetNonce={cameraPresetNonce}
          focusEmployeeNonce={focusEmployeeNonce}
          navigationMode={navigationMode}
          walkControlRef={walkControlRef}
          walkTeleportTarget={walkTeleportTarget}
          onWalkPositionChange={setWalkPos}
          materials={materials.map((m) => ({
            id: m.id,
            nameAr: m.nameAr,
            qty: m.qty,
            minQty: m.minQty,
            unit: m.unitAr,
          }))}
          showBubbles={showBubbles}
          enableShadows={enableShadows}
          isAr={isAr}
          ceoFacePhotoUrl={ceoFacePhotoUrl || undefined}
          onSelectEmployee={handleSelect3DEmployee}
        />
      </div>

      {/* ===================================================================== */}
      {/* UNIFIED TOP HUD BAR (Cleanly Aligned Full-Width Row)                  */}
      {/* ===================================================================== */}
      <div className="pointer-events-none absolute top-3 inset-x-3 z-20">
        <div className="pointer-events-auto w-full rounded-2xl bg-slate-950/92 backdrop-blur-md border border-slate-700/80 px-3 py-2 text-white shadow-xl flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5">
          {/* Start: Brand + Live Status + Counters */}
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-600 text-xs font-black">
                3D
              </span>
              <div className="min-w-0">
                <div className="text-xs font-black tracking-tight leading-none truncate">
                  {isAr ? 'شركة ومطبعة علاء ريكلام 3D' : 'Alaa Reklam 3D HQ'}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5 truncate">
                  {isZeroOrderGrowthMode
                    ? isAr
                      ? '0 طلبات نشطة • الورش بالاستراحة • فريق الموقع يطور المتجر'
                      : '0 aktif sipariş • Atölye molada • Web ekibi çalışıyor'
                    : isAr
                    ? `${activeOrders.length} طلب نشط • ${workshopWorkingCount} ماكينة شغالة • ${breakCount} بالاستراحة`
                    : `${activeOrders.length} aktif sipariş • ${workshopWorkingCount} makine aktif`}
                </div>
              </div>
            </div>

            <div className="h-5 w-px bg-slate-700 hidden sm:block shrink-0" />

            {/* Live Counters */}
            <div className="hidden md:flex items-center gap-1.5 text-[11px] font-bold shrink-0">
              <span className={`px-2 py-0.5 rounded-md whitespace-nowrap ${activeOrders.length > 0 ? 'bg-emerald-600/90 text-white' : 'bg-cyan-700/90 text-white'}`}>
                <i className="fas fa-box-open ml-1" />
                {isAr ? `الطلبات: ${activeOrders.length}` : `Sipariş: ${activeOrders.length}`}
              </span>
              <span className={`px-2 py-0.5 rounded-md whitespace-nowrap ${lowMaterials.length > 0 ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-200'}`}>
                <i className="fas fa-layer-group ml-1" />
                {lowMaterials.length > 0
                  ? isAr ? `نواقص خامات: ${lowMaterials.length}` : `Eksik Malzeme: ${lowMaterials.length}`
                  : isAr ? `الخامات: ${materials.length} ✓` : `Stok: ${materials.length} ✓`}
              </span>
              {missingSeoProducts.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-600/90 text-white whitespace-nowrap">
                  <i className="fas fa-magnifying-glass-chart ml-1" />
                  {isAr ? `SEO ناقص: ${missingSeoProducts.length}` : `Eksik SEO: ${missingSeoProducts.length}`}
                </span>
              )}
            </div>
          </div>

          {/* End: Compact Action Controls (Neatly Aligned Side-by-Side) */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Pending CEO Approvals Alert Button */}
            {pendingApprovalsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveUtilityDrawer('approvals')}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                title={isAr ? 'أعمال خارج الصلاحيات بانتظار موافقة الـ CEO' : 'CEO onayı bekleyenler'}
              >
                <i className="fas fa-shield-halved" />
                <span>{isAr ? `موافقة CEO (${pendingApprovalsCount})` : `CEO Onay (${pendingApprovalsCount})`}</span>
              </button>
            )}

            {/* First-Person Walk Mode Toggle */}
            <button
              type="button"
              onClick={handleToggleWalkMode}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                navigationMode === 'walk'
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-slate-800 hover:bg-emerald-700 text-emerald-300'
              }`}
              title={isAr ? 'تجول ومشي حر داخل المكتب والمصنع كأنك تمشي معهم' : 'Serbest Yürüyüş Modu'}
            >
              <i className={`fas ${navigationMode === 'walk' ? 'fa-person-walking' : 'fa-shoe-prints'}`} />
              <span>
                {navigationMode === 'walk'
                  ? (isAr ? 'وضع المشي ✓' : 'Yürüyüş ✓')
                  : (isAr ? 'تمشّى داخل المكتب' : 'Ofiste Yürü')}
              </span>
            </button>

            {/* Auto-Pilot Real Order Preparation Toggle */}
            <button
              type="button"
              onClick={() => setAutoPilotOrders((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                autoPilotOrders
                  ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
              title={isAr ? 'التجهيز التلقائي للطلبات الجديدة فور وصولها وتوزيعها على المكائن' : 'Yeni siparişleri otomatik hazırla'}
            >
              <i className="fas fa-bolt" />
              <span className="hidden lg:inline">
                {autoPilotOrders
                  ? isAr
                    ? 'تجهيز تلقائي ✓'
                    : 'Oto-Hazırlık ✓'
                  : isAr
                  ? 'تجهيز يدوي'
                  : 'Manuel'}
              </span>
            </button>

            {/* Workshop Dispatch Mode Switcher */}
            <select
              value={workshopModeOverride}
              onChange={(e) => setWorkshopModeOverride(e.target.value as any)}
              title={isAr ? 'وضع تشغيل الورش والماكينات' : 'Atölye Modu'}
              className="bg-slate-800 text-white text-[11px] font-bold rounded-lg px-2 py-1.5 border border-slate-700 outline-none cursor-pointer"
            >
              <option value="auto">{isAr ? '🔄 ربط تلقائي بالطلبات' : '🔄 Otomatik (Sipariş)'}</option>
              <option value="force_work">{isAr ? '🏭 تشغيل كل المكائن الآن' : '🏭 Tüm Makineler Aktif'}</option>
              <option value="force_break">{isAr ? '🏓 استراحة الورش (بينغ بونغ)' : '🏓 Atölye Molası'}</option>
            </select>

            <button
              type="button"
              onClick={handleToggleMeeting}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                activeMeetingIds.length > 0 ? 'bg-violet-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
              title={isAr ? 'اجتماع القادة' : 'Toplantı'}
            >
              <i className="fas fa-users-rectangle ml-1" />
              <span className="hidden sm:inline">{activeMeetingIds.length > 0 ? (isAr ? 'إنهاء الاجتماع' : 'Bitir') : (isAr ? 'اجتماع' : 'Toplantı')}</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceReplyEnabled((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                voiceReplyEnabled ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-400'
              }`}
              title={isAr ? 'الرد الصوتي للموظفين' : 'Sesli Yanıt'}
            >
              <i className={`fas ${voiceReplyEnabled ? 'fa-volume-high' : 'fa-volume-xmark'}`} />
            </button>

            <button
              type="button"
              onClick={() => setShowBubbles((b) => !b)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                showBubbles ? 'bg-slate-700 text-white' : 'bg-slate-800 text-slate-400'
              }`}
              title={isAr ? 'إظهار/إخفاء الأسماء والحالة' : 'Etiketler'}
            >
              <i className="fas fa-comment-dots" />
            </button>

            <button
              type="button"
              onClick={() => setEnableShadows((s) => !s)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                enableShadows ? 'bg-amber-600/90 text-white' : 'bg-slate-800 text-slate-400'
              }`}
              title={
                isAr
                  ? enableShadows
                    ? 'الظلال مفعلة (اضغط للتخفيف على الأجهزة الضعيفة)'
                    : 'الظلال معطلة لتسريع الأداء (اضغط للتفعيل)'
                  : enableShadows
                  ? 'Gölgeler Açık'
                  : 'Gölgeler Kapalı'
              }
            >
              <i className="fas fa-circle-half-stroke" />
            </button>

            {isFullscreen && (
              <button
                type="button"
                onClick={() => setShowFullscreenOpsPanels((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  showFullscreenOpsPanels ? 'bg-purple-700 text-white' : 'bg-slate-800 text-slate-400'
                }`}
                title={isAr ? 'إظهار/إخفاء لوحات غرفة العمليات' : 'Operasyon Panelleri'}
              >
                <i className="fas fa-columns" />
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-black transition whitespace-nowrap cursor-pointer"
              title={isAr ? 'تكبير الشاشة' : 'Tam Ekran'}
            >
              <i className={`fas ${isFullscreen ? 'fa-compress' : 'fa-expand'} ml-1`} />
              <span className="hidden sm:inline">{isFullscreen ? (isAr ? 'تصغير' : 'Küçült') : (isAr ? 'تكبير الشاشة' : 'Tam Ekran')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* FULLSCREEN OPERATIONS ROOM OVERLAYS (Zero Center Occlusion)           */}
      {/* ===================================================================== */}
      {isFullscreen && showFullscreenOpsPanels && !selectedEmployee && (
        <>
          {/* Panel A: Live Orders & Stage Counts (0 extra Firestore reads — uses `orders` prop) */}
          <aside className="pointer-events-auto hidden lg:flex flex-col absolute top-20 bottom-24 start-3 z-20 w-[268px] rounded-2xl bg-slate-950/90 border border-slate-700/80 text-white shadow-2xl overflow-hidden">
            <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <i className="fas fa-box-open text-orange-400 text-xs" />
                <span className="text-xs font-black truncate">
                  {isAr ? 'الطلبات المباشرة' : 'Canlı Siparişler'}
                </span>
              </div>
              <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-slate-800 text-slate-200" dir="ltr">
                {orders.length.toLocaleString('en-US')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-2.5 border-b border-slate-800/80">
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-2 py-1.5 text-center">
                <div className="text-[10px] text-slate-400 truncate">{isAr ? 'مستلم' : 'Alındı'}</div>
                <div className="text-sm font-black font-mono tabular-nums text-sky-400 mt-0.5" dir="ltr">
                  {opsOrdersSummary.received.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-2 py-1.5 text-center">
                <div className="text-[10px] text-slate-400 truncate">{isAr ? 'إنتاج' : 'Üretim'}</div>
                <div className="text-sm font-black font-mono tabular-nums text-amber-400 mt-0.5" dir="ltr">
                  {opsOrdersSummary.production.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-2 py-1.5 text-center">
                <div className="text-[10px] text-slate-400 truncate">{isAr ? 'تغليف' : 'Paket'}</div>
                <div className="text-sm font-black font-mono tabular-nums text-emerald-400 mt-0.5" dir="ltr">
                  {opsOrdersSummary.packaging.toLocaleString('en-US')}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              <div className="text-[10px] font-bold text-slate-400 px-0.5">
                {isAr ? 'آخر 5 طلبات' : 'Son 5 Sipariş'}
              </div>
              {opsOrdersSummary.latestFive.length === 0 ? (
                <div className="text-[11px] text-slate-400 text-center py-6">
                  {isAr ? 'لا توجد طلبات حالياً' : 'Henüz sipariş yok'}
                </div>
              ) : (
                opsOrdersSummary.latestFive.map((ord) => {
                  const amountNum = Number(ord.totalAmount ?? (ord as any).total ?? 0);
                  const safeAmount = Number.isFinite(amountNum) ? `${amountNum.toLocaleString('en-US')} TL` : '0 TL';
                  const stLabel =
                    ord.status === 'received'
                      ? isAr ? 'مستلم' : 'Alındı'
                      : ord.status === 'production'
                      ? isAr ? 'إنتاج' : 'Üretim'
                      : ord.status === 'packaging'
                      ? isAr ? 'تغليف' : 'Paket'
                      : ord.status === 'delivery'
                      ? isAr ? 'شحن' : 'Kargo'
                      : ord.status === 'delivered'
                      ? isAr ? 'تم التسليم' : 'Teslim'
                      : ord.status;
                  return (
                    <div
                      key={ord.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 px-2.5 py-2 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold text-orange-300 truncate" dir="ltr">
                          #{formatOrderId(ord.id)}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 whitespace-nowrap">
                          {stLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-200 truncate">
                          {ord.customerName || (isAr ? 'عميل' : 'Müşteri')}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-emerald-300 shrink-0" dir="ltr">
                          {safeAmount}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Panel B: Latest 10 Recent Registrations (single limit(10) orderBy createdAt desc listener, fullscreen-only) */}
          <aside className="pointer-events-auto hidden lg:flex flex-col absolute top-20 bottom-24 end-3 z-20 w-[268px] rounded-2xl bg-slate-950/90 border border-slate-700/80 text-white shadow-2xl overflow-hidden">
            <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <i className="fas fa-user-clock text-purple-400 text-xs" />
                <span className="text-xs font-black truncate">
                  {isAr ? 'آخر 10 تسجيلات جديدة' : 'Son 10 Yeni Kayıt'}
                </span>
              </div>
              <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-slate-800 text-slate-200" dir="ltr">
                {recentUsers.length.toLocaleString('en-US')}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {recentUsersLoading ? (
                <div className="text-[11px] text-slate-400 text-center py-6">
                  {isAr ? 'جاري التحميل...' : 'Yükleniyor...'}
                </div>
              ) : recentUsers.length === 0 ? (
                <div className="text-[11px] text-slate-400 text-center py-6">
                  {isAr ? 'لا توجد حسابات مسجلة بعد' : 'Henüz kayıtlı kullanıcı yok'}
                </div>
              ) : (
                recentUsers.map((usr) => {
                  const displayName = usr.name || usr.displayName || usr.email || (isAr ? 'عضو' : 'Üye');
                  const rawDate = (usr as any).lastLoginAt || usr.createdAt;
                  const formattedDate = rawDate
                    ? new Date(rawDate).toLocaleDateString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })
                    : '';
                  return (
                    <div
                      key={usr.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 px-2.5 py-2 flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-white truncate">{displayName}</span>
                        {formattedDate && (
                          <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0" dir="ltr">
                            {formattedDate}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span className="truncate" dir="ltr">
                          {usr.email || usr.phone || '—'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-purple-950/90 text-purple-200 border border-purple-800/60 shrink-0">
                          {usr.isAdmin || usr.role === 'super_admin'
                            ? isAr ? 'إدارة' : 'Admin'
                            : isAr ? 'عميل' : 'Üye'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </>
      )}

      {/* ===================================================================== */}
      {/* INTERACTIVE 3D EMPLOYEE VOICE & TEXT DRAWER (Opens on Click in 3D)    */}
      {/* ===================================================================== */}
      {selectedEmployee && (
        <div className="absolute top-16 bottom-24 start-3 z-30 w-[360px] max-w-[94vw] rounded-2xl bg-slate-950/95 border border-orange-500/60 text-white shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="p-3 bg-slate-900 border-b border-slate-800 flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="h-10 w-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow overflow-hidden border border-slate-700"
                style={{ backgroundColor: selectedEmployee.avatarShirtColor }}
              >
                {selectedEmployee.facePhotoUrl ? (
                  <img
                    src={selectedEmployee.facePhotoUrl}
                    alt={selectedEmployee.customNameAr}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <i className={`fas ${selectedEmployee.icon}`} />
                )}
              </div>
              <div className="min-w-0">
                {editingName ? (
                  <div className="flex items-center gap-1">
                    <input
                      value={tempNameInput}
                      onChange={(e) => setTempNameInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSaveEmployeeName()}
                      className="w-40 bg-slate-800 border border-orange-500 rounded px-2 py-0.5 text-xs text-white outline-none"
                      autoFocus
                    />
                    <button onClick={handleSaveEmployeeName} className="px-2 py-0.5 bg-emerald-600 rounded text-[11px] font-bold">
                      ✓
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-black truncate">
                      {isAr ? selectedEmployee.customNameAr : selectedEmployee.customNameTr}
                    </h3>
                    <button
                      onClick={() => {
                        setTempNameInput(isAr ? selectedEmployee.customNameAr : selectedEmployee.customNameTr);
                        setEditingName(true);
                      }}
                      className="text-slate-400 hover:text-orange-400 text-[11px]"
                      title={isAr ? 'تعديل الاسم' : 'İsmi Düzenle'}
                    >
                      <i className="fas fa-pen" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                      selectedEmployee.employeeType === 'ceo'
                        ? 'bg-amber-500 text-slate-950'
                        : selectedEmployee.employeeType === 'human'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-sky-600 text-white'
                    }`}
                  >
                    {selectedEmployee.employeeType === 'ceo'
                      ? (isAr ? '👑 CEO' : '👑 CEO')
                      : selectedEmployee.employeeType === 'human'
                      ? (isAr ? '👤 موظف حقيقي' : '👤 Gerçek Çalışan')
                      : (isAr ? '🤖 وكيل AI' : '🤖 AI Ajan')}
                  </span>
                  <p className="text-[10px] text-slate-300 truncate">
                    {isAr ? selectedEmployee.roleTitleAr : selectedEmployee.roleTitleTr}
                  </p>
                </div>
              </div>
            </div>
            <button
              onClick={() => setSelectedEmployeeId(null)}
              className="h-7 w-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs shrink-0"
            >
              <i className="fas fa-times" />
            </button>
          </div>

          {/* Official @met4citizen/talkinghead Interactive 3D Human Viewport */}
          <TalkingHeadAvatarStage
            avatarUrl={
              selectedEmployee.avatarGlbUrl && isSafeAvatarUrl(selectedEmployee.avatarGlbUrl)
                ? selectedEmployee.avatarGlbUrl
                : getEmployeeBodyGender(selectedEmployee) === 'F'
                ? '/avatars/brunette.glb'
                : '/avatars/avatarsdk.glb'
            }
            body={getEmployeeBodyGender(selectedEmployee)}
            shirtColor={selectedEmployee.avatarShirtColor}
            hairColor={selectedEmployee.avatarHairColor}
            skinTone={selectedEmployee.skinTone || getDefaultSkinToneForEmployee(selectedEmployee.id)}
            facePhotoUrl={selectedEmployee.facePhotoUrl}
            outfitPhotoUrl={selectedEmployee.outfitPhotoUrl}
            fullPhotoUrl={selectedEmployee.fullPhotoUrl}
            faceZoom={selectedEmployee.faceZoom}
            faceOffsetY={selectedEmployee.faceOffsetY}
            faceShape={selectedEmployee.faceShape}
            hairStyle={selectedEmployee.hairStyle}
            outfitStyle={selectedEmployee.outfitStyle}
            bodyShape={selectedEmployee.bodyShape}
            lipColor={selectedEmployee.lipColor}
            showGlasses={selectedEmployee.showGlasses}
            showEarrings={selectedEmployee.showEarrings}
            employeeName={isAr ? selectedEmployee.customNameAr : selectedEmployee.customNameTr}
            isSpeaking={speakingAgentId === selectedEmployee.id}
            speechText={speakingText}
            speechNonce={speakingNonce}
            isAr={isAr}
            onUploadFacePhoto={handleUploadFacePhoto}
            onUploadOutfitPhoto={handleUploadOutfitPhoto}
            onApplyAttachedRealPhoto={handleApplyAttachedRealPhoto}
            onOpenCharacterStudio={() => setEmployeeDrawerTab('settings')}
          />

          {/* 3-Tab Switcher: Chat & Commands | Live Work & Links | Settings & 3D Avatar */}
          <div className="grid grid-cols-3 bg-slate-900/90 border-b border-slate-800 p-1 gap-1 text-[11px] font-bold">
            <button
              onClick={() => setEmployeeDrawerTab('chat')}
              className={`py-1.5 rounded-lg transition ${
                employeeDrawerTab === 'chat' ? 'bg-orange-600 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              💬 {isAr ? 'أوامر AI' : 'Komutlar'}
            </button>
            <button
              onClick={() => setEmployeeDrawerTab('work')}
              className={`py-1.5 rounded-lg transition ${
                employeeDrawerTab === 'work' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              🔗 {isAr ? 'روابط وعمله' : 'İş & Linkler'}
            </button>
            <button
              onClick={() => setEmployeeDrawerTab('settings')}
              className={`py-1.5 rounded-lg transition ${
                employeeDrawerTab === 'settings' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              ⚙️ {isAr ? 'إعدادات/3D' : 'Ayar/3D'}
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar text-xs">
            {/* =============================================================== */}
            {/* TAB 1: VOICE & TEXT COMMANDS                                    */}
            {/* =============================================================== */}
            {employeeDrawerTab === 'chat' && (
              <>
                {selectedEmployee.machineNameAr && (
                  <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5">
                    <div className="font-bold text-orange-400 text-[11px]">
                      {isAr ? selectedEmployee.machineNameAr : selectedEmployee.machineNameTr}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">{selectedEmployee.machineSpecsAr}</div>
                  </div>
                )}

                {/* Strict Authority Boundary Card */}
                <div className="rounded-xl bg-amber-950/40 border border-amber-700/50 p-2.5 space-y-1">
                  <div className="font-bold text-amber-300 text-[11px] flex items-center gap-1.5">
                    <i className="fas fa-shield-halved" />
                    <span>{isAr ? 'صلاحيات هذا الموظف (ما عداها يرجع للـ CEO أولاً)' : 'Yetki Sınırları (Diğerleri CEO Onayına Gider)'}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedEmployee.permissionsLabelAr.map((perm, idx) => (
                      <span key={idx} className="text-[10px] bg-slate-900/90 border border-amber-800/50 text-amber-100 px-2 py-0.5 rounded-md">
                        ✓ {perm}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Quick Voice & Text Command Box */}
                <div className="rounded-xl bg-slate-900 border border-slate-700 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[11px] text-sky-400">
                      <i className="fas fa-microphone-lines ml-1" />
                      {isAr ? 'تحدث أو اكتب أمراً مباشراً (Gemini AI)' : 'Sesli veya Yazılı Komut Ver'}
                    </span>
                    <button
                      onClick={() => handleToggleVoiceRecognition('selected')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                        isListeningVoice && voiceTargetMode === 'selected'
                          ? 'bg-red-600 text-white'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      <i className={`fas ${isListeningVoice && voiceTargetMode === 'selected' ? 'fa-stop' : 'fa-microphone'} ml-1`} />
                      {isListeningVoice && voiceTargetMode === 'selected'
                        ? (isAr ? 'جاري الاستماع...' : 'Dinleniyor...')
                        : (isAr ? 'تكلم الآن' : 'Konuş')}
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      value={directInput}
                      onChange={(e) => setDirectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && directInput.trim()) {
                          handleRunCommand(selectedEmployee.id, directInput);
                          setDirectInput('');
                        }
                      }}
                      placeholder={isAr ? 'مثال: افحص الطلبات، حسّن SEO، حدث المخزون...' : 'Komutunuzu yazın...'}
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-orange-500"
                    />
                    <button
                      disabled={Boolean(runningAgentId)}
                      onClick={() => {
                        handleRunCommand(selectedEmployee.id, directInput || undefined);
                        setDirectInput('');
                      }}
                      className="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black text-xs shrink-0"
                    >
                      {runningAgentId === selectedEmployee.id ? (
                        <i className="fas fa-spinner fa-spin" />
                      ) : (
                        <i className="fas fa-paper-plane" />
                      )}
                    </button>
                  </div>

                  {/* Quick 1-click Specialty Prompts */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedEmployee.quickPromptsAr.map((qp, i) => (
                      <button
                        key={i}
                        disabled={Boolean(runningAgentId)}
                        onClick={() => handleRunCommand(selectedEmployee.id, qp)}
                        className="text-right text-[10px] bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 px-2 py-1 rounded-lg transition"
                      >
                        ⚡ {qp}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Latest AI Execution Report */}
                {selectedEmployee.lastReportAr && (
                  <div className="rounded-xl bg-emerald-950/60 border border-emerald-700/60 p-2.5">
                    <div className="flex items-center justify-between text-[10px] text-emerald-300 font-bold mb-1">
                      <span><i className="fas fa-check-circle ml-1" />{isAr ? 'آخر تقرير تنفيذي' : 'Son Rapor'}</span>
                      <button
                        onClick={() => speakEmployeeReply(selectedEmployee.id, selectedEmployee.lastReportAr || '')}
                        className="text-sky-300 hover:text-white"
                        title={isAr ? 'استمع للتقرير' : 'Dinle'}
                      >
                        <i className="fas fa-volume-high" />
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-100 leading-relaxed">{selectedEmployee.lastReportAr}</p>
                  </div>
                )}

                {/* Assigned Tasks + Add Task */}
                <div className="space-y-1.5">
                  <div className="font-bold text-slate-300 text-[11px]">{isAr ? 'المهام المخصصة:' : 'Görevler:'}</div>
                  {selectedEmployee.tasksAr.map((t, i) => (
                    <div key={i} className="rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-200">
                      • {t}
                    </div>
                  ))}
                  <div className="flex gap-1 pt-1">
                    <input
                      value={newTaskInput}
                      onChange={(e) => setNewTaskInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddCustomTask()}
                      placeholder={isAr ? 'أضف مهمة دائمة لهذا الموظف...' : 'Yeni görev ekle...'}
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white outline-none"
                    />
                    <button
                      onClick={handleAddCustomTask}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-orange-400 font-bold text-xs"
                    >
                      +
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* =============================================================== */}
            {/* TAB 2: LIVE WORK MONITOR + INTERNAL & EXTERNAL WORK LINKS       */}
            {/* =============================================================== */}
            {employeeDrawerTab === 'work' && (
              <>
                {/* Internal Site Workspace Card */}
                <div className="rounded-xl bg-slate-900 border border-emerald-700/60 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-emerald-400">
                      <i className="fas fa-globe ml-1" />
                      {isAr ? 'قسمه الفعلي داخل الموقع:' : 'Site İçi Çalışma Bölümü:'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">/{lang}/admin?adminTab={selectedEmployee.linkedAdminTab}</span>
                  </div>
                  <div className="text-xs font-bold text-white">
                    {isAr ? selectedEmployee.linkedTabLabelAr : selectedEmployee.linkedTabLabelTr}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      onClick={() => onNavigateToTab(selectedEmployee.linkedAdminTab)}
                      className="py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-orange-600 text-white text-[11px] font-bold transition text-center"
                    >
                      <i className="fas fa-folder-open ml-1" />
                      {isAr ? 'فتح القسم هنا' : 'Burada Aç'}
                    </button>
                    <a
                      href={`/${lang}/admin?adminTab=${encodeURIComponent(selectedEmployee.linkedAdminTab)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black transition text-center flex items-center justify-center gap-1"
                    >
                      <i className="fas fa-arrow-up-right-from-square" />
                      <span>{isAr ? 'فتح بتبويب جديد' : 'Yeni Sekmede Aç'}</span>
                    </a>
                  </div>
                </div>

                {/* External / Off-Site Work Link Card */}
                <div className="rounded-xl bg-slate-900 border border-sky-700/60 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-sky-400">
                      <i className="fas fa-link ml-1" />
                      {isAr ? 'رابط عمله الخارجي (خارج الموقع):' : 'Harici Çalışma Bağlantısı:'}
                    </span>
                    <button
                      onClick={() => setEmployeeDrawerTab('settings')}
                      className="text-[10px] text-slate-400 hover:text-sky-300 underline"
                    >
                      {isAr ? 'تعديل الرابط' : 'Düzenle'}
                    </button>
                  </div>
                  {isSafeExternalUrl(selectedEmployee.externalWorkUrl) ? (
                    <>
                      <div className="text-[11px] text-slate-200 font-bold">
                        {selectedEmployee.externalWorkLabelAr || selectedEmployee.externalWorkUrl}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate" dir="ltr">
                        {selectedEmployee.externalWorkUrl}
                      </div>
                      <a
                        href={selectedEmployee.externalWorkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-black transition flex items-center justify-center gap-1.5"
                      >
                        <i className="fas fa-arrow-up-right-from-square" />
                        <span>{isAr ? 'افتح وشاهد عمله الآن (تبويب جديد)' : 'Harici Linki Aç'}</span>
                      </a>
                    </>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      {isAr
                        ? 'لم يتم ربط رابط خارجي بعد. اضغط "تعديل الرابط" لإضافة رابط (واتساب، Meta Ads، Google Drive، إلخ).'
                        : 'Henüz harici bağlantı eklenmedi.'}
                    </div>
                  )}
                </div>

                {/* Live Work Monitor Feed (Real Firestore Data!) */}
                <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-amber-400">
                      <i className="fas fa-eye ml-1" />
                      {isAr ? 'مراقبة عمله الحي الآن:' : 'Canlı İş Akışı:'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {isAr ? `مُنجز: ${selectedEmployee.totalTasksDone}` : `Tamamlanan: ${selectedEmployee.totalTasksDone}`}
                    </span>
                  </div>

                  {/* Bio summary */}
                  {selectedEmployee.bioNotesAr && (
                    <p className="text-[11px] text-slate-300 bg-slate-950/70 rounded-lg p-2 border border-slate-800 leading-relaxed">
                      {selectedEmployee.bioNotesAr}
                    </p>
                  )}

                  {/* Context-specific live items from Firestore */}
                  {(selectedEmployee.linkedAdminTab === 'orders' ||
                    selectedEmployee.linkedAdminTab === 'print_files' ||
                    selectedEmployee.linkedAdminTab === 'kanban' ||
                    selectedEmployee.linkedAdminTab === 'manufacturing') && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold text-slate-400">
                        {isAr ? `الطلبات النشطة في خطه (${activeOrders.length}):` : `Aktif Siparişler (${activeOrders.length}):`}
                      </div>
                      {activeOrders.length === 0 ? (
                        <div className="text-[11px] text-cyan-300 bg-cyan-950/40 rounded-lg p-2">
                          {isAr ? 'لا توجد طلبات نشطة حالياً — الموظف متاح للاستراحة أو لمهامك الخاصة.' : 'Aktif sipariş yok.'}
                        </div>
                      ) : (
                        activeOrders.slice(0, 4).map((o) => (
                          <div key={o.id} className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-[11px] text-white truncate">
                                #{formatOrderId(o.id)} — {o.customerName || (isAr ? 'عميل' : 'Müşteri')}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {isAr ? `الحالة: ${o.status}` : `Durum: ${o.status}`}
                              </div>
                            </div>
                            <span className="text-[10px] font-mono text-emerald-400 shrink-0">{o.total} ₺</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {selectedEmployee.linkedAdminTab === 'products' && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold text-slate-400">
                        {isAr ? `منتجات ينقصها SEO (${missingSeoProducts.length}):` : `Eksik SEO (${missingSeoProducts.length}):`}
                      </div>
                      {missingSeoProducts.length === 0 ? (
                        <div className="text-[11px] text-emerald-300 bg-emerald-950/40 rounded-lg p-2">
                          ✅ {isAr ? `جميع المنتجات (${products.length}) مكتملة الـ SEO!` : 'Tüm ürünler SEO uyumlu!'}
                        </div>
                      ) : (
                        missingSeoProducts.slice(0, 4).map((p) => (
                          <div key={p.id} className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-white truncate">{isAr ? p.nameAr : p.nameTr}</span>
                            <span className="text-[10px] text-amber-400 shrink-0">SEO ناقص</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {(selectedEmployee.linkedAdminTab === 'messages' ||
                    selectedEmployee.linkedAdminTab === 'chats' ||
                    selectedEmployee.linkedAdminTab === 'complaints') && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold text-slate-400">
                        {isAr
                          ? `الشكاوى المفتوحة: ${openComplaintsCount} • الرسائل غير المقروءة: ${unreadTicketsCount}`
                          : `Açık Şikayet: ${openComplaintsCount} • Okunmamış: ${unreadTicketsCount}`}
                      </div>
                      {complaints.filter((c) => c.status === 'open').slice(0, 3).map((c) => (
                        <div key={c.id} className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5">
                          <div className="text-[11px] font-bold text-amber-300 truncate">{c.subject}</div>
                          <div className="text-[10px] text-slate-400 truncate">{c.message}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedEmployee.id === 'materials_warehouse_master' && lowMaterials.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-red-400">
                        {isAr ? `⚠️ خامات قريبة من النفاد (${lowMaterials.length}):` : `⚠️ Kritik Stok (${lowMaterials.length}):`}
                      </div>
                      {lowMaterials.slice(0, 4).map((m) => (
                        <div key={m.id} className="rounded-lg bg-red-950/40 border border-red-800/60 px-2.5 py-1 flex justify-between text-[11px]">
                          <span className="truncate">{m.nameAr}</span>
                          <span className="font-mono text-red-300 shrink-0">{m.qty} {m.unitAr}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Recent activity reports by this employee */}
                  {chatMessages.filter((m) => m.senderId === selectedEmployee.id).slice(-2).map((m) => (
                    <div key={m.id} className="rounded-lg bg-slate-950 border border-slate-800 p-2 space-y-0.5">
                      <div className="text-[9px] text-slate-500">
                        {formatTimeLatin(m.timestamp, lang)}
                      </div>
                      <p className="text-[11px] text-slate-200 leading-relaxed">{isAr ? m.textAr : m.textTr}</p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* =============================================================== */}
            {/* TAB 3: FULL 3D CHARACTER & FACE STUDIO FIRST + EMPLOYEE INFO    */}
            {/* =============================================================== */}
            {employeeDrawerTab === 'settings' && (
              <div className="space-y-3">
                {/* =========================================================== */}
                {/* 1. COMPLETE 3D CHARACTER, FACE, HAIR & BODY STUDIO (TOP!)   */}
                {/* =========================================================== */}
                <div className="rounded-xl bg-slate-900 border-2 border-orange-500/80 p-3 space-y-3 shadow-xl">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-orange-300 flex items-center gap-1.5">
                      <i className="fas fa-sliders" />
                      <span>
                        {isAr
                          ? '🎨 استوديو اختيار وتعديل شكل الموظف 3D (الوجه، الشعر، الجسم)'
                          : '🎨 3D Karakter, Yüz, Saç ve Vücut Stüdyosu'}
                      </span>
                    </span>
                  </div>

                  {/* A. Base Gender / 3D Human Model Selector */}
                  <div>
                    <span className="block text-[9px] text-slate-400 mb-1">
                      {isAr ? '1. النموذج البشري الأساسي (رجل / سيدة):' : '1. Temel İnsan Modeli:'}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateSelectedEmployee({
                            bodyGender: 'F',
                            avatarGlbUrl: '/avatars/brunette.glb',
                          })
                        }
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                          getEmployeeBodyGender(selectedEmployee) === 'F'
                            ? 'bg-rose-600 border-rose-400 text-white'
                            : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        👩 {isAr ? 'نموذج سيدة واقعي 3D' : 'Gerçekçi Kadın 3D'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateSelectedEmployee({
                            bodyGender: 'M',
                            avatarGlbUrl: '/avatars/avatarsdk.glb',
                          })
                        }
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                          getEmployeeBodyGender(selectedEmployee) === 'M'
                            ? 'bg-sky-600 border-sky-400 text-white'
                            : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        👨 {isAr ? 'نموذج رجل واقعي 3D' : 'Gerçekçi Erkek 3D'}
                      </button>
                    </div>
                  </div>

                  {/* B. 6 Ready-Made Character Look Presets (Choose Any Look Instantly) */}
                  <div>
                    <span className="block text-[9px] text-slate-400 mb-1">
                      {isAr ? '2. قوالب شخصيات جاهزة (اختر إطلالة الموظف بضغطة واحدة):' : '2. Hazır Karakter Görünümleri:'}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleApplyAttachedRealPhoto}
                        className="p-2 rounded-lg bg-gradient-to-r from-rose-600/90 to-orange-600/90 hover:from-rose-500 hover:to-orange-500 text-white text-[9px] font-black text-right border border-orange-300/40 transition cursor-pointer"
                      >
                        ✨ {isAr ? 'إطلالة الصورة الحقيقية (الوجه الحقيقي + الفستان الرمادي الحقيقي)' : 'Gerçek Fotoğraf Görünümü (Gerçek Yüz + Gri Elbise)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateSelectedEmployee({
                            bodyGender: 'F',
                            avatarGlbUrl: '/avatars/brunette.glb',
                            faceShape: 'sculpted',
                            skinTone: '#f2ceb6',
                            avatarHairColor: '#5c3317',
                            hairStyle: 'down',
                            avatarShirtColor: '#1e293b',
                            outfitStyle: 'formal',
                            bodyShape: 'slim_feminine',
                            lipColor: '#d45776',
                            showGlasses: false,
                            showEarrings: true,
                          });
                        }}
                        className="p-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 text-[9px] font-bold text-right border border-slate-700 transition cursor-pointer"
                      >
                        👩‍💼 {isAr ? 'سيدة أعمال رسمية (شعر منسدل + بدلة)' : 'Resmi İş Kadını (Açık Saç + Takım)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateSelectedEmployee({
                            bodyGender: 'F',
                            avatarGlbUrl: '/avatars/brunette.glb',
                            faceShape: 'oval_slim',
                            skinTone: '#f5d6c3',
                            avatarHairColor: '#c89d54',
                            hairStyle: 'bun',
                            avatarShirtColor: '#be123c',
                            outfitStyle: 'dress',
                            bodyShape: 'slim_feminine',
                            lipColor: '#8f1d35',
                            showGlasses: false,
                            showEarrings: true,
                          });
                        }}
                        className="p-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 text-[9px] font-bold text-right border border-slate-700 transition cursor-pointer"
                      >
                        👩‍🎨 {isAr ? 'إطلالة أنيقة (شعر أشقر + فستان عنابي)' : 'Şık Görünüm (Sarı Saç + Bordo Elbise)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateSelectedEmployee({
                            bodyGender: 'M',
                            avatarGlbUrl: '/avatars/avatarsdk.glb',
                            faceShape: 'sculpted',
                            skinTone: '#e5b894',
                            avatarHairColor: '#141110',
                            avatarShirtColor: '#1e293b',
                            outfitStyle: 'formal',
                            bodyShape: 'standard',
                            showGlasses: false,
                          });
                        }}
                        className="p-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 text-[9px] font-bold text-right border border-slate-700 transition cursor-pointer"
                      >
                        👨‍💼 {isAr ? 'مدير رسمي (رجل - بدلة كحلي/أسود)' : 'Resmi Yönetici (Erkek - Koyu Takım)'}
                      </button>
                    </div>
                  </div>

                  {/* C. 3D Face Shape Sculptor (Choose Exact Face Proportions) */}
                  <div className="pt-2 border-t border-slate-800">
                    <span className="block text-[9px] text-slate-400 mb-1">
                      {isAr ? '3. اختيار شكل ونحت الوجه 3D:' : '3. 3D Yüz Şekli Seçimi:'}
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'oval_slim', labelAr: 'بيضاوي ناعم', labelTr: 'İnce Oval' },
                          { id: 'sculpted', labelAr: 'منحوت الفك', labelTr: 'Keskin Hat' },
                          { id: 'natural', labelAr: 'طبيعي متناسق', labelTr: 'Doğal' },
                          { id: 'round', labelAr: 'ممتلئ', labelTr: 'Dolgun' },
                        ] as const
                      ).map((fs) => {
                        const currentShape =
                          selectedEmployee.faceShape ||
                          (getEmployeeBodyGender(selectedEmployee) === 'F' ? 'oval_slim' : 'natural');
                        return (
                          <button
                            key={fs.id}
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ faceShape: fs.id })}
                            className={`py-1.5 px-1 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              currentShape === fs.id
                                ? 'bg-orange-600 border-orange-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {isAr ? fs.labelAr : fs.labelTr}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* D. Real Face Photo + Real Outfit/Dress Photo Upload + 1-Click Attached Photo */}
                  <div className="pt-2 border-t border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black text-orange-300">
                        📸 {isAr ? 'الوجه الحقيقي واللبس الحقيقي على المجسم 3D:' : 'Gerçek Yüz ve Gerçek Kıyafet:'}
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyAttachedRealPhoto}
                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[9px] font-black transition cursor-pointer"
                      >
                        ✨ {isAr ? 'تطبيق الوجه واللبس المرفق' : 'Ekli Yüz & Kıyafeti Uygula'}
                      </button>
                    </div>

                    {/* Side-by-Side Real Face & Real Outfit Cards */}
                    <div className="grid grid-cols-2 gap-2">
                      {/* Card 1: Real Face Photo */}
                      <div className="rounded-xl bg-slate-950/90 border border-orange-500/50 p-2 flex flex-col items-center gap-1.5">
                        <span className="text-[9px] font-black text-orange-300">
                          {isAr ? '1. صورة الوجه الحقيقي' : '1. Gerçek Yüz'}
                        </span>
                        <div className="h-16 w-16 rounded-xl bg-slate-900 border-2 border-orange-500/70 overflow-hidden flex items-center justify-center shrink-0">
                          {selectedEmployee.facePhotoUrl ? (
                            <img
                              src={selectedEmployee.facePhotoUrl}
                              alt={selectedEmployee.customNameAr}
                              className="w-full h-full object-cover object-center"
                            />
                          ) : (
                            <i className="fas fa-user-circle text-2xl text-slate-500" />
                          )}
                        </div>
                        <label className="w-full py-1.5 px-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[9px] font-black text-center cursor-pointer transition">
                          <i className="fas fa-camera ml-1" />
                          {isAr ? 'ارفع صورة (وجه + لبس)' : 'Fotoğraf Yükle'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadFacePhoto(f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>

                      {/* Card 2: Real Outfit / Dress Fabric Photo */}
                      <div className="rounded-xl bg-slate-950/90 border border-rose-500/50 p-2 flex flex-col items-center gap-1.5">
                        <span className="text-[9px] font-black text-rose-300">
                          {isAr ? '2. صورة اللبس / الفستان الحقيقي' : '2. Gerçek Elbise / Kıyafet'}
                        </span>
                        <div className="h-16 w-16 rounded-xl bg-slate-900 border-2 border-rose-500/70 overflow-hidden flex items-center justify-center shrink-0">
                          {selectedEmployee.outfitPhotoUrl ? (
                            <img
                              src={selectedEmployee.outfitPhotoUrl}
                              alt="Outfit texture"
                              className="w-full h-full object-cover object-center"
                            />
                          ) : (
                            <i className="fas fa-shirt text-2xl text-slate-500" />
                          )}
                        </div>
                        <label className="w-full py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[9px] font-black text-center cursor-pointer transition">
                          <i className="fas fa-shirt ml-1" />
                          {isAr ? 'تغيير صورة اللبس فقط' : 'Kıyafet Fotoğrafı'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadOutfitPhoto(f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {(selectedEmployee.facePhotoUrl || selectedEmployee.outfitPhotoUrl) && (
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateSelectedEmployee({
                            facePhotoUrl: undefined,
                            outfitPhotoUrl: undefined,
                            fullPhotoUrl: undefined,
                            faceZoom: 1.0,
                            faceOffsetY: 0.0,
                          })
                        }
                        className="w-full py-1 rounded-lg bg-slate-800 hover:bg-red-800 text-slate-200 text-[9px] font-bold transition cursor-pointer"
                      >
                        <i className="fas fa-trash-alt ml-1" />
                        {isAr ? 'إزالة الصور والعودة للمجسم الثلاثي الأبعاد الافتراضي' : 'Fotoğrafları Kaldır'}
                      </button>
                    )}

                    {/* Live Face Zoom & Vertical Offset Sliders when a face photo is active */}
                    {selectedEmployee.facePhotoUrl && (
                      <div className="grid grid-cols-2 gap-2 bg-slate-950/80 border border-slate-800 rounded-lg p-2">
                        <div>
                          <div className="flex items-center justify-between text-[9px] text-slate-300 mb-1">
                            <span>{isAr ? 'حجم الوجه على 3D:' : 'Yüz Boyutu:'}</span>
                            <span className="font-mono text-orange-400">
                              {Math.round((selectedEmployee.faceZoom || 1) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.8}
                            max={1.4}
                            step={0.05}
                            value={selectedEmployee.faceZoom || 1.0}
                            onChange={(e) =>
                              handleUpdateSelectedEmployee({ faceZoom: parseFloat(e.target.value) })
                            }
                            className="w-full accent-orange-500 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[9px] text-slate-300 mb-1">
                            <span>{isAr ? 'موضع الوجه عمودياً:' : 'Dikey Konum:'}</span>
                            <span className="font-mono text-orange-400">
                              {Math.round((selectedEmployee.faceOffsetY || 0) * 100)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.08}
                            max={0.08}
                            step={0.01}
                            value={selectedEmployee.faceOffsetY || 0.0}
                            onChange={(e) =>
                              handleUpdateSelectedEmployee({ faceOffsetY: parseFloat(e.target.value) })
                            }
                            className="w-full accent-orange-500 cursor-pointer"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* E. Full Hair, Body, Outfit, Skin & Makeup Controls with Custom Color Pickers */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    {/* 1. Hair Style & Hair Color */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'تسريحة الشعر:' : 'Saç Modeli:'}
                        </span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ hairStyle: 'bun' })}
                            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              (selectedEmployee.hairStyle || 'bun') === 'bun'
                                ? 'bg-orange-600 border-orange-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'مسحوب كعكة' : 'Topuz'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ hairStyle: 'down' })}
                            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              selectedEmployee.hairStyle === 'down'
                                ? 'bg-orange-600 border-orange-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'منسدل' : 'Açık'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'لون الشعر:' : 'Saç Rengi:'}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {HAIR_COLOR_PRESETS.map((hc) => {
                            const active =
                              (selectedEmployee.avatarHairColor || '#141110').toLowerCase() === hc.hex.toLowerCase();
                            return (
                              <button
                                key={hc.id}
                                type="button"
                                onClick={() => handleUpdateSelectedEmployee({ avatarHairColor: hc.hex })}
                                className={`h-5 w-5 rounded-full border-2 transition cursor-pointer ${
                                  active ? 'border-orange-400 scale-110' : 'border-slate-600 hover:scale-105'
                                }`}
                                style={{ backgroundColor: hc.hex }}
                                title={isAr ? hc.labelAr : hc.labelTr}
                              />
                            );
                          })}
                          <input
                            type="color"
                            value={selectedEmployee.avatarHairColor || '#141110'}
                            onChange={(e) => handleUpdateSelectedEmployee({ avatarHairColor: e.target.value })}
                            className="h-5 w-5 rounded border border-slate-600 bg-transparent cursor-pointer"
                            title={isAr ? 'اختر أي لون شعر مخصص' : 'Özel saç rengi'}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 2. Outfit Cut & Body Sculpt */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'تفصيل اللباس:' : 'Kıyafet Kesimi:'}
                        </span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSelectedEmployee({ outfitStyle: 'dress', bodyShape: 'slim_feminine' })
                            }
                            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              (selectedEmployee.outfitStyle || 'dress') === 'dress'
                                ? 'bg-rose-600 border-rose-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'فستان بلا أكمام' : 'Askılı Elbise'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ outfitStyle: 'formal' })}
                            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              selectedEmployee.outfitStyle === 'formal'
                                ? 'bg-rose-600 border-rose-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'طقم رسمي' : 'Resmi Takım'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'نحت الجسم والخصر:' : 'Vücut Formu:'}
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ bodyShape: 'slim_feminine' })}
                            className={`py-1 px-1 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              (selectedEmployee.bodyShape || 'slim_feminine') === 'slim_feminine'
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'رشيق' : 'İnce'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ bodyShape: 'standard' })}
                            className={`py-1 px-1 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              selectedEmployee.bodyShape === 'standard'
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'متناسق' : 'Normal'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedEmployee({ bodyShape: 'athletic' })}
                            className={`py-1 px-1 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              selectedEmployee.bodyShape === 'athletic'
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isAr ? 'عريض' : 'Atletik'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 3. Skin Tone & Dress / Outfit Color Swatches + Custom Color Picker */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'لون البشرة:' : 'Ten Rengi:'}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {SKIN_TONE_PRESETS.map((tone) => {
                            const active =
                              (
                                selectedEmployee.skinTone || getDefaultSkinToneForEmployee(selectedEmployee.id)
                              ).toLowerCase() === tone.hex.toLowerCase();
                            return (
                              <button
                                key={tone.id}
                                type="button"
                                onClick={() => handleUpdateSelectedEmployee({ skinTone: tone.hex })}
                                className={`h-5 w-5 rounded-full border-2 transition cursor-pointer ${
                                  active ? 'border-orange-400 scale-110' : 'border-slate-600 hover:scale-105'
                                }`}
                                style={{ backgroundColor: tone.hex }}
                                title={isAr ? tone.labelAr : tone.labelTr}
                              />
                            );
                          })}
                          <input
                            type="color"
                            value={selectedEmployee.skinTone || getDefaultSkinToneForEmployee(selectedEmployee.id)}
                            onChange={(e) => handleUpdateSelectedEmployee({ skinTone: e.target.value })}
                            className="h-5 w-5 rounded border border-slate-600 bg-transparent cursor-pointer"
                            title={isAr ? 'درجة بشرة مخصصة' : 'Özel ten rengi'}
                          />
                        </div>
                      </div>

                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'لون الفستان / اللباس:' : 'Elbise / Kıyafet Rengi:'}
                        </span>
                        <div className="flex items-center gap-1 flex-wrap">
                          {['#9ca3af', '#1e293b', '#be123c', '#1d4ed8', '#047857', '#6d28d9', '#d97706'].map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => handleUpdateSelectedEmployee({ avatarShirtColor: hex })}
                              className={`h-5 w-5 rounded-md border-2 transition cursor-pointer ${
                                selectedEmployee.avatarShirtColor.toLowerCase() === hex.toLowerCase()
                                  ? 'border-white scale-110'
                                  : 'border-slate-700'
                              }`}
                              style={{ backgroundColor: hex }}
                              title={hex === '#9ca3af' ? (isAr ? 'رمادي فاتح (مثل الصورة)' : 'Gri (Fotoğraftaki)') : hex}
                            />
                          ))}
                          <input
                            type="color"
                            value={selectedEmployee.avatarShirtColor || '#9ca3af'}
                            onChange={(e) => handleUpdateSelectedEmployee({ avatarShirtColor: e.target.value })}
                            className="h-5 w-5 rounded border border-slate-600 bg-transparent cursor-pointer"
                            title={isAr ? 'اختر أي لون لباس مخصص' : 'Özel kıyafet rengi'}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 4. Lip Color + Silver Hoop Earrings & Glasses Toggles */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'لون الشفاه والمكياج:' : 'Dudak Rengi:'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {LIP_COLOR_PRESETS.map((lip) => {
                            const active =
                              (selectedEmployee.lipColor || '#d91b26').toLowerCase() === lip.hex.toLowerCase();
                            return (
                              <button
                                key={lip.id}
                                type="button"
                                onClick={() => handleUpdateSelectedEmployee({ lipColor: lip.hex })}
                                className={`h-5 w-5 rounded-full border-2 transition cursor-pointer ${
                                  active ? 'border-white scale-110' : 'border-slate-600 hover:scale-105'
                                }`}
                                style={{ backgroundColor: lip.hex }}
                                title={isAr ? lip.labelAr : lip.labelTr}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[9px] text-slate-400 mb-1">
                          {isAr ? 'الإكسسوارات:' : 'Aksesuarlar:'}
                        </span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSelectedEmployee({
                                showEarrings: !(selectedEmployee.showEarrings ?? true),
                              })
                            }
                            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              (selectedEmployee.showEarrings ?? true)
                                ? 'bg-sky-600 border-sky-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-400'
                            }`}
                          >
                            {isAr ? 'حلق فضي ✓' : 'Gümüş Küpe'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSelectedEmployee({
                                showGlasses: !selectedEmployee.showGlasses,
                              })
                            }
                            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border transition cursor-pointer ${
                              selectedEmployee.showGlasses
                                ? 'bg-sky-600 border-sky-400 text-white'
                                : 'bg-slate-950 border-slate-700 text-slate-400'
                            }`}
                          >
                            {selectedEmployee.showGlasses
                              ? isAr
                                ? 'نظارات: نعم'
                                : 'Gözlük: Açık'
                              : isAr
                              ? 'بدون نظارات'
                              : 'Gözlüksüz'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* F. Custom .glb Upload & CEO Photo */}
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="flex-1 py-1.5 px-2.5 rounded-lg bg-purple-700 hover:bg-purple-600 text-white text-[10px] font-black text-center cursor-pointer transition">
                        <i className="fas fa-upload ml-1" />
                        {isAr ? 'رفع ملف 3D مخصص (.glb)' : 'Özel .glb Yükle'}
                        <input
                          type="file"
                          accept=".glb,.gltf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadGlbAvatar(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <label className="py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 text-[10px] font-black cursor-pointer shrink-0 transition">
                        👑 {ceoFacePhotoUrl ? (isAr ? 'تغيير صورة CEO' : 'CEO Değiştir') : (isAr ? 'صورة CEO' : 'CEO Foto')}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadCeoFacePhoto(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* =========================================================== */}
                {/* 2. EMPLOYEE IDENTITY & ROLE                                 */}
                {/* =========================================================== */}
                <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2.5">
                  <div className="text-[11px] font-black text-sky-400">
                    <i className="fas fa-id-card ml-1" />
                    {isAr ? 'بيانات وهوية الموظف / الوكيل' : 'Çalışan / Ajan Bilgileri'}
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr ? 'الاسم المعروض في المكتب 3D:' : 'Görünen İsim:'}
                    </label>
                    <input
                      value={isAr ? selectedEmployee.customNameAr : selectedEmployee.customNameTr}
                      onChange={(e) =>
                        handleUpdateSelectedEmployee(
                          isAr ? { customNameAr: e.target.value } : { customNameTr: e.target.value }
                        )
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr ? 'المسمى الوظيفي / الاختصاص:' : 'Görev / Uzmanlık:'}
                    </label>
                    <input
                      value={isAr ? selectedEmployee.roleTitleAr : selectedEmployee.roleTitleTr}
                      onChange={(e) =>
                        handleUpdateSelectedEmployee(
                          isAr ? { roleTitleAr: e.target.value } : { roleTitleTr: e.target.value }
                        )
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr ? 'نوع الحساب (وكيل AI أم موظف حقيقي أم أنت CEO):' : 'Tür (AI / Gerçek / CEO):'}
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'ai_agent', labelAr: '🤖 وكيل AI', labelTr: '🤖 AI Ajan' },
                          { id: 'human', labelAr: '👤 موظف حقيقي', labelTr: '👤 İnsan' },
                          { id: 'ceo', labelAr: '👑 أنت (CEO)', labelTr: '👑 CEO' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => handleUpdateSelectedEmployee({ employeeType: opt.id })}
                          className={`py-1.5 rounded-lg text-[10px] font-bold border transition ${
                            (selectedEmployee.employeeType || 'ai_agent') === opt.id
                              ? 'bg-sky-600 border-sky-400 text-white'
                              : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {isAr ? opt.labelAr : opt.labelTr}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr
                        ? 'معلومات وتعليمات مخصصة (تُرسل مباشرة لـ Gemini عند تشغيله):'
                        : 'Özel Bilgi & AI Talimatları:'}
                    </label>
                    <textarea
                      rows={3}
                      value={selectedEmployee.bioNotesAr || ''}
                      onChange={(e) => handleUpdateSelectedEmployee({ bioNotesAr: e.target.value })}
                      placeholder={isAr ? 'اكتب معلومات عن هذا الموظف أو تعليمات خاصة لأسلوبه ومهامه...' : 'Özel talimatlar...'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-500 leading-relaxed"
                    />
                  </div>
                </div>

                {/* =========================================================== */}
                {/* 3. LINKED SITE TAB & EXTERNAL WORK URL                      */}
                {/* =========================================================== */}
                <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2.5">
                  <div className="text-[11px] font-black text-emerald-400">
                    <i className="fas fa-link ml-1" />
                    {isAr ? 'روابط العمل (داخل وخارج الموقع)' : 'Site İçi & Harici Linkler'}
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr ? 'القسم المرتبط في لوحة الإدارة:' : 'Bağlı Yönetim Sekmesi:'}
                    </label>
                    <select
                      value={selectedEmployee.linkedAdminTab}
                      onChange={(e) => {
                        const found = ADMIN_TAB_OPTIONS.find((t) => t.id === e.target.value);
                        if (found) {
                          handleUpdateSelectedEmployee({
                            linkedAdminTab: found.id,
                            linkedTabLabelAr: found.labelAr,
                            linkedTabLabelTr: found.labelTr,
                          });
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                      {ADMIN_TAB_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {isAr ? t.labelAr : t.labelTr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr ? 'اسم الرابط الخارجي:' : 'Harici Link Adı:'}
                    </label>
                    <input
                      value={selectedEmployee.externalWorkLabelAr || ''}
                      onChange={(e) => handleUpdateSelectedEmployee({ externalWorkLabelAr: e.target.value })}
                      placeholder={isAr ? 'مثال: واتساب بيزنس / مدير إعلانات Meta' : 'Örn: WhatsApp Business'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {isAr ? 'رابط العمل الخارجي (https://...):' : 'Harici Çalışma URL (https://...):'}
                    </label>
                    <input
                      dir="ltr"
                      value={selectedEmployee.externalWorkUrl || ''}
                      onChange={(e) => handleUpdateSelectedEmployee({ externalWorkUrl: e.target.value })}
                      placeholder="https://web.whatsapp.com"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Auto-Execute & Delete Custom */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedEmployee.autoExecute}
                      onChange={(e) => handleUpdateSelectedEmployee({ autoExecute: e.target.checked })}
                      className="accent-orange-500"
                    />
                    {isAr ? 'تنفيذ مباشر داخل صلاحياته' : 'Yetkisi Dahilinde Uygula'}
                  </label>

                  {selectedEmployee.id.startsWith('custom_') && (
                    <button
                      onClick={() => handleDeleteCustomEmployee(selectedEmployee.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-900/80 hover:bg-red-700 text-white text-[10px] font-bold"
                    >
                      <i className="fas fa-trash ml-1" />
                      {isAr ? 'حذف' : 'Sil'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* UTILITY DRAWER (Materials Warehouse / Chat / Site Dev Log / Roster)   */}
      {/* ===================================================================== */}
      {activeUtilityDrawer && (
        <div className="absolute top-16 bottom-24 end-3 z-30 w-[370px] max-w-[92vw] rounded-2xl bg-slate-950/95 border border-slate-700 text-white shadow-2xl flex flex-col overflow-hidden">
          <div className="p-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
            <div className="font-black text-xs flex items-center gap-2">
              {activeUtilityDrawer === 'materials' && (isAr ? '📦 مستودع خامات الطباعة والورشة' : '📦 Baskı Malzemeleri Deposu')}
              {activeUtilityDrawer === 'chat' && (isAr ? '💬 غرفة محادثة الشركة والمصنع' : '💬 Şirket Sohbeti')}
              {activeUtilityDrawer === 'proposals' && (isAr ? '💡 سجل تطوير الموقع (SEO / كود / Reels)' : '💡 Site Geliştirme Günlüğü')}
              {activeUtilityDrawer === 'approvals' && (isAr ? '✅ طلبات الموافقة (CEO)' : '✅ Onay Bekleyenler')}
              {activeUtilityDrawer === 'roster' && (isAr ? `👥 فريق الشركة (${employees.length} موظف/وكيل)` : `👥 Ekip (${employees.length})`)}
            </div>
            <button
              onClick={() => setActiveUtilityDrawer(null)}
              className="h-7 w-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs"
            >
              <i className="fas fa-times" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar text-xs">
            {/* MATERIALS WAREHOUSE */}
            {activeUtilityDrawer === 'materials' && (
              <>
                <div className="flex items-center justify-between rounded-xl bg-slate-900 border border-slate-800 p-2.5">
                  <span className="text-[11px] text-slate-300">
                    {lowMaterials.length > 0
                      ? isAr ? `⚠️ يوجد ${lowMaterials.length} خامة تحت الحد الأدنى` : `⚠️ ${lowMaterials.length} kritik stok`
                      : isAr ? '✅ جميع خامات الطباعة والقص متوفرة' : '✅ Tüm malzemeler yeterli'}
                  </span>
                  <button
                    disabled={Boolean(runningAgentId)}
                    onClick={() =>
                      handleRunCommand(
                        'materials_warehouse_master',
                        'افحص مخزون خامات الطباعة والورشة وأصدر تقرير جرد وتوصيات توريد للخامات القريبة من النفاد.'
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-bold"
                  >
                    {isAr ? 'جرد ذكي AI' : 'AI Sayım'}
                  </button>
                </div>

                {materials.map((mat) => {
                  const isLow = mat.qty <= mat.minQty;
                  return (
                    <div
                      key={mat.id}
                      className={`rounded-xl p-2.5 border flex items-center justify-between gap-2 ${
                        isLow ? 'bg-red-950/50 border-red-700/70' : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[11px] text-white truncate">
                          {isAr ? mat.nameAr : mat.nameTr}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isAr ? `الحد الأدنى: ${mat.minQty} ${mat.unitAr}` : `Min: ${mat.minQty} ${mat.unitTr}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() =>
                            setMaterials((prev) =>
                              prev.map((m) => (m.id === mat.id ? { ...m, qty: Math.max(0, m.qty - 1) } : m))
                            )
                          }
                          className="h-6 w-6 rounded bg-slate-800 hover:bg-slate-700 font-bold"
                        >
                          -
                        </button>
                        <span className={`min-w-[54px] text-center font-mono font-bold text-xs ${isLow ? 'text-red-400' : 'text-emerald-400'}`}>
                          {mat.qty} {isAr ? mat.unitAr : mat.unitTr}
                        </span>
                        <button
                          onClick={() =>
                            setMaterials((prev) =>
                              prev.map((m) => (m.id === mat.id ? { ...m, qty: m.qty + 5 } : m))
                            )
                          }
                          className="h-6 w-6 rounded bg-slate-800 hover:bg-emerald-700 font-bold"
                        >
                          +5
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {/* TEAM CHAT */}
            {activeUtilityDrawer === 'chat' && (
              <>
                {chatMessages.map((msg) => (
                  <div key={msg.id} className="rounded-xl bg-slate-900 border border-slate-800 p-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-orange-400">{msg.senderNameAr}</span>
                      <span className="text-slate-500">{formatTimeLatin(msg.timestamp, lang)}</span>
                    </div>
                    <p className="text-[11px] text-slate-200 leading-relaxed">{isAr ? msg.textAr : msg.textTr}</p>
                  </div>
                ))}
              </>
            )}

            {/* SITE IMPROVEMENT PROPOSALS (SEO / Code / UX / Reels) */}
            {activeUtilityDrawer === 'proposals' && (
              <>
                <div className="rounded-xl bg-cyan-950/50 border border-cyan-800 p-2.5 space-y-2">
                  <div className="text-[11px] text-cyan-200 font-bold">
                    {isAr
                      ? 'عندما تكون الطلبات (0)، يعمل فريق الموقع والتسويق والـ SEO والبرمجة على مهام حقيقية لتطوير المتجر:'
                      : 'Sipariş 0 olduğunda web ve pazarlama ekibi mağazayı geliştirir:'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      disabled={Boolean(runningAgentId)}
                      onClick={handleRunIdleSiteGrowthSprint}
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold"
                    >
                      ✍️ {isAr ? 'تحسين SEO منتج الآن' : 'Ürün SEO Güncelle'}
                    </button>
                    <button
                      disabled={Boolean(runningAgentId)}
                      onClick={() =>
                        handleRunCommand(
                          'web_engineer',
                          'افحص المتجر واقترح تحسينات برمجية وتجربة مستخدم (propose_site_improvement) لزيادة سرعة الشراء والمبيعات.'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold"
                    >
                      💻 {isAr ? 'مقترح تطوير كود/UX' : 'Kod/UX Önerisi'}
                    </button>
                    <button
                      disabled={Boolean(runningAgentId)}
                      onClick={() =>
                        handleRunCommand(
                          'video_reels_creator',
                          'اقترح سيناريو Reels قصير إبداعي يصور المطبعة والليزر واللوحات المضيئة لجلب عملاء جدد (propose_site_improvement).'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold"
                    >
                      🎬 {isAr ? 'سيناريو Reels' : 'Reels Fikri'}
                    </button>
                  </div>
                </div>

                {siteProposals.map((prop) => (
                  <div key={prop.id} className="rounded-xl bg-slate-900 border border-slate-800 p-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-cyan-400">{prop.agentNameAr}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-400 font-mono">{prop.priority} • {prop.category.toUpperCase()}</span>
                    </div>
                    <div className="font-bold text-xs text-white">{prop.titleAr}</div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">{prop.detailAr}</p>
                  </div>
                ))}
              </>
            )}

            {/* APPROVALS */}
            {activeUtilityDrawer === 'approvals' && (
              <>
                {approvals.length === 0 ? (
                  <div className="text-center text-slate-400 py-8">
                    {isAr ? 'لا توجد طلبات موافقة معلقة حالياً' : 'Bekleyen onay yok'}
                  </div>
                ) : (
                  approvals.map((apr) => (
                    <div
                      key={apr.id}
                      className={`rounded-xl border p-2.5 space-y-2 ${
                        apr.status === 'pending' && apr.outOfScope
                          ? 'bg-amber-950/40 border-amber-500/70'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] gap-1">
                        <span className="font-bold text-orange-400">{apr.agentNameAr}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            apr.status === 'pending'
                              ? 'bg-amber-500 text-slate-950'
                              : apr.status === 'approved'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-red-800 text-white'
                          }`}
                        >
                          {apr.status === 'pending'
                            ? (isAr ? 'بانتظار CEO' : 'CEO Bekliyor')
                            : apr.status === 'approved'
                            ? (isAr ? 'معتمد' : 'Onaylı')
                            : (isAr ? 'مرفوض' : 'Red')}
                        </span>
                      </div>
                      {apr.outOfScope && (
                        <div className="text-[10px] font-bold text-amber-300 bg-slate-950/80 border border-amber-700/50 rounded-lg px-2 py-1">
                          🔒 {apr.reasonAr || (isAr ? 'خارج صلاحيات الموظف — مرفوع للـ CEO قبل التنفيذ' : 'Yetki dışı işlem — CEO onayı gerekli')}
                        </div>
                      )}
                      <div className="font-bold text-xs text-white">{isAr ? apr.titleAr : apr.titleTr}</div>
                      <div className="text-[11px] text-slate-300">{apr.detailAr}</div>
                      {apr.status === 'pending' && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleApproveItem(apr, true)}
                            className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold text-[11px]"
                          >
                            ✓ {isAr ? 'اعتماد وتنفيذ فعلي' : 'Onayla ve Uygula'}
                          </button>
                          <button
                            onClick={() => handleApproveItem(apr, false)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-700 font-bold text-[11px]"
                          >
                            ✕ {isAr ? 'رفض' : 'Reddet'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </>
            )}

            {/* ROSTER (Click any employee to fly camera to them + Add New Employee/AI Agent!) */}
            {activeUtilityDrawer === 'roster' && (
              <div className="space-y-2">
                <button
                  onClick={() => setShowAddEmployeeForm((v) => !v)}
                  className="w-full py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-black transition flex items-center justify-center gap-1.5"
                >
                  <i className={`fas ${showAddEmployeeForm ? 'fa-chevron-up' : 'fa-user-plus'}`} />
                  <span>{isAr ? 'إضافة موظف / وكيل ذكاء اصطناعي جديد' : 'Yeni Çalışan / AI Ajan Ekle'}</span>
                </button>

                {showAddEmployeeForm && (
                  <div className="rounded-xl bg-slate-900 border border-orange-500/60 p-3 space-y-2">
                    <input
                      value={newEmpName}
                      onChange={(e) => setNewEmpName(e.target.value)}
                      placeholder={isAr ? 'اسم الموظف أو الوكيل (مثال: ليلى — مبيعات انستغرام)' : 'İsim...'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-orange-500"
                    />
                    <input
                      value={newEmpRole}
                      onChange={(e) => setNewEmpRole(e.target.value)}
                      placeholder={isAr ? 'الاختصاص والخدمة للعملاء...' : 'Görev / Uzmanlık...'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-orange-500"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={newEmpType}
                        onChange={(e) => setNewEmpType(e.target.value as EmployeeEntityType)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white outline-none"
                      >
                        <option value="ai_agent">{isAr ? '🤖 وكيل AI' : '🤖 AI Ajan'}</option>
                        <option value="human">{isAr ? '👤 موظف حقيقي' : '👤 Gerçek Çalışan'}</option>
                        <option value="ceo">{isAr ? '👑 أنت (CEO)' : '👑 CEO'}</option>
                      </select>
                      <select
                        value={newEmpDept}
                        onChange={(e) => setNewEmpDept(e.target.value as DepartmentId)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white outline-none"
                      >
                        <option value="finance_hr_support">{isAr ? '💼 المكتب والعملاء' : '💼 Ofis & Destek'}</option>
                        <option value="marketing">{isAr ? '📈 التسويق والمبيعات' : '📈 Pazarlama'}</option>
                        <option value="workshop_machines">{isAr ? '🏭 صالة المطبعة والورشة' : '🏭 Atölye'}</option>
                        <option value="technology">{isAr ? '💻 التكنولوجيا والموقع' : '💻 Teknoloji'}</option>
                      </select>
                    </div>
                    <select
                      value={newEmpTab}
                      onChange={(e) => setNewEmpTab(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white outline-none"
                    >
                      {ADMIN_TAB_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {isAr ? `القسم بالموقع: ${t.labelAr}` : t.labelTr}
                        </option>
                      ))}
                    </select>
                    <input
                      dir="ltr"
                      value={newEmpExtUrl}
                      onChange={(e) => setNewEmpExtUrl(e.target.value)}
                      placeholder="https://... (رابط عمله الخارجي - اختياري)"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
                    />
                    <textarea
                      rows={2}
                      value={newEmpBio}
                      onChange={(e) => setNewEmpBio(e.target.value)}
                      placeholder={isAr ? 'معلومات وتعليمات خاصة عنه...' : 'Notlar...'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
                    />
                    <button
                      onClick={handleCreateCustomEmployee}
                      className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
                    >
                      ✓ {isAr ? 'حفظ وإضافة للمكتب 3D' : 'Kaydet ve Ekle'}
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  {employees3D.map((emp) => {
                    const fullEmp = employees.find((e) => e.id === emp.id);
                    return (
                      <div
                        key={emp.id}
                        className="rounded-xl bg-slate-900 hover:bg-slate-800/90 border border-slate-800 p-2 flex items-center justify-between gap-2 transition"
                      >
                        <button
                          onClick={() => handleSelect3DEmployee(emp.id)}
                          className="flex-1 min-w-0 text-right"
                        >
                          <div className="font-bold text-xs text-white truncate flex items-center gap-1">
                            <span>{emp.name}</span>
                            {fullEmp?.avatarGlbUrl && (
                              <span className="text-[9px] px-1 rounded bg-purple-700 text-white">RPM</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">{emp.liveBubble}</div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => {
                              setSelectedEmployeeId(emp.id);
                              setEmployeeDrawerTab('settings');
                              setActiveUtilityDrawer(null);
                              setFocusEmployeeNonce((n) => n + 1);
                            }}
                            className="h-7 w-7 rounded-lg bg-slate-800 hover:bg-sky-600 text-slate-300 hover:text-white flex items-center justify-center text-[11px]"
                            title={isAr ? 'إعدادات الموظف والـ 3D Avatar' : 'Ayarlar'}
                          >
                            <i className="fas fa-gear" />
                          </button>
                          {fullEmp && (
                            <a
                              href={`/${lang}/admin?adminTab=${encodeURIComponent(fullEmp.linkedAdminTab)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-7 w-7 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-300 hover:text-white flex items-center justify-center text-[11px]"
                              title={isAr ? `فتح قسمه (${fullEmp.linkedTabLabelAr}) في تبويب جديد` : 'Yeni sekmede aç'}
                            >
                              <i className="fas fa-arrow-up-right-from-square" />
                            </a>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              emp.status === 'working'
                                ? 'bg-emerald-700 text-white'
                                : emp.status === 'in_meeting'
                                ? 'bg-violet-700 text-white'
                                : 'bg-cyan-800 text-white'
                            }`}
                          >
                            {emp.status === 'working' ? (isAr ? 'يعمل' : 'Aktif') : emp.status === 'in_meeting' ? (isAr ? 'اجتماع' : 'Toplantı') : (isAr ? 'استراحة' : 'Mola')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* FIRST-PERSON WALK-AROUND PAD (Shown Only in Walk Mode)                */}
      {/* ===================================================================== */}
      {navigationMode === 'walk' && (
        <div className="pointer-events-auto absolute bottom-36 start-4 z-30 rounded-2xl bg-slate-950/95 border border-emerald-500/70 p-2.5 text-white shadow-2xl select-none w-[210px]">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-black text-emerald-400">
              <i className="fas fa-person-walking ml-1" />
              {isAr ? 'التجول الحر + الخريطة' : 'Yürüyüş & Harita'}
            </span>
            <button
              onClick={() => setNavigationMode('orbit')}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300"
            >
              {isAr ? 'خروج' : 'Çık'}
            </button>
          </div>

          {/* Interactive 2D Floor Mini-Map (Click ANY room to teleport while walking!) */}
          <div className="relative rounded-xl bg-slate-900 border border-slate-700 p-1.5 mb-2" dir="ltr">
            <div className="grid grid-cols-3 gap-1 text-[9px] font-black">
              <button
                onClick={() => handleTeleportWalk(-10.5, -5.5, Math.PI)}
                className="py-1.5 px-1 rounded bg-slate-800 hover:bg-sky-700 text-sky-200 transition truncate"
                title={isAr ? 'الانتقال لمكتب الإدارة والعملاء' : 'Ofis'}
              >
                💼 {isAr ? 'الإدارة' : 'Ofis'}
              </button>
              <button
                onClick={() => handleTeleportWalk(0, -8.8, 0)}
                className="py-1.5 px-1 rounded bg-amber-950/90 hover:bg-amber-600 text-amber-200 hover:text-slate-950 border border-amber-500/50 transition truncate"
                title={isAr ? 'مكتب المدير CEO' : 'CEO'}
              >
                👑 CEO
              </button>
              <button
                onClick={() => handleTeleportWalk(11.0, -5.0, Math.PI * 0.5)}
                className="py-1.5 px-1 rounded bg-slate-800 hover:bg-cyan-700 text-cyan-200 transition truncate"
                title={isAr ? 'الاستراحة والبينغ بونغ' : 'Mola'}
              >
                🏓 {isAr ? 'استراحة' : 'Mola'}
              </button>
              <button
                onClick={() => handleTeleportWalk(-10.2, 6.2, Math.PI)}
                className="py-1.5 px-1 rounded bg-slate-800 hover:bg-orange-700 text-orange-200 transition truncate"
                title={isAr ? 'صالة الأوفست والبانر والـ UV' : 'Baskı'}
              >
                🖨️ {isAr ? 'المطبعة' : 'Baskı'}
              </button>
              <button
                onClick={() => handleTeleportWalk(0.5, 6.5, Math.PI)}
                className="py-1.5 px-1 rounded bg-slate-800 hover:bg-red-700 text-red-200 transition truncate"
                title={isAr ? 'الليزر والـ CNC والحدادة' : 'Lazer/CNC'}
              >
                ⚡ CNC
              </button>
              <button
                onClick={() => handleTeleportWalk(11.0, 6.5, Math.PI)}
                className="py-1.5 px-1 rounded bg-slate-800 hover:bg-emerald-700 text-emerald-200 transition truncate"
                title={isAr ? 'المستودع والشحن Kargo' : 'Depo'}
              >
                📦 {isAr ? 'مستودع' : 'Depo'}
              </button>
            </div>
            {/* Live CEO Position Dot on Floorplan */}
            <div
              className="pointer-events-none absolute h-2.5 w-2.5 rounded-full bg-emerald-400 border-2 border-white shadow"
              style={{
                left: `${Math.min(94, Math.max(6, ((walkPos.x + 18) / 36) * 100))}%`,
                top: `${Math.min(92, Math.max(8, ((walkPos.z + 13) / 28) * 100))}%`,
                transform: 'translate(-50%, -50%)',
              }}
              title={`X: ${walkPos.x.toFixed(1)}, Z: ${walkPos.z.toFixed(1)}`}
            />
          </div>

          <div className="grid grid-cols-3 gap-1 w-32 mx-auto" dir="ltr">
            <button
              onPointerDown={() => setWalkKey('turnLeft', true)}
              onPointerUp={() => setWalkKey('turnLeft', false)}
              onPointerLeave={() => setWalkKey('turnLeft', false)}
              className="h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-xs font-bold"
              title="Q"
            >
              ↺
            </button>
            <button
              onPointerDown={() => setWalkKey('forward', true)}
              onPointerUp={() => setWalkKey('forward', false)}
              onPointerLeave={() => setWalkKey('forward', false)}
              className="h-7 rounded-lg bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-500 text-xs font-black"
              title="W / ↑"
            >
              ▲
            </button>
            <button
              onPointerDown={() => setWalkKey('turnRight', true)}
              onPointerUp={() => setWalkKey('turnRight', false)}
              onPointerLeave={() => setWalkKey('turnRight', false)}
              className="h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-xs font-bold"
              title="E"
            >
              ↻
            </button>
            <button
              onPointerDown={() => setWalkKey('left', true)}
              onPointerUp={() => setWalkKey('left', false)}
              onPointerLeave={() => setWalkKey('left', false)}
              className="h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-xs font-black"
              title="A / ←"
            >
              ◀
            </button>
            <button
              onPointerDown={() => setWalkKey('backward', true)}
              onPointerUp={() => setWalkKey('backward', false)}
              onPointerLeave={() => setWalkKey('backward', false)}
              className="h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-xs font-black"
              title="S / ↓"
            >
              ▼
            </button>
            <button
              onPointerDown={() => setWalkKey('right', true)}
              onPointerUp={() => setWalkKey('right', false)}
              onPointerLeave={() => setWalkKey('right', false)}
              className="h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-xs font-black"
              title="D / →"
            >
              ▶
            </button>
          </div>
          <div className="mt-1.5 text-[9px] text-slate-300 text-center leading-snug">
            {isAr
              ? 'WASD/الأسهم للمشي • اضغط أي غرفة أعلاه للانتقال فوراً'
              : 'WASD yürüyüş • Yukarıdan odaya tıkla'}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* COLLAPSIBLE BOTTOM CONTROL DOCK (Hermes3D / Claw3D + Voice AI Bar)    */}
      {/* ===================================================================== */}
      <div className="pointer-events-none absolute bottom-3 inset-x-3 z-20 flex flex-col items-center">
        {/* Collapse / Expand Pill */}
        <button
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto mb-1 px-3 py-1 rounded-t-xl bg-slate-950/90 border border-b-0 border-slate-700 text-[10px] font-bold text-slate-300 hover:text-white transition"
        >
          <i className={`fas ${dockCollapsed ? 'fa-chevron-up' : 'fa-chevron-down'} ml-1`} />
          {dockCollapsed ? (isAr ? 'إظهار لوحة التحكم 3D' : 'Kontrolleri Göster') : (isAr ? 'إخفاء التحكم (عرض سينمائي)' : 'Gizle')}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[1360px] rounded-2xl bg-slate-950/95 backdrop-blur-md border border-slate-700/90 p-2.5 text-white shadow-2xl space-y-2">
            {/* Row 1: Camera View Presets — Evenly Aligned 6-Column Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
              {(
                [
                  { id: 'ceo_suite', labelAr: '👑 مكتب المدير (CEO)', labelTr: '👑 CEO Makamı', gold: true },
                  { id: 'overview', labelAr: '🌐 شاملة 3D', labelTr: '🌐 Genel 3D', gold: false },
                  { id: 'office', labelAr: '💼 الإدارة والتسويق', labelTr: '💼 Ofis & SEO', gold: false },
                  { id: 'workshop', labelAr: '🏭 صالة الماكينات', labelTr: '🏭 Makineler', gold: false },
                  { id: 'lounge', labelAr: '🏓 الاستراحة والبينغ بونغ', labelTr: '🏓 Mola & Masa Tenisi', gold: false },
                  { id: 'warehouse', labelAr: '📦 مستودع الخامات', labelTr: '📦 Malzeme Deposu', gold: false },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleSelectPreset(cam.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center text-center whitespace-nowrap cursor-pointer ${
                    cameraPreset === cam.id
                      ? cam.gold
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'bg-orange-600 text-white shadow-sm'
                      : cam.gold
                      ? 'bg-amber-950/80 hover:bg-amber-600 border border-amber-500/60 text-amber-200 hover:text-slate-950'
                      : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {isAr ? cam.labelAr : cam.labelTr}
                </button>
              ))}
            </div>

            {/* Row 2: Utility Drawer Triggers — Evenly Aligned 5-Column Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 pt-1 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setActiveUtilityDrawer((d) => (d === 'materials' ? null : 'materials'))}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                  activeUtilityDrawer === 'materials'
                    ? 'bg-amber-600 text-white'
                    : lowMaterials.length > 0
                    ? 'bg-red-700 hover:bg-red-600 text-white'
                    : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <span>📦 {isAr ? 'خامات الطباعة' : 'Malzemeler'}</span>
                {lowMaterials.length > 0 && <span className="px-1 rounded bg-black/30">{lowMaterials.length}</span>}
              </button>

              <button
                type="button"
                onClick={() => setActiveUtilityDrawer((d) => (d === 'proposals' ? null : 'proposals'))}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                  activeUtilityDrawer === 'proposals' ? 'bg-cyan-600 text-white' : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <span>💡 {isAr ? 'تطوير الموقع' : 'Geliştirme'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveUtilityDrawer((d) => (d === 'chat' ? null : 'chat'))}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                  activeUtilityDrawer === 'chat' ? 'bg-emerald-600 text-white' : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <span>💬 {isAr ? 'الدردشة' : 'Sohbet'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveUtilityDrawer((d) => (d === 'approvals' ? null : 'approvals'))}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                  activeUtilityDrawer === 'approvals' ? 'bg-violet-600 text-white' : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <span>✅ {isAr ? 'الموافقات' : 'Onaylar'}</span>
                {pendingApprovalsCount > 0 && <span className="px-1 rounded bg-orange-600">{pendingApprovalsCount}</span>}
              </button>

              <button
                type="button"
                onClick={() => setActiveUtilityDrawer((d) => (d === 'roster' ? null : 'roster'))}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer col-span-2 sm:col-span-1 ${
                  activeUtilityDrawer === 'roster' ? 'bg-blue-600 text-white' : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <span>👥 {isAr ? `الفريق (${employees.length})` : `Ekip (${employees.length})`}</span>
              </button>
            </div>

            {/* Row 3: CEO Voice & Text Command Bar (Linked to Gemini API + Real Actions) */}
            <div className="flex items-center gap-2 pt-1 border-t border-slate-800/80">
              <button
                onClick={() => handleToggleVoiceRecognition('global')}
                className={`h-10 px-3.5 rounded-xl font-black text-xs flex items-center gap-1.5 shrink-0 transition ${
                  isListeningVoice && voiceTargetMode === 'global'
                    ? 'bg-red-600 text-white'
                    : 'bg-sky-600 hover:bg-sky-500 text-white'
                }`}
                title={isAr ? 'أمر صوتي بالمايكروفون' : 'Sesli Komut'}
              >
                <i className={`fas ${isListeningVoice && voiceTargetMode === 'global' ? 'fa-stop' : 'fa-microphone'}`} />
                <span className="hidden sm:inline">
                  {isListeningVoice && voiceTargetMode === 'global' ? (isAr ? 'يستمع...' : 'Dinliyor...') : (isAr ? 'أمر صوتي' : 'Sesli')}
                </span>
              </button>

              <input
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && commandInput.trim()) {
                    handleRunCommand(selectedEmployee ? selectedEmployee.id : 'ask_all', commandInput);
                    setCommandInput('');
                  }
                }}
                placeholder={
                  selectedEmployee
                    ? isAr
                      ? `أعطِ أمراً مباشراً لـ ${selectedEmployee.customNameAr} (أو اضغط المايكروفون)...`
                      : `${selectedEmployee.customNameTr} için komut yazın...`
                    : isAr
                    ? 'أمر المدير التنفيذي (CEO) للفريق والورشة — مثال: حسّن SEO للمنتجات، أنشئ كوبون 15%، افحص خامات الأوفست والليزر...'
                    : 'Tüm ekip ve atölye için CEO komutu yazın...'
                }
                className="flex-1 h-10 bg-slate-900 border border-slate-700 rounded-xl px-3.5 text-xs text-white placeholder-slate-400 outline-none focus:border-orange-500"
              />

              {isZeroOrderGrowthMode && (
                <button
                  disabled={Boolean(runningAgentId)}
                  onClick={handleRunIdleSiteGrowthSprint}
                  className="hidden md:flex h-10 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-black text-xs items-center gap-1.5 shrink-0 transition"
                >
                  <i className="fas fa-wand-magic-sparkles" />
                  <span>{isAr ? 'تطوير الموقع (SEO)' : 'SEO Geliştir'}</span>
                </button>
              )}

              <button
                disabled={Boolean(runningAgentId)}
                onClick={() => {
                  handleRunCommand(selectedEmployee ? selectedEmployee.id : 'ask_all', commandInput || undefined);
                  setCommandInput('');
                }}
                className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black text-xs flex items-center gap-1.5 shrink-0 transition"
              >
                {runningAgentId ? (
                  <>
                    <i className="fas fa-spinner fa-spin" />
                    <span>{isAr ? 'جاري التنفيذ...' : 'Yürütülüyor...'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-bolt" />
                    <span>{isAr ? 'تنفيذ فوري' : 'Çalıştır'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminAIVirtualCompany;

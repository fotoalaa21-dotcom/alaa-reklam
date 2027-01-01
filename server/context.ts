import type express from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import type { v2 as cloudinaryV2 } from "cloudinary";
import type { PaymentProviderName } from "./payments/types";
import type { ObservabilityStore } from "../utils/observability";
import type { getEnabledValidBankAccounts } from "../utils/paymentSecurity";
import type { Product } from "../types";

export const VALID_PAYMENT_STATUSES = new Set([
  'pending',
  'paid',
  'failed',
  'refunded',
  'partially_refunded',
  'pending_review',
]);

export interface ServerPaymentConfig {
  activeProvider: PaymentProviderName;
  mode: 'sandbox' | 'live';
  providerReady: boolean;
  enabledBankAccounts: ReturnType<typeof getEnabledValidBankAccounts>;
  westernUnionReady: boolean;
  cashOnDeliveryEnabled: boolean;
}

export interface ResendSendOptions {
  from?: string;
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
  tag?: string;
  skipUnsubscribeFooter?: boolean;
}

export interface ServerCatalogCacheState {
  products: any[];
  updatedAt: number;
  source: string;
  dirty?: boolean;
}

export interface ServerContext {
  // Core Firebase / Infrastructure
  adminDb: Firestore;
  adminAuth: Auth;
  adminProjectId: string;
  adminDatabaseId: string | undefined;
  webServerDb: any;
  observabilityStore: ObservabilityStore;
  RELEASE_VERSION: string;
  CLOUDINARY_CATALOG_MAP_PATH: string;

  // Cooldown / Quota Guards
  getFirestoreQuotaCooldownUntil: () => number;
  setFirestoreQuotaCooldownUntil: (untilMs: number) => void;
  isServerFirestoreQuotaError: (err: any) => boolean;
  activateServerFirestoreQuotaCooldown: (err: any) => void;
  trackServerFirestoreOp?: (routeKey: string, op: "read" | "write" | "delete", count?: number) => void;
  getServerFirestoreMeterSnapshot?: () => import("../utils/serverFirestoreMeter").ServerFirestoreMeterSnapshot;

  // Reliable DB & Utility Helpers
  safeAdminDb: <T>(fn: () => Promise<T>) => Promise<T | null>;
  saveDocReliable: (collectionName: string, docId: string, data: any, options?: { merge?: boolean }) => Promise<boolean>;
  getDocReliable: (collectionName: string, docId: string) => Promise<{ exists: boolean; data: () => any } | null>;
  addDocReliable: (collectionName: string, data: any) => Promise<{ id: string } | null>;
  cleanUndefined: <T extends Record<string, any>>(obj: T) => T;
  generateServerUniqueOrderId: () => Promise<string>;
  verifyOrderTrackingToken: (expectedToken: unknown, providedToken: unknown) => boolean;
  getFriendlyServerErrorMessage: (err: any, fallbackMsg?: string) => string;
  recordSecurityIncident: (incidentType: string, details: Record<string, any>, req: express.Request) => Promise<void>;
  mirrorServerErrorToSystemLogs: (entry: {
    type: 'critical_error' | 'firebase_error' | 'server_error';
    message: string;
    route?: string;
    code?: string;
    operation?: string;
    requestId?: string;
  }) => Promise<void>;

  // Secrets & Clients
  saveRuntimeVaultSecrets: (updates: Record<string, any>) => void;
  getSecret: (name: string) => Promise<string>;
  clearSecretsCache: () => void;
  getCloudinaryClient: () => Promise<typeof cloudinaryV2 | null>;
  loadXlsx: () => Promise<typeof import("xlsx")>;

  // Auth & RBAC Middleware
  VALID_ROLES: Set<string>;
  resolveUserRole: (decoded: any) => string | null;
  resolveUserRoleWithDbFallback: (decoded: any) => Promise<string | null>;
  trackAndAlertSuperAdminFingerprint: (req: express.Request, decoded: any, userRole: string | null) => void;
  requireAdmin: express.RequestHandler;
  requireSuperAdmin: express.RequestHandler;
  requireRoles: (allowedRoles: string[]) => express.RequestHandler;
  requireAuth: express.RequestHandler;

  // Rate Limiters
  createRateLimiter: (options: {
    bucketName: string;
    windowMs: number;
    max: number;
    message?: string;
  }) => express.RequestHandler;
  loginRateLimiter: express.RequestHandler;
  spinWheelRateLimiter: express.RequestHandler;
  contactFormRateLimiter: express.RequestHandler;
  aiChatRateLimiter: express.RequestHandler;
  reverseGeocodeRateLimiter: express.RequestHandler;
  logErrorRateLimiter: express.RequestHandler;
  subscriptionRequestsRateLimiter: express.RequestHandler;
  orderCreationRateLimiter: express.RequestHandler;
  couponValidationRateLimiter: express.RequestHandler;
  orderTrackRateLimiter: express.RequestHandler;
  paymentStartRateLimiter: express.RequestHandler;

  // Caches & Shared State
  idempotencyStore: Map<string, {
    order: any;
    orderId: string;
    userId?: string | null;
    guestSessionId?: string | null;
    timestamp: number;
  }>;
  serverCatalogCache: ServerCatalogCacheState;
  setServerCatalogCache: (next: ServerCatalogCacheState) => void;
  serverStorefrontMetaCache: {
    data: any;
    sectionUpdatedAt?: any;
    updatedAt: number;
    source: string;
  };
  sheetsExportCache: Map<string, { payload: any; expiresAt: number }>;
  loadDiskCatalogSnapshot: () => { products: any[]; updatedAt: number } | null;
  saveDiskCatalogSnapshot: (products: any[]) => void;
  getOrHydrateSharedCatalogProducts: (force?: boolean) => Promise<any[]>;

  // Cross-module hooks (registered during server startup)
  sendAdminTelegramAlert: (htmlMessage: string, tag?: string) => Promise<{ sent: boolean; reason?: string }>;
  sendResendEmail: (options: ResendSendOptions) => Promise<{
    success: boolean;
    data?: any;
    error?: any;
    sandboxNotice?: boolean;
    skippedUnsubscribed?: boolean;
  }>;
  escapeHtml: (str: any) => string;
  verifySubsiteKey: (req: express.Request) => Promise<{ subsite?: any; error?: string }>;
  subsitesMemoryMap: Map<string, any>;
  renewSubscription: (
    restaurantId: string,
    plan: string,
    daysToAdd: number,
    amount?: any,
    transactionId?: any,
    dbTransaction?: any,
    options?: {
      ownerUid?: string;
      source?: string;
      matchedSubsiteId?: string;
      subscriptionRequestId?: string;
      approvedBy?: string;
    }
  ) => Promise<any>;
  getServerPaymentConfig: () => Promise<ServerPaymentConfig>;
  hydrateProviderEnvSecrets: (providerName: PaymentProviderName, mode: 'sandbox' | 'live') => Promise<void>;
  awardOrderLoyaltyPointsOnce: (orderId: string) => Promise<{ awarded: number }>;
  revokeOrderLoyaltyPointsOnce: (orderId: string) => Promise<{ revoked: number }>;
  invalidateServerSupplierCostsCache: () => void;
  PROJECT_IMAGES_SYNC_STATE_PATH: string;
  readProjectImagesSyncState: () => {
    driveLinks: Record<string, string>;
    cloudinaryLinks: Record<string, string>;
    prompts: Record<string, string>;
    driveRootFolderUrl: string | null;
    lastDriveEmail: string | null;
    updatedAt: string | null;
  };
  runStartupCatalogCloudinaryReconciliation: () => Promise<void>;
  getCachedSeoCatalog: () => Promise<{ products: Product[]; gscToken: string }>;
  invalidateSeoCatalogCache?: () => void;
  invalidateCatalogRelatedCaches?: (opts?: { resetTtlOnly?: boolean; clearAll?: boolean }) => void;
  invalidateCachesAfterPurge?: (opts?: {
    deleteProducts?: boolean;
    deletePromotions?: boolean;
    deleteReviews?: boolean;
    deleteBundles?: boolean;
    deletePortfolio?: boolean;
    deleteDummyCustomers?: boolean;
  }) => void;
}

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import type { ServerContext } from "../server/context";
import { registerSubsiteRoutes } from "../server/routes/subsiteRoutes";
import { registerPublicSeoRoutes } from "../server/routes/publicSeoRoutes";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`✅ ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`❌ ${name}`);
    console.error(`   ${err?.message || err}`);
    failed += 1;
  }
}

class TransactionalMockFirestore {
  private collections = new Map<string, Map<string, Record<string, any>>>();
  private txLock: Promise<void> = Promise.resolve();
  public failNextOps: "none" | "read_error" | "quota_error" | "tx_error" = "none";

  seed(col: string, id: string, data: Record<string, any>) {
    if (!this.collections.has(col)) this.collections.set(col, new Map());
    this.collections.get(col)!.set(id, JSON.parse(JSON.stringify(data)));
  }

  getDocData(col: string, id: string) {
    return this.collections.get(col)?.get(id);
  }

  private checkFailure(op: "read" | "write" | "tx") {
    if (this.failNextOps === "quota_error") {
      const err: any = new Error("8 RESOURCE_EXHAUSTED: Quota exceeded");
      err.code = 8;
      throw err;
    }
    if (this.failNextOps === "read_error" && op === "read") {
      throw new Error("Simulated Firestore read outage");
    }
    if (this.failNextOps === "tx_error" && op === "tx") {
      throw new Error("Simulated Firestore transaction outage");
    }
  }

  collection(colName: string) {
    const ensureMap = () => {
      if (!this.collections.has(colName)) this.collections.set(colName, new Map());
      return this.collections.get(colName)!;
    };

    const buildQuery = (filters: Array<{ field: string; op: string; val: any }> = []) => ({
      where: (field: string, op: string, val: any) => buildQuery([...filters, { field, op, val }]),
      limit: (_n: number) => buildQuery(filters),
      get: async () => {
        this.checkFailure("read");
        const map = ensureMap();
        const docs: any[] = [];
        for (const [id, data] of map.entries()) {
          const ok = filters.every((f) => {
            if (f.op === "==") return data[f.field] === f.val;
            if (f.op === "<") return data[f.field] < f.val;
            return true;
          });
          if (ok) {
            docs.push({
              id,
              exists: true,
              data: () => JSON.parse(JSON.stringify(data)),
              ref: this.collection(colName).doc(id),
            });
          }
        }
        return { empty: docs.length === 0, size: docs.length, docs };
      },
    });

    return {
      ...buildQuery(),
      doc: (id: string) => ({
        id,
        path: `${colName}/${id}`,
        get: async () => {
          this.checkFailure("read");
          const d = ensureMap().get(id);
          return {
            id,
            exists: d !== undefined,
            data: () => (d ? JSON.parse(JSON.stringify(d)) : undefined),
          };
        },
        set: async (data: Record<string, any>, opts?: { merge?: boolean }) => {
          this.checkFailure("write");
          const map = ensureMap();
          if (opts?.merge && map.has(id)) {
            map.set(id, { ...map.get(id), ...JSON.parse(JSON.stringify(data)) });
          } else {
            map.set(id, JSON.parse(JSON.stringify(data)));
          }
        },
        update: async (data: Record<string, any>) => {
          this.checkFailure("write");
          const map = ensureMap();
          const prev = map.get(id);
          if (!prev) throw new Error("NOT_FOUND");
          map.set(id, { ...prev, ...JSON.parse(JSON.stringify(data)) });
        },
        delete: async () => {
          this.checkFailure("write");
          ensureMap().delete(id);
        },
      }),
    };
  }

  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    this.checkFailure("tx");
    let release!: () => void;
    const prev = this.txLock;
    this.txLock = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      const tx = {
        get: async (docRef: any) => {
          await new Promise((r) => setTimeout(r, 15));
          return docRef.get();
        },
        set: (docRef: any, data: any, opts?: any) => docRef.set(data, opts),
        update: (docRef: any, data: any) => docRef.update(data),
        delete: (docRef: any) => docRef.delete(),
      };
      return await fn(tx);
    } finally {
      release();
    }
  }
}

async function httpRequest(
  port: number,
  method: string,
  reqPath: string,
  opts: { headers?: Record<string, string>; body?: any } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; json: any; text: string }> {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
  return await new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: reqPath,
        method,
        headers: {
          ...(payload ? { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(payload)) } : {}),
          ...(opts.headers || {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          let parsed: any = null;
          try {
            parsed = JSON.parse(raw);
          } catch {}
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            json: parsed,
            text: raw,
          });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function createTestLimiter(options: { bucketName: string; windowMs: number; max: number; message?: string }): express.RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const key = req.ip || "127.0.0.1";
    const now = Date.now();
    let rec = hits.get(key);
    if (!rec || now > rec.resetAt) {
      rec = { count: 1, resetAt: now + options.windowMs };
      hits.set(key, rec);
    } else {
      rec.count += 1;
    }
    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.max - rec.count)));
    if (rec.count > options.max) {
      return res.status(429).json({ success: false, error: options.message || "Rate limit exceeded" });
    }
    next();
  };
}

async function run() {
  console.log("\n🔐 Running Batch 2 SSO, Rate Limiter & Cache Hardening Tests...\n");

  process.env.ALAA_SAAS_API_SECRET = "test_alaa_saas_secret_min_32_chars_long";

  const db = new TransactionalMockFirestore();
  const menuProRawKey = "mp_sync_key_1234567890abcdef123456";
  const menuProKeyHash = crypto.createHash("sha256").update(menuProRawKey).digest("hex");
  const partnerRawKey = "pt_sync_key_1234567890abcdef654321";
  const partnerKeyHash = crypto.createHash("sha256").update(partnerRawKey).digest("hex");

  db.seed("subsites_registry", "sub_menupro", {
    id: "sub_menupro",
    name: "Menu Pro",
    origin: "https://menupro.alaa-reklam.com",
    restaurantId: "menupro-platform",
    // Intentionally omit explicit slug/allowedSlugs so multi-tenant restaurant slugs work cleanly
    keyHash: menuProKeyHash,
    keyLast4: menuProRawKey.slice(-4),
    status: "active",
    createdAt: new Date().toISOString(),
  });

  db.seed("subsites_registry", "sub_bound_partner", {
    id: "sub_bound_partner",
    name: "Bound Print Shop",
    origin: "https://partner-print.example.com",
    restaurantId: "bound-shop",
    slug: "bound-shop",
    allowedSlugs: ["bound-shop", "bound-shop-vip"],
    keyHash: partnerKeyHash,
    keyLast4: partnerRawKey.slice(-4),
    status: "active",
    createdAt: new Date().toISOString(),
  });

  db.seed("subsites_registry", "sub_disabled", {
    id: "sub_disabled",
    name: "Disabled Subsite",
    origin: "https://disabled.example.com",
    restaurantId: "disabled-shop",
    slug: "disabled-shop",
    keyHash: crypto.createHash("sha256").update("disabled_key_0000000000").digest("hex"),
    keyLast4: "0000",
    status: "disabled",
    createdAt: new Date().toISOString(),
  });

  let quotaCooldownUntil = 0;
  let seoInvalidatedCount = 0;
  const app = express();
  app.use(express.json());
  app.use("/api", (_req, res, next) => {
    if (!res.getHeader("Cache-Control")) {
      res.setHeader("Cache-Control", "private, no-store");
    }
    next();
  });

  let userTokenSeq = 0;
  const ctx = {
    adminDb: db as any,
    adminAuth: {
      verifyIdToken: async (token: string) => {
        if (token.startsWith("valid_owner_token")) {
          userTokenSeq += 1;
          const suffix = token.slice("valid_owner_token".length) || "_1";
          return {
            uid: `uid_owner${suffix}`,
            email: `owner${suffix}@menupro.test`,
            email_verified: true,
            name: `Owner ${suffix}`,
          };
        }
        if (token === "valid_master_token") {
          return {
            uid: "uid_master_1",
            email: "fotoalaa21@gmail.com",
            email_verified: true,
            name: "Alaa Master",
            admin: true,
          };
        }
        throw new Error("invalid token");
      },
    } as any,
    adminProjectId: "test-project",
    adminDatabaseId: "test-db",
    getFirestoreQuotaCooldownUntil: () => quotaCooldownUntil,
    setFirestoreQuotaCooldownUntil: (ms: number) => {
      quotaCooldownUntil = ms;
    },
    isServerFirestoreQuotaError: (err: any) =>
      err?.code === 8 || String(err?.message || "").includes("RESOURCE_EXHAUSTED"),
    activateServerFirestoreQuotaCooldown: () => {
      quotaCooldownUntil = Date.now() + 60_000;
    },
    safeAdminDb: async (fn: any) => {
      try {
        return await fn();
      } catch {
        return null;
      }
    },
    saveDocReliable: async () => true,
    cleanUndefined: (o: any) => o,
    requireSuperAdmin: (_req: any, _res: any, next: any) => next(),
    requireRoles: () => (_req: any, _res: any, next: any) => next(),
    requireAuth: (_req: any, _res: any, next: any) => next(),
    resolveUserRoleWithDbFallback: async (decoded: any) => (decoded?.admin ? "super_admin" : "customer"),
    getSecret: async () => "",
    sendAdminTelegramAlert: async () => ({ sent: true }),
    escapeHtml: (s: any) => String(s ?? ""),
    serverCatalogCache: { products: [], updatedAt: 0, source: "mock" },
    setServerCatalogCache: () => {},
    loadDiskCatalogSnapshot: () => null,
    saveDiskCatalogSnapshot: () => {},
    getOrHydrateSharedCatalogProducts: async () => [],
    createRateLimiter: (opts: any) => createTestLimiter(opts),
    subscriptionRequestsRateLimiter: (_req: any, _res: any, next: any) => next(),
    orderTrackRateLimiter: (_req: any, _res: any, next: any) => next(),
    paymentStartRateLimiter: (_req: any, _res: any, next: any) => next(),
    subsitesMemoryMap: new Map(),
    renewSubscription: async () => ({ success: false }),
    invalidateServerSupplierCostsCache: () => {},
    invalidateSeoCatalogCache: () => {
      seoInvalidatedCount += 1;
    },
    invalidateCatalogRelatedCaches: () => {
      ctx.invalidateSeoCatalogCache?.();
      seoInvalidatedCount += 1;
    },
  } as unknown as ServerContext;

  registerSubsiteRoutes(app, ctx);
  registerPublicSeoRoutes(app, ctx);

  const realInvalidateSeo = ctx.invalidateSeoCatalogCache;
  ctx.invalidateSeoCatalogCache = () => {
    seoInvalidatedCount += 1;
    realInvalidateSeo?.();
  };

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as any).port;

  try {
    await test("1. Valid SSO code issuance for active registered targetOrigin + bound slug", async () => {
      const issueRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: {
          slug: "bound-shop",
          targetOrigin: "https://partner-print.example.com",
        },
      });
      assert.equal(issueRes.status, 200);
      assert.equal(issueRes.json.success, true);
      assert.equal(typeof issueRes.json.code, "string");
      assert.equal(issueRes.json.expiresIn, 60);
      assert.equal(issueRes.json.slug, "bound-shop");
      assert.ok(String(issueRes.headers["cache-control"] || "").includes("no-store"));

      const hash = crypto.createHash("sha256").update(issueRes.json.code).digest("hex");
      const stored = db.getDocData("sso_codes", hash);
      assert.ok(stored, "Hashed code must be persisted in Firestore sso_codes");
      assert.equal(stored.targetOrigin, "https://partner-print.example.com");
      assert.equal(stored.subsiteId, "sub_bound_partner");
      assert.equal(stored.used, false);
    });

    await test("2. Rejects unregistered targetOrigin (403), disabled subsite targetOrigin (403), and malformed http targetOrigin (400)", async () => {
      const unregRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "test-rest", targetOrigin: "https://evil-phishing.example.com" },
      });
      assert.equal(unregRes.status, 403);
      assert.equal(unregRes.json.success, false);

      const disabledRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "disabled-shop", targetOrigin: "https://disabled.example.com" },
      });
      assert.equal(disabledRes.status, 403);
      assert.equal(disabledRes.json.success, false);

      const badProtoRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "bound-shop", targetOrigin: "http://partner-print.example.com" },
      });
      assert.equal(badProtoRes.status, 400);
      assert.equal(badProtoRes.json.success, false);

      // Spoofed Origin header without explicit targetOrigin must also be rejected
      const badHeaderOriginRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: {
          Authorization: "Bearer valid_owner_token",
          Origin: "https://attacker.example.com",
        },
        body: { slug: "demo-rest" },
      });
      assert.equal(badHeaderOriginRes.status, 403);
    });

    await test("3. Rejects mismatched slug at /sso/issue (403) and mismatched slug or cross-subsite key at /sso/verify (401)", async () => {
      // Explicitly bound subsite rejects wrong slug
      const wrongBoundSlugRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "other-shop", targetOrigin: "https://partner-print.example.com" },
      });
      assert.equal(wrongBoundSlugRes.status, 403);

      // Multi-tenant Menu Pro cannot steal slug owned by sub_bound_partner
      const crossClaimRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "bound-shop", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(crossClaimRes.status, 403);

      // Issue valid code for bound partner, verify with wrong slug fails 401 and leaves code unconsumed or safe
      const issueOk = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "bound-shop", targetOrigin: "https://partner-print.example.com" },
      });
      assert.equal(issueOk.status, 200);

      // Menu Pro's key cannot redeem partner's SSO code
      const wrongSubsiteVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: { code: issueOk.json.code, slug: "bound-shop" },
      });
      assert.equal(wrongSubsiteVerify.status, 401);
      assert.equal(wrongSubsiteVerify.json.valid, false);

      // Partner key with wrong slug fails 401
      const wrongSlugVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": partnerRawKey },
        body: { code: issueOk.json.code, slug: "wrong-slug" },
      });
      assert.equal(wrongSlugVerify.status, 401);

      // Correct partner key + slug succeeds once
      const okVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": partnerRawKey },
        body: { code: issueOk.json.code, slug: "bound-shop" },
      });
      assert.equal(okVerify.status, 200);
      assert.equal(okVerify.json.valid, true);
    });

    await test("4. Prevents reuse (replay) of consumed SSO code", async () => {
      const issueRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_master_token" },
        body: { slug: "restaurant-one", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(issueRes.status, 200);
      const code = issueRes.json.code;

      const firstVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: { code, slug: "restaurant-one" },
      });
      assert.equal(firstVerify.status, 200);
      assert.equal(firstVerify.json.valid, true);
      assert.equal(firstVerify.json.user.role, "master");
      assert.equal(firstVerify.json.user.isMaster, true);

      const secondVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: { code, slug: "restaurant-one" },
      });
      assert.equal(secondVerify.status, 401);
      assert.equal(secondVerify.json.valid, false);
      assert.equal(secondVerify.json.error, "SSO code has already been used");

      const issueForOriginMismatch = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_master_token" },
        body: { slug: "restaurant-origin-check", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(issueForOriginMismatch.status, 200);

      // Phase 2: shared ALAA_SAAS_API_SECRET must be rejected on /sso/verify (401)
      const sharedSecretVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { Authorization: `Bearer ${process.env.ALAA_SAAS_API_SECRET}` },
        body: {
          code: issueForOriginMismatch.json.code,
          slug: "restaurant-origin-check",
          targetOrigin: "https://menupro.alaa-reklam.com",
        },
      });
      assert.equal(sharedSecretVerify.status, 401);
      assert.equal(sharedSecretVerify.json.valid, false);

      // Verify with mismatched targetOrigin must fail 401
      const wrongOriginVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: {
          code: issueForOriginMismatch.json.code,
          slug: "restaurant-origin-check",
          targetOrigin: "https://partner-print.example.com",
        },
      });
      assert.equal(wrongOriginVerify.status, 401);
      assert.equal(wrongOriginVerify.json.error, "SSO code origin mismatch");

      // Verify with matching targetOrigin succeeds cleanly
      const matchingOriginVerify = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: {
          code: issueForOriginMismatch.json.code,
          slug: "restaurant-origin-check",
          targetOrigin: "https://menupro.alaa-reklam.com",
        },
      });
      assert.equal(matchingOriginVerify.status, 200);
      assert.equal(matchingOriginVerify.json.valid, true);
    });

    await test("5. Two concurrent /sso/verify requests for the same code: strictly 1 succeeds, 1 fails", async () => {
      const issueRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token" },
        body: { slug: "concurrent-rest", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(issueRes.status, 200);
      const code = issueRes.json.code;

      const [r1, r2] = await Promise.all([
        httpRequest(port, "POST", "/api/subsites/sso/verify", {
          headers: { "x-sync-api-key": menuProRawKey },
          body: { code, slug: "concurrent-rest" },
        }),
        httpRequest(port, "POST", "/api/subsites/sso/verify", {
          headers: { "x-sync-api-key": menuProRawKey },
          body: { code, slug: "concurrent-rest" },
        }),
      ]);

      const successes = [r1, r2].filter((r) => r.status === 200 && r.json?.valid === true);
      const rejections = [r1, r2].filter((r) => r.status === 401 && r.json?.valid === false);
      assert.equal(successes.length, 1, `Expected 1 success, got r1=${r1.status}, r2=${r2.status}`);
      assert.equal(rejections.length, 1, `Expected 1 rejection, got r1=${r1.status}, r2=${r2.status}`);
      assert.equal(rejections[0].json.error, "SSO code has already been used");
    });

    await test("6. Fails closed with HTTP 503 on Firestore failure during /sso/issue and /sso/verify (zero memory fallback)", async () => {
      // Issue a valid code while Firestore is healthy
      const issueRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token_outage" },
        body: { slug: "outage-rest", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(issueRes.status, 200);

      // Simulate Firestore transaction outage during verify
      db.failNextOps = "tx_error";
      const verifyFailRes = await httpRequest(port, "POST", "/api/subsites/sso/verify", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: { code: issueRes.json.code, slug: "outage-rest" },
      });
      assert.equal(verifyFailRes.status, 503);
      assert.equal(verifyFailRes.json.valid, false);

      // Simulate Firestore read outage during issue
      db.failNextOps = "read_error";
      const issueFailRes = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token_outage" },
        body: { slug: "outage-rest", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(issueFailRes.status, 503);
      assert.equal(issueFailRes.json.success, false);

      db.failNextOps = "none";
      quotaCooldownUntil = 0;

      // Also verify source code no longer has ssoCodesMemoryMap
      const subsiteSrc = fs.readFileSync(path.join(process.cwd(), "server/routes/subsiteRoutes.ts"), "utf-8");
      assert.ok(!subsiteSrc.includes("ssoCodesMemoryMap"), "ssoCodesMemoryMap must be completely removed");
    });

    await test("7. Phase 2 strict binding: targetOrigin is ALWAYS mandatory (even without SSO_STRICT_TARGET_ORIGIN)", async () => {
      delete process.env.SSO_STRICT_TARGET_ORIGIN;

      // Omitting targetOrigin from first-party main site must always fail 400
      const missingOriginIssue = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: {
          Authorization: "Bearer valid_owner_token_legacy",
          Origin: "https://alaa-reklam.com",
        },
        body: { slug: "shawarma-alsham" },
      });
      assert.equal(missingOriginIssue.status, 400);
      assert.equal(missingOriginIssue.json.error, "targetOrigin is required");

      // Explicit same-host Cloud Run origin header with no targetOrigin also fails 400
      const cloudRunNoTarget = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: {
          Authorization: "Bearer valid_owner_token_legacy",
          Origin: "https://ais-pre-h6o3m4biixhxe7q5syqaja-981722594325.europe-west2.run.app",
          "x-forwarded-host": "ais-pre-h6o3m4biixhxe7q5syqaja-981722594325.europe-west2.run.app",
        },
        body: { slug: "shawarma-alsham" },
      });
      assert.equal(cloudRunNoTarget.status, 400);

      // Foreign Cloud Run host (different from request Host and unregistered) is rejected with 403
      const foreignCloudRunIssue = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: {
          Authorization: "Bearer valid_owner_token_legacy",
          Origin: "https://untrusted-site.europe-west2.run.app",
          "x-forwarded-host": "ais-pre-h6o3m4biixhxe7q5syqaja-981722594325.europe-west2.run.app",
        },
        body: { slug: "shawarma-alsham" },
      });
      assert.equal(foreignCloudRunIssue.status, 403);

      // Valid explicit targetOrigin succeeds and returns the exact response contract
      const validExplicit = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token_legacy" },
        body: { slug: "shawarma-alsham", targetOrigin: "https://menupro.alaa-reklam.com" },
      });
      assert.equal(validExplicit.status, 200);
      assert.deepEqual(Object.keys(validExplicit.json).sort(), ["code", "expiresIn", "slug", "success"]);
      assert.equal(validExplicit.json.slug, "shawarma-alsham");

      // Disabled subsite's targetOrigin is rejected with 403
      const disabledExplicit = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
        headers: { Authorization: "Bearer valid_owner_token_legacy" },
        body: { slug: "disabled-shop", targetOrigin: "https://disabled.example.com" },
      });
      assert.equal(disabledExplicit.status, 403);

      // SubsiteSyncSettings prompt no longer embeds raw syncApiKey
      const syncSettingsSrc = fs.readFileSync(path.join(process.cwd(), "components/SubsiteSyncSettings.tsx"), "utf-8");
      assert.ok(syncSettingsSrc.includes("<ALAA_SYNC_API_KEY>"), "Prompt must use <ALAA_SYNC_API_KEY> placeholder");
      assert.ok(!syncSettingsSrc.includes("Sync API Key: \\`${config.syncApiKey}\\`"), "Prompt must not leak live syncApiKey");
      assert.ok(!syncSettingsSrc.includes("x-sync-api-key: \\`${config.syncApiKey}\\`"), "Webhook example must not leak live syncApiKey");
    });

    await test("8. Rate limiter protects SSO endpoints and server.ts avoids spoofable leftmost x-forwarded-for", async () => {
      // Trigger per-UID issue rate limit (>10/min on valid_owner_token_2)
      let hit429 = false;
      for (let i = 0; i < 12; i += 1) {
        const res = await httpRequest(port, "POST", "/api/subsites/sso/issue", {
          headers: { Authorization: "Bearer valid_owner_token_2" },
          body: { slug: "rate-test", targetOrigin: "https://menupro.alaa-reklam.com" },
        });
        if (res.status === 429) {
          hit429 = true;
          break;
        }
      }
      assert.equal(hit429, true, "SSO issue endpoint must enforce rate limit (429)");

      const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf-8");
      assert.ok(
        !serverSrc.includes('(req.headers["x-forwarded-for"] as string)?.split(",")[0]'),
        "createRateLimiter must rely on Express trust-proxy req.ip rather than leftmost x-forwarded-for"
      );
      assert.ok(serverSrc.includes('app.set(\'trust proxy\', 1)'), "Cloud Run trust proxy must stay enabled");
      assert.ok(serverSrc.includes('req.path.startsWith("/webhooks/payment/")'), "Payment webhooks remain exempt from global limiter");
    });

    await test("9. Cache safety headers & cross-module catalog invalidation invariants", async () => {
      const verifyTokenRes = await httpRequest(port, "POST", "/api/subsites/verify-token", {
        headers: { "x-sync-api-key": menuProRawKey },
        body: { token: "invalid_tok" },
      });
      assert.equal(verifyTokenRes.status, 401);
      assert.ok(String(verifyTokenRes.headers["cache-control"] || "").includes("no-store"));

      assert.equal(typeof ctx.invalidateSeoCatalogCache, "function");
      const beforeInvalidation = seoInvalidatedCount;
      ctx.invalidateSeoCatalogCache!();
      assert.equal(seoInvalidatedCount, beforeInvalidation + 1);

      const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf-8");
      assert.ok(serverSrc.includes('res.setHeader("Cache-Control", "private, no-store")'));
      assert.ok(serverSrc.includes('const cleanRestoredProducts = sanitizePublicCatalogProducts(targetBackup.products);'));
      assert.ok(serverSrc.includes('ctx.invalidateCatalogRelatedCaches?.()'));
      assert.ok(serverSrc.includes('invalidateCachesAfterPurge:'));

      const syncSettingsSrc = fs.readFileSync(path.join(process.cwd(), "components/SubsiteSyncSettings.tsx"), "utf-8");
      assert.ok(syncSettingsSrc.includes("export async function issueAlaaSsoCode("));
      assert.ok(syncSettingsSrc.includes("export async function verifyAlaaSsoCodeOnServer("));
      assert.ok(syncSettingsSrc.includes("targetOrigin: resolvedTargetOrigin"));
    });
  } finally {
    server.close();
  }

  console.log(`\n📊 Batch 2 SSO & Cache Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

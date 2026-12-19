# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 6 (plus 2 manual / transitive follow-up items noted below)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Static Brotli Path Resolution | `server.ts` | 748 | The pre-compressed `.br` static middleware joined `req.path` into `dist/` without explicit normalized boundary verification and appended `.br` after query strings. | Medium | Fixed | Added `..` / null-byte rejection, `path.resolve` confinement inside `dist/`, and query-preserving pathname rewriting. |
| Email Unsubscribe Auth Fallback | `server.ts` | 16870 | On `POST /api/unsubscribe`, a signed-in Bearer token lacking a verified email could skip the signed-token check and unsubscribe an arbitrary email passed in the request body. | High | Fixed | Required a verified `decoded.email` whenever Bearer authentication is used; otherwise returns HTTP 403. |
| Outbound Fetch URL & Redirect Validation | `server.ts` | 6213, 13485 | `handleSheetsSync` followed arbitrary redirects without a timeout, and `/api/ai/generate-portfolio-copy` validated Cloudinary URLs with a prefix regex instead of full URL parsing and redirect blocking. | Medium | Fixed | Added `new URL(...)` strict protocol/hostname/credential validation, manual Google-host redirect verification, `redirect: 'error'` on Cloudinary fetches, and 8-second request timeouts. |
| Review Notification Flooding & Formatting | `server.ts` | 14980 | `POST /api/notify-review-pending` lacked a dedicated per-user rate limit and passed unescaped user fields into Telegram Markdown alerts. | Medium | Fixed | Attached `contactFormRateLimiter` and escaped Markdown control characters on dynamic review fields. |
| Unsafe External Link Schemes | `components/AdminProductionHub.tsx`, `components/ProfilePage.tsx` | 270, 5715, 7772 | Order attachment and design-proof URLs from Firestore were rendered directly into `<a href={...}>` without verifying `http://` or `https://` schemes. | Medium | Fixed | Added explicit `^https?:\/\/` protocol validation before rendering clickable attachment and design-proof links. |
| Backup Path Confinement | `server.ts` | 5544 | Backup download, delete, and restore handlers sanitized IDs with a regex but did not enforce an explicit normalized directory boundary check. | Low | Fixed | Added `path.resolve` + `startsWith(backupsRoot + path.sep)` confinement checks across all backup file operations. |
| Transitive Runtime Dependencies | `package.json` | 1 | `npm audit` flags 11 transitive advisories (7 moderate, 4 high, 0 critical) inside `@firebase/firestore`, `@grpc/grpc-js`, `gaxios`, `glob`, `minimatch`, `protobufjs`, `rimraf`, and `uuid`; the automated fix requires a breaking `firebase` v13 major jump. | Medium | Needs Follow-Up | Kept stable Firebase v12 compatibility without breaking runtime auth/Firestore APIs; upgrade `firebase` and `firebase-admin` in a dedicated SDK migration window. |
| External Vault Key Rotation & Rules Deploy | `firestore.rules` | 1 | Security rules are hardened in source and should be reviewed and deployed to Firebase; pre-existing provider keys should be periodically rotated. | Low | Needs Follow-Up | Review and deploy `firestore.rules` to Firebase and rotate provider keys periodically from their dashboards. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secret Boundaries | `server.ts`, `firestore.rules` | Private keys (`GEMINI_API_KEY`, payment secrets, `TELEGRAM_BOT_TOKEN`, `RESEND_API_KEY`) stay strictly server-side in `process.env` / `settings/api_vault` with client Firestore reads/writes denied. |
| Role-Based Access Control | `firestore.rules`, `storage.rules`, `server.ts` | Admin endpoints enforce verified Firebase ID tokens and role allowlists (`requireSuperAdmin`, `requireRoles`); public settings scrub all secrets and supplier wholesale costs. |
| Server-Authoritative Pricing & Payments | `server.ts`, `utils/priceSecurity.ts` | Order totals, discounts, shipping, and refunds are recalculated server-side from catalog records; payment webhooks verify provider signatures, amounts, currencies, and idempotency. |
| Cloud-Only Media Storage & Clean Assets | `server.ts`, `components/AdminProjectImagesArchiver.tsx` | Redundant local catalog images were removed (all verified live on Cloudinary CDN); upload/AI image endpoints now write directly to Cloudinary without duplicating files locally, and Google Drive archival can fetch blobs from Cloudinary when local copies are absent. |
| Print & Receipt Output Safety | `components/AdminProductionHub.tsx`, `components/AdminDashboard.tsx` | Dynamic order and receipt fields are escaped via `escapeHtml` before rendering printable HTML. |

---

## PoC Verification

### 1. Email Unsubscribe Authorization Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Verified Email Check on Authenticated Preference Endpoint |
| Impact | High |
| Affected File | `server.ts:16870` |
| Test Scenario | A caller sends `POST /api/unsubscribe` with a valid Firebase Bearer token that has no verified email (e.g., anonymous/phone auth) and body `{ "email": "victim@example.com", "action": "unsubscribe" }`. |

#### How It Was Fixed
When a Bearer token is supplied, the handler now requires `decoded?.email` to be present and not marked unverified (`decoded.email_verified !== false`), returning HTTP `403` before touching `unsubscribedEmailsSet`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `POST /api/unsubscribe` (`server.ts:16863`) with Bearer token and victim body email | Enters Bearer verification branch (`server.ts:16870`) |
| 2 | `adminAuth.verifyIdToken(idToken)` returns decoded token without verified email | Guard at `server.ts:16873` evaluates `(!decoded?.email \|\| decoded.email_verified === false)` as `true` |
| 3 | Server responds with HTTP `403` and does not modify `unsubscribedEmailsSet` | **Handled Safely** |

#### Conclusion
**Fix Verified** - An authenticated token without a verified email can no longer bypass signed-token validation to alter another user's email subscription state.

---

### 2. Static Brotli Path Confinement
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unbounded Filesystem Path Resolution |
| Impact | Medium |
| Affected File | `server.ts:748` |
| Test Scenario | A production request arrives with `Accept-Encoding: br` and a crafted path such as `/../../secret.json` or `/assets/app.js?v=123`. |

#### How It Was Fixed
Added explicit rejection of `..` and null bytes, normalized the target with `path.resolve(distRoot, relativeReqPath + '.br')`, enforced `candidateBrPath.startsWith(distRoot + path.sep)`, and updated `req.url` while preserving query parameters.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters compression middleware (`server.ts:739`) with traversal segments | Fails `!req.path.includes('..')` check at `server.ts:747` |
| 2 | Any normalized path is further resolved against `distRoot` (`server.ts:750-753`) | Verified with `candidateBrPath.startsWith(distRoot + path.sep)` |
| 3 | Traversal attempt is skipped and never reaches `fs.existsSync` outside `dist/` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Brotli lookup is strictly confined to `dist/` and safely preserves query strings on valid static asset requests.

---

### 3. Outbound Fetch URL & Redirect Hardening
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Outbound Request & Redirect Handling |
| Impact | Medium |
| Affected File | `server.ts:6213`, `server.ts:13485` |
| Test Scenario | A request supplies `https://res.cloudinary.com@169.254.169.254/latest/meta-data/` to `/api/ai/generate-portfolio-copy`, or a Google Sheets export triggers a redirect to a non-Google host. |

#### How It Was Fixed
Replaced prefix regex matching with `new URL(...)` strict `https:` + exact `res.cloudinary.com` hostname + no-credentials validation, disabled redirects (`redirect: 'error'`) on Cloudinary vision fetches, enforced manual Google-host redirect allowlisting in `handleSheetsSync`, and added 8-second timeouts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Crafted URL enters `/api/ai/generate-portfolio-copy` (`server.ts:13485`) | Parsed via `new URL(imageUrl.trim())` |
| 2 | Hostname evaluates to `169.254.169.254` and `username` is non-empty | Blocked by exact hostname and `!parsedImgUrl.username` check (`server.ts:13489-13493`) |
| 3 | Outbound `fetch` is never invoked; any redirect on allowed hosts is rejected or allowlist-checked | **Handled Safely** |

#### Conclusion
**Fix Verified** - Server-side fetches are restricted to verified HTTPS hosts with bounded timeouts and redirect controls.

---

### 4. Unsafe URL Schemes in Order Attachment & Design Proof Links
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Dynamic Anchor URL Rendering |
| Impact | Medium |
| Affected File | `components/AdminProductionHub.tsx:270`, `components/ProfilePage.tsx:5715,7772` |
| Test Scenario | An order record contains `designFile: "javascript:alert(1)"` or `proofDesignUrl: "data:text/html,<script>..."`. |

#### How It Was Fixed
Validated `designFile`, `uploadedFile`, `proofDesignUrl`, and `item.fileUrl` against `/^https?:\/\//i` before rendering `<a href={...}>` or preview `<img>` elements.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Order with `javascript:alert(1)` loads in Production Hub or Customer Profile | Evaluated by `/^https?:\/\//i.test(...)` guard |
| 2 | Guard returns `false` and omits the link/preview | Unsafe URL never reaches DOM `href` or `src` |
| 3 | Safe empty/fallback UI renders instead | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only standard `http://` and `https://` links are rendered for order attachments and design proofs.

---

### 5. Removal of Client-Side Telegram Bot Secret & Direct Browser Dispatch
#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Secret Exposure & Unreachable `process.env` Reference |
| Impact | High |
| Affected File | `utils/adminAlerts.ts:21-101`, `components/AdminAlertSettings.tsx:52-477` |
| Test Scenario | A visitor or attacker inspects browser `localStorage` (`alaa_admin_notif_settings`), Vite bundle definitions, or browser network requests to `api.telegram.org` during checkout or contact form submission. |

#### How It Was Fixed
Removed `process.env.VITE_TELEGRAM_BOT_TOKEN` / `process.env.VITE_TELEGRAM_CHAT_ID` defaults and direct browser calls to `api.telegram.org` from `utils/adminAlerts.ts`, added automatic scrubbing of any legacy `telegramBotToken` stored in `localStorage`, moved contact-form Telegram alerts strictly server-side inside `POST /api/contact-submit` (`server/routes/storefrontRoutes.ts`) using `settings/api_vault`, and updated `AdminAlertSettings.tsx` to use masked password inputs backed exclusively by `/api/admin/api-vault-status`, `/api/admin/secrets`, and `/api/admin/test-telegram-alert`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `getAdminNotifSettings()` or `saveAdminNotifSettings()` executes in browser | `sanitizeStoredAlertPrefs()` strips `telegramBotToken` / `botToken` before reading or writing `localStorage` |
| 2 | Customer submits checkout (`POST /api/create-order`) or contact form (`POST /api/contact-submit`) | Server dispatches Telegram notifications internally via `settings/api_vault` with HTML escaping |
| 3 | Super Admin enters or tests Telegram credentials in `AdminAlertSettings.tsx` | Requests route through authenticated `/api/admin/secrets` or `/api/admin/test-telegram-alert` and clear token state after submission |

#### Conclusion
**Fix Verified** - Bot tokens are never stored in browser `localStorage`, referenced via `VITE_*` variables, or transmitted directly from browser JavaScript to Telegram.

---

### 6. Firestore `/settings/{docId}` Write Rule Exclusion Alignment
#### Summary
| Field | Value |
|---|---|
| Issue Type | Inconsistent Exclusion List Between Read and Write Rules |
| Impact | Medium |
| Affected File | `firestore.rules:240` |
| Test Scenario | Evaluating overlapping `match /settings/commercial_private` and `match /settings/alert_settings` rules against the wildcard `match /settings/{docId}` `allow write` clause. |

#### How It Was Fixed
Added `'commercial_private'` and `'alert_settings'` to the exclusion list inside `match /settings/{docId}` `allow write` (`firestore.rules:240`) so it matches the `allow read` exclusion list (`firestore.rules:232`) and enforces strict single-rule ownership on dedicated sensitive settings documents.

#### Conclusion
**Fix Verified** - All protected settings documents (`api_vault`, `admin_security`, `financial_secrets`, `commercial_private`, `alert_settings`, `supplierCosts`, `supplierCosts_*`) enforce aligned read and write boundaries.


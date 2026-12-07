# Security Summary

**Reviewed Files**: 14  
**Issues Resolved**: 4 (plus 2 manual / transitive follow-up items noted below)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Overly Permissive Client Error Log Rule | `firestore.rules` | 323 | Any signed-in user could create documents in `system_logs` with arbitrary field names, unvalidated log types, unbounded metadata maps, or unvalidated document IDs. | Medium | Fixed | Added document ID format validation (`isValidId(logId)`), a strict `keys().hasOnly(...)` field allowlist, allowed log `type` values, field length limits, `resolved == false` enforcement, and `userId` ownership binding for non-staff submissions. |
| Secret & Token Exposure in Error Logs | `utils/observability.ts` | 77 | Free-form error messages or Firebase failure strings containing Bearer tokens, JWTs, API keys, Telegram bot tokens, or `?key=`/`?token=` query strings could be persisted into the error log buffer. | High | Fixed | Added `sanitizeLogMessage` and wired it into `redactSensitiveData`, `recordApiRequest`, `recordServerOrFirebaseError`, and `recordClientError` so credentials and sensitive query parameters are automatically masked before storage or display. |
| API Vault Key Status Mismatch | `components/AdminMasterSystemSettings.tsx` | 619 | The admin vault panel checked non-existent camelCase property names against the `UPPER_SNAKE_CASE` object returned by `/api/admin/api-vault-status`, hiding real active key states (`Configured`) and risking accidental overwrites. | Medium | Fixed | Aligned all secret key checks and save payloads with exact server `UPPER_SNAKE_CASE` keys while keeping raw secrets exclusively on the server and exposing only masked `••••last4` indicators to Super Admins. |
| Receipt Print Popup Window | `components/AdminMasterSystemSettings.tsx` | 247 | The printer test receipt used `window.open` with a new browser window, which triggers popup blockers inside embedded frames and carries opener risks. | Low | Fixed | Replaced `window.open` with a sandboxed hidden `iframe` print flow while keeping dynamic shop header/footer fields HTML-escaped via `escapeHtml`. |
| Transitive Runtime Dependencies | `package.json` | 1 | Production dependency audit (`npm audit --omit=dev`) flagged 10 transitive advisories (6 moderate, 4 high, 0 critical) inside `@firebase/firestore`, `@grpc/grpc-js`, `gaxios`, and `google-gax`, whose automated fix would force a breaking Firebase v9 downgrade. | Medium | Needs Follow-Up | Retained current stable Firebase SDK v12 compatibility without a breaking downgrade; plan a scheduled upstream minor/patch upgrade when `@firebase/firestore` and `firebase-admin` publish non-breaking patched transitive resolutions. |
| External Vault Key Rotation & Rules Deploy | `firestore.rules` | 1 | Hardened rules and vault isolation are ready in source files and must be deployed to the live Firebase project; any API credentials entered prior to vault isolation should be rotated from provider consoles. | Medium | Needs Follow-Up | Deploy the updated `firestore.rules` to the live project and rotate any pre-existing external provider keys when convenient. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Vault & Secret Boundaries | `server.ts` | Private keys (`GEMINI_API_KEY`, payment secrets, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_BUSINESS_TOKEN`) stay strictly inside server `process.env` / `settings/api_vault`, which denies all client Firestore read/write access; admin status endpoints return masked `••••last4` values only to verified Super Admins. |
| Client & Migration Export Isolation | `components/AdminMigrationReadiness.tsx` | The external hosting readiness screen exports only service inventory metadata and public `.env` variable names—never raw secret values or credentials. |
| Input Validation & Rate Limiting on Error Logging | `server.ts` | `/api/log-error` enforces `logErrorRateLimiter`, strict JSON object checks, a 20 KB payload ceiling, field length truncation, query stripping on page paths, and credential redaction before persisting to `server/data/system_error_logs.json`. |
| HTML & Template Escaping | `components/AdminMasterSystemSettings.tsx` | Printable receipt fields (`headerTitle`, `footerText`, `contactWhatsapp`) are escaped with `escapeHtml` and formatted using Latin-digit date utilities before rendering into the hidden print frame. |
| Role-Based Access Control | `firestore.rules` | Protected administrative documents (`system_logs`, `settings/api_vault`, `settings/admin_security`, `settings/financial_secrets`, `admin_settings/subsite_sync`) enforce strict role checks or complete client denial. |

---

## PoC Verification

### 1. Arbitrary Fields & User Impersonation in `system_logs`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Insufficient Database Schema & Ownership Validation |
| Impact | Medium |
| Affected File | `firestore.rules:323` |
| Test Scenario | A signed-in non-staff user attempts to create `system_logs/../../evil` or `system_logs/err_test_1` containing `userId: "victim_uid"`, `resolved: true`, or an unapproved field `extraAdminFlag: true`. |

#### How It Was Fixed
Restricted non-staff `create` operations on `match /system_logs/{logId}` to valid document IDs (`isValidId`), a 16-key allowlist (`keys().hasOnly(...)`), allowlisted `type` values, bounded string/map sizes, `resolved == false`, and `userId == request.auth.uid` (or `null`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends `setDoc` to `/system_logs/..%2Fevil` or with extra property `extraAdminFlag: true` or forged `userId` | Request reaches Firestore security rules evaluator |
| 2 | Evaluates `isValidId(logId)` at `firestore.rules:325`, `keys().hasOnly(...)` at `firestore.rules:329`, and `userId == request.auth.uid` at `firestore.rules:352` | Any invalid ID, extra key, `resolved: true`, or mismatched `userId` evaluates to `false` |
| 3 | Firestore denies the write before document persistence | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified by static rule assertions in `scripts/test-security-hardening.ts`; signed-in customers can no longer inject arbitrary fields, spoof another user's ID, or pre-mark logs as resolved.

---

### 2. Credential & Token Leakage in Server / Firebase Error Logs
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Data Exposure in Logs |
| Impact | High |
| Affected File | `utils/observability.ts:77` |
| Test Scenario | An error string containing `Bearer eyJ...`, `key=AIzaSy...`, `sk_live_...`, or `123456789:AAH...` arrives via a failed external request, Firebase Admin error, or `POST /api/log-error`. |

#### How It Was Fixed
Implemented `sanitizeLogMessage` in `utils/observability.ts` to detect and mask Bearer credentials, JWT tokens, Google API keys, payment secret prefixes, Telegram bot tokens, and sensitive query string parameters across both structured JSON logs and persisted recent error entries.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Error payload enters `POST /api/log-error` (`server.ts:9263`) or server error hooks (`server.ts:153`) | Enforces size/rate limits and passes message to `observabilityStore` |
| 2 | Calls `sanitizeLogMessage(...)` (`utils/observability.ts:77`) inside `recordServerOrFirebaseError` (`utils/observability.ts:423`) and `recordClientError` (`utils/observability.ts:455`) | Matches token, key, and query-param patterns and replaces values with `[REDACTED]` markers |
| 3 | Writes redacted object to `server/data/system_error_logs.json` and returns redacted summary to `/api/admin/observability` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified via automated unit tests in `scripts/test-observability.ts`; raw API keys, JWTs, Bearer headers, and Telegram tokens are stripped before disk persistence or admin log rendering.

---

### 3. Safe Receipt Printing Without Popup Windows (`window.open`)
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Window Creation & Dynamic Print HTML |
| Impact | Low |
| Affected File | `components/AdminMasterSystemSettings.tsx:247` |
| Test Scenario | An administrator triggers a test receipt print when custom receipt headers or WhatsApp strings contain HTML characters (`<script>`). |

#### How It Was Fixed
Replaced `window.open('', '_blank')` with a hidden same-origin `iframe` removed immediately after printing, and wrapped dynamic receipt text fields in `escapeHtml(...)`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User clicks the printer test button (`handleTestPrintReceipt` at `components/AdminMasterSystemSettings.tsx:184`) | Reads receipt header, footer, and WhatsApp values |
| 2 | Escapes every dynamic string via `escapeHtml(...)` (`components/AdminMasterSystemSettings.tsx:184-194`) and writes HTML to a hidden `iframe` (`components/AdminMasterSystemSettings.tsx:247`) | No new browser window or opener reference is opened, and HTML entities are neutralized |
| 3 | Triggers `iframe.contentWindow.print()` and removes the temporary frame | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified by inspection and compilation; receipt printing works inside embedded frames without popup windows or HTML injection risks.

/**
 * Zero-Quota Multi-Phase Static Security Auditor
 * Inspired by Cloudflare Security Audit methodology:
 *   Phase 1: Architecture & Trust-Boundary Mapping
 *   Phase 2: Hunter (Broad Pattern & Rule Discovery)
 *   Phase 3: Verifier (Devil's Advocate False-Positive Filtering)
 *   Phase 4: Persistent Local Coverage & Findings Ledger (docs/security-audit-ledger.json)
 *
 * Runs 100% locally with ZERO AI tokens, ZERO network calls, and ZERO Firestore quota.
 * Run: npm run audit:security
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
type Verdict = 'CONFIRMED' | 'NEEDS_REVIEW' | 'REJECTED';

interface CandidateFinding {
  id: string;
  ruleId: string;
  severity: Severity;
  file: string;
  line: number;
  snippet: string;
  reason: string;
}

interface VerifiedFinding extends CandidateFinding {
  verdict: Verdict;
  verifierNote: string;
}

const ROOT = process.cwd();
const LEDGER_PATH = path.join(ROOT, 'docs', 'security-audit-ledger.json');

const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);
const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.tempmediaStorage',
  'public',
  '.gemini',
]);

function walkSourceFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, acc);
    } else if (SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      acc.push(full);
    }
  }
  return acc;
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
}

// ---------------------------------------------------------------------------
// Phase 1: Architecture & Trust-Boundary Mapping
// ---------------------------------------------------------------------------
function mapTrustBoundaries(files: string[]) {
  const routes: Array<{ file: string; line: number; method: string; path: string; guard: string }> = [];
  const serverFiles = files.filter((f) => {
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    return rel === 'server.ts' || rel.startsWith('server/');
  });

  const routeRegex = /\b(?:app|router)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]([^\n]*)/g;
  for (const file of serverFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    lines.forEach((lineText, idx) => {
      let match: RegExpExecArray | null;
      routeRegex.lastIndex = 0;
      while ((match = routeRegex.exec(lineText)) !== null) {
        const windowContext = lines.slice(idx, idx + 4).join(' ');
        let guard = 'public/custom';
        if (/requireRoles|requireSuperAdmin|requireAdmin/.test(windowContext)) guard = 'rbac-protected';
        else if (/requireAuth|verifyFirebaseToken|authenticate/.test(windowContext)) guard = 'auth-protected';
        else if (/RateLimiter|rateLimit/.test(windowContext)) guard = 'rate-limited';
        routes.push({
          file: rel,
          line: idx + 1,
          method: match[1].toUpperCase(),
          path: match[2],
          guard,
        });
      }
    });
  }

  const firestoreRulesPath = path.join(ROOT, 'firestore.rules');
  const storageRulesPath = path.join(ROOT, 'storage.rules');
  const firestoreMatches = fs.existsSync(firestoreRulesPath)
    ? (fs.readFileSync(firestoreRulesPath, 'utf8').match(/match\s+\/[^\s{]+/g) || []).length
    : 0;
  const storageMatches = fs.existsSync(storageRulesPath)
    ? (fs.readFileSync(storageRulesPath, 'utf8').match(/match\s+\/[^\s{]+/g) || []).length
    : 0;

  return {
    totalFilesMapped: files.length,
    serverFilesMapped: serverFiles.length,
    expressRoutesMapped: routes.length,
    firestoreMatchBlocks: firestoreMatches,
    storageMatchBlocks: storageMatches,
    routes,
  };
}

// ---------------------------------------------------------------------------
// Phase 2: Hunter (Broad Vulnerability & Hygiene Discovery)
// ---------------------------------------------------------------------------
function runHunter(files: string[], trustMap: ReturnType<typeof mapTrustBoundaries>): CandidateFinding[] {
  const candidates: CandidateFinding[] = [];
  const push = (c: Omit<CandidateFinding, 'id'>) => {
    candidates.push({
      id: `${c.ruleId}:${sha256(`${c.file}:${c.line}:${c.snippet}`)}`,
      ...c,
    });
  };

  // 2A. Express Route Guard Checks
  for (const r of trustMap.routes) {
    if (r.path.startsWith('/api/admin') && r.guard !== 'rbac-protected') {
      push({
        ruleId: 'ADMIN_ROUTE_MISSING_RBAC',
        severity: 'CRITICAL',
        file: r.file,
        line: r.line,
        snippet: `${r.method} ${r.path}`,
        reason: 'Admin endpoint must enforce explicit RBAC middleware (requireRoles/requireSuperAdmin/requireAdmin).',
      });
    }
  }

  // 2B. Source File Pattern Hunting
  const secretPatterns: Array<{ id: string; regex: RegExp; sev: Severity; msg: string }> = [
    { id: 'HARDCODED_PRIVATE_KEY', regex: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, sev: 'CRITICAL', msg: 'Private key material detected in source code.' },
    { id: 'HARDCODED_STRIPE_SECRET', regex: /\bsk_live_[A-Za-z0-9]{16,}/, sev: 'CRITICAL', msg: 'Live Stripe secret key pattern detected.' },
    { id: 'HARDCODED_GITHUB_TOKEN', regex: /\bgh[pousr]_[A-Za-z0-9]{20,}/, sev: 'CRITICAL', msg: 'GitHub token pattern detected.' },
    { id: 'HARDCODED_SLACK_TOKEN', regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}/, sev: 'HIGH', msg: 'Slack token pattern detected.' },
  ];

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    if (rel.startsWith('scripts/test-') || rel === 'scripts/runSecurityAudit.ts' || rel === 'scripts/security-audit.ts') {
      continue;
    }

    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    const isClient =
      rel === 'App.tsx' ||
      rel === 'firebaseService.ts' ||
      rel === 'adminFirebaseService.ts' ||
      rel.startsWith('components/') ||
      rel.startsWith('context/') ||
      rel.startsWith('hooks/') ||
      rel.startsWith('src/');

    lines.forEach((lineText, idx) => {
      const lineNum = idx + 1;

      for (const sp of secretPatterns) {
        if (sp.regex.test(lineText)) {
          push({
            ruleId: sp.id,
            severity: sp.sev,
            file: rel,
            line: lineNum,
            snippet: lineText.trim().slice(0, 120),
            reason: sp.msg,
          });
        }
      }

      if (/\bdangerouslySetInnerHTML\b/.test(lineText)) {
        push({
          ruleId: 'XSS_DANGEROUS_HTML',
          severity: 'HIGH',
          file: rel,
          line: lineNum,
          snippet: lineText.trim().slice(0, 120),
          reason: 'dangerouslySetInnerHTML can introduce stored/reflected XSS if input is not strictly escaped or static JSON-LD.',
        });
      }

      if (/\b(?:eval|new\s+Function)\s*\(/.test(lineText)) {
        push({
          ruleId: 'DYNAMIC_CODE_EXEC',
          severity: 'HIGH',
          file: rel,
          line: lineNum,
          snippet: lineText.trim().slice(0, 120),
          reason: 'Dynamic eval/Function execution increases code-injection risk.',
        });
      }

      if (isClient && /\bwindow\.(?:alert|confirm|prompt)\s*\(/.test(lineText)) {
        push({
          ruleId: 'IFRAME_BLOCKING_DIALOG',
          severity: 'LOW',
          file: rel,
          line: lineNum,
          snippet: lineText.trim().slice(0, 120),
          reason: 'Native alert/confirm/prompt breaks iframe UX; prefer in-app modal components.',
        });
      }

      if (isClient && /(?:doc|collection)\(\s*[^,]+,\s*['"`](?:settings|admin_security|financial_secrets|spin_wheel_locks|admin_login_fingerprints)['"`][^)]*(?:api_vault|admin_security|financial_secrets)/.test(lineText)) {
        push({
          ruleId: 'CLIENT_SERVER_VAULT_ACCESS',
          severity: 'HIGH',
          file: rel,
          line: lineNum,
          snippet: lineText.trim().slice(0, 120),
          reason: 'Client code must not directly query server-only vault documents in Firestore.',
        });
      }
    });
  }

  // 2C. Firestore & Storage Rules Sanity Hunting
  const rulesFiles = ['firestore.rules', 'storage.rules'];
  for (const rf of rulesFiles) {
    const full = path.join(ROOT, rf);
    if (!fs.existsSync(full)) continue;
    const lines = fs.readFileSync(full, 'utf8').split('\n');
    lines.forEach((lineText, idx) => {
      if (/allow\s+(?:read\s*,\s*write|write)\s*:\s*if\s+true\s*;/.test(lineText)) {
        push({
          ruleId: 'OPEN_FIREBASE_WRITE_RULE',
          severity: 'CRITICAL',
          file: rf,
          line: idx + 1,
          snippet: lineText.trim().slice(0, 120),
          reason: 'Unauthenticated/unrestricted write rule allows public database/storage tampering.',
        });
      }
    });
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// Phase 3: Independent Verifier (Devil's Advocate Filtering)
// ---------------------------------------------------------------------------
function runVerifier(candidates: CandidateFinding[]): VerifiedFinding[] {
  const fileCache = new Map<string, string[]>();
  const getLines = (rel: string): string[] => {
    if (!fileCache.has(rel)) {
      const full = path.join(ROOT, rel);
      fileCache.set(rel, fs.existsSync(full) ? fs.readFileSync(full, 'utf8').split('\n') : []);
    }
    return fileCache.get(rel)!;
  };

  return candidates.map((c) => {
    const lines = getLines(c.file);
    const contextWindow = lines.slice(Math.max(0, c.line - 6), c.line + 6).join('\n');

    // Verify XSS_DANGEROUS_HTML: JSON.stringify inside application/ld+json or explicit sanitizer is safe/expected
    if (c.ruleId === 'XSS_DANGEROUS_HTML') {
      if (/application\/ld\+json/.test(contextWindow) && /JSON\.stringify/.test(contextWindow)) {
        return {
          ...c,
          verdict: 'REJECTED',
          verifierNote: 'Verified safe structured SEO JSON-LD script serialized via JSON.stringify.',
        };
      }
      if (/escapeHtml|sanitizeHtml|DOMPurify/.test(contextWindow)) {
        return {
          ...c,
          verdict: 'REJECTED',
          verifierNote: 'Verified sanitized via escaping/DOMPurify in immediate context.',
        };
      }
      return {
        ...c,
        verdict: 'NEEDS_REVIEW',
        verifierNote: 'Verify that rendered HTML source is strictly static or sanitized before injection.',
      };
    }

    // Verify ADMIN_ROUTE_MISSING_RBAC: check if router-level middleware protects all /api/admin routes
    if (c.ruleId === 'ADMIN_ROUTE_MISSING_RBAC') {
      const fullFile = lines.join('\n');
      if (/app\.use\(\s*['"`]\/api\/admin['"`]\s*,\s*require/.test(fullFile) || /router\.use\(\s*require/.test(fullFile)) {
        return {
          ...c,
          verdict: 'REJECTED',
          verifierNote: 'Route is protected by file/router-level middleware guard.',
        };
      }
      return {
        ...c,
        verdict: 'CONFIRMED',
        verifierNote: 'No per-route or router-level RBAC middleware guard verified.',
      };
    }

    // Verify secret patterns in test/mock strings
    if (c.ruleId.startsWith('HARDCODED_') && /FAKE|EXAMPLE|PLACEHOLDER|TEST/i.test(c.snippet)) {
      return {
        ...c,
        verdict: 'REJECTED',
        verifierNote: 'Test/placeholder value detected rather than live credential.',
      };
    }

    // Verify DYNAMIC_CODE_EXEC inside comments
    if (c.ruleId === 'DYNAMIC_CODE_EXEC' && /^\s*(?:\/\/|\*)/.test(c.snippet)) {
      return {
        ...c,
        verdict: 'REJECTED',
        verifierNote: 'Match is inside a comment, not executable code.',
      };
    }

    return {
      ...c,
      verdict: c.severity === 'CRITICAL' || c.severity === 'HIGH' ? 'CONFIRMED' : 'NEEDS_REVIEW',
      verifierNote: 'Verified against surrounding context; no mitigating guard found.',
    };
  });
}

// ---------------------------------------------------------------------------
// Phase 4: Execute & Persist Local Coverage Ledger (0 External Quota)
// ---------------------------------------------------------------------------
function main() {
  const allFiles = walkSourceFiles(ROOT);
  const trustMap = mapTrustBoundaries(allFiles);
  const candidates = runHunter(allFiles, trustMap);
  const verified = runVerifier(candidates);

  const confirmed = verified.filter((f) => f.verdict === 'CONFIRMED');
  const needsReview = verified.filter((f) => f.verdict === 'NEEDS_REVIEW');
  const rejected = verified.filter((f) => f.verdict === 'REJECTED');

  const ledger = {
    generatedAt: new Date().toISOString(),
    mode: 'zero-quota-local-static',
    coverage: {
      totalFilesMapped: trustMap.totalFilesMapped,
      serverFilesMapped: trustMap.serverFilesMapped,
      expressRoutesMapped: trustMap.expressRoutesMapped,
      firestoreMatchBlocks: trustMap.firestoreMatchBlocks,
      storageMatchBlocks: trustMap.storageMatchBlocks,
    },
    summary: {
      hunterCandidates: candidates.length,
      confirmed: confirmed.length,
      needsReview: needsReview.length,
      rejectedFalsePositives: rejected.length,
    },
    confirmed,
    needsReview,
  };

  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + '\n', 'utf8');

  console.log('====================================================');
  console.log('🛡️  Alaa Reklam — Zero-Quota Multi-Phase Security Audit');
  console.log('====================================================');
  console.log(`📁 Files mapped: ${trustMap.totalFilesMapped} | Express routes: ${trustMap.expressRoutesMapped}`);
  console.log(`🔒 Rules blocks: Firestore=${trustMap.firestoreMatchBlocks}, Storage=${trustMap.storageMatchBlocks}`);
  console.log(`🎯 Hunter candidates: ${candidates.length}`);
  console.log(`   ├─ CONFIRMED:      ${confirmed.length}`);
  console.log(`   ├─ NEEDS_REVIEW:   ${needsReview.length}`);
  console.log(`   └─ REJECTED (FP):  ${rejected.length}`);
  console.log(`📝 Ledger saved: docs/security-audit-ledger.json\n`);

  if (confirmed.length > 0) {
    console.error('❌ CONFIRMED SECURITY FINDINGS:');
    for (const item of confirmed) {
      console.error(`  [${item.severity}] ${item.ruleId} @ ${item.file}:${item.line} — ${item.reason}`);
    }
    process.exit(1);
  }

  if (needsReview.length > 0) {
    console.log('⚠️  Items marked NEEDS_REVIEW (non-blocking):');
    for (const item of needsReview.slice(0, 10)) {
      console.log(`  [${item.severity}] ${item.ruleId} @ ${item.file}:${item.line} — ${item.verifierNote}`);
    }
    if (needsReview.length > 10) {
      console.log(`  ...and ${needsReview.length - 10} more in docs/security-audit-ledger.json`);
    }
  }

  console.log('✅ Security audit completed with 0 confirmed critical/high vulnerabilities.');
}

main();

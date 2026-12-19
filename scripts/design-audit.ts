/**
 * Zero-Quota UI/UX & Anti-Slop Design Auditor
 * Inspired by Hallmark (sloplint) + Alaa Reklam DESIGN.md / GEMINI.md rules:
 *   1. Logical RTL/LTR classes (start-, end-, ps-, pe- instead of left-, right-, pl-, pr-)
 *   2. Explicit custom chevrons on <select> elements (since global CSS sets appearance: none)
 *   3. BiDi <bdi dir="ltr"> / formatUnitsLtr protection for Latin measurement units in Arabic copy
 *   4. Hallmark Anti-AI-Slop checks (tracked-uppercase eyebrow spam, static inline styles, native dialogs)
 *   5. Customer-facing "Serisi" / "سلسلة" leak guard (ignoring internal SKUs)
 *
 * Runs 100% locally with ZERO AI tokens and ZERO Firestore quota.
 * Run: npm run audit:design
 */

import fs from 'node:fs';
import path from 'node:path';

interface DesignFinding {
  ruleId: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  file: string;
  line: number;
  snippet: string;
  suggestion: string;
}

const ROOT = process.cwd();
const REPORT_PATH = path.join(ROOT, 'docs', 'design-audit-report.json');
const STRICT_MODE = process.argv.includes('--strict');

const TARGET_ROOTS = ['App.tsx', 'components', 'src'];
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git', '.tempmediaStorage']);

function collectTsxFiles(): string[] {
  const files: string[] = [];
  const walk = (target: string) => {
    if (!fs.existsSync(target)) return;
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      if (target.endsWith('.tsx')) files.push(target);
      return;
    }
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      walk(path.join(target, entry.name));
    }
  };
  for (const r of TARGET_ROOTS) walk(path.join(ROOT, r));
  return files;
}

function auditFile(fullPath: string): DesignFinding[] {
  const rel = path.relative(ROOT, fullPath).replace(/\\/g, '/');
  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split('\n');
  const findings: DesignFinding[] = [];

  // 1. Physical directional Tailwind classes inside className
  const physicalClassRegex = /\b(?:left|right|pl|pr|ml|mr|text-left|text-right|border-l|border-r|rounded-l|rounded-r)-(?:\d+|\[[^\]]+\]|px|auto|full|0|1\/2)\b|\b(?:text-left|text-right)\b/g;

  // 2. Hardcoded customer-facing "Serisi" / "سلسلة" outside SKU literals
  const serisiRegex = /(?:Serisi|سلسلة)/;

  // 3. Arabic text + measurement unit without <bdi> or formatUnitsLtr
  const arabicWithUnitRegex = /[\u0600-\u06FF].*\b\d+(?:x\d+){0,2}\s*(?:mm|cm|gr)\b/i;

  // 4. Hallmark Anti-Slop: excessive tracked-uppercase eyebrow pills
  let eyebrowCount = 0;

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;

    const contextWindow = lines.slice(Math.max(0, idx - 3), idx + 3).join(' ');

    if (/className\s*=/.test(line) || /\b(?:bg-|text-|flex|grid|absolute|fixed|relative)/.test(line)) {
      if (!/dir\s*=\s*['"]ltr['"]/.test(contextWindow)) {
        const match = line.match(physicalClassRegex);
        if (match) {
          findings.push({
            ruleId: 'RTL_PHYSICAL_DIRECTION',
            severity: 'MEDIUM',
            file: rel,
            line: lineNum,
            snippet: match.slice(0, 3).join(', '),
            suggestion: 'Use logical RTL/LTR classes (start-*, end-*, ps-*, pe-*, ms-*, me-*, text-start, text-end).',
          });
        }
      }
    }

    if (/<select\b/.test(line)) {
      const selectContext = lines.slice(Math.max(0, idx - 2), Math.min(lines.length, idx + 18)).join(' ');
      const hasChevron = /ChevronDown|fa-chevron-down|fa-angle-down|caret|arrow|<svg/i.test(selectContext);
      if (!hasChevron) {
        findings.push({
          ruleId: 'SELECT_MISSING_CHEVRON',
          severity: 'MEDIUM',
          file: rel,
          line: lineNum,
          snippet: trimmed.slice(0, 100),
          suggestion: 'Add an explicit end-2.5 chevron icon next to <select> (global CSS disables native select arrows).',
        });
      }
    }

    if (arabicWithUnitRegex.test(line) && !/<bdi\b|formatUnitsLtr\s*\(/.test(contextWindow)) {
      findings.push({
        ruleId: 'UNIT_BIDI_UNWRAPPED',
        severity: 'LOW',
        file: rel,
        line: lineNum,
        snippet: trimmed.slice(0, 100),
        suggestion: 'Wrap measurement units (e.g., 3 mm, 50x70 cm, 350gr) in <bdi dir="ltr"> or formatUnitsLtr().',
      });
    }

    if (serisiRegex.test(line) && !/SKU|SERIES|VINIL-TAB-SERIES/i.test(line)) {
      findings.push({
        ruleId: 'FORBIDDEN_SERISI_LABEL',
        severity: 'HIGH',
        file: rel,
        line: lineNum,
        snippet: trimmed.slice(0, 100),
        suggestion: 'Remove "Serisi" / "سلسلة" from customer-visible labels (keep internal SKU codes intact).',
      });
    }

    if (/(?:tracking-widest|tracking-\[0\.\d+em\]).*uppercase|uppercase.*(?:tracking-widest|tracking-\[0\.\d+em\])/.test(line)) {
      eyebrowCount += 1;
    }

    if (/\bwindow\.(?:alert|confirm|prompt)\s*\(/.test(line)) {
      findings.push({
        ruleId: 'NATIVE_DIALOG_USAGE',
        severity: 'MEDIUM',
        file: rel,
        line: lineNum,
        snippet: trimmed.slice(0, 100),
        suggestion: 'Replace native browser alert/confirm/prompt with centered in-app modal feedback.',
      });
    }
  });

  if (eyebrowCount >= 4) {
    findings.push({
      ruleId: 'HALLMARK_EYEBROW_SLOP',
      severity: 'LOW',
      file: rel,
      line: 1,
      snippet: `${eyebrowCount} tracked-uppercase eyebrow labels in one file`,
      suggestion: 'Hallmark Anti-Slop: Reduce repetitive uppercase tracked eyebrow labels above headings.',
    });
  }

  return findings;
}

function main() {
  const files = collectTsxFiles();
  const allFindings = files.flatMap(auditFile);

  const byRule: Record<string, number> = {};
  for (const f of allFindings) {
    byRule[f.ruleId] = (byRule[f.ruleId] || 0) + 1;
  }

  const highCount = allFindings.filter((f) => f.severity === 'HIGH').length;
  const mediumCount = allFindings.filter((f) => f.severity === 'MEDIUM').length;
  const lowCount = allFindings.filter((f) => f.severity === 'LOW').length;

  const report = {
    generatedAt: new Date().toISOString(),
    mode: 'zero-quota-local-sloplint',
    filesScanned: files.length,
    summary: {
      totalFindings: allFindings.length,
      high: highCount,
      medium: mediumCount,
      low: lowCount,
      byRule,
    },
    findings: allFindings,
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('====================================================');
  console.log('🎨 Alaa Reklam — Zero-Quota Design & Anti-Slop Audit');
  console.log('====================================================');
  console.log(`📄 TSX files scanned: ${files.length}`);
  console.log(`🔎 Findings: total=${allFindings.length} (HIGH=${highCount}, MEDIUM=${mediumCount}, LOW=${lowCount})`);
  for (const [rule, count] of Object.entries(byRule)) {
    console.log(`   ├─ ${rule}: ${count}`);
  }
  console.log(`📝 Report saved: docs/design-audit-report.json\n`);

  if (highCount > 0) {
    console.log('⚠️  HIGH priority design rules triggered:');
    for (const f of allFindings.filter((x) => x.severity === 'HIGH').slice(0, 10)) {
      console.log(`  [${f.ruleId}] ${f.file}:${f.line} — ${f.suggestion}`);
    }
  }

  if (STRICT_MODE && (highCount > 0 || mediumCount > 0)) {
    process.exit(1);
  }
}

main();

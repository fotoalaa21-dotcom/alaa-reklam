import fs from 'fs';
import path from 'path';

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const FORBIDDEN_EXTENSIONS = new Set(['.md', '.txt', '.zip', '.tar', '.gz', '.env', '.bak', '.sql']);
const ALLOWED_JSON_FILES = new Set(['manifest.json']);

function scanDirectory(dir: string, violations: string[] = []): string[] {
  if (!fs.existsSync(dir)) return violations;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(process.cwd(), fullPath);
    if (entry.isDirectory()) {
      scanDirectory(fullPath, violations);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (entry.name.startsWith('.env') || FORBIDDEN_EXTENSIONS.has(ext)) {
        violations.push(`Forbidden file in public/: ${relPath}`);
      } else if (ext === '.json' && !ALLOWED_JSON_FILES.has(entry.name)) {
        violations.push(`Unauthorized JSON file in public/: ${relPath}`);
      }
    }
  }
  return violations;
}

const violations = scanDirectory(PUBLIC_DIR);
if (violations.length > 0) {
  console.error('❌ [Public Directory Security Guard] Build aborted! Sensitive or disallowed files found in public/:');
  for (const v of violations) {
    console.error(`   - ${v}`);
  }
  process.exit(1);
} else {
  console.log('✅ [Public Directory Security Guard] public/ directory is clean (zero .md, .txt, .zip, .env, or sensitive .json files).');
}

#!/usr/bin/env bash
set -e # Exit immediately if any command fails

echo "=========================================="
echo "🚀 Running Pre-Deploy Mandatory CI Check"
echo "=========================================="

echo "📞 Step 1/5: Checking for hardcoded company phone numbers outside constants.ts..."
# Disallow hardcoding known company phone variations in components and source code
FOUND_HARDCODED_PHONES=$(grep -rn \
  --exclude="constants.ts" \
  --exclude="ci-check.sh" \
  --exclude="*.md" \
  --exclude="*.json" \
  --exclude-dir="node_modules" \
  --exclude-dir=".git" \
  --exclude-dir="dist" \
  --exclude-dir=".tempmediaStorage" \
  -E '\+90\s*(536\s*061\s*83\s*14|536\s*298\s*15\s*04|534\s*838\s*52\s*32|534\s*853\s*43\s*00|534\s*202\s*86\s*82)' components/ utils/ App.tsx || true)

if [ -n "$FOUND_HARDCODED_PHONES" ]; then
  echo "❌ CI Check Failed: Found hardcoded company phone number(s) outside constants.ts:"
  echo "$FOUND_HARDCODED_PHONES"
  exit 1
fi
echo "✅ No hardcoded company phone numbers found in application source."

echo "📦 Step 2/7: Installing Dependencies (npm install)..."
npm install

echo "🔍 Step 3/7: Linting Codebase (npm run lint)..."
npm run lint

echo "🏷️ Step 4/7: Typechecking Codebase (npm run typecheck)..."
npm run typecheck

echo "🛡️ Step 5/7: Running Unit, RBAC, Security & Observability Tests (npm run test:unit)..."
npm run test:unit

echo "🏗️ Step 6/7: Building Production Bundle (npm run build)..."
npm run build

echo "🧪 Step 7/7: Running Production Integration & SPA Smoke Suite (npm run test:smoke)..."
npm run test:smoke

echo "=========================================="
echo "✅ SUCCESS: All Pre-Deploy CI Checks & Tests Passed!"
echo "Ready for Production Deployment."
echo "=========================================="

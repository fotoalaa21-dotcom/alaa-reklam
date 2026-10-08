#!/usr/bin/env bash
set -e # Exit immediately if any command fails

echo "=========================================="
echo "🚀 Running Pre-Deploy Mandatory CI Check"
echo "=========================================="

echo "📦 Step 1/4: Installing Dependencies (npm install)..."
npm install

echo "🔍 Step 2/4: Linting Codebase (npm run lint)..."
npm run lint

echo "🏷️ Step 3/4: Typechecking Codebase (npm run typecheck)..."
npm run typecheck

echo "🏗️ Step 4/4: Building Production Bundle (npm run build)..."
npm run build

echo "=========================================="
echo "✅ SUCCESS: All Pre-Deploy CI Checks Passed!"
echo "Ready for Production Deployment."
echo "=========================================="

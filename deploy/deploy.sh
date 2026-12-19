#!/usr/bin/env bash
# Build & (re)start the app on the Lightsail instance. Run from the repo root.
#   ./deploy/deploy.sh            -> backend + frontend
#   ./deploy/deploy.sh backend    -> backend only (frontend hosted elsewhere, e.g. Amplify)
set -euo pipefail
TARGET="${1:-all}"

git pull --ff-only || true

echo "==> Backend"
cd backend
npm ci --omit=dev
npm run migrate          # idempotent: CREATE TABLE IF NOT EXISTS
npm run seed             # idempotent: slabs, warehouse, admin user
cd ..

if [ "$TARGET" = "all" ]; then
  echo "==> Frontend"
  cd frontend
  npm ci
  npm run build
  # standalone server needs static assets + public next to it
  cp -r .next/static .next/standalone/.next/static
  [ -d public ] && cp -r public .next/standalone/public || true
  cd ..
  pm2 startOrReload deploy/ecosystem.config.cjs
else
  pm2 startOrReload deploy/ecosystem.config.cjs --only bourani-api
fi
pm2 save
echo "==> Deployed. pm2 status:"
pm2 status

#!/bin/bash
# ERP auto-deploy script (runs on cPanel via cron)

REPO=/home/agruokni/repositories/erp
FRONT=/home/agruokni/erp.mwm247.com
BACK=/home/agruokni/api.erp.mwm247.com

echo "=============================="
echo "Deploy started: $(date)"

# ---------- 1. Frontend (built dist files) ----------
# Copies the committed build output from client/dist (run `npm run build` in
# client/ and commit client/dist before pushing). Nothing is built on the server.
# --delete removes old hashed bundles, but these are protected/never copied:
#   .htaccess (SPA rewrites), .well-known (SSL validation), cgi-bin,
#   dist.zip (local upload archive - must not be public).
if [ -f "$REPO/client/dist/index.html" ]; then
  rsync -a --delete \
    --exclude '.htaccess' \
    --exclude '.well-known' \
    --exclude 'cgi-bin' \
    --exclude 'dist.zip' \
    "$REPO/client/dist/" "$FRONT/"
  echo "Frontend updated"
else
  echo "Frontend skipped: $REPO/client/dist/index.html not found"
fi

# ---------- 2. Backend (protects .env, uploads, node_modules, tmp) ----------
# Change "server" if your local folder name is different
rsync -a \
  --exclude '.env' \
  --exclude 'uploads' \
  --exclude 'node_modules' \
  --exclude 'tmp' \
  --exclude '.htaccess' \
  --exclude 'stderr.log' \
  --exclude '.migrated' \
  "$REPO/server/" "$BACK/"
echo "Backend updated"

# ---------- 3. Activate Node (cron doesn't know where node is) ----------
source "$(ls -d /home/agruokni/nodevenv/api.erp.mwm247.com/*/bin/activate | tail -1)"

# ---------- 4. Install packages ----------
cd "$BACK" || exit 1
npm install --production
echo "Packages installed"

# ---------- 5. Run new migrations (each file runs only once) ----------
# New in this release: migrate-office-expense-project.js
#   Adds OfficeExpenses.projectId (nullable; Head Office is NULL) and any
#   missing voucher columns such as billNo. Safe to re-run. Also runs on boot.
# Previous: migrate-service-requisition-v2.js
#   Adds supplierId (and other missing columns) on the real lowercase
#   servicerequisitions table. Safe to re-run. Also runs on server boot.
# Previous: migrate-office-expense-heads-prod-detect.js
#   Re-scan Chart of Accounts with production-tolerant expense detection
#   (user-created groups, 5xxx/6xxx codes) and print considered/skipped ledgers.
#   Safe to re-run.
# Previous: migrate-office-expense-all-expense-heads.js
#   Backfill Office Expense heads from every Expense ledger in Chart of
#   Accounts, including groups such as Transportation & Communication Cost.
#   Safe to re-run.
# Previous: migrate-site-manager-grn.js
#   Site manager profiles, project/site assignments, and goods receipts (GRN).
#   Also adds bill payment override columns. Safe to re-run.
# Previous: migrate-bank-cash-accounts.js
#   Bank / Cash in Hand fields on bankaccounts (accountType, bank details,
#   cash custodian/location, status, chartOfAccountId).
#   Also migrate-flat-inventory-board.js. Safe to re-run; deploy records it in .migrated.
if [ ! -f .migrated ]; then
  ls migrate-*.js > .migrated 2>/dev/null   # first time: mark existing ones as done
  touch .migrated
fi

for f in migrate-*.js; do
  [ -e "$f" ] || continue
  if ! grep -qx "$f" .migrated; then
    echo "Running migration: $f"
    if node "$f"; then
      echo "$f" >> .migrated
      echo "Done: $f"
    else
      echo "FAILED: $f"
    fi
  fi
done

# Inventory board columns: Flat block/floor/plot fields, Project structure, Hold status.
if ! grep -qx "migrate-flat-inventory-board.js" .migrated; then
  echo "Running migration: migrate-flat-inventory-board.js"
  if node migrate-flat-inventory-board.js; then
    echo "migrate-flat-inventory-board.js" >> .migrated
    echo "Done: migrate-flat-inventory-board.js"
  else
    echo "FAILED: migrate-flat-inventory-board.js"
  fi
fi

# ---------- 6. Restart backend ----------
mkdir -p tmp && touch tmp/restart.txt
echo "Backend restarted"

echo "Deploy finished: $(date)"
#!/bin/bash
set -e

echo "==> Unloading and removing the old (root-owned) plist..."
sudo launchctl unload -w /Users/nirmeir/Library/LaunchAgents/pm2.root.plist 2>/dev/null || true
sudo rm -f /Users/nirmeir/Library/LaunchAgents/pm2.root.plist

echo "==> Re-installing pm2 startup correctly (as user nirmeir)..."
sudo env PATH=$PATH:/opt/homebrew/Cellar/node/25.2.1/bin /opt/homebrew/lib/node_modules/pm2/bin/pm2 startup launchd -u nirmeir --hp /Users/nirmeir

echo "==> Done. Verifying..."
ls -la /Users/nirmeir/Library/LaunchAgents/pm2.*.plist

#!/usr/bin/env bash
# Builds and tests everything in this repository, in dependency order: the demo installs the SDK
# from ../../packages/tamamo-sdk, so the SDK is built first. CI runs this, and so does the private
# repository before it pushes a new snapshot here, so a broken snapshot is never published.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

(cd packages/tamamo-sdk && npm install && npm test && npm run build)
(cd examples/tamamo-payments-demo && npm install && npm test)
# The MCP server takes @tamamo/sdk from npm, as developers get it, and bundles docs/ at build time.
(cd packages/tamamo-mcp && npm install && npm run build && npm test && npm run smoke)

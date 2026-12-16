#!/bin/sh
set -eu
npm run build
./node_modules/.bin/tsc -p tsconfig.json --watch --preserveWatchOutput &
compiler=$!
trap 'kill "$compiler" 2>/dev/null || true' EXIT INT TERM
node --watch dist/src/server.js

#!/bin/sh
set -eu

echo '[startup] Waiting for MySQL application connection'
node dist/scripts/wait-for-db.js

echo '[startup] Applying Prisma migrations'
npm run migrate

echo '[startup] Seeding catalogue and demo records'
node dist/prisma/seed.js

echo '[startup] Starting backend API'
exec node dist/src/server.js

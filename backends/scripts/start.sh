#!/bin/sh
set -eu

echo '[startup] Waiting for MySQL application connection'
node scripts/wait-for-db.mjs

echo '[startup] Applying Prisma migrations'
npm run migrate

echo '[startup] Seeding catalogue and demo records'
npm run seed

echo '[startup] Starting backend API'
exec node src/server.js

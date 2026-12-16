import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

// Retry only connection/readiness errors. Invalid credentials, missing schema
// and programming errors must fail visibly rather than being silently ignored.
const transientCodes = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN']);

export async function waitForDatabase(probe, { attempts = 30, delay = 2000, pause = sleep, log = console.log } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await probe();
      log('Database connection ready.');
      return;
    } catch (error) {
      const code = error?.errorCode || error?.code;
      if (!transientCodes.has(code) || attempt === attempts) throw error;
      log(`Database not ready (${code}); retry ${attempt}/${attempts - 1}.`);
      await pause(delay);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { prisma } = await import('../src/db.js');
  try {
    await waitForDatabase(() => prisma.$queryRaw`SELECT 1`);
  } catch (error) {
    console.error('Database connection failed:', error.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

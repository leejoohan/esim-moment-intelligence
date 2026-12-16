import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

// Retry only connection/readiness errors. Invalid credentials, missing schema
// and programming errors must fail visibly rather than being silently ignored.
const transientCodes = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN']);

interface WaitOptions {
  attempts?: number;
  delay?: number;
  pause?: (milliseconds: number) => PromiseLike<unknown>;
  log?: (message: string) => void;
}
export async function waitForDatabase(probe: () => unknown | PromiseLike<unknown>, { attempts = 30, delay = 2000, pause = sleep, log = console.log }: WaitOptions = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await probe();
      log('Database connection ready.');
      return;
    } catch (error) {
      const info = error && typeof error === 'object' ? error as {errorCode?: unknown;code?: unknown} : {};
      const code = info.errorCode || info.code;
      if (typeof code !== 'string' || !transientCodes.has(code) || attempt === attempts) throw error;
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
    console.error('Database connection failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

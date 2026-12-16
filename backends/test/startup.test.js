import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForDatabase } from '../scripts/wait-for-db.mjs';

test('startup waits for MySQL readiness before migrations', async () => {
  let calls = 0, pauses = 0;
  await waitForDatabase(async () => {
    if (++calls < 3) throw Object.assign(new Error('Database not ready'), { errorCode: 'P1001' });
  }, { attempts: 4, pause: async () => { pauses++; }, log: () => {} });
  assert.equal(calls, 3);
  assert.equal(pauses, 2);
});

test('startup stops immediately on an invalid database account', async () => {
  let calls = 0;
  await assert.rejects(waitForDatabase(async () => {
    calls++;
    throw Object.assign(new Error('Invalid credentials'), { errorCode: 'P1000' });
  }, { pause: async () => {}, log: () => {} }), /Invalid credentials/);
  assert.equal(calls, 1);
});

test('startup retry count is bounded', async () => {
  let calls = 0;
  await assert.rejects(waitForDatabase(async () => {
    calls++;
    throw Object.assign(new Error('Unavailable'), { code: 'P1002' });
  }, { attempts: 3, pause: async () => {}, log: () => {} }), /Unavailable/);
  assert.equal(calls, 3);
});

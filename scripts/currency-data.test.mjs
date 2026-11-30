import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchUsdExchangeRates } from '../src/shared/currency-data.js';

const validPayload = {
  result: 'success',
  base_code: 'USD',
  time_last_update_utc: 'Wed, 25 Nov 2026 00:00:01 +0000',
  rates: { USD: 1, EUR: 0.91, XAF: 600, INVALID: 7, GBP: 0 },
};

test('loads only valid currency rates referenced to USD', async () => {
  const result = await fetchUsdExchangeRates(async (url, options) => {
    assert.equal(url, 'https://open.er-api.com/v6/latest/USD');
    assert.equal(options.credentials, 'omit');
    return { ok: true, json: async () => validPayload };
  });

  assert.deepEqual(result, {
    rates: { USD: 1, EUR: 0.91, XAF: 600 },
    updatedAt: validPayload.time_last_update_utc,
  });
});

test('reports HTTP, network, malformed, and untrusted exchange-rate responses', async () => {
  await assert.rejects(
    fetchUsdExchangeRates(async () => ({ ok: false, status: 503 })),
    /HTTP 503/,
  );
  await assert.rejects(
    fetchUsdExchangeRates(async () => { throw new Error('offline'); }),
    /offline/,
  );
  await assert.rejects(
    fetchUsdExchangeRates(async () => ({ ok: true, json: async () => ({}) })),
    /taux USD invalides/,
  );
  await assert.rejects(
    fetchUsdExchangeRates(async () => ({
      ok: true,
      json: async () => ({ ...validPayload, rates: { USD: 1.01, EUR: 0.91 } }),
    })),
    /taux USD de référence/,
  );
});

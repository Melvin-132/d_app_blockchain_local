import assert from 'node:assert/strict';
import test from 'node:test';
import stockQuotesWorker from '../cloudflare/stock-quotes/src/index.js';

const origin = 'https://melvin-132.github.io';
const env = {
  FINNHUB_API_KEY: 'test-secret-token',
  ALLOWED_ORIGINS: `${origin},http://127.0.0.1:5175`,
};

function request(path = '/api/stocks', method = 'GET', requestOrigin = origin) {
  return new Request(`https://quotes.example.workers.dev${path}`, {
    method,
    headers: requestOrigin ? { Origin: requestOrigin } : {},
  });
}

test('serves a fixed, sanitized stock catalog with strict CORS', async () => {
  const originalFetch = globalThis.fetch;
  const symbolsRequested = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    assert.equal(url.hostname, 'finnhub.io');
    assert.equal(url.searchParams.get('token'), env.FINNHUB_API_KEY);
    const symbol = url.searchParams.get('symbol');
    symbolsRequested.push(symbol);
    return new Response(JSON.stringify({
      c: 100 + symbolsRequested.length,
      dp: 1.5,
      t: 1_700_000_000,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const response = await stockQuotesWorker.fetch(request(), env);
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
    assert.equal(payload.provider, 'Finnhub');
    assert.deepEqual(symbolsRequested.sort(), ['AAPL', 'MSFT', 'NVDA', 'QQQ', 'SPY', 'TSLA']);
    assert.equal(payload.quotes.length, 6);
    assert.deepEqual(payload.quotes[0], {
      symbol: 'NVDA',
      priceUsd: 101,
      change24h: 1.5,
      quoteTimestamp: 1_700_000_000,
    });
    assert.equal(JSON.stringify(payload).includes(env.FINNHUB_API_KEY), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects unknown origins, routes, methods, and unconfigured provider credentials', async () => {
  assert.equal((await stockQuotesWorker.fetch(request('/api/stocks', 'GET', 'https://attacker.example'), env)).status, 403);
  assert.equal((await stockQuotesWorker.fetch(request('/anything'), env)).status, 404);
  assert.equal((await stockQuotesWorker.fetch(request('/api/stocks', 'POST'), env)).status, 405);
  assert.equal((await stockQuotesWorker.fetch(request(), { ALLOWED_ORIGINS: origin })).status, 503);
});

test('handles browser preflight and does not fabricate quotes when the provider fails', async () => {
  const preflight = await stockQuotesWorker.fetch(request('/api/stocks', 'OPTIONS'), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'GET, OPTIONS');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ c: 0, dp: null }), { status: 200 });
  try {
    const response = await stockQuotesWorker.fetch(request(), env);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {
      error: 'The stock quote provider returned no valid prices.',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns valid prices and explicitly reports symbols without a quote', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const symbol = new URL(input).searchParams.get('symbol');
    return new Response(JSON.stringify(symbol === 'NVDA'
      ? { c: 120, dp: 0.8, t: 1_700_000_000 }
      : { c: 0, dp: null }), { status: 200 });
  };
  try {
    const response = await stockQuotesWorker.fetch(request(), env);
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(payload.quotes.map(({ symbol }) => symbol), ['NVDA']);
    assert.deepEqual(payload.unavailableSymbols, ['SPY', 'QQQ', 'AAPL', 'TSLA', 'MSFT']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('relays only signed Dogecoin transaction hex and keeps the BlockCypher token server-side', async () => {
  const originalFetch = globalThis.fetch;
  const tx = 'ab'.repeat(60);
  const hash = 'cd'.repeat(32);
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.blockcypher.com');
    assert.equal(url.pathname, '/v1/doge/main/txs/push');
    assert.equal(url.searchParams.get('token'), 'private-worker-token');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { tx });
    return new Response(JSON.stringify({ tx: { hash } }), { status: 201 });
  };
  try {
    const response = await stockQuotesWorker.fetch(new Request(
      `https://quotes.example.workers.dev/api/dogecoin/broadcast`,
      {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tx }),
      },
    ), { ...env, BLOCKCYPHER_API_TOKEN: 'private-worker-token' });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
    const result = await response.json();
    assert.deepEqual(result, { hash });
    assert.equal(JSON.stringify(result).includes('private-worker-token'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('requires a valid Dogecoin transaction and configured relay secret', async () => {
  const path = '/api/dogecoin/broadcast';
  const missingSecret = await stockQuotesWorker.fetch(new Request(
    `https://quotes.example.workers.dev${path}`,
    {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tx: 'ab'.repeat(60) }),
    },
  ), env);
  assert.equal(missingSecret.status, 503);

  const malformed = await stockQuotesWorker.fetch(new Request(
    `https://quotes.example.workers.dev${path}`,
    {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tx: 'not-raw-transaction' }),
    },
  ), { ...env, BLOCKCYPHER_API_TOKEN: 'private-worker-token' });
  assert.equal(malformed.status, 400);

  const denied = await stockQuotesWorker.fetch(new Request(
    `https://quotes.example.workers.dev${path}`,
    {
      method: 'POST',
      headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ tx: 'ab'.repeat(60) }),
    },
  ), { ...env, BLOCKCYPHER_API_TOKEN: 'private-worker-token' });
  assert.equal(denied.status, 403);

  const preflight = await stockQuotesWorker.fetch(request(`${path}`, 'OPTIONS'), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
});

test('serves live crypto quotes and charts from Kraken with CoinPaprika details', async () => {
  const originalFetch = globalThis.fetch;
  const upstreamRequests = [];
  const tickerPairs = {
    bitcoin: ['XXBTZUSD', 'BTC', 60000, 59000],
    ethereum: ['XETHZUSD', 'ETH', 2000, 2040],
    solana: ['SOLUSD', 'SOL', 150, 145],
    tron: ['TRXUSD', 'TRX', 0.12, 0.11],
    dogecoin: ['XDGUSD', 'DOGE', 0.1, 0.09],
    'avalanche-2': ['AVAXUSD', 'AVAX', 30, 29],
    chainlink: ['LINKUSD', 'LINK', 15, 14],
    'usd-coin': ['USDCUSD', 'USDC', 1, 1],
    tether: ['USDTZUSD', 'USDT', 0.999, 1],
    uniswap: ['UNIUSD', 'UNI', 8, 8.2],
  };
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    upstreamRequests.push(url);
    if (url.hostname === 'api.kraken.com' && url.pathname.endsWith('/Ticker')) {
      return new Response(JSON.stringify({
        error: [],
        result: Object.fromEntries(Object.values(tickerPairs).map(([pair, , price, open]) => (
          [pair, { c: [String(price)], o: String(open), v: ['100', '100'] }]
        ))),
      }), { status: 200 });
    }
    if (url.hostname === 'api.kraken.com' && url.pathname.endsWith('/OHLC')) {
      const pair = url.searchParams.get('pair');
      return new Response(JSON.stringify({
        error: [],
        result: {
          [pair]: Array.from({ length: 30 }, (_, index) => [
            1_700_000_000 + index * 3600,
            '1.001',
            '1.002',
            '0.999',
            String(index + 1),
            '1.001',
            '100',
            10,
          ]),
          last: 1_700_000_000,
        },
      }), { status: 200 });
    }
    if (url.hostname === 'api.coinpaprika.com' && url.pathname.endsWith('/tickers/usdt-tether')) {
      return new Response(JSON.stringify({
        id: 'usdt-tether',
        name: 'Tether',
        symbol: 'USDT',
        quotes: { USD: { price: 1.001, percent_change_24h: 0.02, volume_24h: 1000 } },
      }), { status: 200 });
    }
    if (url.hostname === 'api.coinpaprika.com' && url.pathname.endsWith('/coins/eth-ethereum')) {
      return new Response(JSON.stringify({
        id: 'eth-ethereum',
        name: 'Ethereum',
        symbol: 'ETH',
        description: 'Decentralized blockchain.',
        links: { website: ['https://ethereum.org'], reddit: ['https://reddit.com/r/ethereum'] },
        links_extended: [],
        contracts: [],
      }), { status: 200 });
    }
    if (url.hostname === 'api.coinpaprika.com' && url.pathname.endsWith('/tickers/eth-ethereum')) {
      return new Response(JSON.stringify({
        id: 'eth-ethereum',
        quotes: { USD: { price: 2000, percent_change_24h: -1.5, volume_24h: 300000, market_cap: 5000000 } },
      }), { status: 200 });
    }
    throw new Error(`Unexpected upstream request: ${url}`);
  };

  try {
    const marketsResponse = await stockQuotesWorker.fetch(request('/api/crypto/markets'), env);
    assert.equal(marketsResponse.status, 200);
    assert.equal(marketsResponse.headers.get('Access-Control-Allow-Origin'), origin);
    const quotes = await marketsResponse.json();
    assert.deepEqual(quotes.map(({ id }) => id), [
      'bitcoin',
      'ethereum',
      'solana',
      'tron',
      'dogecoin',
      'avalanche-2',
      'chainlink',
      'usd-coin',
      'tether',
      'uniswap',
    ]);
    assert.equal(quotes.length, 10);
    const ethereumQuote = quotes.find(({ id }) => id === 'ethereum');
    assert.equal(ethereumQuote.current_price, 2000);
    assert.equal(ethereumQuote.price_change_percentage_daily, ((2000 - 2040) / 2040) * 100);
    assert.deepEqual(ethereumQuote.sparkline_in_24h.price, [2040, 2000]);
    assert.equal(upstreamRequests[0].hostname, 'api.kraken.com');
    assert.equal(upstreamRequests[0].pathname, '/0/public/Ticker');
    assert.equal(upstreamRequests[0].searchParams.get('pair').split(',').length, 10);

    const detailsResponse = await stockQuotesWorker.fetch(request('/api/crypto/ethereum'), env);
    assert.equal(detailsResponse.status, 200);
    const details = await detailsResponse.json();
    assert.equal(details.name, 'Ethereum');
    assert.equal(details.description.en, 'Decentralized blockchain.');
    assert.equal(details.market_data.current_price.usd, 2000);

    const historyResponse = await stockQuotesWorker.fetch(
      request('/api/crypto/ethereum/market_chart?vs_currency=usd&range=1M'),
      env,
    );
    assert.equal(historyResponse.status, 200);
    const historyPrices = (await historyResponse.json()).prices;
    assert.equal(historyPrices.length, 30);
    assert.deepEqual(historyPrices.at(-1), [1_700_000_000_000 + (29 * 3600_000), 30]);

    assert.equal(upstreamRequests.filter(({ hostname }) => hostname === 'api.coinpaprika.com').length, 2);
    const ethereumHistoryRequest = upstreamRequests.find((url) => url.pathname.endsWith('/OHLC'));
    assert.equal(ethereumHistoryRequest.searchParams.get('pair'), 'XETHZUSD');
    assert.equal(ethereumHistoryRequest.searchParams.get('interval'), '1440');
    assert.ok(ethereumHistoryRequest.searchParams.has('since'));

    const tetherHistoryResponse = await stockQuotesWorker.fetch(
      request('/api/crypto/tether/market_chart?vs_currency=usd&range=1D'),
      env,
    );
    assert.equal(tetherHistoryResponse.status, 200);
    const tetherPrices = (await tetherHistoryResponse.json()).prices;
    assert.equal(tetherPrices.length, 24);
    assert.deepEqual(tetherPrices[0], [1_700_000_000_000 + (6 * 3600_000), 7]);
    assert.deepEqual(tetherPrices.at(-1), [1_700_000_000_000 + (29 * 3600_000), 30]);
    const tetherHistoryRequest = upstreamRequests.filter((url) => url.pathname.endsWith('/OHLC'))[1];
    assert.equal(tetherHistoryRequest.searchParams.get('pair'), 'USDTZUSD');
    assert.equal(tetherHistoryRequest.searchParams.get('interval'), '60');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects unsupported crypto routes and invalid chart queries without proxying them', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('Unsupported request reached CoinGecko.');
  };
  try {
    assert.equal((await stockQuotesWorker.fetch(request('/api/crypto/not-a-coin'), env)).status, 404);
    assert.equal((await stockQuotesWorker.fetch(request('/api/crypto/ethereum/market_chart?vs_currency=usd&range=2D'), env)).status, 400);
    assert.equal((await stockQuotesWorker.fetch(request('/api/crypto/markets?ids=not-a-coin'), env)).status, 400);
    assert.equal((await stockQuotesWorker.fetch(request('/api/crypto/markets', 'POST'), env)).status, 405);
    assert.equal((await stockQuotesWorker.fetch(request('/api/crypto/markets', 'OPTIONS'), env)).status, 204);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reports crypto provider failures instead of returning fabricated chart data', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('unavailable', { status: 429 });
  try {
    const response = await stockQuotesWorker.fetch(
      request('/api/crypto/ethereum/market_chart?vs_currency=usd&range=1D'),
      env,
    );
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {
      error: 'The crypto market provider is temporarily unavailable.',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

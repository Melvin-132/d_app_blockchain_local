import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateIndicativeUsdValue,
  CYD_REFERENCE_PRICE_USD,
  fetchCryptoAssetDetails,
  fetchCryptoPriceHistory,
  fetchCryptoMarketQuotes,
  fetchStockMarketQuotes,
  MARKET_CRYPTO_FALLBACK_QUOTES,
  MARKET_STOCK_CATALOG,
} from '../src/shared/market-data.js';
import { calculateConnectedPortfolioUsdValue } from '../src/shared/portfolio-value.js';

function coin(id, overrides = {}) {
  return {
    id,
    symbol: id === 'bitcoin' ? 'btc' : 'eth',
    name: id === 'bitcoin' ? 'Bitcoin' : 'Ethereum',
    image: `https://example.test/${id}.png`,
    current_price: 63200,
    price_change_percentage_24h: -2.3,
    market_cap: 1000000,
    total_volume: 250000,
    circulating_supply: 19000000,
    total_supply: 21000000,
    fully_diluted_valuation: 2100000000,
    sparkline_in_7d: { price: [1, 2, 1.5, 3] },
    ...overrides,
  };
}

test('requests crypto market quotes in USD and normalizes real market fields', async () => {
  let requestUrl;
  const quotes = await fetchCryptoMarketQuotes(async (url, options) => {
    requestUrl = new URL(url);
    assert.equal(options.headers.Accept, 'application/json');
    return {
      ok: true,
      async json() {
        return [coin('ethereum'), coin('bitcoin')];
      },
    };
  });

  assert.equal(requestUrl.searchParams.get('vs_currency'), 'usd');
  assert.equal(requestUrl.searchParams.get('sparkline'), 'true');
  assert.equal(quotes.length, 2);
  assert.equal(quotes[0].symbol, 'BTC');
  assert.equal(quotes[0].priceUsd, 63200);
  assert.equal(quotes[0].change24h, -2.3);
  assert.equal(quotes[0].circulatingSupply, 19000000);
  assert.equal(quotes[0].totalSupply, 21000000);
  assert.equal(quotes[0].fullyDilutedValuationUsd, 2100000000);
  assert.deepEqual(quotes[0].sparkline, [1, 2, 1.5, 3]);
  assert.equal(quotes.find(({ symbol }) => symbol === 'ETH').walletAsset, 'ETH');
});

test('normalizes real daily exchange movement without inventing a longer sparkline', async () => {
  const quotes = await fetchCryptoMarketQuotes(async () => ({
    ok: true,
    async json() {
      return [coin('bitcoin', {
        price_change_percentage_24h: undefined,
        price_change_percentage_daily: 2.5,
        sparkline_in_7d: undefined,
        sparkline_in_24h: { price: [100, 102.5] },
      })];
    },
  }));

  assert.equal(quotes[0].change24h, 2.5);
  assert.equal(quotes[0].changePeriod, 'UTC');
  assert.equal(quotes[0].sparklinePeriod, '24h');
  assert.deepEqual(quotes[0].sparkline, [100, 102.5]);
});

test('uses the configured Worker for crypto quotes, metadata, and historical charts', async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    const requestUrl = new URL(url);
    requests.push(requestUrl);
    assert.equal(options.credentials, 'omit');
    if (requestUrl.pathname.endsWith('/market_chart')) {
      return {
        ok: true,
        async json() {
          return { prices: [[1700000000000, 2000], [1700003600000, 2100]] };
        },
      };
    }
    if (requestUrl.pathname.endsWith('/markets')) {
      return {
        ok: true,
        async json() {
          return [coin('ethereum')];
        },
      };
    }
    return {
      ok: true,
      async json() {
        return {
          id: 'ethereum',
          name: 'Ethereum',
          symbol: 'eth',
          links: {},
          market_data: { current_price: { usd: 2000 } },
        };
      },
    };
  };
  const endpoint = 'https://quotes.example.workers.dev';

  const quotes = await fetchCryptoMarketQuotes(fetchImpl, endpoint);
  const details = await fetchCryptoAssetDetails('ethereum', fetchImpl, endpoint);
  const history = await fetchCryptoPriceHistory('ethereum', 30, fetchImpl, endpoint);
  const intradayHistory = await fetchCryptoPriceHistory('ethereum', '1H', fetchImpl, endpoint);

  assert.equal(quotes[0].symbol, 'ETH');
  assert.equal(details.currentPriceUsd, 2000);
  assert.equal(history.length, 2);
  assert.deepEqual(requests.map(({ pathname }) => pathname), [
    '/api/crypto/markets',
    '/api/crypto/ethereum',
    '/api/crypto/ethereum/market_chart',
    '/api/crypto/ethereum/market_chart',
  ]);
  assert.equal(requests[2].searchParams.get('range'), '1M');
  assert.equal(requests[2].searchParams.get('vs_currency'), 'usd');
  assert.equal(intradayHistory.length, 2);
  assert.equal(requests[3].searchParams.get('range'), '1H');
});

test('recovers live market quotes from Kraken when the configured Worker fails', async () => {
  const requests = [];
  const quotes = await fetchCryptoMarketQuotes(async (url) => {
    const requestUrl = new URL(url);
    requests.push(requestUrl);
    if (requestUrl.hostname.includes('workers.dev')) {
      return { ok: false, status: 502 };
    }
    return {
      ok: true,
      async json() {
        return {
          error: [],
          result: {
            XETHZUSD: { c: ['3200', '1'], o: '3000', v: ['10', '20'] },
          },
        };
      },
    };
  }, 'https://quotes.example.workers.dev');

  assert.equal(requests[0].pathname, '/api/crypto/markets');
  assert.equal(requests[1].pathname, '/0/public/Ticker');
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0].symbol, 'ETH');
  assert.equal(quotes[0].priceUsd, 3200);
  assert.equal(quotes[0].change24h, (3200 - 3000) / 3000 * 100);
  assert.equal(quotes[0].changePeriod, 'UTC');
  assert.deepEqual(quotes[0].sparkline, [3000, 3200]);
  assert.equal(quotes[0].volume24hUsd, 64000);
});

test('loads real Kraken candles when the configured Worker history route rejects its query', async () => {
  const requests = [];
  const history = await fetchCryptoPriceHistory('ethereum', '1D', async (url) => {
    const requestUrl = new URL(url);
    requests.push(requestUrl);
    if (requestUrl.hostname.includes('workers.dev')) {
      return { ok: false, status: 400 };
    }
    return {
      ok: true,
      async json() {
        return {
          error: [],
          result: {
            XETHZUSD: [
              [1700000000, '2000', '2020', '1990', '2010', '2005', '12', 30],
              [1700003600, '2010', '2040', '2000', '2030', '2020', '14', 35],
            ],
            last: 1700003600,
          },
        };
      },
    };
  }, 'https://quotes.example.workers.dev');

  assert.equal(requests[0].searchParams.get('range'), '1D');
  assert.equal(requests[1].pathname, '/0/public/OHLC');
  assert.equal(requests[1].searchParams.get('pair'), 'XETHZUSD');
  assert.equal(requests[1].searchParams.get('interval'), '60');
  assert.deepEqual(history, [
    { timestamp: 1700000000000, priceUsd: 2010 },
    { timestamp: 1700003600000, priceUsd: 2030 },
  ]);
});

test('loads verified asset details from CoinPaprika when the Worker is unavailable', async () => {
  const requests = [];
  const details = await fetchCryptoAssetDetails('ethereum', async (url) => {
    const requestUrl = new URL(url);
    requests.push(requestUrl);
    if (requestUrl.hostname.includes('workers.dev')) {
      return { ok: false, status: 502 };
    }
    return {
      ok: true,
      async json() {
        if (requestUrl.pathname.endsWith('/coins/eth-ethereum')) {
          return {
            id: 'eth-ethereum',
            name: 'Ethereum',
            symbol: 'ETH',
            description: 'Decentralized network.',
            links: { website: ['https://ethereum.org'], source_code: ['https://github.com/ethereum'] },
            contracts: [],
          };
        }
        return {
          id: 'eth-ethereum',
          quotes: { USD: { price: 3200, percent_change_24h: 2, volume_24h: 100, market_cap: 500 } },
          circulating_supply: 1000,
          total_supply: 2000,
        };
      },
    };
  }, 'https://quotes.example.workers.dev');

  assert.equal(requests.length, 3);
  assert.equal(details.description, 'Decentralized network.');
  assert.equal(details.websiteUrl, 'https://ethereum.org');
  assert.equal(details.githubUrl, 'https://github.com/ethereum');
  assert.equal(details.currentPriceUsd, 3200);
  assert.equal(details.priceChange24h, 2);
});

test('loads verified asset metadata and only accepts secure official links', async () => {
  let requestUrl;
  const details = await fetchCryptoAssetDetails('ethereum', async (url, options) => {
    requestUrl = new URL(url);
    assert.equal(options.credentials, 'omit');
    return {
      ok: true,
      async json() {
        return {
          id: 'ethereum',
          name: 'Ethereum',
          symbol: 'eth',
          description: { en: 'A decentralized blockchain.' },
          platforms: { ethereum: '' },
          links: {
            homepage: ['http://insecure.example', 'https://ethereum.org'],
            twitter_screen_name: '@ethereum',
            subreddit_url: 'https://reddit.com/r/ethereum',
            repos_url: { github: ['https://github.com/ethereum/go-ethereum'] },
          },
          market_data: {
            current_price: { usd: 2000 },
            price_change_percentage_24h: -1.5,
            total_volume: { usd: 1000000 },
            market_cap: { usd: 5000000 },
            fully_diluted_valuation: { usd: 6000000 },
            circulating_supply: 100,
            total_supply: 120,
          },
        };
      },
    };
  });

  assert.equal(requestUrl.pathname, '/api/v3/coins/ethereum');
  assert.equal(details.description, 'A decentralized blockchain.');
  assert.equal(details.websiteUrl, 'https://ethereum.org');
  assert.equal(details.xUrl, 'https://x.com/ethereum');
  assert.equal(details.contractAddress, '');
  assert.equal(details.currentPriceUsd, 2000);
  assert.equal(details.priceChange24h, -1.5);
  assert.equal(details.volume24hUsd, 1000000);
  assert.equal(details.holderCount, null);
});

test('rejects unsupported or invalid metadata and history responses', async () => {
  await assert.rejects(fetchCryptoAssetDetails('../unexpected', async () => {
    throw new Error('must not fetch');
  }), /pas de fiche/);
  await assert.rejects(
    fetchCryptoAssetDetails('ethereum', async () => ({ ok: false, status: 429 })),
    /HTTP 429/,
  );
  await assert.rejects(
    fetchCryptoAssetDetails('ethereum', async () => ({
      ok: true,
      async json() {
        return { id: 'bitcoin', name: 'Bitcoin', symbol: 'btc' };
      },
    })),
    /fiche d’actif invalide/,
  );
  await assert.rejects(
    fetchCryptoPriceHistory('ethereum', 15, async () => {
      throw new Error('must not fetch');
    }),
    /période d’historique/,
  );
  const history = await fetchCryptoPriceHistory('ethereum', 7, async (url) => {
    assert.equal(new URL(url).searchParams.get('days'), '7');
    return {
      ok: true,
      async json() {
        return { prices: [[1700000000000, 2000], [1700003600000, -1], ['bad', 1900]] };
      },
    };
  });
  assert.deepEqual(history, [{ timestamp: 1700000000000, priceUsd: 2000 }]);
  await assert.rejects(
    fetchCryptoPriceHistory('ethereum', 30, async () => ({
      ok: true,
      async json() {
        return { prices: [] };
      },
    })),
    /Aucun historique/,
  );
});

test('does not fabricate missing quotes and reports provider errors', async () => {
  const quotes = await fetchCryptoMarketQuotes(async () => ({
    ok: true,
    async json() {
      return [coin('bitcoin', { current_price: null }), coin('ethereum')];
    },
  }));
  assert.deepEqual(quotes.map(({ symbol }) => symbol), ['ETH']);

  await assert.rejects(
    fetchCryptoMarketQuotes(async () => ({ ok: false, status: 429 })),
    /HTTP 429/,
  );
  await assert.rejects(
    fetchCryptoPriceHistory('ethereum', 1, async () => {
      throw new TypeError('Failed to fetch');
    }, 'https://quotes.example.workers.dev'),
    /Impossible de joindre le fournisseur historique Kraken/,
  );
  await assert.rejects(
    fetchCryptoPriceHistory('ethereum', 1, async () => ({ ok: false, status: 404 }), 'https://quotes.example.workers.dev'),
    /fournisseur historique Kraken a répondu avec le statut HTTP 404/,
  );
  await assert.rejects(
    fetchCryptoMarketQuotes(async () => ({
      ok: true,
      async json() {
        return { error: 'invalid' };
      },
    }), 'https://quotes.example.workers.dev'),
    /fournisseur cours Kraken a renvoyé une réponse invalide/,
  );
});

test('calculates indicative USD values from an asset balance and unit quote', () => {
  assert.equal(calculateIndicativeUsdValue(6, 1000), 6000);
  assert.equal(calculateIndicativeUsdValue(0.5, 2000), 1000);
  assert.equal(calculateIndicativeUsdValue(2, null), null);
  assert.equal(calculateIndicativeUsdValue(-1, 25), null);
});

test('values CYD in the selected fiat calculation but excludes it from portfolio total', () => {
  assert.equal(CYD_REFERENCE_PRICE_USD, 0.5);
  const total = calculateConnectedPortfolioUsdValue(
    { BTC: '0,001', DOGE: '10', ETH: '1', AVAX: '2', USDC: '3', CYD: '100' },
    {},
    [
      { symbol: 'BTC', priceUsd: 60000 },
      { symbol: 'DOGE', priceUsd: 0.1 },
      { symbol: 'ETH', priceUsd: 2000 },
      { symbol: 'AVAX', priceUsd: 20 },
      { symbol: 'USDC', priceUsd: 1 },
    ],
  );
  assert.equal(total, 2104);
  assert.equal(calculateIndicativeUsdValue(100, CYD_REFERENCE_PRICE_USD), 50);
});

test('keeps the complete asset catalog available without inventing failed live quotes', () => {
  assert.equal(MARKET_CRYPTO_FALLBACK_QUOTES.length, 10);
  assert.equal(MARKET_CRYPTO_FALLBACK_QUOTES.every(({ priceUsd }) => priceUsd === null), true);
  assert.equal(MARKET_CRYPTO_FALLBACK_QUOTES.every(({ image }) => (
    typeof image === 'string'
    && image.startsWith('https://assets.coincap.io/assets/icons/')
  )), true);
  assert.equal(MARKET_CRYPTO_FALLBACK_QUOTES.some(({ walletAsset }) => walletAsset === 'ETH'), true);
  assert.equal(MARKET_CRYPTO_FALLBACK_QUOTES.some(({ walletAsset }) => walletAsset === 'TRX'), true);
  assert.equal(MARKET_CRYPTO_FALLBACK_QUOTES.some(({ symbol }) => (
    ['HYPE', 'XRP', 'ADA', 'DOT'].includes(symbol)
  )), false);
});

test('loads only verified stock quotes from the configured Worker', async () => {
  let requestUrl;
  const result = await fetchStockMarketQuotes('https://quotes.example.workers.dev', async (url, options) => {
    requestUrl = new URL(url);
    assert.equal(options.headers.Accept, 'application/json');
    assert.equal(options.credentials, 'omit');
    return {
      ok: true,
      async json() {
        return {
          provider: 'Finnhub',
          quotes: [
            { symbol: 'MSFT', priceUsd: 400, change24h: 1.25, quoteTimestamp: 1700000000 },
            { symbol: 'AAPL', priceUsd: 200, change24h: -0.5, quoteTimestamp: 1700000001 },
            { symbol: 'FAKE', priceUsd: 123, change24h: 10 },
            { symbol: 'NVDA', priceUsd: null, change24h: 0 },
          ],
          unavailableSymbols: ['NVDA', 'SPY', 'QQQ', 'TSLA'],
        };
      },
    };
  });

  assert.equal(requestUrl.href, 'https://quotes.example.workers.dev/api/stocks');
  assert.deepEqual(result.quotes.map(({ symbol }) => symbol), ['AAPL', 'MSFT']);
  assert.equal(result.quotes[1].name, 'Microsoft');
  assert.equal(result.quotes[1].group, 'stocks');
  assert.equal(result.quotes[1].priceUsd, 400);
  assert.equal(result.quotes[1].quoteTimestamp, 1700000000);
  assert.deepEqual(result.quotes[1].sparkline, []);
  assert.deepEqual(result.unavailableSymbols, ['NVDA', 'SPY', 'QQQ', 'TSLA']);
  assert.equal(MARKET_STOCK_CATALOG.some(({ symbol }) => symbol === 'XYZ100'), false);
});

test('reports missing stock Worker, HTTP failures, and malformed quote data', async () => {
  await assert.rejects(
    fetchStockMarketQuotes(''),
    /Configure le Worker Cloudflare/,
  );
  await assert.rejects(
    fetchStockMarketQuotes('https://quotes.example.workers.dev', async () => ({ ok: false, status: 503 })),
    /HTTP 503/,
  );
  await assert.rejects(
    fetchStockMarketQuotes('https://quotes.example.workers.dev', async () => ({
      ok: true,
      async json() {
        return { quotes: [], unavailableSymbols: [] };
      },
    })),
    /aucun cours boursier vérifiable/,
  );
});

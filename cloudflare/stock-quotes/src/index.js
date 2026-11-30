const STOCK_SYMBOLS = ['NVDA', 'SPY', 'QQQ', 'AAPL', 'TSLA', 'MSFT'];
const CRYPTO_IDS = [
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
];
const CRYPTO_DISPLAY_NAMES = {
  bitcoin: 'Bitcoin',
  ethereum: 'Ethereum',
  solana: 'Solana',
  tron: 'TRON',
  dogecoin: 'Dogecoin',
  'avalanche-2': 'Avalanche',
  chainlink: 'Chainlink',
  'usd-coin': 'USD Coin',
  tether: 'Tether',
  uniswap: 'Uniswap',
};
const CRYPTO_SYMBOLS = {
  bitcoin: 'BTC',
  ethereum: 'ETH',
  solana: 'SOL',
  tron: 'TRX',
  dogecoin: 'DOGE',
  'avalanche-2': 'AVAX',
  chainlink: 'LINK',
  'usd-coin': 'USDC',
  tether: 'USDT',
  uniswap: 'UNI',
};
const COINPAPRIKA_IDS = {
  bitcoin: 'btc-bitcoin',
  ethereum: 'eth-ethereum',
  solana: 'sol-solana',
  tron: 'trx-tron',
  dogecoin: 'doge-dogecoin',
  'avalanche-2': 'avax-avalanche',
  chainlink: 'link-chainlink',
  'usd-coin': 'usdc-usd-coin',
  tether: 'usdt-tether',
  uniswap: 'uni-uniswap',
};
const KRAKEN_PAIRS = {
  bitcoin: 'XXBTZUSD',
  ethereum: 'XETHZUSD',
  solana: 'SOLUSD',
  tron: 'TRXUSD',
  dogecoin: 'XDGUSD',
  'avalanche-2': 'AVAXUSD',
  chainlink: 'LINKUSD',
  'usd-coin': 'USDCUSD',
  tether: 'USDTZUSD',
  uniswap: 'UNIUSD',
};
const KRAKEN_ID_BY_PAIR = Object.fromEntries(
  Object.entries(KRAKEN_PAIRS).map(([id, pair]) => [pair, id]),
);
const KRAKEN_API_URL = 'https://api.kraken.com/0/public';
const COINPAPRIKA_API_URL = 'https://api.coinpaprika.com/v1';
const FINNHUB_QUOTE_URL = 'https://finnhub.io/api/v1/quote';
const DOGECOIN_BROADCAST_PATH = '/api/dogecoin/broadcast';
const CACHE_KEY = new Request('https://clayde-stock-quotes-cache.internal/api/stocks');

function jsonResponse(payload, status = 200, maxAge = 60) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Cache-Control': status < 400 ? `public, max-age=${maxAge}` : 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function noStoreJsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function addCorsHeaders(response, origin, methods = 'GET, OPTIONS') {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', methods);
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('Vary', 'Origin');
  return new Response(response.body, { status: response.status, headers });
}

function getCryptoRoute(url) {
  if (url.pathname === '/api/crypto/markets') {
    if (url.searchParams.size > 0) return { error: 'Unexpected crypto market query parameters.' };
    const upstreamUrl = new URL(`${KRAKEN_API_URL}/Ticker`);
    upstreamUrl.searchParams.set('pair', Object.values(KRAKEN_PAIRS).join(','));
    return { type: 'markets', cacheKey: '/api/crypto/markets', upstreamUrl, cacheTtl: 60 };
  }

  const match = url.pathname.match(/^\/api\/crypto\/([a-z0-9-]+)(\/market_chart)?$/);
  if (!match || !CRYPTO_IDS.includes(match[1])) return null;

  const [, coinId, chartPath] = match;
  if (chartPath) {
    const range = url.searchParams.get('range');
    const currency = url.searchParams.get('vs_currency');
    const allowedParams = url.searchParams.size === 2
      && url.searchParams.getAll('range').length === 1
      && url.searchParams.getAll('vs_currency').length === 1;
    if (!allowedParams || !['1H', '4H', '1D', '1W', '1M', '1Y'].includes(range) || currency !== 'usd') {
      return { error: 'Unsupported crypto history query.' };
    }
    if (!KRAKEN_PAIRS[coinId]) {
      return { error: 'Historical prices are unavailable for this crypto asset.' };
    }
    const intervals = {
      '1H': [1, 60, 60 * 60],
      '4H': [5, 48, 4 * 60 * 60],
      '1D': [60, 24, 24 * 60 * 60],
      '1W': [240, 42, 7 * 24 * 60 * 60],
      '1M': [1440, 30, 30 * 24 * 60 * 60],
      '1Y': [1440, 365, 365 * 24 * 60 * 60],
    };
    const [interval, limit, rangeSeconds] = intervals[range];
    const upstreamUrl = new URL(`${KRAKEN_API_URL}/OHLC`);
    upstreamUrl.searchParams.set('pair', KRAKEN_PAIRS[coinId]);
    upstreamUrl.searchParams.set('interval', String(interval));
    upstreamUrl.searchParams.set(
      'since',
      String(Math.floor((Date.now() - rangeSeconds * 1000) / 60_000) * 60),
    );
    return {
      type: 'history',
      provider: 'kraken',
      limit,
      cacheKey: `/api/crypto/${coinId}/market_chart?range=${range}`,
      upstreamUrl,
      cacheTtl: 120,
    };
  }

  if (url.searchParams.size > 0) return { error: 'Unexpected crypto details query parameters.' };
  return {
    type: 'details',
    coinId,
    cacheKey: `/api/crypto/${coinId}`,
    cacheTtl: 300,
  };
}

async function broadcastDogecoinTransaction(request, env) {
  if (request.method !== 'POST') {
    return noStoreJsonResponse({ error: 'Method not allowed.' }, 405);
  }
  if (!env.BLOCKCYPHER_API_TOKEN) {
    return noStoreJsonResponse({ error: 'The Dogecoin transaction relay is not configured.' }, 503);
  }
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > 102_000) {
    return noStoreJsonResponse({ error: 'Dogecoin transaction payload is too large.' }, 413);
  }

  const requestText = await request.text();
  if (requestText.length > 102_000) {
    return noStoreJsonResponse({ error: 'Dogecoin transaction payload is too large.' }, 413);
  }
  let payload;
  try {
    payload = JSON.parse(requestText);
  } catch {
    return noStoreJsonResponse({ error: 'Invalid Dogecoin transaction payload.' }, 400);
  }
  if (typeof payload?.tx !== 'string'
    || !/^(?:[a-f0-9]{2}){50,50000}$/i.test(payload.tx)) {
    return noStoreJsonResponse({ error: 'Invalid Dogecoin transaction hex.' }, 400);
  }

  const upstreamUrl = new URL('https://api.blockcypher.com/v1/doge/main/txs/push');
  upstreamUrl.searchParams.set('token', env.BLOCKCYPHER_API_TOKEN);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstreamUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ tx: payload.tx }),
      signal: controller.signal,
    });
  } catch {
    console.error('Dogecoin transaction relay request failed.');
    return noStoreJsonResponse({ error: 'The Dogecoin transaction relay is temporarily unavailable.' }, 502);
  } finally {
    clearTimeout(timeout);
  }
  let result;
  try {
    result = await upstreamResponse.json();
  } catch {
    return noStoreJsonResponse({ error: 'The Dogecoin transaction relay returned an invalid response.' }, 502);
  }
  if (!upstreamResponse.ok || !/^[a-f0-9]{64}$/i.test(result?.tx?.hash || '')) {
    return noStoreJsonResponse({ error: 'BlockCypher rejected or did not confirm the Dogecoin transaction.' }, 502);
  }
  return noStoreJsonResponse({ hash: result.tx.hash.toLowerCase() });
}

async function fetchCryptoData(route) {
  const cacheKey = new Request(`https://clayde-crypto-cache.internal${route.cacheKey}`);
  const edgeCache = globalThis.caches?.default;
  if (edgeCache) {
    const cachedResponse = await edgeCache.match(cacheKey);
    if (cachedResponse) return cachedResponse;
  }

  try {
    let payload;
    if (route.type === 'markets') {
      payload = await fetchCryptoMarkets(route);
    } else if (route.type === 'history') {
      const providerResponse = await fetchProviderJson(route.upstreamUrl, route.cacheTtl);
      const candles = Object.values(providerResponse?.result || {}).find(Array.isArray);
      if (!Array.isArray(candles)) throw new Error('The crypto chart provider returned invalid data.');
      const selectedCandles = candles.slice(-route.limit);
      payload = {
        prices: selectedCandles.flatMap((candle) => (
          Array.isArray(candle)
          && Number.isFinite(Number(candle[0]) * 1000)
          && Number.isFinite(Number(candle[4]))
          && Number(candle[4]) > 0
            ? [[Number(candle[0]) * 1000, Number(candle[4])]]
            : []
        )),
      };
      if (payload.prices.length === 0) throw new Error('The crypto chart provider returned no valid prices.');
    } else {
      payload = await fetchCryptoDetails(route.coinId, route.cacheTtl);
    }
    const result = jsonResponse(payload, 200, route.cacheTtl);
    if (edgeCache) await edgeCache.put(cacheKey, result.clone());
    return result;
  } catch (error) {
    console.error('Crypto market data request failed.', error);
    return jsonResponse({ error: 'The crypto market provider is temporarily unavailable.' }, 502);
  }
}

async function fetchCryptoMarkets(route) {
  let tickerResponse;
  try {
    tickerResponse = await fetchProviderJson(route.upstreamUrl, route.cacheTtl);
  } catch {
    tickerResponse = null;
  }

  const quotes = tickerResponse?.error?.length || !tickerResponse?.result
    ? []
    : CRYPTO_IDS.flatMap((coinId) => {
      const ticker = tickerResponse.result[KRAKEN_PAIRS[coinId]];
      const price = Number(ticker?.c?.[0]);
      const dailyOpen = Number(ticker?.o);
      if (!Number.isFinite(price) || price <= 0) return [];
      const dailyChange = Number.isFinite(dailyOpen) && dailyOpen > 0
        ? ((price - dailyOpen) / dailyOpen) * 100
        : null;
      return [{
        id: coinId,
        symbol: CRYPTO_SYMBOLS[coinId],
        name: CRYPTO_DISPLAY_NAMES[coinId],
        current_price: price,
        price_change_percentage_daily: dailyChange,
        sparkline_in_24h: { price: dailyOpen > 0 ? [dailyOpen, price] : [price] },
        total_volume: Number.isFinite(Number(ticker?.v?.[1]))
          ? Number(ticker.v[1]) * price
          : null,
      }];
    });

  const quotedIds = new Set(quotes.map(({ id }) => id));
  const missingIds = CRYPTO_IDS.filter((coinId) => !quotedIds.has(coinId));
  const fallbackResults = await Promise.allSettled(missingIds.map((coinId) => (
    fetchCoinPaprikaTicker(coinId, route.cacheTtl)
  )));
  const fallbackQuotes = fallbackResults.flatMap((result) => (
    result.status === 'fulfilled' && result.value ? [result.value] : []
  ));
  const allQuotes = [...quotes, ...fallbackQuotes];
  if (allQuotes.length === 0) throw new Error('Crypto quote providers are unavailable.');
  return allQuotes;
}

async function fetchCryptoDetails(coinId, cacheTtl) {
  const paprikaId = COINPAPRIKA_IDS[coinId];
  const [coin, ticker] = await Promise.all([
    fetchProviderJson(new URL(`${COINPAPRIKA_API_URL}/coins/${paprikaId}`), cacheTtl),
    fetchProviderJson(new URL(`${COINPAPRIKA_API_URL}/tickers/${paprikaId}`), cacheTtl),
  ]);
  if (coin?.id !== paprikaId || !ticker?.quotes?.USD) {
    throw new Error('CoinPaprika returned invalid crypto details.');
  }

  const quote = ticker.quotes.USD;
  const extendedLinks = Array.isArray(coin.links_extended) ? coin.links_extended : [];
  const twitterUrl = extendedLinks.find((link) => link?.type === 'twitter')?.url;
  let twitterScreenName = '';
  if (typeof twitterUrl === 'string') {
    try {
      twitterScreenName = new URL(twitterUrl).pathname.split('/').filter(Boolean)[0] || '';
    } catch {
      twitterScreenName = '';
    }
  }
  const contractAddress = Array.isArray(coin.contracts)
    ? coin.contracts.find((contract) => /ethereum/i.test(contract?.platform || ''))?.contract || ''
    : '';
  const links = coin.links || {};
  const whitepaperUrl = extendedLinks.find((link) => link?.type === 'whitepaper')?.url || '';

  return {
    id: coinId,
    name: coin.name,
    symbol: coin.symbol,
    description: { en: coin.description || '' },
    platforms: { ethereum: contractAddress },
    links: {
      homepage: Array.isArray(links.website) ? links.website : [],
      twitter_screen_name: twitterScreenName,
      subreddit_url: Array.isArray(links.reddit) ? links.reddit[0] || '' : '',
      repos_url: { github: Array.isArray(links.source_code) ? links.source_code : [] },
      whitepaper: whitepaperUrl,
    },
    market_data: {
      current_price: { usd: quote.price },
      price_change_percentage_24h: quote.percent_change_24h,
      total_volume: { usd: quote.volume_24h },
      market_cap: { usd: quote.market_cap },
      fully_diluted_valuation: { usd: null },
      circulating_supply: Number.isFinite(ticker.circulating_supply) ? ticker.circulating_supply : null,
      total_supply: Number.isFinite(ticker.total_supply) ? ticker.total_supply : null,
    },
  };
}

async function fetchCoinPaprikaTicker(coinId, cacheTtl) {
  const paprikaId = COINPAPRIKA_IDS[coinId];
  const ticker = await fetchProviderJson(new URL(`${COINPAPRIKA_API_URL}/tickers/${paprikaId}`), cacheTtl);
  const quote = ticker?.quotes?.USD;
  if (ticker?.id !== paprikaId || !quote || !Number.isFinite(quote.price) || quote.price <= 0) return null;
  return {
    id: coinId,
    symbol: ticker.symbol,
    name: ticker.name,
    current_price: quote.price,
    price_change_percentage_24h: Number.isFinite(quote.percent_change_24h)
      ? quote.percent_change_24h
      : null,
    total_volume: Number.isFinite(quote.volume_24h) ? quote.volume_24h : null,
  };
}

async function fetchProviderJson(url, cacheTtl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cf: { cacheTtl, cacheEverything: true },
    });
    if (!response.ok) throw new Error(`Crypto provider returned HTTP ${response.status}.`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchQuote(symbol, apiKey) {
  const url = new URL(FINNHUB_QUOTE_URL);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('token', apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cf: { cacheTtl: 60, cacheEverything: true },
    });
    if (!response.ok) return null;

    const quote = await response.json();
    if (!Number.isFinite(quote.c) || quote.c <= 0) return null;
    return {
      symbol,
      priceUsd: quote.c,
      change24h: Number.isFinite(quote.dp) ? quote.dp : null,
      quoteTimestamp: Number.isSafeInteger(quote.t) && quote.t > 0 ? quote.t : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowedOrigins = new Set(
      (env.ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean),
    );
    if (!origin || !allowedOrigins.has(origin)) {
      return jsonResponse({ error: 'Origin not allowed.' }, 403);
    }

    const url = new URL(request.url);
    const cryptoRoute = getCryptoRoute(url);
    const isDogecoinBroadcast = url.pathname === DOGECOIN_BROADCAST_PATH;
    if (request.method === 'OPTIONS'
      && (url.pathname === '/api/stocks' || cryptoRoute || isDogecoinBroadcast)) {
      return addCorsHeaders(
        new Response(null, { status: 204 }),
        origin,
        isDogecoinBroadcast ? 'POST, OPTIONS' : 'GET, OPTIONS',
      );
    }
    if (isDogecoinBroadcast) {
      return addCorsHeaders(
        await broadcastDogecoinTransaction(request, env),
        origin,
        'POST, OPTIONS',
      );
    }
    if (request.method !== 'GET') {
      return addCorsHeaders(jsonResponse({ error: 'Method not allowed.' }, 405), origin);
    }
    if (cryptoRoute?.error) {
      return addCorsHeaders(jsonResponse({ error: cryptoRoute.error }, 400), origin);
    }
    if (cryptoRoute) {
      return addCorsHeaders(await fetchCryptoData(cryptoRoute), origin);
    }
    if (url.pathname !== '/api/stocks') {
      return addCorsHeaders(jsonResponse({ error: 'Not found.' }, 404), origin);
    }
    if (!env.FINNHUB_API_KEY) {
      return addCorsHeaders(jsonResponse({ error: 'The stock quote provider is not configured.' }, 503), origin);
    }

    const edgeCache = globalThis.caches?.default;
    if (edgeCache) {
      const cachedResponse = await edgeCache.match(CACHE_KEY);
      if (cachedResponse) return addCorsHeaders(cachedResponse, origin);
    }

    const results = await Promise.all(STOCK_SYMBOLS.map((symbol) => fetchQuote(symbol, env.FINNHUB_API_KEY)));
    const quotes = results.filter(Boolean);
    if (quotes.length === 0) {
      return addCorsHeaders(jsonResponse({ error: 'The stock quote provider returned no valid prices.' }, 502), origin);
    }

    const unavailableSymbols = STOCK_SYMBOLS.filter((symbol) => !quotes.some((quote) => quote.symbol === symbol));
    const response = jsonResponse({
      provider: 'Finnhub',
      quotes,
      unavailableSymbols,
    });

    if (edgeCache && unavailableSymbols.length === 0) {
      await edgeCache.put(CACHE_KEY, response.clone());
    }
    return addCorsHeaders(response, origin);
  },
};

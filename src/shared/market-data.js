const COINGECKO_MARKETS_URL = 'https://api.coingecko.com/api/v3/coins/markets';
const COINGECKO_BASE_URL = 'https://api.coingecko.com/api/v3/coins';
const KRAKEN_API_URL = 'https://api.kraken.com/0/public';
const COINPAPRIKA_API_URL = 'https://api.coinpaprika.com/v1';
const CRYPTO_API_UNAVAILABLE_MESSAGE = 'Le service de données crypto est momentanément inaccessible. Vérifiez le Worker Cloudflare et réessayez.';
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
const KRAKEN_HISTORY = {
  '1H': { interval: 1, limit: 60 },
  '4H': { interval: 5, limit: 48 },
  '1D': { interval: 60, limit: 24 },
  '1W': { interval: 240, limit: 42 },
  '1M': { interval: 1440, limit: 30 },
  '1Y': { interval: 1440, limit: 365 },
};

export const CYD_REFERENCE_PRICE_USD = 0.5;

export const MARKET_CRYPTO_CATALOG = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', group: 'popular', walletAsset: 'BTC', image: 'https://assets.coincap.io/assets/icons/btc@2x.png' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', group: 'popular', walletAsset: 'ETH', image: 'https://assets.coincap.io/assets/icons/eth@2x.png' },
  { id: 'solana', symbol: 'SOL', name: 'Solana', group: 'crypto', walletAsset: 'SOL', image: 'https://assets.coincap.io/assets/icons/sol@2x.png' },
  { id: 'tron', symbol: 'TRX', name: 'TRON', group: 'crypto', walletAsset: 'TRX', image: 'https://assets.coincap.io/assets/icons/trx@2x.png' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', group: 'crypto', walletAsset: 'DOGE', image: 'https://assets.coincap.io/assets/icons/doge@2x.png' },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', group: 'crypto', walletAsset: 'AVAX', image: 'https://assets.coincap.io/assets/icons/avax@2x.png' },
  { id: 'chainlink', symbol: 'LINK', name: 'Chainlink', group: 'tokens', walletAsset: 'LINK', image: 'https://assets.coincap.io/assets/icons/link@2x.png' },
  { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin', group: 'tokens', walletAsset: 'USDC', image: 'https://assets.coincap.io/assets/icons/usdc@2x.png' },
  { id: 'tether', symbol: 'USDT', name: 'Tether', group: 'tokens', walletAsset: 'USDT', image: 'https://assets.coincap.io/assets/icons/usdt@2x.png' },
  { id: 'uniswap', symbol: 'UNI', name: 'Uniswap', group: 'tokens', walletAsset: 'UNI', image: 'https://assets.coincap.io/assets/icons/uni@2x.png' },
];

export const MARKET_CRYPTO_FALLBACK_QUOTES = MARKET_CRYPTO_CATALOG.map((asset) => ({
  ...asset,
  priceUsd: null,
  change24h: null,
  sparkline: [],
}));

export const MARKET_STOCK_CATALOG = [
  { symbol: 'NVDA', name: 'NVIDIA' },
  { symbol: 'SPY', name: 'S&P 500 ETF' },
  { symbol: 'QQQ', name: 'Nasdaq 100 ETF' },
  { symbol: 'AAPL', name: 'Apple' },
  { symbol: 'TSLA', name: 'Tesla' },
  { symbol: 'MSFT', name: 'Microsoft' },
];

export async function fetchStockMarketQuotes(endpoint, fetchImpl = fetch) {
  if (!endpoint) {
    throw new Error('Configure le Worker Cloudflare dans VITE_STOCK_QUOTES_URL pour afficher les cours des actions.');
  }

  let url;
  try {
    url = new URL('/api/stocks', endpoint);
  } catch {
    throw new Error('L’URL du Worker de cours boursiers est invalide.');
  }
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('Le Worker de cours boursiers doit utiliser une connexion HTTPS.');
  }

  const response = await fetchImpl(url.toString(), {
    headers: { Accept: 'application/json' },
    credentials: 'omit',
  });
  if (!response.ok) {
    throw new Error(`Le Worker de cours boursiers a répondu avec le statut HTTP ${response.status}.`);
  }

  const payload = await response.json();
  if (!payload || !Array.isArray(payload.quotes) || !Array.isArray(payload.unavailableSymbols)) {
    throw new Error('Le Worker a renvoyé des données de cours boursiers invalides.');
  }

  const quotesBySymbol = new Map(payload.quotes
    .filter((quote) => quote && typeof quote.symbol === 'string')
    .map((quote) => [quote.symbol.toUpperCase(), quote]));
  const quotes = MARKET_STOCK_CATALOG.flatMap((asset) => {
    const quote = quotesBySymbol.get(asset.symbol);
    if (!quote || !Number.isFinite(quote.priceUsd) || quote.priceUsd <= 0) return [];
    return [{
      ...asset,
      id: asset.symbol,
      group: 'stocks',
      priceUsd: quote.priceUsd,
      change24h: Number.isFinite(quote.change24h) ? quote.change24h : null,
      quoteTimestamp: Number.isSafeInteger(quote.quoteTimestamp) ? quote.quoteTimestamp : null,
      sparkline: [],
    }];
  });
  if (quotes.length === 0) {
    throw new Error('Le Worker n’a renvoyé aucun cours boursier vérifiable.');
  }

  return {
    quotes,
    unavailableSymbols: payload.unavailableSymbols.filter(
      (symbol) => typeof symbol === 'string' && MARKET_STOCK_CATALOG.some((asset) => asset.symbol === symbol),
    ),
  };
}

export function calculateIndicativeUsdValue(balance, unitPriceUsd) {
  if (!Number.isFinite(balance) || balance < 0
    || !Number.isFinite(unitPriceUsd) || unitPriceUsd < 0) return null;
  const value = balance * unitPriceUsd;
  return Number.isFinite(value) ? value : null;
}

export async function fetchCryptoMarketQuotes(fetchImpl = fetch, endpoint = '') {
  const url = endpoint
    ? cryptoWorkerUrl(endpoint, '/api/crypto/markets')
    : new URL(COINGECKO_MARKETS_URL);
  if (!endpoint) {
    url.searchParams.set('vs_currency', 'usd');
    url.searchParams.set('ids', MARKET_CRYPTO_CATALOG.map(({ id }) => id).join(','));
    url.searchParams.set('order', 'market_cap_desc');
    url.searchParams.set('per_page', String(MARKET_CRYPTO_CATALOG.length));
    url.searchParams.set('page', '1');
    url.searchParams.set('sparkline', 'true');
    url.searchParams.set('price_change_percentage', '24h');
  }

  let payload;
  try {
    payload = await fetchCryptoPayload(url, fetchImpl, 'cours');
    if (!Array.isArray(payload) || payload.length === 0) {
      throw new Error('Le fournisseur de cours a renvoyé des données de marché invalides.');
    }
  } catch (workerError) {
    if (!endpoint) throw workerError;
    payload = await fetchKrakenMarketQuotes(fetchImpl);
  }
  if (!Array.isArray(payload)) {
    throw new Error('Le fournisseur de cours a renvoyé des données de marché invalides.');
  }

  const quotes = new Map(payload.map((coin) => [coin.id, coin]));
  return MARKET_CRYPTO_CATALOG.flatMap((asset) => {
    const coin = quotes.get(asset.id);
    if (!coin || !Number.isFinite(coin.current_price) || coin.current_price < 0
      || typeof coin.symbol !== 'string'
      || typeof coin.name !== 'string'
      || (coin.image !== undefined && typeof coin.image !== 'string')) return [];

    return [{
      ...asset,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      image: coin.image || asset.image,
      priceUsd: coin.current_price,
      change24h: Number.isFinite(coin.price_change_percentage_24h)
        ? coin.price_change_percentage_24h
        : Number.isFinite(coin.price_change_percentage_daily)
          ? coin.price_change_percentage_daily
          : null,
      changePeriod: Number.isFinite(coin.price_change_percentage_daily)
        && !Number.isFinite(coin.price_change_percentage_24h)
        ? 'UTC'
        : '24h',
      sparklinePeriod: Array.isArray(coin.sparkline_in_24h?.price) ? '24h' : '7d',
      marketCapUsd: Number.isFinite(coin.market_cap) ? coin.market_cap : null,
      volume24hUsd: Number.isFinite(coin.total_volume) ? coin.total_volume : null,
      circulatingSupply: Number.isFinite(coin.circulating_supply) ? coin.circulating_supply : null,
      totalSupply: Number.isFinite(coin.total_supply) ? coin.total_supply : null,
      fullyDilutedValuationUsd: Number.isFinite(coin.fully_diluted_valuation)
        ? coin.fully_diluted_valuation
        : null,
      sparkline: Array.isArray(coin.sparkline_in_24h?.price)
        ? coin.sparkline_in_24h.price.filter(Number.isFinite)
        : Array.isArray(coin.sparkline_in_7d?.price)
          ? coin.sparkline_in_7d.price.filter(Number.isFinite)
        : [],
    }];
  });
}

export async function fetchCryptoAssetDetails(coinId, fetchImpl = fetch, endpoint = '') {
  if (!MARKET_CRYPTO_CATALOG.some(({ id }) => id === coinId)) {
    throw new Error('Cet actif ne possède pas de fiche de marché configurée.');
  }

  const url = endpoint
    ? cryptoWorkerUrl(endpoint, `/api/crypto/${encodeURIComponent(coinId)}`)
    : new URL(`${COINGECKO_BASE_URL}/${encodeURIComponent(coinId)}`);
  if (!endpoint) {
    url.searchParams.set('localization', 'false');
    url.searchParams.set('tickers', 'false');
    url.searchParams.set('market_data', 'true');
    url.searchParams.set('community_data', 'true');
    url.searchParams.set('developer_data', 'false');
    url.searchParams.set('sparkline', 'false');
  }

  let payload;
  try {
    payload = await fetchCryptoPayload(url, fetchImpl, 'détails');
  } catch (workerError) {
    if (!endpoint) throw workerError;
    return fetchCoinPaprikaAssetDetails(coinId, fetchImpl);
  }
  if (!payload || payload.id !== coinId
    || typeof payload.name !== 'string'
    || typeof payload.symbol !== 'string') {
    throw new Error('Le fournisseur a renvoyé une fiche d’actif invalide.');
  }

  const links = payload.links || {};
  const repositoryLinks = links.repos_url?.github;
  return {
    id: payload.id,
    name: payload.name,
    symbol: payload.symbol.toUpperCase(),
    description: typeof payload.description?.en === 'string' ? payload.description.en.trim() : '',
    contractAddress: typeof payload.platforms?.ethereum === 'string' ? payload.platforms.ethereum : '',
    websiteUrl: firstHttpsUrl(links.homepage),
    xUrl: typeof links.twitter_screen_name === 'string' && links.twitter_screen_name
      ? `https://x.com/${encodeURIComponent(links.twitter_screen_name.replace(/^@/, ''))}`
      : '',
    redditUrl: isHttpsUrl(links.subreddit_url) ? links.subreddit_url : '',
    githubUrl: firstHttpsUrl(repositoryLinks),
    whitepaperUrl: isHttpsUrl(links.whitepaper) ? links.whitepaper : '',
    currentPriceUsd: readUsdValue(payload.market_data?.current_price),
    priceChange24h: Number.isFinite(payload.market_data?.price_change_percentage_24h)
      ? payload.market_data.price_change_percentage_24h
      : null,
    changePeriod: '24h',
    volume24hUsd: readUsdValue(payload.market_data?.total_volume),
    marketCapUsd: readUsdValue(payload.market_data?.market_cap),
    fullyDilutedValuationUsd: readUsdValue(payload.market_data?.fully_diluted_valuation),
    circulatingSupply: Number.isFinite(payload.market_data?.circulating_supply)
      ? payload.market_data.circulating_supply
      : null,
    totalSupply: Number.isFinite(payload.market_data?.total_supply)
      ? payload.market_data.total_supply
      : null,
    holderCount: null,
    liquidityUsd: null,
  };
}

export async function fetchCryptoPriceHistory(coinId, range, fetchImpl = fetch, endpoint = '') {
  const legacyRanges = { 1: '1D', 7: '1W', 30: '1M', 365: '1Y' };
  const selectedRange = typeof range === 'number' ? legacyRanges[range] : range;
  const rangeDays = { '1H': 1, '4H': 1, '1D': 1, '1W': 7, '1M': 30, '1Y': 365 };
  if (!MARKET_CRYPTO_CATALOG.some(({ id }) => id === coinId)
    || !Object.hasOwn(rangeDays, selectedRange)) {
    throw new Error('La période d’historique demandée n’est pas prise en charge.');
  }

  const url = endpoint
    ? cryptoWorkerUrl(endpoint, `/api/crypto/${encodeURIComponent(coinId)}/market_chart`)
    : new URL(`${COINGECKO_BASE_URL}/${encodeURIComponent(coinId)}/market_chart`);
  url.searchParams.set('vs_currency', 'usd');
  if (endpoint) {
    url.searchParams.set('range', selectedRange);
  } else {
    url.searchParams.set('days', String(rangeDays[selectedRange]));
  }
  let payload;
  try {
    payload = await fetchCryptoPayload(url, fetchImpl, 'historique');
    if (!payload || !Array.isArray(payload.prices)) {
      throw new Error('Le fournisseur a renvoyé un historique de prix invalide.');
    }
    if (payload.prices.length === 0) throw new Error('Aucun historique de prix vérifiable n’a été renvoyé.');
  } catch (workerError) {
    if (!endpoint) throw workerError;
    payload = await fetchKrakenPriceHistory(coinId, selectedRange, fetchImpl);
  }
  if (!payload || !Array.isArray(payload.prices)) {
    throw new Error('Le fournisseur a renvoyé un historique de prix invalide.');
  }
  const prices = payload.prices.flatMap((point) => (
    Array.isArray(point)
    && Number.isFinite(point[0])
    && Number.isFinite(point[1])
    && point[1] > 0
      ? [{ timestamp: point[0], priceUsd: point[1] }]
      : []
  ));
  if (prices.length === 0) throw new Error('Aucun historique de prix vérifiable n’a été renvoyé.');
  return prices;
}

async function fetchKrakenMarketQuotes(fetchImpl) {
  const url = new URL(`${KRAKEN_API_URL}/Ticker`);
  url.searchParams.set('pair', Object.values(KRAKEN_PAIRS).join(','));
  const payload = await fetchPublicMarketJson(url, fetchImpl, 'cours Kraken');
  return MARKET_CRYPTO_CATALOG.flatMap((asset) => {
    const ticker = payload.result[KRAKEN_PAIRS[asset.id]];
    const price = Number(ticker?.c?.[0]);
    if (!Number.isFinite(price) || price <= 0) return [];
    const open = Number(ticker?.o);
    const change = Number.isFinite(open) && open > 0
      ? ((price - open) / open) * 100
      : null;
    const baseVolume = Number(ticker?.v?.[1]);
    return [{
      id: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      current_price: price,
      price_change_percentage_daily: change,
      sparkline_in_24h: { price: Number.isFinite(open) && open > 0 ? [open, price] : [price] },
      total_volume: Number.isFinite(baseVolume) && baseVolume >= 0 ? baseVolume * price : null,
    }];
  });
}

async function fetchKrakenPriceHistory(coinId, range, fetchImpl) {
  const pair = KRAKEN_PAIRS[coinId];
  const options = KRAKEN_HISTORY[range];
  if (!pair || !options) {
    throw new Error('Aucun historique Kraken n’est configuré pour cet actif ou cette période.');
  }
  const url = new URL(`${KRAKEN_API_URL}/OHLC`);
  url.searchParams.set('pair', pair);
  url.searchParams.set('interval', String(options.interval));
  const payload = await fetchPublicMarketJson(url, fetchImpl, 'historique Kraken');
  const candles = Object.values(payload.result).find(Array.isArray);
  if (!candles) throw new Error('Kraken n’a renvoyé aucune bougie pour cette paire.');
  const prices = candles.slice(-options.limit).flatMap((candle) => {
    const timestamp = Number(candle?.[0]) * 1000;
    const price = Number(candle?.[4]);
    return Number.isFinite(timestamp) && Number.isFinite(price) && price > 0
      ? [[timestamp, price]]
      : [];
  });
  if (prices.length === 0) throw new Error('Kraken n’a renvoyé aucun cours historique valide.');
  return { prices };
}

async function fetchCoinPaprikaAssetDetails(coinId, fetchImpl) {
  const paprikaId = COINPAPRIKA_IDS[coinId];
  if (!paprikaId) throw new Error('Aucune fiche CoinPaprika n’est configurée pour cet actif.');
  const [coin, ticker] = await Promise.all([
    fetchPublicJson(new URL(`${COINPAPRIKA_API_URL}/coins/${paprikaId}`), fetchImpl, 'fiche CoinPaprika'),
    fetchPublicJson(new URL(`${COINPAPRIKA_API_URL}/tickers/${paprikaId}`), fetchImpl, 'cours CoinPaprika'),
  ]);
  if (coin?.id !== paprikaId || ticker?.id !== paprikaId
    || typeof coin.name !== 'string' || typeof coin.symbol !== 'string') {
    throw new Error('CoinPaprika a renvoyé une fiche d’actif invalide.');
  }
  const quote = ticker.quotes?.USD || {};
  const links = coin.links || {};
  const contracts = Array.isArray(coin.contracts) ? coin.contracts : [];
  const ethereumContract = contracts.find((contract) => (
    typeof contract?.contract === 'string'
    && /ethereum/i.test(`${contract.platform || ''} ${contract.type || ''}`)
  ));
  const twitter = Array.isArray(links.twitter) ? links.twitter[0] : '';
  return {
    id: coinId,
    name: coin.name,
    symbol: coin.symbol.toUpperCase(),
    description: typeof coin.description === 'string' ? coin.description.trim() : '',
    contractAddress: typeof ethereumContract?.contract === 'string' ? ethereumContract.contract : '',
    websiteUrl: firstHttpsUrl(links.website),
    xUrl: typeof twitter === 'string' && twitter
      ? `https://x.com/${encodeURIComponent(twitter.replace(/^@/, ''))}`
      : '',
    redditUrl: firstHttpsUrl(links.reddit),
    githubUrl: firstHttpsUrl(links.source_code),
    whitepaperUrl: isHttpsUrl(coin.whitepaper?.link) ? coin.whitepaper.link : '',
    currentPriceUsd: Number.isFinite(quote.price) ? quote.price : null,
    priceChange24h: Number.isFinite(quote.percent_change_24h) ? quote.percent_change_24h : null,
    changePeriod: '24h',
    volume24hUsd: Number.isFinite(quote.volume_24h) ? quote.volume_24h : null,
    marketCapUsd: Number.isFinite(quote.market_cap) ? quote.market_cap : null,
    fullyDilutedValuationUsd: null,
    circulatingSupply: Number.isFinite(ticker.circulating_supply) ? ticker.circulating_supply : null,
    totalSupply: Number.isFinite(ticker.total_supply) ? ticker.total_supply : null,
    holderCount: null,
    liquidityUsd: null,
  };
}

async function fetchPublicMarketJson(url, fetchImpl, dataType) {
  const payload = await fetchPublicJson(url, fetchImpl, dataType);
  if (!payload || !Array.isArray(payload.error) || payload.error.length > 0
    || !payload.result || typeof payload.result !== 'object') {
    throw new Error(`Le fournisseur ${dataType} a renvoyé une réponse invalide.`);
  }
  return payload;
}

async function fetchPublicJson(url, fetchImpl, dataType) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response;
  try {
    response = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`Le fournisseur ${dataType} met trop de temps à répondre.`);
    }
    throw new Error(`Impossible de joindre le fournisseur ${dataType} : ${error?.message || String(error)}`);
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    throw new Error(`Le fournisseur ${dataType} a répondu avec le statut HTTP ${response.status}.`);
  }
  return response.json();
}

function cryptoWorkerUrl(endpoint, path) {
  let url;
  try {
    url = new URL(path, endpoint);
  } catch {
    throw new Error('L’URL du Worker de données crypto est invalide.');
  }
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('Le Worker de données crypto doit utiliser une connexion HTTPS.');
  }
  return url;
}

async function fetchCryptoPayload(url, fetchImpl, dataType) {
  let response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    response = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('Le fournisseur de données crypto met trop de temps à répondre. Réessayez dans quelques instants.');
    }
    if (error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(error?.message || '')) {
      throw new Error(CRYPTO_API_UNAVAILABLE_MESSAGE);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Les routes crypto du Worker Cloudflare ne sont pas encore déployées. Redéployez le Worker puis réessayez.');
    }
    throw new Error(`Le fournisseur de ${dataType} crypto a répondu avec le statut HTTP ${response.status}.`);
  }
  return response.json();
}

function readUsdValue(values) {
  return Number.isFinite(values?.usd) ? values.usd : null;
}

function firstHttpsUrl(values) {
  return Array.isArray(values) ? values.find(isHttpsUrl) || '' : '';
}

function isHttpsUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

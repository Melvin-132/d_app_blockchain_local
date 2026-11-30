import { ETHEREUM_ERC20_ASSETS } from './ethereum-assets.js';
import { calculateIndicativeUsdValue } from './market-data.js';

const CONNECTED_PORTFOLIO_ASSETS = [
  'BTC',
  'DOGE',
  'ETH',
  'AVAX',
  ...Object.keys(ETHEREUM_ERC20_ASSETS),
];

export function calculateConnectedPortfolioUsdValue(balances, balanceErrors, quotes) {
  let totalUsd = 0;
  let hasKnownBalance = false;
  for (const symbol of CONNECTED_PORTFOLIO_ASSETS) {
    const balance = balances[symbol];
    if (balanceErrors[symbol] || !balance) continue;
    const amount = parseDisplayedBalance(balance);
    if (amount === null) continue;
    hasKnownBalance = true;
    if (amount === 0) continue;
    const quote = quotes.find((item) => item.symbol === symbol);
    const value = calculateIndicativeUsdValue(amount, quote?.priceUsd);
    if (value === null) return null;
    totalUsd += value;
  }
  return hasKnownBalance ? totalUsd : null;
}

function parseDisplayedBalance(value) {
  const normalized = String(value).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

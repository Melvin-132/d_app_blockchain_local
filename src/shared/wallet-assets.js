import { ETHEREUM_ERC20_ASSETS } from './ethereum-assets.js';

export function isEthereumMainnetWalletAsset(symbol) {
  return symbol === 'ETH'
    || Object.prototype.hasOwnProperty.call(ETHEREUM_ERC20_ASSETS, symbol);
}

export function isAvalancheWalletAsset(symbol) {
  return symbol === 'AVAX';
}

export function isBitcoinWalletAsset(symbol) {
  return symbol === 'BTC';
}

export function isDogecoinWalletAsset(symbol) {
  return symbol === 'DOGE';
}

export function isSolanaWalletAsset(symbol) {
  return symbol === 'SOL';
}

export function isTronWalletAsset(symbol) {
  return symbol === 'TRX';
}

export function isUtxoWalletAsset(symbol) {
  return isBitcoinWalletAsset(symbol) || isDogecoinWalletAsset(symbol);
}

export function isSupportedWalletAsset(symbol) {
  return symbol === 'CYD'
    || isEthereumMainnetWalletAsset(symbol)
    || isAvalancheWalletAsset(symbol)
    || isUtxoWalletAsset(symbol)
    || isSolanaWalletAsset(symbol)
    || isTronWalletAsset(symbol);
}

export function isEvmWalletAsset(symbol) {
  return symbol === 'CYD'
    || isEthereumMainnetWalletAsset(symbol)
    || isAvalancheWalletAsset(symbol);
}

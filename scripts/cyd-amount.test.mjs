import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_CYD_TRANSFER,
  parseAssetTransferAmount,
  parseCydTransferAmount,
  parseEthTransferAmount,
} from '../src/shared/transfer-amount.js';
import {
  ETHEREUM_ERC20_ASSETS,
  getEthereumErc20Asset,
} from '../src/shared/ethereum-assets.js';
import {
  isAvalancheWalletAsset,
  isEthereumMainnetWalletAsset,
  isSupportedWalletAsset,
  isTronWalletAsset,
} from '../src/shared/wallet-assets.js';

test('accepts the exact minimum CYD transfer amount and comma decimals', () => {
  assert.equal(parseCydTransferAmount(MIN_CYD_TRANSFER), 100000000000000000n);
  assert.equal(parseCydTransferAmount('0,10'), 100000000000000000n);
});

test('rejects amounts below the minimum or with unsupported precision', () => {
  assert.throws(() => parseCydTransferAmount('0.099999999999999999'), /minimum/);
  assert.throws(() => parseCydTransferAmount('0.1000000000000000001'), /18 décimales/);
  assert.throws(() => parseCydTransferAmount('0'), /minimum/);
});

test('accepts positive Sepolia ETH amounts and rejects zero', () => {
  assert.equal(parseEthTransferAmount('0,000000000000000001'), 1n);
  assert.throws(() => parseEthTransferAmount('0'), /supérieur à zéro/);
});

test('parses ERC-20 amounts using the token precision', () => {
  assert.equal(parseAssetTransferAmount('12,345678', 6, 'USDC'), 12345678n);
  assert.equal(parseAssetTransferAmount('1.000000000000000001', 18, 'LINK'), 1000000000000000001n);
});

test('rejects zero, excessive decimals, and invalid token precision', () => {
  assert.throws(() => parseAssetTransferAmount('0', 6, 'USDC'), /supérieur à zéro/);
  assert.throws(() => parseAssetTransferAmount('1.0000001', 6, 'USDC'), /6 décimales/);
  assert.throws(() => parseAssetTransferAmount('1', 19, 'token'), /précision configurée/);
});

test('exposes configured EVM, UTXO, Solana, and TRON assets as supported', () => {
  assert.deepEqual(Object.keys(ETHEREUM_ERC20_ASSETS).sort(), ['LINK', 'UNI', 'USDC', 'USDT']);
  assert.equal(ETHEREUM_ERC20_ASSETS.USDC.contractAddress, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48');
  assert.equal(ETHEREUM_ERC20_ASSETS.USDT.contractAddress, '0xdAC17F958D2ee523a2206206994597C13D831ec7');
  assert.equal(ETHEREUM_ERC20_ASSETS.USDC.decimals, 6);
  assert.equal(getEthereumErc20Asset('LINK').decimals, 18);
  assert.equal(isEthereumMainnetWalletAsset('ETH'), true);
  assert.equal(isEthereumMainnetWalletAsset('USDC'), true);
  assert.equal(isEthereumMainnetWalletAsset('CYD'), false);
  assert.equal(isAvalancheWalletAsset('AVAX'), true);
  assert.equal(isSupportedWalletAsset('USDT'), true);
  assert.equal(isSupportedWalletAsset('AVAX'), true);
  assert.equal(isSupportedWalletAsset('BTC'), true);
  assert.equal(isSupportedWalletAsset('DOGE'), true);
  assert.equal(isSupportedWalletAsset('SOL'), true);
  assert.equal(isTronWalletAsset('TRX'), true);
  assert.equal(isSupportedWalletAsset('TRX'), true);
  assert.equal(isSupportedWalletAsset('HYPE'), false);
  assert.equal(isSupportedWalletAsset('XRP'), false);
  assert.equal(isSupportedWalletAsset('ADA'), false);
  assert.equal(isSupportedWalletAsset('DOT'), false);
  assert.throws(() => getEthereumErc20Asset('toString'), /n’est pas configuré/);
});

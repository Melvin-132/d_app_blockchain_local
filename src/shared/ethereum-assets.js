export const ETHEREUM_ERC20_ASSETS = Object.freeze({
  LINK: Object.freeze({
    id: 'chainlink',
    name: 'Chainlink',
    contractAddress: '0x514910771AF9Ca656af840dff83E8264EcF986CA',
    decimals: 18,
    network: 'Ethereum Mainnet · ERC-20',
  }),
  USDC: Object.freeze({
    id: 'usd-coin',
    name: 'USD Coin',
    contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    decimals: 6,
    network: 'Ethereum Mainnet · ERC-20',
  }),
  USDT: Object.freeze({
    id: 'tether',
    name: 'Tether',
    contractAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    decimals: 6,
    network: 'Ethereum Mainnet · ERC-20',
  }),
  UNI: Object.freeze({
    id: 'uniswap',
    name: 'Uniswap',
    contractAddress: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
    decimals: 18,
    network: 'Ethereum Mainnet · ERC-20',
  }),
});

export function getEthereumErc20Asset(symbol) {
  const asset = Object.prototype.hasOwnProperty.call(ETHEREUM_ERC20_ASSETS, symbol)
    ? ETHEREUM_ERC20_ASSETS[symbol]
    : null;
  if (!asset) {
    throw new Error(`Le token ${symbol || 'sélectionné'} n’est pas configuré sur Ethereum Mainnet.`);
  }
  return asset;
}

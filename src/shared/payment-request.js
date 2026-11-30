import { ETHEREUM_ERC20_ASSETS } from './ethereum-assets.js';
import {
  isSolanaWalletAsset,
  isSupportedWalletAsset,
  isTronWalletAsset,
  isUtxoWalletAsset,
} from './wallet-assets.js';
import { parseAssetTransferAmount } from './transfer-amount.js';

const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;

export function createCydPaymentUrl(dappUrl, recipient, amount = '', origin, asset = 'CYD') {
  const address = recipient.trim();
  if (!ADDRESS_PATTERN.test(address)) {
    throw new Error('Une adresse Ethereum valide est requise pour la demande de paiement.');
  }
  if (!isSupportedWalletAsset(asset) || isUtxoWalletAsset(asset)
    || isSolanaWalletAsset(asset) || isTronWalletAsset(asset)) {
    throw new Error('L’actif demandé n’est pas pris en charge.');
  }

  const normalizedAmount = amount.trim().replace(',', '.');
  if (normalizedAmount) {
    const decimals = ETHEREUM_ERC20_ASSETS[asset]?.decimals ?? 18;
    parseAssetTransferAmount(normalizedAmount, decimals, asset);
  }

  const url = new URL(dappUrl, origin);
  url.searchParams.set('to', address);
  if (normalizedAmount) url.searchParams.set('amount', normalizedAmount);
  else url.searchParams.delete('amount');
  url.searchParams.set('asset', asset);
  return url.toString();
}

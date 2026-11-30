import { isValidUtxoAddress } from './utxo-wallet.js';

const STORAGE_KEY_PREFIX = 'clayde.wallet.watch.bitcoin';
const EVM_ADDRESS_PATTERN = /^(0x)?[a-fA-F0-9]{40}$/;

function getStorageKey(walletAddress) {
  if (typeof walletAddress !== 'string' || !EVM_ADDRESS_PATTERN.test(walletAddress)) {
    throw new Error('Impossible d’associer l’adresse BTC observée à un wallet local valide.');
  }
  return `${STORAGE_KEY_PREFIX}.${walletAddress.replace(/^0x/i, '').toLowerCase()}`;
}

export function getStoredBitcoinWatchAddress(storage, walletAddress) {
  const savedAddress = storage.getItem(getStorageKey(walletAddress));
  if (savedAddress === null) return '';
  if (!isValidUtxoAddress(savedAddress, 'BTC')) {
    throw new Error('L’adresse BTC observée enregistrée est invalide. Vérifiez-la avant de la remplacer.');
  }
  return savedAddress;
}

export function saveBitcoinWatchAddress(storage, walletAddress, address) {
  const key = getStorageKey(walletAddress);
  const normalizedAddress = String(address || '').trim();
  if (!normalizedAddress) {
    storage.removeItem(key);
    return '';
  }
  if (!isValidUtxoAddress(normalizedAddress, 'BTC')) {
    throw new Error('Saisissez une adresse Bitcoin Mainnet valide à observer.');
  }
  storage.setItem(key, normalizedAddress);
  return normalizedAddress;
}

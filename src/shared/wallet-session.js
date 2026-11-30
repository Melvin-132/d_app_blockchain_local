import { isSupportedWalletAsset } from './wallet-assets.js';

const WALLET_SESSION_KEY = 'clayde.wallet.tab-session.v1';
const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const DETAIL_ASSET_ID_PATTERN = /^[a-z0-9-]{1,64}$/i;
const VIEWS = new Set(['home', 'send', 'receive', 'activity', 'market', 'tokens', 'asset-detail', 'nfts', 'settings']);

function validateSession(value) {
  const detailAssetId = value && value.detailAssetId !== undefined
    ? value.detailAssetId
    : '';
  if (!value || typeof value !== 'object'
    || !ADDRESS_PATTERN.test(value.address)
    || (value.selectedAsset !== '' && !isSupportedWalletAsset(value.selectedAsset))
    || !VIEWS.has(value.walletView)
    || typeof detailAssetId !== 'string'
    || (value.walletView === 'asset-detail' && !DETAIL_ASSET_ID_PATTERN.test(detailAssetId))
    || (detailAssetId && !DETAIL_ASSET_ID_PATTERN.test(detailAssetId))
    || !['local', 'metamask'].includes(value.source)) {
    throw new Error('La session du portefeuille est invalide.');
  }
  return {
    address: value.address,
    source: 'local',
    selectedAsset: value.selectedAsset,
    walletView: value.walletView,
    detailAssetId,
  };
}

export function readWalletSession(storage) {
  const saved = storage.getItem(WALLET_SESSION_KEY);
  if (saved === null) return null;
  let session;
  try {
    session = JSON.parse(saved);
  } catch {
    throw new Error('La session enregistrée est illisible.');
  }
  const validatedSession = validateSession(session);
  storage.setItem(WALLET_SESSION_KEY, JSON.stringify(validatedSession));
  return validatedSession;
}

export function saveWalletSession(storage, session) {
  const validatedSession = validateSession(session);
  storage.setItem(WALLET_SESSION_KEY, JSON.stringify(validatedSession));
}

export function clearWalletSession(storage) {
  storage.removeItem(WALLET_SESSION_KEY);
}

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearWalletSession,
  readWalletSession,
  saveWalletSession,
} from '../src/shared/wallet-session.js';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const session = {
  address: '0x1234567890123456789012345678901234567890',
  source: 'local',
  selectedAsset: 'CYD',
  walletView: 'activity',
  detailAssetId: '',
};

test('stores session navigation metadata without persisting private keys', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, privateKey: `0x${'ab'.repeat(32)}` });

  assert.deepEqual(readWalletSession(storage), session);
  assert.equal(storage.getItem('clayde.wallet.tab-session.v1').includes('privateKey'), false);
  clearWalletSession(storage);
  assert.equal(readWalletSession(storage), null);
});

test('migrates a legacy MetaMask session to local-wallet unlock', () => {
  const storage = new MemoryStorage();
  storage.setItem('clayde.wallet.tab-session.v1', JSON.stringify({
    ...session,
    source: 'metamask',
  }));

  assert.deepEqual(readWalletSession(storage), {
    address: session.address,
    source: 'local',
    selectedAsset: 'CYD',
    walletView: 'activity',
    detailAssetId: '',
  });
});

test('restores the Market page as a valid wallet view', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, walletView: 'market' });

  assert.equal(readWalletSession(storage).walletView, 'market');
});

test('restores the complete token list as a valid wallet view', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, walletView: 'tokens' });

  assert.equal(readWalletSession(storage).walletView, 'tokens');
});

test('restores the NFT gallery as a valid wallet view', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, walletView: 'nfts' });

  assert.equal(readWalletSession(storage).walletView, 'nfts');
});

test('stores the selected asset when restoring its detail page', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, walletView: 'asset-detail', detailAssetId: 'ethereum' });

  assert.deepEqual(readWalletSession(storage), {
    ...session,
    walletView: 'asset-detail',
    detailAssetId: 'ethereum',
  });
});

test('restores supported wallet assets as the selected wallet asset', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, selectedAsset: 'USDC' });

  assert.equal(readWalletSession(storage).selectedAsset, 'USDC');
  saveWalletSession(storage, { ...session, selectedAsset: 'BTC' });
  assert.equal(readWalletSession(storage).selectedAsset, 'BTC');
  saveWalletSession(storage, { ...session, selectedAsset: 'DOGE' });
  assert.equal(readWalletSession(storage).selectedAsset, 'DOGE');
  saveWalletSession(storage, { ...session, selectedAsset: 'SOL' });
  assert.equal(readWalletSession(storage).selectedAsset, 'SOL');
});

test('migrates legacy external-wallet sessions to local unlock for every supported network', () => {
  const storage = new MemoryStorage();
  storage.setItem('clayde.wallet.tab-session.v1', JSON.stringify({
    ...session,
    source: 'metamask',
    selectedAsset: 'BTC',
  }));
  assert.equal(readWalletSession(storage).source, 'local');
  storage.setItem('clayde.wallet.tab-session.v1', JSON.stringify({
    ...session,
    source: 'metamask',
    selectedAsset: 'DOGE',
  }));
  assert.equal(readWalletSession(storage).source, 'local');
  storage.setItem('clayde.wallet.tab-session.v1', JSON.stringify({
    ...session,
    source: 'metamask',
    selectedAsset: 'SOL',
  }));
  assert.equal(readWalletSession(storage).source, 'local');
});

test('restores Avalanche C-Chain as the selected wallet asset', () => {
  const storage = new MemoryStorage();
  saveWalletSession(storage, { ...session, selectedAsset: 'AVAX' });

  assert.equal(readWalletSession(storage).selectedAsset, 'AVAX');
});

test('rejects invalid session data rather than restoring it', () => {
  const storage = new MemoryStorage();
  assert.throws(() => saveWalletSession(storage, { ...session, walletView: 'asset-detail' }), /invalide/);
  assert.throws(() => saveWalletSession(storage, { ...session, detailAssetId: 7 }), /invalide/);
  storage.setItem('clayde.wallet.tab-session.v1', '{');
  assert.throws(() => readWalletSession(storage), /illisible/);
});

test('removes a private key from an existing tab session when reading it', () => {
  const storage = new MemoryStorage();
  storage.setItem('clayde.wallet.tab-session.v1', JSON.stringify({
    ...session,
    privateKey: `0x${'cd'.repeat(32)}`,
  }));

  assert.deepEqual(readWalletSession(storage), session);
  assert.equal(storage.getItem('clayde.wallet.tab-session.v1').includes('privateKey'), false);
});

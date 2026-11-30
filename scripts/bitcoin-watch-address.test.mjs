import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getStoredBitcoinWatchAddress,
  saveBitcoinWatchAddress,
} from '../src/shared/bitcoin-watch-address.js';

class MemoryStorage {
  values = new Map();

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }
}

const bitcoinAddress = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
const walletA = '0x1111111111111111111111111111111111111111';
const walletB = '0x2222222222222222222222222222222222222222';

test('stores a valid Bitcoin watch address separately for each local wallet', () => {
  const storage = new MemoryStorage();
  assert.equal(saveBitcoinWatchAddress(storage, walletA, ` ${bitcoinAddress} `), bitcoinAddress);
  assert.equal(getStoredBitcoinWatchAddress(storage, walletA), bitcoinAddress);
  assert.equal(getStoredBitcoinWatchAddress(storage, walletB), '');
});

test('rejects invalid addresses and removes a watch address when cleared', () => {
  const storage = new MemoryStorage();
  assert.throws(() => saveBitcoinWatchAddress(storage, walletA, 'not-a-bitcoin-address'), /Bitcoin Mainnet/);
  saveBitcoinWatchAddress(storage, walletA, bitcoinAddress);
  assert.equal(saveBitcoinWatchAddress(storage, walletA, ''), '');
  assert.equal(getStoredBitcoinWatchAddress(storage, walletA), '');
});

test('reports corrupted stored watch addresses rather than hiding them', () => {
  const storage = new MemoryStorage();
  storage.setItem('clayde.wallet.watch.bitcoin.1111111111111111111111111111111111111111', 'corrupted');
  assert.throws(() => getStoredBitcoinWatchAddress(storage, walletA), /adresse BTC observée enregistrée est invalide/);
});

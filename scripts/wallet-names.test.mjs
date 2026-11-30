import assert from 'node:assert/strict';
import test from 'node:test';
import { readWalletNames, saveWalletName } from '../src/shared/wallet-names.js';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
}

const address = '0x1234567890123456789012345678901234567890';

test('stores a display name for a wallet address and reads it case-insensitively', () => {
  const storage = new MemoryStorage();

  saveWalletName(storage, address, '  Mon portefeuille  ');

  assert.deepEqual(readWalletNames(storage), {
    [address.toLowerCase()]: 'Mon portefeuille',
  });
  saveWalletName(storage, address.toUpperCase().replace('0X', '0x'), 'Principal');
  assert.equal(Object.keys(readWalletNames(storage)).length, 1);
  assert.equal(readWalletNames(storage)[address.toLowerCase()], 'Principal');
});

test('rejects empty names, overly long names, and malformed address keys', () => {
  const storage = new MemoryStorage();

  assert.throws(() => saveWalletName(storage, address, '  '), /nom du portefeuille/i);
  assert.throws(() => saveWalletName(storage, address, 'n'.repeat(33)), /1 à 32/);
  assert.throws(() => saveWalletName(storage, 'not-an-address', 'Wallet'), /adresse/i);
});

test('reports corrupted wallet-name data rather than silently dropping it', () => {
  const storage = new MemoryStorage();
  storage.setItem('clayde.wallet.names.v1', '{');

  assert.throws(() => readWalletNames(storage), /illisible/);
});

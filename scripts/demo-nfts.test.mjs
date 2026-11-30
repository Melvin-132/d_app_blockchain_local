import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { DEMO_NFT_ITEMS } from '../apps/dapp/src/demo-nfts.js';

test('demo NFT art is local, fictional, and cannot be mistaken for transferable assets', () => {
  assert.equal(DEMO_NFT_ITEMS.length, 4);
  assert.equal(new Set(DEMO_NFT_ITEMS.map(({ id }) => id)).size, DEMO_NFT_ITEMS.length);
  for (const item of DEMO_NFT_ITEMS) {
    assert.equal(item.isDemo, true);
    assert.equal(item.transferable, false);
    assert.equal(item.networkName, 'Collection fictive');
    assert.equal('contractAddress' in item, false);
    assert.equal('explorerUrl' in item, false);
    assert.equal(existsSync(new URL(`../apps/dapp/public/${item.imagePath}`, import.meta.url)), true);
  }
});

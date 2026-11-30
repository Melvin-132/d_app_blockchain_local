import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fetchWalletNativeActivity,
  fetchWalletNfts,
  fetchWalletTokenActivity,
} from '../src/shared/blockscout-data.js';

const address = `0x${'1'.repeat(40)}`;
const contract = `0x${'2'.repeat(40)}`;
const otherContract = `0x${'3'.repeat(40)}`;
const hash = `0x${'a'.repeat(64)}`;

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

test('loads wallet NFTs, normalizes collection data, and safely resolves IPFS images', async () => {
  let requestUrl;
  const result = await fetchWalletNfts(address, 'ethereum', null, async (url, options) => {
    requestUrl = new URL(url);
    assert.equal(options.credentials, 'omit');
    return response({
      items: [
        {
          id: '42',
          image_url: 'ipfs://ipfs/bafy-example/art.png',
          token_type: 'ERC-721',
          metadata: { name: 'Artwork #42', description: 'A piece.' },
          token: { address_hash: contract, name: 'Collection Name' },
        },
        {
          id: '43',
          image_url: 'data:image/svg+xml;base64,PHN2Zy8+',
          token: { address_hash: contract, name: 'Collection Name' },
        },
        { id: 'not-a-token-id', token: { address_hash: contract } },
      ],
      next_page_params: { block_number: 100, index: 3 },
    });
  });

  assert.equal(requestUrl.href, `https://eth.blockscout.com/api/v2/addresses/${address}/nft`);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].name, 'Artwork #42');
  assert.equal(result.items[0].collectionName, 'Collection Name');
  assert.equal(result.items[0].imageUrl, 'https://dweb.link/ipfs/bafy-example/art.png');
  assert.equal(result.items[0].explorerUrl, `https://eth.blockscout.com/token/${contract}/instance/42`);
  assert.equal(result.items[1].imageUrl, '');
  assert.deepEqual(result.nextPageParams, { block_number: '100', index: '3' });
});

test('paginates NFT requests and rejects invalid networks, addresses, and API responses', async () => {
  let requestUrl;
  await fetchWalletNfts(address, 'sepolia', { block_number: 100 }, async (url) => {
    requestUrl = new URL(url);
    return response({ items: [], next_page_params: null });
  });
  assert.equal(requestUrl.hostname, 'eth-sepolia.blockscout.com');
  assert.equal(requestUrl.searchParams.get('block_number'), '100');

  await assert.rejects(fetchWalletNfts(address, 'bitcoin', null, async () => {
    throw new Error('must not fetch');
  }), /non pris en charge/);
  await assert.rejects(fetchWalletNfts('invalid', 'ethereum', null, async () => {
    throw new Error('must not fetch');
  }), /adresse du portefeuille est invalide/);
  await assert.rejects(
    fetchWalletNfts(address, 'ethereum', null, async () => response({ items: [] }, 503)),
    /HTTP 503/,
  );
  await assert.rejects(
    fetchWalletNfts(address, 'ethereum', null, async () => response({ items: 'invalid' })),
    /NFT invalide/,
  );
});

test('normalizes native wallet transactions and preserves pagination', async () => {
  const result = await fetchWalletNativeActivity(address, 'ethereum', null, async (url) => {
    assert.equal(new URL(url).pathname, `/api/v2/addresses/${address}/transactions`);
    return response({
      items: [
        {
          hash,
          timestamp: '2026-11-24T12:00:00.000Z',
          from: { hash: address },
          to: { hash: contract },
          value: '1000000000000000000',
          fee: { value: '21000000000000' },
          status: 'ok',
        },
        { hash: 'invalid', timestamp: '2026-11-24T12:00:00.000Z' },
      ],
      next_page_params: { block_number: 200, index: 1 },
    });
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].value, '1000000000000000000');
  assert.equal(result.items[0].fee, '21000000000000');
  assert.equal(result.items[0].symbol, 'ETH');
  assert.equal(result.items[0].explorerUrl, `https://eth.blockscout.com/tx/${hash}`);
  assert.deepEqual(result.nextPageParams, { block_number: '200', index: '1' });
});

test('filters and normalizes wallet token activity by contract address', async () => {
  let requestUrl;
  const result = await fetchWalletTokenActivity(address, 'ethereum', contract, null, async (url) => {
    requestUrl = new URL(url);
    return response({
      items: [
        {
          transaction_hash: hash,
          log_index: 4,
          timestamp: '2026-11-24T12:00:00.000Z',
          from: { hash: otherContract },
          to: { hash: address },
          token: { address_hash: contract.toUpperCase().replace('0X', '0x'), symbol: 'USDC', decimals: '6' },
          total: { value: '1250000', decimals: '6' },
        },
        {
          transaction_hash: `0x${'b'.repeat(64)}`,
          log_index: 5,
          timestamp: '2026-11-24T12:00:00.000Z',
          token: { address_hash: otherContract, symbol: 'OTHER', decimals: '18' },
          total: { value: '1', decimals: '18' },
        },
      ],
      next_page_params: null,
    });
  });

  assert.equal(requestUrl.searchParams.get('type'), 'ERC-20');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].symbol, 'USDC');
  assert.equal(result.items[0].value, '1250000');
  assert.equal(result.items[0].decimals, 6);
  assert.equal(result.items[0].to, address);
  assert.equal(result.nextPageParams, null);
});

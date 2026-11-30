import assert from 'node:assert/strict';
import test from 'node:test';
import * as bitcoin from 'bitcoinjs-lib';
import {
  deriveUtxoWalletAddress,
  estimateUtxoTransfer,
  formatUtxoUnits,
  getBitcoinBalance,
  getDogecoinBalance,
  getUtxoAddressScript,
  hasValidUtxoWalletMnemonic,
  isValidUtxoAddress,
  parseUtxoAmount,
  sendUtxoTransfer,
} from '../src/shared/utxo-wallet.js';

const mnemonic = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const bitcoinAddress = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
const dogecoinAddress = 'DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('derives the published BIP84 Bitcoin receive address and the Dogecoin BIP44 address', () => {
  assert.equal(hasValidUtxoWalletMnemonic(mnemonic), true);
  assert.equal(hasValidUtxoWalletMnemonic({ mnemonic: { phrase: 'not a valid recovery phrase' } }), false);
  assert.equal(deriveUtxoWalletAddress(mnemonic, 'BTC'), bitcoinAddress);
  assert.equal(deriveUtxoWalletAddress(mnemonic, 'DOGE'), dogecoinAddress);
  assert.notEqual(deriveUtxoWalletAddress(mnemonic, 'DOGE'), bitcoinAddress);
  assert.equal(isValidUtxoAddress(bitcoinAddress, 'BTC'), true);
  assert.equal(isValidUtxoAddress(dogecoinAddress, 'DOGE'), true);
  assert.equal(isValidUtxoAddress(bitcoinAddress, 'DOGE'), false);
  assert.equal(isValidUtxoAddress(dogecoinAddress, 'BTC'), false);
});

test('parses exact eight-decimal amounts and rejects dust or excess precision', () => {
  assert.equal(parseUtxoAmount('0.00000546', 'BTC'), 546n);
  assert.equal(parseUtxoAmount('1.00000001', 'DOGE'), 100_000_001n);
  assert.throws(() => parseUtxoAmount('0.00000545', 'BTC'), /minimum/);
  assert.throws(() => parseUtxoAmount('0.99999999', 'DOGE'), /minimum/);
  assert.throws(() => parseUtxoAmount('0.000000001', 'BTC'), /8 décimales/);
  assert.throws(() => parseUtxoAmount('1e-8', 'BTC'), /montant BTC valide/);
  assert.equal(formatUtxoUnits(123_456_789n), '1,23456789');
});

test('loads native Bitcoin and Dogecoin balances from their own network APIs', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    requestedUrls.push(url);
    if (url.hostname === 'blockstream.info') {
      return jsonResponse({
        chain_stats: { funded_txo_sum: 125_000, spent_txo_sum: 25_000 },
      });
    }
    if (url.hostname === 'api.blockcypher.com') {
      return jsonResponse({ balance: 2_500_000_000, txrefs: [] });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    assert.equal(await getBitcoinBalance(bitcoinAddress), 100_000n);
    assert.equal(await getDogecoinBalance(dogecoinAddress), 2_500_000_000n);
    assert.ok(requestedUrls.some((url) => url.pathname.includes(bitcoinAddress)));
    assert.ok(requestedUrls.some((url) => url.pathname.includes(dogecoinAddress)));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('estimates Bitcoin fees from confirmed UTXOs and fails when funds cannot cover fees', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/fee-estimates')) return jsonResponse({ '3': 2 });
    if (url.pathname.endsWith('/utxo')) {
      return jsonResponse([{
        txid: '11'.repeat(32),
        vout: 0,
        value: 1_000_000,
        status: { confirmed: true },
      }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const estimate = await estimateUtxoTransfer(mnemonic, 'BTC', bitcoinAddress, '0.001');
    assert.equal(estimate.value, 100_000n);
    assert.equal(estimate.fee, 284n);
    await assert.rejects(
      estimateUtxoTransfer(mnemonic, 'BTC', bitcoinAddress, '0.01'),
      /Solde BTC insuffisant/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('applies the Bitcoin minimum relay fee when the public estimate is below one sat/vB', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/fee-estimates')) return jsonResponse({ '3': 0.136 });
    if (url.pathname.endsWith('/utxo')) {
      return jsonResponse([{
        txid: '13'.repeat(32),
        vout: 0,
        value: 1_000_000,
        status: { confirmed: true },
      }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const estimate = await estimateUtxoTransfer(mnemonic, 'BTC', bitcoinAddress, '0.001');
    assert.equal(estimate.fee, 142n);
    assert.equal(estimate.feeRate, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('signs and broadcasts a Bitcoin Mainnet transaction locally', async () => {
  const originalFetch = globalThis.fetch;
  let broadcastTransaction;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/fee-estimates')) return jsonResponse({ '3': 2 });
    if (url.pathname.endsWith('/utxo')) {
      return jsonResponse([{
        txid: '12'.repeat(32),
        vout: 0,
        value: 1_000_000,
        status: { confirmed: true },
      }]);
    }
    if (url.pathname.endsWith('/tx') && options.method === 'POST') {
      broadcastTransaction = bitcoin.Transaction.fromHex(options.body);
      return new Response(broadcastTransaction.getId(), { status: 200 });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const result = await sendUtxoTransfer(mnemonic, 'BTC', bitcoinAddress, '0.001');
    assert.equal(result.hash, broadcastTransaction.getId());
    assert.equal(broadcastTransaction.ins.length, 1);
    assert.equal(broadcastTransaction.outs.length, 2);
    assert.ok(broadcastTransaction.ins[0].witness.length >= 2);
    assert.equal(broadcastTransaction.outs[0].value, 100_000n);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not sign or broadcast if Bitcoin fees changed after review', async () => {
  const originalFetch = globalThis.fetch;
  let broadcastAttempted = false;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/fee-estimates')) return jsonResponse({ '3': 2 });
    if (url.pathname.endsWith('/utxo')) {
      return jsonResponse([{
        txid: '15'.repeat(32),
        vout: 0,
        value: 1_000_000,
        status: { confirmed: true },
      }]);
    }
    if (url.pathname.endsWith('/tx') && options.method === 'POST') {
      broadcastAttempted = true;
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    await assert.rejects(
      sendUtxoTransfer(mnemonic, 'BTC', bitcoinAddress, '0.001', 285n),
      /frais estimés ont changé/,
    );
    assert.equal(broadcastAttempted, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not prepare a Bitcoin transfer if the local wallet changed after review', async () => {
  const originalFetch = globalThis.fetch;
  let requestAttempted = false;
  globalThis.fetch = async (input) => {
    requestAttempted = true;
    throw new Error(`Unexpected request: ${input}`);
  };
  try {
    await assert.rejects(
      sendUtxoTransfer(
        mnemonic,
        'BTC',
        bitcoinAddress,
        '0.001',
        284n,
        dogecoinAddress,
      ),
      /wallet BTC a changé depuis la vérification/,
    );
    assert.equal(requestAttempted, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('signs Dogecoin legacy inputs only after verifying the previous output', async () => {
  const originalFetch = globalThis.fetch;
  const script = getUtxoAddressScript(dogecoinAddress, 'DOGE');
  const previousTransaction = new bitcoin.Transaction();
  previousTransaction.addInput(Uint8Array.from({ length: 32 }, () => 0x23), 0);
  previousTransaction.addOutput(script, 1_000_000_000n);
  let broadcastTransaction;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === 'api.blockcypher.com' && url.pathname === '/v1/doge/main') {
      return jsonResponse({ medium_fee_per_kb: 53_194_795 });
    }
    if (url.hostname === 'api.blockcypher.com' && url.pathname.endsWith('/addrs/' + dogecoinAddress)) {
      return jsonResponse({
        balance: 1_000_000_000,
        txrefs: [{
          tx_hash: previousTransaction.getId(),
          tx_output_n: 0,
          value: 1_000_000_000,
          confirmations: 4,
        }],
      });
    }
    if (url.hostname === 'api.blockcypher.com' && url.pathname.endsWith(`/txs/${previousTransaction.getId()}`)) {
      return jsonResponse({ hex: previousTransaction.toHex() });
    }
    if (url.pathname.endsWith('/api/dogecoin/broadcast') && options.method === 'POST') {
      const requestBody = JSON.parse(options.body);
      broadcastTransaction = bitcoin.Transaction.fromHex(requestBody.tx);
      return jsonResponse({ hash: broadcastTransaction.getId() });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const result = await sendUtxoTransfer(mnemonic, 'DOGE', dogecoinAddress, '1');
    assert.equal(result.hash, broadcastTransaction.getId());
    assert.equal(broadcastTransaction.ins.length, 1);
    assert.equal(broadcastTransaction.outs.length, 2);
    assert.ok(broadcastTransaction.ins[0].script.length > 0);
    assert.equal(broadcastTransaction.outs[0].value, 100_000_000n);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

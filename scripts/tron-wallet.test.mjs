import assert from 'node:assert/strict';
import test from 'node:test';
import { HDNodeWallet } from 'ethers';
import { TronWeb } from 'tronweb';
import { txJsonToPb, txPbToRawDataHex, txPbToTxID } from 'tronweb/utils';
import {
  deriveTronWalletAddress,
  estimateTronTransfer,
  formatTronUnits,
  getTronBalance,
  hasValidTronWalletMnemonic,
  isValidTronAddress,
  sendTronTransfer,
  TRON_DERIVATION_PATH,
  TRON_MAINNET,
  withTronClient,
} from '../src/shared/tron-wallet.js';

const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const wallet = { mnemonic: { phrase } };
const sourceWallet = HDNodeWallet.fromPhrase(phrase, '', TRON_DERIVATION_PATH);
const sourceAddress = TronWeb.address.fromPrivateKey(sourceWallet.privateKey.slice(2));
const recipientWallet = HDNodeWallet.fromPhrase(phrase, '', "m/44'/195'/0'/0/1");
const recipientAddress = TronWeb.address.fromPrivateKey(recipientWallet.privateKey.slice(2));
const SUN_PER_TRX = 1_000_000n;

function makeTransaction(client, from, to, amount) {
  const raw_data = {
    contract: [{
      type: 'TransferContract',
      parameter: {
        type_url: 'type.googleapis.com/protocol.TransferContract',
        value: {
          owner_address: client.address.toHex(from),
          to_address: client.address.toHex(to),
          amount,
        },
      },
    }],
    ref_block_bytes: '0001',
    ref_block_hash: '0000000000000000',
    timestamp: 1000,
    expiration: 2000,
  };
  const transactionPb = txJsonToPb({ raw_data, visible: true });
  return {
    raw_data,
    visible: true,
    raw_data_hex: txPbToRawDataHex(transactionPb),
    txID: txPbToTxID(transactionPb).replace(/^0x/, ''),
  };
}

function makeClient(overrides = {}) {
  const client = new TronWeb({ fullHost: 'https://tron-rpc.publicnode.com' });
  let transactionAmount = 500_000;
  client.transactionBuilder.sendTrx = async (to, amount, from) => {
    transactionAmount = amount;
    return makeTransaction(client, from, to, amount);
  };
  client.trx.getBlockByNumber = async () => ({ blockID: TRON_MAINNET.genesisBlockId });
  client.trx.getBalance = async () => 100_000_000;
  client.trx.getAccountResources = async () => ({
    freeNetLimit: 0,
    freeNetUsed: 0,
    NetLimit: 0,
    NetUsed: 0,
  });
  client.trx.getChainParameters = async () => [
    { key: 'getTransactionFee', value: 1000 },
    { key: 'getCreateNewAccountFeeInSystemContract', value: 1_000_000 },
  ];
  client.trx.getAccount = async (address) => ({ address: client.address.toHex(address) });
  let broadcastCount = 0;
  client.trx.sendRawTransaction = async (transaction) => {
    broadcastCount += 1;
    return { result: true, transaction };
  };

  Object.assign(client, overrides.client);
  Object.assign(client.trx, overrides.trx);
  return {
    client,
    get transactionAmount() { return transactionAmount; },
    get broadcastCount() { return broadcastCount; },
  };
}

test('derives and validates the first TRON Mainnet address locally', () => {
  assert.equal(TRON_DERIVATION_PATH, "m/44'/195'/0'/0/0");
  assert.equal(deriveTronWalletAddress(wallet), sourceAddress);
  assert.equal(sourceAddress, 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH');
  assert.equal(isValidTronAddress(sourceAddress), true);
  assert.equal(isValidTronAddress('410000000000000000000000000000000000000000'), false);
  assert.equal(hasValidTronWalletMnemonic(wallet), true);
  assert.equal(hasValidTronWalletMnemonic({ mnemonic: null }), false);
  assert.equal(formatTronUnits(1_234_567n), '1.234567');
});

test('reads TRX balances only after verifying the Mainnet genesis block', async () => {
  const { client } = makeClient();
  assert.equal(await getTronBalance(sourceAddress, client), 100_000_000n);
  await assert.rejects(
    getTronBalance(sourceAddress, {
      trx: {
        getBlockByNumber: async () => ({ blockID: 'testnet-genesis' }),
      },
    }),
    /n’est pas TRON Mainnet/,
  );
  await assert.rejects(
    getTronBalance(sourceAddress, {
      trx: {
        getBlockByNumber: async () => ({ blockID: TRON_MAINNET.genesisBlockId }),
        getBalance: async () => 'invalid',
      },
    }),
    /solde TRX invalide/,
  );
});

test('falls back to a second Mainnet RPC after a retryable endpoint failure', async () => {
  const visited = [];
  const blockedClient = {
    trx: { getBlockByNumber: async () => {
      visited.push('blocked');
      throw new Error('HTTP error (403)');
    } },
  };
  const mainnetClient = {
    trx: { getBlockByNumber: async () => {
      visited.push('fallback');
      return { blockID: TRON_MAINNET.genesisBlockId };
    } },
  };
  const result = await withTronClient(
    null,
    (activeClient) => activeClient,
    [blockedClient, mainnetClient],
  );
  assert.equal(result, mainnetClient);
  assert.deepEqual(visited, ['blocked', 'fallback']);
});

test('estimates bandwidth and new-account fees, rejecting insufficient balances', async () => {
  const rpc = makeClient();
  const estimate = await estimateTronTransfer(
    sourceAddress,
    recipientAddress,
    '0.5',
    rpc.client,
  );
  const transfer = makeTransaction(rpc.client, sourceAddress, recipientAddress, 500_000);
  assert.deepEqual(estimate, {
    amount: 500_000n,
    fee: BigInt(transfer.raw_data_hex.length / 2 + 69) * 1000n,
  });

  const sparseResourcesRpc = makeClient({ trx: {
    getAccountResources: async () => ({ freeNetLimit: 0 }),
  } });
  assert.deepEqual(
    await estimateTronTransfer(sourceAddress, recipientAddress, '0.5', sparseResourcesRpc.client),
    estimate,
  );

  const activationRpc = makeClient({ trx: {
    getAccount: async () => ({}),
  } });
  const activationEstimate = await estimateTronTransfer(
    sourceAddress,
    recipientAddress,
    '0.5',
    activationRpc.client,
  );
  assert.equal(activationEstimate.fee, estimate.fee + SUN_PER_TRX);

  await assert.rejects(
    estimateTronTransfer(sourceAddress, recipientAddress, '0.5', makeClient({
      trx: { getBalance: async () => 500_000 },
    }).client),
    /Solde TRX insuffisant/,
  );
  await assert.rejects(
    estimateTronTransfer(sourceAddress, recipientAddress, '0.0000001', rpc.client),
    /au maximum 6 décimales/,
  );
});

test('signs locally, verifies the reviewed transaction, then broadcasts once', async () => {
  const rpc = makeClient();
  const estimate = await estimateTronTransfer(sourceAddress, recipientAddress, '0.5', rpc.client);
  const result = await sendTronTransfer(
    wallet,
    sourceAddress,
    recipientAddress,
    '0.5',
    estimate.fee,
    rpc.client,
  );
  assert.equal(result.amount, 500_000n);
  assert.equal(result.fee, estimate.fee);
  assert.equal(rpc.broadcastCount, 1);

  await assert.rejects(
    sendTronTransfer(
      wallet,
      sourceAddress,
      recipientAddress,
      '0.5',
      estimate.fee + 1n,
      rpc.client,
    ),
    /frais TRX ont changé/,
  );
  assert.equal(rpc.broadcastCount, 1);
});

test('refuses to broadcast if the local wallet or Mainnet verification fails', async () => {
  const rpc = makeClient();
  await assert.rejects(
    sendTronTransfer(
      wallet,
      recipientAddress,
      sourceAddress,
      '0.5',
      0n,
      rpc.client,
    ),
    /ne correspond pas au wallet local/,
  );
  assert.equal(rpc.broadcastCount, 0);

  const wrongNetwork = makeClient({
    trx: { getBlockByNumber: async () => ({ blockID: 'wrong-network' }) },
  });
  await assert.rejects(
    sendTronTransfer(wallet, sourceAddress, recipientAddress, '0.5', 0n, wrongNetwork.client),
    /n’est pas TRON Mainnet/,
  );
  assert.equal(wrongNetwork.broadcastCount, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Transaction } from '@solana/web3.js';
import {
  deriveSolanaKeypair,
  deriveSolanaWalletAddress,
  estimateSolanaTransfer,
  formatSolUnits,
  getSolanaBalance,
  isValidSolanaAddress,
  sendSolanaTransfer,
  withSolanaConnection,
  SOLANA_DERIVATION_PATH,
  SOLANA_MAINNET,
} from '../src/shared/solana-wallet.js';

const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const wallet = { mnemonic: { phrase } };
const recipient = '11111111111111111111111111111111';

function connection(overrides = {}) {
  return {
    getGenesisHash: async () => SOLANA_MAINNET.genesisHash,
    getBalance: async () => 1_000_000_000n,
    getLatestBlockhash: async () => ({
      blockhash: '11111111111111111111111111111111',
      lastValidBlockHeight: 123n,
    }),
    getFeeForMessage: async () => ({ value: 5_000n }),
    sendRawTransaction: async () => 'solana-test-signature',
    confirmTransaction: async () => ({ value: { err: null } }),
    ...overrides,
  };
}

test('derives the first Solana account locally from the wallet recovery phrase', async () => {
  assert.equal(SOLANA_DERIVATION_PATH, "m/44'/501'/0'/0'");
  const keypair = await deriveSolanaKeypair(wallet);
  const address = await deriveSolanaWalletAddress(phrase);

  assert.equal(keypair.address, address);
  assert.equal(address, 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
  assert.equal(isValidSolanaAddress(address), true);
  await assert.rejects(
    deriveSolanaWalletAddress({ mnemonic: null }),
    /phrase BIP-39 valide/,
  );
});

test('reads exact SOL balances only from the verified Mainnet RPC', async () => {
  const address = await deriveSolanaWalletAddress(wallet);
  assert.equal(await getSolanaBalance(address, connection()), 1_000_000_000n);
  assert.equal(formatSolUnits(1_234_567_890n), '1.23456789');
  await assert.rejects(
    getSolanaBalance(address, connection({ getGenesisHash: async () => 'devnet' })),
    /n’est pas Solana Mainnet/,
  );
});

test('falls back to another verified Mainnet RPC when the primary endpoint returns HTTP 403', async () => {
  const visited = [];
  const blockedRpc = connection({
    getGenesisHash: async () => {
      visited.push('blocked');
      throw new Error('HTTP error (403)');
    },
  });
  const mainnetRpc = connection({
    getGenesisHash: async () => {
      visited.push('fallback');
      return SOLANA_MAINNET.genesisHash;
    },
  });
  const balance = await withSolanaConnection(
    null,
    (activeConnection) => activeConnection.getBalance(),
    [blockedRpc, mainnetRpc],
  );
  assert.equal(balance, 1_000_000_000n);
  assert.deepEqual(visited, ['blocked', 'fallback']);
});

test('estimates native SOL fees and rejects insufficient funds or invalid amounts', async () => {
  const address = await deriveSolanaWalletAddress(wallet);
  const estimate = await estimateSolanaTransfer(address, recipient, '0.5', connection());
  assert.deepEqual(estimate, { amount: 500_000_000n, fee: 5_000n });
  await assert.rejects(
    estimateSolanaTransfer(address, recipient, '0.5', connection({ getBalance: async () => 500_000_000 })),
    /Solde SOL insuffisant/,
  );
  await assert.rejects(
    estimateSolanaTransfer(address, recipient, '0.0000000001', connection()),
    /au maximum 9 décimales/,
  );
  await assert.rejects(
    estimateSolanaTransfer(address, recipient, '0.5', connection({
      getFeeForMessage: async () => ({ value: null }),
    })),
    /frais SOL/,
  );
});

test('signs locally, verifies the source account and transaction before broadcasting', async () => {
  const address = await deriveSolanaWalletAddress(wallet);
  let broadcastBytes;
  const rpc = connection({
    sendRawTransaction: async (bytes) => {
      broadcastBytes = bytes;
      return 'solana-test-signature';
    },
  });
  const result = await sendSolanaTransfer(wallet, address, recipient, '0.5', 5_000n, rpc);

  assert.equal(result.hash, 'solana-test-signature');
  assert.equal(result.fee, 5_000n);
  assert.ok(broadcastBytes instanceof Uint8Array);
  const signedTransaction = await Transaction.from(broadcastBytes);
  assert.equal(await signedTransaction.verifySignatures(), true);
  assert.equal(signedTransaction.feePayer.toBase58(), address);

  let broadcastAttempted = false;
  await assert.rejects(
    sendSolanaTransfer(wallet, recipient, address, '0.5', 5_000n, connection({
      sendRawTransaction: async () => {
        broadcastAttempted = true;
        throw new Error('A changed source account must not be broadcast.');
      },
    })),
    /wallet local a changé/,
  );
  assert.equal(broadcastAttempted, false);
});

test('does not broadcast when the reviewed Solana fee has changed', async () => {
  const address = await deriveSolanaWalletAddress(wallet);
  let broadcastAttempted = false;
  await assert.rejects(
    sendSolanaTransfer(wallet, address, recipient, '0.5', 5_000n, connection({
      getFeeForMessage: async () => ({ value: 6_000 }),
      sendRawTransaction: async () => {
        broadcastAttempted = true;
        throw new Error('A changed fee must not be broadcast.');
      },
    })),
    /frais SOL ont changé/,
  );
  assert.equal(broadcastAttempted, false);
});

test('reports a SOL transaction rejected by Mainnet confirmation', async () => {
  const address = await deriveSolanaWalletAddress(wallet);
  await assert.rejects(
    sendSolanaTransfer(wallet, address, recipient, '0.5', 5_000n, connection({
      confirmTransaction: async () => ({ value: { err: { InstructionError: [0, 'InvalidAccountData'] } } }),
    })),
    /a été rejetée par le réseau/,
  );
});

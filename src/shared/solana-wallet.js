import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha512.js';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from '@solana/web3.js';
import { formatUnits, getBytes, Mnemonic } from 'ethers';
import { parseAssetTransferAmount } from './transfer-amount.js';

const buildEnvironment = import.meta.env || {};

export const SOLANA_MAINNET = {
  name: 'Solana Mainnet',
  rpcUrl: buildEnvironment.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com',
  explorerUrl: 'https://solscan.io',
  genesisHash: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
};

export const SOLANA_DERIVATION_PATH = "m/44'/501'/0'/0'";

const SOLANA_COMMITMENT = 'confirmed';
const solanaConnections = [...new Set([
  SOLANA_MAINNET.rpcUrl,
  'https://api.mainnet-beta.solana.com',
])].map((rpcUrl) => new Connection(rpcUrl, SOLANA_COMMITMENT));
const ED25519_SEED_LABEL = new TextEncoder().encode('ed25519 seed');
const HARDENED_OFFSET = 0x80000000;

function getPublicKey(value, label) {
  try {
    return value instanceof PublicKey ? value : new PublicKey(value);
  } catch {
    throw new Error(`${label} n’est pas une adresse Solana valide.`);
  }
}

function getMnemonic(walletOrPhrase) {
  const phrase = typeof walletOrPhrase === 'string'
    ? walletOrPhrase
    : walletOrPhrase?.mnemonic?.phrase;
  if (typeof phrase !== 'string' || !Mnemonic.isValidMnemonic(phrase)) {
    throw new Error('Déverrouillez un wallet local créé ou importé avec une phrase BIP-39 valide pour dériver votre adresse Solana.');
  }
  return phrase;
}

function deriveEd25519PathSeed(seed, path) {
  const segments = path.split('/');
  if (segments[0] !== 'm' || segments.length < 2) {
    throw new Error('Le chemin de dérivation Solana est invalide.');
  }

  let node = hmac(sha512, ED25519_SEED_LABEL, seed);
  let privateKey = node.slice(0, 32);
  let chainCode = node.slice(32);
  node.fill(0);

  try {
    for (const segment of segments.slice(1)) {
      const match = /^(\d+)'$/.exec(segment);
      if (!match) throw new Error('Le chemin Solana doit utiliser uniquement des niveaux Ed25519 durcis.');
      const index = Number(match[1]);
      if (!Number.isSafeInteger(index) || index >= HARDENED_OFFSET) {
        throw new Error('Le chemin de dérivation Solana contient un index invalide.');
      }

      const data = new Uint8Array(37);
      data[0] = 0;
      data.set(privateKey, 1);
      new DataView(data.buffer).setUint32(33, index + HARDENED_OFFSET, false);
      node = hmac(sha512, chainCode, data);
      data.fill(0);
      privateKey.fill(0);
      chainCode.fill(0);
      privateKey = node.slice(0, 32);
      chainCode = node.slice(32);
      node.fill(0);
    }

    return privateKey;
  } finally {
    chainCode.fill(0);
  }
}

export async function deriveSolanaKeypair(walletOrPhrase) {
  const mnemonic = getMnemonic(walletOrPhrase);
  const mnemonicSeed = getBytes(Mnemonic.fromPhrase(mnemonic).computeSeed());
  let privateSeed;
  try {
    privateSeed = deriveEd25519PathSeed(mnemonicSeed, SOLANA_DERIVATION_PATH);
  } finally {
    mnemonicSeed.fill(0);
  }

  try {
    return await Keypair.fromSeed(privateSeed);
  } finally {
    privateSeed.fill(0);
  }
}

export async function deriveSolanaWalletAddress(walletOrPhrase) {
  const keypair = await deriveSolanaKeypair(walletOrPhrase);
  return keypair.address;
}

async function assertSolanaMainnet(connection) {
  const genesisHash = await connection.getGenesisHash();
  if (genesisHash !== SOLANA_MAINNET.genesisHash) {
    throw new Error('Le RPC sélectionné n’est pas Solana Mainnet. Aucun solde ni transfert n’a été utilisé.');
  }
}

function isRetryableRpcError(error) {
  const message = error?.message || String(error);
  return /(?:\b403\b|\b408\b|\b429\b|\b5\d{2}\b|fetch failed|failed to fetch|network|timeout|timed out|connection|socket|service unavailable)/i
    .test(message);
}

function toNonNegativeBigInt(value) {
  if (typeof value === 'bigint') return value >= 0n ? value : null;
  if (Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return null;
}

export async function withSolanaConnection(
  connection,
  action,
  fallbackConnections = solanaConnections,
) {
  const connections = connection ? [connection] : fallbackConnections;
  let lastError;
  for (let index = 0; index < connections.length; index += 1) {
    try {
      await assertSolanaMainnet(connections[index]);
      return await action(connections[index]);
    } catch (error) {
      if (connection || !isRetryableRpcError(error) || index === connections.length - 1) {
        throw error;
      }
      lastError = error;
    }
  }
  throw lastError || new Error('Aucun RPC Solana Mainnet n’est configuré.');
}

function parseSolAmount(amount) {
  const lamports = parseAssetTransferAmount(amount, 9, 'SOL');
  if (lamports > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Le montant SOL dépasse la précision prise en charge par le SDK.');
  }
  return lamports;
}

function hasSameMessage(expectedMessage, transaction) {
  const actualMessage = transaction.serializeMessage();
  return expectedMessage.length === actualMessage.length
    && expectedMessage.every((byte, index) => byte === actualMessage[index]);
}

function formatLamports(lamports) {
  return formatUnits(lamports, 9);
}

async function createTransferDetails(fromAddress, recipientAddress, amount, connection) {
  const from = getPublicKey(fromAddress, 'L’adresse locale SOL');
  const to = getPublicKey(recipientAddress, 'Le destinataire');
  const lamports = parseSolAmount(amount);
  return withSolanaConnection(connection, async (activeConnection) => {
    const { blockhash, lastValidBlockHeight: rawLastValidBlockHeight } =
      await activeConnection.getLatestBlockhash(SOLANA_COMMITMENT);
    const lastValidBlockHeight = toNonNegativeBigInt(rawLastValidBlockHeight);
    if (typeof blockhash !== 'string' || lastValidBlockHeight === null) {
      throw new Error('Solana Mainnet a renvoyé un blockhash invalide.');
    }

    const transaction = new Transaction({
      feePayer: from,
      recentBlockhash: blockhash,
    }).add(SystemProgram.transfer({
      fromPubkey: from,
      toPubkey: to,
      lamports: Number(lamports),
    }));
    const feeResult = await activeConnection.getFeeForMessage(
      transaction.compileMessage(),
      SOLANA_COMMITMENT,
    );
    const fee = toNonNegativeBigInt(feeResult?.value);
    if (fee === null) {
      throw new Error('Impossible d’obtenir une estimation valide des frais SOL.');
    }

    const balance = toNonNegativeBigInt(
      await activeConnection.getBalance(from, SOLANA_COMMITMENT),
    );
    if (balance === null) {
      throw new Error('Solana Mainnet a renvoyé un solde SOL invalide.');
    }
    if (balance < lamports + fee) {
      throw new Error('Solde SOL insuffisant pour couvrir le montant et les frais estimés.');
    }

    return {
      transaction,
      connection: activeConnection,
      message: transaction.serializeMessage(),
      blockhash,
      lastValidBlockHeight,
      amount: lamports,
      fee,
    };
  });
}

export function isValidSolanaAddress(address) {
  try {
    return new PublicKey(address).toBase58() === address;
  } catch {
    return false;
  }
}

export function formatSolUnits(lamports) {
  return formatLamports(BigInt(lamports));
}

export async function getSolanaBalance(address, connection) {
  const owner = getPublicKey(address, 'L’adresse locale SOL');
  return withSolanaConnection(connection, async (activeConnection) => {
    const lamports = toNonNegativeBigInt(
      await activeConnection.getBalance(owner, SOLANA_COMMITMENT),
    );
    if (lamports === null) {
      throw new Error('Solana Mainnet a renvoyé un solde SOL invalide.');
    }
    return lamports;
  });
}

export async function estimateSolanaTransfer(
  fromAddress,
  recipientAddress,
  amount,
  connection,
) {
  const details = await createTransferDetails(
    fromAddress,
    recipientAddress,
    amount,
    connection,
  );
  return { fee: details.fee, amount: details.amount };
}

export async function sendSolanaTransfer(
  wallet,
  fromAddress,
  recipientAddress,
  amount,
  expectedFee,
  connection,
) {
  const from = getPublicKey(fromAddress, 'L’adresse locale SOL');
  const keypair = await deriveSolanaKeypair(wallet);
  if (!keypair.publicKey.equals(from)) {
    throw new Error('Le wallet local a changé depuis la préparation du transfert SOL. Préparez-le à nouveau.');
  }

  const details = await createTransferDetails(
    from.toBase58(),
    recipientAddress,
    amount,
    connection,
  );
  if (expectedFee !== undefined && BigInt(expectedFee) !== details.fee) {
    throw new Error('Les frais SOL ont changé depuis la préparation du transfert. Vérifiez à nouveau les détails.');
  }
  await details.transaction.sign(keypair);
  if (!hasSameMessage(details.message, details.transaction)) {
    throw new Error('Les détails de la transaction SOL ont changé pendant la signature.');
  }
  if (!await details.transaction.verifySignatures()) {
    throw new Error('La signature locale de la transaction SOL est invalide.');
  }

  const signedBytes = await details.transaction.serialize();
  const signature = await details.connection.sendRawTransaction(
    signedBytes,
    { preflightCommitment: SOLANA_COMMITMENT },
  );
  if (typeof signature !== 'string' || !signature) {
    throw new Error('Solana Mainnet n’a pas renvoyé de signature de transaction valide.');
  }

  const confirmation = await details.connection.confirmTransaction({
    signature,
    blockhash: details.blockhash,
    lastValidBlockHeight: details.lastValidBlockHeight,
  }, SOLANA_COMMITMENT);
  if (confirmation?.value?.err) {
    throw new Error(`La transaction SOL ${signature} a été rejetée par le réseau.`);
  }

  return { hash: signature, fee: details.fee };
}

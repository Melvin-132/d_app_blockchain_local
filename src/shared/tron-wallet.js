import { formatUnits, HDNodeWallet, Mnemonic } from 'ethers';
import { TronWeb } from 'tronweb';
import {
  ecRecover,
  signTransaction,
  txCheck,
} from 'tronweb/utils';
import { parseAssetTransferAmount } from './transfer-amount.js';

const buildEnvironment = import.meta.env || {};

export const TRON_MAINNET = {
  name: 'TRON Mainnet',
  rpcUrl: buildEnvironment.VITE_TRON_RPC_URL || 'https://tron-rpc.publicnode.com',
  explorerUrl: 'https://tronscan.org/#',
  genesisBlockId: '00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc',
};

export const TRON_DERIVATION_PATH = "m/44'/195'/0'/0/0";

const tronClients = [...new Set([
  TRON_MAINNET.rpcUrl,
  'https://api.trongrid.io',
])].map((fullHost) => {
  const client = new TronWeb({ fullHost });
  client.trx.int64AsString = true;
  return client;
});

function getMnemonic(walletOrPhrase) {
  const phrase = typeof walletOrPhrase === 'string'
    ? walletOrPhrase
    : walletOrPhrase?.mnemonic?.phrase;
  if (typeof phrase !== 'string' || !Mnemonic.isValidMnemonic(phrase)) {
    throw new Error('Déverrouillez un wallet local créé ou importé avec une phrase BIP-39 valide pour dériver votre adresse TRX.');
  }
  return phrase;
}

function deriveTronKey(walletOrPhrase) {
  const phrase = getMnemonic(walletOrPhrase);
  return HDNodeWallet.fromPhrase(phrase, '', TRON_DERIVATION_PATH);
}

function toNonNegativeBigInt(value, label) {
  if (typeof value === 'bigint' && value >= 0n) return value;
  if (Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  throw new Error(`Le RPC TRON a renvoyé une valeur ${label} invalide.`);
}

function getResourceValue(resources, field) {
  if (!resources || typeof resources !== 'object') {
    throw new Error('Le RPC TRON n’a pas renvoyé les ressources nécessaires à l’estimation.');
  }
  if (resources[field] === undefined) return 0n;
  return toNonNegativeBigInt(resources[field], field);
}

function getChainParameter(parameters, key) {
  const parameter = parameters.find((item) => item?.key === key);
  if (!parameter) return null;
  return toNonNegativeBigInt(parameter.value, key);
}

function isRetryableRpcError(error) {
  return /(?:\b403\b|\b408\b|\b429\b|\b5\d{2}\b|fetch failed|failed to fetch|network|timeout|timed out|connection|socket|service unavailable)/i
    .test(error?.message || String(error));
}

async function assertTronMainnet(client) {
  const block = await client.trx.getBlockByNumber(0);
  if (block?.blockID?.toLowerCase() !== TRON_MAINNET.genesisBlockId) {
    throw new Error('Le RPC sélectionné n’est pas TRON Mainnet. Aucun solde ni transfert n’a été utilisé.');
  }
}

export async function withTronClient(client, action, fallbackClients = tronClients) {
  const clients = client ? [client] : fallbackClients;
  let lastError;
  for (let index = 0; index < clients.length; index += 1) {
    try {
      await assertTronMainnet(clients[index]);
      return await action(clients[index]);
    } catch (error) {
      if (client || !isRetryableRpcError(error) || index === clients.length - 1) {
        throw error;
      }
      lastError = error;
    }
  }
  throw lastError || new Error('Aucun RPC TRON Mainnet n’est configuré.');
}

function parseTronAmount(amount) {
  const sun = parseAssetTransferAmount(amount, 6, 'TRX');
  if (sun > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Le montant TRX dépasse la précision prise en charge par le SDK.');
  }
  return sun;
}

function getTransactionTransfer(transaction, client, fromAddress, toAddress, amount) {
  if (!transaction || !Array.isArray(transaction.raw_data?.contract)
    || transaction.raw_data.contract.length !== 1
    || transaction.raw_data.contract[0]?.type !== 'TransferContract'
    || !txCheck(transaction)) {
    throw new Error('Le RPC TRON a renvoyé une transaction de transfert invalide.');
  }

  const value = transaction.raw_data.contract[0].parameter?.value;
  const source = client.address.toHex(fromAddress).replace(/^0x/i, '').toLowerCase();
  const recipient = client.address.toHex(toAddress).replace(/^0x/i, '').toLowerCase();
  const actualSource = String(value?.owner_address || '').replace(/^0x/i, '').toLowerCase();
  const actualRecipient = String(value?.to_address || '').replace(/^0x/i, '').toLowerCase();
  const actualAmount = toNonNegativeBigInt(value?.amount, 'montant de transaction');
  if (actualSource !== source || actualRecipient !== recipient || actualAmount !== amount) {
    throw new Error('La transaction préparée ne correspond pas exactement à l’adresse et au montant révisés.');
  }
}

async function createTransferDetails(client, fromAddress, toAddress, amount) {
  if (!isValidTronAddress(fromAddress)) {
    throw new Error('L’adresse locale TRX n’est pas valide.');
  }
  if (!isValidTronAddress(toAddress)) {
    throw new Error('Saisissez une adresse TRON Mainnet valide.');
  }

  const sun = parseTronAmount(amount);
  const transaction = await client.transactionBuilder.sendTrx(
    toAddress,
    Number(sun),
    fromAddress,
  );
  getTransactionTransfer(transaction, client, fromAddress, toAddress, sun);

  const [resources, chainParameters, recipientAccount, balance] = await Promise.all([
    client.trx.getAccountResources(fromAddress),
    client.trx.getChainParameters(),
    client.trx.getAccount(toAddress),
    client.trx.getBalance(fromAddress),
  ]);
  if (!Array.isArray(chainParameters)) {
    throw new Error('Le RPC TRON a renvoyé des paramètres de frais invalides.');
  }

  const transactionFee = getChainParameter(chainParameters, 'getTransactionFee');
  if (transactionFee === null) {
    throw new Error('Le RPC TRON n’a pas renvoyé le coût Mainnet de la bande passante.');
  }

  const freeLimit = getResourceValue(resources, 'freeNetLimit');
  const freeUsed = getResourceValue(resources, 'freeNetUsed');
  const stakedBandwidthLimit = getResourceValue(resources, 'NetLimit');
  const stakedBandwidthUsed = getResourceValue(resources, 'NetUsed');
  const freeBandwidth = freeLimit > freeUsed
    ? freeLimit - freeUsed
    : 0n;
  const stakedBandwidth = stakedBandwidthLimit > stakedBandwidthUsed
    ? stakedBandwidthLimit - stakedBandwidthUsed
    : 0n;
  const rawDataLength = transaction.raw_data_hex.length / 2;
  const transactionBandwidth = BigInt(rawDataLength + 69);
  const availableBandwidth = freeBandwidth + stakedBandwidth;
  const paidBandwidth = transactionBandwidth > availableBandwidth
    ? transactionBandwidth - availableBandwidth
    : 0n;
  let fee = paidBandwidth * transactionFee;

  if (!recipientAccount || Object.keys(recipientAccount).length === 0) {
    const accountCreationFee = getChainParameter(
      chainParameters,
      'getCreateNewAccountFeeInSystemContract',
    );
    if (accountCreationFee === null) {
      throw new Error('Le RPC TRON n’a pas renvoyé le coût Mainnet d’activation du compte destinataire.');
    }
    fee += accountCreationFee;
  }

  const balanceSun = toNonNegativeBigInt(balance, 'solde');
  if (balanceSun < sun + fee) {
    throw new Error('Solde TRX insuffisant pour couvrir le montant, les frais réseau et l’activation éventuelle.');
  }

  return { transaction, amount: sun, fee };
}

export function hasValidTronWalletMnemonic(walletOrPhrase) {
  try {
    getMnemonic(walletOrPhrase);
    return true;
  } catch {
    return false;
  }
}

export function deriveTronWalletAddress(walletOrPhrase) {
  const derivedWallet = deriveTronKey(walletOrPhrase);
  const address = TronWeb.address.fromPrivateKey(derivedWallet.privateKey.slice(2));
  if (typeof address !== 'string') {
    throw new Error('Impossible de dériver une adresse TRX depuis le wallet local.');
  }
  return address;
}

export function isValidTronAddress(address) {
  return typeof address === 'string'
    && address.length === 34
    && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)
    && TronWeb.isAddress(address);
}

export function formatTronUnits(sun) {
  return formatUnits(BigInt(sun), 6);
}

export async function getTronBalance(address, client) {
  if (!isValidTronAddress(address)) {
    throw new Error('L’adresse locale TRX n’est pas valide.');
  }
  return withTronClient(client, async (activeClient) => (
    toNonNegativeBigInt(await activeClient.trx.getBalance(address), 'solde TRX')
  ));
}

export async function estimateTronTransfer(
  fromAddress,
  toAddress,
  amount,
  client,
) {
  return withTronClient(client, async (activeClient) => {
    const details = await createTransferDetails(
      activeClient,
      fromAddress,
      toAddress,
      amount,
    );
    return { amount: details.amount, fee: details.fee };
  });
}

export async function sendTronTransfer(
  wallet,
  fromAddress,
  toAddress,
  amount,
  reviewedFee,
  client,
) {
  const derivedWallet = deriveTronKey(wallet);
  const derivedAddress = TronWeb.address.fromPrivateKey(derivedWallet.privateKey.slice(2));
  if (derivedAddress?.toLowerCase() !== fromAddress.toLowerCase()) {
    throw new Error('L’adresse source TRX ne correspond pas au wallet local déverrouillé. Aucun transfert n’a été diffusé.');
  }

  const details = await withTronClient(client, async (activeClient) => ({
    client: activeClient,
    ...(await createTransferDetails(activeClient, fromAddress, toAddress, amount)),
  }));
  if (details.fee !== toNonNegativeBigInt(reviewedFee, 'frais révisés')) {
    throw new Error('Les frais TRX ont changé depuis la prévisualisation. Révisez le nouveau montant avant de réessayer.');
  }

  const signedTransaction = signTransaction(
    derivedWallet.privateKey.slice(2),
    details.transaction,
  );
  if (!txCheck(signedTransaction)
    || signedTransaction.signature?.length !== 1
    || ecRecover(signedTransaction.txID, signedTransaction.signature[0]).toLowerCase()
      !== details.client.address.toHex(fromAddress).replace(/^0x/i, '').toLowerCase()) {
    throw new Error('La signature locale TRX ne correspond pas à la transaction révisée. Aucun transfert n’a été diffusé.');
  }

  let result;
  try {
    result = await details.client.trx.sendRawTransaction(signedTransaction);
  } catch (broadcastError) {
    throw new Error(`La réponse du RPC TRON est incertaine après la diffusion. Vérifiez le hash ${signedTransaction.txID} avant tout nouvel essai : ${broadcastError.message || 'erreur réseau'}`);
  }
  if (result?.result !== true) {
    throw new Error(`TRON Mainnet a refusé la transaction${result?.code ? ` (${result.code})` : ''}. ${result?.message || ''}`.trim());
  }

  return {
    hash: signedTransaction.txID,
    amount: details.amount,
    fee: details.fee,
  };
}

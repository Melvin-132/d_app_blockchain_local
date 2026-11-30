import * as bitcoin from 'bitcoinjs-lib';
import { BIP32Factory } from 'bip32';
import ecc from '@bitcoinerlab/secp256k1';
import { ECPairFactory } from 'ecpair';
import { getBytes, Mnemonic } from 'ethers';

bitcoin.initEccLib(ecc);

const bip32 = BIP32Factory(ecc);
const ECPair = ECPairFactory(ecc);
const BITCOIN_API = 'https://blockstream.info/api';
const BLOCKCYPHER_API = 'https://api.blockcypher.com/v1/doge/main';
const buildEnvironment = import.meta.env || {};
const DOGECOIN_BROADCAST_ENDPOINT = new URL(
  '/api/dogecoin/broadcast',
  buildEnvironment.VITE_STOCK_QUOTES_URL || 'https://clayde-stock-quotes.kwwmelvin.workers.dev',
).toString();
const SATOSHIS_PER_BTC = 100_000_000n;
const DUFFS_PER_DOGE = 100_000_000n;
const BITCOIN_DUST_LIMIT = 546n;
const DOGECOIN_DUST_LIMIT = DUFFS_PER_DOGE;
const MAX_UTXOS = 100;
const DOGECOIN_NETWORK = {
  messagePrefix: '\x19Dogecoin Signed Message:\n',
  bech32: 'doge',
  bip32: { public: 0x02facafd, private: 0x02fac398 },
  pubKeyHash: 0x1e,
  scriptHash: 0x16,
  wif: 0x9e,
};

function getAssetConfig(symbol) {
  if (symbol === 'BTC') {
    return {
      decimals: 8,
      dustLimit: BITCOIN_DUST_LIMIT,
      network: bitcoin.networks.bitcoin,
      receivePath: "m/84'/0'/0'/0/0",
      changePath: "m/84'/0'/0'/1/0",
      addressType: 'p2wpkh',
    };
  }
  if (symbol === 'DOGE') {
    return {
      decimals: 8,
      dustLimit: DOGECOIN_DUST_LIMIT,
      network: DOGECOIN_NETWORK,
      receivePath: "m/44'/3'/0'/0/0",
      changePath: "m/44'/3'/0'/1/0",
      addressType: 'p2pkh',
    };
  }
  throw new Error(`Le réseau UTXO ${symbol} n’est pas pris en charge.`);
}

export function hasValidUtxoWalletMnemonic(walletOrPhrase) {
  const phrase = typeof walletOrPhrase === 'string'
    ? walletOrPhrase
    : walletOrPhrase?.mnemonic?.phrase;
  return typeof phrase === 'string' && Mnemonic.isValidMnemonic(phrase);
}

function getMnemonic(walletOrPhrase) {
  if (!hasValidUtxoWalletMnemonic(walletOrPhrase)) {
    throw new Error('Déverrouillez un wallet local créé ou importé avec une phrase de récupération valide pour dériver cette adresse.');
  }
  return typeof walletOrPhrase === 'string'
    ? walletOrPhrase
    : walletOrPhrase.mnemonic.phrase;
}

function deriveNode(walletOrPhrase, path, symbol) {
  const mnemonic = getMnemonic(walletOrPhrase);
  const seed = getBytes(Mnemonic.fromPhrase(mnemonic).computeSeed());
  let root;
  try {
    root = bip32.fromSeed(seed, getAssetConfig(symbol).network);
    return root.derivePath(path);
  } finally {
    seed.fill(0);
    root?.privateKey?.fill(0);
  }
}

function getPayment(node, symbol) {
  const { addressType, network } = getAssetConfig(symbol);
  return bitcoin.payments[addressType]({
    pubkey: Uint8Array.from(node.publicKey),
    network,
  });
}

export function deriveUtxoWalletAddresses(walletOrPhrase, symbol) {
  const { receivePath, changePath } = getAssetConfig(symbol);
  const receiveNode = deriveNode(walletOrPhrase, receivePath, symbol);
  const changeNode = deriveNode(walletOrPhrase, changePath, symbol);
  try {
    const receive = getPayment(receiveNode, symbol).address;
    const change = getPayment(changeNode, symbol).address;
    if (!receive || !change) throw new Error('Impossible de dériver les adresses du portefeuille.');
    return { receive, change };
  } finally {
    receiveNode.privateKey?.fill(0);
    changeNode.privateKey?.fill(0);
  }
}

export function deriveUtxoWalletAddress(walletOrPhrase, symbol) {
  return deriveUtxoWalletAddresses(walletOrPhrase, symbol).receive;
}

export function isValidUtxoAddress(address, symbol) {
  try {
    if (typeof address !== 'string' || !address.trim()) return false;
    bitcoin.address.toOutputScript(address.trim(), getAssetConfig(symbol).network);
    return true;
  } catch {
    return false;
  }
}

export function getUtxoAddressScript(address, symbol) {
  try {
    return bitcoin.address.toOutputScript(address.trim(), getAssetConfig(symbol).network);
  } catch {
    throw new Error(`Adresse ${symbol} invalide ou appartenant à un autre réseau.`);
  }
}

export function parseUtxoAmount(amount, symbol) {
  const { decimals } = getAssetConfig(symbol);
  const text = String(amount).trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(text)) {
    throw new Error(`Saisissez un montant ${symbol} valide avec au maximum 8 décimales.`);
  }
  const [whole, fraction = ''] = text.split('.');
  const units = BigInt(whole) * (10n ** BigInt(decimals))
    + BigInt(fraction.padEnd(decimals, '0'));
  if (units <= 0n) throw new Error('Le montant doit être supérieur à zéro.');
  if (units < getAssetConfig(symbol).dustLimit) {
    throw new Error(`Le montant est inférieur au minimum de transfert du réseau ${symbol}.`);
  }
  return units;
}

export function formatUtxoUnits(value, maximumFractionDigits = 8) {
  const units = BigInt(value);
  const whole = units / SATOSHIS_PER_BTC;
  const fraction = (units % SATOSHIS_PER_BTC).toString().padStart(8, '0')
    .slice(0, maximumFractionDigits).replace(/0+$/, '');
  const groupedWhole = whole.toLocaleString('fr-FR');
  return `${groupedWhole}${fraction ? `,${fraction}` : ''}`;
}

function formatAmount(value, symbol) {
  return `${formatUtxoUnits(value)} ${symbol}`;
}

function formatFeeRate(rate, providerName) {
  const parsed = Number(rate);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${providerName} n’a pas fourni un taux de frais réseau valide.`);
  }
  return parsed;
}

async function fetchResponse(url, options = {}, providerName) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      ...options,
      headers: { Accept: 'application/json', ...options.headers },
      signal: controller.signal,
    });
    const body = await response.text();
    if (!response.ok) {
      const detail = body.slice(0, 240);
      throw new Error(`${providerName} a répondu HTTP ${response.status}${detail ? ` : ${detail}` : '.'}`);
    }
    return { response, body };
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`${providerName} ne répond pas. Réessayez dans quelques instants.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, options, providerName) {
  const { body } = await fetchResponse(url, options, providerName);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${providerName} a renvoyé une réponse JSON invalide.`);
  }
}

async function getBitcoinFeeRate() {
  const estimates = await fetchJson(`${BITCOIN_API}/fee-estimates`, undefined, 'Blockstream');
  return Math.max(
    1,
    formatFeeRate(estimates['3'] ?? estimates['6'] ?? estimates['1'], 'Blockstream'),
  );
}

async function getBitcoinUtxos(address) {
  const utxos = await fetchJson(
    `${BITCOIN_API}/address/${encodeURIComponent(address)}/utxo`,
    undefined,
    'Blockstream',
  );
  if (!Array.isArray(utxos)) throw new Error('Blockstream a renvoyé une liste UTXO invalide.');
  return utxos
    .filter((utxo) => utxo?.status?.confirmed)
    .map((utxo) => {
      if (!/^[a-fA-F0-9]{64}$/.test(utxo.txid)
        || !Number.isSafeInteger(utxo.vout) || utxo.vout < 0
        || !Number.isSafeInteger(utxo.value) || utxo.value <= 0) {
        throw new Error('Blockstream a renvoyé une sortie Bitcoin invalide.');
      }
      return { txid: utxo.txid, vout: utxo.vout, value: BigInt(utxo.value) };
    })
    .sort((first, second) => first.value === second.value ? 0 : first.value > second.value ? -1 : 1)
    .slice(0, MAX_UTXOS);
}

async function getDogecoinSummary(address) {
  const summary = await fetchJson(
    `${BLOCKCYPHER_API}/addrs/${encodeURIComponent(address)}?unspentOnly=true`,
    undefined,
    'BlockCypher',
  );
  if (!summary || !Number.isSafeInteger(summary.balance) || summary.balance < 0
    || !Array.isArray(summary.txrefs || [])) {
    throw new Error('BlockCypher a renvoyé un solde Dogecoin invalide.');
  }
  const utxos = (summary.txrefs || [])
    .filter((utxo) => Number.isSafeInteger(utxo.confirmations) && utxo.confirmations > 0)
    .map((utxo) => {
      if (!/^[a-fA-F0-9]{64}$/.test(utxo.tx_hash)
        || !Number.isSafeInteger(utxo.tx_output_n) || utxo.tx_output_n < 0
        || !Number.isSafeInteger(utxo.value) || utxo.value <= 0) {
        throw new Error('BlockCypher a renvoyé une sortie Dogecoin invalide.');
      }
      return {
        txid: utxo.tx_hash,
        vout: utxo.tx_output_n,
        value: BigInt(utxo.value),
      };
    })
    .sort((first, second) => first.value === second.value ? 0 : first.value > second.value ? -1 : 1)
    .slice(0, MAX_UTXOS);
  return { balance: BigInt(summary.balance), utxos };
}

async function getDogecoinFeeRate() {
  const chain = await fetchJson(BLOCKCYPHER_API, undefined, 'BlockCypher');
  const feePerKilobyte = formatFeeRate(chain.medium_fee_per_kb, 'BlockCypher');
  return Math.max(1, Math.ceil(feePerKilobyte / 1000));
}

async function getConfirmedUtxos(symbol, address) {
  if (symbol === 'BTC') return getBitcoinUtxos(address);
  if (symbol === 'DOGE') return (await getDogecoinSummary(address)).utxos;
  throw new Error(`Le réseau UTXO ${symbol} n’est pas pris en charge.`);
}

function estimateVirtualSize(symbol, inputCount, outputCount) {
  if (symbol === 'BTC') return 11 + inputCount * 69 + outputCount * 31;
  return 10 + inputCount * 150 + outputCount * 34;
}

function selectUtxos(utxos, amount, feeRate, symbol) {
  const dustLimit = getAssetConfig(symbol).dustLimit;
  const sorted = [...utxos].sort((first, second) => (
    first.value === second.value ? 0 : first.value > second.value ? -1 : 1
  ));
  let total = 0n;
  const selected = [];
  for (const utxo of sorted) {
    selected.push(utxo);
    total += utxo.value;
    const noChangeFee = BigInt(Math.ceil(estimateVirtualSize(symbol, selected.length, 1) * feeRate));
    if (total < amount + noChangeFee) continue;

    const withChangeFee = BigInt(Math.ceil(estimateVirtualSize(symbol, selected.length, 2) * feeRate));
    const change = total - amount - withChangeFee;
    if (change >= dustLimit) {
      return { utxos: selected, total, fee: withChangeFee, change };
    }
    return { utxos: selected, total, fee: total - amount, change: 0n };
  }
  throw new Error(`Solde ${symbol} insuffisant pour couvrir le montant et les frais réseau.`);
}

async function getTransferPlan(wallet, symbol, recipient, amount) {
  if (!isValidUtxoAddress(recipient, symbol)) {
    throw new Error(`Adresse ${symbol} invalide ou appartenant à un autre réseau.`);
  }
  const value = parseUtxoAmount(amount, symbol);
  const { receive, change } = deriveUtxoWalletAddresses(wallet, symbol);
  const [utxos, feeRate] = await Promise.all([
    getConfirmedUtxos(symbol, receive),
    symbol === 'BTC' ? getBitcoinFeeRate() : getDogecoinFeeRate(),
  ]);
  if (!utxos.length) throw new Error(`Aucun solde confirmé disponible sur cette adresse ${symbol}.`);
  const selection = selectUtxos(utxos, value, feeRate, symbol);
  return {
    symbol,
    recipient: recipient.trim(),
    value,
    receive,
    changeAddress: change,
    feeRate,
    ...selection,
  };
}

async function fetchDogecoinPreviousTransactions(utxos, expectedScript) {
  return Promise.all(utxos.map(async (utxo) => {
    const url = `${BLOCKCYPHER_API}/txs/${utxo.txid}?includeHex=true`;
    const transaction = await fetchJson(url, undefined, 'BlockCypher');
    if (typeof transaction.hex !== 'string' || !/^(?:[a-fA-F0-9]{2})+$/.test(transaction.hex)) {
      throw new Error('BlockCypher n’a pas fourni la transaction Dogecoin précédente complète.');
    }
    const previousTransaction = bitcoin.Transaction.fromHex(transaction.hex);
    const output = previousTransaction.outs[utxo.vout];
    const outputScript = output?.script;
    if (previousTransaction.getId().toLowerCase() !== utxo.txid.toLowerCase()
      || !output
      || BigInt(output.value) !== utxo.value
      || outputScript.length !== expectedScript.length
      || !Uint8Array.from(outputScript).every((byte, index) => byte === expectedScript[index])) {
      throw new Error('La sortie Dogecoin fournie par BlockCypher ne correspond pas au portefeuille.');
    }
    const previousTransactionBytes = Uint8Array.from(
      transaction.hex.match(/.{2}/g),
      (byte) => Number.parseInt(byte, 16),
    );
    return { ...utxo, nonWitnessUtxo: previousTransactionBytes };
  }));
}

async function buildAndSignTransfer(wallet, plan) {
  const {
    symbol,
    recipient,
    value,
    receive,
    changeAddress,
    feeRate,
    utxos,
    total,
    fee,
    change: changeAmount,
  } = plan;
  const { network } = getAssetConfig(symbol);
  const keyNode = deriveNode(wallet, getAssetConfig(symbol).receivePath, symbol);
  const signer = ECPair.fromPrivateKey(Uint8Array.from(keyNode.privateKey), { network });
  const receiveScript = getUtxoAddressScript(receive, symbol);
  try {
    const inputs = symbol === 'DOGE'
      ? await fetchDogecoinPreviousTransactions(utxos, receiveScript)
      : utxos;
    const psbt = new bitcoin.Psbt({ network });
    psbt.setVersion(2);
    for (const utxo of inputs) {
      psbt.addInput(symbol === 'BTC'
        ? {
          hash: utxo.txid,
          index: utxo.vout,
          sequence: 0xfffffffd,
          witnessUtxo: { script: receiveScript, value: utxo.value },
        }
        : {
          hash: utxo.txid,
          index: utxo.vout,
          sequence: 0xfffffffd,
          nonWitnessUtxo: utxo.nonWitnessUtxo,
        });
    }
    psbt.addOutput({ address: recipient, value });
    if (changeAmount > 0n) psbt.addOutput({ address: changeAddress, value: changeAmount });
    psbt.signAllInputs(signer);
    psbt.finalizeAllInputs();
    // BitcoinJS's built-in fee check assumes satoshis; Dogecoin uses duffs here.
    const transaction = psbt.extractTransaction(symbol === 'DOGE');
    const actualFee = total - transaction.outs.reduce((sum, output) => sum + BigInt(output.value), 0n);
    const requiredFee = BigInt(Math.ceil(transaction.virtualSize() * feeRate));
    if (actualFee < requiredFee || actualFee < fee) {
      throw new Error('La taille de la transaction dépasse l’estimation des frais. Aucun transfert n’a été diffusé; réessayez avec une nouvelle estimation.');
    }
    return transaction;
  } finally {
    signer.privateKey?.fill(0);
    keyNode.privateKey?.fill(0);
  }
}

async function broadcastBitcoin(transaction) {
  const txid = transaction.getId();
  const { body } = await fetchResponse(`${BITCOIN_API}/tx`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: transaction.toHex(),
  }, 'Blockstream');
  if (body.trim().toLowerCase() !== txid.toLowerCase()) {
    throw new Error(`Blockstream n’a pas confirmé la diffusion de la transaction ${txid}.`);
  }
  return { hash: txid };
}

async function broadcastDogecoin(transaction) {
  const txid = transaction.getId();
  const result = await fetchJson(DOGECOIN_BROADCAST_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tx: transaction.toHex() }),
  }, 'Worker Dogecoin');
  if (typeof result.hash !== 'string' || result.hash.toLowerCase() !== txid.toLowerCase()) {
    throw new Error('Le Worker n’a pas confirmé la diffusion de la transaction Dogecoin.');
  }
  return { hash: txid };
}

export async function getBitcoinBalance(address) {
  const summary = await fetchJson(
    `${BITCOIN_API}/address/${encodeURIComponent(address)}`,
    undefined,
    'Blockstream',
  );
  const confirmed = summary?.chain_stats;
  if (!confirmed || !Number.isSafeInteger(confirmed.funded_txo_sum)
    || !Number.isSafeInteger(confirmed.spent_txo_sum)) {
    throw new Error('Blockstream a renvoyé un solde Bitcoin invalide.');
  }
  return BigInt(confirmed.funded_txo_sum) - BigInt(confirmed.spent_txo_sum);
}

export async function getDogecoinBalance(address) {
  return (await getDogecoinSummary(address)).balance;
}

export async function estimateUtxoTransfer(wallet, symbol, recipient, amount) {
  const plan = await getTransferPlan(wallet, symbol, recipient, amount);
  return { fee: plan.fee, feeRate: plan.feeRate, value: plan.value };
}

export async function sendUtxoTransfer(
  wallet,
  symbol,
  recipient,
  amount,
  expectedFee,
  expectedSourceAddress,
) {
  if (expectedSourceAddress
    && deriveUtxoWalletAddress(wallet, symbol) !== expectedSourceAddress) {
    throw new Error('Le wallet BTC a changé depuis la vérification. Vérifiez à nouveau le transfert; aucun BTC n’a été signé ni diffusé.');
  }
  const plan = await getTransferPlan(wallet, symbol, recipient, amount);
  if (expectedFee !== undefined && BigInt(expectedFee) !== plan.fee) {
    throw new Error('Les frais estimés ont changé. Vérifiez une nouvelle estimation avant de signer; aucun transfert n’a été diffusé.');
  }
  const transaction = await buildAndSignTransfer(wallet, plan);
  return symbol === 'BTC'
    ? broadcastBitcoin(transaction)
    : broadcastDogecoin(transaction);
}

export const UTXO_NETWORKS = {
  BTC: { name: 'Bitcoin Mainnet', explorerUrl: 'https://mempool.space' },
  DOGE: { name: 'Dogecoin Mainnet', explorerUrl: 'https://blockchair.com/dogecoin' },
};

export function formatUtxoFee(value, symbol) {
  return formatAmount(value, symbol);
}

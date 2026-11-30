import {
  JsonRpcProvider,
  formatUnits,
  getAddress,
} from 'ethers';
import { parseAssetTransferAmount } from './transfer-amount.js';

const rpcUrl = import.meta.env.VITE_AVALANCHE_RPC_URL
  || 'https://api.avax.network/ext/bc/C/rpc';
const provider = new JsonRpcProvider(rpcUrl, 43114, { staticNetwork: true });

export const AVALANCHE_C_CHAIN = {
  id: 43114n,
  hexId: '0xa86a',
  name: 'Avalanche C-Chain',
  rpcUrl,
  explorerUrl: 'https://snowtrace.io',
  nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
};

async function verifyConfiguredProvider() {
  const chainId = BigInt(await provider.send('eth_chainId', []));
  if (chainId !== AVALANCHE_C_CHAIN.id) {
    throw new Error(`Le RPC Avalanche renvoie le chain ID ${chainId}; le chain ID ${AVALANCHE_C_CHAIN.id} est requis.`);
  }
}

async function getAvalancheSigner(signer) {
  return signer.connect(provider);
}

export async function getAvaxBalance(address) {
  await verifyConfiguredProvider();
  return provider.getBalance(getAddress(address));
}

export function formatAvaxUnits(value, maximumFractionDigits = 6) {
  const decimal = formatUnits(BigInt(value), 18);
  const [whole, fraction = ''] = decimal.split('.');
  const displayedFraction = fraction.slice(0, maximumFractionDigits).replace(/0+$/, '');
  const groupedWhole = BigInt(whole).toLocaleString('fr-FR');
  return `${groupedWhole}${displayedFraction ? `,${displayedFraction}` : ''}`;
}

export async function estimateAvaxTransfer(signer, recipient, amount) {
  await verifyConfiguredProvider();
  const to = getAddress(recipient);
  const value = parseAssetTransferAmount(amount, 18, 'AVAX');
  const avalancheSigner = await getAvalancheSigner(signer);
  const from = await avalancheSigner.getAddress();
  const [feeData, balance] = await Promise.all([
    provider.getFeeData(),
    provider.getBalance(from),
  ]);
  if (balance < value) {
    throw new Error('Solde AVAX insuffisant pour le montant demandé.');
  }
  const gasLimit = await avalancheSigner.estimateGas({ to, value });
  const feePerGas = feeData.gasPrice ?? feeData.maxFeePerGas;
  if (feePerGas === null || feePerGas === undefined) {
    throw new Error('Impossible de récupérer les frais d’Avalanche C-Chain.');
  }
  const fee = gasLimit * feePerGas;
  if (balance < value + fee) {
    throw new Error('Solde AVAX insuffisant pour couvrir le montant et les frais.');
  }
  return { gasLimit, fee, value };
}

export async function sendAvax(signer, recipient, amount) {
  const avalancheSigner = await getAvalancheSigner(signer);
  const estimate = await estimateAvaxTransfer(avalancheSigner, recipient, amount);
  return avalancheSigner.sendTransaction({
    to: getAddress(recipient),
    value: estimate.value,
    gasLimit: estimate.gasLimit,
  });
}

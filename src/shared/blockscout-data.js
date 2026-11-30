const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;
const TOKEN_ID_PATTERN = /^\d{1,78}$/;

const NETWORKS = {
  ethereum: {
    apiUrl: 'https://eth.blockscout.com/api/v2',
    explorerUrl: 'https://eth.blockscout.com',
    name: 'Ethereum',
  },
  sepolia: {
    apiUrl: 'https://eth-sepolia.blockscout.com/api/v2',
    explorerUrl: 'https://eth-sepolia.blockscout.com',
    name: 'Sepolia',
  },
};

export async function fetchWalletNfts(address, network, cursor = null, fetchImpl = fetch) {
  const config = getNetwork(network);
  validateAddress(address, 'adresse du portefeuille');
  const url = new URL(`${config.apiUrl}/addresses/${address}/nft`);
  appendCursor(url, cursor);
  const payload = await requestJson(url, 'NFT', fetchImpl);
  return {
    items: payload.items.flatMap((item) => {
      const nft = normalizeNft(item, network, config);
      return nft ? [nft] : [];
    }),
    nextPageParams: normalizeCursor(payload.next_page_params),
  };
}

export async function fetchWalletNativeActivity(address, network, cursor = null, fetchImpl = fetch) {
  const config = getNetwork(network);
  validateAddress(address, 'adresse du portefeuille');
  const url = new URL(`${config.apiUrl}/addresses/${address}/transactions`);
  appendCursor(url, cursor);
  const payload = await requestJson(url, 'historique de transactions', fetchImpl);
  return {
    items: payload.items.flatMap((item) => {
      const activity = normalizeNativeActivity(item, network, config);
      return activity ? [activity] : [];
    }),
    nextPageParams: normalizeCursor(payload.next_page_params),
  };
}

export async function fetchWalletTokenActivity(
  address,
  network,
  contractAddress,
  cursor = null,
  fetchImpl = fetch,
) {
  const config = getNetwork(network);
  validateAddress(address, 'adresse du portefeuille');
  validateAddress(contractAddress, 'adresse du contrat');
  const url = new URL(`${config.apiUrl}/addresses/${address}/token-transfers`);
  url.searchParams.set('type', 'ERC-20');
  appendCursor(url, cursor);
  const payload = await requestJson(url, 'historique des transferts de token', fetchImpl);
  const normalizedContract = contractAddress.toLowerCase();
  return {
    items: payload.items.flatMap((item) => {
      const activity = normalizeTokenActivity(item, network, config);
      return activity && activity.contractAddress.toLowerCase() === normalizedContract
        ? [activity]
        : [];
    }),
    nextPageParams: normalizeCursor(payload.next_page_params),
  };
}

function getNetwork(network) {
  const config = NETWORKS[network];
  if (!config) throw new Error('Réseau Blockscout non pris en charge.');
  return config;
}

function validateAddress(address, label) {
  if (typeof address !== 'string' || !ADDRESS_PATTERN.test(address)) {
    throw new Error(`L’${label} est invalide.`);
  }
}

async function requestJson(url, label, fetchImpl) {
  const response = await fetchImpl(url.toString(), {
    headers: { Accept: 'application/json' },
    credentials: 'omit',
  });
  if (!response.ok) {
    throw new Error(`Blockscout n’a pas pu charger l’${label} (HTTP ${response.status}).`);
  }
  const payload = await response.json();
  if (!payload || !Array.isArray(payload.items)) {
    throw new Error(`Blockscout a renvoyé un ${label} invalide.`);
  }
  return payload;
}

function normalizeCursor(value) {
  if (value === null || value === undefined) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Blockscout a renvoyé un curseur de pagination invalide.');
  }
  const cursor = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!/^[a-zA-Z0-9_]{1,64}$/.test(key)
      || (typeof entry !== 'string' && typeof entry !== 'number')
      || String(entry).length > 160) {
      throw new Error('Blockscout a renvoyé un curseur de pagination invalide.');
    }
    cursor[key] = String(entry);
  }
  return Object.keys(cursor).length ? cursor : null;
}

function appendCursor(url, cursor) {
  if (!cursor) return;
  const normalizedCursor = normalizeCursor(cursor);
  for (const [key, value] of Object.entries(normalizedCursor || {})) {
    url.searchParams.set(key, value);
  }
}

function normalizeNft(item, network, config) {
  if (!item || typeof item !== 'object') return null;
  const contractAddress = item.token?.address_hash || item.token?.address;
  const tokenId = String(item.id ?? '');
  if (typeof contractAddress !== 'string'
    || !ADDRESS_PATTERN.test(contractAddress)
    || !TOKEN_ID_PATTERN.test(tokenId)) return null;

  const metadata = item.metadata || {};
  const collectionName = cleanText(item.token?.name) || 'Collection sans nom';
  const name = cleanText(metadata.name) || `${collectionName} #${tokenId}`;
  const networkConfig = getNetwork(network);
  return {
    id: `${network}:${contractAddress.toLowerCase()}:${tokenId}`,
    name,
    collectionName,
    contractAddress,
    tokenId,
    tokenStandard: cleanText(item.token_type || item.token?.type) || 'NFT',
    network,
    networkName: networkConfig.name,
    imageUrl: getImageUrl(item),
    description: cleanText(metadata.description),
    explorerUrl: `${config.explorerUrl}/token/${contractAddress}/instance/${encodeURIComponent(tokenId)}`,
  };
}

function getImageUrl(item) {
  const thumbnails = Array.isArray(item.thumbnails)
    ? item.thumbnails
    : item.thumbnails && typeof item.thumbnails === 'object'
      ? Object.values(item.thumbnails)
      : [];
  const candidates = [
    item.image_url,
    ...thumbnails,
    item.media_url,
    item.metadata?.image,
    item.metadata?.image_url,
  ];
  return candidates.map(toSafeImageUrl).find(Boolean) || '';
}

function toSafeImageUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  if (/^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(value)
    && value.length <= 200000) return value;
  if (value.startsWith('ipfs://')) {
    const path = value.replace(/^ipfs:\/\/(?:ipfs\/)?/i, '');
    return path && !path.includes('..') ? `https://dweb.link/ipfs/${path}` : '';
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function normalizeNativeActivity(item, network, config) {
  if (!item || typeof item !== 'object' || !HASH_PATTERN.test(item.hash || '')) return null;
  const timestamp = Date.parse(item.timestamp);
  const value = typeof item.value === 'string' && /^\d+$/.test(item.value) ? item.value : '0';
  if (!Number.isFinite(timestamp)) return null;
  return {
    id: `${network}:${item.hash}`,
    hash: item.hash,
    timestamp,
    from: getAddress(item.from),
    to: getAddress(item.to),
    value,
    fee: typeof item.fee?.value === 'string' && /^\d+$/.test(item.fee.value) ? item.fee.value : '',
    symbol: 'ETH',
    decimals: 18,
    status: cleanText(item.status) || 'unknown',
    network,
    explorerUrl: `${config.explorerUrl}/tx/${item.hash}`,
  };
}

function normalizeTokenActivity(item, network, config) {
  if (!item || typeof item !== 'object' || !HASH_PATTERN.test(item.transaction_hash || '')) return null;
  const token = item.token || {};
  const contractAddress = token.address_hash || token.address;
  const timestamp = Date.parse(item.timestamp);
  const rawAmount = item.total?.value;
  const decimals = Number(item.total?.decimals ?? token.decimals);
  if (typeof contractAddress !== 'string'
    || !ADDRESS_PATTERN.test(contractAddress)
    || typeof rawAmount !== 'string'
    || !/^\d+$/.test(rawAmount)
    || !Number.isInteger(decimals)
    || decimals < 0
    || decimals > 36
    || !Number.isFinite(timestamp)) return null;

  return {
    id: `${network}:${item.transaction_hash}:${item.log_index}`,
    hash: item.transaction_hash,
    timestamp,
    from: getAddress(item.from),
    to: getAddress(item.to),
    value: rawAmount,
    symbol: cleanText(token.symbol) || 'TOKEN',
    decimals,
    contractAddress,
    network,
    explorerUrl: `${config.explorerUrl}/tx/${item.transaction_hash}`,
  };
}

function getAddress(value) {
  const address = typeof value === 'string' ? value : value?.hash;
  return typeof address === 'string' && ADDRESS_PATTERN.test(address) ? address : '';
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim().slice(0, 1000) : '';
}

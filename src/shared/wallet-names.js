const WALLET_NAMES_KEY = 'clayde.wallet.names.v1';
const ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const MAX_NAME_LENGTH = 32;

function normalizeWalletAddress(address) {
  if (typeof address !== 'string' || !ADDRESS_PATTERN.test(address)) {
    throw new Error('Une adresse de portefeuille à nommer est invalide.');
  }
  return address.toLowerCase();
}

function validateWalletName(name) {
  if (typeof name !== 'string') {
    throw new Error('Le nom du portefeuille doit être du texte.');
  }
  const normalizedName = name.trim();
  if (!normalizedName || normalizedName.length > MAX_NAME_LENGTH
    || /[\u0000-\u001f\u007f]/.test(normalizedName)) {
    throw new Error(`Le nom du portefeuille doit contenir de 1 à ${MAX_NAME_LENGTH} caractères.`);
  }
  return normalizedName;
}

export function readWalletNames(storage) {
  const saved = storage.getItem(WALLET_NAMES_KEY);
  if (saved === null) return {};

  let names;
  try {
    names = JSON.parse(saved);
  } catch {
    throw new Error('La liste des noms de portefeuilles est illisible.');
  }
  if (!names || typeof names !== 'object' || Array.isArray(names)) {
    throw new Error('La liste des noms de portefeuilles est invalide.');
  }

  return Object.entries(names).reduce((result, [address, name]) => {
    result[normalizeWalletAddress(address)] = validateWalletName(name);
    return result;
  }, {});
}

export function saveWalletName(storage, address, name) {
  const names = readWalletNames(storage);
  names[normalizeWalletAddress(address)] = validateWalletName(name);
  storage.setItem(WALLET_NAMES_KEY, JSON.stringify(names));
  return names;
}

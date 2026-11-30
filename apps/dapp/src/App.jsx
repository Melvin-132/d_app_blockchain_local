import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  FaArrowDown,
  FaArrowLeft,
  FaArrowUp,
  FaCheckCircle,
  FaChartLine,
  FaChevronRight,
  FaCopy,
  FaCog,
  FaEthereum,
  FaExchangeAlt,
  FaExternalLinkAlt,
  FaHome,
  FaHistory,
  FaPaperPlane,
  FaInfoCircle,
  FaImage,
  FaPlus,
  FaRegStar,
  FaSearch,
  FaShareAlt,
  FaStar,
  FaWallet,
} from 'react-icons/fa';
import {
  CHAIN,
  ETHEREUM_MAINNET,
  createBrowserWallet,
  downloadWalletBackup,
  estimateCydTransfer,
  estimateEthTransfer,
  estimateEthereumTokenTransfer,
  formatAssetUnits,
  formatCydUnits,
  formatEthUnits,
  getCydBalance,
  getEthereumTokenBalance,
  getMainnetEthBalance,
  getRecentCydHistory,
  getSepoliaEthBalance,
  getBrowserWalletAddresses,
  getIndexedHistory,
  importBrowserWallet,
  importBrowserWalletFromPhrase,
  sendEth,
  sendEthereumToken,
  sendCyd,
  shorten,
  unlockBrowserWallet,
} from '../../../src/shared/sepolia.js';
import {
  ETHEREUM_ERC20_ASSETS,
  getEthereumErc20Asset,
} from '../../../src/shared/ethereum-assets.js';
import {
  isBitcoinWalletAsset,
  isDogecoinWalletAsset,
  isSolanaWalletAsset,
  isUtxoWalletAsset,
  isAvalancheWalletAsset,
  isEthereumMainnetWalletAsset,
  isSupportedWalletAsset,
  isTronWalletAsset,
} from '../../../src/shared/wallet-assets.js';
import {
  AVALANCHE_C_CHAIN,
  estimateAvaxTransfer,
  formatAvaxUnits,
  getAvaxBalance,
  sendAvax,
} from '../../../src/shared/avalanche.js';
import {
  deriveUtxoWalletAddress,
  estimateUtxoTransfer,
  formatUtxoUnits,
  hasValidUtxoWalletMnemonic,
  getBitcoinBalance,
  getDogecoinBalance,
  isValidUtxoAddress,
  parseUtxoAmount,
  sendUtxoTransfer,
  UTXO_NETWORKS,
} from '../../../src/shared/utxo-wallet.js';
import {
  getStoredBitcoinWatchAddress,
  saveBitcoinWatchAddress,
} from '../../../src/shared/bitcoin-watch-address.js';
import {
  deriveSolanaWalletAddress,
  estimateSolanaTransfer,
  formatSolUnits,
  getSolanaBalance,
  isValidSolanaAddress,
  sendSolanaTransfer,
  SOLANA_MAINNET,
} from '../../../src/shared/solana-wallet.js';
import {
  deriveTronWalletAddress,
  estimateTronTransfer,
  formatTronUnits,
  getTronBalance,
  hasValidTronWalletMnemonic,
  isValidTronAddress,
  sendTronTransfer,
  TRON_MAINNET,
} from '../../../src/shared/tron-wallet.js';
import {
  calculateIndicativeUsdValue,
  fetchCryptoAssetDetails,
  fetchCryptoPriceHistory,
  fetchCryptoMarketQuotes,
  fetchStockMarketQuotes,
  CYD_REFERENCE_PRICE_USD,
  MARKET_CRYPTO_CATALOG,
  MARKET_CRYPTO_FALLBACK_QUOTES,
} from '../../../src/shared/market-data.js';
import {
  DISPLAY_CURRENCIES,
  fetchUsdExchangeRates,
} from '../../../src/shared/currency-data.js';
import {
  fetchWalletNativeActivity,
  fetchWalletNfts,
  fetchWalletTokenActivity,
} from '../../../src/shared/blockscout-data.js';
import { mergeTransferHistory } from '../../../src/shared/transfer-history.js';
import { calculateConnectedPortfolioUsdValue } from '../../../src/shared/portfolio-value.js';
import { isValidRecoveryPhraseWordCount } from '../../../src/shared/recovery-phrase.js';
import {
  isStrongWalletPassword,
  WALLET_PASSWORD_POLICY_MESSAGE,
} from '../../../src/shared/wallet-password.js';
import {
  clearWalletSession,
  readWalletSession,
  saveWalletSession,
} from '../../../src/shared/wallet-session.js';
import { readWalletNames, saveWalletName } from '../../../src/shared/wallet-names.js';
import { DEMO_NFT_ITEMS } from './demo-nfts.js';
import {
  MIN_CYD_TRANSFER,
  parseAssetTransferAmount,
  parseCydTransferAmount,
  parseEthTransferAmount,
} from '../../../src/shared/transfer-amount.js';

const MARKET_DATA_WORKER_ENDPOINT = import.meta.env.VITE_STOCK_QUOTES_URL
  || 'https://clayde-stock-quotes.kwwmelvin.workers.dev';

const ASSET_CATALOG = {
  CYD: {
    name: 'Claydecoin',
    network: 'Jeton · Ethereum Sepolia',
    logo: `${import.meta.env.BASE_URL}claydecoin-logo.png`,
  },
  ETH: {
    name: 'Ethereum',
    network: 'Actif natif · Ethereum Mainnet',
    icon: FaEthereum,
    logoClass: 'eth-symbol',
  },
  ...Object.fromEntries(MARKET_CRYPTO_CATALOG
    .filter(({ walletAsset, symbol }) => walletAsset && symbol !== 'ETH')
    .map(({ symbol, name, image }) => [symbol, { name, logo: image }])),
};

function getWalletAssetTransferFee(asset, fee) {
  if (isUtxoWalletAsset(asset)) return `${formatUtxoUnits(fee)} ${asset}`;
  if (isSolanaWalletAsset(asset)) return `${formatSolUnits(fee)} SOL`;
  if (isTronWalletAsset(asset)) return `${formatTronUnits(fee)} TRX`;
  if (isAvalancheWalletAsset(asset)) return `${formatAvaxUnits(fee)} AVAX`;
  return `${formatEthUnits(fee, 18)} ETH`;
}

function getWalletAssetExplorerUrl(symbol, kind, value) {
  if (isBitcoinWalletAsset(symbol)) return `${UTXO_NETWORKS.BTC.explorerUrl}/${kind}/${value}`;
  if (isDogecoinWalletAsset(symbol)) return `${UTXO_NETWORKS.DOGE.explorerUrl}/${kind}/${value}`;
  if (isSolanaWalletAsset(symbol)) {
    return `${SOLANA_MAINNET.explorerUrl}/${kind === 'tx' ? 'tx' : 'account'}/${value}`;
  }
  if (isTronWalletAsset(symbol)) {
    return `${TRON_MAINNET.explorerUrl}/${kind === 'tx' ? 'transaction' : 'address'}/${value}`;
  }
  if (isAvalancheWalletAsset(symbol)) {
    return kind === 'tx'
      ? `${AVALANCHE_C_CHAIN.explorerUrl}/tx/${value}`
      : `${AVALANCHE_C_CHAIN.explorerUrl}/address/${value}`;
  }
  if (isEthereumMainnetWalletAsset(symbol)) {
    return kind === 'tx'
      ? `${ETHEREUM_MAINNET.explorerUrl}/tx/${value}`
      : `${ETHEREUM_MAINNET.explorerUrl}/address/${value}`;
  }
  return kind === 'tx'
    ? `${CHAIN.explorerUrl}?search=${value}`
    : `${CHAIN.explorerUrl}?search=${value}`;
}

const NFT_NETWORKS = ['ethereum', 'sepolia'];
const NFT_NETWORK_NAMES = { ethereum: 'Ethereum Mainnet', sepolia: 'Sepolia' };

function defaultWalletName(address, addresses) {
  const index = addresses.findIndex((savedAddress) =>
    savedAddress.toLowerCase() === address.toLowerCase());
  return `Wallet ${index === -1 ? addresses.length + 1 : index + 1}`;
}

function getWalletAssetNetworkName(symbol) {
  if (symbol === 'CYD') return 'Ethereum Sepolia';
  if (isBitcoinWalletAsset(symbol)) return UTXO_NETWORKS.BTC.name;
  if (isDogecoinWalletAsset(symbol)) return UTXO_NETWORKS.DOGE.name;
  if (isSolanaWalletAsset(symbol)) return 'Solana Mainnet';
  if (isTronWalletAsset(symbol)) return TRON_MAINNET.name;
  if (isAvalancheWalletAsset(symbol)) return 'Avalanche C-Chain';
  return isEthereumMainnetWalletAsset(symbol) ? 'Ethereum Mainnet' : 'Réseau non connecté';
}

const WALLET_NETWORK_OPTIONS = [
  { network: 'BTC', name: 'Bitcoin Mainnet', asset: 'BTC' },
  { network: 'ETH', name: 'Ethereum Mainnet', asset: 'ETH' },
  { network: 'SOL', name: 'Solana Mainnet', asset: 'SOL' },
  { network: 'TRX', name: 'TRON Mainnet', asset: 'TRX' },
  { network: 'AVAX', name: 'Avalanche C-Chain', asset: 'AVAX' },
  { network: 'DOGE', name: 'Dogecoin Mainnet', asset: 'DOGE' },
  { network: 'CYD', name: 'Ethereum Sepolia · test', asset: 'CYD' },
];

function getWalletNetworkValue(asset) {
  return isEthereumMainnetWalletAsset(asset) ? 'ETH' : asset;
}

function getWalletAssetForNetwork(network, currentAsset) {
  if (network === 'ETH' && isEthereumMainnetWalletAsset(currentAsset)) return currentAsset;
  return WALLET_NETWORK_OPTIONS.find((option) => option.network === network)?.asset || '';
}

function WalletNetworkSelector({
  value,
  onChange,
  disabled,
  label = 'Sélectionner un réseau',
  allowEmpty = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const pickerRef = useRef(null);
  const triggerRef = useRef(null);
  const selectedNetwork = WALLET_NETWORK_OPTIONS.find(({ network }) => network === value);
  if (!selectedNetwork && (!allowEmpty || value)) {
    throw new Error(`Le réseau ${value || 'sélectionné'} n’est pas configuré.`);
  }

  function handleBlur(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape' && isOpen) {
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }

  function selectNetwork(network) {
    setIsOpen(false);
    onChange(network);
    triggerRef.current?.focus();
  }

  return (
    <div
      className="wallet-network-picker"
      ref={pickerRef}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      <span className="wallet-network-selector-label" id="wallet-network-label">{label}</span>
      <button
        className="wallet-network-trigger"
        type="button"
        ref={triggerRef}
        aria-label={selectedNetwork ? `Réseau sélectionné : ${selectedNetwork.name}` : label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls="wallet-network-options"
        disabled={disabled}
        onClick={() => setIsOpen((open) => !open)}
      >
        {selectedNetwork
          ? <AssetLogo asset={selectedNetwork.asset} className="wallet-network-logo" />
          : <span className="wallet-network-logo wallet-network-placeholder"><FaPaperPlane /></span>}
        <span>{selectedNetwork?.name || 'Choisir un réseau'}</span>
        <FaChevronRight className={`wallet-network-chevron ${isOpen ? 'is-open' : ''}`} aria-hidden="true" />
      </button>
      {isOpen && <div
        className="wallet-network-menu"
        id="wallet-network-options"
        role="listbox"
        aria-labelledby="wallet-network-label"
      >
        {WALLET_NETWORK_OPTIONS.map(({ network, name, asset }) => (
          <button
            className="wallet-network-option"
            type="button"
            role="option"
            aria-selected={network === value}
            key={network}
            onClick={() => selectNetwork(network)}
          >
            <AssetLogo asset={asset} className="wallet-network-logo" />
            <span className="wallet-network-option-name">{name}</span>
            {network === value && <span className="wallet-network-check" aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>}
    </div>
  );
}

function getWalletAssetAddress(
  wallet,
  symbol,
  fallbackAddress,
  bitcoinAddress = '',
  solanaAddress = '',
  tronAddress = '',
) {
  if (isBitcoinWalletAsset(symbol)) return bitcoinAddress;
  if (isSolanaWalletAsset(symbol)) return solanaAddress;
  if (isTronWalletAsset(symbol)) return tronAddress;
  if (!isDogecoinWalletAsset(symbol)) return fallbackAddress;
  return hasValidUtxoWalletMnemonic(wallet) ? deriveUtxoWalletAddress(wallet, symbol) : '';
}

function getWalletAssetAddressExplorerUrl(symbol, address) {
  if (isUtxoWalletAsset(symbol)) return getWalletAssetExplorerUrl(symbol, 'address', address);
  if (isSolanaWalletAsset(symbol)) return getWalletAssetExplorerUrl(symbol, 'address', address);
  if (isTronWalletAsset(symbol)) return getWalletAssetExplorerUrl(symbol, 'address', address);
  if (isAvalancheWalletAsset(symbol)) {
    return `${AVALANCHE_C_CHAIN.explorerUrl}/address/${address}`;
  }
  if (isEthereumMainnetWalletAsset(symbol)) {
    return `${ETHEREUM_MAINNET.explorerUrl}/address/${address}`;
  }
  return `${CHAIN.explorerUrl}?search=${address}`;
}

function mergeUniqueNfts(existing, incoming) {
  const items = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) items.set(item.id, item);
  return Array.from(items.values());
}

function getDetailAsset(assetId, quotes, stocks) {
  if (assetId === 'claydecoin') {
    return {
      id: 'claydecoin',
      symbol: 'CYD',
      name: 'Claydecoin',
      group: 'tokens',
      walletAsset: 'CYD',
      image: `${import.meta.env.BASE_URL}claydecoin-logo.png`,
      priceUsd: null,
      change24h: null,
      sparkline: [],
      isDemonstration: true,
      referencePriceUsd: CYD_REFERENCE_PRICE_USD,
    };
  }

  const liveAsset = [...quotes, ...stocks].find(({ id }) => id === assetId);
  if (liveAsset) return liveAsset;

  const catalogAsset = MARKET_CRYPTO_CATALOG.find(({ id }) => id === assetId);
  return catalogAsset
    ? { ...catalogAsset, priceUsd: null, change24h: null, sparkline: [] }
    : null;
}

function App() {
  const paymentParams = new URLSearchParams(window.location.search);
  const requestedAsset = paymentParams.get('asset');
  const initialAsset = requestedAsset
      ? isSupportedWalletAsset(requestedAsset) ? requestedAsset : ''
    : paymentParams.has('to') ? 'CYD' : '';
  const initialWalletView = paymentParams.has('to') && initialAsset ? 'send' : 'home';
  const [wallet, setWallet] = useState(null);
  const [sessionRestoring, setSessionRestoring] = useState(true);
  const [walletName, setWalletName] = useState('');
  const [account, setAccount] = useState('');
  const [balance, setBalance] = useState('');
  const [ethBalance, setEthBalance] = useState('');
  const [avaxBalance, setAvaxBalance] = useState('');
  const [bitcoinBalance, setBitcoinBalance] = useState('');
  const [dogecoinBalance, setDogecoinBalance] = useState('');
  const [tronBalance, setTronBalance] = useState('');
  const [bitcoinWatchAddress, setBitcoinWatchAddress] = useState('');
  const [bitcoinWatchAddressInput, setBitcoinWatchAddressInput] = useState('');
  const [bitcoinWatchBalance, setBitcoinWatchBalance] = useState('');
  const [bitcoinWatchError, setBitcoinWatchError] = useState('');
  const [bitcoinWatchLoading, setBitcoinWatchLoading] = useState(false);
  const [solanaBalance, setSolanaBalance] = useState('');
  const [solanaWalletAddress, setSolanaWalletAddress] = useState('');
  const [ethereumTokenBalances, setEthereumTokenBalances] = useState({});
  const [ethereumTokenBalanceErrors, setEthereumTokenBalanceErrors] = useState({});
  const [sepoliaEthBalance, setSepoliaEthBalance] = useState('');
  const [history, setHistory] = useState([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyError, setHistoryError] = useState('');
  const [recipient, setRecipient] = useState(paymentParams.get('to') || '');
  const [amount, setAmount] = useState(paymentParams.get('amount') || '');
  const [selectedAsset, setSelectedAsset] = useState(initialAsset);
  const [walletView, setWalletView] = useState(initialWalletView);
  const [detailAssetId, setDetailAssetId] = useState('');
  const [detailSource, setDetailSource] = useState('home');
  const [detailQuote, setDetailQuote] = useState(null);
  const [favoriteAssetIds, setFavoriteAssetIds] = useState([]);
  const [recoveryPhrase, setRecoveryPhrase] = useState('');
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [phraseCopied, setPhraseCopied] = useState(false);
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [transferReview, setTransferReview] = useState(null);
  const [fee, setFee] = useState('');
  const [feeError, setFeeError] = useState('');
  const [feeLoading, setFeeLoading] = useState(false);
  const [marketQuotes, setMarketQuotes] = useState(MARKET_CRYPTO_FALLBACK_QUOTES);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState('');
  const [displayCurrency, setDisplayCurrency] = useState('USD');
  const [exchangeRates, setExchangeRates] = useState({ USD: 1 });
  const [exchangeRatesLoading, setExchangeRatesLoading] = useState(false);
  const [exchangeRatesError, setExchangeRatesError] = useState('');
  const [currencyPreferenceError, setCurrencyPreferenceError] = useState('');
  const [currencyPreferenceLoaded, setCurrencyPreferenceLoaded] = useState(false);
  const [exchangeRatesRetry, setExchangeRatesRetry] = useState(0);
  const [stockQuotes, setStockQuotes] = useState([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState('');
  const [nftItems, setNftItems] = useState([]);
  const [nftCursors, setNftCursors] = useState({ ethereum: null, sepolia: null });
  const [nftLoading, setNftLoading] = useState(false);
  const [nftLoadingMore, setNftLoadingMore] = useState(false);
  const [nftError, setNftError] = useState('');
  const [nftRetry, setNftRetry] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => window.matchMedia('(max-width: 760px)').matches,
  );
  const [qrCode, setQrCode] = useState('');
  const [buyDialogOpen, setBuyDialogOpen] = useState(false);
  const [buyDialogClosing, setBuyDialogClosing] = useState(false);
  const [tradeMode, setTradeMode] = useState('buy');
  const [tradeAssetId, setTradeAssetId] = useState('');
  const [tradeAmount, setTradeAmount] = useState('');
  const [aboutDialogOpen, setAboutDialogOpen] = useState(false);
  const [aboutDialogClosing, setAboutDialogClosing] = useState(false);
  const [isAddingWallet, setIsAddingWallet] = useState(false);
  const [savedWalletAddresses, setSavedWalletAddresses] = useState(getBrowserWalletAddresses);
  const [savedWalletNames, setSavedWalletNames] = useState({});
  const [selectedWalletAddress, setSelectedWalletAddress] = useState(
    () => getBrowserWalletAddresses()[0] || '',
  );
  const [walletMode, setWalletMode] = useState('welcome');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [keystoreFile, setKeystoreFile] = useState('');
  const [busy, setBusy] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [portfolioBalanceError, setPortfolioBalanceError] = useState('');
  const [avaxBalanceError, setAvaxBalanceError] = useState('');
  const [bitcoinBalanceError, setBitcoinBalanceError] = useState('');
  const [dogecoinBalanceError, setDogecoinBalanceError] = useState('');
  const [solanaBalanceError, setSolanaBalanceError] = useState('');
  const [tronBalanceError, setTronBalanceError] = useState('');
  const [cydBalanceError, setCydBalanceError] = useState('');
  const [transactionConfirmation, setTransactionConfirmation] = useState(null);
  const [secretPhraseDialog, setSecretPhraseDialog] = useState('');
  const [secretPhraseWarningAcknowledged, setSecretPhraseWarningAcknowledged] = useState(false);
  const [secretPhraseRevealAcknowledged, setSecretPhraseRevealAcknowledged] = useState(false);
  const [secretPhraseVisible, setSecretPhraseVisible] = useState(false);
  const [navigationTarget, setNavigationTarget] = useState('');
  const navigationTimer = useRef(null);
  const noticeTimer = useRef(null);
  const sidebarRef = useRef(null);
  const sidebarVisible = sidebarOpen || (walletView === 'home' && !isMobileViewport);
  const walletRouteHistory = useRef([]);
  const walletRouteRef = useRef({ view: initialWalletView, asset: initialAsset });
  const buyDialogTimer = useRef(null);
  const aboutDialogTimer = useRef(null);
  const historySourcesAvailable = useRef({ rpc: false, indexer: false });
  const historyIndexerRequest = useRef(null);
  const historyIndexerOffset = useRef(0);
  const accountRef = useRef('');
  const pendingWalletSession = useRef(null);
  const sessionRestoreStarted = useRef(false);
  const detailAsset = detailAssetId ? getDetailAsset(detailAssetId, marketQuotes, stockQuotes) : null;
  const tradeAsset = tradeAssetId ? getDetailAsset(tradeAssetId, marketQuotes, stockQuotes) : null;
  const bitcoinWalletAddress = useMemo(() => (
    hasValidUtxoWalletMnemonic(wallet)
      ? deriveUtxoWalletAddress(wallet, 'BTC')
      : ''
  ), [wallet]);
  const tronWalletAddress = useMemo(() => (
    hasValidTronWalletMnemonic(wallet)
      ? deriveTronWalletAddress(wallet)
      : ''
  ), [wallet]);
  const activeWalletAddress = useMemo(() => {
    return getWalletAssetAddress(
      wallet,
      selectedAsset,
      account,
      bitcoinWalletAddress,
      solanaWalletAddress,
      tronWalletAddress,
    );
  }, [wallet, selectedAsset, account, bitcoinWalletAddress, solanaWalletAddress, tronWalletAddress]);
  const tradePrice = detailQuote?.id === tradeAssetId && Number.isFinite(detailQuote.priceUsd)
    ? detailQuote.priceUsd
    : tradeAsset?.priceUsd;
  const homeTokenAssets = ['claydecoin', 'bitcoin', 'ethereum']
    .map((id) => getDetailAsset(id, marketQuotes, stockQuotes))
    .filter(Boolean);
  const allTokenAssets = [
    getDetailAsset('claydecoin', marketQuotes, stockQuotes),
    ...MARKET_CRYPTO_CATALOG.map(({ id }) => getDetailAsset(id, marketQuotes, stockQuotes)),
  ].filter((asset) => asset?.walletAsset && isSupportedWalletAsset(asset.walletAsset));
  const portfolioBalances = {
    BTC: bitcoinBalance,
    DOGE: dogecoinBalance,
    SOL: solanaBalance,
    TRX: tronBalance,
    ETH: ethBalance,
    AVAX: avaxBalance,
    ...ethereumTokenBalances,
  };
  const portfolioBalanceErrors = {
    BTC: bitcoinBalanceError,
    DOGE: dogecoinBalanceError,
    SOL: solanaBalanceError,
    TRX: tronBalanceError,
    ETH: portfolioBalanceError,
    AVAX: avaxBalanceError,
    ...ethereumTokenBalanceErrors,
  };
  const portfolioUsdValue = calculateConnectedPortfolioUsdValue(
    portfolioBalances,
    portfolioBalanceErrors,
    marketQuotes,
  );
  const portfolioError = portfolioBalanceError
    || bitcoinBalanceError
    || dogecoinBalanceError
    || solanaBalanceError
    || tronBalanceError
    || avaxBalanceError
    || Object.values(ethereumTokenBalanceErrors).find(Boolean)
    || '';

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 760px)');
    const updateViewport = () => setIsMobileViewport(mediaQuery.matches);
    updateViewport();
    mediaQuery.addEventListener('change', updateViewport);
    return () => mediaQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (sidebarRef.current) sidebarRef.current.inert = !sidebarVisible;
  }, [sidebarVisible, wallet]);

  useEffect(() => {
    try {
      const savedCurrency = window.localStorage.getItem('clayde.display-currency');
      if (savedCurrency && DISPLAY_CURRENCIES.some(({ code }) => code === savedCurrency)) {
        setDisplayCurrency(savedCurrency);
      } else if (savedCurrency) {
        setCurrencyPreferenceError('La devise enregistrée n’est pas prise en charge ; USD est utilisé.');
      }
    } catch (storageError) {
      setCurrencyPreferenceError(`La devise préférée n’a pas pu être lue : ${storageError.message}`);
    } finally {
      setCurrencyPreferenceLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!currencyPreferenceLoaded) return;
    try {
      window.localStorage.setItem('clayde.display-currency', displayCurrency);
      setCurrencyPreferenceError('');
    } catch (storageError) {
      setCurrencyPreferenceError(`La devise préférée n’a pas pu être enregistrée : ${storageError.message}`);
    }
  }, [currencyPreferenceLoaded, displayCurrency]);

  useEffect(() => {
    let cancelled = false;
    setExchangeRatesLoading(true);
    setExchangeRatesError('');
    fetchUsdExchangeRates()
      .then(({ rates }) => {
        if (cancelled) return;
        setExchangeRates(rates);
      })
      .catch((ratesError) => {
        if (!cancelled) setExchangeRatesError(ratesError.message || 'Impossible de charger les taux de change.');
      })
      .finally(() => {
        if (!cancelled) setExchangeRatesLoading(false);
      });
    return () => { cancelled = true; };
  }, [exchangeRatesRetry]);

  useEffect(() => {
    try {
      setSavedWalletNames(readWalletNames(window.localStorage));
    } catch (nameError) {
      setError(nameError.message || 'Impossible de lire les noms des portefeuilles.');
    }
  }, []);

  useEffect(() => {
    try {
      const savedFavorites = window.localStorage.getItem('clayde.favorite-assets');
      if (savedFavorites === null) return;
      const favoriteIds = JSON.parse(savedFavorites);
      if (!Array.isArray(favoriteIds)
        || !favoriteIds.every((id) => typeof id === 'string' && /^[a-z0-9-]{1,64}$/i.test(id))) {
        throw new Error('La liste des favoris enregistrée est invalide.');
      }
      setFavoriteAssetIds(favoriteIds);
    } catch (favoriteError) {
      setError(`Impossible de lire les favoris : ${favoriteError.message}`);
    }
  }, []);

  const refreshMarketQuotes = useCallback(async () => {
    setMarketLoading(true);
    try {
      const quotes = await fetchCryptoMarketQuotes(fetch, MARKET_DATA_WORKER_ENDPOINT);
      if (quotes.length === 0) throw new Error('Aucun cours crypto valide n’a été renvoyé.');
      const liveQuoteIds = new Set(quotes.map(({ id }) => id));
      setMarketQuotes([
        ...quotes,
        ...MARKET_CRYPTO_FALLBACK_QUOTES.filter(({ id }) => !liveQuoteIds.has(id)),
      ]);
      setMarketError('');
    } catch (marketFetchError) {
      setMarketError(marketFetchError.message || 'Impossible de charger les cours crypto.');
    } finally {
      setMarketLoading(false);
    }
  }, []);

  const refreshStockQuotes = useCallback(async () => {
    setStockLoading(true);
    try {
      const result = await fetchStockMarketQuotes(MARKET_DATA_WORKER_ENDPOINT);
      setStockQuotes(result.quotes);
      setStockError(result.unavailableSymbols.length
        ? `Cours temporairement indisponibles pour : ${result.unavailableSymbols.join(', ')}.`
        : '');
    } catch (stockFetchError) {
      setStockError(stockFetchError.message || 'Impossible de charger les cours boursiers.');
    } finally {
      setStockLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!wallet || !recoveryConfirmed) return undefined;
    void refreshMarketQuotes();
    const timer = window.setInterval(() => {
      void refreshMarketQuotes();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [wallet, recoveryConfirmed, refreshMarketQuotes]);

  useEffect(() => {
    if (!wallet || !recoveryConfirmed) return undefined;
    void refreshStockQuotes();
    if (!MARKET_DATA_WORKER_ENDPOINT) return undefined;
    const timer = window.setInterval(() => {
      void refreshStockQuotes();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [wallet, recoveryConfirmed, refreshStockQuotes]);

  useEffect(() => {
    if (!wallet || !recoveryConfirmed || !account) {
      return undefined;
    }

    let cancelled = false;
    setNftItems([]);
    setNftCursors({ ethereum: null, sepolia: null });
    setNftLoading(true);
    setNftError('');
    Promise.allSettled(NFT_NETWORKS.map((network) => fetchWalletNfts(account, network)))
      .then((results) => {
        if (cancelled) return;
        const successful = results.flatMap((result, index) => (
          result.status === 'fulfilled'
            ? [{ network: NFT_NETWORKS[index], ...result.value }]
            : []
        ));
        const failures = results.flatMap((result, index) => (
          result.status === 'rejected'
            ? [`${NFT_NETWORK_NAMES[NFT_NETWORKS[index]]} : ${result.reason?.message || String(result.reason)}`]
            : []
        ));
        if (successful.length === 0) {
          setNftError(`Impossible de charger les NFT : ${failures.join(' · ')}`);
          return;
        }
        setNftItems(mergeUniqueNfts([], successful.flatMap(({ items }) => items)));
        setNftCursors(Object.fromEntries(successful.map(({ network, nextPageParams }) => [network, nextPageParams])));
        setNftError(failures.length ? `Données NFT partielles : ${failures.join(' · ')}` : '');
      })
      .finally(() => {
        if (!cancelled) setNftLoading(false);
      });
    return () => { cancelled = true; };
  }, [wallet, recoveryConfirmed, account, nftRetry]);

  useEffect(() => () => {
    window.clearTimeout(navigationTimer.current);
    window.clearTimeout(noticeTimer.current);
    window.clearTimeout(buyDialogTimer.current);
    window.clearTimeout(aboutDialogTimer.current);
  }, []);

  function navigateToSite(event, url, label) {
    if (event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey) return;
    event.preventDefault();
    window.clearTimeout(navigationTimer.current);
    setNavigationTarget(label);
    navigationTimer.current = window.setTimeout(() => {
      window.location.assign(url);
    }, 240);
  }

  function closeBuyDialog() {
    if (!buyDialogOpen || buyDialogClosing) return;
    setBuyDialogClosing(true);
    window.clearTimeout(buyDialogTimer.current);
    buyDialogTimer.current = window.setTimeout(() => {
      setBuyDialogOpen(false);
      setBuyDialogClosing(false);
    }, 170);
  }

  function openTrade(mode, asset = null) {
    const candidateId = typeof asset === 'string' ? asset : asset?.id;
    const selectedWalletQuote = marketQuotes.find((quote) => (
      quote.walletAsset === selectedAsset || quote.symbol === selectedAsset
    ));
    const assetId = candidateId || selectedWalletQuote?.id || 'ethereum';
    setTradeMode(mode);
    setTradeAssetId(assetId);
    setTradeAmount('');
    setBuyDialogClosing(false);
    setBuyDialogOpen(true);
  }

  function openTradeFunding() {
    if (!tradeAsset?.walletAsset) {
      setError(`La réception de ${tradeAsset?.symbol || 'cet actif'} n’est pas encore connectée au portefeuille.`);
      return;
    }
    closeBuyDialog();
    void chooseAsset(tradeAsset.walletAsset, 'receive');
  }

  function closeAboutDialog() {
    if (!aboutDialogOpen || aboutDialogClosing) return;
    setAboutDialogClosing(true);
    window.clearTimeout(aboutDialogTimer.current);
    aboutDialogTimer.current = window.setTimeout(() => {
      setAboutDialogOpen(false);
      setAboutDialogClosing(false);
    }, 170);
  }

  const refresh = useCallback(async (address = account, asset = selectedAsset, activeWallet = wallet) => {
    if (!address || !asset) return;

    setCydBalanceError('');
    setAvaxBalanceError('');
    setBitcoinBalanceError('');
    setDogecoinBalanceError('');
    setSolanaBalanceError('');
    setTronBalanceError('');
    setEthereumTokenBalanceErrors({});
    const tasks = [];
    tasks.push(getMainnetEthBalance(address).then((value) => {
      if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
      const formattedBalance = formatEthUnits(value);
      setEthBalance(formattedBalance);
      setPortfolioBalanceError('');
      setTransactionConfirmation((current) => current
        && current.asset === 'ETH'
        && !current.balance
        ? { ...current, balance: formattedBalance }
        : current);
    }).catch((balanceError) => {
      if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
      setEthBalance('');
      setPortfolioBalanceError(balanceError.message || 'Impossible de charger le solde ETH Mainnet.');
      if (asset === 'ETH') throw balanceError;
    }));
    tasks.push(getAvaxBalance(address).then((value) => {
      if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
      const formattedBalance = formatAvaxUnits(value);
      setAvaxBalance(formattedBalance);
      setAvaxBalanceError('');
      setTransactionConfirmation((current) => current
        && current.asset === 'AVAX'
        && !current.balance
        ? { ...current, balance: formattedBalance }
        : current);
    }).catch((balanceError) => {
      if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
      setAvaxBalance('');
      setAvaxBalanceError(balanceError.message || 'Impossible de charger le solde AVAX sur Avalanche C-Chain.');
      if (asset === 'AVAX') throw balanceError;
    }));
    if (hasValidUtxoWalletMnemonic(activeWallet)) {
      const localBitcoinAddress = deriveUtxoWalletAddress(activeWallet, 'BTC');
      tasks.push(getBitcoinBalance(localBitcoinAddress).then((value) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setBitcoinBalance(formatUtxoUnits(value));
        setBitcoinBalanceError('');
      }).catch((balanceError) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setBitcoinBalance('');
        setBitcoinBalanceError(balanceError.message || 'Impossible de charger le solde BTC.');
        if (asset === 'BTC') throw balanceError;
      }));
    } else {
      setBitcoinBalance('');
      const message = 'Un wallet local avec une phrase BIP-39 valide est nécessaire pour dériver et lire votre adresse BTC.';
      setBitcoinBalanceError(message);
      if (asset === 'BTC') tasks.push(Promise.reject(new Error(message)));
    }

    if (hasValidUtxoWalletMnemonic(activeWallet)) {
      const dogecoinAddress = deriveUtxoWalletAddress(activeWallet, 'DOGE');
      tasks.push(getDogecoinBalance(dogecoinAddress).then((value) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setDogecoinBalance(formatUtxoUnits(value));
        setDogecoinBalanceError('');
      }).catch((balanceError) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setDogecoinBalance('');
        setDogecoinBalanceError(balanceError.message || 'Impossible de charger le solde DOGE.');
        if (asset === 'DOGE') throw balanceError;
      }));
    } else {
      setDogecoinBalance('');
      setDogecoinBalanceError('Une phrase de récupération BIP-39 valide dans le wallet local est nécessaire pour dériver et lire votre adresse DOGE. Aucune extension externe n’est requise.');
    }
    if (hasValidTronWalletMnemonic(activeWallet)) {
      const localTronAddress = deriveTronWalletAddress(activeWallet);
      tasks.push(getTronBalance(localTronAddress).then((value) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        const formattedBalance = formatTronUnits(value);
        setTronBalance(formattedBalance);
        setTronBalanceError('');
        setTransactionConfirmation((current) => current
          && current.asset === 'TRX'
          && !current.balance
          ? { ...current, balance: formattedBalance }
          : current);
      }).catch((balanceError) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setTronBalance('');
        setTronBalanceError(balanceError.message || 'Impossible de charger le solde TRX sur TRON Mainnet.');
        if (asset === 'TRX') throw balanceError;
      }));
    } else {
      setTronBalance('');
      const message = 'Un wallet local avec une phrase BIP-39 valide est nécessaire pour dériver et lire votre adresse TRX.';
      setTronBalanceError(message);
      if (asset === 'TRX') tasks.push(Promise.reject(new Error(message)));
    }
    if (solanaWalletAddress) {
      tasks.push(getSolanaBalance(solanaWalletAddress).then((value) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        const formattedBalance = formatSolUnits(value);
        setSolanaBalance(formattedBalance);
        setSolanaBalanceError('');
        setTransactionConfirmation((current) => current
          && current.asset === 'SOL'
          && !current.balance
          ? { ...current, balance: formattedBalance }
          : current);
      }).catch((balanceError) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setSolanaBalance('');
        setSolanaBalanceError(balanceError.message || 'Impossible de charger le solde SOL sur Solana Mainnet.');
        if (asset === 'SOL') throw balanceError;
      }));
    } else {
      setSolanaBalance('');
      setSolanaBalanceError('Un wallet local avec une phrase BIP-39 valide est nécessaire pour dériver votre adresse SOL.');
    }
    tasks.push(...Object.entries(ETHEREUM_ERC20_ASSETS).map(([symbol, token]) => (
      getEthereumTokenBalance(address, symbol).then((value) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        const formattedBalance = formatAssetUnits(value, token.decimals);
        setEthereumTokenBalances((current) => ({ ...current, [symbol]: formattedBalance }));
        setEthereumTokenBalanceErrors((current) => ({ ...current, [symbol]: '' }));
        setTransactionConfirmation((current) => current
          && current.asset === symbol
          && !current.balance
          ? { ...current, balance: formattedBalance }
          : current);
      }).catch((balanceError) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setEthereumTokenBalances((current) => ({ ...current, [symbol]: '' }));
        setEthereumTokenBalanceErrors((current) => ({
          ...current,
          [symbol]: balanceError.message || `Impossible de charger le solde ${symbol} sur Ethereum Mainnet.`,
        }));
        if (asset === symbol) throw balanceError;
      })
    )));
    tasks.push(getCydBalance(address).then((value) => {
      if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
      const formattedBalance = formatCydUnits(value, 4);
      setBalance(formattedBalance);
      setCydBalanceError('');
      setTransactionConfirmation((current) => current
        && current.asset === 'CYD'
        && !current.balance
        ? { ...current, balance: formattedBalance }
        : current);
    }).catch((balanceError) => {
      if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
      setBalance('');
      setCydBalanceError(balanceError.message || 'Impossible de charger le solde CYD sur Sepolia.');
      if (asset === 'CYD') throw balanceError;
    }));
    if (asset === 'CYD') {
      tasks.push(getSepoliaEthBalance(address).then((value) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setSepoliaEthBalance(formatEthUnits(value));
      }).catch(() => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setSepoliaEthBalance('');
      }));
      setHistoryError('');
      const applyHistoryRecords = (records, total) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        setHistory((current) => mergeTransferHistory(current, records));
        setHistoryTotal((current) => Math.max(current, total, records.length));
      };

      tasks.push(getRecentCydHistory(address, 50).then(({ records }) => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        historySourcesAvailable.current.rpc = true;
        setHistoryError('');
        applyHistoryRecords(records, records.length);
      }).catch(() => {
        if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
        historySourcesAvailable.current.rpc = false;
        if (!historySourcesAvailable.current.indexer) {
          setHistoryError('L’historique est momentanément indisponible. Les soldes restent accessibles ; vérifiez votre connexion ou réessayez plus tard.');
        }
      }));

      if (historyIndexerRequest.current?.address.toLowerCase() !== address.toLowerCase()) {
        const request = getIndexedHistory({ scope: 'wallet', address, limit: 50 });
        const activeRequest = { address, request };
        historyIndexerRequest.current = activeRequest;
        void request.then((historyResult) => {
          if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
          historySourcesAvailable.current.indexer = true;
          historyIndexerOffset.current = Math.max(
            historyIndexerOffset.current,
            historyResult.records.length,
          );
          setHistoryError('');
          applyHistoryRecords(historyResult.records, historyResult.total);
        }).catch(() => {
          if (accountRef.current.toLowerCase() !== address.toLowerCase()) return;
          historySourcesAvailable.current.indexer = false;
          if (!historySourcesAvailable.current.rpc) {
            setHistoryError('L’historique est momentanément indisponible. Les soldes restent accessibles ; vérifiez votre connexion ou réessayez plus tard.');
          }
        }).finally(() => {
          if (historyIndexerRequest.current === activeRequest) historyIndexerRequest.current = null;
        });
      }
    }

    await Promise.all(tasks);
  }, [account, selectedAsset, wallet, bitcoinWalletAddress, solanaWalletAddress]);

  useEffect(() => {
    if (sessionRestoreStarted.current) return;
    sessionRestoreStarted.current = true;
    let session;
    try {
      session = readWalletSession(window.sessionStorage);
    } catch (sessionError) {
      setError(`Impossible de lire la session de cet onglet : ${sessionError.message}`);
      setSessionRestoring(false);
      return;
    }
    if (!session) {
      setSessionRestoring(false);
      return;
    }

    if (!savedWalletAddresses.some((address) => address.toLowerCase() === session.address.toLowerCase())) {
      let cleanupMessage = '';
      try {
        clearWalletSession(window.sessionStorage);
      } catch (storageError) {
        cleanupMessage = ` La session externe n’a pas pu être effacée : ${storageError.message}`;
      }
      setSelectedWalletAddress(savedWalletAddresses[0] || '');
      setWalletMode('welcome');
      setError(`Cette session provenait d’un wallet externe non enregistré ici. Importez sa phrase de récupération pour utiliser le wallet local; aucun fonds n’a été déplacé.${cleanupMessage}`);
      setSessionRestoring(false);
      return;
    }

    pendingWalletSession.current = session;
    setSelectedWalletAddress(session.address);
    setSelectedAsset(session.selectedAsset || 'CYD');
    setWalletView(session.walletView);
    setDetailAssetId(session.detailAssetId);
    try {
      const walletNames = readWalletNames(window.localStorage);
      setSavedWalletNames(walletNames);
      setWalletName(walletNames[session.address.toLowerCase()]
        || defaultWalletName(session.address, savedWalletAddresses));
    } catch (nameError) {
      setWalletName(defaultWalletName(session.address, savedWalletAddresses));
      setError(`Le wallet sera ouvert, mais son nom n’a pas pu être lu : ${nameError.message}`);
    }
    walletRouteRef.current = { view: session.walletView, asset: session.selectedAsset || 'CYD' };
    setWalletMode('unlock');
    setSessionRestoring(false);
  }, [refresh]);

  useEffect(() => {
    if (!wallet || !recoveryConfirmed) return;
    try {
      saveWalletSession(window.sessionStorage, {
        address: account,
        source: 'local',
        selectedAsset,
        walletView,
        detailAssetId: walletView === 'asset-detail' ? detailAssetId : '',
      });
    } catch (sessionError) {
      setError(`Impossible de conserver la session dans cet onglet : ${sessionError.message}`);
    }
  }, [wallet, account, selectedAsset, walletView, detailAssetId, recoveryConfirmed]);

  useEffect(() => {
    if (!wallet || !selectedAsset) return undefined;
    let cancelled = false;
    let timer;
    const poll = async () => {
      try {
        await refresh();
      } catch (refreshError) {
        const message = refreshError.message || `Impossible d’actualiser le solde ${selectedAsset}.`;
        if (selectedAsset === 'CYD') setCydBalanceError(message);
        else if (selectedAsset === 'BTC') setBitcoinBalanceError(message);
        else if (selectedAsset === 'DOGE') setDogecoinBalanceError(message);
        else if (selectedAsset === 'SOL') setSolanaBalanceError(message);
        else if (selectedAsset === 'AVAX') setAvaxBalanceError(message);
        else if (Object.prototype.hasOwnProperty.call(ETHEREUM_ERC20_ASSETS, selectedAsset)) {
          setEthereumTokenBalanceErrors((current) => ({ ...current, [selectedAsset]: message }));
        } else {
          setPortfolioBalanceError(message);
        }
      } finally {
        if (!cancelled) timer = window.setTimeout(poll, 15000);
      }
    };
    timer = window.setTimeout(poll, 15000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [wallet, selectedAsset, refresh]);

  useEffect(() => {
    if (!account) {
      setBitcoinWatchAddress('');
      setBitcoinWatchAddressInput('');
      setBitcoinWatchBalance('');
      setBitcoinWatchError('');
      return;
    }
    try {
      const address = getStoredBitcoinWatchAddress(window.localStorage, account);
      setBitcoinWatchAddress(address);
      setBitcoinWatchAddressInput(address);
      setBitcoinWatchBalance('');
      setBitcoinWatchError('');
    } catch (watchError) {
      setBitcoinWatchAddress('');
      setBitcoinWatchAddressInput('');
      setBitcoinWatchBalance('');
      setBitcoinWatchError(watchError.message || 'Impossible de lire l’adresse BTC observée.');
    }
  }, [account]);

  useEffect(() => {
    if (!bitcoinWatchAddress) {
      setBitcoinWatchBalance('');
      setBitcoinWatchLoading(false);
      return undefined;
    }
    let cancelled = false;
    setBitcoinWatchLoading(true);
    setBitcoinWatchError('');
    getBitcoinBalance(bitcoinWatchAddress).then((value) => {
      if (!cancelled) setBitcoinWatchBalance(formatUtxoUnits(value));
    }).catch((watchError) => {
      if (!cancelled) {
        setBitcoinWatchBalance('');
        setBitcoinWatchError(watchError.message || 'Impossible de lire le solde de l’adresse BTC observée.');
      }
    }).finally(() => {
      if (!cancelled) setBitcoinWatchLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [bitcoinWatchAddress]);

  useEffect(() => {
    let cancelled = false;
    setSolanaWalletAddress('');
    setSolanaBalance('');
    if (!wallet) {
      setSolanaBalanceError('Un wallet local déverrouillé avec une phrase BIP-39 valide est nécessaire pour dériver votre adresse SOL.');
      return undefined;
    }

    deriveSolanaWalletAddress(wallet).then(async (address) => {
      if (cancelled) return;
      setSolanaWalletAddress(address);
      setSolanaBalanceError('');
      try {
        const value = await getSolanaBalance(address);
        if (cancelled) return;
        setSolanaBalance(formatSolUnits(value));
        setSolanaBalanceError('');
      } catch (balanceError) {
        if (cancelled) return;
        setSolanaBalance('');
        setSolanaBalanceError(balanceError.message || 'Impossible de charger le solde SOL sur Solana Mainnet.');
      }
    }).catch((derivationError) => {
      if (cancelled) return;
      setSolanaWalletAddress('');
      setSolanaBalance('');
      setSolanaBalanceError(derivationError.message || 'Impossible de dériver une adresse SOL depuis le wallet local.');
    });

    return () => {
      cancelled = true;
    };
  }, [wallet]);

  useEffect(() => {
    let cancelled = false;
    if (!activeWalletAddress || !selectedAsset) {
      setQrCode('');
      return () => {
        cancelled = true;
      };
    }

    try {
      QRCode.toDataURL(activeWalletAddress, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 240,
        color: { dark: '#11131b', light: '#ffffff' },
      }).then((dataUrl) => {
        if (!cancelled) setQrCode(dataUrl);
      }).catch((qrError) => {
        if (!cancelled) setError(qrError.message || 'Impossible de générer le code QR.');
      });
    } catch (qrError) {
      setError(qrError.message || 'Impossible de préparer le code QR de réception.');
    }

    return () => {
      cancelled = true;
    };
  }, [account, activeWalletAddress, selectedAsset]);

  useEffect(() => {
    let cancelled = false;
    setFee('');
    setFeeError('');
    setFeeLoading(false);
    const recipientIsValid = isUtxoWalletAsset(selectedAsset)
      ? isValidUtxoAddress(recipient.trim(), selectedAsset)
      : isSolanaWalletAsset(selectedAsset)
        ? isValidSolanaAddress(recipient.trim())
      : isTronWalletAsset(selectedAsset)
        ? isValidTronAddress(recipient.trim())
      : /^0x[a-fA-F0-9]{40}$/.test(recipient.trim());
    if (!wallet || !selectedAsset || !recipientIsValid
      || (isSolanaWalletAsset(selectedAsset) && !solanaWalletAddress)
      || (isTronWalletAsset(selectedAsset) && !tronWalletAddress)
      || !amount.trim()) return undefined;
    try {
      if (isUtxoWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 8, selectedAsset);
      else if (isSolanaWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 9, 'SOL');
      else if (isTronWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 6, 'TRX');
      else if (selectedAsset === 'ETH') parseEthTransferAmount(amount);
      else if (selectedAsset === 'CYD') parseCydTransferAmount(amount);
      else if (isAvalancheWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 18, 'AVAX');
      else {
        const token = ETHEREUM_ERC20_ASSETS[selectedAsset];
        if (!token) return undefined;
        parseAssetTransferAmount(amount, token.decimals, selectedAsset);
      }
    } catch {
      return undefined;
    }

    setFeeLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const estimate = isUtxoWalletAsset(selectedAsset)
          ? await estimateUtxoTransfer(wallet, selectedAsset, recipient.trim(), amount)
          : isSolanaWalletAsset(selectedAsset)
            ? await estimateSolanaTransfer(solanaWalletAddress, recipient.trim(), amount)
          : isTronWalletAsset(selectedAsset)
            ? await estimateTronTransfer(tronWalletAddress, recipient.trim(), amount)
          : selectedAsset === 'ETH'
            ? await estimateEthTransfer(wallet, recipient.trim(), amount)
          : selectedAsset === 'CYD'
            ? await estimateCydTransfer(wallet, recipient.trim(), amount)
            : isAvalancheWalletAsset(selectedAsset)
              ? await estimateAvaxTransfer(wallet, recipient.trim(), amount)
              : await estimateEthereumTokenTransfer(wallet, selectedAsset, recipient.trim(), amount);
        if (!cancelled) setFee(isUtxoWalletAsset(selectedAsset)
          ? formatUtxoUnits(estimate.fee)
          : isSolanaWalletAsset(selectedAsset)
            ? formatSolUnits(estimate.fee)
            : isTronWalletAsset(selectedAsset)
              ? formatTronUnits(estimate.fee)
          : isAvalancheWalletAsset(selectedAsset)
            ? formatAvaxUnits(estimate.fee)
            : formatEthUnits(estimate.fee, 18));
      } catch (estimateError) {
        if (!cancelled) setFeeError(estimateError.message || 'Impossible d’estimer les frais réseau.');
      } finally {
        if (!cancelled) setFeeLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [wallet, recipient, amount, selectedAsset, solanaWalletAddress, tronWalletAddress]);

  async function activateWallet(openWallet, successMessage, showRecoveryPhrase = false) {
    const enteredWalletName = walletName.trim();
    if (!enteredWalletName) {
      setError('Saisissez un nom pour identifier ce portefeuille.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const connectedWallet = await openWallet();
      const address = connectedWallet.address || await connectedWallet.getAddress();
      const updatedWalletNames = saveWalletName(
        window.localStorage,
        address,
        enteredWalletName,
      );
      const pendingSession = pendingWalletSession.current;
      const restoredSession = pendingSession?.address.toLowerCase() === address.toLowerCase()
        ? pendingSession
        : null;
      pendingWalletSession.current = null;
      clearWalletSession(window.sessionStorage);
      setIsAddingWallet(false);
      historySourcesAvailable.current = { rpc: false, indexer: false };
      historyIndexerRequest.current = null;
      historyIndexerOffset.current = 0;
      setTransactionConfirmation(null);
      setSavedWalletAddresses(getBrowserWalletAddresses());
      setSelectedWalletAddress(address);
      setWallet(connectedWallet);
      setAccount(address);
      setWalletName(enteredWalletName);
      setSavedWalletNames(updatedWalletNames);
      accountRef.current = address;
      historySourcesAvailable.current = { rpc: false, indexer: false };
      historyIndexerRequest.current = null;
      historyIndexerOffset.current = 0;
      const activeAsset = restoredSession?.selectedAsset || selectedAsset || 'CYD';
      setSelectedAsset(activeAsset);
      setBalance('');
      setEthBalance('');
      setAvaxBalance('');
      setBitcoinBalance('');
      setDogecoinBalance('');
      setTronBalance('');
      setEthereumTokenBalances({});
      setEthereumTokenBalanceErrors({});
      setPortfolioBalanceError('');
      setAvaxBalanceError('');
      setBitcoinBalanceError('');
      setDogecoinBalanceError('');
      setTronBalanceError('');
      setSepoliaEthBalance('');
      setHistory([]);
      setHistoryTotal(0);
      setTransactionConfirmation(null);
      setHistoryError('');
      setPassword('');
      setPasswordConfirmation('');
      setRecoveryInput('');
      setKeystoreFile('');
      setRecoveryPhrase(showRecoveryPhrase ? connectedWallet.mnemonic?.phrase || '' : '');
      setRecoveryConfirmed(!showRecoveryPhrase);
      setPhraseCopied(false);
      setRecoverySaved(false);
      walletRouteHistory.current = [];
      const activeView = restoredSession?.walletView || initialWalletView;
      const activeDetailAssetId = restoredSession?.detailAssetId || '';
      setDetailAssetId(activeDetailAssetId);
      walletRouteRef.current = { view: activeView, asset: activeAsset };
      setWalletView(activeView);
      const showUnlockNotice = (message) => {
        window.clearTimeout(noticeTimer.current);
        setNotice(message);
        if (successMessage.startsWith('Portefeuille déverrouillé.')) {
          noticeTimer.current = window.setTimeout(() => {
            setNotice((current) => current === message ? '' : current);
          }, 2500);
        }
      };
      if (CHAIN.tokenAddress && CHAIN.deploymentBlock > 0) {
        showUnlockNotice(successMessage);
        setBusy(false);
        void refresh(address, activeAsset, connectedWallet).catch((refreshError) => {
          setError(refreshError.message || 'Impossible de charger les soldes du portefeuille.');
        });
      } else {
        setBalance('0');
        showUnlockNotice(`${successMessage} Le contrat CYD reste à déployer sur le réseau Claydecoin.`);
      }
    } catch (walletError) {
      setError(walletError.message || 'Impossible d’ouvrir ce portefeuille.');
    } finally {
      setBusy(false);
    }
  }

  function submitWallet(event) {
    event.preventDefault();
    if (!walletName.trim()) {
      setError('Saisissez un nom pour identifier ce portefeuille.');
      return;
    }
    if (walletMode === 'create') {
      if (!isStrongWalletPassword(password)) {
        setError(WALLET_PASSWORD_POLICY_MESSAGE);
        return;
      }
      if (password !== passwordConfirmation) {
        setError('Les mots de passe ne correspondent pas.');
        return;
      }
      return activateWallet(
        () => createBrowserWallet(password),
        'Portefeuille créé et chiffré dans ce navigateur. Téléchargez une sauvegarde dans Paramètres.',
        true,
      );
    }
    if (walletMode === 'phrase') {
      if (!isStrongWalletPassword(password)) {
        setError(WALLET_PASSWORD_POLICY_MESSAGE);
        return;
      }
      if (password !== passwordConfirmation) {
        setError('Les mots de passe ne correspondent pas.');
        return;
      }
      return activateWallet(
        () => importBrowserWalletFromPhrase(recoveryInput, password),
        'Phrase de récupération importée et chiffrée dans ce navigateur.',
      );
    }
    if (walletMode === 'keystore') {
      return activateWallet(
        () => importBrowserWallet(keystoreFile, password),
        'Portefeuille chiffré importé et déverrouillé.',
      );
    }
    return activateWallet(
      () => unlockBrowserWallet(password, selectedWalletAddress),
      'Portefeuille déverrouillé. La clé reste dans ce navigateur.',
    );
  }

  async function copyRecoveryPhrase() {
    try {
      await navigator.clipboard.writeText(recoveryPhrase);
      setPhraseCopied(true);
      setNotice('Phrase copiée. Sauvegardez-la hors ligne : elle ne pourra pas être récupérée si vous la perdez.');
      setError('');
    } catch (copyError) {
      setError(copyError.message || 'Impossible de copier la phrase automatiquement. Vous pouvez la recopier sur papier.');
    }
  }

  function acknowledgeManualPhraseCopy() {
    setPhraseCopied(true);
    setError('');
    setNotice('Vous confirmez avoir recopié la phrase. Vérifiez que tous les mots sont conservés dans le bon ordre.');
  }

  function confirmRecoveryPhrase() {
    setRecoveryPhrase('');
    setRecoveryConfirmed(true);
    setPhraseCopied(false);
    setRecoverySaved(false);
    setNotice('Phrase confirmée et masquée. Gardez votre sauvegarde dans un lieu sûr.');
  }

  function closeSecretPhraseDialog() {
    setSecretPhraseDialog('');
    setSecretPhraseWarningAcknowledged(false);
    setSecretPhraseRevealAcknowledged(false);
    setSecretPhraseVisible(false);
  }

  function openSecretPhraseWarning() {
    if (!wallet?.mnemonic?.phrase) {
      setError('Aucune phrase secrète récupérable n’est disponible pour ce wallet. Le keystore ne permet pas de reconstruire les mots.');
      return;
    }
    setSecretPhraseWarningAcknowledged(false);
    setSecretPhraseRevealAcknowledged(false);
    setSecretPhraseVisible(false);
    setSecretPhraseDialog('warning');
  }

  function continueToSecretPhrase() {
    if (!secretPhraseWarningAcknowledged) return;
    setSecretPhraseDialog('reveal');
    setSecretPhraseRevealAcknowledged(false);
    setSecretPhraseVisible(false);
  }

  function revealSecretPhrase() {
    if (!secretPhraseRevealAcknowledged || !wallet?.mnemonic?.phrase) return;
    setSecretPhraseVisible(true);
  }

  async function readKeystoreFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setError('Le fichier de portefeuille dépasse la taille maximale de 1 Mo.');
      event.target.value = '';
      return;
    }
    try {
      setKeystoreFile(await file.text());
      setError('');
    } catch (fileError) {
      setError(fileError.message || 'Impossible de lire ce fichier.');
    }
  }

  function lockWallet() {
    closeSecretPhraseDialog();
    setSidebarOpen(false);
    pendingWalletSession.current = null;
    try {
      clearWalletSession(window.sessionStorage);
    } catch (sessionError) {
      setError(`Impossible d’effacer la session temporaire de cet onglet : ${sessionError.message}`);
    }
    setTransactionConfirmation(null);
    setWallet(null);
    setAccount('');
    setWalletName('');
    accountRef.current = '';
    historySourcesAvailable.current = { rpc: false, indexer: false };
    historyIndexerRequest.current = null;
    historyIndexerOffset.current = 0;
    setBalance('');
    setEthBalance('');
    setAvaxBalance('');
    setBitcoinBalance('');
    setDogecoinBalance('');
    setTronBalance('');
    setEthereumTokenBalances({});
    setEthereumTokenBalanceErrors({});
    setPortfolioBalanceError('');
    setAvaxBalanceError('');
    setBitcoinBalanceError('');
    setDogecoinBalanceError('');
    setTronBalanceError('');
    setSepoliaEthBalance('');
    setHistory([]);
    setHistoryTotal(0);
    setHistoryError('');
    setRecoveryPhrase('');
    setRecoveryConfirmed(false);
    setRecoverySaved(false);
    setTransferReview(null);
    setFee('');
    setFeeError('');
    setPassword('');
    setPasswordConfirmation('');
    setRecoveryInput('');
    setKeystoreFile('');
    setWalletView('home');
    walletRouteHistory.current = [];
    walletRouteRef.current = { view: 'home', asset: '' };
    const addresses = getBrowserWalletAddresses();
    setSavedWalletAddresses(addresses);
    setSelectedWalletAddress(addresses[0] || '');
    setWalletMode('welcome');
    setPhraseCopied(false);
    setNotice('Portefeuille verrouillé dans cette page.');
    setQrCode('');
    window.clearTimeout(buyDialogTimer.current);
    setBuyDialogOpen(false);
    setBuyDialogClosing(false);
    setSelectedAsset('');
  }

  function addWallet() {
    setAboutDialogOpen(false);
    setSidebarOpen(false);
    setWalletMode('welcome');
    setWalletName('');
    setSelectedWalletAddress(savedWalletAddresses[0] || '');
    setPassword('');
    setPasswordConfirmation('');
    setRecoveryInput('');
    setKeystoreFile('');
    setError('');
    setNotice('');
    setIsAddingWallet(true);
  }

  function cancelAddWallet() {
    setIsAddingWallet(false);
    setWalletMode('welcome');
    setPassword('');
    setPasswordConfirmation('');
    setRecoveryInput('');
    setKeystoreFile('');
    setWalletName(savedWalletNames[account.toLowerCase()]
      || defaultWalletName(account, savedWalletAddresses));
    setError('');
  }

  function selectSavedWalletAddress(address) {
    setSelectedWalletAddress(address);
    try {
      const walletNames = readWalletNames(window.localStorage);
      setSavedWalletNames(walletNames);
      setWalletName(walletNames[address.toLowerCase()]
        || defaultWalletName(address, savedWalletAddresses));
    } catch (nameError) {
      setError(nameError.message || 'Impossible de lire le nom du portefeuille.');
      setWalletName(defaultWalletName(address, savedWalletAddresses));
    }
  }

  function openSavedWalletPicker() {
    const address = selectedWalletAddress || savedWalletAddresses[0];
    if (!address) return;
    selectSavedWalletAddress(address);
    setWalletMode('unlock');
  }

  function openSavedWallet(address) {
    if (address.toLowerCase() === account.toLowerCase()) {
      setSidebarOpen(false);
      return;
    }
    selectSavedWalletAddress(address);
    setWalletMode('unlock');
    setPassword('');
    setError('');
    setSidebarOpen(false);
    setIsAddingWallet(true);
  }

  function backupWallet() {
    try {
      downloadWalletBackup(account);
      setNotice('Sauvegarde chiffrée téléchargée. Conservez-la avec son mot de passe.');
    } catch (backupError) {
      setError(backupError.message || 'Impossible de télécharger la sauvegarde.');
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(activeWalletAddress);
      const message = 'Adresse copiée.';
      window.clearTimeout(noticeTimer.current);
      setNotice(message);
      noticeTimer.current = window.setTimeout(() => {
        setNotice((current) => current === message ? '' : current);
      }, 2500);
    } catch {
      setError('Impossible de copier l’adresse automatiquement.');
    }
  }

  async function submitTransfer(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setFeeError('');
    if (!wallet) {
      setError('Déverrouillez votre portefeuille avant le transfert.');
      return;
    }
    if (!isSupportedWalletAsset(selectedAsset)) {
      setError(`Les transferts de ${selectedAsset || 'cet actif'} ne sont pas encore pris en charge.`);
      return;
    }
    if (!selectedAsset) {
      setError('Choisissez un actif avant de préparer un transfert.');
      return;
    }
    if (isBitcoinWalletAsset(selectedAsset) && !bitcoinWalletAddress) {
      setError('Déverrouillez un wallet local créé/importé avec une phrase BIP-39 valide pour dériver votre adresse BTC.');
      return;
    }
    if (isSolanaWalletAsset(selectedAsset) && !solanaWalletAddress) {
      setError('Un wallet local déverrouillé avec une phrase BIP-39 valide est nécessaire pour dériver votre adresse SOL.');
      return;
    }
    if (isTronWalletAsset(selectedAsset) && !tronWalletAddress) {
      setError('Un wallet local déverrouillé avec une phrase BIP-39 valide est nécessaire pour dériver votre adresse TRX.');
      return;
    }
    const recipientIsValid = isUtxoWalletAsset(selectedAsset)
      ? isValidUtxoAddress(recipient.trim(), selectedAsset)
      : isSolanaWalletAsset(selectedAsset)
        ? isValidSolanaAddress(recipient.trim())
      : isTronWalletAsset(selectedAsset)
        ? isValidTronAddress(recipient.trim())
      : /^0x[a-fA-F0-9]{40}$/.test(recipient.trim());
    if (!recipientIsValid) {
      setError(isUtxoWalletAsset(selectedAsset)
        ? `Saisissez une adresse ${selectedAsset} valide sur son réseau principal.`
        : isSolanaWalletAsset(selectedAsset)
          ? 'Saisissez une adresse de destinataire Solana valide.'
        : isTronWalletAsset(selectedAsset)
          ? 'Saisissez une adresse de destinataire TRON Mainnet valide.'
        : 'Saisissez une adresse de portefeuille valide.');
      return;
    }
    try {
      if (isUtxoWalletAsset(selectedAsset)) parseUtxoAmount(amount, selectedAsset);
      else if (isSolanaWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 9, 'SOL');
      else if (isTronWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 6, 'TRX');
      else if (selectedAsset === 'ETH') parseEthTransferAmount(amount);
      else if (selectedAsset === 'CYD') parseCydTransferAmount(amount);
      else if (isAvalancheWalletAsset(selectedAsset)) parseAssetTransferAmount(amount, 18, 'AVAX');
      else {
        const token = getEthereumErc20Asset(selectedAsset);
        parseAssetTransferAmount(amount, token.decimals, selectedAsset);
      }
    } catch (amountError) {
      setError(amountError.message);
      return;
    }

    try {
      const estimate = isUtxoWalletAsset(selectedAsset)
          ? await estimateUtxoTransfer(wallet, selectedAsset, recipient.trim(), amount)
        : isSolanaWalletAsset(selectedAsset)
          ? await estimateSolanaTransfer(solanaWalletAddress, recipient.trim(), amount)
          : isTronWalletAsset(selectedAsset)
            ? await estimateTronTransfer(tronWalletAddress, recipient.trim(), amount)
        : selectedAsset === 'ETH'
          ? await estimateEthTransfer(wallet, recipient.trim(), amount)
        : selectedAsset === 'CYD'
          ? await estimateCydTransfer(wallet, recipient.trim(), amount)
          : isAvalancheWalletAsset(selectedAsset)
            ? await estimateAvaxTransfer(wallet, recipient.trim(), amount)
            : await estimateEthereumTokenTransfer(wallet, selectedAsset, recipient.trim(), amount);
      setFee(isUtxoWalletAsset(selectedAsset)
        ? formatUtxoUnits(estimate.fee)
        : isSolanaWalletAsset(selectedAsset)
          ? formatSolUnits(estimate.fee)
        : isTronWalletAsset(selectedAsset)
          ? formatTronUnits(estimate.fee)
        : isAvalancheWalletAsset(selectedAsset)
          ? formatAvaxUnits(estimate.fee)
          : formatEthUnits(estimate.fee, 18));
      setTransferReview({
        recipient: recipient.trim(),
        amount: amount.trim(),
        asset: selectedAsset,
        fee: estimate.fee,
        feeRate: estimate.feeRate,
        sourceAddress: isBitcoinWalletAsset(selectedAsset)
          ? bitcoinWalletAddress
          : isSolanaWalletAsset(selectedAsset)
            ? solanaWalletAddress
            : isTronWalletAsset(selectedAsset) ? tronWalletAddress : '',
      });
    } catch (reviewError) {
      setError(reviewError.message || 'Impossible de préparer le transfert.');
    }
  }

  async function confirmTransfer() {
    if (!wallet || !transferReview || (recoveryPhrase && !recoveryConfirmed)) return;
    if (!isSupportedWalletAsset(transferReview.asset)) {
      setTransferReview(null);
      setError('Cet actif ne dispose pas encore d’un connecteur de transfert compatible. Aucun transfert n’a été envoyé.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const utxoTransfer = isUtxoWalletAsset(transferReview.asset);
      const solanaTransfer = isSolanaWalletAsset(transferReview.asset);
      const tronTransfer = isTronWalletAsset(transferReview.asset);
      const transaction = utxoTransfer
        ? await sendUtxoTransfer(
            wallet,
            transferReview.asset,
            transferReview.recipient,
            transferReview.amount,
            transferReview.fee,
            transferReview.sourceAddress,
          )
        : solanaTransfer
          ? await sendSolanaTransfer(
            wallet,
            transferReview.sourceAddress,
            transferReview.recipient,
            transferReview.amount,
            transferReview.fee,
          )
        : tronTransfer
          ? await sendTronTransfer(
            wallet,
            transferReview.sourceAddress,
            transferReview.recipient,
            transferReview.amount,
            transferReview.fee,
          )
        : transferReview.asset === 'ETH'
          ? await sendEth(wallet, transferReview.recipient, transferReview.amount)
        : transferReview.asset === 'CYD'
          ? await sendCyd(wallet, transferReview.recipient, transferReview.amount)
          : isAvalancheWalletAsset(transferReview.asset)
            ? await sendAvax(wallet, transferReview.recipient, transferReview.amount)
            : await sendEthereumToken(wallet, transferReview.asset, transferReview.recipient, transferReview.amount);
      setTransferReview(null);
      const networkName = getWalletAssetNetworkName(transferReview.asset);
      if (utxoTransfer) {
        setRecipient('');
        setAmount('');
        setNotice(`Transaction diffusée ${shorten(transaction.hash)}. En attente de confirmation sur ${networkName}.`);
        setTransactionConfirmation({
          direction: 'sent',
          status: 'pending',
          asset: transferReview.asset,
          amount: formatUtxoUnits(parseUtxoAmount(transferReview.amount, transferReview.asset)),
          from: isBitcoinWalletAsset(transferReview.asset)
            ? transferReview.sourceAddress
            : activeWalletAddress,
          to: transferReview.recipient,
          hash: transaction.hash,
          count: 1,
          fee: formatUtxoUnits(transferReview.fee),
          balance: '',
        });
        void refresh(account, transferReview.asset).catch((refreshError) => {
          setError(refreshError.message || `Impossible d’actualiser le solde ${transferReview.asset}.`);
        });
        return;
      }
      if (solanaTransfer) {
        setRecipient('');
        setAmount('');
        const confirmation = {
          direction: 'sent',
          status: 'confirmed',
          asset: 'SOL',
          amount: formatSolUnits(parseAssetTransferAmount(transferReview.amount, 9, 'SOL')),
          from: transferReview.sourceAddress,
          to: transferReview.recipient,
          hash: transaction.hash,
          count: 1,
          fee: formatSolUnits(transaction.fee),
          balance: '',
        };
        setTransactionConfirmation(confirmation);
        setNotice(`Transaction confirmée ${shorten(transaction.hash)} sur Solana Mainnet.`);
        try {
          const updatedBalance = formatSolUnits(await getSolanaBalance(transferReview.sourceAddress));
          if (accountRef.current.toLowerCase() !== account.toLowerCase()) return;
          setSolanaBalance(updatedBalance);
          setTransactionConfirmation({ ...confirmation, balance: updatedBalance });
        } catch (balanceError) {
          if (accountRef.current.toLowerCase() === account.toLowerCase()) {
            setError(`Transaction confirmée, mais impossible d’actualiser le solde SOL : ${balanceError.message || 'le RPC est momentanément indisponible.'}`);
          }
        }
        void refresh(account, transferReview.asset).catch((refreshError) => {
          setError(refreshError.message || 'Impossible d’actualiser le solde SOL.');
        });
        return;
      }
      if (tronTransfer) {
        setRecipient('');
        setAmount('');
        const confirmation = {
          direction: 'sent',
          status: 'pending',
          asset: 'TRX',
          amount: formatTronUnits(transaction.amount),
          from: transferReview.sourceAddress,
          to: transferReview.recipient,
          hash: transaction.hash,
          count: 1,
          fee: formatTronUnits(transaction.fee),
          balance: '',
        };
        setTransactionConfirmation(confirmation);
        setNotice(`Transaction diffusée ${shorten(transaction.hash)} sur TRON Mainnet; vérifiez sa confirmation sur Tronscan.`);
        try {
          const updatedBalance = formatTronUnits(await getTronBalance(transferReview.sourceAddress));
          if (accountRef.current.toLowerCase() !== account.toLowerCase()) return;
          setTronBalance(updatedBalance);
          setTransactionConfirmation({ ...confirmation, balance: updatedBalance });
        } catch (balanceError) {
          if (accountRef.current.toLowerCase() === account.toLowerCase()) {
            setError(`Transaction diffusée, mais impossible d’actualiser le solde TRX : ${balanceError.message || 'le RPC est momentanément indisponible.'}`);
          }
        }
        void refresh(account, transferReview.asset).catch((refreshError) => {
          setError(refreshError.message || 'Impossible d’actualiser le solde TRX.');
        });
        return;
      }
      setNotice(`Transaction envoyée ${shorten(transaction.hash)}. En attente de confirmation sur ${networkName}…`);
      const receipt = await transaction.wait(1);
      if (receipt.status !== 1) throw new Error('La transaction a été incluse, mais elle a échoué.');
      setRecipient('');
      setAmount('');
      setNotice('');
      const confirmation = {
        direction: 'sent',
        asset: transferReview.asset,
        amount: transferReview.asset === 'CYD'
          ? formatCydUnits(parseCydTransferAmount(transferReview.amount), 18)
          : transferReview.asset === 'ETH'
            ? formatEthUnits(parseEthTransferAmount(transferReview.amount), 18)
            : isUtxoWalletAsset(transferReview.asset)
              ? formatUtxoUnits(parseUtxoAmount(transferReview.amount, transferReview.asset))
              : isAvalancheWalletAsset(transferReview.asset)
              ? formatAvaxUnits(parseAssetTransferAmount(transferReview.amount, 18, 'AVAX'), 18)
              : formatAssetUnits(
                parseAssetTransferAmount(
                  transferReview.amount,
                  getEthereumErc20Asset(transferReview.asset).decimals,
                  transferReview.asset,
                ),
                getEthereumErc20Asset(transferReview.asset).decimals,
              ),
        from: account,
        to: transferReview.recipient,
        hash: transaction.hash,
        count: 1,
        fee: receipt.fee === null || receipt.fee === undefined
          ? ''
          : formatEthUnits(receipt.fee, 18),
      };
      try {
        const updatedBalance = transferReview.asset === 'CYD'
          ? await getCydBalance(account)
          : transferReview.asset === 'ETH'
            ? await getMainnetEthBalance(account)
            : isAvalancheWalletAsset(transferReview.asset)
              ? await getAvaxBalance(account)
              : await getEthereumTokenBalance(account, transferReview.asset);
        const formattedBalance = transferReview.asset === 'CYD'
          ? formatCydUnits(updatedBalance, 4)
          : transferReview.asset === 'ETH'
            ? formatEthUnits(updatedBalance, 18)
            : isUtxoWalletAsset(transferReview.asset)
              ? formatUtxoUnits(updatedBalance)
              : isAvalancheWalletAsset(transferReview.asset)
              ? formatAvaxUnits(updatedBalance)
              : formatAssetUnits(
                updatedBalance,
                getEthereumErc20Asset(transferReview.asset).decimals,
              );
        if (accountRef.current.toLowerCase() !== account.toLowerCase()) return;
        if (transferReview.asset === 'CYD') {
          setBalance(formattedBalance);
        } else if (transferReview.asset === 'ETH') {
          setEthBalance(formattedBalance);
        } else if (isUtxoWalletAsset(transferReview.asset)) {
          if (transferReview.asset === 'BTC') setBitcoinBalance(formattedBalance);
          else setDogecoinBalance(formattedBalance);
        } else if (isAvalancheWalletAsset(transferReview.asset)) {
          setAvaxBalance(formattedBalance);
        } else {
          setEthereumTokenBalances((current) => ({
            ...current,
            [transferReview.asset]: formattedBalance,
          }));
        }
        setTransactionConfirmation({ ...confirmation, balance: formattedBalance });
      } catch (refreshError) {
        if (accountRef.current.toLowerCase() === account.toLowerCase()) {
          setError(`Transaction confirmée, mais impossible d’actualiser le solde : ${refreshError.message || 'le RPC est momentanément indisponible.'}`);
          setTransactionConfirmation({ ...confirmation, balance: '' });
        }
      }
      void refresh(account, transferReview.asset).catch((refreshError) => {
        setError(refreshError.message || 'Impossible d’actualiser le solde et l’historique.');
      });
    } catch (transferError) {
      setError(transferError.message || 'Le transfert a échoué.');
    } finally {
      setBusy(false);
    }
  }

  async function copyText(value, successMessage) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(successMessage);
    } catch {
      setError('Impossible de copier automatiquement. Sélectionnez puis copiez le texte.');
    }
  }

  async function shareReceiveAddress() {
    if (!activeWalletAddress) {
      setError('L’adresse de réception n’est pas encore disponible.');
      return;
    }
    if (!navigator.share) {
      await copyText(
        activeWalletAddress,
        'Adresse copiée.',
      );
      return;
    }
    try {
      await navigator.share({
        title: `Recevoir ${selectedAsset}`,
        text: `Envoyer ${selectedAsset} à ${activeWalletAddress}`,
      });
    } catch (shareError) {
      if (shareError.name !== 'AbortError') {
        setError(shareError.message || 'Impossible de partager le lien de réception.');
      }
    }
  }

  function openTransfer() {
    setSidebarOpen(false);
    if (!isSupportedWalletAsset(selectedAsset)) {
      setRecipient('');
      setAmount('');
      setFee('');
      setTransferReview(null);
      setError('');
      setNotice('');
      navigateWalletView('send', '');
      return;
    }
    if (isBitcoinWalletAsset(selectedAsset) && !bitcoinWalletAddress) {
      setError('Déverrouillez un wallet local créé/importé avec une phrase BIP-39 valide pour dériver votre adresse BTC.');
      return;
    }
    if (isSolanaWalletAsset(selectedAsset) && !solanaWalletAddress) {
      void chooseAsset(selectedAsset, 'send');
      return;
    }
    if (isDogecoinWalletAsset(selectedAsset) && !activeWalletAddress) {
      setError('Un wallet local avec une phrase BIP-39 valide est nécessaire pour dériver votre adresse DOGE.');
      return;
    }
    setTransferReview(null);
    navigateWalletView('send');
  }

  function openReceive() {
    setSidebarOpen(false);
    if (!selectedAsset) {
      navigateWalletView('home');
      setError('Choisissez d’abord un actif à recevoir.');
      return;
    }
    if (!isSupportedWalletAsset(selectedAsset)) {
      setError(`La réception de ${selectedAsset} n’est pas encore configurée. N’utilisez pas l’adresse affichée pour cet actif.`);
      return;
    }
    if (isBitcoinWalletAsset(selectedAsset) && !bitcoinWalletAddress) {
      setError('Déverrouillez un wallet local créé/importé avec une phrase BIP-39 valide pour dériver votre adresse BTC.');
      return;
    }
    if (isSolanaWalletAsset(selectedAsset) && !solanaWalletAddress) {
      void chooseAsset(selectedAsset, 'receive');
      return;
    }
    if (isDogecoinWalletAsset(selectedAsset) && !activeWalletAddress) {
      setError('Une phrase de récupération BIP-39 valide dans le wallet local est nécessaire pour dériver une adresse DOGE. Aucune extension externe n’est requise.');
      return;
    }
    navigateWalletView('receive');
  }

  function handleSaveBitcoinWatchAddress(event) {
    event.preventDefault();
    setBitcoinWatchError('');
    try {
      if (!bitcoinWatchAddressInput.trim()) {
        throw new Error('Saisissez une adresse Bitcoin Mainnet publique à observer.');
      }
      const address = saveBitcoinWatchAddress(
        window.localStorage,
        account,
        bitcoinWatchAddressInput,
      );
      setBitcoinWatchAddress(address);
      setBitcoinWatchAddressInput(address);
      setBitcoinWatchBalance('');
      setNotice(address
        ? 'Adresse BTC enregistrée en lecture seule. La DApp ne peut pas dépenser ses fonds.'
        : 'Adresse BTC observée supprimée.');
    } catch (watchError) {
      setBitcoinWatchError(watchError.message || 'Impossible d’enregistrer cette adresse BTC.');
    }
  }

  function handleClearBitcoinWatchAddress() {
    try {
      saveBitcoinWatchAddress(window.localStorage, account, '');
      setBitcoinWatchAddress('');
      setBitcoinWatchAddressInput('');
      setBitcoinWatchBalance('');
      setBitcoinWatchError('');
      setNotice('Adresse BTC observée supprimée.');
    } catch (watchError) {
      setBitcoinWatchError(watchError.message || 'Impossible de supprimer cette adresse BTC observée.');
    }
  }

  function openAssetDetails(asset, source = 'market') {
    const assetId = typeof asset === 'string' ? asset : asset?.id;
    if (!assetId) {
      setError('Impossible d’ouvrir la fiche : identifiant d’actif manquant.');
      return;
    }
    setDetailAssetId(assetId);
    setDetailSource(source);
    setDetailQuote(null);
    setSidebarOpen(false);
    setError('');
    navigateWalletView('asset-detail');
    const assetDetails = getDetailAsset(assetId, marketQuotes, stockQuotes);
    if (assetDetails?.walletAsset) {
      void refresh(account, assetDetails.walletAsset).catch((refreshError) => {
        setError(refreshError.message || `Impossible d’actualiser le solde ${assetDetails.walletAsset}.`);
      });
    }
  }

  function toggleFavorite(assetId) {
    const nextFavorites = favoriteAssetIds.includes(assetId)
      ? favoriteAssetIds.filter((id) => id !== assetId)
      : [...favoriteAssetIds, assetId];
    try {
      window.localStorage.setItem('clayde.favorite-assets', JSON.stringify(nextFavorites));
      setFavoriteAssetIds(nextFavorites);
    } catch (favoriteError) {
      setError(`Impossible d’enregistrer ce favori : ${favoriteError.message}`);
    }
  }

  function retryWalletNfts() {
    setNftRetry((attempt) => attempt + 1);
  }

  async function loadMoreWalletNfts() {
    const requestAddress = account;
    const networksWithMore = NFT_NETWORKS.filter((network) => nftCursors[network]);
    if (nftLoadingMore || networksWithMore.length === 0) return;
    setNftLoadingMore(true);
    const results = await Promise.allSettled(networksWithMore.map((network) => (
      fetchWalletNfts(requestAddress, network, nftCursors[network])
    )));
    if (accountRef.current.toLowerCase() !== requestAddress.toLowerCase()) {
      setNftLoadingMore(false);
      return;
    }
    const fulfilled = results.flatMap((result, index) => (
      result.status === 'fulfilled'
        ? [{ network: networksWithMore[index], ...result.value }]
        : []
    ));
    const failures = results.flatMap((result, index) => (
      result.status === 'rejected'
        ? [`${NFT_NETWORK_NAMES[networksWithMore[index]]} : ${result.reason?.message || String(result.reason)}`]
        : []
    ));
    if (fulfilled.length) {
      setNftItems((current) => mergeUniqueNfts(current, fulfilled.flatMap(({ items }) => items)));
      setNftCursors((current) => ({
        ...current,
        ...Object.fromEntries(fulfilled.map(({ network, nextPageParams }) => [network, nextPageParams])),
      }));
    }
    setNftError(failures.length ? `Chargement partiel : ${failures.join(' · ')}` : '');
    setNftLoadingMore(false);
  }

  async function chooseAsset(asset, targetView = 'home') {
    setAmount('');
    setTransferReview(null);
    setFee('');
    setError('');
    setNotice('');
    if (asset && isBitcoinWalletAsset(asset)) {
      if (!bitcoinWalletAddress) {
        setError('Ce wallet ne contient pas de phrase BIP-39 utilisable pour dériver une adresse BTC. Ouvrez ou importez le wallet local compatible.');
        return;
      }
      navigateWalletView(targetView, asset);
      void refresh(account, asset).catch((assetError) => {
        setError(assetError.message || 'Impossible de charger le solde BTC.');
      });
      return;
    }
    if (asset && isSolanaWalletAsset(asset)) {
      setBusy(true);
      try {
        const address = solanaWalletAddress || await deriveSolanaWalletAddress(wallet);
        setSolanaWalletAddress(address);
        navigateWalletView(targetView, asset);
        try {
          const currentBalance = await getSolanaBalance(address);
          setSolanaBalance(formatSolUnits(currentBalance));
          setSolanaBalanceError('');
        } catch (balanceError) {
          setSolanaBalance('');
          setSolanaBalanceError(balanceError.message || 'Impossible de charger le solde SOL sur Solana Mainnet.');
        }
      } catch (derivationError) {
        setError(derivationError.message || 'Impossible de dériver une adresse SOL depuis le wallet local.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (asset && isTronWalletAsset(asset)) {
      if (!tronWalletAddress) {
        setError('Ce wallet ne contient pas de phrase BIP-39 utilisable pour dériver une adresse TRX. Ouvrez ou importez le wallet local compatible.');
        return;
      }
      setBusy(true);
      navigateWalletView(targetView, asset);
      try {
        const currentBalance = await getTronBalance(tronWalletAddress);
        setTronBalance(formatTronUnits(currentBalance));
        setTronBalanceError('');
      } catch (balanceError) {
        setTronBalance('');
        setTronBalanceError(balanceError.message || 'Impossible de charger le solde TRX sur TRON Mainnet.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (asset && isDogecoinWalletAsset(asset) && wallet) {
      try {
        deriveUtxoWalletAddress(wallet, asset);
      } catch (deriveError) {
        setError(deriveError.message || `Impossible de dériver l’adresse ${asset} de ce wallet.`);
        return;
      }
    }
    navigateWalletView(targetView, asset);
    if (asset && wallet) {
      void refresh(account, asset).catch((assetError) => {
        setError(assetError.message || 'Impossible de charger le solde de cet actif.');
      });
    }
  }

  function navigateWalletView(view, asset = walletRouteRef.current.asset) {
    const current = walletRouteRef.current;
    if (current.view === view && current.asset === asset) return;
    walletRouteHistory.current.push(current);
    walletRouteRef.current = { view, asset };
    setWalletView(view);
    if (current.asset !== asset) {
      setSelectedAsset(asset);
    }
  }

  function goBackWalletView() {
    const current = walletRouteRef.current;
    const previous = walletRouteHistory.current.pop()
      || (current.view !== 'home' ? { view: 'home', asset: current.asset } : null);
    if (!previous) return;
    walletRouteRef.current = previous;
    setWalletView(previous.view);
    if (current.asset !== previous.asset) {
      setSelectedAsset(previous.asset);
      if (previous.asset) {
        void refresh(account, previous.asset).catch((assetError) => {
          setError(assetError.message || 'Impossible de charger le solde de cet actif.');
        });
      }
    }
  }

  async function loadMoreHistory() {
    if (!account || historyLoading) return;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const result = await getIndexedHistory({
        scope: 'wallet',
        address: account,
        offset: historyIndexerOffset.current,
        limit: 50,
      });
      historyIndexerOffset.current += result.records.length;
      setHistory((current) => mergeTransferHistory(current, result.records));
      setHistoryTotal((current) => Math.max(current, result.total));
    } catch (historyError) {
      setHistoryError(`Historique temporairement indisponible : ${historyError.message || 'indexeur indisponible.'}`);
    } finally {
      setHistoryLoading(false);
    }
  }

  const displayedWalletAddresses = savedWalletAddresses;
  const walletAccessProps = {
    mode: walletMode,
    setMode: setWalletMode,
    walletName,
    setWalletName,
    password,
    setPassword,
    passwordConfirmation,
    setPasswordConfirmation,
    recoveryInput,
    setRecoveryInput,
    keystoreFile,
    onFileChange: readKeystoreFile,
    onSubmit: submitWallet,
    busy,
    savedWalletAddresses,
    savedWalletNames,
    selectedWalletAddress,
    setSelectedWalletAddress: selectSavedWalletAddress,
    onOpenSavedWallet: openSavedWalletPicker,
    onCancel: isAddingWallet ? cancelAddWallet : undefined,
  };

  return (
    <div className={`wallet-shell ${wallet ? 'wallet-connected-shell' : 'wallet-access-shell'} ${wallet && walletView === 'market' ? 'wallet-market-shell' : ''} ${wallet && recoveryConfirmed && walletView === 'home' ? 'wallet-trust-home-shell' : ''} ${wallet && recoveryConfirmed && walletView === 'asset-detail' ? 'wallet-asset-detail-shell' : ''} ${wallet && recoveryConfirmed && walletView === 'nfts' ? 'wallet-nft-shell' : ''}`}>
      {wallet && sidebarOpen && <button className="wallet-sidebar-backdrop" type="button" onClick={() => setSidebarOpen(false)} aria-label="Fermer le menu" />}
      {wallet && <aside ref={sidebarRef} className={`wallet-sidebar ${sidebarVisible ? 'is-open' : ''}`} aria-hidden={!sidebarVisible}>
        <div className="wallet-sidebar-header">
          <BackButton className="sidebar-back-button" onClick={() => setSidebarOpen(false)} />
          <button className="wallet-brand" type="button" onClick={() => { navigateWalletView('home'); setSidebarOpen(false); }}><span className="brand-mark">C</span><span>CLAYDE</span></button>
        </div>
        <nav className="wallet-nav">
          <button className={walletView === 'home' ? 'active' : ''} onClick={() => { navigateWalletView('home'); setSidebarOpen(false); }}><FaHome />Aperçu</button>
          <button className={walletView === 'nfts' ? 'active' : ''} onClick={() => { navigateWalletView('nfts'); setSidebarOpen(false); }}><FaImage />NFT</button>
          <button className={walletView === 'send' ? 'active' : ''} onClick={openTransfer}><FaPaperPlane />Envoyer</button>
          <button className={walletView === 'receive' ? 'active' : ''} onClick={openReceive}><FaArrowDown />Recevoir</button>
          {wallet && <button className={walletView === 'settings' ? 'active' : ''} onClick={() => { navigateWalletView('settings'); setSidebarOpen(false); }}><FaWallet />Paramètres</button>}
          <button type="button" onClick={addWallet}><FaPlus />Ajouter un portefeuille</button>
        </nav>
        <div className="wallet-switcher" aria-label="Portefeuilles">
          <span className="wallet-switcher-heading">Mes portefeuilles</span>
          {displayedWalletAddresses.map((address, index) => {
            const name = savedWalletNames[address.toLowerCase()]
              || defaultWalletName(address, displayedWalletAddresses);
            return (
              <button
                className={address.toLowerCase() === account.toLowerCase() ? 'is-active' : ''}
                type="button"
                key={address}
                onClick={() => openSavedWallet(address)}
                title={name || `Wallet ${index + 1}`}
              >
                <FaWallet />
                <span>{name || `Wallet ${index + 1}`}</span>
                {address.toLowerCase() === account.toLowerCase() && <small>Actif</small>}
              </button>
            );
          })}
        </div>
        <div className="wallet-sidebar-footer">
          <span className="wallet-network"><span className={wallet ? 'online-dot' : 'offline-dot'} />
            {selectedAsset === 'CYD' ? 'Ethereum Sepolia · CYD' : getWalletAssetNetworkName(selectedAsset)}
          </span>
          <button type="button" onClick={() => { setAboutDialogOpen(true); setSidebarOpen(false); }}>À propos <FaInfoCircle /></button>
        </div>
      </aside>}

      <main className={wallet ? 'wallet-main' : 'wallet-main wallet-access-main'}>
        {wallet && (walletView === 'asset-detail'
          ? <header className="wallet-topbar asset-detail-topbar">
            <BackButton className="asset-detail-back" onClick={goBackWalletView} disabled={busy} />
            <button
              className="asset-detail-favorite"
              type="button"
              aria-label={favoriteAssetIds.includes(detailAssetId) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              aria-pressed={favoriteAssetIds.includes(detailAssetId)}
              onClick={() => toggleFavorite(detailAssetId)}
              disabled={!detailAssetId}
            >
              {favoriteAssetIds.includes(detailAssetId) ? <FaStar /> : <FaRegStar />}
            </button>
          </header>
          : <header className="wallet-topbar">
            <div className="wallet-topbar-brand">
              <BackButton className="wallet-route-back" onClick={goBackWalletView} disabled={busy || walletView === 'home'} />
              <button className="brand-menu-toggle" type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? 'Fermer le menu Clayde' : 'Ouvrir le menu Clayde'}><span className="brand-mark">C</span></button>
              <h1>{({
                home: 'Accueil',
                send: `Envoyer ${selectedAsset}`,
                receive: `Recevoir ${selectedAsset}`,
                activity: 'Activité',
                market: 'Market',
                tokens: 'Tous les tokens',
                nfts: 'NFTs',
                settings: 'Paramètres',
              })[walletView] || 'Clayde Wallet'}</h1>
            </div>
            <div className="wallet-topbar-actions">
              <WalletCurrencySelect
                value={displayCurrency}
                rates={exchangeRates}
                loading={exchangeRatesLoading}
                error={exchangeRatesError || currencyPreferenceError}
                ratesError={exchangeRatesError}
                onChange={setDisplayCurrency}
                onRetry={() => setExchangeRatesRetry((retry) => retry + 1)}
              />
              <button className="account-chip" onClick={copyAddress} title="Copier l’adresse">{shorten(activeWalletAddress || account, 7, 5)} <FaCopy /></button>
            </div>
          </header>)}
        {error && <ErrorDialog error={error} onClose={() => setError('')} />}
        {notice && wallet && <div className="notice-banner" role="status">{notice}</div>}
        {wallet && transactionConfirmation && <TransactionConfirmationDialog
          transfer={transactionConfirmation}
          address={activeWalletAddress || account}
          onClose={() => setTransactionConfirmation(null)}
        />}

        {!wallet && sessionRestoring && <div className="session-restoring" role="status">Restauration de votre session dans cet onglet…</div>}
        {!wallet && !sessionRestoring && <WalletAccess
          key={walletMode}
          {...walletAccessProps}
        />}
        {wallet && isAddingWallet && <div className="wallet-add-overlay" role="dialog" aria-modal="true" aria-label="Ajouter ou ouvrir un portefeuille">
          <WalletAccess key={`add-${walletMode}`} {...walletAccessProps} />
        </div>}

        {wallet && recoveryPhrase && !recoveryConfirmed && <RecoveryPhraseDialog
          phrase={recoveryPhrase}
          copied={phraseCopied}
          saved={recoverySaved}
          setSaved={setRecoverySaved}
          onCopy={copyRecoveryPhrase}
          onManualCopy={acknowledgeManualPhraseCopy}
          onConfirm={confirmRecoveryPhrase}
          onBack={lockWallet}
        />}

        {wallet && recoveryConfirmed && walletView === 'home' && <div className="wallet-view wallet-view-home" key={`home-${selectedAsset}`}>
          <section className="trust-home-promo">
            <span className="trust-home-promo-icon"><FaWallet /></span>
            <span><strong>Votre portefeuille Clayde</strong><small>Vos actifs, au même endroit</small></span>
            <button type="button" onClick={openReceive} aria-label="Afficher l’adresse de réception"><FaArrowDown /></button>
          </section>

          <section className="trust-home-balance" aria-label="Valeur partielle estimée du portefeuille">
            <span className="trust-home-eyebrow">VALEUR PARTIELLE ESTIMÉE · {displayCurrency}</span>
            <strong>{formatBalanceCurrency(portfolioUsdValue, displayCurrency, exchangeRates)}</strong>
            <small>{portfolioError
              ? `Lecture partielle : ${portfolioError}. Les autres soldes vérifiables restent inclus.`
              : portfolioUsdValue === null
                ? marketLoading ? 'Chargement des soldes BTC, DOGE, Ethereum et des cours…' : 'Valeur indisponible sans soldes et cours vérifiables.'
                : `${marketError ? 'Derniers cours connus' : 'Cours indicatifs Kraken'}. BTC, DOGE, SOL, TRX, ETH, ERC-20 Ethereum Mainnet et AVAX C-Chain inclus ; CYD Sepolia et les réseaux non connectés exclus.`}</small>
          </section>
          {marketError && <div className="market-live-warning" role="status">
            <span>{marketError}</span>
            <button type="button" onClick={() => void refreshMarketQuotes()} disabled={marketLoading}>
              {marketLoading ? 'Actualisation…' : 'Réessayer'}
            </button>
          </div>}

          <section className="trust-home-actions" aria-label="Actions du portefeuille">
            <button type="button" onClick={openTransfer}><span><FaArrowUp /></span>Envoyer</button>
            <button type="button" onClick={openReceive}><span><FaArrowDown /></span>Recevoir</button>
            <button type="button" onClick={() => openTrade('buy')}><span><FaPlus /></span>Acheter</button>
          </section>

          <HomeAssetList
            title="Token"
            assets={homeTokenAssets}
            balances={{ CYD: balance, ...portfolioBalances }}
            balanceErrors={{ CYD: cydBalanceError, ...portfolioBalanceErrors }}
            displayCurrency={displayCurrency}
            exchangeRates={exchangeRates}
            selectedAsset={selectedAsset}
            onOpenAsset={(asset) => openAssetDetails(asset, 'home')}
            onViewAll={() => navigateWalletView('tokens')}
          />

          <button className="trust-home-nft-link" type="button" onClick={() => navigateWalletView('nfts')}>
            <strong>NFT</strong>
            <FaChevronRight aria-hidden="true" />
          </button>

          <button className="trust-home-market-link" type="button" onClick={() => navigateWalletView('market')}>
            <span><FaChartLine /><strong>Market</strong><small>Découvrir les crypto-actifs et les actions</small></span>
            <FaChevronRight />
          </button>
        </div>}

        {wallet && recoveryConfirmed && walletView === 'tokens' && <div className="wallet-view wallet-view-tokens" key="tokens">
          <HomeAssetList
            title="Tous les tokens"
            assets={allTokenAssets}
            balances={{ CYD: balance, ...portfolioBalances }}
            balanceErrors={{ CYD: cydBalanceError, ...portfolioBalanceErrors }}
            displayCurrency={displayCurrency}
            exchangeRates={exchangeRates}
            selectedAsset={selectedAsset}
            onOpenAsset={(asset) => openAssetDetails(asset, 'tokens')}
          />
        </div>}

        {wallet && recoveryConfirmed && walletView === 'market' && <div className="wallet-view wallet-view-market" key="market">
          <MarketExplorer
            quotes={marketQuotes}
            stockQuotes={stockQuotes}
            loading={marketLoading}
            error={marketError}
            stockLoading={stockLoading}
            stockError={stockError}
            onRetry={refreshMarketQuotes}
            onRetryStocks={refreshStockQuotes}
            onOpenAsset={openAssetDetails}
            selectedAsset={selectedAsset}
          />
        </div>}

        {wallet && recoveryConfirmed && walletView === 'asset-detail' && <AssetDetailPage
          asset={detailAsset}
          onDetailsLoaded={setDetailQuote}
          address={getWalletAssetAddress(
            wallet,
            detailAsset?.walletAsset,
            account,
            bitcoinWalletAddress,
            solanaWalletAddress,
            tronWalletAddress,
          )}
          balance={detailAsset?.walletAsset === 'CYD' ? balance : portfolioBalances[detailAsset?.walletAsset] || ''}
          balanceError={detailAsset?.walletAsset === 'CYD' ? cydBalanceError : portfolioBalanceErrors[detailAsset?.walletAsset] || ''}
          testEthBalance={detailAsset?.walletAsset === 'CYD' ? sepoliaEthBalance : ''}
          showChart={detailSource === 'market'}
          displayCurrency={displayCurrency}
          exchangeRates={exchangeRates}
          exchangeRatesLoading={exchangeRatesLoading}
          exchangeRatesError={exchangeRatesError || currencyPreferenceError}
          ratesError={exchangeRatesError}
          onCurrencyChange={setDisplayCurrency}
          onRetryExchangeRates={() => setExchangeRatesRetry((retry) => retry + 1)}
          history={history}
          historyTotal={historyTotal}
          historyError={historyError}
          historyLoading={historyLoading}
          busy={busy}
          onBack={goBackWalletView}
          onSend={() => { if (detailAsset?.walletAsset) void chooseAsset(detailAsset.walletAsset, 'send'); }}
          onReceive={() => { if (detailAsset?.walletAsset) void chooseAsset(detailAsset.walletAsset, 'receive'); }}
          onLoadMoreHistory={loadMoreHistory}
        />}

        {wallet && recoveryConfirmed && walletView === 'nfts' && <NFTGalleryPage
          items={nftItems}
          demoItems={DEMO_NFT_ITEMS}
          loading={nftLoading}
          loadingMore={nftLoadingMore}
          error={nftError}
          hasMore={Object.values(nftCursors).some(Boolean)}
          onRetry={retryWalletNfts}
          onLoadMore={loadMoreWalletNfts}
        />}

        {wallet && recoveryConfirmed && walletView === 'send' && <section className="panel send-card wallet-view wallet-view-send" key="send">
          <div className="section-intro"><span className="section-icon">{selectedAsset === 'ETH' ? <FaEthereum /> : <FaPaperPlane />}</span><div><h2>{selectedAsset ? `Envoyer ${selectedAsset}` : 'Envoyer des fonds'}</h2><p>{selectedAsset ? `Vérifiez l’adresse et les frais avant de signer la transaction sur ${getWalletAssetNetworkName(selectedAsset)}.` : 'Choisissez le réseau avant de renseigner le transfert.'}</p></div></div>
          <WalletNetworkSelector
            value={getWalletNetworkValue(selectedAsset)}
            label="Réseau d’envoi"
            allowEmpty
            disabled={busy}
            onChange={(network) => {
              const asset = getWalletAssetForNetwork(network, selectedAsset);
              if (!asset || asset === selectedAsset) return;
              setRecipient('');
              void chooseAsset(asset, 'send');
            }}
          />
          {selectedAsset ? <form className="send-form" onSubmit={submitTransfer}>
            <label htmlFor="recipient">Adresse du bénéficiaire</label>
            <input id="recipient" value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder={isBitcoinWalletAsset(selectedAsset) ? 'bc1…' : isDogecoinWalletAsset(selectedAsset) ? 'D…' : isSolanaWalletAsset(selectedAsset) ? 'Adresse Solana…' : isTronWalletAsset(selectedAsset) ? 'T…' : '0x…'} autoComplete="off" disabled={busy} required />
            <div className="amount-label-row">
              <label htmlFor="amount">Montant à envoyer</label>
            </div>
            <div className="wallet-amount-input"><input id="amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" disabled={busy} required /><span>{selectedAsset}</span></div>
            {isUtxoWalletAsset(selectedAsset)
              ? <small className="minimum-amount">{isBitcoinWalletAsset(selectedAsset) ? 'Bitcoin Mainnet · montant minimum 546 satoshis · frais payés en BTC.' : 'Dogecoin Mainnet · montant minimum 1 DOGE · frais payés en DOGE.'}</small>
              : isSolanaWalletAsset(selectedAsset)
                ? <small className="minimum-amount">Solana Mainnet · montant et frais réseau payés en SOL; signature dans le wallet local.</small>
              : isTronWalletAsset(selectedAsset)
                ? <small className="minimum-amount">TRON Mainnet · montant et frais estimés payés en TRX; signature dans le wallet local.</small>
              : selectedAsset === 'CYD'
              ? <small className="minimum-amount">Montant minimum : {MIN_CYD_TRANSFER.replace('.', ',')} CYD.</small>
              : selectedAsset === 'ETH'
                ? <small className="minimum-amount">Solde ETH requis pour le montant et les frais réels du réseau.</small>
                : isAvalancheWalletAsset(selectedAsset)
                  ? <small className="minimum-amount">Transfert AVAX natif sur Avalanche C-Chain.</small>
                  : <small className="minimum-amount">Transfert ERC-20 sur Ethereum Mainnet ; le portefeuille doit aussi avoir de l’ETH pour les frais.</small>}
            <div className="fee-summary"><span>Solde disponible</span><strong>{selectedAsset === 'CYD' ? balance || '0' : portfolioBalances[selectedAsset] || '0'} {selectedAsset}</strong><span>Frais estimés</span><strong>{feeLoading ? 'Estimation…' : fee ? `${fee} ${isUtxoWalletAsset(selectedAsset) || isSolanaWalletAsset(selectedAsset) || isTronWalletAsset(selectedAsset) || isAvalancheWalletAsset(selectedAsset) ? selectedAsset : 'ETH'}` : '—'}</strong><small>{selectedAsset === 'CYD' ? `Frais Sepolia · solde ETH disponible : ${sepoliaEthBalance || '…'} ETH` : isBitcoinWalletAsset(selectedAsset) ? 'Frais estimés via Blockstream · transaction signée dans le wallet local' : isUtxoWalletAsset(selectedAsset) ? `Frais ${getWalletAssetNetworkName(selectedAsset)} · payés en ${selectedAsset}${isDogecoinWalletAsset(selectedAsset) ? ' · diffusion via Worker Cloudflare configuré' : ''}` : isSolanaWalletAsset(selectedAsset) ? 'Frais estimés via Solana Mainnet · transaction signée dans le wallet local' : isTronWalletAsset(selectedAsset) ? 'Frais TRON Mainnet · bande passante et activation éventuelle prises en compte; signature locale' : isAvalancheWalletAsset(selectedAsset) ? 'Frais Avalanche C-Chain · payés en AVAX' : 'Frais Ethereum Mainnet · payés en ETH'}</small></div>
            {feeError && <small className="fee-error" role="alert">{feeError}</small>}
            <button className="primary-button" disabled={busy} type="submit">Vérifier le transfert</button>
          </form>
            : <p className="send-network-empty" role="status">Sélectionnez l’un des réseaux connectés pour continuer.</p>}
          {transferReview && <div className="transfer-review" role="region" aria-label="Vérification du transfert">
            <h3>Confirmer les détails</h3><dl><dt>Réseau</dt><dd>{getWalletAssetNetworkName(transferReview.asset)} · transaction réelle</dd><dt>Destinataire</dt><dd className="mono">{transferReview.recipient}</dd><dt>Montant</dt><dd>{transferReview.amount} {transferReview.asset}</dd><dt>Frais estimés</dt><dd>{getWalletAssetTransferFee(transferReview.asset, transferReview.fee)}</dd></dl>
            <div className="review-actions"><button className="secondary-button" onClick={() => setTransferReview(null)} disabled={busy}>Modifier</button><button className="primary-button" onClick={confirmTransfer} disabled={busy}>{busy ? 'En attente…' : 'Confirmer et envoyer'}</button></div>
          </div>}
        </section>}

        {wallet && recoveryConfirmed && walletView === 'receive' && <section className="panel receive-card wallet-view wallet-view-receive" key="receive">
          <span className="receive-icon">{selectedAsset === 'ETH' ? <FaEthereum /> : <FaArrowDown />}</span><h2>Recevoir</h2>
          <WalletNetworkSelector
            value={getWalletNetworkValue(selectedAsset)}
            disabled={busy}
            onChange={(network) => {
              const selectedNetworkAsset = getWalletAssetForNetwork(network, selectedAsset);
              if (selectedNetworkAsset) void chooseAsset(selectedNetworkAsset, 'receive');
            }}
          />
          <p>Adresse du wallet actif pour {selectedAsset} · {getWalletAssetNetworkName(selectedAsset)}.</p>
          <p className="receive-network-warning" role="note">
            Envoyez uniquement {selectedAsset} via {getWalletAssetNetworkName(selectedAsset)} à cette adresse. Un autre réseau ou actif peut entraîner une perte définitive.
            {selectedAsset === 'CYD' ? ` CYD est un jeton de test Sepolia; minimum ${MIN_CYD_TRANSFER.replace('.', ',')} CYD.` : ''}
          </p>
          {qrCode
            ? <img className="receive-qr" src={qrCode} alt={`Adresse ${selectedAsset} sur ${getWalletAssetNetworkName(selectedAsset)} à scanner`} />
            : <div className="receive-qr-placeholder" role="status">Génération du code QR…</div>}
          <div className="receive-address mono">{activeWalletAddress}</div>
          <div className="receive-actions">
            <button className="secondary-button" onClick={copyAddress}><FaCopy />Copier l’adresse</button>
            <button className="secondary-button" onClick={shareReceiveAddress}><FaShareAlt />Partager</button>
          </div>
          <small className="receive-network-note">Adresse de réception · aucun montant n’est imposé au destinataire.</small>
          {isBitcoinWalletAsset(selectedAsset) && <details className="bitcoin-watch-panel">
            <summary>Suivre une ancienne adresse BTC (lecture seule)</summary>
            <p>Collez uniquement son adresse publique pour continuer à consulter son solde. Cette adresse ne sera pas utilisée pour recevoir ni envoyer des BTC depuis le wallet local.</p>
            <form onSubmit={handleSaveBitcoinWatchAddress}>
              <label htmlFor="bitcoin-watch-address">Adresse publique Bitcoin Mainnet</label>
              <input
                id="bitcoin-watch-address"
                value={bitcoinWatchAddressInput}
                onChange={(event) => setBitcoinWatchAddressInput(event.target.value)}
                placeholder="bc1…"
                autoComplete="off"
              />
              <button className="secondary-button" type="submit">Enregistrer pour lecture seule</button>
            </form>
            {bitcoinWatchError && <p className="bitcoin-watch-error" role="alert">{bitcoinWatchError}</p>}
            {bitcoinWatchAddress && <div className="bitcoin-watch-result">
              <strong>Ancienne adresse · lecture seule</strong>
              <span className="mono">{bitcoinWatchAddress}</span>
              <span>Solde observé : {bitcoinWatchLoading ? 'chargement…' : bitcoinWatchBalance ? `${bitcoinWatchBalance} BTC` : bitcoinWatchError ? 'indisponible' : '0 BTC'}</span>
              <a href={getWalletAssetAddressExplorerUrl('BTC', bitcoinWatchAddress)} target="_blank" rel="noreferrer">Voir sur l’explorateur</a>
              <button
                className="secondary-button"
                type="button"
                onClick={handleClearBitcoinWatchAddress}
              >Retirer l’adresse observée</button>
            </div>}
          </details>}
        </section>}

        {wallet && recoveryConfirmed && walletView === 'activity' && <div className="wallet-view wallet-view-activity" key="activity">
          {selectedAsset === 'CYD'
            ? <HistoryPanel
              account={account}
              history={history}
              historyTotal={historyTotal}
              historyError={historyError}
              historyLoading={historyLoading}
              onLoadMore={loadMoreHistory}
            />
            : <section className="panel asset-history-note">
              <h2>Historique {selectedAsset || 'ETH'}</h2>
              <p>Consultez les opérations de cette adresse sur l’explorateur de {getWalletAssetNetworkName(selectedAsset)}.</p>
              <a href={getWalletAssetAddressExplorerUrl(selectedAsset, activeWalletAddress)} target="_blank" rel="noreferrer">
                Voir l’activité sur {isBitcoinWalletAsset(selectedAsset) ? 'mempool.space' : isDogecoinWalletAsset(selectedAsset) ? 'Blockchair' : isSolanaWalletAsset(selectedAsset) ? 'Solscan' : isTronWalletAsset(selectedAsset) ? 'Tronscan' : isAvalancheWalletAsset(selectedAsset) ? 'Snowtrace' : 'Etherscan'} <FaExternalLinkAlt />
              </a>
            </section>}
        </div>}

        {wallet && recoveryConfirmed && walletView === 'settings' && <section className="panel settings-card wallet-view wallet-view-settings" key="settings">
          <h2>Paramètres du portefeuille</h2>
          <dl><dt>Réseau actif</dt><dd>{selectedAsset === 'CYD' ? 'Ethereum Sepolia · CYD de test' : `${getWalletAssetNetworkName(selectedAsset)} · transactions réelles`}</dd><dt>Contrat CYD</dt><dd className="mono">{CHAIN.tokenAddress || 'À configurer après déploiement'}</dd><dt>Frais</dt><dd>{selectedAsset === 'CYD' ? 'ETH de test sur Sepolia' : isUtxoWalletAsset(selectedAsset) ? `${selectedAsset} sur ${getWalletAssetNetworkName(selectedAsset)}` : isSolanaWalletAsset(selectedAsset) ? 'SOL sur Solana Mainnet' : isTronWalletAsset(selectedAsset) ? 'TRX sur TRON Mainnet' : isAvalancheWalletAsset(selectedAsset) ? 'AVAX sur Avalanche C-Chain' : 'ETH réel sur Ethereum Mainnet'}</dd><dt>Adresse</dt><dd className="mono">{activeWalletAddress}</dd></dl>
          <p>Le keystore est chiffré dans le stockage local de ce navigateur. Gardez une sauvegarde et ne partagez jamais votre phrase de récupération.</p>
          <div className="settings-actions">
            <button className="secret-phrase-button" type="button" onClick={openSecretPhraseWarning}>
              Afficher la phrase secrète
            </button>
            <button className="secondary-button" onClick={backupWallet}><FaWallet />Télécharger le keystore chiffré</button>
            <button className="secondary-button" onClick={lockWallet}>Verrouiller le portefeuille</button>
          </div>
          <p className="security-warning">CYD fonctionne sur Sepolia et reste un jeton de test. ETH, les ERC-20 configurés et AVAX utilisent leurs réseaux Mainnet et engagent de vrais actifs : les transferts sont irréversibles et doivent être vérifiés avant confirmation.</p>
        </section>}

        {wallet && walletView !== 'asset-detail' && <nav className="wallet-bottom-nav" aria-label="Navigation du portefeuille">
          <button className={walletView === 'home' ? 'active' : ''} onClick={() => navigateWalletView('home')}><FaHome />Accueil</button>
          <button className={walletView === 'activity' ? 'active' : ''} onClick={() => navigateWalletView('activity')}><FaHistory />Activité</button>
          <button className={walletView === 'market' ? 'active' : ''} onClick={() => navigateWalletView('market')}><FaChartLine />Market</button>
          <button className={walletView === 'settings' ? 'active' : ''} onClick={() => navigateWalletView('settings')}><FaCog />Réglages</button>
        </nav>}

        {wallet && buyDialogOpen && tradeAsset && <TradeSheet
          mode={tradeMode}
          asset={tradeAsset}
          balance={tradeAsset.walletAsset === 'CYD' ? balance : portfolioBalances[tradeAsset.walletAsset] || ''}
          priceUsd={tradePrice}
          amountUsd={tradeAmount}
          closing={buyDialogClosing}
          onAmountChange={setTradeAmount}
          onClose={closeBuyDialog}
          onFund={openTradeFunding}
        />}

        {wallet && aboutDialogOpen && <div className={`about-overlay ${aboutDialogClosing ? 'is-closing' : ''}`}>
          <section className="about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-dialog-title">
            <BackButton className="dialog-back-button" onClick={closeAboutDialog} />
            <button className="about-dialog-close" type="button" onClick={closeAboutDialog} aria-label="Fermer">×</button>
            <span className="about-dialog-mark">C</span>
            <p className="access-kicker">CLAYDE WALLET</p>
            <h2 id="about-dialog-title">À propos</h2>
            <section>
              <h3>Rôle de l’application</h3>
              <p>Clayde Wallet permet de gérer des actifs numériques, de consulter les soldes et l’activité, et d’envoyer ou recevoir des fonds sans wallet externe. CYD est un jeton de test sur Sepolia; ETH et les ERC-20 configurés sont sur Ethereum Mainnet, AVAX sur Avalanche C-Chain, BTC et DOGE sur leurs réseaux Mainnet respectifs.</p>
            </section>
            <section>
              <h3>Ce qui la distingue</h3>
              <p>Vous pouvez créer ou importer un portefeuille autonome, sans extension de wallet. Les portefeuilles sont chiffrés dans le stockage de ce navigateur; les clés locales signent les réseaux EVM, BTC, DOGE et SOL. Les soldes ne sont pas migrés : restaurez la même phrase de récupération pour retrouver les adresses correspondantes.</p>
            </section>
            <section>
              <h3>Politique de confidentialité — résumé</h3>
              <p>L’application ne crée pas de compte central. Pour afficher les soldes, l’adresse publique est transmise aux fournisseurs RPC ou d’indexation concernés; ces services peuvent recevoir votre adresse IP et les détails techniques des requêtes. La phrase de récupération reste dans le wallet local déverrouillé; seule une transaction déjà signée est envoyée au réseau. Les cours crypto et actions ainsi que les taux de conversion sont demandés à leurs fournisseurs publics, sans transmettre l’adresse du portefeuille. Les transactions inscrites sur une blockchain sont publiques.</p>
              <p>Pour restaurer un wallet local après actualisation, sa clé déchiffrée est conservée temporairement dans le stockage de session de cet onglet. Elle est effacée lorsque vous verrouillez le wallet ou fermez l’onglet. Évitez les appareils partagés ou non fiables.</p>
              <p>Le portefeuille local chiffré est conservé dans le navigateur : sauvegardez-le et gardez votre phrase de récupération hors ligne. La suppression des données du navigateur peut effacer ce portefeuille. Ne partagez jamais votre phrase secrète ou votre mot de passe.</p>
            </section>
            <button className="primary-button" type="button" onClick={closeAboutDialog}>Fermer</button>
          </section>
        </div>}

        {wallet && secretPhraseDialog && <SecretPhraseDialog
          key={secretPhraseDialog}
          phrase={wallet.mnemonic?.phrase || ''}
          step={secretPhraseDialog}
          warningAcknowledged={secretPhraseWarningAcknowledged}
          setWarningAcknowledged={setSecretPhraseWarningAcknowledged}
          revealAcknowledged={secretPhraseRevealAcknowledged}
          setRevealAcknowledged={setSecretPhraseRevealAcknowledged}
          visible={secretPhraseVisible}
          onContinue={continueToSecretPhrase}
          onReveal={revealSecretPhrase}
          onHide={() => {
            setSecretPhraseVisible(false);
            setSecretPhraseRevealAcknowledged(false);
          }}
          onClose={closeSecretPhraseDialog}
        />}

        {wallet && <footer className="wallet-footer">Clayde Wallet · réseau selon l’actif · <a href={getWalletAssetAddressExplorerUrl(selectedAsset, activeWalletAddress)} onClick={isEthereumMainnetWalletAsset(selectedAsset) || isAvalancheWalletAsset(selectedAsset) || isUtxoWalletAsset(selectedAsset) || isSolanaWalletAsset(selectedAsset) || isTronWalletAsset(selectedAsset) ? undefined : (event) => navigateToSite(event, CHAIN.explorerUrl, 'ClaydeScan')}>Explorer les transactions</a></footer>}
      </main>
      {navigationTarget && <div className="navigation-transition" role="status" aria-live="polite">
        <span className="navigation-transition-mark">C</span>
        <strong>Ouverture de {navigationTarget}</strong>
        <small>Redirection en cours…</small>
      </div>}
    </div>
  );
}

function BackButton({ onClick, className = '', disabled = false }) {
  return (
    <button
      className={`app-back-button ${className}`}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label="Retour"
      title="Retour"
    >
      <FaArrowLeft aria-hidden="true" />
    </button>
  );
}

function TransactionConfirmationDialog({ transfer, address, onClose }) {
  const isPending = transfer.status === 'pending';
  const isAvax = isAvalancheWalletAsset(transfer.asset);
  const isSolana = isSolanaWalletAsset(transfer.asset);
  const isUtxo = isUtxoWalletAsset(transfer.asset);
  const explorerUrl = transfer.hash
    ? getWalletAssetExplorerUrl(transfer.asset, 'tx', transfer.hash)
    : getWalletAssetAddressExplorerUrl(transfer.asset, address);

  return (
    <div className="incoming-transfer-overlay">
      <section
        className="incoming-transfer-dialog is-sent"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="incoming-transfer-title"
        aria-describedby="incoming-transfer-message"
      >
        <BackButton className="dialog-back-button" onClick={onClose} />
        <span className="incoming-transfer-icon">{isPending ? <FaArrowUp /> : <FaCheckCircle />}</span>
        <p className="incoming-transfer-kicker">{isPending ? 'TRANSACTION DIFFUSÉE' : 'TRANSACTION CONFIRMÉE'}</p>
        <h2 id="incoming-transfer-title">{isPending ? 'Votre envoi est diffusé' : 'Votre envoi est confirmé'}</h2>
        <strong className="incoming-transfer-amount">
          −{transfer.amount} {transfer.asset}
        </strong>
        <p id="incoming-transfer-message">{isPending
          ? `La transaction a été diffusée sur ${getWalletAssetNetworkName(transfer.asset)} et attend une confirmation.`
          : `Le transfert est confirmé sur ${getWalletAssetNetworkName(transfer.asset)}.`}</p>
        {transfer.to && (
          <p className="incoming-transfer-sender">
            Vers : <span className="mono">{shorten(transfer.to, 8, 6)}</span>
          </p>
        )}
        {transfer.fee && <p className="incoming-transfer-sender">Frais réseau : {transfer.fee} {isUtxo ? transfer.asset : isAvax ? 'AVAX' : isSolana ? 'SOL' : 'ETH'}</p>}
        {!isPending && <p className="incoming-transfer-balance">
          Solde après transaction : <strong>{transfer.balance || 'mise à jour indisponible'}{transfer.balance ? ` ${transfer.asset}` : ''}</strong>
        </p>}
        <a href={explorerUrl} target="_blank" rel="noopener noreferrer">
          Voir la transaction sur l’explorateur <FaExternalLinkAlt />
        </a>
        <button className="primary-button" type="button" onClick={onClose}>Compris</button>
      </section>
    </div>
  );
}

function getFriendlyError(error) {
  const rawMessage = typeof error === 'string'
    ? error
    : error?.shortMessage || error?.message || '';
  const message = rawMessage.toLowerCase();

  if (/incorrect password|invalid password|could not decrypt|wrong password/.test(message)) {
    return {
      title: 'Mot de passe incorrect',
      message: 'Le mot de passe ne correspond pas à ce wallet ou à ce fichier keystore. Vérifiez-le, puis réessayez.',
    };
  }
  if (/mot de passe doit contenir/.test(message)) {
    return {
      title: 'Mot de passe non conforme',
      message: rawMessage,
    };
  }
  if (/mots de passe ne correspondent pas/.test(message)) {
    return {
      title: 'Confirmation incorrecte',
      message: 'Les deux mots de passe saisis ne sont pas identiques. Vérifiez-les puis réessayez.',
    };
  }
  if (/mnemonic|recovery phrase|seed phrase|invalid .*phrase|word count|checksum/.test(message)) {
    return {
      title: 'Phrase de récupération invalide',
      message: 'Vérifiez l’orthographe des mots, leur ordre et le nombre de mots, puis saisissez à nouveau votre phrase.',
    };
  }
  if (/phrase bip-39|phrase de récupération valide|phrase de récupération utilisable/.test(message)) {
    return {
      title: 'Phrase de récupération requise',
      message: rawMessage,
    };
  }
  if (/keystore|encrypted json|json wallet|invalid json/.test(message)) {
    return {
      title: 'Fichier keystore illisible',
      message: 'Choisissez un fichier JSON de wallet chiffré valide. Si le fichier est correct, vérifiez aussi son mot de passe.',
    };
  }
  if (/user rejected|user denied|action_rejected/.test(message)) {
    return {
      title: 'Action annulée',
      message: 'L’action a été annulée avant son envoi. Vérifiez les détails puis réessayez si vous souhaitez continuer.',
    };
  }
  if (/network|rpc|fetch failed|timeout|timed out|connection/.test(message)) {
    return {
      title: 'Connexion au réseau impossible',
      message: 'Vérifiez votre connexion Internet et le réseau sélectionné, puis réessayez dans quelques instants.',
    };
  }
  if (/invalid address|adresse .*valide/.test(message)) {
    return {
      title: 'Adresse invalide',
      message: 'Vérifiez l’adresse du portefeuille et réessayez.',
    };
  }
  if (/amount|montant|too many decimal|underflow/.test(message)) {
    return {
      title: 'Montant invalide',
      message: 'Vérifiez le montant saisi et le nombre de décimales autorisé pour cet actif.',
    };
  }
  if (/argument=|code=|version=|stack|exception|revert|call exception/.test(message)) {
    return {
      title: 'Action impossible',
      message: 'Vérifiez les informations saisies et votre connexion, puis réessayez. Si le problème continue, contactez la personne qui vous accompagne.',
    };
  }
  if (/^(le montant|montant|saisissez|choisissez|déverrouillez|aucun portefeuille|aucun wallet|le contrat|le bloc|l’adresse|adresse|phrase|portefeuille|impossible|le réseau|réseau|transfert|transaction)/.test(message)) {
    return { title: 'Vérifiez votre saisie', message: rawMessage };
  }
  return {
    title: 'Une erreur est survenue',
    message: rawMessage || 'L’action n’a pas pu aboutir. Vérifiez les informations saisies et votre connexion, puis réessayez.',
  };
}

function ErrorDialog({ error, onClose }) {
  const details = getFriendlyError(error);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  function close() {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 170);
  }

  return (
    <div className={`error-overlay ${closing ? 'is-closing' : ''}`}>
      <section className="error-dialog" role="alertdialog" aria-modal="true" aria-labelledby="error-dialog-title" aria-describedby="error-dialog-message">
        <BackButton className="dialog-back-button" onClick={close} />
        <span className="error-dialog-icon" aria-hidden="true">!</span>
        <h2 id="error-dialog-title">{details.title}</h2>
        <p id="error-dialog-message">{details.message}</p>
        <button className="primary-button" type="button" onClick={close} disabled={closing}>Compris</button>
      </section>
    </div>
  );
}

function SecretPhraseDialog({
  phrase,
  step,
  warningAcknowledged,
  setWarningAcknowledged,
  revealAcknowledged,
  setRevealAcknowledged,
  visible,
  onContinue,
  onReveal,
  onHide,
  onClose,
}) {
  const words = phrase.split(/\s+/).filter(Boolean);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  function close() {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 170);
  }

  return (
    <div className={`secret-phrase-overlay ${closing ? 'is-closing' : ''}`}>
      <section className="secret-phrase-dialog" role="dialog" aria-modal="true" aria-labelledby="secret-phrase-title">
        <BackButton className="dialog-back-button" onClick={close} disabled={closing} />
        <button className="secret-phrase-close" type="button" onClick={close} disabled={closing} aria-label="Fermer">×</button>
        {step === 'warning'
          ? <>
            <p className="secret-phrase-kicker">AVERTISSEMENT DE SÉCURITÉ</p>
            <h2 id="secret-phrase-title">Protégez votre phrase secrète</h2>
            <p>Cette phrase donne un accès complet à votre wallet et à ses fonds. Toute personne qui la voit peut contrôler le portefeuille. Ne la partagez jamais, ne l’envoyez à personne et évitez les captures d’écran.</p>
            <p>Clayde ne peut pas récupérer la phrase si vous la perdez. Affichez-la uniquement dans un lieu privé et sûr.</p>
            <label className="secret-phrase-confirm">
              <input type="checkbox" checked={warningAcknowledged} onChange={(event) => setWarningAcknowledged(event.target.checked)} />
              <span>Oui, j’ai compris. Afficher quand même.</span>
            </label>
            <button className="primary-button" type="button" disabled={!warningAcknowledged} onClick={onContinue}>Continuer</button>
          </>
          : <>
            <p className="secret-phrase-kicker">DERNIÈRE ÉTAPE</p>
            <h2 id="secret-phrase-title">Votre phrase de récupération</h2>
            <p>Elle reste floutée jusqu’à votre confirmation. Assurez-vous que personne ne peut voir votre écran.</p>
            <ol className={`secret-phrase-words ${visible ? 'is-visible' : 'is-blurred'}`} aria-label={visible ? 'Phrase de récupération' : 'Phrase de récupération masquée'}>
              {words.map((word, index) => <li key={`${index}-${word}`}><span>{String(index + 1).padStart(2, '0')}</span>{word}</li>)}
            </ol>
            {!visible
              ? <>
                <label className="secret-phrase-confirm">
                  <input type="checkbox" checked={revealAcknowledged} onChange={(event) => setRevealAcknowledged(event.target.checked)} />
                  <span>Je comprends le risque. Afficher ma phrase maintenant.</span>
                </label>
                <button className="primary-button" type="button" disabled={!revealAcknowledged} onClick={onReveal}>Afficher les mots</button>
              </>
              : <button className="secret-phrase-hide" type="button" onClick={onHide}>Masquer la phrase</button>}
            <p className="secret-phrase-note">Ne copiez pas et ne partagez pas ces mots sur un appareil ou un site non fiable. Fermez cette fenêtre dès que vous avez terminé.</p>
          </>}
      </section>
    </div>
  );
}

function AssetLogo({ asset, className = '' }) {
  const details = ASSET_CATALOG[asset];
  if (!details) throw new Error(`L’actif ${asset} n’a pas de logo configuré.`);

  if (details.logo) {
    return <img className={`asset-logo ${className}`} src={details.logo} alt="" aria-hidden="true" />;
  }

  const Icon = details.icon;
  return <span className={`asset-logo ${details.logoClass || ''} ${className}`} aria-hidden="true"><Icon /></span>;
}

function TradeSheet({
  mode,
  asset,
  balance,
  priceUsd,
  amountUsd,
  closing,
  onAmountChange,
  onClose,
  onFund,
}) {
  const isSell = mode === 'sell';
  const parsedAmountUsd = Number(amountUsd);
  const parsedBalance = parseDisplayedBalance(balance);
  const maxUsd = Number.isFinite(parsedBalance) && Number.isFinite(priceUsd)
    ? parsedBalance * priceUsd
    : 0;
  const estimate = Number.isFinite(parsedAmountUsd) && parsedAmountUsd > 0
    && Number.isFinite(priceUsd) && priceUsd > 0
    ? parsedAmountUsd / priceUsd
    : 0;

  function appendDigit(digit) {
    if (digit === 'backspace') {
      onAmountChange(amountUsd.slice(0, -1));
      return;
    }
    if (digit === '.' && amountUsd.includes('.')) return;
    onAmountChange(`${amountUsd}${digit}`);
  }

  function setPercentage(percent) {
    if (maxUsd <= 0) return;
    onAmountChange((maxUsd * percent / 100).toFixed(2));
  }

  return (
    <div className={`trade-overlay ${closing ? 'is-closing' : ''}`}>
      <section className="trade-sheet" role="dialog" aria-modal="true" aria-labelledby="trade-sheet-title">
        <div className="trade-sheet-handle" aria-hidden="true" />
        <header className="trade-sheet-header">
          <button type="button" onClick={onClose} aria-label="Fermer">×</button>
          <div>
            <strong id="trade-sheet-title">{asset.symbol}</strong>
            <small>{Number.isFinite(priceUsd) ? formatDetailPrice(priceUsd) : 'Cours momentanément indisponible'}</small>
          </div>
          <button type="button" disabled title="Les réglages de transaction seront disponibles avec un fournisseur de swap." aria-label="Réglages de transaction">☷</button>
        </header>

        <div className="trade-amount-entry">
          <label htmlFor="trade-amount-usd">{isSell ? 'Montant à vendre' : 'Montant à acheter'}</label>
          <div className="trade-amount-display">
            <span>$</span>
            <input
              id="trade-amount-usd"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={amountUsd}
              onChange={(event) => {
                const nextValue = event.target.value.replace(',', '.');
                if (/^\d*(?:\.\d{0,2})?$/.test(nextValue)) onAmountChange(nextValue);
              }}
            />
          </div>
          <small>≈ {Number.isFinite(estimate) ? estimate.toLocaleString('fr-FR', { maximumFractionDigits: 8 }) : '0'} {asset.symbol}</small>
        </div>

        {isSell && <div className="trade-receive-row">
          <span>Recevoir</span>
          <span className="trade-receive-asset">
            <strong>USDT</strong>
            <small>{getWalletAssetNetworkName(asset.walletAsset)}</small>
          </span>
          <span aria-hidden="true">›</span>
        </div>}

        <div className="trade-percentages" aria-label="Choisir le pourcentage du solde">
          {[25, 50, 100].map((percent) => <button
            type="button"
            key={percent}
            disabled={maxUsd <= 0}
            onClick={() => setPercentage(percent)}
          >{percent}%</button>)}
        </div>

        <div className="trade-keypad" aria-label="Pavé numérique">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'backspace'].map((digit) => (
            <button type="button" key={digit} onClick={() => appendDigit(digit)}>
              {digit === 'backspace' ? '⌫' : digit}
            </button>
          ))}
        </div>

        {!Number.isFinite(priceUsd) && <p className="trade-notice" role="status">
          Le cours en direct n’est pas encore disponible. Aucune estimation ne sera inventée.
        </p>}
        {isSell && <p className="trade-notice" role="status">
          La vente nécessite un fournisseur de swap qui n’est pas encore connecté. Aucun ordre ne sera créé ici.
        </p>}
        {!isSell && <button
          className="trade-submit trade-submit-buy"
          type="button"
          disabled={!Number.isFinite(priceUsd) || priceUsd <= 0 || !asset.walletAsset}
          onClick={onFund}
        >Approvisionner le portefeuille</button>}
        {isSell && <button
          className="trade-submit trade-submit-sell"
          type="button"
          disabled
          title="La vente sera activée lorsqu’un fournisseur de swap sera connecté."
        >Faire glisser pour vendre <span aria-hidden="true">›</span></button>}
      </section>
    </div>
  );
}

function formatBalanceCurrency(valueUsd, currency, rates) {
  const amount = Number(valueUsd);
  const rate = rates[currency];
  if (!Number.isFinite(amount) || !Number.isFinite(rate) || rate <= 0) return '—';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount * rate);
}

function WalletCurrencySelect({
  value,
  rates,
  loading,
  error,
  ratesError,
  onChange,
  onRetry,
}) {
  return (
    <label className="wallet-currency-control">
      <span>Devise</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label="Devise d’affichage des soldes">
        {DISPLAY_CURRENCIES.map(({ code }) => (
          <option key={code} value={code} disabled={!Number.isFinite(rates[code])}>
            {code}
          </option>
        ))}
      </select>
      {loading && <small role="status">Taux…</small>}
      {error && <small role="status">{error}</small>}
      {ratesError && !loading && <button type="button" onClick={onRetry}>Réessayer</button>}
    </label>
  );
}

function parseDisplayedBalance(value) {
  if (!value) return null;
  const normalized = String(value).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

function formatCompactUsd(value) {
  return Number.isFinite(value)
    ? new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(value)
    : '—';
}

function formatMarketPrice(value) {
  return Number.isFinite(value)
    ? new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumSignificantDigits: 6,
    }).format(value)
    : '—';
}

function formatDetailPrice(value) {
  return Number.isFinite(value)
    ? `$${new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 7 }).format(value)}`
    : '—';
}

function formatSupply(value, symbol) {
  return Number.isFinite(value)
    ? `${new Intl.NumberFormat('fr-FR', {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(value)} ${symbol}`
    : '—';
}

function HomeAssetList({
  title,
  assets,
  balances,
  balanceErrors = {},
  displayCurrency,
  exchangeRates,
  selectedAsset,
  onOpenAsset,
  onViewAll,
}) {
  return (
    <section className={`trust-home-asset-list ${onViewAll ? '' : 'wallet-token-list-page'}`} aria-label={title}>
      <div className="trust-home-section-heading">
        <h2>{title}</h2>
        {onViewAll && <button type="button" onClick={onViewAll}>Tout voir <FaChevronRight /></button>}
      </div>
      {assets.map((asset) => {
        const balance = asset.walletAsset ? balances[asset.walletAsset] : '';
        const balanceError = asset.walletAsset ? balanceErrors[asset.walletAsset] : '';
        const parsedBalance = parseDisplayedBalance(balance);
        const isWalletAsset = isSupportedWalletAsset(asset.walletAsset);
        const usdValue = asset.walletAsset === 'CYD'
          ? parsedBalance === 0
            ? 0
            : parsedBalance === null ? null : calculateIndicativeUsdValue(parsedBalance, CYD_REFERENCE_PRICE_USD)
          : parsedBalance === 0
            ? 0
            : parsedBalance === null ? null : calculateIndicativeUsdValue(parsedBalance, asset.priceUsd);
        const primaryBalance = isWalletAsset
          ? balanceError
            ? 'Erreur de lecture'
            : !balance
              ? 'Chargement…'
              : usdValue === null ? '—' : formatBalanceCurrency(usdValue, displayCurrency, exchangeRates)
          : '—';
        const secondaryBalance = isWalletAsset
          ? balanceError || `${balance || '…'} ${asset.walletAsset}`
          : `Solde ${asset.symbol} non synchronisé`;
        return <button
          key={asset.id}
          className={`trust-token-row home-market-token-row ${asset.walletAsset === selectedAsset ? 'is-selected' : ''}`}
          type="button"
          onClick={() => onOpenAsset(asset)}
          aria-label={`Ouvrir la fiche ${asset.name}`}
        >
          {asset.image
            ? <img className="trust-token-icon" src={asset.image} alt="" aria-hidden="true" loading="lazy" />
            : asset.walletAsset
              ? <AssetLogo asset={asset.walletAsset} className="trust-token-icon" />
              : <span className="trust-token-icon trust-token-initials" aria-hidden="true">{asset.symbol.slice(0, 3)}</span>}
          <span className="trust-token-name">
            {asset.name}
            <small>{asset.walletAsset
              ? asset.walletAsset === 'CYD'
                ? 'Ethereum Sepolia · jeton de test'
                : asset.walletAsset === 'ETH'
                  ? 'Ethereum Mainnet'
                  : isSupportedWalletAsset(asset.walletAsset)
                    ? getWalletAssetNetworkName(asset.walletAsset)
                    : `Réseau ${asset.walletAsset} non connecté`
              : `Solde ${asset.symbol} non synchronisé`}</small>
          </span>
          <span className="trust-token-balance">
            {primaryBalance}
            <small title={balanceError || undefined}>{secondaryBalance}</small>
          </span>
        </button>;
      })}
      <p className="trust-home-list-note">Seuls les réseaux déjà connectés peuvent confirmer les soldes. Aucun solde non synchronisé n’est remplacé par un zéro fictif.</p>
    </section>
  );
}

function NFTGalleryPage({ items, demoItems, loading, loadingMore, error, hasMore, onRetry, onLoadMore }) {
  const [search, setSearch] = useState('');
  const normalizedSearch = search.trim().toLocaleLowerCase('fr-FR');
  const filteredItems = items.filter((item) => (
    !normalizedSearch
    || item.name.toLocaleLowerCase('fr-FR').includes(normalizedSearch)
    || item.collectionName.toLocaleLowerCase('fr-FR').includes(normalizedSearch)
    || item.networkName.toLocaleLowerCase('fr-FR').includes(normalizedSearch)
  ));
  const filteredDemoItems = demoItems.filter((item) => (
    !normalizedSearch
    || item.name.toLocaleLowerCase('fr-FR').includes(normalizedSearch)
    || item.collectionName.toLocaleLowerCase('fr-FR').includes(normalizedSearch)
  ));
  const collections = new Map();
  for (const item of filteredItems) {
    const key = `${item.network}:${item.contractAddress.toLowerCase()}`;
    if (!collections.has(key)) collections.set(key, []);
    collections.get(key).push(item);
  }

  return (
    <div className="wallet-view wallet-view-nfts">
      <div className="nft-gallery-heading">
        <p>NFT détenus vérifiés et œuvres fictives de démonstration, séparés clairement</p>
        <span>{items.length} détenu{items.length === 1 ? '' : 's'}</span>
      </div>
      <label className="nft-search">
        <FaSearch aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher un NFT ou une collection"
          aria-label="Rechercher un NFT ou une collection"
        />
      </label>
      {error && <div className="nft-inline-error" role="status">
        <span>{error}</span><button type="button" onClick={onRetry} disabled={loading}>Réessayer</button>
      </div>}
      {loading && items.length === 0
        ? <p className="nft-gallery-empty" role="status">Recherche des NFT sur Ethereum Mainnet et Sepolia…</p>
        : filteredItems.length === 0 && filteredDemoItems.length === 0
          ? <p className="nft-gallery-empty">Aucun NFT ne correspond à cette recherche.</p>
          : Array.from(collections.entries()).map(([key, collectionItems]) => <section className="nft-collection" key={key}>
            <div className="nft-collection-heading">
              <h2>{collectionItems[0].collectionName}</h2>
              <span>{collectionItems.length} {collectionItems.length === 1 ? 'objet' : 'objets'} · {collectionItems[0].networkName}</span>
            </div>
            <div className="nft-gallery-grid">{collectionItems.map((item) => <NftCard key={item.id} item={item} />)}</div>
          </section>)}
      {filteredDemoItems.length > 0 && <section className="nft-collection nft-demo-collection">
        <div className="nft-collection-heading">
          <h2>Nocturne Studio · collection fictive</h2>
          <span>Œuvres originales · non détenues sur la blockchain</span>
        </div>
        <div className="nft-gallery-grid">{filteredDemoItems.map((item) => <NftCard key={item.id} item={item} />)}</div>
        <p className="nft-demo-disclaimer">Ces visuels servent uniquement à prévisualiser la galerie. Ils n’ont ni contrat, ni identifiant de token, et ne peuvent pas être envoyés ou reçus.</p>
      </section>}
      {hasMore && <button className="nft-load-more" type="button" onClick={onLoadMore} disabled={loadingMore}>
        {loadingMore ? 'Chargement…' : 'Charger plus de NFT'}
      </button>}
      <p className="nft-network-disclaimer">Les NFT sont fournis par Blockscout à partir de l’adresse publique du portefeuille. Seuls Ethereum Mainnet et Sepolia sont actuellement indexés ici.</p>
    </div>
  );
}

function NftCard({ item, compact = false }) {
  const imageUrl = item.isDemo
    ? `${import.meta.env.BASE_URL}${item.imagePath}`
    : item.imageUrl;
  const content = <>
      {imageUrl
        ? <img className="nft-card-image" src={imageUrl} alt={item.name} loading="lazy" />
        : <span className="nft-card-image nft-card-image-empty" aria-hidden="true"><FaImage /></span>}
      <span className="nft-card-info">
        <strong>{item.name}</strong>
        <small>{item.collectionName}</small>
        {item.isDemo
          ? <span className="nft-demo-badge">Fictif · non transférable</span>
          : !compact && <span>{item.networkName} · {item.tokenStandard}</span>}
      </span>
    </>;
  return item.isDemo
    ? <article className={`nft-card nft-card-demo ${compact ? 'is-compact' : ''}`} aria-label={`${item.name}, œuvre fictive non transférable`}>
      {content}
    </article>
    : <a className={`nft-card ${compact ? 'is-compact' : ''}`} href={item.explorerUrl} target="_blank" rel="noreferrer">
      {content}
    </a>;
}

function AssetDetailPage({
  asset,
  onDetailsLoaded,
  address,
  balance,
  balanceError,
  testEthBalance,
  showChart,
  displayCurrency,
  exchangeRates,
  exchangeRatesLoading,
  exchangeRatesError,
  ratesError,
  onCurrencyChange,
  onRetryExchangeRates,
  history,
  historyTotal,
  historyError,
  historyLoading,
  busy,
  onBack,
  onSend,
  onReceive,
  onLoadMoreHistory,
}) {
  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [range, setRange] = useState('1D');
  const [historyPoints, setHistoryPoints] = useState([]);
  const [priceHistoryLoading, setPriceHistoryLoading] = useState(false);
  const [priceHistoryError, setPriceHistoryError] = useState('');
  const ranges = [
    { label: '1H' },
    { label: '4H' },
    { label: '1D' },
    { label: '1W' },
    { label: '1M' },
    { label: '1Y' },
  ];

  useEffect(() => {
    let cancelled = false;
    setDetails(null);
    setDetailsError('');
    setDetailsLoading(Boolean(asset && !asset.isDemonstration && asset.group !== 'stocks'));
    if (!asset || asset.isDemonstration || asset.group === 'stocks') {
      setDetailsLoading(false);
      return () => { cancelled = true; };
    }

    fetchCryptoAssetDetails(asset.id, fetch, MARKET_DATA_WORKER_ENDPOINT)
      .then((result) => {
        if (cancelled) return;
        setDetails(result);
        onDetailsLoaded({
          id: result.id,
          priceUsd: result.currentPriceUsd,
        });
      })
      .catch((fetchError) => {
        if (!cancelled) setDetailsError(fetchError.message || 'Les détails de cet actif sont indisponibles.');
      })
      .finally(() => { if (!cancelled) setDetailsLoading(false); });
    return () => { cancelled = true; };
  }, [asset?.id, asset?.isDemonstration, asset?.group]);

  useEffect(() => {
    let cancelled = false;
    const selectedRange = ranges.find((item) => item.label === range);
    setHistoryPoints([]);
    setPriceHistoryError('');
    if (!showChart || !asset || asset.isDemonstration || asset.group === 'stocks' || !selectedRange) {
      setPriceHistoryLoading(false);
      return () => { cancelled = true; };
    }

    setPriceHistoryLoading(true);
    fetchCryptoPriceHistory(asset.id, selectedRange.label, fetch, MARKET_DATA_WORKER_ENDPOINT)
      .then((points) => { if (!cancelled) setHistoryPoints(points); })
      .catch((fetchError) => {
        if (!cancelled) setPriceHistoryError(fetchError.message || 'L’historique de prix est indisponible.');
      })
      .finally(() => { if (!cancelled) setPriceHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [asset?.id, asset?.isDemonstration, asset?.group, range, showChart]);

  if (!asset) {
    return <section className="asset-detail-page"><p role="status">Cette fiche d’actif n’est pas disponible.</p><button className="asset-detail-secondary-button" type="button" onClick={onBack}>Retour</button></section>;
  }

  const isWalletAsset = isSupportedWalletAsset(asset.walletAsset);
  const detailPrice = Number.isFinite(details?.currentPriceUsd)
    ? details.currentPriceUsd
    : asset.priceUsd;
  const parsedBalance = parseDisplayedBalance(balance);
  const walletUsdValue = asset.walletAsset === 'CYD'
    ? parsedBalance === 0
      ? 0
      : calculateIndicativeUsdValue(parsedBalance, CYD_REFERENCE_PRICE_USD)
    : isEthereumMainnetWalletAsset(asset.walletAsset)
      || isAvalancheWalletAsset(asset.walletAsset)
      || isUtxoWalletAsset(asset.walletAsset)
      || isSolanaWalletAsset(asset.walletAsset)
      ? parsedBalance === 0 ? 0 : calculateIndicativeUsdValue(parsedBalance, detailPrice)
      : null;
  const holdingValue = !isWalletAsset
    ? 'Solde non synchronisé'
    : balanceError
      ? 'Solde indisponible'
      : parsedBalance === null
        ? 'Chargement…'
        : walletUsdValue === null
          ? 'Valeur monétaire indisponible'
          : formatBalanceCurrency(walletUsdValue, displayCurrency, exchangeRates);
  const tokenBalanceLabel = isWalletAsset
    ? `${balance || '…'} ${asset.symbol}`
    : `Solde ${asset.symbol} non synchronisé`;
  const chartValues = historyPoints.map(({ priceUsd }) => priceUsd);
  const minPrice = chartValues.length ? Math.min(...chartValues) : 0;
  const maxPrice = chartValues.length ? Math.max(...chartValues) : 0;
  const priceRange = maxPrice - minPrice || 1;
  const chartPoints = chartValues.map((value, index) => (
    `${(10 + (index / Math.max(chartValues.length - 1, 1)) * 340).toFixed(2)},${(226 - ((value - minPrice) / priceRange) * 195).toFixed(2)}`
  ));
  const chartPath = chartPoints.length > 1 ? `M ${chartPoints.join(' L ')}` : '';
  const marketData = details || asset;
  const contractAddress = asset.walletAsset === 'CYD'
    ? CHAIN.tokenAddress || ''
    : isEthereumMainnetWalletAsset(asset.walletAsset) && asset.walletAsset !== 'ETH'
      ? getEthereumErc20Asset(asset.walletAsset).contractAddress
      : '';
  const marketMetrics = [
    ['Volume 24 h', marketData.volume24hUsd],
    ['Liquidité', marketData.liquidityUsd],
    ['Capitalisation', marketData.marketCapUsd],
    ['Supply en circulation', formatSupply(marketData.circulatingSupply, asset.symbol)],
    ['Adresse du contrat', contractAddress || (['ETH', 'AVAX'].includes(asset.walletAsset) || isUtxoWalletAsset(asset.walletAsset) || isSolanaWalletAsset(asset.walletAsset) ? 'Actif natif · sans contrat' : '—')],
    ['VED', marketData.fullyDilutedValuationUsd],
    ['Supply totale', formatSupply(marketData.totalSupply, asset.symbol)],
    ['Détenteurs', marketData.holderCount],
  ];
  const officialLinks = [
    ['Site officiel', details?.websiteUrl],
    ['X', details?.xUrl],
    ['Reddit', details?.redditUrl],
    ['GitHub', details?.githubUrl],
    ['Livre blanc', details?.whitepaperUrl],
  ].filter(([, url]) => Boolean(url));

  return (
    <div className="asset-detail-page">
      <section className="asset-detail-overview">
        <div className="asset-detail-identity">
          {asset.image
            ? <img src={asset.image} alt="" aria-hidden="true" />
            : asset.walletAsset
              ? <AssetLogo asset={asset.walletAsset} />
              : <span className="asset-detail-initials">{asset.symbol.slice(0, 3)}</span>}
          <div><h2>{asset.name}</h2><p>{asset.symbol}{asset.walletAsset ? ` · ${getWalletAssetNetworkName(asset.walletAsset)}` : ''}</p></div>
        </div>
        <WalletCurrencySelect
          value={displayCurrency}
          rates={exchangeRates}
          loading={exchangeRatesLoading}
          error={exchangeRatesError}
          ratesError={ratesError}
          onChange={onCurrencyChange}
          onRetry={onRetryExchangeRates}
        />
        <strong className="asset-detail-price">{holdingValue}</strong>
        <p className="asset-detail-change">{tokenBalanceLabel}</p>
        {balanceError && <p className="asset-detail-status is-error" role="status">{balanceError}</p>}
        <p className="asset-detail-unit-price">
          {asset.walletAsset === 'CYD'
            ? `Référence : ${formatBalanceCurrency(CYD_REFERENCE_PRICE_USD, displayCurrency, exchangeRates)} par CYD`
            : Number.isFinite(detailPrice)
              ? `Cours unitaire : ${formatDetailPrice(detailPrice)}`
              : 'Cours unitaire indisponible'}
        </p>
      </section>

      {showChart && <section className="asset-detail-chart-section" aria-label={`Graphique du cours ${asset.symbol}`}>
        <div className="asset-detail-range-picker" aria-label="Période du graphique">
          {ranges.map((item) => <button
            key={item.label}
            className={range === item.label ? 'active' : ''}
            type="button"
            disabled={asset.isDemonstration}
            title={asset.isDemonstration ? 'CYD ne possède pas de cours de marché vérifié' : undefined}
            onClick={() => setRange(item.label)}
          >{item.label}</button>)}
        </div>
        {priceHistoryLoading && <p className="asset-detail-status" role="status">Chargement de l’historique du cours…</p>}
        {priceHistoryError && <p className="asset-detail-status is-error" role="status">{priceHistoryError}</p>}
        {chartPath
          ? <svg className="asset-detail-chart" viewBox="0 0 360 245" role="img" aria-label={`Cours ${asset.symbol}, période ${range}`}>
            <defs><linearGradient id="asset-detail-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a58aff" stopOpacity=".3" /><stop offset="100%" stopColor="#a58aff" stopOpacity="0" /></linearGradient></defs>
            <path d={`${chartPath} L 350,235 L 10,235 Z`} fill="url(#asset-detail-chart-fill)" />
            <path d={chartPath} fill="none" stroke="#9c87ff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          </svg>
          : <div className="asset-detail-chart-empty">
            {asset.isDemonstration
              ? 'Graphique indisponible : CYD ne possède pas de cours de marché vérifié.'
              : asset.group === 'stocks'
                ? 'Graphique historique non configuré pour les actions.'
              : priceHistoryLoading ? 'Chargement du graphique…' : 'Graphique indisponible pour cette période.'}
          </div>}
        <div className="asset-detail-chart-labels"><span>{range}</span><span>{formatDetailPrice(chartValues[chartValues.length - 1])}</span></div>
        <small className="asset-detail-source">{asset.group === 'stocks' ? 'Cours indicatif via Worker boursier' : 'Kraken · bougies historiques USD'}</small>
      </section>}

      <section className="asset-detail-actions" aria-label="Actions sur l’actif">
        <button type="button" onClick={onSend} disabled={!isWalletAsset || busy}><span><FaArrowUp /></span>Envoyer</button>
        <button type="button" onClick={onReceive} disabled={!isWalletAsset || busy}><span><FaArrowDown /></span>Recevoir</button>
        <button type="button" disabled title="Le swap sera activé après intégration et vérification d’un fournisseur.">
          <span><FaExchangeAlt /></span>Swapper
        </button>
        <button type="button" disabled title="Aucun fournisseur d’achat n’est encore connecté.">
          <span><FaPlus /></span>Acheter
        </button>
      </section>
      <p className="asset-detail-actions-note">BTC, DOGE et SOL nécessitent une phrase BIP-39 valide dans le wallet local pour dériver leurs adresses; les transactions sont signées localement. La valeur de référence CYD n’est pas incluse dans le total du portefeuille.</p>
      {asset.walletAsset === 'CYD' && <p className="asset-detail-test-balance"><AssetLogo asset="ETH" /> ETH de test pour les frais Sepolia <strong>{testEthBalance || '—'} ETH</strong></p>}

      <section className="asset-detail-section">
        <div className="asset-detail-section-heading"><h3>À propos de {asset.name}</h3>{detailsLoading && <span role="status">Chargement…</span>}</div>
        {asset.isDemonstration
          ? <p>CYD est un jeton de test utilisé sur Ethereum Sepolia. Son solde et l’ETH de test pour les frais sont affichés, mais aucune valeur de marché n’est attribuée.</p>
          : details?.description
            ? <p>{details.description}</p>
            : <p>{detailsLoading ? 'Chargement de la description…' : 'Aucune description vérifiable n’est disponible pour cet actif.'}</p>}
        {detailsError && <p className="asset-detail-status is-error" role="status">Détails complémentaires indisponibles : {detailsError}</p>}
      </section>

      <section className="asset-detail-section">
        <div className="asset-detail-section-heading"><h3>Détails du token</h3><span>{asset.group === 'stocks' ? 'Action' : 'Crypto'}</span></div>
        <dl className="asset-detail-metrics">
          {marketMetrics.map(([label, value]) => {
            const displayValue = typeof value === 'string'
              ? value
              : Number.isFinite(value) ? formatCompactUsd(value) : '—';
            return <div key={label}><dt>{label}</dt><dd title={label === 'Adresse du contrat' ? displayValue : undefined}>{displayValue}</dd></div>;
          })}
          <div><dt>Sécurité</dt><dd>Non évaluée</dd></div>
        </dl>
        <p className="asset-detail-disclaimer">Liquidité, détenteurs et sécurité ne sont pas fournis par la source de marché ; aucune évaluation de contrat n’est réalisée ici.</p>
      </section>

      <section className="asset-detail-section">
        <div className="asset-detail-section-heading"><h3>Historique {asset.symbol}</h3></div>
        {asset.walletAsset === 'CYD'
          ? <AssetTransferHistory
            address={address}
            history={history}
            historyTotal={historyTotal}
            historyError={historyError}
            historyLoading={historyLoading}
            onLoadMore={onLoadMoreHistory}
          />
          : asset.walletAsset === 'ETH'
            ? <WalletAssetActivity asset={asset} address={address} kind="native" network="ethereum" />
            : isAvalancheWalletAsset(asset.walletAsset)
              ? <div className="asset-detail-history-note">
                <p>L’historique natif AVAX est disponible sur l’explorateur Avalanche.</p>
                <a href={`${AVALANCHE_C_CHAIN.explorerUrl}/address/${address}`} target="_blank" rel="noreferrer">
                  Voir l’activité AVAX sur Snowtrace <FaExternalLinkAlt />
                </a>
              </div>
                : isUtxoWalletAsset(asset.walletAsset)
                  ? <div className="asset-detail-history-note">
                    <p>L’historique {asset.walletAsset} est disponible sur l’explorateur de son réseau.</p>
                    <a href={getWalletAssetAddressExplorerUrl(asset.walletAsset, address)} target="_blank" rel="noreferrer">
                      Voir l’activité sur {isBitcoinWalletAsset(asset.walletAsset) ? 'mempool.space' : isSolanaWalletAsset(asset.walletAsset) ? 'Solscan' : 'Blockchair'} <FaExternalLinkAlt />
                    </a>
                  </div>
              : isEthereumMainnetWalletAsset(asset.walletAsset)
              ? <WalletAssetActivity
                asset={asset}
                address={address}
                kind="token"
                network="ethereum"
                contractAddress={getEthereumErc20Asset(asset.walletAsset).contractAddress}
              />
              : asset.group === 'tokens' && details?.contractAddress
                ? <WalletAssetActivity
                  asset={asset}
                  address={address}
                  kind="token"
                  network="ethereum"
                  contractAddress={details.contractAddress}
                />
                : asset.group === 'tokens' && detailsLoading
                ? <p className="asset-detail-history-note" role="status">Chargement de l’adresse du contrat pour rechercher les transferts…</p>
                : asset.group === 'tokens'
                  ? <p className="asset-detail-history-note">Aucun contrat Ethereum vérifiable n’est disponible pour rechercher les transferts de ce token.</p>
            : <p className="asset-detail-history-note">Aucun historique de portefeuille : cet actif n’est pas connecté.</p>}
      </section>

      <section className="asset-detail-section asset-detail-links-section">
        <div className="asset-detail-section-heading"><h3>Liens</h3></div>
        <div className="asset-detail-links">
          {officialLinks.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noreferrer">{label}<FaExternalLinkAlt /></a>)}
          <a href={`https://x.com/search?q=${encodeURIComponent(asset.name)}`} target="_blank" rel="noreferrer">Rechercher sur X <FaExternalLinkAlt /></a>
          {officialLinks.length === 0 && <span>Aucun lien officiel n’a été fourni par la source.</span>}
        </div>
      </section>

    </div>
  );
}

function WalletAssetActivity({ asset, address, kind, network, contractAddress = '' }) {
  const [items, setItems] = useState([]);
  const [nextPageParams, setNextPageParams] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setItems([]);
    setNextPageParams(null);
    setError('');
    setLoading(true);
    const request = kind === 'native'
      ? fetchWalletNativeActivity(address, network)
      : fetchWalletTokenActivity(address, network, contractAddress);
    request
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setNextPageParams(result.nextPageParams);
      })
      .catch((activityError) => {
        if (!cancelled) setError(activityError.message || 'Impossible de charger cet historique.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [asset.id, address, kind, network, contractAddress, retry]);

  async function loadMore() {
    if (!nextPageParams || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = kind === 'native'
        ? await fetchWalletNativeActivity(address, network, nextPageParams)
        : await fetchWalletTokenActivity(address, network, contractAddress, nextPageParams);
      setItems((current) => mergeActivityItems(current, result.items));
      setNextPageParams(result.nextPageParams);
      setError('');
    } catch (activityError) {
      setError(activityError.message || 'Impossible de charger les activités suivantes.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="asset-detail-activity">
      {error && <div className="asset-detail-history-error" role="status">
        <span>{error}</span><button type="button" onClick={() => setRetry((count) => count + 1)} disabled={loading}>Réessayer</button>
      </div>}
      {loading && items.length === 0
        ? <p className="asset-detail-history-note" role="status">Chargement de l’historique sur {network === 'ethereum' ? 'Ethereum Mainnet' : 'Sepolia'}…</p>
        : items.length === 0
        ? <p className="asset-detail-history-note">{error ? 'Historique indisponible pour le moment.' : `Aucune activité indexée pour ${asset.symbol} sur cette adresse.`}</p>
          : <div className="asset-detail-transfer-list">
            {items.map((item) => {
              const outgoing = item.from.toLowerCase() === address.toLowerCase();
              const amount = formatRawTokenAmount(item.value, item.decimals);
              const label = item.status === 'error'
                ? 'Échec'
                : item.value === '0' && kind === 'native'
                  ? 'Interaction'
                  : outgoing ? 'Envoyé' : 'Reçu';
              return <a key={item.id} href={item.explorerUrl} target="_blank" rel="noreferrer">
                <span className={`asset-transfer-direction ${outgoing ? 'sent' : 'received'}`}>{outgoing ? <FaArrowUp /> : <FaArrowDown />}</span>
                <span><strong>{label}</strong><small>{new Date(item.timestamp).toLocaleString('fr-FR')}</small><small>{shorten(outgoing ? item.to : item.from, 6, 4)}</small></span>
                <strong>{item.value === '0' && kind === 'native' ? '—' : `${outgoing ? '−' : '+'}${amount} ${item.symbol}`}</strong>
                <FaExternalLinkAlt />
              </a>;
            })}
          </div>}
      {nextPageParams && <button className="asset-detail-history-more" type="button" onClick={loadMore} disabled={loadingMore}>
        {loadingMore ? 'Chargement…' : 'Charger les activités précédentes'}
      </button>}
      <small className="asset-detail-activity-source">Historique fourni par Blockscout · {network === 'ethereum' ? 'Ethereum Mainnet' : 'Sepolia'}</small>
    </div>
  );
}

function formatRawTokenAmount(value, decimals) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)
    || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return '—';
  const units = BigInt(value);
  const scale = 10n ** BigInt(decimals);
  const whole = (units / scale).toLocaleString('fr-FR');
  if (decimals === 0) return whole;
  const fraction = (units % scale).toString().padStart(decimals, '0').slice(0, 6).replace(/0+$/, '');
  return fraction ? `${whole},${fraction}` : whole;
}

function mergeActivityItems(existing, incoming) {
  const byId = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  return Array.from(byId.values());
}

function AssetTransferHistory({
  address,
  history,
  historyTotal,
  historyError,
  historyLoading,
  onLoadMore,
}) {
  const [expanded, setExpanded] = useState(false);
  const visibleHistory = expanded ? history : history.slice(0, 4);
  return (
    <div className="asset-detail-activity">
      {historyError && <p className="asset-detail-history-error" role="status">{historyError}</p>}
      {historyLoading && history.length === 0
        ? <p className="asset-detail-history-note" role="status">Chargement des transferts CYD…</p>
        : history.length === 0
          ? <p className="asset-detail-history-note">{historyError ? 'Historique indisponible pour le moment.' : 'Aucun transfert CYD trouvé pour cette adresse.'}</p>
          : <div className="asset-detail-transfer-list">
            {visibleHistory.map((item) => {
              const outgoing = item.from.toLowerCase() === address.toLowerCase();
              return <a key={`${item.hash}-${item.logIndex}`} href={`${CHAIN.explorerUrl}?search=${item.hash}`} target="_blank" rel="noreferrer">
                <span className={`asset-transfer-direction ${outgoing ? 'sent' : 'received'}`}>{outgoing ? <FaArrowUp /> : <FaArrowDown />}</span>
                <span><strong>{outgoing ? 'Envoyé' : 'Reçu'}</strong><small>{new Date(item.timestamp * 1000).toLocaleString('fr-FR')}</small></span>
                <strong>{outgoing ? '−' : '+'}{formatCydUnits(BigInt(item.tokenTransfers[0].value), 4)} CYD</strong>
                <FaExternalLinkAlt />
              </a>;
            })}
          </div>}
      {history.length > 4 && <button className="asset-detail-history-more" type="button" onClick={() => setExpanded((value) => !value)}>
        {expanded ? 'Réduire l’historique' : `Afficher les ${history.length} activités chargées`}
      </button>}
      {history.length < historyTotal && <button className="asset-detail-history-more" type="button" onClick={onLoadMore} disabled={historyLoading}>
        {historyLoading ? 'Chargement…' : 'Charger les activités précédentes'}
      </button>}
      <small className="asset-detail-activity-source">Historique CYD · Ethereum Sepolia</small>
    </div>
  );
}

function MarketExplorer({
  quotes,
  stockQuotes,
  loading,
  error,
  stockLoading,
  stockError,
  onRetry,
  onRetryStocks,
  onOpenAsset,
  selectedAsset = '',
  compact = false,
}) {
  const [tab, setTab] = useState('crypto');
  const [expandedSections, setExpandedSections] = useState({});
  const [focusedAsset, setFocusedAsset] = useState(null);
  const [priceDirections, setPriceDirections] = useState({});
  const previousPrices = useRef(new Map());
  const animationTimer = useRef(null);
  const hasLiveQuotes = quotes.some(({ priceUsd }) => Number.isFinite(priceUsd));

  useEffect(() => {
    const directions = {};
    for (const quote of [...quotes, ...stockQuotes]) {
      if (!Number.isFinite(quote.priceUsd)) continue;
      const previousPrice = previousPrices.current.get(quote.id);
      if (Number.isFinite(previousPrice) && quote.priceUsd !== previousPrice) {
        directions[quote.id] = quote.priceUsd > previousPrice ? 'up' : 'down';
      }
      previousPrices.current.set(quote.id, quote.priceUsd);
    }
    if (Object.keys(directions).length) {
      setPriceDirections(directions);
      window.clearTimeout(animationTimer.current);
      animationTimer.current = window.setTimeout(() => setPriceDirections({}), 1200);
    }
  }, [quotes, stockQuotes]);

  useEffect(() => () => window.clearTimeout(animationTimer.current), []);

  const popular = quotes.filter(({ group }) => group === 'popular');
  const crypto = quotes.filter(({ group }) => group === 'crypto');
  const tokens = [
    {
      id: 'claydecoin',
      symbol: 'CYD',
      name: 'Claydecoin',
      group: 'tokens',
      walletAsset: 'CYD',
      image: `${import.meta.env.BASE_URL}claydecoin-logo.png`,
      priceUsd: null,
      referencePriceUsd: CYD_REFERENCE_PRICE_USD,
      change24h: null,
      sparkline: [],
      marketStatus: 'Testnet · cours non vérifié',
      isDemonstration: true,
    },
    ...quotes.filter(({ group }) => group === 'tokens'),
  ];

  function chooseItem(item) {
    if (item.group === 'stocks') setFocusedAsset(item);
    else onOpenAsset(item);
  }

  function toggleExpanded(section) {
    setExpandedSections((current) => ({ ...current, [section]: !current[section] }));
  }

  return (
    <section className={`market-explorer ${compact ? 'is-compact' : 'is-picker'}`} aria-label="Marchés et actifs">
      <header className="market-heading">
        <div>
          <p className="market-kicker">{compact ? 'DÉCOUVRIR' : 'VOTRE PORTEFEUILLE'}</p>
          <h2>{compact ? 'Autres actifs' : 'Market'}</h2>
        </div>
        <span className="market-currency"><FaChartLine /> USD</span>
      </header>

      <div className="market-tabs" role="tablist" aria-label="Catégories de marché">
        <button type="button" role="tab" aria-selected={tab === 'crypto'} className={tab === 'crypto' ? 'active' : ''} onClick={() => setTab('crypto')}>Crypto</button>
        <button type="button" role="tab" aria-selected={tab === 'stocks'} className={tab === 'stocks' ? 'active' : ''} onClick={() => setTab('stocks')}>Actions</button>
      </div>

      {loading && !hasLiveQuotes && <div className="market-loading" role="status">Chargement des cours crypto en USD…</div>}
      {error && <div className="market-status is-stale" role="status">
        <span>{hasLiveQuotes
          ? 'Mise à jour indisponible ; les derniers cours chargés restent visibles.'
          : 'Les cours en direct sont momentanément indisponibles. La liste des actifs reste affichée sans prix vérifiés.'}</span>
        <button type="button" onClick={onRetry} disabled={loading}>{loading ? 'Actualisation…' : 'Réessayer'}</button>
      </div>}

      {tab === 'crypto'
        ? <>
          <MarketSection
            title="Popular"
            items={popular}
            expanded={expandedSections.popular}
            onToggle={() => toggleExpanded('popular')}
            onSelect={chooseItem}
            selectedAsset={selectedAsset}
            priceDirections={priceDirections}
            loading={loading}
            compact={compact}
            popular
          />
          <MarketSection
            title="Crypto"
            items={crypto}
            expanded={expandedSections.crypto}
            onToggle={() => toggleExpanded('crypto')}
            onSelect={chooseItem}
            selectedAsset={selectedAsset}
            priceDirections={priceDirections}
            loading={loading}
            compact={compact}
          />
          <MarketSection
            title="Token"
            items={tokens}
            expanded={expandedSections.tokens}
            onToggle={() => toggleExpanded('tokens')}
            onSelect={chooseItem}
            selectedAsset={selectedAsset}
            priceDirections={priceDirections}
            loading={loading}
            compact={compact}
          />
          <p className="market-disclaimer">Cours indicatifs Kraken en USD, actualisés environ chaque minute. Les mini-graphiques montrent le dernier cours par rapport à l’ouverture UTC; ils ne représentent pas le solde du portefeuille. CYD est un jeton de test Sepolia sans cours de marché vérifié.</p>
        </>
        : <>
          {stockError && <div className="market-status is-stale" role="status">
            <span>{stockError}</span>
            <button type="button" onClick={onRetryStocks} disabled={stockLoading}>
              {stockLoading ? 'Actualisation…' : 'Réessayer'}
            </button>
          </div>}
          {stockQuotes.length > 0 && <p className="market-category-note">Cours en USD fournis par Finnhub via un Worker sécurisé ; variation depuis la clôture précédente. Actualisation environ chaque minute.</p>}
          <MarketSection
            title="Actions"
            items={stockQuotes}
            expanded={expandedSections.stocks}
            onToggle={() => toggleExpanded('stocks')}
            onSelect={setFocusedAsset}
            selectedAsset={selectedAsset}
            priceDirections={priceDirections}
            loading={stockLoading}
            compact={compact}
          />
        </>}

      {focusedAsset && <MarketAssetDialog
        asset={focusedAsset}
        onClose={() => setFocusedAsset(null)}
      />}
    </section>
  );
}

function MarketSection({
  title,
  items,
  expanded,
  onToggle,
  onSelect,
  selectedAsset,
  priceDirections,
  loading,
  compact,
  popular = false,
}) {
  const limit = popular ? 2 : 4;
  const shown = expanded ? items : items.slice(0, limit);
  return (
    <section className={`market-category ${popular ? 'is-popular' : ''}`}>
      <div className="market-category-heading">
        <h3>{title}</h3>
        {items.length > limit && <button type="button" onClick={onToggle}>
          {expanded ? 'Réduire' : 'Afficher tous'} <FaChevronRight />
        </button>}
      </div>
      {!items.length && loading
        ? <div className="market-loading compact-loading" role="status">Chargement…</div>
        : <div className={popular ? 'market-popular-list' : 'market-asset-list'}>
          {shown.map((item) => (
            <MarketAssetRow
              key={item.id}
              asset={item}
              selected={item.walletAsset === selectedAsset}
              direction={priceDirections[item.id] || ''}
              onClick={() => onSelect(item)}
            />
          ))}
        </div>}
    </section>
  );
}

function MarketAssetRow({ asset, selected, direction, onClick }) {
  const hasQuote = Number.isFinite(asset.priceUsd);
  const hasReferencePrice = Number.isFinite(asset.referencePriceUsd);
  const subtitle = asset.marketStatus
    || (Number.isFinite(asset.volume24hUsd) ? `Vol. ${formatCompactUsd(asset.volume24hUsd)}` : asset.name);
  return (
    <button className={`market-asset-row ${selected ? 'is-selected' : ''} ${direction ? `price-${direction}` : ''}`} type="button" onClick={onClick}>
      {asset.image
        ? <img className="market-asset-icon" src={asset.image} alt="" aria-hidden="true" loading="lazy" />
        : <span className="market-asset-icon market-asset-initials" aria-hidden="true">{asset.symbol.slice(0, 3)}</span>}
      <span className="market-asset-name">
        <strong>{asset.symbol}</strong>
        <small>{subtitle}</small>
      </span>
      {hasQuote
        ? <MarketSparkline asset={asset} />
        : hasReferencePrice
          ? <span className="market-no-quote">Valeur indicative · non vérifiée</span>
        : <span className="market-no-quote">{asset.marketStatus || 'Cours indisponible'}</span>}
      <span className="market-asset-value">
        <strong>{hasQuote || hasReferencePrice
          ? formatMarketPrice(hasQuote ? asset.priceUsd : asset.referencePriceUsd)
          : '—'}</strong>
        <small className={asset.change24h === null || asset.change24h === undefined
          ? ''
          : asset.change24h >= 0 ? 'is-positive' : 'is-negative'}>
          {asset.change24h === null || asset.change24h === undefined
            ? hasReferencePrice ? 'Référence fixe' : asset.walletAsset === 'CYD' ? 'Testnet' : hasQuote ? '—' : 'Cours indisponible'
            : `${asset.change24h > 0 ? '+' : ''}${asset.change24h.toFixed(2)}%`}
        </small>
      </span>
    </button>
  );
}

function MarketSparkline({ asset }) {
  const values = asset.sparkline.slice(-32);
  if (values.length < 2) return <span className="market-sparkline-empty" aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * 100;
    const y = 31 - ((value - min) / range) * 27;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M ${points.join(' L ')}`;
  const color = asset.isDemonstration
    ? '#a58aff'
    : asset.change24h >= 0 ? '#44c78a' : '#fa6878';
  return (
    <svg className="market-sparkline" viewBox="0 0 100 36" role="img" aria-label={asset.isDemonstration ? `Graphique illustratif pour ${asset.name}` : asset.sparklinePeriod === '24h' ? `Évolution depuis l’ouverture UTC pour ${asset.name}` : `Tendance sur sept jours pour ${asset.name}`}>
      <path d={`${line} L 100,36 L 0,36 Z`} fill={color} opacity=".1" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <circle cx={points[points.length - 1].split(',')[0]} cy={points[points.length - 1].split(',')[1]} r="2.4" fill={color} />
    </svg>
  );
}

function MarketAssetDialog({ asset, onClose }) {
  const hasQuote = Number.isFinite(asset.priceUsd);
  const supported = Boolean(asset.walletAsset);
  return (
    <div className="market-detail-overlay">
      <section className="market-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="market-detail-title">
        <BackButton className="dialog-back-button" onClick={onClose} />
        <button className="market-detail-close" type="button" onClick={onClose} aria-label="Fermer">×</button>
        <p className="market-kicker">DÉTAIL DE L’ACTIF</p>
        <h3 id="market-detail-title">{asset.name} <span>{asset.symbol}</span></h3>
        {hasQuote
          ? <><strong className="market-detail-price">{formatMarketPrice(asset.priceUsd)}</strong>
            <p className={asset.isDemonstration ? 'market-demo-note' : asset.change24h >= 0 ? 'is-positive' : 'is-negative'}>
              {asset.isDemonstration
                ? 'Valeur de démonstration ; aucune cotation réelle.'
                : asset.group === 'stocks'
                  ? `Variation depuis la clôture précédente : ${asset.change24h === null ? 'indisponible' : `${asset.change24h > 0 ? '+' : ''}${asset.change24h.toFixed(2)}%`}`
                  : asset.change24h === null
                    ? 'Variation 24 h indisponible'
                    : `${asset.change24h > 0 ? '+' : ''}${asset.change24h.toFixed(2)}% ${asset.changePeriod === 'UTC' ? 'depuis l’ouverture UTC' : 'sur 24 h'}`}
            </p></>
          : <p>Aucune donnée de cours n’est disponible pour cet actif.</p>}
        <p className="market-detail-warning">
          {supported
            ? 'Cet actif est pris en charge par le portefeuille. Les transactions sont limitées à son réseau configuré.'
            : 'Les cours crypto sont fournis à titre informatif. Cet actif n’est pas encore connecté au portefeuille et aucune opération ne peut être effectuée ici.'}
        </p>
        <button className="primary-button" type="button" onClick={onClose}>Fermer</button>
      </section>
    </div>
  );
}

function WalletNameField({ value, onChange }) {
  return (
    <>
      <label htmlFor="wallet-display-name">Nom pour identifier ce portefeuille</label>
      <input
        id="wallet-display-name"
        type="text"
        autoComplete="nickname"
        maxLength={32}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Ex. Mon portefeuille"
        required
      />
      <small>Ce nom apparaîtra dans le volet latéral. Il est enregistré uniquement sur cet appareil.</small>
    </>
  );
}

function WalletAccess({
  mode,
  setMode,
  walletName,
  setWalletName,
  password,
  setPassword,
  passwordConfirmation,
  setPasswordConfirmation,
  recoveryInput,
  setRecoveryInput,
  keystoreFile,
  onFileChange,
  onSubmit,
  busy,
  savedWalletAddresses,
  savedWalletNames,
  selectedWalletAddress,
  setSelectedWalletAddress,
  onOpenSavedWallet,
  onCancel,
}) {
  const wordCount = recoveryInput.trim() ? recoveryInput.trim().split(/\s+/).length : 0;
  const validWordCount = isValidRecoveryPhraseWordCount(wordCount);
  const goBack = () => setMode(mode === 'keystore' ? 'phrase' : 'welcome');

  if (mode === 'welcome') {
    return (
      <section className="welcome-card" aria-labelledby="welcome-title">
        {onCancel && <button className="access-back" type="button" onClick={onCancel} aria-label="Retour au portefeuille actif"><FaArrowLeft /></button>}
        <div className="welcome-brand-animation" aria-hidden="true">
          <span className="welcome-brand-orbit" />
          <span className="brand-mark welcome-brand-mark">C</span>
        </div>
        <h1 id="welcome-title">Bienvenue</h1>
        <p className="welcome-description">Créez ou ouvrez votre portefeuille autonome en toute sécurité</p>
        <div className="welcome-actions">
          <button className="welcome-action welcome-create" onClick={() => setMode('create')}>
            <span className="welcome-action-icon"><FaWallet /></span>
            <span><strong>Créer un wallet</strong><small>Générer un portefeuille et sa phrase secrète</small></span>
            <span className="welcome-arrow">→</span>
          </button>
          <button className="welcome-action welcome-import" onClick={() => setMode('phrase')}>
            <span className="welcome-action-icon"><FaArrowDown /></span>
            <span><strong>Importer un wallet</strong><small>Restaurer avec votre phrase de récupération</small></span>
            <span className="welcome-arrow">→</span>
          </button>
        </div>
        {savedWalletAddresses.length > 0 && (
          <button className="welcome-saved-link" onClick={onOpenSavedWallet}>
            Ouvrir un wallet déjà enregistré
          </button>
        )}
        <p className="welcome-privacy"><FaCog /> Vos clés restent sous votre contrôle.</p>
      </section>
    );
  }

  return (
    <section className="access-card" aria-labelledby="access-title">
      <button className="access-back" type="button" onClick={goBack} aria-label="Retour"><FaArrowLeft /></button>
      {mode === 'create' && <>
        <p className="access-kicker">NOUVEAU PORTEFEUILLE</p>
        <h1 id="access-title">Créer un wallet</h1>
        <p className="access-description">Choisissez un mot de passe pour chiffrer le portefeuille sur cet appareil.</p>
        <form className="access-form" onSubmit={onSubmit} noValidate>
          <WalletNameField value={walletName} onChange={setWalletName} />
          <label htmlFor="wallet-password">Mot de passe</label>
          <input id="wallet-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <label htmlFor="wallet-password-confirm">Confirmer le mot de passe</label>
          <input id="wallet-password-confirm" type="password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} required />
          <small>8 caractères minimum, avec une majuscule, une minuscule, un chiffre et un symbole. Aucun espace. La phrase secrète apparaîtra une seule fois après la création.</small>
          <button className="access-primary" disabled={busy} type="submit">{busy ? 'Création…' : 'Créer mon wallet'}</button>
        </form>
      </>}

      {mode === 'phrase' && <>
        <p className="access-kicker">ACCÈS AU PORTEFEUILLE</p>
        <h1 id="access-title">Importer un wallet</h1>
        <p className="access-description">Saisissez votre phrase de récupération (12, 15, 18, 21 ou 24 mots). Elle est traitée localement dans votre navigateur.</p>
        <form className="access-form" onSubmit={onSubmit} noValidate>
          <WalletNameField value={walletName} onChange={setWalletName} />
          <label htmlFor="wallet-recovery">Phrase de récupération</label>
          <textarea id="wallet-recovery" rows="3" autoComplete="off" spellCheck="false" value={recoveryInput} onChange={(event) => setRecoveryInput(event.target.value)} placeholder="12, 15, 18, 21 ou 24 mots séparés par des espaces" required />
          <small className={validWordCount ? 'word-count valid' : 'word-count'}>{wordCount} mots · {validWordCount ? 'longueur valide' : '12, 15, 18, 21 ou 24 mots'}</small>
          <label htmlFor="wallet-password">Nouveau mot de passe pour ce navigateur</label>
          <input id="wallet-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <label htmlFor="wallet-password-confirm">Confirmer le mot de passe</label>
          <input id="wallet-password-confirm" type="password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} required />
          <small>8 caractères minimum, avec une majuscule, une minuscule, un chiffre et un symbole. Aucun espace.</small>
          <button className="access-primary" disabled={busy || !validWordCount} type="submit">{busy ? 'Importation…' : 'Importer avec la phrase'}</button>
        </form>
        <button className="access-text-link" type="button" onClick={() => setMode('keystore')}>Importer plutôt un fichier keystore chiffré</button>
      </>}

      {mode === 'keystore' && <>
        <p className="access-kicker">SAUVEGARDE CHIFFRÉE</p>
        <h1 id="access-title">Importer un keystore</h1>
        <p className="access-description">Sélectionnez le fichier JSON de sauvegarde et saisissez son mot de passe.</p>
        <form className="access-form" onSubmit={onSubmit}>
          <WalletNameField value={walletName} onChange={setWalletName} />
          <label htmlFor="wallet-keystore">Fichier JSON</label>
          <input id="wallet-keystore" type="file" accept=".json,application/json" onChange={onFileChange} required />
          {keystoreFile && <small>Fichier chargé. Son contenu sera déchiffré localement.</small>}
          <label htmlFor="wallet-password">Mot de passe du keystore</label>
          <input id="wallet-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <button className="access-primary" disabled={busy || !keystoreFile || !password} type="submit">{busy ? 'Importation…' : 'Importer le keystore'}</button>
        </form>
      </>}

      {mode === 'unlock' && <>
        <p className="access-kicker">PORTEFEUILLE ENREGISTRÉ</p>
        <h1 id="access-title">Ouvrir mon wallet</h1>
        <p className="access-description">Le portefeuille chiffré est conservé dans ce navigateur.</p>
        <form className="access-form" onSubmit={onSubmit}>
          <WalletNameField value={walletName} onChange={setWalletName} />
          <label htmlFor="saved-wallet">Adresse du portefeuille</label>
          <select id="saved-wallet" value={selectedWalletAddress} onChange={(event) => setSelectedWalletAddress(event.target.value)} required>
            {savedWalletAddresses.map((address) => (
              <option key={address} value={address}>
                {savedWalletNames[address.toLowerCase()] || defaultWalletName(address, savedWalletAddresses)}
              </option>
            ))}
          </select>
          <label htmlFor="wallet-password">Mot de passe</label>
          <input id="wallet-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <button className="access-primary" disabled={busy || !password || !selectedWalletAddress} type="submit">{busy ? 'Déverrouillage…' : 'Déverrouiller'}</button>
        </form>
      </>}

      <p className="access-security"><FaCog /> Ne partagez jamais votre phrase secrète ou votre mot de passe.</p>
    </section>
  );
}

function RecoveryPhraseDialog({
  phrase,
  copied,
  saved,
  setSaved,
  onCopy,
  onManualCopy,
  onConfirm: onConfirmRequest,
  onBack,
}) {
  const [closing, setClosing] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const closeTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  function confirm() {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onConfirmRequest, 170);
  }

  return (
    <div className={`recovery-overlay ${closing ? 'is-closing' : ''}`}>
      <section className="recovery-dialog" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
        <BackButton className="dialog-back-button" onClick={() => setConfirmExit(true)} disabled={closing} />
        {confirmExit && <div className="recovery-exit-confirm" role="alertdialog" aria-label="Quitter la sauvegarde">
          <p>Quitter verrouillera le wallet et masquera cette phrase. Vérifiez que vous en avez conservé une copie sûre avant de continuer.</p>
          <div>
            <button type="button" onClick={() => setConfirmExit(false)}>Continuer la sauvegarde</button>
            <button type="button" onClick={onBack}>Quitter et verrouiller</button>
          </div>
        </div>}
        <div className="recovery-heading">
          <span className="recovery-icon"><FaWallet /></span>
          <span><p className="access-kicker">ÉTAPE DE SÉCURITÉ</p><h2 id="recovery-title">Sauvegardez votre phrase secrète</h2></span>
        </div>
        <p className="recovery-intro">C’est la seule façon de récupérer ce wallet. Notez ces mots dans l’ordre et conservez-les hors ligne.</p>
        <ol className="recovery-words">{phrase.split(' ').map((word, index) => <li key={`${word}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span>{word}</li>)}</ol>
        <button className="recovery-copy" type="button" onClick={onCopy} disabled={closing}><FaCopy />{copied ? 'Phrase copiée' : 'Copier la phrase secrète'}</button>
        {copied && <p className="recovery-copy-status" role="status">Phrase copiée. Collez-la dans un endroit sûr ou recopiez-la sur papier.</p>}
        {!copied && <button className="recovery-manual-copy" type="button" onClick={onManualCopy} disabled={closing}>Je l’ai recopiée manuellement</button>}
        <label className="recovery-confirm">
          <input type="checkbox" checked={saved} disabled={!copied || closing} onChange={(event) => setSaved(event.target.checked)} />
          <span>J’ai copié et sauvegardé ma phrase. Je comprends qu’elle est irrécupérable en cas de perte.</span>
        </label>
        <button className="access-primary" type="button" disabled={!copied || !saved || closing} onClick={confirm}>J’ai sauvegardé ma phrase</button>
        <p className="security-warning">Ne la partagez jamais. L’équipe Clayde ne vous la demandera jamais.</p>
      </section>
    </div>
  );
}

function HistoryPanel({
  account,
  history,
  historyTotal,
  historyError,
  historyLoading,
  onLoadMore,
  onViewAll,
}) {
  return (
    <section className="panel history-panel">
      <div className="history-heading">
        <h2>Activité CYD</h2>
        <div className="history-heading-actions">
          <span>{history.length} / {historyTotal}</span>
          {onViewAll && <button className="history-view-all" type="button" onClick={onViewAll}>Voir tout</button>}
        </div>
      </div>
      {historyError && <div className="history-warning" role="status">{historyError}</div>}
      {history.length === 0 && !historyError && <div className="empty-state">Aucun transfert CYD trouvé pour cette adresse.</div>}
      {history.length > 0 && <div className="table-wrap"><table><thead><tr><th>Activité</th><th>Adresse</th><th>Montant</th><th>Transaction</th></tr></thead><tbody>
        {history.map((item) => {
          const outgoing = item.from.toLowerCase() === account.toLowerCase();
          return <tr key={`${item.hash}-${item.logIndex}`}>
            <td><span className={`tx-type ${outgoing ? 'sent' : 'received'}`}>{outgoing ? 'Envoyé' : 'Reçu'}</span><small className="activity-date">{new Date(item.timestamp * 1000).toLocaleString('fr-FR')}</small></td>
            <td className="mono">{shorten(outgoing ? item.to : item.from, 7, 5)}</td>
            <td className={outgoing ? 'amount-out' : 'amount-in'}>{outgoing ? '−' : '+'}{formatCydUnits(BigInt(item.tokenTransfers[0].value), 4)} CYD</td>
            <td><a className="mono link-button" href={`${CHAIN.explorerUrl}?search=${item.hash}`} target="_blank" rel="noreferrer" aria-label={`Voir la transaction ${item.hash} dans l’explorateur`}>{shorten(item.hash, 7, 5)} <FaExternalLinkAlt /></a></td>
          </tr>;
        })}
      </tbody></table></div>}
      {onLoadMore && history.length < historyTotal && <button className="history-more" onClick={onLoadMore} disabled={historyLoading}>{historyLoading ? 'Chargement…' : 'Voir les activités précédentes'}</button>}
    </section>
  );
}

export default App;

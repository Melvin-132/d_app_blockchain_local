const USD_EXCHANGE_RATES_URL = 'https://open.er-api.com/v6/latest/USD';

export const DISPLAY_CURRENCIES = [
  { code: 'USD', label: 'USD · Dollar américain' },
  { code: 'EUR', label: 'EUR · Euro' },
  { code: 'XAF', label: 'XAF · Franc CFA BEAC' },
  { code: 'XOF', label: 'XOF · Franc CFA BCEAO' },
  { code: 'GBP', label: 'GBP · Livre sterling' },
  { code: 'CAD', label: 'CAD · Dollar canadien' },
  { code: 'CHF', label: 'CHF · Franc suisse' },
  { code: 'JPY', label: 'JPY · Yen japonais' },
];

export async function fetchUsdExchangeRates(fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(USD_EXCHANGE_RATES_URL, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
  } catch (error) {
    throw new Error(`Impossible de charger les taux de change : ${error.message}`);
  }

  if (!response.ok) {
    throw new Error(`Le service de change a répondu avec le statut HTTP ${response.status}.`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Le service de change a renvoyé une réponse illisible : ${error.message}`);
  }

  if (payload?.result !== 'success'
    || payload.base_code !== 'USD'
    || !payload.rates
    || typeof payload.rates !== 'object'
    || Array.isArray(payload.rates)) {
    throw new Error('Le service de change a renvoyé des taux USD invalides.');
  }

  const rates = Object.fromEntries(Object.entries(payload.rates).filter(([code, rate]) => (
    /^[A-Z]{3}$/.test(code) && Number.isFinite(rate) && rate > 0
  )));
  if (rates.USD !== 1) {
    throw new Error('Le service de change n’a pas confirmé le taux USD de référence.');
  }

  return {
    rates,
    updatedAt: typeof payload.time_last_update_utc === 'string'
      ? payload.time_last_update_utc
      : '',
  };
}

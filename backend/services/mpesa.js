const crypto = require('crypto');

let cachedToken = null;
let tokenExpiresAt = 0;

function getMpesaConfig() {
  const env = (process.env.MPESA_ENV || 'mock').trim().toLowerCase();
  const baseUrl =
    env === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';

  const consumerKey = (process.env.MPESA_CONSUMER_KEY || '').trim();
  const consumerSecret = (process.env.MPESA_CONSUMER_SECRET || '').trim();
  const shortCode = (process.env.MPESA_SHORTCODE || '174379').trim();
  const passkey = (process.env.MPESA_PASSKEY || '').trim();
  const transactionType = (
    process.env.MPESA_TRANSACTION_TYPE || 'CustomerPayBillOnline'
  ).trim();
  const partyB = (process.env.MPESA_PARTY_B || shortCode).trim();
  const callbackUrl = (
    process.env.MPESA_CALLBACK_URL ||
    'https://site--kilimo-coffee--z54cs9j7d64b.code.run/api/mpesa/callback'
  ).trim();

  const hasCredentials = Boolean(consumerKey && consumerSecret && shortCode && passkey);

  return {
    env,
    baseUrl,
    consumerKey,
    consumerSecret,
    shortCode,
    passkey,
    transactionType,
    partyB,
    callbackUrl,
    isMock: env === 'mock' || !hasCredentials
  };
}

function normalizeKenyanPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');

  if (/^254(7|1)\d{8}$/.test(digits)) {
    return digits;
  }
  if (/^0(7|1)\d{8}$/.test(digits)) {
    return `254${digits.slice(1)}`;
  }
  if (/^(7|1)\d{8}$/.test(digits)) {
    return `254${digits}`;
  }

  return null;
}

function getEatTimestamp(date = new Date()) {
  // Africa/Nairobi is always UTC+3 (no daylight saving)
  const eat = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const yyyy = eat.getUTCFullYear();
  const mm = String(eat.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(eat.getUTCDate()).padStart(2, '0');
  const hh = String(eat.getUTCHours()).padStart(2, '0');
  const min = String(eat.getUTCMinutes()).padStart(2, '0');
  const ss = String(eat.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}${hh}${min}${ss}`;
}

function buildStkPassword(shortCode, passkey, timestamp) {
  return Buffer.from(`${shortCode}${passkey}${timestamp}`).toString('base64');
}

async function getAccessToken() {
  const cfg = getMpesaConfig();
  if (cfg.isMock) {
    return 'MOCK_DARAJA_ACCESS_TOKEN';
  }

  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const basicAuth = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
  const response = await fetch(
    `${cfg.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    {
      method: 'GET',
      headers: {
        Authorization: `Basic ${basicAuth}`
      }
    }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw new Error(data.errorMessage || 'Failed to authenticate with Safaricom Daraja OAuth.');
  }

  cachedToken = data.access_token;
  // Daraja tokens last 3600s; refresh 5 minutes early
  const expiresInSec = Number(data.expires_in || 3599);
  tokenExpiresAt = Date.now() + Math.max(60, expiresInSec - 300) * 1000;

  return cachedToken;
}

async function initiateStkPush({ phoneNumber, amount, accountReference, transactionDesc }) {
  const cfg = getMpesaConfig();
  const normalizedPhone = normalizeKenyanPhone(phoneNumber);

  if (!normalizedPhone) {
    throw new Error('Enter a valid Kenyan M-Pesa number (e.g. 0712 345 678 or 0110 123 456).');
  }

  const roundedAmount = Math.max(1, Math.round(Number(amount || 0)));

  // Space for local/pre-Go-Live testing when Safaricom credentials are not yet configured
  if (cfg.isMock) {
    const mockSuffix = crypto.randomInt(100000, 999999);
    return {
      mode: 'mock',
      MerchantRequestID: `MOCK-MR-${mockSuffix}`,
      CheckoutRequestID: `ws_CO_MOCK_${Date.now()}_${mockSuffix}`,
      ResponseCode: '0',
      ResponseDescription: 'Success. Request accepted for processing (Simulation Mode)',
      CustomerMessage: 'Simulation Mode: Click "Confirm Simulated PIN" to complete payment.'
    };
  }

  const token = await getAccessToken();
  const timestamp = getEatTimestamp();
  const password = buildStkPassword(cfg.shortCode, cfg.passkey, timestamp);

  const payload = {
    BusinessShortCode: cfg.shortCode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: cfg.transactionType,
    Amount: roundedAmount,
    PartyA: normalizedPhone,
    PartyB: cfg.partyB,
    PhoneNumber: normalizedPhone,
    CallBackURL: cfg.callbackUrl,
    AccountReference: String(accountReference || 'KilimoCoffee').slice(0, 12),
    TransactionDesc: String(transactionDesc || 'Kilimo Coffee Order').slice(0, 20)
  };

  const response = await fetch(`${cfg.baseUrl}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ResponseCode !== '0') {
    throw new Error(
      data.errorMessage ||
        data.ResponseDescription ||
        'Safaricom Daraja rejected the STK Push request.'
    );
  }

  return {
    mode: cfg.env,
    ...data
  };
}

async function queryStkPushStatus(checkoutRequestId) {
  const cfg = getMpesaConfig();
  if (cfg.isMock) {
    return null;
  }

  const token = await getAccessToken();
  const timestamp = getEatTimestamp();
  const password = buildStkPassword(cfg.shortCode, cfg.passkey, timestamp);

  const response = await fetch(`${cfg.baseUrl}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      BusinessShortCode: cfg.shortCode,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId
    })
  });

  return response.json().catch(() => null);
}

function mapDarajaResultMessage(resultCode, fallbackDesc) {
  const code = Number(resultCode);
  switch (code) {
    case 0:
      return 'Payment confirmed via M-Pesa.';
    case 1:
      return 'Insufficient M-Pesa balance or Fuliza limit to complete this payment.';
    case 1032:
      return 'M-Pesa prompt was cancelled on your phone.';
    case 1037:
      return 'M-Pesa prompt timed out before PIN was entered. Ensure your phone screen is unlocked and try again.';
    case 2001:
      return 'Incorrect M-Pesa PIN entered.';
    default:
      return fallbackDesc || 'M-Pesa payment was not completed.';
  }
}

module.exports = {
  getMpesaConfig,
  normalizeKenyanPhone,
  initiateStkPush,
  queryStkPushStatus,
  mapDarajaResultMessage
};

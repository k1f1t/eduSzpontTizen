import { decryptAes128EcbBase64 } from './crypto';

const VULCAN_QR_AES_KEY = 'tDVS4ykCBBAeN33h';

export interface DecodedVulcanQr {
  host: string;
  symbol: string;
  token: string;
  rawDecrypted: string;
}

/**
 * Dekoduje zawartość kodu QR z Dzienniczka VULCAN:
 * Zaszyfrowany ciąg Base64 AES-128-ECB (klucz "tDVS4ykCBBAeN33h") lub jawny format:
 * CERT#<host>/<symbol>/mobile-api#<token>#ENDCERT
 */
export function decodeVulcanQr(input: string): DecodedVulcanQr {
  const trimmed = input.trim();
  const decrypted = trimmed.startsWith('CERT#')
    ? trimmed
    : decryptAes128EcbBase64(trimmed, VULCAN_QR_AES_KEY);

  // Format: CERT#https://lekcjaplus.vulcan.net.pl/krakow/mobile-api#3S1XXXXX#ENDCERT
  const match = decrypted.match(/^CERT#(.+?)\/([^/]+)\/mobile-api#([^#]+)#ENDCERT$/i);
  if (!match) {
    throw new Error(`Nieprawidłowy format kodu QR VULCAN: ${decrypted}`);
  }
  return {
    host: match[1].replace(/\/+$/, ''),
    symbol: match[2],
    token: match[3].toUpperCase(),
    rawDecrypted: decrypted,
  };
}

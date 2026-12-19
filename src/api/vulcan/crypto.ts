import forge from 'node-forge';

export interface GeneratedKeyPair {
  publicKey: string; // Base64 DER (SPKI)
  privateKey: string; // Base64 DER (PKCS#8)
  fingerprint: string; // MD5 hex lowercase of PEM public key
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function wrapInPem(label: string, base64Content: string): string {
  const chunks: string[] = [];
  for (let i = 0; i < base64Content.length; i += 64) {
    chunks.push(base64Content.slice(i, i + 64));
  }
  return `-----BEGIN ${label}-----\n${chunks.join('\n')}\n-----END ${label}-----\n`;
}

export function md5Hex(text: string): string {
  const md = forge.md.md5.create();
  md.update(text, 'utf8');
  return md.digest().toHex();
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const md = forge.md.sha256.create();
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]);
  }
  md.update(binary, 'raw');
  const hex = md.digest().toHex();
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Base64(text: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(text);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return arrayBufferToBase64(digest);
  }
  const md = forge.md.sha256.create();
  md.update(text, 'utf8');
  return forge.util.encode64(md.digest().getBytes());
}

export async function generateRsaKeyPair(): Promise<GeneratedKeyPair> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    try {
      const keyPair = await globalThis.crypto.subtle.generateKey(
        {
          name: 'RSASSA-PKCS1-v1_5',
          modulusLength: 2048,
          publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
          hash: 'SHA-256',
        },
        true,
        ['sign', 'verify'],
      );
      const spki = await globalThis.crypto.subtle.exportKey('spki', keyPair.publicKey);
      const pkcs8 = await globalThis.crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
      const publicBase64 = arrayBufferToBase64(spki);
      const privateBase64 = arrayBufferToBase64(pkcs8);
      const fingerprint = md5Hex(wrapInPem('PUBLIC KEY', publicBase64));
      return { publicKey: publicBase64, privateKey: privateBase64, fingerprint };
    } catch {
      // Fallback na node-forge poniżej
    }
  }

  const keyPair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const publicDer = forge.asn1.toDer(forge.pki.publicKeyToAsn1(keyPair.publicKey)).getBytes();
  const privateRsaAsn1 = forge.pki.privateKeyToAsn1(keyPair.privateKey);
  const pkcs8Asn1 = forge.pki.wrapRsaPrivateKey(privateRsaAsn1);
  const privateDer = forge.asn1.toDer(pkcs8Asn1).getBytes();

  const publicBase64 = forge.util.encode64(publicDer);
  const privateBase64 = forge.util.encode64(privateDer);
  const fingerprint = md5Hex(wrapInPem('PUBLIC KEY', publicBase64));

  return { publicKey: publicBase64, privateKey: privateBase64, fingerprint };
}

export async function signRsaSha256(content: string, privateKeyBase64: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    try {
      const pkcs8Bytes = base64ToUint8Array(privateKeyBase64);
      const key = await globalThis.crypto.subtle.importKey(
        'pkcs8',
        pkcs8Bytes.buffer as ArrayBuffer,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign'],
      );
      const sig = await globalThis.crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        key,
        new TextEncoder().encode(content),
      );
      return arrayBufferToBase64(sig);
    } catch {
      // Fallback na node-forge (np. jeśli klucz był w PKCS#1 lub brak WebCrypto)
    }
  }

  const derBytes = forge.util.decode64(privateKeyBase64);
  const asn1 = forge.asn1.fromDer(derBytes);
  let privateKey: forge.pki.rsa.PrivateKey;
  try {
    privateKey = forge.pki.privateKeyFromAsn1(asn1);
  } catch {
    privateKey = forge.pki.privateKeyFromPem(wrapInPem('PRIVATE KEY', privateKeyBase64));
  }
  const md = forge.md.sha256.create();
  md.update(content, 'utf8');
  const sigBytes = privateKey.sign(md);
  return forge.util.encode64(sigBytes);
}

export function decryptAes128EcbBase64(encryptedBase64: string, utf8Key: string): string {
  const cipherBytes = forge.util.decode64(encryptedBase64.trim());
  const decipher = forge.cipher.createDecipher('AES-ECB', forge.util.createBuffer(utf8Key, 'utf8'));
  decipher.start();
  decipher.update(forge.util.createBuffer(cipherBytes));
  const ok = decipher.finish();
  if (!ok) {
    throw new Error('Nie udało się odszyfrować danych AES-128-ECB');
  }
  return decipher.output.toString();
}

export function randomUuidV4(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

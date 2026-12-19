import forge from 'node-forge';
import { describe, expect, it } from 'vitest';
import { generateRsaKeyPair, sha256Bytes, wrapInPem } from '../src/api/vulcan/crypto';
import {
  mapHebeAccount,
  mapHebeAnnouncements,
  mapHebeGrades,
  mapHebeNotes,
  mapHebeSchedule,
} from '../src/api/vulcan/mapper';
import { HebeAccount, HebeAnnouncement, HebeGrade, HebeNote, HebeSchedule } from '../src/api/vulcan/models';
import { computePowCaptchaResponse, decodePrometheusJwt } from '../src/api/vulcan/prometheusAuth';
import { decodeVulcanQr } from '../src/api/vulcan/qrDecoder';
import { formatCanonicalUrl, getHebeSignatureHeaders } from '../src/api/vulcan/signer';

describe('VULCAN / eduVULCAN kryptografia i podpisy Hebe', () => {
  it('generuje poprawną parę kluczy RSA-2048 i MD5 fingerprint PEM', async () => {
    const kp = await generateRsaKeyPair();
    expect(kp.fingerprint).toMatch(/^[0-9a-f]{32}$/);
    expect(kp.publicKey.length).toBeGreaterThan(200);
    expect(kp.privateKey.length).toBeGreaterThan(800);

    const pem = wrapInPem('PUBLIC KEY', kp.publicKey);
    expect(pem.startsWith('-----BEGIN PUBLIC KEY-----\n')).toBe(true);
    expect(pem.endsWith('\n-----END PUBLIC KEY-----\n')).toBe(true);
  });

  it('tworzy poprawny podpis Signature, Digest oraz vCanonicalUrl', async () => {
    const kp = await generateRsaKeyPair();
    const url = 'https://lekcjaplus.vulcan.net.pl/krakow/123456/api/mobile/grade/byPupil';
    expect(formatCanonicalUrl(url)).toBe('api%2fmobile%2fgrade%2fbypupil');

    const body = JSON.stringify({ AppName: 'DzienniczekPlus 3.0', Envelope: { Test: 1 } });
    const ts = new Date('2026-08-04T11:03:39.000Z');
    const headers = await getHebeSignatureHeaders({
      keyId: kp.fingerprint,
      privateKey: kp.privateKey,
      body,
      requestPath: url,
      timestamp: ts,
    });

    expect(headers.vDate).toBe('Tue, 04 Aug 2026 11:03:39 GMT');
    expect(headers.Digest).toMatch(/^SHA-256=[A-Za-z0-9+/=]+$/);
    expect(headers.Signature).toContain(`keyId="${kp.fingerprint}"`);
    expect(headers.Signature).toContain('headers="vCanonicalUrl Digest vDate"');
    expect(headers.Signature).toContain('algorithm="sha256"');
    expect(headers.Signature).toMatch(/signature=Base64\(sha256withrsa\([A-Za-z0-9+/=]+\)\)/);
  });

  it('odszyfrowuje kod QR VULCAN (AES-128-ECB) z własnym hostem', () => {
    const plain = 'CERT#https://custom.school.example/symbol123/mobile-api#3S1TEST99#ENDCERT';
    const cipher = forge.cipher.createCipher('AES-ECB', forge.util.createBuffer('tDVS4ykCBBAeN33h', 'utf8'));
    cipher.start();
    cipher.update(forge.util.createBuffer(plain, 'utf8'));
    cipher.finish();
    const encryptedB64 = forge.util.encode64(cipher.output.getBytes());

    const decoded = decodeVulcanQr(encryptedB64);
    expect(decoded.host).toBe('https://custom.school.example');
    expect(decoded.symbol).toBe('symbol123');
    expect(decoded.token).toBe('3S1TEST99');
  });

  it('rozwiązuje Proof-of-Work CAPTCHA z zachowaniem poprzednich nonce w buforze', () => {
    const challenge = 'test-challenge-';
    const difficulty = 0x10000000;
    const res = computePowCaptchaResponse(challenge, difficulty, 2, 100000);
    const nonces = res.split(';');
    expect(nonces).toHaveLength(2);

    const b1 = new TextEncoder().encode(`${challenge}${nonces[0]}`);
    const d1 = sha256Bytes(b1);
    const v1 = ((d1[0] << 24) | (d1[1] << 16) | (d1[2] << 8) | d1[3]) >>> 0;
    expect(v1).toBeLessThan(difficulty);

    const b2 = new TextEncoder().encode(`${challenge}${nonces[0]}${nonces[1]}`);
    const d2 = sha256Bytes(b2);
    const v2 = ((d2[0] << 24) | (d2[1] << 16) | (d2[2] << 8) | d2[3]) >>> 0;
    expect(v2).toBeLessThan(difficulty);
  });

  it('dekoduje JWT z eduVULCAN /api/ap', () => {
    const payload = Buffer.from(
      JSON.stringify({ name: 'Jan Kowalski', tenant: 'krakow', uid: 'u-1' }),
    ).toString('base64url');
    const decoded = decodePrometheusJwt(`hdr.${payload}.sig`);
    expect(decoded.tenant).toBe('krakow');
    expect(decoded.name).toBe('Jan Kowalski');
  });

  it('poprawnie mapuje modele konta, ocen, planu lekcji, uwag i ogłoszeń Hebe', () => {
    const rawAccount: HebeAccount = {
      Links: { Root: 'https://lekcjaplus.vulcan.net.pl/krakow', Group: 'krakow', Symbol: '000001' },
      ClassDisplay: '4A',
      Unit: {
        Id: 6,
        Symbol: '000001',
        Short: 'LO1',
        RestURL: 'https://lekcjaplus.vulcan.net.pl/krakow/000001/api',
        Name: 'Liceum Ogólnokształcące nr 1',
        DisplayName: 'I Liceum Ogólnokształcące',
        SchoolTopic: '00000000-0000-0000-0000-000000000000',
      },
      ConstituentUnit: {
        Id: 1,
        Short: 'LO1',
        Name: 'I Liceum Ogólnokształcące',
        SchoolTopic: '00000000-0000-0000-0000-000000000000',
      },
      Pupil: { Id: 10, LoginId: 20, FirstName: 'Jan', Surname: 'Kowalski' },
      Periods: [
        { Id: 13, Number: 2, StartAt: '2026-02-01', EndAt: '2026-08-31', Current: true, Last: true },
      ],
    };

    const mappedAcc = mapHebeAccount(rawAccount, 'eduvulcan', {
      kind: 'eduvulcan',
      tenant: 'krakow',
      rsa: {
        type: 'RSA_PEM',
        restUrl: rawAccount.Unit.RestURL,
        certificate: 'c',
        privateKey: 'p',
        fingerprint: 'f',
        notificationToken: null,
        deviceId: 'd',
        deviceOs: 'Android',
        deviceModel: 'TV',
      },
    });
    expect(mappedAcc.className).toBe('4A');
    expect(mappedAcc.schoolName).toBe('I Liceum Ogólnokształcące');

    const rawGrades: HebeGrade[] = [
      {
        Id: 1,
        Key: 'g1',
        PupilId: 10,
        ContentRaw: '5',
        Content: '5',
        Value: 5,
        CreatedAt: '2026-05-02 07:00:45',
        Creator: { Id: 1, DisplayName: 'Anna Nowak' },
        Column: {
          Id: 5,
          Key: 'c5',
          PeriodId: 13,
          Name: 'Sprawdzian',
          Weight: 4,
          Subject: { Id: 2, Name: 'Język polski' },
        },
      },
    ];
    const grades = mapHebeGrades(rawGrades);
    expect(grades).toHaveLength(1);
    expect(grades[0].subjectName).toBe('Język polski');
    expect(grades[0].valueDisplay).toBe('5');

    const rawSched: HebeSchedule[] = [
      {
        Id: 100,
        DateAt: '2026-08-03',
        TimeSlot: { Id: 1, Start: '08:00', End: '08:45', Display: '08:00-08:45', Position: 1 },
        Subject: { Id: 2, Name: 'Matematyka' },
        TeacherPrimary: { Id: 3, DisplayName: 'Jan Kowal' },
        Room: { Id: 4, Code: '204' },
        Substitution: {
          Id: 101,
          Reason: 'Zastępstwo',
          TeacherPrimary: { Id: 5, DisplayName: 'Maria Zielińska' },
        },
      },
    ];
    const sched = mapHebeSchedule(rawSched);
    expect(sched[0].status).toBe('replaced');
    expect(sched[0].teacherName).toBe('Maria Zielińska');

    const rawNotes: HebeNote[] = [
      {
        Id: 1,
        Key: 'n1',
        IdPupil: 10,
        Positive: true,
        ValidAt: '2026-05-20',
        Content: 'Aktywność na zajęciach',
        Creator: { Id: 1, DisplayName: 'Anna Nowak' },
      },
    ];
    expect(mapHebeNotes(rawNotes)[0].sentiment).toBe('positive');

    const rawAnns: HebeAnnouncement[] = [
      {
        Id: 1,
        Title: 'Konsultacje',
        Content: 'Czwartek 16:00',
        From: '2026-05-01',
        To: '2026-05-31',
        Sender: { Id: 1, DisplayName: 'Dyrekcja' },
      },
    ];
    expect(mapHebeAnnouncements(rawAnns)[0].title).toBe('Konsultacje');
  });
});

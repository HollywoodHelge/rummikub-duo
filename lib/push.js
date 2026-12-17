import crypto from 'node:crypto';

function base64UrlEncode(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replaceAll('-', '+').replaceAll('_', '/');
  return Buffer.from(b64, 'base64');
}

function hkdfExtract(salt, ikm) {
  const key = salt && salt.length ? salt : Buffer.alloc(32, 0);
  return crypto.createHmac('sha256', key).update(ikm).digest();
}

function hkdfExpand(prk, info, length) {
  // RFC 5869 single-block expand (all Web Push outputs are <= 32 bytes)
  const hmac = crypto.createHmac('sha256', prk);
  hmac.update(info);
  hmac.update(Buffer.from([0x01]));
  return hmac.digest().subarray(0, length);
}

export function getVapidConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:rummikub@example.com').trim();
  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey)
  };
}

function rawVapidToPrivateKeyObject(pubBase64Url, privBase64Url) {
  const pubRaw = base64UrlDecode(pubBase64Url);
  const privRaw = base64UrlDecode(privBase64Url);
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04 || privRaw.length !== 32) {
    throw new Error('Ungueltiges VAPID-Schluesselformat (erwarte P-256 Base64URL).');
  }
  const x = base64UrlEncode(pubRaw.subarray(1, 33));
  const y = base64UrlEncode(pubRaw.subarray(33, 65));
  const d = base64UrlEncode(privRaw);
  return crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x, y, d },
    format: 'jwk'
  });
}

function createVapidAuthHeader(endpoint, { publicKey, privateKey, subject }) {
  const parsed = new URL(endpoint);
  const audience = parsed.protocol + '//' + parsed.host;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const headerB64 = base64UrlEncode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payloadB64 = base64UrlEncode(JSON.stringify({ aud: audience, exp, sub: subject }));
  const signingInput = headerB64 + '.' + payloadB64;

  const keyObj = rawVapidToPrivateKeyObject(publicKey, privateKey);
  const sigRaw = crypto.sign('sha256', Buffer.from(signingInput), {
    key: keyObj,
    dsaEncoding: 'ieee-p1363'
  });
  const jwt = signingInput + '.' + base64UrlEncode(sigRaw);
  return 'vapid t=' + jwt + ', k=' + publicKey;
}

// RFC 8291 (aes128gcm) Web Push Payload Encryption
function encryptWebPushPayload(subscription, plaintextStr) {
  const uaPublicRaw = base64UrlDecode(subscription.keys.p256dh);
  const authSecret = base64UrlDecode(subscription.keys.auth);

  const serverEcdh = crypto.createECDH('prime256v1');
  serverEcdh.generateKeys();
  const serverPublicRaw = serverEcdh.getPublicKey();
  const sharedSecret = serverEcdh.computeSecret(uaPublicRaw);

  // RFC 8291 Section 3.3:
  const prkKey = hkdfExtract(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublicRaw,
    serverPublicRaw
  ]);
  const ikm = hkdfExpand(prkKey, keyInfo, 32);

  // RFC 8291 Section 3.4 / RFC 8188:
  const salt = crypto.randomBytes(16);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const paddedPlaintext = Buffer.concat([Buffer.from(plaintextStr, 'utf8'), Buffer.from([0x02])]);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(paddedPlaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  const idLenBuf = Buffer.from([serverPublicRaw.length]);
  const header = Buffer.concat([salt, rsBuf, idLenBuf, serverPublicRaw]);

  return Buffer.concat([header, encrypted, tag]);
}

export function buildPlayerPushUrl(game, recipientIndex) {
  const recipient = game.players[recipientIndex];
  const opp = game.players[1 - recipientIndex];
  const rawOrigin = (process.env.APP_ORIGIN || '').trim();
  const origin = rawOrigin.endsWith('/') ? rawOrigin.slice(0, -1) : rawOrigin;
  const sp = new URLSearchParams();
  if (recipient?.name) sp.set('fuer', recipient.name);
  if (opp?.name) sp.set('vs', opp.name);
  sp.set('g', game.id);
  sp.set('p', recipient.token);
  return `${origin}/?${sp.toString()}`;
}

export async function sendPushToSubscription(subscription, payloadObj) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return { sent: false, reason: 'VAPID_NOT_CONFIGURED' };
  }
  if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    return { sent: false, reason: 'INVALID_SUBSCRIPTION' };
  }

  const ciphertext = encryptWebPushPayload(subscription, JSON.stringify(payloadObj));
  const authorization = createVapidAuthHeader(subscription.endpoint, vapid);

  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '86400',
      Urgency: 'high'
    },
    body: ciphertext
  });

  if (res.status === 404 || res.status === 410) {
    return { sent: false, expired: true, status: res.status };
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { sent: false, status: res.status, error: errText.slice(0, 180) };
  }
  return { sent: true, status: res.status };
}

export async function notifyTurnChange(game, recipientIndex, { actionText = '', roundFinished = false } = {}) {
  if (!game) return;
  if (!roundFinished && game.status !== 'playing') return;
  const subs = game.pushSubscriptions;
  if (!Array.isArray(subs) || !subs[recipientIndex]) return;

  const actor = game.players[1 - recipientIndex];
  const url = buildPlayerPushUrl(game, recipientIndex);

  const body = roundFinished
    ? (actionText || `${actor?.name || 'Mitspieler/in'} hat die Runde beendet!`)
    : (actionText
        ? `${actionText} — Du bist dran!`
        : `${actor?.name || 'Mitspieler/in'} hat gezogen — Du bist dran!`);

  const payload = {
    title: roundFinished ? 'Rummikub Duo · Runde beendet' : 'Rummikub Duo · Du bist dran!',
    body,
    tag: 'rummikub-' + game.id,
    url
  };

  try {
    const result = await sendPushToSubscription(subs[recipientIndex], payload);
    if (result.expired) {
      game.pushSubscriptions[recipientIndex] = null;
    }
  } catch (err) {
    console.warn('Web Push send error:', err?.message || err);
  }
}

import crypto from 'node:crypto';

function base64UrlEncode(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64');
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

function encryptWebPushPayload(subscription, plaintextStr) {
  const uaPublicRaw = base64UrlDecode(subscription.keys.p256dh);
  const authSecret = base64UrlDecode(subscription.keys.auth);

  const serverEcdh = crypto.createECDH('prime256v1');
  serverEcdh.generateKeys();
  const serverPublicRaw = serverEcdh.getPublicKey();
  const sharedSecret = serverEcdh.computeSecret(uaPublicRaw);

  const prkKey = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, Buffer.alloc(0), 32));
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublicRaw,
    serverPublicRaw
  ]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', prkKey, Buffer.alloc(0), keyInfo, 32));

  const salt = crypto.randomBytes(16);
  const prk = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.alloc(0), 32));

  const cek = Buffer.from(crypto.hkdfSync('sha256', prk, Buffer.alloc(0), Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', prk, Buffer.alloc(0), Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12));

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
      Urgency: 'normal'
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

export async function notifyTurnChange(game, recipientIndex, { actionText = '' } = {}) {
  if (!game || game.status !== 'playing') return;
  const subs = game.pushSubscriptions;
  if (!Array.isArray(subs) || !subs[recipientIndex]) return;

  const recipient = game.players[recipientIndex];
  const actor = game.players[1 - recipientIndex];
  const origin = process.env.APP_ORIGIN ? process.env.APP_ORIGIN.replace(/\/+$/, '') : '';
  const url = origin + '/?g=' + encodeURIComponent(game.id) + '&p=' + encodeURIComponent(recipient.token);

  const payload = {
    title: 'Rummikub Duo',
    body: actionText
      ? actionText + ' — Du bist dran!'
      : (actor?.name || 'Mitspieler/in') + ' hat gezogen — Du bist dran!',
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

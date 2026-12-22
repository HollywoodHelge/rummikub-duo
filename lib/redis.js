// Zero-dependency Upstash Redis REST client for Vercel Serverless Functions
// Automatically detects UPSTASH_REDIS_REST_URL/TOKEN, KV_REST_API_URL/TOKEN, or custom Vercel prefixes.

const GAME_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function getRedisConfig() {
  let url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  let token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    const keys = Object.keys(process.env);
    const urlKey = keys.find(k => k.endsWith('_REST_API_URL') || k.endsWith('_REDIS_REST_URL'));
    if (urlKey) {
      const prefix = urlKey.replace(/_REST_API_URL$/, '').replace(/_REDIS_REST_URL$/, '');
      const tokenKey = keys.find(k =>
        k === `${prefix}_REST_API_TOKEN` ||
        k === `${prefix}_REDIS_REST_TOKEN` ||
        k.endsWith('_REST_API_TOKEN') ||
        k.endsWith('_REDIS_REST_TOKEN')
      );
      if (tokenKey) {
        url = process.env[urlKey];
        token = process.env[tokenKey];
      }
    }
  }

  return { url, token, configured: Boolean(url && token) };
}

async function redisCommand(command) {
  const { url, token, configured } = getRedisConfig();
  if (!configured) {
    const err = new Error('REDIS_NOT_CONFIGURED');
    err.code = 'REDIS_NOT_CONFIGURED';
    throw err;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(command)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.error || `Redis HTTP ${res.status}`);
  }
  return data.result;
}

export async function getGame(gameId) {
  const raw = await redisCommand(['GET', `rummikub:game:${gameId}`]);
  if (!raw) return null;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

export async function saveGame(game) {
  await redisCommand([
    'SET',
    `rummikub:game:${game.id}`,
    JSON.stringify(game),
    'EX',
    String(GAME_TTL_SECONDS)
  ]);
}

export async function deleteGame(gameId) {
  await redisCommand(['DEL', `rummikub:game:${gameId}`]);
}

export async function saveInvite(code, gameId) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean || !gameId) return;
  await redisCommand([
    'SET',
    `rummikub:invite:${clean}`,
    String(gameId),
    'EX',
    String(GAME_TTL_SECONDS)
  ]);
}

export async function getGameIdByInvite(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return null;
  const raw = await redisCommand(['GET', `rummikub:invite:${clean}`]);
  return raw ? String(raw) : null;
}

export async function deleteInvite(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return;
  await redisCommand(['DEL', `rummikub:invite:${clean}`]);
}

export async function withGameLock(gameId, fn) {
  const lockKey = `rummikub:lock:${gameId}`;
  const acquired = await redisCommand(['SET', lockKey, '1', 'PX', '4000', 'NX']);
  if (acquired !== 'OK') {
    const err = new Error('Zug wird gerade verarbeitet — bitte kurz warten.');
    err.statusCode = 409;
    throw err;
  }
  try {
    return await fn();
  } finally {
    await redisCommand(['DEL', lockKey]).catch(() => {});
  }
}

export function readBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

export function sendError(res, err) {
  if (err && err.code === 'REDIS_NOT_CONFIGURED') {
    return res.status(503).json({
      error: 'Upstash Redis ist in Vercel noch nicht verbunden.',
      code: 'REDIS_NOT_CONFIGURED'
    });
  }
  const code = (err && err.statusCode) || 500;
  return res.status(code).json({
    error: (err && err.message) || 'Interner Serverfehler'
  });
}

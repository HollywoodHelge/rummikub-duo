import { getPlayerIndex } from '../lib/engine.js';
import { getGame, saveGame, withGameLock, readBody, sendError } from '../lib/redis.js';
import { getVapidConfig, sendPushToSubscription, buildPlayerPushUrl } from '../lib/push.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const vapid = getVapidConfig();
    return res.status(200).json({
      configured: vapid.configured,
      publicKey: vapid.configured ? vapid.publicKey : ''
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { gameId, token, subscription, unsubscribe, test } = readBody(req);
    if (!gameId || !token) {
      return res.status(400).json({ error: 'Spiel-ID oder Token fehlt.' });
    }

    const vapid = getVapidConfig();
    if (!vapid.configured && !unsubscribe) {
      return res.status(503).json({
        error: 'Web Push ist in Vercel noch nicht eingerichtet (VAPID-Keys fehlen).',
        code: 'VAPID_NOT_CONFIGURED'
      });
    }

    const result = await withGameLock(gameId, async () => {
      const game = await getGame(gameId);
      if (!game) return { status: 404, body: { error: 'Spiel nicht gefunden.' } };

      const idx = getPlayerIndex(game, token);
      if (idx === -1) return { status: 403, body: { error: 'Ungültiger Spieler-Link.' } };

      if (!Array.isArray(game.pushSubscriptions)) {
        game.pushSubscriptions = [null, null];
      }

      if (test) {
        const sub = game.pushSubscriptions[idx];
        if (!sub) {
          return { status: 400, body: { error: 'Push ist für dieses Spiel noch nicht aktiviert.' } };
        }
        const pushRes = await sendPushToSubscription(sub, {
          title: 'Rummikub Duo · Test',
          body: `Push funktioniert, ${game.players[idx].name}! Du bekommst ab jetzt Bescheid, wenn du dran bist.`,
          tag: 'rummikub-test-' + game.id,
          url: buildPlayerPushUrl(game, idx),
          forceShow: true
        });
        if (pushRes.expired) {
          game.pushSubscriptions[idx] = null;
          await saveGame(game);
          return { status: 410, body: { error: 'Push-Abo war abgelaufen — bitte Schalter kurz aus- und wieder einschalten.' } };
        }
        if (!pushRes.sent) {
          return { status: 502, body: { error: `Push-Zustellung fehlgeschlagen (${pushRes.status || pushRes.reason || 'Fehler'}).` } };
        }
        return { status: 200, body: { sent: true } };
      }

      if (unsubscribe) {
        game.pushSubscriptions[idx] = null;
        await saveGame(game);
        return { status: 200, body: { subscribed: false } };
      }

      if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
        return { status: 400, body: { error: 'Ungültige Push-Subscription.' } };
      }

      game.pushSubscriptions[idx] = {
        endpoint: String(subscription.endpoint),
        keys: {
          p256dh: String(subscription.keys.p256dh),
          auth: String(subscription.keys.auth)
        },
        updatedAt: Date.now()
      };
      await saveGame(game);
      return { status: 200, body: { subscribed: true } };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return sendError(res, err);
  }
}

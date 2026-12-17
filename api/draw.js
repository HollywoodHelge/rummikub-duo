import { getPlayerIndex, applyDrawOrPass, sanitizeForPlayer } from '../lib/engine.js';
import { getGame, saveGame, withGameLock, readBody, sendError } from '../lib/redis.js';
import { notifyTurnChange } from '../lib/push.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const { gameId, token, expectedVersion, isTimeout } = readBody(req);
    if (!gameId || !token) {
      return res.status(400).json({ error: 'Spiel-ID oder Token fehlt.' });
    }

    const result = await withGameLock(gameId, async () => {
      const game = await getGame(gameId);
      if (!game) return { status: 404, body: { error: 'Spiel nicht gefunden.' } };

      const idx = getPlayerIndex(game, token);
      if (idx === -1) return { status: 403, body: { error: 'Ungültiger Spieler-Link.' } };

      if (typeof expectedVersion === 'number' && game.version !== expectedVersion) {
        return {
          status: 409,
          body: { error: 'Spielstand wurde aktualisiert.', state: sanitizeForPlayer(game, idx) }
        };
      }

      const applied = applyDrawOrPass(game, idx, { isTimeout: Boolean(isTimeout) });
      if (!applied.ok) {
        return { status: 400, body: { error: applied.error } };
      }

      if (applied.game.status === 'playing' && applied.game.turn !== idx) {
        await notifyTurnChange(applied.game, applied.game.turn, { actionText: applied.game.lastAction });
      } else if (applied.game.status === 'finished') {
        await notifyTurnChange(applied.game, 1 - idx, { actionText: applied.game.lastAction, roundFinished: true });
      }
      await saveGame(applied.game);
      return {
        status: 200,
        body: {
          ...sanitizeForPlayer(applied.game, idx),
          drawnTile: applied.drawnTile || null,
          drawnTiles: applied.drawnTiles || [],
          wasTimeout: Boolean(applied.wasTimeout)
        }
      };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return sendError(res, err);
  }
}

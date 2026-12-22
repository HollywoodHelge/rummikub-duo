import { sanitizeForPlayer } from '../lib/engine.js';
import {
  getGame,
  saveGame,
  getGameIdByInvite,
  withGameLock,
  readBody,
  sendError
} from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const code = String(req.query?.code || '').trim().toUpperCase();
      if (!code) {
        return res.status(400).json({ error: 'Einladungscode fehlt.' });
      }
      const gameId = await getGameIdByInvite(code);
      if (!gameId) {
        return res.status(404).json({ error: 'Dieser Einladungslink ist ungültig oder abgelaufen.' });
      }
      const game = await getGame(gameId);
      if (!game) {
        return res.status(404).json({ error: 'Dieses Spiel existiert nicht mehr.' });
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        gameId: game.id,
        inviteCode: code,
        claimed: Boolean(game.invite?.claimed),
        hostName: game.players[0].name,
        guestName: game.players[1].name,
        variantLabel: game.options?.variantLabel || 'Klassik',
        targetScore: game.options?.targetScore || 0,
        status: game.status
      });
    } catch (err) {
      return sendError(res, err);
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = readBody(req);
    const code = String(body.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ error: 'Einladungscode fehlt.' });
    }

    const gameId = await getGameIdByInvite(code);
    if (!gameId) {
      return res.status(404).json({ error: 'Dieser Einladungslink ist ungültig oder abgelaufen.' });
    }

    const result = await withGameLock(gameId, async () => {
      const game = await getGame(gameId);
      if (!game) {
        return { status: 404, body: { error: 'Dieses Spiel existiert nicht mehr.' } };
      }

      if (game.invite?.claimed) {
        return {
          status: 409,
          body: {
            error: 'Dieser Einladungslink wurde bereits eingelöst.',
            claimed: true,
            gameId: game.id
          }
        };
      }

      game.invite = {
        code,
        claimed: true,
        claimedAt: Date.now()
      };
      if ((game.version || 1) === 1 && game.status === 'playing') {
        game.lastAction = `👋 ${game.players[1].name} ist beigetreten — ${game.players[game.turn].name} beginnt!`;
      }
      game.version = (game.version || 1) + 1;
      game.updatedAt = Date.now();

      await saveGame(game);
      return {
        status: 200,
        body: {
          gameId: game.id,
          token: game.players[1].token,
          myName: game.players[1].name,
          oppName: game.players[0].name,
          state: sanitizeForPlayer(game, 1)
        }
      };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return sendError(res, err);
  }
}

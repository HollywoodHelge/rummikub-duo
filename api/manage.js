import {
  getPlayerIndex,
  createNewGame,
  createEmptyScoreboard,
  ensureScoreboard,
  normalizeOptions,
  sanitizeForPlayer
} from '../lib/engine.js';
import { getGame, saveGame, deleteGame, deleteInvite, withGameLock, readBody, sendError } from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const { gameId, token, action } = readBody(req);
    if (!gameId || !token || !action) {
      return res.status(400).json({ error: 'Fehlende Parameter.' });
    }

    const result = await withGameLock(gameId, async () => {
      const oldGame = await getGame(gameId);
      if (!oldGame) {
        if (action === 'delete_game') {
          return { status: 200, body: { deleted: true } };
        }
        return { status: 404, body: { error: 'Spiel nicht gefunden oder bereits gelöscht.' } };
      }

      const idx = getPlayerIndex(oldGame, token);
      if (idx === -1) return { status: 403, body: { error: 'Ungültiger Spieler-Link.' } };

      const actorName = oldGame.players[idx].name;
      const opts = normalizeOptions(oldGame.options);

      if (action === 'delete_game') {
        await deleteGame(gameId);
        if (oldGame.invite?.code) {
          await deleteInvite(oldGame.invite.code).catch(() => {});
        }
        return { status: 200, body: { deleted: true } };
      }

      if (action === 'restart_round') {
        const currentRound = oldGame.round || 1;
        const starter = currentRound % 2 === 1 ? 0 : 1;
        const freshGame = createNewGame({
          player0Name: oldGame.players[0].name,
          player1Name: oldGame.players[1].name,
          options: opts,
          existingId: oldGame.id,
          existingTokens: [oldGame.players[0].token, oldGame.players[1].token],
          round: currentRound,
          startingTurn: starter,
          existingScoreboard: ensureScoreboard(oldGame),
          existingInvite: oldGame.invite || { code: null, claimed: true, claimedAt: null }
        });
        freshGame.version = (oldGame.version || 1) + 1;
        freshGame.pushSubscriptions = Array.isArray(oldGame.pushSubscriptions)
          ? [...oldGame.pushSubscriptions]
          : [null, null];
        freshGame.lastAction = `🔄 ${actorName} hat Runde ${currentRound} neu gemischt.`;
        await saveGame(freshGame);
        return { status: 200, body: sanitizeForPlayer(freshGame, idx) };
      }

      if (action === 'reset_score') {
        const freshGame = createNewGame({
          player0Name: oldGame.players[0].name,
          player1Name: oldGame.players[1].name,
          options: opts,
          existingId: oldGame.id,
          existingTokens: [oldGame.players[0].token, oldGame.players[1].token],
          round: 1,
          startingTurn: 0,
          existingScoreboard: createEmptyScoreboard(),
          existingInvite: oldGame.invite || { code: null, claimed: true, claimedAt: null }
        });
        freshGame.version = (oldGame.version || 1) + 1;
        freshGame.pushSubscriptions = Array.isArray(oldGame.pushSubscriptions)
          ? [...oldGame.pushSubscriptions]
          : [null, null];
        freshGame.lastAction = `🧹 ${actorName} hat Spielstand & Match auf 0 gesetzt.`;
        await saveGame(freshGame);
        return { status: 200, body: sanitizeForPlayer(freshGame, idx) };
      }

      return { status: 400, body: { error: 'Unbekannte Aktion.' } };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return sendError(res, err);
  }
}

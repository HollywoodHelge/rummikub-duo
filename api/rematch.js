import {
  getPlayerIndex,
  createNewGame,
  createEmptyScoreboard,
  ensureScoreboard,
  normalizeOptions,
  sanitizeForPlayer
} from '../lib/engine.js';
import { getGame, saveGame, withGameLock, readBody, sendError } from '../lib/redis.js';
import { notifyTurnChange } from '../lib/push.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const { gameId, token } = readBody(req);
    if (!gameId || !token) {
      return res.status(400).json({ error: 'Spiel-ID oder Token fehlt.' });
    }

    const result = await withGameLock(gameId, async () => {
      const oldGame = await getGame(gameId);
      if (!oldGame) return { status: 404, body: { error: 'Spiel nicht gefunden.' } };

      const idx = getPlayerIndex(oldGame, token);
      if (idx === -1) return { status: 403, body: { error: 'Ungültiger Spieler-Link.' } };

      const opts = normalizeOptions(oldGame.options);
      const oldSb = ensureScoreboard(oldGame);
      const matchFinished = Boolean(oldSb.matchWinner);

      const nextRound = matchFinished ? 1 : (oldGame.round || 1) + 1;
      const nextStarter = matchFinished
        ? ((oldSb.matchWins[0] + oldSb.matchWins[1]) % 2)
        : (nextRound % 2 === 1 ? 0 : 1);

      const nextScoreboard = matchFinished
        ? createEmptyScoreboard(oldSb.matchWins)
        : oldSb;

      const freshGame = createNewGame({
        player0Name: oldGame.players[0].name,
        player1Name: oldGame.players[1].name,
        options: opts,
        existingId: oldGame.id,
        existingTokens: [oldGame.players[0].token, oldGame.players[1].token],
        round: nextRound,
        startingTurn: nextStarter,
        existingScoreboard: nextScoreboard,
        existingInvite: oldGame.invite || { code: null, claimed: true, claimedAt: null }
      });
      freshGame.version = (oldGame.version || 1) + 1;
      freshGame.pushSubscriptions = Array.isArray(oldGame.pushSubscriptions)
        ? [...oldGame.pushSubscriptions]
        : [null, null];
      if (matchFinished) {
        freshGame.lastAction = `🏆 Neues ${opts.targetScore}-Match gestartet — ${freshGame.players[nextStarter].name} beginnt!`;
      }

      if (freshGame.turn !== idx) {
        await notifyTurnChange(freshGame, freshGame.turn, { actionText: freshGame.lastAction });
      }
      await saveGame(freshGame);
      return { status: 200, body: sanitizeForPlayer(freshGame, idx) };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return sendError(res, err);
  }
}

import { getPlayerIndex, createNewGame, sanitizeForPlayer, getRequiredInitialPoints, DEFAULT_INITIAL_POINTS } from '../lib/engine.js';
import { getGame, saveGame, withGameLock, readBody, sendError } from '../lib/redis.js';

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

      const nextRound = (oldGame.round || 1) + 1;
      const nextStarter = nextRound % 2 === 1 ? 0 : 1;

      const freshGame = createNewGame({
        player0Name: oldGame.players[0].name,
        player1Name: oldGame.players[1].name,
        initialPoints: getRequiredInitialPoints(oldGame.options) > 0 ? DEFAULT_INITIAL_POINTS : 0,
        timerSeconds: oldGame.options?.timerSeconds || 0,
        existingId: oldGame.id,
        existingTokens: [oldGame.players[0].token, oldGame.players[1].token],
        round: nextRound,
        startingTurn: nextStarter
      });
      freshGame.version = oldGame.version + 1;

      await saveGame(freshGame);
      return { status: 200, body: sanitizeForPlayer(freshGame, idx) };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    return sendError(res, err);
  }
}

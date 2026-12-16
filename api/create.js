import { createNewGame, sanitizeForPlayer, DEFAULT_INITIAL_POINTS } from '../lib/engine.js';
import { saveGame, readBody, sendError } from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = readBody(req);
    const initialPoints = typeof body.initialPoints === 'number'
      ? Math.max(0, body.initialPoints)
      : (body.requireInitial40 === false ? 0 : DEFAULT_INITIAL_POINTS);

    const game = createNewGame({
      player0Name: body.player0Name,
      player1Name: body.player1Name,
      initialPoints,
      timerSeconds: body.timerSeconds || 0
    });

    await saveGame(game);

    return res.status(200).json({
      gameId: game.id,
      players: [
        { name: game.players[0].name, token: game.players[0].token },
        { name: game.players[1].name, token: game.players[1].token }
      ],
      state: sanitizeForPlayer(game, 0)
    });
  } catch (err) {
    return sendError(res, err);
  }
}

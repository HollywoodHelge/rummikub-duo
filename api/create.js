import { createNewGame, sanitizeForPlayer } from '../lib/engine.js';
import { saveGame, saveInvite, readBody, sendError } from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = readBody(req);
    const game = createNewGame({
      player0Name: body.player0Name,
      player1Name: body.player1Name,
      options: body.options || {
        variant: body.variant || 'classic',
        initialPoints: body.initialPoints,
        timerSeconds: body.timerSeconds,
        scoringMode: body.scoringMode || 'plus_only',
        targetScore: body.targetScore !== undefined ? body.targetScore : 501
      }
    });

    await saveGame(game);
    if (game.invite?.code) {
      await saveInvite(game.invite.code, game.id);
    }

    return res.status(200).json({
      gameId: game.id,
      inviteCode: game.invite?.code || null,
      player0: { name: game.players[0].name, token: game.players[0].token },
      player1: { name: game.players[1].name },
      state: sanitizeForPlayer(game, 0)
    });
  } catch (err) {
    return sendError(res, err);
  }
}

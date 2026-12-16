import { getPlayerIndex, sanitizeForPlayer } from '../lib/engine.js';
import { getGame, sendError } from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const gameId = req.query?.g;
    const token = req.query?.p;
    if (!gameId || !token) {
      return res.status(400).json({ error: 'Spiel-ID oder Spieler-Token fehlt.' });
    }

    const game = await getGame(gameId);
    if (!game) {
      return res.status(404).json({ error: 'Spiel nicht gefunden oder abgelaufen.' });
    }

    const idx = getPlayerIndex(game, token);
    if (idx === -1) {
      return res.status(403).json({ error: 'Ungültiger Spieler-Link.' });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(sanitizeForPlayer(game, idx));
  } catch (err) {
    return sendError(res, err);
  }
}

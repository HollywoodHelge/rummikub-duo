import crypto from 'node:crypto';

export const COLORS = ['red', 'blue', 'amber', 'black'];
const COLOR_ORDER = { red: 0, blue: 1, amber: 2, black: 3 };
export const DEFAULT_INITIAL_POINTS = 30;

export const GAME_PRESETS = {
  classic: {
    id: 'classic',
    label: 'Klassik (Offiziell)',
    shortLabel: 'Klassik',
    startTiles: 14,
    initialPoints: 30,
    wrapAround: false,
    jokerPenalty: 30,
    jokerPlayFixedPoints: 0,
    unopenedPenalty: 0,
    timerSeconds: 0,
    timeoutPenaltyTiles: 1,
    doubleOneTurnWin: false
  },
  tournament: {
    id: 'tournament',
    label: 'Turnier / Klub (Hardcore)',
    shortLabel: 'Turnier',
    startTiles: 14,
    initialPoints: 30,
    wrapAround: false,
    jokerPenalty: 50,
    jokerPlayFixedPoints: 0,
    unopenedPenalty: 100,
    timerSeconds: 60,
    timeoutPenaltyTiles: 3,
    doubleOneTurnWin: false
  },
  wraparound: {
    id: 'wraparound',
    label: 'Um die Ecke (Umlauf)',
    shortLabel: 'Um die Ecke',
    startTiles: 14,
    initialPoints: 30,
    wrapAround: true,
    jokerPenalty: 30,
    jokerPlayFixedPoints: 0,
    unopenedPenalty: 0,
    timerSeconds: 0,
    timeoutPenaltyTiles: 1,
    doubleOneTurnWin: false
  },
  turbo: {
    id: 'turbo',
    label: 'Turbo / Blitz',
    shortLabel: 'Turbo',
    startTiles: 10,
    initialPoints: 0,
    wrapAround: false,
    jokerPenalty: 30,
    jokerPlayFixedPoints: 0,
    unopenedPenalty: 0,
    timerSeconds: 0,
    timeoutPenaltyTiles: 1,
    doubleOneTurnWin: false
  },
  rummy40: {
    id: 'rummy40',
    label: 'Rummy-Edition (40+)',
    shortLabel: 'Rummy 40+',
    startTiles: 14,
    initialPoints: 40,
    wrapAround: false,
    jokerPenalty: 25,
    jokerPlayFixedPoints: 25,
    unopenedPenalty: 0,
    timerSeconds: 0,
    timeoutPenaltyTiles: 1,
    doubleOneTurnWin: false
  }
};

export const VALID_SCORING_MODES = ['plus_only', 'plus_minus', 'penalty_limit'];

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeOptions(raw = {}) {
  const presetKey = GAME_PRESETS[raw?.variant] ? raw.variant : 'classic';
  const preset = GAME_PRESETS[presetKey];

  let initialPoints = preset.initialPoints;
  if (raw && typeof raw.initialPoints === 'number' && Number.isFinite(raw.initialPoints)) {
    initialPoints = clampInt(raw.initialPoints, 0, 100, preset.initialPoints);
  } else if (raw && (raw.requireInitial30 === false || raw.requireInitial40 === false)) {
    initialPoints = 0;
  }

  const scoringMode = VALID_SCORING_MODES.includes(raw?.scoringMode)
    ? raw.scoringMode
    : 'plus_only';

  const targetScore = raw && raw.targetScore !== undefined && raw.targetScore !== null
    ? clampInt(raw.targetScore, 0, 9999, 501)
    : 0; // Backward compatibility for older v5 games without targetScore

  return {
    variant: presetKey,
    variantLabel: preset.shortLabel,
    startTiles: raw && raw.startTiles !== undefined ? clampInt(raw.startTiles, 7, 20, preset.startTiles) : preset.startTiles,
    initialPoints,
    wrapAround: raw && raw.wrapAround !== undefined ? Boolean(raw.wrapAround) : preset.wrapAround,
    jokerPenalty: raw && raw.jokerPenalty !== undefined ? clampInt(raw.jokerPenalty, 10, 100, preset.jokerPenalty) : preset.jokerPenalty,
    jokerPlayFixedPoints: raw && raw.jokerPlayFixedPoints !== undefined ? clampInt(raw.jokerPlayFixedPoints, 0, 50, preset.jokerPlayFixedPoints) : preset.jokerPlayFixedPoints,
    unopenedPenalty: raw && raw.unopenedPenalty !== undefined ? clampInt(raw.unopenedPenalty, 0, 200, preset.unopenedPenalty) : preset.unopenedPenalty,
    timerSeconds: raw && raw.timerSeconds !== undefined ? clampInt(raw.timerSeconds, 0, 300, preset.timerSeconds) : preset.timerSeconds,
    timeoutPenaltyTiles: raw && raw.timeoutPenaltyTiles !== undefined ? clampInt(raw.timeoutPenaltyTiles, 1, 5, preset.timeoutPenaltyTiles) : preset.timeoutPenaltyTiles,
    doubleOneTurnWin: raw && raw.doubleOneTurnWin !== undefined ? Boolean(raw.doubleOneTurnWin) : preset.doubleOneTurnWin,
    scoringMode,
    targetScore
  };
}

export function createDeck() {
  const deck = [];
  for (let copy = 0; copy < 2; copy++) {
    for (const color of COLORS) {
      for (let num = 1; num <= 13; num++) {
        deck.push({
          id: `${color}-${num}-${copy}`,
          color,
          number: num,
          joker: false
        });
      }
    }
  }
  deck.push({ id: 'joker-red-0', color: 'red', number: 0, joker: true });
  deck.push({ id: 'joker-black-1', color: 'black', number: 0, joker: true });
  return deck;
}

export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function randomToken(bytes = 12) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function randomGameId() {
  return crypto.randomBytes(5).toString('base64url');
}

export function sortRackByNumber(rack) {
  return [...rack].sort((a, b) => {
    if (a.joker !== b.joker) return a.joker ? 1 : -1;
    if (a.number !== b.number) return a.number - b.number;
    return COLOR_ORDER[a.color] - COLOR_ORDER[b.color];
  });
}

export function createEmptyScoreboard(preserveMatchWins = null) {
  return {
    wins: [0, 0],
    draws: 0,
    totalPoints: [0, 0],
    matchWins: Array.isArray(preserveMatchWins) && preserveMatchWins.length === 2
      ? [Number(preserveMatchWins[0]) || 0, Number(preserveMatchWins[1]) || 0]
      : [0, 0],
    matchWinner: null,
    history: []
  };
}

export function ensureScoreboard(game) {
  const sb = game && game.scoreboard ? game.scoreboard : null;
  if (!sb) return createEmptyScoreboard();
  return {
    wins: Array.isArray(sb.wins) && sb.wins.length === 2 ? [Number(sb.wins[0]) || 0, Number(sb.wins[1]) || 0] : [0, 0],
    draws: Number(sb.draws) || 0,
    totalPoints: Array.isArray(sb.totalPoints) && sb.totalPoints.length === 2
      ? [Number(sb.totalPoints[0]) || 0, Number(sb.totalPoints[1]) || 0]
      : [0, 0],
    matchWins: Array.isArray(sb.matchWins) && sb.matchWins.length === 2
      ? [Number(sb.matchWins[0]) || 0, Number(sb.matchWins[1]) || 0]
      : [0, 0],
    matchWinner: sb.matchWinner || null,
    history: Array.isArray(sb.history) ? sb.history.slice(0, 30) : []
  };
}

function recordRoundResult(game, {
  winnerIndex,
  winnerName,
  penalties,
  reason,
  oneTurnDouble = false,
  byEmptyPool = false
}) {
  const opts = normalizeOptions(game.options);
  const sb = ensureScoreboard(game);
  const p0 = Number(penalties[0]) || 0;
  const p1 = Number(penalties[1]) || 0;
  let delta = [0, 0];

  if (opts.scoringMode === 'penalty_limit') {
    if (byEmptyPool) {
      delta = [p0, p1];
    } else if (winnerIndex === 0) {
      delta = [0, oneTurnDouble ? p1 * 2 : p1];
    } else if (winnerIndex === 1) {
      delta = [oneTurnDouble ? p0 * 2 : p0, 0];
    }
  } else {
    let baseGain = 0;
    if (winnerIndex === 0) {
      baseGain = Math.max(0, p1 - p0);
      if (oneTurnDouble) baseGain *= 2;
      delta = opts.scoringMode === 'plus_minus' ? [baseGain, -baseGain] : [baseGain, 0];
    } else if (winnerIndex === 1) {
      baseGain = Math.max(0, p0 - p1);
      if (oneTurnDouble) baseGain *= 2;
      delta = opts.scoringMode === 'plus_minus' ? [-baseGain, baseGain] : [0, baseGain];
    }
  }

  if (winnerIndex === 0) sb.wins[0] += 1;
  else if (winnerIndex === 1) sb.wins[1] += 1;
  else sb.draws += 1;

  sb.totalPoints[0] += delta[0];
  sb.totalPoints[1] += delta[1];

  sb.history.unshift({
    round: game.round || 1,
    winnerIndex,
    winnerName,
    delta,
    penalties: [p0, p1],
    oneTurnDouble,
    reason,
    finishedAt: Date.now()
  });
  if (sb.history.length > 30) sb.history = sb.history.slice(0, 30);

  // Evaluate Match Winner if targetScore > 0
  if (opts.targetScore > 0) {
    let mwIndex = null;
    if (opts.scoringMode === 'penalty_limit') {
      const b0 = sb.totalPoints[0] >= opts.targetScore;
      const b1 = sb.totalPoints[1] >= opts.targetScore;
      if (b0 && b1) {
        if (sb.totalPoints[0] < sb.totalPoints[1]) mwIndex = 0;
        else if (sb.totalPoints[1] < sb.totalPoints[0]) mwIndex = 1;
        else mwIndex = -1;
      } else if (b0) {
        mwIndex = 1;
      } else if (b1) {
        mwIndex = 0;
      }
    } else {
      if (sb.totalPoints[0] >= opts.targetScore && sb.totalPoints[0] > sb.totalPoints[1]) {
        mwIndex = 0;
      } else if (sb.totalPoints[1] >= opts.targetScore && sb.totalPoints[1] > sb.totalPoints[0]) {
        mwIndex = 1;
      } else if (sb.totalPoints[0] >= opts.targetScore && sb.totalPoints[1] >= opts.targetScore) {
        mwIndex = -1;
      }
    }

    if (mwIndex !== null) {
      if (mwIndex === 0) sb.matchWins[0] += 1;
      else if (mwIndex === 1) sb.matchWins[1] += 1;
      sb.matchWinner = {
        index: mwIndex,
        name: mwIndex === -1 ? 'Unentschieden' : game.players[mwIndex].name,
        targetScore: opts.targetScore,
        scoringMode: opts.scoringMode,
        finalPoints: [...sb.totalPoints]
      };
    }
  }

  game.scoreboard = sb;
  return { delta, matchWinner: sb.matchWinner };
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomInviteCode(len = 6) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return out;
}

export function createNewGame({
  player0Name = 'Spieler 1',
  player1Name = 'Spieler 2',
  options = {},
  existingId = null,
  existingTokens = null,
  round = 1,
  startingTurn = 0,
  existingScoreboard = null,
  existingInvite = null
} = {}) {
  const opts = normalizeOptions(options);
  const deck = shuffle(createDeck());
  const rack0 = sortRackByNumber(deck.splice(0, opts.startTiles));
  const rack1 = sortRackByNumber(deck.splice(0, opts.startTiles));

  const id = existingId || randomGameId();
  const tokens = existingTokens || [randomToken(12), randomToken(12)];

  const cleanName0 = String(player0Name || 'Spieler 1').trim().slice(0, 24) || 'Spieler 1';
  const cleanName1 = String(player1Name || 'Spieler 2').trim().slice(0, 24) || 'Spieler 2';

  return {
    id,
    version: 1,
    round,
    status: 'playing',
    turn: startingTurn,
    turnStartedAt: Date.now(),
    consecutivePasses: 0,
    options: opts,
    players: [
      { name: cleanName0, token: tokens[0], opened: opts.initialPoints === 0, hasPlayedBefore: false, rack: rack0 },
      { name: cleanName1, token: tokens[1], opened: opts.initialPoints === 0, hasPlayedBefore: false, rack: rack1 }
    ],
    pool: deck,
    table: [],
    lastAction: `Runde ${round} (${opts.variantLabel}) — ${startingTurn === 0 ? cleanName0 : cleanName1} beginnt.`,
    winner: null,
    scoreboard: existingScoreboard ? ensureScoreboard({ scoreboard: existingScoreboard }) : createEmptyScoreboard(),
    _turnStartRack: [...(startingTurn === 0 ? rack0 : rack1)],
    _turnStartTable: [],
    lastMoveDiff: null,
    invite: existingInvite
      ? {
          code: existingInvite.code || null,
          claimed: Boolean(existingInvite.claimed),
          claimedAt: existingInvite.claimedAt || null
        }
      : {
          code: randomInviteCode(6),
          claimed: false,
          claimedAt: null
        },
    updatedAt: Date.now()
  };
}

export function getPlayerIndex(game, token) {
  if (!game || !token) return -1;
  if (game.players[0].token === token) return 0;
  if (game.players[1].token === token) return 1;
  return -1;
}

// Canonical rule validator supporting standard 1..13, wrapAround (12-13-1-2), and fixed Joker points (Rummy 40+)
export function validateMeld(tiles, rawOptions = {}) {
  const wrapAround = Boolean(rawOptions?.wrapAround);
  const jokerFixed = Number(rawOptions?.jokerPlayFixedPoints) || 0;

  if (!Array.isArray(tiles) || tiles.length < 3 || tiles.length > 13) {
    return { valid: false, reason: 'Mindestens 3 Spielsteine nötig', points: 0, type: null, ordered: tiles || [] };
  }

  const jokers = tiles.filter(t => t.joker);
  const normals = tiles.filter(t => !t.joker);
  if (normals.length === 0) {
    return { valid: false, reason: 'Mindestens 1 Zahlenstein nötig', points: 0, type: null, ordered: tiles };
  }

  // 1. Check Group (3 or 4 same number, strictly distinct colors)
  let groupResult = null;
  if (tiles.length === 3 || tiles.length === 4) {
    const targetNum = normals[0].number;
    const sameNum = normals.every(t => t.number === targetNum);
    const uniqueColors = new Set(normals.map(t => t.color)).size === normals.length;
    if (sameNum && uniqueColors) {
      const orderedGroup = [
        ...[...normals].sort((a, b) => COLOR_ORDER[a.color] - COLOR_ORDER[b.color]),
        ...jokers
      ];
      const pts = jokerFixed > 0
        ? normals.length * targetNum + jokers.length * jokerFixed
        : targetNum * tiles.length;
      groupResult = {
        valid: true,
        type: 'group',
        points: pts,
        ordered: orderedGroup
      };
    }
  }

  // 2. Check Run (3..13 same color, consecutive; optionally wrapping 13 -> 1)
  let runResult = null;
  const targetColor = normals[0].color;
  const sameColor = normals.every(t => t.color === targetColor);
  if (sameColor) {
    const uniqueNums = new Set(normals.map(t => t.number)).size === normals.length;
    if (uniqueNums) {
      const len = tiles.length;
      const byNum = new Map(normals.map(t => [t.number, t]));
      const normalSum = normals.reduce((acc, t) => acc + t.number, 0);
      const maxStart = wrapAround ? 13 : (14 - len);

      let bestRun = null;
      for (let start = 1; start <= maxStart; start++) {
        const winVals = [];
        let matched = 0;
        let winSum = 0;
        for (let k = 0; k < len; k++) {
          const v = ((start - 1 + k) % 13) + 1;
          winVals.push(v);
          winSum += v;
          if (byNum.has(v)) matched++;
        }
        if (matched !== normals.length) continue;

        const pts = jokerFixed > 0 ? normalSum + jokers.length * jokerFixed : winSum;
        const isWrapping = start + len - 1 > 13;

        if (
          !bestRun ||
          pts > bestRun.points ||
          (pts === bestRun.points && bestRun.isWrapping && !isWrapping) ||
          (pts === bestRun.points && bestRun.isWrapping === isWrapping && start > bestRun.start)
        ) {
          const jPool = [...jokers];
          const ordered = winVals.map(v => (byNum.has(v) ? byNum.get(v) : jPool.shift()));
          bestRun = {
            valid: true,
            type: 'run',
            points: pts,
            ordered,
            isWrapping,
            start
          };
        }
      }

      if (bestRun) {
        runResult = {
          valid: true,
          type: 'run',
          points: bestRun.points,
          ordered: bestRun.ordered
        };
      }
    }
  }

  if (groupResult && runResult) {
    return runResult.points >= groupResult.points ? runResult : groupResult;
  }
  if (runResult) return runResult;
  if (groupResult) return groupResult;

  return { valid: false, reason: 'Keine gültige Straße oder Gruppe', points: 0, type: null, ordered: tiles };
}

function meldSignature(meld) {
  return meld.map(t => t.id).sort().join(',');
}

export function scoreRack(rack, rawOptions = {}, playerOpened = true) {
  const opts = normalizeOptions(rawOptions);
  if (rack.length === 0) return 0;
  if (opts.unopenedPenalty > 0 && !playerOpened) {
    return opts.unopenedPenalty;
  }
  return rack.reduce((sum, t) => sum + (t.joker ? opts.jokerPenalty : t.number), 0);
}

export function validateAndApplyMove(game, playerIndex, submittedTableIds, submittedRackIds) {
  if (game.status !== 'playing') {
    return { ok: false, error: 'Spiel ist bereits beendet.' };
  }
  if (game.turn !== playerIndex) {
    return { ok: false, error: 'Du bist gerade nicht am Zug.' };
  }
  if (!Array.isArray(submittedTableIds) || !Array.isArray(submittedRackIds)) {
    return { ok: false, error: 'Ungültige Zugdaten.' };
  }

  const opts = normalizeOptions(game.options);
  game.options = opts;
  const player = game.players[playerIndex];

  const tileById = new Map();
  const oldRackIds = new Set();
  for (const t of player.rack) {
    tileById.set(t.id, t);
    oldRackIds.add(t.id);
  }
  for (const meld of game.table) {
    for (const t of meld) {
      tileById.set(t.id, t);
    }
  }

  const cleanTableIds = submittedTableIds.filter(m => Array.isArray(m) && m.length > 0);
  const seenIds = new Set();

  const newTable = [];
  for (const meldIds of cleanTableIds) {
    const meld = [];
    for (const tid of meldIds) {
      if (!tileById.has(tid) || seenIds.has(tid)) {
        return { ok: false, error: 'Ungültige oder doppelte Spielstein-ID auf dem Tisch.' };
      }
      seenIds.add(tid);
      meld.push(tileById.get(tid));
    }
    newTable.push(meld);
  }

  const newRack = [];
  for (const tid of submittedRackIds) {
    if (!tileById.has(tid) || seenIds.has(tid)) {
      return { ok: false, error: 'Ungültige oder doppelte Spielstein-ID auf dem Bänkchen.' };
    }
    if (!oldRackIds.has(tid)) {
      return { ok: false, error: 'Tisch-Steine dürfen nicht aufs eigene Bänkchen zurückgenommen werden.' };
    }
    seenIds.add(tid);
    newRack.push(tileById.get(tid));
  }

  if (seenIds.size !== tileById.size) {
    return { ok: false, error: 'Es fehlen Spielsteine auf dem Tisch oder Bänkchen.' };
  }

  const playedCount = player.rack.length - newRack.length;
  if (playedCount < 1) {
    return { ok: false, error: 'Lege mindestens 1 Stein vom Bänkchen aus oder ziehe aus dem Vorrat.' };
  }

  const validatedMelds = [];
  for (let i = 0; i < newTable.length; i++) {
    const check = validateMeld(newTable[i], opts);
    if (!check.valid) {
      return { ok: false, error: `Reihe ${i + 1} ist ungültig (${check.reason}).` };
    }
    validatedMelds.push(check);
  }

  // Enforce initial meld rule if player has not opened yet
  let openedNow = player.opened || opts.initialPoints === 0;
  let initialPoints = 0;

  if (opts.initialPoints > 0 && !player.opened) {
    const remainingNew = validatedMelds.map((v, idx) => ({
      idx,
      sig: meldSignature(v.ordered),
      points: v.points,
      tiles: v.ordered,
      matched: false
    }));

    for (const oldMeld of game.table) {
      const oldSig = meldSignature(oldMeld);
      const match = remainingNew.find(item => !item.matched && item.sig === oldSig);
      if (!match) {
        return {
          ok: false,
          error: `Erstauslage (${opts.initialPoints}+): Bestehende Reihen auf dem Tisch dürfen noch nicht verändert werden.`
        };
      }
      match.matched = true;
    }

    const addedMelds = remainingNew.filter(item => !item.matched);
    for (const am of addedMelds) {
      for (const t of am.tiles) {
        if (!oldRackIds.has(t.id)) {
          return { ok: false, error: 'Erstauslage muss komplett vom eigenen Bänkchen kommen.' };
        }
      }
      initialPoints += am.points;
    }

    if (initialPoints < opts.initialPoints) {
      return {
        ok: false,
        error: `Erstauslage benötigt mindestens ${opts.initialPoints} Punkte (aktuell: ${initialPoints} Pkt.).`
      };
    }
    openedNow = true;
  }

  // Check "Auf einen Schlag" bonus BEFORE mutating hasPlayedBefore
  const wasFirstPlayEver = !player.hasPlayedBefore && (opts.initialPoints === 0 ? true : !player.opened);
  const oneTurnDouble = Boolean(opts.doubleOneTurnWin && wasFirstPlayEver && newRack.length === 0);

  // Compute exact diff against game.table BEFORE committing move
  const beforeTable = Array.isArray(game.table) ? game.table : [];
  const committedTable = validatedMelds.map(v => v.ordered);

  // Tiles that moved from player's rack onto the table in this turn
  const newRackIds = new Set(newRack.map(t => t.id));
  const newlyPlayedTileIds = [];
  for (const t of player.rack) {
    if (!newRackIds.has(t.id)) newlyPlayedTileIds.push(t.id);
  }
  const newlyPlayedSet = new Set(newlyPlayedTileIds);
  const beforeMeldIdSets = beforeTable.map(m => new Set(m.map(t => t.id)));
  const meldKinds = [];

  for (const meld of committedTable) {
    const meldIds = meld.map(t => t.id);
    const meldIdsSet = new Set(meldIds);
    const hasNewTile = meldIds.some(id => newlyPlayedSet.has(id));

    const overlappingOrigSets = beforeMeldIdSets.filter(origSet => {
      for (const id of meldIdsSet) if (origSet.has(id)) return true;
      return false;
    });
    const overlapCount = overlappingOrigSets.length;

    let kind = '';
    if (overlapCount === 0 && hasNewTile) {
      kind = 'new';
    } else if (overlapCount > 1) {
      kind = 'rebuilt';
    } else if (overlapCount === 1) {
      const origSet = overlappingOrigSets[0];
      const allOrigPresent = [...origSet].every(id => meldIdsSet.has(id));
      const sameExactSet = allOrigPresent && origSet.size === meldIdsSet.size;
      if (!sameExactSet) {
        if (allOrigPresent && hasNewTile) {
          kind = 'extended';
        } else if (!hasNewTile) {
          kind = 'split';
        } else {
          kind = 'rebuilt';
        }
      }
    }
    meldKinds.push({ tileIds: meldIds, kind });
  }

  // Commit move
  game.table = committedTable;
  player.rack = newRack;
  player.opened = openedNow;
  player.hasPlayedBefore = true;
  game.consecutivePasses = 0;
  game.version += 1;
  game.updatedAt = Date.now();

  if (newRack.length === 0) {
    const oppIndex = 1 - playerIndex;
    const opp = game.players[oppIndex];
    const oppPenalty = scoreRack(opp.rack, opts, opp.opened);
    const penalties = playerIndex === 0 ? [0, oppPenalty] : [oppPenalty, 0];
    const reason = oneTurnDouble
      ? '⚡ AUF EINEN SCHLAG — gesamtes Bänkchen in einem Zug geleert (×2 Punkte)!'
      : 'Alle Spielsteine ausgelegt — Rummikub!';

    const { delta, matchWinner } = recordRoundResult(game, {
      winnerIndex: playerIndex,
      winnerName: player.name,
      penalties,
      reason,
      oneTurnDouble,
      byEmptyPool: false
    });

    const scoredAmt = Math.abs(delta[0] || delta[1]);
    game.status = 'finished';
    game.winner = {
      index: playerIndex,
      name: player.name,
      reason,
      penalties,
      delta,
      oneTurnDouble,
      matchWinner
    };
    const matchTag = matchWinner ? ` — 🏆 MATCH GEWONNEN (${opts.targetScore})!` : '';
    const dblTag = oneTurnDouble ? ' ⚡×2' : '';
    game.lastAction = `🏆 ${player.name} gewinnt Runde ${game.round} (${scoredAmt} Pkt.${dblTag})${matchTag}`;
  } else {
    game.turn = 1 - playerIndex;
    game.lastMoveDiff = {
      forPlayerIndex: game.turn,
      byPlayerName: player.name,
      newTileIds: newlyPlayedTileIds,
      meldKinds
    };
    game.turnStartedAt = Date.now();
    game._turnStartRack = [...game.players[game.turn].rack];
    game._turnStartTable = game.table.map(m => [...m]);
    const openedTag = opts.initialPoints > 0 && initialPoints >= opts.initialPoints ? ` (Erstauslage ${initialPoints} Pkt.!)` : '';
    game.lastAction = `${player.name} hat ${playedCount} ${playedCount === 1 ? 'Stein' : 'Steine'} gelegt${openedTag}.`;
  }

  return { ok: true, game };
}

export function applyDrawOrPass(game, playerIndex, { isTimeout = false } = {}) {
  if (game.status !== 'playing') {
    return { ok: false, error: 'Spiel ist bereits beendet.' };
  }
  if (game.turn !== playerIndex) {
    return { ok: false, error: 'Du bist gerade nicht am Zug.' };
  }

  const opts = normalizeOptions(game.options);
  game.options = opts;
  const player = game.players[playerIndex];

  if (!isTimeout && game.pool.length > 0 && Array.isArray(game._turnStartRack) && Array.isArray(game._turnStartTable)) {
    player.rack = [...game._turnStartRack];
    game.table = game._turnStartTable.map(m => [...m]);
  }

  // Validate timeout server-side (allow 2s network buffer)
  const validTimeout = Boolean(
    isTimeout &&
    opts.timerSeconds > 0 &&
    Date.now() - (game.turnStartedAt || 0) >= (opts.timerSeconds - 2) * 1000
  );

  const drawCount = validTimeout ? (opts.timeoutPenaltyTiles || 1) : 1;

  game.version += 1;
  game.updatedAt = Date.now();

  if (game.pool.length > 0) {
    const actualCount = Math.min(drawCount, game.pool.length);
    const drawnTiles = [];
    for (let i = 0; i < actualCount; i++) {
      const t = game.pool.pop();
      player.rack.push(t);
      drawnTiles.push(t);
    }
    game.consecutivePasses = 0;
    game.lastMoveDiff = null;
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    game._turnStartRack = [...game.players[game.turn].rack];
    game._turnStartTable = game.table.map(m => [...m]);
    game.lastAction = validTimeout
      ? `⏱ Zeit abgelaufen! ${player.name} zieht ${actualCount} Strafstein${actualCount > 1 ? 'e' : ''}.`
      : `${player.name} hat 1 Spielstein gezogen.`;
    return { ok: true, game, drawnTile: drawnTiles[0], drawnTiles, wasTimeout: validTimeout };
  }

  // Pool is empty -> Pass
  game.consecutivePasses += 1;
  if (game.consecutivePasses >= 2) {
    const p0 = scoreRack(game.players[0].rack, opts, game.players[0].opened);
    const p1 = scoreRack(game.players[1].rack, opts, game.players[1].opened);
    let winnerIndex = -1;
    let winnerName = 'Unentschieden';
    if (p0 < p1) {
      winnerIndex = 0;
      winnerName = game.players[0].name;
    } else if (p1 < p0) {
      winnerIndex = 1;
      winnerName = game.players[1].name;
    }
    const reason = 'Vorrat leer & beide gepasst — weniger Restpunkte gewinnt!';
    const { delta, matchWinner } = recordRoundResult(game, {
      winnerIndex,
      winnerName,
      penalties: [p0, p1],
      reason,
      oneTurnDouble: false,
      byEmptyPool: true
    });
    game.status = 'finished';
    game.winner = {
      index: winnerIndex,
      name: winnerName,
      reason,
      penalties: [p0, p1],
      delta,
      oneTurnDouble: false,
      matchWinner
    };
    game.lastAction = winnerIndex === -1
      ? `Vorrat leer — Unentschieden (${p0} : ${p1} Restpunkte)!`
      : `🏆 Vorrat leer — ${winnerName} gewinnt nach Restpunkten (${p0} : ${p1})!`;
  } else {
    game.lastMoveDiff = null;
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    game._turnStartRack = [...game.players[game.turn].rack];
    game._turnStartTable = game.table.map(m => [...m]);
    game.lastAction = validTimeout
      ? `⏱ Zeit abgelaufen — ${player.name} passt (Vorrat leer).`
      : `${player.name} hat gepasst (Vorrat leer).`;
  }

  return { ok: true, game, drawnTile: null, drawnTiles: [], wasTimeout: validTimeout };
}

export function sanitizeForPlayer(game, playerIndex) {
  const oppIndex = 1 - playerIndex;
  const me = game.players[playerIndex];
  const opp = game.players[oppIndex];
  const opts = normalizeOptions(game.options);
  const sb = ensureScoreboard(game);

  return {
    gameId: game.id,
    version: game.version,
    round: game.round,
    status: game.status,
    turn: game.turn,
    myIndex: playerIndex,
    isMyTurn: game.status === 'playing' && game.turn === playerIndex,
    turnStartedAt: game.turnStartedAt,
    options: opts,
    me: {
      name: me.name,
      opened: me.opened || opts.initialPoints === 0,
      hasPlayedBefore: Boolean(me.hasPlayedBefore),
      rack: me.rack
    },
    opponent: {
      name: opp.name,
      opened: opp.opened || opts.initialPoints === 0,
      rackCount: opp.rack.length
    },
    poolCount: game.pool.length,
    invite: game.invite
      ? {
          code: playerIndex === 0 && !game.invite.claimed ? (game.invite.code || null) : null,
          claimed: Boolean(game.invite.claimed)
        }
      : { code: null, claimed: true },
    lastMoveDiff: (game.lastMoveDiff && game.lastMoveDiff.forPlayerIndex === playerIndex) ? game.lastMoveDiff : null,
    table: game.table,
    lastAction: game.lastAction,
    winner: game.winner,
    scoreboard: {
      myWins: sb.wins[playerIndex],
      oppWins: sb.wins[oppIndex],
      draws: sb.draws,
      myPoints: sb.totalPoints[playerIndex],
      oppPoints: sb.totalPoints[oppIndex],
      myMatchWins: sb.matchWins[playerIndex],
      oppMatchWins: sb.matchWins[oppIndex],
      matchWinner: sb.matchWinner,
      history: sb.history.map(h => ({
        round: h.round,
        winnerIndex: h.winnerIndex,
        winnerName: h.winnerName,
        myDelta: h.delta ? h.delta[playerIndex] : 0,
        oppDelta: h.delta ? h.delta[oppIndex] : 0,
        myPenalty: h.penalties ? h.penalties[playerIndex] : 0,
        oppPenalty: h.penalties ? h.penalties[oppIndex] : 0,
        oneTurnDouble: Boolean(h.oneTurnDouble),
        reason: h.reason || '',
        finishedAt: h.finishedAt || 0
      }))
    }
  };
}

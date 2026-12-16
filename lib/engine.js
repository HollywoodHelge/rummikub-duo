import crypto from 'node:crypto';

export const COLORS = ['red', 'blue', 'amber', 'black'];
const COLOR_ORDER = { red: 0, blue: 1, amber: 2, black: 3 };
export const DEFAULT_INITIAL_POINTS = 30;

export function createDeck() {
  const deck = [];
  for (let copy = 0; copy < 2; copy++) {
    for (const color of COLORS) {
      for (let num = 1; num <= 13; num++) {
        // Full color name avoids collision between 'blue' and 'black'!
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

export function getRequiredInitialPoints(options = {}) {
  if (typeof options.initialPoints === 'number') {
    return Math.max(0, options.initialPoints);
  }
  if (options.requireInitial40 === false || options.requireInitial30 === false) {
    return 0;
  }
  return DEFAULT_INITIAL_POINTS;
}

export function createNewGame({
  player0Name = 'Spieler 1',
  player1Name = 'Spieler 2',
  initialPoints = DEFAULT_INITIAL_POINTS,
  timerSeconds = 0,
  existingId = null,
  existingTokens = null,
  round = 1,
  startingTurn = 0
} = {}) {
  const deck = shuffle(createDeck());
  const rack0 = sortRackByNumber(deck.splice(0, 14));
  const rack1 = sortRackByNumber(deck.splice(0, 14));

  const id = existingId || randomGameId();
  const tokens = existingTokens || [randomToken(12), randomToken(12)];

  const cleanName0 = String(player0Name || 'Spieler 1').trim().slice(0, 24) || 'Spieler 1';
  const cleanName1 = String(player1Name || 'Spieler 2').trim().slice(0, 24) || 'Spieler 2';
  const cleanInitial = Math.max(0, Number(initialPoints) || 0);

  return {
    id,
    version: 1,
    round,
    status: 'playing',
    turn: startingTurn,
    turnStartedAt: Date.now(),
    consecutivePasses: 0,
    options: {
      initialPoints: cleanInitial,
      timerSeconds: Number(timerSeconds) > 0 ? Number(timerSeconds) : 0
    },
    players: [
      { name: cleanName0, token: tokens[0], opened: cleanInitial === 0, rack: rack0 },
      { name: cleanName1, token: tokens[1], opened: cleanInitial === 0, rack: rack1 }
    ],
    pool: deck,
    table: [],
    lastAction: `Runde ${round} gestartet — ${startingTurn === 0 ? cleanName0 : cleanName1} beginnt.`,
    winner: null,
    updatedAt: Date.now()
  };
}

export function getPlayerIndex(game, token) {
  if (!game || !token) return -1;
  if (game.players[0].token === token) return 0;
  if (game.players[1].token === token) return 1;
  return -1;
}

// Identical canonical rule validator used on both Server and Client
export function validateMeld(tiles) {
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
      groupResult = {
        valid: true,
        type: 'group',
        points: targetNum * tiles.length,
        ordered: orderedGroup
      };
    }
  }

  // 2. Check Run (3..13 same color, strictly consecutive 1..13, no 13->1 wraparound)
  let runResult = null;
  const targetColor = normals[0].color;
  const sameColor = normals.every(t => t.color === targetColor);
  if (sameColor) {
    const uniqueNums = new Set(normals.map(t => t.number)).size === normals.length;
    if (uniqueNums) {
      const sortedNormals = [...normals].sort((a, b) => a.number - b.number);
      const minN = sortedNormals[0].number;
      const maxN = sortedNormals[sortedNormals.length - 1].number;
      const span = maxN - minN + 1;
      if (span <= tiles.length) {
        const extra = tiles.length - span;
        // Place extra jokers on the high end (up to 13) to maximize points
        const addHigh = Math.min(extra, 13 - maxN);
        const addLow = extra - addHigh;
        const start = minN - addLow;
        const end = maxN + addHigh;

        if (start >= 1 && end <= 13) {
          const byNum = new Map(sortedNormals.map(t => [t.number, t]));
          const jPool = [...jokers];
          const ordered = [];
          for (let v = start; v <= end; v++) {
            ordered.push(byNum.has(v) ? byNum.get(v) : jPool.shift());
          }
          runResult = {
            valid: true,
            type: 'run',
            points: ((start + end) * tiles.length) / 2,
            ordered
          };
        }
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

export function scoreRack(rack) {
  return rack.reduce((sum, t) => sum + (t.joker ? 30 : t.number), 0);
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

  const player = game.players[playerIndex];
  const requiredInitial = getRequiredInitialPoints(game.options);

  // Build authoritative lookup of all tiles belonging to oldTable + player.rack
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
    const check = validateMeld(newTable[i]);
    if (!check.valid) {
      return { ok: false, error: `Reihe ${i + 1} ist ungültig (${check.reason}).` };
    }
    validatedMelds.push(check);
  }

  // Enforce official initial meld rule (default 30 points) if player has not opened yet
  let openedNow = player.opened || requiredInitial === 0;
  let initialPoints = 0;

  if (requiredInitial > 0 && !player.opened) {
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
          error: `Erstauslage (${requiredInitial}+): Bestehende Reihen auf dem Tisch dürfen noch nicht verändert werden.`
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

    if (initialPoints < requiredInitial) {
      return {
        ok: false,
        error: `Erstauslage benötigt mindestens ${requiredInitial} Punkte (aktuell: ${initialPoints} Pkt.).`
      };
    }
    openedNow = true;
  }

  // Commit move
  game.table = validatedMelds.map(v => v.ordered);
  player.rack = newRack;
  player.opened = openedNow;
  game.consecutivePasses = 0;
  game.version += 1;
  game.updatedAt = Date.now();

  if (newRack.length === 0) {
    const oppIndex = 1 - playerIndex;
    const oppPenalty = scoreRack(game.players[oppIndex].rack);
    game.status = 'finished';
    game.winner = {
      index: playerIndex,
      name: player.name,
      reason: 'Alle Spielsteine ausgelegt — Rummikub!',
      penalties: playerIndex === 0 ? [0, oppPenalty] : [oppPenalty, 0]
    };
    game.lastAction = `🏆 ${player.name} hat das Bänkchen geleert und gewonnen (+${oppPenalty} Pkt.)!`;
  } else {
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    const openedTag = requiredInitial > 0 && initialPoints >= requiredInitial ? ` (Erstauslage ${initialPoints} Pkt.!)` : '';
    game.lastAction = `${player.name} hat ${playedCount} ${playedCount === 1 ? 'Stein' : 'Steine'} gelegt${openedTag}.`;
  }

  return { ok: true, game };
}

export function applyDrawOrPass(game, playerIndex) {
  if (game.status !== 'playing') {
    return { ok: false, error: 'Spiel ist bereits beendet.' };
  }
  if (game.turn !== playerIndex) {
    return { ok: false, error: 'Du bist gerade nicht am Zug.' };
  }

  const player = game.players[playerIndex];
  game.version += 1;
  game.updatedAt = Date.now();

  if (game.pool.length > 0) {
    const drawn = game.pool.pop();
    player.rack.push(drawn);
    game.consecutivePasses = 0;
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    game.lastAction = `${player.name} hat 1 Spielstein gezogen.`;
    return { ok: true, game, drawnTile: drawn };
  }

  game.consecutivePasses += 1;
  if (game.consecutivePasses >= 2) {
    const p0 = scoreRack(game.players[0].rack);
    const p1 = scoreRack(game.players[1].rack);
    let winnerIndex = -1;
    let winnerName = 'Unentschieden';
    if (p0 < p1) {
      winnerIndex = 0;
      winnerName = game.players[0].name;
    } else if (p1 < p0) {
      winnerIndex = 1;
      winnerName = game.players[1].name;
    }
    game.status = 'finished';
    game.winner = {
      index: winnerIndex,
      name: winnerName,
      reason: 'Vorrat leer & beide gepasst — weniger Restpunkte gewinnt!',
      penalties: [p0, p1]
    };
    game.lastAction = winnerIndex === -1
      ? `Vorrat leer — Unentschieden (${p0} : ${p1} Restpunkte)!`
      : `🏆 Vorrat leer — ${winnerName} gewinnt nach Restpunkten (${p0} : ${p1})!`;
  } else {
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    game.lastAction = `${player.name} hat gepasst (Vorrat leer).`;
  }

  return { ok: true, game, drawnTile: null };
}

export function sanitizeForPlayer(game, playerIndex) {
  const oppIndex = 1 - playerIndex;
  const me = game.players[playerIndex];
  const opp = game.players[oppIndex];
  const requiredInitial = getRequiredInitialPoints(game.options);

  return {
    gameId: game.id,
    version: game.version,
    round: game.round,
    status: game.status,
    turn: game.turn,
    myIndex: playerIndex,
    isMyTurn: game.status === 'playing' && game.turn === playerIndex,
    turnStartedAt: game.turnStartedAt,
    options: {
      initialPoints: requiredInitial,
      timerSeconds: Number(game.options?.timerSeconds) || 0
    },
    me: {
      name: me.name,
      opened: me.opened || requiredInitial === 0,
      rack: me.rack
    },
    opponent: {
      name: opp.name,
      opened: opp.opened || requiredInitial === 0,
      rackCount: opp.rack.length
    },
    poolCount: game.pool.length,
    table: game.table,
    lastAction: game.lastAction,
    winner: game.winner
  };
}

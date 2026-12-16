import crypto from 'node:crypto';

export const COLORS = ['red', 'blue', 'amber', 'black'];
const COLOR_ORDER = { red: 0, blue: 1, amber: 2, black: 3 };

export function createDeck() {
  const deck = [];
  for (let copy = 0; copy < 2; copy++) {
    for (const color of COLORS) {
      for (let num = 1; num <= 13; num++) {
        deck.push({
          id: `${color[0]}-${num}-${copy}`,
          color,
          number: num,
          joker: false
        });
      }
    }
  }
  deck.push({ id: 'j-0', color: 'red', number: 0, joker: true });
  deck.push({ id: 'j-1', color: 'black', number: 0, joker: true });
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

export function createNewGame({
  player0Name = 'Spieler 1',
  player1Name = 'Spieler 2',
  requireInitial30 = true,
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

  return {
    id,
    version: 1,
    round,
    status: 'playing',
    turn: startingTurn,
    turnStartedAt: Date.now(),
    consecutivePasses: 0,
    options: {
      requireInitial30: Boolean(requireInitial30),
      timerSeconds: Number(timerSeconds) > 0 ? Number(timerSeconds) : 0
    },
    players: [
      { name: cleanName0, token: tokens[0], opened: false, rack: rack0 },
      { name: cleanName1, token: tokens[1], opened: false, rack: rack1 }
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

export function validateMeld(tiles) {
  if (!Array.isArray(tiles) || tiles.length < 3 || tiles.length > 13) {
    return { valid: false, reason: 'Mindestens 3 Steine nötig', points: 0, type: null, ordered: tiles || [] };
  }

  const jokers = tiles.filter(t => t.joker);
  const normals = tiles.filter(t => !t.joker);
  if (normals.length === 0) {
    return { valid: false, reason: 'Mindestens 1 Zahlenstein nötig', points: 0, type: null, ordered: tiles };
  }

  // 1. Check Group (3 or 4 same number, distinct colors)
  let groupResult = null;
  if (tiles.length === 3 || tiles.length === 4) {
    const targetNum = normals[0].number;
    const sameNum = normals.every(t => t.number === targetNum);
    const uniqueColors = new Set(normals.map(t => t.color)).size === normals.length;
    if (sameNum && uniqueColors) {
      const orderedGroup = [
        ...normals.sort((a, b) => COLOR_ORDER[a.color] - COLOR_ORDER[b.color]),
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

  // 2. Check Run (3..13 same color, strictly consecutive numbers 1..13)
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
        // Max points placement (push extra jokers to high end as far as <= 13)
        const addHigh = Math.min(extra, 13 - maxN);
        const addLow = extra - addHigh;
        const start = minN - addLow;
        const end = maxN + addHigh;

        if (start >= 1 && end <= 13) {
          // Check if current user order is already a valid consecutive sequence
          let orderPreserved = true;
          let expectedBase = null;
          for (let i = 0; i < tiles.length; i++) {
            if (!tiles[i].joker) {
              const b = tiles[i].number - i;
              if (expectedBase === null) expectedBase = b;
              else if (b !== expectedBase) {
                orderPreserved = false;
                break;
              }
            }
          }
          if (orderPreserved && expectedBase !== null && expectedBase >= 1 && expectedBase + tiles.length - 1 <= 13) {
            const orderedPoints = ((expectedBase + (expectedBase + tiles.length - 1)) * tiles.length) / 2;
            const maxPoints = ((start + end) * tiles.length) / 2;
            runResult = {
              valid: true,
              type: 'run',
              points: Math.max(orderedPoints, maxPoints),
              ordered: tiles
            };
          } else {
            // Auto-assemble canonical ordered run
            const byNum = new Map(sortedNormals.map(t => [t.number, t]));
            const jPool = [...jokers];
            const ordered = [];
            for (let v = start; v <= end; v++) {
              if (byNum.has(v)) ordered.push(byNum.get(v));
              else ordered.push(jPool.shift());
            }
            const maxPoints = ((start + end) * tiles.length) / 2;
            runResult = {
              valid: true,
              type: 'run',
              points: maxPoints,
              ordered
            };
          }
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

  // Reconstruct newTable (ignoring empty arrays) and newRack strictly from authoritative tile objects
  const cleanTableIds = submittedTableIds.filter(m => Array.isArray(m) && m.length > 0);
  const seenIds = new Set();

  const newTable = [];
  for (const meldIds of cleanTableIds) {
    const meld = [];
    for (const tid of meldIds) {
      if (!tileById.has(tid) || seenIds.has(tid)) {
        return { ok: false, error: 'Ungültige oder doppelte Stein-ID auf dem Tisch.' };
      }
      seenIds.add(tid);
      meld.push(tileById.get(tid));
    }
    newTable.push(meld);
  }

  const newRack = [];
  for (const tid of submittedRackIds) {
    if (!tileById.has(tid) || seenIds.has(tid)) {
      return { ok: false, error: 'Ungültige oder doppelte Stein-ID im Regal.' };
    }
    if (!oldRackIds.has(tid)) {
      return { ok: false, error: 'Tisch-Steine dürfen nicht ins eigene Regal zurückgenommen werden.' };
    }
    seenIds.add(tid);
    newRack.push(tileById.get(tid));
  }

  // Strict conservation check: zero tiles lost or invented
  if (seenIds.size !== tileById.size) {
    return { ok: false, error: 'Es fehlen Steine auf dem Tisch oder im Regal.' };
  }

  const playedCount = player.rack.length - newRack.length;
  if (playedCount < 1) {
    return { ok: false, error: 'Lege mindestens 1 Stein aus deinem Regal aus oder ziehe einen Stein.' };
  }

  // Validate every meld on the table
  const validatedMelds = [];
  for (let i = 0; i < newTable.length; i++) {
    const check = validateMeld(newTable[i]);
    if (!check.valid) {
      return { ok: false, error: `Reihe ${i + 1} ist ungültig (${check.reason}).` };
    }
    validatedMelds.push(check);
  }

  // Enforce 30-point initial meld rule if player has not opened yet
  let openedNow = player.opened;
  let initialPoints = 0;

  if (game.options.requireInitial30 && !player.opened) {
    // Match every old table meld 1-to-1 (must remain completely untouched!)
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
          error: 'Erstauslage (30+): Bestehende Reihen auf dem Tisch dürfen noch nicht verändert werden.'
        };
      }
      match.matched = true;
    }

    const addedMelds = remainingNew.filter(item => !item.matched);
    for (const am of addedMelds) {
      for (const t of am.tiles) {
        if (!oldRackIds.has(t.id)) {
          return { ok: false, error: 'Erstauslage muss komplett aus dem eigenen Regal kommen.' };
        }
      }
      initialPoints += am.points;
    }

    if (initialPoints < 30) {
      return {
        ok: false,
        error: `Erstauslage benötigt mindestens 30 Punkte (aktuell: ${initialPoints} Pkt.).`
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
      reason: 'Alle Steine ausgelegt!',
      penalties: playerIndex === 0 ? [0, oppPenalty] : [oppPenalty, 0]
    };
    game.lastAction = `🏆 ${player.name} hat das Regal geleert und gewonnen (+${oppPenalty} Pkt.)!`;
  } else {
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    const openedTag = initialPoints >= 30 ? ` (Erstauslage ${initialPoints} Pkt.!)` : '';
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
    game.lastAction = `${player.name} hat 1 Stein gezogen.`;
    return { ok: true, game, drawnTile: drawn };
  }

  // Pool is empty -> Pass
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
      reason: 'Beutel leer & beide gepasst — weniger Restpunkte gewinnt!',
      penalties: [p0, p1]
    };
    game.lastAction = winnerIndex === -1
      ? `Beutel leer — Unentschieden (${p0} : ${p1} Restpunkte)!`
      : `🏆 Beutel leer — ${winnerName} gewinnt nach Restpunkten (${p0} : ${p1})!`;
  } else {
    game.turn = 1 - playerIndex;
    game.turnStartedAt = Date.now();
    game.lastAction = `${player.name} hat gepasst (Beutel leer).`;
  }

  return { ok: true, game, drawnTile: null };
}

export function sanitizeForPlayer(game, playerIndex) {
  const oppIndex = 1 - playerIndex;
  const me = game.players[playerIndex];
  const opp = game.players[oppIndex];

  return {
    gameId: game.id,
    version: game.version,
    round: game.round,
    status: game.status,
    turn: game.turn,
    myIndex: playerIndex,
    isMyTurn: game.status === 'playing' && game.turn === playerIndex,
    turnStartedAt: game.turnStartedAt,
    options: game.options,
    me: {
      name: me.name,
      opened: me.opened,
      rack: me.rack
    },
    opponent: {
      name: opp.name,
      opened: opp.opened,
      rackCount: opp.rack.length
    },
    poolCount: game.pool.length,
    table: game.table,
    lastAction: game.lastAction,
    winner: game.winner
  };
}

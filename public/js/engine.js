import { PIECE_CONFIG, ARTIFACTS, UPGRADE_COSTS, SPELL_COSTS, ECONOMY, XP_THRESHOLDS } from './config.js';

export function createPiece(type, color, r, c, id) {
  const cfg = PIECE_CONFIG[type];
  return {
    id, type, color, r, c,
    hp: cfg.hp, maxHp: cfg.hp, atk: cfg.atk, def: cfg.def, crit: cfg.crit,
    xp: 0, level: 1,
    upgrades: { atk: 0, def: 0, crit: 0 },
    spec: null, artifact: null, movedLastTurn: false, tempAtk: 0
  };
}

export function createInitialState() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const backRow = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
  let id = 1;

  for (let c = 0; c < 8; c++) {
    board[0][c] = createPiece(backRow[c], 'black', 0, c, id++);
    board[1][c] = createPiece('pawn', 'black', 1, c, id++);
    board[6][c] = createPiece('pawn', 'white', 6, c, id++);
    board[7][c] = createPiece(backRow[c], 'white', 7, c, id++);
  }

  return {
    board, turn: 'white', turnNumber: 1,
    gold: { white: ECONOMY.startGold, black: ECONOMY.startGold },
    mana: { white: ECONOMY.startMana, black: ECONOMY.startMana },
    spellUsedThisTurn: false,
    movedThisTurn: { white: new Set(), black: new Set() },
    mines: [],
    selected: null, validMoves: [],
    gameOver: false, winner: null, draw: false
  };
}

export const colorName = (c) => (c === 'white' ? 'Белый' : 'Черный');
export const isGoldVein = (r, c) => (r === 4 && c === 3) || (r === 3 && c === 4);
export const isHealAltar = (r, c) => (r === 3 && c === 3) || (r === 4 && c === 4);
export const getFireDamage = (t) => (t >= 25 ? 15 : 0);
export const isFireCell = (r, c, t) =>
  (t >= 35 && (r <= 1 || r >= 6 || c <= 1 || c >= 6)) ||
  (t >= 25 && (r === 0 || r === 7 || c === 0 || c === 7));

export function getEffectiveAtk(state, piece) {
  let atk = piece.atk + (piece.tempAtk || 0);
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = piece.r + dr, nc = piece.c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const ally = state.board[nr][nc];
        if (ally && ally.color === piece.color && ally.type === 'queen' && ally.spec === 'commander') atk += 3;
      }
    }
  }
  return atk;
}

export function hasAdjacentAlly(state, piece) {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = piece.r + dr, nc = piece.c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = state.board[nr][nc];
        if (p && p.color === piece.color) return true;
      }
    }
  }
  return false;
}

export function getValidMoves(state, piece) {
  const moves = [];
  const { r, c, color, type } = piece;
  const b = state.board;
  const inBounds = (nr, nc) => nr >= 0 && nr < 8 && nc >= 0 && nc < 8;

  const addSlide = (dirs, allowRanged = false) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc)) {
        const t = b[nr][nc];
        if (!t) moves.push({ r: nr, c: nc, isAttack: false, ranged: false });
        else {
          if (t.color !== color) moves.push({ r: nr, c: nc, isAttack: true, ranged: allowRanged });
          break;
        }
        nr += dr; nc += dc;
      }
    }
  };

  if (type === 'pawn') {
    const dir = color === 'white' ? -1 : 1;
    const startRow = color === 'white' ? 6 : 1;
    if (inBounds(r + dir, c) && !b[r + dir][c]) {
      moves.push({ r: r + dir, c, isAttack: false });
      if (r === startRow && !b[r + dir * 2][c]) moves.push({ r: r + dir * 2, c, isAttack: false });
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir, nc = c + dc;
      if (inBounds(nr, nc) && b[nr][nc] && b[nr][nc].color !== color) moves.push({ r: nr, c: nc, isAttack: true });
    }
  } else if (type === 'rook') addSlide([[1,0],[-1,0],[0,1],[0,-1]]);
  else if (type === 'bishop') addSlide([[1,1],[1,-1],[-1,1],[-1,-1]], piece.spec === 'battlemage');
  else if (type === 'queen') addSlide([[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]);
  else if (type === 'knight') {
    for (const [dr, dc] of [[2,1],[2,-1],[-2,1],[-2,-1],[1,2],[1,-2],[-1,2],[-1,-2]]) {
      const nr = r + dr, nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const t = b[nr][nc];
      if (!t || t.color !== color) moves.push({ r: nr, c: nc, isAttack: Boolean(t) });
    }
  } else if (type === 'king') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const t = b[nr][nc];
        if (!t || t.color !== color) moves.push({ r: nr, c: nc, isAttack: Boolean(t) });
      }
    }
  }
  return moves;
}

export function grantXp(state, piece, amount, events) {
  if (piece.level >= 3) return;
  piece.xp += amount;
  while (piece.level < 3 && piece.xp >= XP_THRESHOLDS[piece.level]) {
    piece.xp -= XP_THRESHOLDS[piece.level];
    piece.level++;
    piece.maxHp += 10;
    piece.hp = Math.min(piece.maxHp, piece.hp + 10);
    piece.atk += 2;
    piece.def += 1;
    events.push({ type: 'log', text: `${colorName(piece.color)} ${PIECE_CONFIG[piece.type].name} → ${piece.level} ур.!`, cls: 'upgrade' });
  }
}

export function applyUpgrade(state, r, c, type, events) {
  const p = state.board[r]?.[c];
  if (!p || state.gameOver) return false;
  const gold = state.gold[p.color];
  p.upgrades = p.upgrades || { atk: 0, def: 0, crit: 0 };

  if (type === 'atk' && gold >= UPGRADE_COSTS.atk.cost) {
    state.gold[p.color] -= UPGRADE_COSTS.atk.cost;
    p.atk += UPGRADE_COSTS.atk.bonus;
    p.upgrades.atk++;
    events.push({ type: 'float', r, c, text: `+${UPGRADE_COSTS.atk.bonus} ATK`, color: '#ff7c7c' });
  } else if (type === 'def' && gold >= UPGRADE_COSTS.def.cost) {
    state.gold[p.color] -= UPGRADE_COSTS.def.cost;
    p.def += UPGRADE_COSTS.def.bonus;
    p.upgrades.def++;
    events.push({ type: 'float', r, c, text: `+${UPGRADE_COSTS.def.bonus} DEF`, color: '#7cb4ff' });
  } else if (type === 'crit' && gold >= UPGRADE_COSTS.crit.cost && p.crit < 100) {
    state.gold[p.color] -= UPGRADE_COSTS.crit.cost;
    p.crit = Math.min(100, p.crit + UPGRADE_COSTS.crit.bonus);
    p.upgrades.crit++;
    events.push({ type: 'float', r, c, text: `+${UPGRADE_COSTS.crit.bonus}% CRIT`, color: '#f0be43' });
  } else if (type === 'heal' && gold >= UPGRADE_COSTS.heal.cost && p.hp < p.maxHp) {
    state.gold[p.color] -= UPGRADE_COSTS.heal.cost;
    const heal = Math.min(UPGRADE_COSTS.heal.amount, p.maxHp - p.hp);
    p.hp += heal;
    events.push({ type: 'float', r, c, text: `+${heal} HP`, color: '#34c776' });
  } else if (ARTIFACTS[type] && !p.artifact && gold >= ARTIFACTS[type].cost) {
    state.gold[p.color] -= ARTIFACTS[type].cost;
    p.artifact = type;
    events.push({ type: 'float', r, c, text: ARTIFACTS[type].icon, color: '#f0be43' });
  } else {
    return false;
  }
  return true;
}

export { SPELL_COSTS, UPGRADE_COSTS, ARTIFACTS, PIECE_CONFIG, ECONOMY };
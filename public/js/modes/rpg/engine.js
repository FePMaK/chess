import { XP_THRESHOLDS } from './config.js';

export const ECONOMY = {
  turnIncome: 12,
  hitReward: 4,
  veinBonus: 10,
  manaIncome: 15,
  maxMana: 100
};

export const UPGRADE_COSTS = {
  atk: { cost: 16, bonus: 3 },
  def: { cost: 16, bonus: 2 },
  crit: { cost: 14, bonus: 10 },
  heal: { cost: 12, amount: 24 },
  mine: { cost: 20, damage: 25 }
};

export const ARTIFACTS = {
  vampiric_amulet: {
    id: 'vampiric_amulet',
    name: 'Амулет вампира',
    icon: '🩸',
    cost: 42,
    desc: 'Лечит 30% от нанесённого урона'
  },
  thorns_armor: {
    id: 'thorns_armor',
    name: 'Шипастая броня',
    icon: '🦔',
    cost: 38,
    desc: 'Отражает 35% урона атакующему'
  }
};

export const PIECE_CONFIG = {
  pawn: {
    name: 'Пешка',
    hp: 36,
    atk: 12,
    def: 2,
    crit: 8,
    reward: 12,
    specs: {
      vanguard: { id: 'vanguard', name: 'Авангард', icon: '🛡️' },
      raider: { id: 'raider', name: 'Налётчик', icon: '⚡' }
    }
  },
  rook: {
    name: 'Ладья',
    hp: 74,
    atk: 24,
    def: 7,
    crit: 10,
    reward: 26,
    specs: {
      ram: { id: 'ram', name: 'Таран', icon: '💥' },
      fortress: { id: 'fortress', name: 'Бастион', icon: '🏰' }
    },
    hasMoved: false
  },
  knight: {
    name: 'Конь',
    hp: 62,
    atk: 22,
    def: 5,
    crit: 18,
    reward: 22,
    specs: {
      paladin: { id: 'paladin', name: 'Паладин', icon: '✨' },
      assassin: { id: 'assassin', name: 'Ассасин', icon: '🗡️' }
    }
  },
  bishop: {
    name: 'Слон',
    hp: 56,
    atk: 21,
    def: 4,
    crit: 16,
    reward: 22,
    specs: {
      priest: { id: 'priest', name: 'Жрец', icon: '✚' },
      inquisitor: { id: 'inquisitor', name: 'Инквизитор', icon: '🔥' }
    }
  },
  queen: {
    name: 'Ферзь',
    hp: 86,
    atk: 32,
    def: 6,
    crit: 22,
    reward: 40,
    specs: {
      archmage: { id: 'archmage', name: 'Архимаг', icon: '🔮' },
      warlord: { id: 'warlord', name: 'Полководец', icon: '👑' }
    }
  },
  king: {
    name: 'Король',
    hp: 120,
    atk: 20,
    def: 8,
    crit: 10,
    reward: 999,
    specs: null,
    hasMoved: false
  }
};

export function colorName(color) {
  return color === 'white' ? 'Белые' : 'Черные';
}

export function isGoldVein(r, c) {
  return (r === 4 && c === 3) || (r === 3 && c === 4);
}

export function isHealAltar(r, c) {
  // d5 (r=3, c=3) и e4 (r=4, c=4)
  return (r === 3 && c === 3) || (r === 4 && c === 4);
}

export function getFireDamage(turnNumber) {
  if (turnNumber >= 25) return 15;
  return 0;
}

export function isFireCell(r, c, turnNumber) {
  if (turnNumber >= 35) {
    return r <= 1 || r >= 6 || c <= 1 || c >= 6;
  }
  if (turnNumber >= 25) {
    return r === 0 || r === 7 || c === 0 || c === 7;
  }
  return false;
}

export function createInitialState() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const backRank = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
  let idCounter = 1;

  const makePiece = (color, type, r, c) => {
    const cfg = PIECE_CONFIG[type];
    return {
      id: `${color}_${type}_${idCounter++}`,
      color,
      type,
      r,
      c,
      hp: cfg.hp,
      maxHp: cfg.hp,
      atk: cfg.atk,
      def: cfg.def,
      crit: cfg.crit,
      xp: 0,
      level: 1,
      spec: null,
      artifact: null,
      upgrades: { atk: 0, def: 0, crit: 0 },
      tempAtk: 0,
      movedLastTurn: false,
      hasMoved: false
    };
  };

  for (let c = 0; c < 8; c++) {
    board[0][c] = makePiece('black', backRank[c], 0, c);
    board[1][c] = makePiece('black', 'pawn', 1, c);
    board[6][c] = makePiece('white', 'pawn', 6, c);
    board[7][c] = makePiece('white', backRank[c], 7, c);
  }

  return {
    board,
    turn: 'white',
    turnNumber: 1,
    gold: { white: 30, black: 30 },
    mana: { white: 30, black: 30 },
    mines: [],
    selected: null,
    validMoves: [],
    movedThisTurn: { white: new Set(), black: new Set() },
    spellUsedThisTurn: false,
    gameOver: false,
    winner: null,
    draw: false
  };
}

export function estimateCombatPreview(state, attacker, defender, isRanged = false) {
  if (!state || !attacker || !defender) return null;

  let effDef = Number(defender.def) || 0;
  if (attacker.type === 'queen' && attacker.spec === 'archmage') {
    effDef = Math.floor(effDef * 0.5);
  }

  let atkPower = typeof getEffectiveAtk === 'function'
    ? getEffectiveAtk(state, attacker)
    : (Number(attacker.atk) || 0) + (Number(attacker.tempAtk) || 0);

  const hasAlly = typeof hasAdjacentAlly === 'function'
    ? hasAdjacentAlly(state, defender)
    : false;

  if (
    attacker.type === 'knight' &&
    attacker.spec === 'assassin' &&
    !hasAlly
  ) {
    atkPower = Math.round(atkPower * 1.5);
  }

  const baseDmg = Math.max(1, atkPower - effDef);
  const critDmg = Math.round(baseDmg * 1.5);
  const isLethalBase = (Number(defender.hp) || 0) - baseDmg <= 0;
  const isLethalCrit = (Number(defender.hp) || 0) - critDmg <= 0;

  let counterDmg = Math.max(
    1,
    Math.floor((Number(defender.atk) || 0) * 0.5) - (Number(attacker.def) || 0)
  );
  if (attacker.type === 'rook' && attacker.spec === 'fortress' && !attacker.movedLastTurn) {
    counterDmg = Math.max(1, Math.round(counterDmg * 0.6));
  }
  if (defender.artifact === 'thorns_armor') {
    counterDmg += Math.max(1, Math.floor(baseDmg * 0.35));
  }

  const isAttackerLethal = !isRanged && (Number(attacker.hp) || 0) - counterDmg <= 0;

  return {
    baseDmg,
    critDmg,
    isLethalBase,
    isLethalCrit,
    counterDmg: isRanged ? 0 : counterDmg,
    isAttackerLethal
  };
}

export function getEffectiveAtk(state, piece) {
  let atk = piece.atk + (piece.tempAtk || 0);
  if (piece.type === 'queen' && piece.spec === 'warlord') {
    let allies = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board[r][c];
        if (p && p.color === piece.color && p.id !== piece.id) allies++;
      }
    }
    atk += Math.min(18, allies * 2);
  }
  return atk;
}

export function hasAdjacentAlly(state, piece) {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = piece.r + dr;
      const nc = piece.c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const ally = state.board[nr][nc];
        if (ally && ally.color === piece.color && ally.id !== piece.id) return true;
      }
    }
  }
  return false;
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function isSquareAttacked(state, r, c, byColor) {
  const board = state.board;
  if (!board) return false;

  const pawnDir = byColor === 'white' ? -1 : 1;
  for (const dc of [-1, 1]) {
    const pr = r - pawnDir;
    const pc = c - dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'pawn') return true;
    }
  }

  const jumps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1]
  ];
  for (const [dr, dc] of jumps) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'knight') return true;
    }
  }

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (p && p.color === byColor && p.type === 'king') return true;
      }
    }
  }

  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'rook' || p.type === 'queen')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'bishop' || p.type === 'queen')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

function addCastlingMoves(state, piece, moves) {
  if (piece.type !== 'king' || piece.hasMoved) return;
  const homeRow = piece.color === 'white' ? 7 : 0;
  if (piece.r !== homeRow || piece.c !== 4) return;

  const enemy = piece.color === 'white' ? 'black' : 'white';
  if (isSquareAttacked(state, homeRow, 4, enemy)) return;

  const board = state.board;
  const mines = state.mines || [];
  const isClear = (col) =>
    !board[homeRow][col] && !mines.some((m) => m.r === homeRow && m.c === col);
  const isSafe = (col) => !isSquareAttacked(state, homeRow, col, enemy);

  const kingRook = board[homeRow][7];
  if (
    kingRook &&
    kingRook.type === 'rook' &&
    kingRook.color === piece.color &&
    !kingRook.hasMoved &&
    isClear(5) &&
    isClear(6) &&
    isSafe(5) &&
    isSafe(6)
  ) {
    moves.push({
      r: homeRow,
      c: 6,
      isAttack: false,
      castling: 'kingside',
      rookFrom: { r: homeRow, c: 7 },
      rookTo: { r: homeRow, c: 5 }
    });
  }

  const queenRook = board[homeRow][0];
  if (
    queenRook &&
    queenRook.type === 'rook' &&
    queenRook.color === piece.color &&
    !queenRook.hasMoved &&
    isClear(1) &&
    isClear(2) &&
    isClear(3) &&
    isSafe(2) &&
    isSafe(3)
  ) {
    moves.push({
      r: homeRow,
      c: 2,
      isAttack: false,
      castling: 'queenside',
      rookFrom: { r: homeRow, c: 0 },
      rookTo: { r: homeRow, c: 3 }
    });
  }
}

export function getValidMoves(state, piece) {
  const moves = [];
  const { r, c, color, type } = piece;
  const board = state.board;

  const pushSlide = (dirs, ranged = false) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          moves.push({ r: nr, c: nc, isAttack: false, ranged: false });
        } else {
          if (target.color !== color) {
            moves.push({ r: nr, c: nc, isAttack: true, ranged });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  };

  if (type === 'pawn') {
    const dir = color === 'white' ? -1 : 1;
    const startRow = color === 'white' ? 6 : 1;
    const maxStep = piece.spec === 'raider' ? 2 : 1;

    for (let step = 1; step <= maxStep; step++) {
      const nr = r + dir * step;
      if (!inBounds(nr, c) || board[nr][c]) break;
      moves.push({ r: nr, c, isAttack: false });
      if (step === 1 && r === startRow && !board[r + dir * 2]?.[c]) {
        moves.push({ r: r + dir * 2, c, isAttack: false });
      }
    }

    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] && board[nr][nc].color !== color) {
        moves.push({ r: nr, c: nc, isAttack: true });
      }
    }
  } else if (type === 'rook') {
    pushSlide([
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]);
  } else if (type === 'bishop') {
    const isRanged = piece.spec === 'inquisitor';
    pushSlide(
      [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1]
      ],
      isRanged
    );
  } else if (type === 'queen') {
    const isRanged = piece.spec === 'archmage';
    pushSlide(
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1]
      ],
      isRanged
    );
  } else if (type === 'knight') {
    const jumps = [
      [-2, -1],
      [-2, 1],
      [-1, -2],
      [-1, 2],
      [1, -2],
      [1, 2],
      [2, -1],
      [2, 1]
    ];
    for (const [dr, dc] of jumps) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = board[nr][nc];
      if (!target) moves.push({ r: nr, c: nc, isAttack: false });
      else if (target.color !== color) moves.push({ r: nr, c: nc, isAttack: true });
    }
  } else if (type === 'king') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const target = board[nr][nc];
        if (!target) moves.push({ r: nr, c: nc, isAttack: false });
        else if (target.color !== color) moves.push({ r: nr, c: nc, isAttack: true });
      }
    }
    addCastlingMoves(state, piece, moves);
  }

  return moves;
}

export function grantXp(state, piece, amount, events = []) {
  if (!piece || piece.level >= 3) return;
  piece.xp += amount;

  while (piece.level < 3 && piece.xp >= XP_THRESHOLDS[piece.level]) {
    piece.level += 1;
    piece.maxHp += 14;
    piece.hp = piece.maxHp;
    piece.atk += 4;
    piece.def += 1;
    events.push({
      text: `${colorName(piece.color)} · ${PIECE_CONFIG[piece.type].name} повышает уровень до ${piece.level}!`,
      cls: 'upgrade'
    });
  }
}

export function applyUpgrade(state, r, c, type, events = []) {
  const piece = state.board[r]?.[c];
  if (!piece) return false;
  const color = piece.color;
  piece.upgrades = piece.upgrades || { atk: 0, def: 0, crit: 0 };

  if (type === 'atk') {
    const cfg = UPGRADE_COSTS.atk;
    if (state.gold[color] < cfg.cost) return false;
    state.gold[color] -= cfg.cost;
    piece.atk += cfg.bonus;
    piece.upgrades.atk += 1;
    events.push({ r, c, text: `+${cfg.bonus} ATK`, color: '#ff8787' });
    return true;
  }

  if (type === 'def') {
    const cfg = UPGRADE_COSTS.def;
    if (state.gold[color] < cfg.cost) return false;
    state.gold[color] -= cfg.cost;
    piece.def += cfg.bonus;
    piece.upgrades.def += 1;
    events.push({ r, c, text: `+${cfg.bonus} DEF`, color: '#74c0fc' });
    return true;
  }

  if (type === 'crit') {
    const cfg = UPGRADE_COSTS.crit;
    if (state.gold[color] < cfg.cost || piece.crit >= 100) return false;
    state.gold[color] -= cfg.cost;
    piece.crit = Math.min(100, piece.crit + cfg.bonus);
    piece.upgrades.crit += 1;
    events.push({ r, c, text: `+${cfg.bonus}% CRIT`, color: '#f0be43' });
    return true;
  }

  if (type === 'heal') {
    const cfg = UPGRADE_COSTS.heal;
    if (state.gold[color] < cfg.cost || piece.hp >= piece.maxHp) return false;
    state.gold[color] -= cfg.cost;
    piece.hp = Math.min(piece.maxHp, piece.hp + cfg.amount);
    events.push({ r, c, text: `+${cfg.amount} HP`, color: '#20c997' });
    return true;
  }

  const art = ARTIFACTS[type];
  if (art) {
    if (piece.artifact || state.gold[color] < art.cost) return false;
    state.gold[color] -= art.cost;
    piece.artifact = art.id;
    events.push({ r, c, text: `${art.icon} Артефакт`, color: '#da77f2' });
    return true;
  }

  return false;
}

export function promotePawnToQueen(piece) {
  if (!piece || piece.type !== 'pawn') return false;
  const qCfg = PIECE_CONFIG.queen;
  const upg = piece.upgrades || { atk: 0, def: 0, crit: 0 };

  piece.type = 'queen';
  piece.spec = null;

  const bonusHp = Math.max(0, (piece.level - 1) * 14) + (upg.def || 0) * 6;
  const newMaxHp = Math.max(piece.maxHp, qCfg.hp + bonusHp);
  piece.maxHp = newMaxHp;
  piece.hp = Math.min(newMaxHp, Math.max(piece.hp, Math.round(newMaxHp * 0.75)));

  piece.atk = Math.max(piece.atk, qCfg.atk + (upg.atk || 0) * (UPGRADE_COSTS.atk?.bonus || 3));
  piece.def = Math.max(piece.def, qCfg.def + (upg.def || 0) * (UPGRADE_COSTS.def?.bonus || 2));
  piece.crit = Math.max(piece.crit, qCfg.crit + (upg.crit || 0) * (UPGRADE_COSTS.crit?.bonus || 10));

  return true;
}
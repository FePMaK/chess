import {
  PIECE_CONFIG,
  UPGRADE_COSTS,
  ARTIFACTS,
  ECONOMY,
  getValidMoves,
  estimateCombatPreview,
  getEffectiveAtk,
  hasAdjacentAlly,
  isGoldVein,
  isHealAltar,
  getFireDamage,
  isFireCell,
  applyUpgrade,
  isSquareAttacked
} from './engine.js';

const TYPE_VALUE = {
  pawn: 120,
  knight: 390,
  bishop: 415,
  rook: 650,
  queen: 1260,
  king: 100000
};

const PST_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [115, 130, 145, 160, 160, 145, 130, 115],
  [58, 72, 88, 108, 108, 88, 72, 58],
  [30, 42, 60, 82, 82, 60, 42, 30],
  [16, 26, 40, 56, 56, 40, 26, 16],
  [8, 14, 20, 30, 30, 20, 14, 8],
  [8, 8, 6, -8, -8, 6, 8, 8],
  [0, 0, 0, 0, 0, 0, 0, 0]
];

const PST_KNIGHT = [
  [-55, -40, -30, -30, -30, -30, -40, -55],
  [-40, -20, 4, 10, 10, 4, -20, -40],
  [-30, 10, 22, 30, 30, 22, 10, -30],
  [-30, 14, 30, 42, 42, 30, 14, -30],
  [-30, 14, 30, 42, 42, 30, 14, -30],
  [-30, 10, 22, 30, 30, 22, 10, -30],
  [-40, -20, 4, 10, 10, 4, -20, -40],
  [-55, -40, -30, -30, -30, -30, -40, -55]
];

const PST_CENTER = [
  [-18, -12, -8, -4, -4, -8, -12, -18],
  [-10, 4, 12, 16, 16, 12, 4, -10],
  [-6, 12, 24, 32, 32, 24, 12, -6],
  [-4, 16, 32, 46, 46, 32, 16, -4],
  [-4, 16, 32, 46, 46, 32, 16, -4],
  [-6, 12, 24, 32, 32, 24, 12, -6],
  [-10, 4, 12, 16, 16, 12, 4, -10],
  [-18, -12, -8, -4, -4, -8, -12, -18]
];

const TT_MAX = 50000;
const MAX_RECENT = 8;
const MAX_EMERGENCY_PER_TURN = 2;
const MAX_SHOP_PER_TURN = 2;
const MIN_EMERGENCY_GOLD = 40;

const ttTable = new Map();
const killerMoves = new Map();
const historyScores = new Map();
const recentBotMoves = [];

export function resetBotMemory() {
  ttTable.clear();
  killerMoves.clear();
  historyScores.clear();
  recentBotMoves.length = 0;
}

function enemyOf(color) {
  return color === 'white' ? 'black' : 'white';
}

function moveKey(piece, move) {
  return `${piece.type}:${piece.r},${piece.c}->${move.r},${move.c}:${move.isAttack ? 1 : 0}:${move.castling || ''}`;
}

function hasMineAt(state, r, c) {
  return Array.isArray(state.mines) && state.mines.some((m) => m.r === r && m.c === c);
}

function isNextTurnFireCell(r, c, turnNum) {
  const nextTurn = (turnNum || 1) + 1;
  return getFireDamage(nextTurn) > 0 && isFireCell(r, c, nextTurn);
}

function zoneEdgeDistance(r, c) {
  return Math.min(r, c, 7 - r, 7 - c);
}

function findEarlyEnemyQueen(state, botColor) {
  const oppColor = enemyOf(botColor);
  const homeRow = oppColor === 'white' ? 7 : 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board?.[r]?.[c];
      if (p && p.color === oppColor && p.type === 'queen') {
        const advanced = Math.abs(r - homeRow) >= 2;
        const flankOrF3 =
          (r === 5 && c === 5) || // f3 (в координатах белых)
          (r === 2 && c === 5) || // f6 (в координатах чёрных)
          c <= 1 ||
          c >= 6;
        if (advanced || flankOrF3) return p;
      }
    }
  }
  return null;
}

function clonePiece(p) {
  return {
    ...p,
    upgrades: p.upgrades ? { ...p.upgrades } : { atk: 0, def: 0, crit: 0 }
  };
}

function cloneSimState(state) {
  const board = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (_, c) => {
      const p = state.board?.[r]?.[c];
      return p ? clonePiece(p) : null;
    })
  );

  return {
    board,
    turn: state.turn,
    turnNumber: state.turnNumber || 1,
    gold: { white: state.gold?.white ?? 0, black: state.gold?.black ?? 0 },
    mana: { white: state.mana?.white ?? 0, black: state.mana?.black ?? 0 },
    mines: Array.isArray(state.mines) ? state.mines.map((m) => ({ ...m })) : [],
    movedThisTurn: {
      white: new Set(state.movedThisTurn?.white || []),
      black: new Set(state.movedThisTurn?.black || [])
    },
    gameOver: Boolean(state.gameOver),
    winner: state.winner || null
  };
}

function hashState(state, botColor, depth, maximizing) {
  let key = `${state.turn}|${state.turnNumber}|${maximizing ? 1 : 0}|${depth}|${state.gold[botColor]}|`;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      key += `${r},${c}:${p.color[0]}${p.type[0]}${p.level}${Math.round(p.hp / 8)}${p.spec ? p.spec[0] : ''}${p.artifact ? p.artifact[0] : ''};`;
    }
  }
  return key;
}

function collectPieces(state, color) {
  const out = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board?.[r]?.[c];
      if (p && p.color === color) out.push(p);
    }
  }
  return out;
}

function findKing(state, color) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board?.[r]?.[c];
      if (p && p.color === color && p.type === 'king') return p;
    }
  }
  return null;
}

function pieceValue(state, p) {
  const cfg = PIECE_CONFIG[p.type] || { atk: 20, def: 4 };
  let v = TYPE_VALUE[p.type] || 150;
  v += (p.level - 1) * 145;
  v += (getEffectiveAtk(state, p) - cfg.atk) * 13;
  v += (p.def - cfg.def) * 12;
  v += (p.crit || 0) * 2.1;
  v += (p.hp / Math.max(1, p.maxHp)) * 160;
  if (p.artifact === 'vampiric_amulet') v += 165;
  if (p.artifact === 'thorns_armor') v += 140;
  if (p.spec) v += 100;
  return v;
}

function getAttackers(state, r, c, byColor) {
  const res = [];
  for (const p of collectPieces(state, byColor)) {
    const m = getValidMoves(state, p).find((mv) => mv.r === r && mv.c === c && mv.isAttack);
    if (m) res.push({ piece: p, ranged: Boolean(m.ranged) });
  }
  res.sort((a, b) => (TYPE_VALUE[a.piece.type] || 150) - (TYPE_VALUE[b.piece.type] || 150));
  return res;
}

function staticExchangeEval(state, piece, move) {
  const target = state.board[move.r]?.[move.c];
  if (!move.isAttack || !target) return 0;
  if (target.type === 'king') return 1000000;

  const preview = estimateCombatPreview(state, piece, target, Boolean(move.ranged));
  if (!preview) return 0;

  const tVal = pieceValue(state, target);
  const aVal = pieceValue(state, piece);

  let gain = preview.isLethalBase
    ? tVal + (PIECE_CONFIG[target.type]?.reward || 15) * 3.5
    : (preview.baseDmg / Math.max(1, target.maxHp)) * tVal + ECONOMY.hitReward * 2.5;

  if (!move.ranged) {
    if (preview.isAttackerLethal) return gain - aVal * 1.35;
    gain -= (preview.counterDmg / Math.max(1, piece.maxHp)) * aVal;

    const sim = cloneSimState(state);
    const simAtt = sim.board[piece.r]?.[piece.c];
    if (simAtt) {
      sim.board[piece.r][piece.c] = null;
      sim.board[move.r][move.c] = simAtt;
      simAtt.r = move.r;
      simAtt.c = move.c;
      simAtt.hp = Math.max(1, simAtt.hp - (preview.counterDmg || 0));

      const reprisers = getAttackers(sim, move.r, move.c, enemyOf(piece.color));
      if (reprisers.length) {
        const cheapest = reprisers[0].piece;
        const rep = estimateCombatPreview(sim, cheapest, simAtt, reprisers[0].ranged);
        if (rep) {
          const loss = rep.isLethalBase
            ? aVal
            : (rep.baseDmg / Math.max(1, simAtt.maxHp)) * aVal;
          const cheaper = (TYPE_VALUE[cheapest.type] || 150) < (TYPE_VALUE[piece.type] || 150);
          gain -= loss * (rep.isLethalBase && cheaper ? 1.25 : 0.78);
        }
      }
    }
  }
  return gain;
}

function assessOpponentThreats(state, botColor) {
  const oppColor = enemyOf(botColor);
  const oppPieces = collectPieces(state, oppColor);
  const turnNum = state.turnNumber || 1;
  const nextFireDmg = getFireDamage(turnNum + 1);
  let penalty = 0;
  let lethalCount = 0;

  for (const attacker of oppPieces) {
    const moves = getValidMoves(state, attacker);
    for (const m of moves) {
      if (!m.isAttack) continue;
      const victim = state.board[m.r]?.[m.c];
      if (!victim || victim.color !== botColor) continue;

      const preview = estimateCombatPreview(state, attacker, victim, Boolean(m.ranged));
      if (!preview) continue;

      const vVal = TYPE_VALUE[victim.type] || 150;
      const aVal = TYPE_VALUE[attacker.type] || 150;
      const nextFireHere = nextFireDmg > 0 && isFireCell(victim.r, victim.c, turnNum + 1);
      const effectiveLethal =
        preview.isLethalBase || (nextFireHere && victim.hp - preview.baseDmg <= nextFireDmg);

      if (victim.type === 'king') {
        penalty += 9500;
        lethalCount += 1;
      } else if (effectiveLethal) {
        lethalCount += 1;
        penalty += vVal * 2.0 + (PIECE_CONFIG[victim.type]?.reward || 15) * 3.5;
        if (attacker.type === 'queen') penalty += 360;
      } else {
        const dmgRatio = preview.baseDmg / Math.max(1, victim.maxHp);
        penalty += dmgRatio * vVal * 0.95;
        if (attacker.type === 'queen' && dmgRatio >= 0.4) penalty += 220;
      }

      if (!preview.isAttackerLethal && aVal < vVal) {
        penalty += 140;
      }
    }
  }

  return { penalty, lethalCount };
}

function evaluatePosition(state, botColor) {
  const oppColor = enemyOf(botColor);
  const botKing = findKing(state, botColor);
  const oppKing = findKing(state, oppColor);

  if (!oppKing) return 9999999;
  if (!botKing) return -9999999;

  let score = 0;
  const turnNum = state.turnNumber || 1;
  const isZonePhase = turnNum >= 25;
  const isEndgamePush = turnNum >= 45;
  const fireDmg = getFireDamage(turnNum);
  const nextFireDmg = getFireDamage(turnNum + 1);

  const botPieces = collectPieces(state, botColor);
  const oppPieces = collectPieces(state, oppColor);

  for (const p of botPieces) {
    let v = pieceValue(state, p);
    if (p.type === 'pawn') v += PST_PAWN[p.color === 'white' ? p.r : 7 - p.r][p.c];
    else if (p.type === 'knight') v += PST_KNIGHT[p.r][p.c];
    else if (p.type !== 'king') v += PST_CENTER[p.r][p.c];

    if (isGoldVein(p.r, p.c)) v += 105;
    if (isHealAltar(p.r, p.c)) v += (1 - p.hp / Math.max(1, p.maxHp)) * 170;

    if (fireDmg > 0 && isFireCell(p.r, p.c, turnNum)) v -= fireDmg * 32;
    if (nextFireDmg > 0 && isFireCell(p.r, p.c, turnNum + 1)) {
      const burnWeight = p.type === 'king' ? 140 : 48;
      v -= nextFireDmg * burnWeight;
    }

    if (turnNum <= 5 && p.type === 'queen') {
      const homeRow = botColor === 'white' ? 7 : 0;
      if (Math.abs(p.r - homeRow) >= 2) v -= 160;
      if (p.c <= 1 || p.c >= 6) v -= 110;
    }

    if (isZonePhase && p.type !== 'king') {
      v += zoneEdgeDistance(p.r, p.c) * 14;
    }

    score += v;
  }

  for (const p of oppPieces) {
    let v = pieceValue(state, p);
    if (p.type === 'pawn') v += PST_PAWN[p.color === 'white' ? p.r : 7 - p.r][p.c];
    else if (p.type === 'knight') v += PST_KNIGHT[p.r][p.c];
    else if (p.type !== 'king') v += PST_CENTER[p.r][p.c];

    if (isGoldVein(p.r, p.c)) v += 105;
    if (isZonePhase && isFireCell(p.r, p.c, turnNum + 1)) v -= nextFireDmg * 24;
    score -= v;
  }

  // Анти-Фf3: если ферзь соперника рано вылез, ценим контроль f7/f2 и давление на него
  if (turnNum <= 9) {
    const earlyQ = findEarlyEnemyQueen(state, botColor);
    if (earlyQ) {
      const fRank = botColor === 'white' ? 1 : 6;
      const fFile = 5;
      if (isSquareAttacked(state, fRank, fFile, botColor)) score += 320;
      if (isSquareAttacked(state, earlyQ.r, earlyQ.c, botColor)) score += 480;
    }
  }

  if (isSquareAttacked(state, botKing.r, botKing.c, oppColor)) score -= 4500;
  if (isSquareAttacked(state, oppKing.r, oppKing.c, botColor)) score += 680;

  const oppHpRatio = oppKing.hp / Math.max(1, oppKing.maxHp);
  const botHpRatio = botKing.hp / Math.max(1, botKing.maxHp);
  score += (1 - oppHpRatio) * (isEndgamePush ? 2900 : isZonePhase ? 2100 : 1400);
  score -= (1 - botHpRatio) * (isZonePhase ? 1400 : 1050);

  if (isZonePhase) {
    score -= zoneEdgeDistance(oppKing.r, oppKing.c) * (isEndgamePush ? 120 : 85);
    score += zoneEdgeDistance(botKing.r, botKing.c) * 45;
  }

  const siegeWeight = isEndgamePush ? 56 : turnNum >= 25 ? 42 : turnNum >= 8 ? 20 : 6;
  for (const p of botPieces) {
    const d = Math.abs(p.r - oppKing.r) + Math.abs(p.c - oppKing.c);
    if (d <= 5) score += (6 - d) * siegeWeight;
  }

  if (turnNum > 30) {
    score -= (turnNum - 30) * (isEndgamePush ? 24 : isZonePhase ? 14 : 6);
  }

  score += ((state.gold?.[botColor] ?? 0) - (state.gold?.[oppColor] ?? 0)) * 3.0;
  score += (botPieces.length - oppPieces.length) * 65;

  return score;
}

function applySimulatedMove(state, piece, move) {
  const sim = cloneSimState(state);
  const actor = sim.board[piece.r]?.[piece.c];
  if (!actor) return { sim, kingCaptured: null, wasCapture: false };

  const target = sim.board[move.r]?.[move.c];
  let kingCaptured = null;
  let wasCapture = false;

  if (move.castling && actor.type === 'king') {
    const isKingside = move.castling === 'kingside' || move.c === 6;
    const rookFromC = move.rookFrom?.c ?? (isKingside ? 7 : 0);
    const rookToC = move.rookTo?.c ?? (isKingside ? 5 : 3);
    const rook = sim.board[actor.r]?.[rookFromC];
    sim.board[actor.r][actor.c] = null;
    sim.board[move.r][move.c] = actor;
    actor.r = move.r;
    actor.c = move.c;
    actor.hasMoved = true;
    if (rook && rook.type === 'rook') {
      sim.board[actor.r][rookFromC] = null;
      sim.board[move.r][rookToC] = rook;
      rook.r = move.r;
      rook.c = rookToC;
      rook.hasMoved = true;
    }
    sim.turn = enemyOf(sim.turn);
    if (sim.turn === 'white') sim.turnNumber += 1;
    return { sim, kingCaptured, wasCapture: false };
  }

  if (move.isAttack && target) {
    wasCapture = true;
    const preview = estimateCombatPreview(sim, actor, target, Boolean(move.ranged));
    const dmg = preview?.baseDmg ?? Math.max(1, getEffectiveAtk(sim, actor) - target.def);
    target.hp -= dmg;
    sim.gold[actor.color] += ECONOMY.hitReward;

    if (actor.artifact === 'vampiric_amulet') {
      actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(1, Math.floor(dmg * 0.3)));
    }
    if (target.artifact === 'thorns_armor') {
      actor.hp -= Math.max(1, Math.floor(dmg * 0.35));
    }

    if (target.hp <= 0) {
      if (target.type === 'king') kingCaptured = target.color;
      sim.gold[actor.color] += PIECE_CONFIG[target.type]?.reward || 15;
      sim.board[target.r][target.c] = null;
      if (!move.ranged) {
        sim.board[actor.r][actor.c] = null;
        sim.board[target.r][target.c] = actor;
        actor.r = target.r;
        actor.c = target.c;
      }
      if (actor.type === 'knight' && actor.spec === 'paladin') {
        actor.hp = Math.min(actor.maxHp, actor.hp + Math.floor(actor.maxHp * 0.3));
      }
    } else if (!move.ranged) {
      let counter = preview?.counterDmg ?? Math.max(1, Math.floor(target.atk * 0.5) - actor.def);
      if (actor.type === 'rook' && actor.spec === 'fortress' && !actor.movedLastTurn) {
        counter = Math.max(1, Math.round(counter * 0.6));
      }
      actor.hp -= counter;
      if (actor.hp <= 0) {
        if (actor.type === 'king') kingCaptured = actor.color;
        sim.board[actor.r][actor.c] = null;
      }
    }
  } else {
    sim.board[actor.r][actor.c] = null;
    sim.board[move.r][move.c] = actor;
    actor.r = move.r;
    actor.c = move.c;
    actor.hasMoved = true;

    const mineIdx = sim.mines.findIndex(
      (m) => m.r === move.r && m.c === move.c && m.owner !== actor.color
    );
    if (mineIdx !== -1) {
      sim.mines.splice(mineIdx, 1);
      actor.hp -= 25;
      if (actor.hp <= 0) {
        if (actor.type === 'king') kingCaptured = actor.color;
        sim.board[move.r][move.c] = null;
      }
    }

    if (actor.type === 'pawn' && (move.r === 0 || move.r === 7)) {
      wasCapture = true;
      actor.type = 'queen';
      actor.atk = Math.max(actor.atk, PIECE_CONFIG.queen.atk);
      actor.def = Math.max(actor.def, PIECE_CONFIG.queen.def);
      actor.maxHp = Math.max(actor.maxHp, PIECE_CONFIG.queen.hp);
      actor.hp = actor.maxHp;
    }
  }

  const fireDmg = getFireDamage(sim.turnNumber);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = sim.board[r][c];
      if (!p || p.color !== actor.color) continue;
      if (isHealAltar(r, c) && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + Math.max(1, Math.round(p.maxHp * 0.15)));
      }
      if (fireDmg > 0 && isFireCell(r, c, sim.turnNumber)) {
        p.hp -= fireDmg;
        if (p.hp <= 0) {
          if (p.type === 'king') kingCaptured = p.color;
          sim.board[r][c] = null;
        }
      }
    }
  }

  sim.turn = enemyOf(sim.turn);
  if (sim.turn === 'white') {
    sim.turnNumber += 1;
    sim.gold.white += ECONOMY.turnIncome;
    sim.gold.black += ECONOMY.turnIncome;
  }

  return { sim, kingCaptured, wasCapture };
}

function generateMoves(state, color, ply = 0, pvKey = null, capturesOnly = false) {
  const pieces = collectPieces(state, color);
  const moves = [];
  const killers = killerMoves.get(ply) || [];
  const turnNum = state.turnNumber || 1;
  const earlyQ = turnNum <= 9 ? findEarlyEnemyQueen(state, color) : null;

  for (const piece of pieces) {
    for (const move of getValidMoves(state, piece)) {
      const target = state.board[move.r]?.[move.c];
      const isCap = Boolean(move.isAttack && target);
      if (capturesOnly && !isCap) continue;
      if (hasMineAt(state, move.r, move.c) && piece.hp <= 26) continue;

      const key = moveKey(piece, move);
      let order = historyScores.get(key) || 0;

      if (pvKey && key === pvKey) order += 1000000;
      else if (killers.includes(key)) order += 250000;

      if (isCap) {
        const see = staticExchangeEval(state, piece, move);
        order += 5500 + see * (turnNum >= 45 ? 3.2 : 4.2);
        if (see < -140) order -= turnNum >= 45 ? 4500 : 9000;
      } else if (move.castling) {
        order += 1200;
      } else if (piece.type === 'pawn' && (move.r === 0 || move.r === 7)) {
        order += 6500;
      } else if (isGoldVein(move.r, move.c)) {
        order += 520;
      } else if (isHealAltar(move.r, move.c) && piece.hp < piece.maxHp) {
        order += 440;
      } else if (turnNum <= 5) {
        if (piece.type === 'queen') order -= 2100;
        if (piece.type === 'pawn' && (move.c === 3 || move.c === 4)) order += 320;
        if ((piece.type === 'knight' || piece.type === 'bishop') && !piece.hasMoved) order += 360;
      }

      if (earlyQ && ['knight', 'bishop', 'pawn'].includes(piece.type)) {
        const distToQ = Math.abs(move.r - earlyQ.r) + Math.abs(move.c - earlyQ.c);
        if (distToQ <= 2) order += 850;
      }

      if (isNextTurnFireCell(move.r, move.c, turnNum)) {
        order -= piece.type === 'king' ? 12000 : 800;
      }

      moves.push({ piece, move, key, order, isCap });
    }
  }

  moves.sort((a, b) => b.order - a.order);
  return moves;
}

function quiescence(state, alpha, beta, maximizing, botColor, deadline, depthLeft = 3) {
  const stand = evaluatePosition(state, botColor);
  if (depthLeft <= 0 || Date.now() > deadline) return stand;

  if (maximizing) {
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    for (const m of generateMoves(state, botColor, 99, null, true).slice(0, 8)) {
      if (staticExchangeEval(state, m.piece, m.move) < -150) continue;
      const { sim, kingCaptured } = applySimulatedMove(state, m.piece, m.move);
      if (kingCaptured === enemyOf(botColor)) return 9999999;
      if (kingCaptured === botColor) return -9999999;
      const val = quiescence(sim, alpha, beta, false, botColor, deadline, depthLeft - 1);
      if (val >= beta) return beta;
      if (val > alpha) alpha = val;
    }
    return alpha;
  }

  const opp = enemyOf(botColor);
  if (stand <= alpha) return alpha;
  if (stand < beta) beta = stand;
  for (const m of generateMoves(state, opp, 99, null, true).slice(0, 8)) {
    if (staticExchangeEval(state, m.piece, m.move) < -150) continue;
    const { sim, kingCaptured } = applySimulatedMove(state, m.piece, m.move);
    if (kingCaptured === botColor) return -9999999;
    if (kingCaptured === opp) return 9999999;
    const val = quiescence(sim, alpha, beta, true, botColor, deadline, depthLeft - 1);
    if (val <= alpha) return alpha;
    if (val < beta) beta = val;
  }
  return beta;
}

function alphaBeta(state, depth, ply, alpha, beta, maximizing, botColor, deadline, pvMap) {
  if (Date.now() > deadline) return evaluatePosition(state, botColor);
  if (depth === 0) return quiescence(state, alpha, beta, maximizing, botColor, deadline, 3);

  const ttKey = hashState(state, botColor, depth, maximizing);
  const ttHit = ttTable.get(ttKey);
  if (ttHit && ttHit.depth >= depth) {
    if (ttHit.flag === 'EXACT') return ttHit.value;
    if (ttHit.flag === 'LOWER' && ttHit.value > alpha) alpha = ttHit.value;
    if (ttHit.flag === 'UPPER' && ttHit.value < beta) beta = ttHit.value;
    if (alpha >= beta) return ttHit.value;
  }

  const side = maximizing ? botColor : enemyOf(botColor);
  const pvKey = pvMap.get(ply) || ttHit?.bestKey || null;
  const moves = generateMoves(state, side, ply, pvKey, false);
  if (!moves.length) return evaluatePosition(state, botColor);

  const beam = depth >= 4 ? 14 : depth === 3 ? 18 : 24;
  const origAlpha = alpha;
  const origBeta = beta;
  let best = maximizing ? -Infinity : Infinity;
  let bestKey = null;

  for (const m of moves.slice(0, beam)) {
    const { sim, kingCaptured } = applySimulatedMove(state, m.piece, m.move);
    if (maximizing) {
      if (kingCaptured === enemyOf(botColor)) return 9999999 + depth * 1000;
      if (kingCaptured === botColor) return -9999999 - depth * 1000;
      const val = alphaBeta(sim, depth - 1, ply + 1, alpha, beta, false, botColor, deadline, pvMap);
      if (val > best) { best = val; bestKey = m.key; }
      if (best > alpha) alpha = best;
    } else {
      if (kingCaptured === botColor) return -9999999 - depth * 1000;
      if (kingCaptured === enemyOf(botColor)) return 9999999 + depth * 1000;
      const val = alphaBeta(sim, depth - 1, ply + 1, alpha, beta, true, botColor, deadline, pvMap);
      if (val < best) { best = val; bestKey = m.key; }
      if (best < beta) beta = best;
    }
    if (beta <= alpha) {
      if (!m.isCap) {
        const list = killerMoves.get(ply) || [];
        if (!list.includes(m.key)) killerMoves.set(ply, [m.key, ...list].slice(0, 2));
        historyScores.set(m.key, (historyScores.get(m.key) || 0) + depth * depth * 18);
      }
      break;
    }
  }

  if (bestKey) pvMap.set(ply, bestKey);
  if (ttTable.size > TT_MAX) ttTable.clear();
  const flag = best <= origAlpha ? 'UPPER' : best >= origBeta ? 'LOWER' : 'EXACT';
  ttTable.set(ttKey, { depth, value: best, flag, bestKey });
  return best;
}

export function chooseBotMove(state, color = 'black') {
  const rootMoves = generateMoves(state, color, 0, null, false);
  if (!rootMoves.length) return null;

  const oppColor = enemyOf(color);
  const turnNum = state.turnNumber || 1;
  const isEndgamePush = turnNum >= 45;
  const earlyQ = turnNum <= 9 ? findEarlyEnemyQueen(state, color) : null;

  for (const m of rootMoves) {
    const target = state.board[m.move.r]?.[m.move.c];
    if (m.move.isAttack && target?.type === 'king') {
      return { piece: m.piece, move: m.move, score: 10000000 };
    }
  }

  const maxDepth = 5;
  const budgetMs = 2200;
  const deadline = Date.now() + budgetMs;
  const pvMap = new Map();
  let bestScored = [];
  let reachedDepth = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && Date.now() > deadline - 200) break;

    const scored = [];
    const orderedRoot = generateMoves(state, color, 0, bestScored[0]?.key || null, false).slice(0, 40);

    for (const m of orderedRoot) {
      const { sim, kingCaptured } = applySimulatedMove(state, m.piece, m.move);
      let score;
      if (kingCaptured === oppColor) score = 9999999;
      else if (kingCaptured === color) score = -9999999;
      else score = alphaBeta(sim, depth - 1, 1, -Infinity, Infinity, false, color, deadline, pvMap);

      const { penalty: threatPenalty, lethalCount } = assessOpponentThreats(sim, color);
      score -= threatPenalty * (isEndgamePush ? 0.72 : 1);
      if (lethalCount > 0) score -= lethalCount * (isEndgamePush ? 450 : 850);

      if (earlyQ && ['knight', 'bishop', 'pawn'].includes(m.piece.type)) {
        const distToQ = Math.abs(m.move.r - earlyQ.r) + Math.abs(m.move.c - earlyQ.c);
        if (distToQ <= 2) score += 950;
      }

      if (isNextTurnFireCell(m.move.r, m.move.c, turnNum)) {
        const actorAfter = sim.board[m.move.r]?.[m.move.c];
        const nextFire = getFireDamage(turnNum + 1);
        const wouldDieToFire = actorAfter && actorAfter.hp <= nextFire;
        if (m.piece.type === 'king') score -= 18000;
        else if (wouldDieToFire) score -= 4500;
        else score -= 450;
      }

      const simKing = findKing(sim, color);
      if (!simKing || isSquareAttacked(sim, simKing.r, simKing.c, oppColor)) {
        score -= 70000;
      }
      if (m.piece.type === 'king' && isSquareAttacked(sim, m.move.r, m.move.c, oppColor)) {
        score -= 80000;
      }
      if (hasMineAt(state, m.move.r, m.move.c)) score -= 600;

      const reverseHit = recentBotMoves.some(
        (prev) =>
          prev.pieceId === m.piece.id &&
          prev.fromR === m.move.r &&
          prev.fromC === m.move.c &&
          prev.toR === m.piece.r &&
          prev.toC === m.piece.c
      );
      if (reverseHit && !m.isCap) score -= 240;

      if (m.piece.type === 'knight' && recentBotMoves.at(-1)?.pieceId === m.piece.id && !m.isCap) {
        score -= 130;
      }

      if (m.isCap) {
        const target = state.board[m.move.r]?.[m.move.c];
        const preview = target
          ? estimateCombatPreview(state, m.piece, target, Boolean(m.move.ranged))
          : null;
        if (!m.move.ranged && preview?.isAttackerLethal && target?.type !== 'king') {
          score -= isEndgamePush ? 5500 : 14000;
        }
        const see = staticExchangeEval(state, m.piece, m.move);
        if (see < -120) score += see * (isEndgamePush ? 1.4 : 2.4);
      }

      scored.push({ piece: m.piece, move: m.move, key: m.key, score, threatPenalty, lethalCount });
    }

    scored.sort((a, b) => b.score - a.score);
    if (scored.length) {
      bestScored = scored;
      reachedDepth = depth;
      pvMap.set(0, scored[0].key);
    }
  }

  if (!bestScored.length) return null;

  const chosen = bestScored[0];
  recentBotMoves.push({
    pieceId: chosen.piece.id,
    fromR: chosen.piece.r,
    fromC: chosen.piece.c,
    toR: chosen.move.r,
    toC: chosen.move.c
  });
  if (recentBotMoves.length > MAX_RECENT) recentBotMoves.shift();

  return {
    piece: chosen.piece,
    move: chosen.move,
    score: chosen.score,
    debug: {
      depth: reachedDepth,
      top3: bestScored.slice(0, 3).map((x) => ({
        key: x.key,
        score: Math.round(x.score),
        threat: Math.round(x.threatPenalty),
        lethal: x.lethalCount
      }))
    }
  };
}

export function buyEmergencyDefense(state, botColor, events = []) {
  const turnKey = `${botColor}:${state.turnNumber || 1}`;
  state._botEmergencyCounts = state._botEmergencyCounts || {};
  const used = state._botEmergencyCounts[turnKey] || 0;
  if (used >= MAX_EMERGENCY_PER_TURN) return false;

  const oppColor = enemyOf(botColor);
  const gold = state.gold?.[botColor] ?? 0;
  if (gold < MIN_EMERGENCY_GOLD) return false;
  if (gold < UPGRADE_COSTS.def.cost && gold < UPGRADE_COSTS.heal.cost) return false;

  const botKing = findKing(state, botColor);
  const oppPieces = collectPieces(state, oppColor);
  const threatenedTargets = [];

  for (const attacker of oppPieces) {
    for (const m of getValidMoves(state, attacker)) {
      if (!m.isAttack) continue;
      const victim = state.board[m.r]?.[m.c];
      if (!victim || victim.color !== botColor) continue;
      const kingDist = botKing ? Math.abs(victim.r - botKing.r) + Math.abs(victim.c - botKing.c) : 99;
      if (victim.type === 'pawn' && kingDist > 1) continue;

      const preview = estimateCombatPreview(state, attacker, victim, Boolean(m.ranged));
      if (!preview) continue;
      const isCore = ['king', 'queen', 'rook'].includes(victim.type);
      if (preview.isLethalBase || victim.type === 'king' || (isCore && kingDist <= 3)) {
        threatenedTargets.push({ victim, attacker, ranged: Boolean(m.ranged), preview, kingDist, isCore });
      }
    }
  }

  threatenedTargets.sort((a, b) => {
    const aScore =
      (a.victim.type === 'king' ? 5000 : 0) +
      (a.isCore ? 1500 : 0) +
      (a.preview.isLethalBase ? 900 : 0) +
      (TYPE_VALUE[a.victim.type] || 0);
    const bScore =
      (b.victim.type === 'king' ? 5000 : 0) +
      (b.isCore ? 1500 : 0) +
      (b.preview.isLethalBase ? 900 : 0) +
      (TYPE_VALUE[b.victim.type] || 0);
    return bScore - aScore;
  });

  for (const item of threatenedTargets) {
    const p = item.victim;
    if (!state.board[p.r]?.[p.c]) continue;

    if (
      (state.gold?.[botColor] ?? 0) >= Math.max(UPGRADE_COSTS.def.cost, MIN_EMERGENCY_GOLD) &&
      (p.upgrades?.def || 0) < 3
    ) {
      const before = estimateCombatPreview(state, item.attacker, p, item.ranged);
      const beforeDmg = before?.baseDmg ?? 999;
      if (applyUpgrade(state, p.r, p.c, 'def', events)) {
        const after = estimateCombatPreview(state, item.attacker, p, item.ranged);
        const survivedAfter = !after?.isLethalBase || p.type === 'king';
        if (survivedAfter && ((after?.baseDmg ?? beforeDmg) < beforeDmg || before?.isLethalBase)) {
          state._botEmergencyCounts[turnKey] = used + 1;
          return true;
        }
      }
    }

    if (
      item.preview.isLethalBase &&
      item.isCore &&
      (state.gold?.[botColor] ?? 0) >= Math.max(UPGRADE_COSTS.heal.cost, MIN_EMERGENCY_GOLD)
    ) {
      if (p.hp <= p.maxHp * 0.45 && applyUpgrade(state, p.r, p.c, 'heal', events)) {
        state._botEmergencyCounts[turnKey] = used + 1;
        return true;
      }
    }
  }

  return false;
}

export function chooseBotMinePlacement(state, color = 'black') {
  const gold = state.gold?.[color] ?? 0;
  if (gold < UPGRADE_COSTS.mine.cost) return null;

  const activeMines = (state.mines || []).filter((m) => m.owner === color).length;
  if (activeMines >= 3) return null;

  const oppKing = findKing(state, enemyOf(color));
  const botKing = findKing(state, color);
  if (!oppKing && !botKing) return null;

  let best = null;
  let bestScore = -Infinity;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (state.board[r][c] || hasMineAt(state, r, c)) continue;
      let s = 0;
      if (isGoldVein(r, c)) s += 85;
      if (isHealAltar(r, c)) s += 60;
      if (oppKing) s += Math.max(0, 8 - (Math.abs(r - oppKing.r) + Math.abs(c - oppKing.c))) * 12;
      if (botKing) s += Math.max(0, 6 - (Math.abs(r - botKing.r) + Math.abs(c - botKing.c))) * 8;
      if (s > bestScore) {
        bestScore = s;
        best = { r, c };
      }
    }
  }
  return bestScore >= 110 ? best : null;
}

export function runBotShopping(state, color = 'black', events = []) {
  const turnNum = state.turnNumber || 1;
  const shopKey = `${color}:${turnNum}`;
  state._botShopCounts = state._botShopCounts || {};
  const shopUsed = state._botShopCounts[shopKey] || 0;
  if (shopUsed >= MAX_SHOP_PER_TURN) return false;

  const gold = state.gold?.[color] ?? 0;
  const mineCost = UPGRADE_COSTS.mine?.cost ?? 25;
  if (gold < UPGRADE_COSTS.heal.cost) return false;

  const pieces = collectPieces(state, color);
  if (!pieces.length) return false;

  const isZonePhase = turnNum >= 25;
  const activeMines = (state.mines || []).filter((m) => m.owner === color).length;
  const reserveForMine = !isZonePhase && activeMines < 2 ? mineCost : 0;

  const markBought = () => {
    state._botShopCounts[shopKey] = shopUsed + 1;
    return true;
  };

  const critical = pieces
    .filter((p) => p.hp <= p.maxHp * (isZonePhase ? 0.6 : 0.45) && gold >= UPGRADE_COSTS.heal.cost)
    .sort((a, b) => (TYPE_VALUE[b.type] || 0) - (TYPE_VALUE[a.type] || 0));
  for (const p of critical) {
    if (applyUpgrade(state, p.r, p.c, 'heal', events)) return markBought();
  }

  const carries = [...pieces]
    .filter((p) => ['queen', 'rook', 'knight', 'bishop'].includes(p.type))
    .sort((a, b) => pieceValue(state, b) - pieceValue(state, a));

  for (const p of carries) {
    if (!p.artifact) {
      const preferred =
        p.type === 'rook' && !hasAdjacentAlly(state, p) ? 'thorns_armor' : 'vampiric_amulet';
      const fallback = preferred === 'vampiric_amulet' ? 'thorns_armor' : 'vampiric_amulet';
      for (const art of [preferred, fallback]) {
        if (gold - reserveForMine >= ARTIFACTS[art].cost && applyUpgrade(state, p.r, p.c, art, events)) {
          return markBought();
        }
      }
    }
  }

  const mainCarry = carries[0];
  if (mainCarry) {
    if ((mainCarry.upgrades?.atk || 0) < 5 && gold - reserveForMine >= UPGRADE_COSTS.atk.cost) {
      if (applyUpgrade(state, mainCarry.r, mainCarry.c, 'atk', events)) return markBought();
    }
    if (mainCarry.crit < 85 && gold - reserveForMine >= UPGRADE_COSTS.crit.cost) {
      if (applyUpgrade(state, mainCarry.r, mainCarry.c, 'crit', events)) return markBought();
    }
    if ((mainCarry.upgrades?.def || 0) < 3 && gold >= UPGRADE_COSTS.def.cost) {
      if (applyUpgrade(state, mainCarry.r, mainCarry.c, 'def', events)) return markBought();
    }
  }

  return false;
}
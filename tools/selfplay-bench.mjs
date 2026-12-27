import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const engineUrl = pathToFileURL(path.join(rootDir, 'public/js/modes/rpg/engine.js')).href;
const botUrl = pathToFileURL(path.join(rootDir, 'public/js/modes/rpg/bot.js')).href;

const engine = await import(engineUrl);
const bot = await import(botUrl);

const args = parseArgs(process.argv.slice(2));

function parseArgs(argv) {
  const cfg = {
    games: 20,
    maxTurns: 100,
    shopSteps: 6,
    mineProb: 0.35,
    epsilon: 0.08,
    budgetMs: 0, // 0 = использовать бюджет из bot.js; > 0 = жёсткий лимит на ход в мс
    progressEvery: 1,
    out: ''
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--games' && v) cfg.games = Number(v);
    if (k === '--max-turns' && v) cfg.maxTurns = Number(v);
    if (k === '--shop-steps' && v) cfg.shopSteps = Number(v);
    if (k === '--mine-prob' && v) cfg.mineProb = Number(v);
    if (k === '--epsilon' && v) cfg.epsilon = Number(v);
    if (k === '--budget' && v) cfg.budgetMs = Number(v);
    if (k === '--progress-every' && v) cfg.progressEvery = Math.max(1, Number(v));
    if (k === '--out' && v) cfg.out = v;
  }
  return cfg;
}

function enemyOf(color) {
  return color === 'white' ? 'black' : 'white';
}

function createHeadlessState() {
  if (typeof engine.createInitialState === 'function') {
    return engine.createInitialState();
  }
  throw new Error('В engine.js не найден экспорт createInitialState — адаптируй createHeadlessState().');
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

/**
 * Вызывает chooseBotMove с опциональным жёстким бюджетом времени (--budget).
 * Сдвигает возвращаемый Date.now() вперёд, если реальное время превысило budgetMs,
 * чтобы итеративное углубление в bot.js быстро сворачивалось на бенчмарке.
 */
function callBotMoveWithBudget(state, side, budgetMs) {
  if (!budgetMs || budgetMs <= 0) {
    return bot.chooseBotMove(state, side);
  }

  const origNow = Date.now;
  const startReal = origNow();
  let fakeOffset = 0;

  Date.now = () => {
    const realElapsed = origNow() - startReal;
    if (realElapsed >= budgetMs) {
      fakeOffset = Math.max(fakeOffset, 10_000);
    }
    return startReal + realElapsed + fakeOffset;
  };

  try {
    return bot.chooseBotMove(state, side);
  } finally {
    Date.now = origNow;
  }
}

function countThreatPenalty(state, defenderColor) {
  const opp = enemyOf(defenderColor);
  let penalty = 0;
  let lethalCount = 0;
  let queenThreat = false;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const attacker = state.board?.[r]?.[c];
      if (!attacker || attacker.color !== opp) continue;
      const moves = engine.getValidMoves(state, attacker);
      for (const m of moves) {
        if (!m.isAttack) continue;
        const victim = state.board?.[m.r]?.[m.c];
        if (!victim || victim.color !== defenderColor) continue;
        const preview = engine.estimateCombatPreview(state, attacker, victim, Boolean(m.ranged));
        if (!preview) continue;
        if (preview.isLethalBase) {
          lethalCount += 1;
          penalty += victim.type === 'king' ? 5000 : 300;
          if (attacker.type === 'queen') queenThreat = true;
        } else {
          penalty += Math.round((preview.baseDmg / Math.max(1, victim.maxHp)) * 120);
        }
      }
    }
  }
  return { penalty, lethalCount, queenThreat };
}

function applyHeadlessMove(state, piece, move, stats, side) {
  const actor = state.board?.[piece.r]?.[piece.c];
  if (!actor) return { kingCaptured: null };

  const target = state.board?.[move.r]?.[move.c];
  let kingCaptured = null;

  if (move.castling && actor.type === 'king') {
    const isKingside = move.castling === 'kingside' || move.c === 6;
    const rookFromC = move.rookFrom?.c ?? (isKingside ? 7 : 0);
    const rookToC = move.rookTo?.c ?? (isKingside ? 5 : 3);
    const rook = state.board[actor.r]?.[rookFromC];
    state.board[actor.r][actor.c] = null;
    state.board[move.r][move.c] = actor;
    actor.r = move.r;
    actor.c = move.c;
    actor.hasMoved = true;
    if (rook && rook.type === 'rook') {
      state.board[actor.r][rookFromC] = null;
      state.board[move.r][rookToC] = rook;
      rook.r = move.r;
      rook.c = rookToC;
      rook.hasMoved = true;
    }
    return { kingCaptured };
  }

  if (move.isAttack && target) {
    const preview = engine.estimateCombatPreview(state, actor, target, Boolean(move.ranged));
    const dmg = preview?.baseDmg ?? Math.max(1, engine.getEffectiveAtk(state, actor) - target.def);
    target.hp -= dmg;
    state.gold[actor.color] = (state.gold[actor.color] ?? 0) + (engine.ECONOMY?.hitReward ?? 4);

    if (actor.artifact === 'vampiric_amulet') {
      actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(1, Math.floor(dmg * 0.3)));
    }
    if (target.artifact === 'thorns_armor') {
      actor.hp -= Math.max(1, Math.floor(dmg * 0.35));
    }

    if (target.hp <= 0) {
      if (target.type === 'king') kingCaptured = target.color;
      state.gold[actor.color] += engine.PIECE_CONFIG?.[target.type]?.reward ?? 15;
      state.board[target.r][target.c] = null;
      stats.bySide[enemyOf(side)].lossesByType[target.type] =
        (stats.bySide[enemyOf(side)].lossesByType[target.type] ?? 0) + 1;

      if (!move.ranged) {
        state.board[actor.r][actor.c] = null;
        state.board[move.r][move.c] = actor;
        actor.r = move.r;
        actor.c = move.c;
      }
    } else if (!move.ranged) {
      const counter = preview?.counterDmg ?? Math.max(1, Math.floor(target.atk * 0.5) - actor.def);
      actor.hp -= counter;
      if (actor.hp <= 0) {
        if (actor.type === 'king') kingCaptured = actor.color;
        state.board[actor.r][actor.c] = null;
        stats.bySide[side].lossesByType[actor.type] =
          (stats.bySide[side].lossesByType[actor.type] ?? 0) + 1;
        stats.bySide[side].blunderCounters += 1;
      }
    }
  } else {
    state.board[actor.r][actor.c] = null;
    state.board[move.r][move.c] = actor;
    actor.r = move.r;
    actor.c = move.c;
    actor.hasMoved = true;

    const mineIdx = Array.isArray(state.mines)
      ? state.mines.findIndex((m) => m.r === move.r && m.c === move.c && m.owner !== actor.color)
      : -1;
    if (mineIdx !== -1) {
      state.mines.splice(mineIdx, 1);
      actor.hp -= 25;
      stats.bySide[side].mineHits += 1;
      if (actor.hp <= 0) {
        if (actor.type === 'king') kingCaptured = actor.color;
        state.board[move.r][move.c] = null;
        stats.bySide[side].lossesByType[actor.type] =
          (stats.bySide[side].lossesByType[actor.type] ?? 0) + 1;
      }
    }

    if (actor.type === 'pawn' && (move.r === 0 || move.r === 7)) {
      actor.type = 'queen';
      actor.hp = actor.maxHp;
    }
  }

  return { kingCaptured };
}

function runShopping(state, side, stats, cfg) {
  const events = [];
  const goldBefore = state.gold?.[side] ?? 0;
  let steps = 0;

  if (typeof bot.buyEmergencyDefense === 'function') {
    while (steps < cfg.shopSteps && bot.buyEmergencyDefense(state, side, events)) {
      steps += 1;
      stats.bySide[side].emergencyDefBuys += 1;
    }
  }
  while (steps < cfg.shopSteps && bot.runBotShopping(state, side, events)) {
    steps += 1;
    stats.bySide[side].shopBuys += 1;
  }

  const mineCost = engine.UPGRADE_COSTS?.mine?.cost ?? 25;
  if (
    typeof bot.chooseBotMinePlacement === 'function' &&
    (state.gold?.[side] ?? 0) >= mineCost &&
    Math.random() < cfg.mineProb
  ) {
    const spot = bot.chooseBotMinePlacement(state, side);
    if (spot && !state.board[spot.r]?.[spot.c]) {
      state.gold[side] -= mineCost;
      state.mines = state.mines || [];
      state.mines.push({ r: spot.r, c: spot.c, owner: side });
      stats.bySide[side].minesPlaced += 1;
    }
  }

  const goldAfter = state.gold?.[side] ?? 0;
  stats.bySide[side].goldSpent += Math.max(0, goldBefore - goldAfter);
}

function pickMoveWithEpsilon(state, side, cfg) {
  if (Math.random() < cfg.epsilon) {
    const candidates = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board?.[r]?.[c];
        if (!p || p.color !== side) continue;
        for (const move of engine.getValidMoves(state, p)) {
          candidates.push({ piece: p, move });
        }
      }
    }
    if (candidates.length) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
  }
  return callBotMoveWithBudget(state, side, cfg.budgetMs);
}

function runBench(cfg) {
  const t0 = Date.now();
  const stats = {
    games: cfg.games,
    maxTurns: cfg.maxTurns,
    budgetMs: cfg.budgetMs,
    wins: { white: 0, black: 0, draw: 0 },
    totalTurns: 0,
    totalPlies: 0,
    earlyQueenFlankThreats: 0,
    ignoredLethalThreats: 0,
    bySide: {
      white: {
        lossesByType: {},
        blunderCounters: 0,
        mineHits: 0,
        minesPlaced: 0,
        shopBuys: 0,
        emergencyDefBuys: 0,
        goldSpent: 0
      },
      black: {
        lossesByType: {},
        blunderCounters: 0,
        mineHits: 0,
        minesPlaced: 0,
        shopBuys: 0,
        emergencyDefBuys: 0,
        goldSpent: 0
      }
    }
  };

  for (let g = 0; g < cfg.games; g++) {
    const gameStart = Date.now();
    bot.resetBotMemory?.();
    const state = createHeadlessState();
    state.turn = 'white';
    state.turnNumber = 1;
    state.mines = state.mines || [];

    let winner = null;
    let turns = 0;
    let plies = 0;

    for (let ply = 0; ply < cfg.maxTurns * 2; ply++) {
      plies = ply + 1;
      const side = state.turn;
      turns = state.turnNumber || Math.floor(ply / 2) + 1;

      const preThreat = countThreatPenalty(state, side);
      if (turns <= 6 && preThreat.queenThreat) stats.earlyQueenFlankThreats += 1;

      runShopping(state, side, stats, cfg);

      const choice = pickMoveWithEpsilon(state, side, cfg);
      if (!choice) {
        winner = enemyOf(side);
        break;
      }

      const { kingCaptured } = applyHeadlessMove(state, choice.piece, choice.move, stats, side);
      if (kingCaptured) {
        winner = enemyOf(kingCaptured);
        break;
      }

      const postThreat = countThreatPenalty(state, side);
      if (postThreat.lethalCount > 0) stats.ignoredLethalThreats += 1;

      const king = findKing(state, side);
      if (!king) {
        winner = enemyOf(side);
        break;
      }

      state.turn = enemyOf(side);
      if (state.turn === 'white') {
        state.turnNumber = (state.turnNumber || 1) + 1;
        const income = engine.ECONOMY?.turnIncome ?? 10;
        state.gold.white = (state.gold.white ?? 0) + income;
        state.gold.black = (state.gold.black ?? 0) + income;
      }
    }

    if (!winner) stats.wins.draw += 1;
    else stats.wins[winner] += 1;
    stats.totalTurns += turns;
    stats.totalPlies += plies;

    if ((g + 1) % cfg.progressEvery === 0 || g === cfg.games - 1) {
      const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
      const gameSec = ((Date.now() - gameStart) / 1000).toFixed(2);
      const avgGameSec = ((Date.now() - t0) / (g + 1) / 1000).toFixed(2);
      console.error(
        `[bench] ${g + 1}/${cfg.games} | winner=${winner || 'draw'} | turns=${turns} | game=${gameSec}s | avg=${avgGameSec}s | elapsed=${totalSec}s`
      );
    }
  }

  const elapsedMs = Date.now() - t0;
  const report = {
    elapsedSec: Number((elapsedMs / 1000).toFixed(2)),
    avgGameSec: Number((elapsedMs / 1000 / Math.max(1, cfg.games)).toFixed(2)),
    avgTurns: Number((stats.totalTurns / Math.max(1, cfg.games)).toFixed(1)),
    budgetMs: cfg.budgetMs,
    wins: stats.wins,
    rates: {
      earlyQueenFlankThreatPerGame: Number((stats.earlyQueenFlankThreats / cfg.games).toFixed(2)),
      ignoredLethalThreatPerPly: Number(
        (stats.ignoredLethalThreats / Math.max(1, stats.totalPlies)).toFixed(3)
      )
    },
    bySide: stats.bySide
  };

  console.log(JSON.stringify(report, null, 2));
  if (cfg.out) {
    fs.writeFileSync(cfg.out, JSON.stringify(report, null, 2), 'utf8');
  }
}

runBench(args);
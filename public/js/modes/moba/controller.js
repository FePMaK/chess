import { HEROES_CONFIG } from './config.js';
import {
  createInitialMobaState,
  createHero,
  spawnWave,
  stepMobaTurn,
  getOccupantAt,
  isCellWalkable,
  manhattan,
  applyDamage,
  buyMobaItem
} from './engine.js';
import { renderMobaBoard, showMobaFloatingText } from './board-render.js';
import { renderMobaHud } from './hud-render.js';
import { SoundFX } from '../../sound.js';
import { formatPlayerTitle } from '../../profiles.js';

let containerEl = null;
let ctx = null;
let onlineMode = false;
let myColor = null;
let profiles = {
  white: { nick: 'Белые', country: 'INT' },
  black: { nick: 'Черные', country: 'INT' }
};

let state = createInitialMobaState();
let eventsQueue = [];

function isFlipped() {
  return onlineMode && myColor === 'black';
}

function canActNow() {
  if (!state || state.gameOver) return false;
  if (onlineMode && state.turn !== myColor) return false;
  return true;
}

function sendAction(action, endTurn = false) {
  if (!onlineMode || !ctx?.net) return;
  ctx.net.send({
    type: 'ACTION',
    action: { ...action, actorColor: state.turn, endTurn }
  });
}

function flushEvents() {
  while (eventsQueue.length) {
    const ev = eventsQueue.shift();
    showMobaFloatingText(ev.r, ev.c, ev.text, ev.color);
  }
}

function getValidTargets(hero) {
  if (!hero || hero.dead) return [];
  const targets = [];

  if (state.selectedSkill) {
    const cfg = HEROES_CONFIG[hero.heroId]?.skills?.[state.selectedSkill];
    const maxR = cfg?.range || cfg?.length || 3;
    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c < state.cols; c++) {
        if (manhattan(hero, { r, c }) <= maxR) targets.push({ r, c });
      }
    }
    return targets;
  }

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const dist = manhattan(hero, { r, c });
      const occ = getOccupantAt(state, r, c);
      if (!occ && hero.buffs.rootTurns <= 0 && dist <= hero.moveRange && isCellWalkable(state, r, c)) {
        targets.push({ r, c });
      } else if (occ && occ.color !== hero.color && dist <= hero.range) {
        targets.push({ r, c });
      }
    }
  }
  return targets;
}

function castSkill(hero, skillKey, r, c) {
  const cfg = HEROES_CONFIG[hero.heroId]?.skills?.[skillKey];
  if (!cfg) return false;
  if (skillKey === 'R' && hero.level < 3) return false;
  if ((hero.cooldowns[skillKey] || 0) > 0 || hero.mana < cfg.mana) return false;

  hero.mana -= cfg.mana;
  const cdr = hero.buffs.cdr || 0;
  hero.cooldowns[skillKey] = Math.max(1, cfg.cd - cdr);

  if (hero.heroId === 'guardian') {
    if (skillKey === 'Q' && isCellWalkable(state, r, c) && manhattan(hero, { r, c }) <= cfg.range) {
      hero.r = r;
      hero.c = c;
      aoeDamage(hero, r, c, 1, hero.atk * cfg.dmgMult);
    } else if (skillKey === 'W') {
      hero.shield += cfg.shield;
      hero.towerAggroTurns = 2;
    } else if (skillKey === 'E') {
      aoeDamage(hero, hero.r, hero.c, cfg.radius, hero.atk * cfg.dmgMult);
    } else if (skillKey === 'R') {
      hero.def += 12;
      hero.buffs.siegeTurns = cfg.duration;
    }
  } else if (hero.heroId === 'pyromancer') {
    if (skillKey === 'Q') {
      const occ = getOccupantAt(state, r, c);
      if (occ && occ.color !== hero.color) applyDamage(state, occ, hero.atk * cfg.dmgMult, hero, eventsQueue);
    } else if (skillKey === 'W') {
      lineDamage(hero, r, c, cfg.length, hero.atk * cfg.dmgMult, false);
    } else if (skillKey === 'E') {
      state.delayedZones.push({
        r,
        c,
        radius: cfg.radius,
        turnsLeft: cfg.delayTurns,
        dmg: hero.atk * cfg.dmgMult,
        ownerColor: hero.color
      });
    } else if (skillKey === 'R') {
      aoeDamage(hero, r, c, cfg.radius, hero.atk * cfg.dmgMult);
    }
  } else if (hero.heroId === 'ranger') {
    if (skillKey === 'Q') {
      lineDamage(hero, r, c, cfg.length, hero.atk * cfg.dmgMult, true);
    } else if (skillKey === 'W') {
      state.traps.push({ r, c, ownerColor: hero.color, rootTurns: cfg.rootTurns });
    } else if (skillKey === 'E' && isCellWalkable(state, r, c) && manhattan(hero, { r, c }) <= cfg.range) {
      hero.r = r;
      hero.c = c;
    } else if (skillKey === 'R') {
      aoeDamage(hero, r, c, cfg.radius, hero.atk * cfg.dmgMult);
    }
  }

  state.selectedSkill = null;
  hero.actedThisTurn = true;
  SoundFX.attack(skillKey === 'R');
  return true;
}

function aoeDamage(hero, centerR, centerC, radius, amount) {
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      if (Math.hypot(r - centerR, c - centerC) <= radius) {
        const occ = getOccupantAt(state, r, c);
        if (occ && occ.color !== hero.color) {
          applyDamage(state, occ, amount, hero, eventsQueue);
        }
      }
    }
  }
}

function lineDamage(hero, targetR, targetC, length, amount, falloff) {
  const dr = Math.sign(targetR - hero.r);
  const dc = Math.sign(targetC - hero.c);
  if (!dr && !dc) return;
  let hits = 0;
  for (let step = 1; step <= length; step++) {
    const r = hero.r + dr * step;
    const c = hero.c + dc * step;
    if (r < 0 || r >= state.rows || c < 0 || c >= state.cols) break;
    const occ = getOccupantAt(state, r, c);
    if (occ && occ.color !== hero.color) {
      const mult = falloff && hits > 0 ? 0.65 : 1;
      applyDamage(state, occ, amount * mult, hero, eventsQueue);
      hits += 1;
    }
  }
}

function handleCellClick(r, c, fromNetwork = false) {
  if (!fromNetwork && !canActNow()) return;
  const hero = state.heroes[state.turn];
  if (!hero || hero.dead) return;

  if (state.selectedSkill) {
    const skillKey = state.selectedSkill;
    if (!castSkill(hero, skillKey, r, c)) return;
    if (!fromNetwork) sendAction({ kind: 'SKILL', skillKey, r, c }, false);
    renderAll();
    return;
  }

  const occ = getOccupantAt(state, r, c);
  const dist = manhattan(hero, { r, c });

  if (occ && occ.color !== hero.color && dist <= hero.range && !hero.actedThisTurn) {
    applyDamage(state, occ, hero.atk, hero, eventsQueue);
    hero.actedThisTurn = true;
    SoundFX.attack(false);
    if (!fromNetwork) sendAction({ kind: 'ATTACK', r, c }, false);
    renderAll();
    return;
  }

  if (!occ && hero.buffs.rootTurns <= 0 && dist <= hero.moveRange && isCellWalkable(state, r, c)) {
    hero.r = r;
    hero.c = c;
    const trapIdx = state.traps.findIndex((t) => t.r === r && t.c === c && t.ownerColor !== hero.color);
    if (trapIdx !== -1) {
      const trap = state.traps[trapIdx];
      state.traps.splice(trapIdx, 1);
      hero.buffs.rootTurns = Math.max(hero.buffs.rootTurns, trap.rootTurns);
      eventsQueue.push({ r, c, text: 'ROOT!', color: '#da77f2' });
    }
    SoundFX.move(fromNetwork);
    if (!fromNetwork) sendAction({ kind: 'MOVE', r, c }, false);
    renderAll();
  }
}

function handleEndTurn(fromNetwork = false) {
  if (!fromNetwork && !canActNow()) return;
  stepMobaTurn(state, eventsQueue);
  if (!fromNetwork) sendAction({ kind: 'END_TURN' }, true);
  if (state.gameOver) {
    SoundFX.victory();
    const winnerName = formatPlayerTitle(profiles, state.winner);
    alert(`Победа: ${winnerName} — Трон уничтожен!`);
  }
  renderAll();
}

function renderAll() {
  const hero = state.heroes[onlineMode && myColor ? myColor : state.turn];
  renderMobaBoard({
    state,
    flipped: isFlipped(),
    validTargets: canActNow() ? getValidTargets(hero) : [],
    onCellClick: (r, c) => handleCellClick(r, c, false)
  });
  renderMobaHud({
    state,
    profiles,
    onlineMode,
    myColor,
    canAct: canActNow(),
    onSelectHero: (heroId) => {
      const color = onlineMode && myColor ? myColor : state.turn;
      const oldGold = state.heroes[color].gold;
      state.heroes[color] = createHero(color, heroId);
      state.heroes[color].gold = oldGold;
      sendAction({ kind: 'PICK_HERO', heroId }, false);
      renderAll();
    },
    onSelectSkill: (key) => {
      state.selectedSkill = state.selectedSkill === key ? null : key;
      renderAll();
    },
    onBuyItem: (itemId) => {
      const color = onlineMode && myColor ? myColor : state.turn;
      if (buyMobaItem(state.heroes[color], itemId)) {
        SoundFX.buy();
        sendAction({ kind: 'BUY_ITEM', itemId }, false);
        renderAll();
      }
    },
    onEndTurn: () => handleEndTurn(false)
  });
  flushEvents();
}

export const mobaMode = {
  id: 'moba',

  mount(targetContainer, context, options = {}) {
    containerEl = targetContainer;
    ctx = context;
    onlineMode = Boolean(options.onlineMode);
    myColor = options.myColor || null;
    if (options.profiles) profiles = options.profiles;

    const mobaEl =
      containerEl?.querySelector('#mobaContainer') ||
      document.getElementById('mobaContainer');

    containerEl?.classList.add('active');
    mobaEl?.classList.add('active');

    const backBtn =
      containerEl?.querySelector('#mobaBackBtn') ||
      document.getElementById('mobaBackBtn');
    if (backBtn && !backBtn.dataset.bound) {
      backBtn.dataset.bound = '1';
      backBtn.addEventListener('click', () => ctx?.backToMenu?.());
    }

    state = createInitialMobaState({
      white: options.heroId || 'pyromancer',
      black: 'guardian'
    });
    spawnWave(state);

    SoundFX.ensureCtx();
    SoundFX.preload();
    SoundFX.gameStart();
    renderAll();
  },

  unmount() {
    const mobaEl =
      containerEl?.querySelector('#mobaContainer') ||
      document.getElementById('mobaContainer');
    mobaEl?.classList.remove('active');
    containerEl?.classList.remove('active');
  },

  onNetworkMessage(msg) {
    if (msg.type !== 'OPPONENT_ACTION' || !msg.action) return;
    const a = msg.action;
    if (a.kind === 'MOVE') handleCellClick(a.r, a.c, true);
    else if (a.kind === 'ATTACK') handleCellClick(a.r, a.c, true);
    else if (a.kind === 'SKILL') {
      const hero = state.heroes[state.turn];
      state.selectedSkill = a.skillKey;
      castSkill(hero, a.skillKey, a.r, a.c);
      renderAll();
    } else if (a.kind === 'PICK_HERO') {
      const color = state.turn;
      const oldGold = state.heroes[color].gold;
      state.heroes[color] = createHero(color, a.heroId);
      state.heroes[color].gold = oldGold;
      renderAll();
    } else if (a.kind === 'BUY_ITEM') {
      buyMobaItem(state.heroes[state.turn], a.itemId);
      SoundFX.buy();
      renderAll();
    } else if (a.kind === 'END_TURN') {
      handleEndTurn(true);
    }
  },

  getHudMeta() {
    return { title: 'MOBA 1v1', supportsDraw: false };
  }
};
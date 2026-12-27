import {
    LANE_CONFIG,
    STRUCTURES_CONFIG,
    CREEP_CONFIG,
    HEROES_CONFIG,
    ITEMS_CONFIG
  } from './config.js';
  
  let entitySeq = 1;
  
  export function manhattan(a, b) {
    return Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
  }
  
  export function createHero(color, heroId = 'pyromancer') {
    const cfg = HEROES_CONFIG[heroId] || HEROES_CONFIG.pyromancer;
    const isWhite = color === 'white';
    return {
      id: `hero_${color}_${entitySeq++}`,
      kind: 'hero',
      color,
      heroId: cfg.id,
      name: cfg.name,
      r: 2,
      c: isWhite ? 1 : LANE_CONFIG.cols - 2,
      spawnR: 2,
      spawnC: isWhite ? 1 : LANE_CONFIG.cols - 2,
      hp: cfg.hp,
      maxHp: cfg.hp,
      shield: 0,
      mana: cfg.mana,
      maxMana: cfg.mana,
      atk: cfg.atk,
      def: cfg.def,
      range: cfg.range,
      moveRange: cfg.moveRange,
      level: 1,
      xp: 0,
      gold: 160,
      items: [],
      cooldowns: { Q: 0, W: 0, E: 0, R: 0 },
      buffs: { siegeTurns: 0, rootTurns: 0, lifesteal: 0, towerDmg: 0, cdr: 0 },
      dead: false,
      respawnIn: 0,
      actedThisTurn: false,
      towerAggroTurns: 0
    };
  }
  
  function createStructures() {
    const lastCol = LANE_CONFIG.cols - 1;
    return [
      { id: 'nexus_white', kind: 'nexus', color: 'white', name: 'Трон', r: 2, c: 0, ...STRUCTURES_CONFIG.nexus, maxHp: STRUCTURES_CONFIG.nexus.hp },
      { id: 't_w_inner', kind: 'tower', tier: 'inner', color: 'white', name: 'Башня Т2', r: 2, c: 3, ...STRUCTURES_CONFIG.innerTower, maxHp: STRUCTURES_CONFIG.innerTower.hp },
      { id: 't_w_outer', kind: 'tower', tier: 'outer', color: 'white', name: 'Башня Т1', r: 2, c: 6, ...STRUCTURES_CONFIG.outerTower, maxHp: STRUCTURES_CONFIG.outerTower.hp },
  
      { id: 't_b_outer', kind: 'tower', tier: 'outer', color: 'black', name: 'Башня Т1', r: 2, c: lastCol - 6, ...STRUCTURES_CONFIG.outerTower, maxHp: STRUCTURES_CONFIG.outerTower.hp },
      { id: 't_b_inner', kind: 'tower', tier: 'inner', color: 'black', name: 'Башня Т2', r: 2, c: lastCol - 3, ...STRUCTURES_CONFIG.innerTower, maxHp: STRUCTURES_CONFIG.innerTower.hp },
      { id: 'nexus_black', kind: 'nexus', color: 'black', name: 'Трон', r: 2, c: lastCol, ...STRUCTURES_CONFIG.nexus, maxHp: STRUCTURES_CONFIG.nexus.hp }
    ];
  }
  
  export function createInitialMobaState(selection = { white: 'pyromancer', black: 'guardian' }) {
    return {
      rows: LANE_CONFIG.rows,
      cols: LANE_CONFIG.cols,
      turn: 'white',
      turnNumber: 1,
      heroes: {
        white: createHero('white', selection.white),
        black: createHero('black', selection.black)
      },
      structures: createStructures(),
      creeps: [],
      traps: [],
      delayedZones: [],
      selectedSkill: null,
      winner: null,
      gameOver: false
    };
  }
  
  export function getOccupantAt(state, r, c) {
    if (!state) return null;
    for (const color of ['white', 'black']) {
      const h = state.heroes?.[color];
      if (h && !h.dead && h.r === r && h.c === c) return h;
    }
    const creep = state.creeps?.find((cr) => cr.hp > 0 && cr.r === r && cr.c === c);
    if (creep) return creep;
    const st = state.structures?.find((s) => s.hp > 0 && s.r === r && s.c === c);
    if (st) return st;
    return null;
  }
  
  export function isCellWalkable(state, r, c) {
    if (r < 0 || r >= state.rows || c < 0 || c >= state.cols) return false;
    return !getOccupantAt(state, r, c);
  }
  
  export function applyDamage(state, target, rawAmount, attacker = null, events = []) {
    if (!target || target.hp <= 0) return 0;
  
    let dmg = Math.max(1, Math.round(rawAmount));
    if (target.kind === 'tower' && attacker?.kind === 'hero') {
      const bonus = 1 + (attacker.buffs?.towerDmg || 0) + (attacker.buffs?.siegeTurns > 0 ? 0.8 : 0);
      dmg = Math.round(dmg * bonus);
      attacker.towerAggroTurns = LANE_CONFIG.towerAggroWindowTurns;
    }
    if (target.kind === 'hero') {
      dmg = Math.max(5, dmg - Math.floor((target.def || 0) * 0.45));
      if (target.shield > 0) {
        const absorbed = Math.min(target.shield, dmg);
        target.shield -= absorbed;
        dmg -= absorbed;
      }
    }
  
    target.hp = Math.max(0, target.hp - dmg);
    events.push({ r: target.r, c: target.c, text: `-${dmg}`, color: '#ff6b6b' });
  
    if (attacker?.kind === 'hero' && attacker.buffs?.lifesteal > 0 && target.kind !== 'tower') {
      const heal = Math.max(1, Math.round(dmg * attacker.buffs.lifesteal));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
    }
  
    if (target.hp <= 0) {
      handleEntityDeath(state, target, attacker, events);
    }
    return dmg;
  }
  
  function handleEntityDeath(state, target, killer, events) {
    if (target.kind === 'creep') {
      state.creeps = state.creeps.filter((c) => c.id !== target.id);
      if (killer?.kind === 'hero') {
        killer.gold += target.reward;
        grantHeroXp(killer, target.xp, events);
      }
      events.push({ r: target.r, c: target.c, text: `+${target.reward}g`, color: '#ffd43b' });
    } else if (target.kind === 'tower') {
      if (killer?.kind === 'hero') {
        killer.gold += target.reward;
        grantHeroXp(killer, 90, events);
      }
      events.push({ r: target.r, c: target.c, text: 'БАШНЯ ПАЛА!', color: '#ffa94d' });
    } else if (target.kind === 'nexus') {
      state.gameOver = true;
      state.winner = target.color === 'white' ? 'black' : 'white';
    } else if (target.kind === 'hero') {
      target.dead = true;
      target.respawnIn = LANE_CONFIG.heroRespawnTurns;
      if (killer?.kind === 'hero' && killer.color !== target.color) {
        killer.gold += 180;
        grantHeroXp(killer, 120, events);
      }
    }
  }
  
  export function grantHeroXp(hero, amount, events = []) {
    hero.xp += amount;
    while (hero.level < 6 && hero.xp >= hero.level * 100) {
      hero.xp -= hero.level * 100;
      hero.level += 1;
      hero.maxHp += 65;
      hero.hp = hero.maxHp;
      hero.atk += 8;
      hero.def += 2;
      events.push({ r: hero.r, c: hero.c, text: `LVL ${hero.level}!`, color: '#74c0fc' });
    }
  }
  
  export function buyMobaItem(hero, itemId) {
    const item = ITEMS_CONFIG[itemId];
    if (!item || hero.dead || hero.gold < item.cost || hero.items.includes(itemId)) return false;
    hero.gold -= item.cost;
    hero.items.push(itemId);
    const b = item.bonus;
    if (b.moveRange) hero.moveRange += b.moveRange;
    if (b.atk) hero.atk += b.atk;
    if (b.hp) {
      hero.maxHp += b.hp;
      hero.hp += b.hp;
    }
    if (b.def) hero.def += b.def;
    if (b.mana) {
      hero.maxMana += b.mana;
      hero.mana += b.mana;
    }
    if (b.cdr) hero.buffs.cdr += b.cdr;
    if (b.lifesteal) hero.buffs.lifesteal = Math.max(hero.buffs.lifesteal, b.lifesteal);
    if (b.towerDmg) hero.buffs.towerDmg += b.towerDmg;
    return true;
  }
  
  export function spawnWave(state) {
    for (const color of ['white', 'black']) {
      const dir = color === 'white' ? 1 : -1;
      const baseCol = color === 'white' ? 2 : state.cols - 3;
      const specs = [
        { type: 'melee', r: 1, c: baseCol },
        { type: 'melee', r: 3, c: baseCol },
        { type: 'ranged', r: 2, c: baseCol - dir }
      ];
      for (const s of specs) {
        if (!isCellWalkable(state, s.r, s.c)) continue;
        const cfg = CREEP_CONFIG[s.type];
        state.creeps.push({
          id: `creep_${color}_${entitySeq++}`,
          kind: 'creep',
          color,
          type: s.type,
          name: cfg.name,
          r: s.r,
          c: s.c,
          hp: cfg.hp,
          maxHp: cfg.hp,
          atk: cfg.atk,
          range: cfg.range,
          moveRange: cfg.moveRange,
          reward: cfg.reward,
          xp: cfg.xp,
          dir
        });
      }
    }
  }
  
  export function stepMobaTurn(state, events = []) {
    if (state.gameOver) return;
  
    const nextZones = [];
    for (const z of state.delayedZones) {
      z.turnsLeft -= 1;
      if (z.turnsLeft <= 0) {
        for (let r = 0; r < state.rows; r++) {
          for (let c = 0; c < state.cols; c++) {
            if (Math.hypot(r - z.r, c - z.c) <= z.radius) {
              const occ = getOccupantAt(state, r, c);
              if (occ && occ.color !== z.ownerColor) {
                applyDamage(state, occ, z.dmg, state.heroes[z.ownerColor], events);
              }
            }
          }
        }
      } else {
        nextZones.push(z);
      }
    }
    state.delayedZones = nextZones;
  
    for (const creep of [...state.creeps]) {
      if (creep.hp <= 0 || state.gameOver) continue;
      const target = findNearestEnemy(state, creep, creep.range);
      if (target) {
        applyDamage(state, target, creep.atk, creep, events);
        continue;
      }
      const nextC = creep.c + creep.dir;
      if (isCellWalkable(state, creep.r, nextC)) {
        creep.c = nextC;
      }
    }
  
    for (const st of state.structures) {
      if (st.hp <= 0 || state.gameOver) continue;
      const target = pickTowerTarget(state, st);
      if (target) {
        applyDamage(state, target, st.atk, st, events);
      }
    }
  
    for (const color of ['white', 'black']) {
      const h = state.heroes[color];
      h.actedThisTurn = false;
      h.gold += LANE_CONFIG.turnIncome;
      h.mana = Math.min(h.maxMana, h.mana + 18);
      if (h.buffs.siegeTurns > 0) h.buffs.siegeTurns -= 1;
      if (h.buffs.rootTurns > 0) h.buffs.rootTurns -= 1;
      if (h.towerAggroTurns > 0) h.towerAggroTurns -= 1;
  
      for (const k of ['Q', 'W', 'E', 'R']) {
        if (h.cooldowns[k] > 0) h.cooldowns[k] -= 1;
      }
  
      if (h.dead) {
        h.respawnIn -= 1;
        if (h.respawnIn <= 0 && isCellWalkable(state, h.spawnR, h.spawnC)) {
          h.dead = false;
          h.r = h.spawnR;
          h.c = h.spawnC;
          h.hp = h.maxHp;
          h.mana = h.maxMana;
          events.push({ r: h.r, c: h.c, text: 'RESPAWN', color: '#51cf66' });
        }
      }
    }
  
    state.turn = state.turn === 'white' ? 'black' : 'white';
    if (state.turn === 'white') {
      state.turnNumber += 1;
      if (state.turnNumber === 1 || state.turnNumber % LANE_CONFIG.waveEveryTurns === 1) {
        spawnWave(state);
      }
    }
  }
  
  function findNearestEnemy(state, unit, range) {
    const enemies = [
      ...state.creeps.filter((c) => c.hp > 0 && c.color !== unit.color),
      ...state.structures.filter((s) => s.hp > 0 && s.color !== unit.color),
      ...['white', 'black']
        .filter((col) => col !== unit.color)
        .map((col) => state.heroes[col])
        .filter((h) => h && !h.dead)
    ];
    let best = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      const d = manhattan(unit, e);
      if (d <= range && d < bestDist) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }
  
  function pickTowerTarget(state, tower) {
    const enemyColor = tower.color === 'white' ? 'black' : 'white';
    const enemyHero = state.heroes[enemyColor];
    if (enemyHero && !enemyHero.dead && enemyHero.towerAggroTurns > 0 && manhattan(tower, enemyHero) <= tower.range) {
      return enemyHero;
    }
    const creepsInRange = state.creeps
      .filter((c) => c.hp > 0 && c.color === enemyColor && manhattan(tower, c) <= tower.range)
      .sort((a, b) => manhattan(tower, a) - manhattan(tower, b));
    if (creepsInRange.length) return creepsInRange[0];
  
    if (enemyHero && !enemyHero.dead && manhattan(tower, enemyHero) <= tower.range) {
      return enemyHero;
    }
    return null;
  }
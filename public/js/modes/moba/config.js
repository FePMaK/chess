export const LANE_CONFIG = {
    rows: 5,
    cols: 21,
    waveEveryTurns: 3,
    turnIncome: 18,
    heroRespawnTurns: 3,
    towerAggroWindowTurns: 2,
    bushCells: [
      { r: 0, c: 6 }, { r: 4, c: 6 },
      { r: 0, c: 10 }, { r: 4, c: 10 },
      { r: 0, c: 14 }, { r: 4, c: 14 }
    ]
  };
  
  export const STRUCTURES_CONFIG = {
    nexus: { hp: 1400, atk: 55, range: 2, reward: 999 },
    outerTower: { hp: 520, atk: 48, range: 3, reward: 140 },
    innerTower: { hp: 680, atk: 62, range: 3, reward: 190 }
  };
  
  export const CREEP_CONFIG = {
    melee: { name: 'Крип-воин', hp: 110, atk: 16, range: 1, moveRange: 2, reward: 22, xp: 25 },
    ranged: { name: 'Крип-стрелок', hp: 75, atk: 22, range: 3, moveRange: 1, reward: 28, xp: 32 }
  };
  
  export const HEROES_CONFIG = {
    guardian: {
      id: 'guardian',
      name: 'Страж',
      role: 'Брузер / Танк',
      hp: 540,
      mana: 120,
      atk: 42,
      def: 14,
      range: 1,
      moveRange: 2,
      skills: {
        Q: { key: 'Q', name: 'Рывок', cd: 3, mana: 25, range: 3, dmgMult: 1.1 },
        W: { key: 'W', name: 'Щит бастиона', cd: 4, mana: 30, shield: 140 },
        E: { key: 'E', name: 'Удар земли', cd: 4, mana: 35, radius: 1, dmgMult: 1.25 },
        R: { key: 'R', name: 'Горн осады', cd: 6, mana: 50, duration: 3, siegeMult: 1.8 }
      }
    },
    pyromancer: {
      id: 'pyromancer',
      name: 'Пиромант',
      role: 'Маг',
      hp: 380,
      mana: 220,
      atk: 54,
      def: 6,
      range: 3,
      moveRange: 2,
      skills: {
        Q: { key: 'Q', name: 'Искра', cd: 2, mana: 25, range: 4, dmgMult: 1.35 },
        W: { key: 'W', name: 'Линия огня', cd: 3, mana: 40, length: 4, dmgMult: 1.2 },
        E: { key: 'E', name: 'Взрыв кольца', cd: 4, mana: 50, radius: 1, delayTurns: 1, dmgMult: 1.6 },
        R: { key: 'R', name: 'Метеор', cd: 6, mana: 75, range: 5, radius: 1, dmgMult: 2.1 }
      }
    },
    ranger: {
      id: 'ranger',
      name: 'Рейнджер',
      role: 'Стрелок',
      hp: 420,
      mana: 160,
      atk: 50,
      def: 9,
      range: 4,
      moveRange: 2,
      skills: {
        Q: { key: 'Q', name: 'Выстрел насквозь', cd: 2, mana: 25, length: 5, dmgMult: 1.25 },
        W: { key: 'W', name: 'Капкан', cd: 3, mana: 30, range: 3, rootTurns: 1 },
        E: { key: 'E', name: 'Перекат', cd: 3, mana: 25, range: 2 },
        R: { key: 'R', name: 'Град стрел', cd: 6, mana: 65, range: 6, radius: 1, dmgMult: 1.75 }
      }
    }
  };
  
  export const ITEMS_CONFIG = {
    boots: { id: 'boots', name: 'Сапоги', cost: 110, bonus: { moveRange: 1 } },
    blade: { id: 'blade', name: 'Клинок', cost: 130, bonus: { atk: 16 } },
    plates: { id: 'plates', name: 'Пластины', cost: 135, bonus: { hp: 140, def: 6 } },
    crystal: { id: 'crystal', name: 'Мана-кристалл', cost: 120, bonus: { mana: 60, cdr: 1 } },
    vampiric: { id: 'vampiric', name: 'Вампирик', cost: 160, bonus: { lifesteal: 0.25 } },
    siege_scroll: { id: 'siege_scroll', name: 'Свиток осады', cost: 150, bonus: { towerDmg: 0.45 } }
  };
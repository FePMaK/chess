export const CLOCK_INITIAL_MS = 10 * 60 * 1000;

export const PIECE_CONFIG = {
  king: { name: 'Король', iconW: '♔', iconB: '♚', hp: 100, atk: 12, def: 4, crit: 10, reward: 50, specs: null },
  queen: {
    name: 'Ферзь', iconW: '♕', iconB: '♛', hp: 75, atk: 24, def: 4, crit: 20, reward: 25,
    specs: {
      archmage: { id: 'archmage', name: 'Архимаг', icon: '🔮', desc: 'Игнорирует 50% DEF цели' },
      commander: { id: 'commander', name: 'Полководец', icon: '🚩', desc: '+3 ATK соседним союзникам' }
    }
  },
  rook: {
    name: 'Ладья', iconW: '♖', iconB: '♜', hp: 85, atk: 16, def: 7, crit: 10, reward: 16,
    specs: {
      ram: { id: 'ram', name: 'Таран', icon: '🪨', desc: 'Отталкивает выжившего врага' },
      fortress: { id: 'fortress', name: 'Крепость', icon: '🏰', desc: '−40% урона без движения' }
    }
  },
  bishop: {
    name: 'Слон', iconW: '♗', iconB: '♝', hp: 55, atk: 19, def: 3, crit: 22, reward: 14,
    specs: {
      battlemage: { id: 'battlemage', name: 'Боевой маг', icon: '✨', desc: 'Дальний удар по диагонали' },
      priest: { id: 'priest', name: 'Жрец', icon: '✚', desc: 'Лечит соседей на 8 HP' }
    }
  },
  knight: {
    name: 'Конь', iconW: '♘', iconB: '♞', hp: 60, atk: 18, def: 3, crit: 18, reward: 14,
    specs: {
      assassin: { id: 'assassin', name: 'Ассасин', icon: '🗡', desc: '+50% урона по одиночке' },
      paladin: { id: 'paladin', name: 'Паладин', icon: '✝', desc: 'Лечит 30% HP за убийство' }
    }
  },
  pawn: {
    name: 'Пешка', iconW: '♙', iconB: '♟', hp: 30, atk: 10, def: 2, crit: 12, reward: 6,
    specs: {
      berserk: { id: 'berserk', name: 'Берсерк', icon: '🔥', desc: '+6 ATK, −30% макс. HP' },
      shieldbearer: { id: 'shieldbearer', name: 'Щитоносец', icon: '🛡️', desc: '+5 DEF, +20 макс. HP' }
    }
  }
};

export const ARTIFACTS = {
  thorns_armor: { id: 'thorns_armor', name: 'Шипованный доспех', icon: '🦔', cost: 60, desc: 'Возвращает 35% полученного урона' },
  vampiric_amulet: { id: 'vampiric_amulet', name: 'Амулет вампиризма', icon: '🩸', cost: 80, desc: 'Лечит 30% от урона' }
};

export const UPGRADE_COSTS = {
  atk: { cost: 8, bonus: 3 },
  def: { cost: 8, bonus: 2 },
  crit: { cost: 7, bonus: 8 },
  heal: { cost: 6, amount: 22 },
  mine: { cost: 45 }
};

export const SPELL_COSTS = { lightning: 30, cry: 40, teleport: 50 };
export const ECONOMY = { startGold: 30, turnIncome: 3, hitReward: 2, veinBonus: 25, startMana: 40, maxMana: 100, manaIncome: 10 };
export const XP_THRESHOLDS = { 1: 40, 2: 100 };
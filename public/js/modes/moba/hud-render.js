import { HEROES_CONFIG, ITEMS_CONFIG } from './config.js';
import { formatPlayerTitle } from '../../profiles.js';

export function renderMobaHud({
  state,
  profiles,
  onlineMode,
  myColor,
  canAct,
  onSelectHero,
  onSelectSkill,
  onBuyItem,
  onEndTurn
}) {
  const activeColor = onlineMode && myColor ? myColor : state.turn;
  const hero = state.heroes[activeColor];
  const enemy = state.heroes[activeColor === 'white' ? 'black' : 'white'];

  const turnEl = document.getElementById('mobaTurnInfo');
  if (turnEl) {
    const turnName = formatPlayerTitle(profiles, state.turn);
    turnEl.textContent = `Ход ${state.turnNumber} · ${turnName}`;
  }

  const statsEl = document.getElementById('mobaHeroStats');
  if (statsEl && hero) {
    const status = hero.dead ? `Респавн через ${hero.respawnIn}х.` : `HP ${hero.hp}/${hero.maxHp}`;
    statsEl.textContent =
      `${hero.name} (Ур.${hero.level}) · ${status} · MP ${hero.mana}/${hero.maxMana} · ${hero.gold}g`;
  }

  const enemyEl = document.getElementById('mobaEnemyStats');
  if (enemyEl && enemy) {
    enemyEl.textContent =
      `Враг: ${enemy.name} · ${enemy.dead ? `мертв (${enemy.respawnIn}х.)` : `HP ${enemy.hp}/${enemy.maxHp}`}`;
  }

  const pickerEl = document.getElementById('mobaHeroPicker');
  if (pickerEl && hero) {
    pickerEl.innerHTML = '';
    Object.values(HEROES_CONFIG).forEach((cfg) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `moba-chip ${hero.heroId === cfg.id ? 'is-active' : ''}`;
      btn.textContent = cfg.name;
      btn.disabled = !canAct || state.turnNumber > 1;
      btn.addEventListener('click', () => onSelectHero?.(cfg.id));
      pickerEl.appendChild(btn);
    });
  }

  const skillsEl = document.getElementById('mobaSkillsBar');
  if (skillsEl && hero) {
    const cfg = HEROES_CONFIG[hero.heroId] || HEROES_CONFIG.pyromancer;
    skillsEl.innerHTML = '';
    ['Q', 'W', 'E', 'R'].forEach((key) => {
      const sk = cfg.skills[key];
      const cd = hero.cooldowns[key] || 0;
      const lockedByLevel = key === 'R' && hero.level < 3;
      const noMana = hero.mana < sk.mana;
      const isSelected = state.selectedSkill === key;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `moba-skill-btn ${isSelected ? 'is-selected' : ''}`;
      btn.disabled = !canAct || hero.dead || cd > 0 || lockedByLevel || noMana;
      btn.textContent = lockedByLevel
        ? `${key} · Ур.3`
        : cd > 0
          ? `${key} (${cd})`
          : `${key} · ${sk.name} (${sk.mana})`;
      btn.addEventListener('click', () => onSelectSkill?.(key));
      skillsEl.appendChild(btn);
    });
  }

  const shopEl = document.getElementById('mobaShopBar');
  if (shopEl && hero) {
    shopEl.innerHTML = '';
    Object.values(ITEMS_CONFIG).forEach((item) => {
      const owned = hero.items.includes(item.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'moba-item-btn';
      btn.disabled = !canAct || hero.dead || owned || hero.gold < item.cost;
      btn.textContent = owned ? `${item.name} ✓` : `${item.name} (${item.cost}g)`;
      btn.addEventListener('click', () => onBuyItem?.(item.id));
      shopEl.appendChild(btn);
    });
  }

  const endBtn = document.getElementById('mobaEndTurnBtn');
  if (endBtn) endBtn.disabled = !canAct;
}
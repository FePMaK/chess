import { XP_THRESHOLDS } from './config.js';
import {
  colorName,
  getEffectiveAtk,
  UPGRADE_COSTS,
  ARTIFACTS,
  PIECE_CONFIG
} from './engine.js';
import { renderPieceSvg } from './pieces-svg.js';
import { COUNTRY_FLAGS, formatPlayerTitle } from '../../profiles.js';

export function formatClock(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function clearLog() {
  const logEl = document.getElementById('battleLog');
  if (logEl) logEl.innerHTML = '';
}

export function addLog(text, type = 'move') {
  const logEl = document.getElementById('battleLog');
  if (!logEl) return;
  const entry = document.createElement('div');
  entry.className = `log-entry log-${type}`;
  entry.textContent = text;
  logEl.prepend(entry);
}

export function setModalOpen(id, open) {
  const el = document.getElementById(id);
  if (el) el.classList.toggle('open', Boolean(open));
}

export function setVictoryContent(title, desc) {
  const t = document.getElementById('victoryTitle');
  const d = document.getElementById('victoryDesc');
  if (t) t.textContent = title;
  if (d) d.textContent = desc;
}

export function updateStatusBadges({ onlineMode, myColor, turnNumber }) {
  const roleBadge = document.getElementById('roleBadge');
  if (roleBadge) {
    roleBadge.textContent =
      onlineMode && myColor
        ? `Вы: ${myColor === 'white' ? 'Белые' : 'Черные'}`
        : `Hot-Seat · ${turnNumber} х.`;
  }

  const zoneEl = document.getElementById('zoneWarning');
  if (zoneEl) {
    if (turnNumber >= 35) zoneEl.textContent = '🔥 2-й периметр (15)';
    else if (turnNumber >= 25) zoneEl.textContent = '🔥 1-й периметр (15)';
    else zoneEl.textContent = `Зона: ${25 - turnNumber} х.`;
  }
}

export function updateTargetingBanner(targeting) {
  const banner = document.getElementById('targetingBanner');
  if (!banner) return;
  if (!targeting) {
    banner.style.display = 'none';
    return;
  }
  banner.style.display = 'flex';
  const labels = {
    mine: 'Выберите клетку для мины'
  };
  const textEl = document.getElementById('targetingText');
  if (textEl) textEl.textContent = labels[targeting] || '';
}

export function renderPlayerBars({ profiles, gold, flipped }) {
  const topColor = flipped ? 'white' : 'black';
  const bottomColor = flipped ? 'black' : 'white';

  for (const [prefix, color] of [
    ['top', topColor],
    ['bottom', bottomColor]
  ]) {
    const prof = profiles[color] || { nick: colorName(color), country: 'INT' };
    const flag = COUNTRY_FLAGS[prof.country] || '🌐';
    const nameEl = document.getElementById(`${prefix}Name`);
    const countryEl = document.getElementById(`${prefix}Country`);
    const goldEl = document.getElementById(`${prefix}Gold`);
    if (nameEl) nameEl.textContent = prof.nick;
    if (countryEl) countryEl.textContent = flag;
    if (goldEl) goldEl.textContent = `${gold[color]} 🪙`;
  }
}

export function renderClocks({ clocks, turn, gameOver, flipped }) {
  const topColor = flipped ? 'white' : 'black';
  const bottomColor = flipped ? 'black' : 'white';

  const applySide = (prefix, color) => {
    const box = document.getElementById(`${prefix}Clock`);
    const textEl = document.getElementById(`${prefix}ClockText`);
    const ms = clocks[color] ?? 0;
    const isActive = turn === color && !gameOver;
    const isLow = ms <= 30_000;

    if (box) {
      box.classList.toggle('active', isActive);
      box.classList.toggle('low-time', isLow);
    }
    if (textEl) {
      textEl.textContent = formatClock(ms);
    } else if (box) {
      box.textContent = formatClock(ms);
    }
  };

  applySide('top', topColor);
  applySide('bottom', bottomColor);
}

export function renderMovesList(moveHistory) {
  const el = document.getElementById('movesList');
  if (!el) return;
  el.innerHTML = moveHistory
    .map(
      (m) => `
    <div class="move-row">
      <span class="move-num">${m.num}.</span>
      <span class="move-san">${m.white}</span>
      <span class="move-san">${m.black}</span>
    </div>
  `
    )
    .join('');
  el.scrollTop = el.scrollHeight;
}

export function renderInspector({
  gameState,
  profiles,
  onlineMode,
  myColor,
  canAct,
  onSelectSpec,
  onBuyUpgrade
}) {
  const container = document.getElementById('inspectorContent');
  if (!container) return;

  if (!gameState.selected) {
    container.innerHTML = `<div class="item-desc" style="padding:10px 2px;">Выберите фигуру на доске, чтобы посмотреть характеристики и открыть прокачку.</div>`;
    return;
  }

  const p = gameState.board[gameState.selected.r]?.[gameState.selected.c];
  if (!p) return;

  const cfg = PIECE_CONFIG[p.type];
  const isMine = p.color === gameState.turn && (!onlineMode || p.color === myColor);
  const myGold = gameState.gold[gameState.turn];
  const nextXp = p.level < 3 ? XP_THRESHOLDS[p.level] : p.xp;
  const specInfo = p.spec && cfg.specs ? cfg.specs[p.spec] : null;
  const artInfo = p.artifact ? ARTIFACTS[p.artifact] : null;
  const u = p.upgrades || { atk: 0, def: 0, crit: 0 };

  let html = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
      <div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        ${renderPieceSvg(p.type, p.color, 'piece-svg')}
      </div>
      <div>
        <div class="item-title">${formatPlayerTitle(profiles, p.color)} · ${cfg.name} (Ур. ${p.level}${specInfo ? `, ${specInfo.name}` : ''})</div>
        <div class="item-desc">XP: ${p.level >= 3 ? 'MAX' : `${p.xp}/${nextXp}`} · Награда: ${cfg.reward} 🪙</div>
      </div>
    </div>
    <div class="stats-grid">
      <div class="stat-box"><div class="item-desc">HP</div><b>${p.hp}/${p.maxHp}</b></div>
      <div class="stat-box"><div class="item-desc">ATK</div><b>${getEffectiveAtk(gameState, p)}</b></div>
      <div class="stat-box"><div class="item-desc">DEF</div><b>${p.def}</b></div>
      <div class="stat-box"><div class="item-desc">CRIT</div><b>${p.crit}%</b></div>
    </div>
    <div class="item-desc" style="margin-bottom:6px;">Артефакт: ${artInfo ? `${artInfo.icon} ${artInfo.name}` : 'нет'}</div>
  `;

  if (isMine && canAct) {
    if (p.level >= 2 && !p.spec && cfg.specs) {
      const entries = Object.values(cfg.specs);
      html += `
        <div class="action-row" style="margin-bottom:6px;">
          <button type="button" data-spec="${entries[0].id}">${entries[0].icon} ${entries[0].name}</button>
          <button type="button" data-spec="${entries[1].id}">${entries[1].icon} ${entries[1].name}</button>
        </div>
      `;
    }
    html += `
      <div class="shop-list">
        <button type="button" class="shop-btn" data-upgrade="atk" ${myGold < UPGRADE_COSTS.atk.cost ? 'disabled' : ''}><div><div class="item-title">⚔️ Заточка (ур. ${u.atk})</div><div class="item-desc">+${UPGRADE_COSTS.atk.bonus} ATK</div></div><span class="item-meta">${UPGRADE_COSTS.atk.cost} 🪙</span></button>
        <button type="button" class="shop-btn" data-upgrade="def" ${myGold < UPGRADE_COSTS.def.cost ? 'disabled' : ''}><div><div class="item-title">🛡️ Броня (ур. ${u.def})</div><div class="item-desc">+${UPGRADE_COSTS.def.bonus} DEF</div></div><span class="item-meta">${UPGRADE_COSTS.def.cost} 🪙</span></button>
        <button type="button" class="shop-btn" data-upgrade="crit" ${myGold < UPGRADE_COSTS.crit.cost || p.crit >= 100 ? 'disabled' : ''}><div><div class="item-title">🎯 Крит (ур. ${u.crit})</div><div class="item-desc">+${UPGRADE_COSTS.crit.bonus}% CRIT</div></div><span class="item-meta">${UPGRADE_COSTS.crit.cost} 🪙</span></button>
        <button type="button" class="shop-btn" data-upgrade="heal" ${myGold < UPGRADE_COSTS.heal.cost || p.hp >= p.maxHp ? 'disabled' : ''}><div><div class="item-title">🧪 Лечение</div><div class="item-desc">+${UPGRADE_COSTS.heal.amount} HP</div></div><span class="item-meta">${UPGRADE_COSTS.heal.cost} 🪙</span></button>
        <button type="button" class="shop-btn" data-upgrade="mine" ${myGold < UPGRADE_COSTS.mine.cost ? 'disabled' : ''}><div><div class="item-title">💣 Мина</div><div class="item-desc">25 ур. + стоп-ход</div></div><span class="item-meta">${UPGRADE_COSTS.mine.cost} 🪙</span></button>
        ${Object.values(ARTIFACTS)
          .map(
            (a) => `
          <button type="button" class="shop-btn" data-upgrade="${a.id}" ${p.artifact || myGold < a.cost ? 'disabled' : ''}>
            <div><div class="item-title">${a.icon} ${a.name}</div><div class="item-desc">${a.desc}</div></div>
            <span class="item-meta">${p.artifact === a.id ? '✔' : `${a.cost} 🪙`}</span>
          </button>
        `
          )
          .join('')}
      </div>
    `;
  }

  container.innerHTML = html;

  container.querySelectorAll('[data-spec]').forEach((btn) => {
    btn.addEventListener('click', () => onSelectSpec?.(btn.dataset.spec));
  });
  container.querySelectorAll('[data-upgrade]').forEach((btn) => {
    btn.addEventListener('click', () => onBuyUpgrade?.(btn.dataset.upgrade));
  });
}
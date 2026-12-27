import { LANE_CONFIG } from './config.js';
import { getOccupantAt } from './engine.js';

export function showMobaFloatingText(r, c, text, color = '#ffd43b') {
  const cell = document.querySelector(`#mobaLane .moba-cell[data-r="${r}"][data-c="${c}"]`);
  if (!cell) return;
  const el = document.createElement('div');
  el.className = 'moba-floating-text';
  el.textContent = text;
  el.style.color = color;
  cell.appendChild(el);
  setTimeout(() => el.remove(), 950);
}

export function renderMobaBoard({
  state,
  flipped = false,
  validTargets = [],
  onCellClick
}) {
  const laneEl = document.getElementById('mobaLane');
  if (!laneEl || !state) return;

  laneEl.style.setProperty('--moba-cols', String(state.cols));
  laneEl.style.setProperty('--moba-rows', String(state.rows));
  laneEl.innerHTML = '';

  const targetSet = new Set(validTargets.map((t) => `${t.r},${t.c}`));
  const bushSet = new Set(LANE_CONFIG.bushCells.map((b) => `${b.r},${b.c}`));
  const trapSet = new Set((state.traps || []).map((t) => `${t.r},${t.c}`));
  const zoneMap = new Map((state.delayedZones || []).map((z) => [`${z.r},${z.c}`, z]));

  for (let vr = 0; vr < state.rows; vr++) {
    for (let vc = 0; vc < state.cols; vc++) {
      const r = flipped ? state.rows - 1 - vr : vr;
      const c = flipped ? state.cols - 1 - vc : vc;

      const cell = document.createElement('div');
      cell.className = 'moba-cell';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      if (bushSet.has(`${r},${c}`)) cell.classList.add('is-bush');
      if (targetSet.has(`${r},${c}`)) cell.classList.add('is-target');
      if (trapSet.has(`${r},${c}`)) cell.classList.add('is-trap');

      const zone = zoneMap.get(`${r},${c}`);
      if (zone) {
        cell.classList.add('is-zone');
        const zTag = document.createElement('span');
        zTag.className = 'moba-zone-badge';
        zTag.textContent = `💥${zone.turnsLeft}`;
        cell.appendChild(zTag);
      }

      const occ = getOccupantAt(state, r, c);
      if (occ) {
        const unit = document.createElement('div');
        unit.className = `moba-unit kind-${occ.kind} side-${occ.color}`;
        if (occ.kind === 'hero' && occ.towerAggroTurns > 0) {
          unit.classList.add('is-aggro');
        }

        const icon = document.createElement('div');
        icon.className = 'moba-unit-icon';
        if (occ.kind === 'nexus') icon.textContent = '🏛️';
        else if (occ.kind === 'tower') icon.textContent = '🗼';
        else if (occ.kind === 'hero') {
          icon.textContent =
            occ.heroId === 'guardian' ? '🛡️' : occ.heroId === 'ranger' ? '🏹' : '🔥';
        } else {
          icon.textContent = occ.type === 'ranged' ? '➶' : '⚔️';
        }
        unit.appendChild(icon);

        const pct = Math.max(0, Math.min(100, (occ.hp / Math.max(1, occ.maxHp)) * 100));
        const hpWrap = document.createElement('div');
        hpWrap.className = 'moba-hp';
        const hpFill = document.createElement('div');
        hpFill.className = 'moba-hp-fill';
        hpFill.style.width = `${pct}%`;
        hpWrap.appendChild(hpFill);
        unit.appendChild(hpWrap);

        cell.appendChild(unit);
      }

      cell.addEventListener('click', () => onCellClick?.(r, c));
      laneEl.appendChild(cell);
    }
  }
}
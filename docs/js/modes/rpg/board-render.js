import {
  isGoldVein,
  isHealAltar,
  isFireCell,
  PIECE_CONFIG
} from './engine.js';
import { renderPieceSvg } from './pieces-svg.js';

export function showFloatingText(r, c, text, color, isCrit = false) {
  const cellEl = document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  if (!cellEl) return;
  const ft = document.createElement('div');
  ft.className = isCrit ? 'floating-text is-crit' : 'floating-text';
  ft.textContent = text;
  ft.style.color = color;
  cellEl.appendChild(ft);
  setTimeout(() => ft.remove(), 1000);
}

export function shakeCell(r, c) {
  const cellEl = document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  const pieceEl = cellEl?.querySelector('.piece');
  if (!pieceEl) return;
  pieceEl.classList.remove('shake');
  void pieceEl.offsetWidth;
  pieceEl.classList.add('shake');
}

export function triggerCritEffect(r, c) {
  const cellEl = document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  if (!cellEl) return;

  cellEl.classList.remove('crit-flash');
  void cellEl.offsetWidth;
  cellEl.classList.add('crit-flash');
  setTimeout(() => cellEl.classList.remove('crit-flash'), 480);

  const pieceEl = cellEl.querySelector('.piece');
  if (pieceEl) {
    pieceEl.classList.remove('crit-hit');
    void pieceEl.offsetWidth;
    pieceEl.classList.add('crit-hit');
    setTimeout(() => pieceEl.classList.remove('crit-hit'), 480);
  }

  const burst = document.createElement('div');
  burst.className = 'crit-burst';
  cellEl.appendChild(burst);
  setTimeout(() => burst.remove(), 450);
}

function getCellCenterOffset(boardRect, r, c, flipped) {
  const vr = flipped ? 7 - r : r;
  const vc = flipped ? 7 - c : c;
  const cellW = boardRect.width / 8;
  const cellH = boardRect.height / 8;
  return {
    x: vc * cellW,
    y: vr * cellH,
    w: cellW,
    h: cellH
  };
}

export function animatePieceMove({
  piece,
  fromR,
  fromC,
  toR,
  toC,
  flipped,
  uiMode,
  extraHiddenCells = [],
  rerenderBoard,
  done
}) {
  const boardEl = document.getElementById('board');
  const animLayer = document.getElementById('animLayer');
  if (!boardEl || !animLayer || !piece) {
    done();
    return;
  }

  const boardRect = boardEl.getBoundingClientRect();
  if (!boardRect.width || !boardRect.height) {
    done();
    return;
  }

  const start = getCellCenterOffset(boardRect, fromR, fromC, flipped);
  const end = getCellCenterOffset(boardRect, toR, toC, flipped);
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const cellSize = boardRect.width / 8;
  const duration = Math.min(240, Math.max(130, Math.round((dist / cellSize) * 48)));

  const prevAnimating = Boolean(uiMode.isAnimating);
  const prevHiddenCells = uiMode.hiddenCells;

  uiMode.isAnimating = true;
  uiMode.hiddenCells = [{ r: fromR, c: fromC }, ...extraHiddenCells];
  rerenderBoard?.();

  const el = document.createElement('div');
  el.className = `flying-piece piece ${piece.color}`;
  el.style.width = `${start.w}px`;
  el.style.height = `${start.h}px`;
  el.style.transition = 'none';
  el.style.transform = `translate3d(${start.x}px, ${start.y}px, 0)`;
  el.innerHTML = renderPieceSvg(piece.type, piece.color, 'piece-img');
  animLayer.appendChild(el);

  void el.offsetWidth;

  el.style.transition = `transform ${duration}ms cubic-bezier(0.2, 0.85, 0.3, 1)`;
  el.style.transform = `translate3d(${end.x}px, ${end.y}px, 0)`;

  let finished = false;
  let timerId = null;

  const onTransitionEnd = (e) => {
    if (e.target === el && e.propertyName === 'transform') {
      cleanup();
    }
  };

  const cleanup = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timerId);
    el.removeEventListener('transitionend', onTransitionEnd);
    el.remove();
    uiMode.isAnimating = prevAnimating;
    uiMode.hiddenCells = prevHiddenCells || null;
    uiMode.hiddenCell = null;
    done();
  };

  el.addEventListener('transitionend', onTransitionEnd);
  timerId = setTimeout(cleanup, duration + 140);
}

export function renderBoard({
  gameState,
  uiMode,
  lastMove,
  flipped,
  combatPreviews = {},
  onCellClick
}) {
  const boardEl = document.getElementById('board');
  if (!boardEl) return;
  boardEl.innerHTML = '';

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  for (let vr = 0; vr < 8; vr++) {
    for (let vc = 0; vc < 8; vc++) {
      const r = flipped ? 7 - vr : vr;
      const c = flipped ? 7 - vc : vc;

      const cell = document.createElement('div');
      cell.className = `cell ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
      cell.dataset.r = r;
      cell.dataset.c = c;

      if (
        lastMove &&
        ((lastMove.fromR === r && lastMove.fromC === c) ||
          (lastMove.toR === r && lastMove.toC === c))
      ) {
        cell.classList.add('last-move');
      }
      if (isFireCell(r, c, gameState.turnNumber)) {
        cell.classList.add('fire-zone');
      }

      const mine = gameState.mines.find((m) => m.r === r && m.c === c);
      if (mine) {
        cell.classList.add('mine-visible');
      }

      if (gameState.selected && gameState.selected.r === r && gameState.selected.c === c) {
        cell.classList.add('selected');
      }
      if (
        uiMode.teleportSource &&
        uiMode.teleportSource.r === r &&
        uiMode.teleportSource.c === c
      ) {
        cell.classList.add('selected');
      }

      const hint = gameState.validMoves.find((m) => m.r === r && m.c === c);
      if (hint) {
        cell.classList.add(hint.isAttack ? 'valid-attack' : 'valid-move');
      }

      const p = gameState.board[r][c];
      if (uiMode.targeting === 'mine' && !p && !mine) {
        cell.classList.add('mine-visible');
      }

      let tag = '';
      let tagCls = '';
      if (mine && !p) {
        tag = '💣';
        tagCls = 'mine-tag';
      } else if (isGoldVein(r, c)) {
        tag = '🪙';
        tagCls = 'gold-tag';
      } else if (isHealAltar(r, c)) {
        tag = '💚';
        tagCls = 'heal-tag';
      }
      if (tag) {
        const tEl = document.createElement('span');
        tEl.className = `tile-tag ${tagCls}`;
        tEl.textContent = tag;
        cell.appendChild(tEl);
      }

      if (vc === 0) {
        const rank = document.createElement('span');
        rank.className = 'coord-rank';
        rank.textContent = 8 - r;
        cell.appendChild(rank);
      }
      if (vr === 7) {
        const file = document.createElement('span');
        file.className = 'coord-file';
        file.textContent = files[c];
        cell.appendChild(file);
      }

      if (p) {
        const cfg = PIECE_CONFIG[p.type] || {};
        const isHiddenAnim =
        uiMode.isAnimating &&
        ((uiMode.hiddenCells &&
          uiMode.hiddenCells.some((cell) => cell.r === r && cell.c === c)) ||
          (uiMode.hiddenCell &&
            uiMode.hiddenCell.r === r &&
            uiMode.hiddenCell.c === c));

        const pEl = document.createElement('div');
        pEl.className = `piece ${p.color}${isHiddenAnim ? ' hidden-anim' : ''}`;
        pEl.insertAdjacentHTML('afterbegin', renderPieceSvg(p.type, p.color, 'piece-img'));

        const badges = document.createElement('div');
        badges.className = 'piece-badges';
        if (p.level > 1) {
          const lvl = document.createElement('span');
          lvl.className = 'badge-lvl';
          lvl.textContent = `Ур.${p.level}`;
          badges.appendChild(lvl);
        }
        if (p.spec && cfg.specs && cfg.specs[p.spec]) {
          const sp = document.createElement('span');
          sp.className = 'badge-spec';
          sp.textContent = cfg.specs[p.spec].icon;
          badges.appendChild(sp);
        }
        pEl.appendChild(badges);

        const u = p.upgrades || { atk: 0, def: 0, crit: 0 };
        const chips = [];
        if (u.atk > 0) chips.push(`⚔️${u.atk}`);
        if (u.def > 0) chips.push(`🛡️${u.def}`);
        if (u.crit > 0) chips.push(`🎯${u.crit}`);
        if (chips.length) {
          const upgEl = document.createElement('div');
          upgEl.className = 'piece-upgrades';
          for (const ch of chips) {
            const chipEl = document.createElement('span');
            chipEl.className = 'upg-chip';
            chipEl.textContent = ch;
            upgEl.appendChild(chipEl);
          }
          pEl.appendChild(upgEl);
        }

        const safeMaxHp = Math.max(1, Number(p.maxHp) || 1);
        const safeHp = Math.max(0, Math.min(safeMaxHp, Number(p.hp) || 0));
        const hpPct = (safeHp / safeMaxHp) * 100;

        const hpBar = document.createElement('div');
        hpBar.className = 'hp-bar-container';

        const hpTrack = document.createElement('div');
        hpTrack.className = 'hp-bar-track';

        const hpFill = document.createElement('div');
        hpFill.className = 'hp-bar-fill';
        hpFill.style.setProperty('--hp-pct', `${hpPct}%`);
        if (hpPct <= 25) hpFill.classList.add('hp-crit');
        else if (hpPct <= 55) hpFill.classList.add('hp-warn');
        hpTrack.appendChild(hpFill);

        const preview = combatPreviews?.[`${r},${c}`];
        if (preview) {
          const dmgVal = Number(preview.dmg) || 0;
          const dmgPct = Math.min(hpPct, (dmgVal / safeMaxHp) * 100);
          const ghost = document.createElement('div');
          const isCounter = preview.kind === 'counter';
          const isLethal = Boolean(preview.isLethal || dmgVal >= safeHp);
          ghost.className = [
            isCounter ? 'hp-preview-counter' : 'hp-preview-dmg',
            isLethal ? 'hp-preview-lethal' : ''
          ]
            .filter(Boolean)
            .join(' ');
          ghost.style.left = `${Math.max(0, hpPct - dmgPct)}%`;
          ghost.style.width = `${dmgPct}%`;
          hpTrack.appendChild(ghost);
        }

        hpBar.appendChild(hpTrack);
        pEl.appendChild(hpBar);

        cell.appendChild(pEl);
      }

      cell.addEventListener('click', () => onCellClick?.(r, c));
      boardEl.appendChild(cell);
    }
  }
}
import { CLOCK_INITIAL_MS, XP_THRESHOLDS } from './config.js';
import { SoundFX } from './sound.js';
import { NetworkClient } from './network.js';
import { renderPieceSvg } from './pieces-svg.js';
import {
    createInitialState, colorName, isGoldVein, isHealAltar, getFireDamage, isFireCell,
    getEffectiveAtk, hasAdjacentAlly, getValidMoves, grantXp, applyUpgrade,
    UPGRADE_COSTS, ARTIFACTS, PIECE_CONFIG, ECONOMY
} from './engine.js';

const COUNTRY_FLAGS = {
    RU: '🇷🇺',
    KZ: '🇰🇿',
    BY: '🇧🇾',
    UA: '🇺🇦',
    DE: '🇩🇪',
    GB: '🇬🇧',
    US: '🇺🇸',
    INT: '🌐'
};

let onlineMode = false;
let myColor = null;
let gameState = createInitialState();
let uiMode = { targeting: null, teleportSource: null, isAnimating: false,  };
let clocks = { white: CLOCK_INITIAL_MS, black: CLOCK_INITIAL_MS };
let clockTimer = null;
let moveHistory = [];
let lastMove = null;
let profiles = {
    white: { nick: 'Белые', country: 'INT' },
    black: { nick: 'Черные', country: 'INT' }
};
let opponentLeftRoom = false;

function syncRematchButtons() {
  const disabled = Boolean(onlineMode && opponentLeftRoom);
  ['playAgainBtn', 'newGameBtn', 'confirmRestartBtn'].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.disabled = disabled;
    btn.title = disabled ? 'Соперник вышел из комнаты' : '';
  });
}

function getMyProfile() {
    const savedNick = localStorage.getItem('rpg_chess_nick') || 'Игрок';
    const savedCountry = localStorage.getItem('rpg_chess_country') || 'RU';
    const nickInput = document.getElementById('nickInput');
    const countrySelect = document.getElementById('countrySelect');

    const nick = (nickInput?.value ?? savedNick).trim().slice(0, 18) || 'Игрок';
    const country = (countrySelect?.value || savedCountry).toUpperCase();

    localStorage.setItem('rpg_chess_nick', nick);
    localStorage.setItem('rpg_chess_country', country);
    return { nick, country };
}

function hydrateProfileInputs() {
    const nickInput = document.getElementById('nickInput');
    const countrySelect = document.getElementById('countrySelect');
    const savedNick = localStorage.getItem('rpg_chess_nick');
    const savedCountry = localStorage.getItem('rpg_chess_country');
    if (nickInput && savedNick) nickInput.value = savedNick;
    if (countrySelect && savedCountry && COUNTRY_FLAGS[savedCountry]) countrySelect.value = savedCountry;
}

function formatPlayerTitle(color) {
    const prof = profiles[color];
    if (prof && prof.nick) return prof.nick;
    return color === 'white' ? 'Белые' : 'Черные';
}

const net = new NetworkClient((msg) => {
  const status = document.getElementById('onlineStatus');
  if (msg.type === 'ROOM_CREATED') {
    myColor = msg.color;
    opponentLeftRoom = false;
    status.textContent = `Код: ${msg.roomId} — ждём Черных...`;
  } else if (msg.type === 'ROOM_JOINED') {
    myColor = msg.color;
    opponentLeftRoom = false;
    status.textContent = `Подключено (${msg.roomId})...`;
  } else if (msg.type === 'GAME_START') {
    onlineMode = true;
    opponentLeftRoom = false;
    if (msg.profiles) {
      profiles = {
        white: msg.profiles.white || { nick: 'Белые', country: 'INT' },
        black: msg.profiles.black || { nick: 'Черные', country: 'INT' }
      };
    }
    openGameScreen();
    syncRematchButtons();
    initGame(true);
    const me = profiles[myColor];
    addLog(`Онлайн-матч начался! Вы играете за ${myColor === 'white' ? 'Белых' : 'Черных'} (${me?.nick || ''}).`, 'spell');
  } else if (msg.type === 'OPPONENT_ACTION') {
    const a = msg.action;
    if (a.kind === 'MOVE') performMove(a.fromR, a.fromC, a.toR, a.toC, true);
    else if (a.kind === 'ATTACK') runAttackSequence(a.originR, a.originC, a.defR, a.defC, a.isRanged, a.isCrit, true);
    else if (a.kind === 'PLACE_MINE') {
      gameState.gold[a.owner] -= UPGRADE_COSTS.mine.cost;
      gameState.mines.push({ r: a.r, c: a.c, owner: a.owner });
      SoundFX.buy();
      addLog(`${colorName(a.owner)} установил мину-ловушку.`, 'upgrade');
      renderAll();
    } else if (a.kind === 'UPGRADE') {
      const ev = [];
      if (applyUpgrade(gameState, a.r, a.c, a.upgrade, ev)) {
        ev.forEach((e) => showFloatingText(e.r, e.c, e.text, e.color));
        SoundFX.buy();
        renderAll();
      }
    } else if (a.kind === 'SPEC') {
      gameState.selected = { r: a.r, c: a.c };
      selectSpec(a.specKey, true);
      gameState.selected = null;
    } else if (a.kind === 'RESTART') {
      opponentLeftRoom = false;
      syncRematchButtons();
      initGame(true);
    }
  } else if (msg.type === 'DRAW_OFFER') {
    document.getElementById('drawModal').classList.add('open');
  } else if (msg.type === 'DRAW_DECLINE') {
    addLog('Соперник отклонил предложение ничьи.', 'move');
  } else if (msg.type === 'DRAW_ACCEPT') {
    finishDraw('Соперник принял ничью.');
  } else if (msg.type === 'SURRENDER') {
    const winner = msg.from === 'white' ? 'black' : 'white';
    finishGame(winner, `${formatPlayerTitle(msg.from)} сдался.`);
  } else if (msg.type === 'TIMEOUT') {
    const winner = msg.from === 'white' ? 'black' : 'white';
    finishGame(winner, `У игрока ${formatPlayerTitle(msg.from)} закончилось время.`);
  } else if (msg.type === 'OPPONENT_FORFEIT') {
    opponentLeftRoom = true;
    syncRematchButtons();
    if (onlineMode && !gameState.gameOver) {
      const winner = msg.winner || (myColor === 'white' ? 'black' : 'white');
      const loser = msg.loser || (winner === 'white' ? 'black' : 'white');
      const loserName = formatPlayerTitle(loser);
      addLog(`${loserName} покинул партию.`, 'fire');
      finishGame(winner, `${loserName} вышел из игры (автопоражение).`);
    }
  } else if (msg.type === 'OPPONENT_LEFT') {
    opponentLeftRoom = true;
    syncRematchButtons();
    addLog('Соперник отключился от комнаты.', 'fire');
  } else if (msg.type === 'ERROR') {
    status.textContent = msg.message;
  }
});
  
  window.addEventListener('pagehide', () => {
    if (onlineMode && !gameState.gameOver) {
      net.send({ type: 'SURRENDER' });
    }
  });

function formatClock(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
}

function toCoordLabel(r, c) {
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    return `${files[c]}${8 - r}`;
}

function recordMove(color, label) {
    if (color === 'white') {
        moveHistory.push({ num: gameState.turnNumber, white: label, black: '' });
    } else {
        const last = moveHistory[moveHistory.length - 1];
        if (last && !last.black) last.black = label;
        else moveHistory.push({ num: gameState.turnNumber, white: '', black: label });
    }
}

function renderMovesList() {
    const el = document.getElementById('movesList');
    if (!el) return;
    el.innerHTML = moveHistory.map((m) => `
    <div class="move-row">
      <span class="move-num">${m.num}.</span>
      <span class="move-san">${m.white}</span>
      <span class="move-san">${m.black}</span>
    </div>
  `).join('');
    el.scrollTop = el.scrollHeight;
}

function setSpellsDrawerOpen(open) {
    const drawer = document.getElementById('spellsDrawer');
    const btn = document.getElementById('toggleSpellsBtn');
    if (drawer) drawer.style.display = open ? 'block' : 'none';
    if (btn) btn.classList.toggle('active', open);
}

function startClockLoop() {
  stopClockLoop();
  renderClocks();
  clockTimer = setInterval(() => {
    if (gameState.gameOver || uiMode.isAnimating) return;
    const activeColor = gameState.turn;
    clocks[activeColor] = Math.max(0, clocks[activeColor] - 1000);
    renderClocks();

    if (clocks[activeColor] <= 0) {
      const winner = activeColor === 'white' ? 'black' : 'white';
      if (onlineMode) net.send({ type: 'TIMEOUT', from: activeColor });
      finishGame(winner, `Время игрока ${formatPlayerTitle(activeColor)} вышло.`);
    }
  }, 1000);
}

function stopClockLoop() {
    if (clockTimer) {
        clearInterval(clockTimer);
        clockTimer = null;
    }
}

function renderClocks() {
  const flipped = isBoardFlipped();
  const topColor = flipped ? 'white' : 'black';
  const bottomColor = flipped ? 'black' : 'white';

  const topClock = document.getElementById('topClock');
  const bottomClock = document.getElementById('bottomClock');
  const topClockText = document.getElementById('topClockText');
  const bottomClockText = document.getElementById('bottomClockText');

  if (topClock) {
    topClock.classList.toggle('active', gameState?.turn === topColor && !gameState?.gameOver);
  }
  if (bottomClock) {
    bottomClock.classList.toggle('active', gameState?.turn === bottomColor && !gameState?.gameOver);
  }

  if (topClockText) {
    topClockText.textContent = formatClock(clocks[topColor]);
  } else if (topClock) {
    topClock.textContent = formatClock(clocks[topColor]);
  }

  if (bottomClockText) {
    bottomClockText.textContent = formatClock(clocks[bottomColor]);
  } else if (bottomClock) {
    bottomClock.textContent = formatClock(clocks[bottomColor]);
  }
}

function isBoardFlipped() {
    return onlineMode && myColor === 'black';
}

function toVisualCoord(r, c) {
    if (!isBoardFlipped()) return { vr: r, vc: c };
    return { vr: 7 - r, vc: 7 - c };
}

function canActNow() {
    if (gameState.gameOver || uiMode.isAnimating) return false;
    if (onlineMode && gameState.turn !== myColor) return false;
    return true;
}

function sendOnlineAction(action, endTurn = false) {
    if (!onlineMode) return;
    net.send({ type: 'ACTION', action: { ...action, endTurn } });
}

function initGame(fromNetwork = false) {
    gameState = createInitialState();
    clocks = { white: CLOCK_INITIAL_MS, black: CLOCK_INITIAL_MS };
    uiMode = { targeting: null, teleportSource: null, isAnimating: false };
    moveHistory = [];
    lastMove = null;
    document.getElementById('battleLog').innerHTML = '';
    document.getElementById('victoryModal').classList.remove('open');
    document.getElementById('drawModal').classList.remove('open');
    addLog('Битва началась! Контроль времени: 10:00.', 'move');
    if (!fromNetwork && onlineMode) sendOnlineAction({ kind: 'RESTART' }, false);
    startClockLoop();
    opponentLeftRoom = false; 
    syncRematchButtons();
    renderAll();
    SoundFX.preload();
    SoundFX.gameStart();
}

function addLog(text, type = 'move') {
    const logEl = document.getElementById('battleLog');
    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    entry.textContent = text;
    logEl.prepend(entry);
}

function showFloatingText(r, c, text, color) {
    const cellEl = document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
    if (!cellEl) return;
    const ft = document.createElement('div');
    ft.className = 'floating-text';
    ft.textContent = text;
    ft.style.color = color;
    cellEl.appendChild(ft);
    setTimeout(() => ft.remove(), 1000);
}

function shakeCell(r, c) {
    const cellEl = document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
    const pieceEl = cellEl?.querySelector('.piece');
    if (!pieceEl) return;
    pieceEl.classList.remove('shake');
    void pieceEl.offsetWidth;
    pieceEl.classList.add('shake');
}

function getCellCenterOffset(boardRect, r, c) {
    const flipped = isBoardFlipped();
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
  
  function animatePieceMove(piece, fromR, fromC, toR, toC, done) {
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
  
    const start = getCellCenterOffset(boardRect, fromR, fromC);
    const end = getCellCenterOffset(boardRect, toR, toC);
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    const cellSize = boardRect.width / 8;
    const duration = Math.min(240, Math.max(130, Math.round((dist / cellSize) * 48)));
  
    uiMode.isAnimating = true;
    uiMode.hiddenCell = { r: fromR, c: fromC };
    renderBoard();
  
    const el = document.createElement('div');
    el.className = `flying-piece piece ${piece.color}`;
    el.style.width = `${start.w}px`;
    el.style.height = `${start.h}px`;
    el.style.transition = 'none';
    el.style.transform = `translate3d(${start.x}px, ${start.y}px, 0)`;
    el.innerHTML = renderPieceSvg(piece.type, piece.color, 'piece-svg');
    animLayer.appendChild(el);
  
    // Форсим layout, чтобы старт точно зафиксировался
    void el.offsetWidth;
  
    el.style.transition = `transform ${duration}ms cubic-bezier(0.2, 0.85, 0.3, 1)`;
    el.style.transform = `translate3d(${end.x}px, ${end.y}px, 0)`;
  
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      el.remove();
      uiMode.isAnimating = false;
      uiMode.hiddenCell = null;
      done();
    };
  
    el.addEventListener('transitionend', cleanup, { once: true });
    setTimeout(cleanup, duration + 90);
  }

function handleCellClick(r, c) {
    if (!canActNow()) return;

    if (uiMode.targeting === 'mine') {
        if (!gameState.board[r][c] && !gameState.mines.some((m) => m.r === r && m.c === c)) {
            const owner = gameState.turn;
            gameState.gold[owner] -= UPGRADE_COSTS.mine.cost;
            gameState.mines.push({ r, c, owner });
            uiMode.targeting = null;
            SoundFX.buy();
            addLog(`${formatPlayerTitle(owner)} установил мину-ловушку.`, 'upgrade');
            sendOnlineAction({ kind: 'PLACE_MINE', r, c, owner }, false);
            renderAll();
        }
        return;
    }

    if (uiMode.targeting === 'lightning') {
        const target = gameState.board[r][c];
        if (target && target.color !== gameState.turn && target.type !== 'king') castLightning(r, c, false);
        return;
    }

    if (uiMode.targeting === 'teleport_first' || uiMode.targeting === 'teleport_second') {
        const p = gameState.board[r][c];
        if (p && p.color === gameState.turn && p.type !== 'king') {
            if (uiMode.targeting === 'teleport_first') {
                uiMode.teleportSource = { r, c };
                uiMode.targeting = 'teleport_second';
                renderAll();
            } else {
                const src = uiMode.teleportSource;
                if (src.r === r && src.c === c) return;
                applyTeleport(src.r, src.c, r, c, false);
            }
        }
        return;
    }

    const clickedPiece = gameState.board[r][c];
    const moveOpt = gameState.validMoves.find((m) => m.r === r && m.c === c);

    if (gameState.selected && moveOpt) {
        const attacker = gameState.board[gameState.selected.r][gameState.selected.c];
        if (moveOpt.isAttack) {
            const isCrit = Math.random() * 100 < attacker.crit;
            runAttackSequence(attacker.r, attacker.c, r, c, Boolean(moveOpt.ranged), isCrit, false);
        } else {
            performMove(attacker.r, attacker.c, r, c, false);
        }
        return;
    }

    if (clickedPiece) {
        gameState.selected = { r, c };
        gameState.validMoves = clickedPiece.color === gameState.turn ? getValidMoves(gameState, clickedPiece) : [];
    } else {
        gameState.selected = null;
        gameState.validMoves = [];
    }
    renderAll();
}


function performMove(fromR, fromC, toR, toC, fromNetwork = false) {
  const piece = gameState.board[fromR]?.[fromC];
  if (!piece) return;

  const finishMove = () => {
    const current = gameState.board[fromR]?.[fromC];
    if (!current) return;

    gameState.board[toR][toC] = current;
    gameState.board[fromR][fromC] = null;
    current.r = toR;
    current.c = toC;

    lastMove = { fromR, fromC, toR, toC };
    recordMove(current.color, toCoordLabel(toR, toC));
    gameState.movedThisTurn[current.color].add(current.id);
    SoundFX.move();

    const mineIdx = gameState.mines.findIndex(
      (m) => m.r === toR && m.c === toC && m.owner !== current.color
    );
    if (mineIdx !== -1) {
      gameState.mines.splice(mineIdx, 1);
      current.hp = Math.max(0, current.hp - 25);

      renderBoard();
      shakeCell(toR, toC);
      showFloatingText(toR, toC, '-25 💣', '#f0be43');
      SoundFX.attack(true);
      addLog(
        `Мина-ловушка! ${PIECE_CONFIG[current.type].name} получает 25 урона и теряет ход.`,
        'attack'
      );

      if (current.hp <= 0) {
        gameState.board[toR][toC] = null;
        SoundFX.kill();
        if (current.type === 'king') {
          if (!fromNetwork) sendOnlineAction({ kind: 'MOVE', fromR, fromC, toR, toC }, true);
          finishGame(current.color === 'white' ? 'black' : 'white', 'Король подорвался на мине.');
          return;
        }
      }

      if (!fromNetwork) sendOnlineAction({ kind: 'MOVE', fromR, fromC, toR, toC }, true);
      endTurn();
      return;
    }

    if (current.type === 'pawn' && (toR === 0 || toR === 7)) {
      const qCfg = PIECE_CONFIG.queen;
      current.type = 'queen';
      current.atk = Math.max(current.atk, qCfg.atk);
      current.def = Math.max(current.def, qCfg.def);
      current.maxHp = Math.max(current.maxHp, qCfg.hp);
      current.hp = current.maxHp;
      addLog(`${formatPlayerTitle(current.color)}: пешка превращается в Ферзя!`, 'upgrade');
    } else {
      addLog(
        `${formatPlayerTitle(current.color)}: ${PIECE_CONFIG[current.type].name} → ${toCoordLabel(toR, toC)}.`,
        'move'
      );
    }

    if (!fromNetwork) sendOnlineAction({ kind: 'MOVE', fromR, fromC, toR, toC }, true);
    endTurn();
  };

  animatePieceMove(piece, fromR, fromC, toR, toC, finishMove);
}

function runAttackSequence(originR, originC, defR, defC, isRanged, isCrit, fromNetwork) {
    const attacker = gameState.board[originR][originC];
    const defender = gameState.board[defR][defC];
    if (!attacker || !defender) return;

    const finishAtk = () => {
        const events = [];
        const aName = `${formatPlayerTitle(attacker.color)} (${PIECE_CONFIG[attacker.type].name})`;
        const dName = `${formatPlayerTitle(defender.color)} (${PIECE_CONFIG[defender.type].name})`;
        lastMove = { fromR: originR, fromC: originC, toR: defR, toC: defC };
        recordMove(attacker.color, `x${toCoordLabel(defR, defC)}`);
        gameState.movedThisTurn[attacker.color].add(attacker.id);

        let effDef = defender.def;
        if (attacker.type === 'queen' && attacker.spec === 'archmage') effDef = Math.floor(effDef * 0.5);

        let atkPower = getEffectiveAtk(gameState, attacker);
        if (attacker.type === 'knight' && attacker.spec === 'assassin' && !hasAdjacentAlly(gameState, defender)) {
            atkPower = Math.round(atkPower * 1.5);
        }

        const baseDmg = Math.max(1, atkPower - effDef);
        const totalDmg = isCrit ? Math.round(baseDmg * 1.5) : baseDmg;

        defender.hp -= totalDmg;
        gameState.gold[attacker.color] += ECONOMY.hitReward;
        grantXp(gameState, attacker, 15 + Math.floor(totalDmg * 0.5), events);
        events.forEach((e) => addLog(e.text, e.cls));
        SoundFX.attack(isCrit);
        shakeCell(defender.r, defender.c);
        showFloatingText(defender.r, defender.c, isCrit ? `CRIT -${totalDmg}!` : `-${totalDmg}`, isCrit ? '#f0be43' : '#ff6b6b');

        if (attacker.artifact === 'vampiric_amulet') {
            const heal = Math.max(1, Math.floor(totalDmg * 0.3));
            attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
            showFloatingText(attacker.r, attacker.c, `+${heal} 🩸`, '#20c997');
        }

        if (defender.artifact === 'thorns_armor') {
            const thorn = Math.max(1, Math.floor(totalDmg * 0.35));
            attacker.hp -= thorn;
            showFloatingText(attacker.r, attacker.c, `-${thorn} 🦔`, '#f59f00');
        }

        if (defender.hp <= 0) {
            const reward = PIECE_CONFIG[defender.type].reward;
            gameState.gold[attacker.color] += reward;
            grantXp(gameState, attacker, 35, []);
            SoundFX.kill();

            if (!isRanged) {
                gameState.board[defender.r][defender.c] = attacker;
                gameState.board[originR][originC] = null;
                attacker.r = defender.r; attacker.c = defender.c;
            } else {
                gameState.board[defender.r][defender.c] = null;
            }

            if (attacker.type === 'knight' && attacker.spec === 'paladin') {
                const heal = Math.floor(attacker.maxHp * 0.3);
                attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
            }

            addLog(`${aName} уничтожает ${dName} (${totalDmg} ур.)! (+${reward + ECONOMY.hitReward} 🪙)`, 'kill');
            if (!fromNetwork) sendOnlineAction({ kind: 'ATTACK', originR, originC, defR, defC, isRanged, isCrit }, true);

            if (defender.type === 'king') {
                finishGame(attacker.color, 'Вражеский Король пал.');
                return;
            }
            endTurn();
            return;
        }

        if (attacker.type === 'rook' && attacker.spec === 'ram') {
            const dr = Math.sign(defender.r - originR);
            const dc = Math.sign(defender.c - originC);
            const pushR = defender.r + dr, pushC = defender.c + dc;
            if (pushR >= 0 && pushR < 8 && pushC >= 0 && pushC < 8 && !gameState.board[pushR][pushC]) {
                gameState.board[pushR][pushC] = defender;
                gameState.board[defender.r][defender.c] = null;
                defender.r = pushR; defender.c = pushC;
            }
        }

        let counterDmg = Math.max(1, Math.floor(defender.atk * 0.5) - attacker.def);
        if (attacker.type === 'rook' && attacker.spec === 'fortress' && !attacker.movedLastTurn) {
            counterDmg = Math.max(1, Math.round(counterDmg * 0.6));
        }

        attacker.hp -= counterDmg;
        shakeCell(attacker.r, attacker.c);
        showFloatingText(attacker.r, attacker.c, `-${counterDmg} ↩️`, '#f59f00');
        addLog(`${aName} бьёт на ${totalDmg}${isCrit ? ' (крит)' : ''}. ${dName} отвечает на ${counterDmg}!`, 'attack');

        if (!fromNetwork) sendOnlineAction({ kind: 'ATTACK', originR, originC, defR, defC, isRanged, isCrit }, true);

        if (attacker.hp <= 0) {
            const reward = PIECE_CONFIG[attacker.type].reward;
            gameState.gold[defender.color] += reward;
            gameState.board[attacker.r][attacker.c] = null;
            SoundFX.kill();
            addLog(`${aName} погибает от ответного удара! (+${reward} 🪙)`, 'kill');
            if (attacker.type === 'king') {
                finishGame(defender.color, 'Атакующий Король пал.');
                return;
            }
        }
        endTurn();
    };

    if (isRanged) {
        finishAtk();
      } else {
        animatePieceMove(attacker, originR, originC, defR, defC, finishAtk);
      }
}

function endTurn() {
    const finishedColor = gameState.turn;

    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const p = gameState.board[r][c];
            if (!p || p.color !== finishedColor) continue;

            if (isHealAltar(r, c) && p.hp < p.maxHp) {
                const heal = Math.max(1, Math.round(p.maxHp * 0.15));
                p.hp = Math.min(p.maxHp, p.hp + heal);
                showFloatingText(r, c, `+${heal} 💚`, '#20c997');
                SoundFX.heal();
            }

            if (p.type === 'bishop' && p.spec === 'priest') {
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        if (!dr && !dc) continue;
                        const nr = r + dr, nc = c + dc;
                        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                            const ally = gameState.board[nr][nc];
                            if (ally && ally.color === finishedColor && ally.hp < ally.maxHp) {
                                ally.hp = Math.min(ally.maxHp, ally.hp + 8);
                                showFloatingText(nr, nc, '+8 ✚', '#20c997');
                            }
                        }
                    }
                }
            }

            const fireDmg = getFireDamage(gameState.turnNumber);
            if (fireDmg > 0 && isFireCell(r, c, gameState.turnNumber)) {
                p.hp -= fireDmg;
                shakeCell(r, c);
                showFloatingText(r, c, `-${fireDmg} 🔥`, '#ff6b3d');
                SoundFX.fire();
                addLog(`Огонь зоны: −${fireDmg} HP по ${PIECE_CONFIG[p.type].name}!`, 'fire');
                if (p.hp <= 0) {
                    gameState.board[r][c] = null;
                    if (p.type === 'king') {
                        finishGame(finishedColor === 'white' ? 'black' : 'white', 'Король сгорел в зоне.');
                        return;
                    }
                }
            }

            p.movedLastTurn = gameState.movedThisTurn[finishedColor].has(p.id);
            p.tempAtk = 0;
        }
    }

    gameState.selected = null;
    gameState.validMoves = [];
    uiMode.targeting = null;
    uiMode.teleportSource = null;
    gameState.spellUsedThisTurn = false;
    gameState.movedThisTurn[finishedColor].clear();
    gameState.turn = finishedColor === 'white' ? 'black' : 'white';
    if (gameState.turn === 'white') gameState.turnNumber++;

    gameState.gold[gameState.turn] += ECONOMY.turnIncome;
    gameState.mana[gameState.turn] = Math.min(ECONOMY.maxMana, gameState.mana[gameState.turn] + ECONOMY.manaIncome);

    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const p = gameState.board[r][c];
            if (p && p.color === gameState.turn && isGoldVein(r, c)) {
                gameState.gold[gameState.turn] += ECONOMY.veinBonus;
                showFloatingText(r, c, `+${ECONOMY.veinBonus} 🪙`, '#f0be43');
            }
        }
    }

    renderAll();
}

function finishGame(winner, reason) {
  if (gameState.gameOver) return;
  gameState.gameOver = true;
  gameState.winner = winner;
  stopClockLoop();
  SoundFX.victory();
  renderAll();
  syncRematchButtons();
  const prof = profiles[winner];
  const flag = COUNTRY_FLAGS[prof?.country] || '🌐';
  document.getElementById('victoryTitle').textContent = `👑 Победа: ${flag} ${formatPlayerTitle(winner)}!`;
  document.getElementById('victoryDesc').textContent = `${reason} (ход ${gameState.turnNumber}).`;
  document.getElementById('victoryModal').classList.add('open');
}

function finishDraw(reason) {
  if (gameState.gameOver) return;
  gameState.gameOver = true;
  gameState.draw = true;
  stopClockLoop();
  renderAll();
  syncRematchButtons();
  document.getElementById('victoryTitle').textContent = '🤝 Ничья';
  document.getElementById('victoryDesc').textContent = `${reason} (ход ${gameState.turnNumber}).`;
  document.getElementById('victoryModal').classList.add('open');
}

window.selectSpec = function selectSpec(specKey, fromNetwork = false) {
    if (!gameState.selected) return;
    const p = gameState.board[gameState.selected.r][gameState.selected.c];
    if (!p || p.level < 2 || p.spec) return;
    const specCfg = PIECE_CONFIG[p.type].specs[specKey];
    if (!specCfg) return;

    p.spec = specKey;
    if (specKey === 'berserk') {
        p.atk += 6;
        p.maxHp = Math.max(10, Math.round(p.maxHp * 0.7));
        p.hp = Math.min(p.hp, p.maxHp);
    } else if (specKey === 'shieldbearer') {
        p.def += 5; p.maxHp += 20; p.hp += 20;
    }
    SoundFX.buy();
    addLog(`${formatPlayerTitle(p.color)}: ${PIECE_CONFIG[p.type].name} → «${specCfg.name}».`, 'upgrade');
    if (!fromNetwork) sendOnlineAction({ kind: 'SPEC', r: p.r, c: p.c, specKey }, false);
    renderAll();
};

window.buyUpgrade = function buyUpgrade(type, fromNetwork = false) {
    if (!gameState.selected || gameState.gameOver) return;
    const p = gameState.board[gameState.selected.r][gameState.selected.c];
    if (!p) return;

    if (type === 'mine') {
        if (gameState.gold[p.color] >= UPGRADE_COSTS.mine.cost) {
            uiMode.targeting = 'mine';
            renderAll();
        }
        return;
    }

    const events = [];
    if (applyUpgrade(gameState, p.r, p.c, type, events)) {
        events.forEach((e) => showFloatingText(e.r, e.c, e.text, e.color));
        SoundFX.buy();
        if (!fromNetwork) sendOnlineAction({ kind: 'UPGRADE', r: p.r, c: p.c, upgrade: type }, false);
        renderAll();
    }
};

function renderPlayerBars() {
  const flipped = isBoardFlipped();
  const topColor = flipped ? 'white' : 'black';
  const bottomColor = flipped ? 'black' : 'white';

  for (const [prefix, color] of [['top', topColor], ['bottom', bottomColor]]) {
    const prof = profiles[color] || { nick: colorName(color), country: 'INT' };
    const flag = COUNTRY_FLAGS[prof.country] || '🌐';
    document.getElementById(`${prefix}Name`).textContent = prof.nick;
    document.getElementById(`${prefix}Country`).textContent = flag;
    document.getElementById(`${prefix}Gold`).textContent = `${gameState.gold[color]} 🪙`;
  }
}

function renderAll() {
    const roleBadge = document.getElementById('roleBadge');
    if (onlineMode && myColor) {
        roleBadge.textContent = `Вы: ${myColor === 'white' ? 'Белые' : 'Черные'}`;
    } else {
        roleBadge.textContent = `Hot-Seat · ${gameState.turnNumber} х.`;
    }

    const zoneEl = document.getElementById('zoneWarning');
    if (gameState.turnNumber >= 35) {
        zoneEl.textContent = '🔥 2-й периметр (15)';
    } else if (gameState.turnNumber >= 25) {
        zoneEl.textContent = '🔥 1-й периметр (15)';
    } else {
        zoneEl.textContent = `Зона: ${25 - gameState.turnNumber} х.`;
    }

    renderPlayerBars();
    renderMovesList();

    const banner = document.getElementById('targetingBanner');
    if (uiMode.targeting) {
        banner.style.display = 'flex';
        const labels = {
            lightning: 'Выберите врага (не Короля)',
            teleport_first: 'Выберите 1-ю свою фигуру',
            teleport_second: 'Выберите 2-ю свою фигуру',
            mine: 'Выберите клетку для мины'
        };
        document.getElementById('targetingText').textContent = labels[uiMode.targeting] || '';
    } else {
        banner.style.display = 'none';
    }

    renderBoard();
    renderInspector();
    renderClocks();

    const goldOwner = onlineMode && myColor ? myColor : gameState.turn;
    const panelGoldEl = document.getElementById('panelGold');
    if (panelGoldEl) {
    panelGoldEl.textContent = `${gameState.gold[goldOwner]} 🪙`;
    }
}

function renderBoard() {
    const boardEl = document.getElementById('board');
    boardEl.innerHTML = '';
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const flipped = isBoardFlipped();
  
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
        if (
          uiMode.targeting === 'lightning' &&
          p &&
          p.color !== gameState.turn &&
          p.type !== 'king'
        ) {
          cell.classList.add('valid-attack');
        }
        if (
          (uiMode.targeting === 'teleport_first' || uiMode.targeting === 'teleport_second') &&
          p &&
          p.color === gameState.turn &&
          p.type !== 'king'
        ) {
          cell.classList.add('selected');
        }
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
          const cfg = PIECE_CONFIG[p.type];
          const isHiddenAnim =
            uiMode.isAnimating &&
            gameState.selected &&
            gameState.selected.r === r &&
            gameState.selected.c === c;
  
          const pEl = document.createElement('div');
          pEl.className = `piece ${p.color}${isHiddenAnim ? ' hidden-anim' : ''}`;
          pEl.insertAdjacentHTML('afterbegin', renderPieceSvg(p.type, p.color, 'piece-svg'));
  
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
            upgEl.innerHTML = chips.map((ch) => `<span class="upg-chip">${ch}</span>`).join('');
            pEl.appendChild(upgEl);
          }
  
          const safeMaxHp = Math.max(1, Number(p.maxHp) || 1);
          const safeHp = Math.max(0, Math.min(safeMaxHp, Number(p.hp) || 0));
          const hpPct = (safeHp / safeMaxHp) * 100;
  
          const hpBar = document.createElement('div');
          hpBar.className = 'hp-bar-container';
  
          const hpFill = document.createElement('div');
          hpFill.className = 'hp-bar-fill';
          hpFill.style.setProperty('--hp-pct', `${hpPct}%`);
          if (hpPct <= 25) hpFill.classList.add('hp-crit');
          else if (hpPct <= 55) hpFill.classList.add('hp-warn');
  
          hpBar.appendChild(hpFill);
          pEl.appendChild(hpBar);
  
          cell.appendChild(pEl);
        }
  
        cell.addEventListener('click', () => handleCellClick(r, c));
        boardEl.appendChild(cell);
      }
    }
  }

function renderInspector() {
    const container = document.getElementById('inspectorContent');
    if (!gameState.selected) {
        container.innerHTML = `<div class="item-desc" style="padding:10px 2px;">Выберите фигуру на доске, чтобы посмотреть характеристики и открыть прокачку.</div>`;
        return;
    }

    const p = gameState.board[gameState.selected.r][gameState.selected.c];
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
        <div class="item-title">${formatPlayerTitle(p.color)} · ${cfg.name} (Ур. ${p.level}${specInfo ? `, ${specInfo.name}` : ''})</div>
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

    if (isMine && canActNow()) {
        if (p.level >= 2 && !p.spec && cfg.specs) {
            const entries = Object.values(cfg.specs);
            html += `
        <div class="action-row" style="margin-bottom:6px;">
          <button onclick="selectSpec('${entries[0].id}')">${entries[0].icon} ${entries[0].name}</button>
          <button onclick="selectSpec('${entries[1].id}')">${entries[1].icon} ${entries[1].name}</button>
        </div>
      `;
        }
        html += `
      <div class="shop-list">
        <button class="shop-btn" onclick="buyUpgrade('atk')" ${myGold < UPGRADE_COSTS.atk.cost ? 'disabled' : ''}><div><div class="item-title">⚔️ Заточка (ур. ${u.atk})</div><div class="item-desc">+${UPGRADE_COSTS.atk.bonus} ATK</div></div><span class="item-meta">${UPGRADE_COSTS.atk.cost} 🪙</span></button>
        <button class="shop-btn" onclick="buyUpgrade('def')" ${myGold < UPGRADE_COSTS.def.cost ? 'disabled' : ''}><div><div class="item-title">🛡️ Броня (ур. ${u.def})</div><div class="item-desc">+${UPGRADE_COSTS.def.bonus} DEF</div></div><span class="item-meta">${UPGRADE_COSTS.def.cost} 🪙</span></button>
        <button class="shop-btn" onclick="buyUpgrade('crit')" ${(myGold < UPGRADE_COSTS.crit.cost || p.crit >= 100) ? 'disabled' : ''}><div><div class="item-title">🎯 Крит (ур. ${u.crit})</div><div class="item-desc">+${UPGRADE_COSTS.crit.bonus}% CRIT</div></div><span class="item-meta">${UPGRADE_COSTS.crit.cost} 🪙</span></button>
        <button class="shop-btn" onclick="buyUpgrade('heal')" ${(myGold < UPGRADE_COSTS.heal.cost || p.hp >= p.maxHp) ? 'disabled' : ''}><div><div class="item-title">🧪 Лечение</div><div class="item-desc">+${UPGRADE_COSTS.heal.amount} HP</div></div><span class="item-meta">${UPGRADE_COSTS.heal.cost} 🪙</span></button>
        <button class="shop-btn" onclick="buyUpgrade('mine')" ${myGold < UPGRADE_COSTS.mine.cost ? 'disabled' : ''}><div><div class="item-title">💣 Мина</div><div class="item-desc">25 ур. + стоп-ход</div></div><span class="item-meta">${UPGRADE_COSTS.mine.cost} 🪙</span></button>
        ${Object.values(ARTIFACTS).map((a) => `
          <button class="shop-btn" onclick="buyUpgrade('${a.id}')" ${(p.artifact || myGold < a.cost) ? 'disabled' : ''}>
            <div><div class="item-title">${a.icon} ${a.name}</div><div class="item-desc">${a.desc}</div></div>
            <span class="item-meta">${p.artifact === a.id ? '✔' : `${a.cost} 🪙`}</span>
          </button>
        `).join('')}
      </div>
    `;
    }

    container.innerHTML = html;
}

function openGameScreen() {
    SoundFX.ensureCtx();
    document.getElementById('modeScreen').style.display = 'none';
    document.getElementById('gameScreen').classList.add('active');
}

function openModeMenu() {
    stopClockLoop();
    onlineMode = false;
    myColor = null;
    document.getElementById('victoryModal').classList.remove('open');
    document.getElementById('drawModal').classList.remove('open');
    document.getElementById('gameScreen').classList.remove('active');
    document.getElementById('modeScreen').style.display = 'flex';
}

hydrateProfileInputs();

document.getElementById('startHotSeatBtn').addEventListener('click', () => {
    onlineMode = false;
    myColor = null;
    const me = getMyProfile();
    profiles = {
        white: me,
        black: { nick: `${me.nick} (2)`, country: me.country }
    };
    openGameScreen();
    initGame(true);
});

document.getElementById('createRoomBtn').addEventListener('click', () => {
    const profile = getMyProfile();
    net.connect(() => net.send({ type: 'CREATE_ROOM', profile }));
});

document.getElementById('joinRoomBtn').addEventListener('click', () => {
    const code = document.getElementById('roomCodeInput').value.trim().toUpperCase();
    if (!code) return;
    const profile = getMyProfile();
    net.connect(() => net.send({ type: 'JOIN_ROOM', roomId: code, profile }));
});

document.getElementById('drawBtn').addEventListener('click', () => {
    if (gameState.gameOver) return;
    if (!onlineMode) return finishDraw('Ничья по согласию в Hot-Seat.');
    net.send({ type: 'DRAW_OFFER' });
    addLog('Вы предложили ничью сопернику.', 'move');
});

document.getElementById('acceptDrawBtn').addEventListener('click', () => {
    document.getElementById('drawModal').classList.remove('open');
    net.send({ type: 'DRAW_ACCEPT' });
    finishDraw('Вы приняли ничью.');
});

document.getElementById('declineDrawBtn').addEventListener('click', () => {
    document.getElementById('drawModal').classList.remove('open');
    net.send({ type: 'DRAW_DECLINE' });
    addLog('Вы отклонили ничью.', 'move');
});

document.getElementById('surrenderBtn').addEventListener('click', () => {
    if (gameState.gameOver) return;
    if (!onlineMode) {
        const winner = gameState.turn === 'white' ? 'black' : 'white';
        return finishGame(winner, `${formatPlayerTitle(gameState.turn)} сдался.`);
    }
    net.send({ type: 'SURRENDER' });
    finishGame(myColor === 'white' ? 'black' : 'white', 'Вы сдались.');
});

document.getElementById('cancelTargetingBtn').addEventListener('click', () => {
    uiMode.targeting = null;
    uiMode.teleportSource = null;
    renderAll();
});

document.getElementById('backToMenuBtn').addEventListener('click', openModeMenu);
document.getElementById('victoryMenuBtn').addEventListener('click', openModeMenu);
document.getElementById('newGameBtn').addEventListener('click', () => {
    document.getElementById('confirmRestartModal').classList.add('open');
});
document.getElementById('cancelRestartBtn').addEventListener('click', () => {
    document.getElementById('confirmRestartModal').classList.remove('open');
});
document.getElementById('confirmRestartBtn').addEventListener('click', () => {
    document.getElementById('confirmRestartModal').classList.remove('open');
    initGame(false);
});
document.getElementById('playAgainBtn').addEventListener('click', () => initGame(false));
document.getElementById('rulesBtn').addEventListener('click', () => document.getElementById('rulesModal').classList.add('open'));
document.getElementById('closeRulesBtn').addEventListener('click', () => document.getElementById('rulesModal').classList.remove('open'));
document.getElementById('soundToggleBtn').addEventListener('click', (e) => {
    SoundFX.enabled = !SoundFX.enabled;
    e.target.textContent = SoundFX.enabled ? '🔊 Звук' : '🔇 Без звука';
});
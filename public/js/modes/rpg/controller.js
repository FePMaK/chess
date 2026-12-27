import { CLOCK_INITIAL_MS } from './config.js';
import {
  createInitialState,
  colorName,
  isGoldVein,
  isHealAltar,
  getFireDamage,
  isFireCell,
  getEffectiveAtk,
  hasAdjacentAlly,
  getValidMoves,
  promotePawnToQueen,
  grantXp,
  applyUpgrade,
  estimateCombatPreview,
  UPGRADE_COSTS,
  PIECE_CONFIG,
  ECONOMY
} from './engine.js';
import {
  renderBoard,
  animatePieceMove,
  showFloatingText,
  triggerCritEffect,
  shakeCell
} from './board-render.js';
import {
  renderPlayerBars,
  renderClocks,
  renderMovesList,
  renderInspector,
  updateStatusBadges,
  updateTargetingBanner,
  addLog,
  clearLog,
  setModalOpen,
  setVictoryContent
} from './hud-render.js';
import { SoundFX } from '../../sound.js';
import { COUNTRY_FLAGS, formatPlayerTitle } from '../../profiles.js';
import { chooseBotMove, runBotShopping, buyEmergencyDefense, chooseBotMinePlacement } from './bot.js';

let ctx = null;
let containerEl = null;

let onlineMode = false;
let myColor = null;
let opponentLeftRoom = false;

let botColor = null;
let botDifficulty = 'hardcore';
let botTimer = null;

let gameState = createInitialState();
let uiMode = {
  targeting: null,
  teleportSource: null,
  isAnimating: false,
  hiddenCell: null
};
let clocks = { white: CLOCK_INITIAL_MS, black: CLOCK_INITIAL_MS };
let clockTimer = null;
let moveHistory = [];
let lastMove = null;
let profiles = {
  white: { nick: 'Белые', country: 'INT' },
  black: { nick: 'Черные', country: 'INT' }
};

function isBoardFlipped() {
  return onlineMode && myColor === 'black';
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

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function isBotTurn() {
  return !onlineMode && !gameState.gameOver && botColor && gameState.turn === botColor;
}

function canActNow() {
  if (gameState.gameOver || uiMode.isAnimating) return false;
  if (onlineMode && gameState.turn !== myColor) return false;
  if (!onlineMode && botColor && gameState.turn === botColor) return false;
  return true;
}

function scheduleBotTurn() {
  clearBotTimer();
  if (!isBotTurn()) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (!isBotTurn() || uiMode.isAnimating) return;

    const shopEvents = [];
    let bought = false;
    let safetyGuard = 0;

    // 1. Сначала спасаем фигуры под ударом (броня / хил)
    while (safetyGuard++ < 6 && buyEmergencyDefense(gameState, botColor, shopEvents)) {
      bought = true;
    }

    // 2. Затем плановый шопинг (артефакты, атака, крит, защита)
    safetyGuard = 0;
    while (safetyGuard++ < 8 && runBotShopping(gameState, botColor, shopEvents)) {
      bought = true;
    }

    // 3. Тактическая мина на подступах к королю/жилам (если осталось золото)
    const mineSpot = chooseBotMinePlacement?.(gameState, botColor);
    if (mineSpot && gameState.gold[botColor] >= UPGRADE_COSTS.mine.cost) {
      const alreadyMine = gameState.mines.some(
        (m) => m.r === mineSpot.r && m.c === mineSpot.c
      );
      if (!alreadyMine && !gameState.board[mineSpot.r]?.[mineSpot.c]) {
        gameState.gold[botColor] -= UPGRADE_COSTS.mine.cost;
        gameState.mines.push({ r: mineSpot.r, c: mineSpot.c, owner: botColor });
        shopEvents.push({
          r: mineSpot.r,
          c: mineSpot.c,
          text: '💣 Мина',
          color: '#f0be43'
        });
        bought = true;
      }
    }

    if (bought) {
      shopEvents.forEach((e) => showFloatingText(e.r, e.c, e.text, e.color));
      SoundFX.buy();
      renderAll();
    }

    // 4. Выбор хода (единый максимум без зависимости от botDifficulty)
    const choice = chooseBotMove(gameState, botColor);
    if (choice?.debug) {
      console.debug('[BOT]', choice.debug);
    }

    if (!choice) {
      endTurn();
      return;
    }

    const { piece, move } = choice;
    const attacker = gameState.board[piece.r]?.[piece.c];
    if (!attacker || attacker.color !== botColor) {
      endTurn();
      return;
    }

    if (move.isAttack) {
      const isCrit = Math.random() * 100 < attacker.crit;
      runAttackSequence(
        attacker.r,
        attacker.c,
        move.r,
        move.c,
        Boolean(move.ranged),
        isCrit,
        false
      );
    } else {
      performMove(attacker.r, attacker.c, move.r, move.c, false, move);
    }
  }, 220);
}

function sendOnlineAction(action, endTurnFlag = false) {
  if (!onlineMode || !ctx?.net) return;
  ctx.net.send({ type: 'ACTION', action: { ...action, endTurn: endTurnFlag } });
}

function syncRematchButtons() {
  const disabled = Boolean(onlineMode && opponentLeftRoom);
  ['playAgainBtn', 'newGameBtn', 'confirmRestartBtn'].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.disabled = disabled;
    btn.title = disabled ? 'Соперник вышел из комнаты' : '';
  });
}

function startClockLoop() {
  stopClockLoop();
  renderAllClocks();
  clockTimer = setInterval(() => {
    if (gameState.gameOver || uiMode.isAnimating) return;
    const activeColor = gameState.turn;
    clocks[activeColor] = Math.max(0, clocks[activeColor] - 1000);
    renderAllClocks();

    if (clocks[activeColor] <= 0) {
      const winner = activeColor === 'white' ? 'black' : 'white';
      if (onlineMode && ctx?.net) {
        ctx.net.send({ type: 'TIMEOUT', from: activeColor });
      }
      finishGame(winner, `Время игрока ${formatPlayerTitle(profiles, activeColor)} вышло.`);
    }
  }, 1000);
}

function stopClockLoop() {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

function renderAllClocks() {
  renderClocks({
    clocks,
    turn: gameState.turn,
    gameOver: gameState.gameOver,
    flipped: isBoardFlipped()
  });
}

function computeCombatPreviews() {
  const previews = {};
  if (!gameState.selected || !canActNow()) return previews;

  const sel = gameState.board[gameState.selected.r]?.[gameState.selected.c];
  if (!sel || sel.color !== gameState.turn) return previews;

  let maxCounter = 0;
  let anyCounterLethal = false;

  for (const m of gameState.validMoves) {
    if (!m.isAttack) continue;
    const target = gameState.board[m.r]?.[m.c];
    if (!target) continue;

    const info = estimateCombatPreview(gameState, sel, target, Boolean(m.ranged));
    if (!info) continue;

    previews[`${m.r},${m.c}`] = {
      dmg: info.baseDmg,
      isLethal: info.isLethalBase,
      kind: 'attack'
    };

    if (info.counterDmg > maxCounter) maxCounter = info.counterDmg;
    if (info.isAttackerLethal) anyCounterLethal = true;
  }

  if (maxCounter > 0 || anyCounterLethal) {
    previews[`${sel.r},${sel.c}`] = {
      dmg: maxCounter,
      isLethal: anyCounterLethal,
      kind: 'counter'
    };
  }

  return previews;
}

function renderAll() {
  const flipped = isBoardFlipped();
  const combatPreviews = computeCombatPreviews();

  updateStatusBadges({
    onlineMode,
    myColor,
    turnNumber: gameState.turnNumber
  });

  renderPlayerBars({
    profiles,
    gold: gameState.gold,
    flipped
  });

  renderMovesList(moveHistory);
  updateTargetingBanner(uiMode.targeting);

  renderBoard({
    gameState,
    uiMode,
    lastMove,
    flipped,
    combatPreviews,
    onCellClick: handleCellClick
  });

  renderInspector({
    gameState,
    profiles,
    onlineMode,
    myColor,
    canAct: canActNow(),
    onSelectSpec: (specKey) => selectSpec(specKey, false),
    onBuyUpgrade: (upgradeType) => buyUpgrade(upgradeType, false)
  });

  renderAllClocks();

  const goldOwner = onlineMode && myColor ? myColor : gameState.turn;
  const panelGoldEl = document.getElementById('panelGold');
  if (panelGoldEl) {
    panelGoldEl.textContent = `${gameState.gold[goldOwner]} 🪙`;
  }
}

function initGame(fromNetwork = false) {
  clearBotTimer();
  gameState = createInitialState();
  clocks = { white: CLOCK_INITIAL_MS, black: CLOCK_INITIAL_MS };
  uiMode = {
    targeting: null,
    teleportSource: null,
    isAnimating: false,
    hiddenCell: null
  };
  opponentLeftRoom = false;
  moveHistory = [];
  lastMove = null;

  clearLog();
  setModalOpen('victoryModal', false);
  setModalOpen('drawModal', false);
  setModalOpen('confirmRestartModal', false);
  syncRematchButtons();

  addLog('Битва началась! Контроль времени: 10:00.', 'move');
  if (!fromNetwork && onlineMode) {
    sendOnlineAction({ kind: 'RESTART' }, false);
  }
  startClockLoop();
  renderAll();
  SoundFX.preload();
  SoundFX.gameStart();
  scheduleBotTurn();
}

function tryPromotePawn(piece, toR, toC) {
  if (!piece || piece.type !== 'pawn') return false;
  const promotionRow = piece.color === 'white' ? 0 : 7;
  if (toR !== promotionRow) return false;

  const promoted = promotePawnToQueen(piece);
  if (!promoted) return false;

  renderBoard({
    gameState,
    uiMode,
    lastMove,
    flipped: isBoardFlipped(),
    onCellClick: handleCellClick
  });
  showFloatingText(toR, toC, '👑 Ферзь!', '#ffd54f');
  addLog(`${formatPlayerTitle(profiles, piece.color)}: пешка превращается в Ферзя!`, 'upgrade');
  return true;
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
      addLog(`${formatPlayerTitle(profiles, owner)} установил мину-ловушку.`, 'upgrade');
      sendOnlineAction({ kind: 'PLACE_MINE', r, c, owner }, false);
      renderAll();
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
      performMove(attacker.r, attacker.c, r, c, false, moveOpt);
    }
    return;
  }

  if (clickedPiece) {
    gameState.selected = { r, c };
    gameState.validMoves =
      clickedPiece.color === gameState.turn ? getValidMoves(gameState, clickedPiece) : [];
  } else {
    gameState.selected = null;
    gameState.validMoves = [];
  }
  renderAll();
}

function performMove(fromR, fromC, toR, toC, fromNetwork = false, moveMeta = null) {
  const piece = gameState.board[fromR]?.[fromC];
  if (!piece) return;

  const resolvedMeta =
    moveMeta ||
    gameState.validMoves.find((m) => m.r === toR && m.c === toC && !m.isAttack) ||
    null;

  const isCastling =
    piece.type === 'king' && Math.abs(toC - fromC) === 2 && fromR === toR;

  let castlingInfo = null;
  if (isCastling) {
    const isKingside = toC === 6;
    const rookFromC = resolvedMeta?.rookFrom?.c ?? (isKingside ? 7 : 0);
    const rookToC = resolvedMeta?.rookTo?.c ?? (isKingside ? 5 : 3);
    const rook = gameState.board[toR]?.[rookFromC];
    if (rook && rook.type === 'rook' && rook.color === piece.color) {
      castlingInfo = {
        rook,
        rookFromR: toR,
        rookFromC,
        rookToR: toR,
        rookToC,
        label: isKingside ? 'O-O' : 'O-O-O'
      };
    }
  }

  const finishMove = () => {
    const current =
      gameState.board[fromR]?.[fromC] ||
      (piece.r === toR && piece.c === toC ? gameState.board[toR]?.[toC] : null);
    if (!current) return;

    gameState.board[fromR][fromC] = null;
    gameState.board[toR][toC] = current;
    current.r = toR;
    current.c = toC;
    current.hasMoved = true;

    let castlingLabel = null;
    if (castlingInfo) {
      const { rook, rookFromR, rookFromC, rookToR, rookToC, label } = castlingInfo;
      const currentRook =
        gameState.board[rookFromR]?.[rookFromC] ||
        gameState.board[rookToR]?.[rookToC] ||
        rook;
      if (currentRook && currentRook.type === 'rook' && currentRook.color === current.color) {
        gameState.board[rookFromR][rookFromC] = null;
        gameState.board[rookToR][rookToC] = currentRook;
        currentRook.r = rookToR;
        currentRook.c = rookToC;
        currentRook.hasMoved = true;
      }
      castlingLabel = label;
    }

    lastMove = { fromR, fromC, toR, toC };
    recordMove(current.color, castlingLabel || toCoordLabel(toR, toC));
    gameState.movedThisTurn[current.color].add(current.id);

    if (castlingInfo) {
      (SoundFX.castle || SoundFX.move)?.call(SoundFX);
    } else {
      SoundFX.move();
    }

    const mineIdx = gameState.mines.findIndex(
      (m) => m.r === toR && m.c === toC && m.owner !== current.color
    );
    if (mineIdx !== -1) {
      gameState.mines.splice(mineIdx, 1);
      current.hp = Math.max(0, current.hp - 25);

      renderBoard({
        gameState,
        uiMode,
        lastMove,
        flipped: isBoardFlipped(),
        onCellClick: handleCellClick
      });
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
          if (!fromNetwork) {
            sendOnlineAction(
              { kind: 'MOVE', fromR, fromC, toR, toC, castling: castlingLabel },
              true
            );
          }
          finishGame(current.color === 'white' ? 'black' : 'white', 'Король подорвался на мине.');
          return;
        }
      }

      if (!fromNetwork) {
        sendOnlineAction(
          { kind: 'MOVE', fromR, fromC, toR, toC, castling: castlingLabel },
          true
        );
      }
      endTurn();
      return;
    }

    const didPromote = tryPromotePawn(current, toR, toC);
    if (didPromote) {
      (SoundFX.promote || SoundFX.buy || SoundFX.move)?.call(SoundFX);
    } else if (castlingLabel) {
      addLog(
        `${formatPlayerTitle(profiles, current.color)}: рокировка (${castlingLabel}).`,
        'move'
      );
    } else {
      addLog(
        `${formatPlayerTitle(profiles, current.color)}: ${PIECE_CONFIG[current.type].name} → ${toCoordLabel(toR, toC)}.`,
        'move'
      );
    }

    if (!fromNetwork) {
      sendOnlineAction(
        { kind: 'MOVE', fromR, fromC, toR, toC, castling: castlingLabel },
        true
      );
    }
    endTurn();
  };

  const rerenderBoard = () =>
    renderBoard({
      gameState,
      uiMode,
      lastMove,
      flipped: isBoardFlipped(),
      onCellClick: handleCellClick
    });

  const hiddenDuringCastling = castlingInfo
    ? [
        { r: fromR, c: fromC },
        { r: toR, c: toC },
        { r: castlingInfo.rookFromR, c: castlingInfo.rookFromC },
        { r: castlingInfo.rookToR, c: castlingInfo.rookToC }
      ]
    : [];

  animatePieceMove({
    piece,
    fromR,
    fromC,
    toR,
    toC,
    flipped: isBoardFlipped(),
    uiMode,
    extraHiddenCells: castlingInfo
      ? [{ r: castlingInfo.rookFromR, c: castlingInfo.rookFromC }]
      : [],
    rerenderBoard,
    done: () => {
      if (!castlingInfo) {
        finishMove();
        return;
      }

      animatePieceMove({
        piece: castlingInfo.rook,
        fromR: castlingInfo.rookFromR,
        fromC: castlingInfo.rookFromC,
        toR: castlingInfo.rookToR,
        toC: castlingInfo.rookToC,
        flipped: isBoardFlipped(),
        uiMode,
        extraHiddenCells: hiddenDuringCastling,
        rerenderBoard,
        done: finishMove
      });
    }
  });
}

function runAttackSequence(originR, originC, defR, defC, isRanged, isCrit, fromNetwork) {
  const attacker = gameState.board[originR]?.[originC];
  const defender = gameState.board[defR]?.[defC];
  if (!attacker || !defender) return;

  const finishAtk = () => {
    const events = [];
    const aName = `${formatPlayerTitle(profiles, attacker.color)} (${PIECE_CONFIG[attacker.type].name})`;
    const dName = `${formatPlayerTitle(profiles, defender.color)} (${PIECE_CONFIG[defender.type].name})`;
    attacker.hasMoved = true;
    lastMove = { fromR: originR, fromC: originC, toR: defR, toC: defC };
    recordMove(attacker.color, `x${toCoordLabel(defR, defC)}`);
    gameState.movedThisTurn[attacker.color].add(attacker.id);

    let effDef = defender.def;
    if (attacker.type === 'queen' && attacker.spec === 'archmage') effDef = Math.floor(effDef * 0.5);

    let atkPower = getEffectiveAtk(gameState, attacker);
    if (
      attacker.type === 'knight' &&
      attacker.spec === 'assassin' &&
      !hasAdjacentAlly(gameState, defender)
    ) {
      atkPower = Math.round(atkPower * 1.5);
    }

    const baseDmg = Math.max(1, atkPower - effDef);
    const totalDmg = isCrit ? Math.round(baseDmg * 1.5) : baseDmg;

    defender.hp -= totalDmg;
    gameState.gold[attacker.color] += ECONOMY.hitReward;
    grantXp(gameState, attacker, 15 + Math.floor(totalDmg * 0.5), events);
    events.forEach((e) => addLog(e.text, e.cls));

    if (isCrit) {
      (SoundFX.crit || SoundFX.attack)?.call(SoundFX, true);
      triggerCritEffect(defender.r, defender.c);
    } else {
      SoundFX.attack?.(false);
      shakeCell(defender.r, defender.c);
    }

    showFloatingText(
      defender.r,
      defender.c,
      isCrit ? `CRIT -${totalDmg}!` : `-${totalDmg}`,
      isCrit ? '#f0be43' : '#ff6b6b',
      Boolean(isCrit)
    );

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
        attacker.r = defender.r;
        attacker.c = defender.c;
      } else {
        gameState.board[defender.r][defender.c] = null;
      }

      if (attacker.type === 'knight' && attacker.spec === 'paladin') {
        const heal = Math.floor(attacker.maxHp * 0.3);
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      }

      addLog(
        `${aName} уничтожает ${dName} (${totalDmg} ур.)! (+${reward + ECONOMY.hitReward} 🪙)`,
        'kill'
      );

      if (!isRanged && attacker.hp > 0) {
        tryPromotePawn(attacker, attacker.r, attacker.c);
      }

      if (!fromNetwork) {
        sendOnlineAction({ kind: 'ATTACK', originR, originC, defR, defC, isRanged, isCrit }, true);
      }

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
      const pushR = defender.r + dr;
      const pushC = defender.c + dc;
      if (
        pushR >= 0 &&
        pushR < 8 &&
        pushC >= 0 &&
        pushC < 8 &&
        !gameState.board[pushR][pushC]
      ) {
        gameState.board[pushR][pushC] = defender;
        gameState.board[defender.r][defender.c] = null;
        defender.r = pushR;
        defender.c = pushC;
      }
    }

    let counterDmg = Math.max(1, Math.floor(defender.atk * 0.5) - attacker.def);
    if (attacker.type === 'rook' && attacker.spec === 'fortress' && !attacker.movedLastTurn) {
      counterDmg = Math.max(1, Math.round(counterDmg * 0.6));
    }

    attacker.hp -= counterDmg;
    shakeCell(attacker.r, attacker.c);
    showFloatingText(attacker.r, attacker.c, `-${counterDmg} ↩️`, '#f59f00');
    addLog(
      `${aName} бьёт на ${totalDmg}${isCrit ? ' (крит)' : ''}. ${dName} отвечает на ${counterDmg}!`,
      'attack'
    );

    if (!fromNetwork) {
      sendOnlineAction({ kind: 'ATTACK', originR, originC, defR, defC, isRanged, isCrit }, true);
    }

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
    animatePieceMove({
      piece: attacker,
      fromR: originR,
      fromC: originC,
      toR: defR,
      toC: defC,
      flipped: isBoardFlipped(),
      uiMode,
      rerenderBoard: () =>
        renderBoard({
          gameState,
          uiMode,
          lastMove,
          flipped: isBoardFlipped(),
          combatPreviews: computeCombatPreviews(),
          onCellClick: handleCellClick
        }),
      done: finishAtk
    });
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
            const nr = r + dr;
            const nc = c + dc;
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
  gameState.mana[gameState.turn] = Math.min(
    ECONOMY.maxMana,
    gameState.mana[gameState.turn] + ECONOMY.manaIncome
  );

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
  scheduleBotTurn();
}

function finishGame(winner, reason) {
  if (gameState.gameOver) return;
  clearBotTimer();
  gameState.gameOver = true;
  gameState.winner = winner;
  stopClockLoop();
  SoundFX.victory();
  renderAll();
  syncRematchButtons();
  const prof = profiles[winner];
  const flag = COUNTRY_FLAGS[prof?.country] || '🌐';
  setVictoryContent(
    `👑 Победа: ${flag} ${formatPlayerTitle(profiles, winner)}!`,
    `${reason} (ход ${gameState.turnNumber}).`
  );
  setModalOpen('victoryModal', true);
}

function finishDraw(reason) {
  if (gameState.gameOver) return;
  clearBotTimer();
  gameState.gameOver = true;
  gameState.draw = true;
  stopClockLoop();
  renderAll();
  syncRematchButtons();
  setVictoryContent('🤝 Ничья', `${reason} (ход ${gameState.turnNumber}).`);
  setModalOpen('victoryModal', true);
}

function selectSpec(specKey, fromNetwork = false) {
  if (!gameState.selected) return;
  const p = gameState.board[gameState.selected.r][gameState.selected.c];
  if (!p || p.level < 2 || p.spec) return;
  const specCfg = PIECE_CONFIG[p.type].specs?.[specKey];
  if (!specCfg) return;

  p.spec = specKey;
  if (specKey === 'berserk') {
    p.atk += 6;
    p.maxHp = Math.max(10, Math.round(p.maxHp * 0.7));
    p.hp = Math.min(p.hp, p.maxHp);
  } else if (specKey === 'shieldbearer') {
    p.def += 5;
    p.maxHp += 20;
    p.hp += 20;
  }
  SoundFX.buy();
  addLog(
    `${formatPlayerTitle(profiles, p.color)}: ${PIECE_CONFIG[p.type].name} → «${specCfg.name}».`,
    'upgrade'
  );
  if (!fromNetwork) sendOnlineAction({ kind: 'SPEC', r: p.r, c: p.c, specKey }, false);
  renderAll();
}

function buyUpgrade(type, fromNetwork = false) {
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
}

function bindEvents() {
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el && !el.dataset.rpgBound) {
      el.dataset.rpgBound = '1';
      el.addEventListener('click', fn);
    }
  };

  on('drawBtn', () => {
    if (gameState.gameOver) return;
    if (!onlineMode) return finishDraw('Ничья по согласию.');
    ctx.net.send({ type: 'DRAW_OFFER' });
    addLog('Вы предложили ничью сопернику.', 'move');
  });

  on('acceptDrawBtn', () => {
    setModalOpen('drawModal', false);
    ctx.net.send({ type: 'DRAW_ACCEPT' });
    finishDraw('Вы приняли ничью.');
  });

  on('declineDrawBtn', () => {
    setModalOpen('drawModal', false);
    ctx.net.send({ type: 'DRAW_DECLINE' });
    addLog('Вы отклонили ничью.', 'move');
  });

  on('surrenderBtn', () => {
    if (gameState.gameOver) return;
    if (!onlineMode) {
      const winner = gameState.turn === 'white' ? 'black' : 'white';
      return finishGame(winner, `${formatPlayerTitle(profiles, gameState.turn)} сдался.`);
    }
    ctx.net.send({ type: 'SURRENDER' });
    finishGame(myColor === 'white' ? 'black' : 'white', 'Вы сдались.');
  });

  on('cancelTargetingBtn', () => {
    uiMode.targeting = null;
    uiMode.teleportSource = null;
    renderAll();
  });

  on('backToMenuBtn', () => ctx?.backToMenu?.());
  on('victoryMenuBtn', () => ctx?.backToMenu?.());

  on('newGameBtn', () => {
    if (onlineMode && opponentLeftRoom) return;
    setModalOpen('confirmRestartModal', true);
  });

  on('cancelRestartBtn', () => setModalOpen('confirmRestartModal', false));

  on('confirmRestartBtn', () => {
    setModalOpen('confirmRestartModal', false);
    if (onlineMode && opponentLeftRoom) return;
    initGame(false);
  });

  on('playAgainBtn', () => {
    if (onlineMode && opponentLeftRoom) return;
    initGame(false);
  });

  on('rulesBtn', () => setModalOpen('rulesModal', true));
  on('closeRulesBtn', () => setModalOpen('rulesModal', false));
}

export const rpgMode = {
  id: 'rpg',

  mount(targetContainer, context, options = {}) {
    containerEl = targetContainer;
    ctx = context;
    onlineMode = Boolean(options.onlineMode);
    myColor = options.myColor || null;
    opponentLeftRoom = false;

    botColor = onlineMode ? null : (options.botColor || null);
    botDifficulty = options.botDifficulty || 'hardcore';

    if (options.profiles) {
      profiles = {
        white: options.profiles.white || { nick: 'Белые', country: 'INT' },
        black: options.profiles.black || { nick: 'Черные', country: 'INT' }
      };
    } else if (!onlineMode && ctx?.getMyProfile) {
      const me = ctx.getMyProfile();
      profiles = {
        white: me,
        black: botColor
          ? { nick: `🤖 Бот`, country: 'INT' }
          : { nick: `${me.nick} (2)`, country: me.country }
      };
    }

    if (containerEl) {
      containerEl.classList.add('active');
    }

    bindEvents();
    SoundFX.ensureCtx();
    initGame(true);

    if (onlineMode) {
      const me = profiles[myColor];
      addLog(
        `Онлайн-матч начался! Вы играете за ${myColor === 'white' ? 'Белых' : 'Черных'} (${me?.nick || ''}).`,
        'spell'
      );
    } else if (botColor) {
      addLog(`Партия против бота (${botDifficulty}). Вы играете за Белых.`, 'spell');
    }
  },

  unmount() {
    clearBotTimer();
    stopClockLoop();
    onlineMode = false;
    myColor = null;
    opponentLeftRoom = false;
    botColor = null;
    botDifficulty = 'normal';
    setModalOpen('victoryModal', false);
    setModalOpen('drawModal', false);
    setModalOpen('confirmRestartModal', false);
    if (containerEl) {
      containerEl.classList.remove('active');
    }
  },

  onNetworkMessage(msg) {
    if (msg.type === 'OPPONENT_ACTION') {
      const a = msg.action;
      if (a.kind === 'MOVE') performMove(a.fromR, a.fromC, a.toR, a.toC, true, a);
      else if (a.kind === 'ATTACK') {
        runAttackSequence(a.originR, a.originC, a.defR, a.defC, a.isRanged, a.isCrit, true);
      } else if (a.kind === 'PLACE_MINE') {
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
      setModalOpen('drawModal', true);
    } else if (msg.type === 'DRAW_DECLINE') {
      addLog('Соперник отклонил предложение ничьи.', 'move');
    } else if (msg.type === 'DRAW_ACCEPT') {
      finishDraw('Соперник принял ничью.');
    } else if (msg.type === 'SURRENDER') {
      const winner = msg.from === 'white' ? 'black' : 'white';
      finishGame(winner, `${formatPlayerTitle(profiles, msg.from)} сдался.`);
    } else if (msg.type === 'TIMEOUT') {
      const winner = msg.from === 'white' ? 'black' : 'white';
      finishGame(winner, `У игрока ${formatPlayerTitle(profiles, msg.from)} закончилось время.`);
    } else if (msg.type === 'OPPONENT_FORFEIT') {
      opponentLeftRoom = true;
      syncRematchButtons();
      if (onlineMode && !gameState.gameOver) {
        const winner = msg.winner || (myColor === 'white' ? 'black' : 'white');
        const loser = msg.loser || (winner === 'white' ? 'black' : 'white');
        const loserName = formatPlayerTitle(profiles, loser);
        addLog(`${loserName} покинул партию.`, 'fire');
        finishGame(winner, `${loserName} вышел из игры (автопоражение).`);
      }
    } else if (msg.type === 'OPPONENT_LEFT') {
      opponentLeftRoom = true;
      syncRematchButtons();
      addLog('Соперник отключился от комнаты.', 'fire');
    }
  },

  onOpponentDisconnected() {
    opponentLeftRoom = true;
    syncRematchButtons();
  },

  getHudMeta() {
    return { title: 'RPG-Chess', supportsDraw: true };
  }
};
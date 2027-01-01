import { NetworkClient } from './network.js';
import { SoundFX } from './sound.js';
import { getMyProfile, hydrateProfileInputs } from './profiles.js';
import { assertModeContract } from './mode-contract.js';
import { rpgMode } from './modes/rpg/controller.js';
import { mobaMode } from './modes/moba/controller.js';
import { chessRoyaleMode } from './modes/chessroyale/controller.js';

// Изолированные режимы монтируются в #modeMount (а не в #gameScreen).
const ISOLATED_MODE_IDS = new Set(['moba', 'chessroyale']);

// Режимы без локальной (hot-seat) игры: в меню остаются только «Играть с ботом» и онлайн.
const NO_HOTSEAT_MODE_IDS = new Set(['chessroyale']);

const MODES = {
  rpg: assertModeContract(rpgMode),
  moba: assertModeContract(mobaMode),
  chessroyale: assertModeContract(chessRoyaleMode)
};

let activeMode = null;
let selectedModeId = 'rpg';
let onlineMode = false;
let myColor = null;
let roomSeed = null;

const context = {
  net: null,
  getMyProfile,
  backToMenu: openModeMenu
};

const net = new NetworkClient((msg) => {
  const status = document.getElementById('onlineStatus');

  if (msg.type === 'ROOM_CREATED') {
    myColor = msg.color;
    roomSeed = msg.seed ?? null;
    if (msg.mode && MODES[msg.mode]) selectedModeId = msg.mode;
    if (status) {
      status.textContent = `Код: ${msg.roomId} (${selectedModeId.toUpperCase()}) — ждём Черных...`;
    }
  } else if (msg.type === 'ROOM_JOINED') {
    myColor = msg.color;
    roomSeed = msg.seed ?? null;
    if (msg.mode && MODES[msg.mode]) selectedModeId = msg.mode;
    if (status) status.textContent = `Подключено (${msg.roomId})...`;
  } else if (msg.type === 'GAME_START') {
    onlineMode = true;
    const modeId = msg.mode && MODES[msg.mode] ? msg.mode : selectedModeId;
    selectedModeId = modeId;
    if (msg.seed != null) roomSeed = msg.seed;
    mountMode(modeId, {
      onlineMode: true,
      myColor,
      seed: roomSeed,
      roomId: msg.roomId,
      profiles: msg.profiles
    });
  } else if (msg.type === 'OPPONENT_LEFT' || msg.type === 'OPPONENT_FORFEIT') {
    activeMode?.onOpponentDisconnected?.();
    activeMode?.onNetworkMessage?.(msg);
  } else if (msg.type === 'ERROR') {
    if (status) status.textContent = msg.message;
  } else {
    activeMode?.onNetworkMessage?.(msg);
  }
});

context.net = net;

function getMountTarget(modeId) {
  if (ISOLATED_MODE_IDS.has(modeId)) return document.getElementById('modeMount');
  return document.getElementById('gameScreen');
}

function mountMode(modeId, options = {}) {
  const nextMode = MODES[modeId] || MODES.rpg;
  if (activeMode && activeMode !== nextMode) {
    activeMode.unmount();
  }
  activeMode = nextMode;

  const modeScreen = document.getElementById('modeScreen');
  const gameScreen = document.getElementById('gameScreen');
  const modeMount = document.getElementById('modeMount');

  if (modeScreen) modeScreen.style.display = 'none';

  if (ISOLATED_MODE_IDS.has(nextMode.id)) {
    gameScreen?.classList.remove('active');
    if (modeMount) {
      modeMount.style.display = '';
      modeMount.classList.add('active');
    }
  } else {
    modeMount?.classList.remove('active');
    if (modeMount) modeMount.style.display = 'none';
    gameScreen?.classList.add('active');
  }

  const target = getMountTarget(nextMode.id);

  try {
    nextMode.mount(target, context, options);
  } catch (err) {
    console.error(`[${nextMode.id.toUpperCase()} mount failed]`, err);
    if (modeMount && ISOLATED_MODE_IDS.has(nextMode.id)) {
      const modeLabel = nextMode.id === 'moba' ? 'MOBA' : 'Chess Royale';
      modeMount.innerHTML = `<div style="padding:24px;color:#ff8787;font-family:monospace;">Ошибка запуска ${modeLabel}: ${err.message}</div>`;
    }
  }
}

function openModeMenu() {
  activeMode?.unmount?.();
  activeMode = null;
  onlineMode = false;
  myColor = null;
  roomSeed = null;

  const gameScreen = document.getElementById('gameScreen');
  const modeMount = document.getElementById('modeMount');
  const modeScreen = document.getElementById('modeScreen');

  gameScreen?.classList.remove('active');
  if (modeMount) {
    modeMount.classList.remove('active');
    modeMount.style.display = 'none';
    modeMount.innerHTML = '';
  }
  if (modeScreen) modeScreen.style.display = 'flex';

  // Возврат в меню после онлайн-матча: режим комнаты пришёл с сервера и мог не совпасть
  // с пунктом селекта — синхронизируем селект и заново применяем доступность кнопок старта.
  const modeSelect = document.getElementById('modeSelect');
  if (modeSelect && MODES[selectedModeId]) modeSelect.value = selectedModeId;
  syncBotControlsAvailability();
}

function syncBotControlsAvailability() {
  const botBtn = document.getElementById('startBotBtn');
  const hotRow = document.getElementById('hotSeatRow');
  const hotBtn = document.getElementById('startHotSeatBtn');
  const title = document.getElementById('startBoxTitle');
  const noHotseat = NO_HOTSEAT_MODE_IDS.has(selectedModeId);

  // .room-row имеет display:flex, поэтому атрибут hidden не сработает — только inline-стиль.
  if (hotRow) hotRow.style.display = noHotseat ? 'none' : '';
  if (hotBtn) hotBtn.disabled = noHotseat;
  if (title) {
    title.textContent = noHotseat ? 'Режим и старт против бота' : 'Режим и локальный старт';
  }
  if (botBtn) {
    botBtn.disabled = false;
    // Без локального старта «Играть с ботом» становится основной кнопкой режима.
    botBtn.classList.toggle('btn-green', noHotseat);
  }
}

function bindShellEvents() {
  hydrateProfileInputs();

  const modeSelect = document.getElementById('modeSelect');
  if (modeSelect) {
    selectedModeId = modeSelect.value || 'rpg';
    modeSelect.addEventListener('change', (e) => {
      selectedModeId = e.target.value || 'rpg';
      syncBotControlsAvailability();
    });
  }
  syncBotControlsAvailability();

  document.getElementById('startHotSeatBtn')?.addEventListener('click', () => {
    if (NO_HOTSEAT_MODE_IDS.has(selectedModeId)) {
      syncBotControlsAvailability();
      return;
    }
    onlineMode = false;
    myColor = null;
    mountMode(selectedModeId, {
      onlineMode: false,
      myColor: null,
      botColor: null,
      gameMode: selectedModeId === 'moba' ? 'hotseat' : 'hotseat'
    });
  });

  document.getElementById('startBotBtn')?.addEventListener('click', () => {
    onlineMode = false;
    myColor = null;
    mountMode(selectedModeId, {
      onlineMode: false,
      myColor: null,
      botColor: 'black',
      botDifficulty: 'hardcore',
      gameMode: 'bot'
    });
  });

  document.getElementById('createRoomBtn')?.addEventListener('click', () => {
    const profile = getMyProfile();
    const mode = selectedModeId;
    net.connect(() => net.send({ type: 'CREATE_ROOM', mode, profile }));
  });

  document.getElementById('joinRoomBtn')?.addEventListener('click', () => {
    const code = document.getElementById('roomCodeInput')?.value.trim().toUpperCase();
    if (!code) return;
    const profile = getMyProfile();
    net.connect(() => net.send({ type: 'JOIN_ROOM', roomId: code, profile }));
  });

  const syncSoundButtons = () => {
    const label = SoundFX.enabled ? '🔊 Звук' : '🔇 Без звука';
    ['soundToggleBtn', 'rpgSoundToggleBtn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.textContent = label;
    });
  };

  ['soundToggleBtn', 'rpgSoundToggleBtn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      SoundFX.enabled = !SoundFX.enabled;
      syncSoundButtons();
    });
  });

  window.addEventListener('pagehide', () => {
    if (onlineMode) {
      net.send({ type: 'SURRENDER' });
    }
  });
}

bindShellEvents();
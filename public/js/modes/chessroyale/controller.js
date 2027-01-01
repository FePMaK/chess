// Режим "Chess Royale" — готовая игра, встроенная как есть через <iframe>.
// Оригинальные HTML/CSS/JS лежат в public/modes/chessroyale.html и не переписываются:
// iframe полностью изолирует стили, канвас, звуки и логику игры.
//
// Онлайн 1v1 (без переписывания игры):
//   хост (создатель комнаты, белые) — авторитет: считает симуляцию и ~10 раз/сек
//   рассылает снапшот состояния; гость (чёрные) симуляцию не считает, только применяет
//   снапшот (отзеркаленный по вертикали, чтобы его половина была снизу) и отправляет
//   хосту свои деплои. Обмен между контроллером и iframe идёт через window.postMessage,
//   а по сети — обычным ACTION-релеем сервера.

const CHESS_ROYALE_SRC = './modes/chessroyale.html';
const CR_SOURCE = 'chessroyale';
const CR_TARGET = 'chessroyale';

export const chessRoyaleMode = {
  id: 'chessroyale',
  _iframe: null,
  _host: null,
  _context: null,
  _options: null,
  _onMessage: null,
  _confirmEl: null,
  _online: false,
  _role: 'local',
  _side: 1,

  mount(container, context, options = {}) {
    this.unmount();
    if (!container) return;

    this._host = container;
    this._context = context || null;
    this._options = options;
    this._online = Boolean(options.onlineMode);
    this._role = this._online ? (options.myColor === 'black' ? 'guest' : 'host') : 'local';
    this._side = this._role === 'guest' ? 2 : 1;

    container.innerHTML = '';
    container.style.position = 'relative';

    const iframe = document.createElement('iframe');
    iframe.src = this._online
      ? `${CHESS_ROYALE_SRC}?net=1&role=${this._role}&side=${this._side}` +
        `&room=${encodeURIComponent(options.roomId || '')}`
      : CHESS_ROYALE_SRC;
    iframe.title = 'Chess Royale';
    iframe.setAttribute('allow', 'fullscreen');
    iframe.style.width = '100%';
    // 100vh, а не 100%: #modeMount на узких экранах теряет фиксированную высоту,
    // и процентная высота схлопывала бы iframe до дефолтных 150px.
    iframe.style.height = '100vh';
    iframe.style.border = '0';
    iframe.style.display = 'block';

    container.appendChild(iframe);
    this._iframe = iframe;

    this._onMessage = (event) => this._handleIframeMessage(event);
    window.addEventListener('message', this._onMessage);
  },

  unmount() {
    if (this._onMessage) {
      window.removeEventListener('message', this._onMessage);
      this._onMessage = null;
    }
    if (this._confirmEl) {
      this._confirmEl.remove();
      this._confirmEl = null;
    }

    const iframe = this._iframe;
    this._iframe = null;
    if (iframe) {
      // about:blank перед удалением гарантированно останавливает звук и таймеры внутри iframe.
      iframe.src = 'about:blank';
      iframe.remove();
    }
    if (this._host) {
      this._host.innerHTML = '';
      this._host.style.position = '';
      this._host = null;
    }

    this._context = null;
    this._options = null;
    this._online = false;
    this._role = 'local';
    this._side = 1;
  },

  // ── parent → iframe ────────────────────────────────────────────────────────
  _post(payload) {
    const iframe = this._iframe;
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage({ target: CR_TARGET, ...payload }, window.location.origin);
  },

  // ── net → iframe ───────────────────────────────────────────────────────────
  _sendAction(action) {
    const net = this._context && this._context.net;
    if (!net) return;
    net.send({ type: 'ACTION', action });
  },

  _namesPayload() {
    const options = this._options || {};
    const profiles = options.profiles || {};
    const myColor = options.myColor === 'black' ? 'black' : 'white';
    const oppColor = myColor === 'black' ? 'white' : 'black';
    const myProfile = profiles[myColor] || {};
    const oppProfile = profiles[oppColor] || {};
    return {
      role: this._role,
      side: this._side,
      myName: myProfile.nick || 'Вы',
      oppName: oppProfile.nick || 'Соперник'
    };
  },

  // ── iframe → parent ────────────────────────────────────────────────────────
  _handleIframeMessage(event) {
    const iframe = this._iframe;
    if (!iframe || !event || event.source !== iframe.contentWindow) return;
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== CR_SOURCE) return;

    switch (data.type) {
      case 'CR_READY':
        this._post({ type: 'CR_INIT', ...this._namesPayload() });
        break;
      case 'CR_DEPLOY':
        if (this._online) {
          this._sendAction({ kind: 'CR_DEPLOY', cardId: data.cardId, col: data.col, row: data.row });
        }
        break;
      case 'CR_CYCLE':
        if (this._online) this._sendAction({ kind: 'CR_CYCLE' });
        break;
      case 'CR_SNAPSHOT':
        if (this._online && this._role === 'host') {
          this._sendAction({ kind: 'CR_SYNC', snapshot: data.snapshot });
        }
        break;
      case 'CR_RESTART':
        if (this._online && this._role === 'host') {
          this._sendAction({ kind: 'CR_RESTART' });
        }
        break;
      case 'CR_DECK':
        if (this._online && this._role === 'guest') {
          this._sendAction({ kind: 'CR_DECK', cards: data.cards });
        }
        break;
      case 'CR_DECK_PHASE_START':
        if (this._online && this._role === 'host') {
          this._sendAction({ kind: 'CR_DECK_PHASE' });
        }
        break;
      case 'CR_MENU_REQUEST':
        this._showExitConfirm();
        break;
      default:
        break;
    }
  },

  // ── подтверждение выхода в меню (оверлей родителя, верстку игры не трогаем) ─
  _showExitConfirm() {
    if (this._confirmEl || !this._host) return;

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay open';
    overlay.innerHTML = `
      <div class="modal center">
        <h2>Выйти в меню?</h2>
        <p>${this._online ? 'Матч будет засчитан как поражение.' : 'Текущая партия будет прервана.'}</p>
        <div class="modal-footer center">
          <button class="btn-green" data-action="confirm">Выйти</button>
          <button data-action="cancel">Остаться</button>
        </div>
      </div>`;

    overlay.addEventListener('click', (event) => {
      const action = event.target && event.target.dataset ? event.target.dataset.action : null;
      if (!action) return;
      const confirmed = action === 'confirm';
      this._closeExitConfirm();
      this._post({ type: 'CR_MENU_RESULT', confirmed });
      if (!confirmed) return;
      if (this._online) {
        const net = this._context && this._context.net;
        if (net) net.send({ type: 'SURRENDER' });
      }
      const backToMenu = this._context && this._context.backToMenu;
      if (typeof backToMenu === 'function') backToMenu();
    });

    this._host.appendChild(overlay);
    this._confirmEl = overlay;
  },

  _closeExitConfirm() {
    if (this._confirmEl) {
      this._confirmEl.remove();
      this._confirmEl = null;
    }
  },

  // ── net → iframe ───────────────────────────────────────────────────────────
  onNetworkMessage(msg) {
    if (!this._online || !msg) return;

    if (msg.type === 'OPPONENT_ACTION') {
      const action = msg.action || {};
      if (action.kind === 'CR_DEPLOY') {
        this._post({ type: 'CR_APPLY_DEPLOY', cardId: action.cardId, col: action.col, row: action.row });
      } else if (action.kind === 'CR_CYCLE') {
        this._post({ type: 'CR_APPLY_CYCLE' });
      } else if (action.kind === 'CR_SYNC') {
        this._post({ type: 'CR_APPLY_SNAPSHOT', snapshot: action.snapshot });
      } else if (action.kind === 'CR_RESTART') {
        this._post({ type: 'CR_RESET' });
      } else if (action.kind === 'CR_DECK') {
        this._post({ type: 'CR_APPLY_DECK', cards: action.cards });
      } else if (action.kind === 'CR_DECK_PHASE') {
        this._post({ type: 'CR_APPLY_DECK_PHASE' });
      }
      return;
    }

    if (msg.type === 'SURRENDER' || msg.type === 'TIMEOUT') {
      this._post({ type: 'CR_OPPONENT_LEFT', reason: 'Соперник сдался.' });
      return;
    }

    if (msg.type === 'OPPONENT_FORFEIT' || msg.type === 'OPPONENT_LEFT') {
      this._post({ type: 'CR_OPPONENT_LEFT', reason: 'Соперник покинул матч.' });
    }
  }
};

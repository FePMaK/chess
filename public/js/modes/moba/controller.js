export const mobaMode = {
    id: 'moba',
    _cleanup: null,
  
    mount(container, context, options = {}) {
      this.unmount();
      if (!container) return;
  
      const GRID = 17;
      const MAX_CREEPS_PER_TEAM = 9;
      const WAVE_INTERVAL = 7;
      const NEUTRAL_RESPAWN_TURNS = 6;
      const STEP_DELAY_MS = 200;
      const INITIAL_CLOCK_SEC = 1200;
      const LETTERS = 'ABCDEFGHIJKLMNOPQ';
      const BASE_LOGIC_SIZE = 918;
  
      const isOnline = Boolean(options.onlineMode);
      const myColor = options.myColor || 'white';
      const myTeam = isOnline ? (myColor === 'black' ? 'dire' : 'radiant') : 'radiant';
      const modeKind = isOnline ? 'online' : (options.gameMode || 'bot');
      const seed = Number.isFinite(Number(options.seed)) ? Number(options.seed) : (Date.now() >>> 0);
  
      function getViewerTeam() {
        if (modeKind === 'hotseat') return state.activeTeam;
        if (isOnline) return myColor === 'black' ? 'dire' : 'radiant';
        return 'radiant';
      }
  
      function countryToFlag(codeOrFlag) {
        if (!codeOrFlag) return '🌐';
        const trimmed = String(codeOrFlag).trim();
        if (trimmed.toUpperCase() === 'INT') return '🌐';
        if (/[\u{1F1E6}-\u{1F1FF}]{2}/u.test(trimmed)) return trimmed;
        const upper = trimmed.toUpperCase();
        if (!/^[A-Z]{2}$/.test(upper)) return '🌐';
        const base = 0x1F1E6 - 65;
        return String.fromCodePoint(base + upper.charCodeAt(0), base + upper.charCodeAt(1));
      }
  
      function readDomProfile() {
        const nickInput = document.getElementById('nickInput')?.value?.trim();
        const countrySelect = document.getElementById('countrySelect')?.value?.trim();
        const bottomName = document.getElementById('bottomName')?.textContent?.trim();
        const bottomCountry = document.getElementById('bottomCountry')?.textContent?.trim();
        const topName = document.getElementById('topName')?.textContent?.trim();
        const topCountry = document.getElementById('topCountry')?.textContent?.trim();
        return {
          myName: nickInput || bottomName || options.myName || 'Игрок',
          myCountry: countrySelect || bottomCountry || options.myCountry || 'RU',
          topName: topName || options.opponentName || 'Соперник',
          topCountry: topCountry || options.opponentCountry || 'INT'
        };
      }
  
      function resolvePlayerMeta() {
        const dom = readDomProfile();
        const players = options.players || context?.players || {};
        const oppColor = myColor === 'black' ? 'white' : 'black';
        const oppTeam = myTeam === 'dire' ? 'radiant' : 'dire';
        const oppMeta = options.opponentProfile || players[oppColor] || players[oppTeam] || {};
  
        const oppName = modeKind === 'bot'
          ? 'Бот'
          : (oppMeta.name || oppMeta.nickname || options.opponentName || (isOnline ? 'Соперник' : dom.topName));
        const oppCountry = oppMeta.country || oppMeta.countryCode || options.opponentCountry || dom.topCountry || 'INT';
  
        if (myTeam === 'radiant') {
          return {
            radiant: { name: dom.myName, country: dom.myCountry },
            dire: { name: oppName, country: oppCountry }
          };
        }
        return {
          radiant: { name: oppName, country: oppCountry },
          dire: { name: dom.myName, country: dom.myCountry }
        };
      }
  
      const playerMeta = resolvePlayerMeta();
      const formatPlayerLabel = (side) => {
        const info = playerMeta[side] || { name: side, country: 'INT' };
        return `${info.name} ${countryToFlag(info.country)}`;
      };
  
      function syncPlayerHeaders() {
        const direEl = container?.querySelector('[data-el="direTitle"]');
        const radEl = container?.querySelector('[data-el="radTitle"]');
        if (direEl) direEl.textContent = formatPlayerLabel('dire');
        if (radEl) radEl.textContent = formatPlayerLabel('radiant');
      }
  
      function mulberry32(a) {
        let t = a >>> 0;
        return function () {
          t += 0x6D2B79F5;
          let r = Math.imul(t ^ (t >>> 15), 1 | t);
          r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
          return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
      }
      const rng = mulberry32(seed);
  
      container.innerHTML = `
        <div class="moba-v29-root">
          <div class="app-shell">
            <aside class="left-nav">
              <div class="nav-brand">Chess MOBA</div>
              <button data-act="menu" class="nav-item">⇄ Режимы</button>
              <button data-act="music" class="nav-item active">OST: ВКЛ</button>
              <button data-act="surrender" class="nav-item btn-danger">Сдаться</button>
              <button data-act="restart" class="nav-item btn-green">Новая игра</button>
              <div class="nav-footer">
                <div class="role-tag">v36 • ${modeKind === 'online' ? myTeam.toUpperCase() : modeKind === 'hotseat' ? 'Hot-Seat' : 'Bot'}</div>
                <div class="zone-tag">500g / 500g</div>
              </div>
            </aside>
  
            <main class="board-stage">
              <div class="board-column">
                <div class="player-bar">
                  <div class="player-meta">
                    <span class="player-name" data-el="direTitle">${formatPlayerLabel('dire')}</span>
                    <span class="player-gold" data-el="direGold">500g</span>
                  </div>
                  <div class="bar-right">
                    <span class="hp-pill">Трон: <strong data-el="direNexusHp">-</strong></span>
                    <div class="clock-box" data-el="direClockBox">
                      <svg class="clock-icon" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 9v4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M9.5 3h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
                      <span data-el="direClock">20:00</span>
                    </div>
                  </div>
                </div>
  
                <div class="board-row">
                  <div class="board-frame">
                    <canvas data-el="board" class="moba-board" width="918" height="918"></canvas>
                  </div>
                </div>
  
                <div class="player-bar">
                  <div class="player-meta">
                    <span class="player-name" data-el="radTitle">${formatPlayerLabel('radiant')}</span>
                    <span class="player-gold" data-el="topGold">500g</span>
                  </div>
                  <div class="bar-right">
                    <span class="hp-pill">Трон: <strong data-el="radNexusHp">-</strong></span>
                    <div class="clock-box active" data-el="radClockBox">
                      <svg class="clock-icon" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 9v4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M9.5 3h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
                      <span data-el="radClock">20:00</span>
                    </div>
                  </div>
                </div>
              </div>
  
              <aside class="side-panel">
                <div class="right-header">
                  <span>Ход <span data-el="turnCount">1</span> • <span data-el="phaseLabel">Выбор хода</span></span>
                  <span class="panel-gold" data-el="panelGold">500g</span>
                </div>
  
                <div class="heroes-section">
                  <div class="section-header">
                    <span data-el="heroesHeader">Герои Света</span>
                    <span data-el="selectedMeta" style="color:var(--gold);text-transform:none">Ферзь</span>
                  </div>
                  <div class="hero-grid" data-el="heroList"></div>
                </div>
  
                <div class="split-body">
                  <div class="split-section shop-section">
                    <div class="section-header">Магазин артефактов</div>
                    <div class="shop-grid" data-el="shopList"></div>
                  </div>
  
                  <div class="split-section moves-section">
                    <div class="section-header">Лог боя</div>
                    <div class="battle-log" data-el="combatLog"></div>
                  </div>
                </div>
  
                <div class="panel-footer">
                  <div class="hint-line" data-el="unitInfo">Кликните по своему герою на доске.</div>
                  <div class="hint-line" data-el="skillInfo" style="color:var(--mana)">Способность: —</div>
                  <div class="action-row">
                    <button data-act="skill" class="btn-skill">Навык</button>
                    <button data-act="skipTurn" class="btn-warn" disabled>Пропустить ход</button>
                    <button data-act="skipAttack" disabled>Пропустить атаку</button>
                  </div>
                </div>
              </aside>
            </main>
          </div>
  
          <div class="modal-overlay" data-el="confirmModal">
            <div class="modal center">
              <h2 data-el="confirmTitle">Подтверждение</h2>
              <p data-el="confirmDesc" class="hint-line"></p>
              <div class="modal-footer center">
                <button data-act="confirmCancel">Отмена</button>
                <button data-act="confirmOk" class="btn-danger">Подтвердить</button>
              </div>
            </div>
          </div>
  
          <div class="modal-overlay" data-el="endBanner">
            <div class="modal center">
              <h2 data-el="endTitle">Победа!</h2>
              <p data-el="endDesc" class="hint-line"></p>
              <div class="modal-footer center">
                <button data-act="playAgain" class="btn-green">Сыграть снова</button>
                <button data-act="endMenu" class="nav-item">В меню</button>
              </div>
            </div>
          </div>
        </div>
      `;
  
      syncPlayerHeaders();
  
      const el = (name) => container.querySelector(`[data-el="${name}"]`);
      const actBtn = (act) => container.querySelector(`[data-act="${act}"]`);
  
      const sounds = {
        capture: new Audio('./assets/sounds/capture.mp3'),
        gameEnd: new Audio('./assets/sounds/game-end.mp3'),
        moveOpponent: new Audio('./assets/sounds/move-opponent.mp3'),
        moveSelf: new Audio('./assets/sounds/move-self.mp3'),
        battleBegin: new Audio('./assets/dotasounds/Announcer_battle_begin_01_ru.mp3'),
        victoryRad: new Audio('./assets/dotasounds/Announcer_victory_rad_ru.mp3'),
        victoryDire: new Audio('./assets/dotasounds/Announcer_victory_dire_ru.mp3'),
        twrAtkTop: new Audio('./assets/dotasounds/Announcer_twr_attack_yr_top_ru.mp3'),
        twrAtkMid: new Audio('./assets/dotasounds/Announcer_twr_attack_yr_mid_ru.mp3'),
        twrAtkBot: new Audio('./assets/dotasounds/Announcer_twr_attack_yr_bot_ru.mp3'),
        twrFallTop: new Audio('./assets/dotasounds/Announcer_twr_fall_yr_top_ru.mp3'),
        twrFallMid: new Audio('./assets/dotasounds/Announcer_twr_fall_yr_mid_ru.mp3'),
        twrFallBot: new Audio('./assets/dotasounds/Announcer_twr_fall_yr_bot_ru.mp3'),
        firstBlood: new Audio('./assets/dotasounds/Vo_announcer_dlc_bastion_killing_spree_announcer_1stblood_01.mp3'),
        killDouble: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_double_01.mp3'),
        killTriple: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_triple_01.mp3'),
        killUltra: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_ultra_01.mp3'),
        killRampage: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_rampage_01.mp3'),
        killSpree: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_spree_01.mp3'),
        killMonster: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_monster_01.mp3'),
        killMega: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_mega_01.mp3'),
        killUnstop: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_unstop_01.mp3'),
        killWicked: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_wicked_01.mp3'),
        killDominate: new Audio('./assets/dotasounds/Vo_announcer_dlc_axe_killing_spree_announcer_kill_dominate_01.mp3')
      };
  
      const OST_TRACKS = [
        './assets/dotasounds/ost.mp3',
        './assets/dotasounds/ost2.mp3',
        './assets/dotasounds/ost3.mp3',
        './assets/dotasounds/ost4.mp3'
      ];
      const ostAudio = new Audio();
      ostAudio.loop = false;
      ostAudio.volume = 0.22;
      let musicEnabled = true;
      let currentOstIndex = -1;
      let destroyed = false;
      let opponentLeft = false;
      let announcerSeq = 0;
      let battleBeginPlayedForRound = false;
      let needsAutoplayUnlock = false;
      const seenRemoteEventIds = new Set();
      const recentTowerSoundAt = new Map();
      const announcerCooldown = new Map();
      const suppressTowerAttackUntilByTeam = { radiant: 0, dire: 0 };
      let firstBloodDone = false;
      const heroKillStreaks = new Map();
      const multiKillTracker = new Map();
      let pendingAnnouncerEvents = [];
      let pendingCombatEvents = [];
      let pendingConfirmAction = null;
      let snapshotQueue = Promise.resolve();
  
      function recordCombatEvent(ev) {
        if (!isOnline) return;
        pendingCombatEvents.push(ev);
      }
  
      function sendRealtimeSync(endTurn = false) {
        if (!isOnline) return;
        context.net?.send?.({
          type: 'ACTION',
          action: { kind: 'MOBA_SYNC', snapshot: exportSnapshot(), endTurn }
        });
      }
  
      function enqueueSnapshot(snap) {
        snapshotQueue = snapshotQueue
          .then(() => applySnapshot(snap))
          .catch(() => {});
      }
  
      function pickRandomOstTrack(avoidIndex = -1) {
        if (OST_TRACKS.length === 1) return 0;
        let idx = Math.floor(rng() * OST_TRACKS.length);
        if (idx === avoidIndex) idx = (idx + 1) % OST_TRACKS.length;
        return idx;
      }
  
      function startRandomOstForRound(forcePlay = false) {
        if (destroyed) return;
        currentOstIndex = pickRandomOstTrack(currentOstIndex);
        ostAudio.src = OST_TRACKS[currentOstIndex];
        ostAudio.currentTime = 0;
        if (musicEnabled && (forcePlay || !ostAudio.paused)) {
          ostAudio.play().catch(() => {
            needsAutoplayUnlock = true;
          });
        }
      }
  
      const onOstEnded = () => {
        if (musicEnabled && !destroyed) startRandomOstForRound(true);
      };
      ostAudio.addEventListener('ended', onOstEnded);
  
      function playBattleBeginOnce() {
        if (battleBeginPlayedForRound || destroyed) return;
        battleBeginPlayedForRound = true;
        const base = sounds.battleBegin;
        if (!base) return;
        try {
          const clip = base.cloneNode();
          clip.volume = 0.92;
          clip.play().catch(() => {
            battleBeginPlayedForRound = false;
            needsAutoplayUnlock = true;
          });
        } catch (_) {
          battleBeginPlayedForRound = false;
        }
      }
  
      function ensureMusicPlaying() {
        if (!musicEnabled || destroyed) return;
        if (!ostAudio.src) {
          startRandomOstForRound(true);
          return;
        }
        if (ostAudio.paused) {
          ostAudio.play().then(() => {
            needsAutoplayUnlock = false;
          }).catch(() => {
            needsAutoplayUnlock = true;
          });
        }
      }
  
      const onFirstUserGesture = () => {
        if (destroyed) return;
        if (needsAutoplayUnlock || ostAudio.paused) ensureMusicPlaying();
        if (!battleBeginPlayedForRound) playBattleBeginOnce();
      };
      document.addEventListener('pointerdown', onFirstUserGesture, { passive: true });
      document.addEventListener('keydown', onFirstUserGesture, { passive: true });
  
      function playSound(name) {
        if (destroyed) return;
        const base = sounds[name];
        if (!base) return;
        try {
          const clip = base.cloneNode();
          clip.volume = (name.startsWith('twr') || name.startsWith('victory') || name === 'battleBegin' || name === 'firstBlood' || name.startsWith('kill')) ? 0.92 : 0.7;
          clip.play().catch(() => {});
        } catch (_) {}
      }
  
      function nextEventId(prefix) {
        announcerSeq += 1;
        return `${myTeam}_${Date.now()}_${announcerSeq}_${prefix}`;
      }
  
      function playAnnouncerDedup(keyName, soundName, cooldownMs = 1400, recordForOnline = true) {
        const now = Date.now();
        const last = announcerCooldown.get(keyName) || 0;
        if (now - last < cooldownMs) return;
        announcerCooldown.set(keyName, now);
        playSound(soundName);
        if (isOnline && recordForOnline) {
          pendingAnnouncerEvents.push({
            eventId: nextEventId(keyName),
            kind: 'dedup',
            keyName,
            soundName,
            cooldownMs
          });
        }
      }
  
      function canHearTowerAnnouncer(ownerTeam) {
        if (!ownerTeam) return true;
        if (isOnline) return ownerTeam === getViewerTeam();
        if (modeKind === 'bot') return ownerTeam === 'radiant';
        return true;
      }
  
      function playTowerAnnouncer(type, lane, ownerTeam = null, recordForOnline = true) {
        if (!lane) return;
        const normalized = String(lane).toLowerCase();
        const teamKey = ownerTeam ? String(ownerTeam).toLowerCase() : 'any';
        const soundName = type === 'attack'
          ? (normalized === 'top' ? 'twrAtkTop' : normalized === 'mid' ? 'twrAtkMid' : 'twrAtkBot')
          : (normalized === 'top' ? 'twrFallTop' : normalized === 'mid' ? 'twrFallMid' : 'twrFallBot');
  
        const now = Date.now();
        const dedupKey = `${teamKey}_${type}_${normalized}`;
        const minGap = type === 'attack' ? 12000 : 2500;
        const suppressUntil = suppressTowerAttackUntilByTeam[teamKey] || 0;
        if (type === 'attack' && now < suppressUntil) return;
        if (now - (recentTowerSoundAt.get(dedupKey) || 0) < minGap) return;
  
        recentTowerSoundAt.set(dedupKey, now);
        if (type === 'fall') {
          suppressTowerAttackUntilByTeam[teamKey] = now + 3500;
          recentTowerSoundAt.delete(`${teamKey}_attack_${normalized}`);
        }
  
        if (canHearTowerAnnouncer(ownerTeam)) {
          playSound(soundName);
        }
  
        if (isOnline && recordForOnline) {
          pendingAnnouncerEvents.push({
            eventId: nextEventId(`twr_${dedupKey}`),
            kind: 'tower',
            type,
            lane: normalized,
            ownerTeam,
            soundName
          });
        }
      }
  
      function replayRemoteAnnouncerEvents(events) {
        if (!Array.isArray(events)) return;
        const now = Date.now();
        for (const ev of events) {
          if (!ev) continue;
          if (ev.eventId) {
            if (seenRemoteEventIds.has(ev.eventId)) continue;
            seenRemoteEventIds.add(ev.eventId);
            if (seenRemoteEventIds.size > 300) {
              const first = seenRemoteEventIds.values().next().value;
              seenRemoteEventIds.delete(first);
            }
          }
          if (ev.kind === 'tower') {
            const normalized = String(ev.lane || '').toLowerCase();
            const ownerTeam = ev.ownerTeam || null;
            const teamKey = ownerTeam ? String(ownerTeam).toLowerCase() : 'any';
            const dedupKey = `${teamKey}_${ev.type}_${normalized}`;
            const minGap = ev.type === 'attack' ? 12000 : 2500;
            const suppressUntil = suppressTowerAttackUntilByTeam[teamKey] || 0;
            if (ev.type === 'attack' && now < suppressUntil) continue;
            if (now - (recentTowerSoundAt.get(dedupKey) || 0) < minGap) continue;
            recentTowerSoundAt.set(dedupKey, now);
            if (ev.type === 'fall') {
              suppressTowerAttackUntilByTeam[teamKey] = now + 3500;
              recentTowerSoundAt.delete(`${teamKey}_attack_${normalized}`);
            }
            if (canHearTowerAnnouncer(ownerTeam)) {
              playSound(ev.soundName || (
                ev.type === 'attack'
                  ? (normalized === 'top' ? 'twrAtkTop' : normalized === 'mid' ? 'twrAtkMid' : 'twrAtkBot')
                  : (normalized === 'top' ? 'twrFallTop' : normalized === 'mid' ? 'twrFallMid' : 'twrFallBot')
              ));
            }
          } else if (ev.kind === 'dedup' && ev.soundName) {
            const last = announcerCooldown.get(ev.keyName) || 0;
            if (now - last < (ev.cooldownMs || 1400)) continue;
            announcerCooldown.set(ev.keyName, now);
            playSound(ev.soundName);
          }
        }
      }
  
      function syncRestartAvailability() {
        const disabled = isOnline && opponentLeft;
        const restartBtn = actBtn('restart');
        const againBtn = actBtn('playAgain');
        if (restartBtn) {
          restartBtn.disabled = disabled;
          restartBtn.title = disabled ? 'Соперник вышел — новая игра недоступна' : '';
        }
        if (againBtn) {
          againBtn.disabled = disabled;
          againBtn.style.display = disabled ? 'none' : '';
        }
      }
  
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const canvas = el('board');
      const ctx = canvas.getContext('2d');
      let CELL = BASE_LOGIC_SIZE / GRID;
  
      function syncCanvasHiDPI() {
        const rect = canvas.getBoundingClientRect();
        const cssSize = rect.width > 0 ? rect.width : BASE_LOGIC_SIZE;
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const target = Math.max(1, Math.round(cssSize * dpr));
        if (canvas.width !== target || canvas.height !== target) {
          canvas.width = target;
          canvas.height = target;
        }
        const scale = target / BASE_LOGIC_SIZE;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.imageSmoothingEnabled = false;
        CELL = BASE_LOGIC_SIZE / GRID;
      }
  
      const GLYPHS = {
        queen: '♛', rook: '♜', knight: '♞', bishop: '♝',
        king: '♚', pawn: '♟', tower: '🗼', nexus: '👑',
        wolf: '🐺', golem: '🪨'
      };
  
      const SKILLS = {
        queen: { name: 'Королевский залп', cd: 4, baseDmg: 85, desc: 'Урон врагам в радиусе 2 (растёт с лвлом)' },
        rook: { name: 'Бастион', cd: 5, baseDmg: 0, desc: '+180 HP и +12 брони на 3 хода' },
        knight: { name: 'Вихрь коня', cd: 3, baseDmg: 70, desc: 'Урон всем рядом (растёт с лвлом)' },
        bishop: { name: 'Луч света', cd: 4, baseHeal: 140, desc: 'Лечит союзников рядом (растёт с лвлом)' }
      };
  
      const PIECE_FILES = ['wb', 'wk', 'wn', 'wp', 'wq', 'wr', 'bb', 'bk', 'bn', 'bp', 'bq', 'br'];
      const pieceImages = {};
      for (const code of PIECE_FILES) {
        const img = new Image();
        img.src = `./assets/pieces/Neo/${code}.png`;
        img.onerror = () => {
          if (!img.dataset.fallback) {
            img.dataset.fallback = '1';
            img.src = `./assets/pieces/neo/${code}.png`;
          }
        };
        pieceImages[code] = img;
      }
  
      const towerLightImg = new Image();
      towerLightImg.src = './assets/towers/towerLight.png';
      const towerDarkImg = new Image();
      towerDarkImg.src = './assets/towers/towerDark.png';
      const wolfImg = new Image();
      wolfImg.src = './assets/farm/wolf.png';
      const golemImg = new Image();
      golemImg.src = './assets/farm/golem.png';
      const treeImages = [1, 2, 3, 4, 5].map((n) => {
        const img = new Image();
        img.src = `./assets/farm/tree${n}.png`;
        return img;
      });
  
      function getTowerSprite(team) {
        const img = team === 'radiant' ? towerLightImg : towerDarkImg;
        return (img && img.complete && img.naturalWidth > 0) ? img : null;
      }
  
      function getSpriteForUnit(u) {
        if (u.kind === 'wolf') return (wolfImg.complete && wolfImg.naturalWidth > 0) ? wolfImg : null;
        if (u.kind === 'golem') return (golemImg.complete && golemImg.naturalWidth > 0) ? golemImg : null;
        if (u.kind === 'nexus') {
          const img = pieceImages[u.team === 'radiant' ? 'wk' : 'bk'];
          return (img && img.complete && img.naturalWidth > 0) ? img : null;
        }
        const kindMap = { bishop: 'b', king: 'k', knight: 'n', pawn: 'p', queen: 'q', rook: 'r' };
        const letter = kindMap[u.kind];
        if (!letter) return null;
        const prefix = u.team === 'radiant' ? 'w' : u.team === 'dire' ? 'b' : null;
        if (!prefix) return null;
        const img = pieceImages[prefix + letter];
        return (img && img.complete && img.naturalWidth > 0) ? img : null;
      }
  
      function drawRoundedRect(x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        ctx.lineTo(x + radius, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
      }
  
      const ITEMS = [
        { id: 'crit_glove', name: 'Перчатка крита', icon: '🥊', cost: 175, atk: 12, hp: 0, armor: 0, rangeBonus: 0, critChance: 0.18, sub: '+18% крит, +12 ATK' },
        { id: 'sword', name: 'Клинок', icon: '⚔️', cost: 140, atk: 24, hp: 0, armor: 0, rangeBonus: 0, critChance: 0.05, sub: '+24 ATK, +5% крит' },
        { id: 'shield', name: 'Щит', icon: '🛡️', cost: 130, atk: 0, hp: 110, armor: 6, rangeBonus: 0, sub: '+110 HP, +6 БР' },
        { id: 'boots', name: 'Сапоги', icon: '👢', cost: 160, atk: 6, hp: 40, armor: 2, rangeBonus: 1, maxCount: 1, sub: '+1 шаг (лимит 1)' },
        { id: 'potion', name: 'Зелье', icon: '🧪', cost: 70, heal: 140, sub: '+140 HP' },
        { id: 'dagger', name: 'Кинжал крита', icon: '🗡️', cost: 220, atk: 38, hp: 0, armor: 0, rangeBonus: 0, critChance: 0.25, sub: '+38 ATK, +25% крит' },
        { id: 'crown', name: 'Корона Тьмы', icon: '👑', cost: 340, atk: 45, hp: 180, armor: 8, rangeBonus: 0, critChance: 0.12, sub: 'Артефакт, +12% крит' },
        { id: 'aegis', name: 'Эгида', icon: '🔰', cost: 260, atk: 0, hp: 240, armor: 14, rangeBonus: 0, sub: '+240 HP, +14 БР' },
        { id: 'hammer', name: 'Молот титана', icon: '🔨', cost: 310, atk: 52, hp: 120, armor: 4, rangeBonus: 0, critChance: 0.10, sub: '+52 ATK, +10% крит' },
        { id: 'orb', name: 'Сфера маны', icon: '🔮', cost: 190, atk: 20, hp: 70, armor: 3, rangeBonus: 0, cdr: 1, sub: '-1 КД навыка' }
      ];
  
      const LANES = {
        top: [[1, 14], [1, 11], [1, 8], [1, 5], [1, 2], [1, 1], [4, 1], [8, 1], [12, 1], [15, 1]],
        mid: [[2, 14], [4, 12], [6, 10], [8, 8], [10, 6], [12, 4], [14, 2]],
        bot: [[2, 15], [5, 15], [8, 15], [11, 15], [14, 15], [15, 15], [15, 12], [15, 8], [15, 4], [15, 1]]
      };
  
      const DIRE_SPAWN_LANES = {
        top: [[14, 1], [12, 1], [8, 1], [4, 1], [1, 1], [1, 5], [1, 10], [1, 14]],
        mid: [[14, 2], [12, 4], [10, 6], [8, 8], [6, 10], [4, 12], [2, 14]],
        bot: [[15, 2], [15, 4], [15, 8], [15, 12], [15, 15], [11, 15], [6, 15], [2, 15]]
      };
  
      const FOREST_SET = new Set([
        '4,6', '5,6', '4,7', '5,7',
        '11,9', '12,9', '11,10', '12,10',
        '3,10', '4,10', '12,6', '13,6',
        '7,13', '9,3'
      ]);
  
      const TREE_CANDIDATE_CELLS = [
        [0, 12], [0, 11], [0, 9], [0, 8], [0, 6], [0, 5], [0, 4], [0, 3],
        [4, 16], [5, 16], [7, 16], [8, 16], [10, 16], [11, 16], [12, 16],
        [16, 11], [16, 10], [16, 8], [16, 7], [16, 5], [16, 4], [16, 3],
        [5, 0], [6, 0], [8, 0], [9, 0], [11, 0], [12, 0], [13, 0],
        [3, 7], [3, 8], [4, 5], [6, 6], [6, 7], [7, 5], [8, 4],
        [10, 9], [10, 10], [12, 11], [13, 8], [13, 9], [9, 12], [8, 13]
      ];
  
      let trees = [];
  
      const NEUTRAL_CAMPS = [
        { id: 'wolf_1', kind: 'wolf', name: 'Волк', x: 4, y: 7, hp: 185, atk: 34, armor: 4 },
        { id: 'golem_1', kind: 'golem', name: 'Голем', x: 5, y: 6, hp: 290, atk: 48, armor: 6 },
        { id: 'wolf_2', kind: 'wolf', name: 'Волк', x: 12, y: 9, hp: 185, atk: 34, armor: 4 },
        { id: 'golem_2', kind: 'golem', name: 'Голем', x: 11, y: 10, hp: 290, atk: 48, armor: 6 }
      ];
  
      const state = {
        turn: 1,
        activeTeam: 'radiant',
        activeClock: 'radiant',
        radTime: INITIAL_CLOCK_SEC,
        direTime: INITIAL_CLOCK_SEC,
        phase: 'move',
        busy: false,
        selectedId: null,
        manualQueue: [],
        actedManualIds: new Set(),
        actedAutoIds: new Set(),
        hoveredCell: null,
        attackCandidates: [],
        moveTargets: [],
        autoAllies: true,
        fogEnabled: true,
        units: [],
        logs: [],
        popups: [],
        projectiles: [],
        explored: new Set(),
        visible: new Set(),
        gold: 500,
        direGold: 500,
        waveTimer: 0,
        towerStreak: new Map(),
        winner: null
      };
  
      const key = (x, y) => `${x},${y}`;
      const inBounds = (x, y) => x >= 0 && y >= 0 && x < GRID && y < GRID;
      const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      const isMidRoad = (x, y) => Math.abs((x + y) - 16) <= 1;
      const isRiver = (x, y) => {
        const diff = Math.abs(x - y);
        return !isMidRoad(x, y) && diff <= 1 && (x + y >= 5 && x + y <= 27);
      };
      const isSideRoad = (x, y) =>
        (x === 1 && y >= 1 && y <= 15) ||
        (y === 1 && x >= 1 && x <= 15) ||
        (x === 15 && y >= 1 && y <= 15) ||
        (y === 15 && x >= 1 && x <= 15);
      const isRadiantBase = (x, y) => Math.hypot(x - 0.5, y - 16.5) <= 4.7;
      const isDireBase = (x, y) => Math.hypot(x - 16.5, y - 0.5) <= 4.7;
      const isTeamBase = (team, x, y) => (team === 'radiant' ? isRadiantBase(x, y) : isDireBase(x, y));
  
      function getLanePath(team, lane) {
        if (team === 'radiant') return LANES[lane];
        return DIRE_SPAWN_LANES[lane] || [...LANES[lane]].reverse();
      }
  
      function generateRandomTrees() {
        const blocked = new Set([
          '1,15', '15,1', '14,1', '15,0',
          '1,10', '1,6', '6,10', '4,12', '6,15', '10,15',
          '6,1', '10,1', '10,6', '12,4', '15,6', '15,10',
          '1,13', '2,13', '3,14', '3,15',
          '15,3', '14,3', '13,2', '13,1',
          '4,7', '5,6', '12,9', '11,10'
        ]);
        const pool = TREE_CANDIDATE_CELLS.filter(([x, y]) =>
          !blocked.has(key(x, y)) && !isSideRoad(x, y) && !isMidRoad(x, y) && !isRiver(x, y)
        );
        const shuffled = [...pool].sort(() => rng() - 0.5);
        const count = Math.min(shuffled.length, 24 + Math.floor(rng() * 9));
        trees = shuffled.slice(0, count).map(([x, y]) => ({
          x, y, variant: Math.floor(rng() * treeImages.length)
        }));
      }
  
      function formatClock(sec) {
        const s = Math.max(0, Math.floor(sec));
        return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      }
  
      function updateClocksUI() {
        el('radClock').textContent = formatClock(state.radTime);
        el('direClock').textContent = formatClock(state.direTime);
        el('radClockBox').classList.toggle('active', state.activeClock === 'radiant' && state.phase !== 'ended');
        el('direClockBox').classList.toggle('active', state.activeClock === 'dire' && state.phase !== 'ended');
        el('radClockBox').classList.toggle('low-time', state.radTime <= 60);
        el('direClockBox').classList.toggle('low-time', state.direTime <= 60);
      }
  
      function getCellOppositeColor(x, y) {
        if (isSideRoad(x, y) || isMidRoad(x, y)) return '#e2e8f0';
        if (isRiver(x, y)) return '#f8fafc';
        const light = (x + y) % 2 === 0;
        if (y >= x) return light ? '#739552' : '#ebecd0';
        return light ? '#3f4a48' : '#735353';
      }
  
      function getHpBarColor(u) {
        const x = Math.round(u.x), y = Math.round(u.y);
        if (isSideRoad(x, y) || isMidRoad(x, y) || isRiver(x, y)) {
          return u.team === 'radiant' ? '#81b64c' : u.team === 'dire' ? '#d9534f' : '#a29f99';
        }
        return getCellOppositeColor(x, y);
      }
  
      function turnsToBase(u) {
        if (!u || u.hp <= 0) return 0;
        const baseCoord = u.team === 'dire' ? [15, 1] : [1, 15];
        if (isTeamBase(u.team, u.x, u.y)) return 0;
        const dist = Math.hypot(u.x - baseCoord[0], u.y - baseCoord[1]);
        const effDist = Math.max(0, dist - 3.6);
        const step = u.kind === 'knight' ? 2.2 : (2 + u.rangeBonus);
        return Math.max(1, Math.ceil(effDist / step));
      }
  
      function isNexusProtected(target) {
        if (target.kind !== 'nexus') return false;
        return state.units.some(u => u.hp > 0 && u.team === target.team && u.kind === 'tower');
      }
  
      function estimateDamage(attacker, target, rawDmg) {
        if (!attacker || !target || target.hp <= 0) return 0;
        if (isNexusProtected(target)) return 0;
        return Math.max(8, Math.round(rawDmg - target.armor * 0.65));
      }
  
      function renderLogBox() {
        const box = el('combatLog');
        if (!box) return;
        box.innerHTML = '';
        for (const entry of state.logs.slice(0, 60)) {
          const row = document.createElement('div');
          row.className = `log-entry ${entry.cls || ''}`;
          row.textContent = `[T${entry.turn}] ${entry.text}`;
          box.appendChild(row);
        }
      }
  
      function logMsg(text, cls = '') {
        state.logs.unshift({ turn: state.turn, text, cls });
        if (state.logs.length > 120) state.logs.length = 120;
        renderLogBox();
      }
  
      function addPopup(x, y, text, color = '#e6e4e0') {
        state.popups.push({ x, y, text, color, life: 44 });
      }
  
      function spawnFireball(fromX, fromY, toX, toY, team, onHit) {
        state.projectiles.push({ fromX, fromY, toX, toY, progress: 0, speed: 0.095, team, onHit, done: false });
      }
  
      function waitProjectiles() {
        return new Promise((resolve) => {
          const check = () => {
            if (!state.projectiles.length || destroyed) resolve();
            else requestAnimationFrame(check);
          };
          check();
        });
      }
  
      function lungeUnitSmooth(attacker, target, duration = 260) {
        if (!attacker || !target || attacker.hp <= 0) return Promise.resolve();
        const dx = (target.x - attacker.x) * 0.56;
        const dy = (target.y - attacker.y) * 0.56;
        const start = performance.now();
        return new Promise((resolve) => {
          const tick = (now) => {
            if (destroyed) return resolve();
            const t = Math.min(1, (now - start) / duration);
            const wave = Math.sin(t * Math.PI);
            const ease = wave * wave * (3 - 2 * wave);
            attacker.lungeOffsetX = dx * ease;
            attacker.lungeOffsetY = dy * ease;
            if (t < 1) requestAnimationFrame(tick);
            else {
              attacker.lungeOffsetX = 0;
              attacker.lungeOffsetY = 0;
              resolve();
            }
          };
          requestAnimationFrame(tick);
        });
      }
  
      function makeUnit(opts) {
        return {
          id: opts.id, team: opts.team, kind: opts.kind, name: opts.name,
          x: opts.x, y: opts.y, renderX: opts.x, renderY: opts.y,
          lungeOffsetX: 0, lungeOffsetY: 0,
          homeX: opts.x, homeY: opts.y, hp: opts.hp, maxHp: opts.hp,
          atk: opts.atk, armor: opts.armor || 0, level: opts.level || 1,
          critChance: opts.critChance !== undefined ? opts.critChance : 0.12,
          xp: 0, respawn: 0, cd: 0, buffTurns: 0,
          lane: opts.lane || null, waypointIdx: opts.waypointIdx || 0,
          items: {}, rangeBonus: 0, returningToBase: false,
          autoMove: opts.autoMove !== undefined ? opts.autoMove : true,
          autoBuy: opts.autoBuy !== undefined ? opts.autoBuy : false
        };
      }
  
      const isHero = (u) => ['queen', 'rook', 'knight', 'bishop'].includes(u.kind);
      const isNeutral = (u) => u.team === 'neutral';
  
      function canControlTeam() {
        if (modeKind === 'online') return state.activeTeam === myTeam;
        if (modeKind === 'hotseat') return true;
        return state.activeTeam === 'radiant';
      }
  
      function hasHeroActedThisTurn(u) {
        return Boolean(
          u &&
          isHero(u) &&
          u.team === state.activeTeam &&
          (state.actedManualIds.has(u.id) || state.actedAutoIds.has(u.id))
        );
      }
  
      function formatBoughtItems(u) {
        const entries = Object.entries(u.items || {}).filter(([, c]) => c > 0);
        if (!entries.length) return '—';
        return entries.map(([id, c]) => `${ITEMS.find(i => i.id === id)?.icon || '•'}×${c}`).join(' ');
      }
  
      const getTeamGold = (team) => (team === 'dire' ? state.direGold : state.gold);
      const addTeamGold = (team, delta) => {
        if (team === 'dire') state.direGold += delta;
        else state.gold += delta;
      };
  
      function canBuyItemForUnit(u, item) {
        if (!u || u.hp <= 0 || !isTeamBase(u.team, u.x, u.y)) return false;
        if (getTeamGold(u.team) < item.cost) return false;
        if (item.maxCount && (u.items[item.id] || 0) >= item.maxCount) return false;
        return true;
      }
  
      function applyItemToUnit(u, item) {
        if (item.heal) {
          u.hp = Math.min(u.maxHp, u.hp + item.heal);
          addPopup(u.x, u.y, `+${item.heal} HP`, '#81b64c');
          return;
        }
        u.atk += item.atk || 0;
        u.maxHp += item.hp || 0;
        u.hp += item.hp || 0;
        u.armor += item.armor || 0;
        u.rangeBonus += item.rangeBonus || 0;
        u.critChance = Math.min(0.85, (u.critChance || 0.12) + (item.critChance || 0));
        u.items[item.id] = (u.items[item.id] || 0) + 1;
        addPopup(u.x, u.y, item.icon, '#f0be43');
      }
  
      function unitAt(x, y, filterFn = null) {
        return state.units.find(u => u.hp > 0 && u.x === x && u.y === y && (!filterFn || filterFn(u))) || null;
      }
  
      function getVisionRadius(u) {
        if (u.kind === 'tower') return 3;
        if (u.kind === 'nexus') return 4;
        if (isHero(u)) return 3;
        return 2;
      }
  
      function updateVision() {
        state.visible.clear();
        if (!state.fogEnabled || modeKind === 'hotseat') {
          for (let y = 0; y < GRID; y++) {
            for (let x = 0; x < GRID; x++) {
              state.visible.add(key(x, y));
              state.explored.add(key(x, y));
            }
          }
          return;
        }
        const viewerTeam = getViewerTeam();
        for (const u of state.units) {
          if (u.hp <= 0 || u.team !== viewerTeam) continue;
          const r = getVisionRadius(u);
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              const nx = u.x + dx, ny = u.y + dy;
              if (!inBounds(nx, ny)) continue;
              if (Math.hypot(dx, dy) <= r + 0.35) {
                const k = key(nx, ny);
                state.visible.add(k);
                state.explored.add(k);
              }
            }
          }
        }
      }
  
      function getMoveTargets(u) {
        if (!u || u.hp <= 0) return [];
        const targets = [];
        const maxStep = isHero(u) ? (2 + u.rangeBonus) : 1;
        const isEnemyTowerAt = (x, y) => state.units.some(v => v.hp > 0 && v.kind === 'tower' && v.team !== u.team && v.x === x && v.y === y);
        const canEnterCell = (x, y) => {
          if (isEnemyTowerAt(x, y)) return false;
          const occ = unitAt(x, y, v => v.kind !== 'tower');
          if (!occ || occ.id === u.id) return true;
          return occ.team === u.team && occ.kind === 'pawn' && isHero(u);
        };
        const addIfFree = (x, y) => {
          if (inBounds(x, y) && canEnterCell(x, y)) targets.push({ x, y });
        };
        if (u.kind === 'knight') {
          for (const [dx, dy] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) addIfFree(u.x + dx, u.y + dy);
          return targets;
        }
        const dirs =
          u.kind === 'rook' ? [[1,0],[-1,0],[0,1],[0,-1]] :
          u.kind === 'bishop' ? [[1,1],[1,-1],[-1,1],[-1,-1]] :
          [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        for (const [dx, dy] of dirs) {
          for (let step = 1; step <= maxStep; step++) {
            const nx = u.x + dx * step, ny = u.y + dy * step;
            if (!inBounds(nx, ny) || isEnemyTowerAt(nx, ny)) break;
            const occ = unitAt(nx, ny, v => v.kind !== 'tower');
            if (occ) {
              if (occ.team === u.team && occ.kind === 'pawn' && isHero(u)) continue;
              break;
            }
            targets.push({ x: nx, y: ny });
          }
        }
        return targets;
      }
  
      const getAdjacentEnemies = (u) => state.units.filter(other => other.hp > 0 && other.team !== u.team && cheb(u, other) <= 1);
  
      function rebuildManualQueue(preferredId = null) {
        const team = state.activeTeam;
        const manuals = state.units
          .filter(u => u.hp > 0 && u.team === team && isHero(u) && !u.autoMove)
          .map(u => u.id);
        state.manualQueue = manuals.filter(id => !state.actedManualIds.has(id) && !state.actedAutoIds.has(id));
        if (preferredId && state.manualQueue.includes(preferredId)) {
          selectHeroById(preferredId, true);
          return;
        }
        if (state.manualQueue.length > 0) {
          selectHeroById(state.manualQueue[0], true);
          return;
        }
        const fallback = state.units.find(u => u.hp > 0 && u.team === team && isHero(u));
        if (fallback) {
          state.selectedId = fallback.id;
          if (hasHeroActedThisTurn(fallback)) {
            state.moveTargets = [];
            state.attackCandidates = [];
          } else {
            state.moveTargets = getMoveTargets(fallback);
            state.attackCandidates = state.phase === 'move' ? getAdjacentEnemies(fallback) : [];
          }
        }
      }
  
      function canSkipTurnNow() {
        if (state.busy || state.phase === 'ended' || !canControlTeam()) return false;
        const aliveHeroes = state.units.filter(u => u.hp > 0 && u.team === state.activeTeam && isHero(u));
        if (aliveHeroes.length === 0) return true;
        return !aliveHeroes.some(h => {
          if (hasHeroActedThisTurn(h)) return false;
          return getMoveTargets(h).length > 0 || getAdjacentEnemies(h).length > 0 || (SKILLS[h.kind] && h.cd === 0);
        });
      }
  
      function runAutoBuyForHero(u) {
        if (!u || u.hp <= 0 || !isHero(u) || !u.autoBuy || !isTeamBase(u.team, u.x, u.y)) return;
        const potion = ITEMS.find(i => i.id === 'potion');
        if (u.hp < u.maxHp * 0.6 && canBuyItemForUnit(u, potion)) {
          addTeamGold(u.team, -potion.cost);
          applyItemToUnit(u, potion);
          logMsg(`${u.name} (автопокупка) взял «Зелье».`, 'gold');
        }
        const candidates = ITEMS.filter(i => !i.heal && (u.items[i.id] || 0) < (i.maxCount || 3)).sort((a, b) => a.cost - b.cost);
        for (const item of candidates) {
          if (!canBuyItemForUnit(u, item)) continue;
          addTeamGold(u.team, -item.cost);
          applyItemToUnit(u, item);
          logMsg(`${u.name} (автопокупка) купил «${item.name}».`, 'gold');
        }
      }
  
      function rollAttackDamage(attacker, rawDmg) {
        const chance = isHero(attacker) ? (attacker.critChance || 0.12) : 0;
        const isCrit = chance > 0 && rng() < chance;
        return { dmg: isCrit ? rawDmg * 1.75 : rawDmg, isCrit };
      }
  
      function finishGame(winnerTeam, reason = '') {
        if (state.phase === 'ended') return;
        state.winner = winnerTeam;
        state.phase = 'ended';
        playSound('gameEnd');
        playSound(winnerTeam === 'radiant' ? 'victoryRad' : 'victoryDire');
        el('endTitle').textContent = winnerTeam === 'radiant' ? 'Победа Сил Света!' : 'Победа Сил Тьмы!';
        el('endDesc').textContent = reason || (winnerTeam === 'radiant' ? `Трон Тьмы разрушен на ${state.turn}-м ходу.` : `Трон Света пал на ${state.turn}-м ходу.`);
        syncRestartAvailability();
        el('endBanner').classList.add('open');
        logMsg(el('endDesc').textContent, winnerTeam === 'radiant' ? 'gold' : 'dire');
        updateClocksUI();
      }
  
      function handleHeroKillAnnouncer(attacker, victim) {
        if (!attacker || !victim || !isHero(victim)) return;
        if (!firstBloodDone) {
          firstBloodDone = true;
          playAnnouncerDedup('firstBlood', 'firstBlood', 5000);
          logMsg(`FIRST BLOOD! ${attacker.name} убил ${victim.name}!`, 'gold');
          return;
        }
        heroKillStreaks.set(victim.id, 0);
        if (isHero(attacker)) {
          const streak = (heroKillStreaks.get(attacker.id) || 0) + 1;
          heroKillStreaks.set(attacker.id, streak);
          const mk = multiKillTracker.get(attacker.id) || { turn: -1, count: 0 };
          const multiCount = mk.turn === state.turn ? mk.count + 1 : 1;
          multiKillTracker.set(attacker.id, { turn: state.turn, count: multiCount });
          if (multiCount >= 4) {
            playAnnouncerDedup('multi_ultra', 'killUltra', 1800);
            logMsg(`ULTRA KILL! ${attacker.name} (x${multiCount}).`, 'gold');
          } else if (multiCount === 3) {
            playAnnouncerDedup('multi_triple', 'killTriple', 1800);
            logMsg(`TRIPLE KILL! ${attacker.name}.`, 'gold');
          } else if (multiCount === 2) {
            playAnnouncerDedup('multi_double', 'killDouble', 1800);
            logMsg(`DOUBLE KILL! ${attacker.name}.`, 'gold');
          } else if (streak >= 9) playAnnouncerDedup('streak_rampage', 'killRampage', 1800);
          else if (streak === 8) playAnnouncerDedup('streak_dominate', 'killDominate', 1800);
          else if (streak === 7) playAnnouncerDedup('streak_wicked', 'killWicked', 1800);
          else if (streak === 6) playAnnouncerDedup('streak_unstop', 'killUnstop', 1800);
          else if (streak === 5) playAnnouncerDedup('streak_mega', 'killMega', 1800);
          else if (streak === 4) playAnnouncerDedup('streak_monster', 'killMonster', 1800);
          else if (streak === 3) playAnnouncerDedup('streak_spree', 'killSpree', 1800);
        }
      }
  
      function dealDamage(attacker, target, rawDmg, isCrit = false) {
        if (target.hp <= 0) return false;
        if (isNexusProtected(target)) {
          addPopup(target.x, target.y, 'SHIELD', '#60a5fa');
          logMsg(`${target.name} защищён башнями (0 урона).`);
          return false;
        }
        const dmg = estimateDamage(attacker, target, rawDmg);
        target.hp -= dmg;
        if (target.kind === 'tower' && target.hp > 0) {
          playTowerAnnouncer('attack', target.lane, target.team);
        }
        addPopup(target.x, target.y, isCrit ? `CRIT -${dmg}!` : `-${dmg}`, isCrit ? '#ff9f1c' : (attacker.team === 'radiant' ? '#f0be43' : '#d9534f'));
        recordCombatEvent({
          type: 'hit',
          attackerId: attacker?.id || null,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          dmg,
          isCrit,
          team: attacker?.team || 'radiant'
        });
        if (isCrit) {
          logMsg(`КРИТ! ${attacker.name} нанёс ${dmg} урона по ${target.name}.`, attacker.team === 'radiant' ? 'gold' : 'dire');
        }
        if (target.hp <= 0) {
          target.hp = 0;
          target.returningToBase = false;
          if (target.kind === 'tower') {
            playTowerAnnouncer('fall', target.lane, target.team);
          }
          if (isHero(target)) {
            target.respawn = 5;
            handleHeroKillAnnouncer(attacker, target);
            logMsg(`${target.name} убит! Респавн через 5х.`, target.team);
          } else if (isNeutral(target)) {
            target.respawn = NEUTRAL_RESPAWN_TURNS;
            logMsg(`Лесной ${target.name} зачищен.`, 'gold');
          } else {
            logMsg(`${target.name} уничтожен!`, attacker.team);
          }
          const reward = target.kind === 'tower' ? 210 : isHero(target) ? 240 : target.kind === 'golem' ? 125 : target.kind === 'wolf' ? 65 : 42;
          if (attacker.team === 'radiant' || attacker.team === 'dire') {
            addTeamGold(attacker.team, reward);
            if (attacker.team === 'radiant') addPopup(target.x, target.y - 0.3, `+${reward}g`, '#f0be43');
          }
          if (target.kind === 'nexus') finishGame(attacker.team);
          return true;
        }
        return false;
      }
  
      async function performMeleeAttack(attacker, target) {
        if (attacker.hp <= 0 || target.hp <= 0) return;
        const bothPawns = target.kind === 'pawn' && attacker.kind === 'pawn';
        const counterMult = bothPawns ? 1.0 : 0.45;
        const targetCanCounter = target.kind !== 'tower' && target.kind !== 'nexus';
        const targetAtkSnapshot = target.atk;
        if (isHero(attacker)) await lungeUnitSmooth(attacker, target, 260);
        const atkRoll = rollAttackDamage(attacker, attacker.atk);
        const targetKilled = dealDamage(attacker, target, atkRoll.dmg, atkRoll.isCrit);
        let attackerKilled = false;
        if (targetCanCounter && (bothPawns || target.hp > 0)) {
          const cntRoll = rollAttackDamage(target, targetAtkSnapshot * counterMult);
          attackerKilled = dealDamage(target, attacker, cntRoll.dmg, cntRoll.isCrit);
        }
        if (targetKilled && !attackerKilled && target.kind !== 'tower' && target.kind !== 'nexus') {
          const fromX = attacker.x, fromY = attacker.y;
          attacker.x = target.x; attacker.y = target.y;
          recordCombatEvent({ type: 'move', unitId: attacker.id, fromX, fromY, toX: attacker.x, toY: attacker.y, team: attacker.team });
        }
        if (!attackerKilled) {
          attacker.xp += 22;
          if (attacker.xp >= attacker.level * 65) {
            attacker.level++;
            attacker.maxHp += 55;
            attacker.hp = Math.min(attacker.maxHp, attacker.hp + 28);
            attacker.atk += 9;
            if (isHero(attacker)) attacker.critChance = Math.min(0.85, (attacker.critChance || 0.12) + 0.02);
            addPopup(attacker.x, attacker.y, `LVL ${attacker.level}!`, '#81b64c');
            logMsg(`${attacker.name} достиг ${attacker.level} уровня!`, 'gold');
          }
        }
        if (isHero(attacker) || isHero(target)) playSound('capture');
        sendRealtimeSync(false);
      }
  
      async function castSkill(u) {
        const sk = SKILLS[u.kind];
        if (!sk || u.hp <= 0 || u.cd > 0) return false;
        u.cd = Math.max(1, sk.cd - (u.items.orb || 0));
        const lvlScale = 1 + (u.level - 1) * 0.22;
        let hitAny = false;
        if (u.kind === 'queen') {
          const dmg = Math.round(sk.baseDmg * lvlScale);
          const targets = state.units.filter(t => t.hp > 0 && t.team !== u.team && t.team !== 'neutral' && cheb(u, t) <= 2);
          if (targets[0]) await lungeUnitSmooth(u, targets[0]);
          for (const t of targets) { dealDamage(u, t, dmg, false); hitAny = true; }
          logMsg(`${u.name} (L${u.level}) применил «${sk.name}» (${dmg} ур.) по ${targets.length} целям.`, 'skill');
        } else if (u.kind === 'rook') {
          const hpBonus = 180 + (u.level - 1) * 35;
          const armorBonus = 12 + Math.floor((u.level - 1) * 2);
          u.maxHp += hpBonus; u.hp += hpBonus; u.armor += armorBonus; u.buffTurns = 3;
          addPopup(u.x, u.y, 'BASTION!', '#60a5fa');
          logMsg(`${u.name} (L${u.level}) активировал «${sk.name}» (+${hpBonus} HP, +${armorBonus} БР).`, 'skill');
        } else if (u.kind === 'knight') {
          const dmg = Math.round(sk.baseDmg * lvlScale);
          const targets = state.units.filter(t => t.hp > 0 && t.team !== u.team && cheb(u, t) <= 1);
          if (targets[0]) await lungeUnitSmooth(u, targets[0]);
          for (const t of targets) { dealDamage(u, t, dmg, false); hitAny = true; }
          logMsg(`${u.name} (L${u.level}) применил «${sk.name}» (${dmg} ур.).`, 'skill');
        } else if (u.kind === 'bishop') {
          const heal = Math.round(sk.baseHeal + (u.level - 1) * 28);
          const allies = state.units.filter(a => a.hp > 0 && a.team === u.team && isHero(a) && cheb(u, a) <= 2);
          for (const a of allies) { a.hp = Math.min(a.maxHp, a.hp + heal); addPopup(a.x, a.y, `+${heal}`, '#81b64c'); }
          logMsg(`${u.name} (L${u.level}) применил «${sk.name}» (+${heal} HP).`, 'skill');
        }
        if (hitAny && isHero(u)) playSound('capture');
        sendRealtimeSync(false);
        return true;
      }
  
      function spawnWave() {
        for (const team of ['radiant', 'dire']) {
          const aliveCreeps = state.units.filter(u => u.hp > 0 && u.kind === 'pawn' && u.team === team).length;
          const slots = Math.max(0, MAX_CREEPS_PER_TEAM - aliveCreeps);
          const toSpawn = Math.min(3, slots);
          const lanes = ['top', 'mid', 'bot'];
          for (let i = 0; i < toSpawn; i++) {
            const lane = lanes[i];
            const path = getLanePath(team, lane);
            const start = path[0];
            state.units.push(makeUnit({
              id: `${team[0]}c_${state.turn}_${lane}_${Math.floor(rng() * 1e6)}`,
              team, kind: 'pawn',
              name: team === 'radiant' ? `Крип (${lane})` : `Крип Тьмы (${lane})`,
              x: start[0], y: start[1], hp: 185, atk: 38, armor: 3, critChance: 0.05, lane, waypointIdx: 1
            }));
          }
        }
      }
  
      async function stepCreeps(team) {
        const creeps = state.units.filter(u => u.hp > 0 && u.kind === 'pawn' && u.team === team);
        for (const c of creeps) {
          if (c.hp <= 0) continue;
          const adjEnemy = getAdjacentEnemies(c)[0];
          if (adjEnemy) { await performMeleeAttack(c, adjEnemy); continue; }
          const path = getLanePath(team, c.lane);
          const wp = path[Math.min(c.waypointIdx, path.length - 1)];
          const dx = Math.sign(wp[0] - c.x), dy = Math.sign(wp[1] - c.y);
          const canPass = (nx, ny) => {
            if (!inBounds(nx, ny) || (nx === c.x && ny === c.y)) return false;
            const occ = unitAt(nx, ny);
            if (!occ) return true;
            if (occ.kind === 'tower' && occ.team !== c.team) return false;
            return occ.team === c.team && (occ.kind === 'tower' || occ.kind === 'nexus' || isHero(occ));
          };
          const fromX = c.x, fromY = c.y;
          let moved = false;
          for (const [nx, ny] of [[c.x+dx,c.y+dy],[c.x+dx,c.y],[c.x,c.y+dy]]) {
            if (canPass(nx, ny)) { c.x = nx; c.y = ny; moved = true; break; }
          }
          if (!moved) {
            for (const [nx, ny] of [[1,0],[-1,0],[0,1],[0,-1]].map(([ox,oy]) => [c.x+ox,c.y+oy])) {
              if (canPass(nx, ny) && Math.hypot(nx - wp[0], ny - wp[1]) <= Math.hypot(c.x - wp[0], c.y - wp[1])) {
                c.x = nx; c.y = ny; moved = true; break;
              }
            }
          }
          if (moved) {
            recordCombatEvent({ type: 'move', unitId: c.id, fromX, fromY, toX: c.x, toY: c.y, team: c.team });
          }
          if (Math.hypot(wp[0] - c.x, wp[1] - c.y) <= 1 && c.waypointIdx < path.length - 1) c.waypointIdx++;
        }
      }
  
      async function stepTowersAndNexus() {
        const structs = state.units.filter(u => u.hp > 0 && (u.kind === 'tower' || u.kind === 'nexus'));
        let fired = false;
        for (const s of structs) {
          const radius = s.kind === 'tower' ? 2 : 1;
          const enemies = state.units
            .filter(u => u.hp > 0 && u.team !== s.team && u.team !== 'neutral' && cheb(s, u) <= radius)
            .sort((a, b) => (a.kind === 'pawn' ? 0 : 1) - (b.kind === 'pawn' ? 0 : 1) || cheb(s, a) - cheb(s, b));
          if (!enemies.length) continue;
          const target = enemies[0];
          const prevKey = `${s.id}->${target.id}`;
          const streak = (state.towerStreak.get(prevKey) || 0) + 1;
          state.towerStreak.set(prevKey, streak);
          const dmgRaw = s.atk * (1 + Math.min(streak - 1, 3) * 0.25);
          fired = true;
          spawnFireball(s.x, s.y, target.x, target.y, s.team, () => dealDamage(s, target, dmgRaw, false));
        }
        if (fired) await waitProjectiles();
      }
  
      async function stepTeamAutoSequential(team) {
        const allies = state.units.filter(u =>
          u.hp > 0 && u.team === team && isHero(u) && u.autoMove &&
          !state.actedAutoIds.has(u.id) && !state.actedManualIds.has(u.id)
        );
        const enemyTeam = team === 'radiant' ? 'dire' : 'radiant';
        const baseCoord = team === 'radiant' ? [1, 15] : [15, 1];
        for (const h of allies) {
          if (state.phase === 'ended' || h.hp <= 0) break;
          runAutoBuyForHero(h);
          let acted = false;
          if (h.returningToBase) {
            const moves = getMoveTargets(h).sort((a, b) => Math.hypot(a.x - baseCoord[0], a.y - baseCoord[1]) - Math.hypot(b.x - baseCoord[0], b.y - baseCoord[1]));
            if (moves[0] && Math.hypot(moves[0].x - baseCoord[0], moves[0].y - baseCoord[1]) < Math.hypot(h.x - baseCoord[0], h.y - baseCoord[1])) {
              const fromX = h.x, fromY = h.y;
              h.x = moves[0].x; h.y = moves[0].y;
              recordCombatEvent({ type: 'move', unitId: h.id, fromX, fromY, toX: h.x, toY: h.y, team: h.team });
              if (isTeamBase(team, h.x, h.y)) { h.returningToBase = false; runAutoBuyForHero(h); logMsg(`${h.name} вернулся на базу.`, team); }
              acted = true;
            }
          } else {
            if (h.cd === 0 && getAdjacentEnemies(h).length) { await castSkill(h); acted = true; }
            const adj = getAdjacentEnemies(h)[0];
            if (adj) { await performMeleeAttack(h, adj); acted = true; }
            else {
              const enemyTarget = state.units.filter(u => u.hp > 0 && u.team === enemyTeam && u.kind !== 'nexus').sort((a, b) => cheb(h, a) - cheb(h, b))[0];
              const moves = getMoveTargets(h).sort((a, b) => Math.hypot(a.x - (enemyTarget?.x ?? 8), a.y - (enemyTarget?.y ?? 8)) - Math.hypot(b.x - (enemyTarget?.x ?? 8), b.y - (enemyTarget?.y ?? 8)));
              if (enemyTarget && moves[0] && Math.hypot(moves[0].x - enemyTarget.x, moves[0].y - enemyTarget.y) < Math.hypot(h.x - enemyTarget.x, h.y - enemyTarget.y)) {
                const fromX = h.x, fromY = h.y;
                h.x = moves[0].x; h.y = moves[0].y;
                recordCombatEvent({ type: 'move', unitId: h.id, fromX, fromY, toX: h.x, toY: h.y, team: h.team });
                playSound(team === 'radiant' ? 'moveSelf' : 'moveOpponent');
                acted = true;
                const afterAdj = getAdjacentEnemies(h)[0];
                if (afterAdj) await performMeleeAttack(h, afterAdj);
              }
            }
          }
          state.actedAutoIds.add(h.id);
          updateVision();
          updateUI();
          sendRealtimeSync(false);
          if (acted) await sleep(STEP_DELAY_MS);
        }
      }
  
      function tickRespawnsAndEconomy() {
        for (const u of state.units) {
          if (u.hp <= 0 && u.respawn > 0) {
            u.respawn--;
            if (u.respawn === 0) {
              u.x = u.homeX; u.y = u.homeY; u.renderX = u.homeX; u.renderY = u.homeY; u.hp = u.maxHp; u.cd = 0;
              addPopup(u.x, u.y, 'RESPAWN!', '#60a5fa');
              logMsg(`${u.name} возродился.`, u.team);
            }
          }
          if (u.hp > 0 && isHero(u)) {
            if (u.cd > 0) u.cd--;
            if (u.buffTurns > 0 && --u.buffTurns === 0) u.armor = Math.max(0, u.armor - 12);
            if (isTeamBase(u.team, u.x, u.y) && u.hp < u.maxHp) {
              const heal = Math.ceil(u.maxHp / 2.5);
              u.hp = Math.min(u.maxHp, u.hp + heal);
              addPopup(u.x, u.y, `+${heal}`, '#81b64c');
            }
          }
        }
        state.gold += 18;
        state.direGold += 18;
        for (const h of state.units.filter(u => u.hp > 0 && isHero(u) && u.autoBuy)) runAutoBuyForHero(h);
        state.waveTimer++;
        if (state.waveTimer % WAVE_INTERVAL === 0) {
          spawnWave();
          logMsg('На линии вышли новые волны крипов.', 'gold');
        }
      }
  
      function exportSnapshot() {
        const events = pendingAnnouncerEvents.slice();
        pendingAnnouncerEvents = [];
        const combatEvents = pendingCombatEvents.slice();
        pendingCombatEvents = [];
        return {
          turn: state.turn,
          activeTeam: state.activeTeam,
          activeClock: state.activeClock,
          radTime: state.radTime,
          direTime: state.direTime,
          gold: state.gold,
          direGold: state.direGold,
          waveTimer: state.waveTimer,
          winner: state.winner,
          logs: state.logs.slice(0, 60),
          announcerEvents: events,
          combatEvents,
          profile: {
            team: myTeam,
            name: playerMeta[myTeam]?.name || 'Игрок',
            country: playerMeta[myTeam]?.country || 'INT'
          },
          units: state.units.map(u => ({ ...u, items: { ...u.items } }))
        };
      }
  
      async function playRemoteCombatTimeline(events) {
        if (!Array.isArray(events) || !events.length) return;
        state.busy = true;
        for (const ev of events) {
          if (destroyed) break;
          if (ev.type === 'move') {
            const u = state.units.find(x => x.id === ev.unitId);
            if (u) {
              u.renderX = ev.fromX;
              u.renderY = ev.fromY;
              u.x = ev.toX;
              u.y = ev.toY;
              playSound(ev.team === getViewerTeam() ? 'moveSelf' : 'moveOpponent');
              await sleep(160);
            }
          } else if (ev.type === 'hit') {
            const atk = state.units.find(x => x.id === ev.attackerId);
            const tgt = state.units.find(x => x.id === ev.targetId);
            if (atk && tgt && isHero(atk)) {
              await lungeUnitSmooth(atk, { x: ev.targetX, y: ev.targetY }, 240);
            }
            addPopup(
              ev.targetX,
              ev.targetY,
              ev.isCrit ? `CRIT -${ev.dmg}!` : `-${ev.dmg}`,
              ev.isCrit ? '#ff9f1c' : (ev.team === 'radiant' ? '#f0be43' : '#d9534f')
            );
            if (atk && tgt && (isHero(atk) || isHero(tgt))) playSound('capture');
            await sleep(120);
          }
        }
        for (const u of state.units) {
          u.renderX = u.x;
          u.renderY = u.y;
          u.lungeOffsetX = 0;
          u.lungeOffsetY = 0;
        }
        state.busy = false;
        updateUI();
      }
  
      async function applySnapshot(snap) {
        if (!snap) return;
        if (snap.profile && snap.profile.team && snap.profile.team !== myTeam) {
          playerMeta[snap.profile.team] = {
            name: snap.profile.name || playerMeta[snap.profile.team]?.name || 'Соперник',
            country: snap.profile.country || playerMeta[snap.profile.team]?.country || 'INT'
          };
          syncPlayerHeaders();
        }
  
        const prevById = new Map(state.units.map(u => [u.id, {
          x: u.x,
          y: u.y,
          renderX: u.renderX,
          renderY: u.renderY,
          hp: u.hp
        }]));
  
        const prevActiveTeam = state.activeTeam;
        state.turn = snap.turn;
        state.activeTeam = snap.activeTeam;
        state.activeClock = snap.activeClock;
        state.radTime = snap.radTime;
        state.direTime = snap.direTime;
        state.gold = snap.gold;
        state.direGold = snap.direGold;
        state.waveTimer = snap.waveTimer;
        state.winner = snap.winner || null;
        if (Array.isArray(snap.logs)) {
          state.logs = snap.logs.slice(0, 120);
          renderLogBox();
        }
  
        const hasTimeline = Array.isArray(snap.combatEvents) && snap.combatEvents.length > 0;
        const movedEnemies = [];
        let damagedAny = false;
        const attackedTowers = [];
        const viewerTeam = getViewerTeam();
  
        state.units = (snap.units || []).map(u => {
          const prev = prevById.get(u.id);
          const startX = hasTimeline ? u.x : (prev ? prev.renderX : u.x);
          const startY = hasTimeline ? u.y : (prev ? prev.renderY : u.y);
          const unit = {
            ...u,
            renderX: startX,
            renderY: startY,
            lungeOffsetX: 0,
            lungeOffsetY: 0,
            items: { ...(u.items || {}) }
          };
          if (prev && u.team !== viewerTeam && (prev.x !== u.x || prev.y !== u.y)) {
            movedEnemies.push(unit);
          }
          if (prev && u.hp < prev.hp) {
            damagedAny = true;
            if (u.kind === 'tower') {
              attackedTowers.push(unit);
            }
          }
          return unit;
        });
  
        replayRemoteAnnouncerEvents(snap.announcerEvents);
        for (const twr of attackedTowers) {
          if (twr.hp > 0) playTowerAnnouncer('attack', twr.lane, twr.team, false);
          else playTowerAnnouncer('fall', twr.lane, twr.team, false);
        }
  
        if (hasTimeline) {
          await playRemoteCombatTimeline(snap.combatEvents);
        } else if (movedEnemies.length > 0) {
          playSound('moveOpponent');
        } else if (damagedAny) {
          playSound('capture');
        }
  
        if (prevActiveTeam !== state.activeTeam) {
          state.actedManualIds.clear();
          state.actedAutoIds.clear();
        }
        state.fogEnabled = true;
        state.phase = state.winner ? 'ended' : 'move';
        state.attackCandidates = [];
        updateVision();
        rebuildManualQueue();
        updateUI();
        updateClocksUI();
      }
  
      async function endCurrentTeamTurn(broadcastNet = true) {
        if (state.phase === 'ended' || state.busy) return;
        state.busy = true;
        const finishedTeam = state.activeTeam;
        state.activeClock = finishedTeam === 'radiant' ? 'dire' : 'radiant';
        updateClocksUI();
        updateUI();
  
        await stepTeamAutoSequential(finishedTeam);
        await stepCreeps(finishedTeam);
  
        if (modeKind === 'bot' && finishedTeam === 'radiant' && state.phase !== 'ended') {
          await stepTeamAutoSequential('dire');
          await stepCreeps('dire');
          await stepTowersAndNexus();
          tickRespawnsAndEconomy();
          if (state.phase !== 'ended') {
            state.turn++;
            state.activeTeam = 'radiant';
            state.activeClock = 'radiant';
          }
        } else {
          const nextTeam = finishedTeam === 'radiant' ? 'dire' : 'radiant';
          if (nextTeam === 'radiant') {
            await stepTowersAndNexus();
            tickRespawnsAndEconomy();
            state.turn++;
          }
          if (state.phase !== 'ended') {
            state.activeTeam = nextTeam;
            state.activeClock = nextTeam;
          }
        }
  
        if (state.phase !== 'ended') {
          state.phase = 'move';
          state.attackCandidates = [];
          state.actedManualIds.clear();
          state.actedAutoIds.clear();
          updateVision();
          rebuildManualQueue();
        }
        state.busy = false;
        updateUI();
        updateClocksUI();
  
        if (isOnline && broadcastNet) {
          sendRealtimeSync(true);
        }
      }
  
      async function onManualHeroCompleted(heroId) {
        if (heroId) state.actedManualIds.add(heroId);
        rebuildManualQueue();
        if (state.manualQueue.length > 0) {
          const nextHero = state.units.find(u => u.id === state.manualQueue[0]);
          if (nextHero) {
            logMsg(`Теперь ходит ${nextHero.name} (осталось ручных: ${state.manualQueue.length}).`, nextHero.team);
          }
          updateUI();
          return;
        }
        await endCurrentTeamTurn(true);
      }
  
      function selectHeroById(id, silent = false) {
        const u = state.units.find(x => x.id === id && x.hp > 0 && x.team === state.activeTeam && isHero(x));
        if (!u) return;
        state.selectedId = u.id;
        if (hasHeroActedThisTurn(u)) {
          state.moveTargets = [];
          state.attackCandidates = [];
          if (!silent) {
            logMsg(`${u.name} уже сходил в этом ходу.`, u.team);
            updateUI();
          }
          return;
        }
        state.moveTargets = getMoveTargets(u);
        state.attackCandidates = state.phase === 'move' ? getAdjacentEnemies(u) : [];
        if (!silent) updateUI();
      }
  
      function initGame(withStartSound = true) {
        syncCanvasHiDPI();
        syncPlayerHeaders();
        generateRandomTrees();
        state.turn = 1;
        state.activeTeam = 'radiant';
        state.activeClock = 'radiant';
        state.radTime = INITIAL_CLOCK_SEC;
        state.direTime = INITIAL_CLOCK_SEC;
        state.phase = 'move';
        state.busy = false;
        state.actedManualIds.clear();
        state.actedAutoIds.clear();
        state.manualQueue = [];
        state.attackCandidates = [];
        state.moveTargets = [];
        state.autoAllies = true;
        state.fogEnabled = true;
        state.units = [];
        state.logs = [];
        state.popups = [];
        state.projectiles = [];
        pendingAnnouncerEvents = [];
        pendingCombatEvents = [];
        recentTowerSoundAt.clear();
        battleBeginPlayedForRound = false;
        state.explored.clear();
        state.visible.clear();
        state.gold = 500;
        state.direGold = 500;
        state.waveTimer = 0;
        state.towerStreak.clear();
        announcerCooldown.clear();
        suppressTowerAttackUntilByTeam.radiant = 0;
        suppressTowerAttackUntilByTeam.dire = 0;
        firstBloodDone = false;
        heroKillStreaks.clear();
        multiKillTracker.clear();
        state.winner = null;
        syncRestartAvailability();
        el('endBanner').classList.remove('open');
        renderLogBox();
  
        state.units.push(makeUnit({ id: 'rad_nexus', team: 'radiant', kind: 'nexus', name: 'Король Света', x: 1, y: 15, hp: 1700, atk: 55, armor: 10, critChance: 0 }));
        state.units.push(makeUnit({ id: 'dire_nexus', team: 'dire', kind: 'nexus', name: 'Король Тьмы', x: 15, y: 1, hp: 1700, atk: 52, armor: 10, critChance: 0 }));
  
        const towers = [
          ['r_t1', 'radiant', 1, 10, 'top'], ['r_t2', 'radiant', 1, 6, 'top'],
          ['r_m1', 'radiant', 6, 10, 'mid'], ['r_m2', 'radiant', 4, 12, 'mid'],
          ['r_b1', 'radiant', 6, 15, 'bot'], ['r_b2', 'radiant', 10, 15, 'bot'],
          ['d_t1', 'dire', 6, 1, 'top'], ['d_t2', 'dire', 10, 1, 'top'],
          ['d_m1', 'dire', 10, 6, 'mid'], ['d_m2', 'dire', 12, 4, 'mid'],
          ['d_b1', 'dire', 15, 6, 'bot'], ['d_b2', 'dire', 15, 10, 'bot']
        ];
        for (const [id, team, x, y, lane] of towers) {
          state.units.push(makeUnit({ id, team, kind: 'tower', name: `Башня (${lane.toUpperCase()})`, x, y, hp: 2460, atk: 288, armor: 14, lane, critChance: 0 }));
        }
  
        const heroes = [
          ['queen', 'Ферзь', 1, 13, 480, 72, 7, 0.16],
          ['rook', 'Ладья', 2, 13, 640, 60, 13, 0.10],
          ['knight', 'Конь', 3, 14, 540, 65, 9, 0.20],
          ['bishop', 'Слон', 3, 15, 460, 56, 7, 0.12]
        ];
        for (const [kind, name, x, y, hp, atk, armor, critChance] of heroes) {
          state.units.push(makeUnit({ id: `rad_${kind}`, team: 'radiant', kind, name, x, y, hp, atk, armor, critChance, autoMove: true, autoBuy: true }));
        }
  
        const direHeroes = [
          ['queen', 'Ферзь', 15, 3, 460, 62, 6, 0.14],
          ['rook', 'Ладья', 14, 3, 610, 52, 11, 0.08],
          ['knight', 'Конь', 13, 2, 510, 56, 8, 0.16],
          ['bishop', 'Слон', 13, 1, 440, 48, 6, 0.10]
        ];
        for (const [kind, name, x, y, hp, atk, armor, critChance] of direHeroes) {
          state.units.push(makeUnit({ id: `dire_${kind}`, team: 'dire', kind, name, x, y, hp, atk, armor, critChance, autoMove: true, autoBuy: true }));
        }
  
        for (const camp of NEUTRAL_CAMPS) {
          state.units.push(makeUnit({ id: camp.id, team: 'neutral', kind: camp.kind, name: camp.name, x: camp.x, y: camp.y, hp: camp.hp, atk: camp.atk, armor: camp.armor, critChance: 0.08 }));
        }
  
        spawnWave();
        for (const h of state.units.filter(u => u.hp > 0 && isHero(u) && u.autoBuy)) runAutoBuyForHero(h);
        rebuildManualQueue(myTeam === 'dire' ? 'dire_queen' : 'rad_queen');
        updateVision();
        updateUI();
        updateClocksUI();
        startRandomOstForRound(withStartSound);
        if (withStartSound) playBattleBeginOnce();
        logMsg('v36: очередь снапшотов, симметричный туман, проверка top-башен.', 'gold');
      }
  
      function updateUI() {
        syncPlayerHeaders();
        el('turnCount').textContent = state.turn;
        const qSuffix = state.manualQueue.length ? ` (${state.manualQueue.length})` : '';
        el('phaseLabel').textContent = state.busy ? 'Ходы...' : state.phase === 'attack' ? 'Атака' : state.phase === 'ended' ? 'Конец' : `Выбор хода${qSuffix}`;
        actBtn('skipTurn').disabled = !canSkipTurnNow();
        actBtn('skipAttack').disabled = state.busy || state.phase !== 'attack' || !canControlTeam();
        actBtn('surrender').disabled = state.phase === 'ended' || opponentLeft;
        syncRestartAvailability();
        el('topGold').textContent = `${state.gold}g`;
        el('panelGold').textContent = `${getTeamGold(myTeam)}g`;
        el('direGold').textContent = `${state.direGold}g`;
        el('heroesHeader').textContent = state.activeTeam === 'radiant' ? `Герои • ${playerMeta.radiant.name}` : `Герои • ${playerMeta.dire.name}`;
  
        const rn = state.units.find(u => u.id === 'rad_nexus');
        const dn = state.units.find(u => u.id === 'dire_nexus');
        el('radNexusHp').textContent = `${rn ? rn.hp : 0}`;
        el('direNexusHp').textContent = `${dn ? dn.hp : 0}`;
  
        const heroList = el('heroList');
        heroList.innerHTML = '';
        const listTeam = (modeKind === 'hotseat') ? state.activeTeam : myTeam;
        for (const h of state.units.filter(u => u.team === listTeam && isHero(u))) {
          const isQueued = state.manualQueue.includes(h.id);
          const isActed = hasHeroActedThisTurn(h);
          const card = document.createElement('div');
          card.className = `hero-card ${h.id === state.selectedId ? 'selected' : ''} ${isQueued ? 'queued' : ''} ${isActed ? 'acted' : ''}`;
          card.onclick = () => selectHeroById(h.id);
          const critPct = Math.round((h.critChance || 0.12) * 100);
          card.innerHTML = `
            <div class="top-row"><span>${GLYPHS[h.kind]} ${h.name} L${h.level}</span><span class="hero-items-badge">${formatBoughtItems(h)}</span></div>
            <div class="sub">${h.hp > 0 ? `HP ${h.hp}/${h.maxHp} • ATK ${h.atk} • Крит ${critPct}%${isActed ? ' • Ход сделан' : ''}` : `Респавн: ${h.respawn}х`}</div>
          `;
          const actions = document.createElement('div');
          actions.className = 'card-actions';
          const checksRow = document.createElement('div');
          checksRow.className = 'checks-row';
  
          const autoLabel = document.createElement('label');
          autoLabel.className = 'auto-label';
          autoLabel.onclick = (e) => e.stopPropagation();
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = h.autoMove;
          chk.onchange = (e) => {
            e.stopPropagation();
            h.autoMove = chk.checked;
            rebuildManualQueue(h.autoMove ? null : h.id);
            updateUI();
          };
          autoLabel.append(chk, document.createTextNode('Автоход'));
  
          const buyLabel = document.createElement('label');
          buyLabel.className = 'auto-label';
          buyLabel.onclick = (e) => e.stopPropagation();
          const chkBuy = document.createElement('input');
          chkBuy.type = 'checkbox';
          chkBuy.checked = h.autoBuy;
          chkBuy.onchange = (e) => {
            e.stopPropagation();
            h.autoBuy = chkBuy.checked;
            if (h.autoBuy && isTeamBase(h.team, h.x, h.y)) runAutoBuyForHero(h);
            updateUI();
          };
          buyLabel.append(chkBuy, document.createTextNode('Автопокупка'));
  
          checksRow.append(autoLabel, buyLabel);
          const btnBase = document.createElement('button');
          btnBase.className = `mini-btn ${h.returningToBase ? 'returning' : ''}`;
          const onBase = isTeamBase(h.team, h.x, h.y);
          const eta = turnsToBase(h);
          btnBase.textContent = h.hp <= 0 ? 'Мёртв' : onBase ? 'На базе' : h.returningToBase ? `Идёт (~${eta}х)` : `На базу (~${eta}х)`;
          btnBase.disabled = h.hp <= 0 || onBase || !canControlTeam();
          btnBase.onclick = (e) => {
            e.stopPropagation();
            h.returningToBase = !h.returningToBase;
            logMsg(h.returningToBase ? `${h.name}: возврат на базу (~${turnsToBase(h)}х).` : `${h.name}: возврат отменён.`, h.team);
            updateUI();
          };
          actions.append(checksRow, btnBase);
          card.appendChild(actions);
          heroList.appendChild(card);
        }
  
        const sel = state.units.find(u => u.id === state.selectedId);
        const selActed = hasHeroActedThisTurn(sel);
        if (sel) {
          el('selectedMeta').textContent = `${sel.name} • ${LETTERS[sel.x]}${GRID - sel.y}`;
          const onBase = isTeamBase(sel.team, sel.x, sel.y);
          const critPct = Math.round((sel.critChance || 0.12) * 100);
          el('unitInfo').innerHTML = `HP <strong>${sel.hp}/${sel.maxHp}</strong> • ATK <strong>${sel.atk}</strong> • БР <strong>${sel.armor}</strong> • Крит <strong>${critPct}%</strong> • База: <strong>${onBase ? 'ДА' : 'НЕТ'}</strong>${selActed ? ' • Ход сделан' : ''}`;
          const sk = SKILLS[sel.kind];
          if (sk) {
            el('skillInfo').textContent = `${sk.name}: ${sk.desc} (${sel.cd > 0 ? `КД ${sel.cd}х` : 'Готов'})`;
            actBtn('skill').disabled = state.busy || sel.hp <= 0 || sel.cd > 0 || selActed || state.phase === 'ended' || !canControlTeam();
            actBtn('skill').textContent = sel.cd > 0 ? `КД ${sel.cd}х` : 'Навык';
          }
        }
  
        const shopList = el('shopList');
        shopList.innerHTML = '';
        const canShop = Boolean(sel && sel.hp > 0 && isTeamBase(sel.team, sel.x, sel.y) && canControlTeam());
        for (const item of ITEMS) {
          const btn = document.createElement('button');
          btn.className = 'shop-btn';
          const alreadyMax = Boolean(sel && item.maxCount && (sel.items[item.id] || 0) >= item.maxCount);
          btn.disabled = !canShop || alreadyMax || getTeamGold(sel.team) < item.cost;
          btn.innerHTML = `<span class="item-title">${item.icon} ${item.name}</span><span class="item-sub">${item.sub}</span><span class="item-meta">${alreadyMax ? 'Куплено (1/1)' : `${item.cost}g`}</span>`;
          btn.onclick = () => {
            if (!canBuyItemForUnit(sel, item)) return;
            addTeamGold(sel.team, -item.cost);
            applyItemToUnit(sel, item);
            logMsg(`${sel.name} купил «${item.name}».`, 'gold');
            updateUI();
          };
          shopList.appendChild(btn);
        }
      }
  
      function drawHpBarWithPreview(x, y, w, h, unit, previewDmg = 0, lethal = false, isCounter = false) {
        const rx = Math.round(x), ry = Math.round(y), rw = Math.round(w), rh = Math.round(h);
        ctx.fillStyle = 'rgba(24, 22, 19, 0.72)';
        drawRoundedRect(rx, ry, rw, rh, rh / 2); ctx.fill();
        const hpRatio = Math.max(0, unit.hp / unit.maxHp);
        if (hpRatio > 0) {
          ctx.fillStyle = getHpBarColor(unit);
          drawRoundedRect(rx, ry, rw * hpRatio, rh, rh / 2); ctx.fill();
        }
        if (previewDmg > 0 && unit.hp > 0) {
          const dmgRatio = Math.min(hpRatio, previewDmg / unit.maxHp);
          const startX = rx + rw * Math.max(0, hpRatio - dmgRatio);
          const segW = rw * dmgRatio;
          if (segW > 0) {
            ctx.fillStyle = isCounter ? 'rgba(240, 190, 67, 0.95)' : lethal ? 'rgba(220, 38, 38, 0.98)' : 'rgba(255, 77, 77, 0.88)';
            drawRoundedRect(startX, ry, segW, rh, rh / 2); ctx.fill();
          }
        }
      }
  
      function drawBoard() {
        ctx.clearRect(0, 0, BASE_LOGIC_SIZE, BASE_LOGIC_SIZE);
        for (let y = 0; y < GRID; y++) {
          for (let x = 0; x < GRID; x++) {
            const light = (x + y) % 2 === 0;
            const isRadiantSide = y >= x;
            ctx.fillStyle = isRadiantSide ? (light ? '#ebecd0' : '#739552') : (light ? '#735353' : '#3f4a48');
            ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            if (FOREST_SET.has(key(x, y))) {
              ctx.fillStyle = isRadiantSide ? 'rgba(26, 70, 42, 0.45)' : 'rgba(28, 36, 38, 0.52)';
              ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            }
            if (isSideRoad(x, y) || isMidRoad(x, y)) ctx.fillStyle = 'rgba(130, 92, 60, 0.52)', ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            if (isRiver(x, y)) ctx.fillStyle = 'rgba(30, 118, 166, 0.62)', ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)'; ctx.lineWidth = 1; ctx.strokeRect(x * CELL, y * CELL, CELL, CELL);
          }
        }
  
        for (const t of trees) {
          const k = key(t.x, t.y);
          if (state.fogEnabled && modeKind !== 'hotseat' && !state.explored.has(k)) continue;
          const img = treeImages[t.variant];
          const cx = (t.x + 0.5) * CELL, cy = (t.y + 0.5) * CELL;
          if (img && img.complete && img.naturalWidth > 0) {
            const size = Math.round(CELL * 0.88);
            ctx.drawImage(img, Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
          } else {
            ctx.beginPath(); ctx.arc(cx, cy, CELL * 0.28, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(22, 101, 52, 0.78)'; ctx.fill();
          }
        }
  
        ctx.save();
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        for (let y = 0; y < GRID; y++) { ctx.fillStyle = getCellOppositeColor(0, y); ctx.fillText(String(GRID - y), 3, y * CELL + 2); }
        ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        for (let x = 0; x < GRID; x++) { ctx.fillStyle = getCellOppositeColor(x, GRID - 1); ctx.fillText(LETTERS[x], (x + 1) * CELL - 3, GRID * CELL - 2); }
        ctx.restore();
  
        ctx.save();
        ctx.beginPath(); ctx.arc(0.5 * CELL, 16.5 * CELL, 4.7 * CELL, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(129, 182, 76, 0.14)'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(129, 182, 76, 0.65)'; ctx.stroke();
        ctx.beginPath(); ctx.arc(16.5 * CELL, 0.5 * CELL, 4.7 * CELL, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(217, 83, 79, 0.14)'; ctx.fill();
        ctx.strokeStyle = 'rgba(217, 83, 79, 0.65)'; ctx.stroke();
        ctx.restore();
  
        const selected = state.units.find(u => u.id === state.selectedId && u.hp > 0);
        const canSelectedAct = Boolean(selected && canControlTeam() && !hasHeroActedThisTurn(selected));
  
        if (state.phase === 'move' && !state.busy && canSelectedAct) {
          for (const m of state.moveTargets) {
            ctx.beginPath(); ctx.arc((m.x + 0.5) * CELL, (m.y + 0.5) * CELL, CELL * 0.16, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'; ctx.fill();
          }
        }
        if (canSelectedAct) {
          for (const t of state.attackCandidates) {
            ctx.strokeStyle = '#d9534f'; ctx.lineWidth = 3;
            ctx.strokeRect(t.x * CELL + 2, t.y * CELL + 2, CELL - 4, CELL - 4);
          }
        }
  
        for (const u of state.units) {
          const dx = u.x - u.renderX, dy = u.y - u.renderY;
          u.renderX = Math.abs(dx) < 0.005 ? u.x : u.renderX + dx * 0.24;
          u.renderY = Math.abs(dy) < 0.005 ? u.y : u.renderY + dy * 0.24;
        }
  
        const previewTarget = (canSelectedAct && state.hoveredCell)
          ? state.attackCandidates.find(t => t.x === state.hoveredCell.x && t.y === state.hoveredCell.y) || null
          : null;
  
        const viewerTeam = getViewerTeam();
        const structs = state.units.filter(u => u.hp > 0 && (u.kind === 'tower' || u.kind === 'nexus'));
        for (const s of structs) {
          if (state.fogEnabled && modeKind !== 'hotseat' && s.team !== viewerTeam && !state.visible.has(key(s.x, s.y))) continue;
          const creepsHere = state.units.filter(u => u.hp > 0 && u.kind === 'pawn' && u.x === s.x && u.y === s.y);
          const heroesHere = state.units.filter(u => u.hp > 0 && isHero(u) && u.x === s.x && u.y === s.y);
          const hasCrowd = (creepsHere.length + heroesHere.length) > 0;
          const cx = (s.x + 0.5) * CELL, cy = (s.y + 0.5) * CELL;
          const sprite = s.kind === 'tower' ? getTowerSprite(s.team) : getSpriteForUnit(s);
          ctx.save();
          if (hasCrowd) ctx.globalAlpha = 0.45;
          if (sprite) {
            const size = Math.round(CELL * (hasCrowd ? 0.58 : 0.9));
            const ox = hasCrowd ? -CELL * 0.18 : 0;
            const oy = hasCrowd ? -CELL * 0.14 : -2;
            ctx.drawImage(sprite, Math.round(cx - size / 2 + ox), Math.round(cy - size / 2 + oy), size, size);
          } else {
            ctx.beginPath(); ctx.arc(cx, cy, CELL * (hasCrowd ? 0.22 : 0.36), 0, Math.PI * 2);
            ctx.fillStyle = s.team === 'radiant' ? 'rgba(95,140,52,0.92)' : 'rgba(185,28,28,0.92)'; ctx.fill();
          }
          ctx.restore();
          const pDmg = (selected && previewTarget?.id === s.id) ? estimateDamage(selected, s, selected.atk) : 0;
          drawHpBarWithPreview(s.x * CELL + CELL * 0.08, (s.y + 1) * CELL - 8, CELL * 0.84, 6, s, pDmg, pDmg >= s.hp, false);
        }
  
        for (const u of state.units.filter(u => u.hp > 0 && (u.kind === 'pawn' || isNeutral(u)))) {
          if (state.fogEnabled && modeKind !== 'hotseat' && u.team !== viewerTeam && !state.visible.has(key(u.x, u.y))) continue;
          const hasStruct = structs.some(s => s.x === u.x && s.y === u.y);
          const hasHero = state.units.some(h => h.hp > 0 && isHero(h) && h.x === u.x && h.y === u.y);
          const rx = u.renderX + (u.lungeOffsetX || 0), ry = u.renderY + (u.lungeOffsetY || 0);
          const ox = hasStruct ? CELL * 0.14 : (hasHero ? -CELL * 0.14 : 0);
          const oy = hasStruct ? CELL * 0.04 : (hasHero ? CELL * 0.08 : -2);
          const cx = (rx + 0.5) * CELL + ox, cy = (ry + 0.5) * CELL + oy;
          const sprite = getSpriteForUnit(u);
          const size = Math.round(CELL * ((hasStruct || hasHero) ? 0.56 : 0.74));
          if (sprite) ctx.drawImage(sprite, Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
          else {
            ctx.beginPath(); ctx.arc(cx, cy, size * 0.42, 0, Math.PI * 2);
            ctx.fillStyle = u.team === 'radiant' ? 'rgba(95,140,52,0.92)' : u.team === 'dire' ? 'rgba(185,28,28,0.92)' : 'rgba(75,85,99,0.9)'; ctx.fill();
          }
          if (!hasStruct && !hasHero) {
            drawHpBarWithPreview(rx * CELL + CELL * 0.09, (ry + 1) * CELL - 8, CELL * 0.82, 6, u, 0, false, false);
          }
        }
  
        for (const u of state.units.filter(u => u.hp > 0 && isHero(u))) {
          if (state.fogEnabled && modeKind !== 'hotseat' && u.team !== viewerTeam && !state.visible.has(key(u.x, u.y))) continue;
          const hasStruct = structs.some(s => s.x === u.x && s.y === u.y);
          const rx = u.renderX + (u.lungeOffsetX || 0), ry = u.renderY + (u.lungeOffsetY || 0);
          const cx = (rx + 0.5) * CELL, cy = (ry + 0.5) * CELL - 2;
          if (u.id === state.selectedId) {
            ctx.strokeStyle = hasHeroActedThisTurn(u) ? '#a29f99' : '#f0be43';
            ctx.lineWidth = 2.5;
            ctx.strokeRect(u.x * CELL + 2, u.y * CELL + 2, CELL - 4, CELL - 4);
          }
          const sprite = getSpriteForUnit(u);
          const size = Math.round(CELL * 0.86);
          ctx.save();
          if (hasHeroActedThisTurn(u)) ctx.globalAlpha = 0.65;
          if (sprite) ctx.drawImage(sprite, Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
          else {
            ctx.beginPath(); ctx.arc(cx, cy, CELL * 0.32, 0, Math.PI * 2);
            ctx.fillStyle = u.team === 'radiant' ? 'rgba(95,140,52,0.92)' : 'rgba(185,28,28,0.92)'; ctx.fill();
          }
          ctx.restore();
          ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
          ctx.fillStyle = '#f0be43'; ctx.fillText(`L${u.level}`, (rx + 1) * CELL - 2, ry * CELL + 2);
          if (!hasStruct) {
            let pDmg = 0, lethal = false, isCounter = false;
            if (selected && previewTarget) {
              if (previewTarget.id === u.id) { pDmg = estimateDamage(selected, u, selected.atk); lethal = pDmg >= u.hp; }
              else if (selected.id === u.id && u.kind !== 'tower' && u.kind !== 'nexus') {
                const mult = (selected.kind === 'pawn' && previewTarget.kind === 'pawn') ? 1.0 : 0.45;
                pDmg = estimateDamage(previewTarget, u, previewTarget.atk * mult);
                lethal = pDmg >= u.hp; isCounter = true;
              }
            }
            drawHpBarWithPreview(rx * CELL + CELL * 0.09, (ry + 1) * CELL - 8, CELL * 0.82, 6, u, pDmg, lethal, isCounter);
          }
        }
  
        for (let i = state.projectiles.length - 1; i >= 0; i--) {
          const pr = state.projectiles[i];
          pr.progress = Math.min(1, pr.progress + pr.speed);
          const px = (pr.fromX + (pr.toX - pr.fromX) * pr.progress + 0.5) * CELL;
          const py = (pr.fromY + (pr.toY - pr.fromY) * pr.progress + 0.5) * CELL;
          ctx.save();
          const grad = ctx.createRadialGradient(px, py, 2, px, py, CELL * 0.34);
          if (pr.team === 'radiant') {
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.45, '#fef08a');
            grad.addColorStop(1, 'rgba(255,255,255,0)');
          } else {
            grad.addColorStop(0, '#fff1f2');
            grad.addColorStop(0.45, '#ef4444');
            grad.addColorStop(1, 'rgba(220,38,38,0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(px, py, CELL * 0.34, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = pr.team === 'radiant' ? '#ffffff' : '#ff4d4d';
          ctx.beginPath(); ctx.arc(px, py, CELL * 0.13, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          if (pr.progress >= 1 && !pr.done) {
            pr.done = true; pr.onHit?.(); state.projectiles.splice(i, 1);
          }
        }
  
        if (state.fogEnabled && modeKind !== 'hotseat') {
          for (let y = 0; y < GRID; y++) {
            for (let x = 0; x < GRID; x++) {
              const k = key(x, y);
              if (!state.visible.has(k)) {
                ctx.fillStyle = state.explored.has(k) ? 'rgba(20, 19, 17, 0.44)' : 'rgba(20, 19, 17, 0.80)';
                ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
              }
            }
          }
        }
  
        for (let i = state.popups.length - 1; i >= 0; i--) {
          const p = state.popups[i];
          ctx.save(); ctx.globalAlpha = Math.max(0, p.life / 44);
          ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = p.color;
          ctx.fillText(p.text, (p.x + 0.5) * CELL, (p.y + 0.25) * CELL - (44 - p.life) * 0.45);
          ctx.restore();
          if (--p.life <= 0) state.popups.splice(i, 1);
        }
      }
  
      const onMouseMove = (e) => {
        const rect = canvas.getBoundingClientRect();
        const x = Math.floor(((e.clientX - rect.left) / rect.width) * GRID);
        const y = Math.floor(((e.clientY - rect.top) / rect.height) * GRID);
        state.hoveredCell = inBounds(x, y) ? { x, y } : null;
      };
      const onMouseLeave = () => { state.hoveredCell = null; };
      const onCanvasClick = async (e) => {
        ensureMusicPlaying();
        if (state.phase === 'ended' || state.busy || !canControlTeam()) return;
        const rect = canvas.getBoundingClientRect();
        const x = Math.floor(((e.clientX - rect.left) / rect.width) * GRID);
        const y = Math.floor(((e.clientY - rect.top) / rect.height) * GRID);
        if (!inBounds(x, y)) return;
  
        const selected = state.units.find(u => u.id === state.selectedId && u.hp > 0);
        if (selected && hasHeroActedThisTurn(selected)) {
          const clickedUnit = unitAt(x, y, u => isHero(u) && u.team === state.activeTeam);
          if (clickedUnit && state.phase === 'move') selectHeroById(clickedUnit.id);
          return;
        }
  
        if (selected) {
          const target = state.attackCandidates.find(t => t.x === x && t.y === y);
          if (target) {
            state.busy = true;
            selected.returningToBase = false;
            await performMeleeAttack(selected, target);
            state.phase = 'move'; state.attackCandidates = []; state.busy = false;
            if (!selected.autoMove) await onManualHeroCompleted(selected.id);
            else { state.actedAutoIds.add(selected.id); await endCurrentTeamTurn(true); }
            return;
          }
        }
        const clickedUnit = unitAt(x, y, u => isHero(u) && u.team === state.activeTeam);
        if (clickedUnit && state.phase === 'move') { selectHeroById(clickedUnit.id); return; }
        if (state.phase === 'move' && selected && state.moveTargets.some(m => m.x === x && m.y === y)) {
          selected.returningToBase = false;
          const fromX = selected.x, fromY = selected.y;
          selected.x = x; selected.y = y;
          recordCombatEvent({ type: 'move', unitId: selected.id, fromX, fromY, toX: x, toY: y, team: selected.team });
          playSound(selected.team === getViewerTeam() ? 'moveSelf' : 'moveOpponent');
          state.moveTargets = [];
          updateVision();
          updateUI();
          sendRealtimeSync(false);
          const enemies = getAdjacentEnemies(selected);
          if (enemies.length) {
            state.phase = 'attack'; state.attackCandidates = enemies;
            updateVision(); updateUI();
            logMsg(`${selected.name} подошёл вплотную — выберите цель или пропустите атаку.`, selected.team);
          } else if (!selected.autoMove) {
            await onManualHeroCompleted(selected.id);
          } else {
            state.actedAutoIds.add(selected.id);
            await endCurrentTeamTurn(true);
          }
        }
      };
  
      canvas.addEventListener('mousemove', onMouseMove);
      canvas.addEventListener('mouseleave', onMouseLeave);
      canvas.addEventListener('click', onCanvasClick);
  
      const openConfirm = (title, desc, fn) => {
        pendingConfirmAction = fn;
        el('confirmTitle').textContent = title;
        el('confirmDesc').textContent = desc;
        el('confirmModal').classList.add('open');
      };
      const closeConfirm = () => { pendingConfirmAction = null; el('confirmModal').classList.remove('open'); };
  
      actBtn('menu').onclick = () => {
        if (state.phase === 'ended' || opponentLeft) {
          context.backToMenu?.();
          return;
        }
        openConfirm(
          'Выйти из игры?',
          'Если вы выйдете сейчас, вам будет засчитано поражение.',
          () => {
            const loserTeam = modeKind === 'hotseat' ? state.activeTeam : myTeam;
            const winnerTeam = loserTeam === 'radiant' ? 'dire' : 'radiant';
            if (isOnline) context.net?.send?.({ type: 'SURRENDER' });
            finishGame(winnerTeam, 'Игрок вышел в меню режимов (поражение).');
            context.backToMenu?.();
          }
        );
      };
      actBtn('endMenu').onclick = () => context.backToMenu?.();
      actBtn('music').onclick = (e) => {
        musicEnabled = !musicEnabled;
        e.target.classList.toggle('active', musicEnabled);
        e.target.textContent = `OST: ${musicEnabled ? 'ВКЛ' : 'ВЫКЛ'}`;
        if (musicEnabled) ensureMusicPlaying(); else ostAudio.pause();
      };
      actBtn('surrender').onclick = () => {
        if (state.phase === 'ended' || opponentLeft) return;
        openConfirm('Сдаться?', 'Признать поражение в текущем матче?', () => {
          if (isOnline) context.net?.send?.({ type: 'SURRENDER' });
          finishGame(myTeam === 'radiant' ? 'dire' : 'radiant', 'Вы сдались.');
        });
      };
      actBtn('restart').onclick = () => {
        if (isOnline && opponentLeft) return;
        openConfirm('Новая игра?', 'Сбросить текущий матч?', () => {
          initGame(true);
          if (isOnline) context.net?.send?.({ type: 'ACTION', action: { kind: 'RESTART', snapshot: exportSnapshot() } });
        });
      };
      actBtn('confirmCancel').onclick = closeConfirm;
      actBtn('confirmOk').onclick = () => { const fn = pendingConfirmAction; closeConfirm(); fn?.(); };
      actBtn('playAgain').onclick = () => {
        if (isOnline && opponentLeft) return;
        initGame(true);
        if (isOnline) context.net?.send?.({ type: 'ACTION', action: { kind: 'RESTART', snapshot: exportSnapshot() } });
      };
      actBtn('skill').onclick = async () => {
        const sel = state.units.find(u => u.id === state.selectedId && u.hp > 0);
        if (!sel || !isHero(sel) || sel.cd > 0 || hasHeroActedThisTurn(sel)) return;
        state.busy = true;
        const ok = await castSkill(sel);
        state.busy = false;
        if (ok) {
          if (!sel.autoMove) await onManualHeroCompleted(sel.id);
          else { state.actedAutoIds.add(sel.id); await endCurrentTeamTurn(true); }
        }
      };
      actBtn('skipTurn').onclick = async () => {
        if (!canSkipTurnNow()) return;
        state.phase = 'move'; state.attackCandidates = []; state.manualQueue = [];
        logMsg('Ходить нечем — ход передан дальше.', state.activeTeam);
        await endCurrentTeamTurn(true);
      };
      actBtn('skipAttack').onclick = async () => {
        if (state.phase !== 'attack' || state.busy) return;
        const sel = state.units.find(u => u.id === state.selectedId);
        state.phase = 'move'; state.attackCandidates = [];
        if (sel && !sel.autoMove) await onManualHeroCompleted(sel.id);
        else { if (sel) state.actedAutoIds.add(sel.id); await endCurrentTeamTurn(true); }
      };
  
      const onResize = () => syncCanvasHiDPI();
      window.addEventListener('resize', onResize);
      window.visualViewport?.addEventListener('resize', onResize);
  
      const clockTimer = setInterval(() => {
        if (state.phase === 'ended' || destroyed) return;
        if (state.activeClock === 'radiant') {
          state.radTime = Math.max(0, state.radTime - 1);
          if (state.radTime === 0) finishGame('dire', 'Время вышло.');
        } else {
          state.direTime = Math.max(0, state.direTime - 1);
          if (state.direTime === 0) finishGame('radiant', 'Время вышло.');
        }
        updateClocksUI();
      }, 1000);
  
      let rafId = 0;
      const loop = () => {
        if (destroyed) return;
        drawBoard();
        rafId = requestAnimationFrame(loop);
      };
  
      this._onNetworkMessage = (msg) => {
        if (msg.type === 'OPPONENT_ACTION' && msg.action) {
          if (msg.action.kind === 'PROFILE_SYNC' && msg.action.profile) {
            const p = msg.action.profile;
            if (p.team && p.team !== myTeam) {
              playerMeta[p.team] = {
                name: p.name || playerMeta[p.team]?.name || 'Соперник',
                country: p.country || playerMeta[p.team]?.country || 'INT'
              };
              syncPlayerHeaders();
              updateUI();
            }
          } else if (msg.action.kind === 'MOBA_SYNC' || msg.action.kind === 'RESTART') {
            if (opponentLeft && msg.action.kind === 'RESTART') return;
            enqueueSnapshot(msg.action.snapshot);
          }
        } else if (msg.type === 'SURRENDER' || msg.type === 'OPPONENT_FORFEIT') {
          opponentLeft = true;
          finishGame(myTeam, 'Соперник вышел из матча. Новая игра недоступна.');
        }
      };
  
      initGame(true);
      if (isOnline) {
        context.net?.send?.({
          type: 'ACTION',
          action: {
            kind: 'PROFILE_SYNC',
            profile: {
              team: myTeam,
              name: playerMeta[myTeam]?.name || 'Игрок',
              country: playerMeta[myTeam]?.country || 'INT'
            }
          }
        });
      }
      rafId = requestAnimationFrame(loop);
  
      this._cleanup = () => {
        destroyed = true;
        cancelAnimationFrame(rafId);
        clearInterval(clockTimer);
        window.removeEventListener('resize', onResize);
        window.visualViewport?.removeEventListener('resize', onResize);
        document.removeEventListener('pointerdown', onFirstUserGesture);
        document.removeEventListener('keydown', onFirstUserGesture);
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('mouseleave', onMouseLeave);
        canvas.removeEventListener('click', onCanvasClick);
        ostAudio.removeEventListener('ended', onOstEnded);
        ostAudio.pause();
      };
    },
  
    unmount() {
      this._cleanup?.();
      this._cleanup = null;
      this._onNetworkMessage = null;
    },
  
    onNetworkMessage(msg) {
      this._onNetworkMessage?.(msg);
    }
  };
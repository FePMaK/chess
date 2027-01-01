/* Проверка конструктора колоды (8 карт) в public/modes/chessroyale.html.
   Запуск:  node validate-deck.js
   Ничего не меняет, только читает файл и печатает результаты проверок. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, 'public', 'modes', 'chessroyale.html');
const html = fs.readFileSync(htmlPath, 'utf8');

let failures = 0;
const ok = (cond, msg) => {
  if (cond) {
    console.log('  ok   ' + msg);
  } else {
    failures++;
    console.log('  FAIL ' + msg);
  }
};

// ── 1. Инлайн-скрипт ───────────────────────────────────────────────────────────
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) {
  console.error('Не найден <script> в ' + htmlPath);
  process.exit(1);
}
const src = scriptMatch[1];

// ── 2. Синтаксис всего скрипта игры ───────────────────────────────────────────
try {
  new Function(src);
  ok(true, `синтаксис инлайн-скрипта корректен (${src.length} символов)`);
} catch (e) {
  ok(false, 'синтаксис инлайн-скрипта: ' + e.message);
  process.exit(1);
}

// ── 3. Нужные элементы разметки ───────────────────────────────────────────────
['deckModal', 'deckTitle', 'deckTimer', 'deckStatus', 'deckStatusMe', 'deckStatusOpp',
  'deckPresets', 'deckSlots', 'deckPool', 'deckHint', 'deckRandomBtn', 'deckConfirmBtn',
  'deckNavBtn', 'modalNewDeckBtn'].forEach((id) => {
  ok(html.includes('id="' + id + '"'), 'в разметке есть #' + id);
});

// ── 4. Вырезаем CARDS + хелперы колоды и считаем их в песочнице ───────────────
const cardsStart = src.indexOf('const CARDS = {');
const deckOrderAt = src.indexOf('const DECK_ORDER = Object.keys(CARDS);');
const sliceStart = src.indexOf('const DECK_SIZE = 8;');
const sliceEnd = src.indexOf('// ── Пикер колоды');
const createDeckStart = src.indexOf('function createPlayerDeck');
const createDeckEnd = src.indexOf('function createTowers');
if ([cardsStart, deckOrderAt, sliceStart, sliceEnd, createDeckStart, createDeckEnd].some((i) => i < 0)) {
  console.error('Не найдены маркеры кода для проверки логики колоды');
  process.exit(1);
}

const code = [
  src.slice(cardsStart, deckOrderAt),
  'const DECK_ORDER = Object.keys(CARDS);',
  'function shuffleArray(a){const r=a.slice();for(let i=r.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[r[i],r[j]]=[r[j],r[i]];}return r;}',
  'const store = {};',
  'const localStorage = {getItem:(k)=>(k in store?store[k]:null),setItem:(k,v)=>{store[k]=String(v);},removeItem:(k)=>{delete store[k];}};',
  src.slice(sliceStart, sliceEnd),
  src.slice(createDeckStart, createDeckEnd),
  'globalThis.__api = {CARDS, DECK_ORDER, DECK_SIZE, HAND_SIZE, DECK_PRESETS, CARD_ICON_SRC, DECK_STORAGE_KEY,'
  + ' sanitizeDeck, fillDeckRandomly, randomDeckCards, getPreset, pickRandomBotPreset, loadSavedDeck, saveDeck,'
  + ' avgCost, deckNamesText, cardIconHtml, createPlayerDeck, store};'
].join('\n');

const sandbox = {};
vm.createContext(sandbox);
try {
  vm.runInContext(code, sandbox, {filename: 'chessroyale-deck-slice.js'});
  ok(true, 'хелперы колоды вычисляются без ошибок');
} catch (e) {
  ok(false, 'вычисление хелперов колоды: ' + e.message);
  process.exit(1);
}
const api = sandbox.__api;

// ── 5. Пресеты ────────────────────────────────────────────────────────────────
const presets = api.DECK_PRESETS;
ok(Array.isArray(presets) && presets.length === 8, `пресетов: ${presets.length} (ожидалось 8)`);
const seenPresetIds = new Set();
for (const p of presets) {
  ok(!seenPresetIds.has(p.id), `[${p.id}] id пресета уникален`);
  seenPresetIds.add(p.id);
  ok(Array.isArray(p.cards) && p.cards.length === api.DECK_SIZE, `[${p.id}] ровно ${api.DECK_SIZE} карт`);
  ok(new Set(p.cards).size === p.cards.length, `[${p.id}] карты не повторяются`);
  const unknown = p.cards.filter((id) => !api.CARDS[id]);
  ok(unknown.length === 0, `[${p.id}] все id есть в CARDS${unknown.length ? ' -> ' + unknown.join(',') : ''}`);
  ok(p.cards.some((id) => api.CARDS[id] && api.CARDS[id].atk > 0), `[${p.id}] есть карта с уроном (atk > 0)`);
  console.log(`       ${p.id}: «${p.name}» — средняя цена ${api.avgCost(p.cards).toFixed(2)}`);
}

// ── 6. sanitizeDeck / fillDeckRandomly / randomDeckCards ──────────────────────
const s1 = api.sanitizeDeck(['pawn', 'pawn', null, 42, 'nope', 'knight']);
ok(JSON.stringify(s1) === JSON.stringify(['pawn', 'knight']), 'sanitizeDeck чистит мусор и дубли: ' + JSON.stringify(s1));
ok(api.sanitizeDeck('pawn').length === 0 && api.sanitizeDeck(null).length === 0, 'sanitizeDeck(не массив) -> []');
const big = api.sanitizeDeck(api.DECK_ORDER.concat(api.DECK_ORDER));
ok(big.length === api.DECK_SIZE && new Set(big).size === api.DECK_SIZE, 'sanitizeDeck режет до 8 уникальных карт');

const filled = api.fillDeckRandomly(['pawn', 'pawn', 'нет такой']);
ok(filled.length === api.DECK_SIZE && new Set(filled).size === api.DECK_SIZE && filled[0] === 'pawn',
  'fillDeckRandomly добивает до 8 уникальных: ' + filled.join(','));

const rnd = api.randomDeckCards();
ok(rnd.length === 8 && new Set(rnd).size === 8 && rnd.every((id) => api.CARDS[id]),
  'randomDeckCards -> 8 уникальных валидных карт');

// ── 7. createPlayerDeck: рука 4 + очередь 4 ───────────────────────────────────
const presetCards = presets[0].cards;
const deck = api.createPlayerDeck(presetCards);
ok(deck.hand.length === 4 && deck.queue.length === 4, 'createPlayerDeck: 4 в руке + 4 в очереди');
const merged = deck.hand.concat(deck.queue);
ok(new Set(merged).size === 8 && presetCards.every((id) => merged.includes(id)),
  'createPlayerDeck: ровно колода игрока, без потерь и дублей');
const junkDeck = api.createPlayerDeck(['pawn', 'nope']);
ok(junkDeck.hand.length === 4 && junkDeck.queue.length === 4 && new Set(junkDeck.hand.concat(junkDeck.queue)).size === 8,
  'createPlayerDeck(мусор) -> случайная колода 4+4');

// ── 8. localStorage ───────────────────────────────────────────────────────────
api.saveDeck(presetCards);
ok(JSON.stringify(api.loadSavedDeck()) === JSON.stringify(presetCards), 'saveDeck/loadSavedDeck: колода сохраняется и читается');
api.store[api.DECK_STORAGE_KEY] = '{битый json';
ok(api.loadSavedDeck().length === 0, 'loadSavedDeck: битый JSON -> []');

// ── 9. Иконки ─────────────────────────────────────────────────────────────────
let iconsOk = true;
for (const id of api.DECK_ORDER) {
  const h = api.cardIconHtml(id);
  if (!h || !(h.includes('<img') || h.includes('ds-glyph'))) {
    iconsOk = false;
    console.log('       не собралась иконка: ' + id);
  }
}
ok(iconsOk, `cardIconHtml собирает иконку для всех ${api.DECK_ORDER.length} карт`);

// ── 10. pickRandomBotPreset ───────────────────────────────────────────────────
let botOk = true;
for (let i = 0; i < 20; i++) {
  const bp = api.pickRandomBotPreset();
  if (!(bp && Array.isArray(bp.cards) && bp.cards.length === 8 && bp.cards.every((id) => api.CARDS[id]))) {
    botOk = false;
    break;
  }
}
ok(botOk, 'pickRandomBotPreset: 20 прогонов — всегда валидный пресет на 8 карт');

console.log('\n' + (failures ? 'ПРОВАЛЕНО проверок: ' + failures : 'Все проверки пройдены ✅'));
process.exit(failures ? 1 : 0);

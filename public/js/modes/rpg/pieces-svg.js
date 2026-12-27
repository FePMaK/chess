// Укажи путь к папке с твоими Neo-фигурами относительно public/index.html
const NEO_BASE_PATH = './assets/pieces/neo';
const NEO_EXT = 'png'; // 'png', 'svg' или 'webp' — подставь свой формат

const TYPE_CODE = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k'
};

const VALID_COLORS = new Set(['white', 'black']);

/**
 * Возвращает URL изображения Neo-фигуры.
 * Пример: getPieceImageUrl('queen', 'white') -> './assets/pieces/neo/wq.png'
 */
export function getPieceImageUrl(type, color = 'white') {
  const safeColor = VALID_COLORS.has(color) ? color : 'white';
  const c = safeColor === 'black' ? 'b' : 'w';
  const t = TYPE_CODE[type] || 'p';
  return `${NEO_BASE_PATH}/${c}${t}.${NEO_EXT}`;
}

/**
 * Рендерит <img> Neo-фигуры.
 * Имя функции сохранено для совместимости с board-render.js, hud-render.js и controller.js.
 */
export function renderPieceSvg(type, color = 'white', className = 'piece-img') {
  const safeColor = VALID_COLORS.has(color) ? color : 'white';
  const c = safeColor === 'black' ? 'b' : 'w';
  const t = TYPE_CODE[type] || 'p';
  const src = getPieceImageUrl(type, safeColor);
  const cssClass = className === 'piece-svg' ? 'piece-img' : className;

  return `<img class="${cssClass}" src="${src}" alt="${c}${t}" draggable="false" />`;
}

/**
 * Необязательная предзагрузка всех 12 спрайтов, чтобы при первом ходе не было моргания.
 */
export function preloadPieceImages() {
  const types = Object.keys(TYPE_CODE);
  const colors = ['white', 'black'];
  for (const color of colors) {
    for (const type of types) {
      const img = new Image();
      img.src = getPieceImageUrl(type, color);
    }
  }
}
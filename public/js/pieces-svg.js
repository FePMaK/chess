const PIECE_CODE = {
    pawn: 'p',
    rook: 'r',
    knight: 'n',
    bishop: 'b',
    queen: 'q',
    king: 'k'
};

const FALLBACK_SHAPES = {
    pawn: '<circle cx="22.5" cy="14" r="5"/><path d="M15 35c1-6 4-10 7.5-12 3.5 2 6.5 6 7.5 12z"/>',
    rook: '<path d="M12 10h4v4h4v-4h5v4h4v-4h4v8l-3 3v14H15V21l-3-3z"/>',
    knight: '<path d="M14 35c1-7 4-12 8-15-3-1-6-1-8 1-2-3-1-8 3-12 4-4 10-4 14 0 3 3 3 12 1 26z"/>',
    bishop: '<circle cx="22.5" cy="9" r="3"/><path d="M22.5 13c-6 5-8 11-5 17l-4 5h19l-4-5c3-6 1-12-5-17z"/>',
    queen: '<path d="M8 15l5 12 5-14 4.5 13L27 13l5 14 5-12 2 20H6z"/>',
    king: '<path d="M22.5 6v7M19 9.5h7M13 35l-2-10c-2-3-1-8 3-10 3-1 6 1 8.5 5 2.5-4 5.5-6 8.5-5 4 2 5 7 3 10l-2 10z"/>'
};

export function renderPieceSvg(type, color, className = 'piece-svg', setName = 'neo') {
    const side = color === 'white' ? 'w' : 'b';
    const code = PIECE_CODE[type] || 'p';
    const imgSrc = `./assets/pieces/${setName}/${side}${code}.png`;
    const isWhite = color === 'white';

    const fallbackSvg = `
      <svg class="${className} piece-fallback" viewBox="0 0 45 45" aria-hidden="true" style="display:none;">
        <g fill="${isWhite ? '#fbf9f3' : '#23211f'}" stroke="${isWhite ? '#1e1c19' : '#090807'}" stroke-width="2" stroke-linejoin="round">
          ${FALLBACK_SHAPES[type] || FALLBACK_SHAPES.pawn}
        </g>
      </svg>
    `;

    return `
      <span class="piece-asset-wrap" style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;">
        <img
          src="${imgSrc}"
          alt="${color} ${type}"
          class="${className} piece-img"
          draggable="false"
          onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='block';"
        />
        ${fallbackSvg}
      </span>
    `;
}
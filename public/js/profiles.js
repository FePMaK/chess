export const COUNTRY_FLAGS = {
    RU: '🇷🇺',
    KZ: '🇰🇿',
    BY: '🇧🇾',
    UA: '🇺🇦',
    DE: '🇩🇪',
    GB: '🇬🇧',
    US: '🇺🇸',
    INT: '🌐'
  };
  
  export function getMyProfile() {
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
  
  export function hydrateProfileInputs() {
    const nickInput = document.getElementById('nickInput');
    const countrySelect = document.getElementById('countrySelect');
    const savedNick = localStorage.getItem('rpg_chess_nick');
    const savedCountry = localStorage.getItem('rpg_chess_country');
    if (nickInput && savedNick) nickInput.value = savedNick;
    if (countrySelect && savedCountry && COUNTRY_FLAGS[savedCountry]) {
      countrySelect.value = savedCountry;
    }
  }
  
  export function formatPlayerTitle(profiles, color) {
    const prof = profiles?.[color];
    if (prof && prof.nick) return prof.nick;
    return color === 'white' ? 'Белые' : 'Черные';
  }
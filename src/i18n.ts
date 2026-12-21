export type Lang = 'pt' | 'en';

const dict = {
  pt: {
    subtitle: 'Protótipo técnico · Serra de São Mamede',
    loading: 'A carregar o relevo…',
    goMarvao: 'Marvão', goCVide: 'Castelo de Vide',
    quality: 'Qualidade', high: 'Alta', low: 'Baixa',
    trees: 'árvores', offlineReady: 'Pronto para jogar offline',
    rotL: 'Rodar à esquerda', rotR: 'Rodar à direita',
    help: 'Arrastar: mover · Pinça/roda: zoom · Botão direito ou ⟲ ⟳: rodar',
    credits: 'Relevo: Copernicus DEM GLO-30 (UE/ESA)'
  },
  en: {
    subtitle: 'Tech prototype · Serra de São Mamede',
    loading: 'Loading terrain…',
    goMarvao: 'Marvão', goCVide: 'Castelo de Vide',
    quality: 'Quality', high: 'High', low: 'Low',
    trees: 'trees', offlineReady: 'Ready to play offline',
    rotL: 'Rotate left', rotR: 'Rotate right',
    help: 'Drag: move · Pinch/wheel: zoom · Right button or ⟲ ⟳: rotate',
    credits: 'Terrain: Copernicus DEM GLO-30 (EU/ESA)'
  }
} as const;

export type Key = keyof typeof dict['pt'];

let lang: Lang = (localStorage.getItem('raia.lang') as Lang) || (navigator.language.startsWith('pt') ? 'pt' : 'en');

export function t(k: Key): string { return dict[lang][k]; }
export function getLang() { return lang; }
export function setLang(l: Lang) { lang = l; localStorage.setItem('raia.lang', l); applyI18n(); }

/** Preenche todos os elementos com data-i18n. */
export function applyI18n() {
  document.documentElement.lang = lang === 'pt' ? 'pt-PT' : 'en';
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n as Key); });
  document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle as Key); el.setAttribute('aria-label', el.title); });
}

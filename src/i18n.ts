import { store } from './store';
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
    credits: 'Relevo: Copernicus DEM GLO-30 (UE/ESA)',
    build: 'Construir', cancel: 'Cancelar', confirm: 'Confirmar', demolish: 'Demolir', close: 'Fechar',
    newGame: 'Novo jogo', saved: 'Jogo gravado', threat: 'Ameaça castelhana', soldiers: 'Soldados', settlers: 'Colonos',
    idle: 'livres', housing: 'casas para', pause: 'Pausa',
    b_castelo: 'Castelo de Marvão', b_casa: 'Casa', b_lenhador: 'Lenhador', b_pedreira: 'Pedreira', b_quinta: 'Monte e seara',
    b_moinho: 'Moinho de vento', b_padaria: 'Padaria', b_corticeiro: 'Corticeiro', b_mercado: 'Mercado', b_armeiro: 'Armeiro',
    b_quartel: 'Quartel', b_torre: 'Torre de vigia',
    d_casa: 'Aloja 4 colonos.', d_lenhador: 'Corta lenha no montado.', d_pedreira: 'Tira granito da serra.',
    d_quinta: 'Cultiva trigo. Precisa de uma encosta mansa.', d_moinho: 'Mói o trigo em farinha.', d_padaria: 'Coze pão para o povo e para a tropa.',
    d_corticeiro: 'Tira cortiça aos sobreiros.', d_mercado: 'Vende cortiça a mercadores por moeda.', d_armeiro: 'Faz lanças e bestas com madeira.',
    d_quartel: 'Arma colonos: pão, armas e moeda por soldado.', d_torre: 'Alarga o território e ajuda na defesa.', d_castelo: 'Armazém, sede do reino e última defesa.',
    r_madeira: 'Madeira', r_pedra: 'Pedra', r_cereal: 'Trigo', r_farinha: 'Farinha', r_pao: 'Pão', r_cortica: 'Cortiça', r_moeda: 'Moeda', r_armas: 'Armas',
    e_territory: 'Fora do território', e_slope: 'Escarpa demasiado a pique', e_overlap: 'Há outra coisa aqui', e_cost: 'Faltam materiais', e_bounds: 'Fora do mapa', e_blocked: 'Em cima da vila, da estrada ou do rio',
    st_building: 'Em obra', st_working: 'A trabalhar', st_waiting: 'À espera de matéria-prima', st_noWorker: 'Sem colono livre', st_idle: 'Pronto',
    ev_raid: 'Incursão castelhana a caminho! Força: {n}', ev_repelled: 'Incursão repelida! Perdemos {n} soldados.',
    ev_lost: 'Os castelhanos destruíram: {b}', ev_lostCastle: 'Os castelhanos saquearam o castelo!', ev_built: 'Concluído: {b}',
    ev_hunger: 'O povo passa fome: falta pão!', ev_recruit: 'Novo soldado ({n} no total)',
    tapToPlace: 'Toca no mapa para escolher o sítio', clickToPlace: 'Clica no mapa para construir', noSpot: 'Não há espaço livre por aqui', missing: 'Falta', newGameConfirm: 'Começar de novo? O jogo atual perde-se.'
  },
  en: {
    subtitle: 'Tech prototype · Serra de São Mamede',
    loading: 'Loading terrain…',
    goMarvao: 'Marvão', goCVide: 'Castelo de Vide',
    quality: 'Quality', high: 'High', low: 'Low',
    trees: 'trees', offlineReady: 'Ready to play offline',
    rotL: 'Rotate left', rotR: 'Rotate right',
    help: 'Drag: move · Pinch/wheel: zoom · Right button or ⟲ ⟳: rotate',
    credits: 'Terrain: Copernicus DEM GLO-30 (EU/ESA)',
    build: 'Build', cancel: 'Cancel', confirm: 'Confirm', demolish: 'Demolish', close: 'Close',
    newGame: 'New game', saved: 'Game saved', threat: 'Castilian threat', soldiers: 'Soldiers', settlers: 'Settlers',
    idle: 'idle', housing: 'homes for', pause: 'Pause',
    b_castelo: 'Marvão Castle', b_casa: 'House', b_lenhador: 'Woodcutter', b_pedreira: 'Quarry', b_quinta: 'Farmstead',
    b_moinho: 'Windmill', b_padaria: 'Bakery', b_corticeiro: 'Cork harvester', b_mercado: 'Market', b_armeiro: 'Armourer',
    b_quartel: 'Barracks', b_torre: 'Watchtower',
    d_casa: 'Houses 4 settlers.', d_lenhador: 'Cuts wood in the montado.', d_pedreira: 'Quarries granite from the hills.',
    d_quinta: 'Grows wheat. Needs a gentle slope.', d_moinho: 'Grinds wheat into flour.', d_padaria: 'Bakes bread for people and troops.',
    d_corticeiro: 'Strips cork from cork oaks.', d_mercado: 'Sells cork to merchants for coin.', d_armeiro: 'Makes spears and crossbows from wood.',
    d_quartel: 'Arms settlers: bread, arms and coin per soldier.', d_torre: 'Extends territory and helps defend.', d_castelo: 'Storehouse, seat of the realm and last line of defence.',
    r_madeira: 'Wood', r_pedra: 'Stone', r_cereal: 'Wheat', r_farinha: 'Flour', r_pao: 'Bread', r_cortica: 'Cork', r_moeda: 'Coin', r_armas: 'Arms',
    e_territory: 'Outside your territory', e_slope: 'Cliff too steep', e_overlap: 'Something is already here', e_cost: 'Not enough materials', e_bounds: 'Off the map', e_blocked: 'On the town, a road or the river',
    st_building: 'Under construction', st_working: 'Working', st_waiting: 'Waiting for materials', st_noWorker: 'No free settler', st_idle: 'Ready',
    ev_raid: 'Castilian raid incoming! Strength: {n}', ev_repelled: 'Raid repelled! We lost {n} soldiers.',
    ev_lost: 'The Castilians destroyed: {b}', ev_lostCastle: 'The Castilians plundered the castle!', ev_built: 'Completed: {b}',
    ev_hunger: 'The people are hungry: no bread!', ev_recruit: 'New soldier ({n} in total)',
    tapToPlace: 'Tap the map to choose a spot', clickToPlace: 'Click the map to build', noSpot: 'No free space around here', missing: 'Missing', newGameConfirm: 'Start over? The current game will be lost.'
  }
} as const;

export type Key = keyof typeof dict['pt'];

let lang: Lang = (store.get('raia.lang') as Lang) || (navigator.language.startsWith('pt') ? 'pt' : 'en');

export function t(k: Key, vars?: Record<string, string | number>): string {
  let s: string = dict[lang][k];
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, String(b));
  return s;
}
/** Para chaves construídas em tempo de execução (ex.: 'b_' + tipo). */
export function tk(k: string, vars?: Record<string, string | number>): string { return t(k as Key, vars); }
export function getLang() { return lang; }
export function setLang(l: Lang) { lang = l; store.set('raia.lang', l); applyI18n(); }

/** Preenche todos os elementos com data-i18n. */
export function applyI18n() {
  document.documentElement.lang = lang === 'pt' ? 'pt-PT' : 'en';
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n as Key); });
  document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle as Key); el.setAttribute('aria-label', el.title); });
}

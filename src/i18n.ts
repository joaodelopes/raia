import { store } from './store';
export type Lang = 'pt' | 'en';

const dict = {
  pt: {
    loading: 'A carregar o relevo…',
    quality: 'Qualidade', high: 'Alta', low: 'Baixa',
    trees: 'árvores', offlineReady: 'Pronto para jogar offline',
    rotL: 'Rodar à esquerda', rotR: 'Rodar à direita',
    credits: 'Relevo: Copernicus DEM GLO-30 (UE/ESA)',
    build: 'Construir', cancel: 'Cancelar', demolish: 'Demolir', close: 'Fechar',
    newGame: 'Novo jogo', soldiers: 'Soldados', settlers: 'Colonos', pause: 'Pausa', speed: 'Velocidade',
    b_camara: 'Casa da Câmara', b_castelo: 'Castelo de Marvão', b_muralha: 'Muralhas', b_igreja: 'Igreja', b_casa: 'Casa', b_lenhador: 'Lenhador', b_pedreira: 'Pedreira', b_quinta: 'Monte e seara',
    b_moinho: 'Moinho de vento', b_padaria: 'Padaria', b_corticeiro: 'Corticeiro', b_mercado: 'Mercado', b_armeiro: 'Armeiro',
    b_quartel: 'Quartel', b_torre: 'Torre de vigia',
    d_casa: 'Aloja 4 colonos.', d_lenhador: 'Corta lenha no montado.', d_pedreira: 'Tira granito da serra.',
    d_quinta: 'Cultiva trigo. Precisa de uma encosta mansa.', d_moinho: 'Mói o trigo em farinha.', d_padaria: 'Coze pão para o povo e para a tropa.',
    d_corticeiro: 'Tira cortiça aos sobreiros.', d_mercado: 'Vende cortiça a mercadores por moeda.', d_armeiro: 'Faz lanças e bestas com madeira.',
    d_quartel: 'Transforma colonos em soldados, até 8 por quartel.', d_torre: 'Alarga o território e ajuda na defesa.', d_camara: 'Armazém e sede da vila. Todas as ruas começam aqui.',
    d_castelo: 'No cume do monte, em 3 fases: torre de menagem, cerca e torres. Muita defesa.',
    d_muralha: 'À volta da vila, em 4 lanços, no traçado verdadeiro. Cada lanço dá defesa.', d_igreja: 'Chama gente: os colonos chegam mais depressa.',
    r_madeira: 'Madeira', r_pedra: 'Pedra', r_cereal: 'Trigo', r_farinha: 'Farinha', r_pao: 'Pão', r_cortica: 'Cortiça', r_moeda: 'Moeda', r_armas: 'Armas',
    e_territory: 'Fora do território', e_slope: 'Escarpa demasiado a pique', e_overlap: 'Demasiado perto de outro edifício', e_reserved: 'Sítio guardado para o castelo e as muralhas', e_complete: 'Já está tudo construído', e_busy: 'Espera que a fase em obra acabe', e_cost: 'Faltam materiais', e_bounds: 'Fora do mapa', e_blocked: 'Em cima da estrada real ou do rio', e_road: 'Em cima de uma rua', e_noway: 'Não há caminho daqui até à Câmara', e_inUse: 'Não dá: deixava um edifício sem caminho para a Câmara', e_fixed: 'Esta rua é de sempre e não se apaga',
    road: 'Estrada', roadMake: 'Fazer', roadErase: 'Apagar', done: 'Pronto', free: 'Grátis', turn: 'Rodar', noRoad: 'Não dá para passar por aqui',
    roadHint: 'Arrasta no mapa. Botão direito para sair', roadHintTouch: 'Arrasta com um dedo; dois movem o mapa', eraseHint: 'Clica ou arrasta por cima de uma estrada',
    st_building: 'Em obra', st_working: 'A trabalhar', st_waiting: 'À espera de matéria-prima', st_noWorker: 'Sem colono livre', st_idle: 'Pronto', st_paused: 'Trabalho parado', st_full: 'Quartel cheio',
    ev_raid: 'Incursão castelhana a caminho! Força: {n}', ev_repelled: 'Incursão repelida! Soldados perdidos: {n}.',
    ev_lost: 'Os castelhanos destruíram: {b}', ev_lostHall: 'Os castelhanos saquearam a Casa da Câmara!', ev_goal: 'Objetivo cumprido: {g}', ev_built: 'Concluído: {b}',
    ev_hunger: 'O povo passa fome: falta pão!', ev_recruit: 'Novo soldado ({n} no total)',
    tapToPlace: 'Toca no mapa para escolher o sítio', clickToPlace: 'Clica para construir. A tecla R roda', noSpot: 'Não há espaço livre por aqui', tapAgain: 'Toca outra vez, ou em Construir', missing: 'Falta', newGameConfirm: 'O jogo atual perde-se. Tens a certeza?', sure: 'Tens a certeza?',
    site_castelo: 'O sítio é este, no cume do monte.', site_muralha: 'O sítio é este, em volta da vila.',
    stop: 'Parar', resume: 'Retomar', every: 'a cada {n} s', settings: 'Definições', language: 'Língua', controls: 'Controlos',
    zoomIn: 'Aproximar', zoomOut: 'Afastar', home: 'Ir para a Casa da Câmara', showMe: 'Mostrar no menu',
    tab_vila: 'Vila', tab_comida: 'Comida', tab_comercio: 'Comércio', tab_defesa: 'Defesa',
    tipPeople: 'Gente / lugares nas casas', tipDefence: 'Força da defesa: soldados, torres, castelo e muralhas', tipRaid: 'Tempo até à próxima incursão castelhana', raidNow: 'Ataque!',
    goalN: 'Objetivo {n} de {of}', goalsDone: 'Objetivos cumpridos', freePlay: 'Jogo livre', reward: 'Recompensa', raidsRepelled: 'Incursões repelidas',
    g_materiais: 'Madeira e pedra', gh_materiais: 'Tudo se constrói com madeira e pedra. Põe um lenhador e uma pedreira a trabalhar.',
    g_casas: 'Casas para o povo', gh_casas: 'Os colonos só chegam se houver casa e pão. Cada casa aloja 4.',
    g_pao: 'Pão na mesa', gh_pao: 'O trigo vai da seara ao moinho e do moinho à padaria. Sem pão, a gente vai-se embora.',
    g_comercio: 'Feira e moeda', gh_comercio: 'O corticeiro tira cortiça e o mercado vende-a. A moeda paga os soldados.',
    g_defesa: 'Defender a raia', gh_defesa: 'Castela vai atacar. O armeiro faz armas e o quartel transforma colonos em soldados.',
    g_castelo: 'O castelo de Marvão', gh_castelo: 'Ergue o castelo no cume, fase a fase. Vale por muitos soldados.',
    g_muralhas: 'Vila muralhada', gh_muralhas: 'Fecha a vila com os quatro lanços da muralha.',
    g_vila: 'Marvão resiste', gh_vila: 'Faz a igreja, junta 24 colonos e repele duas incursões castelhanas.',
    adv_raid: 'Vem aí uma incursão de força {n}. A tua defesa é {d}.', adv_hunger: 'Falta pão: a gente está a ir-se embora.', adv_bread: 'O pão está a acabar. Faz quinta, moinho e padaria.',
    adv_houses: 'As casas estão cheias. Constrói mais uma para chegar gente.', adv_housesWork: 'Faltam trabalhadores e as casas estão cheias. Constrói mais uma casa.',
    adv_wait: 'Há trabalho sem gente. Vem um colono a caminho.', adv_none: 'Quase não há {r}. Constrói: {b}.',
    introLead: 'Marvão, 1226. El-rei D. Sancho II deu foral a este monte da raia. Tens uma Casa da Câmara, oito colonos e um cume vazio.',
    intro1: 'Segue os objetivos no canto do ecrã: dizem sempre o próximo passo.', intro2: 'Escolhe um edifício em baixo e clica no mapa. Tudo encaixa na grelha e a rua faz-se sozinha; também podes desenhar estradas.',
    intro3: 'Ergue o castelo e as muralhas, e resiste às incursões de Castela.', start: 'Começar',
    cPan: 'Arrastar|mover o mapa', cZoom: 'Roda|aproximar e afastar', cRot: 'Botão direito|rodar e inclinar', cKeys: 'WASD, Q e E|mover e rodar', cTurn: 'R|rodar o edifício', cRoad: 'Estrada|arrastar no chão',
    tPan: 'Um dedo|mover o mapa', tZoom: 'Dois dedos|aproximar e rodar', tTap: 'Toque|escolher', tRoad: 'Estrada|arrastar no chão',
    winTitle: 'Marvão está de pé!', winText: 'Em {m} minutos ergueste o castelo e as muralhas, juntaste {c} colonos e repeliste {r} incursões.', keepPlaying: 'Continuar a jogar'
  },
  en: {
    loading: 'Loading terrain…',
    quality: 'Quality', high: 'High', low: 'Low',
    trees: 'trees', offlineReady: 'Ready to play offline',
    rotL: 'Rotate left', rotR: 'Rotate right',
    credits: 'Terrain: Copernicus DEM GLO-30 (EU/ESA)',
    build: 'Build', cancel: 'Cancel', demolish: 'Demolish', close: 'Close',
    newGame: 'New game', soldiers: 'Soldiers', settlers: 'Settlers', pause: 'Pause', speed: 'Speed',
    b_camara: 'Town hall', b_castelo: 'Marvão Castle', b_muralha: 'Town walls', b_igreja: 'Church', b_casa: 'House', b_lenhador: 'Woodcutter', b_pedreira: 'Quarry', b_quinta: 'Farmstead',
    b_moinho: 'Windmill', b_padaria: 'Bakery', b_corticeiro: 'Cork harvester', b_mercado: 'Market', b_armeiro: 'Armourer',
    b_quartel: 'Barracks', b_torre: 'Watchtower',
    d_casa: 'Houses 4 settlers.', d_lenhador: 'Cuts wood in the montado.', d_pedreira: 'Quarries granite from the hills.',
    d_quinta: 'Grows wheat. Needs a gentle slope.', d_moinho: 'Grinds wheat into flour.', d_padaria: 'Bakes bread for people and troops.',
    d_corticeiro: 'Strips cork from cork oaks.', d_mercado: 'Sells cork to merchants for coin.', d_armeiro: 'Makes spears and crossbows from wood.',
    d_quartel: 'Turns settlers into soldiers, up to 8 per barracks.', d_torre: 'Extends territory and helps defend.', d_camara: 'Storehouse and seat of the town. Every street starts here.',
    d_castelo: 'On the summit, in 3 stages: keep, curtain wall and towers. Strong defence.',
    d_muralha: 'Around the town, in 4 sections, on the real line. Each section adds defence.', d_igreja: 'Draws people in: settlers arrive faster.',
    r_madeira: 'Wood', r_pedra: 'Stone', r_cereal: 'Wheat', r_farinha: 'Flour', r_pao: 'Bread', r_cortica: 'Cork', r_moeda: 'Coin', r_armas: 'Arms',
    e_territory: 'Outside your territory', e_slope: 'Cliff too steep', e_overlap: 'Too close to another building', e_reserved: 'Kept free for the castle and walls', e_complete: 'Already finished', e_busy: 'Wait for the current stage to finish', e_cost: 'Not enough materials', e_bounds: 'Off the map', e_blocked: 'On the royal road or the river', e_road: 'On a street', e_noway: 'No way from here to the town hall', e_inUse: 'Not possible: a building would lose its way to the town hall', e_fixed: 'This street was always here and stays',
    road: 'Road', roadMake: 'Build', roadErase: 'Remove', done: 'Done', free: 'Free', turn: 'Rotate', noRoad: 'There is no way through here',
    roadHint: 'Drag on the map. Right button to leave', roadHintTouch: 'Drag with one finger; two move the map', eraseHint: 'Click or drag over a road',
    st_building: 'Under construction', st_working: 'Working', st_waiting: 'Waiting for materials', st_noWorker: 'No free settler', st_idle: 'Ready', st_paused: 'Work stopped', st_full: 'Barracks full',
    ev_raid: 'Castilian raid incoming! Strength: {n}', ev_repelled: 'Raid repelled! Soldiers lost: {n}.',
    ev_lost: 'The Castilians destroyed: {b}', ev_lostHall: 'The Castilians plundered the town hall!', ev_goal: 'Goal reached: {g}', ev_built: 'Completed: {b}',
    ev_hunger: 'The people are hungry: no bread!', ev_recruit: 'New soldier ({n} in total)',
    tapToPlace: 'Tap the map to choose a spot', clickToPlace: 'Click to build. R rotates', noSpot: 'No free space around here', tapAgain: 'Tap again, or press Build', missing: 'Missing', newGameConfirm: 'The current game will be lost. Are you sure?', sure: 'Are you sure?',
    site_castelo: 'This is the place, on the summit.', site_muralha: 'This is the place, around the town.',
    stop: 'Stop', resume: 'Resume', every: 'every {n} s', settings: 'Settings', language: 'Language', controls: 'Controls',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', home: 'Go to the town hall', showMe: 'Show in the menu',
    tab_vila: 'Town', tab_comida: 'Food', tab_comercio: 'Trade', tab_defesa: 'Defence',
    tipPeople: 'People / places in houses', tipDefence: 'Defence strength: soldiers, towers, castle and walls', tipRaid: 'Time until the next Castilian raid', raidNow: 'Attack!',
    goalN: 'Goal {n} of {of}', goalsDone: 'All goals reached', freePlay: 'Free play', reward: 'Reward', raidsRepelled: 'Raids repelled',
    g_materiais: 'Wood and stone', gh_materiais: 'Everything is built with wood and stone. Set up a woodcutter and a quarry.',
    g_casas: 'Homes for the people', gh_casas: 'Settlers only come if there is a home and bread. Each house holds 4.',
    g_pao: 'Bread on the table', gh_pao: 'Wheat goes from field to mill, and from mill to bakery. Without bread, people leave.',
    g_comercio: 'Market and coin', gh_comercio: 'The cork harvester strips cork and the market sells it. Coin pays for soldiers.',
    g_defesa: 'Defend the border', gh_defesa: 'Castile will attack. The armourer makes weapons and the barracks turns settlers into soldiers.',
    g_castelo: 'Marvão Castle', gh_castelo: 'Raise the castle on the summit, stage by stage. It is worth many soldiers.',
    g_muralhas: 'Walled town', gh_muralhas: 'Close the town with the four sections of the wall.',
    g_vila: 'Marvão stands firm', gh_vila: 'Build the church, gather 24 settlers and repel two Castilian raids.',
    adv_raid: 'A raid of strength {n} is coming. Your defence is {d}.', adv_hunger: 'No bread: people are leaving.', adv_bread: 'Bread is running out. Build a farm, a mill and a bakery.',
    adv_houses: 'The houses are full. Build another so people can come.', adv_housesWork: 'Workers are missing and the houses are full. Build another house.',
    adv_wait: 'There is work with no one to do it. A settler is on the way.', adv_none: 'Almost no {r} left. Build: {b}.',
    introLead: 'Marvão, 1226. King Sancho II granted a charter to this hill on the border. You have a town hall, eight settlers and an empty summit.',
    intro1: 'Follow the goals in the corner of the screen: they always tell you the next step.', intro2: 'Pick a building below and click the map. Everything snaps to the grid and the street lays itself; you can also draw roads.',
    intro3: 'Raise the castle and the walls, and stand up to the raids from Castile.', start: 'Start',
    cPan: 'Drag|move the map', cZoom: 'Wheel|zoom in and out', cRot: 'Right button|rotate and tilt', cKeys: 'WASD, Q and E|move and rotate', cTurn: 'R|rotate the building', cRoad: 'Road|drag on the ground',
    tPan: 'One finger|move the map', tZoom: 'Two fingers|zoom and rotate', tTap: 'Tap|select', tRoad: 'Road|drag on the ground',
    winTitle: 'Marvão stands!', winText: 'In {m} minutes you raised the castle and the walls, gathered {c} settlers and repelled {r} raids.', keepPlaying: 'Keep playing'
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

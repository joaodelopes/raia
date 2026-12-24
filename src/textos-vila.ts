/** Textos dos petiscos, do prestígio da vila e dos soldados escolhidos com o rato. */
export const pt = {
  // ---------- Edifícios e bens ----------
  b_queijaria: 'Queijaria', b_fonte: 'Fonte', b_pelourinho: 'Pelourinho', b_cruzeiro: 'Cruzeiro', b_jardim: 'Jardim',
  d_queijaria: 'Faz petiscos: queijo de ovelha, coalhado com flor de cardo. As oficinas comem-nos sozinhas e trabalham mais depressa.',

  d_fonte: 'Fonte de mármore com azulejos, no meio da rua. Dá prestígio à vila.',
  d_pelourinho: 'A coluna de pedra que mostra que a vila tem justiça própria. Dá prestígio.',
  d_cruzeiro: 'Uma cruz de granito num largo. É barato e dá prestígio.',
  d_jardim: 'Buxo, laranjeiras e um tanque. É o que dá mais prestígio.',
  tab_beleza: 'Prestígio',

  // ---------- Merenda ----------

  mealOn: 'Com petiscos: +{n}%',

  // ---------- Prestígio ----------
  pride: 'Prestígio', prideTip: 'Prestígio da vila: {n}', prideTitle: 'Prestígio da vila', prideLead: 'O prestígio sobe quando constróis coisas bonitas: fontes, jardins, a igreja, o castelo. A cada degrau el-rei concede um privilégio, que fica para sempre. O segundo edifício igual conta metade, por isso vale a pena variar.',
  prideNext: 'Próximo privilégio aos {n}', prideTop: 'Nesta época já não há mais privilégios', prideFrom: 'De onde vem', prideNone: 'Ainda nada. Uma fonte já dá 4.',
  prideGives: 'Dá {n} de prestígio', prideMore: 'O próximo dá {n} de prestígio', prideZero: 'Mais um destes já não dá prestígio', pr_solar: 'Solares', pr_cerca: 'Muralha à volta da vila',

  g_bonita: 'O privilégio de el-rei', gh_bonita: 'Uma vila bonita chama a atenção de el-rei. Faz uma fonte e escolhe um privilégio: é uma vantagem que fica para sempre.',

  kx_carry: 'Pressa de quem carrega: {n}', kx_build: 'Pressa das obras: {n}', kx_bread: 'Pão que a gente come: {n}', kx_upgrade: 'Preço de melhorar edifícios: {n}',

  bandLoose: 'Soldados',

  ev_joined: 'Chegaram reforços à luta!',

  // ---------- Só com rato: escolher soldados ----------
  pickMode: 'Escolher soldados (C)', pickHint: 'Arrasta uma caixa à volta dos soldados, ou clica num', pickNone: 'Aqui não há soldados teus', pickN: '{n} escolhidos', pick1: '1 escolhido', pickHow: 'Botão direito: no chão vão para lá, em cima deles atacam, na vila voltam', pickHome: 'Voltar', pickDrop: 'Largar (Esc)',
  ev_pickGo: '{n} a caminho', ev_pickHit: '{n} ao ataque!', ev_pickBack: '{n} de volta à vila', cPick: 'C, ou Shift e arrastar|escolher soldados', cSend: 'Botão direito|mandar os escolhidos',
  r_petiscos: 'Petiscos',
  moCastle: 'Obra acabada', moStage: 'Fase {n} de {of} acabada', moEra: 'Começa uma nova época', moSiege: 'O cerco acabou', moHeld: 'A vila aguentou-se', moRelief: 'O socorro venceu', moWin: 'Vitória', moSkip: 'Toca para saltar', moSkipClick: 'Clica para saltar'
};
export const en: Record<keyof typeof pt, string> = {
  b_queijaria: 'Cheese dairy', b_fonte: 'Fountain', b_pelourinho: 'Pillory column', b_cruzeiro: 'Stone cross', b_jardim: 'Garden',
  d_queijaria: 'Makes treats: sheep cheese, set with thistle flower. Workshops eat them on their own and work faster.',

  d_fonte: 'A marble fountain with painted tiles, in the middle of the street. Gives the town prestige.',
  d_pelourinho: 'The stone column that shows the town has its own justice. Gives prestige.',
  d_cruzeiro: 'A granite cross in a small square. It is cheap and gives prestige.',
  d_jardim: 'Box hedges, orange trees and a pool. This gives the most prestige.',
  tab_beleza: 'Prestige',

  mealOn: 'With treats: +{n}%',

  pride: 'Prestige', prideTip: 'Prestige of the town: {n}', prideTitle: 'Prestige of the town', prideLead: 'Prestige grows when you build beautiful things: fountains, gardens, the church, the castle. At each step the king grants a privilege that lasts for ever. The second building of a kind counts half, so variety pays.',
  prideNext: 'Next privilege at {n}', prideTop: 'No more privileges in this age', prideFrom: 'Where it comes from', prideNone: 'Nothing yet. One fountain already gives 4.',
  prideGives: 'Gives {n} prestige', prideMore: 'The next one gives {n} prestige', prideZero: 'One more of these gives no prestige', pr_solar: 'Manor houses', pr_cerca: 'Wall around the town',

  g_bonita: 'A privilege from the king', gh_bonita: 'A lovely town catches the king\'s eye. Build a fountain and choose a privilege: an advantage that lasts for ever.',

  kx_carry: 'Speed of carriers: {n}', kx_build: 'Speed of building work: {n}', kx_bread: 'Bread people eat: {n}', kx_upgrade: 'Price of improving buildings: {n}',

  bandLoose: 'Soldiers',

  ev_joined: 'Reinforcements have reached the fight!',

  pickMode: 'Pick soldiers (C)', pickHint: 'Drag a box around soldiers, or click one', pickNone: 'None of your soldiers here', pickN: '{n} picked', pick1: '1 picked', pickHow: 'Right button: on the ground they go there, on the enemy they attack, on the town they return', pickHome: 'Return', pickDrop: 'Let go (Esc)',
  ev_pickGo: '{n} on their way', ev_pickHit: '{n} attack!', ev_pickBack: '{n} going back to town', cPick: 'C, or Shift and drag|pick soldiers', cSend: 'Right button|send the picked ones',
  r_petiscos: 'Treats',
  moCastle: 'Finished at last', moStage: 'Stage {n} of {of} finished', moEra: 'A new age begins', moSiege: 'The siege is over', moHeld: 'The town held out', moRelief: 'The relief army won', moWin: 'Victory', moSkip: 'Tap to skip', moSkipClick: 'Click to skip'
};

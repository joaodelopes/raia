/**
 * Textos da merenda das oficinas (os petiscos), do prestígio da vila e das benfeitorias, dos capitães e dos soldados
 * escolhidos com o rato. De cada benfeitoria: bo_ o nome e boh_ de onde vem.
 * De cada capitão: cap_ o nome e capx_ o jeito que tem.
 */
export const pt = {
  // ---------- Edifícios e bens ----------
  b_queijaria: 'Queijaria', b_fumeiro: 'Fumeiro', b_adega: 'Adega', b_fonte: 'Fonte', b_pelourinho: 'Pelourinho', b_cruzeiro: 'Cruzeiro', b_jardim: 'Jardim',
  d_queijaria: 'Faz queijo de ovelha, coalhado com flor de cardo. Rende mais na primavera. É um petisco para a merenda das oficinas.',
  d_fumeiro: 'Cura enchidos ao fumo da azinheira: gasta 1 de madeira. Rende mais no inverno. É um petisco para a merenda das oficinas.',
  d_adega: 'Faz vinho em talhas de barro, como os romanos. Rende mais no outono. É um petisco para a merenda das oficinas.',
  d_fonte: 'Fonte de mármore com azulejos, no meio da rua. Dá prestígio à vila.',
  d_pelourinho: 'A coluna de pedra que mostra que a vila tem justiça própria. Dá prestígio.',
  d_cruzeiro: 'Uma cruz de granito num largo. É barato e dá prestígio.',
  d_jardim: 'Buxo, laranjeiras e um tanque. É o que dá mais prestígio.',
  r_queijo: 'Queijo', r_enchidos: 'Enchidos', r_vinho: 'Vinho', tab_beleza: 'Prestígio',

  // ---------- Merenda ----------
  meal: 'Merenda', meal_nada: 'Nada', meal_pao: 'Pão', meal_petisco: 'Petiscos', mealFast: '{n}× mais depressa',
  mealNone: 'Com merenda, a oficina trabalha mais depressa.', mealOn: 'A comer {r}: faltam {t}', mealNoBread: 'À espera: o pão que há é para a gente comer.', mealNoTreat: 'À espera de queijo, enchidos ou vinho.', mealWait: 'Come assim que voltar a trabalhar.',
  mealAll: 'Dar o mesmo a todas', ev_mealAll: 'Todas as oficinas: {m}', mealMake: 'Os petiscos fazem-se na queijaria, no fumeiro e na adega.',
  a_meal: 'Tens petiscos no armazém.', w_meal: 'Uma oficina com petiscos trabalha o dobro. Podes começar por: {b}.', fix_meal: 'Dar petiscos',
  g_merenda: 'Merenda nas oficinas', gh_merenda: 'Quem come bem trabalha mais depressa. Toca em duas oficinas e escolhe pão na merenda. Com queijo, enchidos ou vinho rende ainda mais.', tk_fed: 'Oficinas a merendar',

  // ---------- Prestígio ----------
  pride: 'Prestígio', prideTip: 'Prestígio da vila: {n}', prideTitle: 'Prestígio da vila', prideLead: 'O prestígio é a fama da vila. Sobe quando constróis coisas bonitas: fontes, jardins, a igreja, o castelo. De tantos em tantos pontos escolhes uma vantagem que fica para sempre. O segundo edifício igual conta metade, por isso vale a pena variar.',
  prideNext: 'Próxima benfeitoria aos {n}', prideTop: 'Já chegaste ao último degrau', prideDue: 'Escolhe uma benfeitoria', prideDueNote: 'A vila ganhou fama', prideFrom: 'De onde vem', prideNone: 'Ainda nada. Uma fonte já dá 4.', prideMine: 'Benfeitorias da vila', prideAhead: 'Por escolher',
  prideGives: 'Dá {n} de prestígio', prideMore: 'O próximo dá {n} de prestígio', prideZero: 'Mais um destes já não dá prestígio', pr_solar: 'Solares', pr_cerca: 'Muralha à volta da vila',
  ev_prideDue: 'A vila está mais bonita: já podes escolher uma benfeitoria', ev_boon: 'Benfeitoria nova: {k}!',
  a_boon: 'Tens uma benfeitoria por escolher.', w_boon: 'O prestígio da vila subiu. O que escolheres fica para sempre.', fix_pride: 'Escolher',
  g_bonita: 'Uma vila bonita', gh_bonita: 'Fontes, pelourinhos e jardins dão prestígio. Aos 8 escolhes uma benfeitoria, que fica para sempre.', tk_boons: 'Benfeitorias',
  bo_calcada: 'Ruas calçadas', boh_calcada: 'Pedra miúda no chão, e as carroças deixam de se atolar.',
  bo_mestres: 'Mestres pedreiros', boh_mestres: 'Os melhores oficiais querem trabalhar onde a obra se vê.',
  bo_celeiro: 'Celeiro comum', boh_celeiro: 'O primeiro do reino abriu em Évora, em 1576: guardava trigo e emprestava-o a quem precisava.',
  bo_fama: 'Terra com fama', boh_fama: 'Fala-se da vila até em Portalegre, e há quem faça as malas.',
  bo_feira: 'Feira franca', boh_feira: 'Nos dias de feira franca não se pagava imposto, e vinha gente de longe.',
  bo_oficios: 'Casa dos ofícios', boh_oficios: 'Carpinteiros, ferreiros e pedreiros juntos na mesma casa, a ensinar uns aos outros.',
  bo_mesa: 'Mesa farta', boh_mesa: 'Come-se devagar, conversa-se, e o resto do dia rende.',
  bo_guarda: 'Casa da guarda', boh_guarda: 'Uma casa só para a tropa, com quem a ensine o dia inteiro.',
  bo_capitao: 'Capitania', boh_capitao: 'A vila já tem nome para chamar outro capitão.',
  kx_carry: 'Pressa de quem carrega: {n}', kx_build: 'Pressa das obras: {n}', kx_bread: 'Pão que a gente come: {n}', kx_upgrade: 'Preço de melhorar edifícios: {n}', kx_meal: 'Tempo que a merenda dura: {n}', kx_hire: 'Capitães a metade do preço', kx_captains: 'Podes ter mais um capitão',

  // ---------- Capitães ----------
  cap_lopo: 'Lopo Pé-Leve', capx_lopo: 'Anda {n} mais depressa', cap_mem: 'Mem Ferro', capx_mem: 'À espera deles vale mais {n}', cap_brites: 'Brites Brava', capx_brites: 'Ao atacar vale mais {n}',
  bandTown: 'Guarnição', bandHire: 'Contratar capitão', bandLoose: 'Soldados soltos', bandHireNote: 'Um capitão leva parte da tropa para onde quiseres, e a outra fica a guardar a vila.', bandMore: 'Podes ter {n}. A benfeitoria «Capitania» deixa ter mais um.',
  bandMen: 'Homens que leva', bandPrefer: 'De que tipo', bandAny: 'De todos', bandHome: 'Na vila, à espera de ordens', bandRest: 'A recompor-se: {t}', bandBack: 'A voltar para a vila', bandWith: 'Leva consigo {n}',
  bandWait: 'Esperar num sítio', bandWaitNote: 'Escolhes no mapa onde fica à espera deles.', bandGo: 'Avançar já', bandGoNote: 'Vai atrás dos mais próximos.', bandReturn: 'Voltar para a vila', bandReturnNote: 'Os homens juntam-se outra vez à guarnição.', bandQuit: 'Largar a luta', bandQuitNote: 'Fogem para a vila, e os outros ficam a lutar.',
  hr_limit: 'Já tens os capitães todos que podes ter.', hr_barracks: 'Primeiro constrói um quartel.', hr_cost: 'Falta moeda.', oe_rest: 'Está a recompor-se da última luta',
  ev_hired: '{c} está ao teu serviço', ev_captainHurt: '{c} perdeu os homens todos e voltou ferido', ev_joined: 'Chegaram reforços à luta!', ev_bandHold: '{c}: à espera deles ali, a {t} de caminho', ev_bandAttack: '{c}: ao encontro deles!', ev_bandHome: '{c}: de volta para a vila',
  a_captain: 'Já podes ter um capitão.', w_captain: 'Por {n} moedas, leva parte da tropa atrás deles enquanto a outra guarda a vila.', fix_captain: 'Escolher capitão',
  g_capitao: 'O primeiro capitão', gh_capitao: 'Com um capitão, uma parte da tropa vai atrás deles e a outra guarda a vila. Abre o painel da tropa e contrata um.', tk_captains: 'Capitães',

  // ---------- Só com rato: escolher soldados ----------
  pickMode: 'Escolher soldados (C)', pickHint: 'Arrasta uma caixa à volta dos soldados, ou clica num', pickNone: 'Aqui não há soldados teus', pickN: '{n} escolhidos', pick1: '1 escolhido', pickHow: 'Botão direito: no chão vão para lá, em cima deles atacam, na vila voltam', pickHome: 'Voltar', pickDrop: 'Largar (Esc)',
  ev_pickGo: '{n} a caminho', ev_pickHit: '{n} ao ataque!', ev_pickBack: '{n} de volta à vila', cPick: 'C, ou Shift e arrastar|escolher soldados', cSend: 'Botão direito|mandar os escolhidos'
};
export const en: Record<keyof typeof pt, string> = {
  b_queijaria: 'Cheese dairy', b_fumeiro: 'Smokehouse', b_adega: 'Winery', b_fonte: 'Fountain', b_pelourinho: 'Pillory column', b_cruzeiro: 'Stone cross', b_jardim: 'Garden',
  d_queijaria: 'Makes sheep cheese, set with thistle flower. Does best in spring. It is a treat for the workshops\' snack.',
  d_fumeiro: 'Cures sausages in holm oak smoke: uses 1 wood. Does best in winter. They are a treat for the workshops\' snack.',
  d_adega: 'Makes wine in big clay jars, as the Romans did. Does best in autumn. It is a treat for the workshops\' snack.',
  d_fonte: 'A marble fountain with painted tiles, in the middle of the street. Gives the town prestige.',
  d_pelourinho: 'The stone column that shows the town has its own justice. Gives prestige.',
  d_cruzeiro: 'A granite cross in a small square. It is cheap and gives prestige.',
  d_jardim: 'Box hedges, orange trees and a pool. This gives the most prestige.',
  r_queijo: 'Cheese', r_enchidos: 'Sausages', r_vinho: 'Wine', tab_beleza: 'Prestige',

  meal: 'Snack', meal_nada: 'Nothing', meal_pao: 'Bread', meal_petisco: 'Treats', mealFast: '{n}× faster',
  mealNone: 'With a snack, the workshop works faster.', mealOn: 'Eating {r}: {t} left', mealNoBread: 'Waiting: the bread there is feeds the people.', mealNoTreat: 'Waiting for cheese, sausages or wine.', mealWait: 'They eat as soon as they work again.',
  mealAll: 'Give the same to all', ev_mealAll: 'All workshops: {m}', mealMake: 'Treats are made in the cheese dairy, the smokehouse and the winery.',
  a_meal: 'You have treats in store.', w_meal: 'A workshop with treats works twice as fast. You could start with: {b}.', fix_meal: 'Give treats',
  g_merenda: 'A snack for the workshops', gh_merenda: 'People who eat well work faster. Tap two workshops and choose bread as their snack. Cheese, sausages or wine do even better.', tk_fed: 'Workshops with a snack',

  pride: 'Prestige', prideTip: 'Prestige of the town: {n}', prideTitle: 'Prestige of the town', prideLead: 'Prestige is the fame of the town. It grows when you build beautiful things: fountains, gardens, the church, the castle. Every so many points you choose an advantage that lasts for ever. The second building of a kind counts half, so variety pays.',
  prideNext: 'Next improvement at {n}', prideTop: 'You have reached the last step', prideDue: 'Choose an improvement', prideDueNote: 'The town is getting famous', prideFrom: 'Where it comes from', prideNone: 'Nothing yet. One fountain already gives 4.', prideMine: 'Improvements of the town', prideAhead: 'To choose from',
  prideGives: 'Gives {n} prestige', prideMore: 'The next one gives {n} prestige', prideZero: 'One more of these gives no prestige', pr_solar: 'Manor houses', pr_cerca: 'Wall around the town',
  ev_prideDue: 'The town looks better: you can choose an improvement', ev_boon: 'New improvement: {k}!',
  a_boon: 'You have an improvement to choose.', w_boon: 'The town\'s prestige went up. What you choose lasts for ever.', fix_pride: 'Choose',
  g_bonita: 'A lovely town', gh_bonita: 'Fountains, pillory columns and gardens give prestige. At 8 you choose an improvement that lasts for ever.', tk_boons: 'Improvements',
  bo_calcada: 'Paved streets', boh_calcada: 'Small stones on the ground, and the carts no longer sink in the mud.',
  bo_mestres: 'Master masons', boh_mestres: 'The best craftsmen want to work where the work is seen.',
  bo_celeiro: 'Common granary', boh_celeiro: 'The first in the kingdom opened in Évora in 1576: it stored wheat and lent it to those in need.',
  bo_fama: 'A town of renown', boh_fama: 'People talk about the town as far as Portalegre, and some pack their bags.',
  bo_feira: 'Free fair', boh_feira: 'On free fair days no tax was paid, and people came from far away.',
  bo_oficios: 'House of crafts', boh_oficios: 'Carpenters, smiths and masons under one roof, teaching each other.',
  bo_mesa: 'A full table', boh_mesa: 'They eat slowly, they talk, and the rest of the day goes well.',
  bo_guarda: 'Guardhouse', boh_guarda: 'A house just for the troops, with someone to train them all day.',
  bo_capitao: 'Captaincy', boh_capitao: 'The town is now known well enough to call another captain.',
  kx_carry: 'Speed of carriers: {n}', kx_build: 'Speed of building work: {n}', kx_bread: 'Bread people eat: {n}', kx_upgrade: 'Price of improving buildings: {n}', kx_meal: 'Time a snack lasts: {n}', kx_hire: 'Captains at half price', kx_captains: 'You may have one more captain',

  cap_lopo: 'Lopo Lightfoot', capx_lopo: 'Marches {n} faster', cap_mem: 'Mem Iron', capx_mem: 'Worth {n} more when waiting for them', cap_brites: 'Brites the Bold', capx_brites: 'Worth {n} more when attacking',
  bandTown: 'Garrison', bandHire: 'Hire a captain', bandLoose: 'Loose soldiers', bandHireNote: 'A captain takes part of the troops wherever you like, while the rest guard the town.', bandMore: 'You may have {n}. The “Captaincy” improvement allows one more.',
  bandMen: 'Men to take', bandPrefer: 'Which kind', bandAny: 'All kinds', bandHome: 'In town, waiting for orders', bandRest: 'Recovering: {t}', bandBack: 'On the way back to town', bandWith: 'Leads {n}',
  bandWait: 'Wait at a place', bandWaitNote: 'You choose on the map where to wait for them.', bandGo: 'Advance now', bandGoNote: 'Goes after the nearest ones.', bandReturn: 'Return to town', bandReturnNote: 'The men join the garrison again.', bandQuit: 'Leave the fight', bandQuitNote: 'They run back to town, and the others fight on.',
  hr_limit: 'You already have all the captains you may have.', hr_barracks: 'Build a barracks first.', hr_cost: 'Not enough coins.', oe_rest: 'Recovering from the last fight',
  ev_hired: '{c} is at your service', ev_captainHurt: '{c} lost all the men and came back wounded', ev_joined: 'Reinforcements have reached the fight!', ev_bandHold: '{c}: waiting for them there, {t} on the way', ev_bandAttack: '{c}: going out to meet them!', ev_bandHome: '{c}: on the way back to town',
  a_captain: 'You can now have a captain.', w_captain: 'For {n} coins, a captain takes part of the troops after them while the rest guard the town.', fix_captain: 'Choose a captain',
  g_capitao: 'The first captain', gh_capitao: 'With a captain, part of the troops go after them and the rest guard the town. Open the troops panel and hire one.', tk_captains: 'Captains',

  pickMode: 'Pick soldiers (C)', pickHint: 'Drag a box around soldiers, or click one', pickNone: 'None of your soldiers here', pickN: '{n} picked', pick1: '1 picked', pickHow: 'Right button: on the ground they go there, on the enemy they attack, on the town they return', pickHome: 'Return', pickDrop: 'Let go (Esc)',
  ev_pickGo: '{n} on their way', ev_pickHit: '{n} attack!', ev_pickBack: '{n} going back to town', cPick: 'C, or Shift and drag|pick soldiers', cSend: 'Right button|send the picked ones'
};

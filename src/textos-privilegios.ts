/**
 * Textos dos privilégios do reino, dos edifícios que eles abrem e dos tipos de tropa. De cada privilégio: k_ o nome e
 * kh_ de onde vem. De cada tipo de tropa, conforme a época: co_ os muitos e c1_ um só.
 */
export const pt = {
  b_estalagem: 'Estalagem', b_comenda: 'Comenda', b_paco: 'Paço',
  d_estalagem: 'Dá cama e mesa a quem anda na estrada: gasta pão e rende moeda, e põe mais uma récua a caminho.',
  d_comenda: 'Casa da ordem militar. Treina cavaleiros, abriga 6 soldados e dá 3 de defesa.',
  d_paco: 'Aqui se recebe quem vem de fora: a amizade de Castelo de Vide sobe sozinha até 60. Aloja 8 pessoas e chama gente.',

  kDue: 'El-rei concede um privilégio', kDueNote: 'Escolhe um de três', kTitle: 'Privilégio de el-rei', kLead: 'Podes pedir um, e só um, nesta época. Fica para sempre e decide por onde a vila cresce.',
  kPick: 'Escolher', kSure: 'Carrega outra vez: é para sempre', kOpens: 'Passa a haver', kLater: 'Decidir mais tarde', kMine: 'Privilégios da vila', kNone: 'Por escolher', kPath_comercio: 'Comércio', kPath_guerra: 'Guerra', kPath_diplomacia: 'Diplomacia',
  ev_charter: 'El-rei assinou: {k}!', ev_charterB: 'El-rei assinou: {k}! Já podes construir: {b}.',

  k_feira: 'Carta de feira', kh_feira: 'As feiras com carta de el-rei, como a de Castelo Mendo em 1229, chamavam mercadores de toda a parte e protegiam-nos no caminho.',
  k_ordem: 'Terra de ordem militar', kh_ordem: 'As ordens militares recebiam terras na fronteira e em troca defendiam-na. A comenda era a casa delas.',
  k_alcanizes: 'Paz de Alcanizes', kh_alcanizes: 'Em 1297, D. Dinis e Castela assinaram em Alcanizes o tratado que desenhou a raia, quase como ela é hoje.',
  k_portoseco: 'Porto seco', kh_portoseco: 'Os portos secos eram as alfândegas de terra: quem passava a raia com mercadoria tinha de passar por eles.',
  k_ordenancas: 'Companhias de ordenanças', kh_ordenancas: 'Em 1570, D. Sebastião mandou que em cada terra o povo se juntasse em companhias e treinasse com armas.',
  k_casamento: 'Casamento real', kh_casamento: 'Em 1497, D. Manuel casou com D. Isabel de Castela em Valência de Alcântara, do outro lado da raia.',
  k_assento: 'Contrato de assento', kh_assento: 'Na guerra da Restauração, homens de negócio adiantavam dinheiro e pão à Coroa para sustentar a tropa da fronteira.',
  k_fortificacao: 'Aula de Fortificação', kh_fortificacao: 'Em 1647, D. João IV criou em Lisboa uma aula para formar engenheiros militares. A raia era a obra mais urgente.',
  k_franca: 'Aliança com a França', kh_franca: 'Em 1641, Portugal e França assinaram uma aliança contra Castela. Vieram oficiais e engenheiros lutar no Alentejo.',

  kx_mules: 'Mais uma récua na estrada', kx_gain: 'Cada récua traz {n}', kx_friend: 'Amizade {n}', kx_gift: 'Presentes e ajudas valem {n}', kx_truce: 'Tréguas a metade do preço', kx_toll: 'Portagens das torres {n}',
  kx_militia: 'Cada {n} colonos valem 1 de defesa', kx_paid: 'Os recrutas não custam moeda', kx_walls: 'A mesma pedra faz o dobro da muralha', kx_rampart: '{n} de defesa com a muralha fechada', kx_guns: '{n} de defesa por canhão',
  kx_allies: '{n} homens acodem a cada incursão', kx_train: 'Treino {n} mais rápido', kx_riders: 'Qualquer quartel treina cavaleiros',

  g_carta: 'O privilégio de el-rei', gh_carta: 'A vila já se vê de longe. Escolhe o primeiro privilégio: cada um abre um edifício só dele e um caminho próprio.',
  g_via0_comercio: 'Casa cheia', gh_via0_comercio: 'Com a carta de feira, os almocreves precisam de onde dormir. Faz a estalagem e manda 3 récuas a Castelo de Vide.',
  g_via0_guerra: 'Os cavaleiros da ordem', gh_via0_guerra: 'Faz a comenda e treina 2 cavaleiros. Eles alcançam os besteiros antes de eles armarem outra vez a besta.',
  g_via0_diplomacia: 'Receber bem', gh_via0_diplomacia: 'Faz o paço, onde se recebe quem vem de fora, e chega aos 35 de amizade com Castelo de Vide.',
  g_merce: 'Uma mercê de D. Manuel', gh_merce: 'Século novo, privilégio novo. Podes seguir o mesmo caminho ou mudar de rumo.',
  g_via1_comercio: 'A alfândega da raia', gh_via1_comercio: 'Tudo o que passa a raia passa por ti. Manda 6 récuas ao todo e junta 45 moedas.',
  g_via1_guerra: 'O povo em armas', gh_via1_guerra: 'Com as ordenanças, toda a gente ajuda a defender a vila. Toma 2 torres da fronteira e junta 10 soldados.',
  g_via1_diplomacia: 'Amigos dos dois lados', gh_via1_diplomacia: 'Chega aos 60 de amizade e responde a um pedido de ajuda de Castelo de Vide.',
  g_cortes: 'O pedido às Cortes', gh_cortes: 'Portugal está em guerra e el-rei precisa de ti. Pede o último privilégio.',
  charters: 'Privilégios', men_lanca: 'Homens de lança', men_besta: 'Homens de tiro', men_cavalo: 'Cavaleiros',

  co_lanca_0: 'Lanceiros', co_lanca_1: 'Lanceiros', co_lanca_2: 'Piqueiros', co_besta_0: 'Besteiros', co_besta_1: 'Arcabuzeiros', co_besta_2: 'Mosqueteiros', co_cavalo_0: 'Cavaleiros', co_cavalo_1: 'Cavaleiros', co_cavalo_2: 'Cavaleiros',
  c1_lanca_0: 'lanceiro', c1_lanca_1: 'lanceiro', c1_lanca_2: 'piqueiro', c1_besta_0: 'besteiro', c1_besta_1: 'arcabuzeiro', c1_besta_2: 'mosqueteiro', c1_cavalo_0: 'cavaleiro', c1_cavalo_1: 'cavaleiro', c1_cavalo_2: 'cavaleiro',
  coTrain: 'O que se treina aqui', coVs: 'Fortes contra {a}, fracos contra {b}', coWall: 'melhores atrás da muralha', coField: 'melhores em campo aberto', coLevel: 'Só num quartel de nível 2 ou numa comenda', coOurs: 'Os teus homens', coTheirs: 'A próxima incursão', coHere: 'Os que aí vêm', coAnswer: 'Os {a} são os que melhor lhes fazem frente.', coMost: 'quase todos {a}',
  ev_recruitAs: 'Novo {c} ({n} soldados no total)', ev_raidAs: 'Incursão castelhana a caminho! Força {n}, quase todos {c}.', ev_drill: 'A partir de agora treinam-se aqui: {c}.', hotMostly: 'Quase todos {c}', a_counter: 'A próxima incursão traz sobretudo {c}.', w_counter: 'Treina {c}, que lhes levam vantagem.', fix_drill: 'Treinar {c}'
};
export const en: Record<keyof typeof pt, string> = {
  b_estalagem: 'Inn', b_comenda: 'Commandery', b_paco: 'Manor of the Crown',
  d_estalagem: 'Bed and board for people on the road: uses bread, earns coins, and puts one more mule train on the way.',
  d_comenda: 'House of the military order. Trains knights, shelters 6 soldiers and gives 3 defence.',
  d_paco: 'Guests from abroad are received here: friendship with Castelo de Vide grows by itself up to 60. Houses 8 people and draws newcomers.',

  kDue: 'The king grants a privilege', kDueNote: 'Choose one of three', kTitle: 'A privilege from the king', kLead: 'You may ask for one, and only one, in this age. It lasts for ever and decides how the town grows.',
  kPick: 'Choose', kSure: 'Press again: this is for ever', kOpens: 'You can now build', kLater: 'Decide later', kMine: 'Privileges of the town', kNone: 'Not chosen yet', kPath_comercio: 'Trade', kPath_guerra: 'War', kPath_diplomacia: 'Diplomacy',
  ev_charter: 'The king has signed: {k}!', ev_charterB: 'The king has signed: {k}! You can now build: {b}.',

  k_feira: 'Fair charter', kh_feira: 'Fairs with a royal charter, like the one at Castelo Mendo in 1229, drew merchants from everywhere and protected them on the road.',
  k_ordem: 'Land of a military order', kh_ordem: 'Military orders were given land on the frontier and defended it in return. The commandery was their house.',
  k_alcanizes: 'Peace of Alcanizes', kh_alcanizes: 'In 1297, King Dinis and Castile signed at Alcanizes the treaty that drew this border, almost as it is today.',
  k_portoseco: 'Dry port', kh_portoseco: 'Dry ports were customs houses on land: anyone crossing the border with goods had to pass through them.',
  k_ordenancas: 'Militia companies', kh_ordenancas: 'In 1570, King Sebastião ordered the people of every town to form companies and train with weapons.',
  k_casamento: 'Royal wedding', kh_casamento: 'In 1497, King Manuel married Isabel of Castile in Valencia de Alcántara, just across the border.',
  k_assento: 'Supply contract', kh_assento: 'In the Restoration War, businessmen advanced money and bread to the Crown to keep the frontier troops going.',
  k_fortificacao: 'School of Fortification', kh_fortificacao: 'In 1647, King João IV founded a school in Lisbon to train military engineers. The border was the most urgent job.',
  k_franca: 'Alliance with France', kh_franca: 'In 1641, Portugal and France signed an alliance against Castile. Officers and engineers came to fight in the Alentejo.',

  kx_mules: 'One more mule train on the road', kx_gain: 'Each mule train brings {n}', kx_friend: 'Friendship {n}', kx_gift: 'Gifts and help count {n}', kx_truce: 'Truces at half the price', kx_toll: 'Border tower tolls {n}',
  kx_militia: 'Every {n} settlers give 1 defence', kx_paid: 'Recruits cost no coins', kx_walls: 'The same stone builds twice the wall', kx_rampart: '{n} defence with a closed wall', kx_guns: '{n} defence per cannon',
  kx_allies: '{n} men come to help in every raid', kx_train: 'Training {n} faster', kx_riders: 'Any barracks can train knights',

  g_carta: 'A privilege from the king', gh_carta: 'The town can be seen from afar now. Choose the first privilege: each one opens a building of its own and a path of its own.',
  g_via0_comercio: 'A full house', gh_via0_comercio: 'With the fair charter, muleteers need a place to sleep. Build the inn and send 3 mule trains to Castelo de Vide.',
  g_via0_guerra: 'Knights of the order', gh_via0_guerra: 'Build the commandery and train 2 knights. They reach the crossbowmen before they can load again.',
  g_via0_diplomacia: 'A warm welcome', gh_via0_diplomacia: 'Build the manor, where guests are received, and reach 35 friendship with Castelo de Vide.',
  g_merce: 'A favour from King Manuel', gh_merce: 'New century, new privilege. You can stay on the same path or change course.',
  g_via1_comercio: 'Customs house of the border', gh_via1_comercio: 'Everything that crosses the border goes through you. Send 6 mule trains in total and gather 45 coins.',
  g_via1_guerra: 'The people in arms', gh_via1_guerra: 'With the militia, everyone helps defend the town. Take 2 border towers and gather 10 soldiers.',
  g_via1_diplomacia: 'Friends on both sides', gh_via1_diplomacia: 'Reach 60 friendship and answer one call for help from Castelo de Vide.',
  g_cortes: 'A petition to the Cortes', gh_cortes: 'Portugal is at war and the king needs you. Ask for the last privilege.',
  charters: 'Privileges', men_lanca: 'Spearmen', men_besta: 'Shooters', men_cavalo: 'Knights',

  co_lanca_0: 'Spearmen', co_lanca_1: 'Spearmen', co_lanca_2: 'Pikemen', co_besta_0: 'Crossbowmen', co_besta_1: 'Arquebusiers', co_besta_2: 'Musketeers', co_cavalo_0: 'Knights', co_cavalo_1: 'Horsemen', co_cavalo_2: 'Horsemen',
  c1_lanca_0: 'spearman', c1_lanca_1: 'spearman', c1_lanca_2: 'pikeman', c1_besta_0: 'crossbowman', c1_besta_1: 'arquebusier', c1_besta_2: 'musketeer', c1_cavalo_0: 'knight', c1_cavalo_1: 'horseman', c1_cavalo_2: 'horseman',
  coTrain: 'Who is trained here', coVs: 'Strong against {a}, weak against {b}', coWall: 'better behind a wall', coField: 'better in the open field', coLevel: 'Only in a level 2 barracks or in a commandery', coOurs: 'Your men', coTheirs: 'The next raid', coHere: 'The ones on their way', coAnswer: '{a} are the best answer to them.', coMost: 'mostly {a}',
  ev_recruitAs: 'New {c} ({n} soldiers in total)', ev_raidAs: 'Castilian raid incoming! Strength {n}, mostly {c}.', ev_drill: 'From now on, trained here: {c}.', hotMostly: 'Mostly {c}', a_counter: 'The next raid brings mostly {c}.', w_counter: 'Train {c}: they have the upper hand.', fix_drill: 'Train {c}'
};

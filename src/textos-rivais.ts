/**
 * Textos das partidas a sós contra vilas do computador e dos troféus da sala de rivais.
 * De cada senhor: ld_ o nome (até 16 letras) e lx_ o feitio. De cada troféu: tr_ o nome e trh_ o que conta.
 */
export const pt = {
  mesa: 'Contra o computador', mesaNote: 'Até 7 vilas rivais. Funciona sem internet', mesaBack: 'Voltar aos rivais', mesaPick: 'Escolhe o sítio da tua vila no mapa.', mesaWho: 'Contra quem', mesaNone: 'Escolhe pelo menos um rival.', mesaGo: 'Começar a partida', mesaLeft: 'A partida que tinhas a meio perde-se.',
  mesaLead: 'Tens {m} minutos e {n} rivais. Aqui podes parar e acelerar o tempo.', mesaLead1: 'Tens {m} minutos e um rival. Aqui podes parar e acelerar o tempo.', mesaExitNote: 'Volta ao menu inicial. A partida fica guardada.', mesaPlaces: 'Os rivais ficam nos sítios mais perto do teu.',
  mh_facil: 'Os rivais pensam devagar e atacam pouco e tarde.', mh_normal: 'Os rivais crescem bem e atacam quando te veem fraco.', mh_dificil: 'Os rivais não param, melhoram tudo e atacam muitas vezes.',
  ld_urraca: 'Dona Urraca', lx_urraca: 'Ataca cedo e muitas vezes', ld_gil: 'Mestre Gil', lx_gil: 'Vive do mercado e das récuas', ld_briolanja: 'Dona Briolanja', lx_briolanja: 'Quer a vila mais bonita', ld_fuas: 'D. Fuas', lx_fuas: 'Muralhas altas e muita tropa',
  ld_bento: 'Frei Bento', lx_bento: 'Prefere tréguas à guerra', ld_jacinta: 'Tia Jacinta', lx_jacinta: 'Casa cheia e pão na mesa', ld_lourenco: 'Alcaide Lourenço', lx_lourenco: 'Um pouco de tudo',
  trophies: 'Troféus', trophiesHow: 'Cada um vale {n} pontos e é de quem tiver mais. Tira-se a outro com mais uma décima parte do que ele tem.', trophyNone: 'De ninguém. Precisas de {n}', trophyMine: 'É teu', trophyOf: 'É de {p}, com {n}', trophyHave: 'tens {n}',
  tr_exercito: 'Maior exército', trh_exercito: 'Soldados em casa e fora', tr_tesouro: 'Arca mais cheia', trh_tesouro: 'Moeda guardada', tr_gente: 'Vila com mais gente', trh_gente: 'Colonos e soldados', tr_beleza: 'Vila mais bonita', trh_beleza: 'Prestígio',
  sk_trofeus: 'Troféus', sh_trofeus: 'Maior exército, arca mais cheia, mais gente e vila mais bonita: {n} cada, enquanto forem teus',
  ev_trophyGot: 'Troféu ganho: {x}!', ev_trophyTook: 'Tiraste a {p} o troféu: {x}!', ev_trophyLost: 'Perdeste um troféu para {p}: {x}', ev_trophyGone: 'Perdeste um troféu: {x}',
  fix_scores: 'Ver os pontos',
  topMe: 'Tens os pontos da vitória! Aguenta {t}', topThey: '{p} ganha dentro de {t}. Tira-lhe um troféu ou ataca!', topLostMe: 'Já não tens os pontos que chegam para ganhar', topLostThey: '{p} perdeu os pontos da vitória', topBar: 'ganha em {t}', topBarMe: 'Aguenta {t}'
};
export const en: Record<keyof typeof pt, string> = {
  mesa: 'Against the computer', mesaNote: 'Up to 7 rival towns. Works offline', mesaBack: 'Back to the rivals', mesaPick: 'Pick the place for your town on the map.', mesaWho: 'Against whom', mesaNone: 'Pick at least one rival.', mesaGo: 'Start the match', mesaLeft: 'The match you left half way will be lost.',
  mesaLead: 'You have {m} minutes and {n} rivals. Here you can pause and speed up time.', mesaLead1: 'You have {m} minutes and one rival. Here you can pause and speed up time.', mesaExitNote: 'Goes to the main menu. The match is saved.', mesaPlaces: 'Rivals settle in the places nearest to yours.',
  mh_facil: 'Rivals think slowly and attack little and late.', mh_normal: 'Rivals grow well and attack when they see you weak.', mh_dificil: 'Rivals never stop, improve everything and attack often.',
  ld_urraca: 'Lady Urraca', lx_urraca: 'Attacks early and often', ld_gil: 'Master Gil', lx_gil: 'Lives off market and mules', ld_briolanja: 'Lady Briolanja', lx_briolanja: 'Wants the prettiest town', ld_fuas: 'Dom Fuas', lx_fuas: 'High walls and many troops',
  ld_bento: 'Friar Bento', lx_bento: 'Prefers truces to war', ld_jacinta: 'Aunt Jacinta', lx_jacinta: 'Full house, bread on the table', ld_lourenco: 'Alcaide Lourenço', lx_lourenco: 'A bit of everything',
  trophies: 'Trophies', trophiesHow: 'Each is worth {n} points and belongs to whoever has the most. Take it with a tenth more than its holder has.', trophyNone: 'Nobody has it. You need {n}', trophyMine: 'Yours', trophyOf: 'Held by {p}, with {n}', trophyHave: 'you have {n}',
  tr_exercito: 'Largest army', trh_exercito: 'Soldiers at home and away', tr_tesouro: 'Fullest chest', trh_tesouro: 'Coin in store', tr_gente: 'Most people', trh_gente: 'Settlers and soldiers', tr_beleza: 'Prettiest town', trh_beleza: 'Prestige',
  sk_trofeus: 'Trophies', sh_trofeus: 'Largest army, fullest chest, most people and prettiest town: {n} each, for as long as they are yours',
  ev_trophyGot: 'Trophy won: {x}!', ev_trophyTook: 'You took a trophy from {p}: {x}!', ev_trophyLost: 'You lost a trophy to {p}: {x}', ev_trophyGone: 'You lost a trophy: {x}',
  fix_scores: 'See the points',
  topMe: 'You have the points to win! Hold on for {t}', topThey: '{p} wins in {t}. Take a trophy or attack!', topLostMe: 'You no longer have the points to win', topLostThey: '{p} lost the points to win', topBar: 'wins in {t}', topBarMe: 'Hold on {t}'
};

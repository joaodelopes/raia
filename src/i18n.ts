import { store } from './store';
import { seatLetter } from './sim/seats';
import * as epocas from './textos-epocas';
import * as campanha from './textos-campanha';
import * as luta from './textos-luta';
import * as ordens from './textos-ordens';
import * as guia from './textos-guia';
import * as acontecimentos from './textos-acontecimentos';
import * as privilegios from './textos-privilegios';
import * as ataque from './textos-ataque';
import * as vila from './textos-vila';
import * as rivais from './textos-rivais';
export type Lang = 'pt' | 'en';

const dict = {
  pt: {
    ...epocas.pt, ...campanha.pt, ...luta.pt, ...ordens.pt, ...guia.pt, ...acontecimentos.pt, ...privilegios.pt, ...ataque.pt, ...vila.pt, ...rivais.pt,
    loading: 'A carregar o relevo…',
    quality: 'Qualidade', volFx: 'Sons', volMusic: 'Música', auto: 'Automática', slowGame: 'O jogo está a custar a este aparelho. Na qualidade leve fica mais rápido, sem sombras. A partida continua onde está.', slowGo: 'Passar a leve', slowStay: 'Ficar assim', high: 'Alta', low: 'Baixa',
    trees: 'árvores', offlineReady: 'Pronto para jogar offline',
    rotL: 'Rodar à esquerda', rotR: 'Rodar à direita',
    credits: 'Relevo: Copernicus DEM GLO-30 (UE/ESA)',
    build: 'Construir', cancel: 'Cancelar', demolish: 'Demolir', close: 'Fechar',
    newGame: 'Novo jogo', soldiers: 'Soldados', settlers: 'Colonos', pause: 'Pausa', speed: 'Velocidade',
    b_camara: 'Casa da Câmara', b_castelo: 'Castelo de Marvão', bs_castelo: 'Castelo', b_muralha: 'Muralhas', b_igreja: 'Igreja', b_casa: 'Casa', b_lenhador: 'Lenhador', b_pedreira: 'Pedreira', b_quinta: 'Monte e seara',
    b_moinho: 'Moinho de vento', b_padaria: 'Padaria', b_corticeiro: 'Corticeiro', b_mercado: 'Mercado', b_armeiro: 'Armeiro',
    b_quartel: 'Quartel', b_torre: 'Torre de vigia',
    d_casa: 'Aloja 4 colonos, e mais se a melhorares.', d_lenhador: 'Corta lenha no montado.', d_pedreira: 'Tira granito da serra.',
    d_quinta: 'Cultiva trigo. Precisa de uma encosta mansa.', d_moinho: 'Mói o trigo em farinha.', d_padaria: 'Coze pão para o povo e para a tropa.',
    d_corticeiro: 'Tira cortiça aos sobreiros.', d_mercado: 'Vende cortiça a mercadores por moeda.', d_armeiro: 'Faz lanças e bestas com madeira.',
    d_quartel: 'Transforma colonos em soldados: até 8, e mais se o melhorares.', d_torre: 'Alarga o território e ajuda na defesa.', d_camara: 'Armazém e sede da vila. Todas as ruas começam aqui.',
    d_castelo: 'No cume do monte, em 3 fases. Cada uma dá 4 de defesa, tanto como 4 soldados, e uma vantagem sua.',
    cs_1: 'Torre de menagem', cs_2: 'Cerca', cs_3: 'Torres e cisterna', cp_1: 'Vê-se longe: o território cresce até 850 m à volta', cp_2: 'Abriga mais 6 soldados', cp_3: 'Água para mais 10 pessoas',
    d_muralha: 'Desenha-se como as estradas. Fechada à volta da vila, dá 8 de defesa a quem está lá dentro, e os castelhanos atacam primeiro o que ficou de fora.', d_igreja: 'Chama gente: os colonos chegam mais depressa.',
    r_madeira: 'Madeira', r_pedra: 'Pedra', r_cereal: 'Trigo', r_farinha: 'Farinha', r_pao: 'Pão', r_cortica: 'Cortiça', r_moeda: 'Moeda', r_armas: 'Armas',
    e_territory: 'Fora do território. Uma torre de vigia ou a torre de menagem alargam-no', e_slope: 'A pique demais. Procura os quadrados brancos', e_overlap: 'Em cima de outro edifício. Afasta-te um pouco', e_reserved: 'Sítio guardado para o castelo. Constrói mais abaixo', e_wall: 'Em cima da muralha. As ruas só a passam a direito', e_complete: 'Já está tudo construído', e_busy: 'Espera que a fase em obra acabe', e_cost: 'Faltam materiais', e_bounds: 'Fora do mapa', e_blocked: 'Em cima da estrada real ou do rio. Chega-te para o lado', e_road: 'Em cima de uma rua. Encosta-te a ela', e_noway: 'Não há caminho daqui até à Câmara. Abre uma estrada ou escolhe outro sítio', e_inUse: 'Não dá: deixava um edifício sem caminho para a Câmara', e_fixed: 'Esta rua é de sempre e não se apaga',
    road: 'Estrada', roadMake: 'Fazer', roadErase: 'Apagar', done: 'Pronto', free: 'Grátis', turn: 'Rodar', noRoad: 'Não dá para passar por aqui',
    roadHint: 'Arrasta para desenhar. Com o botão direito moves o mapa', roadHintTouch: 'Arrasta com um dedo; dois movem o mapa', eraseHint: 'Clica ou arrasta por cima de uma estrada',
    wall: 'Muralha', wallPrice: '1 por {n} m', wallHint: 'Arrasta à volta da vila. Com o botão direito moves o mapa', wallHintTouch: 'Arrasta com um dedo; dois movem o mapa', wallErase: 'Clica ou arrasta por cima da muralha', e_wallRoad: 'A muralha só passa uma rua a direito, longe das esquinas',
    wallCost: '{m} m de muralha, {n} de pedra. A obra vai gastando a que houver', wallShut: 'Fechada: {n} edifícios protegidos', wallTrace: 'Traçado antigo', wallTraced: 'Traçado de Marvão marcado: {m} m, {n} de pedra', wallDone: 'O traçado antigo já está completo', ev_walled: 'Muralha fechada! Edifícios lá dentro: {n}', walled: 'Edifícios dentro das muralhas',
    st_building: 'Em obra', st_working: 'A trabalhar', st_waiting: 'À espera de matéria-prima', st_noWorker: 'Sem colono livre', st_idle: 'Pronto', st_paused: 'Trabalho parado', st_full: 'Quartel cheio',
    ev_raid: 'Incursão castelhana a caminho! Força: {n}', ev_repelled: 'Incursão repelida! Soldados perdidos: {n}.',
    ev_lost: 'Os castelhanos entraram e deitaram fogo a: {b}. Eram {n}, a tua defesa era {d}', ev_lostHall: 'Os castelhanos saquearam a Casa da Câmara! Eram {n}, a tua defesa era {d}', ev_breach: 'Arrombaram uma porta da muralha! Eram {n}, a tua defesa era {d}. A reparação já está marcada', ev_fight: 'Começou a luta!', ev_moved: 'Um colono mudou-se: {a} → {b}', ev_goal: 'Objetivo cumprido: {g}', ev_built: 'Concluído: {b}',
    ev_hunger: 'O povo passa fome: falta pão!', ev_recruit: 'Novo soldado ({n} no total)',
    tapToPlace: 'Toca no mapa para escolher o sítio', clickToPlace: 'Clica para construir, arrasta para mover o mapa. R roda', clickToPlaceFixed: 'Clica para construir, arrasta para mover o mapa', noSpot: 'Não há espaço livre por aqui', tapAgain: 'Toca outra vez, ou em Construir', missing: 'Falta', newGameConfirm: 'O jogo atual perde-se. Tens a certeza?', sure: 'Tens a certeza?',
    
    stop: 'Parar', resume: 'Retomar', every: 'a cada {n} s', settings: 'Definições', menu: 'Menu', titleBack: 'Menu inicial', titleNote: 'Jogar sozinho, campanha ou sala de rivais. A partida fica guardada.', roomExitNote: 'Volta ao menu inicial. Enquanto a partida durar, podes regressar.', language: 'Língua', controls: 'Controlos',
    zoomIn: 'Aproximar', zoomOut: 'Afastar', home: 'Ir para a Casa da Câmara', showMe: 'Mostrar no menu', seeMap: 'Ver no mapa',
    tab_vila: 'Vila', tab_comida: 'Comida', tab_comercio: 'Comércio', tab_defesa: 'Defesa', tab_vizinhos: 'Vizinhos',
    caravans: 'Récuas', send: 'Mandar', tripCancel: 'Desistir', repeat: 'Repetir sempre', going: 'A caminho', coming: 'De volta', tripLoad: 'A carregar {n} de {of}', tripTime: 'Ida e volta: {m} min', needMarket: 'Precisa de um mercado', mulesAway: 'As mulas estão fora',
    deal_cortica: 'Vender cortiça', deal_pao: 'Vender pão', deal_pedra: 'Comprar pedra', deal_madeira: 'Comprar madeira', deal_fornada: 'Comprar pão', deal_armas: 'Comprar armas',
    friendship: 'Amizade', gift: 'Presente', asks: 'Castelo de Vide pede', help: 'Ajudar', helped: 'Pedidos atendidos', trips: 'Récuas de volta',
    lv_0: 'Conhecidos', lv_1: 'Bons vizinhos', lv_2: 'Aliados', lv_3: 'Irmãos', perk_1: 'as récuas trazem mais um quarto', perk_2: 'mandam 6 homens em cada incursão', perk_3: 'chega gente mais depressa',
    truce: 'Tréguas com Castela', negotiate: 'Negociar', truceWhat: '{m} min sem novas incursões', truceLeft: 'Em paz mais {t}', truceRaid: 'Tarde demais: já vêm aí', truceNow: 'Tréguas',
    anyPath: 'E um destes caminhos, à tua escolha:', path_guerra: 'Pelas armas', path_comercio: 'Pela moeda', path_diplomacia: 'Pela palavra',
    ev_trip: 'A récua voltou de Castelo de Vide com {x}.', ev_friend_1: 'Castelo de Vide e Marvão são bons vizinhos:', ev_friend_2: 'Castelo de Vide é nosso aliado:', ev_friend_3: 'Castelo de Vide e Marvão são como irmãos:', ev_ask: 'Castelo de Vide pede ajuda: {n} de {r}.', ev_askGone: 'Castelo de Vide ficou sem resposta.', ev_gift: 'Presente entregue: +{n} de amizade', ev_help: 'Castelo de Vide agradece: +{n} de amizade', ev_truce: 'Tréguas assinadas: {m} minutos de paz', ev_truceOver: 'Acabaram as tréguas com Castela.',
    tipPeople: 'Gente / lugares nas casas', tipDefence: 'Defesa: soldados, torres e castelo, e a muralha se o próximo alvo estiver lá dentro', tipRaid: 'Tempo até à próxima incursão castelhana', raidNow: 'Ataque!', fightNow: 'Luta! {a} contra {b}',
    goalN: 'Objetivo {n} de {of}', goalsDone: 'Objetivos cumpridos', freePlay: 'Jogo livre', reward: 'Recompensa', raidsRepelled: 'Incursões repelidas',
    g_materiais: 'Madeira e pedra', gh_materiais: 'Tudo se constrói com madeira e pedra. Põe um lenhador e uma pedreira a trabalhar.',
    g_casas: 'Casas para o povo', gh_casas: 'Os colonos só chegam se houver casa e pão. Cada casa aloja 4.',
    g_pao: 'Pão na mesa', gh_pao: 'O trigo vai da seara ao moinho e do moinho à padaria. Sem pão, a gente vai-se embora.',
    g_comercio: 'Feira e moeda', gh_comercio: 'O corticeiro tira cortiça e o mercado vende-a. A moeda paga os soldados.',
    g_defesa: 'Defender a raia', gh_defesa: 'Castela vai atacar. O armeiro faz armas e o quartel transforma colonos em soldados.',
    g_castelo: 'O castelo de Marvão', gh_castelo: 'Ergue o castelo no cume, em 3 fases. Dá 12 de defesa, mais território, lugar para mais soldados e água para mais gente.',
    g_muralhas: 'Vila muralhada', gh_muralhas: 'Desenha uma muralha que dê a volta à vila, ou usa o traçado antigo. Só protege quando fecha.',
    g_vizinhos: 'A estrada de Castelo de Vide', gh_vizinhos: 'No separador Vizinhos, manda uma récua de mulas vender cortiça. Cada viagem também faz amigos.',
    g_vila: 'Marvão resiste', gh_vila: 'Faz a igreja e junta 24 colonos.',
    a_ask: 'Castelo de Vide pede {n} de {r}.', w_askHave: 'Ajudar dá 12 de amizade, e os aliados mandam homens quando Castela ataca.', w_askLack: 'Ainda não tens que chegue. Se juntares a tempo, ganhas 12 de amizade.', w_truce: 'Já não há tempo para obras. Tens {n} moedas para comprar tréguas.', a_raid: 'Vem aí uma incursão de força {n}. A tua defesa é {d}.', a_weak: 'A próxima incursão traz força {n} e a tua defesa é {d}.', a_hunger: 'Falta pão: a gente está a ir-se embora.', a_bread: 'O pão está a acabar.',
    a_houses: 'As casas estão cheias.', a_none: 'Quase não há {r}.', a_worker: '{b}: não há quem lá trabalhe.', a_starved: '{b}: parou por falta de {r}.', a_wallStone: 'A muralha espera por pedra.', a_wallOpen: 'A muralha ainda não protege ninguém.',
    w_none: 'Constrói: {b}.', w_lack: 'Para fazer {b} faltam {n} de {r}, que já estão a caminho.', w_twigs: 'A Câmara está a juntar lenha. Daqui a uns segundos já dá para um lenhador.', w_lackMaker: 'Para fazer {b} faltam {n} de {r}. Faz primeiro: {c}.',
    w_building: '{b}: ainda em obra. Espera só um pouco.', w_paused: '{b}: mandaste parar o trabalho.', w_move: '{b}: não tem ninguém. Muda para lá um colono de outra oficina.', w_coming: '{b}: vem um colono a caminho.',
    w_housesFull: 'Sem casa vaga não chega gente nova. Faz mais uma casa.', w_noBread: 'Sem pão não chega gente nova. Trata primeiro do pão, ou muda um colono de outra oficina.', w_garrison: 'O quartel está cheio. Faz outro.', w_noRecruit: 'Não há colonos livres para serem soldados. Faz mais uma casa.',
    w_onWay: '{b}: já vem {r} a caminho.', w_chain: 'O pão precisa de quinta, moinho e padaria, e faltam-te {n}. Começa por: {b}.', w_breadWay: 'A quinta, o moinho e a padaria estão a trabalhar. O pão já vem; se continuar a faltar, faz outra padaria e outra quinta.', w_soldiersEat: 'A cadeia do pão está a andar, mas o quartel gasta um pão por soldado. Para o quartel um pouco.',
    w_house: 'Sem casa vaga não chega gente nova. Cada casa aloja 4.', w_castle: 'Tens materiais para mais uma fase do castelo, que dá 4 de defesa.', w_barracks: 'Precisas de soldados. Faz um quartel e um armeiro.', w_training: 'O quartel está a treinar soldados. Cada um vale 1 de defesa.', w_tower: 'Uma torre de vigia dá 2 de defesa e alarga o território.',
    w_raidOk: 'Chega e sobra. A tropa já vai a caminho.', w_stoneWay: 'A pedreira está a trabalhar. Ficam sempre 6 pedras guardadas para outras obras.', w_wallOpen: 'Só conta quando dá a volta toda à vila, sem buracos.',
    fix_build: 'Construir: {b}', fix_look: 'Ver no mapa', fix_resume: 'Retomar o trabalho', fix_move: 'Mudar um colono', fix_wall: 'Continuar a muralha', fix_raid: 'Ver a incursão', fix_trade: 'Abrir os vizinhos', fix_truce: 'Comprar tréguas', moreAdvice: 'Mais avisos: {n}', from: 'Vem de: {b}.',
    introLead: 'Marvão, 1226. El-rei D. Sancho II deu foral a este monte da raia. Tens uma Casa da Câmara, oito colonos, dois soldados e um cume vazio.',
    intro1: 'Segue os objetivos no canto do ecrã: dizem sempre o próximo passo.', intro2: 'Escolhe um edifício em baixo e clica no mapa. Tudo encaixa na grelha e a rua faz-se sozinha; também podes desenhar estradas.',
    intro3: 'Ergue o castelo, desenha as muralhas e resiste às incursões de Castela. Se algo correr mal, o aviso diz como resolver.', start: 'Começar',
    cPan: 'Arrastar|mover o mapa', cZoom: 'Roda|aproximar e afastar', cRot: 'Botão direito|rodar e inclinar', cKeys: 'WASD, Q e E|mover e rodar', cTurn: 'R|rodar o edifício', cEdge: 'Borda do ecrã|mover o mapa enquanto constróis', cFight: 'F|ver a luta', cRoad: 'Estrada|arrastar no chão',
    tPan: 'Um dedo|mover o mapa', tZoom: 'Dois dedos|aproximar e rodar', tTap: 'Toque|escolher', tRoad: 'Estrada|arrastar no chão',
    level: 'Dificuldade', lv_facil: 'Fácil', lv_normal: 'Normal', lv_dificil: 'Difícil',
    lh_facil: 'Castela traz menos um terço dos homens e demora mais a atacar. Ninguém do povo morre e nenhum edifício vem abaixo. Começas com mais materiais.', lh_normal: 'Castela aperta, mas dá tempo de preparar a defesa.', lh_dificil: 'Castela traz mais um terço dos homens e ataca mais vezes. Começas com menos materiais.',
    tagline: 'Ergue uma vila na raia alentejana, entre castelos, sobreiros e Castela.', solo: 'Jogar sozinho', soloGo: 'Continuar sozinho', soloNote: 'Marvão. Funciona sem internet', room: 'Sala de rivais', roomNote: 'Até 8 jogadores. Precisa de internet', roomBack: 'Voltar à partida', roomLeft: 'Faltam {t}',
    roomWait: 'A entrar na sala…', roomNone: 'Não consegui abrir a sala. Ela só existe no link do jogo no Claude, com a sessão iniciada e com internet.', roomServer: 'Não consegui ligar à sala. Confirma que tens internet e que o servidor do jogo está ligado, e tenta outra vez.', roomCode: 'Falta o código da sala, ou não é este. Abre o jogo pelo link que te mandaram.', roomFull: 'A sala está cheia. Tenta outra vez daqui a pouco.', back: 'Voltar', yourName: 'O teu nome', yourLand: 'Nome da terra', landNone: 'Vila {l}', someone: 'Alcaide', you: 'Tu', duration: 'Duração',
    roomHere: 'Na sala: {n}', roomAlone: 'Por agora só estás tu', seatFree: 'Livre', seatKept: 'Guardado', roomStart: 'Começar a partida', roomEnter: 'Entrar na partida', roomDrop: 'Ligação perdida. A tentar outra vez…', roomRejoin: 'Ligação de volta.', seatLost: 'Alguém chegou primeiro a esse sítio. Escolhe outro.', roomRunning: 'A partida começou há {t}, de {m} minutos. Quem entra a meio recebe materiais e proteção.',
    seatPick: 'Escolhe o sítio da tua vila.', roomReady: 'Prontos: {n}. Qualquer um pode começar, e começa para todos.', roomFirst: 'Podes esperar pelos outros ou começar já: também se entra a meio.', roomTwice: 'Abriste a sala noutra janela. Esta ficou parada.',
    rr1: 'Cada um tem a sua vila. Ganha quem chegar aos 120 pontos e os aguentar 2 minutos, ou quem tiver mais no fim do tempo.', rr2: 'Nos primeiros 8 minutos ninguém ataca ninguém. Uma vila atacada fica protegida 4 minutos.', rr3: 'Quem ganha um ataque leva parte do armazém. Se a muralha estiver fechada, só arromba a porta. Os troféus são de quem tiver mais, e perdem-se.', rr4: 'Podem fazer trocas e tréguas entre vocês. Castela ataca toda a gente.',
    roomLead: 'Faltam {m} minutos. Aqui não há pausa: o tempo corre para todos.', roomPlay: 'Junta pontos', roomExit: 'Sair da sala', roomAgain: 'Nova partida', look: 'Ver o mapa', youWon: 'Ganhaste!', theyWon: '{p} ganhou', wonPoints: 'Vitória com {n} pontos, em {m} minutos.', wonTime: 'Acabou o tempo. A melhor vila tem {n} pontos.',
    tab_rivais: 'Rivais', rankMe: '{n}.º · {p}', points: '{n} pontos', pointsHow: 'Ganha quem chegar aos {n} e os aguentar {m} minutos. Cada maneira tem um máximo, por isso é preciso juntar pelo menos três.',
    sk_vila: 'Vila', sh_vila: 'Gente, edifícios, castelo, igreja e muralha fechada', sk_comercio: 'Comércio', sh_comercio: 'Récuas de volta e trocas, 2 cada; moeda guardada', sk_palavra: 'Palavra', sh_palavra: 'Amizade com Castelo de Vide, pedidos atendidos, tréguas com rivais', sk_armas: 'Armas', sh_armas: 'Soldados; ataques ganhos, 6; aguentados, 4; incursões repelidas, 3',
    accept: 'Aceitar', refuse: 'Recusar', asksPeace: 'Propõe {m} min de tréguas', noRivals: 'Ainda não há rivais', noRivalsHow: 'Quem entrar na sala aparece aqui e no mapa.', attack: 'Atacar', swap: 'Propor uma troca', truceAsk: 'Propor tréguas', see: 'Ver a vila', pts: 'Pontos', tipPeople2: 'Gente', tipDefence2: 'Defesa contra um ataque',
    rsComes: 'Vêm aí {n} homens: {t}', rsGoes: 'Vão a caminho {n} homens: {t}', rsFight: 'A luta está a decorrer', rsBack: 'Voltam {n} homens: {t}', rsAway: 'Saiu. Não se pode atacar', rsPeace: 'Em tréguas mais {t}', rsShield: 'Protegida mais {t}', rsAsked: 'Tréguas propostas', rsSwap: 'Troca proposta', rsOpen: 'Sem proteção',
    attackWho: 'Atacar {p}', attackForce: 'Força {n} contra uma defesa de {d}. Chegam em {t}.', attackLeft: 'Ficam {n} soldados a guardar a tua vila.', attackHow: 'Se ganharem, trazem parte do armazém. Os que sobrarem voltam sempre para casa.', attackShield: 'Atenção: ao atacar, a tua vila deixa de estar protegida.',
    odds0: 'Assim perdem de certeza', odds1: 'Poucas hipóteses', odds2: 'Tanto pode dar como não', odds3: 'Boas hipóteses', odds4: 'Ganham de certeza',
    swapWho: 'Troca com {p}', youGive: 'Dás', youWant: 'Queres', propose: 'Propor', less: 'Menos', more: 'Mais', swapHow: 'O que dás fica de parte e volta se a resposta for não.', swapLack: 'Só tens {n} de {r}.', nothing: 'nada',
    re_men: 'Não tens soldados.', re_shield: 'Essa vila está protegida.', re_peace: 'Estão em tréguas.', re_gone: 'Esse jogador saiu da sala.', re_party: 'A tua tropa já está fora.', re_cost: 'Não tens que chegue.', re_wait: 'Já fizeste uma proposta. Espera pela resposta.', re_line: 'A sala não respondeu. Tenta outra vez.',
    ev_sent: 'Partiram {n} homens contra {p}.', ev_asked: 'Proposta enviada a {p}.', ev_peaceYes: 'Tréguas aceites com {p}.', ev_march: '{p} mandou {n} homens contra ti! Chegam em {t}.', ev_held: 'O ataque de {p} falhou! Soldados perdidos: {n}.', ev_sacked: '{p} saqueou o teu armazém e levou {x}.', ev_sackGate: '{p} arrombou uma porta, mas a muralha salvou o armazém.',
    ev_won: 'Ganhámos a {p}! Voltam {n} homens com {x}.', ev_beaten: '{p} aguentou o ataque. Perdemos {l} homens e voltam {n}.', ev_noFight: 'Não houve luta com {p}. A tropa volta para casa.', ev_back: 'A tropa voltou a casa: {n} homens.', ev_peaceAsk: '{p} propõe tréguas.', ev_peaceOn: 'Tréguas com {p} durante {m} minutos.', ev_swapAsk: '{p} propõe uma troca.', ev_swapOn: 'Troca feita com {p}.', ev_swapOff: '{p} não aceitou a troca. O que davas voltou ao armazém.', ev_shieldOver: 'A proteção acabou: os rivais já te podem atacar.',
    a_rival: '{p} vem atacar com força {n}. A tua defesa é {d}.', a_swap: '{p} propõe uma troca.', a_peace: '{p} propõe tréguas.', w_swap: 'Vê se te interessa antes que a proposta acabe.', w_peace: 'São {n} minutos sem ataques entre os dois.', fix_rivals: 'Ver a proposta', e_foreign: 'Esta terra é de outra vila', wallTrace2: 'Traçado sugerido',
    tab_raia: 'Raia', castile: 'Castela', posts: 'Atalaias tomadas', occupy: 'Ocupar', manage: 'Guarnição', reinforce: 'Reforçar', recall: 'Chamar a casa',
    p_sever: 'Atalaia do Sever', p_pitaranha: 'Atalaia da Pitaranha', p_portagem: 'Atalaia da Portagem', p_galegos: 'Atalaia dos Galegos', p_beira: 'Atalaia da Beirã', p_areias: 'Atalaia das Areias',
    lane_0: 'pelo Sever', lane_1: 'pela Portagem', lane_2: 'pela Beirã', nextRaid: 'Próxima incursão {o}, força {n}', nextSiege: 'Vem aí um cerco {o}, força {n}', nextPost: 'Próximo alvo: {o}, força {n}',
    villageSize: 'tamanho {n}', villageGrows: 'Está a crescer, e as incursões com ela', villageWatched: 'Vigiada pela tua atalaia: não cresce',
    postFree: 'Livre', postOurs: '{n} homens, defesa {d}', postHit: 'Vêm aí {n} castelhanos!', postGoing: 'Vão a caminho {n} homens',
    postWhat: 'Ninguém a guarda. Se não a ocupares, Castela ocupa-a mais cedo ou mais tarde.', postMine: 'Tens lá {n} homens de {of}. Defesa: {d}.', postFoe: 'Castela tem lá {n} homens, com uma defesa de {d}. Cada atalaia deles dá mais 1 de força às incursões.',
    postGives: 'Alarga o território até {m} m à volta, cobra 1 moeda a cada {s} s e trava as incursões que vêm por este caminho.', postFar: 'Enquanto for tua, {v} não cresce.', postTime: 'Chegam em {t}.', postTower: 'Para levantar a torre:', postTruce: 'Atenção: atacar acaba com as tréguas.',
    pe_men: 'Não tens soldados em casa.', pe_out: 'Já tens homens a caminho de uma atalaia. Espera que cheguem.', pe_siege: 'A vila está cercada: ninguém sai.', pe_cost: 'Faltam materiais para levantar a torre.', pe_full: 'Já não cabe lá mais ninguém.',
    siegeNow: 'Cerco', st_siege: 'Parado: a vila está cercada', a_siege: 'Estamos cercados! Eles são {n}, e uma surtida leva força {d}.', w_siegeHold: 'Há pão que chegue até eles desistirem. As bestas vão-lhes tirando homens, e as obras de fora param.', w_siegeBread: 'O pão não chega: fazem falta {n}. Quando acabar, assaltam a porta. Mais vale sair a tempo.', w_sortie: 'A tropa chega para os correr daqui. Se ganhar, traz os mantimentos deles.', w_sortieNow: 'A tropa saiu a lutar.', w_siege: '{b}: fora das muralhas, parado até o cerco acabar.',
    a_postRaid: '{o}: vêm aí {n} homens, a defesa é {d}.', w_postOk: 'A guarnição chega.', w_postWeak: 'É pouca gente para os aguentar. Se se perder, dá para a retomar.', a_weakPost: '{o}: o próximo ataque traz força {n} e a defesa é {d}.', w_reinforce: 'Manda mais homens antes que eles cheguem.', w_noReinforce: 'Agora não dá para mandar mais ninguém. Treina soldados para a retomar depois.', fix_raia: 'Abrir a raia', fix_sortie: 'Fazer uma surtida',
    ev_siegeComes: 'Vem aí um exército para nos cercar! Força: {n}', ev_siege: 'Estamos cercados! Ninguém entra nem sai.', ev_storm: 'Assalto à porta! São {n}', ev_siegeOver: 'Levantaram o cerco e foram-se embora!', ev_sortie: 'Abriram-se as portas: a tropa vai ao acampamento!', ev_sortieWon: 'Acampamento tomado! Trouxemos {x}. Soldados perdidos: {n}.', ev_sortieLost: 'A surtida falhou. Soldados perdidos: {n}. Eles ainda são {m}.',
    ev_postSent: 'Partiram {n} homens: {o}. Chegam em {t}.', ev_recall: '{o}: voltam {n} homens. A torre fica de pé.', ev_postOurs: '{o} é nossa! O território cresce {m} m à volta.', ev_postJoin: '{o} reforçada: {n} homens.', ev_postTheirs: 'Castela ocupou a {o}. As incursões vêm mais fortes.', ev_postAttack: 'Castela ataca a {o}! Força: {n}', ev_postHeld: '{o} aguentou! Homens perdidos: {n}.', ev_postLost: 'Perdemos a {o}.', ev_postWon: '{o} tomada a Castela! Homens perdidos: {n}.', ev_postFail: 'O ataque à {o} falhou. Perdemos {n} homens e voltam {m}.',
    ev_grew: '{v} está a crescer do outro lado da raia. Uma atalaia que a vigie trava-a.', ev_walls: '{v} já tem muralhas. As incursões vêm de lá mais fortes.', g_atalaia: 'Vigiar a raia', gh_atalaia: 'Três caminhos vêm de Castela, cada um com duas atalaias. No separador Raia, manda 2 homens ocupar uma.',
    win_guerra: 'Marvão está de pé!', win_comercio: 'Marvão, terra de mercadores!', win_diplomacia: 'Marvão, terra de amigos!', winText: 'Em {m} minutos ergueste o castelo e as muralhas, juntaste {c} colonos e repeliste {r} incursões.', keepPlaying: 'Continuar a jogar'
  },
  en: {
    ...epocas.en, ...campanha.en, ...luta.en, ...ordens.en, ...guia.en, ...acontecimentos.en, ...privilegios.en, ...ataque.en, ...vila.en, ...rivais.en,
    loading: 'Loading terrain…',
    quality: 'Quality', volFx: 'Sounds', volMusic: 'Music', auto: 'Automatic', slowGame: 'This device is struggling with the game. Light quality runs faster, without shadows. Your match carries on where it is.', slowGo: 'Switch to light', slowStay: 'Stay like this', high: 'High', low: 'Low',
    trees: 'trees', offlineReady: 'Ready to play offline',
    rotL: 'Rotate left', rotR: 'Rotate right',
    credits: 'Terrain: Copernicus DEM GLO-30 (EU/ESA)',
    build: 'Build', cancel: 'Cancel', demolish: 'Demolish', close: 'Close',
    newGame: 'New game', soldiers: 'Soldiers', settlers: 'Settlers', pause: 'Pause', speed: 'Speed',
    b_camara: 'Town hall', b_castelo: 'Marvão Castle', bs_castelo: 'Castle', b_muralha: 'Town walls', b_igreja: 'Church', b_casa: 'House', b_lenhador: 'Woodcutter', b_pedreira: 'Quarry', b_quinta: 'Farmstead',
    b_moinho: 'Windmill', b_padaria: 'Bakery', b_corticeiro: 'Cork harvester', b_mercado: 'Market', b_armeiro: 'Armourer',
    b_quartel: 'Barracks', b_torre: 'Watchtower',
    d_casa: 'Houses 4 settlers, more once improved.', d_lenhador: 'Cuts wood in the montado.', d_pedreira: 'Quarries granite from the hills.',
    d_quinta: 'Grows wheat. Needs a gentle slope.', d_moinho: 'Grinds wheat into flour.', d_padaria: 'Bakes bread for people and troops.',
    d_corticeiro: 'Strips cork from cork oaks.', d_mercado: 'Sells cork to merchants for coin.', d_armeiro: 'Makes spears and crossbows from wood.',
    d_quartel: 'Turns settlers into soldiers: up to 8, more once improved.', d_torre: 'Extends territory and helps defend.', d_camara: 'Storehouse and seat of the town. Every street starts here.',
    d_castelo: 'On the summit, in 3 stages. Each one gives 4 defence, as much as 4 soldiers, and a benefit of its own.',
    cs_1: 'Keep', cs_2: 'Curtain wall', cs_3: 'Towers and cistern', cp_1: 'You see far: territory grows to 850 m around it', cp_2: 'Shelters 6 more soldiers', cp_3: 'Water for 10 more people',
    d_muralha: 'Drawn like roads. Closed around the town, it gives 8 defence to whoever is inside, and the Castilians attack what was left outside first.', d_igreja: 'Draws people in: settlers arrive faster.',
    r_madeira: 'Wood', r_pedra: 'Stone', r_cereal: 'Wheat', r_farinha: 'Flour', r_pao: 'Bread', r_cortica: 'Cork', r_moeda: 'Coin', r_armas: 'Arms',
    e_territory: 'Outside your territory. A watchtower or the castle keep extends it', e_slope: 'Too steep. Look for the white squares', e_overlap: 'On top of another building. Move away a little', e_reserved: 'Kept free for the castle. Build further down', e_wall: 'On top of the wall. Streets only cross it straight', e_complete: 'Already finished', e_busy: 'Wait for the current stage to finish', e_cost: 'Not enough materials', e_bounds: 'Off the map', e_blocked: 'On the royal road or the river. Move to the side', e_road: 'On a street. Build next to it', e_noway: 'No way from here to the town hall. Open a road or pick another spot', e_inUse: 'Not possible: a building would lose its way to the town hall', e_fixed: 'This street was always here and stays',
    road: 'Road', roadMake: 'Build', roadErase: 'Remove', done: 'Done', free: 'Free', turn: 'Rotate', noRoad: 'There is no way through here',
    roadHint: 'Drag to draw. The right button moves the map', roadHintTouch: 'Drag with one finger; two move the map', eraseHint: 'Click or drag over a road',
    wall: 'Wall', wallPrice: '1 per {n} m', wallHint: 'Drag around the town. The right button moves the map', wallHintTouch: 'Drag with one finger; two move the map', wallErase: 'Click or drag over the wall', e_wallRoad: 'The wall only crosses a street straight, away from corners',
    wallCost: '{m} m of wall, {n} stone. Work goes on as stone comes in', wallShut: 'Closed: {n} buildings protected', wallTrace: 'Old line', wallTraced: 'Marvão line marked: {m} m, {n} stone', wallDone: 'The old line is already complete', ev_walled: 'The wall is closed! Buildings inside: {n}', walled: 'Buildings inside the walls',
    st_building: 'Under construction', st_working: 'Working', st_waiting: 'Waiting for materials', st_noWorker: 'No free settler', st_idle: 'Ready', st_paused: 'Work stopped', st_full: 'Barracks full',
    ev_raid: 'Castilian raid incoming! Strength: {n}', ev_repelled: 'Raid repelled! Soldiers lost: {n}.',
    ev_lost: 'The Castilians broke in and set fire to: {b}. They were {n}, your defence was {d}', ev_lostHall: 'The Castilians plundered the town hall! They were {n}, your defence was {d}', ev_breach: 'They broke through a gate! They were {n}, your defence was {d}. The repair is already planned', ev_fight: 'The fight has begun!', ev_moved: 'A settler moved: {a} → {b}', ev_goal: 'Goal reached: {g}', ev_built: 'Completed: {b}',
    ev_hunger: 'The people are hungry: no bread!', ev_recruit: 'New soldier ({n} in total)',
    tapToPlace: 'Tap the map to choose a spot', clickToPlace: 'Click to build, drag to move the map. R rotates', clickToPlaceFixed: 'Click to build, drag to move the map', noSpot: 'No free space around here', tapAgain: 'Tap again, or press Build', missing: 'Missing', newGameConfirm: 'The current game will be lost. Are you sure?', sure: 'Are you sure?',
    
    stop: 'Stop', resume: 'Resume', every: 'every {n} s', settings: 'Settings', menu: 'Menu', titleBack: 'Main menu', titleNote: 'Play alone, campaign or rivals room. Your game is saved.', roomExitNote: 'Goes to the main menu. You can come back while the match lasts.', language: 'Language', controls: 'Controls',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', home: 'Go to the town hall', showMe: 'Show in the menu', seeMap: 'See on the map',
    tab_vila: 'Town', tab_comida: 'Food', tab_comercio: 'Trade', tab_defesa: 'Defence', tab_vizinhos: 'Neighbours',
    caravans: 'Mule trains', send: 'Send', tripCancel: 'Cancel', repeat: 'Keep repeating', going: 'On the way', coming: 'Coming back', tripLoad: 'Loading {n} of {of}', tripTime: 'Round trip: {m} min', needMarket: 'Needs a market', mulesAway: 'The mules are away',
    deal_cortica: 'Sell cork', deal_pao: 'Sell bread', deal_pedra: 'Buy stone', deal_madeira: 'Buy wood', deal_fornada: 'Buy bread', deal_armas: 'Buy weapons',
    friendship: 'Friendship', gift: 'Gift', asks: 'Castelo de Vide asks for', help: 'Help', helped: 'Requests answered', trips: 'Mule trains back',
    lv_0: 'Acquaintances', lv_1: 'Good neighbours', lv_2: 'Allies', lv_3: 'Brothers', perk_1: 'mule trains bring a quarter more', perk_2: 'they send 6 men in every raid', perk_3: 'settlers arrive faster',
    truce: 'Truce with Castile', negotiate: 'Negotiate', truceWhat: '{m} min without new raids', truceLeft: 'At peace for {t}', truceRaid: 'Too late: they are coming', truceNow: 'Truce',
    anyPath: 'And one of these paths, your choice:', path_guerra: 'By arms', path_comercio: 'By coin', path_diplomacia: 'By word',
    ev_trip: 'The mule train is back from Castelo de Vide with {x}.', ev_friend_1: 'Castelo de Vide and Marvão are good neighbours:', ev_friend_2: 'Castelo de Vide is our ally:', ev_friend_3: 'Castelo de Vide and Marvão are like brothers:', ev_ask: 'Castelo de Vide asks for help: {n} {r}.', ev_askGone: 'Castelo de Vide got no answer.', ev_gift: 'Gift delivered: +{n} friendship', ev_help: 'Castelo de Vide is grateful: +{n} friendship', ev_truce: 'Truce signed: {m} minutes of peace', ev_truceOver: 'The truce with Castile is over.',
    tipPeople: 'People / places in houses', tipDefence: 'Defence: soldiers, towers and castle, plus the wall if the next target is inside it', tipRaid: 'Time until the next Castilian raid', raidNow: 'Attack!', fightNow: 'Fight! {a} against {b}',
    goalN: 'Goal {n} of {of}', goalsDone: 'All goals reached', freePlay: 'Free play', reward: 'Reward', raidsRepelled: 'Raids repelled',
    g_materiais: 'Wood and stone', gh_materiais: 'Everything is built with wood and stone. Set up a woodcutter and a quarry.',
    g_casas: 'Homes for the people', gh_casas: 'Settlers only come if there is a home and bread. Each house holds 4.',
    g_pao: 'Bread on the table', gh_pao: 'Wheat goes from field to mill, and from mill to bakery. Without bread, people leave.',
    g_comercio: 'Market and coin', gh_comercio: 'The cork harvester strips cork and the market sells it. Coin pays for soldiers.',
    g_defesa: 'Defend the border', gh_defesa: 'Castile will attack. The armourer makes weapons and the barracks turns settlers into soldiers.',
    g_castelo: 'Marvão Castle', gh_castelo: 'Raise the castle on the summit, in 3 stages. It gives 12 defence, more territory, room for more soldiers and water for more people.',
    g_muralhas: 'Walled town', gh_muralhas: 'Draw a wall all the way around the town, or use the old line. It only protects once it is closed.',
    g_vizinhos: 'The road to Castelo de Vide', gh_vizinhos: 'In the Neighbours tab, send a mule train to sell cork. Every trip makes friends too.',
    g_vila: 'Marvão stands firm', gh_vila: 'Build the church and gather 24 settlers.',
    a_ask: 'Castelo de Vide asks for {n} {r}.', w_askHave: 'Helping gives 12 friendship, and allies send men when Castile attacks.', w_askLack: 'You do not have enough yet. Gather it in time and you gain 12 friendship.', w_truce: 'There is no time left to build. You have {n} coins to buy a truce.', a_raid: 'A raid of strength {n} is coming. Your defence is {d}.', a_weak: 'The next raid brings strength {n} and your defence is {d}.', a_hunger: 'No bread: people are leaving.', a_bread: 'Bread is running out.',
    a_houses: 'The houses are full.', a_none: 'Almost no {r} left.', a_worker: '{b}: no one to work there.', a_starved: '{b}: stopped for lack of {r}.', a_wallStone: 'The wall is waiting for stone.', a_wallOpen: 'The wall does not protect anyone yet.',
    w_none: 'Build: {b}.', w_lack: '{b} needs {n} more {r}, already on the way.', w_twigs: 'The town hall is gathering firewood. In a few seconds you can afford a woodcutter.', w_lackMaker: '{b} needs {n} more {r}. First build: {c}.',
    w_building: '{b}: still under construction. Just wait a little.', w_paused: '{b}: you stopped the work.', w_move: '{b}: nobody works there. Move a settler from another workshop.', w_coming: '{b}: a settler is on the way.',
    w_housesFull: 'With no free home, no one new arrives. Build another house.', w_noBread: 'Without bread, no one new arrives. See to the bread first, or move a settler from another workshop.', w_garrison: 'The barracks is full. Build another.', w_noRecruit: 'There are no free settlers to become soldiers. Build another house.',
    w_onWay: '{b}: {r} is on the way.', w_chain: 'Bread needs a farm, a mill and a bakery, and you are missing {n}. Start with: {b}.', w_breadWay: 'Farm, mill and bakery are working. Bread is on its way; if it keeps running out, build another bakery and farm.', w_soldiersEat: 'The bread chain is running, but the barracks uses one loaf per soldier. Stop the barracks for a while.',
    w_house: 'With no free home, no one new arrives. Each house holds 4.', w_castle: 'You have the materials for another castle stage, worth 4 defence.', w_barracks: 'You need soldiers. Build a barracks and an armourer.', w_training: 'The barracks is training soldiers. Each one is worth 1 defence.', w_tower: 'A watchtower gives 2 defence and extends the territory.',
    w_raidOk: 'More than enough. The troops are on their way.', w_stoneWay: 'The quarry is working. 6 stones are always kept for other works.', w_wallOpen: 'It only counts once it goes all the way around the town, with no gaps.',
    fix_build: 'Build: {b}', fix_look: 'Show on the map', fix_resume: 'Resume work', fix_move: 'Move a settler', fix_wall: 'Continue the wall', fix_raid: 'Show the raid', fix_trade: 'Open neighbours', fix_truce: 'Buy a truce', moreAdvice: 'More warnings: {n}', from: 'Comes from: {b}.',
    introLead: 'Marvão, 1226. King Sancho II granted a charter to this hill on the border. You have a town hall, eight settlers, two soldiers and an empty summit.',
    intro1: 'Follow the goals in the corner of the screen: they always tell you the next step.', intro2: 'Pick a building below and click the map. Everything snaps to the grid and the street lays itself; you can also draw roads.',
    intro3: 'Raise the castle, draw the walls, and stand up to the raids from Castile. When something goes wrong, the warning says how to fix it.', start: 'Start',
    cPan: 'Drag|move the map', cZoom: 'Wheel|zoom in and out', cRot: 'Right button|rotate and tilt', cKeys: 'WASD, Q and E|move and rotate', cTurn: 'R|rotate the building', cEdge: 'Screen edge|move the map while building', cFight: 'F|see the fight', cRoad: 'Road|drag on the ground',
    tPan: 'One finger|move the map', tZoom: 'Two fingers|zoom and rotate', tTap: 'Tap|select', tRoad: 'Road|drag on the ground',
    level: 'Difficulty', lv_facil: 'Easy', lv_normal: 'Normal', lv_dificil: 'Hard',
    lh_facil: 'Castile brings a third fewer men and takes longer to attack. No settler dies and no building collapses. You start with more goods.', lh_normal: 'Castile presses hard, but leaves you time to prepare.', lh_dificil: 'Castile brings a third more men and attacks more often. You start with fewer goods.',
    tagline: 'Raise a town on the Alentejo border, among castles, cork oaks and Castile.', solo: 'Play alone', soloGo: 'Continue alone', soloNote: 'Marvão. Works offline', room: 'Rivals room', roomNote: 'Up to 8 players. Needs internet', roomBack: 'Back to the match', roomLeft: '{t} left',
    roomWait: 'Entering the room…', roomNone: 'I could not open the room. It only exists in the game link on Claude, when you are signed in and online.', roomServer: 'I could not reach the room. Check that you are online and that the game server is running, then try again.', roomCode: 'The room code is missing or wrong. Open the game with the link you were sent.', roomFull: 'The room is full. Try again in a moment.', back: 'Back', yourName: 'Your name', yourLand: 'Town name', landNone: 'Town {l}', someone: 'Mayor', you: 'You', duration: 'Length',
    roomHere: 'In the room: {n}', roomAlone: 'Only you for now', seatFree: 'Free', seatKept: 'Kept', roomStart: 'Start the match', roomEnter: 'Join the match', roomDrop: 'Connection lost. Trying again…', roomRejoin: 'Back online.', seatLost: 'Someone got to that place first. Pick another.', roomRunning: 'The match started {t} ago and lasts {m} minutes. Late players get materials and protection.',
    seatPick: 'Pick the place for your town.', roomReady: 'Ready: {n}. Anyone can start, and it starts for everyone.', roomFirst: 'You can wait for the others or start now: people can also join later.', roomTwice: 'You opened the room in another window. This one has stopped.',
    rr1: 'Everyone has their own town. Reach 120 points and hold them for 2 minutes to win, or have the most when time runs out.', rr2: 'For the first 8 minutes nobody can attack. A town that was attacked is protected for 4 minutes.', rr3: 'Winning an attack takes part of the storehouse. If the wall is closed, it only breaks the gate. Trophies go to whoever has the most, and can be lost.', rr4: 'You can make swaps and truces with each other. Castile attacks everyone.',
    roomLead: '{m} minutes left. There is no pause here: time runs for everyone.', roomPlay: 'Gather points', roomExit: 'Leave the room', roomAgain: 'New match', look: 'Look at the map', youWon: 'You won!', theyWon: '{p} won', wonPoints: 'Won with {n} points in {m} minutes.', wonTime: 'Time is up. The best town has {n} points.',
    tab_rivais: 'Rivals', rankMe: '#{n} · {p}', points: '{n} points', pointsHow: 'Reach {n} and hold them for {m} minutes to win. Each way has a maximum, so you need to combine at least three.',
    sk_vila: 'Town', sh_vila: 'People, buildings, castle, church and a closed wall', sk_comercio: 'Trade', sh_comercio: 'Mule trains back and swaps, 2 each; coin in store', sk_palavra: 'Word', sh_palavra: 'Friendship with Castelo de Vide, requests answered, truces with rivals', sk_armas: 'Arms', sh_armas: 'Soldiers; attacks won, 6; held off, 4; raids repelled, 3',
    accept: 'Accept', refuse: 'Refuse', asksPeace: 'Offers a {m} min truce', noRivals: 'No rivals yet', noRivalsHow: 'Whoever joins the room shows up here and on the map.', attack: 'Attack', swap: 'Offer a swap', truceAsk: 'Offer a truce', see: 'See the town', pts: 'Points', tipPeople2: 'People', tipDefence2: 'Defence against an attack',
    rsComes: '{n} men are coming: {t}', rsGoes: '{n} men on their way: {t}', rsFight: 'The fight is on', rsBack: '{n} men coming back: {t}', rsAway: 'Left. Cannot be attacked', rsPeace: 'Truce for {t}', rsShield: 'Protected for {t}', rsAsked: 'Truce offered', rsSwap: 'Swap offered', rsOpen: 'Unprotected',
    attackWho: 'Attack {p}', attackForce: 'Strength {n} against a defence of {d}. They arrive in {t}.', attackLeft: '{n} soldiers stay to guard your town.', attackHow: 'If they win, they bring back part of the storehouse. Whoever is left always comes home.', attackShield: 'Careful: once you attack, your town is no longer protected.',
    odds0: 'They are sure to lose', odds1: 'Poor chances', odds2: 'It could go either way', odds3: 'Good chances', odds4: 'They are sure to win',
    swapWho: 'Swap with {p}', youGive: 'You give', youWant: 'You want', propose: 'Offer', less: 'Less', more: 'More', swapHow: 'What you give is set aside and comes back if the answer is no.', swapLack: 'You only have {n} {r}.', nothing: 'nothing',
    re_men: 'You have no soldiers.', re_shield: 'That town is protected.', re_peace: 'You are at truce.', re_gone: 'That player left the room.', re_party: 'Your troops are already out.', re_cost: 'You do not have enough.', re_wait: 'You already made an offer. Wait for the answer.', re_line: 'The room did not answer. Try again.',
    ev_sent: '{n} men set off against {p}.', ev_asked: 'Offer sent to {p}.', ev_peaceYes: 'Truce agreed with {p}.', ev_march: '{p} sent {n} men against you! They arrive in {t}.', ev_held: 'The attack by {p} failed! Soldiers lost: {n}.', ev_sacked: '{p} plundered your storehouse and took {x}.', ev_sackGate: '{p} broke a gate, but the wall saved the storehouse.',
    ev_won: 'We beat {p}! {n} men return with {x}.', ev_beaten: '{p} held off the attack. We lost {l} men and {n} return.', ev_noFight: 'There was no fight with {p}. The troops are coming home.', ev_back: 'The troops are home: {n} men.', ev_peaceAsk: '{p} offers a truce.', ev_peaceOn: 'Truce with {p} for {m} minutes.', ev_swapAsk: '{p} offers a swap.', ev_swapOn: 'Swap done with {p}.', ev_swapOff: '{p} did not accept the swap. Your goods are back in the storehouse.', ev_shieldOver: 'Your protection is over: rivals can attack you now.',
    a_rival: '{p} is coming to attack with strength {n}. Your defence is {d}.', a_swap: '{p} offers a swap.', a_peace: '{p} offers a truce.', w_swap: 'Have a look before the offer runs out.', w_peace: '{n} minutes with no attacks between you two.', fix_rivals: 'See the offer', e_foreign: 'This land belongs to another town', wallTrace2: 'Suggested line',
    tab_raia: 'Border', castile: 'Castile', posts: 'Watchtowers held', occupy: 'Occupy', manage: 'Garrison', reinforce: 'Reinforce', recall: 'Call home',
    p_sever: 'Sever watch', p_pitaranha: 'Pitaranha watch', p_portagem: 'Portagem watch', p_galegos: 'Galegos watch', p_beira: 'Beirã watch', p_areias: 'Areias watch',
    lane_0: 'by the Sever', lane_1: 'by Portagem', lane_2: 'by Beirã', nextRaid: 'Next raid {o}, strength {n}', nextSiege: 'A siege comes next {o}, strength {n}', nextPost: 'Next target: {o}, strength {n}',
    villageSize: 'size {n}', villageGrows: 'Growing, and its raids with it', villageWatched: 'Watched by your tower: it does not grow',
    postFree: 'Free', postOurs: '{n} men, defence {d}', postHit: '{n} Castilians are coming!', postGoing: '{n} men on their way',
    postWhat: 'Nobody guards it. If you do not take it, Castile will sooner or later.', postMine: 'You have {n} of {of} men there. Defence: {d}.', postFoe: 'Castile has {n} men there, with a defence of {d}. Each of their watchtowers adds 1 strength to raids.',
    postGives: 'Extends your territory {m} m around it, collects 1 coin every {s} s and blocks the raids that come this way.', postFar: 'While it is yours, {v} does not grow.', postTime: 'They arrive in {t}.', postTower: 'To raise the tower:', postTruce: 'Careful: attacking ends the truce.',
    pe_men: 'You have no soldiers at home.', pe_out: 'You already have men on the way to a watchtower. Wait until they arrive.', pe_siege: 'The town is under siege: nobody leaves.', pe_cost: 'Not enough materials to raise the tower.', pe_full: 'There is no room for more men there.',
    siegeNow: 'Siege', st_siege: 'Stopped: the town is under siege', a_siege: 'We are under siege! They are {n}, and a sortie has strength {d}.', w_siegeHold: 'There is enough bread until they give up. The crossbows wear them down, and work outside the walls stops.', w_siegeBread: 'There is not enough bread: you need {n}. When it runs out they storm the gate. Better to strike first.', w_sortie: 'Your troops are strong enough to drive them off. If they win, they bring back their supplies.', w_sortieNow: 'The troops have gone out to fight.', w_siege: '{b}: outside the walls, stopped until the siege ends.',
    a_postRaid: '{o}: {n} men are coming, defence is {d}.', w_postOk: 'The garrison is strong enough.', w_postWeak: 'Too few men to hold them. If it falls, you can take it back.', a_weakPost: '{o}: the next attack brings strength {n} and its defence is {d}.', w_reinforce: 'Send more men before they arrive.', w_noReinforce: 'You cannot send anyone right now. Train soldiers to take it back later.', fix_raia: 'Open the border', fix_sortie: 'Make a sortie',
    ev_siegeComes: 'An army is coming to besiege us! Strength: {n}', ev_siege: 'We are under siege! Nobody gets in or out.', ev_storm: 'They are storming the gate! They are {n}', ev_siegeOver: 'They lifted the siege and went home!', ev_sortie: 'The gates are open: the troops head for the camp!', ev_sortieWon: 'Camp taken! We brought back {x}. Soldiers lost: {n}.', ev_sortieLost: 'The sortie failed. Soldiers lost: {n}. They are still {m}.',
    ev_postSent: '{n} men set out: {o}. They arrive in {t}.', ev_recall: '{o}: {n} men are coming home. The tower stays up.', ev_postOurs: '{o} is ours! Territory grows {m} m around it.', ev_postJoin: '{o} reinforced: {n} men.', ev_postTheirs: 'Castile took the {o}. Raids will be stronger.', ev_postAttack: 'Castile attacks the {o}! Strength: {n}', ev_postHeld: '{o} held! Men lost: {n}.', ev_postLost: 'We lost the {o}.', ev_postWon: '{o} taken from Castile! Men lost: {n}.', ev_postFail: 'The attack on the {o} failed. We lost {n} men and {m} are coming back.',
    ev_grew: '{v} is growing across the border. A watchtower facing it stops that.', ev_walls: '{v} now has walls. Its raids will be stronger.', g_atalaia: 'Watch the border', gh_atalaia: 'Three roads come from Castile, each with two watchtowers. In the Border tab, send 2 men to occupy one.',
    win_guerra: 'Marvão stands!', win_comercio: 'Marvão, town of merchants!', win_diplomacia: 'Marvão, town of friends!', winText: 'In {m} minutes you raised the castle and the walls, gathered {c} settlers and repelled {r} raids.', keepPlaying: 'Keep playing'
  }
} as const;

/** Os textos todos, para os testes verem se falta algum. */
export const dictionary = dict;
export type Key = keyof typeof dict['pt'];

let lang: Lang = (store.get('raia.lang') as Lang) || (navigator.language.startsWith('pt') ? 'pt' : 'en');

let town = 'Marvão', neighbour = 'Castelo de Vide', chapter = '';
/** Na sala joga-se noutros sítios: os textos passam a falar da terra do jogador. */
export function setTown(name: string) { town = name; }
export const getTown = () => town;
/** O capítulo em que se está tem um texto só seu para esta chave? */
export const hasOwn = (k: string) => !!chapter && `${chapter}.${k}` in dict[lang];
/** Num capítulo da campanha: a terra, o vizinho e os textos próprios (chaves `<capítulo>.<chave>`). */
export function setChapter(id: string, home: string, near: string) { chapter = id; town = home; neighbour = near; }

export function t(k: Key, vars?: Record<string, string | number>): string {
  const all = dict[lang] as Record<string, string>, own = chapter && all[`${chapter}.${k}`];
  let s = own || all[k];
  // Os textos comuns falam de Marvão e de Castelo de Vide: noutra terra, trocam-se os dois nomes de uma vez.
  if (!own && !k.includes('.') && (town !== 'Marvão' || neighbour !== 'Castelo de Vide')) s = s.replace(/Marvão|Castelo de Vide/g, m => (m === 'Marvão' ? town : neighbour));
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, () => String(b));
  return s;
}
/** Nome da terra de um jogador da sala: o que ele escreveu ou, sem isso, a letra do sítio. */
export const landName = (seat: number, land: string) => land || t('landNone', { l: seatLetter(seat) });
/** Nomes próprios que não se traduzem: as vilas do outro lado da raia. As atalaias têm nome nos textos (p_<id>). */
const places = new Map<string, string>();
export function namePlaces(list: { id: string; name: string }[]) { places.clear(); for (const p of list) places.set(p.id, p.name); }
export const place = (id: string) => places.get(id) ?? tk('p_' + id);
export const isTown = (id: string) => places.has(id);
/** Para chaves construídas em tempo de execução (ex.: 'b_' + tipo). */
/** Há este texto? */
export const hasText = (k: string) => k in dict[lang];
export function tk(k: string, vars?: Record<string, string | number>): string { return t(k as Key, vars); }
export function getLang() { return lang; }
export function setLang(l: Lang) { lang = l; store.set('raia.lang', l); applyI18n(); }

/** Preenche todos os elementos com data-i18n. */
export function applyI18n() {
  document.documentElement.lang = lang === 'pt' ? 'pt-PT' : 'en';
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n as Key); });
  document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle as Key); el.setAttribute('aria-label', el.title); });
}

/** O nome de um século, à maneira de cada língua. */
export const centuryName = (n: number) => t('century', { n: lang === 'pt' ? ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map(q => 'X' + q)[n - 10] : `${n}th` });

/** Segundos escritos como 1:05. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

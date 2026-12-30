# Raia

Jogo de estratégia e construção de reino passado na Raia Alentejana. PWA para browser e telemóvel, totalmente offline.

Estado: **passo 3 — Marvão e a campanha pela raia** (em curso). Por cima do protótipo técnico (relevo real, vegetação, vilas amuralhadas, PWA offline) já há:

- 12 edifícios de base: casa, lenhador, pedreira, monte e seara, moinho de vento, padaria, corticeiro, mercado, quartel, campo de tiro, cavalariça e torre de vigia
- cadeias de produção (trigo → pão, e o moinho, que é opcional, põe as padarias a trabalhar mais depressa; cortiça → moeda); ao todo são sete recursos: madeira, pedra, trigo, pão, cortiça, moeda e, no século XVII, canhões, que os colonos levam pelas estradas
- população que cresce com casas e pão, e passa fome sem ele
- pressão de Castela: medidor de ameaça e incursões vindas de nascente; a tropa sai do quartel, forma à porta da muralha ou à frente do alvo e a luta vê-se homem a homem
- muralhas desenhadas antes de as fazer: a ferramenta abre com um retângulo à volta da vila, em transparente, e puxam-se os lados pelas setas, traça-se a direito ou usa-se o traçado antigo; diz se fecha, quem fica dentro, as portas e a pedra. Durante a obra pode-se cancelar o resto ou apagar com a pedra toda de volta. As torres ficam nos cantos e longe umas das outras
- avisos com a causa e um botão que resolve; clicar num recurso mostra a cadeia que o faz, quanto se faz e gasta por minuto e o que falta para haver mais
- três botões em baixo, que aparecem quando fazem falta: Construir, Trocas e Defesa (quem aí vem, os teus soldados e as torres da fronteira); cada painel diz na primeira linha para que serve
- a ajuda está toda no botão `?`: a missão, como se ganha e como se perde, uma etiqueta em cada coisa do ecrã, o guia outra vez e os comandos
- uma missão clara: a janela «A tua missão» diz o que fazer agora, o que vale o próximo ataque contra a nossa defesa, como se ganha e como se perde
- perde-se a sós: a vila tem 100 de Resistência, que desce em cada assalto perdido e com a fome, e sobe em paz; a zero, a vila cai. Os ataques crescem com o tempo e, de quatro em quatro, vem a hoste. Quem cai pode voltar uns minutos atrás
- vizinhos: récuas de mulas pela estrada de Castelo de Vide, que trocam qualquer recurso por qualquer outro, amizade, pedidos de ajuda, aliados na luta e tréguas compradas a Castela
- três maneiras de ganhar, à escolha: pelas armas, pela moeda ou pela palavra
- Castela com vida própria: três vilas que crescem, três torres da fronteira para ocupar, guarnecer e tomar, uma em cada caminho por onde Castela vem, um exército de cada vez, e cercos à vila com acampamento, surtida e fome, que acabam num assalto à porta se eles ainda tiverem gente para isso
- um só aviso por ataque, ao cimo: uma linha enquanto vêm longe, com quanto falta, a força de cada um e o botão do que se pode fazer, e o painel inteiro quando estão perto e durante a luta
- em cima veem-se só os cinco recursos que fazem falta agora (os outros a um toque) e a Resistência só aparece quando já se perdeu alguma; em ecrãs pequenos, o objetivo fica numa linha que se abre
- três épocas a sós: Idade Média, século XVI (lagar, que dá moeda, misericórdia, casa da pólvora, arcabuzes) e século XVII (fundição, baluartes em estrela, canhões, mosquetes e piques); os cercos passam a trazer canhões que abrem brecha na muralha, e as vilas de Castela podem ser tomadas
- uma campanha de quatro capítulos, cada um no relevo verdadeiro da sua terra: Marvão (1226), Castelo de Vide (1492), Campo Maior (1640) e Elvas (1658), com objetivos, vizinhos e vilas de Castela próprios; Elvas tem o aqueduto da Amoreira e o forte de Santa Luzia, e acaba nas Linhas de Elvas. Podem jogar-se por qualquer ordem, e cada um ganho deixa materiais aos outros
- castelo e casario próprios em cada terra: a planta, a torre de menagem, os cubelos, o tom da pedra e as casas de Castelo de Vide, Campo Maior e Elvas são diferentes dos de Marvão
- cercos à vista: quartéis com tendas e fogueiras, trincheiras, peças a bater a muralha, panos que se gastam e caem com pó e escombros; em Elvas o exército de Estremoz chega de poente e rompe as linhas
- três níveis de dificuldade (fácil, normal e difícil) no jogo livre e na campanha, que se podem mudar a meio
- mapa pequeno ao canto, com o relevo, a vila, as atalaias, as vilas de Castela e quem vem a caminho; carregar leva a câmara para lá, e um botão troca entre a vila e a raia toda; o traço minimiza-o e fica uma etiqueta «Mapa» para o voltar a abrir (a escolha fica guardada)
- a época, o século e o ano sempre à vista, ao cimo à esquerda; carregar mostra as épocas da partida e o que falta para a seguinte
- ataques com consequências: uma luta perdida deixa o edifício a arder e em três fases de estragos (chamuscado, muito estragado, em ruínas), cada uma a render menos, até ser reparado por uma parte do que custou; os castelhanos carregam o saque numa carroça e, apanhados antes da fronteira, devolve-se tudo; quando os inimigos se aproximam o povo larga o trabalho e foge para dentro sozinho, e quem não chega a tempo pode morrer. No fácil não morre ninguém nem cai nenhum edifício
- portões de madeira em cada porta da muralha: fecham-se quando os castelhanos chegam e abrem-se para a tua tropa. Ninguém atravessa a pedra: tropa, inimigos e povo passam pelos portões ou por uma brecha
- os exércitos de Castela saem de uma vila deles e vê-se todo o caminho que fazem até cá. Cada vila que tomes fecha um caminho; com todas na mão a guerra acaba, ninguém volta a atacar e a partida está ganha
- tocar em Castelo de Vide abre as trocas, e tocar numa vila ou torre de Castela abre a defesa
- vilas rivais do computador, sem internet: de uma a sete, com feitios diferentes (Dona Urraca ataca cedo, Mestre Gil vive do mercado, Dona Briolanja quer a vila mais bonita…), três níveis, pausa e velocidades, e partida que se guarda e continua. Jogam com as mesmas regras de toda a gente
- quatro troféus que se disputam nas partidas com rivais (maior exército, arca mais cheia, mais gente, vila mais bonita): valem 6 pontos cada, são de quem tem mais e perdem-se quando outro passa à frente por uma décima parte. Ganha quem chegar aos 120 pontos e os aguentar 2 minutos
- pólvora sem contas: enquanto houver uma Casa da Pólvora de pé, a tropa e os canhões têm sempre que chegue
- prestígio e privilégios: fonte, pelourinho, cruzeiro, jardim, igreja e castelo tornam a vila mais bonita (o segundo igual conta metade), e em cada época, havendo prestígio que chegue, el-rei concede um de três privilégios (comércio, guerra ou diplomacia), que fica para sempre
- um tipo de soldado por edifício: o quartel treina lanceiros, o campo de tiro besteiros e a cavalariça cavaleiros. Os novos saem da porta e formam ao pé do edifício; cada tipo pode ser posto noutro sítio da vila ou fora dela, e quem se treinar depois vai lá ter
- uma só maneira de mandar na tropa: escolhe-se o tipo de soldado (ou toda a tropa) e toca-se no mapa. Num sítio, esperam lá; em cima dos inimigos, atacam. Quem fica quieto defende a vila sozinho
- só em computadores com rato: escolher soldados com uma caixa ou um clique e mandá-los com o botão direito
- desfazer a última obra com os materiais todos de volta (até 2 minutos de jogo depois) e mudar um edifício de sítio (metade da obra faz-se outra vez)
- em campo aberto contam os homens, a altura do terreno e as torres ali perto, e a muralha não ajuda; as hipóteses veem-se antes de atacar
- escolhe-se um edifício e ele aparece logo num bom sítio, encostado a uma rua e na linha dos vizinhos: é só confirmar, ou levá-lo para outro
- edifícios que evoluem em três níveis: a casa pobre passa a casa caiada e depois a solar (4, 6 e 9 pessoas), as oficinas ganham anexos e trabalham mais depressa, o quartel leva mais soldados e a torre vê mais longe
- uma partida rápida em Marvão, que se ganha em 15 a 20 minutos com as mesmas regras: começa com mais gente e mais materiais, só tem duas épocas e chega tomar uma vila de Castela (ou duas récuas, ou a amizade do vizinho)
- a tropa que toma uma vila de Castela espera um minuto por ordens e pode seguir já para a próxima, com o que lhe resta de homens e canhões; as outras vilas ficam com menos gente
- um só botão para entrar: «Jogar» continua a última partida, seja ela qual for, ou começa uma vila; partida rápida, campanha, rivais, dificuldade e língua estão em «Mais»
- um guia para quem nunca jogou: em seis passos curtos, o Mestre Vasco ensina a mexer no mapa, a construir, a dar pão à vila, a levantar uma torre e a aguentar um primeiro ataque pequeno, que a vila vence sempre; um anel mostra onde tocar, uma seta mostra um bom sítio no chão, e os painéis vão aparecendo à medida que fazem falta. Pode saltar-se, continua onde ia depois de fechar o jogo, e volta a ver-se pelo menu
- a vila tem dias: manhã, tarde dourada e uma noite curta e clara, com candeeiros e janelas acesas e uma fogueira no largo, onde o povo dança. Só muda o que se vê
- gente com destino: sai de casa, vai à fonte, ao mercado, à padaria e à igreja, para a conversar (o balão diz o que falta à vila), dá vivas quando acaba uma obra; crianças a correr no largo e cães atrás delas
- tocar em alguém na rua faz a pessoa parar, acenar e dizer o que anda a fazer ou o que falta; os bichos assustam-se e os edifícios dão um salto
- candeeiros, árvores de rua, bancos, canteiros, quintais e olivais aparecem sozinhos à volta das casas, alinhados com a grelha, e saem do caminho quando se constrói
- edifícios que falam por si: a mercadoria empilha-se à porta de quem produz bem, e quem está parado fica apagado, com um balão que mostra o que lhe falta; tocar no balão abre o edifício
- momentos grandes: ao acabar o castelo, mudar de época, aguentar um cerco ou ganhar, a câmara aproxima-se uns segundos e a vila festeja com bandeirinhas, sinos e papelinhos; um toque salta a cena
- lutas que se leem sem números: golpes com clarão e recuo, setas grandes que ficam espetadas no chão, um anel que se enche de azul ou de vermelho, a linha da frente a ceder e quem perde a fugir em debandada
- paisagem viva: neblina de manhã nos vales, água com corrente e brilhos, sombras de nuvens por cima de tudo e ondas de vento nas searas
- qualidade que se ajusta sozinha ao aparelho (ou à mão, nas definições)
- território com fronteira, colocação com fantasma (verde/vermelho), menu tátil, pausa e velocidades, gravação automática no dispositivo

Atalhos de teclado: `B` construir, `Espaço` pausa, `Enter` confirmar, `Esc` cancelar ou, sem nada na mão, abrir o menu (continuar, menu inicial, definições), `F` ver a luta, `T` defesa, `H` missão e ajuda, `M` minimizar ou abrir o mapa pequeno, `C` (ou `Shift` a arrastar) escolher soldados com o rato e botão direito para os mandar, `Ctrl+Z` desfazer, `R` rodar o edifício. Com um edifício na mão, arrastar move o mapa e um clique constrói; com uma estrada ou muralha, desenha-se com o botão esquerdo e move-se o mapa com o direito. Encostar o rato à borda do ecrã também anda com o mapa.

## Correr

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # para abrir no telemóvel na mesma rede Wi-Fi
npm run build && npm run preview   # versão PWA (offline) em http://localhost:4173
npm test               # testes da simulação
npm run build && npm run servidor  # o jogo e a sala de rivais em http://localhost:8080
```

Parâmetros de URL: `?q=low` ou `?q=high` força a qualidade; `?cap=vide` (ou `marvao`, `campomaior`, `elvas`) abre logo um capítulo; `?rapida` abre a partida rápida.

## Estrutura

| Ficheiro | O quê |
| --- | --- |
| `src/sim/` | Simulação pura (sem Babylon): dados do jogo, economia, população, incursões; gravável em JSON |
| `src/sim/levels.ts`, `src/level.ts`, `src/game/level-row.ts` | Os três níveis: a força de Castela, o ritmo da ameaça e os materiais do começo; o nível escolhido (é do jogador, vale para todas as partidas a sós) e o seletor dos menus |
| `src/castles.ts` | As plantas dos castelos de cada terra (peças do Blender, em metros a partir do centro), o tom da pedra, as torres das portas e o casario próprio |
| `src/game/siege.ts`, `src/game/debris.ts` | O cerco desenhado: quartéis, trincheiras, bateria, o socorro a romper as linhas, o acampamento abandonado a arder; pedras a voar e colunas de fumo |
| `src/sim/grit.ts` | A Resistência da vila (o que a gasta, o que a devolve, quando cai) e o aperto de Castela a sós: a força que cresce com os minutos e a hoste |
| `src/sim/walls.ts`, `src/game/wallplan.ts`, `src/game/ramparts.ts` | Muralhas livres: troços na grelha, portas onde uma rua atravessa a direito, o que fica lá dentro, a obra pedra a pedra e o traçado histórico; onde ficam as torres, retângulos que se encostam ao sítio bom, o que uma muralha por fazer vai ser; a ferramenta de a desenhar; e a muralha transparente |
| `src/sim/flows.ts`, `src/game/goods.ts` | De onde vem cada recurso, quanto se faz e se gasta, e o passo que dá mais; e a folha que o mostra |
| `src/game/rail.ts`, `src/game/barter.ts`, `src/game/defence.ts`, `src/game/border.ts`, `src/game/challenge.ts`, `src/game/mission.ts`, `src/game/helper.ts` | Os botões de baixo e os painéis: trocas, defesa (o próximo ataque contra nós, a tropa e as três torres), a janela de cada torre, a missão e o fim, e o ecrã explicado |
| `src/sim/goals.ts` | Os objetivos da partida, por ordem: das primeiras oficinas ao castelo e às muralhas, com três caminhos para o fim: armas, moeda ou palavra (os testes jogam uma partida inteira por cada um) |
| `src/sim/war.ts` | Incursões, cercos e tropa: caminho à volta das muralhas até ao alvo ou à porta, acampamento, surtida, luta com baixas ao longo do tempo, brecha na porta |
| `Game.plan` em `src/sim/game.ts` | Obras marcadas: escolhe-se o sítio sem ter os materiais, e a obra paga-se e começa sozinha quando chegarem (as mais baratas não esperam pelas caras) |
| `src/sim/march.ts` | O passo da tropa: depressa em estrada aberta, a passo de guerra ao pé da vila. O sossego entre dois ataques está em `war.ts` (`LULL`) |
| `src/sim/guide.ts`, `src/game/guide.ts`, `src/guide.ts` | O guia dos primeiros minutos: os passos e quando estão feitos (sem ecrã, os testes seguem-nos); o cartão, o anel e a seta; e onde o jogador ia, guardado no aparelho |
| `src/sim/seasons.ts` | As estações: três minutos cada, e quanto mudam o ritmo das oficinas, a chegada de gente, o pão e a pressa de Castela |
| `src/sim/happenings.ts`, `src/textos-acontecimentos.ts` | Os acontecimentos da raia: quando batem à porta, o que se pode escolher, o que custa e o que fica a valer durante um tempo; os textos em PT e EN |
| `src/game/door.ts`, `src/game/medals.ts` | Quem bate à porta da Câmara, seja um acontecimento ou um pedido de Castelo de Vide: o cartão, o sinal por cima da Câmara, a janela com a história e as escolhas; e os medalhões desenhados à mão |
| `src/sim/pride.ts`, `src/sim/charters.ts`, `src/game/court.ts`, `src/textos-privilegios.ts` | O prestígio (quanto vale cada coisa bonita e os três degraus) e os privilégios de el-rei que ele dá: um de três em cada época, o que cada um faz e o edifício que cada caminho abre (estalagem, comenda, paço); a janela única dos prémios e os textos em PT e EN |
| `src/sim/corps.ts` | Os três tipos de tropa e quem vence quem (lança, cavalo, besta), quanto vale cada um na muralha e em campo aberto, quanto custa treiná-los e de que gente é feita cada incursão |
| `src/pack.ts`, `tools/pacotes.ts`, `src/assets.ts` | Os modelos, o relevo e as árvores em pacotes pequenos: vértices repetidos juntos e números arredondados a um passo que não se vê; quem os faz (ao construir o jogo e no servidor de desenvolvimento) e quem os abre |
| `src/babylon.ts` | Só as partes do motor 3D que o jogo usa; uma peça nova do Babylon tem de se juntar aqui |
| `src/skins.ts`, `src/game/arrivals.ts` | As imagens dos modelos chegam quando fazem falta: antes de abrir só as do que está perto da Câmara, as outras uma a uma enquanto se joga, por época; se a rede falhar o modelo fica com uma cor lisa e tenta-se outra vez |
| `src/sim/bands.ts` | Onde está cada tipo de tropa: na vila, à espera num sítio ou a caminho do inimigo |
| `src/game/stands.ts`, `src/game/command.ts`, `src/textos-vila.ts` | As linhas dos soldados no painel da defesa, os soldados mandados com o rato (só com rato) e os textos |
| `src/sim/score.ts`, `src/sim/brain.ts`, `src/net/table.ts`, `src/textos-rivais.ts` | Os pontos e os troféus; quem joga pelas vilas do computador (feitios e níveis); a mesa que junta as vilas numa partida sem rede; os textos |
| `src/sim/havoc.ts`, `src/textos-ataque.ts` | O que um ataque deixa: os estragos por fases, o fogo, a reparação e o que custa, o saque que se leva e se recupera, o alarme e a fuga do povo, e quem não chega a tempo; todos os números estão em `HAVOC` |
| `src/char-look.ts` | O aspeto queimado dos edifícios: fuligem, buracos nos telhados e o escuro lá dentro, por cima das mesmas imagens |
| `src/season-look.ts`, `src/branches.ts`, `src/game/weather.ts` | As estações na paisagem: cor da erva, folhas que douram e caem, os ramos despidos (que só se desenham no inverno), flor na primavera, neve nos telhados das terras altas; e o que anda no ar (pétalas, folhas, neve, chuva) |
| `src/game/troops.ts` | As colunas de tropa: quantos homens se desenham por cada um que conta, o boneco de cada tipo em cada época, os lugares de cada um (lanças à frente, atiradores atrás ou nas torres, cavalos nas alas), o chefe da incursão a cavalo, os pendões, o pó e o povo que acode com forquilhas |
| `src/game/gates.ts`, `src/game/passage.ts` | Os portões de madeira; e o andar das filas e do povo, que seguem o chefe pelos portões sem atravessar a pedra |
| `src/sim/undo.ts` | As últimas obras e como se desfaz cada uma: construir, mudar, melhorar, demolir, estradas e muralhas |
| `src/game/minimap.ts`, `src/game/relief.ts` | O mapa pequeno e o relevo pintado visto de cima (que serve também à sala de espera) |
| `src/game/ordersfx.ts` | As ordens vistas no chão: o estandarte onde a tropa espera, o círculo até onde sai ao caminho e as setas por onde o inimigo vem |
| `src/sim/castile.ts` | Castela a sós com o jogador: vilas que crescem, atalaias (levantar a torre, guarnição, portagem, território), colunas dos dois lados, por onde vem cada incursão e quando é cerco. Todos os números em `RAIA`, os sítios em `MARVAO` |
| `src/sim/eras.ts` | As três épocas: o que cada uma pede, custa e traz, e quanto valem a pólvora e as armas novas |
| `src/sim/chapters.ts` | Os capítulos da campanha: ano, épocas, objetivos, com que se começa, o cerco final, atalaias e vilas de Castela, e o que cada um deixa aos outros |
| `src/sim/quick.ts`, `src/textos-rapida.ts` | A partida rápida: épocas, objetivos e com que se começa; os textos dela e os da ordem de seguir para outra vila |
| `src/maps.ts`, `src/campaign.ts` | O mapa de cada capítulo (relevo, vila, vizinho, estrada para Castela, aqueduto) e o que já se ganhou, guardado no aparelho |
| `src/game/landmarks.ts` | Monumentos que já lá estão: o aqueduto de arcos em andares e o forte em estrela |
| `src/sim/bastion.ts` | Baluartes: encaixe na muralha (rumo e forma saem do traçado), quadrados que ocupam e contorno para desenhar |
| `src/sim/trade.ts` | Comércio e diplomacia com Castelo de Vide: negócios, carga e viagem das récuas, amizade, pedidos, aliados e tréguas com Castela |
| `src/sim/advice.ts` | Avisos: o problema, porque acontece e o que o resolve (construir, retomar, mudar um colono, ver no mapa) |
| `src/game/` | Modelos dos edifícios, desenho do estado, interface e controlo (toques, colocação, gravação) |
| `src/game/hud.ts`, `src/game/icons.ts` | Interface: recursos, objetivos com o próximo passo, conselhos, menu de construção com miniaturas, edifício escolhido, definições, abertura e vitória; símbolos em SVG |
| `src/sim/grid.ts` | A grelha de 7 m, alinhada com a Câmara e o castelo: lotes dos edifícios (frente, fundo, porta, quatro rotações) e caminhos em ângulo reto |
| `src/game/ramparts.ts` | Desenho das muralhas livres com os módulos do Blender: panos, cubelos nos cantos, torres às portas, bandeiras e obra em curso |
| `src/game/bastions.ts`, `src/game/cannons.ts` | Baluartes gerados do contorno (escarpa até ao chão, cordão, canhoneiras, guarita) e a artilharia: peças, coice, fumo, balas; serve também às armas de fogo da tropa |
| `src/textos-epocas.ts`, `src/textos-campanha.ts`, `src/textos-ordens.ts`, `src/textos-guia.ts` | Textos das épocas, da campanha, das ordens, níveis e mapa, e do guia, em português e inglês |
| `src/game/troops.ts` | Tropa e castelhanos à vista, com o equipamento de cada época: coluna em marcha, linhas na luta, besteiros nas torres com setas, quem cai, a fuga e a festa; os aliados chegam pela estrada com pendões verdes |
| `src/game/caravans.ts` | Récuas de mulas à vista: esperam carga à porta da Câmara, saem pela porta da vila e seguem a estrada de Castelo de Vide |
| `src/audio/` | Som sem ficheiros: `samples.ts` calcula os sons e os instrumentos (sino, ferramentas, bichos, batalha, viola, flauta, coro), `music.ts` tem as peças escritas em notas e `sound.ts` mistura tudo com Web Audio, pela distância à câmara |
| `src/game/soundscape.ts` | Liga o jogo aos sons: golpes das ferramentas, obras, rebate da Câmara, horas na igreja, luta |
| `src/roads.ts` | Ruas e estradas: as da vila seguem a grelha; as estradas reais saem pelas portas e, fora do território, seguem o relevo |
| `src/roadtiles.ts` | Desenho das ruas da grelha, um ladrilho por quadrado que se liga aos vizinhos (calçada ao pé da Câmara, terra batida mais longe) |
| `src/game/pads.ts` | Obras na encosta: molda o terreno debaixo de cada edifício (terreiro a meia altura, muro baixo, taludes) e troca essas quadrículas por uma malha fina |
| `src/game/zone.ts` | A grelha desenhada no chão enquanto se constrói: quadrados livres, ocupados (azul), guardados para o castelo ou no traçado antigo da muralha (amarelo) e onde não dá (vermelho); por cima, o lote que se está a pôr, só com os quadrados que estorvam a vermelho, a rua que se vai fazer e o sítio bom mais perto |
| `src/game/alarm.ts` | As lutas à vista: painel com os dois lados, alfinetes no mapa (com seta quando a luta está fora do ecrã) e a orla vermelha |
| `src/game/battlefx.ts` | Estandartes dos dois lados, pó, estrelas de pancada, anel no chão e fogo no edifício atacado |
| `src/game/workers.ts` | Trabalhadores animados à porta de cada edifício (lenhador a rachar lenha, pedreiros, ferreiro na bigorna, padeiro com a pá, recrutas no estafermo, vendedores e fregueses no mercado, sentinela na torre); corpo e braço com ferramenta que roda no ombro |
| `src/game/townlife.ts`, `src/game/birds.ts`, `src/game/animals.ts` | Gente a passear nas ruas das outras vilas e a fugir quando há perigo, cegonhas a planar sobre os montes, porcos, ovelhas e galinhas |
| `src/daylight.ts` | A hora do dia: manhã, tarde, entardecer e noite, só para o que se vê |
| `src/game/folk.ts`, `src/game/village.ts`, `src/game/talk.ts` | O povo da vila (casas, recados, conversas, dança), como se desenha e o que responde a quem lhe toca |
| `src/game/decor.ts`, `src/game/greens.ts`, `src/game/lights.ts` | Os enfeites entre as casas (onde ficam e como se desenham) e as luzes da noite |
| `src/sim/doing.ts`, `src/game/wares.ts`, `src/game/signs.ts` | O que cada edifício está a fazer, a mercadoria empilhada à porta e os balões de quem está parado |
| `src/game/moments.ts`, `src/game/feast.ts` | As cenas dos momentos grandes (câmara, título, saltar) e o arraial no largo |
| `src/mist.ts` | A neblina da manhã por cima do rio e das ribeiras |
| `src/game/sparks.ts` | Faíscas da bigorna, lascas de lenha e de cortiça, pó e lascas de pedra e torrões de terra, soltos a cada golpe dos trabalhadores |
| `src/streets.ts` | Ruas e becos calcetados das vilas: fitas de calçada de granito estendidas sobre o relevo |
| `src/townprops.ts` | Adereços das vilas (lenha, barris, bancos com sardinheiras, roupa a secar, poços de picota, carroças, hortas e laranjeiras) nos quintais, encostados às paredes e à volta das casas do arrabalde |
| `src/fields.ts` | Mosaico de parcelas à volta das vilas (seara, lavrado, pousio com flores, pasto, vinha) em Voronoi deformado, e os muros de pedra seca nas suas fronteiras, com sebes encostadas |
| `src/sim/rivals.ts`, `src/sim/score.ts`, `src/sim/seats.ts` | Sala de rivais: ataques, tréguas e trocas entre jogadores, pontos (100 para ganhar) e os oito sítios |
| `src/net/` | A sala: canal de presença (`channel.ts`), a ligação a um servidor próprio (`socket.ts`), partida partilhada e recados com confirmação (`session.ts`), a vila escrita em poucas letras (`snapshot.ts`) e a ligação ao jogo (`room.ts`) |
| `server/` | Servidor próprio: entrega `dist/` e junta os jogadores (`servidor.ts`); a sala em memória, sem regras do jogo (`sala.ts`) |
| `cloudflare/worker.ts`, `wrangler.jsonc` | A mesma sala dentro do Cloudflare, e como se publica lá |
| `src/game/lobby.ts`, `src/game/going.ts` | Ecrã de entrada, com um botão «Jogar» que continua a última partida ou começa uma, e o resto atrás de «Mais»; mapa da campanha e sala de espera |
| `src/game/towns.ts`, `src/game/rivaltowns.ts`, `src/game/frontier.ts` | Vilas que não são a nossa, desenhadas no mapa com nome: as dos rivais, e as de Castela com as atalaias e o acampamento do cerco |
| `src/pace.ts` | Mede os quadros por segundo e baixa ou sobe a qualidade quando é preciso |
| `tests/` | Testes da simulação (Vitest) |
| `src/terrain.ts` | Relevo real (Copernicus DEM 30 m) e pesos das texturas do solo por vértice |
| `src/terrainMaterial.ts` | Mistura de texturas do terreno (erva, erva seca, terra, rocha) em duas escalas, com relevo de cada textura (qualidade alta), rajadas de vento a varrer a erva, sombras de nuvens a passar e o desenho das parcelas (regos, restolho, flores, linhas de vinha) |
| `src/look.ts` | Luz (comprimida em vez de cortada, para as formas se verem), sombras (em baixa, só no chão, num mapa à volta do que se vê), céu, cor e pós-processamento: contorno a tinta nas silhuetas, oclusão, brilho e desfoque de miniatura (só em qualidade alta) |
| `src/builder.ts`, `src/textures.ts` | Malhas juntas com UV em metros e um material por textura (cal, telha, granito, madeira, folhagem) |
| `src/vegetation.ts` | Montado (sobreiro, azinheira), castinçal, olival em linhas, mato em flor (esteva, giesta, rosmaninho), sebes e rochas, por instâncias em quadrículas |
| `src/settlement.ts` | Vila amuralhada gerada a partir do planalto real: muralha, cubelos, castelo, torre de menagem, cisterna, igreja, casario caiado. Marvão começa vazio: o castelo (3 fases, cada uma com a sua vantagem) é obra do jogador, no sítio verdadeiro |
| `src/architecture.ts` | Casa alentejana (cunhais, cimalha, telhado com beirado e cumeeira, janelas com portadas, chaminé), versão leve para longe |
| `src/rivers.ts` | Sever e ribeiras: leito escavado no relevo, água com reflexo do céu e ondas, freixos nas margens |
| `src/clutter.ts` | Tufos de erva e flores do campo junto à câmara (qualidade alta) |
| `src/models.ts` | Carrega as malhas dos modelos do Blender (as imagens vêm por `src/skins.ts`): casas e edifícios (instâncias com a cor da barra por casa), módulos das muralhas e do castelo, e árvores (casca e cachos de folhas recortados) |
| `src/camera.ts` | Câmara de estratégia com controlos próprios: arrastar agarra o chão, a roda aproxima do ponteiro, o botão direito roda e inclina, dois dedos fazem tudo ao mesmo tempo, WASD/QE no teclado |
| `src/i18n.ts` | Português e inglês |
| `public/data/terrain.*` | Recorte do relevo (gerado por `tools/dem.py`) |
| `public/data/rios.json` | Linhas de água traçadas do relevo por `tools/rivers.py` (enchimento de depressões, escoamento D8, área drenada) |
| `public/data/mapa_*.json` | Relevo e rios de Castelo de Vide, Campo Maior e Elvas, por `tools/mapas.py` (em centímetros, só com as diferenças; tira a barragem do Caia, que é de 1967, e alisa os telhados das vilas de agora) |
| `public/ui/raia.webp` | O mapa da raia da campanha, por `tools/mapa_raia.py` |
| `public/tex/*.jpg` | Texturas próprias, desenhadas em código por `tools/textures.py` (que também gera `src/texmeta.ts`) |
| `public/ui/*.webp` | Miniaturas dos edifícios para o menu, fotografadas dos modelos 3D por `tools/miniaturas.mjs` |
| `public/models/casa_*` | Casas alentejanas modeladas no Blender por `tools/blender/casas.py`: telha de canudo uma a uma, molduras, portadas e chaminé, cozidas (cor, sombra e relevo) para uma malha leve |
| `public/models/forte_*` | Muralhas e castelo em módulos de `tools/blender/muralhas.py` (pano com adarve e ameias, cubelo, torre com balcão de matacães, torre de menagem, porta em arco quebrado), com cantaria de granito cozida; o jogo junta-os ao longo das muralhas, em degraus a seguir o relevo |
| `public/models/arv_*`, `copa.jpg`, `casca.jpg` | Árvores de desenho animado de `tools/blender/copas.py` (copas em bolas de folhagem, com luz e sombra pintadas nos vértices; usa funções de `arvores.py`) e casca de `tools/blender/folhas.py` |
| `public/models/edif_*`, `edificios.json` | Tudo o resto, de `tools/blender/edificios.py` (com peças comuns em `geo2.py`): igreja e cisterna de Marvão, os edifícios do jogador (Casa da Câmara com torre do relógio, lenhador, pedreira, quinta, moinho com velas que giram, padaria com forno, corticeiro, mercado com pelourinho, armeiro, quartel, torre), as pessoas (colono, soldado da Ordem de Cristo, castelhano, carregador), os bichos (porco preto, ovelha merina, galinha, mula de carga), o marco da fronteira com a bandeira, estevas em flor e penedos de granito, os trabalhadores (obreiro, recruta, mulher com cesto e braços com machado, marreta, martelo, enxada, pá e lança), a horta com cerca e espantalho, o curral com alpendre e manjedoura e a cegonha a voar |
| `public/models/seara.*` | Textura de seara que se repete (espigas, papoilas e centáureas), cozida por `edificios.py` e estendida sobre o relevo à volta das quintas |

## Sala de rivais

Até 8 jogadores, cada um com a sua vila no mesmo mapa e com o nome que lhe quiser dar (sem nome, fica a letra do sítio: "Vila A" a "Vila H"; os nomes verdadeiros dos sítios não aparecem). Cada aparelho corre a sua própria vila e só publica um resumo (menos de 1 KB, uma vez por segundo) e os recados para os outros; nada do jogo fica guardado fora dos aparelhos. O relógio é comum, por isso não há pausa nem velocidades. Os troféus e os 120 pontos aguentados 2 minutos valem aqui também. Quem chega a meio recebe materiais e proteção; quem recarrega a página volta à sua vila.

A sala existe em dois sítios: no link do Claude (capacidade `room`, só para quem foi convidado e tem a sessão iniciada) e no servidor próprio, em Node ou no Cloudflare, em baixo. O jogo escolhe sozinho. As partidas contra o computador usam as mesmas regras e as mesmas mensagens, mas dentro do aparelho (`src/net/table.ts`). Para experimentar no computador, abrir duas janelas com `?sala=local&eu=jogadora1` e `?sala=local&eu=jogadorb2` (ligam-se por BroadcastChannel). `?lugar=escusa` (ou outro `id` de `src/sim/seats.ts`) abre um dos sítios a sós.

## Servidor próprio

Um só programa em Node (22.18 ou mais recente) que entrega o jogo e junta os jogadores por WebSocket. Quem recebe o endereço joga no browser, sem conta nenhuma. O servidor só passa os resumos de uns aos outros: não corre o jogo, não grava nada e, se reiniciar a meio de uma partida, os jogadores voltam a ligar-se sozinhos.

| Variável | Para quê |
| --- | --- |
| `PORT` | Porta (8080 se faltar) |
| `RAIA_CODIGO` | Se existir, só entra na sala quem abrir o jogo com `?codigo=…` no endereço |

**No teu computador, por uma noite.** Em Windows, `iniciar.cmd` liga o servidor e, se o `cloudflared` estiver instalado (`winget install Cloudflare.cloudflared`), abre outra janela com um endereço `https://….trycloudflare.com` para mandar aos amigos. O endereço muda de cada vez. Na primeira vez, abram o jogo um de cada vez: este túnel gratuito aceita 200 pedidos ao mesmo tempo e o jogo faz 150 a 300 ao abrir.

**Sempre ligado.** O `Dockerfile` constrói e corre tudo; serve em qualquer alojamento que aceite Docker e WebSocket:

```bash
docker build -t raia . && docker run -d --restart unless-stopped -p 8080:8080 -e RAIA_CODIGO=escolhe-um raia
```

**No Cloudflare.** `npm run publicar` constrói o jogo e põe-no em `raia.<conta>.workers.dev`, já com a sala (`cloudflare/worker.ts` e `wrangler.jsonc`). Não basta enviar a pasta `dist/`: assim só vão os ficheiros, e o modo online não tem a que se ligar. Se o repositório estiver ligado no painel do Cloudflare, o comando de construção é `npm run build` e o de publicação `npx wrangler deploy`. O código da sala, se o quiseres, põe-se com `npx wrangler secret put RAIA_CODIGO`. Para experimentar no computador: `npm run build && npm run cloudflare`. Abrir `/sala` no browser diz se a sala está ligada.

À frente do Docker tem de haver HTTPS (o alojamento costuma tratar disso; num servidor teu, o Caddy faz `reverse_proxy localhost:8080`). Por HTTP também se joga, mas sem instalação nem modo sem internet.

Medido com 8 vilas completas a jogar: menos de 1% de um processador, cerca de 150 MB de memória e menos de 1 KB por segundo para cada jogador. O que pesa é a primeira descarga: 5 MB em qualidade baixa e 8 MB em alta até o jogo abrir, e o resto das imagens enquanto se joga; depois fica no browser. No aparelho de cada um, sete vilas rivais acrescentam cerca de 10% de triângulos à cena.

## Jogar num link

`npm run build:link` cria `dist-link/`: a mesma versão do jogo, sem service worker, num só ficheiro de código e com os pacotes de `data/` em texto (`.json`) e não em binário (`.bin`), para pôr numa página privada do Claude.

## Modelos do Blender

Os modelos são gerados por scripts, sem abrir o Blender (o Blender corre como módulo de Python).
O estilo é o de um livro ilustrado: `STYLE` em `common.py` entorta um pouco as paredes e arredonda as arestas no relevo cozido, e `stylize()` dá o acabamento pintado à mão (cor mais viva, sombra quente, arestas claras e frinchas escuras).
Ao carregar, `src/caricature.ts` exagera as proporções (paredes a abrir para cima, telhados altos, torres com coroa larga); as medidas no chão ficam iguais.


```sh
python3 -m venv ~/bpyenv && ~/bpyenv/bin/pip install bpy pillow
~/bpyenv/bin/python tools/blender/casas.py     # casas (cerca de 1 min)
~/bpyenv/bin/python tools/blender/folhas.py    # casca
~/bpyenv/bin/python tools/blender/copas.py     # árvores (menos de 1 min)
~/bpyenv/bin/python tools/blender/muralhas.py  # muralhas e castelo (cerca de 3 min)
~/bpyenv/bin/python tools/blender/castelos.py  # torres próprias de Castelo de Vide, Elvas e Campo Maior
~/bpyenv/bin/python tools/blender/edificios.py # igreja, cisterna, edifícios, pessoas, estevas, penedos, fragas e seara
RAIA_ONLY=padaria,seara ~/bpyenv/bin/python tools/blender/edificios.py  # só alguns
```

A luz, a sombra e o mato pintados no chão até ao horizonte (`public/tex/manto.jpg`) saem de `python3 tools/manto.py`.

## Dados

Relevo: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido no âmbito do COPERNICUS pela União Europeia e ESA. Linha de fronteira do mapa da campanha: Natural Earth (domínio público).

O que não é fiel na campanha: as vilas de Castela têm nomes verdadeiros, mas ficam na beira de cada mapa, que acaba antes da fronteira; as atalaias têm nomes de sítios da zona e estão em cabeços verdadeiros, mas não onde houve torres; o aqueduto da Amoreira segue o vale certo e chega aos 31 m, com um traçado aproximado.

Castelos: feitos pelas plantas e descrições do inventário do património (SIPA) e depois conferidos com fotografias do Wikimedia Commons (só para ver; nenhuma fotografia entra no jogo). Castelo de Vide tem a planta em trapézio, com a menagem no ângulo sul ao lado da porta, a barbacã e os dois cubelos a noroeste. Elvas tem a porta apertada entre a menagem e uma torre mais baixa, com um balcão por cima, a torre poligonal com a cúpula de pedra e a casa do alcaide. Campo Maior tem as torres com ameias chanfradas, uma delas com a janela manuelina. O que não é fiel: em Elvas a planta rodou cerca de 40° para assentar na grelha e o pano entre a porta e a torre poligonal é mais curto; em Campo Maior há seis torres, como na descrição do castelo antigo, mas nas fotografias de hoje só se veem bem duas, e a menagem, que explodiu em 1732, é inventada; o sítio exato das portas é aproximado. Na batalha das Linhas de Elvas o socorro veio de facto de Estremoz, por poente, e rompeu o cerco a 14 de janeiro de 1659, mas os números de homens são à escala do jogo.

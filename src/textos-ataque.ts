/** Textos das consequências de um ataque: estragos, saque, e o sino que recolhe o povo. */
export const pt = {
  ev_razed: 'Os castelhanos deitaram abaixo: {b}. Eram {n}, a tua defesa era {d}', ev_fell: 'Não aguentou e veio abaixo: {b}', ev_hurt: 'A luta pegou fogo a: {b}. {s}',
  ev_killed: '{n} colonos não fugiram a tempo e morreram', ev_killed1: 'Um colono não fugiu a tempo e morreu',
  ev_plunder: 'Vão-se embora com {x}. Apanha-os antes da fronteira e recuperas tudo.', ev_lootBack: 'Recuperámos o que levavam: {x}', ev_lootGone: 'Passaram a fronteira com {x}',
  ev_mended: 'Reparado: {b}', ev_mendOne: 'Vão já reparar: {b}', ev_mendMany: 'Começaram as reparações em {n} edifícios',
  ev_clear: 'O perigo passou. O povo volta ao trabalho', ev_bell: 'O sino toca a rebate! O povo larga tudo e foge para {x}', ev_bellOff: 'O sino calou-se. O povo volta ao trabalho', ev_noBell: 'Não há inimigos à vista',
  in_wall: 'dentro da muralha', in_castle: 'o castelo', in_hall: 'a Casa da Câmara',
  bell: 'Tocar o sino', bellOff: 'Calar o sino', bellRun: 'O povo está a fugir para dentro', bellSafe: 'O povo está a salvo', cBell: 'N|Tocar o sino quando vêm inimigos',
  hotThief: 'Fogem com {x}',
  dm_1: 'Estragos leves', dm_2: 'Estragos graves', dm_3: 'Em ruínas', dmFire: 'Está a arder! Os colonos levam água.', dmWork: 'Trabalha a {n}% do ritmo.', dmHome: 'Aloja {a} em vez de {b}.', dmDefence: 'Defende {a} em vez de {b}.', dmStop: 'Não serve para nada até ser reparado.', dmRisk: 'Outro ataque pode deitá-lo abaixo.',
  mend: 'Reparar', mendWork: 'Em reparação: {n}%', md_fire: 'Primeiro é preciso apagar o fogo', md_siege: 'Está fora da muralha, e a vila está cercada', me_hurt: 'Repara-o primeiro', ue_hurt: 'Repara-o primeiro, e depois melhora-o.',
  a_bell: 'Eles são mais fortes do que nós.', w_bellFolk: 'Há gente a trabalhar onde eles vão chegar. Toca o sino: o povo foge para dentro e escapa.', w_bellGoods: 'Toca o sino: o povo foge para dentro e ainda esconde metade do que nos podem levar.',
  a_thief: 'Os castelhanos levam {n} mercadorias nossas.', w_chase: 'Carregados andam devagar e lutam mal. A tropa ainda os apanha antes da fronteira, e volta tudo.', w_chaseHard: 'Carregados lutam mal, mas a nossa tropa é pouca. Se arriscares e ganhares, volta tudo.', w_chaseLate: 'Já vão longe. É difícil a tropa apanhá-los antes da fronteira.',
  w_chasing: 'A tropa vai atrás deles.', w_chaseNone: 'Não há soldados para ir atrás deles. Eles vão devagar: ainda podes treinar alguns.',
  a_hurt: 'Precisa de reparação: {b}.', a_hurts: 'Há {n} edifícios estragados.', w_mend: 'Leva uma parte da madeira e da pedra que custou, e fica como novo.', w_mendAll: 'Repara-se primeiro o pão e a madeira, e depois o resto.', w_mendLack: 'Para o reparar ainda falta: {r} ({n}).',
  w_ruin: 'Está em ruínas. Enquanto não o reparares, não trabalha.', w_fire: 'Está a arder. Os colonos levam água.', w_mending: 'Já o estão a reparar.', w_bell: 'O sino tocou e o povo está recolhido.',
  fix_bell: 'Tocar o sino', fix_chase: 'Ir atrás deles', fix_mend: 'Reparar', fix_mendAll: 'Reparar tudo', fix_calm: 'Calar o sino'
};
export const en: Record<keyof typeof pt, string> = {
  ev_razed: 'The Castilians tore down: {b}. They were {n}, your defence was {d}', ev_fell: 'It gave way and collapsed: {b}', ev_hurt: 'The fight set fire to: {b}. {s}',
  ev_killed: '{n} settlers did not get away in time and died', ev_killed1: 'One settler did not get away in time and died',
  ev_plunder: 'They are leaving with {x}. Catch them before the border and you get it all back.', ev_lootBack: 'We recovered what they had taken: {x}', ev_lootGone: 'They crossed the border with {x}',
  ev_mended: 'Repaired: {b}', ev_mendOne: 'Repairs are starting: {b}', ev_mendMany: 'Repairs have started on {n} buildings',
  ev_clear: 'The danger has passed. People go back to work', ev_bell: 'The alarm bell is ringing! People drop everything and run to {x}', ev_bellOff: 'The bell has stopped. People go back to work', ev_noBell: 'There are no enemies in sight',
  in_wall: 'safety behind the wall', in_castle: 'the castle', in_hall: 'the town hall',
  bell: 'Ring the bell', bellOff: 'Stop the bell', bellRun: 'People are running for shelter', bellSafe: 'People are safe', cBell: 'N|Ring the bell when enemies come',
  hotThief: 'Getting away with {x}',
  dm_1: 'Light damage', dm_2: 'Heavy damage', dm_3: 'In ruins', dmFire: 'It is on fire! The settlers are bringing water.', dmWork: 'Works at {n}% of its pace.', dmHome: 'Houses {a} instead of {b}.', dmDefence: 'Defence {a} instead of {b}.', dmStop: 'Useless until it is repaired.', dmRisk: 'Another attack could bring it down.',
  mend: 'Repair', mendWork: 'Repairing: {n}%', md_fire: 'The fire has to be put out first', md_siege: 'It is outside the wall, and the town is under siege', me_hurt: 'Repair it first', ue_hurt: 'Repair it first, then improve it.',
  a_bell: 'They are stronger than we are.', w_bellFolk: 'People are working where they will arrive. Ring the bell: everyone runs inside and gets away.', w_bellGoods: 'Ring the bell: everyone runs inside and hides half of what could be taken.',
  a_thief: 'The Castilians are carrying off {n} of our goods.', w_chase: 'Loaded men walk slowly and fight badly. The troops can still catch them before the border and bring it all back.', w_chaseHard: 'Loaded men fight badly, but we have few soldiers. If you risk it and win, it all comes back.', w_chaseLate: 'They are already far away. The troops will hardly catch them before the border.',
  w_chasing: 'The troops are going after them.', w_chaseNone: 'There are no soldiers to go after them. They walk slowly: you can still train a few.',
  a_hurt: 'Needs repair: {b}.', a_hurts: '{n} buildings are damaged.', w_mend: 'It takes part of the wood and stone it cost, and it will be as good as new.', w_mendAll: 'Bread and wood are repaired first, then the rest.', w_mendLack: 'To repair it you still need: {r} ({n}).',
  w_ruin: 'It is in ruins. It will not work until you repair it.', w_fire: 'It is on fire. The settlers are bringing water.', w_mending: 'It is being repaired.', w_bell: 'The bell has rung and people are in shelter.',
  fix_bell: 'Ring the bell', fix_chase: 'Go after them', fix_mend: 'Repair', fix_mendAll: 'Repair everything', fix_calm: 'Stop the bell'
};

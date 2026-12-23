/** Textos do mapa pequeno, de desfazer e mudar de sítio, dos níveis dos edifícios e das ordens à tropa. */
export const pt = {
  mini: 'Mostrar ou esconder o mapa (M)', miniFold: 'Minimizar o mapa (M)', miniOpen: 'Mapa', miniNear: 'Ver só a vila', miniFar: 'Ver a raia toda', miniOurs: 'Os nossos: {n}', miniTheirs: 'Castelhanos: {n}', miniRelief: 'O socorro: {n}',
  side_nossa: 'Nossa', side_deles: 'De Castela', side_livre: 'Livre',

  undo: 'Desfazer', undoNone: 'Nada para desfazer', undoWhat: 'Desfazer: {x}', undone: 'Desfeito: {x}', undoNo: 'Já não dá para desfazer: o sítio foi ocupado ou os materiais foram gastos',
  un_build: 'construir {b}', un_move: 'mudar {b} de sítio', un_upgrade: 'melhorar {b}', un_demolish: 'demolir {b}', un_pave: 'a rua nova', un_unpave: 'apagar a rua', un_wall: 'a muralha nova', un_unwall: 'apagar a muralha',

  relocate: 'Mudar de sítio', relocating: 'Mudar: {b}', relocateHint: 'Clica no sítio novo. Os materiais são os mesmos, mas metade da obra faz-se outra vez. R roda', relocateTouch: 'Toca no sítio novo. Metade da obra faz-se outra vez', relocateAgain: 'Toca outra vez, ou em Mudar', relocateGo: 'Mudar',
  me_fixed: 'Este edifício não pode mudar de sítio', me_siege: 'Com a vila cercada não se fazem mudanças', me_hit: 'Não dá: vão atacar este edifício', ev_relocated: '{b}: a mudança já começou',

  levelN: 'Nível {n}', lv_casa_1: 'Casa pobre', lv_casa_2: 'Casa caiada', lv_casa_3: 'Solar', upgrade: 'Melhorar', upgradeTo: 'Melhorar para: {x}', upTop: 'Já está no nível mais alto', upWork: 'Obras para o próximo nível: {n}%',
  up_housing: '{a} → {b} moradores', up_recruits: '{a} → {b} soldados', up_defence: '{a} → {b} de defesa', up_territory: '{a} → {b} m de território', up_speed: '{n}× mais depressa',
  ue_building: 'Espera que a obra acabe', ue_era: 'O terceiro nível só no {e}', ue_siege: 'Parado: a vila está cercada', ue_cost: 'Faltam materiais',
  ev_upgraded: '{b} melhorado: {x}', a_improve: 'Já podes melhorar as casas.', w_improve: 'Uma casa caiada leva 6 pessoas em vez de 4, e um solar leva 9. Não gasta terreno.', fix_improve: 'Melhorar uma casa',

  troop: 'Tropa', troopKey: 'Ordens à tropa', orGuard: 'Guardar a vila', orGuardNote: 'Luta com a ajuda das muralhas, das torres e do castelo.', orBack: 'Recuar para a vila', orBackNote: 'Volta já para casa.', orBreak: 'Fugir da luta e voltar', orBreakNote: 'Perde-se mais um homem, mas os outros salvam-se.',
  orHold: 'Esperar num sítio', orHoldNote: 'Escolhes no mapa onde os apanhas. Num alto lutam melhor.', orMove: 'Esperar noutro sítio', orAttack: 'Avançar já', orAttackNote: 'Vai ao encontro deles, sem esperar.', orSortie: 'Fazer uma surtida', orSortieNote: 'Abre as portas e ataca o acampamento.',
  now_guard: 'A guardar a vila', now_going: 'A caminho do sítio', now_hold: 'À espera deles', now_attack: 'A avançar', now_fight: 'A lutar', now_sortie: 'Em surtida', now_none: 'Ainda não tens soldados. Constrói um quartel.', nMen: '{n} homens',
  orForce: 'Nós {a}, eles {b}', oe_men: 'Não tens soldados na vila', oe_siege: 'Com a vila cercada só dá para fazer uma surtida', oe_none: 'Ainda não vem ninguém', oe_place: 'Aqui não: é água, uma casa ou fora do mapa', oe_fight: 'Já estão a lutar', oe_out: 'Agora não podem sair',
  holdTitle: 'Onde esperam por eles?', holdHint: 'Clica no sítio. A linha vermelha é por onde vêm', holdTouch: 'Toca no sítio. A linha vermelha é por onde vêm', holdGo: 'Esperar aqui', holdSure: 'Toca outra vez, ou em Esperar aqui',
  onWay: 'Passam por aqui', offWay: 'Não passam por aqui', upHill: 'num alto: +{n}%', downHill: 'num baixo: {n}%', byTower: 'torres: +{n}', chance0: 'perdem quase de certeza', chance1: 'poucas hipóteses', chance2: 'tanto pode dar', chance3: 'boas hipóteses', chance4: 'ganham quase de certeza',
  ev_hold: 'A tropa vai esperar por eles ali: {t} de caminho', ev_attack: 'A tropa vai ao encontro deles!', ev_home: 'A tropa volta para a vila', ev_fieldWon: 'Vencemos em campo aberto! Trouxemos {x}. Soldados perdidos: {n}.', ev_fieldLost: 'Perdemos no campo. Soldados perdidos: {n}. Eles seguem para a vila com força {m}.', ev_retreat: 'A tropa recuou. Soldados perdidos: {n}. Eles ficaram com força {m}.', ev_fellBack: 'Vinham para nos cercar: a tropa recolheu à vila a tempo.',
  a_field: 'Vem aí uma incursão de força {n}. Lá fora a tropa vale {d}.', w_fieldOk: 'Chega e sobra. A tropa está à espera deles.', w_fieldWeak: 'Pode correr mal. Num alto ou ao pé de uma torre lutam melhor, e na vila têm a ajuda das muralhas.', w_fieldOff: 'Eles não passam pelo sítio onde a tropa está. Escolhe outro, ou chama-a para a vila.',
  hotField: 'Luta em campo aberto', retreat: 'Recuar', fix_orders: 'Dar ordens à tropa',
  cUndo: 'Ctrl+Z|desfazer', cTroop: 'T|ordens à tropa', cMap: 'M|mapa pequeno'
};
export const en: Record<keyof typeof pt, string> = {
  mini: 'Show or hide the map (M)', miniFold: 'Minimise the map (M)', miniOpen: 'Map', miniNear: 'Show only the town', miniFar: 'Show the whole border', miniOurs: 'Our men: {n}', miniTheirs: 'Castilians: {n}', miniRelief: 'Relief army: {n}',
  side_nossa: 'Ours', side_deles: 'Castilian', side_livre: 'Free',

  undo: 'Undo', undoNone: 'Nothing to undo', undoWhat: 'Undo: {x}', undone: 'Undone: {x}', undoNo: 'Too late to undo: the place was taken or the materials were spent',
  un_build: 'build {b}', un_move: 'move {b}', un_upgrade: 'improve {b}', un_demolish: 'demolish {b}', un_pave: 'the new street', un_unpave: 'erase the street', un_wall: 'the new wall', un_unwall: 'erase the wall',

  relocate: 'Move it', relocating: 'Move: {b}', relocateHint: 'Click the new place. The materials are the same, but half of the work is done again. R rotates', relocateTouch: 'Tap the new place. Half of the work is done again', relocateAgain: 'Tap again, or press Move', relocateGo: 'Move',
  me_fixed: 'This building cannot be moved', me_siege: 'Nothing can be moved during a siege', me_hit: 'Not now: they are about to attack this building', ev_relocated: '{b}: the move has begun',

  levelN: 'Level {n}', lv_casa_1: 'Poor house', lv_casa_2: 'Whitewashed house', lv_casa_3: 'Manor house', upgrade: 'Improve', upgradeTo: 'Improve to: {x}', upTop: 'Already at the highest level', upWork: 'Works for the next level: {n}%',
  up_housing: '{a} → {b} people', up_recruits: '{a} → {b} soldiers', up_defence: '{a} → {b} defence', up_territory: '{a} → {b} m of territory', up_speed: '{n}× faster',
  ue_building: 'Wait until it is built', ue_era: 'The third level comes with the {e}', ue_siege: 'Stopped: the town is under siege', ue_cost: 'Materials are missing',
  ev_upgraded: '{b} improved: {x}', a_improve: 'You can now improve the houses.', w_improve: 'A whitewashed house holds 6 people instead of 4, and a manor holds 9. It takes no extra land.', fix_improve: 'Improve a house',

  troop: 'Troops', troopKey: 'Orders for the troops', orGuard: 'Guard the town', orGuardNote: 'They fight with the help of the walls, the towers and the castle.', orBack: 'Fall back to the town', orBackNote: 'They come home at once.', orBreak: 'Break off and come home', orBreakNote: 'You lose one more man, but the others are saved.',
  orHold: 'Wait at a place', orHoldNote: 'Choose on the map where to catch them. High ground helps.', orMove: 'Wait somewhere else', orAttack: 'Advance now', orAttackNote: 'They go and meet the enemy without waiting.', orSortie: 'Make a sortie', orSortieNote: 'Open the gates and attack their camp.',
  now_guard: 'Guarding the town', now_going: 'On the way to the place', now_hold: 'Waiting for them', now_attack: 'Advancing', now_fight: 'Fighting', now_sortie: 'On a sortie', now_none: 'You have no soldiers yet. Build a barracks.', nMen: '{n} men',
  orForce: 'Us {a}, them {b}', oe_men: 'You have no soldiers in town', oe_siege: 'During a siege you can only make a sortie', oe_none: 'Nobody is coming yet', oe_place: 'Not here: water, a house or off the map', oe_fight: 'They are already fighting', oe_out: 'They cannot leave now',
  holdTitle: 'Where should they wait?', holdHint: 'Click the place. The red line is the way they come', holdTouch: 'Tap the place. The red line is the way they come', holdGo: 'Wait here', holdSure: 'Tap again, or press Wait here',
  onWay: 'They pass here', offWay: 'They do not pass here', upHill: 'high ground: +{n}%', downHill: 'low ground: {n}%', byTower: 'towers: +{n}', chance0: 'almost sure to lose', chance1: 'poor chances', chance2: 'could go either way', chance3: 'good chances', chance4: 'almost sure to win',
  ev_hold: 'The troops will wait for them there: {t} on the way', ev_attack: 'The troops go out to meet them!', ev_home: 'The troops are coming home', ev_fieldWon: 'We won in the open field! We brought back {x}. Soldiers lost: {n}.', ev_fieldLost: 'We lost in the field. Soldiers lost: {n}. They march on the town with strength {m}.', ev_retreat: 'The troops fell back. Soldiers lost: {n}. The enemy is left with strength {m}.', ev_fellBack: 'They came to besiege us: the troops got back into town in time.',
  a_field: 'A raid of strength {n} is coming. Out there the troops are worth {d}.', w_fieldOk: 'More than enough. The troops are waiting for them.', w_fieldWeak: 'This may go badly. They fight better on high ground or near a tower, and in town the walls help them.', w_fieldOff: 'They do not pass where the troops are. Pick another place, or call the troops home.',
  hotField: 'Fight in the open field', retreat: 'Fall back', fix_orders: 'Give the troops orders',
  cUndo: 'Ctrl+Z|undo', cTroop: 'T|orders for the troops', cMap: 'M|small map'
};

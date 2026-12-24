/** Textos do mapa pequeno, de desfazer e mudar de sítio, dos níveis dos edifícios e das ordens à tropa. */
export const pt = {
  mini: 'Mostrar ou esconder o mapa (M)', miniFold: 'Minimizar o mapa (M)', miniOpen: 'Mapa', miniNear: 'Ver só a vila', miniFar: 'Ver o mapa todo', miniOurs: 'Os nossos: {n}', miniTheirs: 'Castelhanos: {n}', miniRelief: 'O socorro: {n}',
  side_nossa: 'Nossa', side_deles: 'De Castela', side_livre: 'Livre',

  undo: 'Desfazer', undoNone: 'Nada para desfazer', undoWhat: 'Desfazer: {x}', undone: 'Desfeito: {x}', undoNo: 'Já não dá para desfazer: o sítio foi ocupado ou os materiais foram gastos',
  un_build: 'construir {b}', un_move: 'mudar {b} de sítio', un_upgrade: 'melhorar {b}', un_demolish: 'demolir {b}', un_pave: 'a rua nova', un_unpave: 'apagar a rua', un_wall: 'a muralha nova', un_unwall: 'apagar a muralha',

  relocate: 'Mudar de sítio', relocating: 'Mudar: {b}', relocateHint: 'Clica no sítio novo. Os materiais são os mesmos, mas metade da obra faz-se outra vez. R roda', relocateTouch: 'Arrasta-o para o sítio novo. Metade da obra faz-se outra vez', relocateAgain: 'Confirma em Mudar. Metade da obra faz-se outra vez', relocateGo: 'Mudar',
  me_fixed: 'Este edifício não pode mudar de sítio', me_siege: 'Com a vila cercada não se fazem mudanças', me_hit: 'Não dá: vão atacar este edifício', ev_relocated: '{b}: a mudança já começou',

  levelN: 'Nível {n}', lv_casa_1: 'Casa pobre', lv_casa_2: 'Casa caiada', lv_casa_3: 'Solar', upgrade: 'Melhorar', upgradeTo: 'Melhorar para: {x}', upTop: 'Já está no nível mais alto', upWork: 'Obras para o próximo nível: {n}%',
  up_housing: '{a} → {b} moradores', up_recruits: '{a} → {b} soldados', up_defence: '{a} → {b} de defesa', up_territory: '{a} → {b} m de território', up_speed: '{n}× mais depressa',
  ue_building: 'Espera que a obra acabe', ue_era: 'O terceiro nível só no {e}', ue_siege: 'Parado: a vila está cercada', ue_cost: 'Faltam materiais',
  ev_upgraded: '{b} melhorado: {x}', a_improve: 'Já podes melhorar as casas.', w_improve: 'Uma casa caiada leva 6 pessoas em vez de 4, e um solar leva 9. Não gasta terreno.', fix_improve: 'Melhorar uma casa',

  troop: 'Tropa', troopKey: 'A tua tropa', orBack: 'Recuar para dentro', 
  orSortie: 'Abrir as portas e atacar', 

  orForce: 'Nós {a}, eles {b}', oe_men: 'Não tens soldados na vila', oe_siege: 'Com a vila cercada, ninguém sai para longe', oe_none: 'Ainda não vem ninguém', oe_place: 'Aqui não: é água, uma casa ou fora do mapa', oe_fight: 'Já estão a lutar', oe_out: 'Agora não podem sair',

  chance0: 'perdem quase de certeza', chance1: 'poucas hipóteses', chance2: 'tanto pode dar', chance3: 'boas hipóteses', chance4: 'ganham quase de certeza',
  ev_fieldWon: 'Vencemos em campo aberto! Trouxemos {x}. Soldados perdidos: {n}.', ev_fieldLost: 'Perdemos no campo. Soldados perdidos: {n}. Eles seguem para a vila com força {m}.', ev_retreat: 'A tropa recuou. Soldados perdidos: {n}. Eles ficaram com força {m}.', 

  hotField: 'Luta em campo aberto', retreat: 'Recuar', fix_orders: 'Mandar na tropa',
  cUndo: 'Ctrl+Z|desfazer', cTroop: 'T|mandar na tropa', cMap: 'M|mapa pequeno',
  fix_home: 'Chamar a tropa para casa', w_callHome: 'Tens {n} soldados fora da vila. Com eles cá dentro, ela aguenta.'
};
export const en: Record<keyof typeof pt, string> = {
  mini: 'Show or hide the map (M)', miniFold: 'Minimise the map (M)', miniOpen: 'Map', miniNear: 'Show only the town', miniFar: 'Show the whole map', miniOurs: 'Our men: {n}', miniTheirs: 'Castilians: {n}', miniRelief: 'Relief army: {n}',
  side_nossa: 'Ours', side_deles: 'Castilian', side_livre: 'Free',

  undo: 'Undo', undoNone: 'Nothing to undo', undoWhat: 'Undo: {x}', undone: 'Undone: {x}', undoNo: 'Too late to undo: the place was taken or the materials were spent',
  un_build: 'build {b}', un_move: 'move {b}', un_upgrade: 'improve {b}', un_demolish: 'demolish {b}', un_pave: 'the new street', un_unpave: 'erase the street', un_wall: 'the new wall', un_unwall: 'erase the wall',

  relocate: 'Move it', relocating: 'Move: {b}', relocateHint: 'Click the new place. The materials are the same, but half of the work is done again. R rotates', relocateTouch: 'Drag it to the new place. Half of the work is done again', relocateAgain: 'Confirm with Move. Half of the work is done again', relocateGo: 'Move',
  me_fixed: 'This building cannot be moved', me_siege: 'Nothing can be moved during a siege', me_hit: 'Not now: they are about to attack this building', ev_relocated: '{b}: the move has begun',

  levelN: 'Level {n}', lv_casa_1: 'Poor house', lv_casa_2: 'Whitewashed house', lv_casa_3: 'Manor house', upgrade: 'Improve', upgradeTo: 'Improve to: {x}', upTop: 'Already at the highest level', upWork: 'Works for the next level: {n}%',
  up_housing: '{a} → {b} people', up_recruits: '{a} → {b} soldiers', up_defence: '{a} → {b} defence', up_territory: '{a} → {b} m of territory', up_speed: '{n}× faster',
  ue_building: 'Wait until it is built', ue_era: 'The third level comes with the {e}', ue_siege: 'Stopped: the town is under siege', ue_cost: 'Materials are missing',
  ev_upgraded: '{b} improved: {x}', a_improve: 'You can now improve the houses.', w_improve: 'A whitewashed house holds 6 people instead of 4, and a manor holds 9. It takes no extra land.', fix_improve: 'Improve a house',

  troop: 'Troops', troopKey: 'Your troops', orBack: 'Fall back inside', 
  orSortie: 'Open the gates and attack', 

  orForce: 'Us {a}, them {b}', oe_men: 'You have no soldiers in town', oe_siege: 'Nobody can go far while the town is under siege', oe_none: 'Nobody is coming yet', oe_place: 'Not here: water, a house or off the map', oe_fight: 'They are already fighting', oe_out: 'They cannot leave now',

  chance0: 'almost sure to lose', chance1: 'poor chances', chance2: 'could go either way', chance3: 'good chances', chance4: 'almost sure to win',
  ev_fieldWon: 'We won in the open field! We brought back {x}. Soldiers lost: {n}.', ev_fieldLost: 'We lost in the field. Soldiers lost: {n}. They march on the town with strength {m}.', ev_retreat: 'The troops fell back. Soldiers lost: {n}. The enemy is left with strength {m}.', 

  hotField: 'Fight in the open field', retreat: 'Fall back', fix_orders: 'Command the troops',
  cUndo: 'Ctrl+Z|undo', cTroop: 'T|command the troops', cMap: 'M|small map',
  fix_home: 'Call the troops home', w_callHome: 'You have {n} soldiers outside the town. With them inside, it holds.'
};

/** Textos de colocar edifícios (porque é que não dá) e das lutas à vista. */
export const pt = {
  x_territory: 'Fora do teu território', x_slope: 'Encosta a pique demais', x_overlap: 'Já está ocupado: {b}', x_reserved: 'Guardado para o castelo', x_wall: 'Passa aqui a muralha',
  x_bounds: 'Fora do mapa', x_foreign: 'Terra de outro jogador', x_blocked: 'Rio ou outra vila', x_trail: 'Passa aqui a estrada real', x_road: 'Rua que não se pode mudar', x_roadOf: 'É a rua à porta de: {b}',
  x_noway: 'Sem caminho até à Câmara', e_square: 'Fechava o largo da Câmara. Deixa saída para as ruas', x_square: 'Fechava o largo da Câmara. Deixa saída para as ruas', x_door: 'A porta fica tapada. Roda com R', x_cost: 'Faltam', x_wallRoad: 'Só passa uma rua a direito', x_near: 'O verde é o sítio bom mais perto',
  e_trail: 'Em cima da estrada real. Chega-te para o lado', e_door: 'A porta fica tapada. Roda o edifício ou afasta-o um pouco',
  hotRival: 'Ataque de {p}', hotAt: 'Chega em {t}, contra: {b}', hotBand1: 'Batedores de Castela', hotBand2: 'Mesnada de Castela', hotBand3: 'Hoste de Castela', hotBand4: 'Exército de Castela', hotForce: 'Força {n} contra {d} de defesa', hotGate: 'a porta da muralha',
  hotFight: 'Luta junto a: {b}', hotWall: 'Luta à porta da muralha', hotSortie: 'Luta no acampamento', hotRelief: 'O socorro ataca as linhas', hotPost: 'Luta em {o}', hotSiege: 'A vila está cercada', hotLeft: 'Vão-se embora dentro de {t}',
  hotPostRaid: 'Ataque a {o}', hotIn: 'Chega em {t}', hotOurs: 'Nós', hotTheirs: 'Eles', hotGo: 'Ver a luta', hotSee: 'Ver', hotWon: 'Vitória!', hotLost: 'Derrota', hotSlow: 'O tempo abrandou enquanto se luta',
  hotStorm: 'Assaltam a porta dentro de {t}', hotToSiege: 'Vêm cercar a vila', hotLines: 'D. Luís de Haro vem cercar a cidade', hotHost: 'A hoste de Castela, muito maior do que as outras', hotBorder: 'Passam a fronteira dentro de {t}', w_siegeStorm: 'O pão chega, mas no fim do tempo assaltam a porta. Reforça a defesa, ou sai a lutar.',
  hotSlim: '{t} · força {n} contra {d}', hotWallLeft: 'A muralha aguenta mais {t}', allRes: 'Ver todos os recursos', fewRes: 'Só os recursos de que preciso agora'
};
export const en: Record<keyof typeof pt, string> = {
  x_territory: 'Outside your territory', x_slope: 'The slope is too steep', x_overlap: 'Already taken: {b}', x_reserved: 'Kept free for the castle', x_wall: 'The wall runs here',
  x_bounds: 'Off the map', x_foreign: 'Land of another player', x_blocked: 'River or another town', x_trail: 'The royal road runs here', x_road: 'This street cannot be moved', x_roadOf: 'This is the street at the door of: {b}',
  x_noway: 'No way to the town hall', e_square: 'This would shut the town hall square. Leave a way out for the streets', x_square: 'This would shut the town hall square. Leave a way out for the streets', x_door: 'The door would be blocked. Press R to rotate', x_cost: 'Missing', x_wallRoad: 'It can only cross a street straight', x_near: 'Green is the nearest good spot',
  e_trail: 'On top of the royal road. Move to the side', e_door: 'The door would be blocked. Rotate the building or move it a little',
  hotRival: 'Attack from {p}', hotAt: 'Arrives in {t}, against: {b}', hotBand1: 'Castilian scouts', hotBand2: 'Castilian company', hotBand3: 'Castilian host', hotBand4: 'Castilian army', hotForce: 'Strength {n} against {d} defence', hotGate: 'the gate in the wall',
  hotFight: 'Fight near: {b}', hotWall: 'Fight at the wall gate', hotSortie: 'Fight in their camp', hotRelief: 'The relief army attacks the lines', hotPost: 'Fight at {o}', hotSiege: 'The town is under siege', hotLeft: 'They leave in {t}',
  hotPostRaid: 'Attack on {o}', hotIn: 'Arrives in {t}', hotOurs: 'Us', hotTheirs: 'Them', hotGo: 'See the fight', hotSee: 'Show me', hotWon: 'Victory!', hotLost: 'Defeat', hotSlow: 'Time slows down during the fight',
  hotStorm: 'They storm the gate in {t}', hotToSiege: 'They are coming to besiege the town', hotLines: 'Don Luis de Haro is coming to besiege the city', hotHost: 'The great host of Castile, far bigger than the others', hotBorder: 'They cross the border in {t}', w_siegeStorm: 'There is enough bread, but when time runs out they storm the gate. Strengthen the defence, or go out and fight.',
  hotSlim: '{t} · strength {n} against {d}', hotWallLeft: 'The wall will hold {t} more', allRes: 'Show all resources', fewRes: 'Only the resources I need now'
};

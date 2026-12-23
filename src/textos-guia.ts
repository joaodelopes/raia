/** Textos do guia dos primeiros minutos. `gd_` é o que se está a aprender, `gx_` o porquê, `go_` o gesto a fazer agora. */
export const pt = {
  howTo: 'Como se joga', guideStart: 'Começar com o guia', guideKnow: 'Já sei jogar', guideAgain: 'Ver o guia outra vez',
  guideWho: 'Mestre Vasco', guideN: '{n} de {of}', guideSkip: 'Saltar o guia', guideShow: 'Mostra-me', guideNext: 'Seguinte', guideLater: 'Fica para depois', guideRead: 'Percebi', guideEnd: 'Vamos a isto', guideBravo: 'Muito bem!',
  guideGone: 'Se precisares do guia, está no menu.',

  gd_mover: 'Olha à tua volta', gx_mover: 'Sou o mestre-de-obras. A terra é toda tua: vamos vê-la.', go_mover: 'Carrega no mapa e arrasta', go_mover_t: 'Arrasta o mapa com um dedo',
  gd_zoom: 'Chega-te mais perto', gx_zoom: 'De perto vês a gente a trabalhar. De longe escolhes melhor o sítio.', go_zoom: 'Roda a roda do rato', go_zoom_t: 'Junta ou afasta dois dedos',
  gd_lenhador: 'Constrói um Lenhador', gx_lenhador: 'Sem madeira nada se faz.',
  gd_obra: 'A obra já anda', gx_obra: 'A rua até à Câmara fez-se sozinha. Se te enganares num sítio, o botão ao lado do tempo desfaz.', go_obra: 'Com pressa? Põe o tempo a 2×', go_obra2: 'Espera que a obra acabe',
  gd_pedreira: 'Agora uma Pedreira', gx_pedreira: 'Tudo o que constróis custa madeira e pedra. Lá em cima vês quanto tens.',
  gd_casas: 'Faz duas Casas', gx_casas: 'Tens {p} pessoas e {h} lugares. Só vem mais gente se houver onde dormir.',
  gd_estrada: 'Desenha uma estrada', gx_estrada: 'As portas ligam-se sozinhas, mas as ruas também podem ser como tu quiseres. É de graça.', go_estrada: 'Carrega no chão e arrasta', go_estrada_t: 'Arrasta um dedo pelo chão',
  gd_pao: 'Pão para todos', gx_quinta: 'O pão começa na seara. Sem pão, a gente vai-se embora.', gx_moinho: 'O moinho faz do trigo farinha.', gx_padaria: 'E a padaria faz da farinha pão.',
  gd_castela: 'Castela fica ali ao lado', gx_castela: 'Este relógio diz quanto falta para a próxima incursão. Até lá, arranja tropa e uma torre.', gx_castelaMapa: 'No mapa pequeno vês por onde eles vêm.',
  gd_objetivos: 'O que fazer a seguir', gx_objetivos: 'Os objetivos dizem sempre o próximo passo. Carrega num deles e mostro-te o que construir.', gx_objetivos1: 'Já cumpriste {n}. Os objetivos dizem sempre o próximo passo: carrega num deles e mostro-te o que construir.',

  go_menu: 'Toca em Construir', go_tab: 'Abre o separador {t}', go_card: 'Escolhe o cartão {b}', go_place: 'Clica onde a seta aponta, ou onde quiseres', go_place_t: 'Toca onde a seta aponta, ou onde quiseres', go_confirm: 'Agora toca em Construir', go_drop: 'Primeiro larga o que tens na mão', go_wait: 'Falta {x}. Espera um pouco, ou põe o tempo a 2×'
};

export const en: Record<keyof typeof pt, string> = {
  howTo: 'How to play', guideStart: 'Start with the guide', guideKnow: 'I know how to play', guideAgain: 'See the guide again',
  guideWho: 'Master Vasco', guideN: '{n} of {of}', guideSkip: 'Skip the guide', guideShow: 'Show me', guideNext: 'Next', guideLater: 'Leave it for later', guideRead: 'Got it', guideEnd: 'Let’s go', guideBravo: 'Well done!',
  guideGone: 'If you need the guide, it is in the menu.',

  gd_mover: 'Look around', gx_mover: 'I am the master builder. All this land is yours, so let us see it.', go_mover: 'Hold the map and drag', go_mover_t: 'Drag the map with one finger',
  gd_zoom: 'Come closer', gx_zoom: 'Up close you see people at work. From afar it is easier to choose a place.', go_zoom: 'Turn the mouse wheel', go_zoom_t: 'Pinch with two fingers',
  gd_lenhador: 'Build a Woodcutter', gx_lenhador: 'Nothing gets built without wood.',
  gd_obra: 'Work has begun', gx_obra: 'The street to the town hall laid itself. If you pick the wrong place, the button next to the clock undoes it.', go_obra: 'In a hurry? Set time to 2×', go_obra2: 'Wait for the work to finish',
  gd_pedreira: 'Now a Quarry', gx_pedreira: 'Everything you build costs wood and stone. The top bar shows how much you have.',
  gd_casas: 'Build two Houses', gx_casas: 'You have {p} people and {h} places. More will only come if they have somewhere to sleep.',
  gd_estrada: 'Draw a road', gx_estrada: 'Doors connect by themselves, but the streets can also go where you want. They are free.', go_estrada: 'Hold the ground and drag', go_estrada_t: 'Drag one finger along the ground',
  gd_pao: 'Bread for everyone', gx_quinta: 'Bread starts in the field. Without bread, people leave.', gx_moinho: 'The mill turns wheat into flour.', gx_padaria: 'And the bakery turns flour into bread.',
  gd_castela: 'Castile is right next door', gx_castela: 'This clock shows how long until the next raid. By then, get some soldiers and a tower.', gx_castelaMapa: 'The small map shows where they come from.',
  gd_objetivos: 'What to do next', gx_objetivos: 'The goals always tell you the next step. Press one and I will show you what to build.', gx_objetivos1: 'You have already met {n}. The goals always tell you the next step: press one and I will show you what to build.',

  go_menu: 'Tap Build', go_tab: 'Open the {t} tab', go_card: 'Choose the {b} card', go_place: 'Click where the arrow points, or wherever you like', go_place_t: 'Tap where the arrow points, or wherever you like', go_confirm: 'Now tap Build', go_drop: 'First put down what you are holding', go_wait: 'You need {x} more. Wait a little, or set time to 2×'
};

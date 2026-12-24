// Um edifício por cada tipo de tropa, onde ela espera, o moinho que ajuda as padarias, e o prestígio e os níveis às claras.
export const pt = {
  b_tiro: 'Campo de tiro', d_tiro: 'Treina só besteiros (mais tarde arcabuzeiros e mosqueteiros): até 8, e mais se o melhorares.',
  b_cavalos: 'Cavalariça', d_cavalos: 'Treina só cavaleiros: até 8, e mais se a melhorares. São caros, mas os mais fortes em campo aberto.',
  campHave: '{n} de {of} lugares', campAuto: 'Treina sozinho, um de cada vez, enquanto houver lugar.', st_training: 'A treinar um soldado',
  sdAt_quartel: 'Ao pé do Quartel', sdAt_tiro: 'Ao pé do Campo de tiro', sdAt_cavalos: 'Ao pé da Cavalariça', sdAt_comenda: 'Ao pé da Comenda', sdAt_camara: 'Ao pé da Casa da Câmara', sdTown: 'No sítio da vila que escolheste', sdOut: 'Fora da vila, à espera',
  sd_move: 'Mandar para um sítio, ou contra eles', sd_back: 'Voltar para casa', sd_see: 'Ver onde estão', sds_move: 'Mandar', sds_back: 'Voltar', sds_see: 'Ver',
  sdPick: 'Mandar {c}', sdHint: 'Clica no sítio onde devem esperar.', sdTouch: 'Toca no sítio onde devem esperar.',
  sdStillTown: 'Aqui continuam a defender a vila', sdLeaves: 'Fora da vila, que fica com {n} de defesa',
  ev_standTown: '{w}: vão formar ali e continuam a defender a vila', ev_standOut: '{w}: vão esperar ali. A vila fica com {n} de defesa.', ev_standBack: '{w}: de volta à vila', ev_standLost: 'Perdeste os {c} que tinhas fora da vila. Os novos ficam em casa.',
  ev_recruitFirst: 'Já tens um {c}. Fica ao pé do edifício onde treinou e luta sozinho quando for preciso. Em Tropa podes mandá-lo para outro sítio.', ev_recruitAs: 'Novo {c}: já tens {n} {p}',
  w_garrisonUp: 'Já não cabe aqui mais ninguém. Melhora este edifício para ter mais lugares.', w_newCamp: 'Os teus quartéis estão cheios. Faz este edifício para teres também {c}: {b}.', w_counterOn: 'Os que lhes levam vantagem são os {c}, e o treino deles está parado.',
  millGives: 'As padarias trabalham {n}% mais depressa (até 2 por moinho)', st_mill: 'À espera das padarias', up_boost: 'padarias +{a}% → +{b}%', w_mill: 'Um moinho põe a padaria a trabalhar mais depressa.',
  levelIs: 'Nível', levelOf: '{n} de {of}',
  sdAll: 'Toda a tropa', sdThe: 'Os {c}', sdNow: 'Onde estão', sdHome: 'Toda na vila', sdSplit: 'Na vila {a}, fora {b}', sdFight: 'A lutar', sdAttack: 'A caminho deles', sdHintFoe: 'Clica num sítio para esperarem lá, ou nos inimigos para os atacar.', sdTouchFoe: 'Toca num sítio para esperarem lá, ou nos inimigos para os atacar.', sdCharge: 'Atacar', ev_charge: '{w}: ao ataque!', trNone: 'Ainda não tens soldados. Constrói um quartel.',
  sdOr: 'Ou escolhe no mapa onde devem esperar'
};
export const en: typeof pt = {
  b_tiro: 'Shooting range', d_tiro: 'Trains only crossbowmen (later arquebusiers and musketeers): up to 8, more once improved.',
  b_cavalos: 'Stable', d_cavalos: 'Trains only horsemen: up to 8, more once improved. They are expensive, but the strongest in the open field.',
  campHave: '{n} of {of} places', campAuto: 'It trains on its own, one at a time, while there is room.', st_training: 'Training a soldier',
  sdAt_quartel: 'Beside the Barracks', sdAt_tiro: 'Beside the Shooting range', sdAt_cavalos: 'Beside the Stable', sdAt_comenda: 'Beside the Commandery', sdAt_camara: 'Beside the Town hall', sdTown: 'At the place in town you chose', sdOut: 'Outside the town, waiting',
  sd_move: 'Send to a place, or against them', sd_back: 'Back home', sd_see: 'See where they are', sds_move: 'Send', sds_back: 'Return', sds_see: 'See',
  sdPick: 'Send {c}', sdHint: 'Click the place where they should wait.', sdTouch: 'Tap the place where they should wait.',
  sdStillTown: 'Here they still defend the town', sdLeaves: 'Outside the town, which keeps {n} defence',
  ev_standTown: '{w}: they will line up there and still defend the town', ev_standOut: '{w}: they will wait there. The town keeps {n} defence.', ev_standBack: '{w}: coming back to town', ev_standLost: 'You lost the {c} you had outside the town. New ones stay home.',
  ev_recruitFirst: 'You have a {c}. They wait beside the building that trained them and fight on their own when needed. In Troops you can send them elsewhere.', ev_recruitAs: 'New {c}: you now have {n} {p}',
  w_garrisonUp: 'There is no more room here. Improve this building to get more places.', w_newCamp: 'Your barracks are full. Build this one to get {c} as well: {b}.', w_counterOn: 'The {c} have the upper hand over them, and their training is stopped.',
  millGives: 'Bakeries work {n}% faster (up to 2 per mill)', st_mill: 'Waiting for the bakeries', up_boost: 'bakeries +{a}% → +{b}%', w_mill: 'A windmill makes the bakery work faster.',
  levelIs: 'Level', levelOf: '{n} of {of}',
  sdAll: 'All the troops', sdThe: 'The {c}', sdNow: 'Where they are', sdHome: 'All in town', sdSplit: 'In town {a}, outside {b}', sdFight: 'Fighting', sdAttack: 'On the way to them', sdHintFoe: 'Click a place to wait there, or the enemy to attack.', sdTouchFoe: 'Tap a place to wait there, or the enemy to attack.', sdCharge: 'Attack', ev_charge: '{w}: attack!', trNone: 'You have no soldiers yet. Build a barracks.',
  sdOr: 'Or choose on the map where they should wait'
};

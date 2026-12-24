// Um edifício por cada tipo de tropa, onde ela espera, o moinho que ajuda as padarias, e o prestígio e os níveis às claras.
export const pt = {
  b_tiro: 'Campo de tiro', d_tiro: 'Treina só besteiros (mais tarde arcabuzeiros e mosqueteiros): até 8, e mais se o melhorares.',
  b_cavalos: 'Cavalariça', d_cavalos: 'Treina só cavaleiros: até 8, e mais se a melhorares. São caros, mas os mais fortes em campo aberto.',
  campHave: '{n} de {of} lugares', campAuto: 'Treina sozinho, um de cada vez, enquanto houver lugar.', st_training: 'A treinar um soldado',
  sdTitle: 'Onde esperam', sdWhere: 'Onde esperam', sdAt_quartel: 'Ao pé do Quartel', sdAt_tiro: 'Ao pé do Campo de tiro', sdAt_cavalos: 'Ao pé da Cavalariça', sdAt_comenda: 'Ao pé da Comenda', sdAt_camara: 'Ao pé da Casa da Câmara', sdTown: 'No sítio da vila que escolheste', sdOut: 'Fora da vila, no sítio que escolheste',
  sd_move: 'Pôr noutro sítio', sd_back: 'Voltar para casa', sd_see: 'Ver onde estão', sds_move: 'Pôr noutro sítio', sds_back: 'Voltar', sds_see: 'Ver',
  sdPick: 'Onde esperam os {c}?', sdHint: 'Clica no mapa. Os que se treinarem depois também vão para lá.', sdTouch: 'Toca no mapa. Os que se treinarem depois também vão para lá.',
  sdStillTown: 'Aqui continuam a defender a vila', sdLeaves: 'Ficam fora da vila, que passa a ter {n} de defesa',
  ev_standTown: 'Os {c} vão formar ali, e continuam a defender a vila', ev_standOut: 'Os {c} vão guardar aquele sítio. Os novos também vão para lá.', ev_standBack: 'Os {c} voltam para a vila', ev_standLost: 'Perdeste os {c} que tinhas fora da vila. Os novos ficam em casa.',
  ev_recruitFirst: 'Já tens um {c}. Fica à espera ao pé do edifício onde treinou, e luta sozinho quando for preciso. Podes pôr este tipo de tropa noutro sítio.', ev_recruitAs: 'Novo {c}: já tens {n} {p}',
  w_garrisonUp: 'Já não cabe aqui mais ninguém. Melhora este edifício para ter mais lugares.', w_newCamp: 'Os teus quartéis estão cheios. Faz este edifício para teres também {c}: {b}.', w_counterOn: 'Os que lhes levam vantagem são os {c}, e o treino deles está parado.',
  millGives: 'As padarias trabalham {n}% mais depressa (até 2 por moinho)', st_mill: 'À espera das padarias', up_boost: 'padarias +{a}% → +{b}%', w_mill: 'Um moinho põe a padaria a trabalhar mais depressa.',
  levelIs: 'Nível', levelOf: '{n} de {of}'
};
export const en: typeof pt = {
  b_tiro: 'Shooting range', d_tiro: 'Trains only crossbowmen (later arquebusiers and musketeers): up to 8, more once improved.',
  b_cavalos: 'Stable', d_cavalos: 'Trains only horsemen: up to 8, more once improved. They are expensive, but the strongest in the open field.',
  campHave: '{n} of {of} places', campAuto: 'It trains on its own, one at a time, while there is room.', st_training: 'Training a soldier',
  sdTitle: 'Where they wait', sdWhere: 'Where they wait', sdAt_quartel: 'Beside the Barracks', sdAt_tiro: 'Beside the Shooting range', sdAt_cavalos: 'Beside the Stable', sdAt_comenda: 'Beside the Commandery', sdAt_camara: 'Beside the Town hall', sdTown: 'At the place in town you chose', sdOut: 'Outside the town, at the place you chose',
  sd_move: 'Move elsewhere', sd_back: 'Back home', sd_see: 'See where they are', sds_move: 'Move elsewhere', sds_back: 'Return', sds_see: 'See',
  sdPick: 'Where should the {c} wait?', sdHint: 'Click on the map. The ones you train later go there too.', sdTouch: 'Tap the map. The ones you train later go there too.',
  sdStillTown: 'Here they still defend the town', sdLeaves: 'They leave the town, which is left with {n} defence',
  ev_standTown: 'The {c} will line up there, and still defend the town', ev_standOut: 'The {c} will guard that place. New ones go there too.', ev_standBack: 'The {c} are coming back to town', ev_standLost: 'You lost the {c} you had outside the town. New ones stay home.',
  ev_recruitFirst: 'You have a {c}. They wait beside the building that trained them and fight on their own when needed. You can move this kind of soldier elsewhere.', ev_recruitAs: 'New {c}: you now have {n} {p}',
  w_garrisonUp: 'There is no more room here. Improve this building to get more places.', w_newCamp: 'Your barracks are full. Build this one to get {c} as well: {b}.', w_counterOn: 'The {c} have the upper hand over them, and their training is stopped.',
  millGives: 'Bakeries work {n}% faster (up to 2 per mill)', st_mill: 'Waiting for the bakeries', up_boost: 'bakeries +{a}% → +{b}%', w_mill: 'A windmill makes the bakery work faster.',
  levelIs: 'Level', levelOf: '{n} of {of}'
};

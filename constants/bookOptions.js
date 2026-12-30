// Labels are translated: `labelKey` points into locals/<lang>/translation.json
const toOptions = (group, values) =>
  values.map((value) => ({ value, labelKey: `${group}.${value}` }));

export const GENRE_OPTIONS = toOptions('genre', [
  'fantastique', 'classique', 'roman', 'policier', 'sf',
  'histoire', 'biographie', 'jeunesse', 'psychologie',
]);

export const STATE_OPTIONS = toOptions('state', ['neuf', 'bon_etat', 'acceptable']);

export const OFFER_OPTIONS = toOptions('offer', ['don', 'echange', 'vente']);

export const DELIVERY_OPTIONS = toOptions('delivery', ['mains_propres', 'poste']);

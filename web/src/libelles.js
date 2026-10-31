// Libellés français de l'interface. Les valeurs écrites dans le plan (plan.json) restent
// celles du format d'origine, en anglais ("ceiling", "north", "cool"…) : seuls les textes
// affichés sont traduits, pour que les plans restent compatibles avec l'app d'origine.

export const MODE_LABEL = { cool: 'Froid', heat: 'Chaud', dry: 'Déshum.', fan: 'Ventilation', auto: 'Auto' };
export const FAN_LABEL = { auto: 'Auto', low: 'Faible', medium: 'Moyenne', high: 'Forte', turbo: 'Turbo' };
export const SWING_LABEL = { swing: 'Balayage', l1: 'L1', l2: 'L2', l3: 'L3', l4: 'L4', l5: 'L5', off: 'Fixe' };

export const FLOOR_LABEL = { oak: 'Chêne', walnut: 'Noyer', tile: 'Carrelage', stone: 'Pierre' };
export const LIGHT_LABEL = {
  ceiling: 'Plafonnier', pendant: 'Suspension', spots: 'Spots', floor: 'Lampadaire', table: 'Lampe à poser', strip: 'Ruban LED',
};
export const WALL_LABEL = { north: 'Nord', east: 'Est', south: 'Sud', west: 'Ouest' };
export const OPENING_LABEL = { door: 'Porte', open: 'Passage ouvert', window: 'Fenêtre' };
export const SCENE_ICON_LABEL = {
  sun: 'Soleil', sofa: 'Canapé', film: 'Film', moon: 'Lune', door: 'Porte', table: 'Table', bed: 'Lit', tv: 'Télé', sparkles: 'Étincelles',
};
export const FURNITURE_LABEL = {
  sofa: 'Canapé', armchair: 'Fauteuil', coffeeTable: 'Table basse', rug: 'Tapis', tv: 'Télévision', sideboard: 'Buffet',
  diningSet: 'Table à manger', island: 'Îlot de cuisine', kitchen: 'Cuisine', fridge: 'Réfrigérateur', bed: 'Lit',
  nightstand: 'Table de chevet', dresser: 'Commode', plant: 'Plante', vanity: 'Meuble vasque', bathtub: 'Baignoire',
  toilet: 'Toilettes', desk: 'Bureau', wardrobe: 'Armoire', bookshelf: 'Bibliothèque',
};
export const CAPABILITY_LABEL = { brightness: 'variation', temp: 'température du blanc', color: 'couleur' };

/** Le libellé d'une valeur, ou la valeur elle-même quand elle n'est pas connue. */
export const label = (map, value) => map[value] ?? value;

/** Les options d'un menu déroulant : [valeur, libellé]. */
export const options = (map, values) => values.map((v) => [v, label(map, v)]);

/** 22.5 → "22,5" : la virgule décimale à la française. */
export const deci = (n, digits = 1) => Number(n).toFixed(digits).replace('.', ',');

/** 6.4 → "6,4" pour un nombre déjà arrondi. */
export const virgule = (n) => String(n).replace('.', ',');

/** "1 pièce", "3 pièces" (0 et 1 restent au singulier, comme en français). */
export const compte = (n, mot, pluriel = `${mot}s`) => `${n} ${n > 1 ? pluriel : mot}`;

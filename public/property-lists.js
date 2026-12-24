export const VIEWS = {
  matches: {
    accepts: ({ isActive, verdict }) => isActive && verdict === 'match',
    hint: 'Tous tes critères sont confirmés par l’annonce.',
    empty: 'Aucun bien ne correspond pour l’instant. Regarde aussi « À vérifier ».',
  },
  uncertain: {
    accepts: ({ isActive, verdict }) => isActive && verdict === 'uncertain',
    hint: 'L’annonce ne précise pas tout, souvent la terrasse ou le balcon.',
    empty: 'Aucune annonce incomplète.',
  },
  favorites: {
    accepts: ({ isFavorite }) => isFavorite,
    hint: 'Conservés même si l’annonce est retirée.',
    empty: 'Touche le cœur d’un bien pour le retrouver ici.',
  },
};

export const pricePerMeter = ({ price, surface }) => (price && surface ? Math.round(price / surface) : null);

const lastResort = (value) => value ?? Infinity;
const COMPARATORS = {
  recent: (a, b) => Date.parse(b.firstSeenAt) - Date.parse(a.firstSeenAt),
  price: (a, b) => lastResort(a.price) - lastResort(b.price),
  pricePerMeter: (a, b) => lastResort(pricePerMeter(a)) - lastResort(pricePerMeter(b)),
  surface: (a, b) => (b.surface ?? 0) - (a.surface ?? 0),
};

export function selectProperties(properties, view, sort) {
  return properties
    .filter(VIEWS[view].accepts)
    .sort((a, b) => COMPARATORS[sort](a.listing, b.listing) || a.listing.id - b.listing.id);
}

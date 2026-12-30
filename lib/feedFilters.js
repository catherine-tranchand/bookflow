// lib/feedFilters.js
// Turns the home screen's tab and filter buttons into a getBooks() query.

/** Only "nearby" is about a place: a wishlist book in another city must still show up. */
export const usesCity = (tab) => tab === 'nearby';

/** Gifts and swaps are always handed over in person, so the delivery filter means nothing there. */
export const usesDelivery = (offerType) => offerType !== 'don' && offerType !== 'echange';

export function feedQuery(tab, { offerType, delivery, city }) {
  const chosen = (value) => (value !== 'all' ? value : undefined);
  return {
    offerType: chosen(offerType),
    delivery: usesDelivery(offerType) ? chosen(delivery) : undefined,
    city: usesCity(tab) ? chosen(city) : undefined,
  };
}

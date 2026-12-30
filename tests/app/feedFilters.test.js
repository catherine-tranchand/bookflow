import { feedQuery } from '../../lib/feedFilters';

const filters = { offerType: 'all', delivery: 'all', city: 'Paris' };

test('the city only limits the "nearby" tab, never the wishlist', () => {
  expect(feedQuery('nearby', filters).city).toBe('Paris');
  expect(feedQuery('wishlist', filters).city).toBeUndefined();
  expect(feedQuery('all', filters).city).toBeUndefined();
});

test('the delivery filter is ignored for gifts and swaps', () => {
  expect(feedQuery('nearby', { ...filters, offerType: 'vente', delivery: 'poste' }))
    .toEqual({ offerType: 'vente', delivery: 'poste', city: 'Paris' });
  expect(feedQuery('nearby', { ...filters, offerType: 'don', delivery: 'poste' }).delivery).toBeUndefined();
});

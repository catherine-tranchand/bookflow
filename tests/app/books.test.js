// Offer rules and title normalisation.
import { addBook, getBooks, updateBook } from '../../lib/supabase';
import { addWishlistEntries, normalizeBook, setBookInWishlist } from '../../lib/wishlist';
import { invoke, mockReply, queries, reset } from './fakeSupabase';

jest.mock('@supabase/supabase-js', () => require('./fakeSupabase'));
beforeEach(() => { reset(); jest.spyOn(console, 'warn').mockImplementation(() => {}); });

test.each(['don', 'echange'])('%s: always in person and without a price', async (offerType) => {
  await addBook({ title: 'Идиот', offerType, delivery: 'poste', price: 10, userId: 'u1' });
  expect(queries[0].insert[0]).toMatchObject({ delivery: 'mains_propres', price: null });

  await updateBook('b1', { offer_type: offerType, delivery: 'poste', price: 10 }, 'u1');
  expect(queries[1].update[0]).toMatchObject({ delivery: 'mains_propres', price: null });
});

test('vente: keeps the chosen delivery and price', async () => {
  await addBook({ title: 'Идиот', offerType: 'vente', delivery: 'poste', price: 10, userId: 'u1' });
  expect(queries[0].insert[0]).toMatchObject({ delivery: 'poste', price: 10 });
});

test('searching the feed matches both alphabets and keeps the filters', async () => {
  mockReply({ data: [] });
  await getBooks({ search: 'Tolstoy', city: 'Paris' });
  expect(queries[0]).toMatchObject({ rpc: 'search_books', args: { p_query: 'Tolstoy' }, ilike: ['city', 'Paris'] });

  await getBooks({ search: '', city: 'Paris' });
  expect(queries[1]).toMatchObject({ table: 'books', ilike: ['city', 'Paris'] });
});

test('the wishlist keeps the original text when normalisation fails', async () => {
  invoke.mockResolvedValue({ error: new Error('offline') });
  mockReply({ data: [] });
  await addWishlistEntries('u1', ' voina i mir ');
  expect(queries[0].insert[0]).toEqual([
    { user_id: 'u1', raw_text: 'voina i mir', title: 'voina i mir', author: null, canonical: 'voina i mir' },
  ]);
});

test('a published book gets its canonical title', async () => {
  invoke.mockResolvedValue({ data: { entries: [{ canonical: 'Идиот Достоевский' }] } });
  await normalizeBook('b1', 'Idiot', 'Dostoevsky');
  expect(queries[0]).toMatchObject({ table: 'books', update: [{ canonical: 'Идиот Достоевский' }], eq: ['id', 'b1'] });
});

test.each([
  ['fails', { error: new Error('offline') }],
  ['is degraded', { data: { degraded: true, entries: [{ canonical: 'Idiot' }] } }],
])('publishing is unaffected when normalisation %s', async (_, reply) => {
  invoke.mockResolvedValue(reply);
  await expect(normalizeBook('b1', 'Idiot')).resolves.toBeUndefined();
  expect(queries).toHaveLength(0);
});

test('hearting a book twice is not an error, other failures are', async () => {
  mockReply({ error: { code: '23505' } });
  await expect(setBookInWishlist('u1', { id: 'b1', title: 'Идиот' }, true)).resolves.toBeUndefined();
  mockReply({ error: { code: '42501' } });
  await expect(setBookInWishlist('u1', { id: 'b1', title: 'Идиот' }, true)).rejects.toMatchObject({ code: '42501' });
});

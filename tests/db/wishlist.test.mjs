// Wishlist matching (match_wishlist) and hearted books.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newUser, newBook, cleanUp } from './helpers.mjs';

let owner, reader;
before(async () => { [owner, reader] = [await newUser('owner'), await newUser('reader')]; });
after(cleanUp);

const wish = async (who, fields) => {
  const { error } = await who.client.from('wishlist_items').insert({ user_id: who.id, ...fields });
  return error;
};
const matchFor = async (who, book) => {
  const { data, error } = await who.client.rpc('match_wishlist', { p_threshold: 0.42, p_limit: 40 });
  assert.equal(error, null);
  return data.find((m) => m.book_id === book.id);
};

test('a title typed in Latin letters matches the Cyrillic book', async () => {
  const book = await newBook(owner, { title: 'Война и мир' });
  assert.equal(await matchFor(reader, book), undefined);
  assert.equal(await wish(reader, { raw_text: 'voina i mir' }), null);
  assert.ok((await matchFor(reader, book)).score > 0.42);
});

test('an unrelated book does not match', async () => {
  const book = await newBook(owner, { title: 'Преступление и наказание' });
  assert.equal(await matchFor(reader, book), undefined);
});

test('a canonical title makes a French title match', async () => {
  const book = await newBook(owner, { title: 'Le Maître et Marguerite' });
  assert.equal(await wish(reader, { raw_text: 'Мастер и Маргарита' }), null);
  assert.equal(await matchFor(reader, book), undefined);
  await owner.client.from('books').update({ canonical: 'Мастер и Маргарита Булгаков' }).eq('id', book.id);
  assert.ok(await matchFor(reader, book));
});

test('a hearted book always matches, and can only be hearted once', async () => {
  const book = await newBook(owner, { title: '1984' });
  assert.equal(await wish(reader, { raw_text: book.title, book_id: book.id }), null);
  assert.equal((await matchFor(reader, book)).score, 1);
  assert.equal((await wish(reader, { raw_text: book.title, book_id: book.id })).code, '23505');
});

test('a hearted book stays on the list as a title when it is deleted', async () => {
  const book = await newBook(owner, { title: 'Обломов' });
  await wish(reader, { raw_text: book.title, book_id: book.id });
  await owner.client.from('books').delete().eq('id', book.id);
  const { data } = await reader.client.from('wishlist_items').select('book_id').eq('raw_text', 'Обломов');
  assert.deepEqual(data, [{ book_id: null }]);
});

test("a user's own books are never suggested", async () => {
  const book = await newBook(reader, { title: 'Война и мир' });
  await wish(reader, { raw_text: 'Война и мир' });
  assert.equal(await matchFor(reader, book), undefined);
});

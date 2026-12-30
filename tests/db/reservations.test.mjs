// Reservation flow: request → owner accepts → both confirm the handover.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { anon, newUser, newBook, cleanUp } from './helpers.mjs';

let owner, requester;
const createBook = (fields) => newBook(owner, fields);
const rpc = (who, fn, args) => who.client.rpc(fn, args);
const bookStatus = async (bookId) =>
  (await owner.client.from('books').select('status').eq('id', bookId).single()).data?.status;

before(async () => {
  [owner, requester] = [await newUser('owner'), await newUser('requester')];
});
after(cleanUp);

describe('reservation rules', () => {
  test('an owner cannot reserve their own book', async () => {
    const book = await createBook();
    const { error } = await rpc(owner, 'request_reservation', { p_book_id: book.id });
    assert.ok(error, 'expected an error');
    assert.match(error.message, /propre livre/);
  });

  test('a guest (no session) cannot reserve', async () => {
    const book = await createBook();
    const { error } = await anon.rpc('request_reservation', { p_book_id: book.id });
    assert.ok(error, 'expected an error');
  });

  test('only one live reservation per book', async () => {
    const book = await createBook();
    const first = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    assert.equal(first.error, null);
    assert.equal(first.data.status, 'pending');

    const second = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    assert.ok(second.error, 'second request should be refused');
  });

  test('only the owner can accept, and accepting reserves the book', async () => {
    const book = await createBook();
    const { data: r } = await rpc(requester, 'request_reservation', { p_book_id: book.id });

    const byRequester = await rpc(requester, 'respond_reservation', { p_reservation_id: r.id, p_accept: true });
    assert.ok(byRequester.error, 'requester must not be able to accept');
    assert.equal(await bookStatus(book.id), 'available');

    const byOwner = await rpc(owner, 'respond_reservation', { p_reservation_id: r.id, p_accept: true });
    assert.equal(byOwner.error, null);
    assert.equal(byOwner.data.status, 'accepted');
    assert.equal(await bookStatus(book.id), 'reserved');
  });

  test('a declined request leaves the book available', async () => {
    const book = await createBook();
    const { data: r } = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    const { data } = await rpc(owner, 'respond_reservation', { p_reservation_id: r.id, p_accept: false });
    assert.equal(data.status, 'declined');
    assert.equal(await bookStatus(book.id), 'available');
  });

  test('handover completes only after both confirmations', async () => {
    const book = await createBook();
    const { data: r } = await rpc(requester, 'request_reservation', { p_book_id: book.id });

    const tooEarly = await rpc(owner, 'confirm_handover', { p_reservation_id: r.id });
    assert.ok(tooEarly.error, 'cannot confirm before the request is accepted');

    await rpc(owner, 'respond_reservation', { p_reservation_id: r.id, p_accept: true });

    const one = await rpc(owner, 'confirm_handover', { p_reservation_id: r.id });
    assert.equal(one.data.status, 'accepted');
    assert.equal(await bookStatus(book.id), 'reserved');

    const both = await rpc(requester, 'confirm_handover', { p_reservation_id: r.id });
    assert.equal(both.data.status, 'completed');
    assert.equal(await bookStatus(book.id), 'given');
  });

  test('cancelling an accepted reservation makes the book available again', async () => {
    const book = await createBook();
    const { data: r } = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    await rpc(owner, 'respond_reservation', { p_reservation_id: r.id, p_accept: true });

    const { data, error } = await rpc(requester, 'cancel_reservation', { p_reservation_id: r.id });
    assert.equal(error, null);
    assert.equal(data.status, 'cancelled');
    assert.equal(await bookStatus(book.id), 'available');

    const again = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    assert.equal(again.error, null, 'the book can be reserved again after a cancellation');
  });

  test('a completed sale marks the book as sold', async () => {
    const book = await createBook({ offer_type: 'vente', price: 5 });
    const { data: r } = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    await rpc(owner, 'respond_reservation', { p_reservation_id: r.id, p_accept: true });
    await rpc(requester, 'confirm_handover', { p_reservation_id: r.id });
    await rpc(owner, 'confirm_handover', { p_reservation_id: r.id });
    assert.equal(await bookStatus(book.id), 'sold');

    const late = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    assert.ok(late.error, 'a sold book cannot be reserved');
  });

  test("only the participants can see a reservation or act on it", async () => {
    const stranger = await newUser('stranger');
    const book = await createBook();
    const { data: r } = await rpc(requester, 'request_reservation', { p_book_id: book.id });
    await rpc(owner, 'respond_reservation', { p_reservation_id: r.id, p_accept: true });
    for (const fn of ['cancel_reservation', 'confirm_handover']) {
      assert.ok((await rpc(stranger, fn, { p_reservation_id: r.id })).error, fn);
    }
    const visibleTo = async (who) =>
      (await who.client.from('reservations').select('id').eq('id', r.id)).data;
    assert.deepEqual(await visibleTo(stranger), []);
    for (const participant of [owner, requester]) {
      assert.deepEqual(await visibleTo(participant), [{ id: r.id }]);
    }
  });
});

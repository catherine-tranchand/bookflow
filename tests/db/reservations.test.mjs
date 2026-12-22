// Database tests for the reservation flow and the main access rules (RLS).
// They run against your real Supabase project with two test accounts and clean up after themselves.
//
// Setup (once):
//   1. Supabase → Authentication → Users → Add user, twice, with "Auto Confirm User" ticked.
//   2. Put their credentials in .env.test.local (ignored by git):
//        TEST_OWNER_EMAIL=...      TEST_OWNER_PASSWORD=...
//        TEST_REQUESTER_EMAIL=...  TEST_REQUESTER_PASSWORD=...
//   3. Each test user needs a row in public.users: sign in once in the app with each account.
// Run:  npm run test:db

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const required = ['TEST_OWNER_EMAIL', 'TEST_OWNER_PASSWORD', 'TEST_REQUESTER_EMAIL', 'TEST_REQUESTER_PASSWORD'];
const missing = [!URL && 'EXPO_PUBLIC_SUPABASE_URL', !ANON_KEY && 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  ...required.filter((k) => !process.env[k])].filter(Boolean);
if (missing.length) {
  console.error(`Missing env vars: ${missing.join(', ')} (see the header of this file)`);
  process.exit(1);
}

const newClient = () => createClient(URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function signedIn(email, password) {
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return { client, id: data.user.id };
}

const owner = {};
const requester = {};
const anon = newClient();
const createdBooks = [];

async function createBook(title = 'BookFlow test book') {
  const { data, error } = await owner.client.from('books').insert({
    title, author: 'Test Author', genre: 'classique', state: 'bon_etat',
    offer_type: 'don', delivery: 'mains_propres', city: 'Paris', creator_id: owner.id,
  }).select().single();
  if (error) throw new Error(`Could not create test book: ${error.message}`);
  createdBooks.push(data.id);
  return data;
}

const rpc = (who, fn, args) => who.client.rpc(fn, args);
const bookStatus = async (bookId) =>
  (await owner.client.from('books').select('status').eq('id', bookId).single()).data?.status;

before(async () => {
  Object.assign(owner, await signedIn(process.env.TEST_OWNER_EMAIL, process.env.TEST_OWNER_PASSWORD));
  Object.assign(requester, await signedIn(process.env.TEST_REQUESTER_EMAIL, process.env.TEST_REQUESTER_PASSWORD));
});

after(async () => {
  // Deleting the books also deletes their reservations (on delete cascade)
  if (createdBooks.length) await owner.client.from('books').delete().in('id', createdBooks);
});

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
});

describe('access rules (RLS)', () => {
  test('reservations cannot be written directly, only through the functions', async () => {
    const book = await createBook();
    const { error } = await requester.client.from('reservations').insert({
      book_id: book.id, requester_id: requester.id, owner_id: owner.id, status: 'accepted',
    });
    assert.ok(error, 'direct insert must be refused');
  });

  test("a user cannot change someone else's book", async () => {
    const book = await createBook();
    const { data } = await requester.client.from('books')
      .update({ status: 'given', title: 'hacked' }).eq('id', book.id).select();
    assert.equal(data?.length ?? 0, 0, 'no row should be updated');
    const { data: check } = await owner.client.from('books').select('title').eq('id', book.id).single();
    assert.equal(check.title, 'BookFlow test book');
  });

  test('guests cannot read reservations or messages', async () => {
    const r = await anon.from('reservations').select('id').limit(1);
    assert.equal(r.data?.length ?? 0, 0);
    const m = await anon.from('messages').select('id').limit(1);
    assert.equal(m.data?.length ?? 0, 0);
  });

  test('guests cannot read user emails', async () => {
    const { error } = await anon.from('users').select('email').limit(1);
    assert.ok(error, 'reading email as a guest must be refused');
  });

  test('guests can still browse books', async () => {
    const { error } = await anon.from('books').select('id, title').limit(1);
    assert.equal(error, null);
  });
});

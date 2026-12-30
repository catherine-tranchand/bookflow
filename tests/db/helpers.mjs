// Shared setup for the database tests: throwaway users and books in the local Supabase.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const { TEST_SUPABASE_URL: URL_, TEST_SUPABASE_ANON_KEY: ANON, TEST_SUPABASE_SERVICE_KEY: SERVICE } = process.env;
if (!URL_ || !ANON || !SERVICE) throw new Error('Run these tests with: npm run test:db');
// These tests create and delete users: never let them near the real project
if (!['127.0.0.1', 'localhost'].includes(new URL(URL_).hostname)) {
  throw new Error(`Refusing to run against ${URL_}: the database tests are for a local Supabase only`);
}

const client = (key) => createClient(URL_, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = client(SERVICE);
const userIds = [];

export const anon = client(ANON);

/** Like the app: an auth account, then its own users row. */
export async function newUser(name) {
  const email = `${name}-${randomUUID()}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const user = { id: data.user.id, email, client: client(ANON) };
  userIds.push(user.id);

  const signIn = await user.client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const profile = await user.client.from('users').insert({ id: user.id, username: name, email });
  if (profile.error) throw profile.error;
  return user;
}

export async function newBook(owner, fields = {}) {
  const { data, error } = await owner.client.from('books').insert({
    title: 'BookFlow test book', author: 'Test Author', genre: 'classique', state: 'bon_etat',
    offer_type: 'don', delivery: 'mains_propres', city: 'Paris', creator_id: owner.id, ...fields,
  }).select().single();
  if (error) throw error;
  return data;
}

export async function newConversation(buyer, seller, book) {
  const { data, error } = await buyer.client.from('conversations')
    .insert({ book_id: book.id, buyer_id: buyer.id, seller_id: seller.id }).select().single();
  if (error) throw error;
  return data;
}

/** Deleting an account also deletes its profile, books, messages and reservations. */
export async function cleanUp() {
  for (const id of userIds) await admin.auth.admin.deleteUser(id);
}

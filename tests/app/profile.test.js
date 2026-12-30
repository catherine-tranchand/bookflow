// First login: the users row is created or completed from the choices made as a guest.
import { ensureProfile } from '../../lib/supabase';
import { mockReply, queries, reset } from './fakeSupabase';

jest.mock('@supabase/supabase-js', () => require('./fakeSupabase'));

const authUser = { id: 'u1', email: 'anna@example.com', user_metadata: {} };
beforeEach(reset);

const createdWith = async (user, prefs) => {
  mockReply({ data: null }, { data: { id: 'u1' } });
  await ensureProfile(user, prefs);
  return queries[1].insert[0];
};

test('a new profile gets the guest language and city', async () => {
  expect(await createdWith(authUser, { username: 'Anna', language: 'ru', city: 'Lyon' }))
    .toMatchObject({ id: 'u1', username: 'Anna', language: 'ru', city: 'Lyon' });
});

test('the username chosen before confirming the email is kept', async () => {
  const confirmed = { ...authUser, user_metadata: { username: 'Anna', full_name: 'Anna K.' } };
  expect((await createdWith(confirmed, {})).username).toBe('Anna');
});

test('without a chosen username, the Google name is used, then the start of the email', async () => {
  expect((await createdWith({ ...authUser, user_metadata: { full_name: 'Anna K.' } }, {})).username).toBe('Anna K.');
  reset();
  expect((await createdWith(authUser, {})).username).toBe('anna');
});

test('guest choices fill empty fields but never overwrite the profile', async () => {
  mockReply({ data: { id: 'u1', language: 'fr', city: null } }, { data: { id: 'u1' } });
  await ensureProfile(authUser, { language: 'ru', city: 'Nice' });
  expect(queries[1].update[0]).toEqual({ city: 'Nice' });
});

test('the profile query never asks for the email column', async () => {
  mockReply({ data: { id: 'u1', language: 'fr', city: 'Nice' } });
  const profile = await ensureProfile(authUser);
  expect(queries[0].select[0]).not.toMatch(/email|\*/);
  expect(profile.email).toBe('anna@example.com'); // from the session instead
});

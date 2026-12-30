// Every error raised by the reservation functions is shown in the user's language.
import { readFileSync } from 'fs';
import i18n from '../../lib/i18n';
import { cancelReservation } from '../../lib/reservations';
import { mockReply, reset } from './fakeSupabase';

jest.mock('@supabase/supabase-js', () => require('./fakeSupabase'));

const sql = readFileSync('supabase/migrations/20261222_reservations.sql', 'utf8');
const messages = [...new Set([...sql.matchAll(/raise exception '((?:[^']|'')+)'/g)].map((m) => m[1].replace(/''/g, "'")))];

beforeEach(async () => { reset(); await i18n.changeLanguage('en'); });

test('the migration still raises the messages we look for', () => {
  expect(messages.length).toBeGreaterThan(5);
});

test.each(messages)('"%s" is translated', async (message) => {
  mockReply({ error: { message } });
  const error = await cancelReservation('r1').catch((e) => e);
  const translations = Object.values(i18n.getResourceBundle('en', 'translation').dbError);
  expect(translations).toContain(error.message);
});

test('an unknown error is shown as it is', async () => {
  mockReply({ error: { message: 'connection lost' } });
  await expect(cancelReservation('r1')).rejects.toThrow('connection lost');
});

// The normalize-book Edge Function, with Deno, Supabase Auth and Claude replaced by fakes.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

let handler, claudeCalls, claudeReply;
globalThis.Deno = {
  env: { get: (name) => (name === 'SUPABASE_URL' ? 'http://supabase.test' : `test-${name}`) },
  serve: (fn) => { handler = fn; },
};
globalThis.fetch = async (url, { headers }) => {
  if (String(url) === 'http://supabase.test/auth/v1/user') {
    return new Response('{}', { status: headers.Authorization === 'Bearer user' ? 200 : 401 });
  }
  claudeCalls += 1;
  return claudeReply();
};
console.error = () => {}; // the function logs the failures we provoke
await import('../../supabase/functions/normalize-book/index.ts');

const says = (text) => () => Response.json({ content: [{ type: 'text', text }] });
const two = '[{"title":"Идиот","author":"Достоевский","canonical":"Идиот Достоевский"},{"title":"Обломов","author":null,"canonical":"Обломов"}]';

async function call(body, token = 'user') {
  const res = await handler(new Request('http://fn.test', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  }));
  return { status: res.status, ...(await res.json()) };
}

beforeEach(() => { claudeCalls = 0; claudeReply = says(two); });

test('callers who are not signed in are refused before Claude is called', async () => {
  for (const token of [null, 'public-anon-key']) {
    assert.equal((await call({ raw: 'idiot' }, token)).status, 401);
  }
  assert.equal(claudeCalls, 0);
});

test('missing, blank or oversized text is refused before Claude is called', async () => {
  for (const raw of [undefined, 42, '   ', 'x'.repeat(501)]) {
    assert.equal((await call({ raw })).status, 400);
  }
  assert.equal(claudeCalls, 0);
});

test('a wishlist returns every book, a single book only the first', async () => {
  assert.equal((await call({ raw: 'idiot, oblomov' })).entries.length, 2);
  const { entries } = await call({ raw: 'idiot', mode: 'book' });
  assert.deepEqual(entries, [{ title: 'Идиот', author: 'Достоевский', canonical: 'Идиот Достоевский' }]);
});

test('a reply wrapped in a Markdown code block is still read', async () => {
  claudeReply = says('```json\n' + two + '\n```');
  assert.equal((await call({ raw: 'idiot' })).entries[0].title, 'Идиот');
});

test('when Claude is unavailable, the original text comes back marked as degraded', async () => {
  claudeReply = () => new Response('overloaded', { status: 529 });
  const { status, entries, degraded } = await call({ raw: ' idiot ' });
  assert.equal(status, 200);
  assert.equal(degraded, true);
  assert.deepEqual(entries, [{ title: 'idiot', author: null, canonical: 'idiot' }]);
});

test('when the reply is not JSON, the original text comes back', async () => {
  claudeReply = says('Je ne sais pas');
  assert.equal((await call({ raw: 'idiot' })).entries[0].canonical, 'idiot');
});

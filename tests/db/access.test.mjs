// Who can read and change what (row-level security and column permissions).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { anon, newUser, newBook, newConversation, cleanUp } from './helpers.mjs';

let owner, reader, stranger, book, conversation;

before(async () => {
  [owner, reader, stranger] = [await newUser('owner'), await newUser('reader'), await newUser('stranger')];
  book = await newBook(owner);
  conversation = await newConversation(reader, owner, book);
  const { error } = await reader.client.from('messages')
    .insert({ conversation_id: conversation.id, sender_id: reader.id, content: 'Bonjour' });
  assert.equal(error, null);
});
after(cleanUp);

test('nobody can read user emails, signed in or not', async () => {
  for (const db of [anon, reader.client]) {
    assert.ok((await db.from('users').select('email').limit(1)).error);
    assert.ok((await db.from('users').select('*').limit(1)).error);
  }
});

test('guests can browse books and see who offers them', async () => {
  const { data, error } = await anon.from('books')
    .select('id, creator:users(id, username, avatar, city)').eq('id', book.id).single();
  assert.equal(error, null);
  assert.equal(data.creator.username, 'owner');
});

test('guests and strangers cannot read a conversation', async () => {
  for (const db of [anon, stranger.client]) {
    assert.deepEqual((await db.from('messages').select('id').eq('conversation_id', conversation.id)).data, []);
    assert.deepEqual((await db.from('conversations').select('id').eq('id', conversation.id)).data, []);
  }
});

test('both participants see the message and the conversation preview', async () => {
  for (const { client } of [owner, reader]) {
    const { data } = await client.from('messages').select('content').eq('conversation_id', conversation.id);
    assert.deepEqual(data, [{ content: 'Bonjour' }]);
    const preview = await client.from('conversations').select('last_message').eq('id', conversation.id).single();
    assert.equal(preview.data.last_message, 'Bonjour');
  }
});

test('strangers cannot write in a conversation, and nobody can write as someone else', async () => {
  const send = (who, sender) => who.client.from('messages')
    .insert({ conversation_id: conversation.id, sender_id: sender.id, content: 'x' });
  assert.ok((await send(stranger, stranger)).error);
  assert.ok((await send(owner, reader)).error);
});

test('the recipient can mark a message as read but not rewrite it', async () => {
  const messages = () => owner.client.from('messages');
  assert.ok((await messages().update({ content: 'hacked' }).eq('conversation_id', conversation.id)).error);
  const read = await messages().update({ read_at: new Date().toISOString() })
    .eq('conversation_id', conversation.id).select('read_at');
  assert.equal(read.data?.length, 1);
});

test("a user cannot change or delete someone else's book or profile", async () => {
  const db = stranger.client;
  assert.deepEqual((await db.from('books').update({ title: 'hacked' }).eq('id', book.id).select('id')).data, []);
  assert.deepEqual((await db.from('books').delete().eq('id', book.id).select('id')).data, []);
  assert.deepEqual((await db.from('users').update({ bio: 'hacked' }).eq('id', owner.id).select('id')).data, []);
});

test('a user cannot publish a book as someone else', async () => {
  assert.ok((await stranger.client.from('books').insert({ title: 'x', creator_id: owner.id })).error);
});

test('reservations cannot be written directly, only through the functions', async () => {
  const { error } = await reader.client.from('reservations').insert({
    book_id: book.id, requester_id: reader.id, owner_id: owner.id, status: 'accepted',
  });
  assert.ok(error);
});

test('a wishlist is private', async () => {
  const item = { user_id: reader.id, raw_text: 'Идиот' };
  assert.equal((await reader.client.from('wishlist_items').insert(item)).error, null);
  assert.deepEqual((await stranger.client.from('wishlist_items').select('id').eq('user_id', reader.id)).data, []);
  assert.ok((await stranger.client.from('wishlist_items').insert(item)).error);
});

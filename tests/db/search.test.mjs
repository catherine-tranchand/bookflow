// search_books: title or author, in Cyrillic or Latin letters.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { anon, newUser, newBook, cleanUp } from './helpers.mjs';

let owner;
const titles = new Map();

before(async () => {
  owner = await newUser('owner');
  for (const [title, author, fields] of [
    ['Анна Каренина', 'Лев Толстой'],
    ['Преступление и наказание', 'Фёдор Достоевский'],
    ['Трудно быть богом', 'Аркадий Стругацкий'],
    ['Вишнёвый сад', 'Антон Чехов'],
    ['Евгений Онегин', 'Александр Пушкин'],
    ['1984', 'George Orwell'],
    ['Мёртвые души', 'Николай Гоголь', { status: 'given' }],
  ]) titles.set((await newBook(owner, { title, author, ...fields })).id, title);
});
after(cleanUp);

// Only this file's books: other test files run at the same time
const search = async (text) => {
  const { data, error } = await anon.rpc('search_books', { p_query: text })
    .select('id, creator:users(username)');
  assert.equal(error, null);
  return data.filter((b) => titles.has(b.id)).map((b) => titles.get(b.id));
};

for (const [text, expected] of [
  ['Tolstoy', 'Анна Каренина'], ['tolstoi', 'Анна Каренина'], ['Tolstoï', 'Анна Каренина'],
  ['Толстой', 'Анна Каренина'], ['толст', 'Анна Каренина'], ['Tolstoy Lev', 'Анна Каренина'],
  ['anna karenina', 'Анна Каренина'], ['karenina tolstoy', 'Анна Каренина'],
  ['Dostoevsky', 'Преступление и наказание'], ['Dostoyevsky', 'Преступление и наказание'],
  ['Dostoïevski', 'Преступление и наказание'], ['Strugatsky', 'Трудно быть богом'],
  ['Chekhov', 'Вишнёвый сад'], ['Tchekhov', 'Вишнёвый сад'],
  ['Pushkin', 'Евгений Онегин'], ['Pouchkine', 'Евгений Онегин'],
  ['1984', '1984'], ['orwell', '1984'],
]) {
  test(`"${text}" finds "${expected}" and nothing else`, async () => {
    assert.deepEqual(await search(text), [expected]);
  });
}

test('unrelated words, symbols and blank text find nothing', async () => {
  for (const text of ['Hemingway', 'Tolstoy Hemingway', '%', '"\\', '   ']) {
    assert.deepEqual(await search(text), [], text);
  }
});

test('books already given away are not found', async () => {
  assert.deepEqual(await search('Gogol'), []);
});

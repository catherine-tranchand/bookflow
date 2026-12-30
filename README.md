# BookFlow 📚

[![Tests](https://github.com/catherine-tranchand/bookflow/actions/workflows/tests.yml/badge.svg)](https://github.com/catherine-tranchand/bookflow/actions/workflows/tests.yml)

A mobile app for giving away, swapping and selling physical books in Russian, made for the Russian-speaking community in France.

**Status:** in development, not yet released.

<!-- Screenshots: add 3 or 4 images to docs/screenshots/ (feed, book page, reservation, chat), then uncomment:
<p>
  <img src="docs/screenshots/home.png" width="200" alt="Book feed with filters" />
  <img src="docs/screenshots/book.png" width="200" alt="Book page" />
  <img src="docs/screenshots/reservation.png" width="200" alt="Reservation request" />
  <img src="docs/screenshots/chat.png" width="200" alt="Chat between two readers" />
</p>
-->

## Features

- **Browse without an account.** Guests choose a language and a city, then filter books by offer and delivery type.
- **Search in either alphabet.** Titles and authors match in Cyrillic or Latin letters.
- **Publish a book** as a gift, a swap or a sale, with title suggestions from Google Books and Open Library.
- **Reserve a book.** The owner accepts or declines, and both people confirm the handover.
- **Chat in real time** about each book, with unread badges.
- **Wishlist matching.** Type "voina i mir" and the app looks for «Война и мир».
- **Three interface languages:** French, English and Russian.

Payment and delivery tracking are not built yet.

## Tech stack

| Area | Tools |
| --- | --- |
| App | React Native, Expo, Expo Router, NativeWind, i18next |
| Backend | Supabase: Auth, Postgres, Storage, Realtime, Edge Functions |
| AI | Claude Haiku, to normalise book titles |
| Tests | Jest, Node test runner, GitHub Actions |

## How it works

There is no custom API server: the app talks directly to Supabase, so access rules live in the database.

- **Reservations go through Postgres functions.** The app cannot write to the `reservations` table, so a modified client cannot skip a step. A book can have only one active request at a time.
- **Title matching uses an LLM, with a fallback.** Readers type titles in Cyrillic, transliterated or translated. An Edge Function asks Claude for the Cyrillic title and author. If the call fails, the original text is used.
- **Emails stay private.** Other users and guests cannot read them.

More detail in [docs/architecture.md](docs/architecture.md).

## Getting started

You need Node.js, a Supabase project, and Xcode or Android Studio. Google sign-in uses native code, so the app needs a development build rather than Expo Go.

```bash
git clone https://github.com/catherine-tranchand/bookflow.git
cd bookflow
npm install
```

Create a `.env` file:

```bash
EXPO_PUBLIC_SUPABASE_URL=your-project-url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY=your-google-books-key
```

The database schema is in `supabase/migrations/`. The `normalize-book` Edge Function also needs an `ANTHROPIC_API_KEY` secret, set in Supabase and never in the app.

Build and run the app:

```bash
npm run ios      # or: npm run android
```

## Tests

```bash
npm test             # app logic, Edge Function and translations
npm run db:start     # start a local Supabase (needs Docker and the Supabase CLI)
npm run test:db      # access rules, reservations, search and wishlist
```

GitHub Actions runs all of them and builds the iOS bundle on every pull request. See [docs/test-plan.md](docs/test-plan.md) for what is covered and what is still to do.

## Author

Designed and built by [Catherine Tranchand](https://github.com/catherine-tranchand).

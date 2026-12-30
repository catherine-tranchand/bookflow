# BookFlow architecture

BookFlow is a React Native app for giving away, swapping and selling physical books in Russian. It is built with Expo and Expo Router, and styled with Tailwind through NativeWind.

There is no custom API server. The app talks directly to Supabase, which provides authentication, the Postgres database, file storage, realtime events and one Edge Function. Access rules therefore live in the database, not in the app.

## Overview

```mermaid
flowchart TD
  screens["app/ (screens)"] --> components["components/"]
  screens --> context["context/GlobalProvider.js"]
  screens --> hooks["hooks/"]
  screens --> lib["lib/ (data access)"]
  components --> lib
  context --> lib
  hooks --> lib
  lib --> db["Supabase: Auth, Postgres, Storage, Realtime"]
  lib --> fn["Edge Function: normalize-book"]
  fn --> claude["Claude Haiku"]
  components --> catalogues["Google Books, Open Library"]
```

Screens normally go through `lib/`. The exceptions, which use the Supabase client directly, are email sign-in and sign-up, and the realtime subscriptions in the chat, the conversation list and `useUnreadCount`.

## Directories

| Path | Contents |
| --- | --- |
| `app/` | Screens. The file path is the route. |
| `components/` | Shared UI, such as `BookCard`, `ReservationPanel` and `AutocompleteField` |
| `constants/` | Cities, genres, book conditions, offer and delivery types |
| `context/` | `GlobalProvider`: session, profile, language and city |
| `hooks/` | Login gating and the unread message count |
| `lib/` | All data access, one file per topic |
| `supabase/` | SQL migrations and the Edge Function |
| `locals/` | Interface text in French, English and Russian |
| `tests/` | Automated tests, see [test-plan.md](test-plan.md) |

### Routes

| Route | Screen | Guests |
| --- | --- | --- |
| `/` | Language choice, skipped once language and city are set | Yes |
| `/(auth)/cityselection` | City choice | Yes |
| `/(auth)/sign-in`, `/(auth)/sign-up` | Email or Google login | Yes |
| `/(auth)/genreselection` | Favourite genres, after login | No |
| `/home` | Book feed with filters and search | Yes |
| `/search` | Search by title or author, in every city | Yes |
| `/messages`, `/addbook`, `/profile` | Main tabs | Sent to sign-up |
| `/book/[id]` | Book details, editing and reservation | Sent to sign-up |
| `/chat/[conversationId]` | Conversation about one book | No |
| `/my-books` | The user's own books | No |

### Data access

| File | Responsibility |
| --- | --- |
| `lib/supabase.js` | Supabase client, profiles, books, book search, image uploads |
| `lib/chat.js` | Conversations, messages, read status |
| `lib/reservations.js` | Reservation requests, answers and handover |
| `lib/wishlist.js` | Wishlist, matching and title normalisation |
| `lib/googleAuth.js` | Google sign-in |
| `lib/guestPrefs.js` | Language and city stored on the device |
| `lib/i18n.js` | Interface language and translations |

## Main flows

### Startup and guests

1. `app/index.jsx` asks for a language, then a city.
2. Both are stored on the device with AsyncStorage.
3. The user lands on the home feed. No account is needed to browse it.

On later launches, a user with both values goes straight to the feed. Guests can change them with the globe button on the home screen. Logging out clears both, so the user chooses again; signing in from the first screen restores them from the profile.

The interface uses the chosen language, or the device language until one is chosen. Logged-in users can change it by editing their profile. Add new text to all three files in `locals/`; `npm run test:unit` reports missing keys.

### Login

1. `useRequireAuth` sends a guest to sign-up when an action needs an account. It can pass a `next` path to open after login.
2. The user signs up or signs in with email or Google.
3. `completeAuth` loads the `users` row, or creates it on first login. It copies the guest language and city into empty profile fields.
4. A user with no favourite genres is offered the genre screen, then returns to `next` or the previous screen.

A user's own email comes from the auth session. `lib/supabase.js` never selects `users.email`; select the columns in `PROFILE_COLUMNS` instead of `*`.

### Publishing a book

1. `AutocompleteField` suggests titles from Google Books, then from Open Library if there are no results.
2. The cover is uploaded to the `books` storage bucket.
3. A row is inserted into `books`.
4. In the background, `normalize-book` finds the Cyrillic title and author, stored in `books.canonical`. If it fails, matching uses the title.

Renaming a book repeats step 4.

Gifts and swaps are always handed over in person and have no price. Sales need a price and a delivery method.

The feed shows books whose status is `available` or `reserved`. Offer, delivery and city filters run in Postgres. Text search, on the feed and in the Search tab, calls the Postgres function `search_books`, which matches titles and authors in Cyrillic or Latin letters.

The city filter only applies to the "Near me" tab.

### Reservations

```mermaid
stateDiagram-v2
  [*] --> pending: request_reservation
  pending --> accepted: owner accepts
  pending --> declined: owner declines
  pending --> cancelled: either side cancels
  accepted --> cancelled: either side cancels
  accepted --> completed: both confirm the handover
```

- A request creates or reuses the conversation for that book, and posts a message in it.
- A book can have only one pending or accepted reservation at a time.
- Accepting sets the book to `reserved`. Cancelling makes it `available` again.
- When both sides have confirmed, the book becomes `sold` for a sale, or `given` otherwise.

The app cannot write to `reservations` directly. Every change goes through a Postgres function: `request_reservation`, `respond_reservation`, `cancel_reservation` or `confirm_handover`.

Sales follow the same flow. Payment and delivery tracking are not built yet.

### Chat

A conversation links one book, one buyer and one seller. Realtime events on `messages` update the open chat, the conversation list and the unread badge. The badge also refreshes when the app returns to the foreground.

### Wishlist matching

1. The user types titles in the profile, in Cyrillic, in Latin letters or translated.
2. `normalize-book` asks Claude Haiku for the Cyrillic title and author. If the call fails, the original text is kept.
3. The result is stored in `wishlist_items`.
4. The SQL function `match_wishlist` finds matching books for the "Ma wishlist" tab on the home screen.

Tapping the heart on a book's page adds that book to the same table, with its `book_id`, so it always matches. `users.wishlist` is the old storage for hearts, kept only for builds already installed.

`normalize-book` accepts signed-in users only, and at most 500 characters.

## Data

| Table | Purpose |
| --- | --- |
| `users` | Profile, linked to the Supabase auth user |
| `books` | Published books and their status |
| `conversations` | One per book and buyer |
| `messages` | Chat messages, with `read_at` |
| `reservations` | Reservation status and both handover confirmations |
| `wishlist_items` | Books a user is looking for, typed or hearted |
| `push_tokens`, `typing_indicators` | Not used by the app yet |

Storage has two public buckets: `books` for covers and `avatars` for profile pictures.

## Configuration

| Variable | Where | Required |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | `.env` | Yes |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | `.env` | Yes |
| `EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY` | `.env` | No |
| `ANTHROPIC_API_KEY` | Supabase Edge Function secret | For wishlist normalisation |

`EXPO_PUBLIC_` values are included in the app and visible to anyone who has it. Never put a secret in one.

Google sign-in uses native code, so the app needs a development build (`npm run ios` or `npm run android`). Expo Go is not enough.

`npm test` runs the fast tests. `npm run test:db` runs the database tests against a local Supabase, which needs Docker. See [test-plan.md](test-plan.md).

## Database migrations

`supabase/migrations/20261201000000_baseline_schema.sql` recreates the schema that was first built in the Supabase dashboard. The later files build on it.

All migrations up to `20261230140000_search_books.sql` were applied to the live project on 30 December 2026.

Apply new ones with `supabase db push`, after checking them with `--dry-run`.

Builds from before commit `deaa317` select `users.email`, which the database now refuses, so they cannot load profiles.

## Known gaps

- **Older books:** books published before titles were normalised have no `books.canonical`, so they match by title only.
- **Cover changes:** the cover of a published book cannot be changed yet.
- **Unused files:** `EmptyState`, `Newin` and `SearchInput` are not imported anywhere.

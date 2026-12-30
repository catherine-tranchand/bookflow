# BookFlow test plan

What we test before the first release, and what must be true to ship. Access rules and reservation logic live in Postgres, so the database tests matter most.

## Layers

| # | Layer | Covers | Tool | Status |
| --- | --- | --- | --- | --- |
| 1 | Database | Access rules, reservations, wishlist matching | Node, local Supabase | Done |
| 2 | Edge Function | Sign-in check, input limits, Claude unavailable | Node, mocked network | Done |
| 3 | App logic | Login redirects, first-login profile, offer rules, normalisation fallback, translations | Jest, Node | Done |
| 4 | Key screens | `ReservationPanel` in each state, hidden password field, Add Book validation | Jest, React Native Testing Library | To do |
| 5 | End to end | The four flows below | Maestro, simulator | To do |
| 6 | Manual | What automation cannot check | Checklist below | To do |

Snapshot tests and coverage targets are left out on purpose.

## Running the tests

| Command | Runs | Needs |
| --- | --- | --- |
| `npm test` | Layers 2 and 3 | Nothing |
| `npm run test:watch` | App logic, re-run on each change | Nothing |
| `npm run test:db` | Layer 1 | Docker and the Supabase CLI |

Before `npm run test:db`, start the local database with `npm run db:start`. After changing a migration, run `npx supabase db reset`, which rebuilds the **local** database from `supabase/migrations/`. Stop it with `npx supabase stop`.

The database tests create their own users and refuse to run against a project that is not local.

GitHub Actions runs layers 1 to 3 and builds the iOS bundle on every pull request, and on every push to `main`. See `.github/workflows/tests.yml`.

## End-to-end flows

1. A guest picks a language and city, browses, opens a book, signs up and lands on that book.
2. A user publishes a book, then finds it in Search.
3. Two users go through a reservation: request, accept, chat, and both confirm the handover.
4. A user hearts a book, then sees it in their profile and in the wishlist tab.

## Manual checklist

Do this on one real iPhone and one real Android phone.

- [ ] Google sign-in, with a new account and an existing one
- [ ] Email sign-up, including the confirmation link; the chosen username is kept
- [ ] Take a photo of a book, and pick one from the gallery
- [ ] Refuse camera access: the app explains what to do
- [ ] Add a wishlist title in Latin letters ("voina i mir"): it appears in Cyrillic
- [ ] Messages and the unread badge update on the other phone without a refresh
- [ ] Switch between French, English and Russian: no text is cut off
- [ ] Turn the network off, then on again: no crash, and the app recovers
- [ ] Close and reopen the app: the user is still signed in

## Beta

Five to ten people for about a week, through TestFlight and Google Play internal testing. Add crash reporting first.

## Ready to release when

- [ ] Layers 1 to 5 pass
- [ ] The manual checklist is complete on both phones
- [ ] The beta has no open crash, data leak or stuck reservation

## Store requirements

These are not covered by tests. Check the current store rules before submitting.

- [ ] Users can delete their account in the app
- [ ] Users can report content and block other users
- [ ] Sign in with Apple, or an equivalent private option, next to Google sign-in
- [ ] A privacy policy, which mentions that wishlist text and book titles are sent to Claude

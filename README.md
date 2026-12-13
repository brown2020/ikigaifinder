# Ikigai Finder AI

Discover your *ikigai* (生き甲斐 — “a reason for being”) through an AI-guided questionnaire. Answer structured prompts, explore three possible futures, generate an illustration, and share a card. Live at [https://ikigaifinder.ai](https://ikigaifinder.ai).

> Product as built: [`spec.md`](./spec.md). What to do next: [`roadmap.md`](./roadmap.md). Agent conventions: [`AGENTS.md`](./AGENTS.md).

## Features

- Start on `/` or `/ikigai-finder/quick`: tap suggestions, type or dictate four answers to build a live purpose map. The full reflection remains at `/ikigai-finder`. Guests can answer before signing up.
- Explore three possible futures. Use “Refine this” to describe what feels right and what to change, then compare three new variations without losing the original. You can also edit the wording yourself. Choose one to see a purpose portrait, your strengths, and a small step to try.
- Keep exploring with a rolling list of 40 ideas. Star up to 20 favorites to keep them as older ideas rotate out. Your choice history stays separate.
- Optional “Which one is me?” invitation: preview three portraits, share a voting link, and compare anonymous picks in My ikigai. End the invitation there to remove the link and votes.
- Card designer with an AI cover, cover history, and extra download sizes (square, story, wide)
- Publish a card at `/ikigai/[id]`, share or download it. Published cards can be selected for `/gallery`.
- Read-only user directory and gallery review at `/admin`. The admin can preview a user's current saved card even when unpublished.
- Dashboard to resume a step and privately reflect on how it felt. Feedback adapts the next suggestion without another AI call.
- Local 1080 × 1920 PNG previews for three futures, a purpose portrait, or friends’ vote totals. Saving a story does not publish a link.
- Profile: photo, name, and contact email. Sign-out clears the session
- Account deletion from the profile page
- Firebase auth — Google (hidden inside the React Native app), email/password, and passwordless email link
- Privacy, terms and support share the contact information in `src/constants/company.ts`. Optional Firebase Analytics starts only after explicit acceptance. Visitors can decline or reset their choice at `/privacy-policy#cookies`.

## Tech stack

| Layer | Tech |
| --- | --- |
| Runtime | Node.js 24 (CI and Vercel; `@firebase/*` asks for `>=24.12.0`) |
| Framework | Next.js ^16.4.5 (App Router) |
| UI | React ^19.3.1, Tailwind CSS ^4.3.4, Lucide ^1.68.0, html2canvas, react-share |
| Language | TypeScript ^6.0.3 |
| State | Zustand ^5.0.16 |
| Forms | React Hook Form ^7.91 + Zod ^4.6 |
| Backend | Firebase ^13.2.0 + Firebase Admin ^14.5.0 |
| AI text | Vercel AI SDK (`ai` ^7.0.162) + `@ai-sdk/openai` ^4.0.108 + `@ai-sdk/rsc` ^3.0.162 streaming |
| AI images | OpenAI image generation through the AI SDK (`IMAGE_MODEL` in `src/constants/ai.ts`) |
| Tests / quality | Vitest ^5.1.0, ESLint ^10.14.0, React Doctor |

No Stripe or other payments in this app. Model IDs live only in `src/constants/ai.ts`.

## Project structure

```
src/
  app/
    api/account/           # Delete the caller's account and all data
    api/auth/session/      # Session cookie create/clear
    api/downloadImage/     # Authorized download of a stored image
    api/media/             # Authorized image bytes (owner or public cover)
    api/ikigai/sharing/    # Toggle public sharing
    api/admin/users/       # Private user search, details and saved card previews
    admin/ gallery/        # Admin directory and moderation; public gallery
    ikigai-finder/         # Questionnaire (+ quick/)
    generate-ikigai/       # Ideas, report, card
    ikigai/[id]/           # Public share page
    dashboard/ profile/    # Hub + account
  lib/                     # Server actions: generateIkigai, generateReport, generateImage
  components/              # journey, ikigai, share, auth, layout, ui
  firebase/ zustand/ utils/
  proxy.ts                 # Session check and per-request content security policy
firestore.rules  storage.rules  firebase.json  env.sample
```

## Getting started

### Prerequisites

- Node.js 24 (the version CI and Vercel use)
- npm
- A Firebase project with Auth, Firestore, and Storage
- An OpenAI API key

### Install

```bash
git clone https://github.com/brown2020/ikigaifinder.git
cd ikigaifinder
cp env.sample .env.local
# Fill in the names below — never commit real secrets
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Deploy `firestore.rules` and `storage.rules` with the Firebase CLI when those files change. The website deploy does not publish rules.

### Email verification

Password signup sends a Firebase verification link through Resend. Allow the canonical site domain (`NEXT_PUBLIC_BASE_URL`, default `ikigaifinder.ai`) under Firebase Authentication → Authorized domains. Firebase handles the link and offers a return to `/dashboard`. Keep the original tab open to resume generation automatically. If `RESEND_API_KEY` is absent, self-service uses Firebase’s built-in email instead. A failed Resend request never triggers a second provider. Address corrections use Firebase’s verify-before-update flow; sign in again if required.

Everyone can answer questions. Signed-in users can access saved work, save private cards, unpublish and delete their account. The server checks the current Firebase Auth record before new AI requests and publication, including changes to a public card. Google and email-link users already verified by Firebase need no extra step. Deploy both Firestore and Storage rules alongside this release: publication goes through the server, and client card uploads use a new object for every save.

In **Admin → Users**, filter by **Sign-in email**. Counts and percentages cover valid Auth emails matching the other filters across pages. Review one account or up to 100 on the current page and confirm to send only the fixed verification message. This requires Resend, is separate from optional journey reminders and never enables custom messages to unverified users. The server checks active accounts and addresses again. Limits per account: one request per minute, five self-service attempts and one admin reminder per 24 hours. Self-service also has a shared 30/minute limit; admin batches share the admin email limit. Failed attempts can count toward limits.

### Admin and gallery

Set `ADMIN_UID` on the server for each intended deployment, then redeploy. Sign in as that Firebase user and open **Account menu → Admin** or **My ikigai → Admin**. The directory checks the session on every request. A cold load or **Refresh users** scans Auth and Firestore user roots, then reads profile and journey fields in bounded batches. Cost scales with user count. Each server instance reuses only summaries for five minutes; a failed refresh can show a labeled stale snapshot up to 15 minutes old. Detail and card preview requests always read live data. No directory backfill or custom indexes are needed.

In **Users** and **Gallery curation**, combine **Current format** or **Needs re-render** with the publication filters. Both use the same layout version as the bulk renderer. Neither includes accounts without a saved card. Choose **All formats** to clear the filter.

**Gallery curation** opens on all published cards, including existing ones. Filter by gallery membership, unpublished cards or all saved cards. Counts reflect the format and completeness filters. Each load reads selected fields across saved journeys and checks featured images, then resolves owners and previews for the current page. Only an admin selection adds an approval to `_ikigaiGallery/{uid}`. Removing a featured card leaves its public link active. Unpublishing or saving a replacement clears the approval.

For one card, choose **Re-render card** in **Gallery curation** or **Re-render cards**. Without a card-specific statement the preview automatically reads the image using local English OCR, even when the owner has a later choice. Correct mistakes manually. If the saved background is newer or unavailable, the preview checks up to 36 earlier history entries. If none matches, older cards with a dark center panel can use **Restore from card image**. Compare the reconstructed areas behind the lettering before choosing **Use restored artwork**. The forest replacement also requires explicit acceptance. Choose **Preview card** after edits. Only **Save this card** replaces the image and records the reviewed statement; it leaves the owner's choice and draft alone. Cancel if you cannot verify the original. A **Current format** label replaces the action on updated cards.

For a batch, choose **Re-render all remaining cards** and confirm **Start updates**. This includes public and private cards across all pages, independent of filters. Keep the tab open to see which card is rendering or saving. **Stop after this card** keeps completed work. The next run skips current cards, including those updated by the original admin renderer. Cards without a statement saved specifically for the card require individual review. Check the final report for any unconfirmed saves. No AI calls are made. Publication, gallery order and valid approvals are preserved. The previous Storage object is retained and its path recorded in the new PNG object's `previousCover` metadata.

### Admin email

Open **Admin → Email** (`/admin?view=email`).

- **Group**: choose an essential account notice or an opt-in journey reminder. Start with all users or a preset, then combine status filters. **Preview audience** shows eligible addresses and exclusions. Compose, review and confirm before sending. Leave the tab open until complete. Each recipient gets a separate plain-text email. If sending pauses, check Resend and continue from the same tab; a fresh preview can change batch membership and duplicate earlier sends.
- **One person**: search by name, email or exact user ID for account updates or support. You can also select **Email** next to an eligible account in **Admin → Users**.

Choose **Insert Ikigai link** below the message in either composer. Move `{{ikigai_link}}` anywhere in the body. At send time each person gets their own published page or a private `/my-ikigai` link that asks them to sign in if necessary and opens their card or dashboard. This never changes publication. Don’t paste one person’s URL into a group message.

Only active accounts with verified sign-in addresses qualify. Invitations to return or complete steps are reminders, not essential notices. Users opt in under **Profile → Email reminders** and can unsubscribe there or via a reminder. Do not send marketing or include private reflections. Messages come from `steve@ikigaifinder.ai`; replies go to that same address through its Google Workspace alias. Firebase sign-in and password reset messages are unchanged.

1. Verify `ikigaifinder.ai` in [Resend Domains](https://resend.com/domains) using the DNS records Resend provides.
2. Create a [sending-only API key](https://resend.com/api-keys) restricted to that domain. Set `RESEND_API_KEY` as a sensitive server environment variable in Vercel and redeploy each environment where real sends are intended. Without it, the composer is preview-only.
3. Test with your own verified account first. A message ID means Resend accepted the request, not that it reached the inbox. Check [Resend Emails](https://resend.com/emails) for delivery status. Identical reviewed batches (up to 100 addresses), subject and body share an idempotency key for 24 hours. There are no automatic retries. The app allows 10 requests per minute across individual and batch sends and does not save draft or sent message content.

## Environment variables

Names only. Copy `env.sample` to `.env.local` and fill values there. There is no `.env.example`.

| Name | Purpose |
| --- | --- |
| `ADMIN_UID` | Optional server-only Firebase Auth UID; unset or blank disables admin access |
| `RESEND_API_KEY` | Server-only key for branded verification emails, admin verification reminders and other admin mail |
| `FIREBASE_TYPE` | Admin credential type |
| `FIREBASE_PROJECT_ID` | Admin project id |
| `FIREBASE_PRIVATE_KEY_ID` | Admin private key id |
| `FIREBASE_PRIVATE_KEY` | Admin private key |
| `FIREBASE_CLIENT_EMAIL` | Admin client email |
| `FIREBASE_CLIENT_ID` | Admin client id |
| `FIREBASE_AUTH_URI` | Admin auth URI |
| `FIREBASE_TOKEN_URI` | Admin token URI |
| `FIREBASE_AUTH_PROVIDER_X509_CERT_URL` | Admin cert URL |
| `FIREBASE_CLIENT_CERTS_URL` | Admin client certs URL |
| `FIREBASE_UNIVERSE_DOMAIN` | Admin universe domain |
| `NEXT_PUBLIC_FIREBASE_APIKEY` | Client API key |
| `NEXT_PUBLIC_FIREBASE_AUTHDOMAIN` | Client auth domain |
| `NEXT_PUBLIC_FIREBASE_PROJECTID` | Client project id |
| `NEXT_PUBLIC_FIREBASE_STORAGEBUCKET` | Client storage bucket |
| `NEXT_PUBLIC_FIREBASE_MESSAGINGSENDERID` | Client messaging sender id |
| `NEXT_PUBLIC_FIREBASE_APPID` | Client app id |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENTID` | Client measurement id |
| `OPENAI_API_KEY` | Statements, reports, and cover images |
| `FIREBASE_SESSION_COOKIE_NAME` | Optional session cookie name |
| `FIREBASE_SESSION_EXPIRES_DAYS` | Optional session lifetime in days |
| `COOKIE_SECURE` | Optional secure-cookie override |
| `NEXT_PUBLIC_BASE_URL` | Optional public origin for links and metadata |

`NODE_ENV`, `VERCEL`, and `VERCEL_URL` are set by the platform. `src/envSample.test.ts` fails if code reads a name that `env.sample` does not list, or if `env.sample` lists a name nothing reads.

The app still builds when Firebase admin credentials are absent. Authenticated and AI features need the variables above in the host.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build (includes type-checking) |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit and route-handler tests |
| `npm run test:rules` | Firestore and Storage rules on the local emulators (Java 21) |
| `npm run doctor` | React Doctor |
| `node scripts/smoke-hosted.mjs` | Read-only production probes |

## Testing and CI

GitHub Actions on `dev` and `main` runs lint, typecheck, unit tests, React Doctor, the production build, and the rules emulators. A separate workflow scans for malware. Production smoke runs after a production deployment.

## Deployment

The site is hosted on Vercel (project `ignitechannel/ikigaifinder`). Set the same environment variable names in the host. Do not put secret values in workflow files. Promoting `dev` to `main` is a separate step after QA. A website rollback does not roll back Firestore or Storage rules.

## Contributing

Work on `dev`. See [`AGENTS.md`](./AGENTS.md). Run lint, typecheck, tests, and the production build before pushing.

## License

GNU Affero General Public License v3.0 — see [LICENSE.md](LICENSE.md).

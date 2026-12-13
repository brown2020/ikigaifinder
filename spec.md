# Ikigai Finder AI — Product Spec

> What the product is and what it does today. Next steps and open issues are in [`roadmap.md`](./roadmap.md). Engineering rules are in [`AGENTS.md`](./AGENTS.md). Setup is in [`README.md`](./README.md).
>
> Conclusions inferred from the codebase (rather than stated in prior docs) are marked **[inferred]**.

---

## 1. Product overview

### Product promise

Help a person move from "I don't know what my purpose is" to **a small set of concrete, personalized ikigai statements they can choose from, illustrate, and share** — in a single guided session, in minutes, for free.

### Target users

- Individuals exploring life/career purpose (the Japanese _ikigai_ framing).
- Coaches, students, and people in career transition who want a structured, reflective prompt rather than a blank page.
- Casual visitors who arrive via a shared ikigai card and convert into users. **[inferred from the public share page + social-share features]**

### Core workflows

1. **Reflect** — answer a multi-step questionnaire about loves, skills, what the world needs, and what one could be paid for. No account is needed to start; answers stay on the device.
2. **Sign in and verify** — Google, email/password, or email-link ("magic link") via Firebase Auth, asked for when the visitor wants to see ideas. Guest answers carry into the account. Accounts Firebase already marks verified skip the email prompt.
3. **Generate** — OpenAI (`gpt-6.1-sol`) streams three possible futures in one request, beginning with a personal observation connecting the answers.
4. **Choose** — the user selects a preferred statement, saved to their profile.
5. **Illustrate** — generate an AI cover image (OpenAI `gpt-image-2.5-flare`), stored in Firebase Storage.
6. **Share** — opt in to a public page (`/ikigai/[id]`), share to social networks, and download a card image.
7. **Manage** — revisit results from a dashboard and edit profile details.

### Product goals

- **Activation:** a new user reaches at least one generated ikigai statement in their first session.
- **Completion:** users select a statement and produce a shareable artifact (statement + image).
- **Reliability:** generation feels fast (streaming), and failures are recoverable.
- **Growth:** shared cards bring new users back into the funnel.
- **Trust:** clear privacy posture; user data stays in the user's own Firebase-scoped records.

---

## 2. Current application state

### What the app currently does

The quick path is **Discover → Imagine → Choose → Live it**. Visitors start the four questions directly on `/` or `/ikigai-finder/quick`, tapping editable suggestions, typing or dictating. Sign-in comes after the map, before AI generation. Card design and sharing are optional.

### Current feature inventory

- **Auth:** Firebase email/password, Google, and email-link sign-in; httpOnly server **session cookie** minted at `POST /api/auth/session` and cleared at `DELETE`. Only the configured admin sees **Admin** in the account menu. The session response supplies a display flag, never authorization.
- **Verification:** Password signup sends a Firebase link through Resend (Firebase delivery when no key is configured). The verification screen checks automatically and on request, resumes pending ideas, and offers resend and Firebase-verified address correction. Existing unverified accounts see a dashboard banner and retain saved work, private saves, unpublishing and account deletion. New AI requests and publishing or changing public cards require a live Firebase Auth verification check. Client Firestore writes cannot publish or replace public content; generated Storage files are create-only for clients.
- **Verification reminders:** Admin → Users shows verification status and filters. Counts and percentages cover sign-in addresses matching other filters, before pagination. Review one active unverified account or the current page (up to 100), then confirm a fixed message with individual Firebase links. Server-side quotas and fresh address checks apply. This is separate from the verified-only admin composer and journey reminder opt-in.
- **Questionnaire:** four parts (one per circle) driven by `src/constants/questions.ts`, deep-linkable via `?step=1-4`, saved on every step.
- **Quick reflection:** `/ikigai-finder/quick` shows one prompt at a time. A watercolor map fills with excerpts from the person's own words. After four answers, they can explore Passion, Mission, Vocation, and Profession as pairs of answers with imagination prompts, or edit any answer. This map works without an account or AI call and is separate from the report's generated keywords. Returning visitors resume at the first unfinished prompt or the completed map.
- **Ikigai generation:** server action `src/lib/generateIkigai.ts` (`TEXT_MODEL` in `src/constants/ai.ts`, low reasoning effort) using structured output (Zod schema, `Output.array`), streamed per completed statement via `@ai-sdk/rsc`, with validation, sanitization, rate limiting, and an "avoid these" list so "Generate more" returns new angles. Users can steer with guidance and edit the chosen statement's wording.
- **Possible futures:** each new option carries `future` metadata (shared thread, role title, three qualities, why it might fit and a moment to picture). “This feels like me” selects, “Refine this” asks what to keep or change, and “Not for me” sets the card aside temporarily with Undo. “Edit it myself” still allows a manual rewrite. Selection is saved on continuing to My purpose. Older saved options work without regeneration. The public card summary does not include the new metadata.
- **Refining one future:** A note of up to 500 characters and the chosen card guide three variations in one streamed request. The original stays under Earlier ideas and each new card can be refined again. Retry reuses the same note. Notes do not replace general guidance or get saved to the account, analytics or shared cards.
- **Slow generation:** `/generate-ikigai` requests a 60-second function limit. The AI stream has a 50-second deadline so the page can keep completed ideas and offer a manual retry if generation is interrupted.
- **My purpose:** `/generate-ikigai/report` pairs the chosen illustration, title, qualities and statement with the strengths insight from the saved report and one editable action. Scores are available via shortlist comparison or “Explore deeper” alongside the full report. The dashboard leads with the next step even without a custom card.
- **Private next step:** On the dashboard and My purpose, “Skip” cycles through the suggestion and other untried steps locally, without a save, check-in or AI request. “I’ll try this” saves the displayed or edited step as a commitment. Energized, Curious, Neutral or Drained feedback selects a follow-up locally. The current statement’s `ikigaiExperiment.attempts` holds up to 20 attempts including one pending step (`feeling: null`). A session-verified transaction updates only the experiment and timestamp, so older saved ideas do not block check-ins. Older checklists start at revision zero; stale tabs must refresh before replacing a newer step.
- **Story images:** the browser previews and exports a 1080 × 1920 PNG of three futures, one purpose portrait or the frozen invitation with vote totals. These include titles, qualities and statements, not report details, feedback or invitation links. They do not change card visibility.
- **Measurement:** after consent, Firebase receives allowlisted page labels and milestone events for starting a reflection, completing the map, requesting and seeing results, choosing a purpose, trying and reflecting on a step, sharing a story and creating/sharing an invitation. A `/ikigai-finder/quick?via=friend` landing records `friend_started` once per tab when session storage is available. `journey_source` is `friend` or `other`. No custom event carries answer text, account ID, feedback values or tokens.
- **Which one is me?** From Ideas or My ikigai, preview three portraits before creating one revocable `/pick/[token]` invitation per account. It freezes the titles, qualities (when available) and statements independently of card sharing. Friends vote without signing in, then can start the quick reflection. Only the owner sees totals and how they compare to a matching choice. Ending the invitation deletes it and its results. The invitation page is noindex and excluded from analytics page views.
- **Voting limits:** `POST /api/friend-vote` updates server-only `_friendPolls/{uid}` transactionally. A random per-invitation browser marker is hashed separately from aggregate counts. This discourages repeat votes, not a guarantee of unique people across devices or cleared storage. Each invitation accepts up to 100 votes.
- **Selection & persistence:** `ikigaiService` saves only changed fields under `ikigaiUsers/{uid}/ikigai/main` through the session-verified `saveJourney` action. Unrelated legacy fields do not block updates. New batches keep up to 40 ideas, reserving places for the current choice, the source being refined and starred ideas in the list. Oldest unpinned ideas rotate out. The shortlist (up to 20) and previous choices (last 20) are saved independently. A full shortlist asks the owner to unstar an idea first.
- **Image generation:** server action `src/lib/generateImage.ts` calls OpenAI image generation through the AI SDK (one attempt, no retries), uploads to Firebase Storage (`generated/{uid}/...`), returns a same-origin `/api/media` URL, and records a cover in history.
- **Publishing:** Owners can publish a saved card from My ikigai or the private preview, copy the public `/ikigai/[id]` link, download, share or confirm unpublishing. `PATCH /api/ikigai/sharing` checks ownership and the saved image. Visitors see only the published cover, statement and matching map words.
- **Gallery:** `/gallery` shows up to 24 featured cards per page, newest cards first, or clearly labeled fictional examples. Admins can feature or remove published cards without changing publication. Approval binds the saved card name, statement, owner-scoped image and Storage generation. Saving a replacement or unpublishing clears the approval.
- **Admin:** `/admin` and its APIs require a revocation-checked session for the configured `ADMIN_UID`. The read-only directory includes all Auth accounts, plus a separate view for Firestore user records without Auth. Search by name/email prefix or exact UID, combine Complete (chosen statement and card) and Published (public card) filters, sort by sign-up or last login, refresh counts and page through 100 matches at a time. Opening a user loads account and profile details, chosen statement and saved card, including private cards. No answers, reports, check-ins or account mutations. Gallery curation shows owners and cards, 24 per page, with counts for All published (default), Not in gallery, In gallery, Unpublished (preview only) and All saved cards. Optionally limit results to cards with a name, statement and custom background. Existing publications require no resubmission or migration.
- **Admin email:** Admin → Email (`/admin?view=email`) defaults to Group. All users or any combination of inactivity, purpose (chosen ikigai or profile purpose ID), recorded profile Moonshot ID, saved AI background, saved card and publication. No external Moonshot lookup. Inactivity uses the latest sign-up, login or journey update and excludes unknown dates. One person supports search by name, email or exact UID and shortcuts from Users.
- **Ikigai email links:** Both composers offer Insert Ikigai link. The server replaces `{{ikigai_link}}` per recipient. Published cards link to `/ikigai/[id]`; otherwise `/my-ikigai` uses the current verified session, prompting for sign-in when needed, and redirects to the reader’s own card or dashboard. Links grant no access and never change sharing.
- **Delivery:** Preview all matching accounts and exclusions, then review and confirm. Only active accounts with verified Firebase Auth addresses qualify. Essential notices are separate from optional reminders, which require an address-specific opt-in in Profile and include a personal unsubscribe link. GET shows confirmation; POST cancels the subscription. Send rechecks each reviewed batch of up to 100, skipping status, consent or address changes. Separate plain-text messages from `steve@ikigaifinder.ai` via Resend, with replies to the same address. Ten requests per minute, 24-hour idempotency for identical batches. Manual sends only; keep the tab open. No message storage in the app. Without `RESEND_API_KEY` the composer is preview-only.
- **Card format:** Users and Gallery curation can filter by Current format or Needs re-render before pagination, independently of publication. Both use the renderer’s version check and exclude accounts without a saved card. All formats is the default.
- **Re-render cards:** Gallery curation and `/admin?view=render` offer original/preview comparison and explicit save. Single-card recovery automatically transcribes cards lacking a frozen statement using server-local English OCR (`/api/admin/users/[uid]/render/ocr`), not a later selection. Text is editable. If the saved background is newer or unavailable, preview checks up to 36 older history entries, accounting for both panel and gradient overlays. With no match, single-card recovery can reconstruct a legacy center-panel background from the original image by reversing the shading and interpolating pixels behind the letters. Restored artwork and automatic forest replacements require explicit acceptance before saving. A single save freezes the reviewed `ikigaiCardStatement` without changing the selected idea or draft image. No third-party OCR or AI calls.
- **Batch and save safeguards:** Bulk updates require an existing card-specific statement; a later choice is not proof of original wording. The batch confirms remaining public and private cards and shows progress, errors and stop-after-current. Both modes skip current images, including earlier admin renders. `IkigaiCard` uses the original card date and only the card name, falling back to “My Ikigai”. Admin-only render and OCR requests have 120 seconds each. Saving rejects invalid artwork, newer draft images and stale versions, writes a new 1080 × 1080 PNG, and updates the cover and any valid approval together without changing publication or gallery order. Originals remain in the owner's Storage prefix.
- **Dashboard & profile:** authenticated areas with `loading.tsx`/`error.tsx` boundaries.
- **Account deletion:** `/profile` → type DELETE ACCOUNT → `DELETE /api/account` (fresh ID token, revocation-checked) deletes `generated/{uid}/` and `users/{uid}/` in Storage, the `ikigaiUsers/{uid}` and `ikigaiProfiles/{uid}` trees, `_friendPolls/{uid}`, `_ikigaiGallery/{uid}`, the caller's `_rateLimits` documents, then the Auth user, and clears the session cookie. Success is shown only after the server confirms; the client then signs out and clears local drafts. Retrying after a partial failure finishes the job.
- **Native app:** inside the React Native webview, Google sign-in is hidden on iPhone and iPad; email/password and email-link sign-in remain.
- **Profile:** name, photo, and contact email. The name on the card and in the account menu comes from the person's name, not their email address. Sign-out (from the profile page or the account menu) clears Firebase Auth, the httpOnly session cookie, and the in-memory stores before leaving.
- **Cross-cutting:** nonce CSP from `src/proxy.ts` plus the other security headers in `next.config.mjs`, cookie-consent banner, four-circle ikigai diagram and overlap score bars, mobile-first responsive UI. Firebase Analytics loads only after the visitor accepts that banner.

### Current user flows

- **New user:** landing → quick reflection and map (or full questionnaire) → sign in → verify if needed → generate → select → insights → optional card and sharing.
- **Returning user:** dashboard → existing ikigai (answers/selection restored from Firestore via default-merge) → regenerate or re-illustrate.
- **Visitor (unauthenticated):** opens a shared `/ikigai/[id]` page; protected routes redirect to `/` with a `redirect` query param.

### Existing integrations

- **OpenAI** (`gpt-6.1-sol`) via Vercel AI SDK — text generation (`OPENAI_API_KEY`).
- **OpenAI** image generation (`gpt-image-2.5-flare`) via the AI SDK — card backgrounds (same `OPENAI_API_KEY`).
- **Firebase** — Auth, Firestore, Storage (client Web SDK + Admin SDK).
- **Firebase Analytics** — after explicit opt-in, `isSupported` and `getAnalytics` use the measurement id already on the Firebase web config (`NEXT_PUBLIC_FIREBASE_MEASUREMENTID`, live property `G-42WK03G34Y`). Only allowlisted page labels and questionnaire steps are sent, not arbitrary query strings. The automatic first hit is disabled so App Router navigations are not counted twice.
- **Function limits on Vercel:** `/generate-ikigai` and its children share a 300-second limit. Futures, refinements, reports and images use a 240-second AI deadline from action entry to leave time for uploads and stream cleanup. Account deletion (330 seconds on the client), `/admin` and directory reads get 300 seconds, media reads and downloads 120 seconds, and other pages and APIs 60 seconds. CI checks the built route limits with `node scripts/check-function-durations.mjs`.

### Current architecture summary

- Next.js 16 App Router; Server Components by default with client `_components` wrappers.
- AI text and image generation are **server actions**; text streams to the client and is parsed into structured `IkigaiData[]`.
- Auth gate centralized in `src/proxy.ts` (verifies the Firebase session cookie for protected segments).
- Data access is **mixed**: client SDK from `src/services/*` (guarded by `firestore.rules`) plus Admin SDK for the sharing API and the public share page.
- State in four Zustand stores with post-await UID re-checks to prevent cross-user races. Journey saves merge only the submitted fields and `updatedAt` into Firestore and the latest local state. An answer autosave cannot overwrite an unrelated card or experiment update. Foreground saves keep the saving indicator active until all finish; autosaves stay quiet.
- Security boundary enforced by `firestore.rules` (owner-only; no public reads) and `storage.rules` (user-scoped; deny by default).

### Existing technical constraints

- Node.js 24 is what CI and Vercel run. `@firebase/*` declares `node: >=24.12.0`. The AI SDK 7 and Firebase Admin 14 releases are installed on that line.
- TypeScript stays on 6.0.3. TypeScript 7.0.2 has no compiler API that `typescript-eslint` can use, and the parser crashes lint.
- ESLint is on ^10.14.0. The React, import, and jsx-a11y plugins still peer-cap at ESLint 9; install uses `legacy-peer-deps`. Lint, typecheck, tests, and the production build pass.
- Firestore-backed generation quotas, shared across instances and denied to client SDKs.
- Firebase project required (Auth + Firestore + Storage). `firebase.json` points at `firestore.rules` and `storage.rules`; those rules are deployed separately from the website.
- Secrets are server-only; only `NEXT_PUBLIC_*` values reach the client.

### Known limitations

- **Rate limiting identity is derived server-side:** `generateIkigai`, `generateReport`, and `generateImage` resolve the user from the verified session cookie and count the window in Firestore (`_rateLimits`). A store error fails closed.
- **New images are not bearer URLs.** Covers and profile photos are served from `/api/media` after an owner or public-cover check. Signed URLs minted before this change remain valid until the object is deleted or the signing key is rotated.
- **One text path:** statements come from `generateIkigai` (`gpt-6.1-sol`). There is no second provider.
- **Tests and CI:** `npm test` covers route protection, generation, media authorization, account deletion, and env drift. GitHub Actions on `dev` and `main` runs lint, typecheck, tests, React Doctor, the production build, and the Firestore/Storage rules emulators.
- **Legal pages** (privacy policy, terms) were last dated 2022 per prior planning notes.

---

## 3. Product roadmap

Product-oriented, ordered by impact and dependency. Each item is sized for one clean commit sequence on `dev`. (This list supersedes the historical `IMPROVEMENT_PLAN.md`.)

### M1 — Per-user generation limits that actually protect the product — DONE
- **User value:** one user (or a bot) can no longer exhaust generation capacity for everyone; authenticated users get fair, predictable access.
- **Implemented:** `generateIkigai`, `generateReport`, and `generateImage` derive the user from the verified session cookie and share one Firestore quota across instances. `generateImage` rejects unauthenticated calls and restricted prompts before any provider call or Admin-SDK write.

### M2 — Resilient generation UX (error + retry + empty states) — DONE
- **User value:** a failed or empty AI response no longer dead-ends the core workflow; users can recover in place.
- **Implementation intent:** surface the `error` from `useIkigaiGenerator` in `GenerateIkigaiForm` with a visible message and a "Try again" action; add an explicit empty state when no statements parse; add a "Generate more" affordance using existing merge logic.
- **Acceptance criteria:**
  - Simulated failure shows a non-blocking error with a working retry.
  - Zero parsed results shows guidance rather than a blank screen.
  - No regression to streaming/scroll behavior; lint + build pass.

### M3 — Reliable resume of an in-progress journey — DONE
- **User value:** users can leave and come back without losing answers or their selected ikigai.
- **Implementation intent:** ensure dashboard provides a clear "Continue where you left off" entry that hydrates `useIkigaiStore` from `ikigaiService.fetchIkigaiData`; confirm step deep-linking (`?step=image`) restores correctly.
- **Acceptance criteria:**
  - A returning user lands on their saved answers/selection and can proceed without re-answering.
  - Deep links into the generate flow restore the correct step.
  - Lint + build pass.

### M4 — Cover image history reuse — DONE
- **User value:** users can revisit and reselect previously generated covers instead of regenerating (saves time and AI cost).
- **Implementation intent:** read the `ikigaiProfiles/{uid}/covers` history (already written by `saveGeneratedImageHistory`) and present a selectable gallery in the image step; selecting one updates the chosen cover without a new Fireworks call.
- **Acceptance criteria:**
  - Past covers render with thumbnails; selecting one sets it as the active cover.
  - No duplicate Storage writes when reusing an existing cover; lint + build pass.

### M5 — Rich social previews for shared ikigai — DONE
- **User value:** shared links render attractive cards on social platforms, improving click-through and growth.
- **Implementation intent:** add dynamic Open Graph/Twitter metadata for `app/ikigai/[id]` (title from the selected statement, image from the generated cover), using `NEXT_PUBLIC_BASE_URL`.
- **Acceptance criteria:**
  - A shared public ikigai URL exposes correct OG/Twitter tags and a preview image.
  - Private (non-sharable) ikigai do not leak data in metadata; lint + build pass.

### M6 — Iterative refinement loop for statements — DONE
- **User value:** users can steer results ("more career-focused", "more creative") and converge on a statement they love.
- **Implementation intent:** make the existing `guidance` input a first-class refine control on the results screen that re-runs generation with the guidance and merges results, with clear affordances.
- **Acceptance criteria:**
  - Submitting guidance produces visibly adjusted statements merged into the list.
  - Guidance persists with the saved ikigai; lint + build pass.

### M7 — Consolidate AI generation paths and retire dead code — DONE
- **User value (product reliability):** removes a second, divergent generation path (`generatePurpose`, `gpt-4.1`) and unused UI so future product work can't accidentally ship via the wrong, untested path.
- **Implemented:** removed `src/lib/actions.ts`, `src/lib/ai/stream.ts`, the unused `GenerateImage`/`SurveyQuestion` components, the legacy `IKIGAI_SYSTEMPROMPT`, the unused `questions` constant, the unused `SurveyQuestion` type, and the unused `testData` fixture; a single GPT‑4o path (`generateIkigai`) remains.

### M8 — Refresh legal/compliance pages — DONE
- **User value:** accurate, current privacy/terms increase trust and reduce legal risk.
- **Implemented:** The Privacy Policy and Terms of Service effective December 12, 2026 cover AI inputs and limitations, account data, sharing, gallery review, invitations, retention and deletion. Both pages and Support use the contact record in `src/constants/company.ts`. The web banner offers Accept and Decline for analytics; the old acknowledgment does not count as opt-in. Reset the browser preference at `/privacy-policy#cookies`.

### M9 — Answer before signing up — DONE
- **User value:** visitors see the questions (and invest in them) before being asked for an account, removing the sign-up wall in front of the first question.
- **Implemented:** `/ikigai-finder` is no longer protected. Signed-out answers are kept in `localStorage` (`src/utils/guestDraft.ts`) and hydrated by `useIkigaiStore.loadGuest`. Finishing the questionnaire as a guest opens the sign-up dialog with a reason; on first sign-in `fetchIkigai` adopts the guest answers when they go further than the account's saved answers. All AI generation still requires a session.

### M10 — Quick start — DONE
- **User value:** a first set of ideas in about two minutes instead of ten; the full reflection becomes an optional way to sharpen them.
- **Implemented:** `/` and `/ikigai-finder/quick` ask one question per circle (`QUICK_QUESTION_IDS`). Ideas unlock once every circle has at least one answer (`canGenerate`); the ideas step invites quick-path users to go deeper. Blank questions are no longer sent to the model.

### M11 — Personal insights report — DONE
- **User value:** choosing a statement now pays off with a short report: why it fits (each circle tied to the person's own words), their growth edge, three first steps for this week, and paths to explore.
- **Implemented:** `generateIkigaiReport` server action (`src/lib/generateReport.ts`, OpenAI structured output, session-gated and rate-limited on the same AI limiter). The report is saved on the ikigai doc as `ikigaiReport`, keyed to the statement it explains, so it is written once per selection. New journey step "Insights" at `/generate-ikigai/report`, between Ideas and Card.

### M12 — Personal ikigai map — DONE
- **User value:** the ikigai diagram shows the person's own words in each circle, a screenshot-worthy artifact that is theirs rather than generic.
- **Implemented:** the report includes two or three keywords per circle; `IkigaiDiagram` takes `words` and renders them (with an accessible label listing them). The map appears on the insights page, the dashboard, and the public share page when sharing is on (`getIkigaiSummary` returns `keywords` only when the report matches the selected statement).

### M13 — One-tap refinement — DONE
- **User value:** steering ideas no longer requires writing a prompt.
- **Implemented:** `REFINE_PRESETS` chips (more creative, more practical, smaller scale, bigger impact, less corporate, more hands-on) run a batch with that steer without overwriting the person's typed guidance; the selected statement offers "More like this" for close variations. Existing in-place wording edits remain.

### M14 — Shortlist, compare, and blend — DONE
- **User value:** people can keep several statements they like, compare their scores side by side, and ask for new ones that blend them, instead of committing to one.
- **Implemented:** `ikigaiShortlist` on the ikigai doc (kept when new answers clear the options). Every statement card has a Shortlist toggle; the ideas step switches between all ideas and the shortlist, which shows `ShortlistCompare` (per-overlap scores with each column's leader marked) and a "Blend these" action.

### M15 — Check-ins and ikigai history — DONE
- **User value:** a reason to come back. The dashboard invites a check-in every three months and shows how the person's statement has changed over time.
- **Implemented:** choosing a different statement records `ikigaiSelectedAt` and moves the previous one into `ikigaiHistory` (ISO dates, last 20). `CheckInCard` on the dashboard shows when the statement was chosen, highlights a check-in once 90 days pass, offers a downloadable `.ics` reminder (`src/utils/calendar.ts`, no server-side reminders), and lists past statements.

### M16 — Personal experiment — DONE
- **User value:** try one manageable step, then use how it felt to decide what to do next.
- **Implemented:** `ExperimentCard` on My purpose and the dashboard uses the current report’s first steps and saves private feedback keyed to the statement. This replaces the original seven-day checklist.

### M17 — Sharing that converts, in more sizes — DONE
- **User value:** a shared card now leads visitors straight into the two-minute, no-sign-up start, and owners can post to Stories and LinkedIn without cropping.
- **Implemented:** public-page CTAs go to `/ikigai-finder/quick`. `IkigaiCard` takes a `format` (square, story 9:16, wide 1.91:1) with `cqmin`-based type; `CardFormatDownloads` renders the chosen size off-screen and downloads a 1080×1920 or 1200×630 PNG (card step and dashboard). The card name is saved as `ikigaiCardName` for re-rendering.

### M18 — Easier answering: autosave, prompts, dictation — DONE
- **User value:** answers survive a refresh or closed tab, people who get stuck have somewhere to start, and people can talk instead of type.
- **Implemented:** `useAnswerAutosave` saves answers about a second after typing stops (quiet saves that don't flip `isSaving`) with a status line. Every written question has three reflective `hints` behind "Stuck? Try a prompt". `AnswerField` adds a Dictate button using the browser's Web Speech API (`useSpeechInput`, hidden where unsupported); `Permissions-Policy` now allows `microphone=(self)`.

### M19 — Sharper, plainer statements — DONE
- **User value:** statements read like something a person would say out loud, not a stitched-together list of answers.
- **Implemented:** `IKIGAI_SYSTEM_PROMPT` sets a priority order (the person's guidance, then their answers, then variety of angle and sentence structure) and strict style rules: 10 to 22 words, one clear idea, no tacked-on "while…"/", enabling…" clauses, and no jargon. The examples in the prompt and on the home page follow the same rules.

### M20 — New ideas first — DONE
- **User value:** after "Generate more", a steer, or "More like this", the new statements appear at the top instead of below a long list.
- **Implemented:** `mergeIkigaiLists` puts unseen statements ahead of the current list. The ideas step shows the latest batch first, folds older ideas under “Earlier ideas”, scrolls the list back into view, and announces how many were added. Only the newest 20 statements (`recentStatements`) are sent as "avoid these", so long idea lists never exceed the server's limit; older repeats are still dropped on the client.

### M21 — Findable, and clear about how it works — DONE
- **User value:** search engines can find and describe the public pages, and visitors get straight answers about cost, accounts, privacy, and AI before they start.
- **Implemented:** `/robots.txt` (protected and API routes disallowed) and `/sitemap.xml` (public routes) built from one canonical origin in `src/utils/siteUrl.ts`. The root layout publishes WebSite and WebApplication JSON-LD with a current feature list and plain-language title and description. About describes the current journey (reflect, choose, understand, keep it close), replaces generic copy with a short "why it matters", and adds a "Common questions" section with matching FAQPage JSON-LD. Public share pages set a canonical URL.

### M22 — Design polish from review — DONE
- **User value:** fewer dead ends and less friction: a lost link lands somewhere helpful, signing up has no pre-ticked box, and the next step in the questionnaire is always in reach on a phone.
- **Implemented:** a branded `app/not-found.tsx` (noindex) with links home and to the quick start. Sign-in and sign-up show one consent line (`ConsentNote`) covering every method, including Google, instead of a pre-checked terms checkbox. `JourneyActions` pins the questionnaire and quick-start actions above the bottom nav on phones (or the screen edge for guests) and leaves desktop unchanged. The cookie banner positions itself above the phone nav and any pinned action bar (`data-mobile-nav`, `data-bottom-bar` rules in `globals.css`) so it never covers the next step.

Future work is listed in [`roadmap.md`](./roadmap.md). The milestones below are already shipped.

### M23 — Quality pass (app-eval until-100) — DONE
- **User value:** faster first load, accessible questionnaires, honest share pages, and safer data handling.
- **Implemented:** Firestore/Storage SDKs load on first use (landing and quick start 236/254 KB gzip first-load JS, budget 300 KB); circle text colors meet 4.5:1 (`ink` shades); public pages show the statement baked into the card (`ikigaiCardStatement`) and owners see when their card is out of date; "Clear ideas" keeps the shortlist and current choice; the image download proxy accepts only the app's bucket; React Doctor 100; production `npm audit` 0. Tests now cover route-handler and server-action authorization, Firestore/Storage rules on the emulators (CI job), account deletion, and `env.sample` drift.
- **Follow-up (2026-10-22):** text moved from `gpt-4o` (API shutdown 2027-01-14) to `gpt-6.1-sol` and card backgrounds from deprecated Fireworks SDXL to OpenAI `gpt-image-2.5-flare`. Signed-in checks then fixed share-link overflow on phones, a hydration mismatch in share links, late writes after sign-out, edits lost between two open tabs, and focused controls hidden behind pinned bars. Production smoke probes run after each production deploy.

### Out of scope / non-goals (for now)

- Distributed rate limiting is implemented with Firestore (`_rateLimits`), so a Redis store is not required for the current quotas.
- New major product directions unsupported by the current app (teams, payments, coaching marketplace, etc.).
- Large structural refactors or test-suite build-outs as standalone initiatives — add tests with the features they cover.

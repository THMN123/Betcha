# Betcha

Challenge friends to quick arcade games (Cyber Snake, 2048 Neon Rush, Neon Reflex Dodge).
Everyone buys in with **play credits**, plays the same game, and the highest score takes the pot (minus a 5% fee).
Tied players split the prize for the places they share equally. Credits have no cash value (yet).

## The website

Signed-out visitors land on a landing page (`/`) that explains Betcha, with **Log in** and **Sign up** buttons that open
the sign-in form (`/login`, `/signup`). After signing in, `/` is the app itself. `/download` has the Android app with
install instructions (see [Publishing an app build](#publishing-an-app-build)). These pages live in `src/components/site/`;
`vercel.json` serves `index.html` for `/login`, `/signup` and `/download`. The Android app skips the landing page and
opens on its own welcome screen.

## How a match works

1. Host creates a lobby (game, buy-in, 2/4/8 players, winner-takes-all or 70/30) and shares the invite link or code.
2. Friends open the link, sign in, and are joined automatically. Their buy-in is held until the match ends.
3. Everyone taps **I'm ready**; the host taps **Start match**. All players are pulled into the game.
4. Each player gets one run, and every player in the match gets the identical game (same seed). Runs must be started
   within 2 minutes of the match starting. When a run ends, the browser sends its input log; the `verify-run` Edge Function
   replays it with the same game code and records the server-computed score. When the last run is verified the match
   settles. If someone never finishes, any player can end the match after start + 2 min + round time + 1 min (no-shows score 0).
5. Before the start, players can leave for a refund; if the host cancels, everyone is refunded.

All of this runs server-side: clients can read data but every credit movement goes through database functions, and
scores can only be recorded by the `verify-run` Edge Function after it has replayed the run.

### Anti-cheat model

- Games are deterministic simulations in `supabase/functions/_shared/games/`, shared by the browser and the server.
  **Every new game must follow the same pattern** (pure `init/applyInput/step`, seeded RNG, no `Math.random`/`Date`).
- Seeds are random (OS CSPRNG), stored in `match_seeds` (unreadable by players) and revealed only when a run begins.
- The server rejects malformed logs, inputs after the game ended, runs that finish faster than real time, late runs,
  and second attempts. Rejected runs score 0 and keep their input log and reason in `runs` for review.
- Bots/solvers: every verified run gets fair-play signals (`_shared/games/signals.ts`): superhuman input rate,
  superhuman reaction (Neon Dodge), within 10% of the *best possible* run for the seed (Neon Dodge, computed exactly by
  `dodge_solver.ts`), and per-game score thresholds from the `settings` table. If a run that would win money is flagged,
  the match goes to **under_review**: the pot stays in escrow until an admin releases it, disqualifies the flagged player(s),
  or voids the match (full refunds). Flags never change scores by themselves.
- New accounts are limited to small stakes (`settings`: `new_account_max_buy_in_cents`, `new_account_min_completed_matches`).
- Neon Dodge has no score cap: walls keep speeding up and arriving closer together, so even perfect play crashes
  (~55-60s); the score is time survived. Snake and 2048 are time-limited.

### Money / ledger

- All amounts are integer **cents**. Every movement is a double-entry ledger transaction (`ledger_transactions`,
  `ledger_entries`) whose entries sum to zero; rows are append-only. Balances live in `account_balances`:
  `user:<id>`, `escrow:<match>`, `platform:fees` (your 5% revenue + split remainders), `platform:promotions`
  (free credits issued, negative).
- Integrity check (SQL editor): `select * from ledger_check();` (also shown on the admin panel).

### Admins

Make an account an admin in the SQL editor: `update profiles set is_admin = true where email = 'you@example.com';`
Admins get a **fair-play review** panel on their Profile tab.

Tune review/stake settings in the SQL editor, e.g.
`update settings set value = '{"neondodge": 2700, "snake": 15000}' where key = 'review_score_above';`

Run the game tests with `cd supabase/functions && deno test _shared/games/`.

## Survey Showdown (family game night)

A team survey game for a room full of people, no credits and no account needed. Home → **Survey Showdown**
(or "Family game night" on the sign-in screen).

1. **Host a game** on one phone: pick 3, 4 or 5 rounds, the Lightning round on or off, and "Family friendly"
   (hides 60 adult questions). Everyone else scans the QR code, opens the invite link or types the 5-letter code.
   One extra device can join as **TV screen**: it shows the board big for the room and isn't on a team. Use a smart TV's
   browser or a laptop on the TV (HDMI or casting): open the website → Survey Showdown → **Join with a code** → turn on
   **Use as the TV screen** → **Show the board here**, then **Full screen**. During the Lightning round the TV keeps
   player 1's answers covered while player 2 answers.
2. **Make teams**: players are split at random into two teams; any number works (odd numbers give one team an extra
   player). Each team sits together. The host can shuffle again or move someone; late arrivals go to the smaller team.
3. **Rounds**: one player from each team steps up for the **face-off** and buzzes in. The best answer wins the choice
   to **play or pass**. The playing team answers in turn (whoever is "Up"); 3 strikes and the other team gets one
   **steal** to take the whole bank. Later rounds count double, then triple. A tie at the end goes to sudden death.
4. **Lightning round**: the winning team picks two players. Player 1 answers 5 questions in 20 seconds while player 2
   looks away; player 2 then gets 25 seconds and must not repeat player 1's answers. 200 points together wins.

**Names:** each person types their name the first time they host or join. The phone remembers it, so the next game
already has it filled in. Signed-in players start with their profile name and can type a different one for game night.
To change your name at any time, even in the middle of a game, do either of these:

- Tap your name in the lobby.
- Open the **⋯** menu and choose **Change my name**.

Everyone sees the new name straight away, and the phone keeps it for next time.

**Judging answers.** Answers are typed and judged on the host's phone. Most are judged right there, instantly:

- Spelling slips, plurals, little words ("my", "the"), number words, and British spellings ("colour") are all fine.
- **Meanings**, from the free WordNet dictionary: synonyms and kinds of things. "Laptop" is a computer, "jeans" and
  "a dress" are clothes, "cologne" is perfume. `src/party/words.json` holds the 26,000 words linked to the answers.
- **How we say it here**: Lesotho and Southern African English and Sesotho, in `src/party/regional.ts`. For example
  "results" or "marks" for a report card, "robot" for a traffic light, "takkies" for sneakers, "koloi" for a car.
  Add a line there to teach it more.
- **The AI judge, for sentences.** When the game's own judge would give a strike, the host's phone asks the
  `party-judge` Edge Function, which asks Google's Gemini (free plan) which survey answer it means. Every screen shows
  "Checking the survey…" for a second or two, then the answer turns over, or the strike stands. "To wake up" counts
  for "Get Out Of Bed", "the baby is crying" for "New Baby", "pour cold water on you" for "Splash With Water". In the
  Lightning round the clock never waits: answers are checked in the background, before they're revealed. Nobody is
  shown the hidden answers, not even the host. Only the question, the survey's answers and the typed answer are sent,
  never names. Verdicts are kept (`party_ai_verdicts`), so the same answer is instant the next time, for every host.
  A broader word doesn't count for a specific answer ("food" isn't "Chocolate"), nor does a different thing of the
  same kind ("horror" isn't "Crime Drama"). If a Gemini model is busy or slow, the function asks the next one
  (failures are noted in `party_ai_errors`). Without internet, or if the free allowance runs out, the game judges on
  its own as before, and tries the AI judge again after a few seconds.
- **Better or worse words**: "poor service", "terrible service" and "the service was shocking" count for "Bad Service"
  even without the AI judge; "good service" doesn't.
- The host can still **Take back a strike** from the host menu when the whole room agrees.

To rebuild the meanings after changing the questions: `sudo apt-get install wordnet-base`, `pip install wordfreq`,
then `python3 scripts/party_words.py src/party/questions.json src/party/words.json`.

The host's phone runs the game: other phones send their moves to it over Supabase Realtime broadcast. If it
reloads, it resumes the same game, and players who drop out rejoin where they were. Code: `src/party/` (rules in `engine.ts`, tests in `engine.test.ts`: `npx tsx src/party/engine.test.ts`),
screens in `src/components/party/`. The 3,852 questions in `src/party/questions.json` are built from the question
spreadsheet with `python3 scripts/party_questions.py questions.xlsx src/party/questions.json`.

## Midnight Mafia (secret roles)

The second party game: a hidden-role game for a room of 4 or more, no credits and no account needed. Home →
**Midnight Mafia** (also on the website's landing page and the sign-in screen). Invite links look like `/?mafia=CODE`.
The phones are the narrator, so everyone plays.

1. **Host a game** and pick the settings: how many Mafia (Auto is 1 per 3–4 players), Doctor, Detective, Jester,
   twist cards, 2/3/5 minutes of talk a day, and whether a player's role is shown when they're out. Others join with the
   code, QR or link. A TV can join as the narrator screen, as in Survey Showdown.
2. **Roles**: each phone deals its player a role. Hold the card to peek, let go to hide it. The Mafia see their partners.
3. **Night**: *everyone* taps a name, so nobody can tell roles apart by who's tapping. The Mafia pick a target (they
   see each other's picks and can change theirs until morning), the Doctor protects someone (not the same person two
   nights running), the Detective investigates and learns the answer straight away, and everyone else picks who they
   suspect. The night ends a few seconds after the last tap (longer if the Mafia disagree), or after 90 seconds.
4. **Morning**: who was taken (or saved by the Doctor), the town's top suspect from the hunches, and the day's
   **twist card**.
5. **Day**: talk against the clock, then **vote**. Most votes goes out; a tie, or more "skip" votes, saves everyone.
   Votes can change until everyone has voted plus 5 seconds.
6. The town wins when every Mafia member is out; the Mafia win when they match the rest. The Jester wins alone by
   getting voted out. Players who are out see every role ("ghosts": no talking!).

**The twist:** every morning a twist card changes the rules for the day:

| Card | What it does |
| --- | --- |
| 🎩 The Mayor | A random player's vote counts twice |
| 🙈 Secret ballot | Votes stay hidden until the vote closes |
| ⏱️ Rush hour | Only 60 seconds to talk |
| 🤫 Silent minute | No speaking for the first minute |
| 🗝️ A whisper | One player is secretly told someone who is NOT Mafia |
| 🔥 Revenge | Whoever is voted out takes one more player down with them |
| 🌕 Full moon | Tonight the Doctor can't save anyone |
| 🕊️ Second chance | Whoever is voted out survives, but their role is shown to all |
| 🪑 Hot seat | A random player answers three yes-or-no questions from the town |

**Keeping secrets.** The game runs on the host's phone like Survey Showdown, over Supabase Realtime broadcast, where
every message reaches every phone. So each phone makes its own key pair (P-256, kept on the phone), and the host's
phone seals each player's secrets (role, Mafia partners and picks, the Detective's findings, a whisper) with a key
only that player shares with it (ECDH + AES-GCM). Players seal their night picks for the host the same way. A key can
only be changed in the lobby, so nobody can swap in their own key mid-game. The host's phone does hold every role:
the screen never shows them, but the host plays on their honour. Very old browsers without Web Crypto get their
secrets unsealed.

Code: rules in `src/mafia/engine.ts` (tests: `npx tsx src/mafia/engine.test.ts`), networking in
`src/mafia/useMafiaRoom.ts`, sealing in `src/mafia/seal.ts`, screens in `src/components/mafia/`.

## Game music

Every game has its own original theme, looping seamlessly while you play (all melodies and arrangements were written
for Betcha):

| Game | Track | Style |
| --- | --- | --- |
| Cyber Snake | `public/music/snake.mp3` | synthwave, 120 BPM |
| 2048 Neon Rush | `public/music/2048.mp3` | future-funk, 108 BPM |
| Neon Reflex Dodge | `public/music/neondodge.mp3` | electro-house, 140 BPM |
| Survey Showdown | `showdown-intro.mp3` + `showdown-theme.mp3` | brassy game-show disco, 135 BPM, concert C: trumpet lead, two trombones, horn, electric bass, tambourine, drums |
| Survey Showdown, Lightning round | `showdown-lightning.mp3` | slow, dark suspense loop (72 BPM, C minor, ticking clock and heartbeat) |
| Midnight Mafia, day | `mafia-theme.mp3` | sly noir swing, 116 BPM, D minor: muted trumpet, walking upright bass, brushes, piano, vibes, tenor sax |
| Midnight Mafia, night | `mafia-night.mp3` | hushed night loop, 60 BPM, D minor: tremolo strings, pizzicato, a music-box celesta, crickets and wind |

Midnight Mafia plays its day theme loud in the lobby, at dawn and at the verdict, quietly while people talk and vote, and
switches to the night loop at night. Its sound effects (`public/sfx/mafia-*.mp3`, all original): a harp and strings when
roles are dealt, a gong and an owl at nightfall, birds and a horn at dawn, "dun… dun… DUNNN" for someone taken, a harp
and choir when the Doctor saves them, a twist-card sparkle, three gavel raps for the vote, an organ and gong for someone
voted out, a shrug when nobody is, a burst of flame for Revenge, a circus slide whistle when the Jester wins, a fanfare
and cheering when the town wins, and thunder when the Mafia do. They sync across phones the same way as Survey Showdown's.

- Arcade games play their theme loud on the title and results screens and lower during a run.
- Survey Showdown opens with a short fanfare, then:
  - the theme plays loud in the lobby and between rounds;
  - it drops right down to quiet while teams answer;
  - the Lightning round switches to the dark loop;
  - the fanfare comes back at the end of the game.
- Where it plays:
  - **No TV:** every phone plays the music, all in step, so the room hears one song.
  - **TV connected:** only the TV plays, like on the show. If the TV drops out, the phones pick the music back up.
  - Anyone can switch it on or off for their own device with the music button.
- How the phones stay in step:
  - The host's phone stamps the moment each stretch of music starts: the theme, the Lightning loop, and the closing
    fanfare.
  - Every other device measures how far its clock is from the host's: it pings the host, keeps the fastest reply, and
    halves the round trip.
  - From that, each device works out which part of the song should be coming out of its speaker, allowing for its own
    audio delay.
  - Every 3 seconds each device checks that it is still on that spot, and slides back into step if it is off by more
    than 30 ms.
  - Bluetooth speakers and headphones add a delay that some phones don't report, so those can sound slightly behind.
- Game-show sound effects play from the same place as the music: the TV, or every phone in step when there's no TV.
  All of them are original:

  | When | Sound |
  | --- | --- |
  | An answer turns over | a whoosh and a bell ding, timed so the card lands on the ding |
  | The number one answer | a bigger sparkle and brass hit |
  | A wrong answer | the buzzer |
  | A face-off buzz-in | a bright buzz |
  | A team takes control | a brass bump |
  | A steal | "dun dun DAAA" and applause |
  | A round is won | a short fanfare and applause |
  | Teams are made | a drum build and brass hit |
  | Lightning round answers | a ding for points, "eh-eh" for none |
  | The Lightning clock | tick-tock through the last 5 seconds, a horn at time up |
  | The game is won | the crowd cheering |

  Each phone plays every sound 0.3 s after it happens on the host's phone, at the same moment as the others.
- The sound switch in the header mutes everything.
- Browsers start sound only after a tap. Until then the button says **Tap for music** (on a TV, tapping **Full screen** also works).

The player is `src/lib/music.ts`: tracks load the first time a game opens, loop with no gap, crossfade, and pause
when the app goes to the background. To change a track, edit and re-render it:

```bash
sudo apt-get install -y fluidsynth musescore-general-soundfont
pip install numpy scipy mido
python3 scripts/music/showdown.py    # Survey Showdown theme, intro, Lightning loop
python3 scripts/music/arcade.py      # Snake, 2048, Neon Dodge
cp scripts/music/out/*.mp3 public/music/
python3 scripts/music/sfx.py         # Survey Showdown sound effects
python3 scripts/music/mafia.py       # Midnight Mafia theme, night loop and sound effects
cp scripts/music/out/mafia-theme.mp3 scripts/music/out/mafia-night.mp3 public/music/
cp scripts/music/out/sfx/*.mp3 public/sfx/
```

The Survey Showdown brass, bass and drums are General MIDI instruments (MuseScore's sound font) rendered by
fluidsynth. The arcade tracks use the small synthesizer in `scripts/music/synth.py`. Each loop is rendered three
times over and the middle copy kept, so reverb tails wrap around and the loop point is seamless.

## One-time Supabase setup

1. **Create the tables and functions.** Supabase dashboard → SQL Editor → New query → paste the contents of
   `supabase/migrations/001_multiplayer.sql` → Run. It is safe to run again later.
2. **Verified runs + ledger.** Paste and run `supabase/migrations/002_verified_runs.sql` and then
   `003_ledger_ties_review.sql` too (001/002 refuse to re-run once 003 is applied), then deploy the Edge Function with
   the [Supabase CLI](https://supabase.com/docs/guides/cli): `supabase login`, `supabase link --project-ref YOUR-REF`,
   `supabase functions deploy verify-run`. Do these together with deploying the new app version: the old app can't
   submit scores once 002 is applied, and the new app can't without it.
   Then run `004_server_time.sql`, `005_admin_void.sql` and `006_resumable_runs.sql` (each is safe to re-run).
   006 makes starting a run safe to retry, so a lost reply or a page reload can't cost a player their run.
   Apps from before 006 keep working after it is applied.
   Then run `007_refund_requests.sql`. From 007 on, a match only ends when every player has finished (win, lose
   or draw). If it can't finish, a player asks for a refund with a reason, every player acknowledges it, and an admin
   approves or rejects it in Profile → Admin. Deploy the new app with it: the old app's "End match now" stops working.
   Then run `008_party_ai_judge.sql` and `009_party_ai_errors.sql`, and set up Survey Showdown's AI judge
   (optional: without it the game judges answers on its own):
   - Get a free Gemini API key at aistudio.google.com ("Get API key"). No card is needed.
   - Supabase dashboard → Edge Functions → Secrets: add `GEMINI_API_KEY` with that key. To use other models, add
     `GEMINI_MODEL` with a comma-separated list, tried in order (default
     `gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3-flash-preview`).
   - Deploy the function: `supabase functions deploy party-judge`.
3. **Email sign-up.** Works out of the box. If "Confirm email" is on (Authentication → Sign In / Providers → Email),
   players must click the link in their inbox first; turn it off for instant sign-up while testing.
4. **Optional: Google sign-in.** Authentication → Sign In / Providers → Google: enable it and add your Google OAuth client.
   Add your site URL under Authentication → URL Configuration.
5. **Optional: Play as Guest.** Authentication → Sign In / Providers → enable "Allow anonymous sign-ins".
6. **Realtime** is enabled by the SQL script. If lobbies don't update live, check Database → Publications →
   `supabase_realtime` includes `matches`, `match_players`, `profiles`, `transactions`. (The app also refreshes every 15s
   and whenever the tab regains focus, so it still works without realtime, just slower.)

## Run locally

Prerequisites: Node.js (24+ for the Android tooling)

```bash
npm install
```

Optionally create `.env.local` with your own project (otherwise the built-in project URL/key are used):

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-anon-key
```

```bash
npm run dev
```

## Android app

The Android app is this web app, built and bundled into an APK with [Capacitor 9](https://capacitorjs.com)
(`capacitor.config.ts`, `android/`). It starts instantly from local files and talks to Supabase directly, so
every web change ships in the next APK. Around the WebView it adds native pieces where they matter:

- **Native launch screen** (Android 12 splash API, backported to 8-11) that stays up until the first screen is ready.
- **Native screens** when the web app can't run: the phone's Android System WebView is missing or too old
  (Tailwind v4 needs Chromium 111+; it links to the Play Store update), or the WebView crashes (restart screen,
  no app crash; match runs resume from their checkpoint).
- **Native "No internet" banner**, and the WebView's online/offline state kept in sync so unsent runs retry at once.
- **Google sign-in in a Chrome Custom Tab** (Google blocks sign-in inside WebViews) with PKCE, returning through
  the `com.betcha.app://auth-callback` deep link; email confirmation and password-reset links come back the same way.
- **Invite links** (`https://betcha-theta.vercel.app/?room=CODE`) open the app when it's installed
  (verified App Links via `public/.well-known/assetlinks.json`) and join the match after sign-in.
- **Android back button/gesture**: closes the open sheet, leaves the game (same confirm as the X button),
  goes back to Home, then sends the app to the background.
- Native **share sheet** and **clipboard** for invites, **haptics** for game controls/tabs/results, **screen kept on**
  during games, edge-to-edge layout with safe areas, portrait lock, adaptive + themed (Android 13) icon.

The web/native glue lives in `src/native/` (it does nothing in a normal browser); the native code is in
`android/app/src/main/java/com/betcha/app/`.

### Install on a phone

Open https://betcha-theta.vercel.app/download on the phone, tap **Download APK** and follow the steps on that page
(allow "Install unknown apps" for Chrome when Android asks). Works on Android 8.0 or newer, any CPU type (the APK has
no native libraries).

### Publishing an app build

The download page (`/download`) lists every build in `public/downloads/builds.json`, newest first, with the APKs
next to it, so a build is published by deploying the website. It also lists GitHub Releases of this repository that have
a release-signed `.apk` attached (CI publishes there, see below).

1. Bump `"version"` in `package.json` (e.g. `1.2.1`). The Android version code comes from it (1.2.1 → 10201), so every
   new version installs over the previous one.
2. Build it signed with the release key: `npm run android:apk`.
3. Add it to the download page, with a few bullet points on what's new:

   ```bash
   node scripts/add-build.mjs android/app/build/outputs/apk/release/app-release.apk 1.2.1 "- What changed\n- Another change"
   ```

4. Commit `public/downloads/` and deploy the website (push to `main`).

The APKs are kept out of the app itself (`ignoreAssetsPattern` in `android/app/build.gradle`).

### One-time Supabase setting for the app

Authentication → URL Configuration → Redirect URLs → add `com.betcha.app://**` (already done on the built-in
project). Without it, Google sign-in and email links finish on the website instead of returning to the app
(email + password sign-in works either way).

Survey Showdown invite links (`/?party=CODE`) open the app the same way as match invites.

### Build the APK yourself

Prerequisites: Node.js 24+, JDK 21, and the Android SDK (Android Studio installs it; set `ANDROID_HOME`).

```bash
npm install
npm run android:apk
```

The APK is `android/app/build/outputs/apk/release/app-release.apk`. Use `npm run android:open` to work in
Android Studio. After changing web code, run `npm run android:sync` (or `android:apk`) so the app gets the new build.

**Signing key:** every release must be signed with the *same* key, or phones refuse to install it as an update.
Put the key in `android/keystore.properties` (git-ignored, never commit it or the `.jks`):

```
storeFile=/absolute/path/to/betcha-release.jks
storePassword=...
keyAlias=betcha
keyPassword=...
```

Without it, release builds are signed with your local debug key. If you ever change keys, update the fingerprint in
`public/.well-known/assetlinks.json` (`keytool -list -v -keystore betcha-release.jks`) and redeploy the website.

**CI:** `.github/workflows/android.yml` builds an APK on every push that touches the app (download it from the run's
Artifacts) and attaches release-signed APKs to a GitHub Release (and so the download page) when you push a tag like `v1.2.1`. Add the repository secrets
`BETCHA_KEYSTORE_BASE64` (`base64 -w0 betcha-release.jks`), `BETCHA_KEYSTORE_PASSWORD`, `BETCHA_KEY_ALIAS` and
`BETCHA_KEY_PASSWORD` so CI builds use the release key.

## Known limits

- Bot detection flags suspicious wins for human review; it can't prove or rule out cheating on its own. Tune the
  thresholds with real player data before real money.
- Play credits only. Real-money wagering needs a licence/legal opinion, an approved payment provider, KYC/age checks,
  geo-blocking, responsible-gambling controls and an independent security review before launch.

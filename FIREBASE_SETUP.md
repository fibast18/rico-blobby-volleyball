# Rico Volley all-time leaderboard

Production uses the dedicated `rico-volley` Firebase project on Spark. The all-time board is separate from the game’s device-local history. GitHub Pages remains the web host.

GitHub Pages runs with local timer history while `firebase-config.js` is null. The online standings are separate. Do not use another app's Firebase database.

1. With the owner's approval, create a dedicated Firebase project on the no-billing Spark plan under the selected Google account. Enable Anonymous Authentication for entries. Viewing does not require sign-in. The app signs in anonymously behind the scenes when publishing a ranked time.
2. Publish this repository's rules only to that approved project. The design needs no Cloud Functions, custom admin claims, or composite indexes. Never place service-account keys or private tokens in GitHub.
3. Create one Firestore document, `leaderboard/config`, with `id` = `all-time-v1` (string) and `startedAtMs` = the initial go-live time (integer Unix milliseconds). Keep this document in place; there are no seasons or scheduled resets. Do not import existing timer history or seed any scores. The empty shared board is separate from existing phone records.
4. Register the web app, copy only its public web config into `firebase-config.js`, and release using GitHub Pages. Verify that the shared board starts empty. Run a two-session score submission test against the local emulator, not the live board, to keep the public launch empty.
5. Players refresh while online, then start a new AI match. The menu shows the public name in advance. Ranked times use the player name from match start, or Player 1 when blank. No join step or old history import. Fastest winning matches and longest points stay separate by difficulty.

Ranked times come from the game client. Rules protect score ownership, enforce basic validity and separate categories; they are not gameplay verification for prizes or official competition.

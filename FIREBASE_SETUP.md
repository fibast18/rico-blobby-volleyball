# Rico Volley shared leaderboard

The GitHub Pages app runs with local timer history while `firebase-config.js` is null. The online board is separate. Do not connect it to another app's Firebase database.

## Production approval and activation

1. With the owner's approval, create a dedicated Firestore project using the specified Google account. Firebase Authentication should enable only Anonymous for player submissions. Public visitors can read the active board without signing in; players opt in with a public nickname before sharing new results.
2. With approval, publish this repository's Firestore rules to that dedicated project. There is no Cloud Function or custom admin claim to deploy. Each board is one leaderboard category and difficulty and uses a built-in single-field index. Never place service accounts, keys, or admin credentials in GitHub.
3. In the Firebase console, as the project owner, create `championship/current` with `id` = `season-1`, `name` = `Season 1`, and `startedAtMs` as an integer set to the season start in Unix milliseconds. Keep the app configuration null until Firestore and access rules have been checked.
4. Register the web app, copy its public web configuration to `firebase-config.js`, and release through the existing GitHub Pages workflow. Verify the season appears and an opted-in result in one session appears in a second, viewing-only session.
5. In the future, reset both boards by updating only the pointer in `championship/current` to a new unused id (for example `season-2`), name, and start time. Do not delete scores. The previous board becomes a read-only archive for project owners. Older queued results cannot enter a new season and local timer history is unaffected.

Ranked times come from the game client. These rules protect ownership, enforce bounds, and keep the boards separate; they do not verify gameplay or make this suitable for prizes or official competition.

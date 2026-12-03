# Firebase activation

The game is safe to deploy before Firebase is connected. Local history and the offline submission queue continue to work; the online Top 10 shows a setup message.

1. In Firebase Console, create or select a project and add a Web app for `fibast18.github.io`.
2. Enable Authentication providers **Anonymous** and **Google**. Add `fibast18.github.io` to Authentication → Settings → Authorized domains.
3. Create Firestore in production mode. Install Firebase CLI, sign in, then run `firebase use --add` and `firebase deploy --only firestore,functions` from this repository.
4. Copy the Web app configuration object into `firebase-config.js` as `window.RICO_FIREBASE_CONFIG = { ... }`. This object is public project metadata; never add service-account JSON or private keys to the repository.
5. Grant the owner account the custom claim `{ admin: true }` with a one-time trusted Admin SDK script or Cloud Shell. Sign out and back in before using the administrator button.
6. Create `championship/current` in Firestore with `{ id: "season-1", name: "Season 1", number: 1 }`.

The supplied rules require authentication, validate every score, allow a player to improve only their own per-category personal best, and deny all client resets. Season reset/archive is performed only by the callable function after checking the `admin` custom claim.


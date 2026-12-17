/* ==========================================================================
   APTD Prep — configuration
   --------------------------------------------------------------------------
   Two storage modes:

   1) "local"  (default, works right now, no setup)
      Accounts and results live in this browser only, on this device.
      Good for: trying it out, or one person studying on one device.

   2) "firebase" (free tier, ~10 minutes of setup)
      Real accounts shared across devices. People sign in with Google on their
      own phone or laptop and see only their own exams and results. The owner
      signs in with the same button and gets the dashboard.

   To switch to Firebase, fill in the block below from
   Firebase console > Project settings > Your apps > Web app > SDK setup.
   Step-by-step instructions are in DEPLOY.md.
   ========================================================================== */

window.APTD_CONFIG = {

  /* "local" or "firebase" */
  mode: "firebase",

  /* Registration is open: 0 means no cap. */
  seats: 0,

  /* The owner. Put Zaki's Google address here (exact, lower case). This is the
     only place the admin is decided in the app, and firestore.rules carries the
     same list, so the role is enforced by the backend, not by hiding a button. */
  adminEmails: [
    "mhmedzaki543@gmail.com"
  ],

  /* Shown in the header. */
  productName: "APTD Prep",

  /* Default interface language on first visit: "ar" or "en". */
  defaultLang: "ar",

  /* Default exam length in minutes (the real APTD exam gives 2 hours). */
  defaultDurationMin: 120,

  /* The AI panel answers from the question bank itself. There is no external
     model endpoint: free-form AI answers are not part of this build. */

  /* Firebase settings — only read when mode === "firebase". */
  firebase: {
    apiKey: "AIzaSyAtSB3gB-6lcxqKJ5rGCmrya7W4BiLN1sc",
    authDomain: "aptd-161b7.firebaseapp.com",
    projectId: "aptd-161b7",
    storageBucket: "aptd-161b7.firebasestorage.app",
    messagingSenderId: "907467471272",
    appId: "1:907467471272:web:3d97a9d3a9cc5b5b95859d"
  }
};

/* ==========================================================================
   APTD Prep — configuration
   --------------------------------------------------------------------------
   Two storage modes:

   1) "local"  (default, works right now, no setup)
      Accounts and results live in this browser only, on this device.
      Good for: trying it out, or one person studying on one device.

   2) "firebase" (free tier, ~10 minutes of setup)
      Real accounts shared across devices. Each of the 7 people signs in on
      their own phone or laptop and sees only their own exams and results.
      Good for: the real 7-person cohort.

   To switch to Firebase, fill in the block below from
   Firebase console > Project settings > Your apps > Web app > SDK setup.
   Step-by-step instructions are in DEPLOY.md.
   ========================================================================== */

window.APTD_CONFIG = {

  /* "local" or "firebase" */
  mode: "local",

  /* Number of accounts allowed. Zaki asked for 7. */
  seats: 7,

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
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    messagingSenderId: "",
    appId: ""
  }
};

# Connecting Firebase: Google sign-in + the owner dashboard

The site runs today with no setup, in **local mode**: accounts and results live
in that one browser. This document turns on real accounts (Google sign-in, open
registration, shared across devices) and the owner dashboard.

Everything here is on the free Spark plan. No card, no billing.

What I could test without a project: the whole app in local mode, the owner
dashboard rendering and its actions, the sign-in screen both ways, and the rules
file (reviewed line by line, not deployed). What I could **not** test: an actual
Google popup, and the rules as enforced by Google's servers. Those two need the
project to exist.

---

## 1. Create the project (2 minutes)

1. Go to <https://console.firebase.google.com/> and sign in with **Zaki's Google
   account**. The account that creates the project is not automatically the app
   admin; the admin is decided by the email list in step 5.
2. **Create a project** → name it (for example `aptd-prep`) → continue.
3. Google Analytics: not needed. Turn it off.

## 2. Add the web app and copy the config

1. On the project home, click the **web icon `</>`** ("Add app").
2. Nickname: `aptd-prep-web`. Do **not** tick Firebase Hosting for now.
3. Firebase shows a `firebaseConfig` object. Copy those six values into
   `config.js` in the `firebase` block:

```js
firebase: {
  apiKey: "…",
  authDomain: "aptd-prep.firebaseapp.com",
  projectId: "aptd-prep",
  storageBucket: "aptd-prep.firebasestorage.app",
  messagingSenderId: "…",
  appId: "…"
}
```

Then change one line at the top of `config.js`:

```js
mode: "firebase",
```

These values are public by design; they identify the project, they do not grant
access. Access is decided by the rules in step 6.

## 3. Turn on Google sign-in

1. In the console: **Security → Authentication** → **Sign-in method** tab.
2. Click **Google**, switch it **Enable**, pick a support email, **Save**.
3. Still in Authentication, open the **Settings** tab → **Authorized domains**.
   `localhost` is already there. Add the domain the site is served from
   (for example `zaki-aptd.netlify.app`). Without this the popup fails with
   `auth/unauthorized-domain`.

There is no "users" list to manage: registration is open, and anyone who signs
in with Google gets their own account.

## 4. Create the database

1. **Build → Firestore Database → Create database**.
2. Location: pick the closest (for the Gulf, `eur3` or `me-central1` if offered).
3. Start in **production mode** (rules are pasted in step 6).

## 5. Tell the app who the owner is (two places, same address)

1. `config.js`:

```js
adminEmails: ["zaki@gmail.com"],   // his exact Google address, lower case
```

2. `firestore.rules`, the line:

```
function isAdmin() { return signedIn() && mail() in [ "PASTE_ADMIN_EMAIL_HERE" ]; }
```

Replace the placeholder with the same address.

The first list decides whether the Admin tab appears. The second decides whether
the server lets him do anything. **If they disagree, the rules win**, which is
the point: hiding a button is not security.

## 6. Paste the rules

1. **Firestore Database → Rules** tab.
2. Replace the whole file with the contents of `firestore.rules` from this
   project (already edited with his address), then **Publish**.

What those rules do:

- Registration is open: a signed-in Google user may create **only their own**
  profile, with the address Google just proved, and cannot make themselves an
  admin or un-disable themselves.
- Everyone reads and writes only their own results and notes.
- The owner reads every profile and every person's results, can disable an
  account, and can delete results.
- The question bank and settings are readable only by signed-in accounts that
  are not disabled, and writable only by the owner. That is what keeps the study
  content behind a sign-in.
- Everything not listed is denied.

## 7. Try it

1. Open the site. The sign-in screen shows one button: **Continue with Google**.
2. Sign in with a normal account: no Admin tab.
3. Sign in with the owner address: an **Admin** tab appears in the top bar.
4. In the dashboard: every account with its exams, last activity, and status;
   **Disable** stops that account from reading the bank or saving results;
   **Reset results** deletes that person's exams.

## What is still local, and why

- **The uploaded book files** live in the browser's own storage (IndexedDB), not
  in Firestore. They are the user's own copy of a book he bought; uploading them
  to a server would be a bigger decision (cost, copyright, privacy). The bank
  built from them is what gets shared.
- **The Gemini panel** stays off until the proxy step: a small serverless
  function holds the key, the page never sees it. That is the next separate
  piece of work.

## If something goes wrong

| Symptom | Cause |
| --- | --- |
| `auth/unauthorized-domain` on the popup | step 3.3, the site's domain is not in Authorized domains |
| `auth/operation-not-allowed` | Google provider not enabled (step 3.2) |
| Signed in but everything is empty, console shows `permission-denied` | rules not published, or the profile doc was never created |
| Admin tab missing for the owner | the address in `config.js` does not match the Google account exactly |
| Admin tab visible but actions fail with `permission-denied` | the address in `firestore.rules` does not match (step 5.2) |

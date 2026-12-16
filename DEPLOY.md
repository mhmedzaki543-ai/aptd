# Putting it online, and the choices behind it

> **Accounts changed:** sign-in is now Google, registration is open (no 7-seat
> cap), and the owner has a dashboard. The exact console steps are in
> `docs/FIREBASE-SETUP.md`. The app still runs with no setup in local mode.

Three things to set up: hosting, accounts, and (optionally) the AI endpoint.
Hosting and accounts are both free.

---

## 1. Hosting on GitHub Pages

He already has `https://mhmedzaki543-ai.github.io`. The cleanest thing is a second
repository, so this app lives at `https://mhmedzaki543-ai.github.io/aptd/` and does not
touch the CV site.

**Steps (about three minutes, in a browser):**

1. On GitHub, **New repository**. Name it `aptd`. Set it **Public** (Pages needs that on
   the free plan). Do not add a README.
2. Open the new repo → **Add file → Upload files**. Drag in everything from the
   `aptd-prep` folder: `index.html`, `config.js`, the `assets` folder, and the rest.
   Keep the folder structure — `assets/css/…` and `assets/js/…` must stay where they are.
3. **Commit changes**.
4. **Settings → Pages**. Under *Build and deployment*: Source **Deploy from a branch**,
   Branch **main**, folder **/(root)**. **Save**.
5. Wait one to two minutes. The URL appears at the top of that page:
   `https://mhmedzaki543-ai.github.io/aptd/`.

**I could not do this step for you.** My environment has no GitHub credentials for his
account, so I cannot create the repository or push to it. Either he uploads the files as
above, or he gives me a fine-grained token limited to that one repository and I push it.

**Updating later:** change `config.js` (or upload a new bank) → upload the changed file
again → Pages redeploys in about a minute.

**Why not Netlify or Vercel?** Both work and both are free, but they need an account and
a build step that this app does not use. GitHub Pages is one upload with nothing to
configure, and he already has the account.

---

## 2. Accounts: which mode, and why

The app has two modes, set in `config.js`.

### `mode: "local"` (the default)

Accounts, results, notes and the source library live in the browser on that device.
No setup, works immediately, costs nothing.

The catch: seven people on seven devices means seven separate islands. Zaki would not be
able to see anyone else's results, and a person who clears their browser data loses
their history.

### `mode: "firebase"` (what he needs, since the seven are on separate devices)

Real accounts, real sign-in, results stored per person in the cloud. Free tier.

**Setup, about ten minutes:**

1. Go to `console.firebase.google.com` → **Add project**. Name it `aptd-prep`. Google
   Analytics is not needed; you can switch it off.
2. In the project, click the **web** icon (`</>`) to add a web app. Name it `aptd`. Skip
   hosting — GitHub Pages is already serving the files.
3. Firebase shows a config block. Copy it.
4. In `config.js`, paste the values into the `firebase: { … }` block and change
   `mode: "local"` to `mode: "firebase"`. Upload the new `config.js` to GitHub.
5. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable.**
6. **Build → Firestore Database → Create database.** Choose *Production mode* and the
   region closest to him (`europe-west1` is a reasonable default for Egypt).
7. Open the **Rules** tab, paste the contents of `firestore.rules`, and **Publish**.
8. Each of the seven opens the site and creates an account with their own email and a
   password of at least six characters.
9. In **Firestore → users**, each new account appears with `approved: false`. Open each
   one and change it to `true`. Until it is `true`, that person sees only the built-in
   sample questions — that is deliberate, so a stranger who finds the URL cannot read
   the book-derived bank.
10. Import the real question bank: sign in as the admin, open **Library → Question bank**,
    paste or drop the bank JSON, **Check and import**. It goes into Firestore, readable
    only by approved signed-in users.

**Free tier, for scale:** Firestore's Spark plan gives 50,000 reads and 20,000 writes a
day and 1 GiB of storage. Seven people taking a few exams a day is a rounding error
against that. Authentication with email and password is free and unlimited.

**If someone sees only the sample questions** after signing in, their `approved` flag is
still `false` in Firestore.

---

## 3. The AI panel

There is nothing to configure. The panel that sits on every page answers from the
question bank itself: it explains the question on screen using that item's own
explanations and key words, answers "what should I study" from the person's results, and
can copy a complete prompt out for Gemini or ChatGPT if they want to take a question
there themselves.

There is deliberately no model endpoint and no API key in this build: a key in a public
web page is readable by anyone who opens developer tools, and the site serves seven
people. If free-form answers inside the site are wanted later, the right shape is a
small server that holds the key, not a key in the page.

## 4. Where the questions come from

Not from the browser at all. The bank is generated once, from his material, and
imported. `docs/ITEM-PATTERNS.md` describes how the real practice test is analysed so the
generated items match its wording, structure and difficulty rather than being generic
quiz questions.

Practical flow:

1. He uploads the book in parts on **Library → Sources**. Nothing is lost or overwritten
   between parts.
2. He adds the domains file, the handbook, and the practice test in the same place.
3. When all five sources show as received, the bank is generated from them and imported
   through **Library → Question bank**.

The site keeps the source files on the device that uploaded them (IndexedDB, so PDFs are
fine). They are not uploaded anywhere, and they are not published.

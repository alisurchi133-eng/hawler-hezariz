# Browser regression checks

Use Node with Playwright and Chromium installed. From the project root run
`python -m http.server 8091 --bind 127.0.0.1`, then run
`node tools/browser/board.cjs` and `node tools/browser/social.cjs`.
Set CHROMIUM_PATH for an existing Chromium executable.

The social check substitutes a shared in-browser data store for Firebase.
It never contacts real players. It covers username lookup, rejection, re-request,
acceptance, a direct Blitz invite, rejection, resend, synchronized moves and
a premove. It cannot validate production Firebase rules, push delivery, or
concurrent database transactions. The board check exercises real browser
touch and mouse input using a local chess rules engine.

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

V490 runs geometry checks at nine sizes and returns to 390 × 844.
They sample all square centers, check controls and clock bounds, and compare
the board before and after interaction. Set SHOTS=1 to save screenshots in /tmp.
The computer check temporarily renders a 44-ply history ending in mate, then
restores the game. Heap samples use CDP after explicit collection every 200
renders. These are short regression checks, not a long-running memory profile.

The social test includes bidirectional text. TEST_VOICE=offline requires a
network environment with no usable ICE candidates and checks microphone
release on failure. TEST_VOICE=1 requires working local WebRTC networking
and checks inbound audio bytes from synthetic microphones on both peers.
Neither mode verifies real microphones, mobile permissions or NAT traversal.

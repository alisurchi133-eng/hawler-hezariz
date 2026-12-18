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

V491 also checks the two-finger cancel handler, captured material, returning
through the online menu, resignation, replay and practice, a fresh 3+2 match
by mutual agreement, and read-only public spectator updates and cleanup with
a simulated subscription. The network number measures application request
round trips, including server processing. It is not ICMP latency.

Deployment notes

- The optional friendActivity node in Firebase_Rules_FULL.json follows the
  same reader restrictions as friendPresence. Merge it with the active
  database rules to enable busy/playing labels. No game codes are shared.
  Older deployments keep the online/offline display.
- Deploy the Worker with TURN_URLS (comma-separated coturn URIs with ports)
  and TURN_SECRET (Worker secret matching the coturn shared secret) to enable
  relay fallback. The browser uses STUN if the endpoint is unavailable.
  Never put relay credentials or the shared secret in the static site.

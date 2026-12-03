# Secret Hitler Tracker

A phone-first, tap-driven gameplay and voting-pattern tracker for **Secret Hitler** (5–10 players).

Strictly mechanical tracking — **no AI, hints, or deduction assistance**.

**Live app:** https://hw55.github.io/SecretHitler-tracker/

## Features

- **Tap-first Capture screen:** Track nominations (with automatic term-limit enforcement), per-player Ja/Nein votes (with quick presets), Hitler Zone checks (at 3+ Fascist policies), enacted policies, Veto (at 5 Fascist policies), Chaos (at 3 failed elections), and Presidential Powers (Investigate, Policy Peek, Special Election, Execution).
- **At-a-glance Review screen:** Shows Liberal/Fascist policy tracks, Election Tracker pips, and a full round-by-round voting grid highlighting Presidents, Chancellors, votes, and outcomes.
- **Offline & PWA ready:** Plain HTML/CSS/JS with no build step or backend; active game state is saved in `localStorage`, with JSON save/load support.

## Local Development & Tests

Serve the repository locally:

```sh
python3 -m http.server 8000
```

Run the model test suite:

```sh
node tests.js
```

Or open `tests.html` in a browser.

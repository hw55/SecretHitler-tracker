// tests.js — checks against game.js. Run with `node tests.js` or open tests.html.
const Game = typeof require !== "undefined" ? require("./game.js") : window.Game;

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}\n  ${err.stack || err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

function assertEq(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg || "Mismatch"}: expected ${e}, got ${a}`);
}

function assertThrows(fn, msg) {
  let threw = false;
  try {
    fn();
  } catch (_) {
    threw = true;
  }
  if (!threw) throw new Error(msg || "Expected function to throw");
}

function play(events) {
  let log = Game.create();
  for (const e of events) log = Game.append(log, e);
  return Game.replay(log);
}

const P5 = ["Ann", "Bob", "Cal", "Dee", "Eve"];
const P7 = ["Ann", "Bob", "Cal", "Dee", "Eve", "Fay", "Gus"];
const P9 = ["Ann", "Bob", "Cal", "Dee", "Eve", "Fay", "Gus", "Hal", "Ivy"];

test("setup validates player count, uniqueness, and firstPresident", () => {
  assertThrows(() => play([{ type: "setup", players: ["A", "B", "C", "D"], firstPresident: 0 }]));
  assertThrows(() => play([{ type: "setup", players: ["A", "B", "C", "D", "a"], firstPresident: 0 }]));
  assertThrows(() => play([{ type: "setup", players: P5, firstPresident: 5 }]));
  const s = play([{ type: "setup", players: P5, firstPresident: 1 }]);
  assertEq(s.phase, "nominate");
  assertEq(s.currentPresident, 1);
});

test("term limits: at 5 players only last Chancellor is ineligible; at 7 players both President and Chancellor are ineligible", () => {
  const s5 = play([
    { type: "setup", players: P5, firstPresident: 0 },
    { type: "nominate", chancellor: 2 },
    { type: "vote", ja: [0, 1, 2] },
    { type: "enact", policy: "liberal" },
    { type: "claim", chancellorClaim: "LF", presidentClaim: "LLF" }
  ]);
  assertEq(s5.currentPresident, 1);
  // At 5 players, previous President (0) IS eligible, previous Chancellor (2) is NOT
  assert(s5.eligibleChancellors.includes(0), "5p: prev president should be eligible");
  assert(!s5.eligibleChancellors.includes(2), "5p: prev chancellor should be term-limited");

  const s7 = play([
    { type: "setup", players: P7, firstPresident: 0 },
    { type: "nominate", chancellor: 2 },
    { type: "vote", ja: [0, 1, 2, 3] },
    { type: "enact", policy: "liberal" },
    { type: "claim", chancellorClaim: null, presidentClaim: null }
  ]);
  assert(!s7.eligibleChancellors.includes(0), "7p: prev president should be term-limited");
  assert(!s7.eligibleChancellors.includes(2), "7p: prev chancellor should be term-limited");
});

test("majority voting: tie fails election and advances tracker", () => {
  const P6 = ["Ann", "Bob", "Cal", "Dee", "Eve", "Fay"];
  const s = play([
    { type: "setup", players: P6, firstPresident: 0 },
    { type: "nominate", chancellor: 1 },
    { type: "vote", ja: [0, 1, 2] } // 3/6 tie -> fail
  ]);
  assertEq(s.electionTracker, 1);
  assertEq(s.phase, "nominate");
  assertEq(s.currentPresident, 1);
});

test("chaos at 3 failed elections enacts policy without power and resets term limits", () => {
  const s = play([
    { type: "setup", players: P7, firstPresident: 0 },
    { type: "nominate", chancellor: 2 },
    { type: "vote", ja: [0, 1, 2, 3] },
    { type: "enact", policy: "liberal" },
    { type: "claim", chancellorClaim: "LL", presidentClaim: "LLL" },
    // 3 failed elections in a row
    { type: "nominate", chancellor: 3 },
    { type: "vote", ja: [1] },
    { type: "nominate", chancellor: 4 },
    { type: "vote", ja: [2] },
    { type: "nominate", chancellor: 5 },
    { type: "vote", ja: [3] }
  ]);
  assertEq(s.phase, "chaos");
  const afterChaos = play([
    { type: "setup", players: P7, firstPresident: 0 },
    { type: "nominate", chancellor: 2 },
    { type: "vote", ja: [0, 1, 2, 3] },
    { type: "enact", policy: "liberal" },
    { type: "claim" },
    { type: "nominate", chancellor: 3 },
    { type: "vote", ja: [1] },
    { type: "nominate", chancellor: 4 },
    { type: "vote", ja: [2] },
    { type: "nominate", chancellor: 5 },
    { type: "vote", ja: [3] },
    { type: "chaos", policy: "fascist" }
  ]);
  // 2nd fascist policy on 7p would normally trigger investigate, but Chaos ignores powers
  assertEq(afterChaos.fascistPolicies, 1);
  assertEq(afterChaos.electionTracker, 0);
  assertEq(afterChaos.termLimited, []);
  assertEq(afterChaos.phase, "nominate");
  assertEq(afterChaos.currentPresident, 4);
});

test("fascist power tracks: 5p peek, 7p investigate & special election, 9p investigate at 1st", () => {
  const s5 = play([
    { type: "setup", players: P5, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 3 }, { type: "vote", ja: [0, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" }
  ]);
  assertEq(s5.phase, "power");
  assertEq(s5.rounds[s5.rounds.length - 1].power, "peek");

  const s9 = play([
    { type: "setup", players: P9, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2, 3, 4] }, { type: "enact", policy: "fascist" },
    { type: "claim", chancellorClaim: "FF", presidentClaim: "FFF" }
  ]);
  assertEq(s9.phase, "power");
  assertEq(s9.rounds[0].power, "investigate");
  assertEq(s9.rounds[0].chancellorClaim, "FF");
  assertEq(s9.rounds[0].presidentClaim, "FFF");
});

test("special election overrides next president then restores clockwise rotation from caller", () => {
  const s = play([
    { type: "setup", players: P7, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" }, // F1 (no power), pres->1
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" }, // F2 (investigate), pres 1
    { type: "power", target: 3, claim: "liberal" }, // pres->2
    { type: "nominate", chancellor: 4 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" }, // F3 (special_election), pres 2
    { type: "power", target: 6 } // caller was 2, special pres is 6
  ]);
  assertEq(s.currentPresident, 6);
  assertEq(s.currentIsSpecial, true);
  assertEq(s.rounds[1].powerClaim, "liberal");

  // After special election (even if it fails vote), next president should be 3 (clockwise from caller 2)
  let log = Game.create();
  for (const e of [
    { type: "setup", players: P7, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power", target: 3, claim: "fascist" },
    { type: "nominate", chancellor: 4 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power", target: 6 },
    { type: "nominate", chancellor: 5 },
    { type: "vote", ja: [6] } // fails
  ]) log = Game.append(log, e);
  const after = Game.replay(log);
  assertEq(after.currentPresident, 3);
  assertEq(after.currentIsSpecial, false);
});

test("hitler zone: >=3 fascist policies requires hitler check on election pass", () => {
  const s = play([
    { type: "setup", players: P5, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 3 }, { type: "vote", ja: [0, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power" }, // peek
    { type: "nominate", chancellor: 4 },
    { type: "vote", ja: [0, 3, 4] }
  ]);
  assertEq(s.phase, "hitler_check");
  const won = play([
    { type: "setup", players: P5, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 3 }, { type: "vote", ja: [0, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power" },
    { type: "nominate", chancellor: 4 },
    { type: "vote", ja: [0, 3, 4] },
    { type: "hitler_check", isHitler: true }
  ]);
  assertEq(won.phase, "over");
  assertEq(won.winner.team, "fascist");
});

test("execution: non-hitler skips dead player and drops aliveCount to 5; hitler wins for liberals", () => {
  const P6 = ["Ann", "Bob", "Cal", "Dee", "Eve", "Fay"];
  const s = play([
    { type: "setup", players: P6, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 3 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power" }, // peek (pres=2 -> 3)
    { type: "nominate", chancellor: 4 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "hitler_check", isHitler: false }, { type: "enact", policy: "fascist" }, { type: "claim" }, // F4 execution, pres=3
    { type: "power", target: 4, isHitler: false } // kill player 4 -> next pres is 5, aliveCount=5
  ]);
  assertEq(s.aliveCount, 5);
  assertEq(s.dead[4], true);
  assertEq(s.currentPresident, 5);
  // Since aliveCount is now 5, lastElectedPresident (3) is eligible for Chancellor
  assert(s.eligibleChancellors.includes(3), "at 5 alive players, prev president becomes eligible");

  const libWin = play([
    { type: "setup", players: P6, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 3 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power" },
    { type: "nominate", chancellor: 4 }, { type: "vote", ja: [0, 1, 2, 3] }, { type: "hitler_check", isHitler: false }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power", target: 4, isHitler: true }
  ]);
  assertEq(libWin.phase, "over");
  assertEq(libWin.winner.team, "liberal");
});

test("veto unlocks at 5 fascist policies and advances election tracker (can trigger chaos)", () => {
  const s = play([
    { type: "setup", players: P5, firstPresident: 0 },
    { type: "nominate", chancellor: 1 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 1, 2] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "nominate", chancellor: 3 }, { type: "vote", ja: [0, 2, 3] }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power" },
    { type: "nominate", chancellor: 4 }, { type: "vote", ja: [0, 2, 3] }, { type: "hitler_check", isHitler: false }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power", target: 1, isHitler: false }, // 4 alive? wait 5p->4 alive! Still works
    { type: "nominate", chancellor: 2 }, { type: "vote", ja: [0, 2, 3] }, { type: "hitler_check", isHitler: false }, { type: "enact", policy: "fascist" }, { type: "claim" },
    { type: "power", target: 3, isHitler: false },
    { type: "nominate", chancellor: 4 }, { type: "vote", ja: [0, 2, 4] }, { type: "hitler_check", isHitler: false },
    { type: "veto" },
    { type: "claim", chancellorClaim: "FF", presidentClaim: "LFF" }
  ]);
  assertEq(s.vetoUnlocked, true);
  assertEq(s.electionTracker, 1);
  assertEq(s.phase, "nominate");
});

const summary = `${passed} passed, ${failed} failed`;
if (typeof document !== "undefined") {
  document.getElementById("summary").textContent = summary;
} else {
  console.log(summary);
  if (failed > 0) process.exit(1);
}

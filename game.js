// game.js — Secret Hitler game model. Pure functions over an append-only event log.
// No DOM, no globals except the Game namespace. Strictly mechanical state; no hints or AI.
const Game = (() => {
  // Presidential powers unlocked on the Fascist board at policy 1..5 (6th = Fascist win).
  const FASCIST_POWERS = {
    5: [null, null, "peek", "execute", "execute"],
    6: [null, null, "peek", "execute", "execute"],
    7: [null, "investigate", "special_election", "execute", "execute"],
    8: [null, "investigate", "special_election", "execute", "execute"],
    9: ["investigate", "investigate", "special_election", "execute", "execute"],
    10: ["investigate", "investigate", "special_election", "execute", "execute"]
  };

  const CHANCELLOR_CLAIMS = new Set(["LL", "LF", "FF"]);
  const PRESIDENT_CLAIMS = new Set(["LLL", "LLF", "LFF", "FFF"]);
  const INVESTIGATE_CLAIMS = new Set(["liberal", "fascist"]);
  function powerFor(playerCount, fascistCount) {
    if (fascistCount < 1 || fascistCount > 5) return null;
    return FASCIST_POWERS[playerCount][fascistCount - 1];
  }

  function create() {
    return [];
  }

  function append(events, event) {
    const next = [...events, event];
    replay(next); // throws if event is illegal in this position
    return next;
  }

  function aliveIndexes(state) {
    const out = [];
    for (let i = 0; i < state.players.length; i++) {
      if (!state.dead[i]) out.push(i);
    }
    return out;
  }

  function nextAliveClockwise(state, fromIndex) {
    const n = state.players.length;
    for (let offset = 1; offset <= n; offset++) {
      const idx = (fromIndex + offset) % n;
      if (!state.dead[idx]) return idx;
    }
    throw new Error("No alive players remaining.");
  }

  function advancePresidency(state, fromIndex) {
    const anchor = state.specialElectionCaller !== null ? state.specialElectionCaller : fromIndex;
    state.specialElectionCaller = null;
    state.currentPresident = nextAliveClockwise(state, anchor);
    state.currentIsSpecial = false;
  }

  function termLimitedIndexes(state) {
    if (!state.players) return [];
    const limited = [];
    if (state.lastElectedChancellor !== null && !state.dead[state.lastElectedChancellor]) {
      limited.push(state.lastElectedChancellor);
    }
    if (
      aliveIndexes(state).length > 5 &&
      state.lastElectedPresident !== null &&
      !state.dead[state.lastElectedPresident] &&
      !limited.includes(state.lastElectedPresident)
    ) {
      limited.push(state.lastElectedPresident);
    }
    return limited;
  }

  function eligibleChancellors(state) {
    if (!state.players) return [];
    const limited = new Set(termLimitedIndexes(state));
    return aliveIndexes(state).filter((i) => i !== state.currentPresident && !limited.has(i));
  }

  function checkPlayerIndex(state, idx, label) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.players.length) {
      throw new Error(`${label} is out of range.`);
    }
  }

  function checkAliveIndex(state, idx, label) {
    checkPlayerIndex(state, idx, label);
    if (state.dead[idx]) throw new Error(`${label} is eliminated.`);
  }

  function applySetup(state, event) {
    if (state.players) throw new Error("Setup has already been done.");
    const players = event.players;
    if (!Array.isArray(players) || players.length < 5 || players.length > 10) {
      throw new Error("Enter between 5 and 10 players.");
    }
    if (players.some((name) => typeof name !== "string" || !name.trim())) {
      throw new Error("Player names can't be blank.");
    }
    if (new Set(players.map((name) => name.trim().toLowerCase())).size !== players.length) {
      throw new Error("Player names must be unique.");
    }
    if (!Number.isInteger(event.firstPresident) || event.firstPresident < 0 || event.firstPresident >= players.length) {
      throw new Error("Pick a first President from the players.");
    }
    state.players = players.map((name) => name.trim());
    state.dead = state.players.map(() => false);
    state.currentPresident = event.firstPresident;
    state.currentIsSpecial = false;
    state.specialElectionCaller = null;
    state.lastElectedPresident = null;
    state.lastElectedChancellor = null;
    state.liberalPolicies = 0;
    state.fascistPolicies = 0;
    state.electionTracker = 0;
    state.rounds = [];
    state.winner = null;
    state.phase = "nominate";
  }

  function applyNominate(state, event) {
    if (state.phase !== "nominate") throw new Error("Cannot nominate right now.");
    checkAliveIndex(state, event.chancellor, "Chancellor");
    if (!eligibleChancellors(state).includes(event.chancellor)) {
      throw new Error("That player is not eligible to be Chancellor.");
    }
    state.rounds.push({
      number: state.rounds.filter((r) => !r.chaos).length + 1,
      chaos: false,
      president: state.currentPresident,
      chancellor: event.chancellor,
      isSpecialElection: state.currentIsSpecial,
      ja: null,
      passed: null,
      hitlerChecked: false,
      policy: null,
      vetoed: false,
      chancellorClaim: null,
      presidentClaim: null,
      power: null,
      powerTarget: null,
      powerClaim: null
    });
    state.phase = "vote";
  }

  function applyVote(state, event) {
    if (state.phase !== "vote") throw new Error("No nomination is open for a vote.");
    if (!Array.isArray(event.ja)) throw new Error("Ja votes must be a list of players.");
    for (const idx of event.ja) checkAliveIndex(state, idx, "Voter");
    if (new Set(event.ja).size !== event.ja.length) throw new Error("A player cannot vote twice.");

    const round = state.rounds[state.rounds.length - 1];
    const aliveCount = aliveIndexes(state).length;
    round.ja = [...event.ja].sort((a, b) => a - b);
    round.passed = round.ja.length > aliveCount / 2;

    if (round.passed) {
      state.electionTracker = 0;
      state.lastElectedPresident = round.president;
      state.lastElectedChancellor = round.chancellor;
      state.phase = state.fascistPolicies >= 3 ? "hitler_check" : "legislative";
    } else {
      state.electionTracker += 1;
      if (state.electionTracker >= 3) {
        state.phase = "chaos";
      } else {
        advancePresidency(state, round.president);
        state.phase = "nominate";
      }
    }
  }

  function applyHitlerCheck(state, event) {
    if (state.phase !== "hitler_check") throw new Error("Not waiting for Hitler check.");
    if (typeof event.isHitler !== "boolean") throw new Error("isHitler must be true or false.");
    const round = state.rounds[state.rounds.length - 1];
    round.hitlerChecked = true;
    if (event.isHitler) {
      state.winner = { team: "fascist", reason: "Hitler elected Chancellor" };
      state.phase = "over";
    } else {
      state.phase = "legislative";
    }
  }

  function checkPolicyWin(state) {
    if (state.liberalPolicies >= 5) {
      state.winner = { team: "liberal", reason: "5 Liberal policies enacted" };
      state.phase = "over";
      return true;
    }
    if (state.fascistPolicies >= 6) {
      state.winner = { team: "fascist", reason: "6 Fascist policies enacted" };
      state.phase = "over";
      return true;
    }
    return false;
  }

  function applyEnact(state, event) {
    if (state.phase !== "legislative") throw new Error("No government is in legislative session.");
    if (event.policy !== "liberal" && event.policy !== "fascist") {
      throw new Error("Policy must be 'liberal' or 'fascist'.");
    }
    const round = state.rounds[state.rounds.length - 1];
    round.policy = event.policy;
    if (event.policy === "liberal") {
      state.liberalPolicies += 1;
    } else {
      state.fascistPolicies += 1;
    }
    if (checkPolicyWin(state)) return;

    const power = event.policy === "fascist" ? powerFor(state.players.length, state.fascistPolicies) : null;
    if (power) round.power = power;
    state.phase = "claim";
  }

  function applyVeto(state) {
    if (state.phase !== "legislative") throw new Error("No government is in legislative session.");
    if (state.fascistPolicies < 5) throw new Error("Veto power is not unlocked yet.");
    const round = state.rounds[state.rounds.length - 1];
    round.vetoed = true;
    state.electionTracker += 1;
    state.phase = "claim";
  }

  function applyClaim(state, event) {
    if (state.phase !== "claim") throw new Error("Not waiting for policy claims.");
    const chClaim = event.chancellorClaim ?? null;
    const prClaim = event.presidentClaim ?? null;
    if (chClaim !== null && !CHANCELLOR_CLAIMS.has(chClaim)) {
      throw new Error("Invalid Chancellor claim.");
    }
    if (prClaim !== null && !PRESIDENT_CLAIMS.has(prClaim)) {
      throw new Error("Invalid President claim.");
    }
    const round = state.rounds[state.rounds.length - 1];
    round.chancellorClaim = chClaim;
    round.presidentClaim = prClaim;

    if (round.vetoed && state.electionTracker >= 3) {
      state.phase = "chaos";
    } else if (round.power) {
      state.phase = "power";
    } else {
      advancePresidency(state, round.president);
      state.phase = "nominate";
    }
  }

  function applyChaos(state, event) {
    if (state.phase !== "chaos") throw new Error("Election tracker has not reached 3.");
    if (event.policy !== "liberal" && event.policy !== "fascist") {
      throw new Error("Chaos policy must be 'liberal' or 'fascist'.");
    }
    const prevRound = state.rounds[state.rounds.length - 1];
    state.rounds.push({
      number: null,
      chaos: true,
      policy: event.policy
    });
    state.electionTracker = 0;
    state.lastElectedPresident = null;
    state.lastElectedChancellor = null;
    if (event.policy === "liberal") {
      state.liberalPolicies += 1;
    } else {
      state.fascistPolicies += 1;
    }
    if (checkPolicyWin(state)) return;
    advancePresidency(state, prevRound.president);
    state.phase = "nominate";
  }

  function applyPower(state, event) {
    if (state.phase !== "power") throw new Error("No presidential power is active.");
    const round = state.rounds[state.rounds.length - 1];
    const power = round.power;

    if (power === "peek") {
      advancePresidency(state, round.president);
      state.phase = "nominate";
      return;
    }

    checkAliveIndex(state, event.target, "Target");
    if (event.target === round.president) {
      throw new Error("President cannot target themselves.");
    }
    round.powerTarget = event.target;

    if (power === "investigate") {
      const claim = event.claim ?? null;
      if (claim !== null && !INVESTIGATE_CLAIMS.has(claim)) {
        throw new Error("Investigation announcement must be 'liberal', 'fascist', or null.");
      }
      round.powerClaim = claim;
      advancePresidency(state, round.president);
      state.phase = "nominate";
    } else if (power === "special_election") {
      state.specialElectionCaller = round.president;
      state.currentPresident = event.target;
      state.currentIsSpecial = true;
      state.phase = "nominate";
    } else if (power === "execute") {
      if (typeof event.isHitler !== "boolean") throw new Error("Specify whether the executed player was Hitler.");
      state.dead[event.target] = true;
      if (event.isHitler) {
        state.winner = { team: "liberal", reason: "Hitler executed" };
        state.phase = "over";
      } else {
        advancePresidency(state, round.president);
        state.phase = "nominate";
      }
    }
  }

  const HANDLERS = {
    setup: applySetup,
    nominate: applyNominate,
    vote: applyVote,
    hitler_check: applyHitlerCheck,
    enact: applyEnact,
    veto: applyVeto,
    claim: applyClaim,
    chaos: applyChaos,
    power: applyPower
  };

  function replay(events) {
    const state = {
      players: null,
      dead: null,
      currentPresident: null,
      currentIsSpecial: false,
      specialElectionCaller: null,
      lastElectedPresident: null,
      lastElectedChancellor: null,
      liberalPolicies: 0,
      fascistPolicies: 0,
      electionTracker: 0,
      rounds: [],
      winner: null,
      phase: "setup"
    };
    for (const event of events) {
      if (state.phase === "over") throw new Error("The game is already over.");
      const handler = HANDLERS[event && event.type];
      if (!handler) throw new Error(`Unknown event type: ${event && event.type}`);
      handler(state, event);
    }
    return {
      ...state,
      aliveCount: state.players ? aliveIndexes(state).length : 0,
      termLimited: termLimitedIndexes(state),
      eligibleChancellors: eligibleChancellors(state),
      vetoUnlocked: state.fascistPolicies >= 5,
      hitlerZone: state.fascistPolicies >= 3,
      boardPowers: state.players ? FASCIST_POWERS[state.players.length] : null
    };
  }

  return { create, append, replay, powerFor, FASCIST_POWERS };
})();

if (typeof module !== "undefined") module.exports = Game;

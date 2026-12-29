(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const LOGICAL_W = 960;
  const LOGICAL_H = 540;
  canvas.width = LOGICAL_W;
  canvas.height = LOGICAL_H;

  const W = LOGICAL_W;
  const H = LOGICAL_H;
  const CENTER_X = W / 2;
  const CENTER_Y = H / 2;

  // UI elements
  const titleOverlay = document.getElementById("title-overlay");
  const pauseOverlay = document.getElementById("pause-overlay");
  const endOverlay = document.getElementById("end-overlay");
  const startBtn = document.getElementById("start-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const restartBtn = document.getElementById("restart-btn");
  const nextLevelBtn = document.getElementById("next-level-btn");
  const retryBtn = document.getElementById("retry-btn");
  const pointerReadoutEl = document.getElementById("pointer-readout");

  const woodEl = document.getElementById("wood-count");
  const stoneEl = document.getElementById("stone-count");
  const supplyEl = document.getElementById("supply-count");
  const phaseBadgeEl = document.getElementById("phase-badge");
  const timerEl = document.getElementById("timer-display");
  const shelterHpEl = document.getElementById("shelter-hp");
  const goalProgressEl = document.getElementById("goal-progress");
  const scoreDisplayEl = document.getElementById("score-display");
  const elapsedDisplayEl = document.getElementById("elapsed-display");
  const defenseCountEl = document.getElementById("defense-count");
  const phaseCountEl = document.getElementById("phase-count");

  const buildWallBtn = document.getElementById("build-wall-btn");
  const buildSandbagBtn = document.getElementById("build-sandbag-btn");
  const repairBtn = document.getElementById("repair-btn");

  const endEyebrowEl = document.getElementById("end-eyebrow");
  const endTitleEl = document.getElementById("end-title");
  const endSummaryEl = document.getElementById("end-summary");
  const endStatsEl = document.getElementById("end-stats");

  // Level configurations (Level 1 preserves the exact original setup)
  const LEVEL_CONFIGS = {
    1: {
      name: "Level 1: First Landfall",
      prepDuration: 45,
      stormDuration: 25,
      startMode: "tutorial",
      hasWindLanes: false,
      islandRx: 390,
      islandRy: 210,
      beachColor: "#b8a276",
      grassColor: "#3e6f4a",
    },
    2: {
      name: "Level 2: Crosswind Surge",
      prepDuration: 38,
      stormDuration: 28,
      startMode: "prep",
      hasWindLanes: true,
      windWarnDur: 2.2,
      windActiveDur: 2.8,
      windRecoverDur: 2.6,
      windPushFactor: 0.5,
      islandRx: 375,
      islandRy: 200,
      beachColor: "#a89068",
      grassColor: "#355d47",
    },
  };

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Game constants tuned for 960x540 logical playfield
  const TOTAL_PHASES = 20;
  const PREP_DURATION = 45;
  const STORM_DURATION = 25;
  const ISLAND_RX = 390;
  const ISLAND_RY = 210;
  const GRASS_RX = 300;
  const GRASS_RY = 158;
  const SHELTER_RADIUS = 34;
  const PLAYER_RADIUS = 13;
  const PLAYER_SPEED = 205;

  const keys = new Set();
  let lastTimestamp = 0;
  let rafId = null;

  const state = {
    mode: "title", // title | tutorial | prep | storm | victory | gameover
    level: 1,
    tutorialStep: "gather", // gather | build | done
    currentPhase: 1,
    windLanes: [],
    lightningFlash: 0,
    elapsedTime: 0,
    score: 0,
    hudFrozen: false,
    paused: false,
    muted: false,
    time: 0,
    phaseTimer: PREP_DURATION,
    stormIntensity: 0,
    waveOffset: 0,
    screenShake: 0,
    pointer: {
      active: false,
      x: CENTER_X,
      y: CENTER_Y,
    },
    player: {
      x: CENTER_X,
      y: CENTER_Y + 75,
      vx: 0,
      vy: 0,
      facing: -Math.PI / 2,
    },
    shelter: {
      x: CENTER_X,
      y: CENTER_Y,
      hp: 100,
      maxHp: 100,
    },
    resources: {
      wood: 0,
      stone: 0,
      supplies: 0,
    },
    stats: {
      defensesBuilt: 0,
      debrisBlocked: 0,
      gatheredTotal: 0,
    },
    nodes: [],
    defenses: [],
    debris: [],
    rain: [],
    floatingTexts: [],
    debrisSpawnTimer: 0,
    resourceSpawnTimer: 0,
  };

  /**
   * Maps viewport client coordinates to the 960x540 logical canvas space
   * using the canvas element's current bounding rectangle.
   */
  function mapClientToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { x: 0, y: 0 };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  function updatePointerReadout() {
    if (!state.pointer.active) {
      pointerReadoutEl.textContent = "PTR: —";
      return;
    }
    pointerReadoutEl.textContent = `PTR: ${Math.round(state.pointer.x)}, ${Math.round(state.pointer.y)}`;
  }

  function createRainDrops() {
    state.rain = [];
    for (let i = 0; i < 120; i++) {
      state.rain.push({
        x: Math.random() * W,
        y: Math.random() * H,
        len: 14 + Math.random() * 14,
        speed: 480 + Math.random() * 260,
      });
    }
  }

  function isInsideIsland(x, y, rx = ISLAND_RX - 24, ry = ISLAND_RY - 24) {
    const dx = (x - CENTER_X) / rx;
    const dy = (y - CENTER_Y) / ry;
    return dx * dx + dy * dy <= 1;
  }

  function randomIslandPoint(minDistFromShelter = 88) {
    for (let i = 0; i < 40; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random());
      const x = CENTER_X + Math.cos(angle) * dist * (ISLAND_RX - 42);
      const y = CENTER_Y + Math.sin(angle) * dist * (ISLAND_RY - 42);
      const d = Math.hypot(x - CENTER_X, y - CENTER_Y);
      if (d >= minDistFromShelter) {
        return { x, y };
      }
    }
    return { x: CENTER_X + 140, y: CENTER_Y };
  }

  function spawnNode(type) {
    const pt = randomIslandPoint(96);
    state.nodes.push({
      type, // wood | stone | supply
      x: pt.x,
      y: pt.y,
      radius: type === "supply" ? 13 : 15,
      amount: type === "supply" ? 1 : 2,
      bob: Math.random() * Math.PI * 2,
    });
  }

  // Deterministic opening interactive objects (each with position, shape, state, resetValue)
  const INITIAL_NODE_BLUEPRINTS = [
    { id: "tut-wood", type: "wood", shape: "rect", x: CENTER_X + 115, y: CENTER_Y + 72, w: 26, h: 12, radius: 15, amount: 2, isTutorialTarget: true },
    { id: "wood-1", type: "wood", shape: "rect", x: CENTER_X - 180, y: CENTER_Y - 70, w: 26, h: 12, radius: 15, amount: 2 },
    { id: "wood-2", type: "wood", shape: "rect", x: CENTER_X + 195, y: CENTER_Y - 95, w: 26, h: 12, radius: 15, amount: 2 },
    { id: "wood-3", type: "wood", shape: "rect", x: CENTER_X - 245, y: CENTER_Y + 55, w: 26, h: 12, radius: 15, amount: 2 },
    { id: "stone-1", type: "stone", shape: "circle", x: CENTER_X - 135, y: CENTER_Y + 115, radius: 12, amount: 2 },
    { id: "stone-2", type: "stone", shape: "circle", x: CENTER_X + 235, y: CENTER_Y + 30, radius: 12, amount: 2 },
    { id: "stone-3", type: "stone", shape: "circle", x: CENTER_X + 40, y: CENTER_Y - 140, radius: 12, amount: 2 },
    { id: "supply-1", type: "supply", shape: "crate", x: CENTER_X - 210, y: CENTER_Y - 10, w: 22, h: 22, radius: 13, amount: 1 },
    { id: "supply-2", type: "supply", shape: "crate", x: CENTER_X + 145, y: CENTER_Y + 120, w: 22, h: 22, radius: 13, amount: 1 },
    { id: "supply-3", type: "supply", shape: "crate", x: CENTER_X - 75, y: CENTER_Y - 125, w: 22, h: 22, radius: 13, amount: 1 },
  ];

  function createNodeFromBlueprint(bp) {
    const resetValue = {
      id: bp.id,
      type: bp.type,
      shape: bp.shape,
      x: bp.x,
      y: bp.y,
      w: bp.w || bp.radius * 2,
      h: bp.h || bp.radius * 2,
      radius: bp.radius,
      amount: bp.amount,
      state: "idle",
      isTutorialTarget: Boolean(bp.isTutorialTarget),
    };
    return {
      ...resetValue,
      bob: 0,
      resetValue,
    };
  }

  function populateInitialNodes() {
    state.nodes = INITIAL_NODE_BLUEPRINTS.map(createNodeFromBlueprint);
  }

  function resetNode(node) {
    if (!node.resetValue) return;
    Object.assign(node, node.resetValue, { bob: 0 });
  }

  function addFloatingText(x, y, text, color = "#eef9fb") {
    state.floatingTexts.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
  }

  function resetGame(level = 1) {
    const cfg = LEVEL_CONFIGS[level] || LEVEL_CONFIGS[1];
    state.level = level in LEVEL_CONFIGS ? level : 1;
    state.mode = cfg.startMode;
    state.tutorialStep = "gather";
    state.currentPhase = 1;
    state.lightningFlash = 0;
    state.elapsedTime = 0;
    state.score = 0;
    state.hudFrozen = false;
    state.paused = false;
    state.time = 0;
    state.phaseTimer = cfg.prepDuration;
    state.stormIntensity = 0;
    state.screenShake = 0;
    state.player.x = CENTER_X;
    state.player.y = CENTER_Y + 75;
    state.player.vx = 0;
    state.player.vy = 0;
    state.shelter.hp = state.shelter.maxHp;
    state.resources.wood = state.level === 2 ? 4 : 2;
    state.resources.stone = state.level === 2 ? 3 : 2;
    state.resources.supplies = 1;
    state.stats.defensesBuilt = 0;
    state.stats.debrisBlocked = 0;
    state.stats.gatheredTotal = 0;
    state.defenses = [];
    state.debris = [];
    state.floatingTexts = [];
    state.debrisSpawnTimer = 0.8;
    state.resourceSpawnTimer = 3.5;

    // Competing hazard pattern active only on Level 2 (values driven by LEVEL_CONFIGS)
    state.windLanes = cfg.hasWindLanes
      ? [
          { y: CENTER_Y - 95, height: 34, speed: 120, phase: 0, dir: 1, cycleState: "warning", cycleTimer: 0, warnDur: cfg.windWarnDur, activeDur: cfg.windActiveDur, recoverDur: cfg.windRecoverDur, pushFactor: cfg.windPushFactor },
          { y: CENTER_Y + 95, height: 34, speed: 135, phase: 2.1, dir: -1, cycleState: "warning", cycleTimer: 0, warnDur: cfg.windWarnDur, activeDur: cfg.windActiveDur, recoverDur: cfg.windRecoverDur, pushFactor: cfg.windPushFactor },
        ]
      : [];

    populateInitialNodes();
    createRainDrops();
    clearHeldInputs();

    titleOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    endOverlay.classList.add("hidden");
    if (nextLevelBtn) nextLevelBtn.classList.add("hidden");
    updateHUD();
  }

  // Lazy Web Audio cues (initialized only after user gesture)
  let audioCtx = null;

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
    return audioCtx;
  }

  function playCue(type) {
    if (state.muted) return;
    const ac = ensureAudio();
    if (!ac) return;
    if (ac.state === "suspended") ac.resume().catch(() => {});

    const now = ac.currentTime;
    const playTone = (freq, endFreq, startOffset, dur, wave, gainPeak) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + startOffset + dur);
      }
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(gainPeak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    if (type === "valid") {
      playTone(520, 740, 0, 0.12, "triangle", 0.08);
    } else if (type === "warning") {
      playTone(220, 180, 0, 0.1, "sawtooth", 0.06);
      playTone(190, 150, 0.12, 0.1, "sawtooth", 0.05);
    } else if (type === "complete") {
      playTone(523, 523, 0, 0.14, "triangle", 0.09);
      playTone(659, 659, 0.1, 0.14, "triangle", 0.09);
      playTone(784, 784, 0.2, 0.22, "triangle", 0.1);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    if (muteBtn) muteBtn.textContent = state.muted ? "[M] SFX: OFF" : "[M] SFX: ON";
  }

  function togglePause() {
    if (state.mode !== "tutorial" && state.mode !== "prep" && state.mode !== "storm") return;
    state.paused = !state.paused;
    pauseOverlay.classList.toggle("hidden", !state.paused);
    if (state.paused) clearHeldInputs();
    updateHUD();
  }

  function formatElapsed(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function updateHUD() {
    if (state.hudFrozen) return;

    state.score =
      state.stats.gatheredTotal * 10 +
      state.stats.defensesBuilt * 25 +
      state.stats.debrisBlocked * 15 +
      (state.currentPhase - 1) * 100;

    woodEl.textContent = String(state.resources.wood);
    stoneEl.textContent = String(state.resources.stone);
    supplyEl.textContent = String(state.resources.supplies);
    shelterHpEl.textContent = `${Math.max(0, Math.round((state.shelter.hp / state.shelter.maxHp) * 100))}%`;
    defenseCountEl.textContent = String(state.defenses.length);
    if (phaseCountEl) phaseCountEl.textContent = `${state.currentPhase} / ${TOTAL_PHASES}`;
    if (scoreDisplayEl) scoreDisplayEl.textContent = String(state.score);
    if (elapsedDisplayEl) elapsedDisplayEl.textContent = formatElapsed(state.elapsedTime);
    if (goalProgressEl) {
      if (state.mode === "tutorial") {
        const doneSteps = state.tutorialStep === "gather" ? 0 : state.tutorialStep === "build" ? 1 : 2;
        goalProgressEl.textContent = `${doneSteps} / 2`;
      } else {
        goalProgressEl.textContent = `${state.currentPhase} / ${TOTAL_PHASES}`;
      }
    }
    timerEl.textContent = `${Math.max(0, Math.ceil(state.phaseTimer))}s`;

    if (state.mode === "tutorial") {
      phaseBadgeEl.textContent =
        state.tutorialStep === "gather" ? "TUTORIAL: GATHER WOOD" : "TUTORIAL: BUILD DEFENSE";
      phaseBadgeEl.classList.remove("storm");
      timerEl.textContent = "CALM";
    } else if (state.mode === "storm") {
      phaseBadgeEl.textContent = "STORM LANDFALL";
      phaseBadgeEl.classList.add("storm");
    } else if (state.mode === "prep") {
      phaseBadgeEl.textContent = "CALM BEFORE STORM";
      phaseBadgeEl.classList.remove("storm");
    } else if (state.mode === "victory") {
      phaseBadgeEl.textContent = "STORM SURVIVED";
      phaseBadgeEl.classList.remove("storm");
    } else if (state.mode === "gameover") {
      phaseBadgeEl.textContent = "SHELTER BREACHED";
      phaseBadgeEl.classList.add("storm");
    } else {
      phaseBadgeEl.textContent = "READY";
      phaseBadgeEl.classList.remove("storm");
    }

    const activePlay = state.mode === "tutorial" || state.mode === "prep" || state.mode === "storm";
    buildWallBtn.disabled = !activePlay || state.resources.wood < 3;
    buildSandbagBtn.disabled = !activePlay || state.resources.stone < 2;
    repairBtn.disabled =
      !activePlay ||
      state.resources.wood < 2 ||
      state.resources.supplies < 1 ||
      state.shelter.hp >= state.shelter.maxHp;
  }

  function buildDefense(kind) {
    if (state.mode !== "tutorial" && state.mode !== "prep" && state.mode !== "storm") return;

    const aimX = state.pointer.active ? state.pointer.x : state.player.x;
    const aimY = state.pointer.active ? state.pointer.y : state.player.y;
    const angle = Math.atan2(aimY - CENTER_Y, aimX - CENTER_X);
    const ringRadius = 64 + (state.defenses.length % 2) * 18;
    const dx = CENTER_X + Math.cos(angle) * ringRadius;
    const dy = CENTER_Y + Math.sin(angle) * ringRadius;

    // Level 2-only rule: active wind lanes block fragile Wood Walls; Stone Barriers hold
    if (state.level === 2 && kind === "wall") {
      const inActiveWindLane = state.windLanes.some(
        (lane) => lane.cycleState === "active" && Math.abs(dy - lane.y) <= lane.height / 2 + 12
      );
      if (inActiveWindLane) {
        addFloatingText(dx, dy - 18, "Gusts! Use Stone [2]", "#ef5d58");
        playCue("warning");
        return false;
      }
    }

    if (kind === "wall") {
      if (state.resources.wood < 3) {
        addFloatingText(state.player.x, state.player.y - 22, "Need 3 Wood", "#ef5d58");
        playCue("warning");
        return false;
      }
      state.resources.wood -= 3;
    } else if (kind === "sandbag") {
      if (state.resources.stone < 2) {
        addFloatingText(state.player.x, state.player.y - 22, "Need 2 Stone", "#ef5d58");
        playCue("warning");
        return false;
      }
      state.resources.stone -= 2;
    } else {
      return false;
    }

    state.defenses.push({
      kind,
      x: dx,
      y: dy,
      angle,
      radius: kind === "wall" ? 18 : 20,
      hp: kind === "wall" ? 45 : 75,
      maxHp: kind === "wall" ? 45 : 75,
      buildAnim: prefersReducedMotion ? 1 : 0,
    });

    state.stats.defensesBuilt += 1;
    addFloatingText(dx, dy - 16, kind === "wall" ? "Wood Wall Built" : "Stone Barrier Built", "#f4b942");
    playCue("valid");

    // Complete tutorial once the player builds their first defense
    if (state.mode === "tutorial" && state.tutorialStep === "build") {
      state.tutorialStep = "done";
      state.mode = "prep";
      state.phaseTimer = PREP_DURATION;
      addFloatingText(CENTER_X, CENTER_Y - 58, "Tutorial Complete! Prep Begins", "#45d19d");
      playCue("complete");
    }
    updateHUD();
    return true;
  }

  function reinforceShelter() {
    if (state.mode !== "prep" && state.mode !== "storm") return;
    if (state.resources.wood < 2 || state.resources.supplies < 1) return;
    if (state.shelter.hp >= state.shelter.maxHp) return;

    state.resources.wood -= 2;
    state.resources.supplies -= 1;
    state.shelter.hp = Math.min(state.shelter.maxHp, state.shelter.hp + 25);
    addFloatingText(CENTER_X, CENTER_Y - 40, "+25 Shelter HP", "#45d19d");
    updateHUD();
  }

  function evaluateVictory() {
    if (state.shelter.hp <= 0) {
      return { ok: false, reason: "Shelter was breached by the storm." };
    }
    if (state.resources.supplies < 1) {
      return { ok: false, reason: "Not enough supplies secured before storm end (need at least 1)." };
    }
    if (state.stats.defensesBuilt < 1) {
      return { ok: false, reason: "No defenses were built to protect the shelter." };
    }
    return { ok: true, reason: "All survival conditions met." };
  }

  function finishGame(victory, failureReason = "") {
    // Ensure only one final result ever appears per run
    if (state.mode === "victory" || state.mode === "gameover") return;

    updateHUD();
    state.hudFrozen = true;
    state.mode = victory ? "victory" : "gameover";
    endOverlay.classList.remove("hidden");

    if (victory) {
      endEyebrowEl.textContent = state.level === 1 ? "TUTORIAL MASTERED" : "DAWN BREAKS";
      endTitleEl.textContent = state.level === 1 ? "LEVEL 1 COMPLETE" : "STORM SURVIVED";
      endSummaryEl.textContent =
        state.level === 1
          ? "Ready for Level 2: Crosswind Surge hazards are now active."
          : "Your shelter weathered the tropical storm. Supplies are intact.";
      if (nextLevelBtn) {
        nextLevelBtn.classList.toggle("hidden", state.level >= 2);
      }
      playCue("complete");
    } else {
      endEyebrowEl.textContent = "OBJECTIVE FAILED";
      endTitleEl.textContent = "LOST TO THE STORM";
      endSummaryEl.textContent =
        failureReason || "The gale tore through your defenses. Try gathering faster before landfall.";
      if (nextLevelBtn) nextLevelBtn.classList.add("hidden");
      playCue("warning");
    }

    endStatsEl.innerHTML = `
      <div class="item"><small>Phase Reached</small><strong>${state.currentPhase} / ${TOTAL_PHASES}</strong></div>
      <div class="item"><small>Shelter HP</small><strong>${Math.max(0, Math.round(state.shelter.hp))}%</strong></div>
      <div class="item"><small>Defenses Built</small><strong>${state.stats.defensesBuilt}</strong></div>
      <div class="item"><small>Debris Blocked</small><strong>${state.stats.debrisBlocked}</strong></div>
    `;
    updateHUD();
  }

  function update(dt) {
    state.time += dt;
    state.waveOffset += dt * (state.mode === "storm" ? 2.4 : 0.9);
    state.screenShake = Math.max(0, state.screenShake - dt * 18);
    state.lightningFlash = Math.max(0, state.lightningFlash - dt * 2.8);

    if (state.paused) {
      return;
    }

    if (state.mode !== "tutorial" && state.mode !== "prep" && state.mode !== "storm") {
      return;
    }

    state.elapsedTime += dt;

    // Player movement
    let ix = 0;
    let iy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) ix -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) ix += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) iy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) iy += 1;

    if (ix !== 0 || iy !== 0) {
      const mag = Math.hypot(ix, iy);
      ix /= mag;
      iy /= mag;
      state.player.facing = Math.atan2(iy, ix);
    }

    const nextX = state.player.x + ix * PLAYER_SPEED * dt;
    const nextY = state.player.y + iy * PLAYER_SPEED * dt;

    // Level 2 competing wind-lane hazard: warning -> active -> recovery cycle
    let windPushX = 0;
    for (const lane of state.windLanes) {
      lane.phase += dt * (lane.cycleState === "active" ? 2.4 : 0.7);
      lane.cycleTimer += dt;
      if (lane.cycleState === "warning" && lane.cycleTimer >= lane.warnDur) {
        lane.cycleState = "active";
        lane.cycleTimer = 0;
      } else if (lane.cycleState === "active" && lane.cycleTimer >= lane.activeDur) {
        lane.cycleState = "recovery";
        lane.cycleTimer = 0;
      } else if (lane.cycleState === "recovery" && lane.cycleTimer >= lane.recoverDur) {
        lane.cycleState = "warning";
        lane.cycleTimer = 0;
      }

      if (lane.cycleState === "active" && Math.abs(state.player.y - lane.y) <= lane.height / 2 + PLAYER_RADIUS) {
        windPushX += lane.dir * lane.speed * (lane.pushFactor || 0.5) * dt;
      }
    }

    const finalX = nextX + windPushX;
    if (isInsideIsland(finalX, nextY, ISLAND_RX - 20, ISLAND_RY - 20)) {
      const distToShelter = Math.hypot(finalX - CENTER_X, nextY - CENTER_Y);
      if (distToShelter > SHELTER_RADIUS + PLAYER_RADIUS) {
        state.player.x = finalX;
        state.player.y = nextY;
      }
    }

    // Gather / update interactive object states (idle | selected | complete)
    for (let i = state.nodes.length - 1; i >= 0; i--) {
      const node = state.nodes[i];
      if (node.state === "complete") continue;

      node.bob += dt * 3;
      const distPlayer = Math.hypot(state.player.x - node.x, state.player.y - node.y);
      const distPointer = state.pointer.active
        ? Math.hypot(state.pointer.x - node.x, state.pointer.y - node.y)
        : Infinity;

      // Mark object as selected when hovered by pointer or closely approached
      if (distPointer <= node.radius + 14 || distPlayer <= PLAYER_RADIUS + node.radius + 28) {
        node.state = "selected";
      } else {
        node.state = "idle";
      }

      if (distPlayer <= PLAYER_RADIUS + node.radius + 10) {
        if (node.type === "wood") {
          state.resources.wood += node.amount;
          addFloatingText(node.x, node.y - 10, `+${node.amount} Wood`, "#d69f5c");
        } else if (node.type === "stone") {
          state.resources.stone += node.amount;
          addFloatingText(node.x, node.y - 10, `+${node.amount} Stone`, "#c6d3dc");
        } else {
          state.resources.supplies += node.amount;
          addFloatingText(node.x, node.y - 10, `+${node.amount} Supply`, "#45d19d");
        }
        state.stats.gatheredTotal += node.amount;
        node.state = "complete";

        // Advance tutorial on first successful gather
        if (state.mode === "tutorial" && state.tutorialStep === "gather") {
          state.tutorialStep = "build";
          addFloatingText(state.player.x, state.player.y - 24, "Nice! Now build a defense [1]", "#f4b942");
        }
        updateHUD();
      }
    }

    // Keep later hazards inactive during tutorial
    if (state.mode === "tutorial") {
      for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
        const ft = state.floatingTexts[i];
        ft.y -= dt * 34;
        ft.life -= dt;
        if (ft.life <= 0) state.floatingTexts.splice(i, 1);
      }
      updateHUD();
      return;
    }

    // Periodically replenish island resources during prep
    if (state.mode === "prep") {
      state.resourceSpawnTimer -= dt;
      if (state.resourceSpawnTimer <= 0 && state.nodes.length < 18) {
        const roll = Math.random();
        spawnNode(roll < 0.42 ? "wood" : roll < 0.74 ? "stone" : "supply");
        state.resourceSpawnTimer = 3.2;
      }
    }

    // Phase timer
    state.phaseTimer -= dt;
    if (state.mode === "prep") {
      state.stormIntensity = Math.max(0, Math.min(0.35, 1 - state.phaseTimer / 15)) * 0.35;
      if (state.phaseTimer <= 0) {
        state.mode = "storm";
        state.phaseTimer = STORM_DURATION;
        state.debrisSpawnTimer = 0.4;
        addFloatingText(CENTER_X, CENTER_Y - 56, "STORM HITS!", "#ef5d58");
      }
    } else if (state.mode === "storm") {
      state.stormIntensity = Math.min(1, state.stormIntensity + dt * 0.65);

      state.debrisSpawnTimer -= dt;
      if (state.debrisSpawnTimer <= 0) {
        const edgeAngle = Math.random() * Math.PI * 2;
        const spawnX = CENTER_X + Math.cos(edgeAngle) * (ISLAND_RX + 90);
        const spawnY = CENTER_Y + Math.sin(edgeAngle) * (ISLAND_RY + 90);
        const speed = 135 + Math.random() * 85;
        const dir = Math.atan2(CENTER_Y - spawnY, CENTER_X - spawnX);
        state.debris.push({
          x: spawnX,
          y: spawnY,
          vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed,
          radius: 8 + Math.random() * 6,
          damage: 10 + Math.round(Math.random() * 8),
          rot: Math.random() * Math.PI * 2,
        });
        state.debrisSpawnTimer = 0.7 + Math.random() * 0.6;
      }

      if (state.phaseTimer <= 0) {
        if (state.currentPhase >= TOTAL_PHASES) {
          const check = evaluateVictory();
          finishGame(check.ok, check.reason);
          return;
        }
        state.currentPhase += 1;
        state.mode = "prep";
        state.phaseTimer = Math.max(15, PREP_DURATION - state.currentPhase);
        state.debris = [];
        addFloatingText(CENTER_X, CENTER_Y - 58, `Phase ${state.currentPhase} Begins!`, "#45d19d");
        updateHUD();
        return;
      }

      if (Math.random() < dt * (0.12 + state.currentPhase * 0.01)) {
        state.lightningFlash = 0.7;
      }
    }

    // Update debris
    for (let i = state.debris.length - 1; i >= 0; i--) {
      const d = state.debris[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += dt * 5;

      let hit = false;
      for (let j = state.defenses.length - 1; j >= 0; j--) {
        const def = state.defenses[j];
        if (Math.hypot(d.x - def.x, d.y - def.y) <= d.radius + def.radius) {
          def.hp -= d.damage;
          state.stats.debrisBlocked += 1;
          state.screenShake = 3;
          addFloatingText(def.x, def.y - 12, "Blocked!", "#ffd166");
          if (def.hp <= 0) {
            state.defenses.splice(j, 1);
            addFloatingText(def.x, def.y, "Destroyed", "#ef5d58");
          }
          hit = true;
          break;
        }
      }

      if (hit) {
        state.debris.splice(i, 1);
        updateHUD();
        continue;
      }

      if (Math.hypot(d.x - CENTER_X, d.y - CENTER_Y) <= d.radius + SHELTER_RADIUS) {
        state.shelter.hp -= d.damage;
        state.screenShake = 7;
        addFloatingText(CENTER_X, CENTER_Y - 38, `-${d.damage}`, "#ef5d58");
        state.debris.splice(i, 1);
        updateHUD();
        if (state.shelter.hp <= 0) {
          finishGame(false);
          return;
        }
      }
    }

    // Update rain
    for (const drop of state.rain) {
      drop.x -= drop.speed * 0.36 * dt;
      drop.y += drop.speed * dt;
      if (drop.y > H + 20 || drop.x < -20) {
        drop.x = Math.random() * (W + 180);
        drop.y = -20 - Math.random() * 80;
      }
    }

    // Update floating texts
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y -= dt * 34;
      ft.life -= dt;
      if (ft.life <= 0) {
        state.floatingTexts.splice(i, 1);
      }
    }

    updateHUD();
  }

  function renderIsland() {
    const cfg = LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1];
    // Low-contrast muted ocean background
    const oceanGrad = ctx.createRadialGradient(CENTER_X, CENTER_Y, 120, CENTER_X, CENTER_Y, 540);
    oceanGrad.addColorStop(0, "#195367");
    oceanGrad.addColorStop(1, "#0b3040");
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, W, H);

    // Soft wave rings
    for (let i = 0; i < 4; i++) {
      const pulse = Math.sin(state.waveOffset + i * 1.4) * 9;
      ctx.beginPath();
      ctx.ellipse(CENTER_X, CENTER_Y, cfg.islandRx + 20 + i * 24 + pulse, cfg.islandRy + 14 + i * 15 + pulse * 0.6, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(145, 205, 218, ${0.14 - i * 0.025})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Soft muted sandy beach
    ctx.beginPath();
    ctx.ellipse(CENTER_X, CENTER_Y, cfg.islandRx, cfg.islandRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = cfg.beachColor;
    ctx.fill();

    // Inner muted sage-green grass (kept calm so bright usable objects pop)
    ctx.beginPath();
    ctx.ellipse(CENTER_X, CENTER_Y, GRASS_RX, GRASS_RY, 0, 0, Math.PI * 2);
    ctx.fillStyle = cfg.grassColor;
    ctx.fill();

    // Level 2 competing wind-lane hazard bands (warning / active / recovery)
    for (const lane of state.windLanes) {
      ctx.save();
      if (lane.cycleState === "warning") {
        ctx.fillStyle = "rgba(244, 185, 66, 0.14)";
        ctx.strokeStyle = "rgba(244, 185, 66, 0.75)";
      } else if (lane.cycleState === "active") {
        ctx.fillStyle = "rgba(160, 232, 255, 0.24)";
        ctx.strokeStyle = "rgba(180, 235, 255, 0.85)";
      } else {
        ctx.fillStyle = "rgba(69, 209, 157, 0.08)";
        ctx.strokeStyle = "rgba(69, 209, 157, 0.35)";
      }
      ctx.fillRect(CENTER_X - cfg.islandRx, lane.y - lane.height / 2, cfg.islandRx * 2, lane.height);
      ctx.lineWidth = lane.cycleState === "active" ? 2.5 : 1.5;
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = -lane.phase * 28 * lane.dir;
      ctx.beginPath();
      ctx.moveTo(CENTER_X - cfg.islandRx, lane.y);
      ctx.lineTo(CENTER_X + cfg.islandRx, lane.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = "bold 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle =
        lane.cycleState === "warning" ? "#ffd166" : lane.cycleState === "active" ? "#eef9fb" : "#45d19d";
      const label =
        lane.cycleState === "warning" ? "GUST WARNING" : lane.cycleState === "active" ? "ACTIVE GUST" : "RECOVERY";
      ctx.fillText(label, CENTER_X, lane.y - lane.height / 2 - 4);
      ctx.restore();
    }

    // Decorative low-contrast palm silhouettes around the outer rim
    const palmAngles = [0.35, 1.15, 2.1, 2.85, 3.6, 4.45, 5.2, 5.9];
    for (let i = 0; i < palmAngles.length; i++) {
      const a = palmAngles[i];
      const px = CENTER_X + Math.cos(a) * (ISLAND_RX - 36);
      const py = CENTER_Y + Math.sin(a) * (ISLAND_RY - 32);
      const sway = Math.sin(state.time * 1.4 + i) * 3;
      ctx.save();
      ctx.translate(px + sway * 0.4, py);
      ctx.fillStyle = "rgba(26, 58, 38, 0.55)";
      for (let f = 0; f < 5; f++) {
        ctx.rotate((Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(12, 0, 14, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function renderShelter() {
    const { x, y, hp, maxHp } = state.shelter;
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 6, SHELTER_RADIUS + 4, SHELTER_RADIUS * 0.85, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, SHELTER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = "#8c5b32";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#f2c179";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x - 18, y - 14);
    ctx.lineTo(x + 18, y + 14);
    ctx.moveTo(x + 18, y - 14);
    ctx.lineTo(x - 18, y + 14);
    ctx.strokeStyle = "#5c391d";
    ctx.lineWidth = 4;
    ctx.stroke();

    const bw = 64;
    const bh = 7;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(x - bw / 2, y - SHELTER_RADIUS - 16, bw, bh);
    const ratio = Math.max(0, hp / maxHp);
    ctx.fillStyle = ratio > 0.5 ? "#45d19d" : ratio > 0.25 ? "#f4b942" : "#ef5d58";
    ctx.fillRect(x - bw / 2, y - SHELTER_RADIUS - 16, bw * ratio, bh);
  }

  function renderNodes() {
    for (const n of state.nodes) {
      const by = n.state === "complete" ? n.y : n.y + Math.sin(n.bob) * 2;
      const isSelected = n.state === "selected";
      const isComplete = n.state === "complete";

      ctx.save();
      if (isComplete) {
        // Distinct complete state: settled, low opacity, green check badge
        ctx.globalAlpha = 0.45;
      }

      // Selection / idle halo
      ctx.beginPath();
      ctx.arc(n.x, by, n.radius + (isSelected ? 10 : 7), 0, Math.PI * 2);
      if (isSelected) {
        ctx.fillStyle = "rgba(255, 224, 102, 0.36)";
        ctx.fill();
        ctx.strokeStyle = "#ffd166";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (isComplete) {
        ctx.fillStyle = "rgba(69, 209, 157, 0.16)";
        ctx.fill();
      } else {
        ctx.fillStyle =
          n.type === "wood"
            ? "rgba(255, 198, 102, 0.22)"
            : n.type === "stone"
              ? "rgba(220, 236, 250, 0.24)"
              : "rgba(69, 209, 157, 0.26)";
        ctx.fill();
      }

      if (n.type === "wood") {
        ctx.fillStyle = "#c97d32";
        ctx.fillRect(n.x - 13, by - 6, 26, 12);
        ctx.strokeStyle = isSelected ? "#ffd166" : "#162026";
        ctx.lineWidth = isSelected ? 3 : 2.5;
        ctx.strokeRect(n.x - 13, by - 6, 26, 12);
        ctx.fillStyle = "#ffdfa3";
        ctx.fillRect(n.x - 9, by - 3, 18, 3);
      } else if (n.type === "stone") {
        ctx.beginPath();
        ctx.arc(n.x, by, 12, 0, Math.PI * 2);
        ctx.fillStyle = "#cfdce6";
        ctx.fill();
        ctx.strokeStyle = isSelected ? "#ffd166" : "#162026";
        ctx.lineWidth = isSelected ? 3 : 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(n.x - 3, by - 3, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#f4f9fc";
        ctx.fill();
      } else {
        ctx.fillStyle = "#20c997";
        ctx.fillRect(n.x - 11, by - 11, 22, 22);
        ctx.strokeStyle = isSelected ? "#ffd166" : "#122126";
        ctx.lineWidth = isSelected ? 3 : 2.5;
        ctx.strokeRect(n.x - 11, by - 11, 22, 22);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(n.x - 2, by - 7, 4, 14);
        ctx.fillRect(n.x - 7, by - 2, 14, 4);
      }

      if (isComplete) {
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(n.x + 10, by - 10, 8, 0, Math.PI * 2);
        ctx.fillStyle = "#45d19d";
        ctx.fill();
        ctx.strokeStyle = "#08202c";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#08202c";
        ctx.font = "bold 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✓", n.x + 10, by - 9.5);
      }
      ctx.restore();
    }
  }

  function renderTutorialHint() {
    if (state.mode !== "tutorial") return;
    const pulse = 0.75 + Math.sin(state.time * 5) * 0.25;

    if (state.tutorialStep === "gather") {
      const target = state.nodes.find((n) => n.isTutorialTarget) || state.nodes[0];
      if (!target) return;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 224, 102, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.radius + 12 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();

      drawHintBubble(target.x, target.y - 34, "Walk here to gather");
      ctx.restore();
    } else if (state.tutorialStep === "build") {
      ctx.save();
      ctx.strokeStyle = `rgba(69, 209, 157, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, 64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      drawHintBubble(CENTER_X, CENTER_Y - 78, "Press [1] to build defense");
      ctx.restore();
    }
  }

  function drawHintBubble(x, y, text) {
    ctx.font = "bold 13px system-ui, sans-serif";
    const padX = 10;
    const w = ctx.measureText(text).width + padX * 2;
    const h = 26;
    ctx.fillStyle = "rgba(7, 25, 34, 0.92)";
    ctx.strokeStyle = "#f4b942";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#eef9fb";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
  }

  function renderDefenses() {
    for (const def of state.defenses) {
      if (def.buildAnim < 1) {
        def.buildAnim = prefersReducedMotion ? 1 : Math.min(1, def.buildAnim + 0.08);
      }
      const scale = prefersReducedMotion ? 1 : 0.75 + 0.25 * def.buildAnim;

      ctx.save();
      ctx.translate(def.x, def.y);
      ctx.scale(scale, scale);
      ctx.rotate(def.angle + Math.PI / 2);
      if (def.kind === "wall") {
        ctx.fillStyle = "#9c6631";
        ctx.fillRect(-18, -7, 36, 14);
        ctx.strokeStyle = def.buildAnim < 1 ? "#ffd166" : "#f2c179";
        ctx.lineWidth = def.buildAnim < 1 ? 3 : 2;
        ctx.strokeRect(-18, -7, 36, 14);
      } else {
        ctx.fillStyle = "#7c8d9c";
        ctx.fillRect(-20, -8, 40, 16);
        ctx.strokeStyle = def.buildAnim < 1 ? "#45d19d" : "#d9e4ec";
        ctx.lineWidth = def.buildAnim < 1 ? 3 : 2;
        ctx.strokeRect(-20, -8, 40, 16);
      }
      ctx.restore();
    }
  }

  function renderPlayer() {
    const { x, y, facing } = state.player;
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 6, PLAYER_RADIUS, PLAYER_RADIUS * 0.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = "#f4b942";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#1b2b33";
    ctx.stroke();

    const fx = x + Math.cos(facing) * 9;
    const fy = y + Math.sin(facing) * 9;
    ctx.beginPath();
    ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#1b2b33";
    ctx.fill();
  }

  function renderDebris() {
    for (const d of state.debris) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.fillStyle = "#3b2e24";
      ctx.fillRect(-d.radius, -d.radius * 0.5, d.radius * 2, d.radius);
      ctx.strokeStyle = "#ef5d58";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-d.radius, -d.radius * 0.5, d.radius * 2, d.radius);
      ctx.restore();
    }
  }

  function renderPointerReticle() {
    if (!state.pointer.active || (state.mode !== "prep" && state.mode !== "storm")) return;
    const { x, y } = state.pointer;
    ctx.save();
    ctx.strokeStyle = "rgba(244, 185, 66, 0.75)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.moveTo(x - 12, y);
    ctx.lineTo(x + 12, y);
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x, y + 12);
    ctx.stroke();
    ctx.restore();
  }

  function renderStormEffects() {
    if (state.stormIntensity <= 0.01) return;

    ctx.fillStyle = `rgba(10, 22, 34, ${state.stormIntensity * 0.48})`;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = `rgba(210, 240, 255, ${state.stormIntensity * 0.55})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const drop of state.rain) {
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.len * 0.36, drop.y + drop.len);
    }
    ctx.stroke();

    if (state.lightningFlash > 0.02) {
      ctx.fillStyle = `rgba(235, 248, 255, ${state.lightningFlash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function renderFloatingTexts() {
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const ft of state.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.save();
    if (!prefersReducedMotion && state.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * state.screenShake * 1.5;
      const sy = (Math.random() - 0.5) * state.screenShake * 1.5;
      ctx.translate(sx, sy);
    }

    renderIsland();
    renderNodes();
    renderDefenses();
    renderShelter();
    renderPlayer();
    renderDebris();
    renderTutorialHint();
    renderPointerReticle();
    renderStormEffects();
    renderFloatingTexts();

    ctx.restore();
  }

  // Single requestAnimationFrame loop
  function gameLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    update(dt);
    render();
    rafId = window.requestAnimationFrame(gameLoop);
  }

  // Pointer listeners mapped through canvas bounding rectangle
  canvas.addEventListener("pointermove", (e) => {
    const pt = mapClientToCanvas(e.clientX, e.clientY);
    state.pointer.active = true;
    state.pointer.x = pt.x;
    state.pointer.y = pt.y;
    updatePointerReadout();
  });

  canvas.addEventListener("pointerdown", (e) => {
    const pt = mapClientToCanvas(e.clientX, e.clientY);
    state.pointer.active = true;
    state.pointer.x = pt.x;
    state.pointer.y = pt.y;
    state.player.facing = Math.atan2(pt.y - state.player.y, pt.x - state.player.x);
    updatePointerReadout();
  });

  canvas.addEventListener("pointerleave", () => {
    state.pointer.active = false;
    updatePointerReadout();
  });

  // Unified action dispatcher: keyboard and pointer map to the exact same actions
  const ACTIONS = {
    start: () => {
      if (state.mode === "title") resetGame();
    },
    retry: () => {
      resetGame(state.level);
    },
    nextLevel: () => {
      resetGame(2);
    },
    pause: () => togglePause(),
    mute: () => toggleMute(),
    buildWall: () => buildDefense("wall"),
    buildStone: () => buildDefense("sandbag"),
    reinforce: () => reinforceShelter(),
  };

  function dispatchAction(actionName) {
    const fn = ACTIONS[actionName];
    if (fn) fn();
  }

  function clearHeldInputs() {
    keys.clear();
    state.pointer.active = false;
    updatePointerReadout();
  }

  // Keyboard listeners (ignore repeats so one press = one action)
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    keys.add(e.code);

    if (state.mode === "title" && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      dispatchAction("start");
      return;
    }

    if (e.code === "KeyR") {
      dispatchAction("retry");
      return;
    }

    if (e.code === "KeyP" || e.code === "Escape") {
      dispatchAction("pause");
      return;
    }

    if (e.code === "KeyM") {
      dispatchAction("mute");
      return;
    }

    if (state.paused) return;

    if (state.mode === "tutorial" || state.mode === "prep" || state.mode === "storm") {
      if (e.code === "Digit1") dispatchAction("buildWall");
      if (e.code === "Digit2") dispatchAction("buildStone");
      if (e.code === "Digit3") dispatchAction("reinforce");
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  // Clear all held inputs when window loses focus or tab hides
  window.addEventListener("blur", clearHeldInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearHeldInputs();
  });

  // Pointer bindings mapped to the exact same actions
  startBtn.addEventListener("click", () => dispatchAction("start"));
  resumeBtn.addEventListener("click", () => dispatchAction("pause"));
  if (muteBtn) muteBtn.addEventListener("click", () => dispatchAction("mute"));
  pauseBtn.addEventListener("click", () => dispatchAction("pause"));
  restartBtn.addEventListener("click", () => dispatchAction("retry"));
  if (nextLevelBtn) nextLevelBtn.addEventListener("click", () => dispatchAction("nextLevel"));
  retryBtn.addEventListener("click", () => dispatchAction("retry"));
  buildWallBtn.addEventListener("click", () => dispatchAction("buildWall"));
  buildSandbagBtn.addEventListener("click", () => dispatchAction("buildStone"));
  repairBtn.addEventListener("click", () => dispatchAction("reinforce"));

  // Expose coordinate and reset verification helpers
  window.ISLAND_STORM_DEBUG = {
    LOGICAL_W,
    LOGICAL_H,
    mapClientToCanvas,
    INITIAL_NODE_BLUEPRINTS,
    resetGame,
    getSnapshot: () => ({
      mode: state.mode,
      nodes: state.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, shape: n.shape, state: n.state })),
    }),
  };

  // Initialize first frame and start loop
  populateInitialNodes();
  createRainDrops();
  updateHUD();
  rafId = window.requestAnimationFrame(gameLoop);
  console.log("Island Storm (G0175) 960x540 playfield initialized.");
})();

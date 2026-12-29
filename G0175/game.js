(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;
  const CENTER_X = W / 2;
  const CENTER_Y = H / 2;

  // UI elements
  const hud = document.getElementById("hud");
  const buildBar = document.getElementById("build-bar");
  const titleOverlay = document.getElementById("title-overlay");
  const endOverlay = document.getElementById("end-overlay");
  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");

  const woodEl = document.getElementById("wood-count");
  const stoneEl = document.getElementById("stone-count");
  const supplyEl = document.getElementById("supply-count");
  const phaseBadgeEl = document.getElementById("phase-badge");
  const timerEl = document.getElementById("timer-display");
  const shelterHpEl = document.getElementById("shelter-hp");
  const defenseCountEl = document.getElementById("defense-count");

  const buildWallBtn = document.getElementById("build-wall-btn");
  const buildSandbagBtn = document.getElementById("build-sandbag-btn");
  const repairBtn = document.getElementById("repair-btn");

  const endEyebrowEl = document.getElementById("end-eyebrow");
  const endTitleEl = document.getElementById("end-title");
  const endSummaryEl = document.getElementById("end-summary");
  const endStatsEl = document.getElementById("end-stats");

  // Game constants
  const PREP_DURATION = 45;
  const STORM_DURATION = 25;
  const ISLAND_RX = 390;
  const ISLAND_RY = 235;
  const GRASS_RX = 300;
  const GRASS_RY = 175;
  const SHELTER_RADIUS = 34;
  const PLAYER_RADIUS = 13;
  const PLAYER_SPEED = 205;

  const keys = new Set();
  let lastTimestamp = 0;
  let rafId = null;

  const state = {
    mode: "title", // title | prep | storm | victory | gameover
    time: 0,
    phaseTimer: PREP_DURATION,
    stormIntensity: 0,
    waveOffset: 0,
    screenShake: 0,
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

  function populateInitialNodes() {
    state.nodes = [];
    for (let i = 0; i < 7; i++) spawnNode("wood");
    for (let i = 0; i < 5; i++) spawnNode("stone");
    for (let i = 0; i < 5; i++) spawnNode("supply");
  }

  function addFloatingText(x, y, text, color = "#eef9fb") {
    state.floatingTexts.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
  }

  function resetGame() {
    state.mode = "prep";
    state.time = 0;
    state.phaseTimer = PREP_DURATION;
    state.stormIntensity = 0;
    state.screenShake = 0;
    state.player.x = CENTER_X;
    state.player.y = CENTER_Y + 78;
    state.player.vx = 0;
    state.player.vy = 0;
    state.shelter.hp = state.shelter.maxHp;
    state.resources.wood = 3;
    state.resources.stone = 2;
    state.resources.supplies = 1;
    state.stats.defensesBuilt = 0;
    state.stats.debrisBlocked = 0;
    state.stats.gatheredTotal = 0;
    state.defenses = [];
    state.debris = [];
    state.floatingTexts = [];
    state.debrisSpawnTimer = 0.8;
    state.resourceSpawnTimer = 3.5;

    populateInitialNodes();
    createRainDrops();

    titleOverlay.classList.add("hidden");
    endOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    buildBar.classList.remove("hidden");
    updateHUD();
  }

  function updateHUD() {
    woodEl.textContent = String(state.resources.wood);
    stoneEl.textContent = String(state.resources.stone);
    supplyEl.textContent = String(state.resources.supplies);
    shelterHpEl.textContent = `${Math.max(0, Math.round((state.shelter.hp / state.shelter.maxHp) * 100))}%`;
    defenseCountEl.textContent = String(state.defenses.length);
    timerEl.textContent = `${Math.max(0, Math.ceil(state.phaseTimer))}s`;

    if (state.mode === "storm") {
      phaseBadgeEl.textContent = "STORM LANDFALL";
      phaseBadgeEl.classList.add("storm");
    } else {
      phaseBadgeEl.textContent = "CALM BEFORE STORM";
      phaseBadgeEl.classList.remove("storm");
    }

    buildWallBtn.disabled = state.resources.wood < 3;
    buildSandbagBtn.disabled = state.resources.stone < 2;
    repairBtn.disabled =
      state.resources.wood < 2 ||
      state.resources.supplies < 1 ||
      state.shelter.hp >= state.shelter.maxHp;
  }

  function buildDefense(kind) {
    if (state.mode !== "prep" && state.mode !== "storm") return;

    if (kind === "wall") {
      if (state.resources.wood < 3) return;
      state.resources.wood -= 3;
    } else if (kind === "sandbag") {
      if (state.resources.stone < 2) return;
      state.resources.stone -= 2;
    } else {
      return;
    }

    const angle = Math.atan2(state.player.y - CENTER_Y, state.player.x - CENTER_X);
    const ringRadius = 64 + (state.defenses.length % 2) * 18;
    const dx = CENTER_X + Math.cos(angle) * ringRadius;
    const dy = CENTER_Y + Math.sin(angle) * ringRadius;

    state.defenses.push({
      kind,
      x: dx,
      y: dy,
      angle,
      radius: kind === "wall" ? 18 : 20,
      hp: kind === "wall" ? 45 : 75,
      maxHp: kind === "wall" ? 45 : 75,
    });

    state.stats.defensesBuilt += 1;
    addFloatingText(dx, dy - 16, kind === "wall" ? "Wood Wall Built" : "Stone Barrier Built", "#f4b942");
    updateHUD();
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

  function finishGame(victory) {
    state.mode = victory ? "victory" : "gameover";
    hud.classList.add("hidden");
    buildBar.classList.add("hidden");
    endOverlay.classList.remove("hidden");

    if (victory) {
      endEyebrowEl.textContent = "DAWN BREAKS";
      endTitleEl.textContent = "STORM SURVIVED";
      endSummaryEl.textContent = "Your shelter weathered the tropical storm. Supplies are intact.";
    } else {
      endEyebrowEl.textContent = "SHELTER BREACHED";
      endTitleEl.textContent = "LOST TO THE STORM";
      endSummaryEl.textContent = "The gale tore through your defenses. Try gathering faster before landfall.";
    }

    endStatsEl.innerHTML = `
      <div class="item"><small>Shelter HP</small><strong>${Math.max(0, Math.round(state.shelter.hp))}%</strong></div>
      <div class="item"><small>Defenses Built</small><strong>${state.stats.defensesBuilt}</strong></div>
      <div class="item"><small>Debris Blocked</small><strong>${state.stats.debrisBlocked}</strong></div>
      <div class="item"><small>Supplies Secured</small><strong>${state.resources.supplies}</strong></div>
    `;
  }

  function update(dt) {
    state.time += dt;
    state.waveOffset += dt * (state.mode === "storm" ? 2.4 : 0.9);
    state.screenShake = Math.max(0, state.screenShake - dt * 18);

    if (state.mode === "title") {
      return;
    }

    if (state.mode === "victory" || state.mode === "gameover") {
      return;
    }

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

    if (isInsideIsland(nextX, nextY, ISLAND_RX - 20, ISLAND_RY - 20)) {
      // Keep out of shelter core
      const distToShelter = Math.hypot(nextX - CENTER_X, nextY - CENTER_Y);
      if (distToShelter > SHELTER_RADIUS + PLAYER_RADIUS) {
        state.player.x = nextX;
        state.player.y = nextY;
      }
    }

    // Gather nodes by proximity
    for (let i = state.nodes.length - 1; i >= 0; i--) {
      const node = state.nodes[i];
      node.bob += dt * 3;
      const dist = Math.hypot(state.player.x - node.x, state.player.y - node.y);
      if (dist <= PLAYER_RADIUS + node.radius + 10) {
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
        state.nodes.splice(i, 1);
        updateHUD();
      }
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

      // Spawn storm debris heading toward shelter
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
        finishGame(true);
        return;
      }
    }

    // Update debris
    for (let i = state.debris.length - 1; i >= 0; i--) {
      const d = state.debris[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += dt * 5;

      // Check collision with defenses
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

      // Check collision with shelter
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
    // Ocean
    ctx.fillStyle = "#0d5c75";
    ctx.fillRect(0, 0, W, H);

    // Animated wave rings
    for (let i = 0; i < 4; i++) {
      const pulse = Math.sin(state.waveOffset + i * 1.4) * 10;
      ctx.beginPath();
      ctx.ellipse(CENTER_X, CENTER_Y, ISLAND_RX + 22 + i * 24 + pulse, ISLAND_RY + 16 + i * 16 + pulse * 0.6, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(170, 240, 248, ${0.22 - i * 0.04})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Beach sand
    ctx.beginPath();
    ctx.ellipse(CENTER_X, CENTER_Y, ISLAND_RX, ISLAND_RY, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#e8cf97";
    ctx.fill();

    // Inner grass
    ctx.beginPath();
    ctx.ellipse(CENTER_X, CENTER_Y, GRASS_RX, GRASS_RY, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#4d9b58";
    ctx.fill();
  }

  function renderShelter() {
    const { x, y, hp, maxHp } = state.shelter;
    // Shadow
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 6, SHELTER_RADIUS + 4, SHELTER_RADIUS * 0.85, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fill();

    // Roof
    ctx.beginPath();
    ctx.arc(x, y, SHELTER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = "#8c5b32";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#f2c179";
    ctx.stroke();

    // Crossbeam
    ctx.beginPath();
    ctx.moveTo(x - 18, y - 14);
    ctx.lineTo(x + 18, y + 14);
    ctx.moveTo(x + 18, y - 14);
    ctx.lineTo(x - 18, y + 14);
    ctx.strokeStyle = "#5c391d";
    ctx.lineWidth = 4;
    ctx.stroke();

    // HP bar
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
      const by = n.y + Math.sin(n.bob) * 2;
      if (n.type === "wood") {
        ctx.fillStyle = "#7a4a24";
        ctx.fillRect(n.x - 12, by - 5, 24, 10);
        ctx.strokeStyle = "#c99764";
        ctx.lineWidth = 2;
        ctx.strokeRect(n.x - 12, by - 5, 24, 10);
      } else if (n.type === "stone") {
        ctx.beginPath();
        ctx.arc(n.x, by, 11, 0, Math.PI * 2);
        ctx.fillStyle = "#8a9aa8";
        ctx.fill();
        ctx.strokeStyle = "#dce6ee";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#2b9c78";
        ctx.fillRect(n.x - 10, by - 10, 20, 20);
        ctx.strokeStyle = "#b8f7de";
        ctx.lineWidth = 2;
        ctx.strokeRect(n.x - 10, by - 10, 20, 20);
        ctx.fillStyle = "#fff";
        ctx.fillRect(n.x - 2, by - 6, 4, 12);
        ctx.fillRect(n.x - 6, by - 2, 12, 4);
      }
    }
  }

  function renderDefenses() {
    for (const def of state.defenses) {
      ctx.save();
      ctx.translate(def.x, def.y);
      ctx.rotate(def.angle + Math.PI / 2);
      if (def.kind === "wall") {
        ctx.fillStyle = "#9c6631";
        ctx.fillRect(-18, -7, 36, 14);
        ctx.strokeStyle = "#f2c179";
        ctx.lineWidth = 2;
        ctx.strokeRect(-18, -7, 36, 14);
      } else {
        ctx.fillStyle = "#7c8d9c";
        ctx.fillRect(-20, -8, 40, 16);
        ctx.strokeStyle = "#d9e4ec";
        ctx.lineWidth = 2;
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

    // Facing indicator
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
    if (state.screenShake > 0.2) {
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

  // Input listeners
  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (state.mode === "prep" || state.mode === "storm") {
      if (e.code === "Digit1") buildDefense("wall");
      if (e.code === "Digit2") buildDefense("sandbag");
      if (e.code === "Digit3") reinforceShelter();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  startBtn.addEventListener("click", resetGame);
  restartBtn.addEventListener("click", resetGame);
  buildWallBtn.addEventListener("click", () => buildDefense("wall"));
  buildSandbagBtn.addEventListener("click", () => buildDefense("sandbag"));
  repairBtn.addEventListener("click", reinforceShelter);

  // Initialize first frame and start loop
  populateInitialNodes();
  createRainDrops();
  rafId = window.requestAnimationFrame(gameLoop);
  console.log("Island Storm (G0175) initialized.");
})();

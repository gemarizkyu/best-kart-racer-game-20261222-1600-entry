// Emberfall Lantern GP — game loop, player physics, race rules.
// Drive: arrows/WASD or mouse. Shift drifts (release for boost),
// Space fires the item in your slot. First across the line after
// three laps wins the Volcano Cup.

import { buildTrack, findSegment, minimapPoints, SEG_LEN, TOTAL_LAPS } from "./track.js";
import { makeRacers, driveRival, rivalItemTick, standings, ordinal } from "./karts.js";
import { ITEMS, rollItem, launchSeeker, stepSeeker, mineHit } from "./items.js";
import { drawScene, drawHud, formatTime, VIEW } from "./render.js";
import { KartAudio } from "./audio.js";

const MAX_SPEED = 12400;
const ACCEL = 5600;
const BRAKE = 11500;
const COAST = 2400;
const OFFROAD_LIMIT = 4300;
const CENTRIFUGAL = 0.30;

const canvas = document.getElementById("game");
const g = canvas.getContext("2d");
const titleCard = document.getElementById("title-card");
const resultCard = document.getElementById("result-card");
const audio = new KartAudio();

const track = buildTrack();
const S = {
  track,
  minimap: minimapPoints(track),
  racers: [],
  player: null,
  playerX: 0,
  position: 0,               // camera z
  baseSegment: null, basePercent: 0,
  playerSegment: null, playerPercent: 0,
  skyOffset: 0, hillOffset: 0,
  time: 0, raceTime: 0,
  state: "title",            // title | countdown | race | finished
  countdown: null,
  paused: false,
  steerVisual: 0,
  drifting: false, driftDir: 0, driftCharge: 0,
  roulette: 0,
  seekers: [],
  particles: [],
  message: "", messageUntil: 0,
  standings: [], position: 8,
  maxSpeed: MAX_SPEED,
  autopilot: false,
  bumpCooldown: 0,
  lastLapShown: 1,
};

const keys = {};
let mouseSteer = 0;
let mouseAt = -10;

function resetRace() {
  for (const seg of track.segments) {
    seg.mines.length = 0;
    for (const crate of seg.crates) crate.taken = 0;
  }
  S.racers = makeRacers(track.trackLength);
  S.player = S.racers[0];
  S.playerX = S.player.x;
  S.seekers = [];
  S.particles = [];
  S.raceTime = 0;
  S.drifting = false;
  S.driftCharge = 0;
  S.roulette = 0;
  S.message = "";
  S.lastLapShown = 1;
  syncSegments();
}

function syncSegments() {
  const p = S.player;
  p.z = ((p.progress % track.trackLength) + track.trackLength) % track.trackLength;
  S.camZ = p.z - VIEW.playerZ;
  const posWrapped = ((S.camZ % track.trackLength) + track.trackLength) % track.trackLength;
  S.baseSegment = findSegment(track, posWrapped);
  S.basePercent = (posWrapped % SEG_LEN) / SEG_LEN;
  S.playerSegment = findSegment(track, p.z);
  S.playerPercent = (p.z % SEG_LEN) / SEG_LEN;
  for (const r of S.racers) {
    r.z = ((r.progress % track.trackLength) + track.trackLength) % track.trackLength;
    r.segment = findSegment(track, r.z);
    r.lap = Math.max(1, Math.min(TOTAL_LAPS, Math.floor(r.progress / track.trackLength) + 1));
  }
  S.standings = standings(S.racers);
  S.position = S.standings.indexOf(S.player) + 1;
}

function announce(text, seconds = 2.2) {
  S.message = text;
  S.messageUntil = S.time + seconds;
}

function startCountdown() {
  audio.unlock();
  resetRace();
  titleCard.hidden = true;
  resultCard.hidden = true;
  S.state = "countdown";
  S.countdown = 3.2;
  S.lastBeep = 4;
}

function spinOut(racer, byWhom) {
  if (racer.shield > 0) {
    racer.shield = 0;
    if (racer.isPlayer) { announce("🫧 BUBBLE SAVED YOU!"); audio.shieldPop(); }
    return;
  }
  if (racer.spin > 0) return;
  racer.spin = 1.2;
  racer.speed *= 0.22;
  if (racer.isPlayer) {
    announce(byWhom ? `💥 ${byWhom.name} GOT YOU!` : "💥 SPIN OUT!");
    audio.hit();
  } else if (byWhom && byWhom.isPlayer) {
    announce(`🎯 ${racer.name} SPINS OUT!`);
    audio.hit();
  }
}

function dropMine(owner) {
  const seg = findSegment(track, owner.z - SEG_LEN * 3);
  seg.mines.push({ x: owner.x, owner, born: S.raceTime });
  if (seg.mines.length > 6) seg.mines.shift();
}

function fireSeeker(owner) {
  const seeker = launchSeeker(owner, S.racers);
  if (!seeker) return;
  S.seekers.push(seeker);
  if (seeker.target.isPlayer) announce("✨ SEEKER INCOMING — SHIELD UP!", 1.8);
  else if (owner.isPlayer) announce(`✨ SEEKER AWAY → ${seeker.target.name}`, 1.6);
}

function useItem() {
  const p = S.player;
  if (S.state !== "race" || !p.item || S.roulette > 0 || p.spin > 0) return;
  const item = p.item;
  p.item = null;
  if (item === "ember") { p.boost = Math.max(p.boost, 2.4); audio.boost(); announce("🔥 EMBER BOOST!", 1.2); }
  else if (item === "bubble") { p.shield = 9; audio.pickup(); announce("🫧 BUBBLE SHIELD UP", 1.2); }
  else if (item === "mine") { dropMine(p); audio.roulette(); announce("🎉 MINE DROPPED", 1.2); }
  else if (item === "seeker") { fireSeeker(p); audio.boost(); }
  else if (item === "bell") {
    p.boost = Math.max(p.boost, 3.2);
    p.shield = Math.max(p.shield, 3.2);
    audio.fanfare();
    announce("🔔 MAGNET BELL — TO THE PACK!", 1.6);
  }
}

function rivalFired(r, kind) {
  if (kind === "mine") dropMine(r);
  else if (kind === "seeker") fireSeeker(r);
}

function readSteering() {
  let steer = 0;
  if (keys.ArrowLeft || keys.KeyA) steer -= 1;
  if (keys.ArrowRight || keys.KeyD) steer += 1;
  if (steer === 0 && S.time - mouseAt < 2.5) steer = mouseSteer;
  if (S.autopilot) {
    const curve = S.playerSegment.curve;
    let target = Math.max(-0.75, Math.min(0.75, -Math.sign(curve) * 0.4 + Math.sin(S.raceTime * 0.7) * 0.35));
    // Demo driver dodges mines and karts directly ahead.
    for (const mine of S.playerSegment.mines)
      if (Math.abs(mine.x - S.playerX) < 0.5) target = mine.x + (S.playerX < mine.x ? -0.8 : 0.8);
    for (const r of S.racers) {
      const gap = r.progress - S.player.progress;
      if (!r.isPlayer && gap > 0 && gap < 1500 && Math.abs(r.x - S.playerX) < 0.45)
        target = r.x + (S.playerX < r.x ? -0.75 : 0.75);
    }
    steer = Math.max(-1, Math.min(1, (target - S.playerX) * 2.2));
  }
  return steer;
}

function updatePlayer(dt) {
  const p = S.player;
  const seg = S.playerSegment;
  const speedRatio = p.speed / MAX_SPEED;
  const steer = readSteering();
  S.steerVisual += (steer - S.steerVisual) * Math.min(1, dt * 9);

  const wantDrift = (keys.ShiftLeft || keys.ShiftRight || S.autopilotDrift) &&
    Math.abs(steer) > 0.25 && speedRatio > 0.42 && p.spin <= 0;
  if (wantDrift && !S.drifting) { S.drifting = true; S.driftDir = Math.sign(steer); }
  if (S.drifting) {
    if (S.holdDrift) {
      S.driftCharge = Math.min(1.15, S.driftCharge + dt / 1.35);
      spawnSmoke();
    } else if (!wantDrift || Math.sign(steer) !== S.driftDir) {
      // Release: cash the charge in as boost.
      if (S.driftCharge >= 1) { p.boost = Math.max(p.boost, 2.3); announce("💗 MEGA DRIFT BOOST!", 1.3); audio.boost(); }
      else if (S.driftCharge >= 0.55) { p.boost = Math.max(p.boost, 1.25); announce("💙 DRIFT BOOST!", 1.1); audio.boost(); }
      S.drifting = false;
      S.driftCharge = 0;
    } else {
      const before = S.driftCharge;
      S.driftCharge = Math.min(1.15, S.driftCharge + dt / 1.35);
      if (before < 0.55 && S.driftCharge >= 0.55) audio.driftCharge(0.55);
      if (before < 1 && S.driftCharge >= 1) audio.driftCharge(1);
      spawnSmoke();
    }
  }

  const dx = dt * 2.15 * Math.min(1, speedRatio * 1.6 + 0.12);
  S.playerX += steer * dx * (S.drifting ? 1.35 : 1);
  S.playerX -= dx * speedRatio * seg.curve * CENTRIFUGAL * (S.drifting ? 0.45 : 1);
  S.playerX = Math.max(-2.4, Math.min(2.4, S.playerX));
  p.x = S.playerX;

  const offroad = Math.abs(S.playerX) > 1;
  const boosting = p.boost > 0;
  if (p.boost > 0) p.boost -= dt;
  if (p.shield > 0) p.shield -= dt;
  if (p.spin > 0) {
    p.spin -= dt;
    p.speed = Math.max(0, p.speed - MAX_SPEED * 1.7 * dt);
  } else if (S.state === "race") {
    const throttle = keys.ArrowUp || keys.KeyW || S.autopilot;
    const braking = keys.ArrowDown || keys.KeyS;
    const cap = MAX_SPEED * (boosting ? 1.42 : 1);
    if (throttle) p.speed += ACCEL * (boosting ? 1.7 : 1) * dt;
    else p.speed -= COAST * dt;
    if (braking) p.speed -= BRAKE * dt;
    if (offroad && p.speed > OFFROAD_LIMIT) p.speed -= MAX_SPEED * 1.15 * dt;
    if (S.drifting) p.speed -= MAX_SPEED * 0.10 * dt;
    p.speed = Math.max(0, Math.min(cap, p.speed));
    if (!boosting && p.speed > MAX_SPEED) p.speed = Math.max(MAX_SPEED, p.speed - MAX_SPEED * 0.8 * dt);
  }
  if (offroad && p.speed > 3000 && Math.random() < 0.6) spawnSmoke("#d9b380");

  p.progress += p.speed * dt;

  // Boost pads and mystery crates on the segment under the kart.
  for (const pad of seg.pads) {
    if (Math.abs(pad.x - S.playerX) < 0.34 && p.speed > 2000) {
      if (p.boost < 0.9) audio.boost();
      p.boost = Math.max(p.boost, 1.15);
    }
  }
  if (!p.item && S.roulette <= 0 && S.state === "race") {
    for (const crate of seg.crates) {
      if (crate.taken <= S.time && Math.abs(crate.x - S.playerX) < 0.32) {
        crate.taken = S.time + 6;
        S.roulette = 0.85;
        audio.pickup();
        break;
      }
    }
  }
  if (S.roulette > 0) {
    S.roulette -= dt;
    if (Math.random() < 0.35) audio.roulette();
    if (S.roulette <= 0) {
      p.item = rollItem(S.position, S.racers.length);
      announce(`${ITEMS[p.item].icon} ${ITEMS[p.item].label}!`, 1.6);
      audio.pickup();
      if (S.autopilot && !S.holdItem) S.autopilotItemAt = S.raceTime + 0.9;
    }
  }
  for (const mine of seg.mines) {
    if (mineHit(mine, p, S.raceTime)) {
      seg.mines.splice(seg.mines.indexOf(mine), 1);
      spinOut(p, mine.owner);
      break;
    }
  }

  // Kart-to-kart contact: a shove at racing speed, a spin if you ram
  // someone while boosting.
  S.bumpCooldown -= dt;
  for (const r of S.racers) {
    if (r.isPlayer) continue;
    const gap = r.progress - p.progress;
    if (Math.abs(gap) < 620 && Math.abs(r.x - S.playerX) < 0.37) {
      if (p.boost > 0 && gap > 0) {
        spinOut(r, p);
        p.speed *= 0.94;
      } else if (S.bumpCooldown <= 0) {
        S.bumpCooldown = 0.45;
        const push = S.playerX < r.x ? -1 : 1;
        S.playerX += push * 0.16;
        r.x -= push * 0.12;
        if (gap > 0) p.speed = Math.min(p.speed, r.speed + 900);
        audio.hit();
      }
    }
  }

  const lapNow = Math.floor(p.progress / track.trackLength) + 1;
  if (lapNow > S.lastLapShown && p.progress > 0) {
    S.lastLapShown = lapNow;
    if (lapNow === TOTAL_LAPS) { announce("🏁 FINAL LAP!", 2.4); audio.lap(); }
    else if (lapNow < TOTAL_LAPS) { announce(`LAP ${lapNow}`, 1.6); audio.lap(); }
  }
}

function spawnSmoke(color = "rgba(240,240,250,1)") {
  const side = Math.random() < 0.5 ? -1 : 1;
  S.particles.push({
    x: VIEW.width / 2 + side * 118 + (Math.random() - 0.5) * 30,
    y: VIEW.height - 42,
    r: 9 + Math.random() * 13,
    life: 0.55 + Math.random() * 0.3,
    vx: side * (40 + Math.random() * 70),
    vy: -26 - Math.random() * 40,
    color,
  });
  if (S.particles.length > 130) S.particles.splice(0, S.particles.length - 130);
}

function updateRace(dt) {
  S.raceTime += dt;
  if (S.autopilot && S.player.item && S.autopilotItemAt &&
      S.raceTime >= S.autopilotItemAt) {
    S.autopilotItemAt = 0;
    useItem();
  }
  updatePlayer(dt);
  for (const r of S.racers) {
    if (r.isPlayer) continue;
    driveRival(r, dt, {
      segment: r.segment,
      playerProgress: S.player.progress,
      raceTime: S.raceTime,
      maxSpeed: MAX_SPEED,
    });
    rivalItemTick(r, dt, rivalFired);
    r.progress += r.speed * dt;
    for (const mine of r.segment.mines) {
      if (mineHit(mine, r, S.raceTime)) {
        r.segment.mines.splice(r.segment.mines.indexOf(mine), 1);
        spinOut(r, mine.owner);
        break;
      }
    }
    if (r.finishTime === null && r.progress >= TOTAL_LAPS * track.trackLength)
      r.finishTime = S.raceTime;
  }
  S.seekers = S.seekers.filter(s => stepSeeker(s, dt, (target, owner) => spinOut(target, owner)));
  syncSegments();

  if (S.player.finishTime === null &&
      S.player.progress >= TOTAL_LAPS * track.trackLength) {
    S.player.finishTime = S.raceTime;
    finishRace();
  }
}

function finishRace() {
  S.state = "finished";
  // Project the rest of the field home so the table is complete.
  for (const r of S.racers) {
    if (r.finishTime === null) {
      const left = TOTAL_LAPS * track.trackLength - r.progress;
      r.finishTime = S.raceTime + left / Math.max(7600, r.speed);
    }
  }
  syncSegments();
  const place = S.position;
  document.getElementById("result-title").textContent =
    place === 1 ? "🏆 YOU WIN THE CUP!" : `FINISH — ${ordinal(place).toUpperCase()}`;
  const list = document.getElementById("result-list");
  list.innerHTML = "";
  S.standings.forEach((r, i) => {
    const li = document.createElement("li");
    if (r.isPlayer) li.className = "you";
    li.innerHTML = `<span>${i + 1}. ${r.name}</span><span>${formatTime(r.finishTime)}</span>`;
    list.appendChild(li);
  });
  resultCard.hidden = false;
  audio.fanfare();
  announce("🏁 FINISH!", 3);
}

function update(dt) {
  S.time += dt;
  for (const p of S.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += 26 * dt;
  }
  S.particles = S.particles.filter(p => p.life > 0);

  if (S.state === "countdown") {
    S.countdown -= dt;
    const whole = Math.ceil(S.countdown);
    if (whole !== S.lastBeep && whole >= 0) { S.lastBeep = whole; audio.beep(whole === 0); }
    // Rivals rev on the grid; the player can hold throttle for a launch.
    for (const r of S.racers) if (!r.isPlayer) r.speed = 0;
    if (S.countdown <= -0.55) {
      S.countdown = null;
      S.state = "race";
      announce("GO! GO! GO!", 1.1);
    }
  } else if (S.state === "race" || S.state === "finished") {
    updateRace(dt);
  }

  const speedRatio = S.player.speed / MAX_SPEED;
  S.skyOffset += S.playerSegment.curve * speedRatio * dt * 26;
  S.hillOffset += S.playerSegment.curve * speedRatio * dt * 62;
  audio.setEngine(S.state === "race" ? speedRatio : 0.08, S.drifting);
}

let lastStamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastStamp) / 1000);
  lastStamp = now;
  if (!S.paused) update(dt);
  drawScene(g, S);
  if (S.state !== "title") drawHud(g, S);
}

// --- input -------------------------------------------------------------
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code))
    e.preventDefault();
  if (e.code === "Space") useItem();
  if (e.code === "Enter" && S.state === "title") startCountdown();
  if (e.code === "KeyP" && S.state === "race") S.paused = !S.paused;
  if (e.code === "KeyM") { audio.muted = !audio.muted; announce(audio.muted ? "🔇 MUTED" : "🔊 SOUND ON", 1); }
  if (e.code === "KeyR" && S.state !== "title") startCountdown();
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  mouseSteer = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.4));
  mouseAt = S.time;
});
canvas.addEventListener("click", () => { audio.unlock(); useItem(); });
document.getElementById("start-btn").addEventListener("click", startCountdown);
document.getElementById("again-btn").addEventListener("click", startCountdown);

// --- screenshot / demo scenes (?scene=grid|race|drift|finish) ---------
function fastForward(seconds) {
  const step = 1 / 60;
  for (let t = 0; t < seconds; t += step) update(step);
}

function setupScene(name) {
  S.autopilot = true;
  startCountdown();
  if (name === "grid") {
    S.countdown = 3.9;                     // frozen on the grid, HUD up
    S.state = "countdown";
    return;
  }
  fastForward(3.8);                        // through the countdown to GO
  if (name === "race") {
    S.holdItem = true;
    fastForward(5.6);
    S.player.spin = 0;
    S.player.speed = Math.max(S.player.speed, MAX_SPEED * 0.92);
    S.player.shield = Math.max(S.player.shield, 5);
    if (!S.player.item) S.player.item = "seeker";
    announce("🏮 LAP 1 — FULL SEND!", 4);
  } else if (name === "drift") {
    S.holdItem = true;
    fastForward(13.5);
    S.autopilotDrift = true;
    S.holdDrift = true;
    S.drifting = true;
    S.driftDir = 1;
    S.driftCharge = 0.88;
    S.player.boost = Math.max(S.player.boost, 0.8);
    if (!S.player.item) S.player.item = "ember";
    for (let i = 0; i < 26; i++) spawnSmoke();
    announce("💙 DRIFT BOOST!", 4);
  } else if (name === "finish") {
    let guard = 0;
    while (S.state !== "finished" && guard++ < 60 * 95) update(1 / 60);
  }
}

resetRace();
// Exposed for play-testing and screenshot tooling; harmless in play.
window.__emberfall = S;
const scene = new URLSearchParams(location.search).get("scene");
if (scene) setupScene(scene);
requestAnimationFrame(frame);

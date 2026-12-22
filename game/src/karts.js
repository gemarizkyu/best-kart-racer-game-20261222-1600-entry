// The eight racers: you plus seven rivals with names, colours, driving
// temperaments and a rubber-band that keeps the pack honest but beatable.

export const RACERS = [
  { name: "YOU",     body: "#ffcf3f", trim: "#c2431f", helmet: "#fff3d6", skill: 1.00 },
  { name: "MIRA",    body: "#ff5d8f", trim: "#7b1e4d", helmet: "#ffe3ee", skill: 0.998 },
  { name: "TOBIO",   body: "#38b6ff", trim: "#0b4f7c", helmet: "#e3f4ff", skill: 0.990 },
  { name: "SABLE",   body: "#8b5cf6", trim: "#3b1d7a", helmet: "#efe7ff", skill: 0.982 },
  { name: "JUNIPER", body: "#3ddc84", trim: "#0f6b3a", helmet: "#e6fff1", skill: 0.974 },
  { name: "ORO",     body: "#ff8a3d", trim: "#8a3b08", helmet: "#fff0e0", skill: 0.966 },
  { name: "WREN",    body: "#f4f1ea", trim: "#5b6472", helmet: "#ffffff", skill: 0.958 },
  { name: "BIBI",    body: "#ff4d4d", trim: "#7a1010", helmet: "#ffe8e8", skill: 0.950 },
];

// Grid slots: two columns, staggered, player starts last so the first
// lap is a charge through the field.
export function makeRacers(trackLength) {
  return RACERS.map((def, i) => {
    const slot = i === 0 ? 7 : i - 1;             // player at the back
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    return {
      ...def,
      isPlayer: i === 0,
      x: col === 0 ? -0.42 : 0.42,                // road widths from centre
      z: trackLength - (row + 1) * 1400 - (i === 0 ? 350 : 0),
      lap: 1,
      speed: 0,
      progress: -(row + 1) * 1400 - (i === 0 ? 350 : 0),
      wobble: Math.random() * Math.PI * 2,        // lane-change phase
      lane: col === 0 ? -0.42 : 0.42,
      spin: 0,                                    // seconds of spin left
      boost: 0,                                   // seconds of boost left
      shield: 0,
      item: null,
      itemTimer: 4 + Math.random() * 6,
      finishTime: null,
      bump: 0,
    };
  });
}

// One rival's brain for a tick: hold a racing line, ease off for sharp
// bends, dodge mines, and rubber-band gently toward the player's pace.
export function driveRival(r, dt, ctx) {
  const { segment, playerProgress, raceTime, maxSpeed } = ctx;
  if (r.spin > 0) {
    r.spin -= dt;
    r.speed = Math.max(0, r.speed - maxSpeed * 1.6 * dt);
    return;
  }
  const gap = r.progress - playerProgress;
  const band = gap > 9000 ? 0.94 : gap < -9000 ? 1.045 : 1;
  const curveBrake = 1 - Math.min(0.22, Math.abs(segment.curve) * 0.034) * (2 - r.skill);
  const target = maxSpeed * r.skill * band * curveBrake * (r.boost > 0 ? 1.38 : 1);
  const accel = r.speed < target ? maxSpeed * 0.42 : maxSpeed * 1.5;
  r.speed += Math.sign(target - r.speed) * Math.min(Math.abs(target - r.speed), accel * dt);
  if (r.boost > 0) r.boost -= dt;
  if (r.shield > 0) r.shield -= dt;

  // Wander between lanes, preferring the inside of the coming bend.
  r.wobble += dt * (0.35 + r.skill * 0.3);
  const inside = -Math.sign(segment.curve) * 0.45;
  r.lane = Math.max(-0.82, Math.min(0.82,
    inside + Math.sin(r.wobble) * 0.42));
  for (const mine of segment.mines) {
    if (Math.abs(mine.x - r.x) < 0.45) r.lane = mine.x + (r.x < mine.x ? -0.75 : 0.75);
  }
  r.x += (r.lane - r.x) * Math.min(1, dt * 1.7);
  r.x = Math.max(-1.15, Math.min(1.15, r.x));
  void raceTime;
}

// Items a rival might fire off, on a loose timer, so the race bites back.
export function rivalItemTick(r, dt, fire) {
  r.itemTimer -= dt;
  if (r.itemTimer > 0 || r.spin > 0) return;
  r.itemTimer = 6 + Math.random() * 9;
  const roll = Math.random();
  if (roll < 0.45) { r.boost = 1.6; fire(r, "boost"); }
  else if (roll < 0.75) fire(r, "mine");
  else if (roll < 0.88) { r.shield = 6; fire(r, "shield"); }
  else fire(r, "seeker");
}

export function standings(racers) {
  return [...racers].sort((a, b) => {
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    return b.progress - a.progress;
  });
}

export function ordinal(n) {
  return n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || "th");
}

// Short flavour lines the standings tower could grow into; kept with the
// roster so names and personalities stay in one place.
export const RIVAL_FLAVOUR = {
  MIRA: "drifts first, asks later",
  TOBIO: "never lifts on the downhill",
  SABLE: "saves a seeker for the final lap",
  JUNIPER: "hugs every lantern bend",
  ORO: "boost pads are a food group",
  WREN: "clean lines, cleaner overtakes",
  BIBI: "mines. so many mines.",
};

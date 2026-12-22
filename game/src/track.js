// Emberfall circuit: a lantern-lit volcano loop built from road segments.
// Each segment knows its curve, height, roadside dressing and pickups, so
// physics, rendering and the minimap all read the same track definition.

export const SEG_LEN = 200;          // world units per segment
export const ROAD_W = 2100;          // half-width of the tarmac
export const RUMBLE = 3;             // segments per colour band
export const TOTAL_LAPS = 3;

const LANTERN = "lantern";
const PALM = "palm";
const ROCK = "rock";
const SIGN = "sign";
const TORII = "gate";

// [enter, hold, leave, curve, hill] — the classic easing recipe, tuned so
// the lap has a hairpin, a fast S, a climb over the caldera rim and one
// long downhill straight where the boost pads live.
const SECTIONS = [
  [25, 25, 25, 0, 0],        // start straight under the gantry
  [30, 30, 30, 2, 12],       // gentle right, rising
  [25, 25, 25, -3, -6],      // left sweep down
  [20, 20, 20, 5, 18],       // tight right climb (drift corner)
  [15, 15, 15, -2, 30],      // crest over the rim
  [30, 30, 30, 0, -42],      // the big downhill
  [25, 25, 25, -4, 4],       // lantern hairpin left
  [20, 20, 20, 3, 10],       // S-bend right
  [20, 20, 20, -3, -14],     // S-bend left
  [35, 35, 35, 1, 6],        // home straight, slight bend
];

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],
    crates: [],       // mystery item crates sitting on the road
    pads: [],         // boost pads (x offset in road widths)
    mines: [],        // dropped confetti mines
    color: Math.floor(n / RUMBLE) % 2,
    fog: 0,
    looped: false,
    clip: 0,
  });
}

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }

function addRoad(segments, enter, hold, leave, curve, hill) {
  const startY = lastY(segments);
  const endY = startY + hill * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++)
    addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  for (let n = 0; n < hold; n++)
    addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++)
    addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
}

// Deterministic pseudo-random from a seed, so the dressing is the same
// every load and screenshots are reproducible.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function dressRoadside(segments) {
  const rand = seeded(20261222);
  for (let n = 0; n < segments.length; n++) {
    const seg = segments[n];
    if (n % 6 === 0) seg.sprites.push({ kind: LANTERN, offset: -1.55 });
    if (n % 6 === 3) seg.sprites.push({ kind: LANTERN, offset: 1.55 });
    if (n % 17 === 5) seg.sprites.push({ kind: PALM, offset: rand() < 0.5 ? -2.6 : 2.6 });
    if (n % 23 === 9) seg.sprites.push({ kind: ROCK, offset: rand() < 0.5 ? -2.2 : 2.2 });
    if (n % 41 === 20) seg.sprites.push({ kind: SIGN, offset: 2.05 });
  }
  // Gates mark the start line, the rim crest and the hairpin entry.
  for (const at of [2, 128, 196]) {
    if (segments[at]) segments[at].sprites.push({ kind: TORII, offset: 0 });
  }
}

function placePickups(segments) {
  // Crate rows: five across the road, respawning after a few seconds.
  for (const at of [42, 96, 150, 205, 258]) {
    const seg = segments[at % segments.length];
    for (const x of [-0.72, -0.36, 0, 0.36, 0.72])
      seg.crates.push({ x, taken: 0 });
  }
  // Boost pads: pairs on the downhill and the home straight, plus a
  // risky single pad hugging the hairpin exit (the shortcut line).
  for (const [at, x] of [[140, -0.45], [140, 0.45], [143, -0.45], [143, 0.45],
                         [286, -0.45], [286, 0.45], [289, -0.45], [289, 0.45],
                         [188, 0.85], [64, -0.8]])
    segments[at % segments.length].pads.push({ x });
}

export function buildTrack() {
  const segments = [];
  for (const [enter, hold, leave, curve, hill] of SECTIONS)
    addRoad(segments, enter, hold, leave, curve, hill);
  dressRoadside(segments);
  placePickups(segments);
  // Flatten the very start so the grid sits level, and mark the line.
  segments[2].startLine = true;
  segments[3].startLine = true;
  const trackLength = segments.length * SEG_LEN;
  return { segments, trackLength };
}

export function findSegment(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[(idx + n) % n];
}

// A closed-loop outline for the minimap, integrated from segment curves.
export function minimapPoints(track) {
  const pts = [];
  let x = 0, y = 0, heading = -Math.PI / 2;
  for (const seg of track.segments) {
    heading += seg.curve * 0.0035;
    x += Math.cos(heading) * 4;
    y += Math.sin(heading) * 4;
    pts.push({ x, y });
  }
  // Nudge the loop closed so the outline joins up cleanly.
  const last = pts[pts.length - 1];
  pts.forEach((p, i) => {
    const t = i / pts.length;
    p.x -= last.x * t;
    p.y -= last.y * t;
  });
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  return pts.map(p => ({
    x: (p.x - minX) / (maxX - minX || 1),
    y: (p.y - minY) / (maxY - minY || 1),
  }));
}

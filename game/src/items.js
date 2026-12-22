// Mystery-crate items. The pool is weighted by race position: leaders
// mostly get defence, the back of the pack gets the comeback tools.

export const ITEMS = {
  ember:  { label: "EMBER BOOST",  icon: "🔥", blurb: "A burst of volcano fire" },
  bubble: { label: "BUBBLE SHIELD", icon: "🫧", blurb: "Blocks one hit" },
  mine:   { label: "CONFETTI MINE", icon: "🎉", blurb: "Dropped behind you" },
  seeker: { label: "SEEKER SPARK", icon: "✨", blurb: "Homes to the kart ahead" },
  bell:   { label: "MAGNET BELL",  icon: "🔔", blurb: "Pulls you toward the pack" },
};

export function rollItem(position, fieldSize) {
  const behind = (position - 1) / Math.max(1, fieldSize - 1); // 0 lead … 1 last
  const table = [
    ["mine",   26 - behind * 14],
    ["bubble", 24 - behind * 10],
    ["ember",  22 + behind * 16],
    ["seeker", 8 + behind * 26],
    ["bell",   4 + behind * 22],
  ];
  let total = table.reduce((s, [, w]) => s + w, 0);
  let roll = Math.random() * total;
  for (const [key, w] of table) {
    roll -= w;
    if (roll <= 0) return key;
  }
  return "ember";
}

// A seeker spark in flight: it locks the nearest racer ahead of its
// owner and runs them down, unless a bubble shield eats it.
export function launchSeeker(owner, racers) {
  const ahead = racers
    .filter(r => r !== owner && r.progress > owner.progress && r.finishTime === null)
    .sort((a, b) => a.progress - b.progress)[0];
  if (!ahead) return null;
  return {
    owner, target: ahead,
    progress: owner.progress + 300,
    x: owner.x,
    life: 6,
  };
}

export function stepSeeker(s, dt, onHit) {
  s.life -= dt;
  s.progress += 15500 * dt;                       // faster than any kart
  s.x += (s.target.x - s.x) * Math.min(1, dt * 3.2);
  if (s.progress >= s.target.progress - 200) {
    onHit(s.target, s.owner);
    return false;
  }
  return s.life > 0 && s.target.finishTime === null;
}

// Confetti mines live on the segment where they were dropped and pop
// the first kart (never their owner, briefly) that rolls over them.
export function mineHit(mine, racer, now) {
  if (mine.owner === racer && now - mine.born < 2.5) return false;
  return Math.abs(mine.x - racer.x) < 0.34;
}

// How long each item's effect lasts, in seconds (0 = instant).
export const ITEM_DURATION = {
  ember: 2.4, bubble: 9, mine: 0, seeker: 0, bell: 3.2,
};

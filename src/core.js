export const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const numbers = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
export function parseCommand(raw) {
  const text = raw.trim().replace(/[.!?]+$/, "");
  if (/^(pause|resume|stop)( control)?$/i.test(text))
    return { type: text.split(" ")[0].toLowerCase() };
  if (/^(scroll|move) (up|down|left|right)$/i.test(text))
    return {
      type: "scroll",
      axis: /left|right/i.test(text) ? "x" : "y",
      direction: /up|left/i.test(text) ? -1 : 1,
    };
  if (/^click( here)?$/i.test(text)) return { type: "click" };
  if (/^(show|hide) numbers$/i.test(text))
    return { type: "numbers", show: /^show/i.test(text) };
  const match = text.match(
    /^(?:focus(?: on)? )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s+(?:and\s+)?(click|enter|add|type|select(?: option)?)(?:\s+(.+))?)?$/i,
  );
  if (!match) return null;
  const id = Number(match[1]) || numbers[match[1].toLowerCase()];
  const action = (match[2] || "focus").toLowerCase();
  if (!id) return null;
  if (action === "enter")
    return match[3]
      ? { type: "type", id, value: match[3] }
      : { type: "dictate", id };
  if (/^(add|type|select)/.test(action) && !match[3]) return null;
  return {
    type: action.startsWith("select")
      ? "select"
      : /add|type/.test(action)
        ? "type"
        : action,
    id,
    value: match[3],
  };
}
export class BlinkDetector {
  constructor() {
    this.reset();
    this.last = -Infinity;
  }
  reset() {
    this.closedAt = null;
  }
  update(closed, now, min = 450) {
    if (closed) {
      this.closedAt ??= now;
      return false;
    }
    const duration = this.closedAt === null ? 0 : now - this.closedAt;
    this.reset();
    if (duration >= min && duration <= 1600 && now - this.last > 1200) {
      this.last = now;
      return true;
    }
    return false;
  }
}
export class PinchDetector {
  constructor() {
    this.reset();
    this.last = -Infinity;
  }
  reset() {
    this.armed = false;
    this.since = null;
  }
  update(hand, now) {
    if (!hand) {
      this.reset();
      return false;
    }
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const scale = distance(hand[0], hand[9]);
    if (scale < 0.03) {
      this.reset();
      return false;
    }
    const ratio = distance(hand[4], hand[8]) / scale;
    if (ratio > 0.55) {
      this.armed = true;
      this.since = null;
    }
    if (ratio > 0.27 || !this.armed) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    if (now - this.since < 65) return false;
    this.reset();
    if (now - this.last < 700) return false;
    this.last = now;
    return true;
  }
}
export function faceSignal(p) {
  const ratio = (iris, a, b, axis) =>
    (p[iris][axis] - (p[a][axis] + p[b][axis]) / 2) /
    Math.max(Math.abs(p[a][axis] - p[b][axis]), 0.005);
  return {
    hx: p[1].x,
    hy: p[1].y,
    ex: (ratio(468, 33, 133, "x") + ratio(473, 362, 263, "x")) / 2,
    ey: (ratio(468, 159, 145, "y") + ratio(473, 386, 374, "y")) / 2,
  };
}
export function pointer(signal, center, head, eye) {
  // Eyelid geometry can change abruptly just before a blink.
  const trim = (delta) => clamp(delta * eye, -0.045, 0.045);
  return {
    x: clamp(
      0.5 - (signal.hx - center.hx) * head - trim(signal.ex - center.ex),
    ),
    y: clamp(
      0.5 + (signal.hy - center.hy) * head + trim(signal.ey - center.ey),
    ),
  };
}

// Exponential smoothing in milliseconds keeps the response similar at
// different camera rates. Shorten the time constant during deliberate travel.
export function smoothPointer(current, target, elapsed, steadiness) {
  const dx = target.x - current.x,
    dy = target.y - current.y;
  const gap = Math.hypot(dx, dy);
  const travel = clamp((gap - 0.009) / 0.07);
  const tau = 24 + steadiness * (1 - travel) ** 2;
  const alpha = -Math.expm1(-clamp(elapsed, 1, 100) / tau);
  return { x: current.x + alpha * dx, y: current.y + alpha * dy };
}

export function neutralPose(samples) {
  const median = (key) =>
    samples.map((s) => s[key]).sort((a, b) => a - b)[
      Math.floor(samples.length / 2)
    ];
  return Object.fromEntries(
    ["hx", "hy", "ex", "ey"].map((key) => [key, median(key)]),
  );
}

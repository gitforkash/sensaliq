import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCommand,
  BlinkDetector,
  PinchDetector,
  pointer,
} from "../src/core.js";
test("voice commands preserve dictation and distinguish actions", () => {
  assert.deepEqual(parseCommand("focus on 1 and add Apple"), {
    type: "type",
    id: 1,
    value: "Apple",
  });
  assert.deepEqual(
    parseCommand("Focus on three and select option Washington."),
    { type: "select", id: 3, value: "Washington" },
  );
  assert.equal(parseCommand("focus on 2 and click").type, "click");
  assert.equal(parseCommand("scroll up").direction, -1);
  assert.equal(parseCommand("focus on 1 and add"), null);
  assert.equal(parseCommand("please do something"), null);
});
test("blink ignores natural blinks, held closure and repeats", () => {
  const b = new BlinkDetector();
  b.update(true, 0);
  assert.equal(b.update(false, 150, 600), false);
  b.update(true, 500);
  assert.equal(b.update(false, 1200, 600), true);
  b.update(true, 1300);
  assert.equal(b.update(false, 2000, 600), false);
  b.update(true, 3000);
  assert.equal(b.update(false, 4900, 600), false);
  b.update(true, 6000);
  b.reset();
  assert.equal(b.update(false, 6700, 600), false);
});
test("pointer centers and clamps", () => {
  const c = { hx: 0.5, hy: 0.5, ex: 0, ey: 0 };
  assert.deepEqual(pointer(c, c, 3, 0.5), { x: 0.5, y: 0.5 });
  assert.deepEqual(pointer({ ...c, hx: 1, hy: 1 }, c, 3, 0.5), { x: 0, y: 1 });
});
test("pinch requires open hand, sustained contact and rearming", () => {
  const h = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  h[0].y = 0.8;
  const detector = new PinchDetector();
  for (const [time, x, expected] of [
    [0, 0.5, false],
    [100, 0.8, false],
    [200, 0.51, false],
    [280, 0.51, true],
    [1200, 0.51, false],
    [1300, 0.8, false],
    [1400, 0.51, false],
    [1500, 0.51, true],
  ]) {
    h[8].x = x;
    assert.equal(detector.update(h, time), expected);
  }
  detector.update(h, 1600);
  detector.update(null, 1700);
  assert.equal(detector.update(h, 2500), false);
});
test("enter supports inline and follow-up text", () => {
  assert.deepEqual(parseCommand("focus on one and enter"), {
    type: "dictate",
    id: 1,
  });
  assert.deepEqual(parseCommand("Focus on 12 and enter New York"), {
    type: "type",
    id: 12,
    value: "New York",
  });
  assert.deepEqual(parseCommand("scroll left"), {
    type: "scroll",
    axis: "x",
    direction: -1,
  });
});
import { smoothPointer, neutralPose } from "../src/core.js";
test("small head excursions reach all edges and eye trim stays bounded", () => {
  const c = { hx: 0.5, hy: 0.5, ex: 0, ey: 0 };
  for (const dir of [-1, 1]) {
    const p = pointer(
      { ...c, hx: 0.5 + 0.06 * dir, hy: 0.5 + 0.06 * dir },
      c,
      8.5,
      0.1,
    );
    assert.equal(p.x, (1 - dir) / 2);
    assert.equal(p.y, (1 + dir) / 2);
  }
  assert.ok(pointer({ ...c, ey: 100 }, c, 8.5, 0.1).y <= 0.545);
  assert.deepEqual(neutralPose([c, c, { ...c, hx: 0.8, ey: 100 }]), c);
});
test("adaptive smoothing suppresses jitter while following large moves quickly", () => {
  const start = { x: 0.5, y: 0.5 },
    small = { x: 0.506, y: 0.5 },
    far = { x: 0.9, y: 0.5 };
  const jitter = smoothPointer(start, small, 33, 110);
  assert.ok(jitter.x - 0.5 < 0.0015);
  assert.ok(smoothPointer(start, far, 33, 110).x > 0.79);
  const twice = smoothPointer(jitter, small, 33, 110);
  assert.ok(Math.abs(twice.x - smoothPointer(start, small, 66, 110).x) < 1e-10);
  assert.ok(smoothPointer(start, small, 33, 200).x < jitter.x);
});

import { ScrollPinch, scrollMotion } from "../src/core.js";
test("scroll mode uses a neutral zone, velocity control and bounded frame times", () => {
  assert.deepEqual(parseCommand("Scroll mode."), { type: "mode", on: true });
  assert.deepEqual(parseCommand("pointer mode"), { type: "mode", on: false });
  const motion = (x, y, ms = 40) => scrollMotion(x, y, 0.008, 0.025, ms, 750);
  assert.equal(motion(0.002, 0.007).delta, 0);
  assert.equal(motion(0, 0.033).delta, 30);
  assert.ok(motion(0, 0.016).delta > 0 && motion(0, 0.016).delta < 30);
  assert.equal(motion(0, -0.04).delta, -30);
  assert.deepEqual(motion(0.05, 0.01, 500), { axis: "x", delta: 60 });
});
test("middle pinch scrolls from its own anchor, releases cleanly and excludes index clicks", () => {
  const pinch = new ScrollPinch();
  const h = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  h[0].y = 0.8;
  h[8].x = 0.8;
  const move = (x, y) => {
    h[4] = { x, y };
    h[12] = { x, y };
    return pinch.update(h, 40, 750);
  };
  assert.equal(move(0.5, 0.5).delta, 0);
  assert.equal(move(0.51, 0.51).delta, 0);
  assert.ok(move(0.5, 0.6).delta > 0);
  assert.ok(move(0.5, 0.4).delta < 0);
  assert.deepEqual(move(0.35, 0.5), { axis: "x", delta: 30 });
  assert.deepEqual(move(0.65, 0.5), { axis: "x", delta: -30 });
  h[12].y = 0.2;
  assert.equal(pinch.update(h, 40, 750), null);
  assert.equal(move(0.4, 0.4).delta, 0);
  assert.equal(pinch.update(null, 40, 750), null);
  h[8] = { x: 0.5, y: 0.5 };
  assert.equal(move(0.5, 0.5), null);
});

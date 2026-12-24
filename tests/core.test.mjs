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

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
test("page numbering, text events, select and pause behavior", async () => {
  const dom = new JSDOM(
    "<input><select><option>California</option><option>Washington</option></select><button>Save</button>",
    { runScripts: "outside-only" },
  );
  const w = dom.window;
  let listener;
  w.chrome = {
    runtime: {
      onMessage: { addListener: (fn) => (listener = fn) },
      sendMessage: () => Promise.resolve(),
    },
  };
  w.HTMLElement.prototype.getBoundingClientRect = () => ({
    left: 30,
    top: 30,
    right: 200,
    bottom: 60,
    width: 170,
    height: 30,
  });
  w.eval(await readFile("src/content.js", "utf8"));
  const message = (data) => {
    let response;
    listener({ source: "sensaliq", ...data }, {}, (r) => (response = r));
    return response;
  };
  message({ type: "state", active: true });
  let inputs = 0;
  w.document.querySelector("input").addEventListener("input", () => inputs++);
  assert.equal(
    message({
      type: "action",
      command: { type: "type", id: 1, value: "Apple" },
    }).ok,
    true,
  );
  assert.equal(w.document.querySelector("input").value, "Apple");
  assert.equal(inputs, 1);
  message({
    type: "action",
    command: { type: "select", id: 2, value: "Washington" },
  });
  assert.equal(w.document.querySelector("select").value, "Washington");
  assert.equal(
    message({
      type: "action",
      command: { type: "select", id: 2, value: "Invalid" },
    }).ok,
    false,
  );
  let clicks = 0;
  w.document.querySelector("button").onclick = () => clicks++;
  message({ type: "action", command: { type: "click", id: 3 } });
  assert.equal(clicks, 1);
  message({ type: "state", active: false });
  assert.equal(
    message({ type: "action", command: { type: "click", id: 3 } }).ok,
    false,
  );
  assert.equal(clicks, 1);
  dom.window.close();
});
test("dwell scrolls in all directions, stops on loss and changes axis on rail motion", async (t) => {
  const { window: w } = new JSDOM(
    "<input><input type=checkbox><select><option>A</option><option>B</option></select>",
    { runScripts: "outside-only" },
  );
  t.after(() => w.close());
  let listener,
    now = 0;
  const calls = [];
  w.performance.now = () => now;
  w.scrollBy = (opts) => calls.push(opts);
  w.document.elementFromPoint = () => w.document.body;
  w.HTMLElement.prototype.getBoundingClientRect = () => ({
    left: 30,
    top: 30,
    right: 200,
    bottom: 60,
    width: 170,
    height: 30,
  });
  w.chrome = {
    runtime: {
      onMessage: { addListener: (fn) => (listener = fn) },
      sendMessage: () => Promise.resolve(),
    },
  };
  w.eval(await readFile("src/content.js", "utf8"));
  function send(data) {
    let reply;
    listener({ source: "sensaliq", ...data }, {}, (r) => (reply = r));
    return reply;
  }
  send({ type: "state", active: true });
  function point(x, y, visible = true) {
    now += 100;
    send({ type: "pointer", point: { x, y }, visible, scroll: true });
  }
  for (const [x, y, key, sign] of [
    [0, 0.5, "left", -1],
    [1, 0.5, "left", 1],
    [0.5, 0, "top", -1],
    [0.5, 1, "top", 1],
  ]) {
    calls.length = 0;
    for (let i = 0; i < 5; i++) point(x, y);
    assert.equal(calls.length, 0);
    point(x, y);
    assert.equal(Math.sign(calls[0][key]), sign);
    point(x, y, false);
    point(x, y);
    assert.equal(calls.length, 1);
  }
  for (let i = 0; i < 6; i++) point(1, 0.5);
  point(1, 0.65);
  assert.ok(calls.at(-1).top > 0);
  calls.length = 0;
  const direct = (delta, visible = true) =>
    send({
      type: "pointer",
      point: { x: 0.5, y: 0.5 },
      visible,
      motion: { source: "Finger", axis: "y", delta },
    });
  direct(12);
  direct(-8);
  direct(0);
  direct(15, false);
  point(0.5, 0.5);
  assert.deepEqual(
    calls.map((c) => c.top),
    [12, -8],
  );
  const action = (type, id) => send({ type: "action", command: { type, id } });
  assert.ok(action("dictate", 1).ok);
  assert.equal(w.document.activeElement, w.document.querySelector("input"));
  action("click", 2);
  assert.ok(w.document.querySelector("[type=checkbox]").checked);
  action("click", 3);
  w.document.documentElement.lastChild.shadowRoot
    .querySelectorAll("button")[1]
    .click();
  assert.equal(w.document.querySelector("select").value, "B");
  w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  assert.equal(action("click", 2).ok, false);
});

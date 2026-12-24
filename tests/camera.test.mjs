import test from "node:test";
import assert from "node:assert/strict";
import { timed, releaseStream } from "../src/camera.js";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { readFile } from "node:fs/promises";
const flush = () => new Promise((resolve) => setImmediate(resolve));
test("late camera access is released after timeout", async () => {
  let resolve,
    stopped = false;
  const promise = new Promise((r) => (resolve = r));
  await assert.rejects(timed(promise, 5, releaseStream), {
    name: "TimeoutError",
  });
  resolve({
    getTracks: () => [
      {
        stop() {
          stopped = true;
        },
      },
    ],
  });
  await flush();
  assert.ok(stopped);
});
test("side panel requests permission in a tab, starts preview, stops, then recovers from denial", async (t) => {
  const { window: w } = new JSDOM(
    await readFile("public/controller.html", "utf8"),
    { runScripts: "outside-only" },
  );
  t.after(() => w.close());
  const messages = [];
  const listeners = [],
    track = {
      stop() {
        this.stopped = true;
      },
    },
    stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  let url,
    denied = false;
  const event = { addListener() {} };
  w.chrome = {
    runtime: {
      getURL: (path) => "chrome-extension://test/" + path,
      getManifest: () => ({}),
      onMessage: { addListener: (fn) => listeners.push(fn) },
    },
    windows: { getCurrent: async () => ({ id: 1 }) },
    permissions: { contains: async () => false },
    scripting: { executeScript: async () => {} },
    tabs: {
      onActivated: event,
      onUpdated: event,
      query: async () => [{ id: 1 }],
      sendMessage: async (id, msg) => {
        messages.push(msg);
        return { ok: true };
      },
      create: async (opts) => {
        url = opts.url;
      },
    },
  };
  w.navigator.permissions = {
    query: async () => ({ state: denied ? "granted" : "prompt" }),
  };
  w.navigator.mediaDevices = {
    getUserMedia: async () => {
      if (denied) throw new DOMException("Denied", "NotAllowedError");
      return stream;
    },
  };
  w.HTMLVideoElement.prototype.play = async () => {};
  let next;
  w.HTMLVideoElement.prototype.requestVideoFrameCallback = (fn) => {
    next = fn;
  };
  const face = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  hand[0].y = 0.8;
  hand[8].x = 0.2;
  hand[4].x = 0.7;
  w.faceModel = {
    detectForVideo: () => ({ faceLandmarks: [face], faceBlendshapes: [] }),
  };
  w.handModel = { detectForVideo: () => ({ landmarks: [hand] }) };
  function frame(now) {
    next(now, { mediaTime: now / 1000 });
    const msg = messages.at(-1);
    assert.equal(msg.type, "pointer");
    return msg;
  }
  const js = await build({
    entryPoints: ["src/controller.js"],
    bundle: true,
    write: false,
    plugins: [
      {
        name: "test-models",
        setup(b) {
          b.onResolve({ filter: /@mediapipe/ }, () => ({
            path: "vision",
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents:
              "export const FilesetResolver={forVisionTasks:async()=>({})},FaceLandmarker={createFromOptions:async()=>window.faceModel},HandLandmarker={createFromOptions:async()=>window.handModel};",
          }));
        },
      },
    ],
  });
  w.eval(js.outputFiles[0].text);
  const el = (id) => w.document.getElementById(id);
  el("start").click();
  await flush();
  assert.match(url, /camera.html#/);
  for (const listener of listeners)
    listener(
      { type: "camera-ready", token: url.split("#")[1] },
      { url },
      () => {},
    );
  await flush();
  assert.match(el("status").textContent, /Camera ready/);
  assert.equal(w.document.querySelector("video").srcObject, stream);
  el("reading").click();
  el("hands").click();
  await flush();
  assert.equal(frame(100).point.x, 0.5);
  face[468].x = face[473].x = 0.502;
  const gaze = frame(150);
  assert.ok(gaze.point.x < 0.5, "visible hand must not override iris movement");
  face[1].y = 0.52;
  const nod = frame(200);
  assert.ok(nod.point.y > 0.5 && nod.motion.delta > 0);
  hand[4].x = 0.5;
  frame(250);
  hand[4].y = hand[12].y = 0.4;
  face[468].x = face[473].x = 0.498;
  const scroll = frame(300);
  assert.equal(scroll.motion.source, "Finger");
  assert.ok(scroll.motion.delta < 0);
  assert.ok(scroll.point.x > nod.point.x);
  hand[4].x = 0.7;
  el("fingerPointer").click();
  assert.ok(frame(350).point.x > 0.6);
  el("fingerPointer").click();
  assert.ok(frame(400).point.x < 0.6);
  el("stop").click();
  assert.ok(track.stopped);
  denied = true;
  el("start").click();
  await flush();
  assert.match(el("status").textContent, /NotAllowedError/);
  assert.equal(el("start").disabled, false);
  assert.equal(el("setup").hidden, false);
});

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
    tabs: {
      onActivated: event,
      onUpdated: event,
      query: async () => [],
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
  w.requestAnimationFrame = () => {};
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
              'export const FilesetResolver={forVisionTasks:async()=>({})},FaceLandmarker={createFromOptions:async()=>({})},HandLandmarker={createFromOptions:()=>{throw Error("unexpected hand model")}};',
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
  el("stop").click();
  assert.ok(track.stopped);
  denied = true;
  el("start").click();
  await flush();
  assert.match(el("status").textContent, /NotAllowedError/);
  assert.equal(el("start").disabled, false);
  assert.equal(el("setup").hidden, false);
});

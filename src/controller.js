import { timed, releaseStream, cameraFailure } from "./camera.js";
import { followTabs } from "./tabs.js";
import {
  FaceLandmarker,
  HandLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";
import {
  parseCommand,
  BlinkDetector,
  PinchDetector,
  faceSignal,
  ScrollPinch,
  scrollMotion,
  smoothPointer,
  neutralPose,
  pointer,
} from "./core.js";
const $ = (id) => document.getElementById(id),
  video = document.querySelector("video");
let tabId,
  stream,
  face,
  hand,
  active = false,
  running = false,
  starting = false,
  center,
  signal,
  position = { x: 0.5, y: 0.5 },
  recognition,
  voiceOn = false,
  lastFrame = 0,
  lastVideo = -1,
  calibrationTimer;
const blink = new BlinkDetector(),
  pinch = new PinchDetector();
const status = (text) => {
  $("status").textContent = text;
};
let practiceId;
let enabled = true,
  generation = 0;
async function send(message) {
  if (tabId == null) return { ok: false };
  const ticket = generation;
  const payload = { source: "sensaliq", ...message };
  try {
    const reply = practiceId
      ? await chrome.runtime.sendMessage({ ...payload, practiceId })
      : await chrome.tabs.sendMessage(tabId, payload);
    return ticket === generation ? reply : { ok: false };
  } catch {
    if (ticket === generation) {
      active = false;
      $("target").textContent =
        "Disconnected. Click the SensalIQ toolbar icon to reconnect.";
    }
    return { ok: false };
  }
}
let pending = null;
function interpret(text) {
  const cmd = parseCommand(text);
  if (!pending || ["stop", "pause", "resume"].includes(cmd?.type)) return cmd;
  const { id, until } = pending;
  pending = null;
  if (/^cancel$/i.test(text.trim()) || Date.now() > until)
    return { type: "cancel" };
  return { type: "type", id, value: text.trim() };
}
const scrollPinch = new ScrollPinch();
function readingMode(on) {
  $("reading").checked = on;
  blink.reset();
  pinch.reset();
  scrollPinch.reset();
  if (on) $("eyes").checked = true;
  status(
    on ? "Scroll mode · nod slightly, then return to center." : "Pointer mode",
  );
}
$("reading").onchange = () => readingMode($("reading").checked);
$("eyes").onchange = () => {
  if (!$("eyes").checked) readingMode(false);
};
async function setActive(value) {
  pending = null;
  enabled = value;
  scrollPinch.reset();
  active = value && tabId != null;
  blink.reset();
  pinch.reset();
  await send({ type: "state", active });
  $("pause").textContent = enabled ? "Pause" : "Resume";
}
async function command(cmd) {
  if (!cmd) {
    status("Command not recognized. Try “focus on 1 and enter Apple”.");
    return;
  }
  if (cmd.type === "stop") {
    stop();
    return;
  }
  if (cmd.type === "pause" || cmd.type === "resume") {
    await setActive(cmd.type === "resume");
    return;
  }
  if (!active) {
    status("Control is paused. Resume to use commands.");
    return;
  }
  if (cmd.type === "mode") return readingMode(cmd.on);
  if (cmd.type === "cancel") {
    status("Dictation cancelled.");
    return;
  }
  const result = await send({ type: "action", command: cmd });
  if (cmd.type === "dictate" && result?.ok)
    pending = { id: cmd.id, until: Date.now() + 15000 };
  if (result?.message) status(result.message);
}
$("pause").onclick = () => setActive(!enabled);
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === "emergency-pause" && sender.tab?.id === tabId) {
    setActive(false);
    status("Paused with Escape.");
  }
});
$("command-form").onsubmit = (e) => {
  e.preventDefault();
  command(interpret($("command").value));
};
for (const id of ["head", "steady", "eye", "speed"]) {
  const slider = $(id);
  const key = "sensaliq." + id;
  let saved = null;
  try {
    saved = window.localStorage?.getItem(key);
  } catch {
    /* Storage may be disabled. */
  }
  if (saved !== null) slider.value = saved;
  const render = () =>
    ($(id + "Value").textContent =
      slider.value +
      (id === "steady" ? " ms" : id === "speed" ? " px/s" : "×"));
  slider.oninput = () => {
    render();
    try {
      window.localStorage?.setItem(key, slider.value);
    } catch {
      /* Keep the session value. */
    }
  };
  render();
}
let samples = null;
$("calibrate").onclick = () => {
  status("Look at the center of your target page. Centering in 3 seconds…");
  clearTimeout(calibrationTimer);
  samples = [];
  calibrationTimer = setTimeout(() => {
    const recent = samples;
    samples = null;
    if (signal && recent.length) {
      center = neutralPose(recent);
      position = { x: 0.5, y: 0.5 };
      status(
        "Centered. Move your head gently; use your eyes for small adjustments.",
      );
    } else status("No face visible. Try again with your face in frame.");
  }, 3000);
};
let session = 0,
  setupToken,
  files,
  loadingHand = false;
function stop() {
  scrollPinch.reset();
  $("reading").checked = false;
  session++;
  starting = false;
  setupToken = null;
  $("setup").hidden = false;
  pending = null;
  blink.reset();
  pinch.reset();
  running = false;
  enabled = false;
  $("pause").textContent = "Resume";
  active = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  clearTimeout(calibrationTimer);
  samples = null;
  voiceOn = false;
  recognition?.stop();
  $("voice").textContent = "Enable";
  $("heard").textContent = "Voice is off";
  send({ type: "state", active: false });
  $("start").disabled = false;
  $("stop").disabled = true;
  $("calibrate").disabled = true;
  $("tracking").textContent = "Camera off";
  document.querySelector(".camera-placeholder").hidden = false;
  status("Stopped. Camera and voice are off.");
}
$("stop").onclick = stop;
async function setup() {
  setupToken = crypto.randomUUID();
  await chrome.tabs.create({
    url: chrome.runtime.getURL("camera.html#" + setupToken),
  });
  status("Choose Request camera access in the setup tab, then allow video.");
}
$("setup").onclick = setup;
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    message.type !== "camera-ready" ||
    !setupToken ||
    message.token !== setupToken ||
    sender.url?.split("#")[0] !== chrome.runtime.getURL("camera.html")
  )
    return;
  setupToken = null;
  reply({ ok: true });
  startCamera(true);
});
async function loadHand() {
  if (hand || !files || loadingHand || !$("hands").checked) return;
  loadingHand = true;
  try {
    hand = await timed(
      HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: chrome.runtime.getURL("models/hand_landmarker.task"),
        },
        runningMode: "VIDEO",
        numHands: 1,
      }),
      20000,
      (model) => model.close(),
    );
  } catch (e) {
    $("hands").checked = false;
    status("Hand tracking unavailable · " + e.message);
  } finally {
    loadingHand = false;
  }
}
$("fingerPointer").onchange = () => {
  if ($("fingerPointer").checked) {
    $("hands").checked = true;
    if (running) loadHand();
  }
};
$("hands").onchange = () => {
  if (!$("hands").checked) $("fingerPointer").checked = false;
  if (running) loadHand();
};
$("start").onclick = () => startCamera(false);
async function startCamera(afterSetup) {
  if (starting || running) return;
  const ticket = ++session;
  setupToken = null;
  starting = true;
  $("start").disabled = true;
  $("stop").disabled = false;
  $("setup").hidden = true;
  let stage = "Camera access";
  status("Checking camera permission…");
  try {
    if (!afterSetup) {
      const permission = await navigator.permissions
        ?.query({ name: "camera" })
        .catch(() => null);
      if (ticket !== session) return;
      if (permission && permission.state !== "granted") {
        await setup();
        return;
      }
    }
    status("Opening camera…");
    const acquired = await timed(
      navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      }),
      10000,
      releaseStream,
    );
    if (ticket !== session) {
      releaseStream(acquired);
      return;
    }
    stream = acquired;
    stream.getVideoTracks()[0].onended = () => {
      if (ticket === session) {
        stop();
        status("Camera disconnected. Reconnect it and press Start camera.");
      }
    };
    stage = "Video playback";
    status("Starting preview…");
    video.srcObject = stream;
    await timed(video.play(), 8000);
    if (ticket !== session) return;
    document.querySelector(".camera-placeholder").hidden = true;
    $("tracking").textContent = "Camera on · loading tracking";
    stage = "Vision runtime";
    status("Loading local vision runtime…");
    files ??= await timed(
      FilesetResolver.forVisionTasks(chrome.runtime.getURL("wasm")),
      10000,
    );
    if (ticket !== session) return;
    stage = "Face tracking";
    status("Loading local face model…");
    if (!face) {
      const model = await timed(
        FaceLandmarker.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: chrome.runtime.getURL(
              "models/face_landmarker.task",
            ),
          },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
        }),
        25000,
        (m) => m.close(),
      );
      if (ticket !== session) {
        model.close();
        return;
      }
      face = model;
    }
    center = null;
    signal = null;
    lastVideo = -1;
    lastFrame = 0;
    position = { x: 0.5, y: 0.5 };
    running = true;
    $("pause").disabled = false;
    $("calibrate").disabled = false;
    setActive(true);
    status("Camera ready. Center the pointer before browsing.");
    scheduleFrame();
    loadHand();
  } catch (e) {
    if (ticket !== session) return;
    stop();
    status(cameraFailure(stage, e));
  } finally {
    if (ticket === session) {
      starting = false;
      $("start").disabled = running;
      $("setup").hidden = running;
    }
  }
}
function scheduleFrame() {
  const ticket = session;
  const run = (now, metadata) => {
    if (session === ticket)
      frame(now, metadata?.mediaTime ?? video.currentTime);
  };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(run);
  else requestAnimationFrame(run);
}
function frame(now, mediaTime) {
  if (!running) return;
  if (mediaTime !== lastVideo) {
    const elapsed = lastFrame ? now - lastFrame : 33;
    lastFrame = now;
    lastVideo = mediaTime;
    try {
      const result = face.detectForVideo(video, now),
        p = result.faceLandmarks[0];
      const previous = position;
      const speed = Number($("speed").value);
      const reading = $("reading").checked;
      let motion = null,
        fingerScroll = false;
      let visible = false,
        handPoint = false,
        gesture = null;
      const scores = result.faceBlendshapes[0]?.categories || [];
      const closed = ["eyeBlinkLeft", "eyeBlinkRight"].every(
        (name) =>
          (scores.find((s) => s.categoryName === name)?.score || 0) > 0.6,
      );
      if (p) {
        signal = faceSignal(p);
        if (!closed) {
          center ??= { ...signal };
          if (samples) {
            samples.push(signal);
            if (samples.length > 10) samples.shift();
          }
        }
        if (center && $("eyes").checked) {
          const target = pointer(
            signal,
            center,
            Number($("head").value),
            Number($("eye").value),
          );
          if (!closed && blink.closedAt === null)
            position = smoothPointer(
              position,
              target,
              elapsed,
              Number($("steady").value),
            );
          visible = true;
        }
      } else {
        signal = null;
        blink.reset();
      }
      const h =
        hand && $("hands").checked
          ? hand.detectForVideo(video, now).landmarks[0]
          : null;
      handPoint = Boolean(
        h && ($("fingerPointer").checked || !$("eyes").checked),
      );
      if (handPoint) visible = true;
      if (h && visible && active) {
        motion = scrollPinch.update(h, elapsed, speed);
        fingerScroll = Boolean(motion);
        if (fingerScroll) pinch.reset();
        else gesture = pinch.update(h, now);
      } else {
        pinch.reset();
        scrollPinch.reset();
      }
      const clicking = gesture || pinch.since !== null;
      if (clicking || (handPoint && fingerScroll)) position = previous;
      else if (handPoint) {
        const tip = h[8];
        const x = Math.max(0, Math.min(1, (0.9 - tip.x) / 0.8));
        const y = Math.max(0, Math.min(1, (tip.y - 0.1) / 0.8));
        position = {
          x: previous.x + (x - previous.x) * 0.48,
          y: previous.y + (y - previous.y) * 0.48,
        };
      }
      // Scrolling supplies velocity independently of the head/eye coordinates.
      if (reading && !handPoint && visible && !fingerScroll) {
        motion =
          clicking || closed || blink.closedAt !== null || samples
            ? { axis: "y", delta: 0 }
            : scrollMotion(
                center.hx - signal.hx,
                signal.hy - center.hy,
                0.008,
                0.025,
                elapsed,
                speed,
              );
      }
      if (active) {
        send({
          motion: motion
            ? { ...motion, source: fingerScroll ? "Finger" : "Head" }
            : null,
          type: "pointer",
          point: position,
          visible,
          scroll:
            !motion &&
            $("edges").checked &&
            !clicking &&
            (handPoint
              ? pinch.since === null
              : !closed && blink.closedAt === null),
        });
        if (gesture) command({ type: "click" });
        if (
          p &&
          $("blink").checked &&
          visible &&
          !handPoint &&
          !fingerScroll &&
          !clicking
        ) {
          if (blink.update(closed, now, 600)) {
            if (reading) readingMode(false);
            else command({ type: "click" });
          }
        } else blink.reset();
      } else {
        blink.reset();
        pinch.reset();
      }
      const steering = handPoint ? "Finger pointer" : "Head + eyes";
      const scrolling = fingerScroll
        ? " · finger scroll"
        : motion?.delta
          ? " · head scroll"
          : "";
      $("tracking").textContent = visible
        ? steering + scrolling
        : "Pointer hidden";
    } catch (e) {
      stop();
      status(`Tracking stopped: ${e.message}`);
      return;
    }
  }
  scheduleFrame();
}
$("voice").onclick = () => {
  if (voiceOn) {
    pending = null;
    voiceOn = false;
    recognition?.stop();
    $("voice").textContent = "Enable";
    $("heard").textContent = "Voice is off";
    return;
  }
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    status("Speech recognition is unavailable. Use Chrome or type a command.");
    return;
  }
  recognition = new Speech();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.onresult = (e) => {
    if (!voiceOn || e.target !== recognition) return;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) {
        const text = e.results[i][0].transcript;
        $("heard").textContent = `Heard: ${text}`;
        command(interpret(text));
      }
    }
  };
  recognition.onerror = (e) => {
    voiceOn = false;
    $("voice").textContent = "Enable";
    $("heard").textContent = `Voice error: ${e.error}. Enable to retry.`;
  };
  recognition.onend = () => {
    voiceOn = false;
    $("voice").textContent = "Enable";
  };
  try {
    recognition.start();
    voiceOn = true;
    $("voice").textContent = "Disable";
    $("heard").textContent = "Listening…";
    $("pause").disabled = false;
    $("stop").disabled = false;
    setActive(true);
  } catch (e) {
    status(e.message);
  }
};
setInterval(() => {
  if (active && !running) send({ type: "heartbeat" });
}, 1000);
function disconnect() {
  if (tabId != null) send({ type: "state", active: false });
  scrollPinch.reset();
  generation++;
  tabId = undefined;
  practiceId = null;
  active = false;
  pending = null;
  blink.reset();
  pinch.reset();
  $("target").textContent = "Connecting to the active tab…";
}
async function init() {
  const { id: windowId } = await chrome.windows.getCurrent();
  const origins = {
    origins: chrome.runtime.getManifest().optional_host_permissions,
  };
  const refresh = followTabs(
    chrome,
    windowId,
    disconnect,
    (id, token, url) => {
      tabId = id;
      practiceId = token;
      $("target").textContent = token
        ? "Practice page"
        : "Connected · " + (url ? new URL(url).hostname : "current tab");
      setActive(enabled);
    },
    () => {
      $("target").textContent =
        "Click the SensalIQ toolbar icon on this site to allow access. Chrome internal pages are unavailable.";
    },
  );
  $("follow").onchange = async () => {
    try {
      if ($("follow").checked) await chrome.permissions.request(origins);
      else await chrome.permissions.remove(origins);
    } finally {
      $("follow").checked = await chrome.permissions.contains(origins);
      refresh();
    }
  };
  $("follow").checked = await chrome.permissions.contains(origins);
  refresh();
  $("demo").onclick = () =>
    chrome.tabs.create({
      windowId,
      url: chrome.runtime.getURL("practice.html#" + crypto.randomUUID()),
    });
}
window.addEventListener("pagehide", () => {
  session++;
  setupToken = null;
  stream?.getTracks().forEach((t) => t.stop());
  recognition?.stop();
  send({ type: "state", active: false });
});

$("pause").disabled = false;
init();

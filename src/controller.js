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
  pointer,
} from "./core.js";
const $ = (id) => document.getElementById(id),
  video = document.querySelector("video");
let tabId = Number(new URLSearchParams(location.search).get("tab")),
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
async function send(message) {
  if (practiceId) {
    try {
      return await chrome.runtime.sendMessage({
        source: "sensaliq",
        practiceId,
        ...message,
      });
    } catch {
      active = false;
      status("Practice page closed. Reopen the extension on a tab.");
      return { ok: false };
    }
  }
  try {
    return await chrome.tabs.sendMessage(tabId, {
      source: "sensaliq",
      ...message,
    });
  } catch {
    active = false;
    $("pause").textContent = "Resume";
    status(
      "Page disconnected. Reopen SensalIQ from the extension icon after navigation.",
    );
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
async function setActive(value) {
  pending = null;
  active = value;
  blink.reset();
  pinch.reset();
  await send({ type: "state", active });
  $("pause").textContent = active ? "Pause" : "Resume";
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
  if (cmd.type === "cancel") {
    status("Dictation cancelled.");
    return;
  }
  const result = await send({ type: "action", command: cmd });
  if (cmd.type === "dictate" && result?.ok)
    pending = { id: cmd.id, until: Date.now() + 15000 };
  if (result?.message) status(result.message);
}
$("pause").onclick = () => setActive(!active);
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "emergency-pause") {
    setActive(false);
    status("Paused with Escape.");
  }
});
$("command-form").onsubmit = (e) => {
  e.preventDefault();
  command(interpret($("command").value));
};
$("calibrate").onclick = () => {
  status("Look at the center of your target page. Centering in 3 seconds…");
  clearTimeout(calibrationTimer);
  calibrationTimer = setTimeout(() => {
    if (signal) {
      center = { ...signal };
      position = { x: 0.5, y: 0.5 };
      status(
        "Centered. Move your head gently; use your eyes for small adjustments.",
      );
    } else status("No face visible. Try again with your face in frame.");
  }, 3000);
};
function stop() {
  pending = null;
  blink.reset();
  pinch.reset();
  running = false;
  active = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  clearTimeout(calibrationTimer);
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
$("start").onclick = async () => {
  if (starting || running) return;
  starting = true;
  $("start").disabled = true;
  status("Loading local vision models and requesting camera access…");
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, frameRate: { ideal: 30, max: 30 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    const files = await FilesetResolver.forVisionTasks(
      chrome.runtime.getURL("wasm"),
    );
    face ??= await FaceLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: chrome.runtime.getURL("models/face_landmarker.task"),
      },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
    hand ??= await HandLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: chrome.runtime.getURL("models/hand_landmarker.task"),
      },
      runningMode: "VIDEO",
      numHands: 1,
    });
    center = null;
    signal = null;
    running = true;
    document.querySelector(".camera-placeholder").hidden = true;
    $("pause").disabled = false;
    $("stop").disabled = false;
    $("calibrate").disabled = false;
    await setActive(true);
    status(
      "Camera ready. Center the pointer before browsing. Blink and hand clicks are opt-in.",
    );
    requestAnimationFrame(frame);
  } catch (e) {
    stop();
    status(
      `Could not start: ${e.message}. Check camera permissions and model files.`,
    );
  } finally {
    starting = false;
  }
};
function frame(now) {
  if (!running) return;
  if (now - lastFrame > 65 && video.currentTime !== lastVideo) {
    lastFrame = now;
    lastVideo = video.currentTime;
    try {
      const result = face.detectForVideo(video, now),
        p = result.faceLandmarks[0];
      const previous = position;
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
        center ??= { ...signal };
        if ($("eyes").checked) {
          const target = pointer(
            signal,
            center,
            Number($("head").value),
            Number($("eye").value),
          );
          if (!closed && blink.closedAt === null)
            position = {
              x: position.x + (target.x - position.x) * 0.28,
              y: position.y + (target.y - position.y) * 0.28,
            };
          visible = true;
        }
      } else {
        signal = null;
        blink.reset();
      }
      if ($("hands").checked) {
        const h = hand.detectForVideo(video, now).landmarks[0];
        if (h) {
          visible = true;
          handPoint = true;
          const tip = h[8],
            target = {
              x: Math.max(0, Math.min(1, (0.9 - tip.x) / 0.8)),
              y: Math.max(0, Math.min(1, (tip.y - 0.1) / 0.8)),
            };
          gesture = pinch.update(h, now);
          position =
            gesture || pinch.since !== null
              ? previous
              : {
                  x: previous.x + (target.x - previous.x) * 0.48,
                  y: previous.y + (target.y - previous.y) * 0.48,
                };
        } else pinch.reset();
      } else pinch.reset();
      if (active) {
        send({
          type: "pointer",
          point: position,
          visible,
          scroll:
            $("edges").checked &&
            !gesture &&
            (handPoint
              ? pinch.since === null
              : !closed && blink.closedAt === null),
        });
        if (gesture) command({ type: "click" });
        if (p && $("blink").checked && visible && !handPoint) {
          if (blink.update(closed, now, 600)) command({ type: "click" });
        } else blink.reset();
      } else {
        blink.reset();
        pinch.reset();
      }
      $("tracking").textContent = handPoint
        ? "Finger tracking"
        : p
          ? "Face tracking · local processing"
          : "Face lost · pointer hidden";
    } catch (e) {
      stop();
      status(`Tracking stopped: ${e.message}`);
      return;
    }
  }
  requestAnimationFrame(frame);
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
chrome.runtime.onMessage.addListener((msg) => {
  if (
    msg.type === "practice-ready" &&
    practiceId &&
    practiceId === msg.practiceId
  ) {
    setActive(true);
    status("Practice page ready. Try a command.");
  }
});
$("demo").onclick = async () => {
  await setActive(false);
  practiceId = crypto.randomUUID();
  await chrome.windows.create({
    url: chrome.runtime.getURL("practice.html#" + practiceId),
    type: "normal",
  });
};
window.addEventListener("pagehide", () => {
  stream?.getTracks().forEach((t) => t.stop());
  recognition?.stop();
  send({ type: "state", active: false });
});

$("pause").disabled = false;
setActive(true);

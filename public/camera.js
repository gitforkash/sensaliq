const button = document.getElementById("grant"),
  result = document.getElementById("result");
button.onclick = async () => {
  button.disabled = true;
  result.textContent = "Waiting for Chrome’s camera prompt…";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
    stream.getTracks().forEach((track) => track.stop());
    result.textContent =
      "Camera available. Return to the side panel and press Start camera if needed.";
    const reply = await chrome.runtime
      .sendMessage({ type: "camera-ready", token: location.hash.slice(1) })
      .catch(() => null);
    if (reply?.ok) window.close();
  } catch (e) {
    result.textContent =
      e.name +
      " — " +
      e.message +
      " Check Chrome’s camera permission for SensalIQ and macOS System Settings → Privacy & Security → Camera → Google Chrome. Close other camera apps and retry.";
    button.disabled = false;
  }
};

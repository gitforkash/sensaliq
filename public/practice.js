document.getElementById("save").onclick = () => {
  document.getElementById("result").textContent =
    `Saved: ${document.getElementById("fruit").value || "No fruit yet"} · ${document.getElementById("state").value}`;
};
chrome.runtime
  .sendMessage({ type: "practice-ready", practiceId: location.hash.slice(1) })
  .catch(() => {});

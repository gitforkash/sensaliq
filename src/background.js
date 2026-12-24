chrome.action.onClicked.addListener(({ windowId }) => {
  // Opening must happen directly in the toolbar click's user gesture.
  chrome.sidePanel
    .open({ windowId })
    .then(() => {
      chrome.runtime.sendMessage({ type: "attach", windowId }).catch(() => {});
    })
    .catch((error) => console.error("Could not open SensalIQ", error));
});

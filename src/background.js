chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id || !/^https?:/.test(tab.url || "")) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"],
    });
    const url = chrome.runtime.getURL(`controller.html?tab=${tab.id}`);
    const existing = await chrome.tabs.query({
      url: chrome.runtime.getURL("controller.html") + "*",
    });
    if (existing.length) {
      await chrome.tabs.update(existing[0].id, { url, active: true });
      await chrome.windows.update(existing[0].windowId, { focused: true });
    } else
      await chrome.windows.create({
        url,
        type: "popup",
        width: 460,
        height: 850,
      });
  } catch (e) {
    console.warn("SensalIQ cannot access this page", e);
  }
});

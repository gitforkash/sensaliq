export function followTabs(api, windowId, disconnect, connect, unavailable) {
  let revision = 0;
  async function refresh() {
    const ticket = ++revision;
    disconnect();
    try {
      const [tab] = await api.tabs.query({ windowId, active: true });
      if (ticket !== revision || !tab) return;
      const practice = api.runtime.getURL("practice.html#");
      const token = tab.url?.startsWith(practice)
        ? tab.url.slice(practice.length)
        : null;
      if (!token)
        await api.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });
      if (ticket === revision) connect(tab.id, token, tab.url);
    } catch {
      if (ticket === revision) unavailable();
    }
  }
  api.tabs.onActivated.addListener((info) => {
    if (info.windowId === windowId) refresh();
  });
  api.tabs.onUpdated.addListener((id, change, tab) => {
    if (!tab.active || tab.windowId !== windowId) return;
    if (change.status === "loading") {
      revision++;
      disconnect();
    }
    if (change.status === "complete") refresh();
  });
  api.runtime.onMessage.addListener((msg) => {
    if (msg.type === "attach" && msg.windowId === windowId) refresh();
  });
  return refresh;
}

import test from "node:test";
import assert from "node:assert/strict";
import { followTabs } from "../src/tabs.js";
test("only the latest permitted tab in this window receives control", async () => {
  const events = {},
    connected = [];
  let tab = { id: 1, windowId: 8, active: true },
    release,
    blocked = 0,
    clears = 0;
  const event = (name) => ({ addListener: (fn) => (events[name] = fn) });
  const api = {
    tabs: {
      query: async () => [tab],
      onActivated: event("activate"),
      onUpdated: event("update"),
    },
    runtime: {
      getURL: (path) => "chrome-extension://test/" + path,
      onMessage: event("message"),
    },
    scripting: {
      executeScript: async ({ target }) => {
        if (target.tabId === 1)
          await new Promise((resolve) => (release = resolve));
        if (target.tabId === 3) throw Error("permission denied");
      },
    },
  };
  const refresh = followTabs(
    api,
    8,
    () => clears++,
    (id) => connected.push(id),
    () => blocked++,
  );
  const first = refresh();
  await Promise.resolve();
  tab = { ...tab, id: 2, url: "https://www.cnn.com/" };
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  events.activate(tab);
  await flush();
  release();
  await first;
  assert.deepEqual(connected, [2]);
  events.activate({ windowId: 99 });
  assert.equal(clears, 2);
  events.update(2, { status: "loading" }, tab);
  assert.equal(clears, 3);
  events.update(2, { status: "complete" }, tab);
  await flush();
  assert.deepEqual(connected, [2, 2]);
  tab = { ...tab, id: 3 };
  await refresh();
  assert.equal(blocked, 1);
  assert.deepEqual(connected, [2, 2]);
  tab = { ...tab, id: 4 };
  events.message({ type: "attach", windowId: 8 });
  await flush();
  assert.equal(connected.at(-1), 4);
});

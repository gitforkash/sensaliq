(() => {
  if (window.__sensaliq) return;
  window.__sensaliq = true;
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>:host{all:initial}.dot{position:fixed;width:16px;height:16px;border-radius:50%;background:#ff3c4d;border:3px solid white;box-shadow:0 0 0 7px #ff3c4d33,0 3px 14px #0005;transform:translate(-50%,-50%);display:none}.badge{position:fixed;background:#172332aa;color:white;border:1px solid #ffffff99;border-radius:5px;padding:2px 5px;font:bold 11px system-ui;box-shadow:0 2px 6px #0006}.status{position:fixed;bottom:18px;left:18px;border-radius:20px;background:#172332;color:white;padding:9px 14px;font:12px system-ui;box-shadow:0 3px 12px #0003;display:none}</style><div class="labels"></div><div class="dot"></div><div class="status"></div>`;
  document.documentElement.append(host);
  const dot = shadow.querySelector(".dot"),
    labels = shadow.querySelector(".labels"),
    status = shadow.querySelector(".status");
  let active = false,
    show = true,
    point = { x: 0.5, y: 0.5 },
    lastSeen = 0,
    nextId = 1;
  const ids = new WeakMap(),
    targets = new Map();
  const selector =
    'input:not([type="hidden"]),textarea,select,button,a[href],[role="button"],[role="combobox"],[contenteditable="true"],[tabindex]';
  function refresh() {
    targets.clear();
    if (!active) {
      labels.replaceChildren();
      return;
    }
    if (!host.isConnected) document.documentElement.append(host);
    const batch = document.createDocumentFragment();
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      if (
        el.disabled ||
        el.closest("[inert]") ||
        r.width < 2 ||
        r.height < 2 ||
        r.bottom < 0 ||
        r.top > innerHeight ||
        r.right < 0 ||
        r.left > innerWidth ||
        getComputedStyle(el).visibility === "hidden"
      )
        continue;
      if (!ids.has(el)) ids.set(el, nextId++);
      const id = ids.get(el);
      targets.set(id, el);
      if (!show) continue;
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = id;
      badge.style.left = `${Math.max(0, Math.min(innerWidth - 28, r.left))}px`;
      badge.style.top = `${Math.max(0, r.top - 10)}px`;
      batch.append(badge);
    }
    labels.replaceChildren(batch);
  }
  const menu = document.createElement("div");
  menu.style.cssText =
    "position:fixed;pointer-events:auto;overflow:auto;max-height:45vh;background:white;padding:5px;border-radius:10px;box-shadow:0 5px 24px #0005";
  menu.hidden = true;
  shadow.append(menu);
  function choose(select, option) {
    select.selectedIndex = option.index;
    for (const name of ["input", "change"])
      select.dispatchEvent(new Event(name, { bubbles: true }));
    menu.hidden = true;
  }
  function openOptions(select) {
    menu.replaceChildren();
    for (const option of select.options) {
      if (option.hidden) continue;
      const button = document.createElement("button");
      button.textContent = option.text;
      button.disabled =
        option.matches(":disabled") || !!option.closest("optgroup[disabled]");
      button.style.cssText =
        "display:block;width:100%;padding:10px;font:16px system-ui;text-align:left;border:0;background:" +
        (option.selected ? "#cdf5e7" : "white");
      button.onclick = () => choose(select, option);
      menu.append(button);
    }
    const rect = select.getBoundingClientRect();
    menu.hidden = false;
    menu.style.left =
      Math.max(0, Math.min(rect.left, innerWidth - menu.offsetWidth)) + "px";
    menu.style.top =
      Math.max(0, Math.min(rect.bottom, innerHeight - menu.offsetHeight)) +
      "px";
  }
  function hit() {
    const x = Math.min(innerWidth - 1, point.x * innerWidth),
      y = Math.min(innerHeight - 1, point.y * innerHeight);
    const el = document.elementFromPoint(x, y);
    return el === host ? shadow.elementFromPoint(x, y) : el;
  }
  function click(el) {
    if (!el || el.matches(":disabled,[aria-disabled=true]"))
      throw Error("No clickable target here");
    menu.hidden = true;
    el.focus({ preventScroll: true });
    if (el instanceof HTMLSelectElement && !el.multiple) openOptions(el);
    else el.click();
  }
  function container(el, axis) {
    for (
      let n = el;
      n && n !== document.body && n !== document.documentElement;
      n = n.parentElement
    ) {
      const style = getComputedStyle(n);
      if (
        axis === "x"
          ? n.scrollWidth > n.clientWidth && /auto|scroll/.test(style.overflowX)
          : n.scrollHeight > n.clientHeight &&
            /auto|scroll/.test(style.overflowY)
      )
        return n;
    }
    return window;
  }
  function scroll(target, axis, delta, behavior = "instant") {
    target.scrollBy({ [axis === "x" ? "left" : "top"]: delta, behavior });
  }
  let locked = null;
  let dwell = null;
  function resetScroll() {
    if (locked) status.textContent = "SensalIQ · Esc to pause";
    locked = null;
    dwell = null;
    dot.style.outline = "";
  }
  function steer(enabled) {
    const now = performance.now(),
      x = point.x * innerWidth,
      y = point.y * innerHeight;
    if (!enabled) {
      resetScroll();
      return;
    }
    const el = hit();
    const candidates = [];
    for (const axis of ["x", "y"]) {
      const target = container(el, axis);
      const rect =
        target === window
          ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
          : target.getBoundingClientRect();
      const low = axis === "x" ? x - rect.left : y - rect.top,
        high = axis === "x" ? rect.right - x : rect.bottom - y;
      const edge = Math.min(low, high);
      const cross = axis === "x" ? rect.bottom - y : rect.right - x;
      if (edge < Math.min(32, (low + high) * 0.06))
        candidates.push({ target, axis, dir: low < high ? -1 : 1, edge });
      else if (cross >= 0 && cross <= 16)
        candidates.push({ target, axis, dir: 0, edge: 40 });
    }
    const next = candidates.sort((a, b) => a.edge - b.edge)[0];
    if (!next) {
      resetScroll();
      return;
    }
    const pos = next.axis === "x" ? x : y;
    if (
      !dwell ||
      now - dwell.last > 300 ||
      ["axis", "target", "dir"].some((k) => dwell[k] !== next[k])
    ) {
      dwell = {
        ...next,
        start: now,
        last: now,
        pos,
        anchor: next.axis === "x" ? y : x,
      };
      dot.style.outline = "3px solid #ffb449";
      return;
    }
    const dt = Math.min(100, now - dwell.last);
    dwell.last = now;
    if (now - dwell.start < 500) return;
    dot.style.outline = "4px solid #23d4ab";
    // A scrollbar shares its strip with the perpendicular viewport edge.
    const along = next.axis === "x" ? y : x;
    const atRail =
      next.dir === 1 &&
      (next.axis === "x" ? innerWidth - x : innerHeight - y) <= 16;
    if (atRail) {
      const motion = along - dwell.anchor;
      if (Math.abs(motion) > 14) dwell.drag = true;
      if (dwell.drag) {
        const axis = next.axis === "x" ? "y" : "x";
        scroll(
          container(el, axis),
          axis,
          Math.max(-1, Math.min(1, motion / 90)) * dt,
        );
        return;
      }
    }
    const delta = pos - dwell.pos;
    if (next.dir || Math.abs(delta) > 12)
      scroll(
        next.target,
        next.axis,
        next.dir
          ? next.dir * dt * 0.55
          : Math.max(-1, Math.min(1, delta / 90)) * dt,
      );
  }
  function action(cmd) {
    if (cmd.type === "numbers") {
      show = cmd.show;
      refresh();
      return "Numbers " + (show ? "shown" : "hidden");
    }
    if (cmd.type === "scroll") {
      const axis = cmd.axis || "y";
      scroll(
        container(hit(), axis),
        axis,
        cmd.direction * (axis === "x" ? innerWidth : innerHeight) * 0.65,
        "smooth",
      );
      return "Scrolled";
    }
    const el = cmd.id ? targets.get(cmd.id) : hit();
    if (!el || !el.isConnected)
      throw Error("Target not visible. Show numbers and try again.");
    if (cmd.type === "dictate") {
      if (
        (!el.matches(
          "textarea,input:not([type]),input:is([type=text],[type=search],[type=email],[type=url],[type=tel],[type=number])",
        ) &&
          !el.isContentEditable) ||
        el.readOnly
      )
        throw Error("Choose an editable text field");
      el.focus();
      return "Speak the text within 15 seconds or say cancel.";
    }
    if (cmd.type === "focus") {
      el.focus();
      return `Focused ${cmd.id}`;
    }
    if (cmd.type === "click") {
      click(el.closest('button,a,input,select,[role="button"]') || el);
      return "Clicked";
    }
    if (cmd.type === "type") {
      if (el.readOnly || el.disabled) throw Error("Field cannot be edited");
      el.focus();
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (
          el instanceof HTMLInputElement &&
          ![
            "text",
            "search",
            "email",
            "url",
            "tel",
            "password",
            "number",
          ].includes(el.type)
        )
          throw Error("This input does not accept text");
        const proto =
          el instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, cmd.value);
      } else if (el.isContentEditable) el.textContent = cmd.value;
      else throw Error("Target is not a text field");
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertText",
          data: cmd.value,
        }),
      );
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return "Text entered";
    }
    if (cmd.type === "select") {
      if (!(el instanceof HTMLSelectElement))
        throw Error("Voice selection currently supports native dropdowns");
      const option = [...el.options].find(
        (o) =>
          !o.disabled &&
          (o.text.trim().toLowerCase() === cmd.value.toLowerCase() ||
            o.value.toLowerCase() === cmd.value.toLowerCase()),
      );
      if (!option) throw Error("Option not found");
      choose(el, option);
      return `Selected ${option.text}`;
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.source !== "sensaliq") return;
    if (
      location.protocol === "chrome-extension:" &&
      msg.practiceId !== location.hash.slice(1)
    )
      return;
    try {
      if (msg.type === "heartbeat") {
        lastSeen = Date.now();
      }
      if (msg.type === "state") {
        active = msg.active;
        lastSeen = Date.now();
        status.style.display = active ? "block" : "none";
        status.textContent = "SensalIQ · Esc to pause";
        if (!active) {
          resetScroll();
          menu.hidden = true;
          dot.style.display = "none";
        }
        refresh();
      }
      if (msg.type === "pointer" && active) {
        lastSeen = Date.now();
        point = msg.point;
        const motion = msg.visible !== false && msg.motion;
        if (motion) {
          dwell = null;
          const { source, axis, delta } = motion;
          if (
            !locked ||
            locked.source !== source ||
            locked.axis !== axis ||
            locked.target.isConnected === false
          ) {
            locked = { source, axis, target: container(hit(), axis) };
          }
          const arrow = !delta
            ? "Paused"
            : axis === "x"
              ? delta > 0
                ? "→"
                : "←"
              : delta > 0
                ? "↓"
                : "↑";
          status.textContent =
            source + " scroll · " + arrow + " · Esc to pause";
          dot.style.outline = "4px solid #23d4ab";
          if (delta && document.visibilityState !== "hidden")
            scroll(locked.target, axis, delta);
        } else {
          if (locked) {
            resetScroll();
            status.textContent = "SensalIQ · Esc to pause";
          }
          steer(msg.visible !== false && msg.scroll);
        }
        dot.style.display = msg.visible === false ? "none" : "block";
        dot.style.left = point.x * innerWidth + "px";
        dot.style.top = point.y * innerHeight + "px";
      }
      if (msg.type === "action") {
        if (document.visibilityState === "hidden") throw Error("Tab is hidden");
        resetScroll();
        if (!active) throw Error("Control is paused");
        reply({ ok: true, message: action(msg.command) });
        return;
      }
      reply({ ok: true });
    } catch (e) {
      reply({ ok: false, message: e.message });
    }
  });
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        active = false;
        resetScroll();
        menu.hidden = true;
        dot.style.display = "none";
        refresh();
        status.style.display = "none";
        chrome.runtime.sendMessage({ type: "emergency-pause" }).catch(() => {});
      }
    },
    true,
  );
  let queued = false;
  function schedule() {
    if (active && !queued) {
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        refresh();
      });
    }
  }
  document.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", schedule);
  setInterval(() => {
    if (active && Date.now() - lastSeen > 3500) {
      active = false;
      resetScroll();
      menu.hidden = true;
      dot.style.display = "none";
      status.style.display = "none";
    }
    refresh();
  }, 700);
})();

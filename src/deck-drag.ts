interface DeckDrag {
  pointer: number;
  fighter: string;
  source: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  ghost?: HTMLElement;
  tray?: HTMLElement;
  target?: HTMLElement;
  /** Touch drags start only after a long press, so a quick swipe still scrolls the page. */
  touch?: boolean;
  pressTimer?: ReturnType<typeof setTimeout>;
}

/** Hold time before a finger picks a card up; shorter feels accidental, longer feels laggy. */
const LONG_PRESS_MS = 350;
/** A finger that moves this far before the long press is scrolling, not dragging. */
const TOUCH_SLOP = 8;

export function connectDeckDrag(
  workshop: HTMLElement, canDrop: (fighter: string, slot: number) => boolean,
  drop: (fighter: string, slot: number, fromTray: boolean) => void,
): void {
  let drag: DeckDrag | undefined;
  let frame = 0;
  let suppressClick = false;
  const slots = ".deck-slots [data-slot]";
  const targets = `${slots}, .deck-drop-tray [data-slot]`;

  function showTray(): HTMLElement {
    const tray = document.createElement("div");
    tray.className = "deck-drop-tray";
    tray.setAttribute("aria-hidden", "true");
    for (const [id, label] of [["opening-cards", "Slots 1–4"], ["queued-cards", "Slots 5–8"]]) {
      const group = document.createElement("div");
      const title = document.createElement("p");
      title.textContent = label;
      const row = document.createElement("div");
      row.className = "deck-drop-row";
      for (const slot of workshop.querySelectorAll<HTMLElement>(`#${id} [data-slot]`)) {
        const tile = document.createElement("div");
        tile.className = "deck-drop-slot";
        tile.dataset.slot = slot.dataset.slot;
        const number = document.createElement("span");
        number.className = "deck-drop-number";
        number.textContent = String(Number(slot.dataset.slot) + 1);
        const name = document.createElement("span");
        name.className = "deck-drop-name";
        name.textContent = slot.querySelector("strong")?.textContent ?? "Empty";
        const portrait = slot.querySelector(".card-art");
        if (portrait) tile.append(portrait.cloneNode(true));
        tile.append(number, name);
        row.append(tile);
      }
      group.append(title, row);
      tray.append(group);
    }
    workshop.append(tray);
    return tray;
  }

  function slotAtPointer(active: DeckDrag): HTMLElement | undefined {
    const tile = document.elementFromPoint(active.x, active.y)?.closest<HTMLElement>(targets);
    if (tile && workshop.contains(tile) && canDrop(active.fighter, Number(tile.dataset.slot))) return tile;
  }

  function highlight(active: DeckDrag): void {
    const next = slotAtPointer(active);
    if (active.target === next) return;
    active.target?.classList.remove("drop-target");
    next?.classList.add("drop-target");
    active.target = next;
  }

  function scrollDuringDrag(): void {
    if (!drag?.ghost) return;
    const margin = 66;
    const roomBelow = document.documentElement.clientHeight - drag.y;
    if (drag.y < margin) window.scrollBy(0, -Math.ceil((margin - drag.y) / 4));
    else if (roomBelow < margin) window.scrollBy(0, Math.ceil((margin - roomBelow) / 4));
    highlight(drag);
    frame = requestAnimationFrame(scrollDuringDrag);
  }

  function finish(): void {
    const active = drag;
    if (!active) return;
    drag = undefined;
    clearTimeout(active.pressTimer);
    if (!active.ghost) return;
    cancelAnimationFrame(frame);
    suppressClick = true;
    active.ghost.remove();
    active.tray?.remove();
    active.source.classList.remove("drag-origin");
    workshop.classList.remove("deck-dragging");
    workshop.querySelectorAll(".drop-available, .drop-target").forEach(tile => tile.classList.remove("drop-available", "drop-target"));
    if (workshop.hasPointerCapture(active.pointer)) workshop.releasePointerCapture(active.pointer);
  }

  /** Lift the card: show the ghost, mark valid slots and capture the pointer. */
  function pickUp(active: DeckDrag): void {
    const ghost = document.createElement("div");
    ghost.className = "deck-drag-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.append(active.source.querySelector(".card-art")!.cloneNode(true), active.source.querySelector("strong")!.cloneNode(true));
    document.body.append(ghost);
    active.ghost = ghost;
    active.source.classList.add("drag-origin");
    workshop.classList.add("deck-dragging");
    // The deck and the collection are stacked in one column, so a tray of slots follows the drag.
    active.tray = showTray();
    for (const tile of workshop.querySelectorAll<HTMLElement>(targets)) {
      tile.classList.toggle("drop-available", canDrop(active.fighter, Number(tile.dataset.slot)));
    }
    try { workshop.setPointerCapture(active.pointer); } catch { /* the pointer already ended */ }
    if (!active.tray) frame = requestAnimationFrame(scrollDuringDrag);
    moveGhost(active);
  }

  function moveGhost(active: DeckDrag): void {
    active.ghost!.style.transform = `translate(${active.x}px, ${active.y}px) translate(-50%, -50%) rotate(-5deg)`;
    highlight(active);
  }

  workshop.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    if (event.pointerType !== "mouse" && event.pointerType !== "touch" && event.pointerType !== "pen") return;
    suppressClick = false;
    const source = (event.target as Element).closest<HTMLElement>("[data-drag-fighter]");
    if (!source?.dataset.dragFighter) return;
    const next: DeckDrag = { pointer: event.pointerId, fighter: source.dataset.dragFighter, source,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, touch: event.pointerType !== "mouse" };
    drag = next;
    if (next.touch) {
      next.pressTimer = setTimeout(() => {
        if (drag !== next || next.ghost) return;
        navigator.vibrate?.(12);
        pickUp(next);
      }, LONG_PRESS_MS);
    }
  });

  document.addEventListener("pointermove", event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!workshop.contains(drag.source) || workshop.hidden || !(event.buttons & 1)) {
      finish();
      return;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.ghost) {
      const moved = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
      if (drag.touch) {
        // Moving before the long press means the finger is scrolling the page.
        if (moved > TOUCH_SLOP) finish();
        return;
      }
      if (moved < 6) return;
      pickUp(drag);
      return;
    }
    moveGhost(drag);
  });

  // Once a card is lifted by touch, stop the page from panning so the browser does not cancel the drag.
  workshop.addEventListener("touchmove", event => { if (drag?.ghost && drag.touch) event.preventDefault(); }, { passive: false });
  workshop.addEventListener("contextmenu", event => {
    if ((event.target as Element).closest("[data-drag-fighter]") && drag?.touch) event.preventDefault();
  });

  document.addEventListener("pointerup", event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    const target = drag.ghost && slotAtPointer(drag);
    const fighter = drag.fighter;
    const fromTray = !!target && drag.tray?.contains(target) === true;
    finish();
    if (target) drop(fighter, Number(target.dataset.slot), fromTray);
  });

  workshop.addEventListener("click", event => {
    if (suppressClick && event.detail > 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
    }
  }, true);
  workshop.addEventListener("lostpointercapture", event => { if (drag?.pointer === event.pointerId) finish(); });
  document.addEventListener("pointercancel", event => { if (drag?.pointer === event.pointerId) finish(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && drag) finish(); });
  window.addEventListener("blur", finish);
}

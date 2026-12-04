// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createMovementControls, DOUBLE_TAP_MS } from "../src/movementControls";

describe("movement controls", () => {
  it("shows four labeled arrow buttons", () => {
    createMovementControls();
    const labels = [...document.querySelectorAll(".movement-arrow")].map((arrow) => arrow.getAttribute("aria-label"));
    expect(labels).toEqual(["Walk forward", "Turn left", "Turn right", "Walk backward"]);
  });

  it("walks while an arrow key is held, and stops when it is let go", () => {
    const held = createMovementControls();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowUp" }));
    expect(held.forward).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "ArrowUp" }));
    expect(held.forward).toBe(false);
  });

  it("runs after a quick double tap of the up arrow while it's held, and walks again after letting go", () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const held = createMovementControls();
    const press = (code: string, type: "keydown" | "keyup") => document.dispatchEvent(new KeyboardEvent(type, { code }));
    press("ArrowUp", "keydown");
    expect(held.running).toBe(false);
    press("ArrowUp", "keyup");
    now += DOUBLE_TAP_MS - 100;
    press("ArrowUp", "keydown");
    expect(held.forward).toBe(true);
    expect(held.running).toBe(true);
    press("ArrowUp", "keyup");
    expect(held.running).toBe(false);
    // Two slow presses are just walking.
    now += DOUBLE_TAP_MS + 500;
    press("ArrowUp", "keydown");
    expect(held.running).toBe(false);
    press("ArrowUp", "keyup");
    vi.restoreAllMocks();
  });

  it("jumps with the Jump button and the space bar", () => {
    let jumps = 0;
    createMovementControls(() => {
      jumps += 1;
    });
    [...document.querySelectorAll<HTMLButtonElement>(".movement-jump")].at(-1)?.dispatchEvent(new MouseEvent("pointerdown"));
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    // Holding space down doesn't keep jumping.
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", repeat: true }));
    expect(jumps).toBe(2);
  });

  it("jumps with space right after clicking a map button, but not inside a pop-up", () => {
    let jumps = 0;
    createMovementControls(() => {
      jumps += 1;
    });
    const mapButton = document.createElement("button");
    document.body.append(mapButton);
    mapButton.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", bubbles: true }));
    expect(jumps).toBe(1);
    const popup = document.createElement("section");
    popup.setAttribute("aria-modal", "true");
    const popupButton = document.createElement("button");
    popup.append(popupButton);
    document.body.append(popup);
    popupButton.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", bubbles: true }));
    expect(jumps).toBe(1);
    mapButton.remove();
    popup.remove();
  });

  it("also works with W/A/S/D", () => {
    const held = createMovementControls();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    expect(held.left).toBe(true);
  });
});

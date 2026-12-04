// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { addDragSpin, RADIANS_PER_PIXEL, shortestTurn } from "../src/animalSpin";

const pointer = (type: string, clientX: number) => new MouseEvent(type, { clientX, bubbles: true });

describe("drag to spin", () => {
  it("spins by how far you drag, and stops when you let go, keeping the angle", () => {
    const element = document.createElement("div");
    let angle = 0;
    addDragSpin(element, { onSpin: (radians) => (angle += radians) });
    element.dispatchEvent(pointer("pointermove", 50));
    expect(angle).toBe(0);
    element.dispatchEvent(pointer("pointerdown", 100));
    element.dispatchEvent(pointer("pointermove", 150));
    expect(angle).toBeCloseTo(50 * RADIANS_PER_PIXEL);
    element.dispatchEvent(pointer("pointermove", 130));
    expect(angle).toBeCloseTo(30 * RADIANS_PER_PIXEL);
    element.dispatchEvent(pointer("pointerup", 130));
    element.dispatchEvent(pointer("pointermove", 500));
    expect(angle).toBeCloseTo(30 * RADIANS_PER_PIXEL);
  });

  it("goes all the way around with a long drag", () => {
    const element = document.createElement("div");
    let angle = 0;
    addDragSpin(element, { onSpin: (radians) => (angle += radians) });
    element.dispatchEvent(pointer("pointerdown", 0));
    element.dispatchEvent(pointer("pointermove", Math.ceil((Math.PI * 2) / RADIANS_PER_PIXEL)));
    expect(angle).toBeGreaterThanOrEqual(Math.PI * 2);
  });

  it("only starts where allowed, and then keeps other drags (like the 360 camera) from starting", () => {
    const element = document.createElement("div");
    const otherDrag = vi.fn();
    let allowed = false;
    const onSpin = vi.fn();
    addDragSpin(element, { onSpin, canStart: () => allowed, takesOver: true });
    element.addEventListener("pointerdown", otherDrag);
    element.dispatchEvent(pointer("pointerdown", 0));
    element.dispatchEvent(pointer("pointermove", 20));
    expect(onSpin).not.toHaveBeenCalled();
    expect(otherDrag).toHaveBeenCalledTimes(1);
    element.dispatchEvent(pointer("pointerup", 20));
    allowed = true;
    element.dispatchEvent(pointer("pointerdown", 0));
    element.dispatchEvent(pointer("pointermove", 20));
    expect(onSpin).toHaveBeenCalledTimes(1);
    expect(otherDrag).toHaveBeenCalledTimes(1);
  });

  it("returns to the start the short way around", () => {
    expect(shortestTurn(Math.PI * 2)).toBeCloseTo(0);
    expect(shortestTurn(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
    expect(shortestTurn(-Math.PI * 1.5)).toBeCloseTo(Math.PI / 2);
    expect(shortestTurn(0.5)).toBeCloseTo(0.5);
  });
});

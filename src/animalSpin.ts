// Dragging sideways on something to spin it: an animal on its card or on campus, or the camera around
// your animal in battle. Letting go leaves it at that angle.
export const RADIANS_PER_PIXEL = 0.012;

export interface DragSpinOptions {
  // Hears each bit of the drag, as an angle to turn by.
  onSpin: (radians: number) => void;
  // Whether a drag starting here counts. Without this, every drag does.
  canStart?: (event: PointerEvent) => boolean;
  // Keeps other drags on the same element from starting, like the 360 view's camera.
  takesOver?: boolean;
  onEnd?: () => void;
}

export function addDragSpin(element: HTMLElement, { onSpin, canStart = () => true, takesOver = false, onEnd }: DragSpinOptions): void {
  let lastX: number | null = null;
  element.addEventListener(
    "pointerdown",
    (event) => {
      if (!canStart(event)) {
        return;
      }
      lastX = event.clientX;
      if (takesOver) {
        event.stopImmediatePropagation();
      }
      // So the drag keeps going even if the pointer slides off (not every browser has this).
      if (event.pointerId !== undefined) {
        element.setPointerCapture?.(event.pointerId);
      }
    },
    { capture: takesOver },
  );
  element.addEventListener("pointermove", (event) => {
    if (lastX !== null) {
      onSpin((event.clientX - lastX) * RADIANS_PER_PIXEL);
      lastX = event.clientX;
    }
  });
  const stop = () => {
    if (lastX !== null) {
      lastX = null;
      onEnd?.();
    }
  };
  element.addEventListener("pointerup", stop);
  element.addEventListener("pointercancel", stop);
}

// An angle brought to the equivalent one between a half turn each way, for turning back the short way.
export function shortestTurn(radians: number): number {
  const fullTurn = Math.PI * 2;
  return ((((radians + Math.PI) % fullTurn) + fullTurn) % fullTurn) - Math.PI;
}

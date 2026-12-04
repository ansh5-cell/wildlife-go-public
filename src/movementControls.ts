// The arrow pad on the side of the screen, plus arrow keys and W/A/S/D on a keyboard.
import type { HeldControls } from "./playerMovement";

type Direction = keyof HeldControls;

const ARROW_BUTTONS: { direction: Direction; label: string; symbol: string }[] = [
  { direction: "forward", label: "Walk forward", symbol: "▲" },
  { direction: "left", label: "Turn left", symbol: "◀" },
  { direction: "right", label: "Turn right", symbol: "▶" },
  { direction: "backward", label: "Walk backward", symbol: "▼" },
];

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: "forward",
  KeyW: "forward",
  ArrowDown: "backward",
  KeyS: "backward",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

// Two presses of ▲ this close together, with the second one held, start a run.
export const DOUBLE_TAP_MS = 350;

// Returns which controls are held right now. The object updates as the player presses and lets go.
// onJump hears the Jump button and the space bar.
export function createMovementControls(onJump: () => void = () => {}): HeldControls {
  const held: HeldControls = { forward: false, backward: false, left: false, right: false, running: false };
  let lastForwardPress = -Infinity;

  // Pressing or letting go of a direction, from the on-screen pad or the keyboard.
  function press(direction: Direction, isDown: boolean): void {
    if (direction === "forward") {
      if (isDown && !held.forward) {
        const now = performance.now();
        held.running = now - lastForwardPress <= DOUBLE_TAP_MS;
        lastForwardPress = now;
      } else if (!isDown) {
        held.running = false;
      }
    }
    held[direction] = isDown;
  }

  const pad = document.createElement("div");
  pad.className = "movement-pad";
  pad.setAttribute("role", "group");
  pad.setAttribute("aria-label", "Move your explorer");

  for (const { direction, label, symbol } of ARROW_BUTTONS) {
    const arrow = document.createElement("button");
    arrow.type = "button";
    arrow.className = `movement-arrow movement-arrow-${direction}`;
    arrow.setAttribute("aria-label", label);
    arrow.textContent = symbol;

    // Hold to keep moving. Pointer capture keeps the press going even if a finger slides off the button.
    arrow.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      arrow.setPointerCapture(event.pointerId);
      press(direction, true);
    });
    const letGo = () => {
      press(direction, false);
    };
    arrow.addEventListener("pointerup", letGo);
    arrow.addEventListener("pointercancel", letGo);
    arrow.addEventListener("lostpointercapture", letGo);
    // Stops a long press from opening the phone's copy/select menu.
    arrow.addEventListener("contextmenu", (event) => event.preventDefault());
    pad.append(arrow);
  }

  // Jump sits in the pad's top-right corner, next to the arrows, within reach of the same thumb.
  const jumpButton = document.createElement("button");
  jumpButton.type = "button";
  jumpButton.className = "movement-jump";
  jumpButton.textContent = "Jump";
  jumpButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    onJump();
  });
  jumpButton.addEventListener("contextmenu", (event) => event.preventDefault());
  pad.append(jumpButton);
  document.body.append(pad);

  function setKey(event: KeyboardEvent, isDown: boolean): void {
    // During a battle the explorer stays put on campus.
    if (document.body.classList.contains("in-battle")) {
      return;
    }
    // Space jumps even right after clicking a map button (which keeps focus), but not while typing or
    // inside a pop-up, where space presses the focused button as usual.
    const isInPopup = event.target instanceof Element && event.target.closest('[aria-modal="true"]') !== null;
    if (event.code === "Space" && !(event.target instanceof HTMLInputElement || isInPopup)) {
      event.preventDefault();
      if (isDown && !event.repeat) {
        onJump();
      }
      return;
    }
    const direction = KEY_DIRECTIONS[event.code];
    if (direction === undefined || event.target instanceof HTMLInputElement) {
      return;
    }
    event.preventDefault();
    // Holding a key repeats key presses; only the first one counts toward a double tap.
    if (!event.repeat) {
      press(direction, isDown);
    }
  }
  document.addEventListener("keydown", (event) => setKey(event, true));
  document.addEventListener("keyup", (event) => setKey(event, false));
  // Letting go of everything when the window loses focus stops the character walking off on its own.
  window.addEventListener("blur", () => {
    held.forward = held.backward = held.left = held.right = held.running = false;
  });

  return held;
}

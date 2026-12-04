// A single message banner at the top of the screen, reused for every status update.
let banner: HTMLDivElement | null = null;

export function showStatus(message: string): void {
  if (banner === null) {
    banner = document.createElement("div");
    banner.className = "status-banner";
    banner.setAttribute("role", "status");
    document.body.append(banner);
  }
  banner.textContent = message;
  banner.hidden = false;
}

export function hideStatus(): void {
  if (banner !== null) {
    banner.hidden = true;
  }
}

// Shows a message for a moment, then hides it unless something else has replaced it.
export function flashStatus(message: string, milliseconds = 2500): void {
  showStatus(message);
  setTimeout(() => {
    if (banner !== null && banner.textContent === message) {
      banner.hidden = true;
    }
  }, milliseconds);
}

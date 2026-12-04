import { DEFAULT_FACE_URL } from "./explorerProfile";

const FACE_IMAGE_SIZE = 256;

// The largest centered square inside a camera frame, so the face is cropped evenly.
export function centerSquareCrop(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
}

export function cameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Camera access is off. You can allow it in your browser settings, or use the default face for now.";
  }
  return "Couldn't open your camera. You can use the default face for now.";
}

function captureFace(video: HTMLVideoElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = FACE_IMAGE_SIZE;
  canvas.height = FACE_IMAGE_SIZE;
  const context = canvas.getContext("2d");
  if (context === null) {
    return DEFAULT_FACE_URL;
  }
  const crop = centerSquareCrop(video.videoWidth, video.videoHeight);
  // Mirror the photo so it matches the mirrored preview the player lined up with.
  context.translate(FACE_IMAGE_SIZE, 0);
  context.scale(-1, 1);
  context.drawImage(video, crop.x, crop.y, crop.size, crop.size, 0, 0, FACE_IMAGE_SIZE, FACE_IMAGE_SIZE);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function button(label: string, className: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  return element;
}

// Shows the "Create your explorer" screen. Resolves with the new face image,
// or null if the player cancels (only offered when they already have a face).
export function scanExplorerFace(options: { canCancel: boolean }): Promise<string | null> {
  return new Promise((resolve) => {
    const screen = document.createElement("div");
    screen.className = "face-scan";
    screen.innerHTML = `
      <h1>Create your explorer</h1>
      <p class="face-scan-hint">Line your face up in the circle. Your photo stays on this device.</p>
      <div class="face-scan-frame">
        <video class="face-scan-video" autoplay muted playsinline></video>
        <img class="face-scan-preview" alt="Your explorer face" hidden />
      </div>
      <p class="face-scan-message" role="status"></p>
      <div class="face-scan-actions"></div>`;
    document.body.append(screen);

    const video = screen.querySelector<HTMLVideoElement>(".face-scan-video")!;
    const preview = screen.querySelector<HTMLImageElement>(".face-scan-preview")!;
    const message = screen.querySelector<HTMLParagraphElement>(".face-scan-message")!;
    const actions = screen.querySelector<HTMLDivElement>(".face-scan-actions")!;

    const snapButton = button("Snap", "primary-button");
    const retakeButton = button("Retake", "secondary-button");
    const useButton = button("Use this", "primary-button");
    const skipButton = button("Use default face", "text-button");
    const cancelButton = button("Cancel", "text-button");

    let cameraStream: MediaStream | null = null;
    let capturedFace = "";

    function showActions(...buttons: HTMLButtonElement[]): void {
      actions.replaceChildren(...buttons, options.canCancel ? cancelButton : skipButton);
    }

    function finish(result: string | null): void {
      cameraStream?.getTracks().forEach((track) => track.stop());
      screen.remove();
      resolve(result);
    }

    snapButton.addEventListener("click", () => {
      capturedFace = captureFace(video);
      preview.src = capturedFace;
      preview.hidden = false;
      video.hidden = true;
      showActions(retakeButton, useButton);
    });
    retakeButton.addEventListener("click", () => {
      preview.hidden = true;
      video.hidden = false;
      showActions(snapButton);
    });
    useButton.addEventListener("click", () => finish(capturedFace));
    skipButton.addEventListener("click", () => finish(DEFAULT_FACE_URL));
    cancelButton.addEventListener("click", () => finish(null));

    snapButton.disabled = true;
    showActions(snapButton);
    message.textContent = "Starting camera…";

    function showCameraError(error: unknown): void {
      message.textContent = cameraErrorMessage(error);
      actions.replaceChildren(skipButton, ...(options.canCancel ? [cancelButton] : []));
    }

    if (navigator.mediaDevices === undefined) {
      showCameraError(null);
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then((stream) => {
        // The player may have skipped before the camera finished starting.
        if (!screen.isConnected) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        cameraStream = stream;
        video.srcObject = stream;
        message.textContent = "";
        snapButton.disabled = false;
      })
      .catch(showCameraError);
  });
}

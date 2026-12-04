// The character creator: everything about how the player's explorer looks, from body and skin to hair,
// clothes, shoes, hats, glasses, and jewelry, with a turning 3D preview. Every change shows on the
// preview and on the explorer right away; the selfie for the face is taken from here too.
import { DirectionalLight, type Group, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { CHOICES, CLOTHING_COLORS, type CharacterLook, dressPerson, FACE_COUNT, HAIR_COLORS, MAX_HEIGHT, MIN_HEIGHT, SKIN_TONES } from "./characterLook";
import { loadHumanModel, personFromModel, playAnimation } from "./explorer3d";
import { cleanName, MAX_NAME_LENGTH } from "./onlineProtocol";

export interface CharacterCreatorOptions {
  look: CharacterLook;
  faceUrl: string;
  // Hears every change, to dress the explorer and save the look.
  onChange: (look: CharacterLook) => void;
  // Takes a new selfie; resolves to the new face, or null if the player cancels.
  takeSelfie: () => Promise<string | null>;
  // When signed in: the player's name, shown to other players, and signing out.
  name?: { value: string; onChange: (name: string) => void };
  onSignOut?: () => void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) {
    made.textContent = text;
  }
  return made;
}

// A 3D preview of the look, turning slowly, or nothing where the browser can't draw 3D.
async function startPreview(canvas: HTMLCanvasElement, look: CharacterLook): Promise<{ redress(look: CharacterLook): void; stop(): void } | null> {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x445566, 2));
  const sun = new DirectionalLight(0xffffff, 1.5);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 1.1, 4.4);
  camera.lookAt(0, 0.95, 0);
  let person: Group;
  try {
    person = personFromModel(await loadHumanModel());
  } catch {
    renderer.dispose();
    return null;
  }
  const baseScale = person.scale.x;
  const dress = (next: CharacterLook) => {
    dressPerson(person, next);
    person.scale.setScalar(baseScale * next.height);
  };
  dress(look);
  scene.add(person);
  const mixer = playAnimation(person, "Idle");
  let running = true;
  let last = performance.now();
  const frame = (now: number) => {
    if (!running) {
      return;
    }
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    const width = canvas.clientWidth || 240;
    const height = canvas.clientHeight || 320;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    mixer.update(seconds);
    person.rotation.y += seconds * 0.6;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return {
    redress: dress,
    stop() {
      running = false;
      renderer.dispose();
    },
  };
}

export function openCharacterCreator({ look: startLook, faceUrl, onChange, takeSelfie, name, onSignOut }: CharacterCreatorOptions): Promise<void> {
  return new Promise((resolve) => {
    let look: CharacterLook = { ...startLook };
    const backdrop = element("div", "creator-backdrop");
    const panel = element("section", "creator");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Customize your explorer");

    const previewSide = element("div", "creator-preview");
    const canvas = element("canvas", "creator-canvas");
    const selfie = element("img", "creator-selfie");
    selfie.src = faceUrl;
    selfie.alt = "Your selfie";
    const selfieButton = element("button", "secondary-button creator-selfie-button", "Take a new selfie");
    selfieButton.type = "button";
    previewSide.append(canvas, selfie, selfieButton);
    if (onSignOut !== undefined) {
      const signOutButton = element("button", "secondary-button creator-sign-out", "Sign out");
      signOutButton.type = "button";
      signOutButton.addEventListener("click", onSignOut);
      previewSide.append(signOutButton);
    }

    // The title and Done stay at the top while the choices scroll underneath.
    const header = element("div", "creator-header");
    header.append(element("h2", "creator-title", "Your explorer"));
    const controls = element("div", "creator-controls");

    let preview: Awaited<ReturnType<typeof startPreview>> = null;
    void startPreview(canvas, look).then((started) => {
      preview = started;
    });
    function change(update: Partial<CharacterLook>): void {
      look = { ...look, ...update };
      // A dress comes with its own skirt.
      if (update.top === "dress") {
        look.bottom = "skirt";
      }
      preview?.redress(look);
      onChange(look);
      refresh();
    }

    // A row of named choices (chips), one picked.
    const refreshers: (() => void)[] = [];
    function chips<K extends keyof typeof CHOICES>(label: string, key: K): void {
      const row = element("div", "creator-row");
      row.append(element("span", "creator-label", label));
      const group = element("div", "creator-chips");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", label);
      for (const [value, name] of CHOICES[key]) {
        const chip = element("button", "creator-chip", name);
        chip.type = "button";
        chip.setAttribute("role", "radio");
        chip.addEventListener("click", () => change({ [key]: value } as Partial<CharacterLook>));
        refreshers.push(() => chip.setAttribute("aria-checked", String(look[key as keyof CharacterLook] === value)));
        group.append(chip);
      }
      row.append(group);
      controls.append(row);
    }
    // A row of color swatches.
    function swatches(label: string, key: keyof CharacterLook, colors: readonly string[]): void {
      const row = element("div", "creator-row");
      row.append(element("span", "creator-label", label));
      const group = element("div", "creator-swatches");
      for (const color of colors) {
        const swatch = element("button", "creator-swatch");
        swatch.type = "button";
        swatch.style.background = color;
        swatch.setAttribute("aria-label", `${label}: ${color}`);
        swatch.addEventListener("click", () => change({ [key]: color } as Partial<CharacterLook>));
        refreshers.push(() => swatch.setAttribute("aria-pressed", String(look[key] === color)));
        group.append(swatch);
      }
      row.append(group);
      controls.append(row);
    }
    // An on/off switch.
    function toggle(label: string, key: "ring" | "necklace" | "backpack"): void {
      const row = element("div", "creator-row");
      const chip = element("button", "creator-chip", label);
      chip.type = "button";
      chip.addEventListener("click", () => change({ [key]: !look[key] }));
      refreshers.push(() => chip.setAttribute("aria-pressed", String(look[key])));
      row.append(chip);
      controls.append(row);
    }

    if (name !== undefined) {
      const nameRow = element("div", "creator-row");
      nameRow.append(element("span", "creator-label", "Your name (other players see it)"));
      const nameBox = element("input", "creator-name");
      nameBox.value = name.value;
      nameBox.maxLength = MAX_NAME_LENGTH;
      nameBox.setAttribute("aria-label", "Your name");
      nameBox.addEventListener("change", () => {
        const cleaned = cleanName(nameBox.value);
        if (cleaned === "") {
          nameBox.value = name.value;
          return;
        }
        nameBox.value = cleaned;
        name.value = cleaned;
        name.onChange(cleaned);
      });
      nameRow.append(nameBox);
      controls.append(nameRow);
    }
    chips("Body", "body");
    chips("Build", "build");
    // A new face each tap, until the player finds one they like.
    const faceRow = element("div", "creator-row");
    faceRow.append(element("span", "creator-label", "Face"));
    const newFace = element("button", "creator-chip", "🎲 New face");
    newFace.type = "button";
    newFace.addEventListener("click", () => change({ face: Math.floor(Math.random() * FACE_COUNT) }));
    faceRow.append(newFace);
    controls.append(faceRow);
    const heightRow = element("div", "creator-row");
    heightRow.append(element("span", "creator-label", "Height"));
    const height = element("input", "creator-height");
    height.type = "range";
    height.min = String(MIN_HEIGHT);
    height.max = String(MAX_HEIGHT);
    height.step = "0.01";
    height.value = String(look.height);
    height.setAttribute("aria-label", "Height");
    height.addEventListener("input", () => change({ height: Number(height.value) }));
    heightRow.append(height);
    controls.append(heightRow);
    swatches("Skin", "skin", SKIN_TONES);
    chips("Hair", "hairStyle");
    swatches("Hair color", "hairColor", HAIR_COLORS);
    chips("Top", "top");
    swatches("Top color", "topColor", CLOTHING_COLORS);
    chips("Bottoms", "bottom");
    swatches("Bottoms color", "bottomColor", CLOTHING_COLORS);
    chips("Shoes", "shoes");
    swatches("Shoe color", "shoeColor", CLOTHING_COLORS);
    chips("Hat", "hat");
    swatches("Hat color", "hatColor", CLOTHING_COLORS);
    chips("Glasses", "glasses");
    chips("Earrings", "earrings");
    toggle("Rings", "ring");
    toggle("Necklace", "necklace");
    chips("Jewelry", "metal");
    toggle("Backpack", "backpack");
    swatches("Backpack color", "backpackColor", CLOTHING_COLORS);
    chips("Signature piece", "signature");
    swatches("Signature color", "signatureColor", CLOTHING_COLORS);

    const done = element("button", "primary-button creator-done", "Done");
    done.type = "button";
    header.append(done);

    function refresh(): void {
      refreshers.forEach((update) => update());
    }
    refresh();

    selfieButton.addEventListener("click", async () => {
      const newFace = await takeSelfie();
      if (newFace !== null) {
        selfie.src = newFace;
      }
    });
    const close = () => {
      // A name typed but not yet confirmed (no Enter or tap away) still counts.
      panel.querySelector<HTMLInputElement>(".creator-name")?.dispatchEvent(new Event("change"));
      preview?.stop();
      backdrop.remove();
      resolve();
    };
    done.addEventListener("click", close);
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        close();
      }
    });
    const choicesSide = element("div", "creator-choices");
    choicesSide.append(header, controls);
    panel.append(previewSide, choicesSide);
    backdrop.append(panel);
    document.body.append(backdrop);
    panel.querySelector<HTMLButtonElement>(".creator-chip")?.focus();
  });
}

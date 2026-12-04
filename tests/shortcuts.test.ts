// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addShortcutsButton, currentShortcut, SHORTCUTS } from "../src/shortcuts";

describe("the Shortcuts menu", () => {
  it("reaches every part of the game from the one link", () => {
    const places = SHORTCUTS.map((shortcut) => shortcut.href);
    for (const place of ["./", "./?visit=Townsend%20Hall%20474", "./?demons", "./?championship", "./?championship=final", "./growth.html", "./dorms.html"]) {
      expect(places).toContain(place);
    }
    expect(new Set(places).size).toBe(places.length);
  });

  it("opens from its button with a link for each shortcut, marking where you are", () => {
    addShortcutsButton();
    document.querySelector<HTMLButtonElement>(".shortcuts-button")?.click();
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".shortcut")];
    expect(links).toHaveLength(SHORTCUTS.length);
    expect(links.map((link) => link.textContent)).toContain("Shreyas & NihanTheir dorm room, Townsend Hall 474");
    expect(document.querySelector(".shortcut[aria-current='page'] strong")?.textContent).toBe("Your game");
    document.querySelector<HTMLButtonElement>(".shortcuts-card .primary-button")?.click();
    expect(document.querySelector(".shortcuts-card")).toBeNull();
  });

  it("knows which shortcut a page was opened with", () => {
    expect(currentShortcut("?visit=Townsend%20Hall%20474", "/").label).toBe("Shreyas & Nihan");
    expect(currentShortcut("?demons", "/").label).toBe("Night demons");
    expect(currentShortcut("", "/growth.html").label).toBe("Kid, teen, adult");
    expect(currentShortcut("", "/").label).toBe("Your game");
  });

  it("sits in its own spot, not under another button on the right side", () => {
    // Each right-edge button (right: 16px) and how high it sits, from its main rule.
    const css = readFileSync("src/style.css", "utf8");
    const spots = [...css.matchAll(/\n([.\w-]+-button) \{([^}]*)\}/g)]
      .filter(([, , body]) => /right: 16px/.test(body) && /position: absolute/.test(body))
      .map(([, selector, body]) => ({ selector, bottom: body.match(/bottom: (\d+)px/)?.[1] }));
    const shortcuts = spots.find((spot) => spot.selector === ".shortcuts-button");
    expect(shortcuts).toBeDefined();
    expect(spots.filter((spot) => spot.bottom === shortcuts?.bottom).map((spot) => spot.selector)).toEqual([".shortcuts-button"]);
  });
});

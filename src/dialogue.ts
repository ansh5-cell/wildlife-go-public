// The choice between story mode and free play, asked once at the start.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) {
    made.textContent = text;
  }
  return made;
}

// Story mode or free play, asked once at the start (and changeable from the Journal).
export function chooseStoryMode(): Promise<"story" | "free"> {
  return new Promise((resolve) => {
    const backdrop = element("div", "dialogue-backdrop mode-backdrop");
    const panel = element("section", "mode-choice");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "mode-title");
    const title = element("h2", "mode-title", "How do you want to play?");
    title.id = "mode-title";
    const option = (mode: "story" | "free", name: string, detail: string) => {
      const card = element("button", `mode-card mode-${mode}`);
      card.type = "button";
      card.append(element("span", "mode-name", name), element("span", "mode-detail", detail));
      card.addEventListener("click", () => {
        backdrop.remove();
        resolve(mode);
      });
      return card;
    };
    const story = option("story", "Story mode", "Arrive at UIUC, meet Professor Marsh and your rival Kai, hear every Gym Leader's story, and fight your way to the World Championship.");
    panel.append(
      title,
      story,
      option("free", "Free play", "No story scenes. Explore, catch, and battle however you like. Gyms and the championship still work."),
      element("p", "mode-note", "You can switch any time from your Journal."),
    );
    backdrop.append(panel);
    document.body.append(backdrop);
    story.focus();
  });
}

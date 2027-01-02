// What every popup over the page needs for the keyboard and screen readers. Popups sit directly in the body.

/** The last one is on top: a share card can open over a client report. */
const open: HTMLElement[] = [];

/**
 * Keeps the keyboard and screen readers in a popup, and lets Escape close it.
 * Returns what to call when it closes, which puts the focus back.
 */
export function holdKeyboard(popup: HTMLElement, onEscape: () => void, { first = popup, back = document.activeElement as HTMLElement | null }: { /** Gets the focus now. */ first?: HTMLElement; /** Gets it at the end. */ back?: HTMLElement | null } = {}): () => void {
  const behind = [...document.body.children].filter((element) => element !== popup && !element.hasAttribute("inert"));
  behind.forEach((element) => element.setAttribute("inert", ""));
  open.push(popup);
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open.at(-1) === popup) onEscape();
  };
  window.addEventListener("keydown", onKey);
  if (first === popup) popup.tabIndex = -1;
  first.focus();
  return () => {
    window.removeEventListener("keydown", onKey);
    open.splice(open.indexOf(popup), 1);
    behind.forEach((element) => element.removeAttribute("inert"));
    back?.focus();
  };
}

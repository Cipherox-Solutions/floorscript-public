/**
 * The hand tool: dragging pans the 2D plan, the elevations and the 3D view instead of selecting or orbiting.
 * Hold Space for it (not while typing), or switch it on with the ✋ button (H toggles it).
 */
let held = false;
let locked = false;
const listeners = new Set<(on: boolean) => void>();

/** Whether keys are going into a field or the code, so they are not shortcuts. */
export const typing = (): boolean => {
  const active = document.activeElement;
  return !!active && (active.closest('.cm-editor, input, textarea, select, [contenteditable="true"]') !== null);
};
const sync = (): void => {
  document.body.classList.toggle('hand', held || locked);
  for (const listener of listeners) listener(locked);
};

window.addEventListener('keydown', event => {
  if (typing()) return;
  if (event.code === 'KeyH' && !event.ctrlKey && !event.metaKey && !event.altKey) { setHandLocked(!locked); return; }
  if (event.code !== 'Space') return;
  // Keep the page and focused buttons from reacting to Space while it pans.
  event.preventDefault();
  if (!held) { held = true; sync(); }
});
const release = (): void => { if (held) { held = false; sync(); } };
window.addEventListener('keyup', event => { if (event.code === 'Space') release(); });
window.addEventListener('blur', release);

export const isHandHeld = (): boolean => held || locked;
export function setHandLocked(on: boolean): void { locked = on; sync(); }
export function onHandLocked(listener: (on: boolean) => void): void { listeners.add(listener); listener(locked); }

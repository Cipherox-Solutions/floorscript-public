/**
 * The bar between the left panel (code or builder) and the drawing: drag it, or focus it and use the arrow
 * keys; double-click goes back to the usual width.
 */
export interface SplitterStore {
  /** The remembered width in pixels for what the panel shows now, or null for the usual one. */
  read(): number | null;
  write(width: number | null): void;
}

const NARROWEST = 220, DRAWING_KEEPS = 320, KEY_STEP = 24;

export function splitter(handle: HTMLElement, workspace: HTMLElement, panel: HTMLElement, store: SplitterStore): { apply(): void } {
  const show = (width: number | null): void => {
    if (width === null) workspace.style.removeProperty('--panel-width');
    else workspace.style.setProperty('--panel-width', `${width}px`);
    handle.setAttribute('aria-valuenow', String(Math.round(width ?? panel.getBoundingClientRect().width)));
  };
  const set = (width: number): void => {
    const clamped = Math.round(Math.min(Math.max(width, NARROWEST), Math.max(NARROWEST, workspace.clientWidth - DRAWING_KEEPS)));
    show(clamped);
    store.write(clamped);
  };
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const offset = event.clientX - panel.getBoundingClientRect().right;
    const move = (moved: PointerEvent): void => set(moved.clientX - offset - workspace.getBoundingClientRect().left);
    const stop = (): void => { handle.removeEventListener('pointermove', move); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop, { once: true });
    handle.addEventListener('pointercancel', stop, { once: true });
  });
  handle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    set(panel.getBoundingClientRect().width + (event.key === 'ArrowLeft' ? -KEY_STEP : KEY_STEP));
  });
  handle.addEventListener('dblclick', () => { show(null); store.write(null); });
  return { apply: () => show(store.read()) };
}

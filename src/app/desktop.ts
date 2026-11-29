// The playground inside the desktop app (Tauri, desktop/): files go through the app's native dialogs.
// In a browser `isDesktop` is false and nothing here loads.

/** Set by Tauri in its webview, before any script runs. */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface OpenedPlan { readonly path: string; readonly text: string }

async function call<T>(command: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args, headers ? { headers } : undefined);
}

/** The plan the app was started with (double-clicking a .pac file), or null. */
export const launchPlan = (): Promise<OpenedPlan | null> => call('launch_plan');
/** Null when the dialog is cancelled. */
export const openPlan = (): Promise<OpenedPlan | null> => call('open_plan');
/** Writes to `path`, or asks where when it is null; returns where it saved, null when cancelled. */
export const savePlan = (path: string | null, name: string, text: string): Promise<string | null> => call('save_plan', { path, name, text });
/** Asks where, then writes the bytes; returns the path, null when cancelled. `name` is ASCII (a header). */
export async function saveExport(name: string, blob: Blob): Promise<string | null> {
  return call('save_export', new Uint8Array(await blob.arrayBuffer()), { 'x-file-name': name });
}
export const openExternal = (url: string): Promise<void> => call('open_external', { url });

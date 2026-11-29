// Floorscript desktop: the playground (dist/play/) in a native window, with native open and save for .pac files.
// No console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;

use serde::Serialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, FilePath};
use tauri_plugin_opener::OpenerExt;

const PLAN_FILTER: (&str, &[&str]) = ("Floorscript plan", &["pac"]);

#[derive(Serialize)]
struct OpenedPlan {
    path: String,
    text: String,
}

fn read_plan(path: PathBuf) -> Result<OpenedPlan, String> {
    let text = fs::read_to_string(&path).map_err(|error| format!("Could not read {}: {error}", path.display()))?;
    Ok(OpenedPlan { path: path.to_string_lossy().into_owned(), text })
}

fn local_path(picked: FilePath) -> Result<PathBuf, String> {
    picked.into_path().map_err(|error| format!("Not a local file: {error}"))
}

/// The plan the app was started with: Explorer, Finder and file managers pass the double-clicked .pac as the first argument.
#[tauri::command]
fn launch_plan() -> Result<Option<OpenedPlan>, String> {
    match std::env::args_os().nth(1).map(PathBuf::from) {
        Some(path) if path.is_file() => read_plan(path).map(Some),
        _ => Ok(None),
    }
}

#[tauri::command]
async fn open_plan(app: AppHandle) -> Result<Option<OpenedPlan>, String> {
    match app.dialog().file().add_filter(PLAN_FILTER.0, PLAN_FILTER.1).blocking_pick_file() {
        Some(picked) => read_plan(local_path(picked)?).map(Some),
        None => Ok(None),
    }
}

/// Writes to `path`, or asks where when it is None. Returns where the plan went; None when the dialog was cancelled.
#[tauri::command]
async fn save_plan(app: AppHandle, path: Option<String>, name: String, text: String) -> Result<Option<String>, String> {
    let target = match path {
        Some(path) => PathBuf::from(path),
        None => match app.dialog().file().add_filter(PLAN_FILTER.0, PLAN_FILTER.1).set_file_name(&name).blocking_save_file() {
            Some(picked) => local_path(picked)?,
            None => return Ok(None),
        },
    };
    fs::write(&target, text).map_err(|error| format!("Could not save {}: {error}", target.display()))?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

/// An export (SVG, GLB): the bytes are the raw request body, the suggested (ASCII) file name the `x-file-name` header.
#[tauri::command]
async fn save_export(app: AppHandle, request: Request<'_>) -> Result<Option<String>, String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("save_export takes the file's bytes as the body".into()) };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .ok_or("save_export needs an x-file-name header")?;
    let extension = name.rsplit_once('.').map(|(_, extension)| extension.to_owned()).unwrap_or_default();
    let mut dialog = app.dialog().file().set_file_name(&name);
    if !extension.is_empty() {
        dialog = dialog.add_filter(extension.to_uppercase(), &[extension.as_str()]);
    }
    let Some(picked) = dialog.blocking_save_file() else { return Ok(None) };
    let target = local_path(picked)?;
    fs::write(&target, bytes).map_err(|error| format!("Could not save {}: {error}", target.display()))?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

/// Links to other sites open in the system browser, not in the app's window.
#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(format!("Only web links open outside the app, not {url}"));
    }
    app.opener().open_url(url, None::<&str>).map_err(|error| error.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![launch_plan, open_plan, save_plan, save_export, open_external])
        .run(tauri::generate_context!())
        .expect("Floorscript could not start its window");
}

use tauri_plugin_opener::OpenerExt;

mod commands;

#[tauri::command]
fn open_oauth_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    // OAuth authorization must open in the system browser. Restrict this
    // bridge command to HTTPS URLs and reject control characters.
    if !url.starts_with("https://") || url.chars().any(char::is_control) {
        return Err("The Google sign-in URL is invalid. Please try again.".to_string());
    }

    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| format!("The system browser could not be opened: {error}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|_app, _argv, _cwd| {
            // Keep OAuth callback links on the existing desktop process.
        }));
    }

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_platform_info,
            open_oauth_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running MOMENTUM Tauri application");
}

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    pub os: String,
    pub arch: String,
    pub is_mobile: bool,
    pub app_name: String,
    pub app_version: String,
    pub sqlite_database: String,
    pub notifications_caveat: String,
}

#[tauri::command]
pub fn get_platform_info() -> PlatformInfo {
    let os = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let is_mobile = matches!(os.as_str(), "android" | "ios");

    let notifications_caveat = if os == "windows" {
        "Windows toast notifications require desktop notification permissions and may be muted by Focus Assist or Do Not Disturb.".to_string()
    } else if os == "android" {
        "Android notifications require POST_NOTIFICATIONS runtime permission on Android 13+. Background delivery may be deferred by Doze mode or battery optimization.".to_string()
    } else {
        "Native notification delivery depends on operating system permissions and desktop daemon availability.".to_string()
    };

    PlatformInfo {
        os,
        arch,
        is_mobile,
        app_name: "MOMENTUM".to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        sqlite_database: "sqlite:momentum.db".to_string(),
        notifications_caveat,
    }
}

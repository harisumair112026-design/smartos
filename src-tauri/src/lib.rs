use serde::{Deserialize, Serialize};
use tauri::Manager;
use tauri_plugin_global_shortcut::ShortcutState;

#[derive(Serialize, Deserialize)]
struct AppEntry {
    name: String,
    path: String,
    icon: String, // base64 PNG, may be empty
}

// Scans Start Menu shortcuts and extracts each app's real icon as PNG (base64).
#[cfg(windows)]
const LIST_SCRIPT: &str = r##"
$ErrorActionPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
Add-Type -AssemblyName System.Drawing
$dirs = @("$env:ProgramData\Microsoft\Windows\Start Menu\Programs", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs")
$sh = New-Object -ComObject WScript.Shell
$seen = @{}
$out = New-Object System.Collections.ArrayList
foreach ($d in $dirs) {
  Get-ChildItem -Path $d -Filter *.lnk -Recurse | ForEach-Object {
    $name = $_.BaseName
    if ($seen.ContainsKey($name)) { return }
    if ($name -match 'uninstall|readme|help|website|documentation|release notes') { return }
    $target = $sh.CreateShortcut($_.FullName).TargetPath
    $src = $_.FullName
    if ($target -and (Test-Path $target) -and ($target -match '\.(exe|ico)$')) { $src = $target }
    $icon = ''
    try {
      $ic = [System.Drawing.Icon]::ExtractAssociatedIcon($src)
      if ($ic) {
        $bmp = $ic.ToBitmap()
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $icon = [Convert]::ToBase64String($ms.ToArray())
        $ms.Dispose(); $bmp.Dispose(); $ic.Dispose()
      }
    } catch {}
    $seen[$name] = 1
    [void]$out.Add([pscustomobject]@{ name = $name; path = $_.FullName; icon = $icon })
  }
}

# Microsoft Store (UWP) apps
$pk = @{}
try { Get-AppxPackage | ForEach-Object { $pk[$_.PackageFamilyName] = $_.InstallLocation } } catch {}
try {
  Get-StartApps | Where-Object { $_.AppID -match '!' } | ForEach-Object {
    $name = $_.Name
    $appId = $_.AppID
    if ($seen.ContainsKey($name)) { return }
    $icon = ''
    try {
      $loc = $pk[$appId.Split('!')[0]]
      if ($loc) {
        [xml]$mf = Get-Content (Join-Path $loc 'AppxManifest.xml')
        $app = @($mf.Package.Applications.Application)[0]
        $rel = $app.VisualElements.Square44x44Logo
        if ($rel) {
          $base = [System.IO.Path]::GetFileNameWithoutExtension($rel)
          $dir = Join-Path $loc ([System.IO.Path]::GetDirectoryName($rel))
          $files = @(Get-ChildItem -Path $dir -Filter ($base + '*.png'))
          $pick = $files | Where-Object { $_.Name -match 'targetsize-(48|44|32)\.png$' } | Select-Object -First 1
          if (-not $pick) { $pick = $files | Where-Object { $_.Name -match 'scale-(200|100)\.png$' } | Select-Object -First 1 }
          if (-not $pick) { $pick = $files | Select-Object -First 1 }
          if ($pick) { $icon = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($pick.FullName)) }
        }
      }
    } catch {}
    $seen[$name] = 1
    [void]$out.Add([pscustomobject]@{ name = $name; path = ('shell:AppsFolder\' + $appId); icon = $icon })
  }
} catch {}

$sorted = @($out | Sort-Object name)
ConvertTo-Json -InputObject $sorted -Compress
"##;

#[cfg(windows)]
fn scan_apps() -> Result<Vec<AppEntry>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let script_path = std::env::temp_dir().join("sona_list_apps.ps1");
    std::fs::write(&script_path, LIST_SCRIPT).map_err(|e| e.to_string())?;
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(&script_path)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout);
    let text = text.trim().trim_start_matches('\u{feff}');
    if text.is_empty() {
        return Ok(vec![]);
    }
    serde_json::from_str(text).map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn scan_apps() -> Result<Vec<AppEntry>, String> {
    Ok(vec![])
}

#[tauri::command]
async fn list_apps() -> Result<Vec<AppEntry>, String> {
    tauri::async_runtime::spawn_blocking(scan_apps)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn launch_app(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err("Launching installed apps is only supported on Windows for now".into())
    }
}

// Saves the image to %APPDATA%\Sona and sets it as the Windows desktop wallpaper.
#[tauri::command]
fn set_wallpaper(data_url: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        use base64::{engine::general_purpose::STANDARD, Engine};
        use std::os::windows::ffi::OsStrExt;

        #[link(name = "user32")]
        extern "system" {
            fn SystemParametersInfoW(action: u32, param: u32, pv: *mut std::ffi::c_void, flags: u32) -> i32;
        }

        let b64 = data_url.rsplit(',').next().ok_or("Bad image data")?;
        let bytes = STANDARD.decode(b64.trim()).map_err(|e| e.to_string())?;
        let appdata = std::env::var("APPDATA").map_err(|e| e.to_string())?;
        let dir = std::path::Path::new(&appdata).join("Sona");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

        // Remove older wallpapers we saved, then write a new file (new name forces Windows to refresh).
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                if e.file_name().to_string_lossy().starts_with("wallpaper-") {
                    let _ = std::fs::remove_file(e.path());
                }
            }
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let file = dir.join(format!("wallpaper-{}.jpg", stamp));
        std::fs::write(&file, bytes).map_err(|e| e.to_string())?;

        let wide: Vec<u16> = file.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
        // SPI_SETDESKWALLPAPER = 0x14, SPIF_UPDATEINIFILE | SPIF_SENDCHANGE = 0x3
        let ok = unsafe { SystemParametersInfoW(0x0014, 0, wide.as_ptr() as *mut std::ffi::c_void, 0x03) };
        if ok == 0 {
            return Err("Windows refused to change the wallpaper".into());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = data_url;
        Err("Changing the desktop wallpaper is only supported on Windows for now".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcuts(["alt+space"])
                .expect("invalid shortcut")
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(w) = app.get_webview_window("main") {
                            if w.is_visible().unwrap_or(false) {
                                let _ = w.hide();
                            } else {
                                let _ = w.show();
                                let _ = w.set_focus();
                            }
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![list_apps, launch_app, set_wallpaper])
        .run(tauri::generate_context!())
        .expect("error while running Sona");
}

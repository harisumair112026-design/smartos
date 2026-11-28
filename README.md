# Sona

Premium desktop widgets launcher (Tauri + React). Windows, macOS and Linux from one codebase.

- Alt+Space shows or hides it, Esc hides it.
- Drag and resize widgets; layout is saved automatically.
- Widgets: welcome, clock, quick links (right-click a link to remove), notes.

## Run in a browser (preview)
    npm install
    npm run dev

## Build the Windows .exe on your PC
Install Node.js, Rust (https://rustup.rs) and the Visual Studio C++ Build Tools, then:

    npm install
    npx tauri icon app-icon.png
    npm run tauri build

The installer appears in `src-tauri/target/release/bundle/` (nsis = setup .exe, msi).

## Build all platforms automatically
Upload this folder to a new GitHub repository. The "Build Sona" workflow runs by itself
(or open the Actions tab and press "Run workflow"). When it finishes, open the run and
download `sona-windows` from Artifacts: it contains the setup .exe (and .msi).

## Real apps, wallpaper, startup, lock screen
- Windows: Sona scans your Start Menu shortcuts and shows each app's real icon. Use "All apps" to see everything; right-click to pin or unpin. Click an app to launch it. Microsoft Store apps are included too (their icons depend on the app).
- Settings > "Set on Windows" changes your real desktop wallpaper (presets or your own image).
- Settings (gear icon): wallpaper presets or your own image, "Start with Windows", Sona lock screen with optional PIN.
- The lock screen is Sona's own screen shown when Sona starts. It does not replace the real Windows lock screen and is not a security feature.

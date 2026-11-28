import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

const isTauri = typeof window !== "undefined" && !!window.__TAURI_INTERNALS__;

async function invoke(cmd, args) {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke(cmd, args);
}
async function openLink(url) {
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
}
async function hideWindow() {
  if (!isTauri) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().hide();
}

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const DEFAULT_PINNED = [
  { name: "Google", url: "https://google.com" },
  { name: "YouTube", url: "https://youtube.com" },
  { name: "GitHub", url: "https://github.com" },
  { name: "WhatsApp", url: "https://web.whatsapp.com" },
  { name: "Gmail", url: "https://mail.google.com" },
  { name: "Maps", url: "https://maps.google.com" },
];
const DEFAULT_RECENT = [
  { name: "ChatGPT", url: "https://chatgpt.com" },
  { name: "Claude", url: "https://claude.ai" },
  { name: "Drive", url: "https://drive.google.com" },
  { name: "Facebook", url: "https://facebook.com" },
  { name: "Instagram", url: "https://instagram.com" },
  { name: "Wikipedia", url: "https://wikipedia.org" },
];
const PREFERRED = ["chrome", "edge", "firefox", "notepad", "word", "excel", "vlc", "whatsapp", "discord", "spotify"];

const PRESETS = [
  { id: "dusk", stops: ["#2a2160", "#121027", "#0a0912"], css: "radial-gradient(900px 500px at 70% 85%, rgba(120,90,220,.5), transparent 70%), radial-gradient(1000px 600px at 20% 0%, #2a2160 0%, #121027 60%, #0a0912 100%)" },
  { id: "ocean", stops: ["#04202e", "#0b5d79", "#3fb6c9"], css: "linear-gradient(160deg, #04202e 0%, #0b5d79 55%, #3fb6c9 100%)" },
  { id: "sunset", stops: ["#1d0f2e", "#a23b72", "#f6a35c"], css: "linear-gradient(160deg, #1d0f2e 0%, #a23b72 55%, #f6a35c 100%)" },
  { id: "forest", stops: ["#06150f", "#115a3c", "#8fd18a"], css: "linear-gradient(160deg, #06150f 0%, #115a3c 60%, #8fd18a 100%)" },
  { id: "mono", stops: ["#0b0b0d", "#26262c", "#26262c"], css: "linear-gradient(160deg, #0b0b0d 0%, #26262c 100%)" },
];

// Weather city (Karachi). Change the coordinates for another city.
const CITY = { name: "Karachi", lat: 24.86, lon: 67.01 };

const keyOf = (a) => a.path || a.url;
const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

function Tile({ app, small }) {
  const cls = "tile" + (small ? " small" : "");
  if (app.icon) {
    return (
      <span className={cls + " has-icon"}>
        <img src={"data:image/png;base64," + app.icon} alt="" draggable="false" />
      </span>
    );
  }
  const h = hue(app.name);
  return (
    <span className={cls} style={{ background: `linear-gradient(135deg, hsl(${h} 80% 62%), hsl(${(h + 40) % 360} 75% 42%))` }}>
      {app.name[0].toUpperCase()}
    </span>
  );
}

const svg = (children, size = 18) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const Icon = {
  search: svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>),
  wifi: svg(<><path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" /><circle cx="12" cy="19.5" r="1" fill="currentColor" /></>, 16),
  battery: svg(<><rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 11v2" /><rect x="4.5" y="9.5" width="9" height="5" fill="currentColor" stroke="none" /></>),
  power: svg(<path d="M12 3v9M6.3 6.6a8 8 0 1 0 11.4 0" />),
  lock: svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  gear: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>),
};

function useNow() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Weather() {
  const [w, setW] = useState(null);
  useEffect(() => {
    let dead = false;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${CITY.lat}&longitude=${CITY.lon}&current=temperature_2m,weather_code`)
      .then((r) => r.json())
      .then((d) => !dead && setW(d.current))
      .catch(() => {});
    return () => { dead = true; };
  }, []);
  const code = w?.weather_code;
  const label = code == null ? "..." : code === 0 ? "Clear" : code < 4 ? "Cloudy" : code < 70 ? "Rain" : code < 80 ? "Snow" : "Storm";
  return (
    <div className="card weather">
      <div className="card-top">{CITY.name}</div>
      <div className="temp">{w ? Math.round(w.temperature_2m) + "°C" : "--"}</div>
      <div className="card-sub">{label}</div>
    </div>
  );
}

function AppGrid({ apps, onOpen, onContext, hint }) {
  return (
    <div className="grid">
      {apps.map((a, i) => (
        <button
          key={keyOf(a) + i}
          className="app"
          onClick={() => onOpen(a)}
          onContextMenu={(e) => {
            e.preventDefault();
            onContext && onContext(a, i);
          }}
          title={hint || a.name}
        >
          <Tile app={a} />
          <span className="app-name">{a.name}</span>
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, label, sub }) {
  return (
    <div className="setting-row">
      <div>
        <div>{label}</div>
        {sub && <div className="muted-small">{sub}</div>}
      </div>
      <button className={"toggle" + (on ? " on" : "")} onClick={() => onChange(!on)} aria-pressed={on}><i /></button>
    </div>
  );
}

function wallpaperStyle(wall, native) {
  if (wall?.type === "image") return { backgroundImage: `url(${wall.data})`, backgroundSize: "cover", backgroundPosition: "center" };
  if (wall?.type === "preset") return { background: PRESETS.find((p) => p.id === wall.id)?.css };
  return native ? { background: "rgba(8,7,14,0.25)" } : {};
}

function fileToWallpaper(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1920;
      const s = Math.min(1, max / img.width);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = url;
  });
}

function presetToDataUrl(p) {
  const c = document.createElement("canvas");
  c.width = 1920;
  c.height = 1080;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, c.width * 0.35, c.height);
  p.stops.forEach((col, i) => g.addColorStop(i / (p.stops.length - 1), col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
}

function Settings({ settings, setSettings, apps, refreshApps, loadingApps, onClose }) {
  const [autostart, setAutostart] = useState(false);
  const [msg, setMsg] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!isTauri) return;
    import("@tauri-apps/plugin-autostart").then((m) => m.isEnabled()).then(setAutostart).catch(() => {});
  }, []);

  const toggleAutostart = async (v) => {
    if (!isTauri) { setMsg("Start with Windows works in the desktop app only."); return; }
    try {
      const m = await import("@tauri-apps/plugin-autostart");
      if (v) await m.enable(); else await m.disable();
      setAutostart(v);
    } catch {
      setMsg("Could not change the startup setting.");
    }
  };

  const pickImage = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const data = await fileToWallpaper(f);
      setSettings({ ...settings, wall: { type: "image", data } });
      setMsg("");
    } catch {
      setMsg("Could not read that image.");
    }
    e.target.value = "";
  };

  const applyToWindows = async () => {
    const w = settings.wall;
    const data =
      w?.type === "image" ? w.data : w?.type === "preset" ? presetToDataUrl(PRESETS.find((p) => p.id === w.id)) : null;
    if (!data) { setMsg("Pick a wallpaper first."); return; }
    try {
      await invoke("set_wallpaper", { dataUrl: data });
      setMsg("Windows desktop wallpaper changed.");
    } catch (e) {
      setMsg("Could not change the Windows wallpaper: " + e);
    }
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <b>Settings</b>
          <button className="link-btn" onClick={onClose}>Close</button>
        </div>

        <div className="section-title">Wallpaper</div>
        <div className="swatches">
          {PRESETS.map((p) => (
            <button key={p.id} className={"swatch" + (settings.wall?.id === p.id ? " sel" : "")}
              style={{ background: p.css }} onClick={() => setSettings({ ...settings, wall: { type: "preset", id: p.id } })} />
          ))}
          <button className="swatch add" onClick={() => fileRef.current?.click()} title="Choose your own image">+</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickImage} />
        </div>
        <button className="link-btn" onClick={() => setSettings({ ...settings, wall: { type: "none" } })}>
          Reset wallpaper
        </button>
        {isTauri && (
          <div className="setting-row">
            <div className="muted-small">Also use this wallpaper on your Windows desktop</div>
            <button className="pill" onClick={applyToWindows}>Set on Windows</button>
          </div>
        )}

        <div className="section-title">Startup</div>
        <Toggle on={autostart} onChange={toggleAutostart} label="Start with Windows" sub="Sona opens when your PC boots" />

        <div className="section-title">Lock screen</div>
        <Toggle on={settings.lock} onChange={(v) => setSettings({ ...settings, lock: v })} label="Show Sona lock screen on start"
          sub="Sona's own lock screen, not the Windows one" />
        <div className="setting-row">
          <div>
            <div>PIN (optional)</div>
            <div className="muted-small">Leave empty to unlock with any key</div>
          </div>
          <input className="pin-input" inputMode="numeric" maxLength={8} value={settings.pin}
            onChange={(e) => setSettings({ ...settings, pin: e.target.value.replace(/\D/g, "") })} />
        </div>

        {isTauri && (
          <>
            <div className="section-title">Apps</div>
            <div className="setting-row">
              <div className="muted-small">{apps.length} apps found (including Microsoft Store apps)</div>
              <button className="pill" onClick={refreshApps} disabled={loadingApps}>{loadingApps ? "Scanning..." : "Refresh apps"}</button>
            </div>
          </>
        )}
        {msg && <div className="muted-small">{msg}</div>}
      </div>
    </div>
  );
}

function LockScreen({ name, pin, wallStyle, onUnlock }) {
  const now = useNow();
  const [val, setVal] = useState("");
  const [err, setErr] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (pin) {
      inputRef.current?.focus();
      return;
    }
    const onKey = () => onUnlock();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pin, onUnlock]);

  const submit = () => {
    if (val === pin) onUnlock();
    else { setErr(true); setVal(""); }
  };

  return (
    <div className="lock" style={wallStyle} onClick={() => !pin && onUnlock()}>
      <div className="lock-time">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
      <div className="lock-date">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</div>
      <div className="lock-user">
        <span className="avatar big">{(name[0] || "S").toUpperCase()}</span>
        <div>{name}</div>
        {pin ? (
          <input ref={inputRef} className={"lock-pin" + (err ? " err" : "")} type="password" inputMode="numeric"
            placeholder={err ? "Wrong PIN" : "PIN"} value={val} maxLength={8}
            onChange={(e) => { setVal(e.target.value.replace(/\D/g, "")); setErr(false); }}
            onKeyDown={(e) => e.key === "Enter" && submit()} />
        ) : (
          <div className="muted-small">Press any key or click to unlock</div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [pinned, setPinned] = useState(() => load("sona.pinned", DEFAULT_PINNED));
  const [recent, setRecent] = useState(() => load("sona.recent", DEFAULT_RECENT));
  const [apps, setApps] = useState(() => load("sona.apps", []));
  const [notes, setNotes] = useState(() => load("sona.notes", ""));
  const [name, setName] = useState(() => load("sona.name", "Haris"));
  const [settings, setSettings] = useState(() => load("sona.settings", { lock: true, pin: "", wall: { type: "none" } }));
  const [locked, setLocked] = useState(() => load("sona.settings", { lock: true }).lock !== false);
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loadingApps, setLoadingApps] = useState(false);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const searchRef = useRef(null);
  const now = useNow();

  useEffect(() => save("sona.pinned", pinned), [pinned]);
  useEffect(() => save("sona.recent", recent), [recent]);
  useEffect(() => save("sona.notes", notes), [notes]);
  useEffect(() => save("sona.name", name), [name]);
  useEffect(() => save("sona.settings", settings), [settings]);

  const refreshApps = useCallback(async () => {
    if (!isTauri) return;
    setLoadingApps(true);
    try {
      const list = await invoke("list_apps");
      if (list.length) {
        setApps(list);
        save("sona.apps", list);
      }
    } catch (e) {
      console.error(e);
    }
    setLoadingApps(false);
  }, []);

  useEffect(() => { refreshApps(); }, [refreshApps]);

  // First run on a real PC: pin well-known installed apps and fill Recommended.
  useEffect(() => {
    if (!apps.length) return;
    let seeded = false;
    try { seeded = !!localStorage.getItem("sona.seeded"); } catch {}
    if (seeded) return;
    const picked = [];
    for (const w of PREFERRED) {
      const a = apps.find((x) => x.name.toLowerCase().includes(w) && !picked.includes(x));
      if (a) picked.push(a);
    }
    const seed = (picked.length ? picked : apps).slice(0, 6);
    setPinned(seed);
    setRecent(apps.filter((a) => !seed.includes(a)).slice(0, 6));
    try { localStorage.setItem("sona.seeded", "1"); } catch {}
  }, [apps]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || locked) return;
      if (settingsOpen) setSettingsOpen(false);
      else if (query) setQuery("");
      else if (showAll) setShowAll(false);
      else if (open) setOpen(false);
      else hideWindow();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, query, showAll, settingsOpen, locked]);

  const launch = async (app) => {
    setRecent((r) => [app, ...r.filter((x) => keyOf(x) !== keyOf(app))].slice(0, 6));
    try {
      if (app.path && isTauri) await invoke("launch_app", { path: app.path });
      else if (app.url) await openLink(app.url);
    } catch (e) {
      console.error(e);
    }
  };

  const everything = useMemo(() => {
    const seen = new Set();
    return [...apps, ...pinned, ...recent].filter((a) => !seen.has(keyOf(a)) && seen.add(keyOf(a)));
  }, [apps, pinned, recent]);

  const results = query ? everything.filter((a) => a.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8) : [];

  const onSearchEnter = () => {
    if (!query.trim()) return;
    if (results[0]) launch(results[0]);
    else openLink("https://www.google.com/search?q=" + encodeURIComponent(query));
    setQuery("");
  };

  const togglePin = (app) =>
    setPinned((p) => (p.some((x) => keyOf(x) === keyOf(app)) ? p.filter((x) => keyOf(x) !== keyOf(app)) : [...p, app]));

  const addPinned = () => {
    if (!newName.trim() || !newUrl.trim()) return;
    const url = /^https?:\/\//.test(newUrl) ? newUrl : "https://" + newUrl;
    setPinned([...pinned, { name: newName.trim(), url }]);
    setNewName("");
    setNewUrl("");
    setAdding(false);
  };

  const wallStyle = wallpaperStyle(settings.wall, isTauri);
  const h = now.getHours();
  const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="stage" style={wallStyle} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      {/* Search bar */}
      <div className="search">
        <input ref={searchRef} value={query} placeholder="Search for anything" onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSearchEnter()} />
        <span className="search-icon">{Icon.search}</span>
        {query && (
          <div className="results">
            {results.length === 0 && <div className="result muted-row">Press Enter to search the web for “{query}”</div>}
            {results.map((a) => (
              <button key={keyOf(a)} className="result" onClick={() => { launch(a); setQuery(""); }}>
                <Tile app={a} small /> {a.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Start menu */}
      {open && (
        <div className="start">
          <div className="start-head">
            <span className="avatar">{(name[0] || "S").toUpperCase()}</span>
            <span className="welcome">Welcome,</span>
            <input className="name-input" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="icon-btn" onClick={() => setLocked(true)} title="Lock">{Icon.lock}</button>
            <button className="icon-btn" onClick={() => setSettingsOpen(true)} title="Settings">{Icon.gear}</button>
            {isTauri && <button className="icon-btn" onClick={hideWindow} title="Hide Sona">{Icon.power}</button>}
          </div>

          {showAll ? (
            <>
              <div className="section-title">
                <button className="link-btn" onClick={() => setShowAll(false)}>‹ Back</button>
                <span>All apps ({everything.length})</span>
              </div>
              <div className="all-scroll">
                <AppGrid apps={everything} onOpen={launch} onContext={togglePin} hint="Right click to pin or unpin" />
              </div>
            </>
          ) : (
            <>
              <div className="section-title">
                Pinned
                <span>
                  <button className="link-btn" onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "+ Link"}</button>
                  <button className="link-btn" onClick={() => setShowAll(true)}>All apps ›</button>
                </span>
              </div>
              {adding && (
                <div className="add-row">
                  <input placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
                  <input placeholder="URL" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPinned()} />
                  <button className="pill accent" onClick={addPinned}>Add</button>
                </div>
              )}
              <AppGrid apps={pinned} onOpen={launch} onContext={togglePin} hint="Right click to unpin" />

              <div className="section-title">Recommended</div>
              <AppGrid apps={recent} onOpen={launch} />

              <div className="section-title">Widgets</div>
              <div className="widgets">
                <Weather />
                <div className="card date">
                  <div className="card-top">{greet}</div>
                  <div className="big-time">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                  <div className="card-sub">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" })}</div>
                </div>
                <textarea className="card notes" placeholder="Quick notes..." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </>
          )}
        </div>
      )}

      {/* Taskbar */}
      <div className="taskbar">
        <button className={"tb-btn start-btn" + (open ? " active" : "")} onClick={() => { setOpen(!open); setShowAll(false); }} title="Start">
          <span className="logo"><i /><i /><i /><i /></span>
        </button>
        <button className="tb-btn" onClick={() => searchRef.current?.focus()} title="Search">{Icon.search}</button>
        {pinned.slice(0, 5).map((a) => (
          <button key={keyOf(a)} className="tb-btn" onClick={() => launch(a)} title={a.name}>
            <Tile app={a} small />
          </button>
        ))}
      </div>

      {/* Tray */}
      <div className="tray">
        <span>{Icon.wifi}</span>
        <span>{Icon.battery}</span>
        <span className="tray-time">
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          <small>{now.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "numeric" })}</small>
        </span>
      </div>

      {!isTauri && <div className="hint">Browser preview. In the desktop app, Alt+Space shows/hides Sona.</div>}

      {settingsOpen && (
        <Settings settings={settings} setSettings={setSettings} apps={apps} refreshApps={refreshApps}
          loadingApps={loadingApps} onClose={() => setSettingsOpen(false)} />
      )}

      {locked && (
        <LockScreen
          name={name}
          pin={settings.pin}
          wallStyle={settings.wall?.type === "image" || settings.wall?.type === "preset" ? wallStyle : {}}
          onUnlock={() => setLocked(false)}
        />
      )}
    </div>
  );
}

const { app, BrowserWindow, ipcMain, screen, shell } = require("electron");
const path = require("node:path");

const NEST = { width: 640, height: 150 };

function createNest() {
  const area = screen.getPrimaryDisplay().workArea;
  const nest = new BrowserWindow({
    ...NEST,
    x: Math.round(area.x + (area.width - NEST.width) / 2),
    y: area.y + 18,
    frame: false,
    resizable: false,
    title: "Flock",
    backgroundColor: "#16130f",
    webPreferences: { backgroundThrottling: false, preload: path.join(__dirname, "preload.cjs") },
  });

  const panes = new Map();
  nest.webContents.on("did-create-window", (win, { frameName }) => {
    panes.set(frameName, win);
    win.on("closed", () => panes.delete(frameName));
  });
  ipcMain.on("flock:bounds", (event, frame, b) => {
    const win = panes.get(frame);
    if (event.sender !== nest.webContents || !win || win.isDestroyed()) return;
    const next = {};
    for (const k of ["x", "y", "width", "height"]) if (Number.isFinite(b?.[k])) next[k] = Math.round(b[k]);
    win.setBounds(next);
  });

  // Each component asks for its own window with window.open; the nest keeps writing into it.
  nest.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url !== "about:blank") {
      shell.openExternal(url);
      return { action: "deny" };
    }
    const kind = /^flock-(\w+)-/.exec(frameName)?.[1] ?? "card";
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        frame: false,
        resizable: kind === "stretch" || kind === "source",
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: kind === "thumb",
        minWidth: 40,
        minHeight: 24,
        backgroundColor: "#fbf7ef",
        webPreferences: { backgroundThrottling: false },
      },
    };
  });

  const dev = process.env.FLOCK_DEV_URL;
  if (dev) nest.loadURL(dev);
  else nest.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  nest.on("closed", () => app.quit());
}

app.whenReady().then(createNest);
app.on("window-all-closed", () => app.quit());

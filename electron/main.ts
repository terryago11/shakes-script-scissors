import { app, BrowserWindow, shell, dialog } from "electron";
import { autoUpdater, UpdateInfo } from "electron-updater";
import log from "electron-log";
import path from "path";
import http from "http";
import net from "net";
import { spawn, ChildProcess } from "child_process";

autoUpdater.logger = log;
(log as any).transports.file.level = "info";

function stripHtml(html: string): string {
  return html
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n)))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function releaseNotesDetail(info: UpdateInfo): string {
  const notes = info.releaseNotes;
  if (!notes) return "";
  if (typeof notes === "string") return `\n\nWhat's new:\n${stripHtml(notes)}`;
  if (Array.isArray(notes) && notes.length > 0) {
    const latest = notes[0] as { version?: string; note?: string };
    return `\n\nWhat's new in ${latest.version ?? info.version}:\n${stripHtml(latest.note ?? "")}`;
  }
  return "";
}

process.title = "ShakesScriptScissors";

// Only this computer can reach the server. The window opens it as "localhost"
// all the same: saved projects belong to http://localhost:47321, and would seem
// lost under any other address.
const HOST = "127.0.0.1";
const PORT = 47321;
const APP_URL = `http://localhost:${PORT}`;
const isDev = !app.isPackaged;
// Code under development must not open the projects saved in the installed app.
if (isDev) app.setPath("userData", `${app.getPath("userData")}-dev`);

let mainWindow: BrowserWindow | null = null;
let nextProcess: ChildProcess | null = null;
/** "Restart now" was chosen for an update: install it as soon as the window has closed */
let installOnClose = false;

function setupAutoUpdater() {
  const isMac = process.platform === "darwin";

  // macOS: Squirrel.Mac rejects unsigned apps, so we can't auto-install.
  // Instead, notify and send the user to the releases page.
  autoUpdater.autoDownload = !isMac;
  autoUpdater.autoInstallOnAppQuit = !isMac;

  autoUpdater.on("error", (err) => {
    console.error("[updater] error:", err.message);
  });

  autoUpdater.on("checking-for-update", () => {
    log.info("[updater] checking for update");
  });

  autoUpdater.on("update-not-available", () => {
    log.info("[updater] up to date");
  });

  if (isMac) {
    autoUpdater.on("update-available", (info: UpdateInfo) => {
      if (!mainWindow) return;
      dialog
        .showMessageBox(mainWindow, {
          type: "info",
          title: "Update available",
          message: `Version ${info.version} is available.`,
          detail: `Download the latest version from GitHub to update.${releaseNotesDetail(info)}`,
          buttons: ["Download", "Later"],
          defaultId: 0,
          cancelId: 1,
        })
        .then(({ response }) => {
          if (response === 0)
            shell.openExternal(
              "https://github.com/terryago11/shakes-script-scissors/releases/latest"
            );
        });
    });
  } else {
    autoUpdater.on("download-progress", ({ percent }: { percent: number }) => {
      if (mainWindow) {
        mainWindow.setTitle(
          `ShakesScriptScissors — Downloading update ${Math.round(percent)}%`
        );
      }
    });

    autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
      if (!mainWindow) return;
      mainWindow.setTitle("ShakesScriptScissors");
      dialog
        .showMessageBox(mainWindow, {
          type: "info",
          title: "Update ready",
          message: `Version ${info.version} downloaded. Restart to install?`,
          detail: `The update will be applied on restart.${releaseNotesDetail(info)}`,
          buttons: ["Restart now", "Later"],
          defaultId: 0,
          cancelId: 1,
        })
        .then(({ response }) => {
          if (response !== 0) return;
          installOnClose = true;
          mainWindow?.close();
        });
    });
  }

  autoUpdater.checkForUpdates().catch((err) => {
    console.error("[updater] checkForUpdates failed:", err.message);
  });
}

/** The bundled server ends the whole app without a word if its port is taken, so look first. */
function portIsFree(): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(PORT, HOST, () => probe.close(() => resolve(true)));
  });
}

function waitForServer(retries = 60): Promise<void> {
  return new Promise((resolve, reject) => {
    const attempt = (n: number) => {
      const req = http.get({ host: HOST, port: PORT }, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (n <= 0) return reject(new Error("The app's built-in server did not start. Try opening the app again."));
        setTimeout(() => attempt(n - 1), 500);
      });
      req.end();
    };
    attempt(retries);
  });
}

function startProductionServer() {
  const standaloneDir = path.join(process.resourcesPath, "standalone");
  process.env.PORT = String(PORT);
  process.env.HOSTNAME = HOST; // some Linux systems set it to the computer's name
  process.env.AUTH_DISABLED = "true";
  // server.js uses __dirname to locate .next/static and public; chdir so
  // relative paths inside it resolve correctly.
  process.chdir(standaloneDir);
  // Requiring server.js starts an HTTP server in this same Node.js process.
  require(path.join(standaloneDir, "server.js"));
}

function startDevServer() {
  const appRoot = path.join(__dirname, "..");
  const nextBin = path.join(appRoot, "node_modules", ".bin", "next");
  nextProcess = spawn(nextBin, ["dev", "-H", HOST, "-p", String(PORT)], {
    cwd: appRoot,
    env: { ...process.env, AUTH_DISABLED: "true" },
    stdio: "pipe",
  });
  nextProcess.stdout?.pipe(process.stdout);
  nextProcess.stderr?.pipe(process.stderr);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: "ShakesScriptScissors",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Open <a target="_blank"> links in the system browser, not in Electron.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // The page asks before it goes while something in it is not saved. A browser shows that question
  // by itself; Electron does not, and the window would just stay open.
  mainWindow.webContents.on("will-prevent-unload", (event) => {
    const response = dialog.showMessageBoxSync(mainWindow!, {
      type: "warning",
      message: "Leave without saving?",
      detail: "Your latest changes are not saved yet. If you leave now, they will be lost.",
      buttons: ["Stay", "Leave"],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 1) event.preventDefault(); // let the page go
    else installOnClose = false;
  });

  mainWindow.loadURL(APP_URL);
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (installOnClose) autoUpdater.quitAndInstall();
  });
}

/** Bring the window to the front, or open it again if it was closed. */
function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

async function start() {
  try {
    if (!(await portIsFree())) {
      throw new Error(
        `Another program is using port ${PORT}. Close it or restart the computer, then open ShakesScriptScissors again.`
      );
    }
    if (isDev) {
      startDevServer();
    } else {
      startProductionServer();
    }
    await waitForServer();
  } catch (err) {
    console.error(err);
    dialog.showErrorBox(
      "ShakesScriptScissors could not start",
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
    return;
  }

  createWindow();
  // Not earlier: a click on the Dock icon during start-up would open a second window.
  app.on("activate", showWindow);
  app.on("second-instance", showWindow);
  if (!isDev) setupAutoUpdater();
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// Not "before-quit": the window can still ask to stay open then.
app.on("will-quit", () => {
  if (nextProcess) nextProcess.kill();
});

// The spelling checker would download dictionaries from Google (not on macOS, which has its own).
// This is for every session, because the updater has one of its own.
app.on("session-created", (created) => created.setSpellCheckerLanguages([]));

// Two copies of the app would share saved projects and overwrite each other's edits.
if (app.requestSingleInstanceLock()) {
  app.whenReady().then(start);
} else {
  app.quit();
}

# Setting Up ShakesScriptScissors

---

## Option A — Install the Desktop App (Recommended for most users)

No terminal required. Download the installer for your operating system from:

**→ [https://github.com/terryago11/shakes-script-scissors/releases/latest](https://github.com/terryago11/shakes-script-scissors/releases/latest)**

| Platform | File to download |
|----------|-----------------|
| macOS 13 or later, Apple Silicon (M1 or later) | `ShakesScriptScissors-<version>-arm64.dmg` |
| macOS 13 or later, Intel | `ShakesScriptScissors-<version>.dmg` |
| Windows | `ShakesScriptScissors-Setup-<version>.exe` |
| Linux | `ShakesScriptScissors-<version>.AppImage` |

**macOS:** Open the `.dmg`, drag the app to your Applications folder and open it. macOS blocks it the first time, because it is not code-signed. On macOS 15 or later, close the message, open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. On macOS 13 or 14, right-click the app and choose **Open**. You need to do this once for each version you install.

**Windows:** Run the `.exe` installer. If SmartScreen appears, click **More info → Run anyway** (one-time only).

**Linux** (untested): `chmod +x ShakesScriptScissors-*.AppImage` then run it. On Ubuntu 22.04 and later, first run `sudo apt install libfuse2`.

That's it — the app opens directly to the play selector. No password needed. Your projects auto-save in the app.

---

## Option B — Run from Source (developers / self-hosting)

> Use this option if you want to run the app in a browser, self-host it for a team, or contribute to development.

This guide is written for directors and dramaturgs who have never used a terminal or written a line of code. You don't need to understand what any of this means — just follow each step in order, copy and paste the commands exactly, and you'll have the app running in about 20 minutes.

If you get stuck, take a screenshot of your screen and send it to your developer. The most important thing to include is any red text in the terminal window — that's the error message. Or, you can also ask your favorite AI chatbot to help. Give it the link of this page, tell it where you got stuck and ask for easy to follow, step by step instructions.

---

### What you'll need

- A Mac (macOS) or Windows computer
- An internet connection
- About 20 minutes the first time

---

### macOS Setup

### Step 1 — Open the Terminal

The Terminal is a text-based control panel for your Mac. It lets you type instructions directly to the computer. You don't need to understand how it works — just think of it as a text message app for your Mac.

**To open it:**
1. Press **⌘ Cmd + Space** to open Spotlight Search
2. Type `Terminal`
3. Press **Enter**

A window opens with a prompt that looks something like `yourusername@MacBook ~ %`. This is normal. You're ready to type commands.

> **Tip:** You can make the text larger with **⌘ Cmd + =** if it's hard to read.

---

### Step 2 — Install Homebrew

Homebrew (https://brew.sh/) is a tool that lets you install other tools. It's the standard way to set things up on a Mac.

Paste this entire line into Terminal and press **Enter**:

```
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

**What to expect:**
- It will ask for your Mac password (the one you use to log in). As you type it, nothing appears on screen — that's normal and intentional. Just type it and press Enter.
- It will print a lot of text. This is normal. Wait for it to finish (it may take a few minutes).
- When it's done, you'll see your prompt again.

If it tells you to run one more command at the end (something starting with `echo` or `eval`), copy that command and run it too.

---

### Step 3 — Install nvm

nvm stands for "Node Version Manager". It manages the programming language (Node.js) that the app runs on.

Paste this into Terminal and press **Enter**:

```
brew install nvm
```

Then paste these three lines one at a time (press Enter after each):

```
mkdir -p ~/.nvm
```

```
echo 'export NVM_DIR="$HOME/.nvm"' >> ~/.zshrc
```

```
echo '. "$(brew --prefix)/opt/nvm/nvm.sh"' >> ~/.zshrc
```

Then close the Terminal window and open a new one (⌘ Cmd + Q, then open Terminal again from Spotlight). This makes the new settings take effect.

---

### Step 4 — Install Node.js

Node.js is the programming language the app runs on.

In your new Terminal window, paste this and press **Enter**:

```
nvm install 22
```

**What to expect:** It will download and install Node.js version 22. This takes about a minute. When it's done, you'll see your prompt again.

Check it worked by typing:

```
node --version
```

You should see something like `v22.24.0`. If you do, Node.js is installed correctly.

---

### Step 5 — Download the app

You need to get a copy of the app onto your computer.

**Option A — clone from GitHub (recommended):**

Paste this and press Enter:

```
git clone https://github.com/terryago11/shakes-script-scissors.git ~/shakes-script-scissors
```

**Option B — if your developer gave you a ZIP file:**

1. Unzip the file (double-click it)
2. Move the resulting folder to your home folder (the one that opens when you click the house icon in Finder)
3. Note the exact folder name — you'll need it in Step 6
4. Ask your developer to put the play texts in the ZIP file, and to send you a new one for each update. The commands that begin with `git` work only with Option A.

---

### Step 6 — Navigate to the app folder

"Navigating" in Terminal means telling it which folder to look inside. Paste this and press **Enter** (adjust the folder name if yours is different):

```
cd ~/shakes-script-scissors
```

Your prompt will now show the folder name. You're inside the app folder.

---

### Step 7 — Install app dependencies

The app relies on hundreds of small software packages. This command downloads them all:

```
npm install
```

**What to expect:** A lot of text scrolls by. This is normal. It takes 1–3 minutes. When it's done, you'll see your prompt again.

Then download the Shakespeare play texts:

```
git submodule update --init
```

**What to expect:** It downloads about 15MB of data. You'll see some output and then your prompt again.

---

### Step 8 — Configure authentication

You need to create a small configuration file called `.env`. How much you need to do here depends on whether you're the only person who will use the app or whether it will be shared.

**If you're the only person who will use the app**, you can do without a password. Paste this and press Enter:

```
echo "AUTH_DISABLED=true" > .env
```

Then go straight to Step 9. Without a password, others on your network can open the app too, though they do not see your projects. To keep it to yourself, start it with `npm start -- -H localhost` instead of `npm start`.

**If you want a team password** (recommended if others on your network might access the app):

This protects the app so that anyone else on your network can't open it in their browser.

**First, choose a password** for your team to log in with. Four words that have nothing to do with each other or with your production are easy to remember and hard to guess (e.g. `kettlemarblefoxstair`). A play with a year is easy to guess. Use letters and numbers only: other characters can confuse the command below. Write it down somewhere safe.

**Generate your secret key** — paste this and press Enter:

```
openssl rand -base64 32
```

It prints a long string of random characters. Copy the entire output (click and drag to select, then ⌘ Cmd + C).

**Generate your password hash** — replace `yourpassword` below with the password you chose, then paste and press Enter:

```
node -e "const b=require('bcryptjs'); console.log(Buffer.from(b.hashSync('yourpassword',10)).toString('base64'))"
```

It prints a long string starting with `JDJ`. Copy the entire output.

**Create the `.env` file:**

A template is provided — copy it first, then open it to fill in your values:

```
cp .env.example .env
```

```
nano .env
```

A text editor opens inside Terminal. Find these two lines and paste the strings you copied above after the `=` signs:

```
SESSION_SECRET=paste_your_secret_key_here
AUTH_PASSWORD_HASH=paste_your_hash_here
```

> **Important:** No spaces around the `=` sign. No quotation marks. The hash should start with `JDJ`. A hash that starts with `$2` does not work in this file, because Next.js replaces everything after a `$` sign.

When you're done typing, press **Ctrl + X** (not ⌘ Cmd), then **Y**, then **Enter** to save and exit.

**To change the password later**, make a new hash *and* a new secret key with the two commands above, put both in `.env`, and start the app again. The new hash changes the password. The new key logs everyone out; without it, whoever is logged in stays so for up to 7 days.

---

### Step 9 — Start the app

Paste this and press Enter:

```
nvm use 22
```

**The first time, and after every update**, prepare the app. This takes about a minute:

```
npm run build
```

Then start it:

```
npm start
```

**What to expect:** After a few seconds you'll see something like:

```
▲ Next.js 16.x.x
- Local:         http://localhost:3000
- Network:       http://192.168.1.20:3000
```

Open your web browser and go to:

```
http://localhost:3000
```

You should see the ShakesScriptScissors login page. Enter the password you chose in Step 8. That's it — you're in.

**For the rest of your team:** as long as the app runs on your computer, people on the same network can open the `Network` address in their browser and log in with the same password. If your computer asks whether to allow incoming connections, click **Allow**.

> **Good to know:** Everyone's projects stay in their own browser, under the address they opened. Always use the same address, or your projects will seem to be missing. To work on the same cut, send each other the project file (`.sss.json`).

> **On the internet**, rather than your own network, run the app behind a server that provides HTTPS. See [SECURITY.md](../SECURITY.md). A web host that runs Node.js apps itself, such as Hostinger, usually asks for a start file: that is `app.js`. It serves what `npm run build` has made, so the host has to run that first, and again after every update. If the build stops with a message about `NODE_ENV`, remove that variable from the host's settings.

---

### Starting the app next time

You don't need to redo the setup. Each time you want to use the app:

1. Open Terminal
2. Type `cd ~/shakes-script-scissors` and press Enter
3. Type `nvm use 22` and press Enter
4. Type `npm start` and press Enter
5. Go to `http://localhost:3000` in your browser

To stop the app, click in the Terminal window and press **Ctrl + C**.

### Updating the app

Stop the app, then paste these commands one at a time in the app folder:

```
git pull
```

```
git submodule update --init
```

```
npm install
```

```
npm run build
```

Then start it as usual with `npm start`. Your projects are not affected.

---

---

### Windows Setup

### Step 1 — Open PowerShell as Administrator

PowerShell is the Windows equivalent of Terminal.

1. Click the **Start** menu (Windows icon in the bottom-left)
2. Type `PowerShell`
3. Right-click **Windows PowerShell** in the results
4. Click **Run as administrator**
5. Click **Yes** if Windows asks for permission

A blue window opens. You're ready.

---

### Step 2 — Install Git

Git is the tool that downloads the app and keeps it up to date.

1. Go to [https://git-scm.com/download/win](https://git-scm.com/download/win) in your browser
2. The download starts automatically — run the installer
3. Accept all the default settings (just click Next through every screen)
4. Click Finish when it's done

Close PowerShell and open a new one (repeat Step 1) so it recognises the new installation.

---

### Step 3 — Install nvm-windows

nvm-windows manages the programming language the app runs on.

1. Go to [https://github.com/coreybutler/nvm-windows/releases/latest](https://github.com/coreybutler/nvm-windows/releases/latest) in your browser
2. Download the file called `nvm-setup.exe`
3. Run the installer and accept all the default settings
4. Click Finish

Close PowerShell and open a new one as Administrator again.

---

### Step 4 — Install Node.js

Paste this into PowerShell and press **Enter**:

```
nvm install 22
```

Then:

```
nvm use 22
```

Check it worked:

```
node --version
```

You should see something like `v22.24.0`.

---

### Step 5 — Download the app

**Option A — clone from GitHub (recommended):**

Paste this and press Enter:

```
git clone https://github.com/terryago11/shakes-script-scissors.git C:\shakes-script-scissors
```

**Option B — if your developer gave you a ZIP file:**

1. Unzip the file (right-click → Extract All)
2. Note the path to the folder (e.g. `C:\Users\YourName\shakes-script-scissors`)
3. Ask your developer to put the play texts in the ZIP file, and to send you a new one for each update. The commands that begin with `git` work only with Option A.

---

### Step 6 — Navigate to the app folder

```
cd C:\shakes-script-scissors
```

Adjust the path if yours is in a different location.

---

### Step 7 — Install app dependencies

```
npm install
```

Wait for it to finish (1–3 minutes), then:

```
git submodule update --init
```

---

### Step 8 — Set up your password

Without this step nobody can log in. If you are the only person who will use the app, you can do without a password: put the single line `AUTH_DISABLED=true` in the `.env` file described below, and go on with Step 9. Others on your network can then open the app too, though they do not see your projects. To keep it to yourself, start it with `npm start -- -H localhost`.

**Choose a password** for your team. Four words that have nothing to do with each other or with your production are easy to remember and hard to guess (e.g. `kettlemarblefoxstair`). A play with a year is easy to guess. Use letters and numbers only: other characters can confuse the command below. Write it down.

**Generate your secret key** — paste this and press Enter:

```
node -e "const crypto=require('crypto'); console.log(crypto.randomBytes(32).toString('base64'));"
```

Copy the output.

**Generate your password hash** — replace `yourpassword` with your chosen password:

```
node -e "const b=require('bcryptjs'); console.log(Buffer.from(b.hashSync('yourpassword',10)).toString('base64'))"
```

Copy the output (starts with `JDJ`).

**Create the `.env` file:**

A template is provided — copy it first, then open it to fill in your values:

```
copy .env.example .env
```

```
notepad .env
```

If Notepad asks whether to create a new file, click **Yes**.

Find these two lines and paste the values you copied after the `=` signs:

```
SESSION_SECRET=paste_your_secret_key_here
AUTH_PASSWORD_HASH=paste_your_hash_here
```

> **Important:** No spaces around the `=` sign. No quotation marks. The hash should start with `JDJ`.

Save the file (**Ctrl + S**) and close Notepad.

---

### Step 9 — Start the app

**The first time, and after every update**, prepare the app. This takes about a minute:

```
npm run build
```

Then start it:

```
npm start
```

**What to expect:** After a few seconds you'll see something like:

```
▲ Next.js 16.x.x
- Local:         http://localhost:3000
- Network:       http://192.168.1.20:3000
```

Open your browser and go to `http://localhost:3000`. Log in with your password.

For the rest of your team, see the notes at the end of [Step 9 for macOS](#step-9--start-the-app).

---

### Starting the app next time

1. Open PowerShell as Administrator
2. `cd C:\shakes-script-scissors`
3. `npm start`
4. Go to `http://localhost:3000`

To stop the app: click in PowerShell and press **Ctrl + C**.

To update the app, use the commands under [Updating the app](#updating-the-app).

---

---

## Troubleshooting

| Problem | What to try |
|---------|-------------|
| `command not found: npm` or `npm is not recognized` | The nvm setup didn't load. Close Terminal/PowerShell, open a new one, and try again. On macOS, also try `nvm use 22`. If it says `command not found: nvm`, do Step 3 again. |
| `Failed to start server` and `address already in use` | Something else is using port 3000, perhaps the app itself in another window. Close it, or try `npm start -- --port 3001` and go to `http://localhost:3001` instead. Projects made at one address do not show at the other. |
| `running scripts is disabled on this system` (Windows) | Type `npm.cmd` instead of `npm` in every command, for example `npm.cmd install`. |
| `Your local changes to the following files would be overwritten by merge: next-env.d.ts` | Run `git checkout next-env.d.ts`, then `git pull` again. The app writes to this file by itself; nothing of yours is in it. |
| The login page says "The password is not set up correctly on the server" | The `.env` file is missing, or `SESSION_SECRET` or `AUTH_PASSWORD_HASH` in it is empty or wrong. `SESSION_SECRET` needs at least 32 characters. Do Step 8 again, then restart the app. |
| `Could not find a production build` | Run `npm run build`, then `npm start` again. |
| `Cannot find module` | Dependencies aren't installed. Run `npm install` again from inside the app folder. |
| Plays open only with an internet connection, or not at all | The play texts are missing on your computer. Run `git submodule update --init` from inside the app folder. |
| The login page says "Invalid password" | The hash in `.env` belongs to another password. Make a new one with the command in Step 8: put your password in the place of `yourpassword`, keep the quotation marks, and use letters and numbers only. Restart the app after any change to `.env`. |
| "Too many attempts" on the login page | After 10 wrong passwords the app waits 15 minutes. Restarting the app also clears this. |
| "Too many people are signing in" on the login page | Someone may be trying out passwords. Browsers that have logged in before are not affected; with a new one, try again later. |
| The page is blank or shows a 404 error | Make sure the app is still running in your terminal. If it stopped, start it again with `npm start`. |
| The app was working yesterday but not today | Open Terminal/PowerShell, `cd` to the app folder, and run `npm start` again — the app doesn't run in the background when you close the terminal. |

---

## Asking for help

If you get stuck, take a screenshot of your terminal and send it to your developer. **The red text is the most important part** — that's the error message that tells them what went wrong. Include what step you were on.

You can also take a screenshot of your whole screen so they can see exactly what you're seeing.

You can also copy a link to this setup page and paste into your favorite AI chatbot. Tell it where you got stuck and ask for easy, step by step instructions.

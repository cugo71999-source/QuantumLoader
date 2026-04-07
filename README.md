# SteamLoader — Professional License Key Desktop App
## Complete Setup & Operation Guide

---

## TABLE OF CONTENTS

1. [What Is SteamLoader?](#1-what-is-steamloader)
2. [Requirements](#2-requirements)
3. [Installation — Step by Step](#3-installation--step-by-step)
4. [Running the App](#4-running-the-app)
5. [How the License Key System Works](#5-how-the-license-key-system-works)
6. [How HWID Binding Works](#6-how-hwid-binding-works)
7. [Managing License Keys](#7-managing-license-keys)
8. [Managing Steam Accounts](#8-managing-steam-accounts)
9. [Using the App (User Guide)](#9-using-the-app-user-guide)
10. [Building the .exe (Windows Installer)](#10-building-the-exe-windows-installer)
11. [File Structure Explained](#11-file-structure-explained)
12. [Troubleshooting](#12-troubleshooting)
13. [Security Notes](#13-security-notes)

---

## 1. What Is SteamLoader?

SteamLoader is a professional desktop application built with Electron (Node.js) that provides:

- **License Key Validation** — Users must enter a valid license key to access the app
- **HWID Binding** — Each key locks permanently to the first device that uses it
- **Steam Account Manager** — Store, view, copy, and manage Steam account credentials
- **Beautiful Dark UI** — Discord/Steam-inspired glassmorphism design
- **Tabbed Navigation** — Generator, Instructions, and Settings tabs
- **Local Backend API** — Express.js server runs locally inside the app for secure key validation

---

## 2. Requirements

Before you start, make sure you have these installed on your computer:

### Node.js (REQUIRED)
- Download from: https://nodejs.org/
- Click the **LTS** (recommended) version — NOT the "Current" version
- During install, check the box that says "Add to PATH"
- Minimum version: Node.js 18 or newer

### To verify Node.js is installed:
1. Open **Command Prompt** (press Windows key, type `cmd`, press Enter)
2. Type: `node --version`
3. You should see something like: `v20.11.0`
4. Also type: `npm --version`
5. You should see something like: `10.2.4`

---

## 3. Installation — Step by Step

### Step 1: Extract the ZIP file
1. Right-click the `SteamLoader.zip` file
2. Click **"Extract All..."**
3. Choose a location (e.g., your Desktop or `C:\SteamLoader`)
4. Click **Extract**

### Step 2: Open the folder
1. Open the extracted folder — it should be called `electron-loader` (or similar)
2. You should see files like: `main.js`, `package.json`, `README.md`, and folders like `src/`, `data/`

### Step 3: Open Command Prompt in the folder
**Method A (Easiest):**
1. Hold **Shift** and right-click inside the folder (not on a file)
2. Click **"Open PowerShell window here"** or **"Open Command window here"**

**Method B:**
1. Click on the address bar at the top of the folder window
2. Type `cmd` and press Enter

### Step 4: Install dependencies
In the Command Prompt/PowerShell window, type exactly:
```
npm install
```
Then press **Enter**.

Wait for it to finish — this downloads all required packages. You will see a lot of text scrolling. When it stops and shows a prompt again, it's done. This can take 1–3 minutes depending on your internet speed.

**Do NOT close the window while it's installing.**

---

## 4. Running the App

After installation is complete, you have two ways to run it:

### Method 1: Double-click (Windows)
- Find the file `start.bat` in the folder and double-click it

### Method 2: Command Prompt
In the same Command Prompt window from Step 3, type:
```
npm start
```
Press **Enter**. The app will launch.

**What you will see:**
1. A loading splash screen appears briefly (2 seconds)
2. The main login screen appears
3. Enter your license key and click **Activate License**

---

## 5. How the License Key System Works

### For the User (Activating)
1. Open the app — you will see the login screen with a key input box
2. Your **Device ID** (HWID) is shown at the bottom of the login card — this is your unique device fingerprint
3. Type or paste your license key (format: `STEAM-XXXX-XXXX-XXXX-XXXX`)
4. Click **Activate License**
5. The app contacts the local backend server to validate the key
6. If valid: you are logged in and the main dashboard appears
7. If invalid: an error message appears (e.g., "Invalid license key" or "Already in use")

### What happens behind the scenes
- The app generates your HWID from your computer's MAC address, CPU model, and hostname, then SHA-256 hashes it
- When you validate a key, the key + your HWID are sent to the local Express.js server (port 3847)
- The server checks `data/keys.json` for a matching key
- If the key has no HWID bound: it binds to your HWID and issues a JWT session token
- If the key already has an HWID that matches yours: login succeeds
- If the key has an HWID that does NOT match yours: login is rejected with "Already in use"
- Rate limiting: max 10 login attempts per 15 minutes (prevents brute force)

---

## 6. How HWID Binding Works

**HWID** = Hardware ID — a unique fingerprint of your computer.

SteamLoader generates the HWID by combining:
- Your network adapter's MAC address
- Your CPU model name
- Your computer's hostname

These are hashed together with SHA-256 to produce a long hex string like:
`a3f8c921be4d7e20f91c4a5b6d8e3f19a2b4c6d8e0f2a4b6c8d0e2f4a6b8c0`

### First use of a key
- User A enters key `STEAM-AAAA-BBBB-CCCC-2222` on their PC
- The key has no HWID bound yet
- The system saves User A's HWID to that key in `data/keys.json`
- User A can now always log in with this key on this PC

### Second user tries the same key
- User B enters key `STEAM-AAAA-BBBB-CCCC-2222` on their different PC
- User B's HWID doesn't match User A's HWID
- The system rejects login with: **"Already in use. This key is bound to another device."**

### Resetting HWID (Admin only)
If a legitimate user gets a new computer, an admin must reset the key's HWID binding.
See **Section 7** for how to do this.

---

## 7. Managing License Keys

Keys are stored in `data/keys.json` in the app folder. This is a simple JSON file you can edit with any text editor (Notepad, VS Code, etc.).

### Key file format:
```json
[
  {
    "key": "STEAM-XXXX-YYYY-ZZZZ-1111",
    "hwid": null,
    "usedAt": null,
    "active": true
  }
]
```

**Field explanations:**
| Field | Meaning |
|-------|---------|
| `key` | The license key string (uppercase, any format you want) |
| `hwid` | SHA-256 HWID of the bound device, or `null` if not yet used |
| `usedAt` | ISO timestamp of when the key was first activated, or `null` |
| `active` | `true` = key works, `false` = key is deactivated |

### Adding a new key (3 methods):

**Method 1: Edit keys.json directly**
1. Open `data/keys.json` in Notepad
2. Add a new entry following the format above
3. Save the file
4. The key works immediately (no restart needed)

Example — adding a new key:
```json
[
  {
    "key": "STEAM-XXXX-YYYY-ZZZZ-1111",
    "hwid": null,
    "usedAt": null,
    "active": true
  },
  {
    "key": "STEAM-NEW1-KEY2-HERE-9999",
    "hwid": null,
    "usedAt": null,
    "active": true
  }
]
```

**Method 2: Via the Settings tab in the app**
1. Log in to the app with any valid key
2. Go to the **Settings** tab
3. Under "Key Management (Admin)", type the new key in "Add New Key"
4. Click **Add**

**Method 3: Run a script**
You can also write a short Node.js script to automate key generation.

### Deleting a key:
**In the app:** Settings tab → "Delete Key" section → enter the key → click Delete

**Manually:** Open `data/keys.json`, find the entry, delete those 5-6 lines (the full `{ }` block), save.

### Resetting an HWID binding:
**In the app:** Settings tab → "Reset HWID for Key" → enter the key → click Reset

**Manually:** Open `data/keys.json`, find the key entry, change `"hwid"` to `null` and `"usedAt"` to `null`, save.

### Deactivating a key (without deleting):
Open `data/keys.json`, find the key, change `"active": true` to `"active": false`, save.

---

## 8. Managing Steam Accounts

Steam accounts are stored in `data/accounts.json`.

### Account file format:
```json
[
  {
    "username": "steam_username",
    "password": "Password123!",
    "email": "user@email.com",
    "notes": "CS2 account, Level 15",
    "addedAt": "2024-01-01T00:00:00.000Z"
  }
]
```

### Adding accounts:

**Method 1: Via the app (recommended)**
1. Log in → go to **Generator** tab
2. Click **Add Account** button
3. Fill in: Username (required), Password (required), Email, Notes
4. Click **Save Account**
5. Account appears in the table immediately

**Method 2: Edit accounts.json directly**
1. Open `data/accounts.json` in Notepad
2. Add a new entry following the JSON format
3. Save the file
4. Reload the Generator tab in the app (switch tabs and back)

### Deleting accounts:
**In the app:** Click the trash icon (🗑) next to any account in the Generator tab

**Manually:** Open `data/accounts.json`, remove the account's `{ }` block, save.

### Copying credentials:
- In the Generator tab, click the **copy icon** next to a password or the **U** button for username
- A notification confirms what was copied

### Searching accounts:
- Use the search bar in the Generator tab
- Searches username, email, and notes fields
- Updates in real-time as you type

---

## 9. Using the App (User Guide)

### Login Screen
- Enter your license key in the input box
- Your Device ID (hardware fingerprint) is shown at the bottom
- Click **Activate License** to log in
- Session persists until you click Logout (or close and reopen the app)

### Generator Tab
- View all Steam accounts in a table
- **Eye icon** = toggle password visibility
- **Copy icon** = copy password to clipboard
- **U button** = copy username to clipboard
- **Trash icon** = delete the account (asks for confirmation)
- **Add Account** button = open the add account form
- **Search bar** = filter accounts in real-time

### Instructions Tab
- Step-by-step guide on how to use the app
- Tips on HWID system, key management, and account usage
- Warning about key sharing

### Settings Tab
- View your license key info and HWID
- **Admin key management:**
  - Add new keys
  - Reset HWID binding on existing keys
  - Delete keys
- **Active Keys table** — shows all keys, their bound HWID (masked), and status

### Title Bar Controls
- **−** (minus) = minimize window
- **□** (square) = maximize/restore window
- **✕** (X) = close app

---

## 10. Building the .exe (Windows Installer)

To package the app into a distributable Windows `.exe`:

### Prerequisites for building:
1. Node.js installed (same as setup)
2. All npm dependencies installed (`npm install`)
3. Windows operating system

### Build steps:

**Step 1:** Open Command Prompt in the `electron-loader` folder (same as installation)

**Step 2:** Run the build command:
```
npm run build
```

**Step 3:** Wait for the build to complete (can take 3–10 minutes first time).

**Step 4:** Find your output:
- Look in the `dist/` folder that gets created
- You will find a file like `SteamLoader Setup 1.0.0.exe`
- This is your installer — you can send this to users

### What the installer does:
- Installs the app to the user's computer
- Creates a Start Menu shortcut
- Creates a Desktop shortcut
- Users can run it like any normal Windows program

### Note on the icon:
The build config references `assets/icon.ico`. If you don't have this file, either:
- Create/add an icon file at `assets/icon.ico`
- Or remove the `"icon"` line from `package.json` under `"win": {}`

---

## 11. File Structure Explained

```
electron-loader/
├── main.js              ← Electron main process (app window, IPC, backend launch)
├── preload.js           ← Bridge between frontend and Electron APIs (secure)
├── package.json         ← App config, dependencies, build settings
├── start.bat            ← Windows shortcut to start the app
│
├── data/
│   ├── keys.json        ← ALL LICENSE KEYS (add/delete/edit keys here!)
│   └── accounts.json    ← ALL STEAM ACCOUNTS stored here
│
├── src/
│   ├── backend/
│   │   └── server.js    ← Express.js API server (key validation, HWID, accounts)
│   │
│   └── frontend/
│       ├── index.html   ← Main app HTML
│       ├── splash.html  ← Loading splash screen
│       ├── styles.css   ← All styling (dark glassmorphism theme)
│       └── app.js       ← All frontend JavaScript logic
│
├── assets/
│   └── icon.ico         ← App icon (add your own .ico file here for the .exe)
│
└── README.md            ← This file
```

---

## 12. Troubleshooting

### "npm is not recognized as a command"
- Node.js is not installed, or not added to PATH
- Reinstall Node.js from https://nodejs.org/ and check "Add to PATH" during install
- Restart Command Prompt after installing

### "Cannot find module" error on startup
- Dependencies not installed
- Run `npm install` in the electron-loader folder

### App opens but shows blank white screen
- Backend server failed to start
- Make sure port 3847 is not blocked by firewall or used by another program
- Try: in Command Prompt, run `netstat -ano | findstr :3847` to check if something is using the port

### "Invalid license key" even with a correct key
- Make sure you're typing the key exactly as it appears in `data/keys.json`
- Keys are case-insensitive (the app converts to uppercase automatically)
- Check that the key's `"active"` field is `true` in `keys.json`
- Make sure `data/keys.json` is valid JSON (no trailing commas, proper brackets)

### "Already in use" error on your own computer
- Your key got bound to a different HWID (maybe you changed hardware, reinstalled Windows, or changed your network adapter)
- Reset the HWID: open `data/keys.json`, set `"hwid": null` and `"usedAt": null` for your key, save
- Try logging in again

### App crashes immediately
- Open Command Prompt, navigate to the folder, run `npm start`
- Look at the error messages printed in the console
- Usually this is a missing dependency (`npm install` again)

### Accounts not saving
- Make sure the `data/` folder exists and is not read-only
- Right-click the `data/` folder → Properties → make sure "Read-only" is NOT checked

### Build (.exe) fails
- Make sure you have at least 2GB of free disk space
- Run `npm install` again before building
- The `assets/icon.ico` file must exist, or remove the icon line from package.json

---

## 13. Security Notes

- **Keys are stored in plaintext** in `data/keys.json` — keep this file secure
- **Accounts are stored in plaintext** in `data/accounts.json` — this is by design for easy management
- **The JWT secret** is randomly generated each time the app starts — sessions expire after 24 hours
- **The backend** only accepts connections from `127.0.0.1` (localhost) — it is NOT exposed to the internet
- **Never share your `data/` folder** — it contains all your keys and accounts
- **Rate limiting** prevents brute-force key guessing (10 attempts per 15 minutes per IP)
- The HWID is hashed — the actual hardware details are never stored, only the hash

---

## Quick Reference

| Task | Where to do it |
|------|----------------|
| Add a key | `data/keys.json` or Settings tab → Add New Key |
| Delete a key | `data/keys.json` or Settings tab → Delete Key |
| Reset HWID | `data/keys.json` set hwid to null, or Settings tab → Reset HWID |
| Add an account | Generator tab → Add Account button |
| Delete an account | Generator tab → trash icon |
| Copy password | Generator tab → copy icon in Password column |
| Change HWID | Impossible — determined by your hardware |
| Build .exe | Run `npm run build` in Command Prompt |

---

*SteamLoader v1.0.0 — Professional Edition*

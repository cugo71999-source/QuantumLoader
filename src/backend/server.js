const express = require('express');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3847;

// ─── DATA PATHS ───────────────────────────────────────────────
// SL_DATA_DIR is passed explicitly from main.js (the Electron main process)
// so we always write to the correct folder regardless of how Node resolves
// __dirname inside a forked child process on different platforms.
const DATA_DIR    = process.env.SL_DATA_DIR || path.join(__dirname, '..', '..', 'data');
const KEYS_FILE   = path.join(DATA_DIR, 'keys.json');
const SECRET_FILE = path.join(DATA_DIR, '.jwt_secret');
const ADMIN_FILE  = path.join(DATA_DIR, 'admin.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
console.log('[SteamLoader] Data directory:', DATA_DIR);

// ─── STABLE JWT SECRET ────────────────────────────────────────
// Generated once, saved to disk so restarts don't invalidate tokens
let JWT_SECRET;
if (fs.existsSync(SECRET_FILE)) {
  JWT_SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
} else {
  JWT_SECRET = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, JWT_SECRET, { mode: 0o600 });
}

// ─── INITIALIZE ADMIN FILE ────────────────────────────────────
// The admin key unlocks the Admin Panel tab. It is stored separately
// from regular keys and is NOT subject to HWID binding or cooldowns.
if (!fs.existsSync(ADMIN_FILE)) {
  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ key: 'ADMIN-9256-3184-4281' }, null, 2));
}

function readAdmin() {
  try { return JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8')); }
  catch { return { key: '' }; }
}

function getAdminKey() {
  return (readAdmin().key || '').trim().toUpperCase();
}

// ─── INITIALIZE KEYS FILE ─────────────────────────────────────
if (!fs.existsSync(KEYS_FILE)) {
  const defaultKeys = [
    { key: 'STEAM-XXXX-YYYY-ZZZZ-1111', hwid: null, usedAt: null, active: true, expiresAt: null },
    { key: 'STEAM-AAAA-BBBB-CCCC-2222', hwid: null, usedAt: null, active: true, expiresAt: null },
    { key: 'STEAM-FREE-DEMO-KEY1-3333', hwid: null, usedAt: null, active: true, expiresAt: null }
  ];
  fs.writeFileSync(KEYS_FILE, JSON.stringify(defaultKeys, null, 2));
}

// ─── HELPERS ──────────────────────────────────────────────────
function readKeys() {
  try { return JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8')); }
  catch { return []; }
}

function writeKeys(keys) {
  const json = JSON.stringify(keys, null, 2);
  try {
    fs.writeFileSync(KEYS_FILE, json, { encoding: 'utf8', flag: 'w' });
    // Verify the write landed correctly
    const verify = fs.readFileSync(KEYS_FILE, 'utf8');
    if (verify !== json) throw new Error('Write verification failed — content mismatch');
  } catch (err) {
    console.error('[SteamLoader] CRITICAL: Failed to write keys.json:', err.message);
    console.error('[SteamLoader] Target path:', KEYS_FILE);
    throw err;
  }
}

// Purge & deactivate any expired keys (called on every key-read operation)
function pruneExpiredKeys(keys) {
  const now = Date.now();
  let changed = false;
  for (const k of keys) {
    if (k.expiresAt && new Date(k.expiresAt).getTime() <= now && k.active) {
      k.active = false;  // mark inactive so UI shows it expired
      changed = true;
    }
  }
  if (changed) writeKeys(keys);
  return keys;
}

// ─── MIDDLEWARE ───────────────────────────────────────────────
app.use(cors({ origin: '*' }));
app.use(express.json());

// Rate limit login: max 10 per 15 min per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many login attempts. Please wait 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

// JWT auth middleware
function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(authHeader.slice(7), JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
}

// ─── ROUTES ───────────────────────────────────────────────────

// POST /api/validate-key — validate license key + HWID binding
// Admin key bypasses all HWID/expiry checks and grants admin access.
app.post('/api/validate-key', loginLimiter, (req, res) => {
  const { key, hwid } = req.body;
  if (!key || !hwid) return res.status(400).json({ error: 'Key and HWID are required.' });

  const cleanKey  = key.trim().toUpperCase();
  const adminKey  = getAdminKey();

  // ── Admin key path ────────────────────────────────────────────
  if (adminKey && cleanKey === adminKey) {
    const token = jwt.sign({ key: cleanKey, hwid, isAdmin: true }, JWT_SECRET, { expiresIn: '7d' });
    return res.json({ success: true, token, isAdmin: true });
  }

  // ── Regular key path ──────────────────────────────────────────
  const keys  = pruneExpiredKeys(readKeys());
  const entry = keys.find(k => k.key.toUpperCase() === cleanKey);

  if (!entry) return res.status(403).json({ error: 'Invalid license key.' });
  if (!entry.active) {
    if (entry.expiresAt && new Date(entry.expiresAt).getTime() <= Date.now()) {
      return res.status(403).json({ error: 'This key has expired and is no longer valid.' });
    }
    return res.status(403).json({ error: 'This license key has been deactivated.' });
  }

  // Defensive expiry double-check
  if (entry.expiresAt && new Date(entry.expiresAt).getTime() <= Date.now()) {
    entry.active = false;
    writeKeys(keys);
    return res.status(403).json({ error: 'This key has expired and is no longer valid.' });
  }

  // HWID binding check
  if (entry.hwid && entry.hwid !== hwid) {
    return res.status(403).json({ error: 'Already in use. This key is bound to another device.' });
  }

  // Bind HWID on first use — return a clear error if the save fails
  if (!entry.hwid) {
    entry.hwid   = hwid;
    entry.usedAt = new Date().toISOString();
    try {
      writeKeys(keys);
    } catch (writeErr) {
      console.error('[SteamLoader] HWID bind failed for key', cleanKey, ':', writeErr.message);
      return res.status(500).json({ error: 'Server error: could not save HWID binding. Check data folder permissions.' });
    }
    console.log('[SteamLoader] Bound key', cleanKey, 'to HWID', hwid.substring(0, 12) + '...');
  }

  const token = jwt.sign({ key: cleanKey, hwid, isAdmin: false }, JWT_SECRET, { expiresIn: '7d' });
  return res.json({ success: true, token, isAdmin: false, expiresAt: entry.expiresAt });
});

// POST /api/admin/set-key — change the admin key (requires current admin auth)
app.post('/api/admin/set-key', requireAuth, (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin access required.' });
  const { newKey } = req.body;
  if (!newKey || newKey.trim().length < 8) {
    return res.status(400).json({ error: 'New admin key must be at least 8 characters.' });
  }
  const cleanNew = newKey.trim().toUpperCase();
  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ key: cleanNew }, null, 2));
  return res.json({ success: true, message: 'Admin key updated.' });
});

// Admin-only guard middleware
function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: 'Admin access required.' });
  next();
}

// GET /api/keys — list all keys (admin only)
app.get('/api/keys', requireAuth, requireAdmin, (req, res) => {
  const keys = pruneExpiredKeys(readKeys());
  const safe = keys.map(k => ({
    ...k,
    hwid: k.hwid ? k.hwid.substring(0, 10) + '...' : null
  }));
  return res.json({ keys: safe });
});

// POST /api/keys — add a new key (admin only)
app.post('/api/keys', requireAuth, requireAdmin, (req, res) => {
  const { key, expiresInDays } = req.body;
  if (!key) return res.status(400).json({ error: 'Key is required.' });

  const cleanKey = key.trim().toUpperCase();
  const keys = readKeys();
  if (keys.find(k => k.key.toUpperCase() === cleanKey)) {
    return res.status(409).json({ error: 'This key already exists.' });
  }

  let expiresAt = null;
  if (expiresInDays && Number(expiresInDays) > 0) {
    const d = new Date();
    d.setDate(d.getDate() + Number(expiresInDays));
    expiresAt = d.toISOString();
  }

  keys.push({ key: cleanKey, hwid: null, usedAt: null, active: true, expiresAt });
  try {
    writeKeys(keys);
    console.log('[SteamLoader] Added key:', cleanKey, expiresAt ? `(expires ${expiresAt})` : '(permanent)');
  } catch (err) {
    return res.status(500).json({ error: 'Server error: key could not be saved to disk. Check data folder permissions.' });
  }
  return res.json({ success: true, message: 'Key added and saved to disk.' });
});

// DELETE /api/keys/:key — permanently delete a key (admin only)
app.delete('/api/keys/:key', requireAuth, requireAdmin, (req, res) => {
  const target = decodeURIComponent(req.params.key).toUpperCase();
  let keys = readKeys();
  const before = keys.length;
  keys = keys.filter(k => k.key.toUpperCase() !== target);
  if (keys.length === before) return res.status(404).json({ error: 'Key not found.' });
  try {
    writeKeys(keys);
    console.log('[SteamLoader] Deleted key:', target);
  } catch (err) {
    return res.status(500).json({ error: 'Server error: deletion could not be saved to disk.' });
  }
  return res.json({ success: true, message: 'Key deleted.' });
});

// POST /api/keys/reset-hwid — reset HWID binding (admin only)
app.post('/api/keys/reset-hwid', requireAuth, requireAdmin, (req, res) => {
  const { key } = req.body;
  if (!key) return res.status(400).json({ error: 'Key is required.' });

  const cleanKey = key.trim().toUpperCase();
  const keys = readKeys();
  const entry = keys.find(k => k.key.toUpperCase() === cleanKey);
  if (!entry) return res.status(404).json({ error: 'Key not found.' });

  entry.hwid   = null;
  entry.usedAt = null;
  try {
    writeKeys(keys);
    console.log('[SteamLoader] Reset HWID for key:', cleanKey);
  } catch (err) {
    return res.status(500).json({ error: 'Server error: HWID reset could not be saved to disk.' });
  }
  return res.json({ success: true, message: 'HWID binding reset. The key can now be used on a new device.' });
});

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// ─── START ────────────────────────────────────────────────────
app.listen(PORT, '127.0.0.1', () => {
  console.log(`Backend running on port ${PORT}`);
  if (process.send) process.send('ready');
});

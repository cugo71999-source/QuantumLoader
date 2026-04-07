// ===== SteamLoader — Frontend Logic =====

let AUTH_TOKEN   = null;
let BACKEND_PORT = 3847;
let HWID         = '';
let CURRENT_KEY  = '';
let IS_ADMIN     = false;

const COOLDOWN_MS = 36 * 60 * 60 * 1000; // 36 hours

let cooldownInterval = null;

// Per-key localStorage namespacing — each license key gets its own timer + account
function keyHash(key) {
  // Simple deterministic hash of the key string for localStorage namespacing
  let h = 0;
  for (let i = 0; i < key.length; i++) { h = (Math.imul(31, h) + key.charCodeAt(i)) | 0; }
  return Math.abs(h).toString(36);
}
function cooldownStorageKey()  { return `sl_cd_${keyHash(CURRENT_KEY)}`; }
function accountStorageKey()   { return `sl_acc_${keyHash(CURRENT_KEY)}`; }

// ─── INIT ──────────────────────────────────────────────────────
async function init() {
  try {
    HWID         = await window.electronAPI.getHWID();
    BACKEND_PORT = await window.electronAPI.getBackendPort();
  } catch {
    HWID         = 'local-' + Math.random().toString(36).slice(2, 10);
    BACKEND_PORT = 3847;
  }

  const hwidEl = document.getElementById('hwid-value');
  if (hwidEl) { hwidEl.textContent = HWID.substring(0, 18) + '...'; hwidEl.title = HWID; }

  // Restore session if present
  const storedToken   = sessionStorage.getItem('sl_token');
  const storedKey     = sessionStorage.getItem('sl_key');
  const storedIsAdmin = sessionStorage.getItem('sl_is_admin') === 'true';
  if (storedToken && storedKey) {
    AUTH_TOKEN  = storedToken;
    CURRENT_KEY = storedKey;
    IS_ADMIN    = storedIsAdmin;
    showApp();
    return;
  }
  setupLoginHandlers();
}

function apiUrl(p) { return `http://127.0.0.1:${BACKEND_PORT}${p}`; }

// Centralised authenticated fetch — handles 401 by forcing logout
async function authFetch(url, opts = {}) {
  opts.headers = { ...opts.headers, Authorization: `Bearer ${AUTH_TOKEN}` };
  const res = await fetch(url, opts);
  if (res.status === 401) {
    // Token expired or invalid — force logout and show meaningful error
    forceLogout('Your session expired. Please log in again.');
    throw new Error('session_expired');
  }
  return res;
}

// ─── TITLE BAR ────────────────────────────────────────────────
function setupTitleBar() {
  document.getElementById('btn-minimize') ?.addEventListener('click', () => window.electronAPI.minimize());
  document.getElementById('btn-maximize') ?.addEventListener('click', () => window.electronAPI.maximize());
  document.getElementById('btn-close')    ?.addEventListener('click', () => window.electronAPI.close());
  document.getElementById('login-min')    ?.addEventListener('click', () => window.electronAPI.minimize());
  document.getElementById('login-close')  ?.addEventListener('click', () => window.electronAPI.close());
}

// ─── LOGIN ────────────────────────────────────────────────────
function setupLoginHandlers() {
  const keyInput = document.getElementById('key-input');
  const loginBtn = document.getElementById('login-btn');
  const btnText  = document.getElementById('login-btn-text');
  const spinner  = document.getElementById('login-spinner');
  const errorBox = document.getElementById('login-error');

  // Remove old event listeners by cloning
  const newBtn = loginBtn?.cloneNode(true);
  if (loginBtn && newBtn) loginBtn.replaceWith(newBtn);
  const newInput = keyInput?.cloneNode(true);
  if (keyInput && newInput) keyInput.replaceWith(newInput);

  const btn  = document.getElementById('login-btn');
  const inp  = document.getElementById('key-input');

  inp?.addEventListener('keydown', e => { if (e.key === 'Enter') btn?.click(); });
  inp?.addEventListener('input', () => {
    inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  });

  btn?.addEventListener('click', async () => {
    const key = inp?.value?.trim();
    if (!key) { showFieldError(errorBox, 'Please enter your license key.'); return; }

    if (btnText) btnText.style.display = 'none';
    spinner?.classList.remove('hidden');
    btn.disabled = true;
    errorBox?.classList.add('hidden');

    try {
      const res  = await fetch(apiUrl('/api/validate-key'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, hwid: HWID })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        AUTH_TOKEN  = data.token;
        CURRENT_KEY = key;
        IS_ADMIN    = data.isAdmin === true;
        sessionStorage.setItem('sl_token',    AUTH_TOKEN);
        sessionStorage.setItem('sl_key',      CURRENT_KEY);
        sessionStorage.setItem('sl_is_admin', IS_ADMIN ? 'true' : 'false');
        showApp();
      } else {
        showFieldError(errorBox, data.error || 'Invalid license key.');
      }
    } catch {
      showFieldError(errorBox, 'Cannot connect to the local server. Try restarting the app.');
    } finally {
      if (btnText) btnText.style.display = '';
      spinner?.classList.add('hidden');
      btn.disabled = false;
    }
  });
}

function showFieldError(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
}

// ─── SHOW APP ─────────────────────────────────────────────────
function showApp() {
  document.getElementById('login-screen')?.classList.replace('active', 'hidden');
  const appScreen = document.getElementById('app-screen');
  appScreen?.classList.remove('hidden');
  appScreen?.classList.add('active');

  // Show or hide the Admin Panel nav item
  const adminBtn = document.getElementById('nav-admin-btn');
  if (adminBtn) adminBtn.style.display = IS_ADMIN ? '' : 'none';

  setupTitleBar();
  setupTabs();
  setupLogout();
  setupGenerator();
  setupSettings();

  // Populate license info panel
  const settingsKey    = document.getElementById('settings-key');
  const settingsHwid   = document.getElementById('settings-hwid');
  const settingsStatus = document.getElementById('settings-status');
  if (settingsKey)    settingsKey.textContent  = IS_ADMIN ? 'ADMIN (master key)' : maskKey(CURRENT_KEY);
  if (settingsHwid)   { settingsHwid.textContent = HWID.substring(0, 22) + '...'; settingsHwid.title = HWID; }
  if (settingsStatus) {
    settingsStatus.textContent = IS_ADMIN ? 'Admin' : 'Active';
    settingsStatus.style.color = IS_ADMIN ? '#f59e0b' : '';
  }
}

function maskKey(key) {
  if (!key) return '—';
  const p = key.split('-');
  return p.length >= 4 ? p.map((s,i) => (i===0||i===p.length-1) ? s : '****').join('-') : key.slice(0,8)+'...'+key.slice(-4);
}

// Force logout (session expired, etc.)
function forceLogout(msg) {
  clearInterval(cooldownInterval);
  AUTH_TOKEN = null; CURRENT_KEY = ''; IS_ADMIN = false;
  sessionStorage.removeItem('sl_token');
  sessionStorage.removeItem('sl_key');
  sessionStorage.removeItem('sl_is_admin');

  document.getElementById('app-screen')?.classList.replace('active', 'hidden');
  const ls = document.getElementById('login-screen');
  ls?.classList.remove('hidden');
  ls?.classList.add('active');

  const ki = document.getElementById('key-input');
  if (ki) ki.value = '';
  if (msg) {
    const eb = document.getElementById('login-error');
    showFieldError(eb, msg);
  }
  setupLoginHandlers();
}

// ─── TABS ─────────────────────────────────────────────────────
function setupTabs() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => switchTab(item.dataset.tab));
  });
}

function switchTab(name) {
  document.querySelectorAll('.nav-item').forEach(n =>
    n.classList.toggle('active', n.dataset.tab === name)
  );
  document.querySelectorAll('.tab-panel').forEach(p => {
    const isActive = p.id === `tab-${name}`;
    p.classList.toggle('hidden', !isActive);
  });
  if (name === 'settings') loadKeys();
}

// ─── LOGOUT ───────────────────────────────────────────────────
function setupLogout() {
  const btn = document.getElementById('logout-btn');
  const newBtn = btn?.cloneNode(true);
  if (btn && newBtn) btn.replaceWith(newBtn);

  document.getElementById('logout-btn')?.addEventListener('click', () => {
    forceLogout(null);
  });
}

// ─── GENERATOR ────────────────────────────────────────────────
function setupGenerator() {
  const btn = document.getElementById('generate-btn');
  const newBtn = btn?.cloneNode(true);
  if (btn && newBtn) btn.replaceWith(newBtn);
  document.getElementById('generate-btn')?.addEventListener('click', handleGenerate);

  // Hide any stale result card first
  document.getElementById('gen-result')?.classList.add('hidden');

  // Load state for THIS key
  refreshGeneratorState();
}

function refreshGeneratorState() {
  const lastGenTime = parseInt(localStorage.getItem(cooldownStorageKey()) || '0', 10);
  const now         = Date.now();
  const elapsed     = now - lastGenTime;

  if (lastGenTime && elapsed < COOLDOWN_MS) {
    setGeneratorCooldown(lastGenTime);
  } else {
    setGeneratorReady();
  }
  // Always try to restore this key's last account
  restoreLastGenerated();
}

function setGeneratorReady() {
  clearInterval(cooldownInterval);
  const btn        = document.getElementById('generate-btn');
  const statusText = document.getElementById('gen-status-text');
  const statusSub  = document.getElementById('gen-status-sub');
  const cdWrap     = document.getElementById('cooldown-wrap');
  const dot        = document.getElementById('nav-dot-generator');
  const icon       = document.getElementById('gen-status-icon');

  if (btn) btn.disabled = false;
  statusText && (statusText.textContent = 'Ready to Generate');
  statusSub  && (statusSub.textContent  = 'Click the button below to generate a fresh Steam account.');
  cdWrap?.classList.add('hidden');
  dot?.classList.remove('hidden');

  if (icon) {
    icon.style.cssText = 'background:linear-gradient(135deg,rgba(34,197,94,0.15),rgba(34,197,94,0.07));border-color:rgba(34,197,94,0.3);box-shadow:0 0 22px rgba(34,197,94,0.2)';
    icon.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" stroke="#22c55e" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`;
  }
}

function setGeneratorCooldown(lastGenTime) {
  clearInterval(cooldownInterval);
  const btn        = document.getElementById('generate-btn');
  const statusText = document.getElementById('gen-status-text');
  const statusSub  = document.getElementById('gen-status-sub');
  const cdWrap     = document.getElementById('cooldown-wrap');
  const dot        = document.getElementById('nav-dot-generator');
  const icon       = document.getElementById('gen-status-icon');

  if (btn) btn.disabled = true;
  cdWrap?.classList.remove('hidden');
  dot?.classList.add('hidden');
  statusText && (statusText.textContent = 'Cooldown Active');
  statusSub  && (statusSub.textContent  = 'You must wait 36 hours between generations.');

  if (icon) {
    icon.style.cssText = 'background:linear-gradient(135deg,rgba(245,158,11,0.12),rgba(245,158,11,0.06));border-color:rgba(245,158,11,0.3);box-shadow:0 0 22px rgba(245,158,11,0.15)';
    icon.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="#f59e0b" stroke-width="1.8"/>
      <polyline points="12 6 12 12 16 14" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }

  function tick() {
    const remaining = COOLDOWN_MS - (Date.now() - lastGenTime);
    if (remaining <= 0) { clearInterval(cooldownInterval); setGeneratorReady(); return; }

    const totalSec = Math.ceil(remaining / 1000);
    const hh = String(Math.floor(totalSec / 3600)).padStart(2,'0');
    const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2,'0');
    const ss = String(totalSec % 60).padStart(2,'0');

    const hmsEl = document.getElementById('cooldown-hms');
    const cdH   = document.getElementById('cd-h');
    const cdM   = document.getElementById('cd-m');
    const cdS   = document.getElementById('cd-s');
    if (hmsEl) hmsEl.textContent = `${hh}:${mm}:${ss}`;
    if (cdH)   cdH.textContent   = hh;
    if (cdM)   cdM.textContent   = mm;
    if (cdS)   cdS.textContent   = ss;

    const bar = document.getElementById('cooldown-ring-bar');
    if (bar) {
      const progress = 1 - (remaining / COOLDOWN_MS);
      bar.style.strokeDashoffset = String(276.46 * (1 - progress));
    }
  }
  tick();
  cooldownInterval = setInterval(tick, 1000);
}

async function handleGenerate() {
  const lastGenTime = parseInt(localStorage.getItem(cooldownStorageKey()) || '0', 10);
  if (lastGenTime && Date.now() - lastGenTime < COOLDOWN_MS) return;

  const btn = document.getElementById('generate-btn');
  if (btn) btn.disabled = true;
  const btnContent = btn?.querySelector('.generate-btn-content');
  if (btnContent) btnContent.innerHTML = `<div class="btn-spinner"></div> Generating...`;

  await new Promise(r => setTimeout(r, 900));

  const account = generateSteamAccount();
  // Store per-key
  localStorage.setItem(accountStorageKey(), JSON.stringify(account));

  const now = Date.now();
  localStorage.setItem(cooldownStorageKey(), String(now));

  if (btnContent) btnContent.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" stroke="white" stroke-width="2" stroke-linejoin="round" fill="rgba(255,255,255,0.15)"/>
    </svg>
    Generate Account`;

  displayGeneratedAccount(account, false);
  setGeneratorCooldown(now);
  showToast('Account generated successfully!');
}

function restoreLastGenerated() {
  try {
    const raw = localStorage.getItem(accountStorageKey()); // per-key!
    if (!raw) return;
    displayGeneratedAccount(JSON.parse(raw), true);
  } catch {}
}

function displayGeneratedAccount(account, restored) {
  const resultEl = document.getElementById('gen-result');
  if (!resultEl) return;
  resultEl.classList.remove('hidden');

  const usernameEl = document.getElementById('gen-username');
  const passwordEl = document.getElementById('gen-password');
  const emailEl    = document.getElementById('gen-email');
  const emailPwEl  = document.getElementById('gen-email-password');
  const tsEl       = document.getElementById('gen-result-ts');

  if (usernameEl) usernameEl.textContent = account.username;
  if (emailEl)    emailEl.textContent    = account.email;
  if (tsEl)       tsEl.textContent       = restored ? ('Generated ' + formatTime(new Date(account.generatedAt || Date.now()))) : formatTime(new Date());

  if (passwordEl) {
    passwordEl.dataset.real = account.password;
    passwordEl.textContent  = '••••••••••••';
    passwordEl.classList.add('pw-hidden');
  }
  if (emailPwEl) {
    emailPwEl.dataset.real = account.emailPassword;
    emailPwEl.textContent  = '••••••••••••';
    emailPwEl.classList.add('pw-hidden');
  }
}

// ─── CREDENTIAL GENERATORS ────────────────────────────────────
const ADJECTIVES = ['dark','frost','neon','iron','swift','bold','night','void','storm','solar','blaze','echo','raven','cyan','jade','apex','prime','hyper','ultra','ghost'];
const NOUNS      = ['wolf','hawk','ninja','sniper','dragon','ghost','blade','storm','reaper','titan','phantom','knight','viper','fury','eagle','cyber','dusk','nova','pixel'];
const DOMAINS    = ['gmail.com','outlook.com','yahoo.com','proton.me','hotmail.com','icloud.com'];

function rand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randNum(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

function generateSteamAccount() {
  const username      = genUsername();
  const password      = genPassword();
  const email         = genEmail(username);
  const emailPassword = genPassword();
  return { username, password, email, emailPassword, generatedAt: Date.now() };
}

function genUsername() {
  const style = randNum(0, 2);
  if (style === 0) return `${rand(ADJECTIVES)}_${rand(NOUNS)}${randNum(10, 9999)}`;
  if (style === 1) return `${rand(NOUNS)}${rand(ADJECTIVES)}${randNum(10, 999)}`;
  return `${rand(ADJECTIVES)}${randNum(100, 9999)}`;
}

function genPassword() {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', L = 'abcdefghjkmnpqrstuvwxyz';
  const D = '23456789', S = '!@#$%^&*';
  let pw = U[randNum(0,U.length-1)] + U[randNum(0,U.length-1)]
         + L[randNum(0,L.length-1)] + L[randNum(0,L.length-1)]
         + D[randNum(0,D.length-1)] + D[randNum(0,D.length-1)]
         + S[randNum(0,S.length-1)];
  const all = U + L + D;
  while (pw.length < 14) pw += all[randNum(0, all.length-1)];
  return pw.split('').sort(() => Math.random() - 0.5).join('');
}

function genEmail(username) {
  const clean = username.replace(/[^a-z0-9]/gi,'').toLowerCase();
  return `${clean}${randNum(1,999)}@${rand(DOMAINS)}`;
}

// ─── PW TOGGLE ────────────────────────────────────────────────
function toggleGenPw(elId) {
  const el = document.getElementById(elId);
  if (!el?.dataset.real) return;
  const hidden = el.classList.contains('pw-hidden');
  el.textContent = hidden ? el.dataset.real : '••••••••••••';
  el.classList.toggle('pw-hidden', !hidden);
}

// ─── COPY HELPERS ─────────────────────────────────────────────
function copyGenField(elId, label) {
  const el = document.getElementById(elId);
  if (!el) return;
  const val = el.dataset.real || el.textContent;
  if (!val || val === '—') return;
  copyToClipboard(val);
  showToast(`${label} copied!`);
}

function copyAll() {
  const u  = document.getElementById('gen-username')?.textContent;
  const pw = document.getElementById('gen-password')?.dataset?.real;
  const e  = document.getElementById('gen-email')?.textContent;
  const ep = document.getElementById('gen-email-password')?.dataset?.real;
  if (!u || u === '—') return;
  copyToClipboard(`Steam Username: ${u}\nSteam Password: ${pw}\nEmail Address:  ${e}\nEmail Password: ${ep}`);
  showToast('All credentials copied!');
}

// ─── SETTINGS ─────────────────────────────────────────────────
function setupSettings() {
  document.getElementById('add-key-btn')        ?.addEventListener('click', () => addKey(false));
  document.getElementById('add-week-key-btn')   ?.addEventListener('click', () => addKey(true));
  document.getElementById('reset-hwid-btn')     ?.addEventListener('click', resetHwid);
  document.getElementById('delete-key-btn')     ?.addEventListener('click', deleteKey);
  document.getElementById('refresh-keys-btn')   ?.addEventListener('click', loadKeys);
  document.getElementById('change-admin-key-btn')?.addEventListener('click', changeAdminKey);
}

async function loadKeys() {
  const tbody = document.getElementById('keys-tbody');
  if (!tbody) return;
  try {
    const res  = await authFetch(apiUrl('/api/keys'));
    const data = await res.json();
    renderKeys(data.keys || []);
  } catch (e) {
    if (e.message !== 'session_expired') {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="5"><div class="empty-state">Failed to load keys</div></td></tr>`;
    }
  }
}

function renderKeys(keys) {
  const tbody = document.getElementById('keys-tbody');
  if (!tbody) return;
  if (!keys.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="5"><div class="empty-state">No keys found</div></td></tr>`;
    return;
  }
  const now = Date.now();
  tbody.innerHTML = keys.map(k => {
    const expired  = k.expiresAt && new Date(k.expiresAt).getTime() <= now;
    const expLabel = k.expiresAt
      ? (expired ? '<span class="badge" style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.22);color:#ef4444">Expired</span>'
                 : `<span class="badge badge-bound">${daysLeft(k.expiresAt)}d left</span>`)
      : '<span class="badge badge-free">Permanent</span>';
    const status = k.active && !expired
      ? '<span class="badge badge-active">Active</span>'
      : '<span class="badge" style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.22);color:#ef4444">Inactive</span>';
    return `<tr>
      <td style="font-family:var(--mono);font-size:12px;color:var(--text-1)">${escHtml(k.key)}</td>
      <td>${k.hwid ? `<span class="badge badge-bound">Bound</span>` : '<span class="badge badge-free">Free</span>'}</td>
      <td>${expLabel}</td>
      <td style="font-size:11px;color:var(--text-3)">${k.usedAt ? new Date(k.usedAt).toLocaleDateString() : '—'}</td>
      <td>${status}</td>
    </tr>`;
  }).join('');
}

function daysLeft(isoDate) {
  return Math.max(0, Math.ceil((new Date(isoDate).getTime() - Date.now()) / 86400000));
}

async function addKey(weekExpiry) {
  const input  = document.getElementById('new-key-input');
  const key    = input?.value?.trim().toUpperCase();
  const msgEl  = document.getElementById('settings-msg');
  const errEl  = document.getElementById('settings-err');
  clearMsg(msgEl, errEl);
  if (!key) { showError(errEl, 'Enter a key to add.'); return; }

  const body = weekExpiry ? { key, expiresInDays: 7 } : { key };

  try {
    const res  = await authFetch(apiUrl('/api/keys'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (res.ok) {
      showSuccess(msgEl, weekExpiry ? 'Key added — expires in 7 days.' : 'Key added (permanent).');
      if (input) input.value = '';
      loadKeys();
    } else {
      showError(errEl, data.error || 'Failed to add key.');
    }
  } catch (e) { if (e.message !== 'session_expired') showError(errEl, 'Server error.'); }
}

async function resetHwid() {
  const input = document.getElementById('reset-key-input');
  const key   = input?.value?.trim().toUpperCase();
  const msgEl = document.getElementById('settings-msg');
  const errEl = document.getElementById('settings-err');
  clearMsg(msgEl, errEl);
  if (!key) { showError(errEl, 'Enter a key to reset.'); return; }
  if (!confirm(`Reset HWID binding for "${key}"?\n\nThe key will be free to use on a new device.`)) return;

  try {
    const res  = await authFetch(apiUrl('/api/keys/reset-hwid'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key })
    });
    const data = await res.json();
    if (res.ok) {
      showSuccess(msgEl, `HWID reset for "${key}". It can now be used on a new device.`);
      if (input) input.value = '';
      loadKeys();
    } else {
      showError(errEl, data.error || 'Failed to reset HWID.');
    }
  } catch (e) { if (e.message !== 'session_expired') showError(errEl, 'Server error.'); }
}

async function deleteKey() {
  const input = document.getElementById('delete-key-input');
  const key   = input?.value?.trim().toUpperCase();
  const msgEl = document.getElementById('settings-msg');
  const errEl = document.getElementById('settings-err');
  clearMsg(msgEl, errEl);
  if (!key) { showError(errEl, 'Enter a key to delete.'); return; }
  if (!confirm(`Permanently delete key "${key}"?\n\nThis cannot be undone.`)) return;

  try {
    const res  = await authFetch(apiUrl(`/api/keys/${encodeURIComponent(key)}`), { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showSuccess(msgEl, 'Key permanently deleted.');
      if (input) input.value = '';
      loadKeys();
    } else {
      showError(errEl, data.error || 'Failed to delete key.');
    }
  } catch (e) { if (e.message !== 'session_expired') showError(errEl, 'Server error.'); }
}

async function changeAdminKey() {
  const input  = document.getElementById('new-admin-key-input');
  const newKey = input?.value?.trim().toUpperCase();
  const msgEl  = document.getElementById('admin-key-msg');
  const errEl  = document.getElementById('admin-key-err');
  clearMsg(msgEl, errEl);

  if (!newKey || newKey.length < 8) {
    showError(errEl, 'Admin key must be at least 8 characters.'); return;
  }
  if (!confirm(`Change the admin key to "${newKey}"?\n\nYou will need to use this new key to access the Admin Panel in the future.`)) return;

  try {
    const res  = await authFetch(apiUrl('/api/admin/set-key'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newKey })
    });
    const data = await res.json();
    if (res.ok) {
      showSuccess(msgEl, 'Admin key updated. Sign out and use the new key to log back in as admin.');
      if (input) input.value = '';
    } else {
      showError(errEl, data.error || 'Failed to update admin key.');
    }
  } catch (e) { if (e.message !== 'session_expired') showError(errEl, 'Server error.'); }
}

// ─── UTILS ────────────────────────────────────────────────────
function clearMsg(m, e) { m?.classList.add('hidden'); e?.classList.add('hidden'); }
function showError(el, msg) { if (!el) return; el.textContent = msg; el.classList.remove('hidden'); }
function showSuccess(el, msg) { if (!el) return; el.textContent = msg; el.classList.remove('hidden'); }

function copyToClipboard(text) {
  navigator.clipboard?.writeText(text).catch(() => fallbackCopy(text)) ?? fallbackCopy(text);
}
function fallbackCopy(text) {
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
}

function formatTime(date) {
  return date.toLocaleString(undefined, { hour12:true, hour:'numeric', minute:'2-digit', month:'short', day:'numeric' });
}

let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  const m = document.getElementById('toast-msg');
  if (!t || !m) return;
  m.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
}

function escHtml(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}

// Globals for inline onclick
window.toggleGenPw  = toggleGenPw;
window.copyGenField = copyGenField;
window.copyAll      = copyAll;

// ─── BOOT ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => { setupTitleBar(); init(); });

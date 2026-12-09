import express from 'express';
import http from 'http';
import { createServer as createViteServer } from 'vite';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '25mb' }));

// Never cache API responses across browsers/proxies
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://ztqwyutqsuslkpsmtbkt.supabase.co';
const supabaseAnonKey =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp0cXd5dXRxc3VzbGtwc210Ymt0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzMTQ4ODUsImV4cCI6MjEwNzg5MDg4NX0.wjVFJvj4SEEcjSR27HhknxV34gQ1DA-tWGNwlsxFya8';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

const OFFICER_PERMISSIONS_META_KEY = 'officer_permissions';
const OFFICER_CREDENTIALS_META_KEY = 'officer_credentials';
const COOW_DAILY_META_KEY = 'coow_daily_pass';
const COOW_DAILY_USER_ID = 'usr-coow-daily';
const COOW_DAILY_TTL_MS = 24 * 60 * 60 * 1000;
const ANNOUNCEMENT_TTL_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'fleetsync_session';
const SENSITIVE_META_KEYS = new Set([OFFICER_CREDENTIALS_META_KEY, COOW_DAILY_META_KEY]);

const COOW_DAILY_PERMISSIONS = {
  canAddCalendarEvents: false,
  canUploadMemos: false,
  canPostAnnouncements: true,
  canEditDuties: false,
  canEditDailyActivities: true,
  canConductMustering: false,
};

interface CoowDailyPass {
  id: string;
  username: string;
  password: string;
  createdAt: string;
  expiresAt: string;
}

function hashPassword(password: string): string {
  const saltBytes = crypto.randomBytes(16);
  const saltHex = saltBytes.toString('hex');
  const hashHex = crypto
    .pbkdf2Sync(password, saltBytes, PBKDF2_ITERATIONS, 32, 'sha256')
    .toString('hex');
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    return false;
  }
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!iterations || !saltHex || !expectedHex) return false;

  try {
    const saltBytes = Buffer.from(saltHex, 'hex');
    const derived = crypto.pbkdf2Sync(password, saltBytes, iterations, 32, 'sha256');
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function getOfficerPermissionsMap(): Promise<Record<string, any>> {
  try {
    const { data, error } = await supabase
      .from('board_meta')
      .select('value')
      .eq('key', OFFICER_PERMISSIONS_META_KEY)
      .maybeSingle();
    if (!error && data?.value && typeof data.value === 'object') {
      return data.value as Record<string, any>;
    }
  } catch (err) {
    console.warn('Could not fetch officer_permissions from board_meta:', err);
  }
  return {};
}

async function saveOfficerPermissionsToMeta(officerId: string, permissions: any): Promise<void> {
  if (!officerId || permissions === undefined) return;
  const currentMap = await getOfficerPermissionsMap();
  const nextMap = { ...currentMap, [officerId]: permissions };
  await supabase.from('board_meta').upsert(
    [
      {
        key: OFFICER_PERMISSIONS_META_KEY,
        value: nextMap,
        updated_at: new Date().toISOString(),
      },
    ],
    { onConflict: 'key' }
  );
}

async function deleteOfficerPermissionsFromMeta(officerId: string): Promise<void> {
  if (!officerId) return;
  const currentMap = await getOfficerPermissionsMap();
  if (officerId in currentMap) {
    const nextMap = { ...currentMap };
    delete nextMap[officerId];
    await supabase.from('board_meta').upsert(
      [
        {
          key: OFFICER_PERMISSIONS_META_KEY,
          value: nextMap,
          updated_at: new Date().toISOString(),
        },
      ],
      { onConflict: 'key' }
    );
  }
}

async function getOfficerCredentialsMap(): Promise<Record<string, string>> {
  try {
    const { data, error } = await supabase
      .from('board_meta')
      .select('value')
      .eq('key', OFFICER_CREDENTIALS_META_KEY)
      .maybeSingle();
    if (!error && data?.value && typeof data.value === 'object') {
      return data.value as Record<string, string>;
    }
  } catch (err) {
    console.warn('Could not fetch officer_credentials from board_meta:', err);
  }
  return {};
}

async function saveOfficerCredentialToMeta(officerId: string, passwordHash: string): Promise<void> {
  if (!officerId || !passwordHash) return;
  const currentMap = await getOfficerCredentialsMap();
  const nextMap = { ...currentMap, [officerId]: passwordHash };
  const { error } = await supabase.from('board_meta').upsert(
    [
      {
        key: OFFICER_CREDENTIALS_META_KEY,
        value: nextMap,
        updated_at: new Date().toISOString(),
      },
    ],
    { onConflict: 'key' }
  );
  if (error) {
    throw new Error(error.message);
  }
}

async function deleteOfficerCredentialFromMeta(officerId: string): Promise<void> {
  if (!officerId) return;
  const currentMap = await getOfficerCredentialsMap();
  if (officerId in currentMap) {
    const nextMap = { ...currentMap };
    delete nextMap[officerId];
    await supabase.from('board_meta').upsert(
      [
        {
          key: OFFICER_CREDENTIALS_META_KEY,
          value: nextMap,
          updated_at: new Date().toISOString(),
        },
      ],
      { onConflict: 'key' }
    );
  }
}

function sanitizeOfficerRow(
  row: any,
  permissions?: any,
  hasPassword?: boolean,
  extra?: { expiresAt?: string }
): Record<string, any> {
  const { password_hash: _ph, password: _pw, ...safeRow } = row || {};
  const isTemp = safeRow.id === COOW_DAILY_USER_ID;
  return {
    ...safeRow,
    ...(isTemp
      ? {
          username: 'coow_daily_hidden',
          email: 'coow-daily@temporary.local',
          is_temporary: true,
          expires_at: extra?.expiresAt,
        }
      : {}),
    permissions: isTemp ? COOW_DAILY_PERMISSIONS : safeRow.permissions || permissions || undefined,
    has_password: Boolean(hasPassword),
  };
}

function issueSessionToken(uid: string, role: string, ttlMs = COOW_DAILY_TTL_MS): string {
  const payload = { uid, role, exp: Date.now() + ttlMs };
  const bodyB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sig}`;
}

function verifySessionToken(token: string): { uid: string; role: string; exp: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sig] = parts;
  if (!bodyB64 || !sig) return null;
  try {
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(bodyB64).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    return { uid: String(parsed.uid || ''), role: String(parsed.role || ''), exp: parsed.exp };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function getSessionFromRequest(req: express.Request): { uid: string; role: string; exp: number } | null {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    const bearer = verifySessionToken(authHeader.slice(7).trim());
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  }
  return null;
}

function verifyAdminRequest(req: express.Request): { uid: string; role: string; exp: number } | null {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') return null;
  return session;
}

function setSessionCookie(req: express.Request, res: express.Response, token: string, ttlMs: number): void {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const maxAge = Math.max(60, Math.floor(ttlMs / 1000));
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function generateCoowCredentials(): { username: string; password: string } {
  const username = `coow-${crypto.randomBytes(3).toString('hex')}`;
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';
  let password = '';
  for (let i = 0; i < 10; i++) {
    password += charset[crypto.randomInt(0, charset.length)];
  }
  return { username, password };
}

async function getCoowDailyPass(): Promise<CoowDailyPass | null> {
  try {
    const { data, error } = await supabase
      .from('board_meta')
      .select('value')
      .eq('key', COOW_DAILY_META_KEY)
      .maybeSingle();
    if (!error && data?.value && typeof data.value === 'object') {
      const val = data.value as any;
      if (val.username && val.password && val.expiresAt) {
        return {
          id: COOW_DAILY_USER_ID,
          username: String(val.username),
          password: String(val.password),
          createdAt: String(val.createdAt || new Date().toISOString()),
          expiresAt: String(val.expiresAt),
        };
      }
    }
  } catch (err) {
    console.warn('Could not fetch coow_daily_pass from board_meta:', err);
  }
  return null;
}

async function createOrRotateCoowDailyPass(): Promise<CoowDailyPass> {
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + COOW_DAILY_TTL_MS).toISOString();
  const { username, password } = generateCoowCredentials();
  const passwordHash = hashPassword(password);

  const pass: CoowDailyPass = {
    id: COOW_DAILY_USER_ID,
    username,
    password,
    createdAt,
    expiresAt,
  };

  const fullRow = {
    id: COOW_DAILY_USER_ID,
    email: 'coow-daily@temporary.local',
    title: 'COOW Daily',
    full_name: 'COOW Daily',
    username,
    role: 'fleet_officer',
    is_active: true,
    permissions: COOW_DAILY_PERMISSIONS,
    password_hash: passwordHash,
    created_at: createdAt,
  };
  const { permissions: _p, password_hash: _ph, ...coreRow } = fullRow;

  let upsertRes = await supabase.from('officers').upsert([fullRow], { onConflict: 'id' }).select();
  if (upsertRes.error && /column|schema cache/i.test(upsertRes.error.message)) {
    upsertRes = await supabase.from('officers').upsert([coreRow], { onConflict: 'id' }).select();
  }
  if (upsertRes.error) {
    throw new Error(upsertRes.error.message);
  }

  await Promise.all([
    saveOfficerPermissionsToMeta(COOW_DAILY_USER_ID, COOW_DAILY_PERMISSIONS),
    saveOfficerCredentialToMeta(COOW_DAILY_USER_ID, passwordHash),
    supabase.from('board_meta').upsert(
      [{ key: COOW_DAILY_META_KEY, value: pass, updated_at: createdAt }],
      { onConflict: 'key' }
    ),
  ]);

  return pass;
}

function getAnnouncementCreatedMs(row: any): number {
  const rawCreated = row?.created_at || row?.createdAt;
  if (rawCreated) {
    const parsed = Date.parse(String(rawCreated));
    if (Number.isFinite(parsed)) return parsed;
  }
  const idMatch = typeof row?.id === 'string' ? row.id.match(/^ann-(\d{13})$/) : null;
  if (idMatch) {
    const ts = Number(idMatch[1]);
    if (Number.isFinite(ts)) return ts;
  }
  const dateStr = typeof row?.date === 'string' ? row.date : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const posted = String(row?.posted_at || row?.postedAt || '').replace(/[^0-9]/g, '');
    const hh = posted.length >= 2 ? posted.slice(0, 2) : '00';
    const mm = posted.length >= 4 ? posted.slice(2, 4) : '00';
    const fallback = Date.parse(`${dateStr}T${hh}:${mm}:00`);
    if (Number.isFinite(fallback)) return fallback;
  }
  return Date.now();
}

async function pruneExpiredAnnouncements(): Promise<{ data: any[]; error?: string }> {
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) return { data: [], error: error.message };

  const now = Date.now();
  const active: any[] = [];
  const expiredIds: string[] = [];

  for (const row of data || []) {
    const createdMs = getAnnouncementCreatedMs(row);
    if (now - createdMs >= ANNOUNCEMENT_TTL_MS) {
      if (row.id) expiredIds.push(row.id);
    } else {
      active.push(row);
    }
  }

  if (expiredIds.length > 0) {
    const { error: delErr } = await supabase.from('announcements').delete().in('id', expiredIds);
    if (delErr) {
      console.warn('Could not delete expired announcements:', delErr.message);
    }
  }

  return { data: active };
}

function pickColumns(source: Record<string, any>, allowed: string[]): Record<string, any> {
  const result: Record<string, any> = {};
  for (const key of allowed) {
    if (source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

const OFFICER_COLUMNS = [
  'id',
  'email',
  'title',
  'full_name',
  'username',
  'role',
  'is_active',
  'permissions',
  'password_hash',
  'created_at',
];

const MEMO_COLUMNS = [
  'id',
  'title',
  'memo_number',
  'group_id',
  'file_format',
  'file_name',
  'file_size',
  'file_url',
  'uploaded_by',
  'uploaded_by_name',
  'upload_date',
  'effective_date',
  'summary',
  'signatory',
  'is_public_to_cadets',
  'created_at',
];

const EVENT_COLUMNS = [
  'id',
  'name',
  'date',
  'start_time',
  'end_time',
  'location',
  'details',
  'created_by',
  'created_by_name',
  'created_at',
];

const ANNOUNCEMENT_COLUMNS = [
  'id',
  'title',
  'content',
  'priority',
  'category',
  'target_audience',
  'date',
  'posted_at',
  'posted_by',
  'posted_by_name',
  'created_at',
];

const DUTY_COLUMNS = [
  'id',
  'date',
  'fod',
  'coow',
  'acoow1',
  'acoow2',
  'moow',
  'amoow1',
  'amoow2',
  'station',
  'status',
];

const DAILY_ACTIVITY_COLUMNS = [
  'id',
  'code',
  'name',
  'start_time',
  'end_time',
  'location',
  'description',
  'is_mandatory',
  'category',
  'updated_at',
];

// --- API PROXY ENDPOINTS ---

// 1. OFFICERS
app.get('/api/officers', async (req, res) => {
  try {
    const [{ data, error }, permMap, credMap, coowPass] = await Promise.all([
      supabase.from('officers').select('*').order('created_at', { ascending: false }),
      getOfficerPermissionsMap(),
      getOfficerCredentialsMap(),
      getCoowDailyPass(),
    ]);
    if (error) return res.status(400).json({ error: error.message });

    const enriched = (data || []).map((row: any) =>
      sanitizeOfficerRow(
        row,
        permMap[row.id],
        Boolean(row.password_hash || credMap[row.id]),
        row.id === COOW_DAILY_USER_ID ? { expiresAt: coowPass?.expiresAt } : undefined
      )
    );
    return res.json({ data: enriched });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/officers', async (req, res) => {
  try {
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const passwordHash = rawPassword ? hashPassword(rawPassword) : undefined;

    const payload = pickColumns(
      { ...(req.body || {}), ...(passwordHash ? { password_hash: passwordHash } : {}) },
      OFFICER_COLUMNS
    );
    const { permissions, password_hash: _ph, ...corePayload } = payload;

    let result = await supabase.from('officers').insert([payload]).select();

    // Fallback if Supabase officers table doesn't have custom columns (`permissions` / `password_hash`)
    if (result.error && /column|schema cache/i.test(result.error.message)) {
      result = await supabase.from('officers').insert([corePayload]).select();
    }

    if (result.error) return res.status(400).json({ error: result.error.message });

    const saved = result.data?.[0];
    if (saved) {
      if (permissions !== undefined) {
        await saveOfficerPermissionsToMeta(saved.id, permissions);
      }
      if (passwordHash) {
        await saveOfficerCredentialToMeta(saved.id, passwordHash);
      }
    }

    return res.json({
      data: saved
        ? sanitizeOfficerRow(
            saved,
            saved.permissions || permissions,
            Boolean(passwordHash || saved.password_hash)
          )
        : saved,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.put('/api/officers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (id === COOW_DAILY_USER_ID) {
      return res.status(400).json({
        error: 'COOW Daily is a temporary 24-hour account managed exclusively from the COOW Daily Access panel.',
      });
    }
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const passwordHash = rawPassword ? hashPassword(rawPassword) : undefined;

    const payload = pickColumns(
      { ...(req.body || {}), ...(passwordHash ? { password_hash: passwordHash } : {}) },
      OFFICER_COLUMNS
    );
    const { permissions, password_hash: _ph, ...corePayload } = payload;

    let saved: any = null;

    if (Object.keys(payload).length > 0) {
      let result = await supabase.from('officers').update(payload).eq('id', id).select();

      // Fallback if Supabase officers table doesn't have custom columns (`permissions` / `password_hash`)
      if (result.error && /column|schema cache/i.test(result.error.message)) {
        if (Object.keys(corePayload).length > 0) {
          result = await supabase.from('officers').update(corePayload).eq('id', id).select();
        } else {
          // Only permissions/password updated; fetch existing row to confirm it exists
          result = await supabase.from('officers').select('*').eq('id', id);
        }
      }

      if (result.error) return res.status(400).json({ error: result.error.message });
      saved = result.data?.[0] || null;
    }

    if (!saved) {
      return res.status(404).json({ error: `Officer "${id}" not found in database` });
    }

    if (permissions !== undefined) {
      await saveOfficerPermissionsToMeta(id, permissions);
    }
    if (passwordHash) {
      await saveOfficerCredentialToMeta(id, passwordHash);
    }

    const credMap = passwordHash ? {} : await getOfficerCredentialsMap();
    return res.json({
      data: sanitizeOfficerRow(
        saved,
        saved.permissions || permissions,
        Boolean(passwordHash || saved.password_hash || credMap[id])
      ),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.delete('/api/officers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (id === COOW_DAILY_USER_ID) {
      return res.status(400).json({ error: 'COOW Daily temporary account cannot be deleted.' });
    }
    const { error } = await supabase.from('officers').delete().eq('id', id);
    if (error) return res.status(400).json({ error: error.message });
    await Promise.all([deleteOfficerPermissionsFromMeta(id), deleteOfficerCredentialFromMeta(id)]);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 1A. ACCOUNT-ONLY COOW DAILY TEMPORARY 24H CREDENTIALS (viewable by all authenticated accounts; generation Admin-only)
app.get('/api/coow-daily', async (req, res) => {
  try {
    if (!getSessionFromRequest(req)) {
      return res.status(401).json({ error: 'Account sign-in verification required.' });
    }
    let pass = await getCoowDailyPass();
    if (!pass) {
      pass = await createOrRotateCoowDailyPass();
    }
    const isExpired = Date.now() >= Date.parse(pass.expiresAt);
    return res.json({ data: { ...pass, isExpired } });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load COOW Daily credentials' });
  }
});

app.post('/api/coow-daily/generate', async (req, res) => {
  try {
    if (!verifyAdminRequest(req)) {
      return res.status(401).json({ error: 'Administrator session verification required.' });
    }
    const pass = await createOrRotateCoowDailyPass();
    return res.json({ data: { ...pass, isExpired: false } });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to generate COOW Daily credentials' });
  }
});

// 1B. OFFICER & ADMIN CREDENTIAL VERIFICATION
app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ success: true });
});

app.post('/api/auth/verify', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const clean = identifier.toLowerCase();

    if (!clean) {
      return res.status(400).json({ error: 'Please enter your email or username.' });
    }

    const [{ data, error }, permMap, credMap, coowPass] = await Promise.all([
      supabase.from('officers').select('*'),
      getOfficerPermissionsMap(),
      getOfficerCredentialsMap(),
      getCoowDailyPass(),
    ]);
    if (error) return res.status(400).json({ error: error.message });

    // Check COOW Daily 24h temporary account first
    if (
      coowPass &&
      (clean === coowPass.username.trim().toLowerCase() || clean === 'coow_daily')
    ) {
      const expiresMs = Date.parse(coowPass.expiresAt);
      if (!Number.isFinite(expiresMs) || Date.now() >= expiresMs) {
        return res.status(401).json({
          error:
            'COOW Daily temporary credentials have expired (24-hour limit). Ask an Administrator to generate new credentials in Accounts.',
        });
      }
      const coowHash = credMap[COOW_DAILY_USER_ID];
      const passwordOk = coowHash
        ? Boolean(password && verifyPassword(password, coowHash))
        : Boolean(
            password &&
              password.length === coowPass.password.length &&
              crypto.timingSafeEqual(Buffer.from(password), Buffer.from(coowPass.password))
          );

      if (!passwordOk) {
        return res.status(401).json({ error: 'Incorrect COOW Daily temporary username or password.' });
      }

      const remainingMs = Math.max(60_000, expiresMs - Date.now());
      const sessionToken = issueSessionToken(COOW_DAILY_USER_ID, 'fleet_officer', remainingMs);
      setSessionCookie(req, res, sessionToken, remainingMs);

      return res.json({
        sessionToken,
        data: {
          id: COOW_DAILY_USER_ID,
          username: 'coow_daily_hidden',
          email: 'coow-daily@temporary.local',
          title: 'COOW Daily',
          full_name: 'COOW Daily',
          role: 'fleet_officer',
          is_active: true,
          created_at: coowPass.createdAt,
          expires_at: coowPass.expiresAt,
          is_temporary: true,
          has_password: true,
          permissions: COOW_DAILY_PERMISSIONS,
        },
      });
    }

    const rows = data || [];
    const found = rows.find(
      (row: any) =>
        row.id !== COOW_DAILY_USER_ID &&
        row.is_active !== false &&
        (String(row.email || '').trim().toLowerCase() === clean ||
          String(row.username || '').trim().toLowerCase() === clean)
    );

    if (!found) {
      // Built-in default administrator fallback if not yet stored in Supabase officers table
      if (clean === 'admin' || clean === 'admin@fleet.ops') {
        const storedAdminHash = credMap['usr-1'];
        if (storedAdminHash) {
          if (!password || !verifyPassword(password, storedAdminHash)) {
            return res.status(401).json({ error: 'Incorrect administrator password.' });
          }
        } else if (password !== 'admin123') {
          return res.status(401).json({ error: 'Incorrect administrator password.' });
        }
        const sessionToken = issueSessionToken('usr-1', 'admin', COOW_DAILY_TTL_MS);
        setSessionCookie(req, res, sessionToken, COOW_DAILY_TTL_MS);
        return res.json({
          sessionToken,
          data: {
            id: 'usr-1',
            username: 'admin',
            email: 'admin@fleet.ops',
            title: 'Administrator',
            full_name: 'Administrator',
            role: 'admin',
            is_active: true,
            created_at: '2026-01-10',
            has_password: true,
          },
        });
      }

      return res.status(401).json({
        error: `Access Denied: "${identifier}" is not recognized in the system or your temporary pass has expired.`,
      });
    }

    const storedHash = credMap[found.id] || found.password_hash;
    if (storedHash) {
      if (!password) {
        return res.status(401).json({ error: 'Please enter your password to sign in.' });
      }
      if (!verifyPassword(password, storedHash)) {
        return res.status(401).json({
          error:
            found.role === 'admin'
              ? 'Incorrect administrator password.'
              : 'Incorrect username/email or password.',
        });
      }
    } else if (found.role === 'admin') {
      if (!password || password !== 'admin123') {
        return res.status(401).json({ error: 'Incorrect administrator password.' });
      }
    }

    const sessionToken = issueSessionToken(found.id, found.role || 'fleet_officer', COOW_DAILY_TTL_MS);
    setSessionCookie(req, res, sessionToken, COOW_DAILY_TTL_MS);

    return res.json({
      sessionToken,
      data: sanitizeOfficerRow(found, found.permissions || permMap[found.id], Boolean(storedHash)),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Verification server error' });
  }
});

// 2. MEMOS
app.get('/api/memos', async (req, res) => {
  try {
    const { data, error } = await supabase.from('memos').select('*').order('created_at', { ascending: false });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/memos', async (req, res) => {
  try {
    const memo = pickColumns(req.body || {}, MEMO_COLUMNS);
    const { data, error } = await supabase.from('memos').insert([memo]).select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data: data?.[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.put('/api/memos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = pickColumns(req.body || {}, MEMO_COLUMNS);
    const { data, error } = await supabase.from('memos').update(updateData).eq('id', id).select();
    if (error) return res.status(400).json({ error: error.message });
    if (!data || data.length === 0) {
      return res.status(404).json({ error: `Memo "${id}" not found in database` });
    }
    return res.json({ data: data[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.delete('/api/memos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from('memos').delete().eq('id', id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 3. EVENTS
app.get('/api/events', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .order('date', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/events', async (req, res) => {
  try {
    const event = pickColumns(req.body || {}, EVENT_COLUMNS);
    const { data, error } = await supabase.from('events').insert([event]).select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data: data?.[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.put('/api/events/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = pickColumns(req.body || {}, EVENT_COLUMNS);
    const { data, error } = await supabase.from('events').update(updateData).eq('id', id).select();
    if (error) return res.status(400).json({ error: error.message });
    if (!data || data.length === 0) {
      return res.status(404).json({ error: `Event "${id}" not found in database` });
    }
    return res.json({ data: data[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.delete('/api/events/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from('events').delete().eq('id', id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 4. ANNOUNCEMENTS (auto-pruned after 24 hours across both general & mustering announcements)
app.get('/api/announcements', async (req, res) => {
  try {
    const { data, error } = await pruneExpiredAnnouncements();
    if (error) return res.status(400).json({ error });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/announcements', async (req, res) => {
  try {
    const item = pickColumns(
      {
        ...(req.body || {}),
        created_at: req.body?.created_at || new Date().toISOString(),
      },
      ANNOUNCEMENT_COLUMNS
    );
    const { data, error } = await supabase.from('announcements').insert([item]).select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data: data?.[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.put('/api/announcements/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = pickColumns(req.body || {}, ANNOUNCEMENT_COLUMNS);
    const { data, error } = await supabase.from('announcements').update(updateData).eq('id', id).select();
    if (error) return res.status(400).json({ error: error.message });
    if (!data || data.length === 0) {
      return res.status(404).json({ error: `Announcement "${id}" not found in database` });
    }
    return res.json({ data: data[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.delete('/api/announcements/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from('announcements').delete().eq('id', id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 5. DUTIES
app.get('/api/duties', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('duties')
      .select('*')
      .order('date', { ascending: false })
      .order('id', { ascending: true });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/duties', async (req, res) => {
  try {
    const duty = pickColumns(req.body || {}, DUTY_COLUMNS);
    if (!duty.id || !duty.date) {
      return res.status(400).json({ error: 'Duty id and date are required' });
    }
    const { data, error } = await supabase
      .from('duties')
      .upsert([duty], { onConflict: 'id' })
      .select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data: data?.[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 6. DAILY ACTIVITIES
app.get('/api/daily-activities', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('daily_activities')
      .select('*')
      .order('start_time', { ascending: true })
      .order('id', { ascending: true });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/daily-activities', async (req, res) => {
  try {
    const activity = pickColumns(
      { ...req.body, updated_at: new Date().toISOString() },
      DAILY_ACTIVITY_COLUMNS
    );
    const { data, error } = await supabase
      .from('daily_activities')
      .upsert([activity], { onConflict: 'id' })
      .select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data: data?.[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.put('/api/daily-activities/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = pickColumns(
      { ...req.body, updated_at: new Date().toISOString() },
      DAILY_ACTIVITY_COLUMNS
    );
    const { data, error } = await supabase.from('daily_activities').update(updateData).eq('id', id).select();
    if (error) return res.status(400).json({ error: error.message });
    if (!data || data.length === 0) {
      return res.status(404).json({ error: `Daily activity "${id}" not found in database` });
    }
    return res.json({ data: data[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.delete('/api/daily-activities/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from('daily_activities').delete().eq('id', id);
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 7. STANDING ORDERS
app.get('/api/standing-orders', async (req, res) => {
  try {
    const { data, error } = await supabase.from('standing_orders').select('*').order('sort_order', { ascending: true });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/standing-orders', async (req, res) => {
  try {
    const { orders } = req.body;
    if (!Array.isArray(orders)) return res.status(400).json({ error: 'orders must be an array' });

    const { error: delError } = await supabase
      .from('standing_orders')
      .delete()
      .neq('id', 'placeholder_non_existent');
    if (delError) return res.status(400).json({ error: delError.message });

    const rows = orders
      .map((t: any) => String(t).trim())
      .filter(Boolean)
      .map((text: string, idx: number) => ({
        id: `ord-${idx + 1}-${Date.now()}`,
        order_text: text,
        sort_order: idx + 1,
        updated_at: new Date().toISOString(),
      }));

    if (rows.length === 0) {
      return res.json({ data: [] });
    }

    const { data, error } = await supabase.from('standing_orders').insert(rows).select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 8. BOARD METADATA (Uniforms, Fleet Roster, Total Strength, Memo Groups, Officer Permissions)
app.get('/api/board-meta', async (req, res) => {
  try {
    const { data, error } = await supabase.from('board_meta').select('*');
    if (error) return res.status(400).json({ error: error.message });
    const safeRows = (data || []).filter((row: any) => !SENSITIVE_META_KEYS.has(row.key));
    return res.json({ data: safeRows });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

app.post('/api/board-meta', async (req, res) => {
  try {
    const { key, value } = req.body;
    if (!key) return res.status(400).json({ error: 'key is required' });
    if (SENSITIVE_META_KEYS.has(String(key))) {
      return res.status(403).json({ error: 'Protected metadata key cannot be modified directly.' });
    }
    const { data, error } = await supabase
      .from('board_meta')
      .upsert([{ key, value, updated_at: new Date().toISOString() }], { onConflict: 'key' })
      .select();
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ data: data?.[0] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Server error' });
  }
});

// 9. MEMO FILE UPLOAD PROXY
app.post('/api/memos/upload-file', async (req, res) => {
  try {
    const { fileName, fileData, memoNumber, fileFormat } = req.body;
    if (!fileData) return res.status(400).json({ error: 'No file data provided' });

    const buffer = Buffer.from(fileData, 'base64');
    const cleanMemoNum = (memoNumber || 'MEMO').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileExt = (fileName || '').split('.').pop() || (fileFormat === 'PDF' ? 'pdf' : 'docx');
    const storagePath = `${Date.now()}_${cleanMemoNum}.${fileExt}`;

    const { error: storageErr } = await supabase.storage.from('memos').upload(storagePath, buffer, {
      contentType:
        fileFormat === 'PDF'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      upsert: true,
    });

    if (storageErr) return res.status(400).json({ error: storageErr.message });

    const { data: urlData } = supabase.storage.from('memos').getPublicUrl(storagePath);
    const fileUrl = urlData?.publicUrl || '';
    return res.json({ data: { fileUrl }, fileUrl });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Upload server error' });
  }
});

// Catch unmatched /api/* routes with clean JSON 404 instead of SPA HTML
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const PORT = process.env.PORT || 3000;
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: Number(PORT),
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT}`);
    pruneExpiredAnnouncements().catch(() => {});
    setInterval(() => {
      pruneExpiredAnnouncements().catch(() => {});
    }, 15 * 60 * 1000);
  });
}

startServer();

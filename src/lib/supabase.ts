import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Primary API client routes requests through backend Express proxy (/api/*).
// When deployed on static hosting where /api/* returns HTTP 404/405 or HTML (no Node server),
// it automatically falls back to direct Supabase calls so reads, writes, and file uploads still work across all devices.

const SUPABASE_URL =
  import.meta.env?.VITE_SUPABASE_URL || 'https://ztqwyutqsuslkpsmtbkt.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp0cXd5dXRxc3VzbGtwc210Ymt0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzMTQ4ODUsImV4cCI6MjEwNzg5MDg4NX0.wjVFJvj4SEEcjSR27HhknxV34gQ1DA-tWGNwlsxFya8';

const SESSION_TOKEN_STORAGE_KEY = 'mmma_fleetsync_session_token';
let directClient: SupabaseClient | null = null;
let useDirectSupabase = false;
let apiSessionToken: string | null = (() => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
})();

export function setApiSessionToken(token: string | null): void {
  apiSessionToken = token && typeof token === 'string' ? token : null;
  try {
    if (typeof window !== 'undefined') {
      if (apiSessionToken) {
        window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, apiSessionToken);
      } else {
        window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function getDirectClient(): SupabaseClient {
  if (!directClient) {
    directClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return directClient;
}

const OFFICER_PERMISSIONS_META_KEY = 'officer_permissions';
const OFFICER_CREDENTIALS_META_KEY = 'officer_credentials';
const COOW_DAILY_META_KEY = 'coow_daily_pass';
const COOW_DAILY_USER_ID = 'usr-coow-daily';
const COOW_DAILY_TTL_MS = 24 * 60 * 60 * 1000;
const ANNOUNCEMENT_TTL_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100000;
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

function pickColumns(source: Record<string, any>, allowed: string[]): Record<string, any> {
  const result: Record<string, any> = {};
  for (const key of allowed) {
    if (source && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePbkdf2Hex(
  password: string,
  saltBytes: Uint8Array,
  iterations: number
): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure cryptographic hashing requires HTTPS or server connection.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBuffer));
}

async function hashPasswordWeb(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltHex = bytesToHex(saltBytes);
  const hashHex = await derivePbkdf2Hex(password, saltBytes, PBKDF2_ITERATIONS);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

async function verifyPasswordWeb(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!iterations || !saltHex || !expectedHex) return false;

  try {
    const derivedHex = await derivePbkdf2Hex(password, hexToBytes(saltHex), iterations);
    if (derivedHex.length !== expectedHex.length) return false;
    let diff = 0;
    for (let i = 0; i < derivedHex.length; i++) {
      diff |= derivedHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

async function getOfficerPermissionsMap(): Promise<Record<string, any>> {
  try {
    const supabase = getDirectClient();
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
  const supabase = getDirectClient();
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
  const supabase = getDirectClient();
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
    const supabase = getDirectClient();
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
  const supabase = getDirectClient();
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
  const supabase = getDirectClient();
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

function generateCoowCredentialsWeb(): { username: string; password: string } {
  const usernameBytes = new Uint8Array(3);
  crypto.getRandomValues(usernameBytes);
  const username = `coow-${bytesToHex(usernameBytes)}`;

  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';
  const pwBytes = new Uint8Array(10);
  crypto.getRandomValues(pwBytes);
  let password = '';
  for (let i = 0; i < pwBytes.length; i++) {
    password += charset[pwBytes[i] % charset.length];
  }
  return { username, password };
}

async function getCoowDailyPassWeb(): Promise<CoowDailyPass | null> {
  try {
    const supabase = getDirectClient();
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

async function createOrRotateCoowDailyPassWeb(): Promise<CoowDailyPass> {
  const supabase = getDirectClient();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + COOW_DAILY_TTL_MS).toISOString();
  const { username, password } = generateCoowCredentialsWeb();
  const passwordHash = await hashPasswordWeb(password);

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

function getAnnouncementCreatedMsWeb(row: any): number {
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

async function directGet<T>(endpoint: string): Promise<{ data?: T; error?: string; status?: number }> {
  const supabase = getDirectClient();
  const path = endpoint.split('?')[0].replace(/^\/+/, '');

  try {
    switch (path) {
      case 'officers': {
        const [{ data, error }, permMap, credMap, coowPass] = await Promise.all([
          supabase.from('officers').select('*').order('created_at', { ascending: false }),
          getOfficerPermissionsMap(),
          getOfficerCredentialsMap(),
          getCoowDailyPassWeb(),
        ]);
        if (error) return { error: error.message };
        const enriched = (data || []).map((row: any) =>
          sanitizeOfficerRow(
            row,
            permMap[row.id],
            Boolean(row.password_hash || credMap[row.id]),
            row.id === COOW_DAILY_USER_ID ? { expiresAt: coowPass?.expiresAt } : undefined
          )
        );
        return { data: enriched as unknown as T };
      }
      case 'coow-daily': {
        let pass = await getCoowDailyPassWeb();
        if (!pass) {
          pass = await createOrRotateCoowDailyPassWeb();
        }
        const isExpired = Date.now() >= Date.parse(pass.expiresAt);
        return { data: { ...pass, isExpired } as unknown as T };
      }
      case 'memos': {
        const { data, error } = await supabase
          .from('memos')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) return { error: error.message };
        return { data: data as unknown as T };
      }
      case 'events': {
        const { data, error } = await supabase
          .from('events')
          .select('*')
          .order('date', { ascending: true })
          .order('start_time', { ascending: true });
        if (error) return { error: error.message };
        return { data: data as unknown as T };
      }
      case 'announcements': {
        const { data, error } = await supabase
          .from('announcements')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) return { error: error.message };
        const now = Date.now();
        const active: any[] = [];
        const expiredIds: string[] = [];
        for (const row of data || []) {
          if (now - getAnnouncementCreatedMsWeb(row) >= ANNOUNCEMENT_TTL_MS) {
            if (row.id) expiredIds.push(row.id);
          } else {
            active.push(row);
          }
        }
        if (expiredIds.length > 0) {
          await supabase.from('announcements').delete().in('id', expiredIds);
        }
        return { data: active as unknown as T };
      }
      case 'duties': {
        const { data, error } = await supabase
          .from('duties')
          .select('*')
          .order('date', { ascending: false })
          .order('id', { ascending: true });
        if (error) return { error: error.message };
        return { data: data as unknown as T };
      }
      case 'daily-activities': {
        const { data, error } = await supabase
          .from('daily_activities')
          .select('*')
          .order('start_time', { ascending: true })
          .order('id', { ascending: true });
        if (error) return { error: error.message };
        return { data: data as unknown as T };
      }
      case 'standing-orders': {
        const { data, error } = await supabase
          .from('standing_orders')
          .select('*')
          .order('sort_order', { ascending: true });
        if (error) return { error: error.message };
        return { data: data as unknown as T };
      }
      case 'board-meta': {
        const { data, error } = await supabase.from('board_meta').select('*');
        if (error) return { error: error.message };
        const safeRows = (data || []).filter((row: any) => !SENSITIVE_META_KEYS.has(row.key));
        return { data: safeRows as unknown as T };
      }
      default:
        return { error: `Unknown endpoint: ${path}` };
    }
  } catch (e: any) {
    return { error: e?.message || 'Supabase request error' };
  }
}

async function directPost<T>(endpoint: string, body: any): Promise<{ data?: T; error?: string }> {
  const supabase = getDirectClient();
  const path = endpoint.split('?')[0].replace(/^\/+/, '');

  try {
    switch (path) {
      case 'officers': {
        const rawPassword = typeof body?.password === 'string' ? body.password.trim() : '';
        const passwordHash = rawPassword ? await hashPasswordWeb(rawPassword) : undefined;

        const payload = pickColumns(
          { ...(body || {}), ...(passwordHash ? { password_hash: passwordHash } : {}) },
          OFFICER_COLUMNS
        );
        const { permissions, password_hash: _ph, ...corePayload } = payload;
        let result = await supabase.from('officers').insert([payload]).select();
        if (result.error && /column|schema cache/i.test(result.error.message)) {
          result = await supabase.from('officers').insert([corePayload]).select();
        }
        if (result.error) return { error: result.error.message };
        const saved = result.data?.[0];
        if (saved) {
          if (permissions !== undefined) {
            await saveOfficerPermissionsToMeta(saved.id, permissions);
          }
          if (passwordHash) {
            await saveOfficerCredentialToMeta(saved.id, passwordHash);
          }
        }
        return {
          data: (saved
            ? sanitizeOfficerRow(
                saved,
                saved.permissions || permissions,
                Boolean(passwordHash || saved.password_hash)
              )
            : saved) as T,
        };
      }
      case 'coow-daily/generate': {
        const pass = await createOrRotateCoowDailyPassWeb();
        return { data: { ...pass, isExpired: false } as unknown as T };
      }
      case 'auth/logout': {
        return { data: { success: true } as unknown as T };
      }
      case 'auth/verify': {
        const identifier = String(body?.identifier || '').trim();
        const password = typeof body?.password === 'string' ? body.password.trim() : '';
        const clean = identifier.toLowerCase();
        if (!clean) return { error: 'Please enter your email or username.' };

        const [{ data, error }, permMap, credMap, coowPass] = await Promise.all([
          supabase.from('officers').select('*'),
          getOfficerPermissionsMap(),
          getOfficerCredentialsMap(),
          getCoowDailyPassWeb(),
        ]);
        if (error) return { error: error.message };

        if (
          coowPass &&
          (clean === coowPass.username.trim().toLowerCase() || clean === 'coow_daily')
        ) {
          const expiresMs = Date.parse(coowPass.expiresAt);
          if (!Number.isFinite(expiresMs) || Date.now() >= expiresMs) {
            return {
              error:
                'COOW Daily temporary credentials have expired (24-hour limit). Ask an Administrator to generate new credentials in Accounts.',
              status: 401,
            } as any;
          }
          const coowHash = credMap[COOW_DAILY_USER_ID];
          const passwordOk = coowHash
            ? Boolean(password && (await verifyPasswordWeb(password, coowHash)))
            : Boolean(password && password === coowPass.password);
          if (!passwordOk) {
            return { error: 'Incorrect COOW Daily temporary username or password.' };
          }
          return {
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
            } as unknown as T,
          };
        }

        const found = (data || []).find(
          (row: any) =>
            row.id !== COOW_DAILY_USER_ID &&
            row.is_active !== false &&
            (String(row.email || '').trim().toLowerCase() === clean ||
              String(row.username || '').trim().toLowerCase() === clean)
        );

        if (!found) {
          if (clean === 'admin' || clean === 'admin@fleet.ops') {
            const storedAdminHash = credMap['usr-1'];
            if (storedAdminHash) {
              if (!password || !(await verifyPasswordWeb(password, storedAdminHash))) {
                return { error: 'Incorrect administrator password.' };
              }
            } else if (password !== 'admin123') {
              return { error: 'Incorrect administrator password.' };
            }
            return {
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
              } as unknown as T,
            };
          }

          return {
            error: `Access Denied: "${identifier}" is not recognized in the system or your temporary pass has expired.`,
          };
        }

        const storedHash = credMap[found.id] || found.password_hash;
        if (storedHash) {
          if (!password) {
            return { error: 'Please enter your password to sign in.' };
          }
          if (!(await verifyPasswordWeb(password, storedHash))) {
            return {
              error:
                found.role === 'admin'
                  ? 'Incorrect administrator password.'
                  : 'Incorrect username/email or password.',
            };
          }
        } else if (found.role === 'admin') {
          if (!password || password !== 'admin123') {
            return { error: 'Incorrect administrator password.' };
          }
        }

        return {
          data: sanitizeOfficerRow(
            found,
            found.permissions || permMap[found.id],
            Boolean(storedHash)
          ) as unknown as T,
        };
      }
      case 'memos': {
        const memo = pickColumns(body || {}, MEMO_COLUMNS);
        const { data, error } = await supabase.from('memos').insert([memo]).select();
        if (error) return { error: error.message };
        return { data: data?.[0] as T };
      }
      case 'memos/upload-file': {
        const { fileName, fileData, memoNumber, fileFormat } = body || {};
        if (!fileData) return { error: 'No file data provided' };
        const bytes = base64ToUint8Array(fileData);
        const cleanMemoNum = (memoNumber || 'MEMO').replace(/[^a-zA-Z0-9_-]/g, '_');
        const fileExt = (fileName || '').split('.').pop() || (fileFormat === 'PDF' ? 'pdf' : 'docx');
        const storagePath = `${Date.now()}_${cleanMemoNum}.${fileExt}`;

        const { error: storageErr } = await supabase.storage.from('memos').upload(storagePath, bytes, {
          contentType:
            fileFormat === 'PDF'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          upsert: true,
        });
        if (storageErr) return { error: storageErr.message };

        const { data: urlData } = supabase.storage.from('memos').getPublicUrl(storagePath);
        return { data: { fileUrl: urlData?.publicUrl || '' } as unknown as T };
      }
      case 'events': {
        const event = pickColumns(body || {}, EVENT_COLUMNS);
        const { data, error } = await supabase.from('events').insert([event]).select();
        if (error) return { error: error.message };
        return { data: data?.[0] as T };
      }
      case 'announcements': {
        const item = pickColumns(
          { ...(body || {}), created_at: body?.created_at || new Date().toISOString() },
          ANNOUNCEMENT_COLUMNS
        );
        const { data, error } = await supabase.from('announcements').insert([item]).select();
        if (error) return { error: error.message };
        return { data: data?.[0] as T };
      }
      case 'duties': {
        const duty = pickColumns(body || {}, DUTY_COLUMNS);
        if (!duty.id || !duty.date) {
          return { error: 'Duty id and date are required' };
        }
        const { data, error } = await supabase
          .from('duties')
          .upsert([duty], { onConflict: 'id' })
          .select();
        if (error) return { error: error.message };
        return { data: data?.[0] as T };
      }
      case 'daily-activities': {
        const activity = pickColumns(
          { ...(body || {}), updated_at: new Date().toISOString() },
          DAILY_ACTIVITY_COLUMNS
        );
        const { data, error } = await supabase
          .from('daily_activities')
          .upsert([activity], { onConflict: 'id' })
          .select();
        if (error) return { error: error.message };
        return { data: data?.[0] as T };
      }
      case 'standing-orders': {
        const orders = body?.orders;
        if (!Array.isArray(orders)) return { error: 'orders must be an array' };

        const { error: delError } = await supabase
          .from('standing_orders')
          .delete()
          .neq('id', 'placeholder_non_existent');
        if (delError) return { error: delError.message };

        const rows = orders
          .map((t: any) => String(t).trim())
          .filter(Boolean)
          .map((text: string, idx: number) => ({
            id: `ord-${idx + 1}-${Date.now()}`,
            order_text: text,
            sort_order: idx + 1,
            updated_at: new Date().toISOString(),
          }));

        if (rows.length === 0) return { data: [] as unknown as T };

        const { data, error } = await supabase.from('standing_orders').insert(rows).select();
        if (error) return { error: error.message };
        return { data: data as unknown as T };
      }
      case 'board-meta': {
        const { key, value } = body || {};
        if (!key) return { error: 'key is required' };
        if (SENSITIVE_META_KEYS.has(String(key))) {
          return { error: 'Protected metadata key cannot be modified directly.' };
        }
        const { data, error } = await supabase
          .from('board_meta')
          .upsert([{ key, value, updated_at: new Date().toISOString() }], { onConflict: 'key' })
          .select();
        if (error) return { error: error.message };
        return { data: data?.[0] as T };
      }
      default:
        return { error: `Unknown endpoint: ${path}` };
    }
  } catch (e: any) {
    return { error: e?.message || 'Supabase request error' };
  }
}

async function directPut<T>(endpoint: string, body: any): Promise<{ data?: T; error?: string }> {
  const supabase = getDirectClient();
  const path = endpoint.split('?')[0].replace(/^\/+/, '');
  const parts = path.split('/');
  const resource = parts[0];
  const id = decodeURIComponent(parts.slice(1).join('/'));

  if (!id) return { error: 'Resource id is required' };

  try {
    switch (resource) {
      case 'officers': {
        const rawPassword = typeof body?.password === 'string' ? body.password.trim() : '';
        const passwordHash = rawPassword ? await hashPasswordWeb(rawPassword) : undefined;

        const payload = pickColumns(
          { ...(body || {}), ...(passwordHash ? { password_hash: passwordHash } : {}) },
          OFFICER_COLUMNS
        );
        const { permissions, password_hash: _ph, ...corePayload } = payload;
        let saved: any = null;

        if (Object.keys(payload).length > 0) {
          let result = await supabase.from('officers').update(payload).eq('id', id).select();
          if (result.error && /column|schema cache/i.test(result.error.message)) {
            if (Object.keys(corePayload).length > 0) {
              result = await supabase.from('officers').update(corePayload).eq('id', id).select();
            } else {
              result = await supabase.from('officers').select('*').eq('id', id);
            }
          }
          if (result.error) return { error: result.error.message };
          saved = result.data?.[0] || null;
        }

        if (!saved) {
          return { error: `Officer "${id}" not found in database` };
        }
        if (permissions !== undefined) {
          await saveOfficerPermissionsToMeta(id, permissions);
        }
        if (passwordHash) {
          await saveOfficerCredentialToMeta(id, passwordHash);
        }
        const credMap = passwordHash ? {} : await getOfficerCredentialsMap();
        return {
          data: sanitizeOfficerRow(
            saved,
            saved.permissions || permissions,
            Boolean(passwordHash || saved.password_hash || credMap[id])
          ) as T,
        };
      }
      case 'memos': {
        const updateData = pickColumns(body || {}, MEMO_COLUMNS);
        const { data, error } = await supabase.from('memos').update(updateData).eq('id', id).select();
        if (error) return { error: error.message };
        if (!data || data.length === 0) return { error: `Memo "${id}" not found in database` };
        return { data: data[0] as T };
      }
      case 'events': {
        const updateData = pickColumns(body || {}, EVENT_COLUMNS);
        const { data, error } = await supabase.from('events').update(updateData).eq('id', id).select();
        if (error) return { error: error.message };
        if (!data || data.length === 0) return { error: `Event "${id}" not found in database` };
        return { data: data[0] as T };
      }
      case 'announcements': {
        const updateData = pickColumns(body || {}, ANNOUNCEMENT_COLUMNS);
        const { data, error } = await supabase
          .from('announcements')
          .update(updateData)
          .eq('id', id)
          .select();
        if (error) return { error: error.message };
        if (!data || data.length === 0) return { error: `Announcement "${id}" not found in database` };
        return { data: data[0] as T };
      }
      case 'daily-activities': {
        const updateData = pickColumns(
          { ...(body || {}), updated_at: new Date().toISOString() },
          DAILY_ACTIVITY_COLUMNS
        );
        const { data, error } = await supabase
          .from('daily_activities')
          .update(updateData)
          .eq('id', id)
          .select();
        if (error) return { error: error.message };
        if (!data || data.length === 0) return { error: `Daily activity "${id}" not found in database` };
        return { data: data[0] as T };
      }
      default:
        return { error: `Unknown endpoint: ${path}` };
    }
  } catch (e: any) {
    return { error: e?.message || 'Supabase request error' };
  }
}

async function directDelete(endpoint: string): Promise<{ success?: boolean; error?: string }> {
  const supabase = getDirectClient();
  const path = endpoint.split('?')[0].replace(/^\/+/, '');
  const parts = path.split('/');
  const resource = parts[0];
  const id = decodeURIComponent(parts.slice(1).join('/'));

  if (!id) return { error: 'Resource id is required' };

  try {
    switch (resource) {
      case 'officers': {
        const { error } = await supabase.from('officers').delete().eq('id', id);
        if (error) return { error: error.message };
        await Promise.all([
          deleteOfficerPermissionsFromMeta(id),
          deleteOfficerCredentialFromMeta(id),
        ]);
        return { success: true };
      }
      case 'memos': {
        const { error } = await supabase.from('memos').delete().eq('id', id);
        if (error) return { error: error.message };
        return { success: true };
      }
      case 'events': {
        const { error } = await supabase.from('events').delete().eq('id', id);
        if (error) return { error: error.message };
        return { success: true };
      }
      case 'announcements': {
        const { error } = await supabase.from('announcements').delete().eq('id', id);
        if (error) return { error: error.message };
        return { success: true };
      }
      case 'daily-activities': {
        const { error } = await supabase.from('daily_activities').delete().eq('id', id);
        if (error) return { error: error.message };
        return { success: true };
      }
      default:
        return { error: `Unknown endpoint: ${path}` };
    }
  } catch (e: any) {
    return { error: e?.message || 'Supabase request error' };
  }
}

async function parseProxyResponse<R>(res: Response): Promise<{ fallback: boolean; payload?: R }> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = await res.json().catch(() => null);
    if (json !== null) {
      if (!res.ok) {
        return {
          fallback: false,
          payload: { error: json.error || `HTTP ${res.status}`, status: res.status } as R,
        };
      }
      return { fallback: false, payload: json as R };
    }
  }
  // Static/CDN host returned empty 404, 405, HTML SPA fallback, or gateway error
  if (res.status === 404 || res.status === 405 || res.status >= 500 || res.ok) {
    useDirectSupabase = true;
    return { fallback: true };
  }
  return { fallback: false, payload: { error: `HTTP ${res.status}`, status: res.status } as R };
}

function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Requested-With': 'FleetSync',
    ...(apiSessionToken ? { Authorization: `Bearer ${apiSessionToken}` } : {}),
    ...(extra || {}),
  };
}

export async function apiGet<T>(
  endpoint: string
): Promise<{ data?: T; error?: string; status?: number }> {
  if (useDirectSupabase) {
    return directGet<T>(endpoint);
  }
  try {
    const separator = endpoint.includes('?') ? '&' : '?';
    const res = await fetch(`/api/${endpoint}${separator}_t=${Date.now()}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: buildAuthHeaders({
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      }),
    });
    const parsed = await parseProxyResponse<{ data?: T; error?: string; status?: number }>(res);
    if (parsed.fallback) {
      return directGet<T>(endpoint);
    }
    return parsed.payload!;
  } catch {
    return directGet<T>(endpoint);
  }
}

export async function apiPost<T>(
  endpoint: string,
  body: any
): Promise<{ data?: T; sessionToken?: string; error?: string; status?: number }> {
  if (useDirectSupabase) {
    return directPost<T>(endpoint, body);
  }
  try {
    const res = await fetch(`/api/${endpoint}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    const parsed = await parseProxyResponse<{
      data?: T;
      sessionToken?: string;
      error?: string;
      status?: number;
    }>(res);
    if (parsed.fallback) {
      return directPost<T>(endpoint, body);
    }
    return parsed.payload!;
  } catch {
    return directPost<T>(endpoint, body);
  }
}

export async function apiPut<T>(
  endpoint: string,
  body: any
): Promise<{ data?: T; error?: string; status?: number }> {
  if (useDirectSupabase) {
    return directPut<T>(endpoint, body);
  }
  try {
    const res = await fetch(`/api/${endpoint}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    const parsed = await parseProxyResponse<{ data?: T; error?: string; status?: number }>(res);
    if (parsed.fallback) {
      return directPut<T>(endpoint, body);
    }
    return parsed.payload!;
  } catch {
    return directPut<T>(endpoint, body);
  }
}

export async function apiDelete(
  endpoint: string
): Promise<{ success?: boolean; error?: string; status?: number }> {
  if (useDirectSupabase) {
    return directDelete(endpoint);
  }
  try {
    const res = await fetch(`/api/${endpoint}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: buildAuthHeaders(),
    });
    const parsed = await parseProxyResponse<{ success?: boolean; error?: string; status?: number }>(
      res
    );
    if (parsed.fallback) {
      return directDelete(endpoint);
    }
    return parsed.payload!;
  } catch {
    return directDelete(endpoint);
  }
}

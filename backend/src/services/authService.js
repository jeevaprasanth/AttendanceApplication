import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { store } from '../db/dataStore.js';
import { getPool } from '../config/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cpsc-enterprise-attendance-jwt-secret-2026';
const REFRESH_TTL_DAYS = 365;

function hashRefreshToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function toSqlDateTime(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}:${pad(dateObj.getSeconds())}`;
}

/**
 * Local Credential Authentication Service
 * Structured cleanly so a future Microsoft Entra ID / Azure AD provider strategy
 * can be added via `authenticateWithExternalProvider` without modifying the SQL schema.
 */
export async function authenticateLocal({ psNumber, password }) {
  const cleanPs = String(psNumber || '').trim();
  const rawPassword = String(password || '');

  if (!cleanPs && !rawPassword) {
    throw Object.assign(new Error('PS Number and Password are required.'), { statusCode: 400 });
  }
  if (!cleanPs) {
    throw Object.assign(new Error('PS Number is required.'), { statusCode: 400 });
  }
  if (!rawPassword) {
    throw Object.assign(new Error('Password is required.'), { statusCode: 400 });
  }

  const user = await store.getUserByPsNumber(cleanPs);
  if (!user) {
    throw Object.assign(new Error('Invalid PS Number or Password.'), { statusCode: 401 });
  }

  if (String(user.user_status || '').toUpperCase() !== 'ACTIVE') {
    throw Object.assign(new Error('Your account is Inactive. Contact the System Administrator.'), { statusCode: 403 });
  }

  const passwordValid = await bcrypt.compare(rawPassword, user.password_hash);
  if (!passwordValid) {
    throw Object.assign(new Error('Invalid PS Number or Password.'), { statusCode: 401 });
  }

  return issueSessionToken(user);
}

export async function issueSessionToken(user, { userAgent = null } = {}) {
  const jti = crypto.randomUUID();
  const expiresAtDate = new Date(Date.now() + 12 * 60 * 60 * 1000);
  const expiresAtSql = toSqlDateTime(expiresAtDate);

  await store.createSession({
    user_id: user.id,
    token_jti: jti,
    expires_at: expiresAtSql,
  });

  const token = jwt.sign(
    {
      sub: user.id,
      jti,
      full_name: user.employee_name,
      ps_number: user.ps_number,
      role: user.role_name,
    },
    JWT_SECRET,
    { expiresIn: '12h' }
  );

  // Rotating opaque refresh token (stored SHA-256 hashed in MySQL for persistent login)
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const refreshHash = hashRefreshToken(refreshToken);
  const refreshExpires = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  await getPool().query(
    `INSERT INTO user_refresh_tokens (UserId, TokenHash, SessionJti, UserAgent, ExpiresAt)
     VALUES (?, ?, ?, ?, ?)`,
    [
      Number(user.id),
      refreshHash,
      jti,
      userAgent ? String(userAgent).slice(0, 255) : null,
      toSqlDateTime(refreshExpires),
    ]
  );

  return { token, refreshToken, jti, user: sanitizeUser(user) };
}

export async function rotateRefreshSession(rawRefreshToken, { userAgent = null } = {}) {
  const clean = String(rawRefreshToken || '').trim();
  if (!clean || clean.length < 32) {
    throw Object.assign(new Error('Invalid refresh session.'), { statusCode: 401, code: 'SESSION_EXPIRED' });
  }

  const hash = hashRefreshToken(clean);
  const [[row]] = await getPool().query(
    `SELECT Id, UserId, SessionJti, ExpiresAt, RevokedAt
     FROM user_refresh_tokens
     WHERE TokenHash = ?
     LIMIT 1`,
    [hash]
  );

  if (!row || row.RevokedAt) {
    throw Object.assign(new Error('Refresh session revoked or invalid.'), { statusCode: 401, code: 'SESSION_EXPIRED' });
  }
  if (new Date(row.ExpiresAt).getTime() <= Date.now()) {
    await getPool().query('UPDATE user_refresh_tokens SET RevokedAt = NOW() WHERE Id = ?', [row.Id]);
    throw Object.assign(new Error('Refresh session expired.'), { statusCode: 401, code: 'SESSION_EXPIRED' });
  }

  const user = await store.getUserById(row.UserId);
  if (!user || String(user.user_status || '').toUpperCase() !== 'ACTIVE') {
    await getPool().query('UPDATE user_refresh_tokens SET RevokedAt = NOW() WHERE UserId = ?', [row.UserId]);
    throw Object.assign(new Error('Account is inactive or unavailable.'), { statusCode: 403, code: 'ACCOUNT_INACTIVE' });
  }

  // Rotate: revoke old refresh token & old access session before issuing fresh pair
  await getPool().query('UPDATE user_refresh_tokens SET RevokedAt = NOW() WHERE Id = ?', [row.Id]);
  if (row.SessionJti) {
    await store.revokeSession(row.SessionJti).catch(() => {});
  }

  return issueSessionToken(user, { userAgent });
}

export async function revokeRefreshToken(rawRefreshToken, sessionJti = null) {
  if (rawRefreshToken) {
    await getPool().query(
      'UPDATE user_refresh_tokens SET RevokedAt = NOW() WHERE TokenHash = ? AND RevokedAt IS NULL',
      [hashRefreshToken(rawRefreshToken)]
    );
  }
  if (sessionJti) {
    await getPool().query(
      'UPDATE user_refresh_tokens SET RevokedAt = NOW() WHERE SessionJti = ? AND RevokedAt IS NULL',
      [String(sessionJti)]
    );
  }
}

/**
 * Placeholder extension point for future Microsoft Entra ID / Azure AD SSO.
 * Currently intentionally inactive; local authentication only.
 */
export async function authenticateWithExternalProvider() {
  throw Object.assign(new Error('External SSO is not enabled in this deployment.'), { statusCode: 501 });
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return {
    ...safe,
    must_change_password: Boolean(safe.must_change_password),
  };
}

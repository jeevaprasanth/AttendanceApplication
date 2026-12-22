import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { store } from '../db/dataStore.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cpsc-enterprise-attendance-jwt-secret-2026';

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

export async function issueSessionToken(user) {
  const jti = crypto.randomUUID();
  const expiresAtDate = new Date(Date.now() + 12 * 60 * 60 * 1000);
  const expiresAtSql = expiresAtDate.toISOString().slice(0, 19).replace('T', ' ');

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

  return { token, jti, user: sanitizeUser(user) };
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

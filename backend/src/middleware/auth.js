import jwt from 'jsonwebtoken';
import { store } from '../db/dataStore.js';
import { sanitizeUser } from '../services/authService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cpsc-enterprise-attendance-jwt-secret-2026';

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Authentication required.',
        message: 'Authentication required.',
        retryable: false,
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded?.jti || !(await store.isSessionValid(decoded.jti))) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_EXPIRED',
        error: 'Session expired or logged out. Please sign in again.',
        message: 'Session expired or logged out. Please sign in again.',
        retryable: false,
      });
    }

    const user = await store.getUserById(decoded.sub);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_EXPIRED',
        error: 'User account not found. Please sign in again.',
        message: 'User account not found. Please sign in again.',
        retryable: false,
      });
    }
    if (user.user_status !== 'Active') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_INACTIVE',
        error: 'Account is Inactive. Contact System Administrator.',
        message: 'Account is Inactive. Contact System Administrator.',
        retryable: false,
      });
    }

    req.user = sanitizeUser(user);
    req.sessionJti = decoded.jti;
    next();
  } catch (err) {
    const isExpired = err?.name === 'TokenExpiredError';
    return res.status(401).json({
      success: false,
      code: 'SESSION_EXPIRED',
      error: isExpired
        ? 'Session expired. Please sign in again.'
        : 'Invalid or expired authentication token. Please sign in again.',
      message: isExpired
        ? 'Session expired. Please sign in again.'
        : 'Invalid or expired authentication token. Please sign in again.',
      retryable: false,
    });
  }
}

export function requirePasswordChanged(req, res, next) {
  if (req.user?.must_change_password) {
    return res.status(403).json({
      error: 'Default password change required before accessing the application.',
      code: 'FORCE_PASSWORD_CHANGE',
    });
  }
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role_name)) {
      return res.status(403).json({
        error: `Forbidden: requires ${allowedRoles.join(' or ')} role`,
      });
    }
    next();
  };
}

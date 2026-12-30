import express from 'express';
import bcrypt from 'bcryptjs';
import { store } from '../db/dataStore.js';
import { authenticateLocal, rotateRefreshSession, revokeRefreshToken, sanitizeUser } from '../services/authService.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { psNumber, ps_number, password } = req.body || {};
    const result = await authenticateLocal({
      psNumber: psNumber ?? ps_number,
      password,
    });
    res.json({
      token: result.token,
      refreshToken: result.refreshToken,
      user: result.user,
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

router.post('/refresh', async (req, res) => {
  try {
    const refreshToken = req.body?.refreshToken || req.body?.refresh_token || '';
    const result = await rotateRefreshSession(refreshToken, {
      userAgent: req.headers['user-agent'] || null,
    });
    res.json({
      token: result.token,
      refreshToken: result.refreshToken,
      user: result.user,
    });
  } catch (err) {
    res.status(err.statusCode || 401).json({
      error: err.message,
      code: err.code || 'SESSION_EXPIRED',
    });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: req.user });
});

router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }
    if (new_password === current_password) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    const fullUser = await store.getUserById(req.user.id);
    if (!(await bcrypt.compare(current_password, fullUser.password_hash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    if (fullUser.must_change_password && new_password === current_password) {
      return res.status(400).json({ error: 'You cannot reuse the default password.' });
    }

    const hash = await bcrypt.hash(new_password, 10);
    const updated = await store.updateUser(req.user.id, {
      password_hash: hash,
      must_change_password: 0,
    });

    res.json({ user: sanitizeUser(updated), message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/logout', requireAuth, async (req, res) => {
  try {
    await store.revokeSession(req.sessionJti);
    await revokeRefreshToken(req.body?.refreshToken || req.body?.refresh_token || null, req.sessionJti);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AVATAR_DIR = path.resolve(__dirname, '../../uploads/avatars');
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function hasValidMagicBytes(buffer, mime) {
  if (!buffer || buffer.length < 12) return false;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mime === 'image/webp') {
    return (
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function parseDataUrlImage(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw Object.assign(new Error('Image data is required.'), { statusCode: 400 });
  }
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw Object.assign(
      new Error('Unsupported image format. Allowed formats: JPG, JPEG, PNG, WEBP.'),
      { statusCode: 400 }
    );
  }
  const mimeRaw = match[1].toLowerCase();
  const mime = mimeRaw === 'image/jpg' ? 'image/jpeg' : mimeRaw;
  if (!ALLOWED_MIMES.has(mimeRaw)) {
    throw Object.assign(new Error('Unsupported image format.'), { statusCode: 400 });
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    throw Object.assign(new Error('Image file is empty.'), { statusCode: 400 });
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw Object.assign(new Error('Image size must not exceed 5 MB.'), { statusCode: 400 });
  }
  if (!hasValidMagicBytes(buffer, mime)) {
    throw Object.assign(
      new Error('Invalid image file content. Please select a valid JPG, PNG, or WEBP image.'),
      { statusCode: 400 }
    );
  }
  return { buffer, mime, size: buffer.length };
}

async function saveAvatarToMysql(targetUserId, dataUrl) {
  const userId = Number(targetUserId);
  const { buffer, mime, size } = parseDataUrlImage(dataUrl);

  const [[existing]] = await getPool().query(
    'SELECT Id FROM users WHERE Id = ? AND IsDeleted = 0',
    [userId]
  );
  if (!existing) {
    throw Object.assign(new Error('User not found.'), { statusCode: 404 });
  }

  await getPool().query(
    `INSERT INTO user_profile_images (UserId, ImageData, MimeType, FileSizeBytes)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       ImageData = VALUES(ImageData),
       MimeType = VALUES(MimeType),
       FileSizeBytes = VALUES(FileSizeBytes)`,
    [userId, buffer, mime, size]
  );

  const publicUrl = `/api/avatars/${userId}?v=${Date.now()}`;
  await getPool().query('UPDATE users SET ProfileImageUrl = ? WHERE Id = ?', [publicUrl, userId]);
  return { publicUrl, mime, size };
}

async function removeAvatarFromMysql(targetUserId) {
  const userId = Number(targetUserId);
  await getPool().query('DELETE FROM user_profile_images WHERE UserId = ?', [userId]);
  await getPool().query('UPDATE users SET ProfileImageUrl = NULL WHERE Id = ?', [userId]);
}

// Upload/update logged-in user's own profile image (MySQL MEDIUMBLOB)
router.post('/me', requireAuth, async (req, res) => {
  try {
    const result = await saveAvatarToMysql(req.user.id, req.body?.image_data_url);
    res.json({
      ok: true,
      profile_image_url: result.publicUrl,
      mime_type: result.mime,
      file_size_bytes: result.size,
      message: 'Profile image updated successfully.',
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// Remove logged-in user's own profile image
router.delete('/me', requireAuth, async (req, res) => {
  try {
    await removeAvatarFromMysql(req.user.id);
    res.json({ ok: true, profile_image_url: '', message: 'Profile image removed.' });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// Admin upload/update any user's profile image
router.post('/:userId', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const targetId = Number(req.params.userId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const result = await saveAvatarToMysql(targetId, req.body?.image_data_url);
    res.json({
      ok: true,
      profile_image_url: result.publicUrl,
      mime_type: result.mime,
      file_size_bytes: result.size,
      message: 'Profile image updated successfully.',
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// Admin remove any user's profile image
router.delete('/:userId', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const targetId = Number(req.params.userId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    await removeAvatarFromMysql(targetId);
    res.json({ ok: true, profile_image_url: '', message: 'Profile image removed.' });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// Serve avatar directly from MySQL MEDIUMBLOB (or legacy disk filename fallback)
router.get('/:idOrFilename', async (req, res) => {
  try {
    const raw = String(req.params.idOrFilename || '');
    if (/^\d+$/.test(raw)) {
      const userId = Number(raw);
      const [[img]] = await getPool().query(
        'SELECT ImageData, MimeType, UpdatedAt FROM user_profile_images WHERE UserId = ?',
        [userId]
      );
      if (!img || !img.ImageData) {
        return res.status(404).json({ error: 'Profile image not found.' });
      }
      res.setHeader('Content-Type', img.MimeType || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(img.ImageData);
    }

    // Legacy file fallback
    const filename = path.basename(raw);
    if (!/^user-\d+-\d+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
      return res.status(400).json({ error: 'Invalid avatar identifier.' });
    }
    const filePath = path.join(AVATAR_DIR, filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Avatar image not found.' });
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(filePath);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;

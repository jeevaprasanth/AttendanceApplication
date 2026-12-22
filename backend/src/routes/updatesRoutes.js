import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from './settingsRoutes.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_PKG_PATH = path.resolve(__dirname, '../../../package.json');

function getCurrentServerVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(ROOT_PKG_PATH, 'utf8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const VALID_CHANNELS = new Set(['stable', 'beta', 'alpha']);
const VALID_PLATFORMS = new Set(['win32', 'darwin', 'linux']);
const VALID_ARCHES = new Set(['x64', 'arm64', 'ia32']);
const VALID_STATUSES = new Set([
  'CHECKED_UP_TO_DATE',
  'UPDATE_AVAILABLE',
  'DOWNLOADING',
  'DOWNLOADED',
  'INSTALLING',
  'INSTALLED',
  'FAILED',
  'DISMISSED',
]);

function parseSemver(v) {
  const clean = String(v || '').trim().replace(/^v/i, '');
  const [core, pre = ''] = clean.split('-');
  const parts = core.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return { major: parts[0] || 0, minor: parts[1] || 0, patch: parts[2] || 0, pre };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

function isValidReleaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') return true;
    // Allow plain HTTP only for localhost or private LAN if explicitly enabled on backend
    if (
      parsed.protocol === 'http:' &&
      (process.env.ALLOW_HTTP_UPDATE_URLS === 'true' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function mapRelease(r) {
  if (!r) return null;
  return {
    id: r.Id,
    version_number: r.VersionNumber,
    release_notes: r.ReleaseNotes || '',
    release_date: r.ReleaseDate,
    release_channel: r.ReleaseChannel,
    platform: r.Platform,
    architecture: r.Architecture,
    download_url: r.DownloadUrl,
    installer_filename: r.InstallerFilename || '',
    file_size_bytes: r.FileSizeBytes ? Number(r.FileSizeBytes) : null,
    file_checksum_sha512: r.FileChecksumSha512 || '',
    is_published: Boolean(r.IsPublished),
    is_mandatory: Boolean(r.IsMandatory),
    published_by: r.PublishedBy || null,
    published_at: r.PublishedAt || null,
    created_at: r.CreatedAt,
  };
}

async function getUpdateSettings() {
  const [[row]] = await getPool().query('SELECT * FROM application_update_settings WHERE Id = 1');
  return {
    auto_check_enabled: row ? Boolean(row.AutoCheckEnabled) : true,
    notify_users_enabled: row ? Boolean(row.NotifyUsersEnabled) : true,
    release_channel: row?.ReleaseChannel || 'stable',
    update_feed_url: row?.UpdateFeedUrl || '',
    last_checked_at: row?.LastCheckedAt || null,
    updated_at: row?.UpdatedAt || null,
  };
}

// =============================================================================
// 1. AUTHENTICATED USER ENDPOINTS
// =============================================================================
router.get('/latest', requireAuth, async (req, res) => {
  try {
    const updateSettings = await getUpdateSettings();
    const currentVersion = String(req.query.currentVersion || getCurrentServerVersion())
      .trim()
      .replace(/^v/i, '');
    const platform = VALID_PLATFORMS.has(req.query.platform) ? req.query.platform : 'win32';
    const arch = VALID_ARCHES.has(req.query.arch) ? req.query.arch : 'x64';
    const channel = VALID_CHANNELS.has(req.query.channel)
      ? req.query.channel
      : updateSettings.release_channel || 'stable';

    const [rows] = await getPool().query(
      `SELECT * FROM application_releases
       WHERE IsPublished = 1
         AND ReleaseChannel = ?
         AND Platform = ?
         AND Architecture = ?
       ORDER BY ReleaseDate DESC, Id DESC
       LIMIT 20`,
      [channel, platform, arch]
    );

    const sorted = rows
      .map(mapRelease)
      .sort((a, b) => compareSemver(b.version_number, a.version_number));
    const latestRelease = sorted[0] || null;
    const updateAvailable = Boolean(
      latestRelease && compareSemver(latestRelease.version_number, currentVersion) > 0
    );

    const checkedAt = new Date().toISOString();
    await getPool().query(
      'UPDATE application_update_settings SET LastCheckedAt = UTC_TIMESTAMP() WHERE Id = 1'
    );

    res.json({
      current_version: currentVersion,
      platform,
      architecture: arch,
      channel,
      latest_release: latestRelease,
      update_available: updateAvailable,
      mandatory: Boolean(updateAvailable && latestRelease?.is_mandatory),
      checked_at: checkedAt,
      update_settings: {
        auto_check_enabled: updateSettings.auto_check_enabled,
        notify_users_enabled: updateSettings.notify_users_enabled,
        release_channel: updateSettings.release_channel,
        update_feed_url: updateSettings.update_feed_url,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/releases', requireAuth, async (req, res) => {
  try {
    const platform = VALID_PLATFORMS.has(req.query.platform) ? req.query.platform : 'win32';
    const arch = VALID_ARCHES.has(req.query.arch) ? req.query.arch : 'x64';
    const [rows] = await getPool().query(
      `SELECT * FROM application_releases
       WHERE IsPublished = 1 AND Platform = ? AND Architecture = ?
       ORDER BY ReleaseDate DESC, Id DESC
       LIMIT 50`,
      [platform, arch]
    );
    const releases = rows
      .map(mapRelease)
      .sort((a, b) => compareSemver(b.version_number, a.version_number));
    res.json({ releases });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/my-history', requireAuth, async (req, res) => {
  try {
    const [rows] = await getPool().query(
      `SELECT Id, DeviceIdentifier, PreviousVersion, NewVersion, UpdateStatus, ErrorDetails, UpdatedAt
       FROM application_update_history
       WHERE UserId = ?
       ORDER BY UpdatedAt DESC, Id DESC
       LIMIT 20`,
      [Number(req.user.id)]
    );
    res.json({
      history: rows.map((r) => ({
        id: r.Id,
        device_identifier: r.DeviceIdentifier,
        previous_version: r.PreviousVersion,
        new_version: r.NewVersion,
        update_status: r.UpdateStatus,
        error_details: r.ErrorDetails,
        updated_at: r.UpdatedAt,
      })),
      last_checked_at: rows[0]?.UpdatedAt || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/history', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const status = String(body.update_status || '').toUpperCase();
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: `Invalid update status: ${status}` });
    }
    const [result] = await getPool().query(
      `INSERT INTO application_update_history
       (UserId, DeviceIdentifier, PreviousVersion, NewVersion, UpdateStatus, ErrorDetails)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        Number(req.user.id),
        String(body.device_identifier || 'desktop').slice(0, 120),
        body.previous_version ? String(body.previous_version).slice(0, 32) : null,
        body.new_version ? String(body.new_version).slice(0, 32) : null,
        status,
        body.error_details ? String(body.error_details).slice(0, 1000) : null,
      ]
    );
    res.status(201).json({ ok: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =============================================================================
// 2. ADMIN UPDATE MANAGEMENT ENDPOINTS
// =============================================================================
router.get('/admin/overview', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const [releaseRows] = await getPool().query(
      'SELECT * FROM application_releases ORDER BY ReleaseDate DESC, Id DESC LIMIT 100'
    );
    const releases = releaseRows
      .map(mapRelease)
      .sort((a, b) => compareSemver(b.version_number, a.version_number));
    const published = releases.filter((r) => r.is_published);
    const currentPublished = published[0] || null;
    const latestAvailable = releases[0] || null;

    const [historyRows] = await getPool().query(
      `SELECT h.Id, h.UserId, u.EmployeeName, u.PSNumber, h.DeviceIdentifier,
              h.PreviousVersion, h.NewVersion, h.UpdateStatus, h.ErrorDetails, h.UpdatedAt
       FROM application_update_history h
       LEFT JOIN users u ON u.Id = h.UserId
       ORDER BY h.UpdatedAt DESC, h.Id DESC
       LIMIT 100`
    );

    const [empStatusRows] = await getPool().query(
      `SELECT u.Id AS UserId, u.EmployeeName, u.PSNumber,
              h.PreviousVersion, h.NewVersion, h.UpdateStatus, h.DeviceIdentifier, h.UpdatedAt
       FROM users u
       LEFT JOIN application_update_history h
         ON h.Id = (
           SELECT h2.Id FROM application_update_history h2
           WHERE h2.UserId = u.Id
           ORDER BY h2.UpdatedAt DESC, h2.Id DESC
           LIMIT 1
         )
       WHERE u.IsDeleted = 0
       ORDER BY u.EmployeeName ASC`
    );

    res.json({
      server_version: getCurrentServerVersion(),
      current_published_version: currentPublished?.version_number || getCurrentServerVersion(),
      latest_available_version: latestAvailable?.version_number || getCurrentServerVersion(),
      current_published_release: currentPublished,
      update_settings: await getUpdateSettings(),
      releases,
      update_history: historyRows.map((r) => ({
        id: r.Id,
        user_id: r.UserId,
        employee_name: r.EmployeeName || 'Unknown',
        ps_number: r.PSNumber || '—',
        device_identifier: r.DeviceIdentifier,
        previous_version: r.PreviousVersion,
        new_version: r.NewVersion,
        update_status: r.UpdateStatus,
        error_details: r.ErrorDetails,
        updated_at: r.UpdatedAt,
      })),
      employee_versions: empStatusRows.map((r) => ({
        user_id: r.UserId,
        employee_name: r.EmployeeName,
        ps_number: r.PSNumber,
        installed_version:
          r.UpdateStatus === 'INSTALLED' && r.NewVersion
            ? r.NewVersion
            : r.PreviousVersion || 'Not reported',
        update_status: r.UpdateStatus || 'UNKNOWN',
        device_identifier: r.DeviceIdentifier || '—',
        last_seen: r.UpdatedAt || null,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/admin/releases', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const body = req.body || {};
    const version = String(body.version_number || '').trim().replace(/^v/i, '');
    if (!SEMVER_RE.test(version)) {
      return res.status(400).json({ error: 'Version number must follow semantic versioning (e.g. 1.2.0).' });
    }
    const channel = VALID_CHANNELS.has(body.release_channel) ? body.release_channel : 'stable';
    const platform = VALID_PLATFORMS.has(body.platform) ? body.platform : 'win32';
    const arch = VALID_ARCHES.has(body.architecture) ? body.architecture : 'x64';
    const downloadUrl = String(body.download_url || '').trim();
    if (!isValidReleaseUrl(downloadUrl)) {
      return res.status(400).json({
        error: 'Download URL must use HTTPS (or localhost/LAN HTTP when explicitly allowed).',
      });
    }
    const isPublished = Boolean(body.is_published);
    const isMandatory = Boolean(body.is_mandatory);
    const actorName = req.user.full_name || req.user.employee_name || 'Admin';

    const [result] = await getPool().query(
      `INSERT INTO application_releases (
         VersionNumber, ReleaseNotes, ReleaseChannel, Platform, Architecture,
         DownloadUrl, InstallerFilename, FileSizeBytes, FileChecksumSha512,
         IsPublished, IsMandatory, PublishedBy, PublishedAt
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        version,
        String(body.release_notes || '').trim().slice(0, 4000),
        channel,
        platform,
        arch,
        downloadUrl.slice(0, 500),
        body.installer_filename ? String(body.installer_filename).trim().slice(0, 200) : null,
        body.file_size_bytes ? Number(body.file_size_bytes) : null,
        body.file_checksum_sha512 ? String(body.file_checksum_sha512).trim().slice(0, 255) : null,
        isPublished ? 1 : 0,
        isMandatory ? 1 : 0,
        isPublished ? Number(req.user.id) : null,
        isPublished ? new Date() : null,
      ]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorName,
      category: 'ADMIN_CHANGE',
      actionType: isPublished ? 'PUBLISH_RELEASE' : 'CREATE_RELEASE',
      targetType: 'application_releases',
      targetId: result.insertId,
      summary: `${isPublished ? 'Published' : 'Created draft'} release v${version} (${channel}, ${platform}/${arch})${isMandatory ? ' [Mandatory]' : ''}.`,
      details: { version, channel, platform, arch, isMandatory, downloadUrl },
    });

    const [[created]] = await getPool().query(
      'SELECT * FROM application_releases WHERE Id = ?',
      [result.insertId]
    );
    res.status(201).json({ release: mapRelease(created), message: `Release v${version} saved.` });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'A release with that version, channel, platform, and architecture already exists.',
      });
    }
    res.status(500).json({ error: err.message });
  }
});

router.patch('/admin/releases/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [[existing]] = await getPool().query(
      'SELECT * FROM application_releases WHERE Id = ?',
      [id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Release not found.' });
    }
    const body = req.body || {};
    const nextPublished =
      body.is_published !== undefined ? Boolean(body.is_published) : Boolean(existing.IsPublished);
    const nextMandatory =
      body.is_mandatory !== undefined ? Boolean(body.is_mandatory) : Boolean(existing.IsMandatory);
    const nextNotes =
      body.release_notes !== undefined
        ? String(body.release_notes).trim().slice(0, 4000)
        : existing.ReleaseNotes;
    const publishedAt =
      nextPublished && !existing.IsPublished ? new Date() : existing.PublishedAt;
    const publishedBy =
      nextPublished && !existing.IsPublished ? Number(req.user.id) : existing.PublishedBy;

    await getPool().query(
      `UPDATE application_releases
       SET IsPublished = ?, IsMandatory = ?, ReleaseNotes = ?, PublishedBy = ?, PublishedAt = ?
       WHERE Id = ?`,
      [nextPublished ? 1 : 0, nextMandatory ? 1 : 0, nextNotes, publishedBy, publishedAt, id]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.full_name || req.user.employee_name || 'Admin',
      category: 'ADMIN_CHANGE',
      actionType: nextPublished ? 'PUBLISH_RELEASE' : 'UPDATE_RELEASE',
      targetType: 'application_releases',
      targetId: id,
      summary: `Updated release v${existing.VersionNumber}: published=${nextPublished}, mandatory=${nextMandatory}.`,
    });

    const [[updated]] = await getPool().query(
      'SELECT * FROM application_releases WHERE Id = ?',
      [id]
    );
    res.json({ release: mapRelease(updated), message: 'Release updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/admin/releases/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [[existing]] = await getPool().query(
      'SELECT * FROM application_releases WHERE Id = ?',
      [id]
    );
    if (!existing) return res.status(404).json({ error: 'Release not found.' });
    if (existing.IsPublished) {
      return res.status(400).json({
        error: 'Unpublish this release before deleting its metadata record.',
      });
    }
    await getPool().query('DELETE FROM application_releases WHERE Id = ?', [id]);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.full_name || req.user.employee_name || 'Admin',
      category: 'ADMIN_CHANGE',
      actionType: 'DELETE_RELEASE',
      targetType: 'application_releases',
      targetId: id,
      summary: `Deleted draft release v${existing.VersionNumber}.`,
    });
    res.json({ ok: true, message: 'Draft release deleted.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/admin/settings', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const body = req.body || {};
    const channel = VALID_CHANNELS.has(body.release_channel) ? body.release_channel : 'stable';
    const feedUrl = String(body.update_feed_url || '').trim();
    if (feedUrl && !isValidReleaseUrl(feedUrl)) {
      return res.status(400).json({
        error: 'Update feed URL must use HTTPS (or localhost when explicitly allowed).',
      });
    }

    await getPool().query(
      `INSERT INTO application_update_settings
         (Id, AutoCheckEnabled, NotifyUsersEnabled, ReleaseChannel, UpdateFeedUrl, UpdatedBy)
       VALUES (1, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         AutoCheckEnabled = VALUES(AutoCheckEnabled),
         NotifyUsersEnabled = VALUES(NotifyUsersEnabled),
         ReleaseChannel = VALUES(ReleaseChannel),
         UpdateFeedUrl = VALUES(UpdateFeedUrl),
         UpdatedBy = VALUES(UpdatedBy)`,
      [
        body.auto_check_enabled !== undefined ? (body.auto_check_enabled ? 1 : 0) : 1,
        body.notify_users_enabled !== undefined ? (body.notify_users_enabled ? 1 : 0) : 1,
        channel,
        feedUrl || null,
        Number(req.user.id),
      ]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.full_name || req.user.employee_name || 'Admin',
      category: 'ADMIN_CHANGE',
      actionType: 'UPDATE_APP_UPDATE_SETTINGS',
      targetType: 'application_update_settings',
      targetId: '1',
      summary: `Updated Application Update Settings (channel: ${channel}, autoCheck: ${Boolean(body.auto_check_enabled)}).`,
    });

    res.json({
      update_settings: await getUpdateSettings(),
      message: 'Update settings saved successfully.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

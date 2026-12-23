import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, withTransaction, mysqlConfig } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_PKG_PATH = path.resolve(__dirname, '../../../package.json');

function readAppMeta() {
  try {
    const pkg = JSON.parse(fs.readFileSync(ROOT_PKG_PATH, 'utf8'));
    return {
      name: 'AttendFlow Enterprise',
      version: pkg.version || '1.0.0',
      description: pkg.description || 'Enterprise Attendance Management System',
      build_date: new Date().toISOString().slice(0, 10),
      node_version: process.version,
      environment: process.env.NODE_ENV || 'production',
      database: mysqlConfig.database || 'MySQL',
    };
  } catch {
    return {
      name: 'AttendFlow Enterprise',
      version: '1.0.0',
      description: 'Enterprise Attendance Management System',
      build_date: new Date().toISOString().slice(0, 10),
      node_version: process.version,
      environment: process.env.NODE_ENV || 'production',
      database: mysqlConfig.database || 'MySQL',
    };
  }
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_USER_SETTINGS = {
  theme_mode: 'light',
  notifications: {
    attendance_notifications: true,
    leave_approval_notifications: true,
    holiday_alerts: true,
  },
  date_format: 'DD-MM-YYYY',
  time_format: '12h',
  language: 'en',
  calendar_view: 'month',
  week_start_day: 'sunday',
  report_pdf_format: 'A4-landscape',
  report_excel_format: 'xlsx',
  font_size: 'medium',
  reduce_animations: false,
};

const DEFAULT_COMPANY_SETTINGS = {
  company: {
    name: 'AttendFlow Enterprise',
    logo_data_url: '',
    address: '',
  },
  working_day_policy: {
    weekly_off_weekdays: [0], // 0 = Sunday
    saturday_off_ordinals: [2, 4], // 2nd & 4th Saturday
  },
  attendance_policy: {
    punch_in_start: '09:00',
    punch_out_end: '18:00',
    standard_working_hours: 8,
    allow_flexible_punch: true,
    require_project_on_punch_out: true,
    auto_mark_absent_after_shift: false,
  },
  leave_policy: {
    monthly_paid_leave_entitlement: 2,
    annual_paid_leave_entitlement: 24,
    carry_forward_enabled: false,
    leave_types: ['Paid Leave', 'Casual Leave', 'Sick Leave', 'Earned Leave', 'Loss of Pay'],
  },
  holiday_policy: {
    include_company_holidays: true,
    include_government_holidays: true,
    holiday_calendar_label: 'Company & Government Holiday Policy',
  },
  report_settings: {
    pdf_template: 'contractor-standard',
    excel_template: 'contractor-standard',
    font_family: 'Arial',
    embed_arial_font: true,
    include_signature_block: true,
  },
  notification_settings: {
    attendance_alerts: true,
    leave_alerts: true,
    desktop_notifications: true,
  },
  security_settings: {
    min_password_length: 8,
    require_uppercase: true,
    require_number: true,
    require_special_char: false,
    session_timeout_minutes: 480,
  },
};

export async function recordAuditLog({
  actorUserId = null,
  actorName = 'System',
  category = 'ADMIN_CHANGE',
  actionType = 'UPDATE',
  targetType = 'settings',
  targetId = null,
  summary = '',
  details = null,
}) {
  try {
    await getPool().query(
      `INSERT INTO audit_logs
       (ActorUserId, ActorName, Category, ActionType, TargetType, TargetId, Summary, DetailsJson)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actorUserId ? Number(actorUserId) : null,
        String(actorName || 'System').slice(0, 160),
        String(category).slice(0, 40),
        String(actionType).slice(0, 60),
        targetType ? String(targetType).slice(0, 60) : null,
        targetId !== null && targetId !== undefined ? String(targetId).slice(0, 60) : null,
        String(summary || '').slice(0, 500),
        details ? JSON.stringify(details) : null,
      ]
    );
  } catch (err) {
    console.warn('[AuditLog] Failed to record audit log:', err.message);
  }
}

async function getUserSettingsRow(userId) {
  const [rows] = await getPool().query(
    `SELECT ThemeMode, NotificationsJson, DateFormat, TimeFormat, Language,
            CalendarView, WeekStartDay, ReportPdfFormat, ReportExcelFormat,
            FontSize, ReduceAnimations, UpdatedAt
     FROM user_settings WHERE UserId = ?`,
    [Number(userId)]
  );
  if (!rows.length) {
    return { ...DEFAULT_USER_SETTINGS, updated_at: null };
  }
  const r = rows[0];
  return {
    theme_mode: ['light', 'dark', 'system'].includes(r.ThemeMode) ? r.ThemeMode : 'light',
    notifications: {
      ...DEFAULT_USER_SETTINGS.notifications,
      ...safeJsonParse(r.NotificationsJson, {}),
    },
    date_format: r.DateFormat || 'DD-MM-YYYY',
    time_format: r.TimeFormat === '24h' ? '24h' : '12h',
    language: ['en', 'ta', 'hi'].includes(r.Language) ? r.Language : 'en',
    calendar_view: ['month', 'week', 'list'].includes(r.CalendarView) ? r.CalendarView : 'month',
    week_start_day: ['sunday', 'monday'].includes(r.WeekStartDay) ? r.WeekStartDay : 'sunday',
    report_pdf_format: r.ReportPdfFormat || 'A4-landscape',
    report_excel_format: r.ReportExcelFormat === 'csv' ? 'csv' : 'xlsx',
    font_size: ['small', 'medium', 'large'].includes(r.FontSize) ? r.FontSize : 'medium',
    reduce_animations: Boolean(r.ReduceAnimations),
    updated_at: r.UpdatedAt || null,
  };
}

async function getCompanySettingsRow() {
  const [[cs]] = await getPool().query('SELECT * FROM company_settings WHERE Id = 1');
  const [[wo]] = await getPool().query('SELECT WeekdaysJson, SaturdayOrdinalsJson, UpdatedAt FROM weekly_off_settings WHERE Id = 1');
  return {
    company: {
      ...DEFAULT_COMPANY_SETTINGS.company,
      ...safeJsonParse(cs?.CompanyJson, {}),
    },
    working_day_policy: {
      weekly_off_weekdays: Array.isArray(safeJsonParse(wo?.WeekdaysJson, null))
        ? safeJsonParse(wo.WeekdaysJson, [0])
        : DEFAULT_COMPANY_SETTINGS.working_day_policy.weekly_off_weekdays,
      saturday_off_ordinals: Array.isArray(safeJsonParse(wo?.SaturdayOrdinalsJson, null))
        ? safeJsonParse(wo.SaturdayOrdinalsJson, [2, 4])
        : DEFAULT_COMPANY_SETTINGS.working_day_policy.saturday_off_ordinals,
    },
    attendance_policy: {
      ...DEFAULT_COMPANY_SETTINGS.attendance_policy,
      ...safeJsonParse(cs?.AttendancePolicyJson, {}),
    },
    leave_policy: {
      ...DEFAULT_COMPANY_SETTINGS.leave_policy,
      ...safeJsonParse(cs?.LeavePolicyJson, {}),
    },
    holiday_policy: {
      ...DEFAULT_COMPANY_SETTINGS.holiday_policy,
      ...safeJsonParse(cs?.HolidayPolicyJson, {}),
    },
    report_settings: {
      ...DEFAULT_COMPANY_SETTINGS.report_settings,
      ...safeJsonParse(cs?.ReportSettingsJson, {}),
    },
    notification_settings: {
      ...DEFAULT_COMPANY_SETTINGS.notification_settings,
      ...safeJsonParse(cs?.NotificationSettingsJson, {}),
    },
    security_settings: {
      ...DEFAULT_COMPANY_SETTINGS.security_settings,
      ...safeJsonParse(cs?.SecuritySettingsJson, {}),
    },
    updated_at: cs?.UpdatedAt || wo?.UpdatedAt || null,
  };
}

// =============================================================================
// 1. USER SETTINGS (Authenticated)
// =============================================================================
router.get('/user', requireAuth, async (req, res) => {
  try {
    const settings = await getUserSettingsRow(req.user.id);
    const companyMeta = await getCompanySettingsRow();
    res.json({
      settings,
      app: readAppMeta(),
      branding: {
        company_name: companyMeta.company.name,
        logo_data_url: companyMeta.company.logo_data_url,
      },
      policy_hints: {
        min_password_length: companyMeta.security_settings.min_password_length,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/user', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const current = await getUserSettingsRow(req.user.id);

    const theme_mode = ['light', 'dark', 'system'].includes(body.theme_mode)
      ? body.theme_mode
      : current.theme_mode;
    const notifications = {
      attendance_notifications:
        body.notifications?.attendance_notifications !== undefined
          ? Boolean(body.notifications.attendance_notifications)
          : current.notifications.attendance_notifications,
      leave_approval_notifications:
        body.notifications?.leave_approval_notifications !== undefined
          ? Boolean(body.notifications.leave_approval_notifications)
          : current.notifications.leave_approval_notifications,
      holiday_alerts:
        body.notifications?.holiday_alerts !== undefined
          ? Boolean(body.notifications.holiday_alerts)
          : current.notifications.holiday_alerts,
    };
    const date_format = ['DD-MM-YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD MMM YYYY'].includes(
      body.date_format
    )
      ? body.date_format
      : current.date_format;
    const time_format = ['12h', '24h'].includes(body.time_format)
      ? body.time_format
      : current.time_format;
    const language = ['en', 'ta', 'hi'].includes(body.language) ? body.language : current.language;
    const calendar_view = ['month', 'week', 'list'].includes(body.calendar_view)
      ? body.calendar_view
      : current.calendar_view;
    const week_start_day = ['sunday', 'monday'].includes(body.week_start_day)
      ? body.week_start_day
      : current.week_start_day;
    const report_pdf_format = ['A4-landscape', 'A4-portrait', 'Letter-landscape'].includes(
      body.report_pdf_format
    )
      ? body.report_pdf_format
      : current.report_pdf_format;
    const report_excel_format = ['xlsx', 'csv'].includes(body.report_excel_format)
      ? body.report_excel_format
      : current.report_excel_format;
    const font_size = ['small', 'medium', 'large'].includes(body.font_size)
      ? body.font_size
      : current.font_size;
    const reduce_animations =
      body.reduce_animations !== undefined
        ? Boolean(body.reduce_animations)
        : current.reduce_animations;

    await getPool().query(
      `INSERT INTO user_settings (
         UserId, ThemeMode, NotificationsJson, DateFormat, TimeFormat, Language,
         CalendarView, WeekStartDay, ReportPdfFormat, ReportExcelFormat, FontSize, ReduceAnimations
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         ThemeMode = VALUES(ThemeMode),
         NotificationsJson = VALUES(NotificationsJson),
         DateFormat = VALUES(DateFormat),
         TimeFormat = VALUES(TimeFormat),
         Language = VALUES(Language),
         CalendarView = VALUES(CalendarView),
         WeekStartDay = VALUES(WeekStartDay),
         ReportPdfFormat = VALUES(ReportPdfFormat),
         ReportExcelFormat = VALUES(ReportExcelFormat),
         FontSize = VALUES(FontSize),
         ReduceAnimations = VALUES(ReduceAnimations)`,
      [
        Number(req.user.id),
        theme_mode,
        JSON.stringify(notifications),
        date_format,
        time_format,
        language,
        calendar_view,
        week_start_day,
        report_pdf_format,
        report_excel_format,
        font_size,
        reduce_animations ? 1 : 0,
      ]
    );

    const saved = await getUserSettingsRow(req.user.id);
    res.json({ settings: saved, message: 'Settings saved successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Active Sessions for logged-in user
router.get('/sessions', requireAuth, async (req, res) => {
  try {
    const [rows] = await getPool().query(
      `SELECT Id, TokenJti, CreatedAt, ExpiresAt, Revoked
       FROM user_sessions
       WHERE UserId = ? AND Revoked = 0 AND ExpiresAt > UTC_TIMESTAMP()
       ORDER BY CreatedAt DESC`,
      [Number(req.user.id)]
    );
    res.json({
      sessions: rows.map((r) => ({
        id: r.Id,
        jti: r.TokenJti,
        created_at: r.CreatedAt,
        expires_at: r.ExpiresAt,
        is_current: r.TokenJti === req.sessionJti,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/sessions/:jti', requireAuth, async (req, res) => {
  try {
    const { jti } = req.params;
    if (!jti) {
      return res.status(400).json({ error: 'Session ID is required.' });
    }
    if (jti === req.sessionJti) {
      return res.status(400).json({ error: 'Use Sign Out to end your current session.' });
    }
    const [result] = await getPool().query(
      `UPDATE user_sessions SET Revoked = 1 WHERE TokenJti = ? AND UserId = ? AND Revoked = 0`,
      [jti, Number(req.user.id)]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Active session not found.' });
    }
    res.json({ ok: true, message: 'Session revoked successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Notification Inbox (relocated from top navbar into Settings)
router.get('/notifications', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const userId = Number(req.user.id);
    const [readRows] = await getPool().query(
      'SELECT NotificationKey FROM notification_reads WHERE UserId = ?',
      [userId]
    );
    const readSet = new Set(readRows.map((r) => r.NotificationKey));
    const items = [];

    if (isAdmin) {
      const managerId = Number(req.user.id);
      const [[managerRow]] = await getPool().query(
        'SELECT EmployeeName FROM users WHERE Id = ? AND IsDeleted = 0',
        [managerId]
      );
      const managerName = managerRow?.EmployeeName || '';

      // Strict manager-based isolation: ONLY notifications for employees assigned to THIS Admin
      const [leaves] = await getPool().query(
        `SELECT lr.Id, lr.LeaveType, lr.StartDate, lr.EndDate, lr.TotalDays, lr.Status,
                lr.CreatedAt, u.EmployeeName
         FROM leave_requests lr
         INNER JOIN users u ON u.Id = lr.UserId
         WHERE u.IsDeleted = 0
           AND u.Id <> ?
           AND (
             lr.ManagerUserId = ?
             OR u.ReportingManagerId = ?
             OR (u.ReportingManagerId IS NULL AND u.ReportingManager IS NOT NULL AND LOWER(TRIM(u.ReportingManager)) = LOWER(TRIM(?)))
           )
         ORDER BY lr.CreatedAt DESC
         LIMIT 15`,
        [managerId, managerId, managerId, managerName]
      );
      for (const l of leaves) {
        const key = `admin-lv-${l.Id}-${l.Status}`;
        items.push({
          key,
          category: 'leave',
          title: `${l.EmployeeName} — ${l.LeaveType} (${l.Status})`,
          subtitle: `${l.StartDate} to ${l.EndDate} (${l.TotalDays} day${Number(l.TotalDays) === 1 ? '' : 's'})`,
          created_at: l.CreatedAt,
          target: 'admin-leaves',
          is_read: readSet.has(key),
        });
      }

      const [att] = await getPool().query(
        `SELECT a.Id, a.AttendanceDate, a.PunchInTime, a.PunchOutTime, a.AttendanceStatus,
                u.EmployeeName
         FROM attendance a
         INNER JOIN users u ON u.Id = a.UserId
         WHERE u.IsDeleted = 0
           AND u.Id <> ?
           AND (
             u.ReportingManagerId = ?
             OR (u.ReportingManagerId IS NULL AND u.ReportingManager IS NOT NULL AND LOWER(TRIM(u.ReportingManager)) = LOWER(TRIM(?)))
           )
         ORDER BY a.AttendanceDate DESC, a.Id DESC
         LIMIT 10`,
        [managerId, managerId, managerName]
      );
      for (const a of att) {
        const key = `admin-att-${a.Id}-${a.PunchOutTime ? 'out' : 'in'}`;
        items.push({
          key,
          category: 'attendance',
          title: `${a.EmployeeName} — ${a.PunchOutTime ? 'Punched Out' : 'Punched In'}`,
          subtitle: `${a.AttendanceDate}${a.PunchInTime ? ` · In ${a.PunchInTime}` : ''}${a.PunchOutTime ? ` · Out ${a.PunchOutTime}` : ''}`,
          created_at: a.AttendanceDate,
          target: 'admin-attendance',
          is_read: readSet.has(key),
        });
      }
    } else {
      const [leaves] = await getPool().query(
        `SELECT Id, LeaveType, StartDate, EndDate, TotalDays, Status, CreatedAt
         FROM leave_requests
         WHERE UserId = ?
         ORDER BY CreatedAt DESC
         LIMIT 10`,
        [userId]
      );
      for (const l of leaves) {
        const key = `user-lv-${l.Id}-${l.Status}`;
        items.push({
          key,
          category: 'leave',
          title: `${l.LeaveType} — ${l.Status}`,
          subtitle: `${l.StartDate} to ${l.EndDate} (${l.TotalDays} day${Number(l.TotalDays) === 1 ? '' : 's'})`,
          created_at: l.CreatedAt,
          target: 'user-leaves',
          is_read: readSet.has(key),
        });
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const [holidays] = await getPool().query(
        `SELECT Id, HolidayName, HolidayDate, HolidayType
         FROM holidays
         WHERE IsDeleted = 0 AND HolidayDate >= ?
         ORDER BY HolidayDate ASC
         LIMIT 8`,
        [todayStr]
      );
      for (const h of holidays) {
        const key = `user-hol-${h.Id}`;
        items.push({
          key,
          category: 'holiday',
          title: `Upcoming Holiday: ${h.HolidayName}`,
          subtitle: `${h.HolidayDate} · ${h.HolidayType === 'GOVERNMENT' ? 'Government Holiday' : 'Company Holiday'}`,
          created_at: h.HolidayDate,
          target: 'calendar',
          is_read: readSet.has(key),
        });
      }

      const [att] = await getPool().query(
        `SELECT Id, AttendanceDate, PunchInTime, PunchOutTime, AttendanceStatus
         FROM attendance
         WHERE UserId = ?
         ORDER BY AttendanceDate DESC
         LIMIT 5`,
        [userId]
      );
      for (const a of att) {
        const key = `user-att-${a.Id}-${a.PunchOutTime ? 'out' : 'in'}`;
        items.push({
          key,
          category: 'attendance',
          title: `Attendance ${a.PunchOutTime ? 'Completed' : 'Started'}`,
          subtitle: `${a.AttendanceDate}${a.PunchInTime ? ` · In ${a.PunchInTime}` : ''}${a.PunchOutTime ? ` · Out ${a.PunchOutTime}` : ''}`,
          created_at: a.AttendanceDate,
          target: 'user-history',
          is_read: readSet.has(key),
        });
      }
    }

    res.json({
      notifications: items,
      unread_count: items.filter((n) => !n.is_read).length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/notifications/read', requireAuth, async (req, res) => {
  try {
    const keys = Array.isArray(req.body?.keys)
      ? req.body.keys.filter((k) => typeof k === 'string' && k.trim()).slice(0, 100)
      : req.body?.key
        ? [String(req.body.key)]
        : [];
    if (!keys.length) {
      return res.json({ ok: true, marked: 0 });
    }
    const userId = Number(req.user.id);
    for (const key of keys) {
      await getPool().query(
        `INSERT IGNORE INTO notification_reads (UserId, NotificationKey) VALUES (?, ?)`,
        [userId, key.slice(0, 120)]
      );
    }
    res.json({ ok: true, marked: keys.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =============================================================================
// 2. ADMIN SETTINGS (Admin Role Only)
// =============================================================================
router.get('/admin', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const settings = await getCompanySettingsRow();
    res.json({
      settings,
      app: readAppMeta(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const SECTION_COLUMN_MAP = {
  company: 'CompanyJson',
  attendance_policy: 'AttendancePolicyJson',
  leave_policy: 'LeavePolicyJson',
  holiday_policy: 'HolidayPolicyJson',
  report_settings: 'ReportSettingsJson',
  notification_settings: 'NotificationSettingsJson',
  security_settings: 'SecuritySettingsJson',
};

router.put('/admin/:section', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const { section } = req.params;
    const payload = req.body || {};
    const actorName = req.user.full_name || req.user.employee_name || 'Admin';

    if (section === 'working_day_policy') {
      const weekdays = Array.isArray(payload.weekly_off_weekdays)
        ? [...new Set(payload.weekly_off_weekdays.map(Number).filter((d) => d >= 0 && d <= 6))].sort()
        : [0];
      const satOrdinals = Array.isArray(payload.saturday_off_ordinals)
        ? [...new Set(payload.saturday_off_ordinals.map(Number).filter((n) => n >= 1 && n <= 5))].sort()
        : [2, 4];

      await getPool().query(
        `INSERT INTO weekly_off_settings (Id, WeekdaysJson, SaturdayOrdinalsJson, UpdatedBy)
         VALUES (1, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           WeekdaysJson = VALUES(WeekdaysJson),
           SaturdayOrdinalsJson = VALUES(SaturdayOrdinalsJson),
           UpdatedBy = VALUES(UpdatedBy)`,
        [JSON.stringify(weekdays), JSON.stringify(satOrdinals), Number(req.user.id)]
      );

      await recordAuditLog({
        actorUserId: req.user.id,
        actorName,
        category: 'ADMIN_CHANGE',
        actionType: 'UPDATE_POLICY',
        targetType: 'working_day_policy',
        targetId: '1',
        summary: 'Updated Working Day Policy (weekly offs & Saturday rules). Historical records preserved.',
        details: { weekly_off_weekdays: weekdays, saturday_off_ordinals: satOrdinals },
      });

      return res.json({
        settings: await getCompanySettingsRow(),
        message: 'Working day policy saved successfully.',
      });
    }

    const col = SECTION_COLUMN_MAP[section];
    if (!col) {
      return res.status(400).json({ error: `Unknown settings section: ${section}` });
    }

    let clean = {};
    if (section === 'company') {
      const name = String(payload.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Company name is required.' });
      const logo = typeof payload.logo_data_url === 'string' ? payload.logo_data_url : '';
      if (logo && logo.length > 1_500_000) {
        return res.status(400).json({ error: 'Company logo image must be smaller than 1 MB.' });
      }
      clean = {
        name: name.slice(0, 160),
        logo_data_url: logo,
        address: String(payload.address || '').trim().slice(0, 500),
      };
    } else if (section === 'attendance_policy') {
      const hours = Number(payload.standard_working_hours);
      if (Number.isNaN(hours) || hours < 1 || hours > 24) {
        return res.status(400).json({ error: 'Standard working hours must be between 1 and 24.' });
      }
      clean = {
        punch_in_start: String(payload.punch_in_start || '09:00').slice(0, 5),
        punch_out_end: String(payload.punch_out_end || '18:00').slice(0, 5),
        standard_working_hours: hours,
        allow_flexible_punch: Boolean(payload.allow_flexible_punch),
        require_project_on_punch_out: Boolean(payload.require_project_on_punch_out),
        auto_mark_absent_after_shift: Boolean(payload.auto_mark_absent_after_shift),
      };
    } else if (section === 'leave_policy') {
      const monthly = Number(payload.monthly_paid_leave_entitlement);
      if (Number.isNaN(monthly) || monthly < 0 || monthly > 15) {
        return res.status(400).json({ error: 'Monthly paid leave entitlement must be between 0 and 15.' });
      }
      const types = Array.isArray(payload.leave_types)
        ? payload.leave_types.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
        : DEFAULT_COMPANY_SETTINGS.leave_policy.leave_types;
      if (!types.length) {
        return res.status(400).json({ error: 'At least one leave type is required.' });
      }
      clean = {
        monthly_paid_leave_entitlement: monthly,
        annual_paid_leave_entitlement: Number(payload.annual_paid_leave_entitlement ?? monthly * 12),
        carry_forward_enabled: Boolean(payload.carry_forward_enabled),
        leave_types: types,
      };
    } else if (section === 'holiday_policy') {
      clean = {
        include_company_holidays: Boolean(payload.include_company_holidays),
        include_government_holidays: Boolean(payload.include_government_holidays),
        holiday_calendar_label: String(payload.holiday_calendar_label || 'Company & Government Holiday Policy').slice(0, 120),
      };
    } else if (section === 'report_settings') {
      clean = {
        pdf_template: String(payload.pdf_template || 'contractor-standard').slice(0, 60),
        excel_template: String(payload.excel_template || 'contractor-standard').slice(0, 60),
        font_family: ['Arial', 'Calibri', 'Helvetica'].includes(payload.font_family)
          ? payload.font_family
          : 'Arial',
        embed_arial_font: Boolean(payload.embed_arial_font),
        include_signature_block: Boolean(payload.include_signature_block),
      };
    } else if (section === 'notification_settings') {
      clean = {
        attendance_alerts: Boolean(payload.attendance_alerts),
        leave_alerts: Boolean(payload.leave_alerts),
        desktop_notifications: Boolean(payload.desktop_notifications),
      };
    } else if (section === 'security_settings') {
      const minLen = Number(payload.min_password_length);
      const timeout = Number(payload.session_timeout_minutes);
      if (Number.isNaN(minLen) || minLen < 6 || minLen > 32) {
        return res.status(400).json({ error: 'Minimum password length must be between 6 and 32.' });
      }
      if (Number.isNaN(timeout) || timeout < 15 || timeout > 10080) {
        return res.status(400).json({ error: 'Session timeout must be between 15 and 10080 minutes.' });
      }
      clean = {
        min_password_length: minLen,
        require_uppercase: Boolean(payload.require_uppercase),
        require_number: Boolean(payload.require_number),
        require_special_char: Boolean(payload.require_special_char),
        session_timeout_minutes: timeout,
      };
    }

    await getPool().query(
      `INSERT INTO company_settings (Id, \`${col}\`, UpdatedBy)
       VALUES (1, ?, ?)
       ON DUPLICATE KEY UPDATE
         \`${col}\` = VALUES(\`${col}\`),
         UpdatedBy = VALUES(UpdatedBy)`,
      [JSON.stringify(clean), Number(req.user.id)]
    );

    const summaryMap = {
      company: `Updated Company Settings (${clean.name}).`,
      attendance_policy: 'Updated Attendance Settings. Historical records preserved.',
      leave_policy: 'Updated Leave Policy. Existing leave balances preserved.',
      holiday_policy: 'Updated Holiday Policy.',
      report_settings: `Updated Report Settings (font: ${clean.font_family}).`,
      notification_settings: 'Updated Admin Notification Settings.',
      security_settings: `Updated Security Settings (min password: ${clean.min_password_length}, timeout: ${clean.session_timeout_minutes}m).`,
    };
    await recordAuditLog({
      actorUserId: req.user.id,
      actorName,
      category: 'ADMIN_CHANGE',
      actionType: 'UPDATE_SETTINGS',
      targetType: section,
      targetId: '1',
      summary: summaryMap[section] || `Updated ${section}.`,
      details: section === 'company' ? { name: clean.name, address: clean.address, has_logo: Boolean(clean.logo_data_url) } : clean,
    });

    res.json({
      settings: await getCompanySettingsRow(),
      message: 'Settings saved successfully.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Audit Logs (Attendance Corrections + Admin Changes)
router.get('/admin/audit-logs', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const category = req.query.category;
    const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 250);
    const params = [];
    let where = '';
    if (category && category !== 'ALL') {
      where = 'WHERE Category = ?';
      params.push(String(category));
    }
    const [rows] = await getPool().query(
      `SELECT Id, ActorUserId, ActorName, Category, ActionType, TargetType, TargetId, Summary, DetailsJson, CreatedAt
       FROM audit_logs
       ${where}
       ORDER BY CreatedAt DESC, Id DESC
       LIMIT ?`,
      [...params, limit]
    );
    res.json({
      logs: rows.map((r) => ({
        id: r.Id,
        actor_user_id: r.ActorUserId,
        actor_name: r.ActorName,
        category: r.Category,
        action_type: r.ActionType,
        target_type: r.TargetType,
        target_id: r.TargetId,
        summary: r.Summary,
        details: safeJsonParse(r.DetailsJson, null),
        created_at: r.CreatedAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Pure Node.js JSON Backup & Validated Restore
const BACKUP_TABLES = [
  'roles',
  'departments',
  'projects',
  'contractors',
  'users',
  'user_projects',
  'attendance',
  'leave_requests',
  'holidays',
  'weekly_off_settings',
  'user_settings',
  'company_settings',
  'audit_logs',
  'notification_reads',
];

router.get('/admin/backup', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const tables = {};
    const counts = {};
    for (const table of BACKUP_TABLES) {
      const [rows] = await getPool().query(`SELECT * FROM \`${table}\``);
      tables[table] = rows;
      counts[table] = rows.length;
    }

    const backup = {
      format: 'attendflow-json-backup',
      version: 1,
      database: mysqlConfig.database,
      created_at: new Date().toISOString(),
      created_by: req.user.full_name || req.user.employee_name || 'Admin',
      table_counts: counts,
      tables,
    };

    await recordAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.full_name || req.user.employee_name || 'Admin',
      category: 'ADMIN_CHANGE',
      actionType: 'DATABASE_BACKUP',
      targetType: 'database',
      targetId: mysqlConfig.database,
      summary: `Exported JSON database backup (${BACKUP_TABLES.length} tables).`,
      details: counts,
    });

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="attendflow-backup-${stamp}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/admin/restore', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const payload = req.body;
    if (!payload || payload.format !== 'attendflow-json-backup' || typeof payload.tables !== 'object') {
      return res.status(400).json({
        error: 'Invalid backup file. Expected an AttendFlow JSON backup snapshot.',
      });
    }

    const restoreSummary = {};
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      try {
        for (const table of BACKUP_TABLES) {
          const rows = payload.tables[table];
          if (!Array.isArray(rows)) continue;
          await conn.query(`DELETE FROM \`${table}\``);
          if (rows.length > 0) {
            const cols = Object.keys(rows[0]);
            const colList = cols.map((c) => `\`${c}\``).join(', ');
            const placeholders = `(${cols.map(() => '?').join(', ')})`;
            const batchSize = 200;
            for (let i = 0; i < rows.length; i += batchSize) {
              const batch = rows.slice(i, i + batchSize);
              const values = [];
              const batchPlaceholders = batch
                .map((row) => {
                  cols.forEach((c) => values.push(row[c] === undefined ? null : row[c]));
                  return placeholders;
                })
                .join(', ');
              await conn.query(
                `INSERT INTO \`${table}\` (${colList}) VALUES ${batchPlaceholders}`,
                values
              );
            }
          }
          restoreSummary[table] = rows.length;
        }
      } finally {
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      }
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.full_name || req.user.employee_name || 'Admin',
      category: 'ADMIN_CHANGE',
      actionType: 'DATABASE_RESTORE',
      targetType: 'database',
      targetId: mysqlConfig.database,
      summary: `Restored database from JSON backup (${Object.keys(restoreSummary).length} tables).`,
      details: restoreSummary,
    });

    res.json({
      ok: true,
      restored_tables: restoreSummary,
      message: 'Database restored successfully from backup.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

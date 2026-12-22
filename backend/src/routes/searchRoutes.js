import express from 'express';
import { getPool } from '../config/db.js';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';

const router = express.Router();

function escapeLike(str) {
  return String(str).replace(/[\\%_]/g, '\\$&');
}

function buildTokenWhere(concatExpr, tokens) {
  const clauses = [];
  const params = [];
  for (const token of tokens) {
    clauses.push(`${concatExpr} LIKE ? ESCAPE '\\\\'`);
    params.push(`%${escapeLike(token)}%`);
  }
  return { sql: clauses.join(' AND '), params };
}

function scoreMatch(queryLower, tokens, primaryValues = [], secondaryValues = []) {
  const primaries = primaryValues.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
  const secondaries = secondaryValues.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);

  let score = 0;
  for (const p of primaries) {
    if (p === queryLower) score = Math.max(score, 120);
    else if (p.startsWith(queryLower)) score = Math.max(score, 85);
    else if (p.includes(queryLower)) score = Math.max(score, 55);
  }
  for (const s of secondaries) {
    if (s === queryLower) score = Math.max(score, 70);
    else if (s.startsWith(queryLower)) score = Math.max(score, 45);
    else if (s.includes(queryLower)) score = Math.max(score, 25);
  }

  for (const tok of tokens) {
    if (primaries.some((p) => p.includes(tok))) score += 12;
    else if (secondaries.some((s) => s.includes(tok))) score += 5;
  }
  return score;
}

router.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const rawQuery = String(req.query.q || '').trim();
    if (!rawQuery) {
      return res.json({ query: '', results: [], total: 0, hasMore: false });
    }

    const tokens = rawQuery.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
    const queryLower = rawQuery.toLowerCase();
    const mode = req.query.mode === 'all' ? 'all' : 'quick';
    const perTableLimit = mode === 'all' ? 25 : 8;
    const isAdmin = req.user.role_name === 'ADMIN';
    const pool = getPool();

    const queries = [];

    // 1. Employees (ADMIN only — never exposed to standard users)
    if (isAdmin) {
      const empSearch = buildTokenWhere(
        "LOWER(CONCAT_WS(' ', u.EmployeeName, u.PSNumber, u.Username, u.Email, u.Designation, COALESCE(u.ContractorName, ''), COALESCE(d.DepartmentName, ''), COALESCE(p.ProjectName, '')))",
        tokens
      );
      queries.push(
        pool
          .query(
            `SELECT u.Id AS id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
                    u.Username AS username, u.Designation AS designation, u.Status AS user_status,
                    u.ContractorName AS contractor_name, r.RoleName AS role_name,
                    d.DepartmentName AS department_name
             FROM users u
             INNER JOIN roles r ON u.RoleId = r.Id
             INNER JOIN departments d ON u.DepartmentId = d.Id
             LEFT JOIN projects p ON u.ProjectId = p.Id AND p.IsDeleted = 0
             WHERE u.IsDeleted = 0 AND ${empSearch.sql}
             ORDER BY u.EmployeeName ASC
             LIMIT ?`,
            [...empSearch.params, perTableLimit]
          )
          .then(([rows]) =>
            rows.map((u) => ({
              id: `emp-${u.id}`,
              category: 'EMPLOYEES',
              title: u.employee_name,
              location: 'User Management',
              description: `PS ${u.ps_number} · ${u.designation || u.role_name} · ${u.department_name || 'No Dept'}${u.contractor_name ? ` · ${u.contractor_name}` : ''}`,
              badge: u.user_status,
              targetPage: 'admin-users',
              params: {
                recordId: u.id,
                search: u.ps_number,
                highlightKey: `user-${u.id}`,
              },
              score: scoreMatch(
                queryLower,
                tokens,
                [u.employee_name, u.ps_number, u.username],
                [u.designation, u.department_name, u.contractor_name, u.user_status]
              ),
            }))
          )
      );
    } else {
      queries.push(Promise.resolve([]));
    }

    // 2. Projects (Admin sees all; User sees strictly assigned projects)
    const projSearch = buildTokenWhere(
      "LOWER(CONCAT_WS(' ', p.ProjectCode, p.ProjectName, COALESCE(p.Description, ''), p.Status))",
      tokens
    );
    const projScopeSql = isAdmin
      ? ''
      : 'AND (p.Id = (SELECT ProjectId FROM users WHERE Id = ?) OR EXISTS (SELECT 1 FROM user_projects up WHERE up.UserId = ? AND up.ProjectId = p.Id))';
    const projScopeParams = isAdmin ? [] : [Number(req.user.id), Number(req.user.id)];

    queries.push(
      pool
        .query(
          `SELECT p.Id AS id, p.ProjectCode AS project_code, p.ProjectName AS project_name,
                  p.Description AS project_description, p.Status AS project_status,
                  p.StartDate AS start_date, p.EndDate AS end_date
           FROM projects p
           WHERE p.IsDeleted = 0 ${projScopeSql} AND ${projSearch.sql}
           ORDER BY p.ProjectName ASC
           LIMIT ?`,
          [...projScopeParams, ...projSearch.params, perTableLimit]
        )
        .then(([rows]) =>
          rows.map((p) => ({
            id: `proj-${p.id}`,
            category: 'PROJECTS',
            title: `${p.project_code} — ${p.project_name}`,
            location: isAdmin ? 'Project Management' : 'My Profile · Assigned Projects',
            description: p.project_description
              ? `${p.project_status} · ${p.project_description}`
              : `${p.project_status} · ${p.start_date}${p.end_date ? ` → ${p.end_date}` : ' → Ongoing'}`,
            badge: p.project_status,
            targetPage: isAdmin ? 'admin-projects' : 'profile',
            params: isAdmin
              ? {
                  projectId: p.id,
                  recordId: p.id,
                  highlightKey: `project-${p.id}`,
                }
              : {
                  sectionId: 'work-reporting',
                  highlightKey: 'work-reporting',
                },
            score: scoreMatch(
              queryLower,
              tokens,
              [p.project_code, p.project_name],
              [p.project_description, p.project_status]
            ),
          }))
        )
    );

    // 3. Attendance Records (Admin sees all; User sees strictly own attendance)
    const attSearch = buildTokenWhere(
      "LOWER(CONCAT_WS(' ', u.EmployeeName, u.PSNumber, CAST(a.AttendanceDate AS CHAR), a.AttendanceStatus, COALESCE(a.LateReason, ''), COALESCE(a.EarlyExitReason, ''), COALESCE(a.Remarks, ''), COALESCE(d.DepartmentName, '')))",
      tokens
    );
    const attScopeSql = isAdmin ? '' : 'AND a.UserId = ?';
    const attScopeParams = isAdmin ? [] : [Number(req.user.id)];

    queries.push(
      pool
        .query(
          `SELECT a.Id AS id, a.UserId AS user_id, a.AttendanceDate AS attendance_date,
                  a.PunchInTime AS punch_in_time, a.PunchOutTime AS punch_out_time,
                  a.TotalWorkingHours AS total_working_hours, a.AttendanceStatus AS attendance_status,
                  a.LateReason AS late_reason, a.EarlyExitReason AS early_exit_reason,
                  u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
                  d.DepartmentName AS department_name
           FROM attendance a
           INNER JOIN users u ON a.UserId = u.Id
           LEFT JOIN departments d ON u.DepartmentId = d.Id
           WHERE u.IsDeleted = 0 ${attScopeSql} AND ${attSearch.sql}
           ORDER BY a.AttendanceDate DESC, a.Id DESC
           LIMIT ?`,
          [...attScopeParams, ...attSearch.params, perTableLimit]
        )
        .then(([rows]) =>
          rows.map((a) => {
            const reasonNote = a.late_reason
              ? `Late: ${a.late_reason}`
              : a.early_exit_reason
              ? `Early Exit: ${a.early_exit_reason}`
              : `${Number(a.total_working_hours || 0).toFixed(2)}h worked`;
            return {
              id: `att-${a.id}`,
              category: 'ATTENDANCE',
              title: isAdmin
                ? `${a.employee_name} (${a.ps_number}) — ${a.attendance_date}`
                : `Attendance — ${a.attendance_date}`,
              location: isAdmin ? 'Attendance Management' : 'My Attendance',
              description: `${a.attendance_status} · In ${a.punch_in_time || '—'} · Out ${a.punch_out_time || '—'} · ${reasonNote}`,
              badge: a.attendance_status,
              targetPage: isAdmin ? 'admin-attendance' : 'user-history',
              params: isAdmin
                ? {
                    recordId: a.id,
                    date: a.attendance_date,
                    search: a.ps_number,
                    mode: 'all',
                    highlightKey: `att-${a.id}`,
                  }
                : {
                    recordId: a.id,
                    view: 'daily',
                    month: String(a.attendance_date || '').slice(0, 7),
                    highlightKey: `att-${a.id}`,
                  },
              score: scoreMatch(
                queryLower,
                tokens,
                [a.attendance_date, a.employee_name, a.ps_number],
                [a.attendance_status, a.late_reason, a.early_exit_reason, a.department_name]
              ),
            };
          })
        )
    );

    // 4. Leave Requests (Admin sees all; User sees strictly own requests)
    const leaveSearch = buildTokenWhere(
      "LOWER(CONCAT_WS(' ', u.EmployeeName, u.PSNumber, l.LeaveType, l.Status, COALESCE(l.Reason, ''), CAST(l.StartDate AS CHAR), CAST(l.EndDate AS CHAR)))",
      tokens
    );
    const leaveScopeSql = isAdmin ? '' : 'AND l.UserId = ?';
    const leaveScopeParams = isAdmin ? [] : [Number(req.user.id)];

    queries.push(
      pool
        .query(
          `SELECT l.Id AS id, l.UserId AS user_id, l.LeaveType AS leave_type,
                  l.StartDate AS start_date, l.EndDate AS end_date, l.TotalDays AS total_days,
                  l.Reason AS reason, l.Status AS status,
                  u.EmployeeName AS employee_name, u.PSNumber AS ps_number
           FROM leave_requests l
           INNER JOIN users u ON l.UserId = u.Id
           WHERE u.IsDeleted = 0 ${leaveScopeSql} AND ${leaveSearch.sql}
           ORDER BY l.CreatedAt DESC, l.Id DESC
           LIMIT ?`,
          [...leaveScopeParams, ...leaveSearch.params, perTableLimit]
        )
        .then(([rows]) =>
          rows.map((l) => ({
            id: `leave-${l.id}`,
            category: 'LEAVES',
            title: isAdmin
              ? `${l.employee_name} — ${l.leave_type}`
              : `${l.leave_type} (${l.start_date} → ${l.end_date})`,
            location: isAdmin ? 'Leave Management' : 'My Leave',
            description: `${l.start_date} → ${l.end_date} (${l.total_days}d) · ${l.reason || l.status}`,
            badge: l.status,
            targetPage: isAdmin ? 'admin-leaves' : 'user-leaves',
            params: isAdmin
              ? {
                  recordId: l.id,
                  tab: 'requests',
                  statusFilter: 'ALL',
                  search: l.ps_number,
                  highlightKey: `leave-${l.id}`,
                }
              : {
                  recordId: l.id,
                  statusFilter: 'ALL',
                  highlightKey: `leave-${l.id}`,
                },
            score: scoreMatch(
              queryLower,
              tokens,
              [l.leave_type, l.employee_name, l.ps_number],
              [l.status, l.reason, l.start_date, l.end_date]
            ),
          }))
        )
    );

    // 5. Holidays (Visible to all authenticated users)
    const holSearch = buildTokenWhere(
      "LOWER(CONCAT_WS(' ', h.HolidayName, CAST(h.HolidayDate AS CHAR), COALESCE(h.Description, '')))",
      tokens
    );
    queries.push(
      pool
        .query(
          `SELECT h.Id AS id, h.HolidayName AS holiday_name, h.HolidayDate AS holiday_date,
                  h.Description AS description
           FROM holidays h
           WHERE h.IsDeleted = 0 AND ${holSearch.sql}
           ORDER BY h.HolidayDate ASC
           LIMIT ?`,
          [...holSearch.params, perTableLimit]
        )
        .then(([rows]) =>
          rows.map((h) => ({
            id: `hol-${h.id}`,
            category: 'HOLIDAYS',
            title: h.holiday_name,
            location: 'Calendar > Holidays',
            description: `${h.holiday_date}${h.description ? ` · ${h.description}` : ' · Official Company Holiday'}`,
            badge: h.holiday_date,
            targetPage: 'calendar',
            params: {
              recordId: h.id,
              month: String(h.holiday_date || '').slice(0, 7),
              search: h.holiday_name,
              highlightKey: `holiday-${h.id}`,
            },
            score: scoreMatch(
              queryLower,
              tokens,
              [h.holiday_name, h.holiday_date],
              [h.description]
            ),
          }))
        )
    );

    const [employees, projects, attendance, leaves, holidays] = await Promise.all(queries);

    // Deduplicate by id & sort by relevance score
    const combined = [...employees, ...projects, ...attendance, ...leaves, ...holidays]
      .sort((a, b) => b.score - a.score);

    const total = combined.length;
    const maxReturn = mode === 'all' ? 60 : 20;
    const sliced = combined.slice(0, maxReturn);

    return res.json({
      query: rawQuery,
      total,
      hasMore: total > sliced.length,
      results: sliced,
    });
  } catch (err) {
    console.error('[Search Error]', err);
    return res.status(500).json({ error: 'Search query failed' });
  }
});

export default router;

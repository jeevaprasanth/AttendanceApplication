import { getPool, withTransaction } from '../config/db.js';

function mapUserRow(r, assignedProjects = []) {
  if (!r) return null;
  const normalizedProjects =
    assignedProjects.length > 0
      ? assignedProjects
      : r.ProjectId
      ? [
          {
            id: r.ProjectId,
            project_code: r.ProjectCode,
            project_name: r.ProjectName,
            project_status: r.ProjectStatus || 'Active',
          },
        ]
      : [];
  return {
    id: r.Id,
    employee_name: r.EmployeeName,
    full_name: r.EmployeeName,
    ps_number: r.PSNumber,
    username: r.Username,
    password_hash: r.PasswordHash,
    must_change_password: Boolean(r.MustChangePassword),
    email: r.Email,
    mobile_number: r.MobileNumber,
    contact_number: r.ContactNumber || r.MobileNumber || '',
    emergency_contact_number: r.EmergencyContactNumber || '',
    designation: r.Designation,
    department_id: r.DepartmentId,
    assigned_project_id: r.ProjectId,
    assigned_project_ids: normalizedProjects.map((p) => p.id),
    assigned_projects: normalizedProjects,
    current_working_project_id: r.CurrentProjectId || r.ProjectId || null,
    current_working_project_name: r.CurrentProjectName || r.ProjectName || '',
    current_working_project_code: r.CurrentProjectCode || r.ProjectCode || '',
    role_id: r.RoleId,
    reporting_manager: r.ReportingManager,
    reporting_manager_id: r.ReportingManagerId ? Number(r.ReportingManagerId) : null,
    reporting_manager_designation: r.ReportingManagerDesignation || '',
    profile_image_url: r.ProfileImageUrl || '',
    contractor_name: r.ContractorName || '',
    joining_date: r.JoiningDate,
    employment_type: r.EmploymentType || '',
    work_location: r.WorkLocation || '',
    user_status: r.Status,
    leave_balance_casual: r.CasualLeaveBalance,
    leave_balance_sick: r.SickLeaveBalance,
    leave_balance_earned: r.EarnedLeaveBalance,
    menstrual_leave_balance: Number(r.MenstrualLeaveBalance ?? 0),
    optional_leave_balance: Number(r.OptionalLeaveBalance ?? 0),
    monthly_leave_entitlement: Number(r.MonthlyLeaveEntitlement ?? 2),
    carry_forward_leave: Boolean(r.CarryForwardLeave),
    auth_provider: r.AuthProvider,
    external_sso_id: r.ExternalSsoId,
    role_name: r.RoleName,
    department_name: r.DepartmentName,
    department_code: r.DepartmentCode,
    project_name: r.ProjectName,
    project_code: r.ProjectCode,
  };
}

const USER_SELECT_COLUMNS = `
  SELECT
    u.Id, u.EmployeeName, u.PSNumber, u.Username, u.PasswordHash, u.MustChangePassword,
    u.Email, u.MobileNumber, u.ContactNumber, u.EmergencyContactNumber, u.Designation, u.DepartmentId, u.ProjectId, u.CurrentProjectId, u.RoleId,
    u.ReportingManager, u.ReportingManagerId, u.ReportingManagerDesignation, u.ContractorName, u.ProfileImageUrl,
    u.JoiningDate, u.EmploymentType, u.WorkLocation, u.Status, u.CasualLeaveBalance, u.SickLeaveBalance,
    u.EarnedLeaveBalance, u.MonthlyLeaveEntitlement, u.MenstrualLeaveBalance, u.OptionalLeaveBalance, u.CarryForwardLeave,
    u.AuthProvider, u.ExternalSsoId,
    r.RoleName,
    d.DepartmentName, d.DepartmentCode,
    p.ProjectName, p.ProjectCode, p.Status AS ProjectStatus,
    cp.ProjectName AS CurrentProjectName, cp.ProjectCode AS CurrentProjectCode
  FROM users u
  INNER JOIN roles r ON u.RoleId = r.Id
  INNER JOIN departments d ON u.DepartmentId = d.Id
  LEFT JOIN projects p ON u.ProjectId = p.Id AND p.IsDeleted = 0
  LEFT JOIN projects cp ON u.CurrentProjectId = cp.Id AND cp.IsDeleted = 0
`;

async function loadUserProjectsMap(userId = null) {
  const where = ['p.IsDeleted = 0'];
  const params = [];
  if (userId) {
    where.push('up.UserId = ?');
    params.push(Number(userId));
  }
  const [rows] = await getPool().query(
    `SELECT up.UserId AS user_id, p.Id AS id, p.ProjectCode AS project_code, p.ProjectName AS project_name, p.Status AS project_status
     FROM user_projects up
     INNER JOIN projects p ON up.ProjectId = p.Id
     WHERE ${where.join(' AND ')}
     ORDER BY up.CreatedAt ASC, p.Id ASC`,
    params
  );
  const byUser = new Map();
  for (const row of rows) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
    byUser.get(row.user_id).push({
      id: row.id,
      project_code: row.project_code,
      project_name: row.project_name,
      project_status: row.project_status || 'Active',
    });
  }
  return byUser;
}

async function syncUserProjects(conn, userId, primaryProjectId, projectIdsInput) {
  const uniqueIds = new Set();
  if (primaryProjectId) uniqueIds.add(Number(primaryProjectId));
  if (Array.isArray(projectIdsInput)) {
    for (const pid of projectIdsInput) {
      if (pid) uniqueIds.add(Number(pid));
    }
  }
  await conn.query('DELETE FROM user_projects WHERE UserId = ?', [Number(userId)]);
  for (const pid of uniqueIds) {
    await conn.query(
      'INSERT IGNORE INTO user_projects (UserId, ProjectId) VALUES (?, ?)',
      [Number(userId), pid]
    );
  }
}

async function resolveOrCreateDepartmentId(conn, departmentName) {
  const cleanName = String(departmentName || '').trim();
  if (!cleanName) return null;

  const [existing] = await conn.query(
    'SELECT Id FROM departments WHERE IsDeleted = 0 AND LOWER(TRIM(DepartmentName)) = LOWER(?) LIMIT 1',
    [cleanName]
  );
  if (existing[0]?.Id) return existing[0].Id;

  const baseCode =
    cleanName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 14) || 'DEPT';

  let candidateCode = baseCode;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const [dupCode] = await conn.query(
      'SELECT Id FROM departments WHERE UPPER(DepartmentCode) = UPPER(?) LIMIT 1',
      [candidateCode]
    );
    if (!dupCode[0]) break;
    candidateCode = `${baseCode.slice(0, 10)}${Math.floor(100 + Math.random() * 900)}`;
  }

  const [ins] = await conn.query(
    'INSERT INTO departments (DepartmentName, DepartmentCode) VALUES (?, ?)',
    [cleanName, candidateCode]
  );
  return ins.insertId;
}

export const store = {
  async getRoles() {
    const [rows] = await getPool().query(
      'SELECT Id AS id, RoleName AS name, Description AS description FROM roles ORDER BY Id ASC'
    );
    return rows;
  },

  async getDepartments() {
    const [rows] = await getPool().query(
      `SELECT Id AS id, DepartmentName AS name, DepartmentCode AS code, Description AS description
       FROM departments
       WHERE IsDeleted = 0
       ORDER BY Id ASC`
    );
    return rows;
  },

  async createDepartment({ name, code, description }) {
    return withTransaction(async (conn) => {
      const [res] = await conn.query(
        'INSERT INTO departments (DepartmentName, DepartmentCode, Description) VALUES (?, ?, ?)',
        [name, code, description || null]
      );
      const [rows] = await conn.query(
        'SELECT Id AS id, DepartmentName AS name, DepartmentCode AS code, Description AS description FROM departments WHERE Id = ?',
        [res.insertId]
      );
      return rows[0];
    });
  },

  async getProjects() {
    const [rows] = await getPool().query(`
      SELECT
        p.Id AS id,
        p.ProjectCode AS project_code,
        p.ProjectName AS project_name,
        p.Description AS project_description,
        p.StartDate AS start_date,
        p.EndDate AS end_date,
        p.Status AS project_status,
        p.CreatedAt AS created_at,
        p.UpdatedAt AS updated_at,
        COUNT(u.Id) AS assigned_users_count
      FROM projects p
      LEFT JOIN users u ON u.ProjectId = p.Id AND u.IsDeleted = 0
      WHERE p.IsDeleted = 0
      GROUP BY p.Id, p.ProjectCode, p.ProjectName, p.Description, p.StartDate, p.EndDate, p.Status, p.CreatedAt, p.UpdatedAt
      ORDER BY p.Id DESC
    `);
    return rows;
  },

  async createProject(payload) {
    return withTransaction(async (conn) => {
      const [res] = await conn.query(
        'INSERT INTO projects (ProjectCode, ProjectName, Description, StartDate, EndDate, Status) VALUES (?, ?, ?, ?, ?, ?)',
        [
          payload.project_code,
          payload.project_name,
          payload.project_description || null,
          payload.start_date,
          payload.end_date || null,
          payload.project_status || 'Active',
        ]
      );
      const [rows] = await conn.query(
        `SELECT Id AS id, ProjectCode AS project_code, ProjectName AS project_name,
                Description AS project_description, StartDate AS start_date,
                EndDate AS end_date, Status AS project_status
         FROM projects WHERE Id = ?`,
        [res.insertId]
      );
      return rows[0];
    });
  },

  async updateProject(id, updates) {
    return withTransaction(async (conn) => {
      const map = {
        project_code: 'ProjectCode',
        project_name: 'ProjectName',
        project_description: 'Description',
        start_date: 'StartDate',
        end_date: 'EndDate',
        project_status: 'Status',
      };
      const sets = [];
      const vals = [];
      for (const [jsKey, col] of Object.entries(map)) {
        if (updates[jsKey] !== undefined) {
          sets.push(`${col} = ?`);
          vals.push(updates[jsKey] === '' ? null : updates[jsKey]);
        }
      }
      if (sets.length) {
        vals.push(Number(id));
        await conn.query(`UPDATE projects SET ${sets.join(', ')} WHERE Id = ? AND IsDeleted = 0`, vals);
      }
      const [rows] = await conn.query(
        `SELECT Id AS id, ProjectCode AS project_code, ProjectName AS project_name,
                Description AS project_description, StartDate AS start_date,
                EndDate AS end_date, Status AS project_status
         FROM projects WHERE Id = ? AND IsDeleted = 0`,
        [Number(id)]
      );
      return rows[0] || null;
    });
  },

  async deleteProject(id) {
    return withTransaction(async (conn) => {
      await conn.query('DELETE FROM user_projects WHERE ProjectId = ?', [Number(id)]);
      await conn.query('UPDATE users SET ProjectId = NULL WHERE ProjectId = ?', [Number(id)]);
      await conn.query('UPDATE projects SET IsDeleted = 1, DeletedAt = UTC_TIMESTAMP() WHERE Id = ?', [Number(id)]);
      return true;
    });
  },

  async getContractors() {
    const [rows] = await getPool().query(
      `SELECT ContractorName AS name
       FROM contractors
       WHERE IsDeleted = 0
       UNION
       SELECT DISTINCT TRIM(ContractorName) AS name
       FROM users
       WHERE IsDeleted = 0 AND ContractorName IS NOT NULL AND TRIM(ContractorName) <> ''
       ORDER BY name ASC`
    );
    return rows.map((r) => r.name).filter(Boolean);
  },

  async createContractor(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    await withTransaction(async (conn) => {
      await conn.query(
        'INSERT IGNORE INTO contractors (ContractorName, IsDeleted) VALUES (?, 0)',
        [clean]
      );
    });
    return clean;
  },

  async getUsers() {
    const [rows] = await getPool().query(`${USER_SELECT_COLUMNS} WHERE u.IsDeleted = 0 ORDER BY u.Id ASC`);
    const projMap = await loadUserProjectsMap();
    return rows.map((r) => mapUserRow(r, projMap.get(r.Id) || []));
  },

  async getUserById(id) {
    const [rows] = await getPool().query(
      `${USER_SELECT_COLUMNS} WHERE u.Id = ? AND u.IsDeleted = 0`,
      [Number(id)]
    );
    if (!rows[0]) return null;
    const projMap = await loadUserProjectsMap(rows[0].Id);
    return mapUserRow(rows[0], projMap.get(rows[0].Id) || []);
  },

  async getUserByPsNumber(psNumber) {
    const [rows] = await getPool().query(
      `${USER_SELECT_COLUMNS}
       WHERE u.IsDeleted = 0
         AND UPPER(u.PSNumber) = UPPER(?)`,
      [String(psNumber).trim()]
    );
    if (!rows[0]) return null;
    const projMap = await loadUserProjectsMap(rows[0].Id);
    return mapUserRow(rows[0], projMap.get(rows[0].Id) || []);
  },

  async createUser(payload) {
    const insertedId = await withTransaction(async (conn) => {
      const contractor = String(payload.contractor_name || '').trim() || null;
      if (contractor) {
        await conn.query('INSERT IGNORE INTO contractors (ContractorName, IsDeleted) VALUES (?, 0)', [contractor]);
      }
      const resolvedDepartmentId = payload.department_name
        ? await resolveOrCreateDepartmentId(conn, payload.department_name)
        : Number(payload.department_id);
      const primaryProjId =
        payload.assigned_project_id
          ? Number(payload.assigned_project_id)
          : Array.isArray(payload.assigned_project_ids) && payload.assigned_project_ids[0]
          ? Number(payload.assigned_project_ids[0])
          : null;
      const [res] = await conn.query(
        `INSERT INTO users (
          EmployeeName, PSNumber, Username, PasswordHash, MustChangePassword,
          Email, MobileNumber, ContactNumber, EmergencyContactNumber, Designation, DepartmentId, ProjectId, RoleId,
          ReportingManager, ReportingManagerId, ReportingManagerDesignation, ContractorName, JoiningDate, EmploymentType, WorkLocation, Status,
          CasualLeaveBalance, SickLeaveBalance, EarnedLeaveBalance,
          MonthlyLeaveEntitlement, MenstrualLeaveBalance, OptionalLeaveBalance, CarryForwardLeave, ProfileImageUrl, AuthProvider
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOCAL')`,
        [
          payload.employee_name,
          payload.ps_number,
          payload.username,
          payload.password_hash,
          payload.must_change_password ? 1 : 0,
          payload.email || null,
          payload.mobile_number || null,
          payload.contact_number || null,
          payload.emergency_contact_number || null,
          payload.designation,
          resolvedDepartmentId,
          primaryProjId,
          Number(payload.role_id || 2),
          payload.reporting_manager || null,
          payload.reporting_manager_id ? Number(payload.reporting_manager_id) : null,
          payload.reporting_manager_designation || null,
          contractor,
          payload.joining_date || null,
          payload.employment_type || null,
          payload.work_location || null,
          payload.user_status || 'Active',
          payload.leave_balance_casual ?? 10,
          payload.leave_balance_sick ?? 10,
          payload.leave_balance_earned ?? 15,
          Number(payload.monthly_leave_entitlement ?? 2),
          Math.max(0, Number(payload.menstrual_leave_balance ?? 0)),
          Math.max(0, Number(payload.optional_leave_balance ?? 0)),
          payload.carry_forward_leave ? 1 : 0,
          payload.profile_image_url || null,
        ]
      );
      await syncUserProjects(conn, res.insertId, primaryProjId, payload.assigned_project_ids);
      return res.insertId;
    });
    return this.getUserById(insertedId);
  },

  async updateUser(id, updates) {
    await withTransaction(async (conn) => {
      const nextUpdates = { ...updates };
      if (nextUpdates.department_name !== undefined && String(nextUpdates.department_name || '').trim()) {
        nextUpdates.department_id = await resolveOrCreateDepartmentId(conn, nextUpdates.department_name);
      }
      const map = {
        employee_name: 'EmployeeName',
        ps_number: 'PSNumber',
        username: 'Username',
        password_hash: 'PasswordHash',
        must_change_password: 'MustChangePassword',
        role_id: 'RoleId',
        designation: 'Designation',
        department_id: 'DepartmentId',
        assigned_project_id: 'ProjectId',
        reporting_manager: 'ReportingManager',
        reporting_manager_id: 'ReportingManagerId',
        reporting_manager_designation: 'ReportingManagerDesignation',
        profile_image_url: 'ProfileImageUrl',
        contractor_name: 'ContractorName',
        email: 'Email',
        mobile_number: 'MobileNumber',
        contact_number: 'ContactNumber',
        emergency_contact_number: 'EmergencyContactNumber',
        joining_date: 'JoiningDate',
        employment_type: 'EmploymentType',
        work_location: 'WorkLocation',
        user_status: 'Status',
        leave_balance_casual: 'CasualLeaveBalance',
        leave_balance_sick: 'SickLeaveBalance',
        leave_balance_earned: 'EarnedLeaveBalance',
        monthly_leave_entitlement: 'MonthlyLeaveEntitlement',
        menstrual_leave_balance: 'MenstrualLeaveBalance',
        optional_leave_balance: 'OptionalLeaveBalance',
        carry_forward_leave: 'CarryForwardLeave',
      };
      if (nextUpdates.contractor_name && String(nextUpdates.contractor_name).trim()) {
        await conn.query('INSERT IGNORE INTO contractors (ContractorName, IsDeleted) VALUES (?, 0)', [
          String(nextUpdates.contractor_name).trim(),
        ]);
      }
      const sets = [];
      const vals = [];
      for (const [jsKey, col] of Object.entries(map)) {
        if (nextUpdates[jsKey] !== undefined) {
          sets.push(`${col} = ?`);
          if (jsKey === 'carry_forward_leave' || jsKey === 'must_change_password') {
            vals.push(nextUpdates[jsKey] ? 1 : 0);
          } else {
            vals.push(nextUpdates[jsKey] === '' ? null : nextUpdates[jsKey]);
          }
        }
      }
      if (sets.length) {
        vals.push(Number(id));
        await conn.query(`UPDATE users SET ${sets.join(', ')} WHERE Id = ? AND IsDeleted = 0`, vals);
      }
      if (updates.assigned_project_ids !== undefined || updates.assigned_project_id !== undefined) {
        const [curRows] = await conn.query('SELECT ProjectId FROM users WHERE Id = ?', [Number(id)]);
        const primaryId =
          updates.assigned_project_id !== undefined
            ? updates.assigned_project_id
              ? Number(updates.assigned_project_id)
              : null
            : curRows[0]?.ProjectId || null;
        if (Array.isArray(updates.assigned_project_ids)) {
          await syncUserProjects(conn, id, primaryId, updates.assigned_project_ids);
        } else if (primaryId) {
          await conn.query('INSERT IGNORE INTO user_projects (UserId, ProjectId) VALUES (?, ?)', [
            Number(id),
            primaryId,
          ]);
        }
      }
    });
    return this.getUserById(id);
  },

  async deleteUser(id) {
    return withTransaction(async (conn) => {
      await conn.query('UPDATE user_sessions SET Revoked = 1 WHERE UserId = ?', [Number(id)]);
      await conn.query(
        "UPDATE users SET IsDeleted = 1, DeletedAt = UTC_TIMESTAMP(), Status = 'Inactive' WHERE Id = ?",
        [Number(id)]
      );
      return true;
    });
  },

  async getAttendance({ userId, date, startDate, endDate, departmentId, projectId, status } = {}) {
    const where = ['u.IsDeleted = 0'];
    const params = [];
    if (userId) { where.push('a.UserId = ?'); params.push(Number(userId)); }
    if (date) { where.push('a.AttendanceDate = ?'); params.push(date); }
    if (startDate) { where.push('a.AttendanceDate >= ?'); params.push(startDate); }
    if (endDate) { where.push('a.AttendanceDate <= ?'); params.push(endDate); }
    if (departmentId) { where.push('u.DepartmentId = ?'); params.push(Number(departmentId)); }
    if (projectId) { where.push('u.ProjectId = ?'); params.push(Number(projectId)); }
    if (status) { where.push('a.AttendanceStatus = ?'); params.push(status); }

    const [rows] = await getPool().query(
      `SELECT
         a.Id AS id, a.UserId AS user_id, a.ProjectId AS project_id, a.AttendanceDate AS attendance_date,
         a.PunchInTime AS punch_in_time, a.PunchOutTime AS punch_out_time,
         a.TotalWorkingHours AS total_working_hours, a.AttendanceStatus AS attendance_status,
         a.IsLate AS is_late, a.LateReason AS late_reason,
         a.IsEarlyLogout AS is_early_logout, a.IsEarlyLogout AS early_exit,
         a.EarlyExitReason AS early_exit_reason,
         a.Remarks AS remarks, a.CreatedAt AS created_at,
         u.EmployeeName AS employee_name, u.PSNumber AS ps_number, u.Username AS username,
         u.Designation AS designation, u.DepartmentId AS department_id, u.ProjectId AS assigned_project_id,
         d.DepartmentName AS department_name, p.ProjectName AS project_name, p.ProjectCode AS project_code,
         ap.ProjectName AS recorded_project_name, ap.ProjectCode AS recorded_project_code
       FROM attendance a
       INNER JOIN users u ON a.UserId = u.Id
       INNER JOIN departments d ON u.DepartmentId = d.Id
       LEFT JOIN projects p ON COALESCE(a.ProjectId, u.ProjectId) = p.Id AND p.IsDeleted = 0
       LEFT JOIN projects ap ON a.ProjectId = ap.Id AND ap.IsDeleted = 0
       WHERE ${where.join(' AND ')}
       ORDER BY a.AttendanceDate DESC, u.Id ASC`,
      params
    );
    return rows;
  },

  async createPunchIn({ user_id, project_id, attendance_date, punch_in_time, attendance_status, is_late, late_reason, remarks }) {
    await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO attendance (UserId, ProjectId, AttendanceDate, PunchInTime, TotalWorkingHours, AttendanceStatus, IsLate, LateReason, IsEarlyLogout, EarlyExitReason, Remarks)
         VALUES (?, ?, ?, ?, 0.00, ?, ?, ?, 0, NULL, ?)`,
        [
          Number(user_id),
          project_id ? Number(project_id) : null,
          attendance_date,
          punch_in_time,
          attendance_status,
          is_late ? 1 : 0,
          late_reason || null,
          remarks || null,
        ]
      );
    });
    const rows = await this.getAttendance({ userId: user_id, date: attendance_date });
    return rows[0];
  },

  async getAuthorizedPunchProjects() {
    const [allActiveRows] = await getPool().query(
      `SELECT
         p.Id AS id,
         p.ProjectCode AS project_code,
         p.ProjectName AS project_name,
         p.Status AS project_status
       FROM projects p
       WHERE p.IsDeleted = 0
         AND p.Status = 'Active'
       ORDER BY p.ProjectName ASC`
    );

    return {
      mode: 'all_active',
      projects: allActiveRows.map((r) => ({
        id: r.id,
        project_code: r.project_code,
        project_name: r.project_name,
        project_status: r.project_status,
      })),
    };
  },

  async updatePunchOut({
    user_id,
    attendance_date,
    punch_out_time,
    total_working_hours,
    attendance_status,
    project_id,
    is_early_logout,
    early_exit,
    early_exit_reason,
  }) {
    const earlyFlag = early_exit !== undefined ? early_exit : is_early_logout;
    await withTransaction(async (conn) => {
      const [existingRows] = await conn.query(
        'SELECT Id, PunchInTime, PunchOutTime FROM attendance WHERE UserId = ? AND AttendanceDate = ? FOR UPDATE',
        [Number(user_id), attendance_date]
      );
      const current = existingRows[0];
      if (!current || !current.PunchInTime) {
        throw Object.assign(new Error('Punch Out is allowed only after Punch In.'), { statusCode: 400 });
      }

      await conn.query(
        `UPDATE attendance
         SET PunchOutTime = ?,
             TotalWorkingHours = ?,
             AttendanceStatus = ?,
             ProjectId = ?,
             IsEarlyLogout = ?,
             EarlyExitReason = ?
         WHERE Id = ?`,
        [
          punch_out_time,
          Number(total_working_hours),
          attendance_status,
          project_id ? Number(project_id) : null,
          earlyFlag ? 1 : 0,
          early_exit_reason || null,
          current.Id,
        ]
      );
    });
    const rows = await this.getAttendance({ userId: user_id, date: attendance_date });
    return rows[0];
  },

  async getLeaveRequests({ userId, status } = {}) {
    const where = ['u.IsDeleted = 0'];
    const params = [];
    if (userId) { where.push('l.UserId = ?'); params.push(Number(userId)); }
    if (status) { where.push('l.Status = ?'); params.push(status); }

    const [rows] = await getPool().query(
      `SELECT
         l.Id AS id, l.UserId AS user_id, l.LeaveType AS leave_type,
         l.StartDate AS start_date, l.EndDate AS end_date, l.TotalDays AS days_count,
         l.Reason AS reason, l.Status AS status, l.ApprovedBy AS reviewed_by,
         l.ApprovedDate AS reviewed_at, l.ReviewComment AS review_comment, l.CreatedAt AS created_at,
         u.EmployeeName AS employee_name, u.PSNumber AS ps_number, u.Designation AS designation,
         d.DepartmentName AS department_name, p.ProjectName AS project_name,
         rev.EmployeeName AS reviewer_name
       FROM leave_requests l
       INNER JOIN users u ON l.UserId = u.Id
       INNER JOIN departments d ON u.DepartmentId = d.Id
       LEFT JOIN projects p ON u.ProjectId = p.Id AND p.IsDeleted = 0
       LEFT JOIN users rev ON l.ApprovedBy = rev.Id
       WHERE ${where.join(' AND ')}
       ORDER BY l.Id DESC`,
      params
    );
    return rows;
  },

  async createLeaveRequest(payload) {
    const createdId = await withTransaction(async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO leave_requests (UserId, LeaveType, StartDate, EndDate, TotalDays, Reason, Status)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
        [
          Number(payload.user_id),
          payload.leave_type,
          payload.start_date,
          payload.end_date,
          Number(payload.days_count),
          payload.reason,
        ]
      );
      return res.insertId;
    });
    const all = await this.getLeaveRequests();
    return all.find((r) => r.id === createdId);
  },

  async reviewLeaveRequest(id, { status, reviewed_by, review_comment }) {
    const LEAVE_BALANCE_COLUMN_MAP = {
      'Casual Leave': 'CasualLeaveBalance',
      'Sick Leave': 'SickLeaveBalance',
      'Earned Leave': 'EarnedLeaveBalance',
      'Menstrual Leave': 'MenstrualLeaveBalance',
      'Optional Leave': 'OptionalLeaveBalance',
      'Paid Leave': 'MonthlyLeaveEntitlement',
    };

    const isUnlimitedLeaveType = (t) => t === 'LOP - Loss of Pay' || t === 'Unpaid Leave';

    await withTransaction(async (conn) => {
      const [existingRows] = await conn.query(
        'SELECT Id, UserId, LeaveType, TotalDays, Status FROM leave_requests WHERE Id = ? FOR UPDATE',
        [Number(id)]
      );
      const prev = existingRows[0];
      if (!prev) throw Object.assign(new Error('Leave request not found'), { statusCode: 404 });
      if (prev.Status !== 'Pending') {
        throw Object.assign(
          new Error(`Request already reviewed (${prev.Status}).`),
          { statusCode: 409 }
        );
      }

      const [allocRows] = await conn.query(
        'SELECT LeaveType, AllocatedDays FROM leave_type_allocations WHERE LeaveRequestId = ?',
        [Number(id)]
      );
      const allocations =
        allocRows.length > 0
          ? allocRows.map((a) => ({ leave_type: a.LeaveType, days: Number(a.AllocatedDays) }))
          : [{ leave_type: prev.LeaveType, days: Number(prev.TotalDays) }];

      if (prev.Status !== 'Approved' && status === 'Approved') {
        const [userRows] = await conn.query(
          `SELECT Id, CasualLeaveBalance, SickLeaveBalance, EarnedLeaveBalance,
                  MenstrualLeaveBalance, OptionalLeaveBalance, MonthlyLeaveEntitlement
           FROM users WHERE Id = ? FOR UPDATE`,
          [Number(prev.UserId)]
        );
        const u = userRows[0];
        if (!u) throw Object.assign(new Error('Employee record not found'), { statusCode: 404 });

        // Aggregate deductions per leave type column
        const deductions = new Map();
        for (const alloc of allocations) {
          if (isUnlimitedLeaveType(alloc.leave_type)) continue;
          const col = LEAVE_BALANCE_COLUMN_MAP[alloc.leave_type];
          if (!col) continue;
          deductions.set(alloc.leave_type, {
            col,
            days: Number(((deductions.get(alloc.leave_type)?.days || 0) + Number(alloc.days || 0)).toFixed(1)),
          });
        }

        // Verify sufficient balance before deducting (prevents negative balances)
        for (const [lt, info] of deductions.entries()) {
          const currentVal = Number(u[info.col] ?? 0);
          if (info.days > currentVal + 0.001) {
            throw Object.assign(
              new Error(
                `Insufficient ${lt} balance. Available: ${currentVal} days. Requested: ${info.days} days.`
              ),
              { statusCode: 400 }
            );
          }
        }

        // Deduct approved days atomically
        for (const info of deductions.values()) {
          await conn.query(
            `UPDATE users
             SET ${info.col} = GREATEST(0, ${info.col} - ?)
             WHERE Id = ?`,
            [info.days, Number(prev.UserId)]
          );
        }
      } else if (prev.Status === 'Approved' && status === 'Rejected') {
        // Restore previously deducted balance exactly once if an approved leave is rejected/cancelled
        const restores = new Map();
        for (const alloc of allocations) {
          if (isUnlimitedLeaveType(alloc.leave_type)) continue;
          const col = LEAVE_BALANCE_COLUMN_MAP[alloc.leave_type];
          if (!col) continue;
          restores.set(col, Number(((restores.get(col) || 0) + Number(alloc.days || 0)).toFixed(1)));
        }
        for (const [col, days] of restores.entries()) {
          await conn.query(
            `UPDATE users SET ${col} = ${col} + ? WHERE Id = ?`,
            [days, Number(prev.UserId)]
          );
        }
      }

      await conn.query(
        'UPDATE leave_requests SET Status = ?, ApprovedBy = ?, ApprovedDate = UTC_TIMESTAMP(), ReviewComment = ? WHERE Id = ?',
        [status, Number(reviewed_by), review_comment || null, Number(id)]
      );
    });
    const all = await this.getLeaveRequests();
    return all.find((r) => r.id === Number(id)) || null;
  },

  async getHolidays() {
    const [rows] = await getPool().query(
      `SELECT Id AS id, HolidayName AS holiday_name, HolidayDate AS holiday_date, Description AS description,
              COALESCE(HolidayType, 'COMPANY') AS holiday_type
       FROM holidays
       WHERE IsDeleted = 0
       ORDER BY HolidayDate ASC`
    );
    return rows;
  },

  async createHoliday(payload) {
    const cleanName = String(payload.holiday_name || '').trim();
    const cleanDate = String(payload.holiday_date || '').slice(0, 10);
    const cleanDesc = payload.description ? String(payload.description).trim() : null;
    const holidayType = payload.holiday_type || 'COMPANY';

    return withTransaction(async (conn) => {
      const [existingActive] = await conn.query(
        'SELECT Id, HolidayName FROM holidays WHERE HolidayDate = ? AND IsDeleted = 0 LIMIT 1',
        [cleanDate]
      );
      if (existingActive.length > 0) {
        throw new Error(`A company holiday already exists on ${cleanDate} (${existingActive[0].HolidayName}).`);
      }

      const [existingDeleted] = await conn.query(
        'SELECT Id FROM holidays WHERE HolidayDate = ? AND HolidayName = ? AND IsDeleted = 1 LIMIT 1',
        [cleanDate, cleanName]
      );

      let targetId;
      if (existingDeleted.length > 0) {
        targetId = existingDeleted[0].Id;
        await conn.query(
          'UPDATE holidays SET Description = ?, HolidayType = ?, IsDeleted = 0, DeletedAt = NULL WHERE Id = ?',
          [cleanDesc, holidayType, targetId]
        );
      } else {
        const [res] = await conn.query(
          'INSERT INTO holidays (HolidayName, HolidayDate, Description, HolidayType) VALUES (?, ?, ?, ?)',
          [cleanName, cleanDate, cleanDesc, holidayType]
        );
        targetId = res.insertId;
      }

      const [rows] = await conn.query(
        `SELECT Id AS id, HolidayName AS holiday_name, HolidayDate AS holiday_date, Description AS description,
                COALESCE(HolidayType, 'COMPANY') AS holiday_type
         FROM holidays WHERE Id = ?`,
        [targetId]
      );
      return rows[0];
    });
  },

  async updateHoliday(id, updates) {
    const cleanName = String(updates.holiday_name || '').trim();
    const cleanDate = String(updates.holiday_date || '').slice(0, 10);
    const cleanDesc = updates.description ? String(updates.description).trim() : null;

    return withTransaction(async (conn) => {
      const [dup] = await conn.query(
        'SELECT Id, HolidayName FROM holidays WHERE HolidayDate = ? AND Id <> ? AND IsDeleted = 0 LIMIT 1',
        [cleanDate, Number(id)]
      );
      if (dup.length > 0) {
        throw new Error(`Another holiday already exists on ${cleanDate} (${dup[0].HolidayName}).`);
      }

      await conn.query(
        'UPDATE holidays SET HolidayName = ?, HolidayDate = ?, Description = ? WHERE Id = ? AND IsDeleted = 0',
        [cleanName, cleanDate, cleanDesc, Number(id)]
      );
      const [rows] = await conn.query(
        `SELECT Id AS id, HolidayName AS holiday_name, HolidayDate AS holiday_date, Description AS description,
                COALESCE(HolidayType, 'COMPANY') AS holiday_type
         FROM holidays WHERE Id = ? AND IsDeleted = 0`,
        [Number(id)]
      );
      return rows[0] || null;
    });
  },

  async deleteHoliday(id) {
    return withTransaction(async (conn) => {
      await conn.query('UPDATE holidays SET IsDeleted = 1, DeletedAt = UTC_TIMESTAMP() WHERE Id = ?', [Number(id)]);
      return true;
    });
  },

  async syncGujaratObservedHolidays(year, selectedHolidays = []) {
    const yPrefix = `${Number(year)}-`;
    const selectedByDate = new Map(
      selectedHolidays.map((h) => [String(h.holiday_date).slice(0, 10), h])
    );

    return withTransaction(async (conn) => {
      const [existingObserved] = await conn.query(
        `SELECT Id, HolidayDate FROM holidays
         WHERE IsDeleted = 0 AND HolidayType = 'GUJARAT_OBSERVED' AND HolidayDate LIKE ?`,
        [`${yPrefix}%`]
      );

      for (const row of existingObserved) {
        const isoDate = String(row.HolidayDate).slice(0, 10);
        if (!selectedByDate.has(isoDate)) {
          await conn.query(
            'UPDATE holidays SET IsDeleted = 1, DeletedAt = UTC_TIMESTAMP() WHERE Id = ?',
            [row.Id]
          );
        }
      }

      for (const [isoDate, h] of selectedByDate.entries()) {
        const [activeOnDate] = await conn.query(
          'SELECT Id, HolidayType FROM holidays WHERE HolidayDate = ? AND IsDeleted = 0 LIMIT 1',
          [isoDate]
        );
        if (activeOnDate.length > 0) {
          continue;
        }

        const [deletedMatch] = await conn.query(
          'SELECT Id FROM holidays WHERE HolidayDate = ? AND HolidayName = ? AND IsDeleted = 1 LIMIT 1',
          [isoDate, h.holiday_name]
        );
        if (deletedMatch.length > 0) {
          await conn.query(
            `UPDATE holidays SET Description = ?, HolidayType = 'GUJARAT_OBSERVED', IsDeleted = 0, DeletedAt = NULL WHERE Id = ?`,
            [h.description || null, deletedMatch[0].Id]
          );
        } else {
          await conn.query(
            `INSERT INTO holidays (HolidayName, HolidayDate, Description, HolidayType)
             VALUES (?, ?, ?, 'GUJARAT_OBSERVED')`,
            [h.holiday_name, isoDate, h.description || null]
          );
        }
      }
    });
  },

  async createSession({ user_id, token_jti, expires_at }) {
    const mysqlDatetime = new Date(expires_at).toISOString().slice(0, 19).replace('T', ' ');
    return withTransaction(async (conn) => {
      await conn.query(
        'INSERT INTO user_sessions (UserId, TokenJti, ExpiresAt, Revoked) VALUES (?, ?, ?, 0)',
        [Number(user_id), token_jti, mysqlDatetime]
      );
    });
  },

  async isSessionValid(token_jti) {
    const [rows] = await getPool().query(
      'SELECT Id FROM user_sessions WHERE TokenJti = ? AND Revoked = 0 AND ExpiresAt > UTC_TIMESTAMP()',
      [token_jti]
    );
    return rows.length > 0;
  },

  async revokeSession(token_jti) {
    return withTransaction(async (conn) => {
      await conn.query('UPDATE user_sessions SET Revoked = 1 WHERE TokenJti = ?', [token_jti]);
    });
  },

  async revokeAllUserSessions(user_id) {
    return withTransaction(async (conn) => {
      await conn.query('UPDATE user_sessions SET Revoked = 1 WHERE UserId = ? AND Revoked = 0', [
        Number(user_id),
      ]);
    });
  },

  async getAllProjectsForReport() {
    const [rows] = await getPool().query(
      `SELECT
         Id AS id,
         ProjectCode AS project_code,
         ProjectName AS project_name,
         Status AS project_status,
         IsDeleted AS is_deleted
       FROM projects
       ORDER BY Id ASC`
    );
    return rows;
  },

  async getWeeklyOffConfig() {
    try {
      const [rows] = await getPool().query(
        'SELECT WeekdaysJson, SaturdayOrdinalsJson, UpdatedAt FROM weekly_off_settings ORDER BY Id ASC LIMIT 1'
      );
      if (!rows[0]) {
        return { weekdays: [0], saturdayOrdinals: [2, 4] };
      }
      const weekdays = JSON.parse(rows[0].WeekdaysJson || '[0]');
      const saturdayOrdinals = JSON.parse(rows[0].SaturdayOrdinalsJson || '[2,4]');
      return {
        weekdays: Array.isArray(weekdays) ? weekdays.map(Number).filter((d) => d >= 0 && d <= 6) : [0],
        saturdayOrdinals: Array.isArray(saturdayOrdinals)
          ? saturdayOrdinals.map(Number).filter((n) => n >= 1 && n <= 5)
          : [2, 4],
        updatedAt: rows[0].UpdatedAt,
      };
    } catch {
      return { weekdays: [0], saturdayOrdinals: [2, 4] };
    }
  },

  async updateWeeklyOffConfig({ weekdays, saturdayOrdinals, updatedBy }) {
    const cleanWeekdays = [...new Set((weekdays || []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    const cleanSat = [...new Set((saturdayOrdinals || []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 5))].sort();

    await withTransaction(async (conn) => {
      const [existing] = await conn.query('SELECT Id FROM weekly_off_settings ORDER BY Id ASC LIMIT 1');
      if (existing[0]) {
        await conn.query(
          'UPDATE weekly_off_settings SET WeekdaysJson = ?, SaturdayOrdinalsJson = ?, UpdatedBy = ? WHERE Id = ?',
          [JSON.stringify(cleanWeekdays), JSON.stringify(cleanSat), updatedBy ? Number(updatedBy) : null, existing[0].Id]
        );
      } else {
        await conn.query(
          'INSERT INTO weekly_off_settings (Id, WeekdaysJson, SaturdayOrdinalsJson, UpdatedBy) VALUES (1, ?, ?, ?)',
          [JSON.stringify(cleanWeekdays), JSON.stringify(cleanSat), updatedBy ? Number(updatedBy) : null]
        );
      }
    });

    return this.getWeeklyOffConfig();
  },
};

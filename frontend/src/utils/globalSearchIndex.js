export const CATEGORY_ORDER = [
  'PAGES',
  'EMPLOYEES',
  'PROJECTS',
  'ATTENDANCE',
  'LEAVES',
  'HOLIDAYS',
  'REPORTS',
];

export const CATEGORY_META = {
  PAGES: { label: 'Pages & Features' },
  EMPLOYEES: { label: 'Employees' },
  PROJECTS: { label: 'Projects' },
  ATTENDANCE: { label: 'Attendance Records' },
  LEAVES: { label: 'Leave Records' },
  HOLIDAYS: { label: 'Holidays' },
  REPORTS: { label: 'Reports & Analytics' },
};

const ADMIN_SEARCH_ITEMS = [
  // PAGES & SECTIONS
  {
    id: 'page-admin-dashboard',
    category: 'PAGES',
    title: 'Admin Dashboard',
    location: 'Dashboards > Admin Overview',
    description: 'Workforce attendance KPIs, trends, department & project charts, and pending leaves',
    keywords: 'dashboard overview summary kpi total present absent on leave projects analytics',
    targetPage: 'admin-dashboard',
    params: { sectionId: 'dashboard-header' },
  },
  {
    id: 'sec-admin-trends',
    category: 'PAGES',
    title: 'Attendance Trends & Monthly Summary',
    location: 'Admin Dashboard > Charts',
    description: 'Daily attendance trends and monthly stacked workforce summary charts',
    keywords: 'attendance trend chart monthly summary area graph',
    targetPage: 'admin-dashboard',
    params: { sectionId: 'attendance-trends', highlightKey: 'attendance-trends' },
  },
  {
    id: 'sec-admin-breakdown',
    category: 'PAGES',
    title: 'Attendance Breakdown & Department Stats',
    location: 'Admin Dashboard > Analytics',
    description: 'Status distribution donut, department rates, and project-wise staffing breakdown',
    keywords: 'breakdown department project staffing chart analytics percentage',
    targetPage: 'admin-dashboard',
    params: { sectionId: 'attendance-breakdown', highlightKey: 'attendance-breakdown' },
  },
  {
    id: 'sec-admin-pending-leaves',
    category: 'PAGES',
    title: 'Pending Leave Requests Overview',
    location: 'Admin Dashboard > Pending Queue',
    description: 'Quick view of employee leave requests awaiting administrator review',
    keywords: 'pending leave requests approval queue dashboard',
    targetPage: 'admin-dashboard',
    params: { sectionId: 'pending-leaves', highlightKey: 'pending-leaves' },
  },
  {
    id: 'page-admin-users',
    category: 'PAGES',
    title: 'User Management',
    location: 'Operations > User Management',
    description: 'Create, edit, disable, enable, reset passwords, and manage employee master data',
    keywords: 'users employees staff ps number contractor reporting manager designation account',
    targetPage: 'admin-users',
    params: {},
  },
  {
    id: 'feat-admin-create-user',
    category: 'PAGES',
    title: 'Create New Employee Account',
    location: 'User Management > Create User',
    description: 'Open employee onboarding form with contractor and project assignment',
    keywords: 'add create user new employee onboarding contractor password credentials',
    targetPage: 'admin-users',
    params: { action: 'create' },
  },
  {
    id: 'page-admin-projects',
    category: 'PAGES',
    title: 'Project Management',
    location: 'Operations > Project Management',
    description: 'Create and track corporate projects, timelines, statuses, and assigned members',
    keywords: 'projects codes assignment members allocation timelines status',
    targetPage: 'admin-projects',
    params: {},
  },
  {
    id: 'feat-admin-create-project',
    category: 'PAGES',
    title: 'Create New Project',
    location: 'Project Management > Create Project',
    description: 'Launch project creation dialog with project code, start/end dates, and status',
    keywords: 'add create new project code timeline',
    targetPage: 'admin-projects',
    params: { action: 'create' },
  },
  {
    id: 'page-admin-attendance',
    category: 'PAGES',
    title: 'Attendance Management',
    location: 'Operations > Attendance',
    description: 'Inspect all employee attendance logs filtered by date, employee, project, and department',
    keywords: 'attendance management punch in punch out hours logs records',
    targetPage: 'admin-attendance',
    params: { mode: 'all' },
  },
  {
    id: 'feat-admin-att-today',
    category: 'PAGES',
    title: "Today's Attendance",
    location: 'Attendance > View Mode',
    description: "View today's active employee punch-in and punch-out records",
    keywords: 'today attendance present punch in active staff',
    targetPage: 'admin-attendance',
    params: { mode: 'today' },
  },
  {
    id: 'feat-admin-att-absent',
    category: 'PAGES',
    title: 'Absent Employees',
    location: 'Attendance > Absent Filter',
    description: 'List employees marked absent across attendance logs',
    keywords: 'absent employees missing attendance',
    targetPage: 'admin-attendance',
    params: { mode: 'absent' },
  },
  {
    id: 'page-admin-calendar',
    category: 'PAGES',
    title: 'Attendance & Holidays Calendar',
    location: 'Operations > Calendar',
    description: 'Monthly attendance grid, weekly offs, company holidays directory, and day details',
    keywords: 'calendar holidays weekly off 2nd 4th saturday sunday attendance details',
    targetPage: 'calendar',
    params: {},
  },
  {
    id: 'page-admin-leaves',
    category: 'PAGES',
    title: 'Leave Management',
    location: 'Operations > Leave Management',
    description: 'Approve or reject employee leave requests and view leave history',
    keywords: 'leave management approval pending approved rejected requests',
    targetPage: 'admin-leaves',
    params: { tab: 'requests' },
  },
  {
    id: 'feat-admin-leave-balances',
    category: 'PAGES',
    title: 'Configure Leave Balances & Monthly PO',
    location: 'Leave Management > Configure Balances',
    description: 'Adjust Casual, Sick, Earned balances, monthly PO entitlement, and carry-forward',
    keywords: 'leave balance quota casual sick earned monthly po carry forward configure',
    targetPage: 'admin-leaves',
    params: { tab: 'balances' },
  },
  {
    id: 'page-admin-holidays',
    category: 'PAGES',
    title: 'Company Holidays Management',
    location: 'Calendar > Holidays',
    description: 'Manage official company holidays, weekly off schedules, and approved leaves inside Calendar',
    keywords: 'holidays weekly off 2nd 4th saturday sunday calendar company holidays',
    targetPage: 'calendar',
    params: {},
  },
  {
    id: 'feat-admin-add-holiday',
    category: 'PAGES',
    title: 'Add Company Holiday',
    location: 'Calendar > Add Holiday',
    description: 'Add a new official holiday directly inside the Calendar module',
    keywords: 'create add new holiday date calendar',
    targetPage: 'calendar',
    params: { action: 'create' },
  },
  // REPORTS
  {
    id: 'page-admin-reports',
    category: 'REPORTS',
    title: 'Reports & Analytics Hub',
    location: 'Analytics > Reports & Analytics',
    description: 'Export attendance and leave reports to Excel, PDF, and print views',
    keywords: 'reports analytics export excel pdf print',
    targetPage: 'admin-reports',
    params: { reportType: 'daily' },
  },
  {
    id: 'rep-admin-daily',
    category: 'REPORTS',
    title: 'Daily Attendance Report',
    location: 'Reports & Analytics > Daily Attendance',
    description: 'Filter daily attendance by date, department, or project and export',
    keywords: 'daily attendance report export excel pdf',
    targetPage: 'admin-reports',
    params: { reportType: 'daily' },
  },
  {
    id: 'rep-admin-weekly',
    category: 'REPORTS',
    title: 'Weekly Summary Report',
    location: 'Reports & Analytics > Weekly Summary',
    description: 'Company-wide weekly attendance rollup by employee',
    keywords: 'weekly summary report attendance hours',
    targetPage: 'admin-reports',
    params: { reportType: 'weekly' },
  },
  {
    id: 'rep-admin-monthly',
    category: 'REPORTS',
    title: 'Monthly Attendance Report',
    location: 'Reports & Analytics > Monthly Summary',
    description: 'Monthly workforce attendance totals and hours worked',
    keywords: 'monthly attendance report summary hours export',
    targetPage: 'admin-reports',
    params: { reportType: 'monthly' },
  },
  {
    id: 'rep-admin-user',
    category: 'REPORTS',
    title: 'User-wise Attendance Report',
    location: 'Reports & Analytics > User-wise',
    description: 'Detailed attendance log export for a specific selected employee',
    keywords: 'user wise employee report individual attendance',
    targetPage: 'admin-reports',
    params: { reportType: 'user' },
  },
  {
    id: 'rep-admin-project',
    category: 'REPORTS',
    title: 'Project-wise Attendance Report',
    location: 'Reports & Analytics > Project-wise',
    description: 'Attendance and staffing breakdown grouped by project',
    keywords: 'project wise attendance report allocation',
    targetPage: 'admin-reports',
    params: { reportType: 'project' },
  },
  {
    id: 'rep-admin-department',
    category: 'REPORTS',
    title: 'Department-wise Attendance Report',
    location: 'Reports & Analytics > Department-wise',
    description: 'Attendance summary metrics across organizational departments',
    keywords: 'department wise attendance report summary',
    targetPage: 'admin-reports',
    params: { reportType: 'department' },
  },
  {
    id: 'rep-admin-leave',
    category: 'REPORTS',
    title: 'Leave Report',
    location: 'Reports & Analytics > Leave Report',
    description: 'Consolidated leave requests and approval status report',
    keywords: 'leave report casual sick earned approval export',
    targetPage: 'admin-reports',
    params: { reportType: 'leave' },
  },
  {
    id: 'rep-admin-contractor',
    category: 'REPORTS',
    title: 'Contractor Attendance Sheet (PDF)',
    location: 'Reports & Analytics > Contractor Attendance Sheet',
    description: 'Generate official contractor attendance sheet PDF with project columns and signatures',
    keywords: 'contractor attendance sheet pdf authentic encon project columns signature',
    targetPage: 'admin-reports',
    params: { reportType: 'contractor-pdf' },
  },
];

const USER_SEARCH_ITEMS = [
  // PAGES & SECTIONS
  {
    id: 'page-user-dashboard',
    category: 'PAGES',
    title: 'Employee Dashboard',
    location: 'Menu > Dashboard',
    description: 'Daily punch in/out controls, personal attendance rate, leave balances, and activity',
    keywords: 'dashboard home overview summary stats',
    targetPage: 'user-dashboard',
    params: { sectionId: 'dashboard-header' },
  },
  {
    id: 'feat-user-punch-in',
    category: 'PAGES',
    title: 'Punch In / Daily Attendance Control',
    location: 'Dashboard > Daily Attendance Control',
    description: 'Record today punch in (standard 09:00 AM) or punch out (05:50 PM) with live shift clock',
    keywords: 'punch in punch out check in check out daily attendance shift clock',
    targetPage: 'user-dashboard',
    params: { sectionId: 'punch-control', highlightKey: 'punch-control' },
  },
  {
    id: 'sec-user-analytics',
    category: 'PAGES',
    title: 'Personal Attendance Analytics',
    location: 'Dashboard > Personal Analytics',
    description: 'Shift hours bar chart, monthly summary gauge, and status breakdown',
    keywords: 'personal analytics charts shifts hours breakdown monthly rate',
    targetPage: 'user-dashboard',
    params: { sectionId: 'personal-analytics', highlightKey: 'personal-analytics' },
  },
  {
    id: 'sec-user-leave-balance',
    category: 'PAGES',
    title: 'Leave Balances & Upcoming Holidays',
    location: 'Dashboard > Leave Balances',
    description: 'View Casual, Sick, and Optional Leave balances plus upcoming holidays',
    keywords: 'leave balances casual sick earned upcoming holidays',
    targetPage: 'user-dashboard',
    params: { sectionId: 'leave-balances', highlightKey: 'leave-balances' },
  },
  {
    id: 'page-user-history',
    category: 'PAGES',
    title: 'My Attendance History',
    location: 'Workspace > My Attendance',
    description: 'Browse personal daily punch records, working hours, and filters',
    keywords: 'my attendance history daily records hours present',
    targetPage: 'user-history',
    params: { view: 'daily' },
  },
  {
    id: 'feat-user-monthly-history',
    category: 'PAGES',
    title: 'My Monthly Attendance Summary',
    location: 'My Attendance > Monthly Summary',
    description: 'View month-by-month present, absent, leave, and hours summary',
    keywords: 'monthly summary my attendance totals hours',
    targetPage: 'user-history',
    params: { view: 'monthly' },
  },
  {
    id: 'page-user-calendar',
    category: 'PAGES',
    title: 'Attendance & Holidays Calendar',
    location: 'Workspace > Calendar',
    description: 'Monthly personal attendance grid with company holidays, weekly offs, and day breakdown modal',
    keywords: 'calendar attendance holidays monthly grid weekly off day details',
    targetPage: 'calendar',
    params: {},
  },
  {
    id: 'page-user-leaves',
    category: 'PAGES',
    title: 'My Leave',
    location: 'Workspace > My Leave',
    description: 'View leave balances, application status, and leave request history',
    keywords: 'my leave history pending approved rejected requests balance',
    targetPage: 'user-leaves',
    params: {},
  },
  {
    id: 'feat-user-apply-leave',
    category: 'PAGES',
    title: 'Apply Leave',
    location: 'My Leave > Apply Leave',
    description: 'Submit a new Casual, Sick, Earned, or Unpaid leave request',
    keywords: 'apply leave request submit new form casual sick earned',
    targetPage: 'user-leaves',
    params: { action: 'apply' },
  },
  {
    id: 'page-user-holidays',
    category: 'PAGES',
    title: 'Company Holidays Schedule',
    location: 'Workspace > Calendar',
    description: 'Company holidays, 2nd & 4th Saturday weekly offs, Sundays, and approved leave calendar',
    keywords: 'holidays weekly off 2nd 4th saturday sunday calendar schedule',
    targetPage: 'calendar',
    params: {},
  },
  {
    id: 'page-user-profile',
    category: 'PAGES',
    title: 'My Profile',
    location: 'Account > My Profile',
    description: 'View personal employee profile, PS number, contractor, assigned projects, and manager',
    keywords: 'my profile account details ps number contractor assigned projects reporting manager',
    targetPage: 'profile',
    params: {},
  },
  {
    id: 'sec-user-projects',
    category: 'PAGES',
    title: 'My Assigned Projects & Work Info',
    location: 'My Profile > Work & Reporting',
    description: 'Inspect your assigned projects, contractor allocation, department, and reporting manager',
    keywords: 'assigned project contractor reporting manager designation department',
    targetPage: 'profile',
    params: { sectionId: 'work-reporting', highlightKey: 'work-reporting' },
  },
  // USER REPORTS
  {
    id: 'page-user-reports',
    category: 'REPORTS',
    title: 'My Reports & Analytics',
    location: 'Workspace > My Attendance > My Reports',
    description: 'Generate and export your personal attendance and leave reports to Excel or PDF',
    keywords: 'my reports analytics export excel pdf',
    targetPage: 'user-history',
    params: { view: 'reports' },
  },
  {
    id: 'rep-user-daily',
    category: 'REPORTS',
    title: 'My Daily Attendance Report',
    location: 'My Attendance > My Reports',
    description: 'Personal daily attendance breakdown and Excel/PDF export',
    keywords: 'my daily attendance report export',
    targetPage: 'user-history',
    params: { view: 'reports' },
  },
  {
    id: 'rep-user-weekly',
    category: 'REPORTS',
    title: 'My Weekly Summary Report',
    location: 'My Attendance > My Reports',
    description: 'Weekly personal attendance and working hours summary',
    keywords: 'my weekly summary report hours',
    targetPage: 'user-history',
    params: { view: 'reports' },
  },
  {
    id: 'rep-user-monthly',
    category: 'REPORTS',
    title: 'My Monthly Summary Report',
    location: 'My Attendance > My Reports',
    description: 'Monthly personal attendance summary and status totals',
    keywords: 'my monthly summary report attendance',
    targetPage: 'user-history',
    params: { view: 'reports' },
  },
  {
    id: 'rep-user-leave',
    category: 'REPORTS',
    title: 'My Leave Report',
    location: 'My Attendance > My Reports',
    description: 'Personal leave applications and approval report',
    keywords: 'my leave report history export',
    targetPage: 'user-history',
    params: { view: 'reports' },
  },
];

export function getQuickLinks(isAdmin) {
  const source = isAdmin ? ADMIN_SEARCH_ITEMS : USER_SEARCH_ITEMS;
  const preferredIds = isAdmin
    ? [
        'page-admin-dashboard',
        'page-admin-users',
        'page-admin-projects',
        'page-admin-attendance',
        'page-admin-leaves',
        'page-admin-calendar',
        'rep-admin-contractor',
      ]
    : [
        'page-user-dashboard',
        'feat-user-punch-in',
        'page-user-history',
        'feat-user-apply-leave',
        'page-user-calendar',
        'page-user-reports',
      ];
  return preferredIds
    .map((id) => source.find((item) => item.id === id))
    .filter(Boolean);
}

export function searchAppIndex(rawQuery, isAdmin) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const source = isAdmin ? ADMIN_SEARCH_ITEMS : USER_SEARCH_ITEMS;

  const matches = [];
  for (const item of source) {
    const titleL = item.title.toLowerCase();
    const locL = item.location.toLowerCase();
    const descL = item.description.toLowerCase();
    const kwL = item.keywords.toLowerCase();
    const haystack = `${titleL} ${locL} ${descL} ${kwL}`;

    const allTokensMatch = tokens.every((tok) => haystack.includes(tok));
    if (!allTokensMatch) continue;

    // Priority ranking:
    // 1. Exact matches (200)
    // 2. Page & Feature title / prefix matches (130 - 170)
    // 3. Partial matches (70 - 110)
    let score = 70;
    if (titleL === q) score = 200;
    else if (titleL.startsWith(q)) score = 165;
    else if (titleL.includes(q)) score = 140;
    else if (tokens.every((t) => titleL.includes(t))) score = 125;
    else if (locL.includes(q)) score = 100;
    else if (descL.includes(q)) score = 85;

    matches.push({ ...item, score });
  }

  return matches.sort((a, b) => b.score - a.score);
}

export function combineAndRankResults(localItems = [], dbItems = [], previewLimit = 9) {
  // Prioritize: Exact -> Page/Feature titles -> Partial -> DB records
  const allItems = [...localItems, ...dbItems].sort((a, b) => (b.score || 0) - (a.score || 0));
  const previewItems = allItems.slice(0, previewLimit);

  const groupItems = (items) => {
    const grouped = new Map();
    for (const cat of CATEGORY_ORDER) {
      const subset = items.filter((i) => i.category === cat);
      if (subset.length > 0) grouped.set(cat, subset);
    }
    return grouped;
  };

  return {
    total: allItems.length,
    hasMore: allItems.length > previewItems.length,
    previewItems,
    allItems,
    groupedPreview: groupItems(previewItems),
    groupedAll: groupItems(allItems),
  };
}

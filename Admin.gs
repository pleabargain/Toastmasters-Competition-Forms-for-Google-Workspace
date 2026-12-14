/**
 * Admin.gs
 * Administrator-only queries: registration/volunteer lists, statistics,
 * volunteer role coverage and CSV export.
 *
 * Every public function re-authenticates with requireAdmin_(). The UI may
 * hide admin links, but the server is the only authority.
 */

/**
 * Returns registrations, optionally filtered.
 * @param {{search?: string, category?: string, role?: string, status?: string, contest?: string}} filters
 * @return {{ok: boolean, message: string, rows?: Array<Object>, count?: number}}
 */
function listRegistrations(filters) {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const rows = readSheetObjects_(SHEET.REGISTRATIONS).map(serializeDates_);
  const filtered = filterRegistrations_(rows, filters || {});
  return { ok: true, message: '', rows: filtered, count: filtered.length };
}

/**
 * Returns volunteer role rows, optionally filtered by role and/or contest.
 * @param {{role?: string, contest?: string, search?: string}} filters
 * @return {{ok: boolean, message: string, rows?: Array<Object>, count?: number}}
 */
function listVolunteers(filters) {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const filters2 = filters || {};
  const rows = readSheetObjects_(SHEET.VOLUNTEERS).map(serializeDates_);
  const term = String(filters2.search || '').trim().toLowerCase();
  const role = String(filters2.role || '').trim();
  const contest = String(filters2.contest || '').trim();

  const filtered = rows.filter(function (row) {
    if (role && String(row.Role) !== role) return false;
    if (contest && String(row.ContestEvent) !== contest) return false;
    if (term) {
      const haystack = [row.UserEmail, row.FullName, row.Club, row.ContestEvent]
        .map(function (value) { return String(value || '').toLowerCase(); })
        .join(' ');
      if (haystack.indexOf(term) === -1) return false;
    }
    return true;
  });

  return { ok: true, message: '', rows: filtered, count: filtered.length };
}

/**
 * Returns aggregate statistics for the dashboard.
 * @return {{ok: boolean, message: string, stats: Object|undefined}}
 */
function getStatistics() {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const config = getConfig_();
  const contest = config.CONTEST_EVENT || '2027FEB7';
  const registrations = readSheetObjects_(SHEET.REGISTRATIONS);
  const volunteers = readSheetObjects_(SHEET.VOLUNTEERS)
    .filter(function (row) { return String(row.ContestEvent) === contest; });

  const byCategory = {};
  const byLevel = {};
  const byStatus = {};
  const topClubs = {};

  registrations.forEach(function (row) {
    byCategory[String(row.ContestCategory || 'Unknown')] = (byCategory[String(row.ContestCategory || 'Unknown')] || 0) + 1;
    byLevel[String(row.ContestLevel || 'Unknown')] = (byLevel[String(row.ContestLevel || 'Unknown')] || 0) + 1;
    byStatus[String(row.RegistrationStatus || 'Unknown')] = (byStatus[String(row.RegistrationStatus || 'Unknown')] || 0) + 1;
    const club = String(row.MemberClub || 'Unknown club');
    topClubs[club] = (topClubs[club] || 0) + 1;
  });

  const topClubList = Object.keys(topClubs)
    .map(function (club) { return { club: club, count: topClubs[club] }; })
    .sort(function (a, b) { return b.count - a.count; })
    .slice(0, 10);

  const roleCounts = {};
  volunteers.forEach(function (row) {
    const role = String(row.Role || 'Unknown');
    roleCounts[role] = (roleCounts[role] || 0) + 1;
  });

  return {
    ok: true,
    message: '',
    stats: {
      contestEvent: contest,
      totalRegistrations: registrations.length,
      uniqueUsers: new Set(registrations.map(function (row) { return String(row.UserEmail); })).size,
      totalRoleSlots: volunteers.length,
      byCategory: byCategory,
      byLevel: byLevel,
      byStatus: byStatus,
      topClubs: topClubList,
      roleCounts: roleCounts
    }
  };
}

/**
 * Returns coverage per role for the configured contest.
 * @return {{ok: boolean, message: string, coverage: Array<Object>|undefined}}
 */
function getRoleCoverage() {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const config = getConfig_();
  const contest = config.CONTEST_EVENT || '2027FEB7';
  const volunteers = readSheetObjects_(SHEET.VOLUNTEERS)
    .filter(function (row) { return String(row.ContestEvent) === contest; });

  const counts = {};
  volunteers.forEach(function (row) {
    const role = String(row.Role || 'Unknown');
    counts[role] = (counts[role] || 0) + 1;
  });

  const coverage = ROLES.map(function (role) {
    const count = counts[role] || 0;
    return { role: role, count: count, covered: count > 0 };
  });

  return {
    ok: true,
    message: '',
    contestEvent: contest,
    coverage: coverage,
    uncoveredRoles: coverage.filter(function (row) { return !row.covered; }).map(function (row) { return row.role; })
  };
}

/**
 * Exports filtered registrations to a CSV string (BOM-prefixed for Excel).
 * @param {{search?: string, category?: string, role?: string, status?: string, contest?: string}} filters
 * @return {{ok: boolean, message: string, csv?: string, filename?: string}}
 */
function exportRegistrationsCsv(filters) {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const rows = filterRegistrations_(readSheetObjects_(SHEET.REGISTRATIONS), filters || {});
  const csv = buildCsv_(rows, HEADERS[SHEET.REGISTRATIONS]);
  return {
    ok: true,
    message: '',
    filename: 'contest-registrations-' + new Date().toISOString().slice(0, 10) + '.csv',
    csv: '\uFEFF' + csv
  };
}

/**
 * Exports filtered volunteer rows to a CSV string.
 * @param {{role?: string, contest?: string, search?: string}} filters
 * @return {{ok: boolean, message: string, csv?: string, filename?: string}}
 */
function exportVolunteersCsv(filters) {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const rows = listVolunteers_(filters || {});
  const csv = buildCsv_(rows, HEADERS[SHEET.VOLUNTEERS]);
  return {
    ok: true,
    message: '',
    filename: 'contest-volunteers-' + new Date().toISOString().slice(0, 10) + '.csv',
    csv: '\uFEFF' + csv
  };
}

/**
 * Returns filter options for the admin controls.
 * @return {{ok: boolean, message: string, options: Object|undefined}}
 */
function getFilterOptions() {
  const auth = requireAdmin_();
  if (!auth.ok) return { ok: false, message: auth.message, code: 'FORBIDDEN' };

  const config = getConfig_();
  const registrations = readSheetObjects_(SHEET.REGISTRATIONS);
  const volunteers = readSheetObjects_(SHEET.VOLUNTEERS);

  const categories = {};
  const statuses = {};
  const contests = {};
  const roles = {};

  registrations.forEach(function (row) {
    categories[String(row.ContestCategory || 'Unknown')] = true;
    statuses[String(row.RegistrationStatus || 'Unknown')] = true;
    contests[String(row.ContestEvent || 'Unknown')] = true;
  });
  volunteers.forEach(function (row) {
    roles[String(row.Role || 'Unknown')] = true;
    contests[String(row.ContestEvent || 'Unknown')] = true;
  });

  return {
    ok: true,
    message: '',
    options: {
      contests: Object.keys(contests).sort(),
      categories: Object.keys(categories).sort(),
      statuses: Object.keys(statuses).sort(),
      roles: Object.keys(roles).sort()
    }
  };
}

/* --------------------------------------------------------------------------
 * Internal helpers
 * ------------------------------------------------------------------------ */

/**
 * Reads a tab into an array of objects keyed by header row.
 * @param {string} sheetName
 * @return {Array<Object>}
 */
function readSheetObjects_(sheetName) {
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  const headers = values[0].map(function (header) { return String(header); });
  return values.slice(1)
    .filter(function (row) {
      return row.some(function (cell) { return String(cell).trim() !== ''; });
    })
    .map(function (row) {
      const obj = {};
      headers.forEach(function (header, index) {
        obj[header] = row[index];
      });
      return obj;
    });
}

/**
 * Converts Date cells to ISO strings for JSON serialisation to the client.
 * @param {Object} row
 * @return {Object}
 */
function serializeDates_(row) {
  const out = {};
  Object.keys(row).forEach(function (key) {
    const value = row[key];
    out[key] = (value instanceof Date) ? value.toISOString() : value;
  });
  return out;
}

/**
 * Applies filters to registration rows.
 * @param {Array<Object>} rows
 * @param {Object} filters
 * @return {Array<Object>}
 */
function filterRegistrations_(rows, filters) {
  const term = String(filters.search || '').trim().toLowerCase();
  const category = String(filters.category || '').trim();
  const role = String(filters.role || '').trim();
  const status = String(filters.status || '').trim();
  const contest = String(filters.contest || '').trim();

  return rows.filter(function (row) {
    if (category && String(row.ContestCategory) !== category) return false;
    if (status && String(row.RegistrationStatus) !== status) return false;
    if (contest && String(row.ContestEvent) !== contest) return false;

    if (role) {
      const roles = String(row.Roles || '').split('|').map(function (item) { return item.trim(); });
      if (roles.indexOf(role) === -1) return false;
    }

    if (term) {
      const haystack = [row.FullName, row.UserEmail, row.MemberClub, row.HomeDistrict, row.ContestClub, row.Country]
        .map(function (value) { return String(value || '').toLowerCase(); })
        .join(' ');
      if (haystack.indexOf(term) === -1) return false;
    }
    return true;
  });
}

/**
 * Volunteer rows filtered by optional role/contest/search (shared by export).
 * @param {Object} filters
 * @return {Array<Object>}
 */
function listVolunteers_(filters) {
  const term = String(filters.search || '').trim().toLowerCase();
  const role = String(filters.role || '').trim();
  const contest = String(filters.contest || '').trim();

  return readSheetObjects_(SHEET.VOLUNTEERS).filter(function (row) {
    if (role && String(row.Role) !== role) return false;
    if (contest && String(row.ContestEvent) !== contest) return false;
    if (term) {
      const haystack = [row.UserEmail, row.FullName, row.Club, row.ContestEvent]
        .map(function (value) { return String(value || '').toLowerCase(); })
        .join(' ');
      if (haystack.indexOf(term) === -1) return false;
    }
    return true;
  });
}

/**
 * Escapes one CSV cell per RFC 4180.
 * @param {*} value
 * @return {string}
 */
function csvCell_(value) {
  const text = String(value === null || value === undefined ? '' : value);
  if (/[",\r\n]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

/**
 * Builds a CSV string from rows and a column list.
 * @param {Array<Object>} rows
 * @param {Array<string>} columns
 * @return {string}
 */
function buildCsv_(rows, columns) {
  const lines = [columns.map(csvCell_).join(',')];
  rows.forEach(function (row) {
    lines.push(columns.map(function (column) { return csvCell_(row[column]); }).join(','));
  });
  return lines.join('\r\n');
}
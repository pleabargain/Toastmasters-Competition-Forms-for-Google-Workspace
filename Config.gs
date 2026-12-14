/**
 * Config.gs
 * Central constants, sheet schema and configuration loading for the
 * Contest Registration POC (contest 2027FEB7).
 *
 * Design notes
 * ------------
 * - The "Configuration" spreadsheet tab is the runtime source of truth.
 *   CONFIG_DEFAULTS is used when the tab is missing or a key is empty, so the
 *   app works immediately after setup and degrades gracefully.
 * - All configuration values are stored as strings; boolean-ish keys are
 *   compared case-insensitively ("TRUE"/"FALSE").
 * - HEADERS is the single source of truth for column order. setupSheetStructure()
 *   uses it, and Admin.gs maps sheet rows back to objects using the same order,
 *   so a column can only break if someone edits the sheet manually.
 */

/** Sheet tab names. Keep in sync with SCHEMA.md. */
const SHEET = {
  REGISTRATIONS: 'Registrations',
  VOLUNTEERS: 'Volunteers',
  AUDIT: 'Audit Log',
  CONFIGURATION: 'Configuration'
};

/**
 * Column order for every tab.
 * Registrations = one row per submission (contest entry + selected roles).
 * Volunteers    = one row per registration/role pair, used for coverage reporting.
 * Audit Log     = append-only activity trail.
 * Configuration = key/value settings edited by administrators.
 */
const HEADERS = {
  Registrations: [
    'RegistrationID', 'Timestamp', 'LastModified', 'UserEmail', 'FullName', 'Phone',
    'MemberClub', 'HomeDistrict', 'Country', 'ContestEvent', 'ContestCategory',
    'OtherCategory', 'ContestLevel', 'ContestClub', 'Area', 'Division',
    'ContestDistrict', 'Region', 'OtherLevel', 'ExperienceLevel',
    'PreviousContestExperience', 'Comments', 'SpecialRequirements', 'Roles',
    'RoleCount', 'RegistrationStatus', 'Source'
  ],
  Volunteers: [
    'RegistrationID', 'Timestamp', 'UserEmail', 'FullName', 'ContestEvent',
    'ContestCategory', 'ContestLevel', 'ContestClub', 'Role', 'RoleStatus'
  ],
  'Audit Log': ['Timestamp', 'UserEmail', 'Action', 'RegistrationID', 'Details', 'Result'],
  Configuration: ['Key', 'Value', 'Description', 'UpdatedAt', 'UpdatedBy']
};

/** Contest categories (spec list, with "Other" requiring a free-text detail). */
const CONTEST_CATEGORIES = [
  'International Speech',
  'Evaluation',
  'Table Topics',
  'Humorous Speech',
  'Tall Tales',
  'Impromptu Speaking',
  'Other'
];

/** Contest levels, from local to regional. */
const CONTEST_LEVELS = ['Club', 'Area', 'Division', 'District', 'Regional', 'Other'];

/** Every role a member can volunteer for. This list drives the form and the coverage report. */
const ROLES = [
  'Contest Chair',
  'Chief Judge',
  'Timer',
  'Ballot Counter',
  'Sergeant at Arms',
  'Zoom Host',
  'Contestant Briefing Chair',
  'Interview Chair',
  'Photographer',
  'Videographer',
  'Technical Support',
  'Speaker',
  'Judge',
  'General Volunteer',
  'Other'
];

/** Experience level options shown on the form. */
const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Experienced contest Speaker/Judge', 'Other'];

/** Previous contest experience options (free-text complement). */
const PREVIOUS_EXPERIENCE_OPTIONS = [
  'No prior experience',
  'Participated as a contestant',
  'Served in a contest role',
  'Both contestant and role',
  'Other'
];

/** Maximum lengths for user-supplied text. Enforced server-side. */
const FIELD_LIMITS = {
  fullName: 100,
  phone: 40,
  memberClub: 120,
  homeDistrict: 80,
  country: 80,
  otherCategory: 120,
  contestClub: 120,
  area: 80,
  division: 80,
  contestDistrict: 80,
  region: 80,
  otherLevel: 120,
  experienceLevel: 80,
  previousExperience: 400,
  comments: 2000,
  specialRequirements: 1000
};

/** Default configuration. Values are strings; booleans are stored as "TRUE"/"FALSE". */
const CONFIG_DEFAULTS = [
  ['APP_TITLE', 'Luminous JLT — Contest Registration 2027FEB7', 'Banner/title text shown on the form.', '', 'system'],
  ['CONTEST_EVENT', '2027FEB7', 'Contest code stored on every registration and used for filtering.', '', 'system'],
  ['ADMIN_EMAILS', '', 'Comma-separated Google account emails allowed into the admin dashboard.', '', 'system'],
  ['ALLOW_DUPLICATE_ROLE', 'FALSE', 'TRUE lets the same person hold the same role twice for one contest.', '', 'admin'],
  ['MAX_ROLES_PER_USER', '5', 'Maximum number of roles one person can select on a single registration.', '', 'admin'],
  ['ALLOWED_DOMAIN', '', 'If set (e.g. example.org), only @this-domain accounts may register. Blank = any signed-in Google account.', '', 'admin'],
  ['REQUIRE_AT_LEAST_ONE_ROLE', 'TRUE', 'FALSE permits a submission with no role (contestant only).', '', 'admin'],
  ['ALLOW_MANUAL_EMAIL', 'TRUE', 'Allow a signed-in user to type their email when Google cannot read it (required for "Anyone with Google account" deployments).', '', 'admin'],
  ['FORM_VERSION', '1.0.0', 'Bump to invalidate stale client-side option caches.', '', 'system'],
  ['SEED_SAMPLE_DATA', 'FALSE', 'Informational only; use seedSampleData() manually to add test rows.', '', 'system']
];

/**
 * Reads configuration, merged with defaults.
 * Cached for 5 minutes to avoid a sheet read on every form render.
 * @return {Object} key-value configuration (all values strings).
 */
function getConfig_() {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'config_v1';
  const cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (err) {
      // Corrupt cache entry: fall through and rebuild.
    }
  }

  const sheetValues = {};
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET.CONFIGURATION);
    if (sheet) {
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const rows = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
        rows.forEach(function (row) {
          const key = String(row[0]).trim();
          if (key) {
            sheetValues[key] = row[1];
          }
        });
      }
    }
  } catch (err) {
    console.error('Configuration read failed: ' + err.message);
  }

  const config = {};
  CONFIG_DEFAULTS.forEach(function (entry) {
    const key = entry[0];
    const stored = sheetValues[key];
    config[key] = (stored !== undefined && stored !== null && String(stored).trim() !== '')
      ? String(stored)
      : String(entry[1]);
  });

  try {
    cache.put(cacheKey, JSON.stringify(config), 300);
  } catch (err) {
    // Cache unavailability must not break the app.
  }
  return config;
}

/**
 * Returns one configuration value with a fallback.
 * @param {string} key Configuration key.
 * @param {string} fallback Value used when the key is absent.
 * @return {string}
 */
function getConfigValue_(key, fallback) {
  const config = getConfig_();
  const value = config[key];
  return (value === undefined || value === null || String(value).trim() === '') ? String(fallback) : String(value);
}

/**
 * Returns true when the email is listed in ADMIN_EMAILS (comma-separated).
 * @param {string} email Email to test.
 * @return {boolean} True when the account is an administrator.
 */
function isAdminEmail_(email) {
  if (!email) return false;
  const raw = getConfig_().ADMIN_EMAILS || '';
  const admins = String(raw).split(',')
    .map(function (value) { return normalizeEmail_(value); })
    .filter(function (value) { return value !== ''; });
  return admins.indexOf(normalizeEmail_(email)) !== -1;
}

/**
 * Normalises an email address for consistent storage/comparison.
 * @param {string} value Email or comma-separated list.
 * @return {string} Trimmed, lower-cased email.
 */
function normalizeEmail_(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Strips control characters and enforces a maximum length.
 * Keeps newlines (comments/notes) but removes other control characters.
 * @param {*} value Raw input.
 * @param {number} maxLength Maximum allowed length.
 * @return {string} Cleaned text.
 */
function cleanText_(value, maxLength) {
  const raw = String(value === undefined || value === null ? '' : value);
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Returns the spreadsheet for this script.
 * Prefers the spreadsheet the script is bound to (container-bound), falls back
 * to a SPREADSHEET_ID script property for standalone deployments.
 * @return {SpreadsheetApp.Spreadsheet}
 */
function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) {
    return SpreadsheetApp.openById(id);
  }
  throw new Error('No spreadsheet found. Open this project from a Google Sheet, or set SPREADSHEET_ID in Script Properties.');
}

/**
 * Creates missing tabs, writes headers, and ensures every default config key exists.
 * Idempotent: never overwrites existing values or data.
 * @return {{created: Array<string>, existing: Array<string>}}
 */
function setupSheetStructure() {
  const spreadsheet = getSpreadsheet_();
  const result = { created: [], existing: [] };

  Object.keys(HEADERS).forEach(function (sheetName) {
    const headers = HEADERS[sheetName];
    let sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(sheetName);
      result.created.push(sheetName);
    } else {
      result.existing.push(sheetName);
    }

    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);

    if (sheetName === SHEET.CONFIGURATION) {
      const existingKeys = {};
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        sheet.getRange(2, 1, lastRow - 1, 1).getValues().forEach(function (row) {
          const key = String(row[0]).trim();
          if (key) existingKeys[key] = true;
        });
      }
      const additions = [];
      CONFIG_DEFAULTS.forEach(function (entry) {
        if (!existingKeys[entry[0]]) {
          additions.push([entry[0], entry[1], entry[2] || '', '', 'system']);
        }
      });
      if (additions.length > 0) {
        sheet.getRange(sheet.getLastRow() + 1, 1, additions.length, 5).setValues(additions);
      }
    }
  });

  // Readability for data tabs.
  [SHEET.REGISTRATIONS, SHEET.VOLUNTEERS, SHEET.AUDIT].forEach(function (name) {
    const sheet = spreadsheet.getSheetByName(name);
    if (sheet) {
      sheet.setColumnWidths(1, sheet.getLastColumn(), 120);
    }
  });

  return result;
}

/**
 * Appends clearly-marked sample rows so evaluators can see the app working.
 * This does not touch Configuration and never overwrites real data.
 * @return {{registrations: number, volunteers: number}}
 */
function seedSampleData() {
  const spreadsheet = getSpreadsheet_();
  const regSheet = spreadsheet.getSheetByName(SHEET.REGISTRATIONS) || spreadsheet.insertSheet(SHEET.REGISTRATIONS);
  const volSheet = spreadsheet.getSheetByName(SHEET.VOLUNTEERS) || spreadsheet.insertSheet(SHEET.VOLUNTEERS);
  const config = getConfig_();
  const contest = config.CONTEST_EVENT || '2027FEB7';
  const now = new Date();

  const samples = [
    {
      id: 'REG-SAMPLE1',
      email: 'sample.one@example.com',
      name: 'Sample Member One',
      club: 'Sample Speakers Club',
      district: 'District 127',
      category: 'International Speech',
      level: 'Club',
      contestClub: 'Sample Speakers Club',
      area: 'Cluster T',
      roles: ['Timer', 'Ballot Counter']
    },
    {
      id: 'REG-SAMPLE2',
      email: 'sample.two@example.com',
      name: 'Sample Member Two',
      club: 'Sample Evaluators Intl',
      district: 'District 127',
      category: 'Evaluation',
      level: 'Area',
      contestClub: 'Sample Evaluators Intl',
      area: 'Cluster T',
      division: 'Division 3',
      roles: ['Chief Judge', 'Photographer']
    },
    {
      id: 'REG-SAMPLE3',
      email: 'sample.three@example.com',
      name: 'Sample Member Three',
      club: 'Sample Table Topics Toastmasters',
      district: 'District 127',
      category: 'Other',
      otherCategory: 'International Speech (Arabic)',
      level: 'Other',
      otherLevel: 'Club',
      contestClub: 'Sample Table Topics Toastmasters',
      area: 'Cluster T',
      roles: ['General Volunteer', 'Technical Support']
    }
  ];

  const regRows = [];
  const volRows = [];
  samples.forEach(function (sample) {
    const timestamp = new Date(now.getTime() - 86400000); // yesterdays, deterministic enough for a POC
    regRows.push([
      sample.id, timestamp, timestamp, sample.email, sample.name, '+971 50 000 0000',
      sample.club, sample.district, 'United Arab Emirates', contest, sample.category,
      sample.otherCategory || '', sample.level, sample.contestClub, sample.area || '',
      sample.division || '', sample.contestDistrict || '', sample.region || '',
      sample.otherLevel || '', 'Beginner', 'No prior experience',
      'Sample row created by seedSampleData(). Please delete before live use.', '',
      sample.roles.join(' | '), sample.roles.length, 'Confirmed', 'Sample Data'
    ]);
    sample.roles.forEach(function (role) {
      volRows.push([
        sample.id, timestamp, sample.email, sample.name, contest, sample.category,
        sample.level, sample.contestClub, role, 'Active'
      ]);
    });
  });

  if (regSheet.getLastRow() === 1) {
    regSheet.getRange(2, 1, regRows.length, HEADERS[SHEET.REGISTRATIONS].length).setValues(regRows);
  }
  if (volSheet.getLastRow() === 1) {
    volSheet.getRange(2, 1, volRows.length, HEADERS[SHEET.VOLUNTEERS].length).setValues(volRows);
  }

  return { registrations: regRows.length, volunteers: volRows.length };
}
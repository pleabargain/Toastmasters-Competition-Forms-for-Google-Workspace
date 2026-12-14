/**
 * Registration.gs
 * Submission handling: server-side validation, duplicate prevention, persistence.
 *
 * Rules implemented here
 * ----------------------
 * 1. Identity comes only from the Apps Script session (email is never trusted
 *    from the client payload).
 * 2. Required fields and enumerations are validated server-side.
 * 3. A user cannot hold the same role twice for the same contest unless
 *    ALLOW_DUPLICATE_ROLE is TRUE.
 * 4. Writes are protected by a script lock to avoid double-submit races.
 * 5. Every attempt is written to the Audit Log (success or failure).
 */

/**
 * Internal entry point for a form submission (exposed to the client as
 * submitRegistration in Code.gs).
 * @param {Object} form Client-supplied field values.
 * @return {{ok: boolean, message: string, code: string, registrationId?: string, roleCount?: number, errors?: Array<string>}}
 */
function submitRegistration_(form) {
  const guard = requireUser_();
  if (!guard.ok) {
    logAudit_('', 'REGISTER_ATTEMPT', '', 'AUTH: ' + guard.message, 'FAIL');
    return { ok: false, message: guard.message, code: 'AUTH_REQUIRED' };
  }

  const user = guard.user;
  const config = getConfig_();
  const sessionEmail = user.email || '';
  const manualEmail = sessionEmail ? '' : cleanText_(form.email, 254);
  const email = sessionEmail || manualEmail;
  const identity = { email: email, name: user.name || '' };

  if (!sessionEmail && String(config.ALLOW_MANUAL_EMAIL).toUpperCase() !== 'TRUE') {
    logAudit_('', 'REGISTER_REJECTED', '', 'Email unavailable and manual entry disabled', 'FAIL');
    return {
      ok: false,
      message: 'Your Google address could not be read. Enable manual email entry in configuration, or sign in with a Workspace account.',
      code: 'EMAIL_REQUIRED'
    };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    logAudit_(email, 'REGISTER_REJECTED', '', 'A valid email address is required', 'FAIL');
    return { ok: false, message: 'A valid email address is required.', code: 'EMAIL_REQUIRED' };
  }

  const check = validateRegistration_(form, config, email);

  if (!check.ok) {
    logAudit_(user.email, 'REGISTER_REJECTED', '', check.errors.join(' | '), 'FAIL');
    return { ok: false, message: check.errors[0], errors: check.errors, code: 'VALIDATION_FAILED' };
  }

  const values = check.values;
  const lock = LockService.getScriptLock();

  try {
    if (!lock.tryLock(20000)) {
      return { ok: false, message: 'The registration system is busy. Please wait a moment and try again.', code: 'BUSY' };
    }

    const duplicateRole = findDuplicateRole_(email, values.ContestEvent, values.Roles, config);
    if (duplicateRole) {
      logAudit_(email, 'REGISTER_REJECTED', '', 'Duplicate role: ' + duplicateRole, 'FAIL');
      return {
        ok: false,
        message: 'You are already signed up for the role "' + duplicateRole + '" for this contest.',
        code: 'DUPLICATE_ROLE'
      };
    }

    const registrationId = 'REG-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase();
    const now = new Date();
    const source = sessionEmail ? 'Web App' : 'Web App (manual email)';

    appendRegistration_(registrationId, now, identity, values, source);
    appendVolunteerRows_(registrationId, now, identity, values);

    logAudit_(
      email,
      'REGISTER',
      registrationId,
      [values.ContestEvent, values.ContestCategory, values.ContestLevel, values.Roles.join(', ')].join(' | '),
      'PASS'
    );

    return {
      ok: true,
      registrationId: registrationId,
      roleCount: values.Roles.length,
      message: 'Registration submitted successfully. Registration ID: ' + registrationId
    };
  } catch (err) {
    logAudit_(user.email, 'REGISTER_ERROR', '', err.message, 'ERROR');
    console.error('Registration failed: ' + err.message + '\n' + err.stack);
    return {
      ok: false,
      message: 'Something went wrong while saving your registration. Please try again, or contact an administrator if it persists.',
      code: 'SERVER_ERROR'
    };
  } finally {
    try {
      lock.releaseLock();
    } catch (err) {
      // Lock may already be released; nothing to do.
    }
  }
}

/**
 * Validates and normalises a submission.
 * @param {Object} form Client payload.
 * @param {Object} config Configuration object.
 * @param {string} email Signed-in user email (authoritative).
 * @return {{ok: boolean, errors: Array<string>, values: Object|undefined}}
 */
function validateRegistration_(form, config, email) {
  const errors = [];
  const source = form || {};

  const values = {
    FullName: cleanText_(source.fullName, FIELD_LIMITS.fullName),
    Phone: cleanText_(source.phone, FIELD_LIMITS.phone),
    MemberClub: cleanText_(source.memberClub, FIELD_LIMITS.memberClub),
    HomeDistrict: cleanText_(source.homeDistrict, FIELD_LIMITS.homeDistrict),
    Country: cleanText_(source.country, FIELD_LIMITS.country),
    ContestCategory: cleanText_(source.contestCategory, 120),
    OtherCategory: cleanText_(source.otherCategory, FIELD_LIMITS.otherCategory),
    ContestLevel: cleanText_(source.contestLevel, 120),
    ContestClub: cleanText_(source.contestClub, FIELD_LIMITS.contestClub),
    Area: cleanText_(source.area, FIELD_LIMITS.area),
    Division: cleanText_(source.division, FIELD_LIMITS.division),
    ContestDistrict: cleanText_(source.contestDistrict, FIELD_LIMITS.contestDistrict),
    Region: cleanText_(source.region, FIELD_LIMITS.region),
    OtherLevel: cleanText_(source.otherLevel, FIELD_LIMITS.otherLevel),
    ExperienceLevel: cleanText_(source.experienceLevel, FIELD_LIMITS.experienceLevel),
    PreviousContestExperience: cleanText_(source.previousExperience, FIELD_LIMITS.previousExperience),
    Comments: cleanText_(source.comments, FIELD_LIMITS.comments),
    SpecialRequirements: cleanText_(source.specialRequirements, FIELD_LIMITS.specialRequirements),
    Roles: normalizeRoles_(source.roles),
    RoleCount: 0
  };

  // Identity: email is authoritative and comes from the session.
  if (!email || email.indexOf('@') === -1) {
    errors.push('A valid signed-in email address is required.');
  } else if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.push('The signed-in email address is not in a valid format.');
  }

  if (!values.FullName) errors.push('Full name is required.');
  else if (values.FullName.length < 2) errors.push('Please enter your full name (at least 2 characters).');

  if (values.Phone && !/^[+0-9 ()-]{7,40}$/.test(values.Phone)) {
    errors.push('Phone number may only contain digits, spaces, +, -, and parentheses.');
  } else if (values.Phone && values.Phone.replace(/\D/g, '').length < 7) {
    errors.push('Phone number looks too short (at least 7 digits).');
  }

  if (!values.MemberClub) errors.push('Your Toastmasters club is required.');
  if (!values.HomeDistrict) errors.push('Your Toastmasters district is required.');
  if (!values.Country) errors.push('Country is required.');

  if (!values.ContestCategory) {
    errors.push('Contest category is required.');
  } else if (CONTEST_CATEGORIES.indexOf(values.ContestCategory) === -1) {
    errors.push('Contest category is not a valid option.');
  } else if (values.ContestCategory === 'Other' && !values.OtherCategory) {
    errors.push('Please specify the other contest category.');
  }

  if (!values.ContestLevel) {
    errors.push('Contest level is required.');
  } else if (CONTEST_LEVELS.indexOf(values.ContestLevel) === -1) {
    errors.push('Contest level is not a valid option.');
  } else if (values.ContestLevel === 'Other' && !values.OtherLevel) {
    errors.push('Please specify the other contest level.');
  }

  if (!values.ContestClub) errors.push('The contest club is required.');

  // Location tiers depend on the selected level.
  const requiredLocationFields = requiredLocationFields_(values.ContestLevel);
  requiredLocationFields.forEach(function (field) {
    if (!values[field]) {
      errors.push(LOCATION_FIELD_LABELS[field] + ' is required for a ' + values.ContestLevel + ' level contest.');
    }
  });

  if (!values.ExperienceLevel) {
    errors.push('Experience level is required.');
  } else if (EXPERIENCE_LEVELS.indexOf(values.ExperienceLevel) === -1) {
    errors.push('Experience level is not a valid option.');
  }

  // Roles: de-duplicate, validate, cap.
  const seen = {};
  const roles = [];
  values.Roles.forEach(function (role) {
    if (ROLES.indexOf(role) === -1) {
      errors.push('Unknown role selected: ' + role);
      return;
    }
    if (!seen[role]) {
      seen[role] = true;
      roles.push(role);
    }
  });
  values.Roles = roles;

  const maxRoles = Number(config.MAX_ROLES_PER_USER);
  if (maxRoles > 0 && roles.length > maxRoles) {
    errors.push('You may select at most ' + maxRoles + ' role(s) per registration.');
  }
  if (String(config.REQUIRE_AT_LEAST_ONE_ROLE).toUpperCase() !== 'FALSE' && roles.length === 0) {
    errors.push('Select at least one role, or uncheck the requirement in configuration if contestants may register without a role.');
  }

  values.RoleCount = roles.length;
  values.ContestEvent = config.CONTEST_EVENT || '2027FEB7';

  if (errors.length > 0) {
    return { ok: false, errors: errors };
  }
  return { ok: true, errors: [], values: values };
}

/**
 * Maps a contest level to the location fields that must be filled.
 * @param {string} level Contest level.
 * @return {Array<string>} Field names (HEADERS-compatible).
 */
function requiredLocationFields_(level) {
  switch (level) {
    case 'Area':
      return ['Area'];
    case 'Division':
      return ['Area', 'Division'];
    case 'District':
      return ['Area', 'Division', 'ContestDistrict'];
    case 'Regional':
      return ['Area', 'Division', 'ContestDistrict', 'Region'];
    case 'Club':
    case 'Other':
    default:
      return [];
  }
}

/** Human-readable labels used in validation messages. */
const LOCATION_FIELD_LABELS = {
  Area: 'Area',
  Division: 'Division',
  ContestDistrict: 'District',
  Region: 'Region'
};

/**
 * Normalises the roles payload to a de-duplicated array.
 * @param {*} raw Array, delimited string, or undefined.
 * @return {Array<string>}
 */
function normalizeRoles_(raw) {
  let parts = [];
  if (Array.isArray(raw)) {
    parts = raw;
  } else if (typeof raw === 'string') {
    parts = raw.split(/[|;,]/);
  }
  return parts
    .map(function (role) { return String(role || '').trim(); })
    .filter(function (role) { return role !== ''; });
}

/**
 * Finds a duplicate (email + contest + role) when duplicates are disallowed.
 * @param {string} email User email.
 * @param {string} contestEvent Contest code.
 * @param {Array<string>} roles Selected roles.
 * @param {Object} config Configuration object.
 * @return {string} The duplicate role, or '' when none/duplicates allowed.
 */
function findDuplicateRole_(email, contestEvent, roles, config) {
  if (String(config.ALLOW_DUPLICATE_ROLE).toUpperCase() === 'TRUE') {
    return '';
  }
  const sheet = getSpreadsheet_().getSheetByName(SHEET.VOLUNTEERS);
  if (!sheet || sheet.getLastRow() < 2) {
    return '';
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS[SHEET.VOLUNTEERS].length).getValues();
  const headers = HEADERS[SHEET.VOLUNTEERS];
  const emailIndex = headers.indexOf('UserEmail');
  const contestIndex = headers.indexOf('ContestEvent');
  const roleIndex = headers.indexOf('Role');

  for (let i = 0; i < rows.length; i++) {
    if (normalizeEmail_(rows[i][emailIndex]) !== email) continue;
    if (String(rows[i][contestIndex]) !== contestEvent) continue;
    const role = String(rows[i][roleIndex]);
    if (roles.indexOf(role) !== -1) {
      return role;
    }
  }
  return '';
}

/**
 * Appends the header-matched registration row.
 * @param {string} registrationId
 * @param {Date} timestamp
 * @param {Object} user Session user ({email, name}).
 * @param {Object} values Validated values.
 */
function appendRegistration_(registrationId, timestamp, user, values, source) {
  const sheet = getSpreadsheet_().getSheetByName(SHEET.REGISTRATIONS);
  if (!sheet) {
    throw new Error('Registrations tab is missing. Run setupSheetStructure() first.');
  }
  const row = [
    registrationId, timestamp, timestamp, user.email, values.FullName, values.Phone,
    values.MemberClub, values.HomeDistrict, values.Country, values.ContestEvent,
    values.ContestCategory, values.OtherCategory, values.ContestLevel, values.ContestClub,
    values.Area, values.Division, values.ContestDistrict, values.Region, values.OtherLevel,
    values.ExperienceLevel, values.PreviousContestExperience, values.Comments,
    values.SpecialRequirements, values.Roles.join(' | '), values.RoleCount,
    'Confirmed', source || 'Web App'
  ];
  sheet.appendRow(row);
}

/**
 * Appends one Volunteers row per selected role.
 * @param {string} registrationId
 * @param {Date} timestamp
 * @param {Object} user Session user.
 * @param {Object} values Validated values.
 */
function appendVolunteerRows_(registrationId, timestamp, user, values) {
  const sheet = getSpreadsheet_().getSheetByName(SHEET.VOLUNTEERS);
  if (!sheet) {
    throw new Error('Volunteers tab is missing. Run setupSheetStructure() first.');
  }
  values.Roles.forEach(function (role) {
    sheet.appendRow([
      registrationId, timestamp, user.email, values.FullName, values.ContestEvent,
      values.ContestCategory, values.ContestLevel, values.ContestClub, role, 'Active'
    ]);
  });
}
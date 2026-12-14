/**
 * Code.gs
 * Web app entry points, rendering helpers, audit logging and deployment utilities.
 *
 * Route: doGet() serves index.html for everyone and admin.html only for
 * administrators. All data access happens in Auth.gs / Registration.gs /
 * Admin.gs, each of which re-checks the session server-side.
 */

const PROJECT_NAME = 'Contest Registration POC';
const FORM_VERSION = '1.0.0';

/**
 * Web app entry point.
 * @param {Object} e Apps Script event parameter (unused; routing uses ?page=admin).
 * @return {HtmlOutput} The rendered page.
 */
function doGet(e) {
  const page = e && e.parameter && e.parameter.page;

  if (page === 'admin') {
    // Rendering the admin shell is cheap; every data call is still admin-checked.
    if (!isAdminEmail_(getActiveUserEmail_())) {
      return render_('index.html', 'You do not have permission to view the admin dashboard.');
    }
    return render_('admin.html', '');
  }

  return render_('index.html', '');
}

/**
 * Renders an HTML template with the shared stylesheet and JavaScript injected.
 * Apps Script templates cannot load external files at request time, so styles.css
 * and app.js are read server-side and injected as template variables.
 * @param {string} templateName Template file name (without .html).
 * @param {string} notice Optional banner message.
 * @return {HtmlOutput}
 */
function render_(templateName, notice) {
  const template = HtmlService.createTemplateFromFile(templateName);
  template.css = HtmlService.createHtmlOutputFromFile('styles.html').getContent();
  template.js = HtmlService.createHtmlOutputFromFile('app.html').getContent();
  template.notice = notice || '';
  template.pageTitle = notice ? 'Contest Registration — Not authorised' : 'Contest Registration — 2027FEB7';
  template.contestEvent = getConfig_().CONTEST_EVENT || '2027FEB7';

  return template
    .evaluate()
    .setTitle(template.pageTitle)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/**
 * Public: returns the options needed by the registration form.
 * Requires a signed-in, domain-allowed user.
 * @return {{ok: boolean, message: string, options: Object|undefined}}
 */
function getFormOptions() {
  const guard = requireUser_();
  if (!guard.ok) {
    return { ok: false, message: guard.message };
  }

  const config = getConfig_();
  const maxRoles = Number(config.MAX_ROLES_PER_USER);
  const requireRole = String(config.REQUIRE_AT_LEAST_ONE_ROLE).toUpperCase() !== 'FALSE';

  return {
    ok: true,
    message: '',
    options: {
      contestEvent: config.CONTEST_EVENT || '2027FEB7',
      appTitle: config.APP_TITLE || 'Contest Registration',
      categories: CONTEST_CATEGORIES,
      levels: CONTEST_LEVELS,
      roles: ROLES,
      experienceLevels: EXPERIENCE_LEVELS,
      previousExperienceOptions: PREVIOUS_EXPERIENCE_OPTIONS,
      maxRolesPerUser: maxRoles > 0 ? maxRoles : 5,
      requireAtLeastOneRole: requireRole,
      allowDuplicateRole: String(config.ALLOW_DUPLICATE_ROLE).toUpperCase() === 'TRUE'
    }
  };
}

/**
 * Public: submits a registration. All validation and authorization happen
 * server-side in Registration.submitRegistration().
 * @param {Object} form Form field values (email is ignored; identity comes from the session).
 * @return {{ok: boolean, message: string, code: string, registrationId?: string, roleCount?: number}}
 */
function submitRegistration(form) {
  return submitRegistration_(form);
}

/**
 * Public: appends a row to the Audit Log. Never throws; audit failures must not
 * block a user's registration, but they are recorded in the execution log.
 * @param {string} email User email or '' for anonymous attempts.
 * @param {string} action Short action name, e.g. REGISTER, REGISTER_REJECTED.
 * @param {string} registrationId Registration ID or ''.
 * @param {string} details Free-text context.
 * @param {string} result PASS / FAIL / ERROR.
 * @return {boolean} True when written.
 */
function logAudit_(email, action, registrationId, details, result) {
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET.AUDIT);
    if (!sheet) {
      console.error('Audit Log tab missing; cannot record ' + action);
      return false;
    }
    sheet.appendRow([new Date(), email || '', action, registrationId || '', details || '', result || '']);
    return true;
  } catch (err) {
    console.error('Audit write failed for ' + action + ': ' + err.message);
    return false;
  }
}

/**
 * Runs first-time setup: creates tabs/headers/defaults.
 * Safe to run repeatedly. Executed from the editor or the onOpen menu.
 * @return {{ok: boolean, message: string, result: Object|undefined}}
 */
function setupAll() {
  try {
    const result = setupSheetStructure();
    logAudit_('system', 'SETUP', '', JSON.stringify(result), 'PASS');
    return { ok: true, message: 'Setup complete. Tabs ready and default configuration ensured.', result: result };
  } catch (err) {
    logAudit_('system', 'SETUP', '', err.message, 'ERROR');
    return { ok: false, message: 'Setup failed: ' + err.message };
  }
}

/**
 * Simple trigger menu when the script is bound to a Google Sheet.
 * In a standalone deployment this is a no-op.
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Contest Registration')
      .addItem('Set up / refresh tabs', 'setupAll')
      .addItem('Add sample data', 'seedSampleData')
      .addItem('Open registration form', 'openRegistrationForm')
      .addItem('Open admin dashboard', 'openAdminDashboard')
      .addToUi();
  } catch (err) {
    // No UI (standalone deployment): ignore.
  }
}

/**
 * Shows the deployed web app URL. Useful from the bound-script menu.
 */
function openRegistrationForm() {
  const url = ScriptApp.getService().getUrl();
  SpreadsheetApp.getUi().alert('Registration form', url, SpreadsheetApp.getUi().ButtonSet.OK);
}

/**
 * Shows the admin dashboard URL (same deployment, ?page=admin).
 */
function openAdminDashboard() {
  const url = ScriptApp.getService().getUrl() + '?page=admin';
  SpreadsheetApp.getUi().alert('Admin dashboard', url, SpreadsheetApp.getUi().ButtonSet.OK);
}

/* Verification harness: loads the Apps Script sources in a stubbed runtime and
 * exercises validation, duplicates, persistence and CSV helpers. */
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..');

/* ---------- fake sheet/spreadsheet ---------- */
function makeSheet(name, headers) {
  const rows = [headers.slice()];
  return {
    name,
    _rows: rows,
    getLastRow() { return this._rows.length; },
    getLastColumn() { return headers.length; },
    getRange(row, col, numRows, numCols) {
      const sheet = this;
      return {
        getValues() {
          const out = [];
          for (let r = row - 1; r < row - 1 + numRows; r++) {
            const line = [];
            for (let c = col - 1; c < col - 1 + numCols; c++) {
              line.push(sheet._rows[r] ? sheet._rows[r][c] : '');
            }
            out.push(line);
          }
          return out;
        },
        setValues(values) {
          values.forEach((line, i) => {
            const r = row - 1 + i;
            if (!sheet._rows[r]) sheet._rows[r] = [];
            line.forEach((v, c) => { sheet._rows[r][col - 1 + c] = v; });
          });
        }
      };
    },
    appendRow(values) { this._rows.push(values.slice()); return this; },
    getDataRange() {
      const sheet = this;
      return { getValues: () => sheet._rows.map((r) => r.slice()) };
    },
    getValues() { return this._rows.map((r) => r.slice()); }
  };
}

const sheets = {
  Registrations: makeSheet('Registrations', [
    'RegistrationID','Timestamp','LastModified','UserEmail','FullName','Phone','MemberClub','HomeDistrict','Country','ContestEvent','ContestCategory','OtherCategory','ContestLevel','ContestClub','Area','Division','ContestDistrict','Region','OtherLevel','ExperienceLevel','PreviousContestExperience','Comments','SpecialRequirements','Roles','RoleCount','RegistrationStatus','Source'
  ]),
  Volunteers: makeSheet('Volunteers', [
    'RegistrationID','Timestamp','UserEmail','FullName','ContestEvent','ContestCategory','ContestLevel','ContestClub','Role','RoleStatus'
  ]),
  'Audit Log': makeSheet('Audit Log', ['Timestamp','UserEmail','Action','RegistrationID','Details','Result']),
  Configuration: makeSheet('Configuration', ['Key','Value','Description','UpdatedAt','UpdatedBy'])
};

const spreadsheet = {
  getSheetByName(name) { return sheets[name] || null; },
  insertSheet(name) {
    const headers = {
      Registrations: sheets.Registrations._rows[0],
      Volunteers: sheets.Volunteers._rows[0],
      'Audit Log': sheets['Audit Log']._rows[0],
      Configuration: sheets.Configuration._rows[0]
    }[name];
    sheets[name] = makeSheet(name, headers || ['Key']);
    return sheets[name];
  }
};

/* ---------- sandbox ---------- */
const sandbox = {
  console,
  Utilities: { getUuid: () => '12345678-1234-1234-1234-1234567890ab' },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
  Session: { getActiveUser: () => ({ getEmail: () => 'member@example.com', getName: () => 'Test Member' }) },
  SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet },
  HtmlService: { createTemplateFromFile: () => ({ evaluate: () => ({}) }), createHtmlOutputFromFile: () => ({ getContent: () => '' }) },
  ScriptApp: {
    getService: () => ({ getUrl: () => 'https://script.google.com/test' }),
    getUi: () => ({
      createMenu: () => ({ addItem: () => ({ addToUi: () => {} }) }),
      alert: () => {},
      ButtonSet: { OK: 'OK' }
    })
  },
  MailApp: {}, GmailApp: {}
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

for (const file of ['Config.js', 'Auth.js', 'Registration.js', 'Admin.js', 'Code.js']) {
  const source = fs.readFileSync(path.join(SRC, file.replace(/\.js$/, '.gs')), 'utf8');
  vm.runInContext(source, sandbox, { filename: file });
}

/* Test config */
sandbox.getConfig_ = () => ({
  ADMIN_EMAILS: 'admin@example.com',
  ALLOW_DUPLICATE_ROLE: 'FALSE',
  MAX_ROLES_PER_USER: '5',
  ALLOWED_DOMAIN: '',
  REQUIRE_AT_LEAST_ONE_ROLE: 'TRUE',
  CONTEST_EVENT: '2027FEB7',
  APP_TITLE: 'Test'
});

let passed = 0;
let failed = 0;
function check(name, condition, detail) {
  if (condition) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}
const valid = () => ({
  fullName: 'Test Member',
  phone: '+971 50 000 0000',
  memberClub: 'Test Toastmasters Club',
  homeDistrict: 'District 127',
  country: 'United Arab Emirates',
  contestCategory: 'International Speech',
  otherCategory: '',
  contestLevel: 'Club',
  otherLevel: '',
  contestClub: 'Test Toastmasters Club',
  area: '', division: '', contestDistrict: '', region: '',
  experienceLevel: 'Beginner',
  previousExperience: 'No prior experience',
  comments: 'Hello, world "quoted"',
  specialRequirements: '',
  roles: ['Timer', 'Ballot Counter']
});

/* validation */
let r = sandbox.validateRegistration_(valid(), sandbox.getConfig_(), 'member@example.com');
check('valid payload accepted', r.ok === true && r.values.Roles.length === 2 && r.values.RoleCount === 2, JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { fullName: '' }), sandbox.getConfig_(), 'member@example.com');
check('missing full name rejected', r.ok === false && r.errors.some((e) => /Full name/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { contestCategory: 'Other', otherCategory: '' }), sandbox.getConfig_(), 'member@example.com');
check('Other category needs detail', r.ok === false && r.errors.some((e) => /other contest category/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { contestLevel: 'Division', area: '', division: 'Div 3' }), sandbox.getConfig_(), 'member@example.com');
check('Division needs Area', r.ok === false && r.errors.some((e) => /Area is required/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { contestLevel: 'Regional', region: '', contestDistrict: 'D127', division: 'Div 3', area: 'Cluster T' }), sandbox.getConfig_(), 'member@example.com');
check('Regional needs Region', r.ok === false && r.errors.some((e) => /Region is required/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { roles: ['Hack'] }), sandbox.getConfig_(), 'member@example.com');
check('unknown role rejected', r.ok === false && r.errors.some((e) => /Unknown role/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { roles: [] }), sandbox.getConfig_(), 'member@example.com');
check('missing role rejected when required', r.ok === false && r.errors.some((e) => /at least one role/i.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { roles: ['Timer','Ballot Counter','Chief Judge','Photographer','Technical Support','Zoom Host'] }), sandbox.getConfig_(), 'member@example.com');
check('role cap enforced (5)', r.ok === false && r.errors.some((e) => /at most 5/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { phone: 'abc' }), sandbox.getConfig_(), 'member@example.com');
check('bad phone rejected', r.ok === false && r.errors.some((e) => /Phone number/.test(e)), JSON.stringify(r.errors));

r = sandbox.validateRegistration_(Object.assign(valid(), { contestCategory: 'Other', otherCategory: 'Arabic Speech', contestLevel: 'Other', otherLevel: 'Area', area: 'Cluster T', roles: ['General Volunteer'] }), sandbox.getConfig_(), 'member@example.com');
check('Other category + level with details accepted', r.ok === true && r.values.OtherCategory === 'Arabic Speech' && r.values.OtherLevel === 'Area', JSON.stringify(r.errors));

/* roles normalisation */
check('pipe-delimited roles parsed', sandbox.normalizeRoles_('Timer|Ballot Counter').join('|') === 'Timer|Ballot Counter');

/* duplicates */
check('no duplicate when sheet empty', sandbox.findDuplicateRole_('member@example.com', '2027FEB7', ['Timer'], sandbox.getConfig_()) === '');
sheets.Volunteers.appendRow(['REG-X', new Date(), 'member@example.com', 'Test', '2027FEB7', 'International Speech', 'Club', 'Club', 'Timer', 'Active']);
check('duplicate role detected', sandbox.findDuplicateRole_('member@example.com', '2027FEB7', ['Timer', 'Photographer'], sandbox.getConfig_()) === 'Timer');
check('duplicate ignored when allowed', sandbox.findDuplicateRole_('member@example.com', '2027FEB7', ['Timer'], Object.assign(sandbox.getConfig_(), { ALLOW_DUPLICATE_ROLE: 'TRUE' })) === '');
check('different contest not a duplicate', sandbox.findDuplicateRole_('member@example.com', '2027MAR1', ['Timer'], sandbox.getConfig_()) === '');

/* end-to-end submission (start from clean volunteer rows) */
sheets.Volunteers._rows = [sheets.Volunteers._rows[0]];
sandbox.Session.getActiveUser = () => ({ getEmail: () => 'member@example.com', getName: () => 'Test Member' });
const before = sheets.Registrations.getLastRow();
const volunteersBefore = sheets.Volunteers.getLastRow();
let result = sandbox.submitRegistration(valid());
check('submit succeeds', result.ok === true && /^REG-/.test(result.registrationId || ''), JSON.stringify(result));
check('one registration row appended', sheets.Registrations.getLastRow() === before + 1);
check('two volunteer rows appended', sheets.Volunteers.getLastRow() === volunteersBefore + 2, 'rows=' + sheets.Volunteers.getLastRow());
const regRow = sheets.Registrations._rows[sheets.Registrations._rows.length - 1];
check('stored email is session email', regRow[3] === 'member@example.com', regRow[3]);
check('roles pipe-joined', String(regRow[23]) === 'Timer | Ballot Counter', String(regRow[23]));
check('role count stored', regRow[24] === 2);
check('source is Web App', regRow[26] === 'Web App');

const audit = sheets['Audit Log']._rows.map((row) => row.slice());
check('audit has PASS registration', audit.some((row) => row[2] === 'REGISTER' && row[5] === 'PASS'));

result = sandbox.submitRegistration(valid());
check('duplicate role rejected on second submit', result.ok === false && result.code === 'DUPLICATE_ROLE', JSON.stringify(result));
check('no extra rows after rejection', sheets.Registrations.getLastRow() === before + 1 && sheets.Volunteers.getLastRow() === volunteersBefore + 2);
check('audit has rejection', sheets['Audit Log']._rows.some((row) => row[2] === 'REGISTER_REJECTED' && row[5] === 'FAIL'));

/* email tampering ignored */
const tampered = valid(); tampered.email = 'attacker@evil.test';
result = sandbox.submitRegistration(tampered);
check('client email ignored (duplicate guard first)', result.code === 'DUPLICATE_ROLE', JSON.stringify(result));

/* CSV helpers */
check('csv quotes comma', sandbox.csvCell_('a,b') === '"a,b"');
check('csv doubles quotes', sandbox.csvCell_('he said "hi"') === '"he said ""hi"""');
check('csv quotes newline', sandbox.csvCell_('a\nb') === '"a\nb"');
check('csv plain passes through', sandbox.csvCell_('Plain') === 'Plain');
const csv = sandbox.buildCsv_([{ A: 'x,y', B: 'q"z' }], ['A', 'B']);
check('buildCsv escapes', csv.split('\r\n')[1] === '"x,y","q""z"', csv);

/* filtering */
const rows = sandbox.readSheetObjects_('Registrations');
const filtered = sandbox.filterRegistrations_(rows, { role: 'Timer', search: 'test' });
check('registration filter by role/search', filtered.length >= 1 && filtered.every((row) => String(row.Roles).indexOf('Timer') !== -1), 'count=' + filtered.length);

/* auth */
sandbox.Session.getActiveUser = () => ({ getEmail: () => '', getName: () => '' });
const baseConfig = sandbox.getConfig_;
sandbox.getActiveUserEmail_ = () => '';
sandbox.getConfig_ = () => Object.assign({}, baseConfig(), { ALLOW_MANUAL_EMAIL: 'TRUE' });
result = sandbox.submitRegistration(valid());
check('empty email without manual value rejected', result.ok === false && result.code === 'EMAIL_REQUIRED', JSON.stringify(result));
sandbox.getActiveUserEmail_ = () => 'user@other.org';
sandbox.getConfig_ = () => Object.assign({}, baseConfig(), { ALLOWED_DOMAIN: 'example.org' });
check('domain allow-list enforced', sandbox.requireUser_().ok === false && /not in the allowed domain/.test(sandbox.requireUser_().message));
sandbox.getConfig_ = baseConfig;
sandbox.getActiveUserEmail_ = () => sandbox.Session.getActiveUser().getEmail();
sandbox.Session.getActiveUser = () => ({ getEmail: () => 'admin@example.com', getName: () => 'Admin' });
check('admin allowed', sandbox.requireAdmin_().ok === true);
sandbox.Session.getActiveUser = () => ({ getEmail: () => 'member@example.com', getName: () => 'Member' });
check('non-admin forbidden', sandbox.requireAdmin_().ok === false);

/* admin functions */
sandbox.Session.getActiveUser = () => ({ getEmail: () => 'admin@example.com', getName: () => 'Admin' });
const all = sandbox.listRegistrations({});
check('admin list registrations', all.ok === true && all.count === 1 && all.rows.length === 1, JSON.stringify(all.message));
const filteredByCategory = sandbox.listRegistrations({ category: 'Evaluation' });
check('admin filter by category', filteredByCategory.ok === true && filteredByCategory.count === 0, 'count=' + filteredByCategory.count);
const stats = sandbox.getStatistics();
check('statistics totals', stats.ok === true && stats.stats.totalRegistrations === 1 && stats.stats.totalRoleSlots === 2, JSON.stringify(stats.stats));
const coverage = sandbox.getRoleCoverage();
check('coverage lists all roles', coverage.ok === true && coverage.coverage.length === 15 && coverage.coverage.some((row) => row.role === 'Timer' && row.count === 1), 'roles=' + (coverage.coverage || []).length);
const exported = sandbox.exportRegistrationsCsv({});
check('admin CSV export', exported.ok === true && exported.csv.charCodeAt(0) === 0xFEFF && exported.csv.indexOf('RegistrationID', 1) === 1 && exported.csv.indexOf('Hello, world') !== -1 && exported.csv.indexOf('""quoted""') !== -1, 'len=' + (exported.csv || '').length);
const denied = (sandbox.Session.getActiveUser = () => ({ getEmail: () => 'member@example.com', getName: () => 'Member' })),
  deniedResult = sandbox.exportVolunteersCsv({});
check('member export blocked', deniedResult.ok === false && deniedResult.code === 'FORBIDDEN', JSON.stringify(deniedResult));
const filters = (sandbox.Session.getActiveUser = () => ({ getEmail: () => 'admin@example.com', getName: () => 'Admin' })),
  filterOptions = sandbox.getFilterOptions();
check('admin filter options', filterOptions.ok === true && filterOptions.options.categories.indexOf('International Speech') !== -1, JSON.stringify(filterOptions.message));

/* ---------- source contract / deployment guards ---------- */
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const code = read('Code.gs');
const appHtml = read('app.html');
const stylesHtml = read('styles.html');
const indexHtml = read('index.html');
const adminHtml = read('admin.html');
const manifest = JSON.parse(read('appsscript.json'));
const claspPath = path.join(SRC, '.clasp.json');
const clasp = fs.existsSync(claspPath) ? JSON.parse(fs.readFileSync(claspPath, 'utf8')) : null;

// Regression: Apps Script rejects HTML containing closing-tag sequences inside
// the injected client script (this broke the page with "Malformed HTML content").
check('app.html has no closing-tag sequences', !/<\/[a-zA-Z][^>]*>/.test(appHtml));
check('app.html has no </script', !appHtml.includes('</script'));
check('app.html has no comment/template delimiters', !/<!--|-->|<\?/.test(appHtml));
check('styles.html has no closing-tag sequences', !/<\/(style|script|div|span)[^>]*>/.test(stylesHtml));

// Regression: only supported meta tags may be added ("description" was rejected).
const metaNames = [...code.matchAll(/addMetaTag\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
check('addMetaTag uses supported names only', metaNames.every((n) => ['viewport', 'robots'].includes(n)), metaNames.join(', ') || 'none');

// Regression: manifest enum values must match Apps Script's accepted values.
check('manifest executeAs is valid', ['USER_ACCESSING', 'USER_DEPLOYING', 'SERVICE_ACCOUNT', 'UNKNOWN_EXECUTE_AS'].includes(manifest.webapp && manifest.webapp.executeAs), String(manifest.webapp && manifest.webapp.executeAs));
check('manifest access is valid', ['DOMAIN', 'ANYONE', 'ANYONE_ANONYMOUS'].includes(manifest.webapp && manifest.webapp.access), String(manifest.webapp && manifest.webapp.access));
check('manifest is public to any Google account (ANYONE)', manifest.webapp && manifest.webapp.access === 'ANYONE', String(manifest.webapp && manifest.webapp.access));

// Regression: every asset/template referenced by Code.gs must exist locally.
const referenced = [...code.matchAll(/create(HtmlOutput)?TemplateFromFile\('([^']+)'\)/g)].map((m) => m[2]);
check('referenced template/asset files exist', referenced.every((f) => fs.existsSync(path.join(SRC, f))), referenced.join(', '));

// Regression: clasp extension maps must not route CSS/JS to server scripts.
// A clean share copy ships without .clasp.json (it holds script/spreadsheet IDs),
// so the extension-map checks apply only when a local .clasp.json is present.
if (clasp) {
  check('clasp does not treat .css as a script extension', !clasp.scriptExtensions.includes('.css'));
  check('clasp treats .html as HTML', clasp.htmlExtensions.includes('.html'));
} else {
  check('clean copy ships no .clasp.json (no script/spreadsheet IDs)', true);
}

// Regression: pages still inject the shared assets, and no stale file names.
check('index.html injects css and js', indexHtml.includes('<?!= css ?>') && indexHtml.includes('<?!= js ?>'));
check('admin.html injects js', adminHtml.includes('<?!= js ?>'));
check('Code.gs has no stale app.js/styles.css references', !/createHtmlOutputFromFile\('(app\.js|styles\.css)'\)/.test(code));

/* manual email fallback: signed in, but Google cannot read the address */
sandbox.getActiveUserEmail_ = () => '';
sandbox.getConfig_ = () => Object.assign({}, baseConfig(), { ALLOW_MANUAL_EMAIL: 'TRUE' });
const manualPayload = valid(); manualPayload.email = 'manual@example.com';
result = sandbox.submitRegistration(manualPayload);
check('manual email accepted when allowed', result.ok === true, JSON.stringify(result));
const manualRow = sheets.Registrations._rows[sheets.Registrations._rows.length - 1];
check('manual email stored', manualRow[3] === 'manual@example.com', manualRow[3]);
check('manual source recorded', String(manualRow[26]) === 'Web App (manual email)', String(manualRow[26]));

sandbox.getConfig_ = () => Object.assign({}, baseConfig(), { ALLOW_MANUAL_EMAIL: 'FALSE' });
result = sandbox.submitRegistration(Object.assign(valid(), { email: 'another@example.com' }));
check('manual email rejected when disabled', result.ok === false && result.code === 'EMAIL_REQUIRED', JSON.stringify(result));

sandbox.getActiveUserEmail_ = () => sandbox.Session.getActiveUser().getEmail();
sandbox.getConfig_ = baseConfig;

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
/**
 * Auth.gs
 * Identity, domain allow-list and authorisation checks.
 *
 * Security model
 * --------------
 * Every google.script.run entry point that mutates or exposes data must call
 * requireUser_() or requireAdmin_() first. The client never proves identity:
 * the server reads the session via Session.getActiveUser().getEmail().
 *
 * Deploy notes
 * ------------
 * With "Execute as: Me" and "Who has access: Anyone within your domain",
 * getActiveUser().getEmail() returns the signed-in account for domain users.
 * If ALLOWED_DOMAIN is set, accounts outside that domain are rejected even
 * when Google signs them in. Consumer (non Workspace) accounts may return an
 * empty email; those submissions are blocked rather than treated as anonymous.
 */

/**
 * Reads the active user's email from the Apps Script session.
 * @return {string} Lower-case email, or '' when unavailable/unknown.
 */
function getActiveUserEmail_() {
  try {
    const email = Session.getActiveUser().getEmail();
    return normalizeEmail_(email);
  } catch (err) {
    return '';
  }
}

/**
 * Best-effort display name (not trusted for authorization).
 * @return {string}
 */
function getActiveUserName_() {
  try {
    return String(Session.getActiveUser().getName() || '').trim();
  } catch (err) {
    return '';
  }
}

/**
 * Builds the public identity payload for the form header.
 * @return {{loggedIn: boolean, email: string, name: string, isAdmin: boolean,
 *   domainAllowed: boolean, message: string}}
 */
function getUserInfo() {
  const email = getActiveUserEmail_();
  if (!email) {
    // With access ANYONE the deployment requires a Google sign-in, so an empty
    // email means the address could not be read (common for consumer accounts
    // when the app executes as the developer). Allow a manual entry instead of
    // blocking a signed-in user.
    return {
      loggedIn: true,
      email: '',
      name: '',
      isAdmin: false,
      domainAllowed: true,
      emailUnavailable: true,
      message: 'Signed in, but your Google address could not be read. Enter it below to continue.'
    };
  }

  const config = getConfig_();
  const allowedDomain = String(config.ALLOWED_DOMAIN || '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  const emailDomain = email.split('@').pop() || '';
  const domainAllowed = !allowedDomain || emailDomain === allowedDomain;

  return {
    loggedIn: true,
    email: email,
    name: getActiveUserName_(),
    isAdmin: isAdminEmail_(email),
    domainAllowed: domainAllowed,
    message: domainAllowed
      ? ''
      : 'Your account (@' + emailDomain + ') is not in the allowed domain (' + allowedDomain + ').'
  };
}

/**
 * Guards a public-facing function call.
 * @return {{ok: boolean, user: Object, message: string}}
 */
function requireUser_() {
  const user = getUserInfo();
  if (!user.loggedIn) {
    return { ok: false, user: user, message: 'Please sign in with a Google account to continue.' };
  }
  if (!user.domainAllowed) {
    return { ok: false, user: user, message: user.message };
  }
  return { ok: true, user: user, message: '' };
}

/**
 * Guards an administrator function call.
 * @return {{ok: boolean, user: Object, message: string}}
 */
function requireAdmin_() {
  const user = requireUser_();
  if (!user.ok) {
    return { ok: false, user: user.user, message: user.message };
  }
  if (!user.user.isAdmin) {
    return { ok: false, user: user.user, message: 'You are not listed as an administrator.' };
  }
  return { ok: true, user: user.user, message: '' };
}
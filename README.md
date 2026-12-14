# Toastmasters Competition Forms for Google Workspace

A club-agnostic Proof of Concept for contest registration built with Google Apps Script (V8), HTML Service and CLASP. Members sign in with Google, choose a contest category/level and one or more volunteer roles, and every registration is stored in a Google Sheet. Administrators get a filtered dashboard, statistics, role-coverage views and CSV export.

The project is reusable by other clubs: the contest code, club banner, administrator list and policy flags live in the `Configuration` tab (or in `Config.gs` for the option lists), so another club can change those and redeploy.

**This folder contains source code only.** It has no Apps Script ID, spreadsheet ID, deployment ID or web app URL, and it contains no member data. Create your own deployment using `BUILDING.md`.

---

## What is included

| Path | Purpose |
| --- | --- |
| `Code.gs` | Web entry point (`doGet`), page rendering, audit logging, `setupAll()`, menu helpers |
| `Auth.gs` | Session identity, domain allow-list, user/admin guards |
| `Registration.gs` | Server-side validation, duplicate-role prevention, persistence |
| `Admin.gs` | Admin-only lists, statistics, coverage, CSV export, filter options |
| `Config.gs` | Constants, column schema, configuration defaults, tab setup, sample data, option lists |
| `index.html` | Member-facing registration page |
| `admin.html` | Administrator dashboard |
| `app.html` | Client-side logic for both pages (injected server-side; Apps Script serves client assets as HTML, so the `.js` source lives here) |
| `styles.html` | Shared styling (same reason: served as an HTML asset containing CSS) |
| `appsscript.json` | Manifest: V8 runtime, web app execute-as/access settings |
| `BUILDING.md` | Exact build steps for copy-paste and CLASP, verification and troubleshooting |
| `SCHEMA.md` | Spreadsheet schema, columns, rules, relationships |
| `TESTING.md` | Test data, scenarios, expected results, security tests |
| `tests/smoke_test.js` | Node stub-runtime regression checks (not deployed; excluded by `.claspignore`) |
| `.claspignore` | Keeps tests/sample data out of `clasp push` |
| `.gitignore` | Excludes `.clasp.json` and CLASP credentials from git |

### Flow

1. A visitor opens the `/exec` URL. Google asks them to sign in (access is **Anyone with a Google account** by default; a Workspace-only deployment restricts it to the domain).
2. `doGet` serves `index.html`; `app.html` calls `getUserInfo()` and `getFormOptions()`.
3. The email shown comes from `Session.getActiveUser().getEmail()`. If Google cannot read a consumer account's address, the form asks the user to type it; the server still requires a resolvable email and records the source as `Web App (manual email)`.
4. On submit, `submitRegistration()` re-checks the session and domain, validates every field, rejects duplicate roles, writes one `Registrations` row plus one `Volunteers` row per role, and appends an `Audit Log` row.
5. Administrators open `?page=admin`; every admin call re-checks `ADMIN_EMAILS`.

---

## Prerequisites

- A Google account. A Google Workspace account is recommended (reliable email and domain restrictions); a personal Gmail account works, with the manual email fallback for some viewers.
- Node.js 18+ and CLASP 3.x (`npm install -g clasp`) only if you want to deploy from the command line.
- Edit access to a Google Sheet that will hold the data (or rights to create one).

---

## Build it

See **`BUILDING.md`** for the exact, step-by-step instructions. In short:

- **Copy and paste:** create a Google Sheet → Extensions → Apps Script → add the five `.gs` files and four HTML files with the exact names → run `setupAll` → set `ADMIN_EMAILS`/`CONTEST_EVENT` → Deploy as a web app with Execute as Me and Who has access **Anyone**.
- **CLASP:** `clasp login` → `clasp create --type sheets --rootDir .` → copy the source files in → check `appsscript.json` (`USER_DEPLOYING`, `ANYONE`) → `clasp push -f` → `clasp deploy` → run `setupAll` (`clasp run setupAll`, or the editor).

Either way, the deployment must be **Anyone with a Google account** (or your Workspace domain) for other people to open it.

---

## Configuration

All keys live in the `Configuration` tab (`Key`, `Value`, `Description`, `UpdatedAt`, `UpdatedBy`). Missing keys fall back to `CONFIG_DEFAULTS` in `Config.gs`.

| Key | Default | Meaning |
| --- | --- | --- |
| `APP_TITLE` | Luminous JLT — Contest Registration 2027FEB7 | Banner text (change for your club) |
| `CONTEST_EVENT` | 2027FEB7 | Contest code stored on every row |
| `ADMIN_EMAILS` | *(blank)* | Comma-separated admin accounts; blank means nobody is an admin |
| `ALLOW_DUPLICATE_ROLE` | FALSE | Allow the same user to hold the same role twice for the contest |
| `MAX_ROLES_PER_USER` | 5 | Max roles per registration |
| `ALLOWED_DOMAIN` | *(blank)* | Restrict registration to `@domain`; blank = any signed-in Google account |
| `REQUIRE_AT_LEAST_ONE_ROLE` | TRUE | Allow contestant-only submissions when FALSE |
| `ALLOW_MANUAL_EMAIL` | TRUE | Allow a signed-in user to type their email when Google cannot read it |
| `FORM_VERSION` | 1.0.0 | Displayed on the form |
| `SEED_SAMPLE_DATA` | FALSE | Informational; use `seedSampleData()` explicitly |

Changing configuration takes effect quickly (config is cached for about five minutes). Reload the page after edits.

The option lists (contest categories, levels, roles, experience levels) are constants in `Config.gs`; edit and redeploy to change them.

---

## Data model (short version)

- `Registrations` — one row per submission: identity, contact, contest details, selected roles (pipe-separated), status, source.
- `Volunteers` — one row per registration/role pair; this is what coverage reporting reads.
- `Audit Log` — append-only: setup, registration success/rejection, errors.
- `Configuration` — key/value settings.

`SCHEMA.md` has every column, type, rule and the relationship between tabs. `seedSampleData()` adds three clearly marked sample registrations (Source = `Sample Data`) so the dashboard can be evaluated before real signups; delete those rows before go-live.

---

## Security review checklist

- [x] Identity from `Session.getActiveUser().getEmail()`, never from the client payload.
- [x] Anonymous submissions rejected server-side (`AUTH_REQUIRED`).
- [x] Optional domain allow-list (`ALLOWED_DOMAIN`).
- [x] Admin functions re-check `ADMIN_EMAILS` on every call (no client-side trust).
- [x] Server-side validation of required fields, enums, lengths, phone format, role names/caps.
- [x] Duplicate role prevention (per contest/role) under a script lock.
- [x] Audit log for attempts, rejections, errors and setup.
- [x] CSV export is admin-only and respects filters; cells are RFC 4180 escaped.
- [x] No secrets in client code; configuration is server-side.
- [ ] *Your action:* keep the deployment access setting correct and review `ADMIN_EMAILS` periodically.
- [ ] *Your action:* consider rate limiting / CAPTCHA if the form is public to "Anyone".
- [ ] *Your action:* review Apps Script audit logs and Sheet edit history for high-value deployments.

Known limitations:

- Apps Script web apps have no built-in CSRF token; `google.script.run` is same-origin and the session check is the primary control. If you expose the app widely, add a per-session nonce.
- Duplicate prevention is role-level only: a member can submit again for a different role. A "one registration per contest per member" rule can be added in `findDuplicateRole_`.
- No automated email confirmations yet (would add `GmailApp`/`MailApp` and a template).

---

## Future enhancements

1. One registration per member per contest, with a "change my registration" flow.
2. Email confirmations and role-assignment notifications (templates + `MailApp`).
3. Role targets per contest (how many judges/timers needed) and auto-suggestions.
4. Admin CRUD: withdraw/delete registrations, reassign roles, bulk import from CSV.
5. Contest calendar integration (Calendar API) and briefing-slot scheduling.
6. Multi-contest support: contest list instead of a single `CONTEST_EVENT`.
7. Accessibility audit (WCAG 2.2 AA), improved mobile layout, and a light colour-scheme toggle.
8. Automated tests with a mock session (or a `TEST` deployment mode) rather than manual scenarios.

---

## Tests

From the folder root:

```bash
node tests/smoke_test.js
```

The suite runs the server code in a stub runtime (no Google account needed) and checks validation, duplicate-role guards, persistence, CSV escaping, filters, admin authorization, the manual-email fallback, and deployment/source contracts (including that the manifest is `ANYONE`/`USER_DEPLOYING` and that client assets contain no closing-tag sequences). Expected result: **61 passed, 0 failed**.

---

## Cleanup / rollback

- Delete the deployment in the editor (**Deploy → Manage deployments**) to remove the public endpoints.
- Trash the spreadsheet and delete the Apps Script project when the POC is no longer needed.
- Sample data: delete rows with `Source = Sample Data` (or clear the two tabs) before real use.

---

## Sharing / publishing

- `.clasp.json` is intentionally absent from this folder: it contains script and spreadsheet IDs. Generate your own with `clasp create` or `clasp clone`.
- `.gitignore` excludes `.clasp.json` and `.clasprc.json` (CLASP credentials). Do not commit exported member data.
- The folder is already a git repository with one commit. To publish a private repo:

```bash
gh repo create Toastmasters-Competition-Forms-for-Google-Workspace --private --source=. --remote=origin --push
```

## License / ownership

Built for internal club use. Adapt the club name, district, administrator list and option lists before deployment.
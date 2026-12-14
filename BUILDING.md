# Building the form

Two ways to get this code running as a web app. Both produce the same result; pick one.

- **Copy and paste** — no command line, good for a one-off club deployment.
- **CLASP** — command line, keeps the code in a folder and in sync with the project.

Do **not** copy a `.clasp.json` from another project. That file contains someone else's Apps Script ID and spreadsheet ID; let your own project generate it.

---

## Method A — Copy and paste (no command line)

1. **Create the spreadsheet.** In Google Drive: New → Google Sheet. Name it something like `Contest Registration — 2027FEB7`.
2. **Open the script editor.** In the Sheet: **Extensions → Apps Script**. A project bound to that Sheet opens, with a default `Code.gs`.
3. **Add the project files.** In the editor, click the **+** next to *Files*:
   - **Script** → name it `Auth` → this creates `Auth.gs`. Repeat for `Registration`, `Admin`, `Config`.
   - **HTML** → name it `index` → this creates `index.html`. Repeat for `admin`, `app`, `styles`.
   - Open `Code.gs`, select everything (Ctrl+A), paste the contents of `Code.gs` from this folder, and save (Ctrl+S).
   - Repeat for every file. File names must match exactly: `Code.gs`, `Auth.gs`, `Registration.gs`, `Admin.gs`, `Config.gs`, `index.html`, `admin.html`, `app.html`, `styles.html`.
   - `app.html` and `styles.html` are client assets that the server injects; the code references those exact names, so do not rename them.
4. **Save all files.** Apps Script saves on Ctrl+S; the editor also prompts if you navigate away.
5. **Run the setup.** In the editor, select `setupAll` in the function dropdown and click **Run**. Authorize when prompted (Review permissions → choose the account → Advanced → go to the project → Allow). Check the Sheet: the tabs `Registrations`, `Volunteers`, `Audit Log` and `Configuration` should exist with headers.
   - Alternatively, reload the Sheet; a **Contest Registration** menu appears with **Set up / refresh tabs**.
6. **Configure.** Open the `Configuration` tab and set at least:
   - `ADMIN_EMAILS` — your address (and any other admins), comma-separated.
   - `CONTEST_EVENT` — the contest code (default `2027FEB7`).
   - `APP_TITLE` — the banner text (the shipped default is the original POC club's; change it to your club).
   - `ALLOWED_DOMAIN` — leave blank to allow any Google account; set a domain such as `example.org` to restrict.
   - `ALLOW_MANUAL_EMAIL` — keep `TRUE` so accounts whose email Google cannot read can type it.
   - `REQUIRE_AT_LEAST_ONE_ROLE` — `TRUE` or `FALSE`.
   Configuration is cached for about five minutes; reload the page after editing.
7. **Deploy.** In the editor: **Deploy → New deployment**, then choose the **Web app** type.
   - **Execute as:** Me.
   - **Who has access:** **Anyone** (anyone with a Google account). For a Workspace-only club choose **Anyone within <your domain>**.
   - Click **Deploy**, and authorize if prompted.
   - Copy the `/exec` URL. That is the member form; add `?page=admin` for the dashboard.
8. **Test.**
   - Open the URL in a private window signed in with a Google account (a personal Gmail is fine).
   - Submit one test registration. Check that `Registrations` gained one row, `Volunteers` gained one row per role, and `Audit Log` gained a `REGISTER` / `PASS` row.
   - Open `?page=admin` with an admin account: the row should appear, and CSV export should work.
   - Open `?page=admin` with a normal member account: it should say you are not an administrator.
9. **After code changes:** **Deploy → Manage deployments** → pencil (edit) → **Version: New version** → **Deploy**. This keeps the same URL. Creating a brand-new deployment can produce a new URL.

---

## Method B — CLASP (command line)

Prerequisites: Node.js 18+ (includes npm) and a Google account.

1. **Install CLASP.**
   ```bash
   npm install -g clasp
   clasp --version
   ```
   (You can also run it without installing: `npx clasp ...`.)
2. **Log in.**
   ```bash
   clasp login
   ```
   A browser window opens; sign in with the account that will own the script and accept the permissions.
3. **Create a spreadsheet and a bound project in this folder.**
   ```bash
   clasp create --type sheets --title "Contest Registration" --rootDir .
   ```
   This creates a new Google Sheet, a bound Apps Script project, and a `.clasp.json` in the current folder with your script ID and spreadsheet ID.
   Alternative: create the Sheet manually, open **Extensions → Apps Script**, copy the ID from the URL (`.../d/SCRIPT_ID/edit`), and run `clasp clone SCRIPT_ID`.
4. **Copy the project files into the folder**, keeping the names: the five `.gs` files, the three HTML templates plus `styles.html`, and `appsscript.json`. Do not copy a `.clasp.json` from anywhere.
5. **Check the manifest** (`appsscript.json`):
   ```json
   {
     "timeZone": "Asia/Dubai",
     "runtimeVersion": "V8",
     "webapp": {
       "executeAs": "USER_DEPLOYING",
       "access": "ANYONE"
     }
   }
   ```
   - `executeAs` must be `USER_DEPLOYING` (not `DEVELOPER`).
   - `access`: `ANYONE` = anyone with a Google account; `DOMAIN` = only the Workspace domain; `ANYONE_ANONYMOUS` = no sign-in (not used here).
   - `timeZone` is optional.
6. **Push the code and manifest.**
   ```bash
   clasp push -f
   ```
   The `-f` forces the push when CLASP thinks nothing changed. Expected output: `Pushed N files`.
7. **Deploy.**
   ```bash
   clasp deploy
   ```
   This creates a web app deployment using the manifest settings and prints the deployment ID. The form URL is:
   `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
   For a stable URL, update the existing deployment in the editor (**Deploy → Manage deployments → edit → New version → Deploy**) instead of creating a new one. Check `clasp deploy --help` for the flags in your CLASP version.
8. **Run setup.**
   ```bash
   clasp run setupAll
   ```
   If `clasp run` fails with a storage/NOT_FOUND error (some accounts and CLI versions do), open the editor and run `setupAll` there instead. Then set `ADMIN_EMAILS` and `CONTEST_EVENT` in the `Configuration` tab.
9. **Test** as in Method A, step 8.

---

## Verify both ways

- The `/exec` URL shows a Google sign-in page, not "Sorry, unable to open the file at this time".
- After sign-in the form shows `APP_TITLE` and the signed-in email (or the manual email field when Google cannot read the address).
- A test submission writes one `Registrations` row, one `Volunteers` row per role, and an `Audit Log` row.
- `?page=admin` works for `ADMIN_EMAILS` and is refused for everyone else.
- The deployed manifest has `access: ANYONE` (check **Deploy → Manage deployments**, or `clasp pull` and inspect `appsscript.json`).

### Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `clasp: command not found` | Install globally: `npm install -g clasp` |
| `clasp login` loops | Complete the Google consent in the opened browser; for your own unverified project use Advanced → Go to project → Allow |
| `Skipping push` | Use `clasp push -f` |
| `Invalid manifest ... "DEVELOPER"` | Use `USER_DEPLOYING` for `webapp.executeAs` |
| `The meta tag you specified is not allowed` | The code adds only the viewport meta tag; do not add `description` or other meta tags |
| "Sorry, unable to open the file" | The deployment is restricted (`DOMAIN`/`MYSELF`) and your account is not allowed; change Who has access to **Anyone** (or your domain) and redeploy |
| "Could not confirm sign-in" or blocked submissions | Google cannot read the account email; keep `ALLOW_MANUAL_EMAIL` TRUE and let the user type it |
| `Registrations tab is missing` | Run `setupAll` |
| "Not an administrator" | The address must exactly match `ADMIN_EMAILS` (matching is case-insensitive, but the address must be right) |

### Changing the form for another club

- Per-club settings live in the `Configuration` tab: `APP_TITLE`, `CONTEST_EVENT`, `ADMIN_EMAILS`, `ALLOWED_DOMAIN`, `ALLOW_DUPLICATE_ROLE`, `MAX_ROLES_PER_USER`, `REQUIRE_AT_LEAST_ONE_ROLE`, `ALLOW_MANUAL_EMAIL`.
- The category, level, role and experience lists are constants in `Config.gs` (`CONTEST_CATEGORIES`, `CONTEST_LEVELS`, `ROLES`, `EXPERIENCE_LEVELS`, `PREVIOUS_EXPERIENCE_OPTIONS`); edit them and redeploy.
- The sheet tabs and columns are defined in `Config.gs` and documented in `SCHEMA.md`; changing them later breaks existing data, so settle the schema before go-live.

### Publishing this folder to GitHub

The folder is a git repository with one commit and a `.gitignore` that excludes `.clasp.json` (script/spreadsheet IDs) and `.clasprc.json` (CLASP credentials). To publish:

```bash
gh repo create Toastmasters-Competition-Forms-for-Google-Workspace --private --source=. --remote=origin --push
```

If you start from a fresh copy instead, run `git init`, `git add .`, `git commit -m "Initial commit"`, then the `gh repo create` command above. Never commit `.clasp.json`, `.clasprc.json`, or exported member data; the folder contains sample/demo data only.
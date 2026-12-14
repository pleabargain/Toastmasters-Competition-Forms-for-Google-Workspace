# Testing checklist — Contest Registration POC

Run against a **test spreadsheet**, never the live club data. Keep at least:
- 1 administrator account (must appear in `ADMIN_EMAILS`)
- 2 regular member accounts
- optionally 1 account outside `ALLOWED_DOMAIN` (if you set one)

Reset between runs by clearing data rows (keep headers/config) or use a fresh copy of the spreadsheet.

## 0. Setup checks

1. Run `setupAll()` from the editor. Expected: returns ok; four tabs exist with headers; `Configuration` contains all nine default keys and no duplicates.
2. Run `setupAll()` again. Expected: same result, no duplicate config keys, no data loss (idempotent).
3. Run `seedSampleData()`. Expected: 3 registrations and 6 volunteer rows with `Source = Sample Data`.
4. Deploy the web app and open the `/exec` URL.

## 1. Authentication and gating

| ID | Scenario | Expected |
| --- | --- | --- |
| T1 | Open the form while signed out (incognito, not signed into Google) | Google sign-in prompt; after sign-in the form loads with the email shown and submit enabled |
| T2 | Submit with JavaScript disabled/blocked | Form cannot submit (client-side JS required); no row is created |
| T3 | Sign in with an account outside `ALLOWED_DOMAIN` (when configured) | Warning banner; submit disabled; no row created |
| T4 | Call `google.script.run.submitRegistration({...})` from the console with a fake `email` field | Stored `UserEmail` is the session email, not the fake value; the fake email is ignored |

## 2. Registration and validation

Use a valid payload (from the form) for the happy path.

| ID | Scenario | Expected |
| --- | --- | --- |
| T5 | Valid submission, 2 roles | Success message with `REG-...` ID; 1 `Registrations` row; 2 `Volunteers` rows; 1 `REGISTER`/`PASS` audit row; `RoleCount = 2` |
| T6 | Submit with no role (REQUIRE_AT_LEAST_ONE_ROLE = TRUE) | Client blocks; server would return `VALIDATION_FAILED`; no row |
| T7 | Clear Full name / club / district / country / category / level / contest club / experience level | Each required error surfaced; first error shown; no row |
| T8 | Category = Other, no detail | "Please specify the other contest category." |
| T9 | Level = Other, no detail | "Please specify the other contest level." |
| T10 | Level = Division, Area blank | "Area is required for a Division level contest." |
| T11 | Level = Regional, Region blank | "Region is required for a Regional level contest." |
| T12 | Phone = `abc` | Phone format error (server); client may allow but server rejects |
| T13 | Select 6 roles when MAX_ROLES_PER_USER = 5 | Client blocks; server caps with error |
| T14 | Inject an unknown role via console (`roles: ['Hack']`) | Server rejects with "Unknown role selected" (or the unknown-role error); no row |

## 3. Duplicate rules

Set `ALLOW_DUPLICATE_ROLE = FALSE` (default).

| ID | Scenario | Expected |
| --- | --- | --- |
| T15 | Submit the same role twice for the same contest | Second submission rejected: already signed up for "<role>"; no new rows |
| T16 | Submit a different role in a second registration | Allowed (documented limitation: duplicate rule is role-level) — note this in your acceptance test |
| T17 | Set `ALLOW_DUPLICATE_ROLE = TRUE`, retry same role | Allowed; 2 volunteer rows with that role |

## 4. Admin area

| ID | Scenario | Expected |
| --- | --- | --- |
| T18 | Open `?page=admin` as a non-admin | Public form with "not authorised" banner; no data |
| T19 | Open `?page=admin` as an admin | Dashboard loads; stats match data (totals, unique users, role slots) |
| T20 | Filter by category, role, status, search text | Table narrows; count updates; exports use the same filters |
| T21 | Role coverage table | Every role listed; counts match `Volunteers`; uncovered roles shown in red; stat matches `uncoveredRoles.length` |
| T22 | Export registrations CSV | File downloads; BOM present; comma/quote/newline fields quoted; header matches `SCHEMA.md` |
| T23 | Export volunteers CSV | Same checks; respects role/contest filters |
| T24 | Call `google.script.run.listRegistrations({})` from a non-admin console | Returns `ok:false`, code `FORBIDDEN`; no rows |

## 5. Audit and data integrity

| ID | Scenario | Expected |
| --- | --- | --- |
| T25 | Successful registration | Audit row: `REGISTER`, PASS, correct ID and details |
| T26 | Rejected submission | Audit row: `REGISTER_REJECTED`, FAIL, errors in Details |
| T27 | Simulate a write failure (rename a tab temporarily) | Submission returns SERVER_ERROR; audit ERROR row if the audit tab still exists; no partial Volunteers rows without a registration (check both tabs) |
| T28 | Double-click submit quickly | Lock serialises; either one row or a busy message — never a torn pair of registrations/volunteers rows |
| T29 | Delete a `Volunteers` row manually | Coverage count drops; registrations still list roles from the denormalized column (expected inconsistency; documents why admin CRUD is needed) |

## 6. Configuration changes

| ID | Scenario | Expected |
| --- | --- | --- |
| T30 | Change `CONTEST_EVENT` | New submissions use the new code; admin filters show both; existing rows unchanged |
| T31 | Clear `ADMIN_EMAILS` | Admin access denied until an address is restored |
| T32 | Set `MAX_ROLES_PER_USER = 1` | Form shows 1; server rejects 2 |

## Test data (manual examples)

- Member: full name `Test Member`, club `Test Toastmasters Club`, district `District 127`, country `United Arab Emirates`, category `International Speech`, level `Club`, contest club `Test Toastmasters Club`, experience `Beginner`, roles `Timer` + `Ballot Counter`.
- Judge-style: category `Evaluation`, level `Area`, area `Cluster T`, division `Division 3`, roles `Chief Judge` + `Photographer`.
- Other-category: category `Other`, detail `International Speech (Arabic)`, level `Other`, detail `Club`, role `General Volunteer`.

## Exit criteria

- T1–T29 pass with no unexplained data.
- No submission creates a `Volunteers` row without a matching `Registrations` row.
- Every non-admin attempt to read admin data returns FORBIDDEN.
- Audit log contains an entry for every attempt (success or failure) after auth.
- Sample data removed or clearly marked before the live go-live.
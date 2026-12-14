# Spreadsheet schema

The POC uses four tabs. `Config.gs` HEADERS defines column order; `setupAll()` creates anything missing.

## Registrations

One row per form submission.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| RegistrationID | Text | auto | `REG-` + 10 uppercase hex chars from a UUID |
| Timestamp | Date/Time | auto | Submission time |
| LastModified | Date/Time | auto | Set at creation (no edit flow in this POC) |
| UserEmail | Text | auto | Signed-in Google email (authoritative) |
| FullName | Text | yes | Max 100 chars |
| Phone | Text | no | Digits/space/+/-/(); min 7 digits if provided |
| MemberClub | Text | yes | Member's Toastmasters club, max 120 |
| HomeDistrict | Text | yes | Member's district, max 80 |
| Country | Text | yes | Max 80 |
| ContestEvent | Text | auto | From `CONTEST_EVENT` config |
| ContestCategory | Text | yes | One of `CONTEST_CATEGORIES`; "Other" needs OtherCategory |
| OtherCategory | Text | conditional | Max 120; required when category = Other |
| ContestLevel | Text | yes | One of `CONTEST_LEVELS`; "Other" needs OtherLevel |
| ContestClub | Text | yes | Contest/host club, max 120 |
| Area | Text | conditional | Required for Area and above |
| Division | Text | conditional | Required for Division and above |
| ContestDistrict | Text | conditional | Required for District and above |
| Region | Text | conditional | Required for Regional |
| OtherLevel | Text | conditional | Max 120; required when level = Other |
| ExperienceLevel | Text | yes | One of `EXPERIENCE_LEVELS` |
| PreviousContestExperience | Text | no | Max 400 |
| Comments | Text | no | Max 2000, newlines allowed |
| SpecialRequirements | Text | no | Max 1000 |
| Roles | Text | yes | Pipe-separated role names, e.g. `Timer | Ballot Counter` |
| RoleCount | Number | auto | Length of Roles |
| RegistrationStatus | Text | auto | `Confirmed` in this POC |
| Source | Text | auto | `Web App`, `Web App (manual email)` when the session email was unreadable, or `Sample Data` |

## Volunteers

One row per registration/role pair — the grain used for coverage.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| RegistrationID | Text | yes | Matches Registrations |
| Timestamp | Date/Time | auto | Submission time |
| UserEmail | Text | yes | Signed-in email |
| FullName | Text | yes | Snapshot at submission |
| ContestEvent | Text | yes | Contest code |
| ContestCategory | Text | yes | Snapshot |
| ContestLevel | Text | yes | Snapshot |
| ContestClub | Text | yes | Snapshot |
| Role | Text | yes | One of `ROLES` |
| RoleStatus | Text | yes | `Active` (no revocation flow in this POC) |

Duplicate rule: when `ALLOW_DUPLICATE_ROLE` is FALSE, no `Volunteers` row may exist with the same `UserEmail` + `ContestEvent` + `Role`. The lock in `submitRegistration` makes the check/write atomic enough for normal use.

## Audit Log

Append-only.

| Column | Type | Notes |
| --- | --- | --- |
| Timestamp | Date/Time | Event time |
| UserEmail | Text | Actor, or `system` for setup, or blank for pre-auth attempts |
| Action | Text | `SETUP`, `REGISTER`, `REGISTER_REJECTED`, `REGISTER_ERROR` |
| RegistrationID | Text | Related submission, or blank |
| Details | Text | Context; rejections list validation errors or duplicate role |
| Result | Text | `PASS`, `FAIL`, `ERROR` |

## Configuration

| Column | Type | Notes |
| --- | --- | --- |
| Key | Text | Upper-case key, matches `CONFIG_DEFAULTS` |
| Value | Text | Current value |
| Description | Text | Human-readable purpose |
| UpdatedAt | Date/Time | Maintained by hand in this POC (no write-back yet) |
| UpdatedBy | Text | Maintained by hand in this POC |

Keys: `APP_TITLE`, `CONTEST_EVENT`, `ADMIN_EMAILS`, `ALLOW_DUPLICATE_ROLE`, `MAX_ROLES_PER_USER`, `ALLOWED_DOMAIN`, `REQUIRE_AT_LEAST_ONE_ROLE`, `FORM_VERSION`, `SEED_SAMPLE_DATA`.

## Relationships and integrity

- `Volunteers.RegistrationID` → `Registrations.RegistrationID` (one-to-many).
- No foreign-key enforcement in Sheets; application code writes both in the same submission.
- Deleting a registration should delete its `Volunteers` rows and add an audit entry (not implemented; admin CRUD is a future enhancement).
- Large data: filter/read in memory for POC scale. For tens of thousands of rows, move filtering to `Filter`/queries or a cached summary.

## Operational notes

- Timestamps are stored in the script's timezone (`Asia/Dubai` in `appsscript.json`); Sheets display uses the spreadsheet timezone.
- `Roles` is denormalized on `Registrations` for fast listing/filtering; `Volunteers` is authoritative for coverage.
- CSV exports are generated server-side and streamed to the browser; no files are written to Drive.
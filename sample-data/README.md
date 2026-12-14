# Sample data

Sample rows are created by `seedSampleData()` (Code.gs menu → "Add sample data", or run the function from the editor). They are clearly marked:

- `Registrations.Source = "Sample Data"`
- `RegistrationID` starts with `REG-SAMPLE`
- `Comments` explains the row is synthetic

Three sample registrations:

1. `REG-SAMPLE1` — sample.one@example.com — International Speech / Club — Timer + Ballot Counter
2. `REG-SAMPLE2` — sample.two@example.com — Evaluation / Area — Chief Judge + Photographer
3. `REG-SAMPLE3` — sample.three@example.com — Other ("International Speech (Arabic)") / Other ("Club") — General Volunteer + Technical Support

These are fake identities for demonstration only; they are not real members. Delete rows with `Source = Sample Data` (or clear the data rows) before live use.

The `Configuration` defaults live in `CONFIG_DEFAULTS` in `Config.gs` and are inserted by `setupAll()`. To edit them, change the `Configuration` tab values; no code change is needed for contest code, admins, domain, duplicate policy, role cap, or role requirement.
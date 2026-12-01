# Updating Hadid without losing your logs

## From v0.1 to v0.2

v0.2 adds new tables for box scores, reviews and drills. Your old data is never rewritten: an old database file opens in the new version with every log intact, and the only setting that changes is the plate list (the old default included 25 kg plates).

**Windows:** just run the new `Install-Hadid.bat`. Your data in `%APPDATA%\Hadid` is kept.

**Android:** the first test APKs were signed with a throwaway key, so Android will not install a new version over them. You have to uninstall first, which erases the app's data. Do it in this order:

1. In the OLD app: **Settings → Back up now** and save the `.db` file to Drive or send it to yourself. Also do **Export CSV** as a second copy.
2. Uninstall the old app, install the new APK.
3. In the NEW app: **Settings → Restore backup** and pick the `.db` file. This brings back everything: sessions, workouts, schedule, settings and exercise details.
4. No `.db`? Use **Settings → Import CSV** with the CSV instead. It recreates your sessions, adds the exercises it has not seen, and rebuilds your workouts from your latest session of each (the weekly schedule and exercise nicknames are not in a CSV, so set those again). Mobility and prehab entries logged as "Other" are moved into Rehab & mobility. Importing the same file twice does not double anything.

To make this the last time, add the permanent signing key before you publish (see `docs/RELEASING.md`, step 3). Updates signed with the same key install over the old app and keep the data.

## Backups to keep

- `.db` backup: the complete copy, restore it with Restore backup.
- CSV export: a spreadsheet you can read, and a fallback for Import CSV.

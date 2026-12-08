# EA FC 26 Game Save Editor

Unofficial Windows x64 desktop editor for offline PC Manager and Player Career database records. Built with Electron and [eafc-db-kit](https://github.com/ViniMacacari/eafc-db-kit) (MIT).

## Downloads
- [Windows releases](https://github.com/Brcak/EA-FC-26-Game-Save-Editor/releases)
- [Windows CI builds](https://github.com/Brcak/EA-FC-26-Game-Save-Editor/actions)

## Use
Close FC 26 and disable cloud sync temporarily if needed. Open a local, extensionless career save (often named Career* or CmMgrC*) or a squad file. Select Players or another database table. Search by player ID or any displayed field, select a row and edit supported scalar fields. Click Stage changes, then Save edited copy. Choose a NEW filename. The app verifies the source hash, makes a backup, writes a temporary output and re-reads edited fields before publishing the copy. Keep the original and test the copy in-game.

Overall, potential, attributes and other mapped fields are editable if present. Career finance and contract table editing is experimental: individual fields may be absent or mirrored elsewhere. No one-click transfers, player creation, console decryption, online modes, anti-cheat interaction or guaranteed in-game compatibility. An edited database passing a binary roundtrip does not establish that the game accepts the save. Only use offline saves you own.

## Development
Node 24+, npm install, npm test, npm start. On Windows, npm run dist builds the installer and portable EXE. CI includes a bundled database roundtrip, but real career saves must be tested separately. No telemetry. Unsigned builds may trigger SmartScreen.

Third-party dependency licenses remain bundled with the app.

### Quick player presets (v0.1.1)
Select an existing player to see one-click overall and potential presets (70, 75, 80, 85, 90, 95, 99), plus independent skill-move and weak-foot stars (1–5). Each click stages only that field. Save edited copy exports the staged changes; the original remains untouched. Overall is a stored rating, not an automatic recalculation of every attribute, and the game may recalculate it. Presets appear only when the mapped player fields are present.

### About → Update (v0.1.2)
Use the native About > Update menu or toolbar Update button to check public GitHub releases, including previews. The installed edition downloads and verifies a SHA-256 release manifest before offering to launch the installer and close the app. Portable edition saves a new executable to a chosen path without overwriting the running file. Save your edits and reopen a save before updating; updates never silently run. Release checks require internet and unsigned installers may trigger SmartScreen. Checksums protect integrity but do not replace code signing. Older versions without this feature require a one-time manual installation from Releases.

### v0.1.3: automatic save discovery and batch editing
On startup, the editor scans `%LOCALAPPDATA%/EA SPORTS FC 26/settings`, Documents/OneDrive alternatives and the most recently opened save folder. It lists candidate Career, CmMgr, CmPlr, CmPlayer and Squads files newest first; the parser checks compatibility when opened. If no candidates are found, Browse opens automatically. Find saves rescans; Browse is always available. Only local candidate metadata is read; no recursive disk scan or online account access. In Players, select rows across pages (up to 1,000), choose overall, potential, skill moves or weak foot and Apply. Undo/redo groups each batch as one action (up to 100 undo steps). Export to a new file as before. Dedicated scout/coach/finance screens require verified career mappings; not included in this release.

### v0.1.4: My Club / readable squad view
The read-only roster index uses the unique `career_users.clubteamid` and `teamplayerlinks` from the opened save. It never substitutes default roster links. When the career club is unambiguous and has membership rows in the selected database, its squad is selected automatically; otherwise select a club manually. Names are resolved using edited player names, save name tables and bundled template name/team tables as available. Missing names display their real IDs rather than fabricated names. Search supports resolved names, club names and IDs. Switching clubs clears bulk selections. Multiple embedded databases remain separate. Name completeness and career club detection require validation on actual career files.

### v0.1.5: FC 27 experimental support
Use the game selector before Find saves or Browse. FC 26 and FC 27 use separate schema descriptors, template caches and remembered save folders; the open session retains its selected edition even when the finder switches. Known save paths for the other edition are rejected. Custom paths require the user to select the correct game; the parser does not automatically identify file edition. Existing player presets, bulk edits, backups, undo/redo and roster filtering work with mapped tables. The FC 27 descriptor lacks some FC 26 career tables (including career_users), so automatic career club identification, career contracts and staff editing are not guaranteed. Choose the club manually when necessary. FC 27 save writes are experimental and always export a separate verified copy. Real in-game career loading is not yet tested. Existing installer filenames and application ID remain unchanged so updates continue to work.

### v0.1.6: save-opening diagnostics
Discovery only lists possible files. Click Open selected save to parse the selected career. The player view now prefers a populated mapped database rather than blindly selecting the first embedded table. If parsing fails or no valid player records are found, the editor reports an explicit error rather than pretending the file opened. No unsupported career format is force-written. Real FC 27 career samples are still needed to establish compatibility.

### v0.1.7 candidate: FC 27 negative table count recovery
If normal FC 27 parsing fails with Negative table count, scan for structurally valid DB blocks, then use the existing FC 27 schema parser on bounded slices. Accidental signatures are rejected. Recovered results are explicitly read-only; no container integrity assumptions or write-back. If recovery fails, the error includes byte offset and scan counts. Synthetic regression tests are not a substitute for a real FC 27 career save. The recovery branch builds artifacts but does not publish a release.

### v0.1.8: targeted scanner compatibility fix
The pinned dependency receives a local MIT-licensed compatibility patch on npm install: if the standard scanner encounters a known-format header with a negative table count, it may skip that block only when a later, non-overlapping, structurally valid DB header is found. The same scanner is used for decoding and serialization. The original error is preserved when no qualifying subsequent block exists. The existing read-only recovery remains a fallback. The synthetic regression test verifies a real bundled FC 27 DB embedded after a malformed decoy, writes a rating change into a separate output, confirms the surrounding bytes are preserved and reopens the result. This is not validation of genuine FC 27 career container integrity; all actual career editing remains experimental. Application display name is FC Save Editor; existing update asset names and app ID are retained.

### v0.1.9 candidate: isolate FC 27 table decoding
When combined recovery fails on a structurally valid embedded database, retry requested tables individually so optional unsupported tables cannot prevent reading valid player data. Record the exact decoder error and absolute byte offset per table. Recovered content stays read-only; no unsupported data is overwritten. The user's observed report (two signatures, one structurally valid header, zero decoded databases) does not establish which table or field caused the second failure.

### v0.2.0: FC 27 Zstandard career container support
Real private samples established that FC 27 career saves can contain a Zstandard frame inside FBCHUNKS. The editor now detects the bounded size-prefixed frame, decompresses before parsing, and uses fixed-width CRC-validated player edits for overall, potential, skill moves and weak foot. It preserves the original file length, opaque header/footer and nonedited decompressed data, updates the compressed length, verifies decompression and re-reads all changes. Unsupported compressed fields stay read-only. Skill moves are displayed as 1–5 stars but stored as 0–4 for both editions. My Club falls back to agreeing unique team IDs in cm_teamsheets and cm_mentalities when career_users is absent. The speculative upstream scanner patch is no longer installed. Real binary round trips were verified on two local career files without publishing their contents; in-game loading and any unknown outer integrity fields remain unverified, so use copies. Synthetic CI fixtures cover the format; private save samples are not committed.

### v0.2.1: close-window fix and club finances entry
X/File > Quit now displays a native discard-or-keep-editing prompt when unexported edits exist. A successful export marks the current staged revision as exported so closing or updating no longer requires reopening the save; later changes restore the warning. Club finances opens the mapped FC 26 career_managerpref table, when present, with transfer/wage presets and bounded validation. The supplied FC 27 career files lack that table and the known budget field codes. FC 27 budget editing is explicitly unavailable rather than substituting clubworth or factory defaults. Actual FC 26 career finance loading still needs game testing. No private saves are included.

### v0.2.2: FC 27 persistence and save-slot correction
Both private FC 27 career samples match standard CRC32 over byte 1174 through EOF, stored little-endian at byte 1142. Previous exports incorrectly preserved this stale outer checksum. Recompression now regenerates and verifies it as well as the inner player-table CRC. Save Changes stages pending form edits automatically. The default new career filename follows the original extensionless prefix and timestamp convention. Recognized compressed manager careers also offer an explicit replace-opened-save option, with verified backup and same-directory rename after all validations; close the game first. In-game acceptance and rating recalculation remain unverified. Local scratch tests on both genuine files changed 28 stored overall ratings to 90, recompressed, and validated the resulting outer CRC; no private files were published. FC 27 budget support remains unavailable.

### v0.2.3: Windows save path alias fix
Resolve existing output paths using realpath before testing whether they refer to the opened save. Windows 8.3 temporary path aliases previously caused the explicit replacement regression test to fail before packaging. The default remains no overwrite; confirmed replacement targets the canonical source path. The FC 27 outer CRC and filename fixes from v0.2.2 are retained.

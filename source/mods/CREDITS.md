# Built-in mods

Havoc Replay, Havoc GPS and Havoc Pad, and the Havoc Mod API they run on, are by **JJNeep**:
https://github.com/JJNeep/havoc-mods (copied from commit `a6d07f3`).

They're built into the game page so they work without a bookmark or extension, and so the page never downloads
and runs code from anywhere else:

- `havoc-replay.js`, `havoc-gps.js`, `havoc-pad.js`: the mods, unchanged.
- `api.js`: the mod API, changed to run the bundled mods instead of fetching them (changes marked "built in").
- `catalog.js`: the mod list from the repo's `mods.json`, with its pictures shrunk to 256×128 (`images/`) and inlined.
- `API.md`: the API's documentation.

`source/build.sh` wraps each mod as a function and adds it all as a second script after the game's.
To update a mod, copy the new file from the mods repo over the one here and bump its `version` in `catalog.js`.

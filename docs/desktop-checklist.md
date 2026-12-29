# Desktop checklist

Run `npm run electron:smoke` on a machine with Vite's port 5173 free, or with the dev server already on that port. The script checks launch, the File System Access pickers, an Essentia analysis, an in-app file write, and that a directory handle stored in IndexedDB is still the same folder after a restart.

These steps still need a person, because the native folder dialog and a write into a real MP3 cannot be clicked safely from the script:

- Choose a folder of audio. Analysis fills key, BPM, energy, brightness, and shape.
- Write tags into one MP3 you can afford to change. Confirm the file still plays and the chosen tags are present.
- Quit, open the app again, and confirm that folder is still remembered.
- Turn auto-save on with a folder that is not writable yet. The row waits until Allow editing.
- Stop finishes the current file. Resume continues the queue.
- Donate, the sponsor heart, and Learn more open github.com in the browser. A different https link does not.
- Quit from the app menu. The log line `shutdown` is in the user-data `logs/openkey.log`.

## Limits

- Windows and Linux packages are produced by `electron:build:win` and `electron:build:linux`. This checklist was exercised on macOS. Those installers still need a start on their own systems.
- Builds are unsigned until `OPENKEY_SIGN=1` and a certificate are set outside the repo. macOS may warn on first open. There is no auto-update.
- essentia.js is AGPL-3.0. Distributing the desktop app carries that license.
- Remembered folders belong to the desktop origin. A Chrome tab does not see them, and the dev window (`127.0.0.1:5173`) does not share them with the packaged app (`openkey-app://app`).
- The app cannot eject a drive. Brightness and shape are still not written into the file. A beat grid is not included.
- Saving an MP3 still replaces the file, so macOS "Date created" can change. That is the same Chromium write path as the website.

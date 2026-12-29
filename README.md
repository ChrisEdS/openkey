# openkey

openkey reads a track in the browser and tells you the musical key, the Open Key code, the tempo, and how the track feels. You choose which of those facts are written back into an MP3. WAV, AIFF, FLAC, Ogg, Opus, M4A, and AAC can be analyzed too. Tags are written into MP3s only, and the audio is not re-encoded. Artwork, DJ markers, and every tag you leave unselected stay as they are.

[Donate via GitHub Sponsors](https://github.com/sponsors/ChrisEdS)

- 🎹 **Key** — musical key, for example `A minor`. A weak estimate is marked.
- 🔄 **Open Key** — the Camelot code, plus the three codes it mixes with.
- ⚡ **Energy** — 1–10 for electronic music. A steady club track lands around 7. Written to the energy tag.
- 💬 **Comment** — Open Key and energy in the Mixed In Key form, `8A - Energy 7`, in front of the existing note.
- 🔆 **Brightness** — how bright the top end is, from 0 to 1. Stays in the table and CSV; not written to the file.
- 🌗 **Shape** — L stays level, B builds, D jumps. Stays in the table and CSV; not written to the file.

![openkey with key, energy, brightness, and shape for a few tracks](docs/screenshot.png)

Chrome or Edge can overwrite an MP3 in place through the File System Access API. Safari can show a result, but it cannot write the original file.

## Run

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Drop audio or a folder on the page, or choose files or folders. Several folders can be queued, including their subfolders. A dropped folder is readable immediately. Editing needs one allow: Chrome asks once per folder, not once per file. Choose folders asks for one folder at a time; cancel when you are done. Analysis runs one file at a time. A key already in the file is shown at once. BPM, energy, brightness, and shape are still calculated unless this session already has them. Quick scan reads the Energy tag first and analyzes only MP3s that have no Energy tag. Those skipped rows keep brightness and shape empty. Brightness and shape stay in the table and CSV only. Rescan tagged re-queues those files. Rescan on a row does the same for that file. Stop finishes the current file so a USB drive can be ejected in Finder. Resume continues the queue. This page cannot eject a drive. If macOS still says the drive is in use, close the tab. A long list stays folded at 20 rows until you show every row. The status filters stay in view.

## Run with Docker

```bash
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080). Docker only builds and serves the static UI. Folder pick and MP3 writes still need Chrome (or Chromium with the File System Access API) in the browser; the container does not mount your music library or analyze files on the server.

## Desktop

The desktop app is the same page inside Electron, so folder pick, in-place MP3 writes, and the Essentia worker stay in Chromium. Tauri is not used: its macOS web view is WebKit, and this app needs the File System Access API.

```bash
npm install
npm run electron:dev
```

That compiles the shell, starts Vite on [http://127.0.0.1:5173](http://127.0.0.1:5173) when the port is free, and opens a window. If Vite is already running there, the shell reuses it. Quit the window to stop the shell. A Vite process started by `electron:dev` stops with it. One you started yourself keeps running.

Logs and other shell files go in the platform user-data directory (`app.getPath("userData")`), under a `logs` folder. The track list still lives in memory. Remembered folders stay in IndexedDB for that desktop origin, which is separate from a browser tab.

```bash
npm run electron:build:mac
npm run electron:build:win
npm run electron:build:linux
```

`npm run electron:build` packages the current operating system. macOS gets a dmg and a zip, Windows an NSIS installer, Linux an AppImage. Builds are unsigned unless you set `OPENKEY_SIGN=1` and provide your own Apple or Windows certificate to electron-builder. Do not commit certificates. There is no auto-update server in this version.

`openkey://` focuses the running window. It does not open a remote page. Sponsor and profile links open in the browser only when they point at `https://github.com/sponsors` or `https://github.com/ChrisEdS`.

The desktop build includes essentia.js (AGPL-3.0). Shipping the app means those license terms apply, including offering the source.

Analysis does not need a network connection. The app does not install a custom proxy or trust extra certificates. A bad TLS certificate is rejected.

Manual checks and limits: [docs/desktop-checklist.md](docs/desktop-checklist.md).

## What a row means

| Column | What it is |
| --- | --- |
| Key | Musical key from Essentia, for example `A minor` or `F# major`. Flats are shown as sharps, so B flat becomes `A#`. If the estimate is weak, the row says **Low confidence**. |
| Open Key | The same key on the Camelot wheel. A minor is `8A`. C major is `8B`. Minor keys use A, major keys use B. |
| Mixes with | The three codes that sit next to this one: the previous code, the next code, and the relative major or minor. `8A` mixes with `7A`, `9A`, and `8B`. |
| BPM | Tempo from Essentia’s Percival estimator, to one decimal. `126` stays `126`. `122.36` becomes `122.4`. When this tempo and its half or double both sit in a normal dance range (about 70–100 and 140–200), the row also shows the other reading, such as `174` and `Also 87`. A CSV export records that as `174 (also 87)`. The written `TBPM` stays the main estimate. |
| Energy | A 1–10 intensity score for electronic music. A steady club track lands around 7. A sparser groove lands around 4. This is not a loudness meter, so a brickwalled master does not automatically score high. |
| Brightness | How much of the signal sits above 5 kHz, from 0 to 1. `0.00` is dark. `1.00` is bright. Shown to two decimals in the table and CSV. |
| Shape | How the drive changes through the track. **L** stays level, **B** builds, **D** jumps between a quiet stretch and a peak. Hover a letter for the plain-language description. Shown in the table and CSV. |
| Status | Queued, analyzing, ready, saving, saved, or failed. With auto-save on, an MP3 that still needs folder permission says Waiting to save until Allow editing. A key already in the file shows while the rest is calculated. With Quick scan on, an MP3 that already has an Energy tag says Has energy and is not analyzed. Remove drops that row. It does not delete the MP3. |

Brightness and shape are there to read and to download with Save whole table or Save not written. They are not written into the file.

Key and BPM say whether two tracks can play together. Energy, brightness, and shape say how the blend goes.

Energy is the size of the step. Move by about one point. A jump from 4 to 9 is a new section, not a blend.

Brightness is the top end. Tracks within about 0.15 of each other blend with less EQ. A wider gap is a contrast: a darker track into a brighter one feels like a lift, and two bright tracks in a long blend pile up hats and hiss.

Shape is the mix point. **L** can be mixed almost anywhere. **B** is already rising, so bring the next track in before that rise. **D** has a quiet stretch and a peak; the quiet part is the mix point. A simple run is L, then B, then D. After a D peak, an L track resets the section.

The same file always produces the same energy, brightness, and shape. A key tag stays on screen while the missing columns are calculated. Tags stay as they are until you write them.

## What gets saved

Energy and Comment are on by default. Key, Open Key, and BPM stay off, so those tags are left alone until you turn them on. Nothing you leave unchecked is deleted.

Auto-save is off until you turn it on. It writes the checked tags into each ready MP3. With auto-save on there is no Ready filter. Files waiting for folder permission say Waiting to save until Allow editing. WAV and the other formats stay read-only. Brightness and shape stay in the table and CSV only.

**Energy** goes into the energy tag DJ software reads: an ID3 `TXXX` frame described as `EnergyLevel`, with a value from `1` to `10`.

**Comment** is only available while Energy is on. It does not replace the energy tag. It copies the Open Key and the energy into the comment, in the form Mixed In Key uses:

```text
8A - Energy 7
```

That token is placed in front of a note that is already there. An older energy token is replaced, so the comment does not collect copies.

| Comment before | Comment after |
| --- | --- |
| *(empty)* | `8A - Energy 7` |
| `www.Beatport.com` | `8A - Energy 7 www.Beatport.com` |
| `Intro \| Energy 4` | `8A - Energy 7 Intro` |
| `11A - Energy 4 Intro` | `8A - Energy 7 Intro` |

Turn Comment off and the energy tag is still written. The existing comment stays untouched. Turn Energy off and neither is written.

| Choice | Written tag |
| --- | --- |
| Energy | `TXXX` / `EnergyLevel`, value `1`–`10` |
| Key | `TKEY`, for example `Am` or `F#` |
| Open Key | `TKEY`, for example `8A` |
| Key and Open Key together | `TKEY` keeps the Open Key code. `TXXX` / `MusicalKey` keeps the musical name, for example `A minor` |
| BPM | `TBPM`, the main estimate only (not the half/double hint) |
| Comment | With Energy on, `8A - Energy 7` in front of the existing comment |

Brightness, shape, and mixes-with are never written. Save not written downloads those columns as CSV.

ID3v2.2 files are saved as ID3v2.3, with the older frame names translated and the audio left as it is. A compressed v2.2 tag, or a frame this app cannot carry over, is left unchanged. If a frame that has to change is compressed or encrypted, the file is left unchanged. Saving uses the folders you already chose. Chrome asks once for a folder, not once per file. If a track sits in a folder that was not chosen yet, Chrome asks for that folder. Each folder is remembered.

## How the numbers are made

Energy is a weighted mix of four Essentia measurements, scaled for club music and rounded to an integer from 1 to 10:

| Share | Measurement | Quiet end | Full end |
| --- | --- | --- | --- |
| 40% | Onsets per second | 0.8 | 5.5 |
| 35% | Danceability | 0.4 | 2.2 |
| 15% | Power above 5 kHz | 3% | 18% |
| 10% | Dynamic complexity | 2 | 10 |

Danceability values above 3.5 are ignored. A flat tone makes that measurement explode, and it should not look like a club track. If the rhythm estimate fails, energy falls back to the high-frequency share alone. Key and BPM are still reported.

Brightness uses only that high-frequency share, mapped from 0.03–0.18 onto 0–1.

Shape listens to onset density, not loudness. It samples about 15 seconds at the start, at 35%, at the middle, and at 75% of the file. The gap between the quietest and the busiest of those windows decides the letter: under 0.15 is L, under 0.35 is B, and anything wider is D.

## Develop

```bash
npm test
npm run lint
```

essentia.js is AGPL-3.0. That license applies if this app is distributed.

## Donate

If openkey is useful, you can support the work on [GitHub Sponsors](https://github.com/sponsors/ChrisEdS). The same link is in the app, next to the name.

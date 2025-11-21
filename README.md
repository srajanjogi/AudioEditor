## AudioEditor Desktop Suite

An Electron + React toolkit tailored for the most common audio tweaks video editors need right after importing a clip:

- file dialog import that reads codec, sample rate, channel count, and duration via FFmpeg
- waveform preview + inline playback so you can set precise in/out points
- simple volume automation: fade-in/fade-out controls tied to the trimmed region
- quick background layering: choose a second audio file, set separate volumes, and render both together
- export presets for WAV, MP3, FLAC, and AAC with FFmpeg-powered rendering

### Project layout

```
AudioEditor/
├─ frontend/   → Vite + React interface (JavaScript)
├─ electron/   → Electron main process, FFmpeg orchestration, IPC bridge
├─ shared/     → Documentation and future cross-app utilities
└─ README.md
```

### Getting started

1. Install dependencies

   ```bash
   npm install
   cd frontend && npm install
   cd ../electron && npm install
   ```

   (Already completed in this workspace.)

2. Start the full experience (Vite dev server + Electron shell)

   ```bash
   npm run dev
   ```

   The script runs the Vite dev server at `http://localhost:5173`, waits for it to boot, then attaches the Electron window pointing to that URL.

3. Build distributables

   ```bash
   npm run package
   ```

   This command first builds the React frontend, then packages the Electron app via `electron-builder`. Artifacts land in `release/`.

### Feature highlights

- **Waveform + metadata** – `WaveSurfer.js` renders a live waveform, while ffprobe surfaces codec, sample rate, channel count, and duration next to the header.
- **Trim + fades** – dual sliders set the working range, and fade-in/out inputs let you gently raise or dip the level over that segment.
- **Layering** – pick an optional background track, preview it, and assign different gain values to foreground vs. background; FFmpeg mixes them with `amix`.
- **Previews** – click “Preview mix” to render a temporary file and listen to the fades/mix before committing to an export.
- **Exports** – choose from WAV / MP3 / FLAC / AAC, with output files written to `Documents/AudioEditor/exports`. A one-click button opens the folder in the OS shell.

### Next steps

- Support per-section volume nodes or keyframes for more detailed automation.
- Add stereo pan controls for each stem before mixing.
- Surface recently exported files inside the UI for quick re-use.


import { useEffect, useMemo, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import './App.css';

const AVAILABLE_FORMATS = [
  { id: 'wav', label: 'WAV (lossless)' },
  { id: 'mp3', label: 'MP3 (universal)' },
  { id: 'flac', label: 'FLAC (archival)' },
  { id: 'aac', label: 'AAC (mobile friendly)' },
];

const DEFAULT_FADES = {
  in: 2,
  out: 2,
};

const DEFAULT_VOLUMES = {
  foreground: 1,
  background: 0.3,
};

const formatSeconds = (value = 0) => {
  const total = Number(value) || 0;
  const minutes = Math.floor(total / 60)
    .toString()
    .padStart(2, '0');
  const seconds = Math.floor(total % 60)
    .toString()
    .padStart(2, '0');
  return `${minutes}:${seconds}`;
};

const Waveform = ({ source }) => {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!source || !containerRef.current) return undefined;

    const wave = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#334155',
      progressColor: '#38bdf8',
      cursorColor: '#f97316',
      barWidth: 2,
      height: 110,
      responsive: true,
    });

    wave.load(source);

    return () => {
      wave.destroy();
    };
  }, [source]);

  return <div className="waveform" ref={containerRef} />;
};

function App() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [metadata, setMetadata] = useState(null);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [fades, setFades] = useState(DEFAULT_FADES);
  const [volumes, setVolumes] = useState(DEFAULT_VOLUMES);
  const [backgroundFile, setBackgroundFile] = useState(null);
  const [backgroundUrl, setBackgroundUrl] = useState('');
  const [targetFormat, setTargetFormat] = useState('wav');
  const [processing, setProcessing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [lastExport, setLastExport] = useState(null);
  const [error, setError] = useState('');

  const isElectronBridgeAvailable = useMemo(() => typeof window !== 'undefined' && Boolean(window.audioApi), []);

  const handleSelectFile = async () => {
    if (!isElectronBridgeAvailable) {
      setError('Electron bridge is not available. Launch via Electron to process files.');
      return;
    }

    setError('');
    setLastExport(null);
    setPreviewUrl('');
    const file = await window.audioApi.selectFile();

    if (!file) return;

    setSelectedFile(file);
    const url = await window.audioApi.getFileUrl(file.path);
    setAudioUrl(url);
    const meta = file.metadata || (await window.audioApi.getMetadata(file.path));
    setMetadata(meta);
    const duration = Number(meta?.duration || 0);
    setTrim({ start: 0, end: Number(duration.toFixed(2)) });
  };

  const updateTrim = (key, value) => {
    setTrim((prev) => {
      const next = { ...prev, [key]: Number(value) };
      if (next.start > next.end) {
        if (key === 'start') {
          next.end = next.start;
        } else {
          next.start = next.end;
        }
      }
      return next;
    });
  };

  const updateFade = (key, value) => {
    const nextValue = Math.max(0, Number(value) || 0);
    setFades((prev) => ({
      ...prev,
      [key]: nextValue,
    }));
  };

  const updateVolume = (key, value) => {
    const nextValue = Math.max(0, Number(value) || 0);
    setVolumes((prev) => ({
      ...prev,
      [key]: nextValue,
    }));
  };

  const handleSelectBackground = async () => {
    if (!isElectronBridgeAvailable) {
      setError('Electron bridge is not available. Launch via Electron to process files.');
      return;
    }

    const file = await window.audioApi.selectFile();
    if (!file) return;

    setBackgroundFile(file);
    const url = await window.audioApi.getFileUrl(file.path);
    setBackgroundUrl(url);
  };

  const clearBackground = () => {
    setBackgroundFile(null);
    setBackgroundUrl('');
    setVolumes((prev) => ({ ...prev, background: DEFAULT_VOLUMES.background }));
  };

  const buildPayload = () => ({
    filePath: selectedFile?.path,
    format: targetFormat,
    startTime: trim.start,
    endTime: trim.end,
    fadeIn: fades.in,
    fadeOut: fades.out,
    foregroundVolume: volumes.foreground,
    backgroundVolume: volumes.background,
    backgroundPath: backgroundFile?.path || null,
  });

  const handleProcess = async () => {
    if (!selectedFile) {
      setError('Select an audio file first.');
      return;
    }

    setProcessing(true);
    setError('');
    setLastExport(null);

    try {
      const payload = buildPayload();
      const result = await window.audioApi.processAudio(payload);
      setLastExport(result);
    } catch (err) {
      setError(err?.message || 'Failed to process audio.');
    } finally {
      setProcessing(false);
    }
  };

  const handlePreview = async () => {
    if (!selectedFile) {
      setError('Select an audio file first.');
      return;
    }

    setPreviewing(true);
    setError('');

    try {
      const payload = { ...buildPayload(), preview: true };
      const result = await window.audioApi.processAudio(payload);
      const url = await window.audioApi.getFileUrl(result.outputPath);
      setPreviewUrl(url);
    } catch (err) {
      setError(err?.message || 'Unable to preview audio.');
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="app-shell">
      <header>
        <div>
          <p className="eyebrow">Audio mixing kit</p>
          <h1>Fade, layer, and export clips quickly</h1>
          <p className="lede">
            Load a main clip, set your in/out points, fade the sound in or out, and optionally tuck a background track
            underneath at a different volume.
          </p>
        </div>
        <button className="primary" onClick={handleSelectFile}>
          {selectedFile ? 'Choose another file' : 'Select audio file'}
        </button>
      </header>

      {!isElectronBridgeAvailable && (
        <div className="banner warning">
          <strong>Running in browser preview.</strong> Launch the Electron shell to unlock file system and FFmpeg
          workflows.
        </div>
      )}

      {error && (
        <div className="banner danger">
          <span>{error}</span>
        </div>
      )}

      {selectedFile ? (
        <>
          <section className="panel">
            <div className="panel__head">
              <div>
                <h2>{selectedFile.name}</h2>
                <p>{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</p>
              </div>
              <div className="meta-grid">
                <span>
                  Codec <strong>{metadata?.codec || 'n/a'}</strong>
                </span>
                <span>
                  Sample rate <strong>{metadata?.sampleRate || '--'} Hz</strong>
                </span>
                <span>
                  Channels <strong>{metadata?.channels || '--'}</strong>
                </span>
                <span>
                  Duration <strong>{formatSeconds(metadata?.duration)}</strong>
                </span>
              </div>
            </div>

            <Waveform source={audioUrl} />

            <div className="player">
              <audio controls src={audioUrl}>
                <track kind="captions" />
              </audio>
            </div>
          </section>

          <section className="panel grid">
            <div>
              <h3>Trim range</h3>
              <div className="range-inputs">
                <label>
                  In
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    max={metadata?.duration || 0}
                    value={trim.start}
                    onChange={(event) => updateTrim('start', event.target.value)}
                  />
                </label>
                <label>
                  Out
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    max={metadata?.duration || 0}
                    value={trim.end}
                    onChange={(event) => updateTrim('end', event.target.value)}
                  />
                </label>
              </div>

              <input
                className="slider"
                type="range"
                min={0}
                max={metadata?.duration || 0}
                step="0.1"
                value={trim.start}
                onChange={(event) => updateTrim('start', event.target.value)}
              />
              <input
                className="slider"
                type="range"
                min={0}
                max={metadata?.duration || 0}
                step="0.1"
                value={trim.end}
                onChange={(event) => updateTrim('end', event.target.value)}
              />
            </div>

            <div>
              <h3>Volume automation</h3>
              <p className="help">
                Set how gently the clip fades in or out. This is perfect for lowering the music bed or bringing it back
                up near a cut.
              </p>
              <div className="two-col">
                <label>
                  Fade in (seconds)
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={fades.in}
                    onChange={(event) => updateFade('in', event.target.value)}
                  />
                </label>
                <label>
                  Fade out (seconds)
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={fades.out}
                    onChange={(event) => updateFade('out', event.target.value)}
                  />
                </label>
              </div>
            </div>

            <div>
              <h3>Mix another audio</h3>
              <p className="help">Layer a background ambience or music bed under the main clip.</p>
              {backgroundFile ? (
                <div className="background-card">
                  <div>
                    <strong>{backgroundFile.name}</strong>
                    <p>{(backgroundFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                  </div>
                  <button className="ghost" onClick={clearBackground}>
                    Remove
                  </button>
                </div>
              ) : (
                <button className="ghost" onClick={handleSelectBackground}>
                  Choose background audio
                </button>
              )}

              {backgroundUrl && (
                <div className="player background">
                  <audio controls src={backgroundUrl}>
                    <track kind="captions" />
                  </audio>
                </div>
              )}

              <div className="two-col">
                <label>
                  Main volume
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step="0.1"
                    value={volumes.foreground}
                    onChange={(event) => updateVolume('foreground', event.target.value)}
                  />
                  <span className="range-value">{volumes.foreground.toFixed(1)}x</span>
                </label>
                <label>
                  Background volume
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step="0.05"
                    value={volumes.background}
                    onChange={(event) => updateVolume('background', event.target.value)}
                    disabled={!backgroundFile}
                  />
                  <span className="range-value">{volumes.background.toFixed(2)}x</span>
                </label>
              </div>
            </div>

            <div>
              <h3>Export</h3>
              <label className="format-picker">
                Format
                <select value={targetFormat} onChange={(event) => setTargetFormat(event.target.value)}>
                  {AVAILABLE_FORMATS.map((formatOption) => (
                    <option value={formatOption.id} key={formatOption.id}>
                      {formatOption.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="stacked-buttons">
                <button className="ghost" disabled={previewing} onClick={handlePreview}>
                  {previewing ? 'Rendering preview…' : 'Preview mix'}
                </button>
                <button className="primary wide" disabled={processing} onClick={handleProcess}>
                  {processing ? 'Processing…' : 'Process & export'}
                </button>
              </div>

              {previewUrl && (
                <div className="preview-player">
                  <p>Preview result</p>
                  <audio controls src={previewUrl}>
                    <track kind="captions" />
                  </audio>
                </div>
              )}

              {lastExport && (
                <div className="banner success">
                  <p>
                    Exported <strong>{lastExport.fileName}</strong>
                  </p>
                  <button onClick={() => window.audioApi.openInFolder(lastExport.outputPath)}>Open folder</button>
                </div>
              )}
            </div>
          </section>
        </>
      ) : (
        <section className="panel placeholder">
          <p>Import an audio file to get started. WAV, MP3, AAC, FLAC, and OGG are supported.</p>
        </section>
      )}
    </div>
  );
}

export default App;

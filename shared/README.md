## Shared Modules

Drop any utilities, constants, and data models that both the React UI and the Electron main process should agree on into this folder. Examples:

- Audio processing presets or metadata schemas
- Validation helpers for FFmpeg payloads
- Type definitions (e.g., via JSDoc or TypeScript d.ts files) for IPC contracts

When you add modules here, remember to configure Vite (`frontend/vite.config.js`) so it can import files outside the frontend directory. Likewise, require them in the Electron process via relative paths (e.g., `require('../shared/presets.js')`).



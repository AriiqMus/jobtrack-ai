// Types for the VITE_* variables the app reads through import.meta.env.
interface ImportMetaEnv {
  /** Base URL of the JobTrack API, e.g. http://localhost:8000/api/v1. Optional: has a default. */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

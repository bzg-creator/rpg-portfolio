/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Публичный адрес шахматного тренера (src/data/projects.ts). */
  readonly VITE_CHESS_PROJECT_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

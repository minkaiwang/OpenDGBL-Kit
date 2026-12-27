/**
 * Single-file zero-build browser bundle entrypoint exposing `window.OpenDGBLKit`.
 * Re-exports the complete public API of @opendgbl/core, @opendgbl/scaffold, and @opendgbl/exporters.
 */
export const OPENDGBL_KIT_VERSION = '0.3.0' as const;

export * from '../packages/core/src/index.js';
export * from '../packages/scaffold/src/index.js';
export * from '../packages/exporters/src/index.js';

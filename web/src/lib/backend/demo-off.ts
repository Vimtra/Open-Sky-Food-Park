import type { Backend } from "./types";

/** Stands in for ./demo in live builds (see next.config.ts), so the sample data and fake payments never reach the public site. */
export function createDemoBackend(): Backend {
  throw new Error("The demo is not part of this build.");
}

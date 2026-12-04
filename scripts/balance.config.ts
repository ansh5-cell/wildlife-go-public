// Runs the battle balance simulator (npm run balance), apart from the regular tests.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["scripts/battleBalance.sim.ts"], testTimeout: 600_000 },
});

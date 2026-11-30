import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * The tests, in Node: `test/` mirrors `src/` file for file (`src/safe.ts` → `test/safe.test.ts`).
 * Our own modules always run, none ever mocked.
 */
export default defineConfig({
	resolve: {
		alias: {
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		include: ["test/**/*.test.ts"],
		/** Every test starts from fresh mocks. */
		restoreMocks: true,
		clearMocks: true,
		coverage: {
			provider: "v8",
			include: ["src/**/*.ts"],
			/** Every line of src/ is tested; the run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});

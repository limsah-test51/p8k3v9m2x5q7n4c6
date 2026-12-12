import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "w6n9q3k7v2x8m4p5",
		compatibilityDate: "2026-12-08",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		workersDev: false,
		assets: {
			runWorkerFirst: true,
			notFoundHandling: "none",
		},
		observability: {
			enabled: true,
			logs: {
				enabled: true,
				headSamplingRate: 1,
			},
			traces: {
				enabled: true,
				headSamplingRate: 1,
			},
		},
		env: {
			ASSETS: bindings.assets(),
			DASHBOARD_PASSWORD: bindings.secret(),
			DEFAULT_CITY_NAME: bindings.text("東京都"),
			DEFAULT_CITY_LAT: bindings.text("35.6895"),
			DEFAULT_CITY_LON: bindings.text("139.6917"),
		},
		exports: {
			DashboardStore: exports.durableObject({ storage: "sqlite" }),
		},
	},
});

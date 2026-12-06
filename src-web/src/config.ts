const env = import.meta.env;

const number = (value: string | undefined, fallback: number) => {
	const parsed = Number(value);
	return value !== undefined && value !== "" && Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
	apiMode: env.VITE_API_MODE === "http" ? "http" : "mock",
	apiUrl: (env.VITE_API_URL ?? "").replace(/\/$/, ""),
	recoTimeoutMs: number(env.VITE_RECO_TIMEOUT_MS, 500),
	rerankTimeoutMs: number(env.VITE_RERANK_TIMEOUT_MS, 200),
	eventBatchSize: number(env.VITE_EVENT_BATCH_SIZE, 20),
	eventFlushMs: number(env.VITE_EVENT_FLUSH_MS, 10000),
	mockRecoDelayMs: number(env.VITE_MOCK_RECO_DELAY_MS, 0),
	mockRecoDown: env.VITE_MOCK_RECO_DOWN === "true",
	catalogFile: env.VITE_CATALOG_FILE === "none" ? null : env.VITE_CATALOG_FILE || `${env.BASE_URL ?? "/"}mock/catalog.json`
} as const;

export const SUGGESTIONS_DEFAULT = 5;
export const SUGGESTIONS_FEWER = 3;

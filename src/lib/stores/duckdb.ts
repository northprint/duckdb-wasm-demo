import { createDuckDB } from '@northprint/duckdb-wasm-adapter-svelte';

export const db = createDuckDB({ autoConnect: true });
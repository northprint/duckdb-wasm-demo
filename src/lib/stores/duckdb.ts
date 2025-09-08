import { createDuckDB } from '@northprint/duckdb-wasm-adapter-svelte';

const config = {
  autoConnect: true,
  bundles: {
    mvp: {
      mainModule: '/duckdb-mvp.wasm',
      mainWorker: '/duckdb-browser-mvp.worker.js',
    },
    eh: {
      mainModule: '/duckdb-eh.wasm', 
      mainWorker: '/duckdb-browser-eh.worker.js',
    },
  },
  events: {
    onConnect: () => {},
    onError: (error: Error) => console.error('DuckDB error:', error)
  }
};

export const db = createDuckDB(config);

// Helper function to execute queries that don't need reactive results
export async function executeQuery(sql: string, params?: any[]) {
  const store = db.query(sql, params);
  return new Promise((resolve, reject) => {
    const unsubscribe = store.subscribe(result => {
      if (!result.loading) {
        unsubscribe();
        if (result.error) {
          reject(result.error);
        } else {
          resolve(result.data);
        }
      }
    });
  });
}
/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

import { build, files, version } from '$service-worker';

declare const self: ServiceWorkerGlobalScope;

// Create a unique cache name for this deployment
const CACHE = `cache-${version}`;

// Files to cache - including WASM and worker files
const ASSETS = [
  ...build, // the app itself
  ...files,  // everything in `static`
];

// Cache large WASM files with a longer expiration
const WASM_CACHE = 'wasm-cache-v1';
const WASM_FILES = [
  '/duckdb-mvp.wasm',
  '/duckdb-eh.wasm',
  '/duckdb-browser-mvp.worker.js',
  '/duckdb-browser-eh.worker.js'
];

self.addEventListener('install', (event) => {
  // Create a new cache and add all files to it
  async function addFilesToCache() {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS);
    
    // Cache WASM files separately with longer retention
    const wasmCache = await caches.open(WASM_CACHE);
    await wasmCache.addAll(WASM_FILES);
  }

  event.waitUntil(addFilesToCache());
});

self.addEventListener('activate', (event) => {
  // Remove previous cached data from disk
  async function deleteOldCaches() {
    for (const key of await caches.keys()) {
      if (key !== CACHE && key !== WASM_CACHE) await caches.delete(key);
    }
  }

  event.waitUntil(deleteOldCaches());
});

self.addEventListener('fetch', (event) => {
  // Ignore non-GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Don't try to cache cross-origin requests
  if (url.origin !== self.location.origin) return;

  async function respond() {
    const pathname = url.pathname;

    // Check if it's a WASM file
    if (WASM_FILES.includes(pathname)) {
      const cache = await caches.open(WASM_CACHE);
      const cached = await cache.match(event.request);
      
      if (cached) {
        console.log(`[SW] Serving cached WASM: ${pathname}`);
        return cached;
      }
      
      // If not cached, fetch and cache it
      console.log(`[SW] Fetching WASM: ${pathname}`);
      const response = await fetch(event.request);
      if (response.ok) {
        cache.put(event.request, response.clone());
      }
      return response;
    }

    // For other assets, use regular caching strategy
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request);

    if (cached) return cached;

    // Otherwise try the network
    try {
      const response = await fetch(event.request);
      
      // Only cache successful responses
      if (response.status === 200) {
        cache.put(event.request, response.clone());
      }
      
      return response;
    } catch {
      // If offline, try to return a cached version
      return cache.match(event.request) || new Response('Offline', { status: 503 });
    }
  }

  event.respondWith(respond());
});
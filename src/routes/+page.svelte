<script lang="ts">
  import { onMount } from "svelte";
  import maplibregl from "maplibre-gl";
  import { db, executeQuery } from "$lib/stores/duckdb";
  import "maplibre-gl/dist/maplibre-gl.css";

  interface VendingMachine {
    id: number;
    lat: number;
    lon: number;
    amenity: string;
    vending: string;
    operator: string;
    payment_coins: string;
    payment_notes: string;
  }

  let mapContainer: HTMLDivElement;
  let map: maplibregl.Map;
  let queryResult = $state<any[]>([]);
  let isLoading = $state(false);
  let isDataLoaded = $state(false);
  let isInitializing = $state(true);
  let queryTime = $state<number>(0);
  let totalRecords = $state<number>(0);
  let currentCenter = $state({
    lng: 141.33472419328106,
    lat: 43.06849563508379,
  });
  let centerMarker: maplibregl.Marker | null = null;
  let resultMarkers: maplibregl.Marker[] = [];
  let showResultDrawer = $state(false);
  let showMobileQuery = $state(false);

  let dbStatus = $state<string>("disconnected");
  let query =
    $state(`-- 現在地から最寄りのコカコーラ自販機を検索（空間関数使用）
SELECT 
  id, lat, lon, operator, vending,
  ST_Distance_Sphere(geom, ST_Point(141.3347, 43.0685)) / 1000 AS distance_km
FROM vending_machines 
WHERE operator LIKE '%コカ%' OR operator LIKE '%Coca%'
ORDER BY distance_km 
LIMIT 10`);

  // Sample queries
  const sampleQueries = [
    {
      title: "最寄りの自販機（全て）",
      query: `-- 現在地から最寄りの自販機（ブランド不明含む）
SELECT 
  id, lat, lon, 
  CASE WHEN operator = '' THEN '(ブランド不明)' ELSE operator END as operator,
  vending,
  ST_Distance_Sphere(geom, ST_Point({lng}, {lat})) / 1000 AS distance_km
FROM vending_machines 
ORDER BY distance_km 
LIMIT 10`,
    },
    {
      title: "最寄りのコカコーラ自販機",
      query: `-- 現在地から最寄りのコカコーラ自販機を検索
SELECT 
  id, lat, lon, operator, vending,
  ST_Distance_Sphere(geom, ST_Point({lng}, {lat})) / 1000 AS distance_km
FROM vending_machines 
WHERE operator LIKE '%コカ%' OR operator LIKE '%Coca%'
ORDER BY distance_km 
LIMIT 10`,
    },
    {
      title: "ブランド比較",
      query: `-- ブランド別集計（空間関数使用）
SELECT 
  operator,
  COUNT(*) as count,
  AVG(ST_Distance_Sphere(geom, ST_Point({lng}, {lat})) / 1000) as avg_distance_km
FROM vending_machines 
WHERE ST_DWithin(geom, ST_Point({lng}, {lat}), 10000) -- 10km = 10000m
  AND operator IN ('コカ・コーラ', 'サントリー', 'ダイドー', 'アサヒ飲料', 'キリンビバレッジ')
GROUP BY operator
ORDER BY count DESC`,
    },
    {
      title: "全ブランドTOP10（全国）",
      query: `-- ブランド別自販機数TOP10（全国データ）
WITH total AS (
  SELECT COUNT(*) as total_count FROM vending_machines
)
SELECT 
  CASE WHEN operator = '' THEN '(ブランド不明)' ELSE operator END as operator, 
  COUNT(*) as count,
  ROUND(COUNT(*) * 100.0 / (SELECT total_count FROM total), 2) as percentage
FROM vending_machines 
GROUP BY operator 
ORDER BY count DESC 
LIMIT 10`,
    },
  ];

  $effect(() => {
    const unsubscribe = db.status.subscribe((status) => {
      dbStatus = status;
    });

    return () => unsubscribe();
  });

  onMount(() => {
    initializeApp();
  });

  async function initializeApp() {
    // Initialize map
    map = new maplibregl.Map({
      container: mapContainer,
      style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
      center: [currentCenter.lng, currentCenter.lat], // Sapporo
      zoom: 12,
    });

    // Add center marker
    centerMarker = new maplibregl.Marker({ color: "#DC2626" })
      .setLngLat([currentCenter.lng, currentCenter.lat])
      .addTo(map);

    map.on("click", (e) => {
      const target = e.originalEvent.target as HTMLElement | null;
      const clickedOnMarker = target?.closest(".maplibregl-marker");

      if (!clickedOnMarker) {
        currentCenter = { lng: e.lngLat.lng, lat: e.lngLat.lat };
        centerMarker?.setLngLat([currentCenter.lng, currentCenter.lat]);
        updateQueryWithNewCenter();
      }
    });

    try {
      await new Promise<void>((resolve) => {
        const unsubscribe = db.status.subscribe((status) => {
          if (status === "connected") {
            unsubscribe();
            resolve();
          }
        });
      });

      await executeQuery(`INSTALL spatial`);
      await executeQuery(`LOAD spatial`);

      const response = await fetch("/export.json");
      const data = await response.json();

      const vendingMachines = data.elements
        .filter((element: any) => element.lat && element.lon)
        .map(
          (element: any): VendingMachine => ({
            id: element.id,
            lat: element.lat,
            lon: element.lon,
            amenity: element.tags?.amenity || "",
            vending: element.tags?.vending || "",
            operator: element.tags?.operator || "",
            payment_coins: element.tags?.["payment:coins"] || "",
            payment_notes: element.tags?.["payment:notes"] || "",
          })
        );

      await executeQuery(`
				CREATE TABLE vending_machines (
					id BIGINT,
					lat DOUBLE,
					lon DOUBLE,
					amenity VARCHAR,
					vending VARCHAR,
					operator VARCHAR,
					payment_coins VARCHAR,
					payment_notes VARCHAR,
					geom GEOMETRY
				)
			`);

      const batchSize = 100;
      for (let i = 0; i < vendingMachines.length; i += batchSize) {
        const batch = vendingMachines.slice(i, i + batchSize);
        const values = batch
          .map(
            (vm: VendingMachine) =>
              `(${vm.id}, ${vm.lat}, ${vm.lon}, '${vm.amenity.replace(/'/g, "''")}', '${vm.vending.replace(/'/g, "''")}', '${vm.operator.replace(/'/g, "''")}', '${vm.payment_coins.replace(/'/g, "''")}', '${vm.payment_notes.replace(/'/g, "''")}', ST_Point(${vm.lon}, ${vm.lat}))`
          )
          .join(",");

        await executeQuery(`INSERT INTO vending_machines VALUES ${values}`);
      }

      const countResult = (await executeQuery(
        "SELECT COUNT(*) as count FROM vending_machines"
      )) as any[];
      totalRecords = countResult[0].count;

      isDataLoaded = true;
      isInitializing = false;
      await runQuery();
    } catch (error) {
      isInitializing = false;
      alert("Failed to load data: " + error);
    }
  }

  function updateQueryWithNewCenter() {
    const lng = currentCenter.lng.toFixed(4);
    const lat = currentCenter.lat.toFixed(4);
    query = `-- 現在地(${lat}, ${lng})から最寄りのコカコーラ自販機を検索（空間関数使用）
SELECT 
  id, lat, lon, operator, vending,
  ST_Distance_Sphere(geom, ST_Point(${lng}, ${lat})) / 1000 AS distance_km
FROM vending_machines 
WHERE operator LIKE '%コカ%' OR operator LIKE '%Coca%'
ORDER BY distance_km 
LIMIT 10`;
  }

  function loadSampleQuery(sample: (typeof sampleQueries)[0]) {
    const lng = currentCenter.lng.toFixed(4);
    const lat = currentCenter.lat.toFixed(4);
    query = sample.query.replace(/{lng}/g, lng).replace(/{lat}/g, lat);
  }

  async function runQuery() {
    isLoading = true;
    const startTime = performance.now();
    try {
      const result = (await executeQuery(query)) as any[];
      queryResult = result;
      queryTime = performance.now() - startTime;

      resultMarkers.forEach((marker) => marker.remove());
      resultMarkers = [];

      // Add blue markers (skip index 0)
      queryResult.forEach((row, index) => {
        if (index > 0 && row.lat && row.lon) {
          const popup = new maplibregl.Popup({ offset: 25 }).setHTML(`
							<div class="p-2">
								<h3 class="font-bold">${row.operator || "Unknown"}</h3>
								<p>Type: ${row.vending || "N/A"}</p>
								${row.distance_km ? `<p>Distance: ${row.distance_km.toFixed(2)} km</p>` : ""}
							</div>
						`);

          const marker = new maplibregl.Marker({ color: "#6366F1" })
            .setLngLat([row.lon, row.lat])
            .setPopup(popup)
            .addTo(map);

          resultMarkers.push(marker);
        }
      });

      // Add green marker (index 0) last so it appears on top
      if (queryResult.length > 0 && queryResult[0].lat && queryResult[0].lon) {
        const row = queryResult[0];
        const popup = new maplibregl.Popup({ offset: 25 }).setHTML(`
						<div class="p-2">
							<h3 class="font-bold">${row.operator || "Unknown"}</h3>
							<p>Type: ${row.vending || "N/A"}</p>
							${row.distance_km ? `<p>Distance: ${row.distance_km.toFixed(2)} km</p>` : ""}
						</div>
					`);

        const marker = new maplibregl.Marker({ color: "#059669" })
          .setLngLat([row.lon, row.lat])
          .setPopup(popup)
          .addTo(map);

        resultMarkers.push(marker);
      }

      if (queryResult.length > 0 && queryResult[0].lat && queryResult[0].lon) {
        const bounds = new maplibregl.LngLatBounds();
        bounds.extend([currentCenter.lng, currentCenter.lat]);
        queryResult.forEach((row) => {
          if (row.lat && row.lon) {
            bounds.extend([row.lon, row.lat]);
          }
        });
        map.fitBounds(bounds, { padding: 50 });
      }

      showResultDrawer = true;
    } catch (error) {
      alert("Query error: " + error);
    } finally {
      isLoading = false;
    }
  }
</script>

<div class="h-screen flex flex-col bg-gray-50">
  {#if isInitializing}
    <div class="fixed inset-0 flex items-center justify-center bg-white/95 z-50">
      <div class="text-center space-y-4">
        <div class="animate-spin rounded-full h-16 w-16 border-b-2 border-gray-900 mx-auto"></div>
        <div>
          <p class="text-lg font-semibold">DuckDB WASMを初期化しています...</p>
          <p class="text-sm text-gray-600 mt-2">初回は約30MBのダウンロードが必要です</p>
          <p class="text-xs text-gray-500 mt-1">2回目以降はキャッシュから高速に読み込まれます</p>
        </div>
      </div>
    </div>
  {/if}
  <header
    class="bg-gradient-to-r from-gray-900 to-gray-800 text-white shadow-lg"
  >
    <div class="px-6 py-4">
      <h1 class="text-2xl font-bold">
        DuckDB WASMを用いた地理空間情報処理デモ
      </h1>
      <p class="text-sm mt-1 text-gray-300">
        OpenStreetMap自動販売機データ: {totalRecords.toLocaleString()}件 |
        接続状態: {dbStatus}
      </p>
    </div>
  </header>

  <div class="flex flex-1 overflow-hidden relative">
    <!-- Query Panel (Desktop) -->
    <div
      class="hidden md:flex w-full md:w-2/5 bg-white shadow-xl overflow-hidden flex-col"
    >
      <div class="p-4 bg-gray-50 border-b">
        <h2 class="text-lg font-semibold text-gray-800">クエリエディタ</h2>
      </div>

      <div class="flex-1 p-4 overflow-y-auto">
        {#if !isDataLoaded}
          <div class="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p class="text-yellow-800">データ読み込み中...</p>
          </div>
        {:else if queryResult.length === 0}
          <div class="p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <p class="text-blue-800">
              地図をクリックして検索中心点を設定するか、<br />
              「クエリを実行」ボタンをクリックして検索を開始してください。
            </p>
          </div>
        {/if}

        <div class="mt-4">
          <h3 class="text-sm font-semibold mb-3 text-gray-700">
            サンプルクエリ
          </h3>
          <div class="grid gap-2">
            {#each sampleQueries as sample}
              <button
                onclick={() => loadSampleQuery(sample)}
                class="w-full text-left px-4 py-3 bg-white border border-gray-200 rounded-lg hover:bg-gradient-to-r hover:from-blue-50 hover:via-purple-50 hover:to-purple-50 hover:border-purple-300 transition-all text-sm"
              >
                {sample.title}
              </button>
            {/each}
          </div>
        </div>

        <div class="mt-6">
          <h3 class="text-sm font-semibold mb-3 text-gray-700">SQLクエリ</h3>
          <textarea
            bind:value={query}
            class="w-full h-64 p-3 border border-gray-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            placeholder="SQLクエリを入力..."
          ></textarea>
          <button
            onclick={runQuery}
            disabled={isLoading || !isDataLoaded}
            class="mt-4 w-full px-4 py-3 bg-gradient-to-r from-[#3f7ae7] via-[#783dfa] to-[#8614f2] text-white rounded-lg hover:from-[#356dd5] hover:via-[#6b34e3] hover:to-[#7612d6] disabled:bg-gray-400 disabled:cursor-not-allowed transition-all font-medium shadow-lg hover:shadow-xl"
          >
            {isLoading ? "クエリ実行中..." : "クエリを実行"}
          </button>
        </div>
      </div>
    </div>

    <!-- Map Container -->
    <div class="flex-1 relative">
      <!-- Mobile Query Button -->
      <button
        onclick={() => (showMobileQuery = !showMobileQuery)}
        class="md:hidden absolute top-4 left-4 z-20 bg-white rounded-lg shadow-lg p-3 hover:bg-gray-50 transition-colors"
        aria-label="クエリパネルを開く"
      >
        <svg
          class="w-6 h-6"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M4 6h16M4 12h16M4 18h16"
          />
        </svg>
      </button>
      <div bind:this={mapContainer} class="w-full h-full"></div>

      <!-- Legend -->
      <div
        class="absolute top-20 md:top-4 left-4 bg-white rounded-lg shadow-lg p-4 z-10"
      >
        <h3 class="text-sm font-semibold text-gray-800 mb-2">凡例</h3>
        <div class="space-y-2 text-sm text-gray-600">
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 bg-red-600 rounded-full"></div>
            <span>検索中心点（クリックで移動）</span>
          </div>
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 bg-emerald-600 rounded-full"></div>
            <span>最も近い結果</span>
          </div>
          <div class="flex items-center gap-2">
            <div class="w-4 h-4 bg-indigo-500 rounded-full"></div>
            <span>その他の結果</span>
          </div>
        </div>
      </div>

      <!-- Result count badge -->
      {#if queryResult.length > 0 && !showResultDrawer}
        <button
          onclick={() => (showResultDrawer = true)}
          class="absolute top-4 right-4 bg-gradient-to-r from-[#3f7ae7] via-[#783dfa] to-[#8614f2] text-white px-4 py-2 rounded-full shadow-lg hover:from-[#356dd5] hover:via-[#6b34e3] hover:to-[#7612d6] transition-all flex items-center gap-2"
        >
          <span class="text-sm font-medium">結果: {queryResult.length}件</span>
          <svg
            class="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M15 19l-7-7 7-7"
            />
          </svg>
        </button>
      {/if}
    </div>

    <!-- Result Drawer -->
    <div
      class="absolute inset-y-0 right-0 w-full md:w-1/2 transform transition-transform duration-300 ease-in-out {showResultDrawer
        ? 'translate-x-0'
        : 'translate-x-full'} z-20"
    >
      <div class="h-full bg-white shadow-2xl flex flex-col">
        <!-- Drawer Header -->
        <div
          class="px-6 py-4 bg-gray-50 border-b flex items-center justify-between"
        >
          <div>
            <h3 class="text-lg font-semibold text-gray-800">クエリ結果</h3>
            <p class="text-sm text-gray-600 mt-1">
              {queryResult.length}件 | 実行時間: {queryTime.toFixed(2)}ms
            </p>
          </div>
          <button
            onclick={() => (showResultDrawer = false)}
            class="p-2 hover:bg-gray-200 rounded-lg transition-colors"
            aria-label="結果を閉じる"
          >
            <svg
              class="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <!-- Drawer Content -->
        <div class="flex-1 overflow-y-auto p-6">
          {#if queryResult.length > 0}
            <div class="overflow-x-auto">
              <table
                class="min-w-full bg-white border border-gray-200 rounded-lg overflow-hidden"
              >
                <thead class="bg-gray-50 sticky top-0">
                  <tr>
                    {#each Object.keys(queryResult[0]) as column}
                      <th
                        class="px-4 py-3 border-b text-left text-sm font-medium text-gray-700 bg-gray-50"
                      >
                        {column}
                      </th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each queryResult as row, i}
                    <tr
                      class="hover:bg-gray-50 {i % 2 === 0
                        ? 'bg-white'
                        : 'bg-gray-50/50'}"
                    >
                      {#each Object.values(row) as value}
                        <td class="px-4 py-3 border-b text-sm text-gray-600">
                          {typeof value === "number" &&
                          value.toString().includes(".")
                            ? value.toFixed(3)
                            : value}
                        </td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>

  <!-- Mobile Query Panel -->
  <div
    class="md:hidden fixed inset-0 z-30 transform transition-transform duration-300 ease-in-out {showMobileQuery
      ? 'translate-x-0'
      : '-translate-x-full'}"
  >
    <div
      class="absolute inset-0 bg-black bg-opacity-50"
      onclick={() => (showMobileQuery = false)}
    ></div>
    <div
      class="absolute inset-y-0 left-0 w-full max-w-sm bg-white shadow-xl overflow-hidden flex flex-col"
    >
      <div class="p-4 bg-gray-50 border-b flex items-center justify-between">
        <h2 class="text-lg font-semibold text-gray-800">クエリエディタ</h2>
        <button
          onclick={() => (showMobileQuery = false)}
          class="p-2 hover:bg-gray-200 rounded-lg transition-colors"
          aria-label="閉じる"
        >
          <svg
            class="w-5 h-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>

      <div class="flex-1 p-4 overflow-y-auto">
        {#if !isDataLoaded}
          <div class="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p class="text-yellow-800">データ読み込み中...</p>
          </div>
        {:else if queryResult.length === 0}
          <div class="p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <p class="text-blue-800">
              地図をタップして検索中心点を設定するか、<br />
              「クエリを実行」ボタンをタップして検索を開始してください。
            </p>
          </div>
        {/if}

        <div class="mt-4">
          <h3 class="text-sm font-semibold mb-3 text-gray-700">
            サンプルクエリ
          </h3>
          <div class="grid gap-2">
            {#each sampleQueries as sample}
              <button
                onclick={() => {
                  loadSampleQuery(sample);
                  showMobileQuery = false;
                }}
                class="w-full text-left px-4 py-3 bg-white border border-gray-200 rounded-lg hover:bg-gradient-to-r hover:from-blue-50 hover:via-purple-50 hover:to-purple-50 hover:border-purple-300 transition-all text-sm"
              >
                {sample.title}
              </button>
            {/each}
          </div>
        </div>

        <div class="mt-6">
          <h3 class="text-sm font-semibold mb-3 text-gray-700">SQLクエリ</h3>
          <textarea
            bind:value={query}
            class="w-full h-64 p-3 border border-gray-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            placeholder="SQLクエリを入力..."
          ></textarea>
          <button
            onclick={() => {
              runQuery();
              showMobileQuery = false;
            }}
            disabled={isLoading || !isDataLoaded}
            class="mt-4 w-full px-4 py-3 bg-gradient-to-r from-[#3f7ae7] via-[#783dfa] to-[#8614f2] text-white rounded-lg hover:from-[#356dd5] hover:via-[#6b34e3] hover:to-[#7612d6] disabled:bg-gray-400 disabled:cursor-not-allowed transition-all font-medium shadow-lg hover:shadow-xl"
          >
            {isLoading ? "クエリ実行中..." : "クエリを実行"}
          </button>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  :global(.maplibregl-canvas) {
    outline: none;
  }
</style>

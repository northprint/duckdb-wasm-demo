<script lang="ts">
  import { onMount } from "svelte";
  import "reveal.js/dist/reveal.css";
  import "reveal.js/dist/theme/white.css";
  import "reveal.js/plugin/highlight/monokai.css";

  onMount(async () => {
    const { default: Reveal } = await import("reveal.js");
    const { default: RevealHighlight } = await import(
      "reveal.js/plugin/highlight/highlight"
    );

    const deck = new Reveal({
      hash: true,
      controls: true,
      progress: true,
      center: true,
      transition: "slide",
      plugins: [RevealHighlight],
    });

    await deck.initialize();
  });
</script>

<div class="reveal">
  <div class="slides">
    <!-- タイトルスライド -->
    <section
      data-background-gradient="linear-gradient(to bottom right, #111827, #1f2937)"
    >
      <h1
        class="gradient-text"
        style="color:beige; font-size: 5rem; margin-bottom: 2rem; text-transform: none;"
      >
        DuckDB Wasmで<br />地理空間情報を扱う
      </h1>
      <p style="color: #d1d5db; font-size: 1.5rem;">@northprint</p>
    </section>

    <!-- 問題提起 -->
    <section>
      <h2 style="text-transform: none;">話すこと</h2>
      <ul>
        <li>DuckDB Wasmの利点</li>
        <li>DuckDBのSpecial Extension</li>
        <li>たとえばどんなことができるのか</li>
      </ul>
    </section>

    <section>
      <h2 style="text-transform: none;">そもそもDuckDBとは?</h2>
    </section>

    <section>
      <h3 style="text-transform: none;">分析用データベース</h3>
      <ul>
        <li>SQLiteの分析版のようなもの</li>
        <li>大量データの集計・分析に特化</li>
        <li>インメモリで高速処理</li>
        <li>組み込み型（サーバー不要）</li>
      </ul>
    </section>

    <section>
      <h3 style="text-transform: none;">OLAP vs OLTP</h3>
      <ul>
        <li>
          <strong>OLTP (Online Transaction Processing)</strong>
          <ul>
            <li>MySQL, PostgreSQLなど</li>
            <li>個別のレコードの追加・更新・削除</li>
            <li>行指向のデータ構造</li>
          </ul>
        </li>
        <li>
          <strong>OLAP (Online Analytical Processing)</strong>
          <ul>
            <li>DuckDB, ClickHouse, BigQueryなど</li>
            <li>大量データの集計・分析</li>
            <li>列指向のデータ構造</li>
          </ul>
        </li>
      </ul>
    </section>

    <section>
      <h3 style="text-transform: none;">一般的な使用例</h3>
      <ul>
        <li>CSVやParquetファイルの高速分析</li>
        <li>データサイエンティストのローカル分析環境</li>
        <li>データの下ごしらえを自動化する仕組み</li>
        <li>ログ分析・時系列データ処理</li>
      </ul>
    </section>

    <section>
      <h2 style="text-transform: none;">なぜDuckDB Wasm?</h2>
    </section>

    <section>
      <h3 style="text-transform: none;">地理空間処理が必要になった時</h3>
      <ul>
        <li>PostGISの環境構築から始めることが多い</li>
        <li>サーバー処理の事は考える必要がある</li>
        <li>「とりあえず試す」のハードルが少し高い</li>
      </ul>
    </section>

    <section>
      <h3 style="text-transform: none;">DuckDB Wasmなら</h3>
      <pre style="line-height: 1.5;"><code
          class="javascript"
          data-trim
          data-noescape>
// Svelteアダプターを使用
import &#123; createDuckDB &#125; from '@northprint/duckdb-wasm-adapter-svelte';

// データベースを初期化
const db = createDuckDB(&#123; autoConnect: true &#125;);

// 空間分析を開始
await db.exec("INSTALL spatial");
await db.exec("LOAD spatial");
const result = db.query("SELECT ST_Distance(...)");
      </code></pre>
      <p>サーバー不要で空間分析ができる</p>
      <p class="text-base">ちなみにTurf.jsというものもあるが、今は考えない</p>
    </section>

    <section
      data-background-iframe="https://northprint.github.io/duckdb-wasm-adapter-component/"
      data-background-interactive
    ></section>

    <section>
      <h3 style="text-transform: none;">実際の初期化</h3>
      <pre style="line-height: 1.5;"><code
          class="javascript"
          data-trim
          data-noescape>
import * as duckdb from '@duckdb/duckdb-wasm';

// WASMファイルのパスを設定
const MANUAL_BUNDLES = &#123;
  mvp: &#123;
    mainModule: './duckdb-mvp.wasm',
    mainWorker: './duckdb-browser-mvp.worker.js',
  &#125;,
  eh: &#123;
    mainModule: './duckdb-eh.wasm',
    mainWorker: './duckdb-browser-eh.worker.js',
  &#125;,
&#125;;

// Worker作成とDB初期化
const bundle = await duckdb.selectBundle(MANUAL_BUNDLES);
const worker = new Worker(bundle.mainWorker);
const logger = new duckdb.ConsoleLogger();
const db = new duckdb.AsyncDuckDB(logger, worker);
await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
const conn = await db.connect();

// Spatial Extensionを読み込み
await conn.query("INSTALL spatial");
await conn.query("LOAD spatial");
      </code></pre>
    </section>

    <section>
      <h3 style="text-transform: none;">mvpとehの違い</h3>
      <ul>
        <li>
          <strong>mvp (Minimum Viable Product)</strong>
          <ul>
            <li>基本版、幅広いブラウザサポート</li>
            <li>例外処理をJavaScriptで実装</li>
          </ul>
        </li>
        <li>
          <strong>eh (Exception Handling)</strong>
          <ul>
            <li>WebAssembly Exception Handling対応版</li>
            <li>ネイティブ例外処理で高速動作</li>
          </ul>
        </li>
      </ul>
      <p>selectBundleがブラウザの機能を検出して自動選択</p>
    </section>

    <section>
      <h3 style="text-transform: none;">Spatial Extension</h3>
      <ul>
        <li>DuckDBの拡張機能の1つ</li>
        <li>PostGIS互換のSQL関数を提供</li>
        <li>ST_Point, ST_Distance, ST_DWithinなど</li>
        <li>GeoJSON, WKT形式のサポート</li>
      </ul>
    </section>

    <section
      data-background-iframe="https://duckdb.org/docs/stable/core_extensions/spatial/functions"
      data-background-interactive
    >
      <div
        style="position: absolute; top: 10px; left: 10px; background: rgba(255,255,255,0.95); padding: 20px; border-radius: 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);"
      >
        <h3 style="text-transform: none; margin: 0;">Spatial Functions</h3>
        <p style="margin: 10px 0 0 0;">DuckDBの空間関数一覧</p>
      </div>
    </section>

    <section>
      <h3 style="text-transform: none;">地理空間処理が身近に</h3>
      <ul>
        <li>そこそこお手軽にGIS分析</li>
        <li>プロトタイプが数分で作れる</li>
        <li>SQLを知っていれば空間分析もできる</li>
      </ul>
    </section>

    <section>
      <h3 style="text-transform: none;">よくあるシナリオ</h3>
      <p>「好きなブランドの自動販売機はどこにある？」</p>
      <ul>
        <li>コカコーラの自販機を探したい</li>
        <li>現在地から一番近い自販機は？</li>
        <li>この周辺にはどんな自販機がある？</li>
      </ul>
    </section>

    <!-- DuckDB WASMによる解決 -->
    <section>
      <h2 style="text-transform: none;">DuckDB WASMによる解決</h2>
    </section>

    <!-- デモンストレーション -->
    <section>
      <h2 style="text-transform: none;">デモンストレーション</h2>
    </section>

    <section>
      <h3 style="text-transform: none;">使用データ</h3>
      <ul>
        <li>
          OpenStreetMapの自動販売機データ<span class="text-2xl"
            >（日本全国）</span
          >
        </li>
        <li>ファイルサイズ: 12MB<span class="text-2xl">（約5万件）</span></li>
        <li>
          含まれる情報: <span class="text-3xl"
            >位置、ブランド、販売商品、決済方法</span
          >
        </li>
      </ul>
    </section>

    <section data-background-iframe="/" data-background-interactive>
      <div
        style="position: absolute; top: 10px; left: 10px; background: rgba(255,255,255,0.9); padding: 10px; border-radius: 5px;"
      ></div>
    </section>

    <!-- 実装例 -->
    <section>
      <h2 style="text-transform: none;">実装例</h2>
    </section>

    <section>
      <h3 style="text-transform: none;">基本的なクエリ</h3>
      <pre style="line-height: 1.5;"><code class="sql" data-trim data-noescape>
SELECT id, lat, lon, operator, vending,
  ST_Distance_Sphere(geom, ST_Point(139.7, 35.7)) as distance
FROM vending_machines 
WHERE operator LIKE '%コカ%'
ORDER BY distance 
LIMIT 10;
			</code></pre>
    </section>

    <section>
      <h3 style="text-transform: none;">ブランド比較クエリ</h3>
      <pre style="line-height: 1.5;"><code class="sql" data-trim data-noescape>
SELECT operator,
  COUNT(*) as count,
  AVG(ST_Distance_Sphere(geom, ST_Point(139.7, 35.7))) as avg_distance
FROM vending_machines 
WHERE ST_DWithin(geom, ST_Point(139.7, 35.7), 10000)
  AND operator IN ('コカ・コーラ', 'サントリー', 'ダイドー')
GROUP BY operator;
			</code></pre>
    </section>

    <section>
      <h3 style="text-transform: none;">実際の活用例: エリア分析</h3>
      <pre style="line-height: 1.5;"><code class="sql" data-trim data-noescape>
-- 5km圏内のブランド分布を集計
SELECT 
  operator,
  COUNT(*) as count
FROM vending_machines
WHERE ST_DWithin(
  ST_Point(lon, lat), 
  ST_Point(139.7, 35.7), 
  5000  -- 5km圏内
)
GROUP BY operator
HAVING COUNT(*) > 10
ORDER BY count DESC;
      </code></pre>
    </section>

    <section>
      <h3 style="text-transform: none;">エリア分析の解説</h3>
      <ul>
        <li><strong>ST_DWithin</strong>: 指定した距離内にあるかを判定</li>
        <li><strong>ST_Point(lon, lat)</strong>: 経度緯度から点を生成</li>
        <li>
          <strong>5000</strong>: 半径5000m<span class="text-2xl">（5km）</span
          >を指定
        </li>
        <li>
          <strong>HAVING COUNT(*) > 10</strong>: 10件以上のブランドのみ表示
        </li>
      </ul>
      <p>→ エリア内の主要ブランドを把握できる</p>
    </section>

    <section>
      <h3 style="text-transform: none;">実際の活用例: 競合分析</h3>
      <pre style="line-height: 1.5;"><code class="sql" data-trim data-noescape>
-- コカ・コーラから最も近いサントリーを探す
SELECT 
  a.id as coca_id,
  ST_Distance_Sphere(
    ST_Point(a.lon, a.lat),
    ST_Point(b.lon, b.lat)
  ) as distance_m
FROM vending_machines a, vending_machines b
WHERE a.operator = 'コカ・コーラ'
  AND b.operator = 'サントリー'
  AND a.id != b.id
ORDER BY distance_m
LIMIT 10;
      </code></pre>
    </section>

    <section>
      <h3 style="text-transform: none;">競合分析の解説</h3>
      <ul>
        <li>
          <strong>ST_Distance_Sphere</strong>: 地球上の距離を計算
        </li>
        <li>
          <strong>FROM a, b</strong>: 2つのテーブルを結合<span class="text-2xl"
            >（自己結合）</span
          >
        </li>
        <li><strong>ORDER BY distance_m</strong>: 近い順に並べ替え</li>
      </ul>
      <p>→ 競合の配置状況を定量的に分析</p>
    </section>

    <!-- パフォーマンス -->
    <section>
      <h2 style="text-transform: none;">パフォーマンス</h2>
      <ul>
        <li>5万件のデータを数秒でロード</li>
        <li>空間検索: 10-50ms</li>
        <li>集計クエリ: 20-100ms</li>
        <li>ブラウザメモリ使用量: 約200MB</li>
      </ul>
    </section>

    <!-- 欠点 -->
    <section>
      <h2 style="text-transform: none;">制限事項</h2>
      <ul>
        <li>ブラウザのメモリ制限<span class="text-4xl">（通常2-4GB）</span></li>
        <li>
          大規模データセット<span class="text-4xl">（GB単位）</span
          >はインメモリだと厳しめ（Wasm版）
        </li>
        <li>複数ユーザーでのデータ共有は要別途実装</li>
        <li>
          初回ロード時のWASMファイルサイズ<span class="text-4xl">（数MB）</span>
        </li>
      </ul>
    </section>

    <!-- まとめ -->
    <section>
      <h2 style="text-transform: none;">まとめ</h2>
      <ul>
        <li>サーバーレスで高速な地理空間分析</li>
        <li>SQLによる柔軟なクエリ</li>
        <li>フロントエンドエンジニアでも扱いやすい</li>
        <li>特にプロトタイピング用途に向くと思う</li>
      </ul>
    </section>
  </div>
</div>

<style>
</style>

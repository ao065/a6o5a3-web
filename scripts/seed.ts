import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const stateDir = ".cloudflare/state/v3/d1/miniflare-D1DatabaseObject";

type Candidate = { path: string; mtimeMs: number };

function findLocalDb(): string {
  if (process.env.CHIRAURA_SEED_DB) return process.env.CHIRAURA_SEED_DB;

  const candidates: Candidate[] = [];
  for (const file of readdirSync(stateDir)) {
    if (!file.endsWith(".sqlite") || file === "metadata.sqlite") continue;
    const path = join(stateDir, file);
    try {
      const db = new DatabaseSync(path, { readOnly: true });
      const hasTable = db
        .prepare("select 1 from sqlite_master where type = 'table' and name = 'chiraura_posts'")
        .get();
      db.close();
      if (hasTable) candidates.push({ path, mtimeMs: statSync(path).mtimeMs });
    } catch {
      // Not a D1 database file.
    }
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (!candidates[0]) {
    throw new Error(
      `Local D1 database with chiraura_posts not found under ${stateDir}. Run the dev server and migrations first.`,
    );
  }
  return candidates[0].path;
}

const publicSamples = [
  "朝の散歩、風が冷たくて気持ちよかった。",
  "今日の昼ごはんは近所の定食屋で焼き魚定食。",
  "SvelteKit 3 のドキュメントを読み返してる。\nhttps://svelte.dev/docs/kit",
  "コーヒーを飲みすぎたせいか、夜なかなか寝付けない。",
  "積読してた本をようやく読み始めた。",
  "週末は天気が良さそうなので洗濯物をまとめて洗おう。",
  "Drizzle ORM のマイグレーション、慣れると快適。\nhttps://orm.drizzle.team/docs/migrations",
  "駅前のパン屋さん、午後に行くとだいたい売り切れてる。",
  "作業用BGMにLo-fiを流しながらコードを書いてる。",
  "Cloudflare Workers のローカル開発、だいぶ分かってきた。\nhttps://developers.cloudflare.com/workers/",
  "今日は一日雨。家で録画した番組を見て過ごした。",
  "新しいキーボードの打ち心地がいい。",
  "晩ごはんは鍋。野菜をたくさん食べた。",
  "TypeScript の型エラーを直したら別の型エラーが出てくる。",
  "近所の公園で猫を見かけた。人懐っこかった。",
  "MDN の記事を読んで CSS の整理。\nhttps://developer.mozilla.org/ja/",
  "寝る前に少しだけスマホを見るつもりが、気づけば1時間経ってた。",
  "明日の会議の資料、ようやく形になった。",
  "冷蔵庫の余り物でチャーハンを作った。",
  "Git のコミットメッセージを考えるのに時間がかかる。",
  "晴れたので布団を干した。ふかふか。",
  "WebP の変換、ブラウザ側でやるとサーバーが楽でいい。",
  "お気に入りのマグカップで紅茶を飲む時間が好き。",
  "週末の予定を立てる。まずは部屋の掃除から。",
  "GitHub の通知が溜まってきたので整理する。\nhttps://github.com/notifications",
  "夜の公園をランニング。思ったより体が軽かった。",
  "Temporal API、まだ慣れないけど日付計算は書きやすい。\nhttps://developer.mozilla.org/ja/docs/Web/JavaScript/Reference/Global_Objects/Temporal",
  "観葉植物に水をあげた。少しずつ大きくなってる。",
  "今日の振り返り: 集中できた時間が長かった。",
  "明日も早いのでそろそろ寝る。",
];

// Minutes before seeding, roughly increasing so the newest posts come first.
const agesMinutes = [
  5, 38, 95, 180, 310, 470, 660, 900, 1200, 1550, 1950, 2400, 3000, 3700, 4500, 5400, 6500, 7800,
  9300, 11000, 13000, 15500, 18500, 22000, 26000, 30000, 35000, 40000, 45000, 50000,
];

function sampleId(kind: string, index: number): string {
  return createHash("sha256")
    .update(`chiraura-sample-${kind}-${index}`)
    .digest("base64url")
    .slice(0, 21);
}

const publicIds = publicSamples.map((_, i) => sampleId("public", i));
const privateIds = [0, 1].map((i) => sampleId("private", i));
const deletedId = sampleId("deleted", 0);

const dbPath = findLocalDb();
const db = new DatabaseSync(dbPath);
const now = Date.now();

const insert = db.prepare(
  `insert or ignore into chiraura_posts
    (public_id, body, visibility, created_at, updated_at, deleted_at)
   values (?, ?, ?, ?, ?, ?)`,
);

let inserted = 0;

function insertPost(
  publicId: string,
  body: string,
  visibility: "public" | "private",
  createdAt: number,
  deletedAt: number | null = null,
): void {
  const result = insert.run(publicId, body, visibility, createdAt, createdAt, deletedAt);
  if (Number(result.changes) > 0) inserted++;
}

db.exec("begin");
try {
  // Replace previously seeded sample posts so the sample set stays in sync.
  const allIds = [...publicIds, ...privateIds, deletedId];
  const idPlaceholders = allIds.map(() => "?").join(", ");
  db.prepare(
    `delete from chiraura_images
     where post_id in (
       select id from chiraura_posts
       where public_id like 'sample%' or public_id in (${idPlaceholders})
     )`,
  ).run(...allIds);
  db.prepare(
    `delete from chiraura_posts
     where public_id like 'sample%'
        or public_id in (${idPlaceholders})`,
  ).run(...allIds);

  publicSamples.forEach((body, i) => {
    const createdAt = now - agesMinutes[i] * 60_000;
    insertPost(publicIds[i], body, "public", createdAt);
  });

  const privateSamples = [
    "メモ: 来週の予定をカレンダーに反映する",
    "買い物リスト: 牛乳、卵、パン、コーヒー豆",
  ];
  privateSamples.forEach((body, i) => {
    const createdAt = now - (agesMinutes[i] + 15) * 60_000;
    insertPost(privateIds[i], body, "private", createdAt);
  });

  insertPost(deletedId, "下書きメモ（削除テスト）", "public", now - 86_400_000, now - 60_000);
  db.exec("commit");
} catch (error) {
  db.exec("rollback");
  throw error;
}

db.close();
console.log(`Seeded ${inserted} posts into ${dbPath}`);

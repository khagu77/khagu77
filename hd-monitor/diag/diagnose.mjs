// 점검(읽기 전용): 유튜브 분석 시스템 동기화 준비 — 버킷 위치 · 그 시스템 동시처리 수 · 최근 수집분 중 우리에게 없는 영상 (그 시스템에는 손대지 않음)
import { GoogleAuth } from "google-auth-library";
import { writeFileSync } from "node:fs";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const c = await auth.getClient();
const B = "linesquare--monitor-db-backups94";
try { const meta = (await c.request({ url: `https://storage.googleapis.com/storage/v1/b/${B}` })).data; console.log(" R 버킷", meta.location, meta.locationType, meta.storageClass); } catch (e) { console.log(" R 버킷 정보 실패", e.message); }
try {
  const s = (await c.request({ url: "https://run.googleapis.com/v2/projects/linesquare--monitor/locations/asia-northeast3/services/hyundai-youtube-monitor" })).data;
  const ct = s.template?.containers?.[0];
  console.log(" R 유튜브시스템", "동시처리", s.template?.maxInstanceRequestConcurrency, "메모리", ct?.resources?.limits?.memory, "cpu", ct?.resources?.limits?.cpu, "수정", s.updateTime, "리비전", s.latestReadyRevision?.split("/").pop());
} catch (e) { console.log(" R 유튜브시스템 조회 실패", e.message); }
const r = await c.request({ url: `https://storage.googleapis.com/storage/v1/b/${B}/o/state%2Fmonitor.db?alt=media`, responseType: "arraybuffer" });
writeFileSync("/tmp/yt.db", Buffer.from(r.data));
const { DatabaseSync } = await import("node:sqlite");
const y = new DatabaseSync("/tmp/yt.db", { readOnly: true });
console.log(" R 최근 수집 시각", JSON.stringify(y.prepare("select collected_at, published_at from collection_items order by collected_at desc limit 2").all()));
const since = new Date(Date.now() - 72 * 3600e3).toISOString();
const rows = y.prepare("select video_id, title, channel_name, published_at, collected_at, matched_keywords, matched_fields from collection_items where collected_at >= ? order by collected_at desc").all(since);
const vids = y.prepare("select video_id, title, channel, published_at, requested_at, status, is_added from videos where requested_at >= ? order by requested_at desc").all(since);
console.log(" R 72시간 collection_items", rows.length, "videos", vids.length, "is_added", vids.filter((v) => v.is_added).length);
console.log(" R videos 예", JSON.stringify(vids.slice(0, 2)).slice(0, 500));
const { db } = await import("./src/db.js");
const { hash, canonicalUrl } = await import("./src/util.js");
const all = new Map();
for (const x of rows) all.set(x.video_id, x);
for (const v of vids) if (v.video_id && !all.has(v.video_id)) all.set(v.video_id, { ...v, channel_name: v.channel, src: "videos" });
const ids = [...all.keys()];
const refs = ids.map((v) => db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${v}`))}`));
const snaps = refs.length ? await db.getAll(...refs, { fieldMask: ["url"] }) : [];
const miss = ids.filter((v, i) => !snaps[i].exists);
console.log(" R 우리에게 있음", ids.length - miss.length, "/", ids.length, "없음", miss.length);
for (const v of miss.slice(0, 25)) { const x = all.get(v); console.log(" R 없음", v, x.published_at, x.channel_name, "|", String(x.title).slice(0, 60), "|", x.matched_keywords, x.matched_fields, x.src || ""); }

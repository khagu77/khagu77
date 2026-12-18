// 점검(읽기 전용): 유튜브 분석 시스템 DB 백업 내려받아 표 구조 · 8QUa1Up9RKU 확인 (그 시스템에는 손대지 않음)
import { GoogleAuth } from "google-auth-library";
import { writeFileSync, statSync } from "node:fs";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/devstorage.read_only"] });
const c = await auth.getClient();
const t0 = Date.now();
const r = await c.request({ url: "https://storage.googleapis.com/storage/v1/b/linesquare--monitor-db-backups94/o/state%2Fmonitor.db?alt=media", responseType: "arraybuffer" });
writeFileSync("/tmp/yt.db", Buffer.from(r.data));
console.log(" R 내려받음", Math.round(statSync("/tmp/yt.db").size / 1048576), "MB", Date.now() - t0, "ms · node", process.version);
const { DatabaseSync } = await import("node:sqlite");
const db = new DatabaseSync("/tmp/yt.db", { readOnly: true });
const tables = db.prepare("select name from sqlite_master where type='table'").all().map((x) => x.name);
for (const t of tables) {
  const cols = db.prepare(`pragma table_info("${t}")`).all().map((x) => x.name);
  const n = db.prepare(`select count(*) n from "${t}"`).get().n;
  console.log(" R 표", t, n, "건 |", cols.join(",").slice(0, 300));
  const vc = cols.find((x) => /video_?id|^vid$|^id$/i.test(x));
  if (vc) { const row = db.prepare(`select * from "${t}" where "${vc}" = ? limit 1`).get("8QUa1Up9RKU"); if (row) console.log(" R 찾음", t, JSON.stringify(row).slice(0, 700)); }
  const uc = cols.find((x) => /url/i.test(x));
  if (uc) { const row = db.prepare(`select * from "${t}" where "${uc}" like ? limit 1`).get("%8QUa1Up9RKU%"); if (row) console.log(" R 찾음(url)", t, JSON.stringify(row).slice(0, 700)); }
}

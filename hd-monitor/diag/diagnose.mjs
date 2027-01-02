import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getSecrets } from "./src/db.js";
import { getStorage } from "firebase-admin/storage";
const s = await getSecrets();
const ep = "https://hd-issue-monitor.web.app/api/ingest";
const call = async (b) => { const r = await fetch(ep, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.dailyToken}` }, body: JSON.stringify({ client: "diag", dailyBackup: b }) }); return [r.status, await r.json().catch(() => ({}))]; };
const bytes = new TextEncoder().encode(JSON.stringify({ hello: "일일동향", at: Date.now() }));
const [st, j] = await call({ op: "begin", path: "local/_test/ping.json", size: bytes.length, sha: "ab12", type: "application/json" });
console.log(" R begin", st, j.dailyBackup?.uri ? "주소 받음" : JSON.stringify(j).slice(0, 200));
if (j.dailyBackup?.uri) { const r = await fetch(j.dailyBackup.uri, { method: "PUT", headers: { "Content-Range": `bytes 0-${bytes.length - 1}/${bytes.length}` }, body: bytes }); console.log(" R 올리기", r.status); }
const [st2, j2] = await call({ op: "begin", path: "local/_test/ping.json", size: bytes.length, sha: "ab12" });
console.log(" R 같은 내용 다시", st2, JSON.stringify(j2));
console.log(" R 나쁜 경로", JSON.stringify(await call({ op: "begin", path: "../x", size: 1 })));
console.log(" R 현황", JSON.stringify(await call({ op: "status" })));
const [buf] = await getStorage().bucket("linesquare--monitor-daily").file("local/_test/ping.json").download();
console.log(" R 내용", buf.toString());
await getStorage().bucket("linesquare--monitor-daily").file("local/_test/ping.json").delete();
console.log(" R 시험 파일 지움");

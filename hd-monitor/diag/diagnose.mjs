// 웹 저장을 확장이 안 가져가는 까닭 찾기 (읽기만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [files] = await b.getFiles({ prefix: "web/saves/" });
for (const f of files) console.log(" R 맡김", f.name.slice(10), f.metadata.size, f.metadata.updated);
try {
  const m = await import("./src/dailyBackup.js");
  const r = await m.webSavesForExt({ op: "webSaves" });
  console.log(" R 확장용 목록", r.saves.map((x) => `${x.id} ${x.date} ppt:${x.ppt ? x.ppt.parts + "조각" : "-"} raw:${x.raw ? x.raw.parts : "-"}`).join(" | ") || "없음");
  if (r.saves[0] && r.saves[0].ppt) { const x = await m.webSavesForExt({ op: "webSaveFile", id: r.saves[0].id, file: "ppt", n: 0 }); console.log(" R 조각0", x.b64.length); }
} catch (e) { console.log(" R 오류", e.message); }
const [all] = await b.getFiles({ prefix: "local/" });
const rec = all.filter((f) => f.metadata.metadata && f.metadata.metadata.client).sort((x, y) => Number(y.metadata.metadata.at) - Number(x.metadata.metadata.at)).slice(0, 3);
for (const f of rec) console.log(" R 최근 올림", new Date(Number(f.metadata.metadata.at) + 9 * 3600e3).toISOString().slice(5, 16), f.metadata.metadata.client, f.name.slice(0, 40));
const hb = await b.file("local/hdBackupState.json").download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
console.log(" R 백업상태", hb ? JSON.stringify({ at: hb.at, err: hb.err }) : "없음");

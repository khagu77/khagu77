import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [fs] = await b.getFiles({ prefix: "idb/moDraft" });
for (const f of fs) {
  const [buf] = await f.download(); let v = {}; try { v = JSON.parse(buf.toString()); } catch {}
  console.log(" R", f.name, f.metadata.updated, JSON.stringify({ online: v.online, fire: v.fire, collect: v.collect, cafes: v.cafes, youtube: v.youtube, extraCount: v.extraCount, ytAuto: v.ytAuto, keys: Object.keys(v).slice(0, 30) }));
}
const [ls] = await b.getFiles({ prefix: "local/" });
for (const f of ls.filter((f) => /moDraft|moUpdated|pptSnap|pptLearned|layoutSamples|pptExamples|pptRules/.test(f.name))) console.log(" R L", f.name, f.metadata.size, f.metadata.updated);
const [ids] = await b.getFiles({ prefix: "idb/" });
console.log(" R idb-last", ids.map((f) => [f.metadata.updated, f.name]).sort().slice(-6).map((x) => x.join(" ")).join(" | "));

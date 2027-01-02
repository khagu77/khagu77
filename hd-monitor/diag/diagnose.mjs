import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [fs] = await b.getFiles({ prefix: "local/" });
const top = fs.map((f) => [f.metadata.updated, f.name, (f.metadata.metadata || {}).client || ""]).sort().reverse().slice(0, 5);
for (const t of top) console.log(" R", new Date(Date.parse(t[0]) + 9 * 3600e3).toISOString().slice(11, 19), t[1], t[2]);

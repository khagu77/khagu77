import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [fs] = await b.getFiles({ prefix: "idb/" });
const g = {};
for (const f of fs) { const k = f.name.slice(4).split(/[:/.]/)[0]; (g[k] ||= [0, 0, ""]); g[k][0]++; g[k][1] += +f.metadata.size; if (f.metadata.updated > g[k][2]) g[k][2] = f.metadata.updated; }
for (const [k, [n, s, u]] of Object.entries(g)) console.log(" R", k, n, "개", (s / 1048576).toFixed(1) + "MB", u);
const [st] = await b.file("local/hdBackupState.json").download().catch(() => [null]);
console.log(" R 상태", st ? st.toString().slice(0, 300) : "없음");

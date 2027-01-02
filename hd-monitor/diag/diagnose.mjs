import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [fs] = await b.getFiles({ prefix: "local/" });
console.log(" R 키 이름", fs.map((f) => f.name.slice(6).replace(/\.json$/, "")).filter((n) => /key|token|secret|auth|pass|cred/i.test(n)).map((n) => n).join(", ") || "없음");
for (const n of ["local/templateB64.json", "local/countAll.json", "local/countTotal.json", "local/countMine.json", "local/countPart.json", "local/fileName.json", "local/rawName.json", "local/ppi.json", "idb/lastExcel.json", "idb/rawLatest.json"]) { const [ex] = await b.file(n).exists(); let sz = ""; if (ex) { const [m] = await b.file(n).getMetadata(); sz = `${m.size}B ${m.updated}`; } console.log(" R", n, ex ? sz : "없음"); }
for (const n of ["local/countAll.json", "local/countTotal.json", "local/countMine.json", "local/countPart.json", "local/ppi.json"]) { const [ex] = await b.file(n).exists(); if (ex) console.log(" R 값", n, (await b.file(n).download())[0].toString().slice(0, 40)); }

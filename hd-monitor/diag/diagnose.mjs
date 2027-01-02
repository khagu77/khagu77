import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
for (const n of ["local/idbChangedAt.json", "local/webSafety.json", "idb/moDraft:2027-01.json", "local/hdBackupState.json"]) {
  const f = b.file(n); const [ex] = await f.exists(); if (!ex) { console.log(" R", n, "없음"); continue; }
  const [m] = await f.getMetadata(); const [buf] = await f.download(); let v = buf.toString().slice(0, 200);
  if (n.includes("moDraft")) { const j = JSON.parse(buf.toString()); v = `youtube=${j.youtube} collect=${j.collect}`; }
  if (n.includes("webSafety")) { const j = JSON.parse(buf.toString()); v = `by=${j.by || j.client || ""}`; }
  console.log(" R", n, m.updated, v);
}

import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [fs] = await b.getFiles({ prefix: "idb/pptProgress" });
for (const f of fs) console.log(" R 파일", f.name, (f.metadata.size / 1048576).toFixed(1) + "MB", f.metadata.updated);
if (fs[0]) {
  const [x] = await fs[0].download(); const v = JSON.parse(x.toString());
  const show = (o, d = 0) => typeof o !== "object" || !o ? typeof o : Array.isArray(o) ? `[${o.length}]${o[0] !== undefined ? show(o[0], d + 1) : ""}` : d > 3 ? "{…}" : `{${Object.keys(o).slice(0, 14).map((k) => `${k}:${show(o[k], d + 1)}`).join(",")}}`;
  console.log(" R 모양", show(v).slice(0, 900));
  const it = (v.items || [])[0]; if (it) console.log(" R 첫 글 댓글캡처", (it.cap?.comments || []).length, "고른", JSON.stringify(it.sel?.comments), "사진", (it.cap?.images || []).length, "고른", JSON.stringify(it.sel?.images), "날짜", new Date(v.at + 9 * 3600e3).toISOString());
}

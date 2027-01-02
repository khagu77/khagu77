import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [x] = await b.file("idb/pptProgress.json").download(); const v = JSON.parse(x.toString());
const show = (o, d = 0) => typeof o === "string" ? `s${o.length}` : typeof o !== "object" || !o ? String(o) : Array.isArray(o) ? `[${o.length}]${o[0] !== undefined ? show(o[0], d + 1) : ""}` : d > 4 ? "{…}" : `{${Object.keys(o).slice(0, 16).map((k) => `${k}:${show(o[k], d + 1)}`).join(",")}}`;
console.log(" R at", new Date(v.at + 9 * 3600e3).toISOString(), "글", v.items.length, "urls", v.urls.length);
console.log(" R 모양", show(v.items[0]).slice(0, 1500));
for (const it of v.items.slice(0, 8)) console.log(" R", it.no, "댓글캡처", (it.cap?.comments || []).length, "고른", JSON.stringify(it.sel?.comments), "사진", (it.cap?.images || []).length, "고른", JSON.stringify(it.sel?.images), "info댓글", (it.info?.comments || []).length);

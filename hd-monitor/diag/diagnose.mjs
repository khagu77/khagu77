// 점검(읽기 전용): 12:00 무렵 숏츠 카톡(BPD·홍시CAR) — 거르기 기록과 글 정보
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 30)) { const l = (r.log || []).filter((x) => /숏츠|알림: /.test(x)); if (l.length) console.log(" R", kst(r.at), l.join(" / ").slice(0, 400)); }
for (const t of ["오 이제 멈춘다?!", "싼타페 페이스리프트 실물 미쳤다🚨"]) {
  const q = await db.collection("posts").where("title", "==", t).get();
  for (const d of q.docs) { const p = d.data(); console.log(" R 글", t, p.source, p.sourceId, "short", p.short, p.url, "fav", p.fav, "tg", JSON.stringify(p.targets), "desc", String(p.desc || "").replace(/\s+/g, " ").slice(0, 120)); }
}
const ym = (await getState("alert_recent")).ytMain || [];
for (const x of ym.filter((x) => /홍시|UCG2PHnetcVl/.test(x.ch + x.t) || x.at > Date.now() - 3 * 3600e3)) console.log(" R 기억", x.s ? "S" : "V", x.ch, String(x.t).slice(0, 30), JSON.stringify(x.m), kst(x.at));

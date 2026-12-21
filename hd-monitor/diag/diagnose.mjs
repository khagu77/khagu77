// 점검(읽기 전용): 최근 48시간 카톡으로 보낸 사고 알림 제목 (같은 사고 중복 확인)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const st = await getState("alert_recent");
const now = Date.now();
for (const x of (st.items || []).filter((x) => x.k && x.at > now - 48 * 3600e3).sort((a, b) => a.at - b.at)) console.log(" R", kst(x.at), x.k, x.d ? "사망" : "", "|", String(x.t).slice(0, 80));
console.log(" R ---- 사고 기록(crashes) 최근 48h");
for (const x of (st.crashes || []).filter((x) => x.at > now - 48 * 3600e3).sort((a, b) => a.at - b.at)) console.log(" R C", kst(x.at), x.k || "", "|", (x.w || []).join(","), "|", x.m || "", "|", String(x.t || "").slice(0, 60));

// 점검(읽기 전용): 관심 동호회 11/30 10:00~12/7 10:00 — 블루핸즈류 + 예약 글이 수집돼 있는지 · 기존 시스템 목록 제목과 대조
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const from = new Date("2026-11-30T10:00:00+09:00"), to = new Date("2026-12-07T10:00:00+09:00");
const norm = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
const A = ["블루핸즈", "하이테크", "파란손", "멍든손", "블루헨즈"].map(norm);
const q = (cat) => db.collection("posts").where("cats", "array-contains", cat).where("collectedAt", ">=", from).where("collectedAt", "<", to).orderBy("collectedAt", "desc").select("title", "desc", "descFull", "fav", "cats", "isIssue", "must", "excluded", "source", "channel", "kw").get();
const [s1q, s2q] = await Promise.all([q("cafe"), q("garbage")]);
const all = [...s1q.docs, ...s2q.docs.filter((d) => d.get("channel") === "cafe")].map((d) => ({ id: d.id, ...d.data() }));
console.log(" R 읽은 글 cafe", s1q.size, "garbage", s2q.size);
const fav = all.filter((p) => p.fav || (p.cats || []).includes("cafe_fav"));
const txt = (p, full) => norm(`${p.title} ${full ? p.descFull || p.desc : p.desc}`);
const s1 = (p, f) => A.some((w) => txt(p, f).includes(w));
const s2 = (p, f) => s1(p, f) && txt(p, f).includes("예약");
console.log(" R 동호회 글", all.length, "관심", fav.length, "관심 중 garbage", fav.filter((p) => !(p.isIssue || p.must)).length, "excluded", fav.filter((p) => p.excluded).length);
console.log(" R 1차(desc)", fav.filter((p) => s1(p)).length, "1차+예약(desc)", fav.filter((p) => s2(p)).length, "| descFull 기준", fav.filter((p) => s1(p, 1)).length, fav.filter((p) => s2(p, 1)).length, "| descFull 있는 글", fav.filter((p) => p.descFull).length);
console.log(" R desc 길이 평균", Math.round(fav.reduce((a, p) => a + String(p.desc || "").length, 0) / Math.max(1, fav.length)), "descFull 평균", Math.round(fav.filter((p) => p.descFull).reduce((a, p) => a + String(p.descFull).length, 0) / Math.max(1, fav.filter((p) => p.descFull).length)));
const T = ["3열시트 짜증나네요", "중립기어 강제변속", "블루핸즈에선 범퍼단차", "중고 아이오닉 블루안심점검", "정비센터 개편", "미리 썬팅샵 예약", "일단 파란손 입고예약", "공임나라 엔진오일", "하이테크 예약 얼른", "수리비가 너무 비싸네요", "남부하이테크 에바코어", "견인차로 끌고 가면 하이테크", "아이오닉 6 중고차 블루핸즈"];
for (const t of T) {
  const m = all.find((p) => norm(p.title).includes(norm(t)));
  console.log(" R", t, "→", m ? `있음 | 관심 ${!!m.fav} 이슈 ${!!(m.isIssue || m.must)} 제외 ${!!m.excluded} | ${String(m.source).slice(0, 20)} | desc ${String(m.desc || "").length}자 full ${String(m.descFull || "").length}자 | 1차 ${s1(m, 1)} 예약 ${txt(m, 1).includes("예약")}` : "없음");
}

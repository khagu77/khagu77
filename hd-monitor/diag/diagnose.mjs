// 수정(승인됨): 오늘 카톡 보낸 관심 유튜버 영상(본 영상·숏츠)을 '본 영상 보낸 숏츠 거르기' 기억 목록에 넣음
import { initializeApp } from "firebase-admin/app";
initializeApp();
await new Promise((r) => setTimeout(r, 4 * 60e3)); // 배포가 끝난 뒤에 넣음 (2차: 차종을 제목에서만 다시 계산해 바꿔 넣음)
const { db, getState } = await import("./src/db.js");
const { ytTopic, isYtShort } = await import("./src/alerts.js");
const now = Date.now();
const ref = db.doc("state/alert_recent");
const st = await getState("alert_recent");
const items = (st.items || []).filter((x) => x.id && x.at > now - 24 * 3600e3);
const at = new Map(items.map((x) => [x.id, x.at]));
const docs = await db.getAll(...[...at.keys()].map((id) => db.doc(`posts/${id}`)), { fieldMask: ["title", "channel", "source", "sourceId", "short", "url", "fav", "targets"] });
const add = [];
for (const d of docs) {
  if (!d.exists) continue; const p = { id: d.id, ...d.data() };
  if (p.channel !== "youtube" || !p.fav) continue;
  add.push({ ch: String(p.sourceId || p.source || ""), t: String(p.title).slice(0, 80), at: at.get(p.id), id: p.id, ...ytTopic(p), ...(isYtShort(p) ? { s: 1 } : {}) });
}
await db.runTransaction(async (tx) => {
  const s = (await tx.get(ref)).data() || {};
  const ids = new Set(add.map((x) => x.id));
  tx.update(ref, { ytMain: [...(s.ytMain || []).filter((x) => !ids.has(x.id)), ...add].sort((a, b) => a.at - b.at).slice(-300) });
});
const after = (await getState("alert_recent")).ytMain || [];
console.log(" R 넣음 본 영상", add.filter((x) => !x.s).length, "숏츠", add.filter((x) => x.s).length, "· 기억 목록", after.length);
for (const x of add.filter((x) => !x.s)) console.log(" R  ", x.s ? "S" : "V", x.ch.slice(0, 12), x.t.slice(0, 40), JSON.stringify(x.m));

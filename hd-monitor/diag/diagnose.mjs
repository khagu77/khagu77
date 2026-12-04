// 점검(읽기 전용): 뽐뿌 글 하나가 왜 이슈로 분류됐는지 + 뉴스 댓글수 못 읽는 기사
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("url", "in", ["https://www.ppomppu.co.kr/zboard/view.php?id=freeboard&no=10210726", "https://m.ppomppu.co.kr/new/bbs_view.php?id=freeboard&no=10210726"]).limit(3).get();
for (const d of qs.docs) {
  const p = d.data();
  const pick = {}; for (const k of ["title", "desc", "source", "channel", "isIssue", "must", "kw", "kwGroups", "targets", "cats", "sentiment", "alert", "fav", "manualGarbage", "garbage", "reason", "aiReason", "issueReason", "model"]) if (p[k] !== undefined) pick[k] = p[k];
  console.log("POST", d.id, JSON.stringify(pick).slice(0, 3000));
}
if (!qs.size) console.log("글 없음(주소 형태 다름)");
const st = (await db.doc("state/news_cmt_queue").get()).data() || {};
const now = Date.now();
const stuck = (st.items || []).filter((x) => x.next <= now - 60 * 60e3).sort((a, b) => a.next - b.next).slice(0, 8);
console.log("1시간 넘게 못 읽고 남은 기사:", stuck.map((x) => `${x.oid}/${x.aid} ${Math.round((now - x.next) / 60e3)}분`).join(" | "));

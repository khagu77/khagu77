// 점검(읽기 전용): 서산영덕고속도로 화재 기사 — 원문 본문을 읽을 수 있는지 · 사진 판별 기록
import { db } from "./src/db.js";
import { fetchArticle } from "./src/alertAi.js";
const x = (await db.doc("posts/056f87acbce971f05f89").get()).data();
console.log(" R photoCheck", JSON.stringify(x.photoCheck), "| origUrl", x.origUrl, "| thumb", !!x.thumb);
const a = await fetchArticle(x.origUrl || "https://safekoreanews.co.kr/View.aspx?No=4379124");
console.log(" R 본문 길이", a.text.length, "| 사진", !!a.img);
console.log(" R 본문", a.text.slice(0, 500));
const r = await fetch(x.origUrl, { redirect: "follow", signal: AbortSignal.timeout(7000) }).catch((e) => ({ ok: false, status: e.message, headers: new Map() }));
console.log(" R HTTP", r.status, r.headers.get?.("content-type"));
const { shareText } = await import("./src/alerts.js");
console.log(" R 규칙 전달글", JSON.stringify(shareText({ ...x, _body: a.text, desc: a.text.slice(0, 400) })));
process.exit(0);

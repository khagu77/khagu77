// 사용자 승인: 빠졌던 클리앙 자동차당 글 1건 수집 (본문까지 읽어 분류 · 관리자 (사용자 요청))
import { db, getSettings } from "./src/db.js";
import { buildContext } from "./src/classify.js";
import { fetchHtml } from "./src/util.js";
import { boardBody } from "./src/collectors/community.js";
import { ingest } from "./src/store.js";
const url = "https://www.clien.net/service/board/cm_car/19316334";
const html = await fetchHtml(url, { Referer: "https://www.clien.net/service/board/cm_car" });
const desc = boardBody(html);
const tm = html.match(/<title>([^<]+)<\/title>/); const title = (tm ? tm[1] : "").replace(/\s*:\s*클리앙\s*$/, "").trim();
const dm = html.match(/(20\d\d-\d\d-\d\d \d\d:\d\d:\d\d)/); const postedAt = dm ? new Date(dm[1].replace(" ", "T") + "+09:00") : null;
console.log(" R 읽음", title, "본문", desc.length, "작성", postedAt?.toISOString());
const ctx = buildContext(await getSettings());
const log = [];
const created = await ingest([{ channel: "clien", title, desc, url, source: "클리앙 자동차당", sourceId: "clien:cm_car", postedAt, requireMatch: true, via: "community" }], ctx, log);
console.log(" R 저장", created.length, log.join(" | ").slice(0, 300));
for (const c of created) { await db.doc(`posts/${c.id}`).update({ addedBy: "관리자 (사용자 요청)" }).catch(() => {}); const p = (await db.doc(`posts/${c.id}`).get()).data(); console.log(" R 글", c.id, JSON.stringify({ isIssue: p.isIssue, itype: p.itype, kw: p.kw, targets: p.targets, sent: p.sentiment, cats: p.cats })); }
process.exit(0);

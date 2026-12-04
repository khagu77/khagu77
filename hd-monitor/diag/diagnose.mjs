// 점검(읽기 전용): 블로그 글이 카톡으로 나간 이유 — 최근 카톡 발송 목록 + 그 글의 채널·주소
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const k = (await db.doc("status/kakao").get()).data() || {};
const hits = (k.items || []).filter((x) => /블로그|blog/i.test(`${x.title} ${x.url} ${x.channel}`));
for (const x of hits.slice(0, 5)) {
  const p = (await db.doc(`posts/${x.id}`).get()).data() || {};
  console.log("POST", x.id, JSON.stringify({ title: p.title, channel: p.channel, url: p.url, extUrl: p.extUrl, source: p.source, sourceId: p.sourceId, fromSearch: p.fromSearch, query: p.query, via: p.via, origin: p.origin }));
}
const u = await db.collection("users").where("alertOn", "==", true).get();
for (const d of u.docs) console.log("USER", d.id.slice(0, 6), JSON.stringify({ ch: d.data().alertChannels, issueOnly: d.data().alertIssueOnly, kakao: d.data().kakaoConnected }));

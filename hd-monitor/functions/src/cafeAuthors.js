// 동호회 이슈 글 작성자 닉네임 → 지역 추정
// 이슈 글(카페)을 대기열에 넣어 두면 크롬 수집 도우미가 글을 열어 닉네임을 읽어 옴 (서버는 네이버가 막음)
import { db, getState, setState, FieldValue } from "./db.js";
import { kstParts } from "./util.js";
import { regionOf } from "./region.js";
import { modelOf } from "./classify.js";

const KEY = "cafe_author_queue";
const HOLD = 7 * 86400e3;
const LOCK = "cafe_locked";
// 네이버 계정으로 글이 안 열리는(회원만 보는) 동호회 → 카톡 '게시물 보기'를 네이버 카페 검색 결과로 보냄
// 처음부터 넣어 둔 곳 + 수집 도우미가 글을 세 번 못 연 글이 2건 이상 나온 동호회(자동). 그 동호회 글이 한 번이라도 열리면 다시 원문 링크로
const LOCKED_SEED = ["nexocafe", "truckerking"];
export const cafeSlug = (url) => { const m = String(url || "").match(/cafe\.naver\.com\/(?!ca-fe\/|f-e\/)([A-Za-z0-9][\w-]*)\/\d+/); return m ? m[1].toLowerCase() : ""; };
export const cafeSearchUrl = (title) => `https://search.naver.com/search.naver?${new URLSearchParams({ ssc: "tab.cafe.all", query: String(title || "").replace(/\s+/g, " ").trim().slice(0, 80) })}`;
export async function lockedCafes() {
  const n = (await getState(LOCK)).n || {};
  return new Set([...LOCKED_SEED, ...Object.keys(n).filter((k) => n[k] >= 2)]);
}
const isCafe = (p) => p && p.id && p.channel === "cafe" && (p.isIssue || p.must) && /cafe\.naver\.com\//.test(String(p.url || ""));

export async function queueCafe(created) {
  const add = created.filter((p) => isCafe(p) && p.author == null);
  if (!add.length) return 0;
  // 수집(5분마다)과 도우미 응답이 같은 대기열을 동시에 고치면 한쪽이 덮어써 글이 빠지던 문제 → 트랜잭션으로
  const ref = db.doc(`state/${KEY}`);
  return db.runTransaction(async (tx) => {
    const st = (await tx.get(ref)).data() || {};
    const now = Date.now();
    const list = (st.items || []).filter((x) => now - x.at < HOLD);
    const have = new Set(list.map((x) => x.id));
    let n = 0;
    for (const p of add) if (!have.has(p.id)) { list.push({ id: p.id, url: p.url, at: now, tries: 0 }); have.add(p.id); n++; }
    if (n) tx.set(ref, { items: list.slice(-1500) });
    return n;
  });
}

// 수집 도우미에게 줄 글 (오래 안 된 것부터 · 세 번 못 읽으면 포기)
export async function dueCafe(n = 6) {
  const now = Date.now();
  const items = ((await getState(KEY)).items || []).filter((x) => now - x.at < HOLD && (x.tries || 0) < 3 && !(x.next > now));
  return items.sort((a, b) => (a.tries || 0) - (b.tries || 0) || b.at - a.at).slice(0, n).map(({ id, url }) => ({ id, url }));
}

// 받은 닉네임 반영: { id: "닉네임" } · 못 읽은 글은 "" → 나중에 다시 (최대 3번)
export async function applyCafeAuthors(map) {
  const ids = Object.keys(map || {}).slice(0, 50);
  if (!ids.length) return { saved: 0, region: 0 };
  const now = Date.now();
  const got = new Set(ids.filter((id) => String(map[id] || "").trim()));
  const ref = db.doc(`state/${KEY}`);
  const lref = db.doc(`state/${LOCK}`);
  await db.runTransaction(async (tx) => {
    const st = (await tx.get(ref)).data() || {};
    const lk = (await tx.get(lref)).data() || {};
    const cnt = { ...(lk.n || {}) };
    let lkChanged = false;
    const list = [];
    for (const x of st.items || []) {
      const slug = cafeSlug(x.url);
      if (got.has(x.id)) { if (slug && cnt[slug] != null) { delete cnt[slug]; lkChanged = true; } continue; }
      if (!ids.includes(x.id)) { list.push(x); continue; }
      const tries = (x.tries || 0) + 1;
      if (tries >= 3 && slug) { cnt[slug] = (cnt[slug] || 0) + 1; lkChanged = true; }
      list.push({ ...x, tries, next: now + 3 * 3600e3 });
    }
    tx.set(ref, { items: list });
    if (lkChanged) tx.set(lref, { n: cnt });
  });
  if (!got.size) return { saved: 0, region: 0 };
  const snaps = await db.getAll(...[...got].map((id) => db.doc(`posts/${id}`)));
  const batch = db.batch();
  let saved = 0, withRegion = 0;
  for (const s of snaps) {
    if (!s.exists) continue;
    const p = s.data();
    if (p.author != null) continue;
    const nick = String(map[s.id]).trim().slice(0, 60);
    const r = regionOf(nick);
    batch.update(s.ref, { author: nick, region: r?.sido || "", regionPlace: r?.place || "" });
    saved++;
    // 지역 분포 통계 (이슈 글만 · 글이 수집된 날짜에 더함)
    if (r && (p.isIssue || p.must) && !p.excluded && p.collectedAt?.toDate) {
      const day = kstParts(p.collectedAt.toDate()).day;
      const m = modelOf(p); batch.set(db.doc(`stats/${day}`), { region: { [r.sido]: FieldValue.increment(1) }, ...(m ? { regionModel: { [r.sido]: { [m]: FieldValue.increment(1) } } } : {}),
        ...(p.fav && p.channel === "cafe" ? { regionFav: { [r.sido]: FieldValue.increment(1) }, ...(m ? { regionModelFav: { [r.sido]: { [m]: FieldValue.increment(1) } } } : {}) } : {}) }, { merge: true });
      withRegion++;
    }
  }
  if (saved) await batch.commit();
  return { saved, region: withRegion };
}

// 1회용: 지난 며칠 이슈 동호회 글 중 닉네임을 아직 모르는 글을 대기열에 넣음
export async function backfillCafe(days = 31) {
  const start = new Date(Date.now() - days * 86400e3);
  const snap = await db.collection("posts").where("collectedAt", ">=", start).where("channel", "==", "cafe").select("channel", "url", "isIssue", "must", "author", "excluded", "collectedAt").get();
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => isCafe(p) && p.author == null && !p.excluded)
    .sort((a, b) => b.collectedAt.toMillis() - a.collectedAt.toMillis());
  return queueCafe(list);
}

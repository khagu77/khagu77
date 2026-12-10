// 대시보드 '조회수 TOP · 댓글수 TOP': 최근 30일 글 중 숫자가 큰 글을 문서 하나에 모아 둠
// (화면이 게시물 수천 건을 읽지 않도록 · 새 글 저장할 때와 유튜브 숫자 새로 고칠 때 갱신)
import { db } from "./db.js";

const REF = "status/top";
const ms = (t) => (t?.toMillis ? t.toMillis() : t instanceof Date ? t.getTime() : +t || 0);

// 채널 묶음별로 따로 남김 — 한 목록에 섞어 120개만 남기면 숫자가 큰 유튜브에 밀려 커뮤니티 글이 들어왔다 빠졌다 함
const GROUP = { youtube: "youtube", cafe: "cafe", bobae: "community", clien: "community", ppomppu: "community", instagram: "instagram", news: "news", blog: "blog" };
const PER_GROUP = 30;

export async function updateTop(posts) {
  const list = posts.filter((p) => p && p.id);
  if (!list.length) return;
  const issue = (p) => (p.isIssue || p.must) && !p.manualGarbage && !p.excluded;
  // 여러 수집 작업이 동시에 고쳐도 서로 덮어쓰지 않도록 트랜잭션
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(db.doc(REF));
    const cut = Date.now() - 30 * 86400e3;
    const by = new Map((snap.data()?.items || []).map((x) => [x.id, x]));
    let touched = false;
    for (const p of list) {
      // 직접 가비지로 옮긴 글·제외된 글은 순위에서 뺌 (이슈가 아닌 글은 '전체 글' 보기용으로 남김)
      // 같은 기사 중복(구글 뉴스판·네이버판)은 대표 글만 순위에
      if (p.manualGarbage || p.excluded || p.sameOf) { if (by.delete(p.id)) touched = true; continue; }
      // 유튜브는 관심 유튜브 채널 영상만 TOP 에 (검색으로 들어온 영상은 뺌)
      if (p.channel === "youtube" && !p.fav) { if (by.delete(p.id)) touched = true; continue; }
      if (typeof p.views !== "number" && typeof p.comments !== "number") continue;
      touched = true;
      by.set(p.id, {
        id: p.id, issue: issue(p), title: String(p.title || "").slice(0, 120), url: p.url, channel: p.channel, source: String(p.source || "").slice(0, 60), sourceId: String(p.sourceId || "").slice(0, 60),
        time: ms(p.time || p.postedAt || p.collectedAt), short: !!p.short,
        views: typeof p.views === "number" ? p.views : by.get(p.id)?.views ?? null,
        comments: typeof p.comments === "number" ? p.comments : by.get(p.id)?.comments ?? null,
        likes: typeof p.likes === "number" ? p.likes : by.get(p.id)?.likes ?? null,
      });
    }
    if (!touched) return;
    const all = [...by.values()].filter((x) => x.time >= cut);
    // 화면에서 '오늘 · 7일 · 30일'로 거르므로 기간마다 상위 글이 남아 있어야 함
    // (30일 상위만 남기면 오늘 올라온 글은 숫자가 작아 빠져서 '오늘' TOP 이 비었음)
    const keep = new Map();
    const now = Date.now();
    for (const g of new Set(Object.values(GROUP))) {
      const inG = all.filter((x) => (GROUP[x.channel] || x.channel) === g);
      // 오늘(한국 0시부터) · 7일 · 30일 — '오늘'을 이틀로 잡으면 어제 글 숫자에 밀려 오늘 글이 빠짐
      const todayStart = Date.parse(`${new Date(now + 9 * 3600e3).toISOString().slice(0, 10)}T00:00:00+09:00`);
      for (const since of [todayStart, now - 7 * 86400e3, now - 30 * 86400e3]) {
        const inP = inG.filter((x) => x.time >= since);
        // 이슈 글 상위 30개 + 전체 글 상위 15개 (화면의 '이슈 글 / 전체 글' 보기)
        for (const [only, n] of [[true, PER_GROUP], [false, 15]]) {
          const pool = only ? inP.filter((x) => x.issue !== false) : inP;
          for (const k of ["views", "comments"]) pool.filter((x) => typeof x[k] === "number" && x[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, n).forEach((x) => keep.set(x.id, x));
        }
      }
    }
    tx.set(db.doc(REF), { items: [...keep.values()], at: new Date() });
  });
}

// TOP 목록에 들어 있는 글의 이슈 여부를 지금 게시물 상태로 맞춤
// (다시 분류·가비지로 옮기기 뒤에 — TOP 문서는 따로 있어서 그냥 두면 예전 '이슈' 표시가 남음)
export async function syncTopFlags(onlyIds = null) {
  const ref = db.doc(REF);
  const snap = await ref.get();
  const items = snap.data()?.items || [];
  const want = onlyIds ? new Set(onlyIds) : null;
  const ids = items.map((x) => x.id).filter((id) => !want || want.has(id));
  if (!ids.length) return 0;
  const posts = new Map();
  for (let i = 0; i < ids.length; i += 300) {
    const ss = await db.getAll(...ids.slice(i, i + 300).map((id) => db.doc(`posts/${id}`)));
    for (const s of ss) posts.set(s.id, s.exists ? s.data() : null);
  }
  let changed = 0;
  await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data()?.items || [];
    const next = [];
    for (const x of cur) {
      if (!posts.has(x.id)) { next.push(x); continue; }
      const p = posts.get(x.id);
      if (!p || p.manualGarbage || p.excluded || p.sameOf || (p.channel === "youtube" && (!p.fav || p.favOut))) { changed++; continue; }
      const iss = !!(p.isIssue || p.must);
      if (x.issue !== iss) changed++;
      next.push({ ...x, issue: iss });
    }
    if (changed) tx.set(ref, { items: next, at: new Date() });
  });
  return changed;
}

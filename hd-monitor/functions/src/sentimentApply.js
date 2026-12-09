// 성향 바꾸기 (담당자 지정 · AI 분석 공통): 게시물 + 일별 통계의 성향 건수 + 대시보드 실시간 피드를 한꺼번에
import { db, FieldValue } from "./db.js";
import { kstParts } from "./util.js";

// updates: [{ id, sentiment, by, reason }] · known: 이미 읽어 둔 게시물 (id → 데이터, 없으면 읽음)
export async function applySentiment(updates, known = new Map(), extra = {}) {
  if (!updates.length) return 0;
  const miss = updates.filter((u) => !known.has(u.id));
  if (miss.length) for (const s of await db.getAll(...miss.map((u) => db.doc(`posts/${u.id}`)))) if (s.exists) known.set(s.id, s.data());
  const batch = db.batch();
  const inc = {};
  const bump = (day, f, k, n) => { if (!k) return; ((inc[day] ||= {})[f] ||= {})[k] = (inc[day][f][k] || 0) + n; };
  const changed = new Map();
  for (const u of updates) {
    const p = known.get(u.id);
    if (!p) continue;
    batch.update(db.doc(`posts/${u.id}`), { sentiment: u.sentiment, sentimentBy: u.by, sentimentReason: u.reason || "", ...extra, ...(u.by === "manual" ? { sentimentAt: FieldValue.serverTimestamp() } : { analyzedAt: FieldValue.serverTimestamp() }) });
    if (u.sentiment !== p.sentiment && p.collectedAt) {
      const day = kstParts(p.collectedAt.toDate()).day;
      bump(day, "sent", p.sentiment, -1); bump(day, "sent", u.sentiment, 1);
      if (p.isIssue || p.must) { bump(day, "sentIssue", p.sentiment, -1); bump(day, "sentIssue", u.sentiment, 1); }
    }
    Object.assign(p, { sentiment: u.sentiment, sentimentBy: u.by, sentimentReason: u.reason || "" });
    changed.set(u.id, { s: u.sentiment, by: u.by });
  }
  // 성향 사전 자동 고도화용: 담당자·AI가 정한 성향을 정답으로 모음
  try {
    const { tallyLexLabels } = await import("./autotune.js");
    await tallyLexLabels(updates.filter((u) => u.by !== "rule" && known.get(u.id)).map((u) => { const p = known.get(u.id); return { text: `${p.title || ""} ${p.desc || ""}`, label: u.sentiment }; }));
  } catch {}
  for (const [day, fields] of Object.entries(inc)) {
    const data = {};
    // 더하고 빼서 0이 된 칸은 빼고, 빈 묶음({})은 아예 안 씀 — merge 로 빈 묶음을 쓰면 그날 성향 건수가 통째로 지워짐 (12/7 막대가 비던 문제)
    for (const [f, m] of Object.entries(fields)) { const o = {}; for (const [k, n] of Object.entries(m)) if (n) o[k] = FieldValue.increment(n); if (Object.keys(o).length) data[f] = o; }
    if (!Object.keys(data).length) continue;
    batch.set(db.doc(`stats/${day}`), data, { merge: true });
  }
  await batch.commit();
  await syncLive(changed);
  return changed.size;
}

// 실시간 피드에 올라 있는 글이면 그 성향도 바로 바꿈
export async function syncLive(changed) {
  if (!changed.size) return;
  const ref = db.doc("status/live");
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const items = s.exists ? s.data().items || [] : [];
    const issues = s.exists ? s.data().issues || [] : [];
    let hit = false;
    // 성향과 판정 주체(AI 분석 뱃지용)를 함께 · 예전 호출(id → 성향 글자)도 받음
    const upd = (it) => {
      if (!changed.has(it.id)) return it;
      const c = changed.get(it.id);
      const v = typeof c === "string" ? { s: c } : c;
      if (it.sentiment === v.s && (!v.by || it.sentimentBy === v.by)) return it;
      hit = true;
      return { ...it, sentiment: v.s, ...(v.by ? { sentimentBy: v.by } : {}) };
    };
    const next = items.map(upd);
    const nextIss = issues.map(upd);
    if (hit) tx.update(ref, { items: next, issues: nextIss });
  });
}

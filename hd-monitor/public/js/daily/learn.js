// 수정본 PPT 학습 (확장 ppt/app.js learnFromPpt · learnLayout · layoutPrefsFrom 그대로, 저장만 밖에서)
//  담당자 수정본(PptRead.read 결과)을 시스템 작성 때 기억해 둔 원본(pptSnapshots)과 비교해
//   ① 글자 칸: 고친 칸 → 학습 메모(pptLearned, 'AI 값 → 담당자 값') · 원본이 없는 글 → 확정 예시(pptExamples)
//   ② 이미지: 시스템이 넣은 그림(이름표 rpt-종류-번호)과 수정본의 같은 그림을 비교 → 배치 견본(layoutSamples)
//      → 같은 방향으로 여러 번 고친 것만 배치 규칙(layoutPrefs: 글자 캡처 크기·제목 크기·자르기·댓글 위아래)
//  입력·출력 모두 새 배열 (넣은 목록은 바꾸지 않음) → 웹에서는 전환 전까지 '미리 보기'로만, 전환 후에는 그대로 저장
export const CM = 360000;
export const PPT_LEARN_FIELDS = { title: "페이지 제목", code: "차종", spec: "제원", level: "불만 구분", progress: "경과", short: "요약표 내용", body: "본문 요약", reaction: "댓글 반응", duplicate: "신규/중복", region: "입고/운행지역", focus: "집중관리고객" };
const PPT_DIFF_FIELDS = ["title", "spec", "level", "progress", "body", "reaction", "short", "duplicate", "region", "focus"];
export const KIND_NAME = { header: "제목 캡처", body: "본문 캡처", comment: "댓글 캡처", image: "첨부 사진" };
// 확장 normUrl 그대로
export const normUrl = (u) => String(u || "").trim().replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^http:/, "https:").replace("://m.cafe.", "://cafe.").toLowerCase();
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

export function layoutPrefsFrom(samples) {
  const p = { crop: {}, n: samples.length };
  const toStack = samples.filter((s) => s.comments === "toStack").length;
  const toRow = samples.filter((s) => s.comments === "toRow").length;
  if (toStack >= 1 && toStack > toRow) p.stackComments = true;
  const recent = samples.slice(0, 30);
  const tr = recent.flatMap((s) => s.textScale || []);
  if (tr.length >= 3) { const m = median(tr); if (Math.abs(m - 1) >= 0.04) p.textScale = Math.max(0.8, Math.min(1.2, m)); }
  const hr = recent.map((s) => s.headerScale).filter((v) => v);
  if (hr.length >= 3) { const m = median(hr); if (Math.abs(m - 1) >= 0.04) p.headerScale = Math.max(0.8, Math.min(1.2, m)); }
  for (const kind of ["header", "image"]) {
    const cs = recent.flatMap((s) => (s.crops || []).filter((c) => c.kind === kind).map((c) => c.crop));
    if (cs.length < 3) continue;
    const c = {};
    for (const side of ["l", "t", "r", "b"]) { const cut = cs.filter((x) => x[side] > 0.02); c[side] = cut.length >= cs.length / 2 ? Math.min(0.3, median(cut.map((x) => x[side]))) : 0; }
    if (c.l || c.t || c.r || c.b) p.crop[kind] = c;
  }
  p.deleted = {};
  for (const s of recent) for (const k of s.deleted || []) p.deleted[k] = (p.deleted[k] || 0) + 1;
  return p;
}

// edited: PptRead.read 결과 · mem: { pptSnapshots, pptLearned, pptExamples, layoutSamples } (없으면 빈 목록)
// 돌려줌: { items: [{ no, title, url, orig, ch, layout: [notes], example }], pptLearned, pptExamples, layoutSamples, layoutPrefs, applied, diffs, examples }
export function learnFromPpt(edited, mem = {}) {
  const byKey = new Map();
  for (const s of [...(mem.pptSnapshots || [])].reverse()) for (const x of s.items || []) byKey.set(x.key, x); // 최신 원본 우선
  const t = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const learned = [...(mem.pptLearned || [])], exList = [...(mem.pptExamples || [])], samples = [...(mem.layoutSamples || [])];
  const items = [];
  const delta = { learned: [], examples: [], samples: [] }; // 이번 수정본에서 새로 생긴 것만 (확장이 자기 기록에 합칠 때 씀)
  let diffs = 0, examples = 0;
  for (const e of edited) {
    const key = normUrl(e.url);
    const orig = byKey.get(key);
    const item = { no: e.no, title: e.title, url: e.url, orig: !!orig, ch: {}, layout: [], example: false };
    items.push(item);
    if (orig) {
      for (const k of PPT_DIFF_FIELDS) { const a = t(orig.fields && orig.fields[k]); const b = t(e[k]); if (b && a !== b) item.ch[k] = [a, b]; }
      if (Object.keys(item.ch).length) {
        const i = learned.findIndex((x) => x.key === key); if (i >= 0) learned.splice(i, 1);
        learned.unshift({ key, at: Date.now(), cafe: orig.cafe || e.cafe, car: orig.car || e.code, title: orig.title || "", ch: item.ch, from: "PPT 수정본" });
        delta.learned.push(learned[0]);
        diffs++;
      }
    } else {
      const i = exList.findIndex((x) => x.key === key); if (i >= 0) exList.splice(i, 1);
      exList.unshift({ key, at: Date.now(), car: e.code, kind: e.kind, title: e.title, short: e.short, spec: e.spec, level: e.level, region: e.region, body: e.body, reaction: e.reaction });
      delta.examples.push(exList[0]);
      item.example = true; examples++;
    }
    // 이미지 배치 (확장 learnLayout 그대로)
    if (!orig || !orig.pics || !orig.pics.length || !e.pics) continue;
    const mine = new Map();
    for (const q of e.pics) { const m = String(q.name || "").match(/rpt-(header|body|comment|image)-(\d+)/); if (m) mine.set(`${m[1]}-${m[2]}`, q); }
    if (!mine.size) continue;
    const sample = { key, at: Date.now(), textScale: [], crops: [], deleted: [] };
    const notes = item.layout;
    for (const o of orig.pics) {
      const q = mine.get(`${o.kind}-${o.k}`);
      if (!q) { sample.deleted.push(o.kind); notes.push(`${KIND_NAME[o.kind]} 삭제`); continue; }
      const c = q.crop || { l: 0, t: 0, r: 0, b: 0 };
      const fullW = q.w / Math.max(0.05, 1 - c.l - c.r);
      const ratio = fullW / Math.max(1, o.w);
      if (o.kind === "body" || o.kind === "comment") sample.textScale.push(ratio);
      if (o.kind === "header") sample.headerScale = ratio;
      if (o.kind === "header" || o.kind === "image") sample.crops.push({ kind: o.kind, crop: c });
      if (Math.abs(ratio - 1) >= 0.04) notes.push(`${KIND_NAME[o.kind]} 크기 ${Math.round(ratio * 100)}%`);
      if (c.l + c.t + c.r + c.b > 0.02) notes.push(`${KIND_NAME[o.kind]} 자르기`);
      const moved = Math.hypot(q.x - o.x, q.y - o.y) / CM;
      if (moved >= 0.3 && Math.abs(ratio - 1) < 0.04) notes.push(`${KIND_NAME[o.kind]} 위치 ${moved.toFixed(1)}cm 이동`);
    }
    const oc = orig.pics.filter((p) => p.kind === "comment");
    const qc = oc.map((p) => mine.get(`comment-${p.k}`)).filter(Boolean);
    if (oc.length === 2 && qc.length === 2) {
      const row = (a, b) => Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2;
      const was = row(oc[0], oc[1]), now = row(qc[0], qc[1]);
      if (was && !now) { sample.comments = "toStack"; notes.push("댓글 좌우 → 위아래"); }
      else if (!was && now) { sample.comments = "toRow"; notes.push("댓글 위아래 → 좌우"); }
    }
    item.layout = [...new Set(notes)];
    const i = samples.findIndex((x) => x.key === sample.key); if (i >= 0) samples.splice(i, 1);
    samples.unshift(sample);
    delta.samples.push(sample);
  }
  const keep = samples.slice(0, 200);
  const prefs = layoutPrefsFrom(keep);
  const applied = [];
  if (prefs.stackComments) applied.push("댓글 2개는 여유 있으면 위아래");
  if (prefs.textScale) applied.push(`글자 캡처 크기 ${Math.round(prefs.textScale * 100)}%`);
  if (prefs.headerScale) applied.push(`제목 캡처 크기 ${Math.round(prefs.headerScale * 100)}%`);
  for (const [k, c] of Object.entries(prefs.crop)) applied.push(`${KIND_NAME[k]} 자르기(위 ${Math.round(c.t * 100)}%·아래 ${Math.round(c.b * 100)}%·왼 ${Math.round(c.l * 100)}%·오른 ${Math.round(c.r * 100)}%)`);
  return { items, diffs, examples, pptLearned: learned.slice(0, 150), pptExamples: exList.slice(0, 60), layoutSamples: keep, layoutPrefs: prefs, applied, delta };
}

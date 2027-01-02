// 온라인 오전 일일동향 · 명령 프롬프트 (담당자 요청 2027-01-02: 확장 '명령 프롬프트' 탭을 웹으로)
//  보기: 수집 PC 확장이 웹 보관함에 올려 둔 담당자 규칙 · 캡처 제외 문구 · 자동 학습 메모 · 추가 지시사항
//  고치기: 확장이 기록의 주인이라 웹 저장 대기열에 맡김 → 수집 PC 확장(1.10.204~)이 1분 안에 받아 적용
//  추가 지시사항은 '일일동향 설정'에서 고침 (같은 칸을 두 곳에서 고치지 않게)
import { esc, toast, busy } from "../ui.js";

const pad = (n) => String(n).padStart(2, "0");
const dtm = (t) => { if (!t) return ""; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const FIELD = { title: "페이지 제목", code: "차종", spec: "제원", level: "불만 구분", progress: "경과", short: "요약표 내용", body: "본문 요약", reaction: "댓글 반응", duplicate: "신규/중복", region: "지역", kind: "구분", car: "차종", summary: "주요 내용", highlight: "노란색", report: "보고 필요" };
const val = (v) => (typeof v === "boolean" ? (v ? "예" : "아니오") : String(v ?? "").slice(0, 60));

export async function render(root, store) {
  root.innerHTML = `<div class="card"><p class="hint">명령 프롬프트를 읽는 중…</p></div>`;
  const ed = store.isEditor();
  let data = null, pend = [];
  const del = []; // 지우기로 고른 것 (저장 누르면 한꺼번에)
  const get = (k) => store.be.dailyDbFile(`local/${k}.json`, `${k}.json`).then((b) => b.text()).then((t) => JSON.parse(t)).catch(() => null);

  async function load() {
    const [rules, ex, learned, pptL, pick, set, p] = await Promise.all([get("pptRules"), get("captureExcludes"), get("learned"), get("pptLearned"), get("pptPickLearned"),
      store.be.dailySettings({ op: "get" }).catch(() => null), store.be.dailyWebSave({ op: "pending" }).then((r) => r.saves || []).catch(() => [])]);
    const arr = (v) => (Array.isArray(v) ? v : []);
    data = { rules: arr(rules), ex: arr(ex), learned: arr(learned), pptL: arr(pptL), pick: arr(pick), custom: (set && set.settings && set.settings.customPrompt) || "" };
    pend = p.filter((m) => m.rules);
    draw();
  }
  const isDel = (kind, at) => del.some((d) => d.kind === kind && d.at === at);
  const delBtn = (kind, x, text) => (ed && x && x.at ? `<button class="btn sm ghost danger" data-del="${kind}" data-at="${x.at}" data-text="${esc(String(text).slice(0, 120))}">${isDel(kind, x.at) ? "↩ 되살리기" : "🗑 삭제"}</button>` : "");
  const row = (kind, x, html, text) => `<div class="pm-item${isDel(kind, x.at) ? " off" : ""}"><span class="hint">${dtm(x.at)}</span><span class="pm-t">${html}</span>${delBtn(kind, x, text)}</div>`;

  function draw() {
    const d = data;
    const learnHtml = [
      ...d.pptL.map((x) => row("pptLearned", x, `📊 PPT [${esc(x.cafe || "")}] ${esc(x.car || "")}: ${Object.entries(x.ch || {}).map(([k, v]) => `${FIELD[k] || esc(k)} "${esc(val(Array.isArray(v) ? v[0] : ""))}" → "${esc(val(Array.isArray(v) ? v[1] : v))}"`).join(" · ")}`, `PPT ${x.car || ""}`)),
      ...d.pick.map((x) => row("pptPick", x, `🖼 PPT 선택 [${esc(x.cafe || "")}] ${esc(x.car || "")}: ${x.comments ? `댓글 ${(x.comments.mine || []).length}개 고름` : ""}${x.images ? ` · 사진 ${x.images.count}장` : ""}`, `PPT 선택 ${x.car || ""}`)),
      ...d.learned.map((x) => row("learned", x, x.type === "delete" ? `🗑 [${esc(x.community || "")}] 「${esc(x.title || "")}」 → 보고서에서 뺌` : `✏️ [${esc(x.community || "")}] 「${esc(x.title || "")}」 → ${Object.entries(x.ch || {}).map(([k, v]) => `${FIELD[k] || esc(k)} "${esc(val(Array.isArray(v) ? v[0] : ""))}" → "${esc(val(Array.isArray(v) ? v[1] : v))}"`).join(" · ")}`, x.title || "")),
    ];
    root.innerHTML = `
      <div class="page-head"><div><h1><span class="wk-ico">🧠</span>명령 프롬프트</h1>
        <p>AI 가 수집 판정·보고 필요 고르기·PPT 문구를 쓸 때 지키는 담당자 규칙과, 담당자가 고친 사례로 쌓인 학습 메모예요. 고치면 수집 PC 가 1분 안에 받아 다음 작업부터 반영해요 (확장 1.10.204~).</p></div>
        <div class="actions"><button class="btn" id="pmReload">↻ 다시 읽기</button></div></div>
      ${pend.length ? `<div class="card cl-note">⏳ 수집 PC 에 넘기는 중인 변경 ${pend.length}건 — 1분쯤 뒤 다시 읽으면 반영돼 있어요</div>` : ""}
      <div class="card"><h3>📝 추가 지시사항 <a class="btn sm ghost" href="#/dset" style="margin-left:8px">⚙ 일일동향 설정에서 고치기</a></h3>
        ${d.custom ? `<pre class="pm-pre">${esc(d.custom)}</pre>` : `<p class="hint">없음</p>`}</div>
      <div class="card"><h3>📌 담당자 규칙 <span class="sub">규칙 ${d.rules.length}개 · 캡처 제외 문구 ${d.ex.length}줄</span></h3>
        <p class="hint" style="margin:4px 0 8px">PPT 미리보기 카드 '✍ 수정 요청'에서 저장했거나 직접 적은 규칙이에요. 다음 작성부터 AI 가 반드시 지켜요.</p>
        ${ed ? `<div class="pm-add"><select class="input" id="pmKind"><option value="rule">📌 규칙</option><option value="exclude">✂ 본문 캡처 제외 문구</option></select>
          <textarea class="input" id="pmText" rows="2" placeholder="예) 아이오닉9(ME1) 테일게이트 글은 '전동 테일게이트 작동 불량'으로 쓴다 / (캡처 제외) 카페 안내문 한 줄을 그대로"></textarea>
          <button class="btn primary" id="pmAdd">＋ 추가</button></div>` : ""}
        <div class="pm-list">${d.rules.map((x) => row("rule", x, `📌 ${esc(x.rule || "")} <span class="hint">(요청: ${esc(x.request || "")}${x.car ? ` · ${esc(x.car)}` : ""})</span>`, x.rule || "")).join("")}
          ${d.ex.map((x) => row("exclude", typeof x === "object" ? x : { text: x }, `✂ 본문 캡처 제외: "${esc(x.text || x)}"`, x.text || x)).join("")}
          ${!d.rules.length && !d.ex.length ? `<p class="hint">아직 없어요</p>` : ""}</div></div>
      <div class="card"><h3>🎓 자동 학습 메모 <span class="sub">수집 ${d.learned.length}건 · PPT ${d.pptL.length}건 · 댓글·사진 선택 ${d.pick.length}건</span>
        ${ed && learnHtml.length ? `<button class="btn sm ghost danger" id="pmClear" style="margin-left:8px">🗑 학습 메모 모두 지우기</button>` : ""}</h3>
        <p class="hint" style="margin:4px 0 8px">결과 표·PPT 미리보기에서 담당자가 고친 사례예요. 다음 판정·작성 때 AI 가 같은 실수를 하지 않게 참고해요. <b>고칠 때마다 자동으로 쌓이고</b> 이 화면은 1분마다 새로 읽어요.</p>
        <div class="pm-list pm-scroll">${learnHtml.join("") || `<p class="hint">아직 없어요</p>`}</div></div>
      ${ed ? `<div class="ds-bar"><button class="btn primary" id="pmSave" ${del.length ? "" : "disabled"}>💾 저장 (수집 PC 로 보내기)</button><span class="hint">${del.length ? `지울 것 ${del.length}개 — 저장해야 수집 PC 에 가요` : "바뀐 것 없음"}</span></div>` : ""}`;
  }
  const send = async (rules) => { await store.be.dailyWebSave({ op: "commit", id: (await store.be.dailyWebSave({ op: "begin" })).id, meta: { date: new Date().toISOString().slice(0, 10), rules } }); };
  root.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#pmReload")) { root.innerHTML = `<div class="card"><p class="hint">다시 읽는 중…</p></div>`; load(); return; }
    const d = t.closest("[data-del]");
    if (d) { const kind = d.dataset.del, at = Number(d.dataset.at); const i = del.findIndex((x) => x.kind === kind && x.at === at); if (i >= 0) del.splice(i, 1); else del.push({ kind, at, text: d.dataset.text }); const sy = window.scrollY; draw(); window.scrollTo(0, sy); return; }
    const a = t.closest("#pmAdd");
    if (a) {
      const text = root.querySelector("#pmText").value.trim(), kind = root.querySelector("#pmKind").value;
      if (!text) return root.querySelector("#pmText").focus();
      busy(a, async () => { try { await send({ add: [{ kind, text }], del: [] }); toast("추가했어요 — 수집 PC 가 1분 안에 받아 다음 작업부터 반영해요", "ok"); await load(); } catch (err) { toast(err.message, "err"); } });
      return;
    }
    const s = t.closest("#pmSave");
    if (s) { busy(s, async () => { try { await send({ add: [], del: del.splice(0) }); toast("저장했어요 — 수집 PC 가 1분 안에 지워요", "ok"); await load(); } catch (err) { toast(err.message, "err"); } }); return; }
    const c = t.closest("#pmClear");
    if (c) {
      if (!confirm("자동 학습 메모(수집·PPT·댓글·사진 선택)를 모두 지울까요?\n(다음 판정·작성부터 담당자 수정 사례가 빠져요 · 담당자 규칙은 그대로)")) return;
      busy(c, async () => { try { await send({ add: [], del: [], clearLearned: true }); toast("모두 지우기를 보냈어요 — 수집 PC 가 1분 안에 지워요", "ok"); await load(); } catch (err) { toast(err.message, "err"); } });
    }
  });
  await load();
  // 자동 학습은 수집 PC 에서 계속 쌓이니 1분마다 다시 읽음 (지울 것을 고르거나 규칙을 적는 중이면 건너뜀)
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); const tx = root.querySelector("#pmText"); if (del.length || (tx && tx.value.trim()) || document.hidden) return; load().catch(() => {}); }, 60e3);
  return { cleanup: () => clearInterval(timer) };
}

// 설정 (관리자): 키워드 그룹 · 카테고리 · 관심 동호회/유튜브 · 커뮤니티 게시판 · 성향 사전 · 수집/알림 · API 키 · 수집 현황
import { isStrongSug, isBadLog, badLogCount, ackStatus, statusState, h, esc, toast, busy, tabsIndicator, confirmBox, CH, CH_ORDER, SENT, sentBadge, fmtTime, fmtNum, XLS_ICON, chIcon } from "../ui.js";
import { exportCafes, exportYoutubeList } from "../excel.js";
import { parseRules, compileGroups, collectQueries } from "../shared/keywords.js";
import { guideHtml, bindGuide } from "../install.js";
import { buildContext, classify } from "../shared/classify.js";

const TABS = [
  ["keywords", "🔑 키워드"], ["categories", "🗂 카테고리"], ["cafes", "☕ 관심 동호회"], ["youtube", "▶️ 관심 유튜브"],
  ["boards", "🚗 커뮤니티 게시판"], ["lexicon", "🎭 성향 사전"], ["favsearch", "⭐ 즐겨찾는 검색어"], ["collect", "⚙️ 수집·알림·AI"], ["keys", "🔐 API 키"], ["status", "🛰 수집 현황"], ["install", "📲 바로가기 안내"],
];
const ROLES = { target: "현대차 관련 기본어", issue: "이슈 키워드", other: "참고(분류 안 함)", exclude: "제외어", noalert: "카톡 발송 제외어" };
const uid = () => Math.random().toString(36).slice(2, 8);

export async function render(root, store, { arg }) {
  let tab = TABS.some((t) => t[0] === arg) ? arg : "keywords";
  let draft = structuredClone(store.settings);
  const dirty = new Set();

  root.classList.add("set-view");
  root.innerHTML = `
    <div class="page-head"><div><h1>설정</h1><p>바꾼 내용은 다음 수집(5분 이내)부터 적용됩니다. 키워드·카테고리·관심 채널을 저장하면 최근 31일 글도 서버가 자동으로 다시 분류합니다.</p></div></div>
    <div class="tabs" id="tabs">${TABS.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? "on" : ""}">${l}${k === "status" ? `<span class="tab-alert" id="statusAlert" hidden></span>` : ""}</button>`).join("")}</div>
    <div id="pane"></div>
    <div class="savebar" id="savebar"><span class="hint" id="dirtyTxt"></span><button class="btn" id="discard">되돌리기</button><button class="btn primary" id="save">💾 저장</button></div>`;
  const $q = (s) => root.querySelector(s);
  const tabs = $q("#tabs");
  requestAnimationFrame(() => tabsIndicator(tabs));
  // '키워드' 탭에 강추 표시 (자동 고도화 기록에 '삭제 강추'가 있으면 반짝)
  const setKwTabHot = (n) => {
    const b = tabs.querySelector('button[data-t="keywords"]');
    if (!b) return;
    let t = b.querySelector(".tab-hot");
    if (!n) { t?.remove(); b.classList.remove("hot"); return; }
    if (!t) { t = document.createElement("span"); t.className = "tab-hot"; b.append(t); }
    t.textContent = `🔥${n}`; t.title = `성향 사전 삭제 강추 ${n}건 — 아래 '자동 고도화 기록'에서 확인`;
    b.classList.add("hot");
  };
  if (store.hotCount) setKwTabHot(store.hotCount);
  tabs.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    tab = b.dataset.t;
    if (tab === "status") setTimeout(() => markStatus(), 0);
    tabs.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    tabsIndicator(tabs);
    history.replaceState(null, "", `#/settings/${tab}`);
    draw();
  };
  const mark = (key) => {
    dirty.add(key);
    $q("#savebar").classList.add("on");
    $q("#dirtyTxt").textContent = `저장하지 않은 변경: ${[...dirty].map((k) => ({ watch: "감시", autoTune: "자동 고도화", keywordGroups: "키워드", categories: "카테고리", favCafes: "관심 동호회", favYoutube: "관심 유튜브", watchYoutube: "수집 전용 유튜브", favSearches: "즐겨찾는 검색어", boards: "게시판", lexicon: "성향 사전", collect: "수집", alert: "알림", ai: "AI", instagram: "인스타그램" }[k] || k)).join(", ")}`;
  };
  $q("#discard").onclick = () => { draft = structuredClone(store.settings); dirty.clear(); $q("#savebar").classList.remove("on"); draw(); };
  $q("#save").onclick = (e) => busy(e.currentTarget, async () => {
    const patch = {};
    if (dirty.has("favSearches")) draft.favSearches = (draft.favSearches || []).map((c) => ({ name: String(c.name || "").trim(), q1: String(c.q1 || "").trim(), q2: String(c.q2 || "").trim(), q3: String(c.q3 || "").trim() })).filter((c) => c.q1 || c.q2 || c.q3);
    for (const k of dirty) patch[k] = draft[k];
    try {
      const tracked = ["keywordGroups", "categories", "favCafes", "favYoutube", "lexicon"].some((k) => dirty.has(k));
      // 키워드·카테고리·관심 채널·성향 사전: 서버가 바뀌기 전 값을 '설정 변경 기록'에 남기며 저장
      const r = tracked ? await store.be.saveSettingsTracked(patch) : (await store.be.saveSettings(patch, store.me?.name || store.me?.email || ""), {});
      Object.assign(store.settings, patch);
      dirty.clear();
      $q("#savebar").classList.remove("on");
      if (r?.needRe) {
        // 저장한 뒤 최근 31일 글을 자동으로 다시 분류 (기다리지 않고 뒤에서 · 끝나면 알림)
        toast("저장했습니다 · 최근 31일 글을 자동으로 다시 분류하는 중… (1~3분)", undefined, 5000);
        store.be.reclassify(31).then((x) => toast(`오늘 글 다시 분류 끝: ${fmtNum(x.scanned)}건 확인, ${fmtNum(x.changed)}건 바뀜${x.queued ? ` · 지난 ${x.queued}일은 몇 분 안에 차례로 다시 분류돼요` : ""}`, undefined, 6000)).catch((err) => toast(`다시 분류 실패: ${err.message}`, "err", 6000));
      } else toast("저장했습니다");
    } catch (err) { toast(err.message, "err", 6000); }
  });

  function draw() {
    const pane = $q("#pane");
    pane.innerHTML = "";
    const v = h(`<div class="view"></div>`);
    pane.append(v);
    ({ keywords, categories, cafes, youtube, boards, lexicon, favsearch, collect, keys, status, install })[tab](v);
  }

  // ── 즐겨찾는 검색어: 이름 + 1차·2차·3차 검색어 → 게시물 화면 검색창 옆 버튼으로 바로 검색 (모든 사용자 공용) ──
  function favsearch(v) {
    if (!Array.isArray(draft.favSearches)) draft.favSearches = [];
    const draw2 = () => {
      const list = draft.favSearches;
      v.innerHTML = `<div class="card"><h3>⭐ 즐겨찾는 검색어 <span class="sub">${list.length}개</span></h3>
        <p class="hint">여기서 만든 검색어는 게시물 화면 검색창 옆에 이 순서대로 버튼으로 나옵니다. 버튼을 누르면 1차 → 2차(1차 결과 안에서) → 3차 검색이 한 번에 채워져 바로 검색돼요. 검색어 쓰는 법은 검색창과 같아요 (쉼표 = 하나라도 · 띄어쓰기 = 모두 포함 · -단어 = 제외).</p>
        <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>#</th><th>즐겨찾는 검색어명</th><th>1차 검색어</th><th>2차 검색어</th><th>3차 검색어</th><th class="fl-act">순서</th><th class="fl-act">삭제</th></tr></thead><tbody>
        ${list.map((c, i) => `<tr data-i="${i}"><td class="hint">${i + 1}</td>
          <td><input class="input" data-f="name" value="${esc(c.name || "")}" placeholder="예: 블루핸즈 불만"></td>
          <td><input class="input" data-f="q1" value="${esc(c.q1 || "")}" placeholder="예: 블루핸즈, 하이테크센터"></td>
          <td><input class="input" data-f="q2" value="${esc(c.q2 || "")}" placeholder="(선택) 예: 불친절, 황당"></td>
          <td><input class="input" data-f="q3" value="${esc(c.q3 || "")}" placeholder="(선택) 예: -광고"></td>
          <td class="fl-act" style="white-space:nowrap"><button class="btn sm" data-mv="-1" ${i ? "" : "disabled"} title="위로">▲</button> <button class="btn sm" data-mv="1" ${i < list.length - 1 ? "" : "disabled"} title="아래로">▼</button></td>
          <td class="fl-act"><button class="btn sm fl-del" data-del title="이 줄 삭제 (저장해야 반영)"><span class="fl-bin">🗑</span>삭제</button></td></tr>`).join("")}</tbody></table></div>
        <button class="btn" id="addFs" style="margin-top:10px">＋ 추가</button></div>`;
      v.querySelector("#addFs").onclick = () => { list.push({ name: "", q1: "", q2: "", q3: "" }); mark("favSearches"); draw2(); v.querySelector(`tr[data-i="${list.length - 1}"] input`)?.focus(); };
    };
    draw2();
    v.addEventListener("input", (e) => {
      const tr = e.target.closest("tr[data-i]");
      if (!tr || !e.target.dataset.f) return;
      draft.favSearches[+tr.dataset.i][e.target.dataset.f] = e.target.value;
      mark("favSearches");
    });
    v.addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-i]");
      if (!tr) return;
      const i = +tr.dataset.i, list = draft.favSearches;
      const mv = e.target.closest("[data-mv]");
      if (mv) { const j = i + +mv.dataset.mv; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; mark("favSearches"); draw2(); return; }
      if (e.target.closest("[data-del]")) { list.splice(i, 1); mark("favSearches"); draw2(); }
    });
  }

  // ── 바로가기 만드는 법 (윈도우·맥·아이폰·안드로이드) ──
  function install(v) {
    v.innerHTML = `<div class="card"><h3><span class="h3t"><span>📲</span><span><span class="nw">바탕화면 · 홈 화면</span> <span class="nw">바로가기 만드는 법</span></span></span> <span class="sub">처음 접속한 기기는 한 번 물어봐요 · 내 알림 · 정보에서도 만들 수 있어요</span></h3>${guideHtml()}</div>`;
    bindGuide(v);
  }

  // ── 키워드 ──
  function keywords(v) {
    const ctxOf = () => buildContext(draft);
    v.innerHTML = `
      <div class="card" style="margin-bottom:14px"><h3>🧪 키워드 시험해 보기 <span class="sub">제목을 넣으면 어떻게 분류되는지 바로 보여 줍니다 (저장 전 설정 기준)</span></h3>
        <div class="tester"><div class="frow"><select class="input" id="tch">${CH_ORDER.map((c) => `<option value="${c}">${CH[c].name}</option>`).join("")}</select>
        <input class="input" id="tt" style="flex:1" placeholder="예) 팰리세이드 2열 전동시트 끼임 사고 무섭네요" value="현대차 아이오닉5 ICCU 결함 무상수리 확대"></div><div class="res" id="tres"></div></div></div>
      <div class="dash-grid" style="margin-bottom:14px">
        <div class="card span-6"><h3>🤖 키워드 자동 고도화 <span class="sub">매일 아침 6:40 · 신차명·코드명 · 성향 사전 · 담당자 판단(가비지 제외·이동·성향 지정) 학습</span></h3>
          <div class="flags" style="margin-bottom:10px;display:flex;gap:16px;flex-wrap:wrap;align-items:center">
            <label class="toggle-row"><span class="switch"><input type="checkbox" id="atOn" ${draft.autoTune?.on !== false ? "checked" : ""}><span></span></span>자동 고도화</label>
            <label class="toggle-row" title="담당자가 고친 성향·AI 재분석 결과로 단순비난·부정·긍정 사전 단어를 자동 추가 · 삭제 추천"><span class="switch"><input type="checkbox" id="atLex" ${draft.autoTune?.lexOn !== false ? "checked" : ""}><span></span></span>성향 사전도</label>
            <label class="toggle-row" title="담당자가 '가비지에서 제외'한 글에서 이슈어를, '가비지로 이동'한 글에서 예외어를 배움"><span class="switch"><input type="checkbox" id="atManual" ${draft.autoTune?.manualOn !== false ? "checked" : ""}><span></span></span>담당자 판단 학습</label>
            <label class="toggle-row" title="키워드를 추가·삭제·추천하면 관리자 카톡으로 알림"><span class="switch"><input type="checkbox" id="atKakao" ${draft.autoTune?.kakao !== false ? "checked" : ""}><span></span></span>바뀌면 카톡 알림</label>
            <button class="btn sm" id="atRun">지금 실행</button><span class="hint" id="atLast" style="font-size:11.5px"></span>
          </div>
          <div class="kwlog" id="kwlog"><div class="skeleton" style="height:80px"></div></div></div>
        <div class="card span-6 fill-card"><h3>🕘 설정 변경 기록 <span class="sub">키워드·카테고리·관심 채널·성향 사전 · 바뀌기 전으로 되돌리기</span></h3>
          <div class="fill-box"><div class="kwlog" id="shist"><div class="skeleton" style="height:80px"></div></div></div></div>
      </div>
      <div class="hint" style="margin-bottom:10px">문법: <b>+</b> 또는 <b>,</b> 또는 줄바꿈 = 또는 · <b>*</b> = 그리고 (예: <code>팰리세이드*끼임</code>) · <b>!</b> = 이 단어 있으면 제외 (예: <code>급발진*!감정</code>) · <b>~</b> = 20글자 안에 붙어 있을 때 (예: <code>차량~화재</code>) · 띄어쓰기·대소문자는 무시하고 비교 · <span id="qcount"></span></div>
      <div class="form-grid" id="groups" style="grid-template-columns:repeat(auto-fill,minmax(min(420px,100%),1fr))"></div>
      <div style="margin-top:14px"><button class="btn" id="addG">＋ 키워드 그룹 추가</button> <button class="btn ghost" id="resetG">↺ 기본값으로</button></div>`;
    // ── 자동 고도화 기록 · 설정 변경 기록 ──
    // 어디에 바꿨는지: 현대차 기본어 · 성향 사전 · 학습된 이슈어 · 그룹 예외어
    const kwWhere = (e) => {
      const g = String(e.group || "");
      if (g.startsWith("lexicon:")) return `성향 사전 · ${{ abuse: "단순비난", negative: "부정", positive: "긍정" }[g.split(":")[1]] || ""}`;
      if (g === "learned") return "학습된 이슈어 (가비지에서 제외한 글)";
      if (g.startsWith("except:")) return `${(draft.keywordGroups || []).find((x) => x.id === e.gid)?.name || e.gid} 예외어 (가비지로 내린 글)`;
      return "현대차 기본어";
    };
    const ACT = { add: ["➕ 추가", "b-info"], remove: ["➖ 삭제", "b-warn"], suggest_remove: ["💡 삭제 추천", "b-neu"] };
    // 성향 사전 기록: 성향 이름을 성향 색으로 (긍정 파랑 · 부정 빨강 · 단순비난 노랑)
    const LEXC = { abuse: ["단순비난", "b-abuse"], negative: ["부정", "b-neg"], positive: ["긍정", "b-pos"] };
    const whereBadge = (e) => {
      const g = String(e.group || "");
      const lx = g.startsWith("lexicon:") ? LEXC[g.split(":")[1]] : null;
      return lx ? `<span class="badge ${lx[1]}">성향 사전 · ${lx[0]}</span>` : `<span class="badge b-neu">${esc(kwWhere(e))}</span>`;
    };
    // 강력 추천 (적용·되돌림 전): 공용 판단 isStrongSug
    const strongSug = (e) => isStrongSug(e);
    const SXC = { "단순비난": "abuse", "부정": "neg", "긍정": "pos", "중립": "neu" };
    const tintSent = (t) => String(t).split(/('(?:단순비난|부정|긍정|중립)')/).map((x, i) => (i % 2 ? `<b class="sx sx-${SXC[x.slice(1, -1)]}">${esc(x)}</b>` : esc(x))).join("");
    const drawKw = async () => {
      const el = v.querySelector("#kwlog");
      try {
        const list = await store.be.listKwLog();
        el.innerHTML = list.length ? list.map((e) => `<div class="kl-row${strongSug(e) ? " kl-strong" : ""}">
          <div class="kl-top"><span class="badge ${ACT[e.action]?.[1] || "b-neu"}">${ACT[e.action]?.[0] || esc(e.action)}</span><b>${esc(e.word)}</b>${whereBadge(e)}<span class="hint">${esc(fmtTime(e.at, true))}</span>
            <span class="kl-act">${e.undone ? `<span class="hint">되돌림${e.undoneBy ? ` · ${esc(e.undoneBy)}` : ""}</span>` : e.applied ? `<span class="hint">적용함${e.appliedBy ? ` · ${esc(e.appliedBy)}` : ""}</span>`
              : e.action === "suggest_remove" ? `${strongSug(e) ? `<span class="kl-hot" title="담당자·AI가 정한 성향과 이 사전 단어가 거의 늘 어긋납니다 — 빼는 것을 강력히 추천">🔥 강추! 👉🏻</span>` : ""}<button class="btn sm${strongSug(e) ? " primary kl-hot-btn" : ""}" data-kl="${esc(e.id)}" data-op="apply">삭제 적용</button>` : `<button class="btn sm ghost" data-kl="${esc(e.id)}" data-op="undo">↩ 되돌리기</button>`}</span></div>
          <div class="hint">${tintSent(e.reason || "")}</div>
          ${(e.samples || []).length ? `<div class="kl-sm">${e.samples.map((t) => `<div>· ${esc(t)}</div>`).join("")}</div>` : ""}</div>`).join("")
          : `<div class="hint">아직 자동으로 바꾼 키워드가 없습니다. 새 차명·코드명이 여러 매체에서 반복되면 여기에 기록됩니다.</div>`;
        // 강추 건수 → 왼쪽 메뉴 '설정' 표시 · 탭 표시 갱신 / 메뉴의 '강추'를 눌러 들어왔으면 그 카드로 내려가 반짝
        const hot = list.filter(strongSug).length;
        document.dispatchEvent(new CustomEvent("hdmon-hot", { detail: hot }));
        setKwTabHot(hot);
        let go = false; try { go = sessionStorage.getItem("hdmon-hot-go") === "1"; sessionStorage.removeItem("hdmon-hot-go"); } catch {}
        if (hot && go) { const r = el.querySelector(".kl-strong"); r?.scrollIntoView({ behavior: "smooth", block: "center" }); el.closest(".card")?.classList.add("kl-spot"); setTimeout(() => el.closest(".card")?.classList.remove("kl-spot"), 4200); }
      } catch (err) { el.innerHTML = `<div class="hint err">${esc(err.message)}</div>`; }
    };
    const drawHist = async () => {
      const el = v.querySelector("#shist");
      try {
        const list = await store.be.listSettingsHistory();
        el.innerHTML = list.length ? list.map((h, i) => `<div class="kl-row">
          <div class="kl-top"><b>${esc((h.names || []).join(" · ") || "설정")}</b><span class="hint">${esc(fmtTime(h.at, true))}${h.by ? ` · ${esc(h.by)}` : ""}</span>
            <span class="kl-act">${h.restoredAt ? `<span class="hint">되돌림 · ${esc(h.restoredBy || "")}</span>` : `<button class="btn sm ghost" data-rs="${esc(h.id)}" title="이 변경이 있기 전 상태로">↩ 이 변경 전으로</button>`}</span></div>
          ${(h.diff || []).length ? `<div class="kl-sm">${h.diff.map((t) => `<div>${esc(t)}</div>`).join("")}</div>` : ""}</div>`).join("")
          : `<div class="hint">아직 기록이 없습니다. 키워드·카테고리·관심 채널을 저장하면 바뀌기 전 상태가 여기에 남습니다.</div>`;
      } catch (err) { el.innerHTML = `<div class="hint err">${esc(err.message)}</div>`; }
    };
    // 최종 실행 일시 (매일 아침 자동 실행 · '지금 실행' 모두)
    const drawLast = () => {
      const t = store.status?.autoTune;
      const el = v.querySelector("#atLast");
      if (el) el.textContent = t?.at ? `최종 업데이트 ${fmtTime(t.at, true)} · 추가 ${t.added || 0} · 삭제 ${t.removed || 0} · 추천 ${t.suggested || 0}` : "아직 실행 전 (매일 아침 6:40 자동 실행)";
    };
    drawLast();
    const onSt = (e) => { if (e.type === "status") drawLast(); };
    store.listeners?.add?.(onSt);
    drawKw(); drawHist();
    v.querySelector("#atOn").onchange = (e) => { draft.autoTune = { ...(draft.autoTune || {}), on: e.target.checked }; mark("autoTune"); };
    v.querySelector("#atLex").onchange = (e) => { draft.autoTune = { ...(draft.autoTune || {}), lexOn: e.target.checked }; mark("autoTune"); };
    v.querySelector("#atManual").onchange = (e) => { draft.autoTune = { ...(draft.autoTune || {}), manualOn: e.target.checked }; mark("autoTune"); };
    v.querySelector("#atKakao").onchange = (e) => { draft.autoTune = { ...(draft.autoTune || {}), kakao: e.target.checked }; mark("autoTune"); };
    v.querySelector("#atRun").onclick = (e) => busy(e.currentTarget, async () => {
      try { const r = await store.be.autoTuneRun(); toast((r.log || [])[0] || "실행했습니다", undefined, 5000); drawKw(); drawHist(); setTimeout(drawLast, 1500); } catch (err) { toast(err.message, "err", 6000); }
    });
    v.addEventListener("click", async (e) => {
      const k = e.target.closest("[data-kl]");
      const r = e.target.closest("[data-rs]");
      if (k) {
        const op = k.dataset.op;
        if (!(await confirmBox(op === "apply" ? "이 단어를 키워드에서 지울까요?" : "이 자동 변경을 되돌릴까요? (되돌린 단어는 다시 자동으로 넣지 않습니다)", op === "apply" ? "삭제" : "되돌리기", op === "apply"))) return;
        busy(k, async () => { try { await store.be.autoTuneAct(k.dataset.kl, op); toast(`${op === "apply" ? "지웠습니다" : "되돌렸습니다"} · 오늘 글은 바로 다시 분류했고, 지난 30일은 몇 분 안에 차례로 다시 분류돼요`, undefined, 6000); drawKw(); drawHist(); } catch (err) { toast(err.message, "err", 6000); } });
      }
      if (r) {
        if (!(await confirmBox("이 변경이 있기 전 상태로 되돌릴까요? (그 뒤에 바꾼 같은 항목도 함께 되돌아갑니다)", "되돌리기", true))) return;
        busy(r, async () => { try { await store.be.restoreSettings(r.dataset.rs); toast("되돌렸습니다 · 오늘 글은 바로 다시 분류했고, 지난 30일은 몇 분 안에 차례로 다시 분류돼요", undefined, 6000); drawHist(); } catch (err) { toast(err.message, "err", 6000); } });
      }
    });
    const test = () => {
      const t = v.querySelector("#tt").value;
      const c = classify({ channel: v.querySelector("#tch").value, title: t, desc: "", sourceId: "" }, ctxOf());
      const names = Object.fromEntries((draft.categories || []).map((x) => [x.id, x.name]));
      v.querySelector("#tres").innerHTML = !c ? `<span class="badge b-abuse">제외어에 걸려 저장 안 함</span>`
        : `${sentBadge(c.sentiment)} ${c.isIssue ? `<span class="badge b-warn">이슈</span>` : `<span class="badge b-neu">가비지</span>`} ${c.alert ? `<span class="badge b-info">🔔 카톡 알림</span>` : ""}${c.noAlert ? `<span class="badge b-neu">🔕 카톡 발송 제외: ${esc(c.noAlert.join(", "))}</span>` : ""}
          ${c.targets.map((k) => `<span class="badge b-kw">현대차: ${esc(k)}</span>`).join("")} ${c.kw.map((k) => `<span class="badge b-kw">#${esc(k)}</span>`).join("")}
          <span class="hint">→ 카테고리: ${c.cats.map((x) => esc(names[x] || x)).join(", ")}</span>`;
      v.querySelector("#qcount").textContent = `수집 검색어 ${collectQueries(compileGroups(draft)).length}개`;
    };
    v.querySelector("#tt").oninput = test;
    v.querySelector("#tch").onchange = test;
    const box = v.querySelector("#groups");
    const drawGroups = () => {
      box.innerHTML = draft.keywordGroups.map((g, i) => `
        <div class="card group-card${g.role === "noalert" ? " g-noalert" : ""}" data-i="${i}" style="animation:rise .5s ${i * 40}ms var(--ease) both">
          <div class="gh"><input class="input" data-f="name" value="${esc(g.name)}">
            <select class="input" data-f="role">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${g.role === k ? "selected" : ""}>${l}</option>`).join("")}</select>
            <button class="btn sm ghost danger" data-del title="그룹 삭제">✕</button></div>
          <div class="flags">
            ${g.role === "noalert" ? `<span class="hint">이 단어가 제목·내용에 있으면 글은 그대로 저장·분류하고 <b>카톡 알림만</b> 보내지 않습니다</span>` : g.role === "exclude" ? `<span class="hint">이 단어가 있으면 글을 저장하지 않습니다 (뉴스·관심 채널·관심 동호회·자동차 커뮤니티는 예외)</span>` : `<label class="toggle-row" title="이 그룹의 단어로 네이버 검색을 해서 글을 모읍니다"><span class="switch"><input type="checkbox" data-f="collect" ${g.collect ? "checked" : ""}><span></span></span>수집 검색어</label>`}
            ${g.role === "issue" ? `<label class="toggle-row"><span class="switch"><input type="checkbox" data-f="alert" ${g.alert ? "checked" : ""}><span></span></span>카톡 알림</label>
            <label class="toggle-row" title="현대차 관련 기본어가 함께 있을 때만 걸림"><span class="switch"><input type="checkbox" data-f="requireTarget" ${g.requireTarget ? "checked" : ""}><span></span></span>현대차 단어 필요</label>
            <label class="toggle-row" title="이슈어가 현대차 단어(차종명 등)와 이 글자 수 안에 붙어 있을 때만 걸림 · 0 = 상관없음">현대차 단어 가까이 <input class="input g-num" type="number" min="0" max="200" data-f="nearTarget" value="${Number(g.nearTarget) || 0}">글자</label>
            <label class="toggle-row" title="사고·화재처럼 차종이 안 나오는 글에 '차종미상' 표시 (현대차 차종이 나오면 차량 이야기로 인정)"><span class="switch"><input type="checkbox" data-f="unknownModel" ${g.unknownModel ? "checked" : ""}><span></span></span>차종미상 표시</label>
            ${g.unknownModel ? `<label class="toggle-row" title="끄면 현대차 단어가 있는 글만 카톡"><span class="switch"><input type="checkbox" data-f="alertNoTarget" ${g.alertNoTarget ? "checked" : ""}><span></span></span>차종미상도 카톡${Array.isArray(g.alertNoTarget) ? ` (${g.alertNoTarget.map((c) => CH[c]?.name || c).join("·")}만)` : ""}</label>` : ""}` : ""}
          </div>
          ${g.role === "issue" ? `<div class="g-chs"><span class="hint">적용 채널</span>${CH_ORDER.map((c) => `<button type="button" class="chip sm ${(g.channels || []).includes(c) ? "on" : ""}" data-gch="${c}">${esc(CH[c].name)}</button>`).join("")}<span class="hint">${(g.channels || []).length ? "고른 채널에만" : "안 고르면 모든 채널"}</span></div>` : ""}
          <textarea class="input" data-f="rules" rows="6">${esc(g.rules)}</textarea>
          <span class="kw-count">${parseRules(g.rules).length}개 규칙</span>
          ${g.role === "issue" ? `<div class="g-ctx">
            <label><span class="hint">필수 문맥어 <i>· 이 중 하나는 함께 있어야 (비우면 상관없음)</i></span><textarea class="input" data-f="context" rows="2" placeholder="예: 차량 + 운전자 + 주차장">${esc(g.context || "")}</textarea></label>
            <label><span class="hint">예외 문맥어 <i>· 하나라도 있으면 이 그룹은 안 걸림 → 가비지</i></span><textarea class="input" data-f="except" rows="2" placeholder="예: 감정 + 멘탈 + 보험료">${esc(g.except || "")}</textarea></label>
          </div>` : ""}
        </div>`).join("");
    };
    drawGroups();
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-gch]");
      const c = b?.closest("[data-i]");
      if (!b || !c) return;
      const g = draft.keywordGroups[+c.dataset.i];
      const set = new Set(g.channels || []);
      set.has(b.dataset.gch) ? set.delete(b.dataset.gch) : set.add(b.dataset.gch);
      g.channels = CH_ORDER.filter((x) => set.has(x));
      if (!g.channels.length) delete g.channels;
      mark("keywordGroups"); drawGroups(); test();
    });
    box.addEventListener("input", (e) => {
      const c = e.target.closest("[data-i]");
      const f = e.target.dataset.f;
      if (!c || !f) return;
      const g = draft.keywordGroups[+c.dataset.i];
      g[f] = e.target.type === "checkbox" ? e.target.checked : e.target.type === "number" ? Math.max(0, Math.min(200, Number(e.target.value) || 0)) : e.target.value;
      if (f === "role") { g.issue = g.role === "issue"; drawGroups(); }
      if (f === "unknownModel") drawGroups();
      if (f === "rules") c.querySelector(".kw-count").textContent = `${parseRules(g.rules).length}개 규칙`;
      mark("keywordGroups");
      test();
    });
    box.addEventListener("click", async (e) => {
      if (!e.target.closest("[data-del]")) return;
      const i = +e.target.closest("[data-i]").dataset.i;
      if (!(await confirmBox(`'${draft.keywordGroups[i].name}' 그룹을 지울까요?`, "삭제", true))) return;
      draft.keywordGroups.splice(i, 1);
      mark("keywordGroups"); drawGroups(); test();
    });
    v.querySelector("#addG").onclick = () => { draft.keywordGroups.push({ id: `g${uid()}`, name: "새 키워드 그룹", role: "issue", collect: false, issue: true, alert: false, requireTarget: true, rules: "" }); mark("keywordGroups"); drawGroups(); };
    v.querySelector("#resetG").onclick = async () => { if (await confirmBox("키워드 그룹을 처음 기본값으로 되돌릴까요?")) { await store.be.resetSettings("keywordGroups"); toast("기본값으로 되돌렸습니다"); draft.keywordGroups = structuredClone((await store.be.getSettings()).keywordGroups); drawGroups(); test(); } };
    test();
  }

  // ── 카테고리 ──
  function categories(v) {
    const draw2 = () => {
      const cats = draft.categories;
      v.innerHTML = `<div class="card"><h3>카테고리 <span class="sub">사이드바 순서대로 · 하위 카테고리는 상위를 고르세요</span></h3>
        <div class="le-wrap" style="overflow-x:auto"><table class="tbl ct-tbl"><thead><tr><th></th><th>이름</th><th>상위</th><th>채널</th><th>조건</th><th>관심 목록만</th><th></th></tr></thead><tbody>
        ${cats.map((c, i) => `<tr data-i="${i}"><td class="ct-mv" style="white-space:nowrap"><button class="btn sm ghost" data-up>▲</button><button class="btn sm ghost" data-down>▼</button></td>
          <td class="ct-name"><input class="input" data-f="name" value="${esc(c.name)}" placeholder="이름"></td>
          <td class="ct-par" data-l="상위"><select class="input" data-f="parent"><option value="">(없음)</option>${cats.filter((x) => x.id !== c.id && !x.parent).map((x) => `<option value="${esc(x.id)}" ${c.parent === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></td>
          <td class="ct-ch" data-l="채널"><div class="chips">${["*", ...CH_ORDER].map((ch) => `<button class="chip ${c.channels.includes(ch) ? "on" : ""}" data-ch="${ch}" style="height:26px;padding:0 9px">${ch === "*" ? "모두" : CH[ch].name}</button>`).join("")}</div></td>
          <td class="ct-fl" data-l="조건"><select class="input" data-f="filter"><option value="all" ${c.filter === "all" ? "selected" : ""}>모든 글</option><option value="issue" ${c.filter === "issue" ? "selected" : ""}>이슈 글</option><option value="garbage" ${c.filter === "garbage" ? "selected" : ""}>가비지</option></select></td>
          <td class="ct-fav" data-l="관심 목록만"><select class="input" data-f="fav"><option value="">아니오</option><option value="cafe" ${c.fav === "cafe" ? "selected" : ""}>관심 동호회</option><option value="youtube" ${c.fav === "youtube" ? "selected" : ""}>관심 유튜브</option></select></td>
          <td class="ct-del">${c.id === "all" ? "" : `<button class="btn sm ghost danger" data-del title="삭제 (저장해야 반영)">✕</button>`}</td></tr>`).join("")}
        </tbody></table></div><div style="margin-top:12px"><button class="btn" id="addC">＋ 카테고리 추가</button> <button class="btn ghost" id="resetC">↺ 기본값으로</button></div></div>`;
      v.querySelector("#addC").onclick = () => { draft.categories.splice(draft.categories.length - 1, 0, { id: `c${uid()}`, name: "새 카테고리", parent: null, channels: ["*"], filter: "issue", fav: null }); mark("categories"); draw2(); };
      v.querySelector("#resetC").onclick = async () => { if (await confirmBox("카테고리를 기본값으로 되돌릴까요?")) { await store.be.resetSettings("categories"); draft.categories = structuredClone((await store.be.getSettings()).categories); draw2(); } };
    };
    draw2();
    v.addEventListener("input", (e) => {
      const tr = e.target.closest("tr[data-i]");
      if (!tr || !e.target.dataset.f) return;
      const c = draft.categories[+tr.dataset.i];
      c[e.target.dataset.f] = e.target.value || null;
      if (e.target.dataset.f === "name") c.name = e.target.value;
      mark("categories");
    });
    v.addEventListener("click", async (e) => {
      const tr = e.target.closest("tr[data-i]");
      if (!tr) return;
      const i = +tr.dataset.i;
      const cats = draft.categories;
      const chip = e.target.closest("[data-ch]");
      if (chip) {
        const ch = chip.dataset.ch;
        let s = new Set(cats[i].channels);
        if (ch === "*") s = new Set(["*"]);
        else { s.delete("*"); s.has(ch) ? s.delete(ch) : s.add(ch); if (!s.size) s.add("*"); }
        cats[i].channels = [...s];
      } else if (e.target.closest("[data-up]") && i > 0) [cats[i - 1], cats[i]] = [cats[i], cats[i - 1]];
      else if (e.target.closest("[data-down]") && i < cats.length - 1) [cats[i + 1], cats[i]] = [cats[i], cats[i + 1]];
      else if (e.target.closest("[data-del]")) { if (!(await confirmBox(`'${cats[i].name}' 카테고리를 지울까요?`, "삭제", true))) return; cats.splice(i, 1); }
      else return;
      mark("categories"); draw2();
    });
  }

  // ── 관심 동호회 / 유튜브 (표 + 붙여넣기) ──
  function listEditor(v, key, { title, idLabel, flag, flagLabel, flagHint, flag2, flag2Label, flag2Hint, link }) {
    const drawL = () => {
      const list = draft[key];
      v.innerHTML = `<div class="dash-grid"><div class="card span-8"><h3>${title} <span class="sub">${list.length}곳</span><button class="xls-dl" id="xlsL" title="목록 엑셀로 내려받기 (저장 안 한 변경 포함)">${XLS_ICON}</button></h3>
        <div class="le-wrap" style="overflow-x:auto;max-height:640px"><table class="tbl le-tbl ${flag2 ? "le-2" : ""}"><thead><tr><th>#</th><th>이름</th><th>${idLabel}</th><th title="${esc(flagHint)}">${flagLabel}</th>${flag2 ? `<th title="${esc(flag2Hint)}">${flag2Label}</th>` : ""}<th class="fl-act">바로가기</th><th class="fl-act">삭제</th></tr></thead><tbody>
        ${list.map((c, i) => `<tr data-i="${i}"><td class="hint le-n">${i + 1}</td><td class="le-name"><input class="input" data-f="name" value="${esc(c.name)}" placeholder="이름"></td><td class="le-id" data-l="${esc(idLabel)}"><input class="input" data-f="id" value="${esc(c.id)}" placeholder="${esc(idLabel)}"></td>
          <td class="le-f" data-l="${esc(flagLabel)}"><label class="switch"><input type="checkbox" data-f="${flag}" ${c[flag] ? "checked" : ""}><span></span></label></td>
          ${flag2 ? `<td class="le-f2" data-l="${esc(flag2Label)}"><label class="switch"><input type="checkbox" data-f="${flag2}" ${c[flag2] ? "checked" : ""}><span></span></label></td>` : ""}
          <td class="fl-act le-op"><a class="fl-open" href="${esc(link(c.id))}" target="_blank" rel="noopener" title="${esc(c.name || c.id)} 새 창으로 열기">${chIcon(key === "favCafes" ? "cafe" : "youtube", true)}<span class="fl-arr">↗</span></a></td><td class="fl-act le-del"><button class="btn sm fl-del" data-del title="이 줄 삭제 (저장해야 반영)"><span class="fl-bin">🗑</span>삭제</button></td></tr>`).join("")}</tbody></table></div>
        <button class="btn" id="addL" style="margin-top:10px">＋ 추가</button></div>
        <div class="card span-4"><h3>📋 한꺼번에 넣기</h3><p class="hint">한 줄에 <b>이름:${idLabel}</b> 형식으로 붙여 넣으세요. 같은 ${idLabel}는 이름만 바뀝니다.</p>
        <textarea class="input" id="bulkTxt" rows="12" placeholder="LX3 클럽:gamewinds"></textarea><div class="frow" style="margin-top:8px"><button class="btn" id="bulkAdd">추가</button><button class="btn ghost" id="bulkReplace">📝 목록 전체 바꾸기</button></div>
        <p class="hint" style="margin-top:12px">${flagHint}</p></div></div>`;
      v.querySelector("#xlsL").onclick = () => (key === "favCafes" ? exportCafes : exportYoutubeList)(draft[key]);
      v.querySelector("#addL").onclick = () => { draft[key].push({ name: "", id: "", [flag]: false }); mark(key); drawL(); };
      const parse = () => v.querySelector("#bulkTxt").value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.lastIndexOf(":"); return i > 0 ? { name: l.slice(0, i).trim(), id: l.slice(i + 1).trim(), [flag]: false } : null; }).filter((x) => x && x.id);
      v.querySelector("#bulkAdd").onclick = () => {
        const add = parse();
        for (const a of add) { const ex = draft[key].find((c) => c.id.toLowerCase() === a.id.toLowerCase()); ex ? (ex.name = a.name) : draft[key].push(a); }
        mark(key); drawL(); toast(`${add.length}개 반영`);
      };
      v.querySelector("#bulkReplace").onclick = async () => { const add = parse(); if (!add.length) return; if (await confirmBox(`목록을 ${add.length}개로 바꿀까요?`)) { draft[key] = add; mark(key); drawL(); } };
    };
    drawL();
    v.addEventListener("input", (e) => {
      const tr = e.target.closest("tr[data-i]");
      if (!tr || !e.target.dataset.f) return;
      const c = draft[key][+tr.dataset.i];
      c[e.target.dataset.f] = e.target.type === "checkbox" ? e.target.checked : e.target.value.trim();
      mark(key);
    });
    v.addEventListener("click", (e) => {
      if (!e.target.closest("[data-del]")) return;
      draft[key].splice(+e.target.closest("tr").dataset.i, 1);
      mark(key); drawL();
    });
  }
  const cafes = (v) => listEditor(v, "favCafes", { title: "☕ 관심 동호회 (네이버 카페)", idLabel: "카페 주소 ID", flag: "joined", flagLabel: "가입됨", flagHint: "우리 계정이 가입한 카페인지 표시합니다 (엑셀 특이사항에 '가입됨'으로 적힘). 카페 글에는 모두 '🔍 검색' 뱃지가 붙어, 제목을 눌러도 글이 안 보이면 뱃지로 네이버 검색 결과에서 열어 볼 수 있어요.", link: (id) => `https://cafe.naver.com/${id}` });
  const youtubeFav = (v) => listEditor(v, "favYoutube", { title: "▶️ 관심 유튜브 채널", idLabel: "채널 ID", flag: "must", flagLabel: "필수 수집", flagHint: "필수 수집을 켠 채널(예: 인싸케이)은 키워드와 관계없이 모든 새 영상을 수집하고 카톡 알림도 보냅니다. 채널 ID 는 UC 로 시작하는 24자입니다. '카톡 안 보냄'을 켠 채널(예: 한문철TV)은 영상은 그대로 수집·분류하고 카톡 알림만 보내지 않습니다.", flag2: "noAlert", flag2Label: "카톡 안 보냄", flag2Hint: "켜면 이 채널 영상은 카톡 알림을 보내지 않음 (수집·분류는 그대로)", link: (id) => `https://www.youtube.com/channel/${id}` });
  // 수집 전용 유튜브 채널 (관심 아님): 검색에 잘 안 걸리는 채널(예: 압권)의 새 영상을 RSS로 빠짐없이 확인 — 이슈 판단·알림은 일반 유튜브와 같음
  const youtube = (v) => {
    if (!Array.isArray(draft.watchYoutube)) draft.watchYoutube = [];
    v.innerHTML = `<div id="ytFav"></div><div id="ytWatch" style="margin-top:18px"></div>`;
    youtubeFav(v.querySelector("#ytFav"));
    listEditor(v.querySelector("#ytWatch"), "watchYoutube", { title: "📡 수집 전용 유튜브 채널 <span class=\"sub\">관심 아님</span>", idLabel: "채널 ID", flag: "noAlert", flagLabel: "카톡 안 보냄", flagHint: "관심 유튜브는 아니지만 현대차 이슈를 자주 다루는 채널(예: 압권)을 넣으면, 유튜브 검색에 안 걸려도 새 영상을 빠짐없이 확인합니다(RSS · 할당량 안 씀). 이슈 판단·목록은 '유튜브 (전체)'와 같고 관심 유튜브 목록·통계에는 들어가지 않습니다. 카톡은 '유튜브는 관심 유튜브만 알림'이 켜져 있으면 가지 않습니다.", link: (id) => `https://www.youtube.com/channel/${id}` });
  };

  function boards(v) {
    const drawB = () => {
      v.innerHTML = `<div class="card"><h3>🚗 자동차 커뮤니티 게시판 <span class="sub">보배드림 · 클리앙 · 뽐뿌 게시판 목록 주소 · 5분마다 1~2쪽 확인</span></h3>
        <table class="tbl le-tbl le-bd"><thead><tr><th>이름</th><th>게시판 목록 주소</th><th></th></tr></thead><tbody>
        ${draft.boards.map((b, i) => `<tr data-i="${i}"><td class="le-name" style="width:220px"><input class="input" data-f="name" value="${esc(b.name)}" placeholder="이름"></td><td class="le-id" data-l="주소"><input class="input" data-f="url" value="${esc(b.url)}" placeholder="게시판 목록 주소"></td><td class="le-del"><button class="btn sm ghost danger" data-del title="이 줄 삭제 (저장해야 반영)">✕</button></td></tr>`).join("")}
        </tbody></table><button class="btn" id="addB" style="margin-top:10px">＋ 게시판 추가</button>
        <p class="hint">제목에 현대차 관련어나 이슈 키워드가 있는 글만 저장합니다. 지원: bobaedream.co.kr/list?code=… · clien.net/service/board/… · ppomppu.co.kr/zboard/zboard.php?id=…</p></div>`;
      v.querySelector("#addB").onclick = () => { draft.boards.push({ name: "", url: "" }); mark("boards"); drawB(); };
    };
    drawB();
    v.addEventListener("input", (e) => { const tr = e.target.closest("tr[data-i]"); if (!tr) return; draft.boards[+tr.dataset.i][e.target.dataset.f] = e.target.value.trim(); mark("boards"); });
    v.addEventListener("click", (e) => { if (!e.target.closest("[data-del]")) return; draft.boards.splice(+e.target.closest("tr").dataset.i, 1); mark("boards"); drawB(); });
  }

  function lexicon(v) {
    v.innerHTML = `<div class="hint" style="margin-bottom:10px">수집할 때 붙는 기본 성향입니다. 욕·비아냥 단어만 있고 구체적인 문제 단어가 없으면 '단순비난', 부정 단어가 더 많으면 '부정', 긍정 단어가 더 많으면 '긍정'. 더 정확한 판단은 목록에서 'AI 성향 재분석'을 쓰세요.<br>🤖 <b>자동 고도화</b>: 담당자가 고친 성향·AI 재분석 결과를 모아 매일 아침 새 단어를 자동으로 넣고, 자꾸 어긋나는 단어는 삭제 추천합니다. 기록·되돌리기는 <a href="#/settings/keywords">키워드 탭</a>에 있습니다.</div>
      <div class="form-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr))">${[["abuse", "단순비난"], ["negative", "부정"], ["positive", "긍정"]].map(([k, l]) => `
      <div class="card"><h3>${sentBadge(k === "negative" ? "neg" : k === "positive" ? "pos" : "abuse")} ${l} 단어</h3><textarea class="input" data-k="${k}" rows="12" style="width:100%">${esc(draft.lexicon[k])}</textarea></div>`).join("")}</div>`;
    v.addEventListener("input", (e) => { if (e.target.dataset.k) { draft.lexicon[e.target.dataset.k] = e.target.value; mark("lexicon"); } });
  }

  function collect(v) {
    const c = draft.collect;
    const qn = collectQueries(compileGroups(draft)).length;
    const srcN = Object.values(c.naver).filter(Boolean).length;
    v.innerHTML = `<div class="dash-grid">
      <div class="card span-6"><h3>📡 수집</h3><div style="display:flex;flex-direction:column;gap:12px">
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="enabled" ${c.enabled ? "checked" : ""}><span></span></span><b>자동 수집 (5분마다)</b></label>
        <div class="frow"><span class="lbl">네이버</span>${[["news", "뉴스"], ["blog", "블로그"], ["cafe", "카페글"]].map(([k, l]) => `<label class="toggle-row"><span class="switch"><input type="checkbox" data-n="${k}" ${c.naver[k] ? "checked" : ""}><span></span></span>${l}</label>`).join("")}</div>
        <div class="field">설치 없이 서버만으로 (네이버·뽐뿌가 서버 접속을 막아 공식 경로로 대신)</div>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="googleNews" ${c.googleNews !== false ? "checked" : ""}><span></span></span>언론: Google 뉴스 RSS (5분마다 검색어 ${c.googleNewsPerTick ?? 20}개씩)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="daumBlog" ${c.daumBlog !== false ? "checked" : ""}><span></span></span>블로그: 다음(카카오) 블로그 검색 (카카오 REST API 키 사용)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="naverServerCafe" ${c.naverServerCafe !== false ? "checked" : ""}><span></span></span>네이버 카페: 서버가 아주 천천히 검색 (5분마다 ${c.naverServerCafePerTick ?? 6}번 · 막히면 자동으로 쉼)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="ppomppuRss" ${c.ppomppuRss !== false ? "checked" : ""}><span></span></span>뽐뿌: 게시판 RSS (10분마다)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="naverByExtension" ${c.naverByExtension !== false ? "checked" : ""}><span></span></span><b>네이버 검색(카페 포함)은 크롬 수집 도우미가</b> — 선택 사항, 설치한 PC가 있을 때만 (끄면 서버가 시도하지만 네이버가 막음)</label>
        <label class="field">수집 도우미가 5분마다 하는 네이버 검색 수 (12 = 시간당 144회 · 너무 크면 네이버가 잠시 막을 수 있음)<input class="input" type="number" min="3" max="30" data-c="extNaverPerRun" value="${c.extNaverPerRun ?? 12}"></label>
        <label class="field">(서버가 시도할 때) 네이버 검색 화면 읽기 — 5분마다 읽을 검색 수 (API 키가 없을 때 · 너무 크면 네이버가 잠시 막을 수 있음)<input class="input" type="number" min="6" max="80" data-c="naverWebPerTick" value="${c.naverWebPerTick ?? 36}"></label>
        <label class="field">(API 키를 넣은 경우) 네이버 API 하루 사용량 (앱 1개당, 최대 25,000)<input class="input" type="number" data-c="naverDailyBudget" value="${c.naverDailyBudget}"></label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="youtubeRss" ${c.youtubeRss ? "checked" : ""}><span></span></span>관심 유튜브 새 영상 (RSS · 무료 · 10분마다)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="youtubeSearch" ${c.youtubeSearch ? "checked" : ""}><span></span></span>유튜브 전체 검색 (YouTube API)</label>
        <label class="field">YouTube 검색 하루 몫 (검색 1회 = 100 · 프로젝트 검색 한도가 하루 100번이라 최대 10,000 · 기본 8,000 = 80번)<input class="input" type="number" data-c="youtubeDailyUnits" value="${c.youtubeDailyUnits}"></label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-c="community" ${c.community ? "checked" : ""}><span></span></span>자동차 커뮤니티 게시판</label>
        <label class="field">언론 유사 기사 묶기 기준 (0.8 = 80%)<input class="input" type="number" step="0.05" min="0.5" max="1" data-c="newsDupThreshold" value="${c.newsDupThreshold}"></label>
        <label class="field">🗑 가비지 보관 기간 (이 기간이 지난 가비지 글은 매일 새벽 자동 삭제 · 일별 가비지 건수 통계는 남음)
          <select class="input" data-c="garbageRetentionDays">${[[30, "1개월"], [90, "3개월 (기본)"], [180, "6개월"], [365, "1년"], [0, "지우지 않음"]].map(([d, l]) => `<option value="${d}" ${Number(c.garbageRetentionDays ?? 90) === d ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <p class="hint" style="margin-top:-6px">⭐ 중요 표시나 📝 메모를 단 가비지 글은 지우지 않습니다.</p>
        <div class="card" style="background:var(--panel-2);box-shadow:none"><b>⏱ 예상 수집 주기</b><div class="hint" id="est"></div></div>
      </div></div>
      <div class="card span-6"><h3>🔔 카카오톡 알림</h3><div style="display:flex;flex-direction:column;gap:12px">
        <label class="field">알림 제목 유사도 기준 (이 이상 비슷하면 대표 1건만)<input class="input" type="number" step="0.05" min="0.5" max="1" data-a="dupThreshold" value="${draft.alert.dupThreshold}"></label>
        <div class="hint" style="margin:6px 0 2px"><b>🛡 감시 (15분마다)</b></div>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-w="spike" ${draft.watch?.spike !== false ? "checked" : ""}><span></span></span><b>이슈 급증 알림</b> — <b>현대차·제네시스 차종(또는 브랜드)이 확실한 품질·안전 이슈</b>(화재·급발진·돌진·끼임·리콜·결함·시동꺼짐·에어백·제동 등)가 최근 2시간에 평소의 4배 이상(6건 이상 · 매체 3곳 이상)이면 카톡·화면 알림 (같은 차종은 12시간에 한 번 · 차종 모르는 사고·역주행·신차 소식은 제외)</label>
        <div class="frow" style="align-items:center;gap:8px;margin:2px 0 6px"><span class="hint">급증 알림음 (화면을 열어 둔 PC에서)</span>
          <select class="input" id="wSound" style="width:auto;height:30px">${[["siren", "🚨 사이렌"], ["beep", "🔔 경고음 (띵-똥-띵)"], ["off", "🔕 소리 끄기"]].map(([k, l]) => `<option value="${k}" ${(draft.watch?.sound || "siren") === k ? "selected" : ""}>${l}</option>`).join("")}</select>
          <button type="button" class="btn sm" id="wSoundTest">▶ 미리 듣기</button></div>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-w="health" ${draft.watch?.health !== false ? "checked" : ""}><span></span></span><b>수집 멈춤 감시</b> — 서버 수집 30분 · 언론 3시간 · 동호회·블로그 6시간 · 유튜브·커뮤니티 8시간 동안 새 글이 없으면 관리자에게 카톡 (새벽 1~7시는 채널 감시 쉼 · 다시 들어오면 '정상' 카톡)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-w="ext" ${draft.watch?.ext !== false ? "checked" : ""}><span></span></span><b>PC 수집 도우미 감시</b> — 1시간 동안 보고가 없으면 관리자에게 카톡 (PC를 끄는 시간이 길면 꺼 두세요)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-a="requireTarget" ${draft.alert.requireTarget !== false ? "checked" : ""}><span></span></span><b>현대차 관련 기본어</b>가 있는 글만 알림 (관심 채널·동호회 이름 포함 · 일반 차량 사고·타사 글은 목록에만 저장)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-fav="cafe" ${draft.alert.favOnly?.cafe !== false ? "checked" : ""}><span></span></span>동호회는 <b>관심 동호회</b> 글만 알림</label>
        <label class="toggle-row" title="끄면 정비·품질 불만 같은 동호회 이슈 글도 카톡으로 보냄"><span class="switch"><input type="checkbox" data-acc="cafe" ${draft.alert.accidentOnly?.cafe !== false ? "checked" : ""}><span></span></span>동호회는 <b>사고·사건 이슈</b>만 알림 (화재·급발진·돌진·시동꺼짐·끼임·부상·충돌·브레이크 고장 등 · 단순 정비·품질 불만은 목록에만)</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-fav="youtube" ${draft.alert.favOnly?.youtube !== false ? "checked" : ""}><span></span></span>유튜브는 <b>관심 유튜브</b> 영상만 알림</label>
        <label class="field">알림 보내지 않을 제목 단어 (가입인사·등업 신청 등 · 글은 목록에 그대로 저장)<textarea class="input" data-a="excludeTitle" rows="3">${esc(draft.alert.excludeTitle ?? "")}</textarea></label>
        <label class="field">유사 알림을 막는 시간 (시간)<input class="input" type="number" data-a="dupHours" value="${draft.alert.dupHours}"></label>
        <label class="field">한 번 수집에 한 사람에게 보낼 최대 알림 (넘으면 요약 1통)<input class="input" type="number" data-a="maxPerRun" value="${draft.alert.maxPerRun}"></label>
        <p class="hint">어떤 키워드에 알림을 보낼지는 '키워드' 탭의 그룹별 <b>카톡 알림</b> 스위치로 정합니다. 받는 사람은 각자 '내 알림'에서 카카오톡을 연결합니다.</p>
      </div>
      <h3 style="margin-top:20px">🤖 AI 성향 분석</h3><div style="display:flex;flex-direction:column;gap:12px">
        <label class="field">Gemini 모델 (먼저 사용 · 무료 한도)<input class="input" data-ai="geminiModel" value="${esc(draft.ai.geminiModel)}"></label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" data-ai="claudeFallback" ${draft.ai.claudeFallback === true ? "checked" : ""}><span></span></span>Gemini 한도 초과·오류 시 <b>Claude</b> 로 이어서 분석 (유료 · 기본 꺼짐)</label>
        <label class="field">Claude 모델 (위 스위치를 켰을 때만 사용)<input class="input" data-ai="claudeModel" value="${esc(draft.ai.claudeModel)}"></label>
        <label class="field">Claude 생각 깊이 (low 가 가장 빠르고 저렴)<select class="input" data-ai="claudeEffort">${["low", "medium", "high"].map((x) => `<option ${draft.ai.claudeEffort === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <div class="field">이슈 글 자동 AI 성향 분석 채널 (가비지 제외 · Gemini 무료 한도 먼저 · 한도가 차면 (Claude 이어 쓰기가 꺼져 있으면) 규칙 성향으로 두었다가 나중에 다시 판정 · 지난 31일 글도 20분마다 조금씩)</div>
        <div class="chips" id="autoCh">${CH_ORDER.map((ch) => `<button class="chip ${(draft.ai.autoChannels?.length ? draft.ai.autoChannels : CH_ORDER).includes(ch) ? "on" : ""}" data-ch="${ch}">${CH[ch].name}</button>`).join("")}</div>
        <label class="field">Gemini 하루 최대 요청 수 (무료 한도 20회면 18 · 요청 1번에 글 100건 → 하루 약 1,800건 · 한국 오후 5시 초기화 · 다 쓰면 가벼운 모델(flash-lite) 몫 18회를 이어서 써서 하루 최대 약 3,600건)<input class="input" type="number" data-ai="geminiDailyMax" value="${esc(draft.ai.geminiDailyMax ?? 18)}"></label>
        <p class="hint">Claude 이어 쓰기를 켜면 새 글 자동 판정과 '선택한 글 AI 분석' 버튼에서 Gemini 가 막혔을 때 Claude 를 써요 (지난 31일 글 다시 판정은 늘 Gemini 무료 한도로만). 끄면 Claude 는 전혀 쓰지 않아요. 담당자가 성향을 직접 고치면 그 사례가 AI 판정 기준 예시로 들어가요.</p>
      </div></div></div>`;
    const est = () => {
      const calls = qn * Object.values(c.naver).filter(Boolean).length;
      const perTick = store._naverKeys ? Math.max(10, Math.floor((c.naverDailyBudget * store._naverKeys) / 288)) : Math.max(6, Number(c.naverWebPerTick) || 36);
      const cycle = Math.ceil(calls / perTick) * 5;
      v.querySelector("#est").innerHTML = `검색어 ${qn}개 × 네이버 ${Object.values(c.naver).filter(Boolean).length}곳 = ${fmtNum(calls)}회 / 5분마다 ${fmtNum(perTick)}회 → 모든 검색어를 한 바퀴 도는 데 약 <b>${cycle}분</b> ${store._naverKeys ? `(네이버 API 앱 ${store._naverKeys}개 기준)` : "(네이버 검색 화면 읽기 기준 · 검색어를 줄이면 빨라짐)"}<br>유튜브 관심 채널 10분마다 · 커뮤니티 5분마다`;
    };
    void srcN;
    est();
    v.querySelector("#autoCh").addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      const s = new Set(draft.ai.autoChannels?.length ? draft.ai.autoChannels : CH_ORDER);
      s.has(b.dataset.ch) ? s.delete(b.dataset.ch) : s.add(b.dataset.ch);
      draft.ai.autoChannels = [...s];
      b.classList.toggle("on");
      mark("ai");
    });
    v.querySelector("#wSoundTest").onclick = () => window.__playSpikeSound?.(v.querySelector("#wSound").value);
    v.addEventListener("input", (e) => {
      const t = e.target;
      const val = t.type === "checkbox" ? t.checked : t.type === "number" || t.dataset.c === "garbageRetentionDays" ? Number(t.value) : t.value;
      if (t.dataset.c) { c[t.dataset.c] = val; mark("collect"); }
      if (t.dataset.n) { c.naver[t.dataset.n] = val; mark("collect"); }
      if (t.dataset.a) { draft.alert[t.dataset.a] = val; mark("alert"); }
      if (t.dataset.acc) { draft.alert.accidentOnly = { cafe: true, ...(draft.alert.accidentOnly || {}), [t.dataset.acc]: t.checked }; mark("alert"); }
      if (t.dataset.fav) { draft.alert.favOnly = { cafe: true, youtube: true, ...(draft.alert.favOnly || {}), [t.dataset.fav]: t.checked }; mark("alert"); }
      if (t.dataset.ai) { draft.ai[t.dataset.ai] = val; mark("ai"); }
      if (t.dataset.w) { draft.watch = { ...(draft.watch || {}), [t.dataset.w]: t.checked }; mark("watch"); }
      if (t.id === "wSound") { draft.watch = { ...(draft.watch || {}), sound: t.value }; mark("watch"); }
      est();
    });
  }

  async function keys(v) {
    const origin = location.origin;
    v.innerHTML = `<div class="card" style="margin-bottom:14px"><h3>🔐 API 키 <span class="sub">서버 전용 저장소에 보관 · 화면에서는 다시 볼 수 없고 '설정됨'만 표시</span></h3><div id="ks" class="chips"><span class="skeleton" style="width:300px;height:26px"></span></div></div>
      <div class="dash-grid">
        <div class="card span-6"><h3>네이버 검색 API <span class="badge b-info">선택</span></h3><p class="hint"><b>넣지 않아도 됩니다.</b> 키가 없으면 네이버 검색 결과 화면(뉴스·블로그·카페)을 직접 읽어 모읍니다. 예전에 만든 앱에 '검색' API 가 있는 경우에만 넣으세요. developers.naver.com → Application → 애플리케이션 등록 → 사용 API '검색' → Client ID · Client Secret. <b>앱을 여러 개</b> 만들어 줄마다 넣으면 수집이 그만큼 빨라집니다 (앱당 하루 25,000회 무료).</p>
          <textarea class="input" id="naverKeys" rows="4" style="width:100%" placeholder="ClientID:ClientSecret&#10;ClientID2:ClientSecret2"></textarea></div>
        <div class="card span-6"><h3>YouTube Data API</h3><p class="hint">Google Cloud 콘솔(linesquare--monitor) → API 및 서비스 → 사용자 인증 정보 → API 키 만들기 → API 제한사항 'YouTube Data API v3'. 하루 할당량은 키가 아니라 프로젝트 단위라 기존 유튜브 모니터링 시스템과 나눠 씁니다.</p>
          <textarea class="input" id="youtubeKeys" rows="2" style="width:100%" placeholder="AIza..."></textarea></div>
        <div class="card span-6"><h3>Google Gemini (AI 1순위)</h3><p class="hint">aistudio.google.com → Get API key</p><input class="input" id="geminiKey" style="width:100%" placeholder="AI Studio에서 받은 API 키 붙여넣기"></div>
        <div class="card span-6"><h3>Google Gemini 유료 키 <span class="badge b-info">선택</span></h3><p class="hint">결제가 연결된 프로젝트(예: HD Exhibition · Tier 1)의 API 키. 사고 알림 AI 확인·사진 차종 대조가 <b>무료 한도를 넘었을 때만</b> 이 키로 다시 불러요 (하루 상한 50회).</p><input class="input" id="geminiPaidKey" style="width:100%" placeholder="결제 연결된 프로젝트의 API 키"></div>
        <div class="card span-6"><h3>Claude API (AI 2순위)</h3><p class="hint">platform.claude.com → API Keys</p><input class="input" id="claudeKey" style="width:100%" placeholder="sk-ant-..."></div>
        <div class="card span-12"><h3>카카오톡 (나에게 보내기 · 무료)</h3>
          <ol class="hint" style="line-height:1.9;margin:0 0 12px;padding-left:18px">
            <li>developers.kakao.com → 내 애플리케이션 → 앱 만들기 (예: 현대차 이슈 알림)</li>
            <li>[앱 키] REST API 키 복사 · [보안] 클라이언트 시크릿 코드 생성(사용함)</li>
            <li>[카카오 로그인] 사용 설정 ON · Redirect URI 에 <code id="redir">${esc(origin)}/kakao.html</code> <button class="btn sm" id="copyR">복사</button> 등록</li>
            <li>[카카오 로그인 → 동의항목] '카카오톡 메시지 전송' 을 선택 동의로</li>
            <li>[플랫폼 → Web] 사이트 도메인에 <code>${esc(origin)}</code> 등록 (알림의 '게시물 보기' 버튼 주소)</li>
            <li>다른 담당자가 연결할 때 권한 오류가 나면 [앱 → 팀 관리]에서 그 담당자를 팀원으로 초대해 주세요</li>
          </ol>
          <div class="frow"><input class="input" id="kakaoRestKey" style="flex:1" placeholder="REST API 키"><input class="input" id="kakaoSecret" style="flex:1" placeholder="클라이언트 시크릿"></div></div>
      </div>
      <div class="card" style="margin-top:14px"><h3>📷 인스타그램 (Meta 공식 API · 해시태그 검색) <span class="sub" id="igSt"></span></h3>
        <ol class="hint" style="line-height:1.9;margin:0 0 12px;padding-left:18px">
          <li>developers.facebook.com 에서 만든 앱의 <b>앱 ID</b>와 <b>앱 시크릿 코드</b>를 아래에 넣고 '입력한 키 저장'</li>
          <li>Meta 앱 → 이용 사례 → 'Facebook 로그인이 포함된 API 설정' → 리디렉션 URI 에 <code>${esc(origin)}/instagram.html</code> 등록</li>
          <li><b>Instagram 연결</b> → 인스타그램 비즈니스 계정이 연결된 페이스북으로 로그인 → 페이지 선택·허용</li>
        </ol>
        <div class="frow"><input class="input" id="metaAppId" style="flex:1" placeholder="Meta 앱 ID"><input class="input" id="metaAppSecret" style="flex:1" placeholder="앱 시크릿 코드"><input class="input" id="metaConfigId" style="flex:1" placeholder="(있으면) 로그인 구성 ID" value="${esc(store.settings.metaConfigId || "")}"><button class="btn" id="igConnect">📷 Instagram 연결</button></div>
        <label class="toggle-row" style="margin-top:12px"><span class="switch"><input type="checkbox" id="igOn" ${draft.instagram?.on !== false ? "checked" : ""}><span></span></span>인스타그램 수집 (5분마다 해시태그 ${draft.instagram?.perTick ?? 4}개씩 돌아가며)</label>
        <label class="field" style="margin-top:8px">해시태그 (띄어쓰기로 구분 · <b>7일에 서로 다른 해시태그 30개까지</b> — 자주 바꾸면 한도에 걸림)<textarea class="input" id="igTags" rows="3">${esc(draft.instagram?.hashtags || "")}</textarea></label>
        <label class="field" style="margin-top:10px">🕵️ 유출 감시 계정 (신차 스파이샷·광고 촬영 유출을 자주 올리는 계정 · 해외 포함 · <b>@아이디 또는 프로필 주소</b>, 띄어쓰기·줄바꿈으로 구분 · 최대 40곳)
          <textarea class="input" id="igWatch" rows="3" placeholder="@account1 @account2">${esc(draft.instagram?.watchAccounts || "")}</textarea>
          <small class="hint"><b>비워 두어도 돼요</b> — 시스템이 현대차 유출 글에 나온 @출처를 모아, 자동차 계정인지 확인한 뒤 스스로 감시 목록에 넣고 120일 동안 현대차 글이 없으면 뺍니다. 여기에는 꼭 넣고 싶은 계정만 적으세요 (직접 넣은 계정은 현대차 얘기면 모두 알림, 스스로 찾은 계정은 현대차 + 유출 표현일 때만 알림).<br>5분마다 최대 8곳씩 돌아가며 최근 게시물을 직접 확인해요 (해시태그 30개 한도와 별개). 현대차·제네시스 얘기(영문 차명 포함)면 성향과 관계없이 바로 카톡. <b>비즈니스·크리에이터 계정만</b> 볼 수 있어요 (개인 계정은 수집 기록에 오류로 표시).</small></label>
        <div class="hint" id="igAuto" style="margin-top:8px"></div>
      </div>
      <div class="card" style="margin-top:14px"><h3>🧩 크롬 수집 도우미 (네이버 검색·뽐뿌) <span class="sub" id="extSt"></span></h3>
        <p class="hint">네이버 검색과 뽐뿌는 서버 접속을 막아서, 담당자 PC의 크롬이 5분마다 사람이 보는 속도로 읽어 이 시스템으로 보냅니다. <b>이미 설치했다면 새로 내려받아 폴더를 덮어쓰고 chrome://extensions 에서 새로고침(↻)</b> 해 주세요 (버전 1.1.0). 크롬이 켜져 있는 PC 한 대 이상에 설치해 두세요 (여러 대여도 같은 글은 한 번만 저장).</p>
        <ol class="hint" style="line-height:1.9;margin:0 0 12px;padding-left:18px">
          <li><b>토큰 만들기</b>로 수집 토큰을 만들고 복사합니다 (만들 때 한 번만 보입니다 · 다시 만들면 예전 토큰은 못 씀)</li>
          <li><a class="btn sm" href="/download/hd-collector-extension.zip" download>📦 확장 내려받기</a> <b id="extVer" class="hint"></b> → 압축 풀기 → 크롬 <code>chrome://extensions</code> → 개발자 모드 켜기 → '압축해제된 확장 프로그램을 로드합니다' → 푼 폴더 선택</li>
          <li>크롬 오른쪽 위 퍼즐 아이콘 → 수집 도우미 → 토큰 붙여넣기 → 저장 → 지금 수집</li>
        </ol>
        <div class="frow"><button class="btn" id="mkToken">🔑 토큰 만들기</button><input class="input" id="tokenOut" readonly style="flex:1;font-family:ui-monospace,monospace" placeholder="토큰 만들기를 누르면 여기에 나옵니다"><button class="btn sm" id="copyToken">복사</button></div>
      </div>
      <div class="card" style="margin-top:14px"><h3>📋 일일동향 확장 프로그램 (결과 맞춤) <span class="sub" id="dailySt"></span></h3>
        <p class="hint">온라인 오전 일일동향 확장 프로그램 설정 → '모니터링 시스템 맞춤 → 수집 토큰' 칸에 넣는 전용 토큰이에요. 결과 맞춤만 받고, 수집 도우미 토큰과는 따로라서 새로 만들어도 수집 도우미는 그대로 돌아가요.</p>
        <div class="frow"><button class="btn" id="mkDaily">🔑 전용 토큰 만들기</button><input class="input" id="dailyOut" readonly style="flex:1;font-family:ui-monospace,monospace" placeholder="전용 토큰 만들기를 누르면 여기에 나옵니다 (이때 한 번만 보임)"><button class="btn sm" id="copyDaily">복사</button></div>
        <p class="hint" id="dailyBk" style="margin-top:8px">🗄 데일리 DB 웹 보관: 확인 중…</p>
      </div>
      <div class="card" style="margin-top:14px"><h3>💻 일일동향 확장 새 PC 에 설치하기 <span class="sub" id="dxVer"></span></h3>
        <p class="hint">일일동향 수집을 다른 PC(예: 수집용 윈도우 PC)로 옮길 때 그 PC 에서 이 화면을 열고 순서대로 하세요. 지금 PC 에 쌓인 수집 기록·설정·학습·PPT·엑셀·RAW·주간·월간 자료는 웹 보관함에 있어서 새 PC 로 그대로 옮겨져요. <b>크롬 수집 도우미(네이버 검색·뽐뿌)와는 다른 확장</b>이라 수집 도우미는 그대로 두세요.</p>
        <ol class="hint" style="line-height:1.9;margin:0 0 8px;padding-left:18px">
          <li><button class="btn sm" id="dxDown">📦 일일동향 확장 내려받기</button> → 내려받은 zip 을 <b>오래 둘 폴더</b>(예: 문서 폴더)에 압축 풀기 (<code>hd-daily-extension</code> 폴더가 생겨요 · 지우면 확장도 사라져요)</li>
          <li>크롬 주소창에 <code>chrome://extensions</code> → 오른쪽 위 <b>개발자 모드</b> 켜기 → <b>압축해제된 확장 프로그램을 로드합니다</b> → 푼 <code>hd-daily-extension</code> 폴더 선택</li>
          <li>크롬 오른쪽 위 퍼즐 아이콘 → <b>부정 이슈 모니터링</b> 📌 고정 → 눌러서 수집 화면 열기</li>
          <li>이 크롬에서 <b>네이버에 로그인</b> (관심 카페 글을 읽으려면 가입된 계정으로)</li>
          <li>수집 화면 <b>설정 → 모니터링 시스템 맞춤</b>: '결과를 … 맞춤' 켜기 → 위 📋 카드에서 <b>전용 토큰 만들기</b> → 복사해 '수집 토큰'에 붙여넣기<br><small>※ 새로 만들면 예전 PC 의 토큰은 못 쓰게 돼요 (예전 PC 는 더 이상 웹에 올리지 못함 = 새 PC 로 넘어감)</small></li>
          <li>바로 아래 <b>⬇ 웹 보관함에서 가져오기</b> 누르기 → 몇 분 뒤 '가져왔어요'가 나오면 화면이 새로고침돼요 <small>(가져오기 전에는 새 PC 가 아무것도 올리지 않아서 예전 기록이 덮이지 않아요)</small></li>
          <li>새 PC 에서 다시 넣을 것: <b>AI 키</b>(설정 → AI) · <b>카카오톡 연결</b> · <b>저장 폴더</b>(엑셀·PPT 저장 폴더) — 이 셋은 옮기지 않아요</li>
          <li>'모니터링 시스템 맞춤'의 <b>이 PC 에서 웹 수집 요청 받기</b> 켜기 → 웹 수집 화면 🖥 수집 PC 가 '연결됨'이 되면 끝</li>
          <li><b>예전 PC</b>(맥북 등)는 일일동향 확장 설정에서 <b>자동 수집을 끄거나</b> 확장을 꺼 주세요 (두 PC 가 같이 수집하지 않게)</li>
        </ol>
        <p class="hint">업데이트: <b>명령 프롬프트(기본 규칙·1~4단계)는 확장이 한 시간마다 서버에서 최신을 받아 써요</b> · 추가 지시사항·담당자 규칙·학습 메모는 PC 끼리 10분마다 맞춰져요. 확장 코드 자체가 바뀔 때만 여기서 다시 내려받아 같은 폴더에 덮어쓰고 <code>chrome://extensions</code> 에서 ↻ 새로고침.</p>
      </div>
      <div style="margin-top:14px;display:flex;gap:8px"><button class="btn primary" id="saveKeys">🔐 입력한 키 저장</button><span class="hint" style="align-self:center">빈 칸은 그대로 둡니다.</span></div>`;
    const showStatus = (s) => {
      store._naverKeys = s.naverKeys;
      const item = (ok, l) => `<span class="badge ${ok ? "b-pos" : "b-neu"}">${ok ? "✓" : "✕"} ${l}</span>`;
      v.querySelector("#extSt").textContent = s.ingestToken ? "토큰 있음" : "토큰 없음";
      v.querySelector("#dailySt").textContent = s.dailyToken ? "토큰 있음" : "토큰 없음";
      store.be.dailyBackupStatus?.().then((b) => {
        const e = v.querySelector("#dailyBk"); if (!e) return;
        const mb = (n) => n >= 1073741824 ? `${(n / 1073741824).toFixed(2)}GB` : `${(n / 1048576).toFixed(1)}MB`;
        e.textContent = b.files ? `🗄 데일리 DB 웹 보관: 파일 ${b.files.toLocaleString()}개 · ${mb(b.size)} · 수집 기록 ${b.runs}회 · PPT ${b.ppts}개 · 마지막 ${new Date(b.last).toLocaleString("ko-KR")}` : "🗄 데일리 DB 웹 보관: 아직 올라온 기록 없음 (확장 프로그램 1.10.166 부터 저장할 때마다 자동으로 올라와요)";
      }).catch(() => { const e = v.querySelector("#dailyBk"); if (e) e.textContent = "🗄 데일리 DB 웹 보관: 현황을 읽지 못했어요"; });
      fetch("/download/extension-version.json", { cache: "no-store" }).then((r) => r.json()).then((j) => { const e = v.querySelector("#extVer"); if (e && j.version) e.textContent = `(최신 ${j.version} · 크롬 퍼즐 아이콘 → 수집 도우미 창 맨 아래에서 지금 버전 확인)`; }).catch(() => {});
      v.querySelector("#igSt").textContent = s.instagram ? `연결됨 · @${s.instagram.username} (${s.instagram.page})${s.instagram.expiresAt ? ` · 로그인 유효 ${new Date(s.instagram.expiresAt).toLocaleDateString("ko-KR")}까지(자동 연장)` : ""}` : s.metaAppId ? "앱 키 있음 · 연결 전" : "연결 전";
      const ia = v.querySelector("#igAuto");
      if (ia && s.instagram) ia.innerHTML = `🤖 <b>스스로 찾은 감시 계정 ${(s.igAuto || []).length}곳</b>${(s.igAuto || []).length ? ": " + s.igAuto.map((a) => `<a href="https://www.instagram.com/${encodeURIComponent(a.u)}/" target="_blank" rel="noopener">@${esc(a.u)}</a>`).join(" · ") : " (찾는 중 — 5분마다 후보를 하나씩 확인해요)"}${s.igCand ? ` · 확인 대기 후보 ${s.igCand}곳` : ""}`;
      v.querySelector("#ks").innerHTML = [item(s.naverKeys, `네이버 ${s.naverKeys}개`), item(s.youtubeKeys, `유튜브 ${s.youtubeKeys}개`), item(s.geminiKey, "Gemini"), item(s.geminiPaidKey, "Gemini 유료"), item(s.claudeKey, "Claude"), item(s.kakaoRestKey, "카카오 REST"), item(s.kakaoSecret, "카카오 시크릿")].join("");
    };
    v.querySelector("#igConnect").onclick = () => {
      const appId = store.settings.metaAppId;
      if (!appId) return toast("Meta 앱 ID 를 먼저 넣고 '입력한 키 저장'을 눌러 주세요", "err", 5000);
      // 비즈니스용 Facebook 로그인은 '구성 ID'(config_id)로, 없으면 권한 목록(scope)으로
      const cfg = (v.querySelector("#metaConfigId").value || store.settings.metaConfigId || "").trim();
      if (cfg && cfg !== store.settings.metaConfigId) store.be.saveSettings({ metaConfigId: cfg }).catch(() => {});
      const p = { client_id: appId, redirect_uri: `${origin}/instagram.html`, response_type: "code", auth_type: "rerequest" }; // rerequest: 전에 허용 안 한 권한도 다시 물어봄
      if (cfg) p.config_id = cfg; else p.scope = "instagram_basic,instagram_manage_insights,pages_show_list,pages_read_engagement,business_management"; // instagram_manage_insights: 다른 계정 글 보기(감시 계정)용
      location.href = `https://www.facebook.com/dialog/oauth?${new URLSearchParams(p)}`;
    };
    v.querySelector("#igOn").onchange = (e) => { draft.instagram = { ...(draft.instagram || {}), on: e.target.checked }; mark("instagram"); };
    v.querySelector("#igTags").oninput = (e) => { draft.instagram = { ...(draft.instagram || {}), hashtags: e.target.value }; mark("instagram"); };
    v.querySelector("#igWatch").oninput = (e) => { draft.instagram = { ...(draft.instagram || {}), watchAccounts: e.target.value }; mark("instagram"); };
    v.querySelector("#mkToken").onclick = (e) => busy(e.currentTarget, async () => {
      if (v.querySelector("#extSt").textContent === "토큰 있음" && !(await confirmBox("새 토큰을 만들면 이미 설치한 수집 도우미에도 새 토큰을 다시 넣어야 합니다. 만들까요?"))) return;
      try { const r = await store.be.makeIngestToken(); v.querySelector("#tokenOut").value = r.token; v.querySelector("#extSt").textContent = "토큰 있음"; toast("토큰을 만들었습니다. 복사해서 수집 도우미에 넣어 주세요"); } catch (err) { toast(err.message, "err"); }
    });
    v.querySelector("#mkDaily").onclick = (e) => busy(e.currentTarget, async () => {
      if (v.querySelector("#dailySt").textContent === "토큰 있음" && !(await confirmBox("새로 만들면 일일동향 확장 프로그램에도 새 토큰을 다시 넣어야 합니다. 만들까요?"))) return;
      try { const r = await store.be.makeIngestToken("daily"); v.querySelector("#dailyOut").value = r.token; v.querySelector("#dailySt").textContent = "토큰 있음"; toast("전용 토큰을 만들었습니다. 복사해서 일일동향 확장 프로그램에 넣어 주세요"); } catch (err) { toast(err.message, "err"); }
    });
    const dxv = v.querySelector("#dxVer");
    store.be.dailyExtension?.({ op: "version" }).then((j) => { if (dxv && j.version) dxv.textContent = `최신 ${j.version}`; }).catch(() => {});
    v.querySelector("#dxDown")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
      try {
        const j = await store.be.dailyExtension({ op: "zip" });
        const bin = atob(j.b64), u8 = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([u8], { type: "application/zip" }));
        a.download = `부정이슈모니터링_${j.version || "최신"}.zip`;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        toast(`내려받았어요 (${j.version}) — 압축을 풀고 2번부터 진행하세요`, "ok");
      } catch (err) { toast(err.message, "err"); }
    }));
    v.querySelector("#copyDaily").onclick = () => { const t = v.querySelector("#dailyOut").value; if (t) navigator.clipboard.writeText(t).then(() => toast("복사했습니다")); };
    v.querySelector("#copyToken").onclick = () => { const t = v.querySelector("#tokenOut").value; if (t) navigator.clipboard.writeText(t).then(() => toast("복사했습니다")); };
    v.querySelector("#copyR").onclick = () => navigator.clipboard.writeText(`${origin}/kakao.html`).then(() => toast("복사했습니다"));
    v.querySelector("#saveKeys").onclick = (e) => busy(e.currentTarget, async () => {
      const patch = {};
      for (const k of ["naverKeys", "youtubeKeys", "geminiKey", "geminiPaidKey", "claudeKey", "kakaoRestKey", "kakaoSecret", "metaAppId", "metaAppSecret"]) { const val = v.querySelector(`#${k}`).value.trim(); if (val) patch[k] = val; }
      if (!Object.keys(patch).length) return toast("넣은 키가 없습니다", "err");
      try { showStatus(await store.be.saveSecrets(patch)); v.querySelectorAll("textarea, input").forEach((x) => (x.value = "")); toast("키를 저장했습니다"); } catch (err) { toast(err.message, "err", 6000); }
    });
    try { showStatus(await store.be.secretsStatus()); } catch (err) { toast(err.message, "err"); }
  }

  async function status(v) {
    v.innerHTML = `<div class="dash-grid"><div class="card span-12"><h3>🛰 최근 수집 기록 <span class="sub">5분마다 자동 실행</span></h3>
      <div class="frow" style="margin-bottom:12px"><button class="btn primary" id="run">⚡ 지금 수집</button>
      <select class="input" id="reDays">${[1, 3, 7, 14, 31].map((d) => `<option value="${d}" ${d === 3 ? "selected" : ""}>최근 ${d}일</option>`).join("")}</select><button class="btn" id="re">🔄 다시 분류 · 통계 다시 계산</button></div>
      <div id="runs"><div class="skeleton" style="height:120px"></div></div></div></div>`;
    const drawRuns = async () => {
      const runs = await store.be.getRuns();
      v.querySelector("#runs").innerHTML = runs.length ? `<table class="tbl runs-tbl"><thead><tr><th>시각</th><th>걸린<br class="rb"> 시간</th><th>받은<br class="rb"> 글</th><th>새 글</th><th>기록</th></tr></thead><tbody>${runs.map((r) => `<tr><td class="rt">${esc(fmtTime(r.at)).replace(" ", "<br>")}</td><td>${Math.round(r.ms / 1000)}초</td><td>${fmtNum(r.fetched)}</td><td><b>${fmtNum(r.created)}</b></td><td class="status-log" style="max-height:none">${(r.log || []).map((l) => `<div class="${isBadLog(l) ? "log-bad" : ""}">${isBadLog(l) ? "⚠" : "›"} ${esc(l)}</div>`).join("")}</td></tr>`).join("")}</tbody></table>` : `<div class="empty"><div class="big">🛰</div>아직 수집 기록이 없습니다</div>`;
    };
    v.querySelector("#run").onclick = (e) => busy(e.currentTarget, async () => { try { const r = await store.be.runNow(); toast(`수집 완료 · 새 글 ${r.created}건`); drawRuns(); } catch (err) { toast(err.message, "err", 6000); } });
    v.querySelector("#re").onclick = (e) => busy(e.currentTarget, async () => { try { const r = await store.be.reclassify(+v.querySelector("#reDays").value); toast(`오늘 글 다시 분류: ${fmtNum(r.scanned)}건 확인, ${fmtNum(r.changed)}건 바뀜${r.queued ? ` · 지난 ${r.queued}일은 몇 분 안에 차례로 다시 분류돼요` : ""}`, undefined, 6000); } catch (err) { toast(err.message, "err", 6000); } });
    drawRuns().catch((e) => toast(e.message, "err"));
  }

  draw();
  // '🛰 수집 현황' 탭: 최근 수집에 실패·오류가 있으면 빨간 표시와 건수
  const markStatus = () => {
    // 수집 현황 탭을 보고 있으면 지금 문제들을 '확인함'으로
    if (tab === "status") { ackStatus(store.status?.lastRun); store.emit({ type: "statusAck" }); }
    const { fresh, state } = statusState(store.status?.lastRun);
    const el = root.querySelector("#statusAlert");
    if (!el) return;
    el.hidden = state !== "new";
    el.textContent = fresh || "";
    el.title = state === "new" ? `새 수집 문제 ${fresh}건` : "";
  };
  markStatus();
  if (!store._naverKeys) store.be.secretsStatus().then((s) => (store._naverKeys = s.naverKeys)).catch(() => {});
  const onEv = (ev) => { if (ev.type === "settings" && !dirty.size) { draft = structuredClone(store.settings); } if (ev.type === "status") markStatus(); };
  store.listeners.add(onEv);
  return { cleanup() { store.listeners.delete(onEv); } };
}

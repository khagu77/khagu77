// 온라인 오전 일일동향 · 일일동향 설정 (담당자 요청 2027-01-02: 확장 설정 중 일일동향 수집·보고 설정만 웹에서 보고 고치기)
//  보기: 수집 PC 확장이 웹 보관함에 올려 둔 설정 · 저장: 바꾼 칸만 서버에 남기면 수집 PC 확장(1.10.191~)이 1분 안에 가져가 적용
//  AI 키 · 카카오 키·연결 · 저장 폴더는 비밀값이거나 그 PC 에서만 정하는 것이라 여기 없음 (수집 PC 확장 설정에서)
import { esc, toast, busy } from "../ui.js";

const MODELS = [["claude-opus-5-5", "Claude Opus 5.5 (가장 정확) — 100만 토큰당 입력 $4 / 출력 $20"], ["claude-sonnet-5-5", "Claude Sonnet 5.5 (중간) — 입력 $2 / 출력 $10"], ["claude-haiku-5-5", "Claude Haiku 5.5 (가장 저렴) — 입력 $0.1 / 출력 $0.5"]];
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n) => String(n).padStart(2, "0");
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const FIELDS = ["model", "autoRun", "autoRunTime", "rangeStartTime", "cutoffTime", "workdayReport", "collectOnHolidays", "workdays", "holidays", "speed",
  "cafes", "communities", "highlights", "keywords", "terms", "carCodes", "priorityCars", "fileName", "customPrompt", "kakaoOn", "kakaoManual"];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export async function render(root, store) {
  root.innerHTML = `<div class="card"><p class="hint">일일동향 설정을 읽는 중…</p></div>`;
  const ed = store.isEditor();
  let base = null, d = null, info = null;

  async function load() {
    try {
      info = await store.be.dailySettings({ op: "get" });
      if (!info.settings) { root.innerHTML = `<div class="card"><p class="hint">아직 수집 PC 확장이 설정을 올리지 않았어요 (확장 설정 → 모니터링 시스템 맞춤을 켜면 올라와요).</p></div>`; return; }
      base = {};
      for (const k of FIELDS) base[k] = structuredClone(info.settings[k]);
      // 웹에 남아 있는(아직 안 가져간) 고침이 있으면 그것까지 보여 줌
      d = structuredClone({ ...base, ...((info.edit && info.edit.patch) || {}) });
      for (const k of ["cafes", "communities", "highlights"]) if (!Array.isArray(d[k])) d[k] = [];
      draw();
    } catch (e) { root.innerHTML = `<div class="card"><p class="hint">설정을 읽지 못했어요: ${esc(e.message)}</p></div>`; }
  }

  const dis = ed ? "" : "disabled";
  const chk = (k, label, hint = "") => `<label class="ds-chk"><input type="checkbox" data-k="${k}" ${d[k] ? "checked" : ""} ${dis}> ${label}${hint ? ` <span class="hint">${hint}</span>` : ""}</label>`;
  const txt = (k, ph = "", cls = "") => `<input class="input ${cls}" data-k="${k}" value="${esc(d[k] ?? "")}" placeholder="${esc(ph)}" ${dis}>`;
  const time = (k) => `<input class="input ds-time" type="time" data-k="${k}" value="${esc(d[k] || "")}" ${dis}>`;
  const area = (k, rows, ph = "") => `<textarea class="input ds-area" data-k="${k}" rows="${rows}" spellcheck="false" placeholder="${esc(ph)}" ${dis}>${esc(d[k] ?? "")}</textarea>`;
  const card = (title, inner, sub = "") => `<div class="card ds-card"><h3>${title}${sub ? ` <span class="sub">${sub}</span>` : ""}</h3>${inner}</div>`;

  function tables() {
    const cafes = d.cafes.map((c, i) => `<tr data-i="${i}">
      <td><input type="checkbox" data-t="cafes" data-f="on" ${c.on !== false ? "checked" : ""} ${dis}></td>
      <td><input class="input" data-t="cafes" data-f="name" value="${esc(c.name || "")}" ${dis}></td>
      <td><input class="input" data-t="cafes" data-f="id" value="${esc(c.id || "")}" ${dis}></td>
      <td><input class="input" data-t="cafes" data-f="car" value="${esc(c.car || "")}" placeholder="예: LX3 (여러 차종이면 비움)" ${dis}></td>
      <td class="c"><input type="checkbox" data-t="cafes" data-f="viaSearch" ${c.viaSearch ? "checked" : ""} ${dis}></td>
      <td><input class="input" data-t="cafes" data-f="boards" value="${esc(c.boards || "")}" placeholder="비우면 전체 · 예: 101, 31, 그룹:현대차 EV" ${dis}></td>
      <td>${ed ? `<button class="btn sm ds-del" data-del="cafes">삭제</button>` : ""}</td></tr>`).join("");
    const comms = d.communities.map((c, i) => `<tr data-i="${i}">
      <td><input type="checkbox" data-t="communities" data-f="on" ${c.on !== false ? "checked" : ""} ${dis}></td>
      <td><input class="input" data-t="communities" data-f="name" value="${esc(c.name || "")}" ${dis}></td>
      <td><input class="input" data-t="communities" data-f="url" value="${esc(c.url || "")}" ${dis}></td>
      <td>${ed ? `<button class="btn sm ds-del" data-del="communities">삭제</button>` : ""}</td></tr>`).join("");
    const hls = d.highlights.map((h, i) => `<tr data-i="${i}">
      <td><input class="input ds-car" data-t="highlights" data-f="car" value="${esc(h.car || "")}" ${dis}></td>
      <td><input class="input" data-t="highlights" data-f="topic" value="${esc(h.topic || "")}" ${dis}></td>
      <td>${ed ? `<button class="btn sm ds-del" data-del="highlights">삭제</button>` : ""}</td></tr>`).join("");
    return { cafes, comms, hls };
  }

  function draw() {
    const t = tables();
    const on = d.cafes.filter((c) => c.on !== false).length;
    const wd = String(d.workdays || "1,2,3,4,5").split(",");
    const pc = info.pc, online = pc && Date.now() - pc.at < 3 * 60e3;
    const pend = info.edit && info.edit.patch ? info.edit : null;
    root.innerHTML = `
      <div class="page-head"><div><h1>⚙ 일일동향 설정</h1>
        <p>수집 PC 의 일일동향 확장 설정 중 수집·보고 설정 · 저장하면 수집 PC 가 1분 안에 가져가 적용해요 (수집 중이면 끝난 뒤)</p></div>
        <div class="actions"><button class="btn" id="dsReload">↻ 다시 읽기</button></div></div>
      <div class="card ds-note">🖥 수집 PC ${online ? `<b class="ok">연결됨</b> · ${esc(pc.client || "")}` : `<b class="warn">연결 안 됨</b>${pc ? ` (마지막 ${dtm(pc.at)})` : ""} — 켜지면 가져가요`}
        ${pend ? ` · <b class="warn">⏳ ${dtm(pend.at)} 고친 ${Object.keys(pend.patch).length}칸 적용 기다리는 중</b>${pend.by ? ` (${esc(pend.by)})` : ""}` : info.last ? ` · ✅ 마지막 적용 ${dtm(info.last.at)}${info.last.keys && info.last.keys.length ? ` (${info.last.keys.length}칸)` : ""}` : ""}
        <span class="hint">· AI 키 · 카카오 키·연결 · 저장 폴더는 수집 PC 확장 설정에서</span></div>
      ${card("Claude API", `<label class="ds-row">모델 <select class="input" data-k="model" ${dis}>${MODELS.map(([v, l]) => `<option value="${v}" ${d.model === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`)}
      ${card("자동 수집", `
        ${chk("autoRun", "매일 자동으로 수집하고 엑셀을 저장")}
        <div class="ds-row">시작 시각 ${time("autoRunTime")} <span class="hint">PC·크롬이 켜져 있고 네이버에 로그인돼 있어야 해요. 30~60분 걸리니 8시 전에 끝나도록 6시 전후 권장</span></div>
        <div class="ds-row">기본 수집 기간 전일 ${time("rangeStartTime")} ~ 금일 ${time("cutoffTime")}</div>
        ${chk("workdayReport", "근무일 보고서 모드", "근무일 아침에만 엑셀을 받고, 휴일 수집분은 다음 근무일에 합침")}
        ${chk("collectOnHolidays", "주말·휴일에도 미리 수집", "끄면 휴일엔 쉬고 다음 근무일에 한꺼번에 수집(오래 걸림)")}
        <div class="ds-row">근무 요일 ${DAYS.map((n, i) => `<label class="ds-day"><input type="checkbox" data-day="${i}" ${wd.includes(String(i)) ? "checked" : ""} ${dis}> ${n}</label>`).join("")}</div>
        <details class="ds-det"><summary>공휴일·회사 휴무일 (YYYY-MM-DD 이름, 한 줄에 하루)</summary>${area("holidays", 8)}</details>
        <div class="ds-row">네이버 읽는 속도 <select class="input ds-sel" data-k="speed" ${dis}><option value="normal" ${d.speed !== "slow" ? "selected" : ""}>보통</option><option value="slow" ${d.speed === "slow" ? "selected" : ""}>느리게 (더 안전, 시간 2배)</option></select></div>`)}
      ${card("💬 카카오톡 알림", `${chk("kakaoOn", "자동 수집이 시작·끝나면 카카오톡 '나와의 채팅'으로 알림", "오류로 멈추거나 네이버 로그인이 풀려 시작 못 할 때도")}${chk("kakaoManual", "직접 [수집 시작]한 수집도 알림")}<p class="hint">카카오 키·연결은 수집 PC 확장에서</p>`)}
      ${card("엑셀 파일 이름", txt("fileName", "{날짜}_차종별 온라인 동향_통합", "ds-wide"), "{날짜} 자리에 수집 끝 날짜(예: 261011)")}
      ${card("보고 필요 우선 차종", txt("priorityCars", "ME1, NH2, …", "ds-wide"))}
      ${card("네이버 카페", `<div class="ds-tw"><table class="ds-t"><thead><tr><th>사용</th><th>카페 이름 (엑셀 표시명)</th><th>카페 ID</th><th>기본 차종</th><th>검색 경유</th><th>게시판 지정</th><th></th></tr></thead><tbody>${t.cafes}</tbody></table></div>${ed ? `<button class="btn sm" data-add="cafes">＋ 카페 추가</button>` : ""}`, `총 ${d.cafes.length}곳 · 사용 ${on}곳`)}
      ${card("자동차 커뮤니티", `<div class="ds-tw"><table class="ds-t"><thead><tr><th>사용</th><th>이름</th><th>게시판 주소</th><th></th></tr></thead><tbody>${t.comms}</tbody></table></div>${ed ? `<button class="btn sm" data-add="communities">＋ 커뮤니티 추가</button>` : ""}<p class="hint">보배드림·클리앙·뽐뿌는 게시판 주소만 바꿔도 돼요. 그 밖의 사이트는 일반 방식으로 읽어 정확도가 떨어질 수 있어요.</p>`, `총 ${d.communities.length}곳`)}
      ${card("노란색 표시 (집중 관리 항목)", `<div class="ds-tw"><table class="ds-t"><thead><tr><th>차종 코드</th><th>내용</th><th></th></tr></thead><tbody>${t.hls}</tbody></table></div>${ed ? `<button class="btn sm" data-add="highlights">＋ 항목 추가</button>` : ""}`)}
      ${card("부정 이슈 키워드", area("keywords", 10) + `<p class="hint">AI 없이 수집할 때 이 키워드로 고르고, AI 를 쓸 때도 참고 자료로 함께 보내요. '제외:' 줄의 말이 제목에 있으면 키워드 모드에서 빼요.</p>`)}
      ${card("용어 통일", area("terms", 10))}
      ${card("차종 코드표", area("carCodes", 14), `"코드: 차종명, 별칭" 한 줄에 하나 (# 은 메모)`)}
      ${card("📝 추가 지시사항 (명령 프롬프트)", area("customPrompt", 6, "예) 넥쏘 FE 의 수소 저장 시스템 점검 메시지 글은 연식과 관계없이 포함") + `<p class="hint">AI 가 글을 고르고·판정하고·보고 필요를 고를 때 모두 붙어요. 기본 규칙과 충돌하면 이 내용을 따라요. 담당자 규칙·학습 메모·기본 프롬프트는 확장 '명령 프롬프트'에서 보고, PC 끼리 자동으로 맞춰져요.</p>`)}
      ${ed ? `<div class="ds-bar"><button class="btn primary" id="dsSave">💾 저장 (수집 PC 로 보내기)</button><span class="hint" id="dsDirty"></span></div>` : `<p class="hint">보기만 할 수 있어요 (고치려면 편집 권한 필요)</p>`}`;
    dirty();
  }

  function changed() {
    const out = {};
    for (const k of FIELDS) if (!same(d[k], base[k])) out[k] = d[k];
    return out;
  }
  function dirty() {
    const e = root.querySelector("#dsDirty");
    if (!e) return;
    const n = Object.keys(changed()).length;
    e.textContent = n ? `바꾼 칸 ${n}개 — 저장해야 수집 PC 에 가요` : "바뀐 것 없음";
  }

  root.addEventListener("input", (e) => {
    const x = e.target;
    if (x.dataset.k) d[x.dataset.k] = x.type === "checkbox" ? x.checked : x.value;
    else if (x.dataset.day != null) d.workdays = [...root.querySelectorAll("[data-day]:checked")].map((b) => b.dataset.day).join(",") || "1,2,3,4,5";
    else if (x.dataset.t) { const i = +x.closest("tr").dataset.i; d[x.dataset.t][i][x.dataset.f] = x.type === "checkbox" ? x.checked : x.value; }
    dirty();
  });
  root.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#dsReload")) { busy(t.closest("#dsReload"), load); return; }
    const add = t.closest("[data-add]");
    if (add) {
      const k = add.dataset.add;
      d[k].push(k === "cafes" ? { name: "", id: "", car: "", on: true, viaSearch: false, boards: "" } : k === "communities" ? { name: "", url: "", on: true } : { car: "", topic: "" });
      draw(); return;
    }
    const del = t.closest("[data-del]");
    if (del) {
      const k = del.dataset.del, i = +del.closest("tr").dataset.i;
      const it = d[k][i];
      if (!confirm(`'${it.name || it.car || it.id || it.url || "이 줄"}' 을(를) 지울까요? (저장해야 수집 PC 에 반영)`)) return;
      d[k].splice(i, 1); draw(); return;
    }
    const sv = t.closest("#dsSave");
    if (sv) {
      const p = changed();
      if (!Object.keys(p).length) { toast("바뀐 것이 없어요"); return; }
      if (p.cafes && p.cafes.some((c) => !String(c.id || "").trim())) { toast("카페 ID 가 빈 줄이 있어요", "err"); return; }
      if (!confirm(`바꾼 ${Object.keys(p).length}칸을 수집 PC 로 보낼까요?\n(${Object.keys(p).join(", ")})`)) return;
      busy(sv, async () => {
        try { await store.be.dailySettings({ op: "save", patch: p }); toast("저장했어요 — 수집 PC 가 1분 안에 가져가 적용해요", "ok"); await load(); }
        catch (err) { toast(err.message, "err"); }
      });
    }
  });
  await load();
}

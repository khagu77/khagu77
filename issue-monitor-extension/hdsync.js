// 온라인 이슈 모니터링 시스템과 결과 맞춤 (담당자 요청 2027-01-02)
//  수집이 끝나면 이번 기간의 부정 이슈 행 + 끝까지 수집한 동호회·커뮤니티 목록을 시스템으로 보냄
//  → 시스템은 같은 출처·같은 기간의 이슈 목록을 이 결과와 똑같이 맞추고 '📋 일일동향' 뱃지를 붙임
//  설정(켜기·주소·토큰)은 이 파일이 따로 저장 (chrome.storage.local 'hdSync') · 토큰은 시스템 설정 → API 키 → 📋 일일동향 확장 프로그램 → 전용 토큰 만들기
const HdSync = (() => {
  const KEY = "hdSync";
  const DEF = { on: false, endpoint: "https://hd-issue-monitor.web.app/api/ingest", token: "" };
  const get = async () => ({ ...DEF, ...((await chrome.storage.local.get(KEY))[KEY] || {}) });
  const put = (v) => chrome.storage.local.set({ [KEY]: v });

  // 설정 화면 칸 (app.html 의 #hdSyncOn · #hdSyncEndpoint · #hdSyncToken) — 바꾸면 바로 저장
  async function bindUi() {
    const on = document.getElementById("hdSyncOn");
    if (!on) return;
    const ep = document.getElementById("hdSyncEndpoint"), tk = document.getElementById("hdSyncToken"), st = document.getElementById("hdSyncStatus");
    const c = await get();
    on.checked = !!c.on;
    ep.value = c.endpoint;
    tk.value = c.token;
    const wc = document.getElementById("hdWebCmdOn");
    if (wc) wc.checked = !!c.webCmd;
    const save = async () => put({ ...(await get()), on: on.checked, endpoint: ep.value.trim() || DEF.endpoint, token: tk.value.trim(), webCmd: !!(wc && wc.checked) });
    for (const e of [on, ep, tk, wc].filter(Boolean)) e.addEventListener("change", save);
    if (st && c.last) st.textContent = c.last;
    // 데일리 DB 웹 보관 현황 (올리기는 백그라운드의 hdbackup.js 가 함)
    const bk = document.getElementById("hdBackupStatus");
    const showBk = async () => {
      const s = (await chrome.storage.local.get("hdBackupState")).hdBackupState;
      if (!bk) return;
      bk.textContent = !s ? "데일리 DB 웹 보관: 켜고 토큰을 넣으면 1분 안에 처음부터 올리기 시작" : `데일리 DB 웹 보관: ${s.okAt ? `마지막 완료 ${new Date(s.okAt).toLocaleString("ko-KR")}` : "올리는 중"} · 보관 파일 ${Object.keys(s.done || {}).length.toLocaleString()}개${s.err ? ` · 일부 실패(자동으로 다시 올림): ${s.err}` : ""}`;
    };
    showBk();
    chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.hdBackupState) showBk(); });
    // 새 PC 로 옮기기 (1.10.189~)
    const rb = document.getElementById("hdRestore"), rm = document.getElementById("hdRestoreMsg");
    const showNeed = async () => {
      const s = (await chrome.storage.local.get("hdBackupState")).hdBackupState || {};
      if (s.needRestore && rm && !rb.disabled) { rm.textContent = "⚠ 이 PC 는 새 PC 예요 — 먼저 [웹 보관함에서 가져오기]를 눌러 주세요 (그 전에는 이 PC 의 기록을 웹에 올리지 않아요)"; rm.style.color = "#c2410c"; }
    };
    showNeed();
    chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.hdBackupState) showNeed(); });
    if (rb && typeof HdBackup !== "undefined") rb.addEventListener("click", async () => {
      const { dailyDb } = await chrome.storage.local.get("dailyDb");
      const has = Array.isArray(dailyDb) && dailyDb.length;
      if (!confirm(`웹 보관함의 일일동향 기록·설정을 이 PC 로 가져올까요?${has ? `\n\n⚠ 이 PC 에 있는 수집 기록 ${dailyDb.length}개는 웹 보관함 것으로 바뀌어요.` : ""}\n(몇 분 걸려요 · 이 화면을 닫지 마세요)`)) return;
      rb.disabled = true;
      rm.style.color = "";
      try {
        const r = await HdBackup.restore((t) => { rm.textContent = `가져오는 중… ${t}`; });
        rm.textContent = `✅ 가져왔어요: 수집 기록 ${r.runs}개 · 파일 ${r.files}개 — 화면을 새로고침해요. AI 키·카카오 연결·저장 폴더는 이 PC 에서 다시 넣어 주세요`;
        setTimeout(() => location.reload(), 4000);
      } catch (e) {
        rm.textContent = `가져오지 못했어요: ${e.message} (다시 눌러 주세요)`;
        rm.style.color = "#c2410c";
        rb.disabled = false;
      }
    });
  }

  // 수집 끝: rows = 결과 행 · done = 끝까지 수집한 출처 키(cafe:아이디 · comm:게시판주소) · range = {start, end}
  async function send({ rows, done, range, stopped, log }) {
    const c = await get();
    if (!c.on) return;
    if (!c.token) { log && log("모니터링 시스템 맞춤: 토큰이 없어 보내지 않음 (설정 → 모니터링 시스템 맞춤)", "err"); return; }
    const body = {
      client: `daily ${chrome.runtime.getManifest().version}`,
      issueSync: {
        range: { start: +range.start, end: +range.end },
        stopped: !!stopped,
        cafes: done.filter((k) => k.startsWith("cafe:")).map((k) => k.slice(5)),
        communities: done.filter((k) => k.startsWith("comm:")).map((k) => k.slice(5)),
        rows: rows.filter((r) => r && r.url).map((r) => ({
          url: r.url, title: r.title || r.summary || "", community: r.community || "", ts: r.ts || (r.date ? +new Date(r.date) : 0),
          category: r.category || "", car: r.car || "", summary: r.summary || "", excerpt: String(r.excerpt || "").slice(0, 400),
          views: r.views ?? null, ccount: r.ccount ?? null,
        })),
      },
    };
    let msg;
    try {
      const res = await fetch(c.endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.token}` }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      const s = j.issueSync || {};
      msg = `모니터링 시스템 맞춤 완료: 보낸 ${s.rows ?? body.issueSync.rows.length}건 · 이슈로 반영 ${(s.issue || 0) + (s.same || 0)} (새 글 ${s.created || 0}) · 결과에 없어 이슈 내림 ${s.demoted || 0}${s.held ? ` · 담당자 가비지 유지 ${s.held}` : ""}`;
      log && log(msg);
    } catch (e) {
      msg = `모니터링 시스템 맞춤 실패: ${e.message}`.slice(0, 200);
      log && log(msg, "err");
    }
    await put({ ...c, last: `${new Date().toLocaleString("ko-KR")} · ${msg}` });
    const st = document.getElementById("hdSyncStatus");
    if (st) st.textContent = `${new Date().toLocaleString("ko-KR")} · ${msg}`;
  }

  document.addEventListener("DOMContentLoaded", () => bindUi().catch(() => {}));
  return { send, get };
})();

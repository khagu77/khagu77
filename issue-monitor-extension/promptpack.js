// 서버 프롬프트 묶음 (담당자 요청 2027-01-02: 명령 프롬프트 기본 규칙도 확장 업데이트 없이 수시로 최신으로, 1.10.190~)
//  백그라운드(hdbackup.js)가 한 시간마다 서버의 최신 묶음(확장 가지의 최신 코드에서 뽑은 프롬프트 글)을 받아 'promptPack' 에 둠
//  → 이 화면은 그 묶음이 설치된 버전보다 새것일 때만 기본 프롬프트 글을 바꿔 씀 (글만 바꾸고 코드는 그대로)
//  묶음 모양(schema)이 이 버전과 다르거나 채울 자리({{…}})가 빠져 있으면 쓰지 않고 설치된 그대로
const PromptPack = (() => {
  const SCHEMA = 1;
  const orig = {};
  const has = (n) => { try { return eval_(n); } catch { return undefined; } };
  function eval_(n) {
    switch (n) {
      case "ISSUE_DEFINITION": return typeof ISSUE_DEFINITION !== "undefined" ? ISSUE_DEFINITION : undefined;
      case "TRIAGE_SYSTEM": return typeof TRIAGE_SYSTEM !== "undefined" ? TRIAGE_SYSTEM : undefined;
      case "CLASSIFY_TPL": return typeof CLASSIFY_TPL !== "undefined" ? CLASSIFY_TPL : undefined;
      case "REPORT_TPL": return typeof REPORT_TPL !== "undefined" ? REPORT_TPL : undefined;
      case "REPORT_RANGE_EXACT": return typeof REPORT_RANGE_EXACT !== "undefined" ? REPORT_RANGE_EXACT : undefined;
      case "REPORT_RANGE_SPAN": return typeof REPORT_RANGE_SPAN !== "undefined" ? REPORT_RANGE_SPAN : undefined;
      case "AI_SYSTEM": return typeof AI_SYSTEM !== "undefined" ? AI_SYSTEM : undefined;
      case "COLLECT_RULES": return typeof COLLECT_RULES !== "undefined" ? COLLECT_RULES : undefined;
      case "PROMPT_BUILT_AT": return typeof PROMPT_BUILT_AT !== "undefined" ? PROMPT_BUILT_AT : undefined;
    }
  }
  function set(n, v) {
    switch (n) {
      case "ISSUE_DEFINITION": ISSUE_DEFINITION = v; break;
      case "TRIAGE_SYSTEM": TRIAGE_SYSTEM = v; break;
      case "CLASSIFY_TPL": CLASSIFY_TPL = v; break;
      case "REPORT_TPL": REPORT_TPL = v; break;
      case "REPORT_RANGE_EXACT": REPORT_RANGE_EXACT = v; break;
      case "REPORT_RANGE_SPAN": REPORT_RANGE_SPAN = v; break;
      case "AI_SYSTEM": AI_SYSTEM = v; break;
      case "COLLECT_RULES": COLLECT_RULES = v; break;
      case "PROMPT_BUILT_AT": PROMPT_BUILT_AT = v; break;
    }
  }
  const NAMES = ["ISSUE_DEFINITION", "TRIAGE_SYSTEM", "CLASSIFY_TPL", "REPORT_TPL", "REPORT_RANGE_EXACT", "REPORT_RANGE_SPAN", "AI_SYSTEM", "COLLECT_RULES", "PROMPT_BUILT_AT"];
  const NEED = { CLASSIFY_TPL: ["{{CAR_CODES}}", "{{TAIL}}", "{{ISSUE_DEFINITION}}"], REPORT_TPL: ["{{RANGE_RULE}}", "{{TAIL}}"], REPORT_RANGE_EXACT: ["{{N}}"], REPORT_RANGE_SPAN: ["{{A}}", "{{B}}"] };
  for (const n of NAMES) { const v = has(n); if (v !== undefined) orig[n] = v; }
  function newer(a, b) {
    const x = String(a || "").split(".").map(Number), y = String(b || "").split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  let active = "";
  function ok(n, v) {
    if (n === "COLLECT_RULES") return Array.isArray(v) && v.length && v.every((x) => typeof x === "string");
    if (typeof v !== "string" || v.length < 20) return n === "PROMPT_BUILT_AT" && typeof v === "string" && v.length > 0;
    return (NEED[n] || []).every((t) => v.includes(t));
  }
  function apply(p) {
    const use = p && p.schema === SCHEMA && p.texts && newer(p.ver, chrome.runtime.getManifest().version);
    for (const n of Object.keys(orig)) {
      const v = use && p.texts[n];
      set(n, use && v !== undefined && ok(n, v) ? v : orig[n]);
    }
    active = use ? p.ver : "";
    return active;
  }
  const ready = chrome.storage.local.get("promptPack").then(({ promptPack }) => apply(promptPack)).catch(() => "");
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.promptPack) apply(ch.promptPack.newValue); });
  return { ready, active: () => active, apply };
})();

// 일일동향 확장 코드(확장 가지)에서 기본 프롬프트 글만 뽑아 '프롬프트 묶음' JSON 으로 (배포 때 실행 → 비공개 저장소 ext/prompt-pack.json)
// 확장(1.10.190~)이 한 시간마다 받아, 설치된 버전보다 새것이면 이 글로 바꿔 씀 → 프롬프트 고칠 때 수집 PC 에 가지 않아도 됨
// 사용: node build/promptpack.cjs <확장 폴더> > pack.json
const fs = require("fs"), vm = require("vm"), path = require("path");
const dir = process.argv[2];
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
function grab(files, names) {
  const ctx = { console: { log() {}, warn() {} }, chrome: { storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } }, runtime: { getManifest: () => ({ version: "0" }) } }, window: {}, document: undefined, navigator: {}, setTimeout, clearTimeout };
  vm.createContext(ctx);
  let src = "";
  for (const f of files) src += read(f) + "\n;";
  src += `globalThis.__out = {${names.map((n) => `${n}: typeof ${n} !== "undefined" ? ${n} : undefined`).join(",")}};`;
  vm.runInContext(src, ctx, { filename: files.join("+") });
  return ctx.__out;
}
const a = grab(["ai.js"], ["ISSUE_DEFINITION", "TRIAGE_SYSTEM", "CLASSIFY_TPL", "REPORT_TPL", "REPORT_RANGE_EXACT", "REPORT_RANGE_SPAN", "PROMPT_BUILT_AT"]);
const p = grab(["ppt/ai.js"], ["AI_SYSTEM"]);
let rules;
try { rules = grab(["common.js"], ["COLLECT_RULES"]).COLLECT_RULES; } catch { rules = undefined; }
const texts = { ...a, ...p };
if (rules) texts.COLLECT_RULES = rules;
for (const k of Object.keys(texts)) if (texts[k] === undefined) delete texts[k];
if (!texts.CLASSIFY_TPL || !texts.AI_SYSTEM) { console.error("프롬프트를 못 찾음"); process.exit(1); }
const ver = JSON.parse(read("manifest.json")).version;
process.stdout.write(JSON.stringify({ schema: 1, ver, at: Date.now(), texts: JSON.parse(JSON.stringify(texts)) }));

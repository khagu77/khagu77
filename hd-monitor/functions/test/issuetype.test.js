import { test } from "node:test";
import assert from "node:assert/strict";
import { autoIssueType, issueTypeOf, itypeFields, accidentWords } from "../src/issuetype.js";

const P = (o) => ({ isIssue: true, channel: "news", kw: [], kwGroups: [], ...o });

test("이슈 구분: 위험한 것부터 (보안・유출 → 리콜 → 사건・사고 → 결품 → 응대 → 품질)", () => {
  assert.equal(autoIssueType(P({ title: "현대차 고객 개인정보 유출 의혹" })), "leak");
  assert.equal(autoIssueType(P({ title: "신형 팰리세이드 위장막 스파이샷 포착", channel: "bobae" })), "leak");
  assert.equal(autoIssueType(P({ title: "아이오닉5 ICCU 무상수리 확대" })), "recall");
  assert.equal(autoIssueType(P({ title: "화재 위험 리콜 결정" })), "recall");
  assert.equal(autoIssueType(P({ title: "싼타페 주행 중 화재 발생" })), "accident");
  assert.equal(autoIssueType(P({ title: "그랜저 급발진 의심 사고" })), "accident");
  assert.equal(autoIssueType(P({ title: "부품이 없어서 한 달째 수리 대기", channel: "cafe", kwGroups: ["quality"] })), "stock");
  assert.equal(autoIssueType(P({ title: "블루핸즈 불친절 최악", channel: "cafe", kwGroups: ["quality"] })), "service");
  assert.equal(autoIssueType(P({ title: "미션 울컥거림", channel: "cafe", kwGroups: ["quality"] })), "quality");
  assert.equal(autoIssueType(P({ title: "신형 싼타페 가격 공개", kwGroups: ["newcar"] })), ""); // 억지로 넣지 않음
  assert.equal(autoIssueType(P({ title: "싼타페 화재", isIssue: false })), ""); // 가비지는 구분 없음
});

test("이슈 구분: 담당자가 고른 구분 우선 · none = 구분 없음 · 사고 낱말", () => {
  const p = P({ title: "블루핸즈 불친절", kwGroups: ["quality"] });
  assert.equal(issueTypeOf({ ...p, itypeManual: "quality" }), "quality");
  assert.equal(issueTypeOf({ ...p, itypeManual: "none" }), "");
  assert.equal(issueTypeOf(p), "service");
  assert.deepEqual(accidentWords(P({ title: "코나 추돌 후 화재…운전자 사망" })), ["화재", "추돌", "사망"]);
  assert.deepEqual(itypeFields(P({ title: "역주행 차량과 충돌 사고" })), { itype: "accident", itypeKw: ["역주행", "충돌"] });
});

test("이슈 구분: 응대는 불만 말이 있어야 · 장소만 나오면 품질 · 품질은 증상 그룹·말로 넓게", () => {
  assert.equal(autoIssueType(P({ title: "하이브리드, 냉각수 경고등 이후 엔진 경고등", desc: "엔진경고등이 떠서 블루핸즈 갔더니", channel: "cafe", kwGroups: ["q_symptom"] })), "quality");
  assert.equal(autoIssueType(P({ title: "블루핸즈 배터리 정보를 믿지 마세요..", desc: "배터리 방전", channel: "cafe", kwGroups: ["q_symptom"] })), "service");
  assert.equal(autoIssueType(P({ title: "더 뉴 싼타페 전시차 빠른 입고!", desc: "연희IC대리점 전시차 입고", channel: "blog", kwGroups: ["newcar"] })), "");
  assert.equal(autoIssueType(P({ title: "블루핸즈 예약이 너무 어렵네요", channel: "cafe" })), "service");
  assert.equal(autoIssueType(P({ title: "코나 전기차 감속기 소음 수리하고", channel: "cafe", kwGroups: ["q_symptom"] })), "quality");
  assert.equal(autoIssueType(P({ title: "냉각수 보충", desc: "냉각수 터짐이슈때문에 확인했는데", channel: "cafe", kwGroups: ["learned_trend"] })), "quality");
  assert.equal(autoIssueType(P({ title: "출시하자마자 5관왕 GV90 올해의 차", channel: "blog", kwGroups: ["newcar"] })), "");
});

test("이슈 구분: 품질 증상 글은 감정 말만으로 응대가 되지 않음", () => {
  assert.equal(autoIssueType(P({ title: "정신 나갈거 같은 브레이크 소음 짜증", desc: "블루핸즈 아침에 방문", channel: "cafe", kwGroups: ["q_symptom"] })), "quality");
  assert.equal(autoIssueType(P({ title: "블루핸즈 정말 최악이네요", channel: "cafe" })), "service");
  assert.equal(autoIssueType(P({ title: "하이테크센터 불친절해서 소음 못 고침", channel: "cafe", kwGroups: ["q_symptom"] })), "service");
});

test("차종: 대상 키워드에 없는 제네시스 차명(GV90)도 · 글에 먼저 나온 차종부터", async () => {
  const { modelsIn } = await import("../src/classify.js");
  assert.deepEqual(modelsIn({ title: "제네시스 GV90 가격표, GV80·EX90·EV9 비교", desc: "", targets: ["GV80", "제네시스"] }, 1), ["GV90"]);
  assert.deepEqual(modelsIn({ title: "팰리세이드 vs 싼타페", desc: "", targets: ["싼타페", "팰리세이드"] }, 2), ["팰리세이드", "싼타페"]);
});

test("이슈 구분: 카마·영맨 등 영업 응대 불만도 응대 · 카마로(차 이름)는 아님", () => {
  assert.equal(autoIssueType(P({ title: "카마가 연락이 없어요 계약하고 한 달째", channel: "cafe" })), "service");
  assert.equal(autoIssueType(P({ title: "영맨이 출고일 거짓말하고 무시하네요", channel: "cafe" })), "service");
  assert.equal(autoIssueType(P({ title: "카마로 시승기 실망", channel: "cafe" })), "");
});

test("이슈 구분: 비유로 쓴 '폭발'(관심 폭발 등)은 사건・사고·화재가 아님 · 진짜 폭발은 사고", async () => {
  const { safeKinds } = await import("../src/classify.js");
  const fig = P({ title: "셀토스 하이브리드 가격 2027년형 트림별 총정리", desc: "온다는 '이 SUV'에 관심 폭발 제네시스 GV70 하이브리드", channel: "blog", kw: ["폭발"], kwGroups: ["accident"] });
  assert.notEqual(autoIssueType(fig), "accident");
  assert.deepEqual(safeKinds(fig), []);
  assert.deepEqual(accidentWords(fig), []);
  assert.equal(autoIssueType(P({ title: "신형 그랜저 인기 폭발적 계약 폭발", kw: ["폭발"], kwGroups: ["accident"] })), "");
  const real = P({ title: "주차장 전기차 배터리 폭발 화재", kw: ["폭발"], kwGroups: ["accident"] });
  assert.equal(autoIssueType(real), "accident");
  assert.deepEqual(safeKinds(real), ["fire"]);
});

test("결품: 커뮤니티 정비 글 본문 끝 '재고도 없고' · 신차 재고 이야기는 아님", () => {
  const desc = "22년식 gv70 2.5 후륜 타는 중인데 87-95킬로에서 위이잉 소리가 나요. 블루핸즈에서 리어 디퍼런셜 교체했는데 소리가 안 잡혀서 하이테크 센터로 갔습니다. ".repeat(3) + "e-lsd 전국적으로 재고도 없고 1월쯤 교체하라며 오일만 교체해주더라구요";
  assert.equal(autoIssueType(P({ title: "차량 주행 소음 잡기 힘드네요ㅠㅠ", desc: desc.slice(0, 400), descFull: desc, channel: "clien", kwGroups: ["quality"] })), "stock");
  assert.notEqual(autoIssueType(P({ title: "그랜저 하이브리드 재고 없어서 출고 3개월", desc: "계약했는데 재고가 없대요", channel: "news" })), "stock");
});

test("커뮤니티: 고장·정비 제목이면 본문 읽기 대상 · 게시판 본문 뽑기", async () => {
  const { TROUBLE_TITLE, boardBody } = await import("../src/collectors/community.js");
  assert.ok(TROUBLE_TITLE.test("차량 주행 소음 잡기 힘드네요ㅠㅠ"));
  assert.ok(!TROUBLE_TITLE.test("오늘 점심 뭐 먹지"));
  assert.equal(boardBody('<div class="post_article"><p>gv70 소음</p><script>x</script> 재고도 없고</div>'), "gv70 소음 재고도 없고");
});

test("통계 날짜: 작성일(time) 기준 · 없으면 수집일", async () => {
  const { statDay } = await import("../src/util.js");
  const ts = (iso) => ({ toDate: () => new Date(iso) });
  assert.equal(statDay({ time: ts("2026-12-28T04:11:12Z"), collectedAt: ts("2026-12-29T02:00:00Z") }), "2026-12-28");
  assert.equal(statDay({ collectedAt: ts("2026-12-29T02:00:00Z") }), "2026-12-29");
  const { statsDelta } = await import("../src/store.js");
  assert.deepEqual(statsDelta([{ time: ts("2026-12-28T04:11:12Z"), collectedAt: ts("2026-12-29T02:00:00Z"), channel: "clien", sentiment: "neg" }]).hour, { "13": 1 });
});

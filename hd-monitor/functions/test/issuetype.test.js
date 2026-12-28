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

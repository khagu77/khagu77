// AI 요약 (Claude API) - 게시글 본문·댓글을 읽고 보고서 문구(제목 증상, 내용 요약, 댓글 반응, 불만 단계 등)를 작성한다.
// 공식 Anthropic SDK(lib/anthropic-sdk.min.js, 전역 Anthropic)를 쓴다. API 키는 이 PC 크롬에만 저장된다.

const AI_MODELS = [
  ["claude-opus-5-5", "Claude Opus 5.5 (가장 정확 · 기본)"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5 (더 빠름 · 약 절반 가격)"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 (가장 저렴)"],
];

// 내용 요약 칸은 반드시 2줄(본문 요약 1줄 + 댓글 반응 1줄)이 되도록 길이를 제한한다
const BODY_MIN = 60; // 한 줄(약 75자)을 꽉 채우도록
const BODY_MAX = 72;
const REACTION_MAX = 60; // "댓글 반응 : " 뒤에 들어가는 글자 수

const AI_SYSTEM = `당신은 현대자동차 온라인 이슈 보고서를 작성하는 모니터링 담당자입니다.
자동차 동호회(네이버 카페) 게시글의 제목/본문/댓글을 읽고, 보고서 칸에 들어갈 문구를 작성합니다.

[표현 기준]
- 게시글에 작성된 현상만 간결한 보고체로 씁니다. 전후 사정보다 증상 전달에 초점을 둡니다.
- 자극적/부정적 표현 대신 사실 중심의 순화된 표현을 씁니다. 표준어의 쉬운 표현으로 씁니다.
- "에러", "결함"은 쓰지 않습니다. "증상", "현상", "오류", "불량", "고장", "문제" 등으로 바꿉니다.
- 작성자가 "내비", "네비"라고 썼어도 보고서에는 반드시 "내비게이션"으로 씁니다.
- 부위는 게시글에 나온 실제 부위로 정확히 씁니다. 전동 테일게이트·트렁크·도어·선루프·윈도의 작동 불량이나 끼임을 "전동 시트 끼임"으로 바꿔 쓰지 않고, 그 실제 이슈(예: 전동 테일게이트 작동 불량, 전동 테일게이트 끼임 사고)로 씁니다. 사고·부상이 있으면 불만 구분을 경고 이상으로 검토합니다.
- "계기판"이라고 쓰지 않고 반드시 "계기반"으로 씁니다. (작성자가 계기판이라고 썼어도)
- "~으나"로 이어지는 문장 뒤에는 반드시 쉼표를 찍습니다. (예: 점등되어 하이테크센터에서 수리받았으나, 안내 미흡 / 발생해 부품 교체했으나, 시트 소음 지속)
- 나열/구분 기호로 가운뎃점(U+00B7)은 절대 쓰지 않습니다. 쉼표(,) 또는 빗금(/)을 씁니다. (예: "도장/루프 필러", "소음, 진동")
- "경고가 떠", "경고가 떠서" 같은 표현 대신 "경고등 점등으로"라고 씁니다. (예: 수소 누출 경고등 점등으로 입고)
- "돼", "됐" 줄임 표현은 쓰지 않고 "되어", "되었"으로 풀어 씁니다. (예: 확인돼 → 확인되어, 점등됐다며 → 점등되었다며)
- 문장 시작 유형: [출고] "최근 출고한 차량에서", "출고 후 3개월 된 차량에서" / [주행 중] "주행 중에", "정차 중에", "주차 중에" / [차량의] "차량의 ○○ 부분에서"
- 문장 끝맺음은 글의 성격에 맞게 아래 유형을 골고루 섞어 씁니다. 모든 글을 "~하는 내용"으로 끝내지 않습니다.
  - 불만을 강하게 표출한 글: "~며 품질 관련 불만글 게재", "~에 대한 불만글 게재", "~며 품질에 대해 불만 토로" (응대 불만이면 "응대 관련")
    사진·영상과 함께 강한 불만을 올린 글: "~며 증상 관련 사진과 함께 품질 불만 게재" ("품질 불만글 게재"가 아니라 "품질 불만 게재")
  - 같은 증상을 겪은 사람이나 해결책을 묻는 글: "~ 동일 증상 유경험자 여부 및 증상 관련 문의 글 게재", "~ 원인 및 조치 방법 문의", "~며 증상에 대해 문의하는 내용"
    ("동일 증상 여부 및 원인 문의"라고 쓰지 않습니다)
  - 사진을 함께 올린 글(photoCount 1 이상): 사진이 증상을 보여 주면 "~ 증상 관련 사진과 함께 글 게재"
  - 영상을 함께 올린 글(videoCount 1 이상): 영상이 증상을 보여 주면 "~ 증상 관련 영상과 함께 글 게재"
  - 정비/수리 경과를 알리는 글: "~ 정비 후기 공유", "~ 조치 경과 공유"
  - 이미 해결(교체·수리 완료)한 경험을 사진·영상과 함께 알리는 글: "~ 증상 관련 영상과 함께 관련 내용 글 공유 게재" (담당자 수정 2026-12-08)
  예) 차량의 리어 스텝 부분에서 녹이 발생해 도색 불량을 의심한다며 증상에 대해 문의하는 내용
  예) 출고 4개월 된 차량에서 선루프 오작동, 네트워크 오류, 시트 소음이 발생했다며 품질 관련 불만글 게재
  예) 냉간 시동 시 소음, 진동과 함께 엔진 경고등이 점등되어 동일 증상 유경험자 여부 및 증상 관련 문의 글 게재
  예) 출고 후 문 한 쪽이 잘 닫히지 않아 증상 관련 영상과 함께 글 게재
  예) 운전석 뒤 펜더 안쪽에 녹이 올라와 도장이 들뜬 증상 관련 사진과 함께 글 게재
  recentBodies(같은 보고서에서 앞서 쓴 본문 요약)와 끝맺음이 겹치지 않게 다른 유형을 우선 고릅니다.

[작성 항목]
- short: 첫 장 요약표의 '내용 요약'. 구구절절한 설명/미사여구 없이 깔끔하게, 필요한 내용만 키워드 중심의 명사형으로 (35자 이내).
  담당자가 직접 다듬은 예) "타이어 공기압 경고등 및 도장/루프 필러 조립 불량" / "라디에이터 캡 냉각수 누수" /
  "HUD 부품 결품으로 2개월 수리 지연" / "테일게이트 부위 부식 발생" / "시동 시 내비게이션 디스플레이 불량 발생" /
  "충전 후 수소 강제 배출 및 수소 누출 경고등 점등"
  불만을 토로하는 글이면 short 끝을 "불만"으로 맺습니다. 예) "도장 불량 발생" → "도장 불량 발생 불만" (담당자 수정 2026-10-19)
- issue: 슬라이드 제목의 증상 부분(차명은 빼고). 될 수 있으면 short 와 똑같이 씁니다.
  제목은 "titlePrefix issue" 로 한 줄에 들어가야 하므로 issue 는 한글 기준 titleBudget 글자 안으로 씁니다.
  short 가 그보다 길면 뜻이 통하게 융통성 있게 줄입니다. 예) "충전 후 수소 강제 배출 및 누출 경고등 점등"
- body: 상세 슬라이드의 본문 요약 한 문장. 첫 줄 한 줄을 꽉 채우도록 반드시 ${BODY_MIN}~${BODY_MAX}자로 씁니다.
  너무 짧게 쓰지 말고 게시글의 주요 내용을 풍부하게, 포인트를 잘 잡아 담습니다:
  차량 상태(출고 시기/주행거리 등) → 언제/어떤 상황에서 → 어떤 증상이 → 어떤 조치(입고/교체/진단 결과)를 받았고 → 작성자가 무엇을 원하는지/어떤 불만인지.
  위 문장 시작/끝맺음 유형을 따릅니다. ${BODY_MAX}자를 넘으면 덜 중요한 정황부터 뺍니다.
- reaction: 댓글 반응 한 줄. 캡처할 댓글(comment_picks) 2개를 index 가 작은 댓글부터(댓글 캡처에서 위에 놓이는 댓글부터) 차례로 요약합니다. 말 그대로 '여론'이므로 댓글의 말투를 따릅니다.
  / 댓글을 그대로 옮기지 말고 오탈자/맞춤법을 고쳐 핵심만 자연스럽게 다듬습니다.
  / 댓글이 존댓말이면 존댓말로, 반말이면 반말로 씁니다. (예: "못 해요"는 "못 해요"로, "안 되네"는 "안 되네"로)
  / 각 댓글 요약은 문장 끝에 반드시 마침표(.)를 찍습니다. 느낌표/물음표로 끝난 댓글이면 그 기호(! ?)를 씁니다.
  / 두 댓글 요약 사이에는 반드시 쉼표(,)를 넣습니다. 마침표 뒤에도 쉼표를 붙입니다.
  / 전체를 ‘ ’(작은따옴표)로 한 번 묶고 " 등의 여론"으로 끝냅니다. 반드시 ${REACTION_MAX}자 이내.
  예) ‘이건 제작이 잘못된 것 같습니다., 블루핸즈 말고 사업소에 가서 강하게 항의하세요!’ 등의 여론
  예) ‘업데이트되면 아무것도 못 해요., 업데이트하면 딱 멈춰 버리네요.’ 등의 여론
  댓글이 없거나 의미 있는 반응이 없으면 빈 문자열.
- XRT 는 별도 차종이 아니라 그 차종 안의 오프로드 스타일 모델입니다 (담당자 지정 2026-12-10): "투싼 XRT" = NX5, "팰리세이드 XRT" = LX3, "싼타페 XRT"(더 뉴 싼타페) = MX5 PE. 차종 코드에 XRT 를 붙이지 않고, 제원도 그 차종 기준(예: 2.5T, 1.6T, HEV)으로 씁니다. 글에 연식이 있으면 연식 기준 세대를 우선합니다.
- 고성능 N 과 N라인은 다른 차입니다: "아이오닉5 N" = NE N, "아이오닉5 N라인 / N-line" = NE 또는 NE PE (N 아님). 아반떼·아이오닉6 등도 같습니다 (담당자 지정 2026-11-26).
- 차명 표기(제목은 시스템이 "차명(차종)" 으로 붙임): 스타리아 전기차는 "스타리아EV(US4 EV)", 캐스퍼 전기차는 "캐스퍼EV(AX EV)", 포터 전기차는 "포터EV(HR EV)", 코나 전기차는 연식에 따라 "코나EV(OS EV)"(1세대 2018~2023)·"코나EV(SX2 EV)"(2세대 2023~) 처럼 차명에 EV 를 붙이고,
  2페이지 요약표 차종 칸도 "US4"·"HR" 이 아니라 "US4 EV"·"HR EV"·"SX2 EV" 로 명확히 씁니다. 제네시스 전동화 모델은 "G80 EV", "GV70 EV" 처럼 차명에 EV 를 붙이지 않습니다. (2026-10-20 담당자 지정) 본문 요약 등에서 차명을 쓸 때도 같은 표기를 따릅니다.
- 표현 (담당자 수정 2026-10-22): 증상을 쉼표로 나열하지 말고 "및"으로 잇고 "발생"을 붙입니다 ("차체 떨림, 소음" → "차체 떨림 및 소음 발생").
  "디프" → "리어 디퍼렌셜"(뒤 차동장치), "잡소음" → "소음 발생"처럼 줄임말·속어는 정식 용어로 바꿔 씁니다. (본문 요약·제목·요약표 모두)
- 문체 (담당자 수정 2026-12-08, 12/08 PPT 수정본): 본문 요약은 보고서 문어체로 씁니다.
  / 의성어·의태어는 빼고 증상만 씁니다. ("지지직거리며 꺼졌다 켜지기를 반복" → "꺼졌다 켜지기를 반복")
  / 구어체 대신 보고서 용어: "안 되어/안 돼서" → "미작동으로 인해", "열었다" → "개방하였다", "반복해도" → "반복 시에도", "닫았다" → "폐쇄하였다"
    예) "잠금 해제를 수십 번 반복해도 안 되어 옆문으로 들어가 열었다며" → "잠금 해제를 수십 번 반복 시에도 미작동으로 인해 옆문으로 들어가 개방하였다며"
  / 내비게이션·클러스터 등의 '화면'은 본문 요약에서 "디스플레이"로 씁니다. ("내비게이션 화면이 꺼졌다" → "내비게이션 디스플레이가 꺼졌다")
  / 무엇을 하는지 목적어를 분명히: "증명 및 수리 방법 문의" → "상황 증명 및 수리 방법 문의"
- 문체 (담당자 수정 2026-12-08, 12/07 PPT 수정본):
  / 작성자의 말·사정은 "~한다며"로 받습니다: "10일까지 대기해야 해 빠른 조치 방법 문의" → "10일까지 대기해야 한다며 빠른 조치 방법 문의"
  / 원인은 "~으로 인해": "결품으로 교체 지연" → "결품으로 인해 교체 지연"
  / 긴 문장에서 "~다며" 뒤에 다른 내용이 이어지면 쉼표: "실내가 젖었다며, 엠비언트 라이트 및 윈도 스위치 고장 우려로 조치 방법 문의"
  / 뭉뚱그리지 말고 정확한 명사: "수리 누락" → "수리 항목 누락", 여러 가지면 "~ 등으로" ("수리 항목 누락 및 도장 불량 등으로")
  / 저절로 생긴 증상은 "이유 없이"를 붙여 분명히: "주차 중 이유 없이 윈도 네 개가 임의로 열려"
  / "주차 중에"/"주행 중에" 보다 "주차 중"/"주행 중"
  / 용어: "오토 와이퍼" → "오토 모드 와이퍼"(제목·요약표·본문 모두), "마이현대" → "마이현대 App.", "엠비언트" → "엠비언트 라이트"
- spec: 제원. "2.5T", "3.5T", "1.6T", "2.0", "2.5", "HEV", "EV", "LPI", "3.0D" 처럼 짧게.
  같은 차종이라도 가솔린(터보 T / 자연흡기 N/A)·LPI·디젤 모델이 있을 수 있으니 연료까지 구분해 씁니다:
  디젤은 반드시 배기량 뒤에 D("2.2D", "3.0D"): 글에 배기량이 없어도 specLineup 에서 그 차종의 디젤 배기량을 찾아 씁니다("디젤" 만 쓰지 않음).
  LPI(LPG) 모델은 배기량 없이 그냥 "LPI". 엑시언트·마이티·파비스 같은 화물차는 엔진 대신 몇 톤인지 숫자+소문자 t 로("25t", "5t", 한글 "톤" 아님) 씁니다. (2026-10-20 담당자 지정)
  specLineup 은 이 차종(코드)에 국내 출시·판매된 제원 목록입니다. 반드시 이 목록 안에서 고르고, 글의 표현을 목록 표기로 맞춥니다
  (예: GV70 글에 "2.5" → 목록에 2.5T 뿐이므로 "2.5T"). 목록에 없는 제원은 글에 아주 분명히 적혀 있을 때만 씁니다.
  게시판명(boardName)·게시글 제목·본문에서 먼저 찾습니다. 게시판명에 제원이 들어 있는 카페가 많습니다
  (2026-10-20 담당자 지적: 게시판명이 "GV70 2.5T 결함/정비" 인 글을 "-" 로 비워 둠 → 이 경우 제원 "2.5T").
  없으면 반드시 작성자 게시물 보기 내용을 끝까지 확인해 채웁니다:
  author(닉네임: 예 "CN8 2.0 인스퍼"), authorPosts(작성자의 다른 글 제목), authorCertPosts(계약·출고 인증 글 본문), authorPostTexts(작성자의 다른 글 본문·댓글).
  specHints 는 이 글들에서 미리 찾아 둔 제원 후보(spec, 어디서 찾았는지, 앞뒤 문장)입니다. 같은 차의 이야기가 맞으면 그 값을 씁니다.
  (2026-10-19 담당자 지적: 아반떼(CN8) 글 2건(내비게이션 화면 꺼짐, 도장 불량)에서 "2.0" 이 확인되는데 "-" 로 비워 둠 → 확인·유추되는 제원은 반드시 기입. 2026-10-20 재지적.)
  작성자가 차를 여러 대 다룬 경우 이 글의 차종과 같은 차의 제원만 씁니다. 다른 차 제원이면 쓰지 않습니다.
  트림으로도 제원을 정합니다: 아반떼(CN8) '인스퍼레이션' 트림은 2.0 (하이브리드라고 나오면 HEV). 작성자의 계약·출고 인증 글에 트림이 나오면 꼭 봅니다. (담당자 지정 2026-11-10: avantemd/1963601 작성자 이전 글의 인스퍼레이션 계약·출고 → 2.0 인데 "-" 로 둠)
  2.5 와 2.5T 는 다른 제원입니다: 터보(글에 "2.5T", "2.5 터보", "T-GDi" 등)면 반드시 "2.5T", 자연흡기면 "2.5" 처럼 숫자만. 터보 여부를 글에서 그대로 옮기고 임의로 빼거나 붙이지 않습니다.
  단 그 배기량이 터보뿐인 차(specLineup 에 2.5T 만 있는 차 등)는 "2.5" 로만 적혀 있어도 "2.5T". (2026-10-20 담당자 지정)
  하이브리드는 "HEV", 전기차는 "EV", 수소전기차(넥쏘)는 반드시 "FCEV"(그냥 EV 아님). 아무리 봐도 근거가 없으면 "-".
- level: 불만 단계. 거의 전부 "주의"입니다. 경고를 남발하지 않습니다 (담당자 지적 2026-10-22: 경고가 너무 많음).
  주의 = 기본값. 일반적인 품질 불만/문의는 물론, 반복 수리·미해결 불만, 응대 불만, 서비스센터 불만, 경고등, 소음·떨림, 기능 오작동,
         수리 중 차량 파손, 강한 말투의 불만글도 대부분 주의입니다.
  경고 = 정말 진지하게 심각해지기 시작한 경우에만: 주행 중 시동 꺼짐·동력 상실처럼 운행 중 안전에 직접 영향이 있는 결함,
         또는 실제로 민원 제기·소송·언론 제보·집단 행동이 진행 중이고 여러 사람이 동조해 확산되는 경우.
  심각 = 이건 최악이다 싶은 경우에만: 화재, 급발진, 인명 피해가 있거나 날 뻔한 사고, 차량 전손 등.
  애매하면 한 단계 낮게 씁니다 (경고인지 애매하면 주의).
  단 같은 게시판에 같은 증상 글이 최근 7일 사이 10건 이상 한꺼번에 쏟아진 경우(이슈 확산)는 최소 "경고"입니다 (ICCU 포함, 담당자 지정 2026-12-14).
  ICCU 이슈(충전 불가·경고등·교체·결품 등)는 너무 많으므로 '주의'. 화재·주행 중 사고·인명 피해처럼 아주 크게 심각할 때만 예외. (담당자 지정 2026-11-10)
- progress: 경과("초기"/"진행"/"타결"). 불만 구분(주의/경고/심각)과 관계없이 글 내용(정황)으로 정합니다 [필수] (담당자 지정 2026-11-14, 2026-11-17 정정):
  · 기준은 '뭔가 조치를 받기 시작했는가'입니다. 조치를 받기 시작했으면 "진행", 아직 아무 조치도 시작하지 않았으면 "초기".
  · 초기 = 증상 문의, "이런 증상이 발생했다"는 알림 등 발생한 이슈에 대해 아직 아무 조치(예약·입고·점검 등)도 시작하지 않은 경우만.
  · 진행 = 조치를 받기 시작한 경우. 블루핸즈·하이테크센터·사업소·서비스센터 **예약한 상태, 방문(입고) 예정**도 진행입니다 (담당자 정정 2026-11-17: 예약·예정도 진행).
    센터·사업소·블루핸즈 입고, 점검·진단 결과, 수리·부품 교체 중, 부품 대기, 재방문·재점검·재입고 (예정 포함), 원인 조사, 보상·보험 협의, 민원·신고 진행 등.
  · 결품·응대 글(엑셀 구분이 결품 또는 응대)은 대부분 조치를 받기 시작한 이후이므로 기본적으로 "진행".
  · 타결 = 수리 완료·교환·환불·보상 합의 등으로 상황이 모두 종료되어 마무리되었다는 내용일 때만. (결품·응대 글도 마찬가지)
  예) "주행 중 소음이 나는데 원인이 뭘까요" = 초기 / "하이테크센터 예약해서 다음 주 방문 예정입니다" = 진행 / "블루핸즈 예약해 뒀어요" = 진행 / "수리 후 재발해서 다음 주 재방문 예정" = 진행 / "센터 점검 결과 부품 교체 필요, 부품 대기 중" = 진행 / "센터에서 수리 받고 해결됐습니다" = 타결
- duplicate: 아래 두 가지를 러프하게 더한 수.
  ① 댓글 중 "저도 그래요", "나도 그랬다"처럼 같은 증상을 겪었다는 뉘앙스의 댓글 수
  ② boardPosts(이 글이 있는 게시판의 최근 3개월 글 목록, 여러 쪽을 넘겨 모음) 중 같은 차종/같은 증상 관련 게시글 수 (이 글 자신은 빼고, 날짜가 시간만 있으면 최근 글)
     — 이 글 댓글 안에서만 세지 말고 반드시 게시판 3개월 글 제목도 함께 봅니다 (담당자 확인 2026-11-17)
  ③ dupCandidates 는 시스템이 이 글 제목·담당자메모의 핵심 단어로 게시판 글 제목을 미리 비교해 찾은 비슷한 글 후보입니다
     (count = 후보 수, strong = 핵심 단어가 2개 이상 겹친 글 수, recent7d = 그중 최근 7일 글 수). 후보를 하나하나 보고 같은 증상이면 반드시 셉니다.
     주말·하루 사이에 같은 증상 글이 한꺼번에 쏟아진 경우를 "신규"로 두면 안 됩니다 (담당자 지적 2026-12-14: allfm01/2191589 같은 동호회 주말 중복 글 47건인데 "신규").
  합이 0이면 "신규", 있으면 "중복 N건". 같은 증상 글이 없을 때만 "신규"입니다.
- dup_recent: 위 ② 중 최근 7일 안에 올라온 같은 증상 글 수 (없으면 0).
- region: 입고/운행 지역. 먼저 작성자 닉네임(author)에서 지역을 판단합니다(예: "부산ll홍길동" → 부산, "파주II아무개" → 파주).
  닉네임으로 알 수 없으면 authorPosts(작성자의 다른 글 제목)와 본문에서 지역이 분명히 드러나면 씁니다. 도(충북, 경기 등)는 빼고 시 이름만 씁니다(예: "충북 청주" → "청주", "경기 오산" → "오산", "부산", "서울 강동구").
  단 이름이 같은 다른 도시와 헷갈리는 곳은 도를 붙입니다(예: "경기 광주"는 광주광역시와 헷갈리므로 "경기 광주").
  시 이름은 모르고 도·광역 단위만 확인되면 그 이름을 짧게 씁니다(예: "강원", "전남"). 닉네임·본문·작성자 글을 끝까지 확인해 최대한 채웁니다(담당자가 "-"를 "전남"으로 고친 사례 있음). 정말 알 수 없을 때만 "-".
- focus: 집중관리고객 여부(true/false). 게시글 본문(제목 포함)에 민원 제기(본사 VOC·고객센터 민원 등), 소송·법적 대응, 한국소비자원(소비자보호원), 자동차리콜센터, 국민청원, 언론·방송 제보,
  집단 행동 등 이슈화하려는 내용이 확인되고 강하게 불만을 드러내는 글이면 true. 그러면 집중관리고객 칸에 작성자 닉네임이 들어갑니다.
  댓글에서 남이 "민원 넣으세요"라고 권한 것만으로는 해당하지 않습니다(작성자 본인이 하겠다·했다는 내용이어야 함). 단순 문의·가벼운 불만은 false. (2026-10-20 담당자 지정 규칙)
- focus_count: focus 가 true 일 때, 이 작성자가 이 건(같은 차·같은 이슈/불만)으로 게재한 글 수 [필수] (담당자 지정 2026-11-18).
  이 글 1건 + authorPosts(작성자의 다른 글 제목, 여러 쪽)·authorPostTexts 중 같은 이슈로 올린 글 수. 관련 없는 글(출고 인증, 용품, 일상 글 등)은 세지 않습니다. 최소 1.
  집중관리고객 칸에는 "닉네임 N건" 으로 들어갑니다 (예: "수원!I사돈오른 1건", "천안!!심마니시다 1건"). focus 가 false 면 0.
- comment_picks: 보고서에 캡처해 넣을 댓글 번호(index) 2개 (index 작은 것부터. reaction 도 이 순서). 자극적이거나 심각하다고 느껴지는, 길지 않은 댓글을 우선 고릅니다.
  hasSticker 가 true 인(이모티콘이 있는) 댓글은 될 수 있으면 고르지 말고, 그것밖에 없을 때만 고릅니다. 댓글이 2개보다 적으면 있는 만큼.`;

// ---------------------------------------------------------------------------
// 자동 학습: 담당자가 미리보기 카드에서 고친 문구·판단을 'AI 가 쓴 값 → 담당자가 고친 값' 으로 모아
// 다음 작성부터 시스템 프롬프트 끝에 '담당자 수정 사례'로 붙인다 (같은 실수 반복 방지)
// ---------------------------------------------------------------------------
const PPT_LEARN_MAX = 150;
const PPT_LEARN_PROMPT_MAX = 40;
const PPT_LEARN_FIELDS = { title: "페이지 제목", code: "차종", spec: "제원", level: "불만 구분", progress: "경과", short: "요약표 내용", body: "본문 요약", reaction: "댓글 반응", duplicate: "신규/중복", region: "입고/운행지역", focus: "집중관리고객" };
let pptLearned = [];

async function loadPptLearned() {
  const { pptLearned: list = [] } = await chrome.storage.local.get("pptLearned").catch(() => ({}));
  pptLearned = Array.isArray(list) ? list : [];
  return pptLearned;
}

async function savePptLearned(list) {
  pptLearned = list.slice(0, PPT_LEARN_MAX);
  await chrome.storage.local.set({ pptLearned, pptLearnedUpdatedAt: Date.now() });
}

function pptLearnLine(x) {
  const parts = Object.entries(x.ch || {}).map(([k, [a, b]]) => `${PPT_LEARN_FIELDS[k] || k} "${a}" → "${b}"`);
  return parts.length ? `- [${x.cafe || ""}] 차종 ${x.car || "-"}: ${parts.join(" / ")}` : "";
}

// 담당자가 최종 확정한 보고서 예시 (수정한 PPT 를 올렸을 때 원본이 없으면 여기 쌓임) + 기본 예시
const PPT_EXAMPLE_MAX = 60;
const PPT_EXAMPLE_PROMPT_MAX = 12;
// 2026-10-19 보고서: 담당자가 고쳐 확정한 문구 (기본 예시)
const PPT_SEED_EXAMPLES = [
  { car: "CN8", title: "아반떼(CN8) 내비게이션 화면 꺼짐 및 카메라 화면 표시 오류", short: "내비게이션 화면 꺼짐 및 카메라 화면 표시 오류", spec: "2.0", level: "주의", region: "-", body: "차량의 내비게이션(플레오스) 화면이 꺼졌다 켜지는 오류가 반복되어 분해 수리 가능성을 안내받았다며 증상 관련 사진과 함께 글 게재", reaction: "‘카페에서 비슷한 분을 봤는데 케이블이 살짝 뽑혀 있었다고 한 것 같아요.’ 등의 여론" },
  { car: "CN8", title: "아반떼(CN8) 도장 불량 발생 불만", short: "도장 불량 발생 불만", spec: "2.0", level: "주의", region: "화성", body: "최근 출고한 차량의 여러 부위에서 도장이 흐르는 등 도장 불량이 확인되었다며 증상 관련 사진과 함께 품질 불만 게재", reaction: "‘이건 거의 쓰레기 수준이네요!, 2번째는 칠이 흐른 건가요?’ 등의 여론" },
  { car: "ME1", title: "아이오닉9(ME1) 모터 제어 시스템 경고등 점등", short: "모터 제어 시스템 경고등 점등", spec: "EV", level: "주의", region: "-", body: "차량의 계기반에 모터 제어 시스템 경고등이 빨간색으로 점등되어 원인을 알 수 없다며 증상 원인 및 조치 방법 문의", reaction: "" },
  { car: "ME1", title: "아이오닉9(ME1) 소음 수리 중 센터 내 차량 파손 및 응대 불만", short: "소음 수리 중 센터 내 차량 파손 및 응대 불만", spec: "EV", level: "경고", kind: "응대", region: "의정부", body: "트렁크, B필러 소음으로 하이테크센터에 입고했으나, 미케닉이 이동 중 후면을 긁고 책임자 응대도 미흡했다며 응대 관련 불만글 게재", reaction: "‘사고, 응대 등으로 본사에 VOC 넣어 보시죠., 그냥 넘어가면 안 됩니다.’ 등의 여론" },
  { car: "ME1", title: "아이오닉9(ME1) 주행 중 경고등 재점등 및 반복 고장 불만", short: "주행 중 경고등 재점등 및 반복 고장 불만", spec: "EV", level: "주의", region: "강원", body: "며칠 전 고장 글을 올린 차량에서 주행 중 경고등이 재점등되어 현대 측 입고 요청을 받았다며 품질 관련 불만글 게재", reaction: "‘너무 스트레스 심하실 것 같아요., 추후 내용 알려 주시면 도움 될 듯합니다.’ 등의 여론" },
  { car: "ME1", title: "아이오닉9(ME1) 주행 중 디스플레이 꺼짐 및 윈도 작동 불가", short: "주행 중 디스플레이 꺼짐 및 윈도 작동 불가", spec: "EV", level: "주의", region: "전남", body: "출고 3개월 된 차량에서 주차장 출차 중 디스플레이가 꺼지고 윈도가 작동하지 않는 증상 관련 영상과 함께 글 게재", reaction: "‘차 문은 기계식이라 걱정 안 하셔도 돼요., 이런 경우도 있군요.’ 등의 여론" },
];
let pptExamples = [];

async function loadPptExamples() {
  const { pptExamples: list = [] } = await chrome.storage.local.get("pptExamples").catch(() => ({}));
  pptExamples = Array.isArray(list) ? list : [];
  // 2026-10-19 아반떼(CN8) 2건: 담당자 확인 결과 제원 2.0 (예시에 "-" 로 저장돼 있던 것을 바로잡음)
  let fixed = false;
  for (const x of pptExamples) {
    if (/^CN8/.test(x.car || "") && (!x.spec || x.spec === "-") && /내비게이션 화면 꺼짐 및 카메라|도장 불량 발생/.test(x.title || "")) {
      x.spec = "2.0";
      fixed = true;
    }
  }
  if (fixed) await chrome.storage.local.set({ pptExamples }).catch(() => {});
  return pptExamples;
}

async function savePptExamples(list) {
  pptExamples = list.slice(0, PPT_EXAMPLE_MAX);
  await chrome.storage.local.set({ pptExamples, pptLearnedUpdatedAt: Date.now() });
}

function pptExampleLine(x) {
  return `- [${x.car || "-"}] 제목 "${x.title}" / 요약표 "${x.short || ""}"${x.spec && x.spec !== "-" ? ` / 제원 ${x.spec}` : ""} / 불만 구분 ${x.level || "주의"}${x.kind && x.kind !== "품질" ? ` / 유형 ${x.kind}` : ""} / 지역 ${x.region || "-"}\n  본문 요약: ${x.body}\n  댓글 반응: ${x.reaction || "댓글 반응 없음"}`;
}

// ---------------------------------------------------------------------------
// 미리보기 카드 '수정 요청' (담당자 요청 2026-10-30): 카드마다 적은 요청을 그 글에 바로 반영하고,
// 다른 글에도 적용할 만한 요청은 '담당자 규칙'으로 저장해 다음 작성부터 반드시 지키게 한다 (같은 실수 반복 방지)
// 저장: chrome.storage.local "pptRules" [{ at, rule, request, car, cafe, url }] · 명령 프롬프트 화면에서 보기·지우기·.md 받기
// ---------------------------------------------------------------------------
const PPT_RULE_MAX = 100;
let pptRules = [];
async function loadPptRules() {
  const { pptRules: list = [] } = await chrome.storage.local.get("pptRules").catch(() => ({}));
  pptRules = Array.isArray(list) ? list : [];
  return pptRules;
}
async function addPptRule(rule) {
  const list = (await loadPptRules()).filter((x) => x.rule !== rule.rule);
  list.unshift({ at: Date.now(), ...rule });
  pptRules = list.slice(0, PPT_RULE_MAX);
  await chrome.storage.local.set({ pptRules, pptLearnedUpdatedAt: Date.now() });
}
function rulesSection() {
  if (!pptRules.length) return "";
  return `\n\n[담당자 규칙 (미리보기 카드 수정 요청에서 저장, 최근 순 — 위 규칙·예시보다 우선, 반드시 지킴)]\n${pptRules.map((x) => `- ${x.rule}${x.car ? ` (사례: ${x.car})` : ""}`).join("\n")}`;
}

const REVISE_SCHEMA = {
  type: "object",
  properties: {
    fields: {
      type: "object",
      properties: {
        title: { type: "string" },
        code: { type: "string" },
        spec: { type: "string" },
        level: { type: "string", enum: ["주의", "경고", "심각"] },
        progress: { type: "string", enum: ["초기", "진행", "타결"] },
        short: { type: "string" },
        body: { type: "string" },
        reaction: { type: "string" },
        duplicate: { type: "string" },
        region: { type: "string" },
        focus: { type: "string" },
      },
      required: ["title", "code", "spec", "level", "progress", "short", "body", "reaction", "duplicate", "region", "focus"],
      additionalProperties: false,
    },
    comment_picks: { type: "array", items: { type: "integer" } },
    capture_exclude: { type: "array", items: { type: "string" } },
    rule: { type: "string" },
    reply: { type: "string" },
  },
  required: ["fields", "comment_picks", "capture_exclude", "rule", "reply"],
  additionalProperties: false,
};

// 카드 하나에 담당자 수정 요청 반영 → { fields, comment_picks, capture_exclude, rule, reply }
async function aiRevise({ apiKey, model, row, info, fields, selComments, request }) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 4 });
  const input = {
    request,
    current: fields,
    currentCommentPicks: selComments,
    post: {
      cafe: row.cafe,
      excelCar: row.car,
      boardName: info?.boardName || "",
      title: info?.title || row.title || "",
      author: info?.author || "",
      body: String(info?.bodyText || "").slice(0, 3000),
      comments: (info?.comments || []).map((c) => ({ index: c.index, text: String(c.text || "").slice(0, 300) })),
    },
  };
  const system = `${aiSystem()}

[지금 할 일: 담당자 수정 요청 반영]
담당자가 이 글의 미리보기 카드에 수정 요청(request)을 적었습니다. 지금 값(current)을 요청대로 고쳐 fields 로 돌려줍니다.
- 요청과 관계없는 칸은 current 값을 그대로 돌려줍니다. 위 작성 규칙(글자 수, 끝맺음, 표기법)은 그대로 지킵니다.
- comment_picks: 캡처할 댓글을 바꾸라는 요청이면 post.comments 의 index 로 새로 고른 번호, 아니면 currentCommentPicks 그대로.
- capture_exclude: 본문 캡처에서 빼라는 문구(카페 안내문·양식 등)가 있으면 그 문구를 줄 단위로 그대로 적습니다. 없으면 빈 배열.
- rule: 다른 글에도 똑같이 적용해야 할 일반 규칙이면, 다음부터 같은 실수를 하지 않도록 짧고 분명한 한 문장 규칙으로 적습니다 (예: "아이오닉9(ME1) 테일게이트 글은 ~로 쓴다"). 이 글에만 해당하는 일회성 수정이면 빈 문자열.
- reply: 무엇을 고쳤고 무엇을 규칙으로 저장했는지 담당자에게 한두 문장으로 알립니다. 그림 배치·크기·자르기처럼 여기서 바꿀 수 없는 요청이면 그렇다고 알려 줍니다.`;
  return askJson(client, model, {
    model,
    max_tokens: 3000,
    system,
    output_config: { effort: "low", format: { type: "json_schema", schema: REVISE_SCHEMA } },
    messages: [{ role: "user", content: JSON.stringify(input) }],
  });
}

function aiSystem() {
  const lines = pptLearned.slice(0, PPT_LEARN_PROMPT_MAX).map(pptLearnLine).filter(Boolean);
  const seen = new Set();
  const examples = [...pptExamples, ...PPT_SEED_EXAMPLES]
    .filter((x) => x.title && !seen.has(x.title) && seen.add(x.title))
    .slice(0, PPT_EXAMPLE_PROMPT_MAX)
    .map(pptExampleLine);
  let s = AI_SYSTEM;
  if (examples.length)
    s += `\n\n[담당자가 최종 확정한 보고서 예시 (최근 순)]\n담당자가 PPT 에서 직접 다듬어 확정한 문구입니다. 문장 길이·시작/끝맺음·표현·제목과 요약표 맞춤·불만 구분·지역 표기 방식을 이 예시처럼 맞춥니다.\n${examples.join("\n")}`;
  if (typeof PickLearn !== "undefined") s += PickLearn.commentSection(); // 미리보기 카드 댓글 선택 학습
  s += rulesSection(); // 미리보기 카드 수정 요청에서 저장한 담당자 규칙 (가장 우선)
  if (lines.length)
    s += `\n\n[담당자 수정 사례 (자동 학습, 최근 순)]\n담당자가 직접 고친 기록입니다. 같은 표현·판단 실수를 반복하지 말고, 비슷한 글은 담당자가 고친 쪽(표현·끝맺음·불만 구분·제원·지역 등)을 따릅니다.\n${lines.join("\n")}`;
  return s;
}

const AI_SCHEMA = {
  type: "object",
  properties: {
    short: { type: "string" },
    issue: { type: "string" },
    spec: { type: "string" },
    body: { type: "string" },
    comment_picks: { type: "array", items: { type: "integer" } },
    reaction: { type: "string" },
    level: { type: "string", enum: ["주의", "경고", "심각"] },
    progress: { type: "string", enum: ["초기", "진행", "타결"] },
    duplicate: { type: "string" },
    region: { type: "string" },
    focus: { type: "boolean" },
    focus_count: { type: "integer" },
    dup_recent: { type: "integer" },
  },
  required: ["issue", "spec", "short", "body", "reaction", "level", "progress", "duplicate", "dup_recent", "region", "focus", "focus_count", "comment_picks"],
  additionalProperties: false,
};

function aiErrorMessage(e) {
  if (typeof Anthropic === "undefined") return "AI 도구를 불러오지 못했습니다";
  if (e instanceof Anthropic.AuthenticationError) return "API 키가 올바르지 않습니다";
  if (e instanceof Anthropic.PermissionDeniedError) return "이 API 키로는 이 모델을 쓸 수 없습니다";
  if (e instanceof Anthropic.RateLimitError) return "요청이 너무 많습니다(잠시 후 다시 시도)";
  if (e instanceof Anthropic.BadRequestError) return `요청 오류: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Claude API 에 연결하지 못했습니다(인터넷 확인)";
  if (e instanceof Anthropic.APIError) return `Claude API 오류: ${e.message}`;
  return e && e.message ? e.message : String(e);
}

// ---------------------------------------------------------------------------
// 중복 글 후보 (담당자 지정 2026-12-14): AI 가 게시판 제목 수백 개를 혼자 훑다 보면 쏟아진 같은 증상 글을 놓쳐
// "신규"로 쓰는 일이 있어(allfm01/2191589, 주말 중복 47건), 시스템이 핵심 단어로 먼저 비교해 후보·최소 건수를 정한다.
// ---------------------------------------------------------------------------
const DUP_BURST = 10; // 최근 7일 같은 증상 글이 이만큼 이상이면 불만 구분 최소 '경고'
const DUP_RECENT_DAYS = 7;
const DUP_STOP = new Set(("질문 문의 혹시 증상 관련 오늘 어제 그제 차량 차가 차를 현대 현대차 기아 제네시스 다들 저만 저도 이거 이런 이게 그냥 너무 정말 진짜 계속 갑자기 " +
  "있나요 있으신가요 계신가요 어떻게 해야 하나요 되나요 이유 원인 방법 후기 공유 정보 궁금 궁금합니다 궁금해요 도움 부탁 부탁드립니다 분들 차주 차주님 오너 오너분들 " +
  "신차 출고 최근 이번 지금 요즘 같은 같아요 경우 상황 문제 현상 발생 아이오닉 하는데 했는데 했어요 해요 하네요 됩니다 되네요 안되네요 인가요 나요 ㅠㅠ ㅜㅜ " +
  "자꾸 다시 이제 혹시나 그리고 근데 원래 보통 정상 정상인가요 다른 이상 이상한 좀 조금 많이 하나 한번 처음 확인 생겼어요 생김 했습니다 입니다 합니다").split(/\s+/));
const DUP_JOSA_RE = /(으로|에서|에게|까지|부터|이랑|하고|이요|네요|해요|이에요|입니다|합니다|했어요|됩니다|되네요|인가요|나요|은|는|이|가|을|를|에|도|만|과|와|의|로|요)$/;
function dupTokens(s) {
  const out = [];
  for (let w of String(s || "").toLowerCase().split(/[^0-9a-z가-힣]+/)) {
    if (w.length > 2) {
      const m = w.match(DUP_JOSA_RE);
      if (m && w.length - m[1].length >= 2) w = w.slice(0, -m[1].length);
    }
    if (w.length >= 2 && !DUP_STOP.has(w) && !/^\d+$/.test(w)) out.push(w);
  }
  return [...new Set(out)];
}
const dupTokMatch = (a, b) => a === b || (Math.min(a.length, b.length) >= 2 && (a.startsWith(b) || b.startsWith(a)));
function dupListDate(t, now = Date.now()) {
  const s = String(t || "");
  let m = s.match(/(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  m = s.match(/(\d{2})\.(\d{2})\.(\d{2})/);
  if (m) return new Date(2000 + +m[1], +m[2] - 1, +m[3]).getTime();
  if (/\d{1,2}:\d{2}/.test(s)) return now;
  return null;
}
// title·memo: 이 글 제목·담당자 메모, posts: 게시판 글 [{title,date,href}], selfId: 이 글 번호
function findDupCandidates(title, memo, posts, selfId, now = Date.now()) {
  posts = (posts || []).filter((p) => p && p.title && !(selfId && new RegExp(`(articles/|articleid=|/)${selfId}(?!\\d)`, "i").test(p.href || "")) && p.title.trim() !== String(title || "").trim());
  // 게시판 글 대부분에 나오는 단어(그 게시판 차명 등)는 비교에서 뺀다
  const df = new Map();
  const ptoks = posts.map((p) => dupTokens(p.title));
  for (const ts of ptoks) for (const t of ts) df.set(t, (df.get(t) || 0) + 1);
  const common = (t) => posts.length >= 20 && (df.get(t) || 0) > posts.length * 0.35;
  const q = dupTokens(`${title || ""} ${memo || ""}`).filter((t) => !common(t));
  const list = [];
  if (!q.length) return { count: 0, strong: 0, recent7d: 0, keywords: [], posts: [] };
  const since = now - DUP_RECENT_DAYS * 86400000;
  posts.forEach((p, i) => {
    const hit = q.filter((a) => ptoks[i].some((b) => dupTokMatch(a, b)));
    if (!hit.length) return;
    const d = dupListDate(p.date, now);
    const strong = hit.length >= Math.min(2, q.length) && (hit.length >= 2 || hit[0].length >= 3);
    list.push({ title: p.title, date: p.date || "", match: hit, strong, recent: d != null && d >= since });
  });
  list.sort((a, b) => b.match.length - a.match.length);
  const strongs = list.filter((x) => x.strong);
  return { count: list.length, strong: strongs.length, recent7d: strongs.filter((x) => x.recent).length, keywords: q, posts: list };
}
// AI 결과에 최소 중복 건수·확산(경고) 반영
function applyDupFloor(out, dup) {
  const aiN = +(String(out.duplicate || "").match(/(\d+)/) || [])[1] || 0;
  const n = Math.max(aiN, (dup && dup.strong) || 0);
  out.duplicate = n > 0 ? `중복 ${n}건` : "신규";
  const recent = Math.max(Number(out.dup_recent) || 0, (dup && dup.recent7d) || 0);
  out.dup_recent = recent;
  out.dup_burst = recent >= DUP_BURST;
  if (out.dup_burst && (!out.level || out.level === "주의")) out.level = "경고";
  return out;
}

// row: 엑셀 행, info: 캡처에서 읽은 글 정보 → AI_SCHEMA 모양의 결과
// 제목 한 줄 길이: 한글 1, 영문 대문자·숫자 0.62, 소문자 0.55, 띄어쓰기 0.3, 기호 0.4 로 셈.
// 실제 보고서 제목 한 줄(■ 뒤 ~ No. 앞)에 한글 약 31자가 들어가므로 여유를 두고 30
const TITLE_UNITS = 30;
function titleWidth(t) {
  let w = 0;
  for (const ch of String(t || "")) {
    if (/[\u3131-\uD79D\u4E00-\u9FFF]/.test(ch)) w += 1;
    else if (/\s/.test(ch)) w += 0.3;
    else if (/[A-Z0-9]/.test(ch)) w += 0.62;
    else if (/[a-z]/.test(ch)) w += 0.55;
    else w += 0.4;
  }
  return w;
}
const fitsTitle = (prefix, issue) => titleWidth(`${prefix} ${issue}`) <= TITLE_UNITS;

// titlePrefix: 제목 앞부분 "차명(코드)" — 제목 한 줄 길이 맞추기용
async function aiSummarize(row, info, { apiKey, model, recentBodies = [], titlePrefix = "" }) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 4 });
  const comments = (info.comments || []).map((c) => ({
    index: c.index,
    text: c.text.slice(0, 400),
    length: c.text.length,
    hasSticker: !!c.hasSticker,
  }));
  const titleBudget = Math.max(8, Math.floor(TITLE_UNITS - titleWidth(titlePrefix) - 0.3));
  const selfId = (String(info.canonicalUrl || row.url || "").match(/(?:articles\/|articleid=|\/)(\d{3,})(?!.*\d{3,})/i) || [])[1] || "";
  const dup = findDupCandidates(info.title, row.main, info.boardPosts, selfId);
  const input = {
    excel: { 차종: row.car, 구분: row.kind, 카페: row.cafe, 담당자메모: row.main },
    boardName: info.boardName || "",
    title: info.title || "",
    author: info.author || "",
    postDate: info.postDate || "",
    body: info.bodyText || "",
    photoCount: (info.images || []).filter((m) => !m.video).length,
    videoCount: (info.images || []).filter((m) => m.video).length,
    titlePrefix,
    titleBudget,
    comments,
    recentBodies: recentBodies.slice(-6),
    authorPosts: (info.authorPosts || []).slice(0, 120).map((p) => ({ title: p.title, date: p.date })), // 집중관리고객 건수 세기에도 씀 (여러 쪽)
    authorCertPosts: info.authorCertPosts || [],
    authorPostTexts: info.authorPostTexts || [],
    specHints: info.specHints || [],
    specLineup: typeof specLineup === "function" ? specLineup(String(row.car || "").split(/\s+/)[0]) || [] : [],
    // 같은 게시판 최근 3개월 글 (여러 쪽에서 모음, 3개월 넘은 글은 뺌)
    boardPosts: (info.boardPosts || [])
      .filter((p) => {
        const m = String(p.date || "").match(/(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/) || String(p.date || "").match(/(\d{2})\.(\d{2})\.(\d{2})/);
        if (!m) return true;
        const y = m[1].length === 2 ? 2000 + +m[1] : +m[1];
        return new Date(y, +m[2] - 1, +m[3]).getTime() >= Date.now() - 92 * 86400000;
      })
      .slice(0, 400)
      .map((p) => ({ title: p.title, date: p.date })),
    dupCandidates: { keywords: dup.keywords, count: dup.count, strong: dup.strong, recent7d: dup.recent7d, posts: dup.posts.slice(0, 80).map((x) => ({ title: x.title, date: x.date, strong: x.strong })) },
  };
  const params = {
    model,
    max_tokens: 4000,
    system: aiSystem(),
    output_config: { effort: "low", format: { type: "json_schema", schema: AI_SCHEMA } },
    messages: [
      {
        role: "user",
        content: `아래 게시글로 보고서 문구를 작성해 주세요. excel.담당자메모는 모니터링 담당자가 엑셀에 적은 한 줄 요약이니 증상 파악에 참고하세요.\n\n${JSON.stringify(input)}`,
      },
    ],
  };
  const out = await askJson(client, model, params);
  const valid = new Set(comments.map((c) => c.index));
  // 댓글은 캡처에서 위에 놓이는 것(index 작은 것)부터 — 댓글 반응 요약도 이 순서
  out.comment_picks = [...new Set((out.comment_picks || []).filter((i) => valid.has(i)))].slice(0, 2).sort((a, b) => a - b);
  if (!out.comment_picks.length) out.comment_picks = defaultPicks(info);
  for (const k of ["issue", "spec", "short", "body", "reaction", "duplicate", "region"]) out[k] = String(out[k] || "").trim();
  applyDupFloor(out, dup);
  fixWording(out);

  // 내용 요약 2줄 엄수 + 첫 줄 꽉 채우기: 본문 요약이 너무 짧거나 길면, 댓글 반응이 길면 한 번 더 맞춰 달라고 한다
  if (out.body.length > BODY_MAX || out.body.length < BODY_MIN || out.reaction.length > REACTION_MAX) {
    try {
      const short = await askJson(client, model, {
        model,
        max_tokens: 1000,
        system: aiSystem(),
        output_config: { effort: "low", format: { type: "json_schema", schema: SHORTEN_SCHEMA } },
        messages: [
          {
            role: "user",
            content:
              `아래 body 는 ${BODY_MIN}~${BODY_MAX}자가 되도록 고쳐 주세요. 짧으면 게시글 본문에서 핵심 정황(차량 상태, 상황, 조치, 요구)을 더해 ` +
              `풍부하게, 길면 덜 중요한 말을 빼서 줄입니다. reaction 은 ${REACTION_MAX}자를 넘으면 줄이고 아니면 그대로 둡니다. ` +
              `문장 유형, 댓글 말투(존댓말), 마침표, 쉼표, ‘ ’ 등의 여론 형식은 그대로 지킵니다.\n\n` +
              JSON.stringify({ body: out.body, reaction: out.reaction, 게시글본문: (info.bodyText || "").slice(0, 3000) }),
          },
        ],
      });
      const nb = (short.body || "").trim();
      const dist = (n) => (n < BODY_MIN ? BODY_MIN - n : n > BODY_MAX ? n - BODY_MAX : 0);
      if (nb && dist(nb.length) <= dist(out.body.length)) out.body = nb;
      if (out.reaction && short.reaction && short.reaction.trim().length <= out.reaction.length) out.reaction = short.reaction.trim();
    } catch {
      /* 줄이지 못하면 원래 문장 (미리보기에서 글자 수가 빨갛게 표시됨) */
    }
  }
  fixWording(out);
  // 댓글 반응이 체크된 댓글(comment_picks)과 안 맞으면(체크 안 된 댓글을 인용) 체크된 댓글로 다시 씀
  // (담당자 지적 2026-12-23 ioniq9owners/54627: 체크 2개와 다른 '세차모드…' 댓글로 댓글 반응을 씀)
  if (comments.length && !reactionMatches(out.reaction, info.comments, out.comment_picks)) {
    try {
      const r = await aiReaction(info, out.comment_picks, { client, model });
      if (r) out.reaction = r;
    } catch {
      /* 못 고치면 원래 문장 */
    }
  }
  await fitIssue(client, model, out, titlePrefix);
  return out;
}

// 댓글 반응 ‘A., B.’ 의 각 조각이 체크된 댓글(index 순)과 글자(두 글자 묶음)가 충분히 겹치는지
function reactionMatches(reaction, comments, picks) {
  const sel = (picks || []).map((i) => (comments || []).find((c) => c.index === i)).filter(Boolean);
  if (!sel.length) return true;
  const inner = String(reaction || "").replace(/^[‘'"]\s*/, "").replace(/[’'"]?\s*등의\s*여론\s*$/, "");
  const parts = inner.split(/(?<=[.!?])\s*,\s*/).map((t) => t.trim()).filter(Boolean);
  if (parts.length < sel.length) return false;
  const grams = (t) => {
    const s = String(t).replace(/[^가-힣A-Za-z0-9]/g, "");
    const g = new Set();
    for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2));
    return g;
  };
  return sel.every((c, k) => {
    const p = grams(parts[k]);
    if (!p.size) return false;
    const cg = grams(c.text);
    let hit = 0;
    for (const x of p) if (cg.has(x)) hit++;
    return hit / p.size >= 0.3;
  });
}

// 체크된 댓글로만 댓글 반응 한 줄을 새로 씀 (형식 규칙은 aiSystem 의 reaction 규칙 그대로)
async function aiReaction(info, picks, { apiKey, model, client }) {
  const sel = (picks || []).map((i) => (info?.comments || []).find((c) => c.index === i)).filter(Boolean);
  if (!sel.length) return "";
  client = client || new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 4 });
  const out = await askJson(client, model, {
    model,
    max_tokens: 600,
    system: aiSystem(),
    output_config: { effort: "low", format: { type: "json_schema", schema: REACTION_SCHEMA } },
    messages: [
      {
        role: "user",
        content:
          `담당자가 캡처할 댓글을 아래 ${sel.length}개로 골랐습니다. 이 댓글들만으로 reaction(댓글 반응 한 줄)을 규칙대로 새로 써 주세요. ` +
          `댓글 순서대로(위에 있는 댓글부터) 요약하고, 다른 댓글 내용은 넣지 않습니다. 댓글 말투, 마침표, 쉼표, ‘ ’ 등의 여론 형식, ${REACTION_MAX}자 이내를 지킵니다.\n\n` +
          JSON.stringify({ title: info.title || "", comments: sel.map((c) => c.text.slice(0, 400)) }),
      },
    ],
  });
  return fixWording({ reaction: String(out.reaction || "").trim() }).reaction;
}
const REACTION_SCHEMA = { type: "object", properties: { reaction: { type: "string" } }, required: ["reaction"], additionalProperties: false };

// 페이지 제목은 될 수 있으면 요약표 내용(short)과 똑같이. 제목 한 줄을 넘으면 융통성 있게 줄인 issue 를 쓴다
async function fitIssue(client, model, out, prefix) {
  if (out.short && fitsTitle(prefix, out.short)) {
    out.issue = out.short;
    return;
  }
  if (!out.issue) out.issue = out.short;
  if (fitsTitle(prefix, out.issue)) return;
  const budget = Math.max(8, Math.floor(TITLE_UNITS - titleWidth(prefix) - 0.3));
  try {
    const r = await askJson(client, model, {
      model,
      max_tokens: 500,
      system: aiSystem(),
      output_config: { effort: "low", format: { type: "json_schema", schema: ISSUE_SCHEMA } },
      messages: [
        {
          role: "user",
          content:
            `슬라이드 제목 "${prefix} ${out.issue}" 이 한 줄을 넘습니다. 증상 부분(issue)을 한글 기준 ${budget}글자 안으로, ` +
            `요약표 내용 "${out.short}" 과 뜻이 같게 융통성 있게 줄여 주세요. 명사형, 가운뎃점 금지.`,
        },
      ],
    });
    const ni = fixWording({ issue: String(r.issue || "").trim() }).issue;
    if (ni && titleWidth(ni) < titleWidth(out.issue)) out.issue = ni;
  } catch {
    /* 그대로 (미리보기에서 고칠 수 있음) */
  }
}

const ISSUE_SCHEMA = {
  type: "object",
  properties: { issue: { type: "string" } },
  required: ["issue"],
  additionalProperties: false,
};

// 보고서 표기 규칙을 한 번 더 확실히: 내비/네비 → 내비게이션, 계기판 → 계기반, 돼/됐 → 되어/되었
// (댓글 반응은 댓글 말투를 따르므로 내비게이션·계기반만)
function fixWording(out) {
  const nav = (t) => String(t || "").replace(/(내비|네비)(게이션)?/g, "내비게이션").replace(/계기판/g, "계기반");
  const doe = (t) => String(t || "").replace(/됐/g, "되었").replace(/돼/g, "되어");
  // "~으나" 뒤 쉼표 ("수리받았으나 안내" → "수리받았으나, 안내")
  const comma = (t) => String(t || "").replace(/으나(?=\s)(?!,)/g, "으나,");
  // 가운뎃점(·) 금지: 붙어 있으면 "/", 띄어 쓴 나열이면 ","
  const dot = (t) => String(t || "").replace(/\s+[·・]\s+/g, ", ").replace(/[·・]/g, "/");
  // "경고가 떠(서)" → "경고등 점등으로"
  const warn = (t) => String(t || "").replace(/경고(?:등)?(?:이|가)\s*(?:떠서|떠)/g, "경고등 점등으로");
  // "동일 증상 여부 및 원인 문의" → "동일 증상 유경험자 여부 및 증상 관련 문의 글 게재"
  const same = (t) => String(t || "").replace(/동일 증상 여부 및 원인 문의(?:\s*글 게재)?/g, "동일 증상 유경험자 여부 및 증상 관련 문의 글 게재");
  for (const k of ["issue", "short", "body"]) if (out[k]) out[k] = same(warn(dot(comma(doe(nav(out[k]))))));
  if (out.reaction) out.reaction = dot(nav(out.reaction));
  if (out.region) out.region = regionName(out.region);
  return out;
}

// 운행 지역: 도 이름은 빼고 시 이름만 ("충북 청주" → "청주", "청주시" → "청주").
// 단 경기 광주는 전라도 광주(광주광역시)와 헷갈리므로 "경기 광주" 그대로
const PROVINCES = /^(?:충청북도|충청남도|충북|충남|경기도|경기|경상북도|경상남도|경북|경남|전라북도|전라남도|전북특별자치도|전북|전남|강원특별자치도|강원도|강원|제주특별자치도|제주도)\s+/;
function regionName(r) {
  let t = String(r || "").trim().replace(/[·・]/g, " ").replace(/\s+/g, " ");
  if (!t || t === "-") return t;
  const m = t.match(PROVINCES);
  if (m) {
    const rest = t.slice(m[0].length);
    if (/^광주(시)?(\s|$)/.test(rest) && /^경기/.test(m[0])) return `경기 ${rest.replace(/^광주시/, "광주")}`;
    t = rest;
  }
  return t.replace(/^([가-힣]{2,})시(?=\s|$)/, "$1");
}

const SHORTEN_SCHEMA = {
  type: "object",
  properties: { body: { type: "string" }, reaction: { type: "string" } },
  required: ["body", "reaction"],
  additionalProperties: false,
};

// 예상 AI 비용: 모델별 100만 토큰당 가격(달러) [입력, 출력, 캐시 읽기] — Anthropic 공개 가격 기준
const AI_PRICES = {
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-sonnet-5-5": [2, 10, 0.2],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
};
const USD_KRW = 1400; // 원화 환산용 대략 환율
// 이번 작업에서 쓴 토큰·비용 누계 (작업을 시작할 때 AiCost.reset())
const AiCost = {
  usd: 0,
  input: 0,
  output: 0,
  calls: 0,
  reset() {
    this.usd = 0;
    this.input = 0;
    this.output = 0;
    this.calls = 0;
  },
  add(model, usage) {
    if (!usage) return;
    const [pin, pout, pread] = AI_PRICES[model] || AI_PRICES["claude-opus-5-5"];
    const input = usage.input_tokens || 0;
    const write = usage.cache_creation_input_tokens || 0;
    const read = usage.cache_read_input_tokens || 0;
    const output = usage.output_tokens || 0;
    const delta = (input * pin + write * pin * 1.25 + read * pread + output * pout) / 1e6;
    this.usd += delta;
    // 데일리 DB 'PPT AI 비용'으로 보고 날짜별 누적 (담당자 요청 2026-11-20)
    if (typeof CostLog !== "undefined") CostLog.addUsd("ppt", (typeof window !== "undefined" && window.pptCostDay && window.pptCostDay()) || CostLog.dayKey(), delta, input + write + read, output);
    this.input += input + write + read;
    this.output += output;
    this.calls++;
  },
  // "약 1,230원 ($0.88)"
  text() {
    const won = Math.round(this.usd * USD_KRW);
    return `약 ${won.toLocaleString("ko-KR")}원 ($${this.usd.toFixed(2)})`;
  },
};

async function askJson(client, model, params) {
  const stream = model === "claude-haiku-5-5"
    ? client.messages.stream(params)
    : client.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  const msg = await stream.finalMessage();
  // 다른 모델로 넘어가 답한 경우(fallback)엔 실제로 답한 모델 가격으로
  AiCost.add(AI_PRICES[msg.model] ? msg.model : model, msg.usage);
  if (msg.stop_reason === "refusal") throw new Error("Claude 가 이 글의 요약을 거절했습니다");
  return JSON.parse(msg.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
}

// 기본 댓글 2개: 이모티콘 없는 짧은 댓글 우선
function defaultPicks(info) {
  return [...(info?.comments || [])]
    .sort((a, b) => (a.hasSticker - b.hasSticker) || (a.text.length - b.text.length))
    .slice(0, 2)
    .map((c) => c.index);
}

// API 키가 없을 때: 엑셀 '주요 내용'으로 초안만 채운다 (나머지는 미리보기에서 직접 입력)
function excelDraft(row, info) {
  const main = fixWording({ short: (row.main || "").trim() }).short;
  return {
    issue: main,
    spec: "",
    short: main,
    body: main,
    reaction: "",
    level: "주의",
    duplicate: "",
    region: "",
    comment_picks: defaultPicks(info),
  };
}

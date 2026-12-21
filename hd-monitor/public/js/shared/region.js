// 동호회 닉네임에서 지역 추정 (예: '싼타페MX5_수원' → 경기 · 수원, '대구팰리' → 대구)
// 닉네임에 적힌 지역일 뿐이라 실제 위치와 다를 수 있음 → 화면에는 '추정'으로만 표시

// 시·도 (지도 id 와 짝)
export const SIDO = {
  서울: "seoul", 부산: "busan", 대구: "daegu", 인천: "incheon", 광주: "gwangju", 대전: "daejeon", 울산: "ulsan", 세종: "sejong",
  경기: "gyeonggi", 강원: "gangwon", 충북: "north-chungcheong", 충남: "south-chungcheong", 전북: "north-jeolla", 전남: "south-jeolla",
  경북: "north-gyeongsang", 경남: "south-gyeongsang", 제주: "jeju",
};
export const SIDO_ORDER = Object.keys(SIDO);

// 닉네임에 쓰이는 이름 → 시·도. 앞쪽이 길이가 긴 이름부터 비교됨 (아래에서 정렬)
const W = {
  서울: "서울 서울시 seoul 강남 강동 강북 강서구 관악 광진 구로 금천 노원 도봉 동대문 동작 마포 서대문 서초 성동 성북 송파 양천 영등포 용산 은평 종로 중랑 잠실 목동 신림 상계 여의도 압구정 청담 반포 왕십리 천호 길음 화곡 등촌 가양 마곡",
  부산: "부산 부산시 busan 해운대 사하 금정 동래 연제 수영구 부산진 영도 센텀 광안리",
  대구: "대구 대구시 daegu 수성구 달서 동성로",
  인천: "인천 인천시 incheon 부평 계양 연수구 송도 청라 검단 남동구 영종 미추홀 주안",
  광주: "광주광역시 광주시 광주 gwangju 상무지구 첨단지구",
  대전: "대전 대전시 daejeon 둔산 대덕",
  울산: "울산 울산시 ulsan",
  세종: "세종 세종시 sejong",
  경기: "경기 경기도 gyeonggi 경기광주 수원 suwon 성남 분당 판교 용인 기흥 동탄 화성 평택 안산 안양 평촌 부천 김포 파주 운정 일산 고양 의정부 남양주 별내 하남 위례 광명 시흥 배곧 군포 산본 의왕 오산 이천 여주 양평 구리 포천 동두천 양주 연천 가평 과천 안성 광교 영통",
  강원: "강원 강원도 gangwon 춘천 원주 강릉 속초 동해시 삼척 태백 홍천 횡성 평창 정선 영월 철원 화천 양구 고성군 양양",
  충북: "충북 충청북도 청주 오창 오송 충주 제천 진천 증평 괴산 옥천 영동 단양",
  충남: "충남 충청남도 천안 아산 탕정 서산 당진 논산 보령 계룡 홍성 예산 태안 서천 청양 금산",
  전북: "전북 전라북도 전주 익산 군산 정읍 남원 김제 고창 부안 순창 임실 무주 진안",
  전남: "전남 전라남도 목포 여수 순천 광양 나주 남악 해남 영암 고흥 보성 화순 장흥 강진 완도 담양 곡성 구례 함평 신안",
  경북: "경북 경상북도 포항 구미 안동 경산 김천 영주 영천 문경 칠곡 의성 청도 예천 봉화 울진 영덕 청송 울릉",
  경남: "경남 경상남도 창원 마산 진해 김해 장유 진주 거제 통영 사천 밀양 함안 창녕 남해 하동 산청 함양 합천",
  제주: "제주 제주도 jeju 서귀포",
};
const LIST = Object.entries(W).flatMap(([sido, s]) => s.split(/\s+/).filter(Boolean).map((w) => [w.toLowerCase(), sido]))
  .sort((a, b) => b[0].length - a[0].length);

// 지역 이름 목록 (긴 이름부터) — 사고 기사끼리 같은 지역인지 볼 때도 씀 (알림 중복 거르기)
export const PLACE_NAMES = LIST.map(([w]) => w).filter((w) => !/^[a-z]+$/.test(w));

// 흔한 낱말과 겹치는 지역명(공주·경주·양산·수지·진도·상주·부여 등)과 여러 곳에 있는 이름(중구·고성 등)은 목록에서 뺌
const EN = /^[a-z]+$/;

export function regionOf(nick) {
  const raw = String(nick || "").toLowerCase().replace(/\s+/g, "");
  if (!raw) return null;
  for (const [w, sido] of LIST) {
    const i = raw.indexOf(w);
    if (i < 0) continue;
    // 영문 지역명은 낱말 단위로만 (예: 'seoulite' 는 괜찮지만 'busanx' 같은 이름 속 우연한 겹침은 피함)
    if (EN.test(w) && (/[a-z]/.test(raw[i - 1] || "") || /[a-z]/.test(raw[i + w.length] || ""))) continue;
    return { sido, place: w === sido.toLowerCase() || /^[a-z]/.test(w) || /(시|도|광역시)$/.test(w) ? sido : w };
  }
  return null;
}

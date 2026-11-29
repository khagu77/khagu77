// 점검(읽기 전용): 카톡 '게시물 보기' 이동(/go?id=) 확인
for (const id of ["2e6fb0f2cca51d33acb5", "nonexist"]) {
  const r = await fetch(`https://hd-issue-monitor.web.app/go?id=${id}`, { redirect: "manual" });
  console.log(id, r.status, r.headers.get("location"));
}

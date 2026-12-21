// 점검(읽기 전용, 사용자 승인): 구글 뉴스 기사 주소 → 원문 주소 풀기 시험
const id = "CBMic0FVX3lxTE4xQkhUN1R0NlI2Z1A1NDR6NWVKaDNONEtNNHJqYkRhb1FpTTBXelZCVUdjc3ZndFYweXdBUUZTUFNKdjZONHRpUGh6aHRhanhiOTNGN3hNQjgtTVh2cDEyaHpsVkdxZ1pUajN4bHFUVVg4bVE";
for (const u of [`https://news.google.com/rss/articles/${id}?oc=5&hl=ko&gl=KR&ceid=KR:ko`, `https://news.google.com/articles/${id}?hl=ko&gl=KR&ceid=KR:ko`]) {
  const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(8000) });
  const h = await r.text();
  const sg = (h.match(/data-n-a-sg="([^"]+)"/) || [])[1], ts = (h.match(/data-n-a-ts="([^"]+)"/) || [])[1];
  console.log(" R page", u.slice(0, 40), r.status, r.headers.get("location") || "", "len", h.length, "sg", !!sg, "ts", ts);
  if (!sg) continue;
  const req = [[["Fbv4je", `["garturlreq",[["X","X",["X","X"],null,null,1,1,"KR:ko",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`, null, "generic"]]];
  const r2 = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" }, body: "f.req=" + encodeURIComponent(JSON.stringify(req)), signal: AbortSignal.timeout(8000) });
  const t = await r2.text();
  console.log(" R batch", r2.status, (t.match(/https?:\\*\/\\*\/[^"\\]+/) || [])[0] || t.slice(0, 200).replace(/\n/g, " "));
  break;
}

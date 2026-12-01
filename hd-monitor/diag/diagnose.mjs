// 점검(읽기 전용): 뽐뿌 게시판 목록 한 줄 모양 (자동차포럼 vs 자유게시판) — 기본 요청 그대로(꾸미지 않음) 한 번씩
for (const id of ["car", "freeboard"]) {
  try {
    const r = await fetch(`https://www.ppomppu.co.kr/zboard/zboard.php?id=${id}&page=1`);
    const buf = Buffer.from(await r.arrayBuffer());
    let h = new TextDecoder("euc-kr").decode(buf);
    if (!/view\.php/.test(h)) h = buf.toString("utf8");
    console.log("B", id, r.status, h.length);
    const re = new RegExp(`view\\.php\\?id=${id}&(amp;)?page=1[^"']*no=(\\d+)`, "g");
    let m, shown = 0;
    while ((m = re.exec(h)) && shown < 2) {
      const s = h.lastIndexOf("<tr", m.index), e = h.indexOf("</tr>", m.index);
      if (s < 0 || e < 0 || m.index - s > 6000) continue;
      const row = h.slice(s, e + 5).replace(/\s+/g, " ").replace(/<script[\s\S]*?<\/script>/g, "");
      if (row.length < 200) continue;
      console.log("ROW", id, row.slice(0, 2500));
      shown++;
      re.lastIndex = e;
    }
  } catch (e) { console.log("ERR", id, e.message); }
}

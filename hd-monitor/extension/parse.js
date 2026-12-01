// 뽐뿌 게시판 목록 HTML → 글 목록 [{ no, title, date }] (서비스 워커에는 DOMParser 가 없어 글자로 읽음)
(function (root) {
  const decode = (s) => String(s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ").trim();

  // 목록 한 줄의 글자에서 작성 시각 (오늘 글은 시:분:초, 지난 글은 YY/MM/DD)
  function rowDate(text, now = new Date()) {
    const k = new Date(now.getTime() + 9 * 3600e3);
    const mk = (y, mo, d, h = 0, mi = 0) => new Date(Date.UTC(y, mo - 1, d, h - 9, mi));
    let m = text.match(/(?<!\d)(\d{2})[./](\d{1,2})[./](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m) return mk(2000 + +m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0));
    m = text.match(/(?<![\d:])(\d{1,2}):(\d{2})(?::\d{2})?(?![\d:])/);
    if (m) {
      const d = mk(k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate(), +m[1], +m[2]);
      return d > now ? new Date(d.getTime() - 86400e3) : d;
    }
    return null;
  }

  // 조회수: 새 화면(baseList-views 칸) → 예전 화면(list_vspace 칸들 중 '날짜 · 추천-비추 · 조회' 의 마지막 숫자 칸)
  function rowViews(row) {
    let m = row.match(/class=["'][^"']*baseList-views[^"']*["'][^>]*>\s*(?:<[^>]+>\s*)*([\d,]+)/);
    if (m) return +m[1].replace(/,/g, "");
    const cells = [...row.matchAll(/<td\b[^>]*class=["'][^"']*list_vspace[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi)].map((c) => decode(c[1]));
    // 날짜·시각 칸 뒤쪽에서만 찾음 (맨 앞의 글 번호를 조회수로 잘못 읽지 않게)
    const di = cells.findIndex((c) => /^\d{1,2}:\d{2}(:\d{2})?$|^\d{2}[./]\d{1,2}[./]\d{1,2}$/.test(c));
    if (di >= 0) for (let i = cells.length - 1; i > di; i--) if (/^[\d,]+$/.test(cells[i])) return +cells[i].replace(/,/g, "");
    // 게시판마다 칸 이름이 달라서(예: 자동차포럼) 칸 이름과 관계없이: 모든 <td> 중 날짜·시각 칸 뒤의 마지막 숫자 칸
    const all = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => decode(c[1]));
    const dj = all.findIndex((c) => /^\d{1,2}:\d{2}(:\d{2})?$|^\d{2}[./-]\d{1,2}[./-]\d{1,2}$/.test(c));
    if (dj < 0) return null;
    for (let i = all.length - 1; i > dj; i--) if (/^[\d,]+$/.test(all[i])) return +all[i].replace(/,/g, "");
    return null;
  }

  function parsePpomppuList(html, boardId, now = new Date()) {
    const best = new Map();
    const re = /<a\b[^>]*href=["']([^"']*view\.php\?[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      const href = m[1].replace(/&amp;/g, "&");
      const id = (href.match(/[?&]id=([^&#]+)/) || [])[1];
      const no = (href.match(/[?&]no=(\d+)/) || [])[1];
      if (!no || id !== boardId) continue;
      const rawTitle = decode(m[2]);
      const title = rawTitle.replace(/\s*\[\d+\]\s*$/, "");
      if (!title || /^\d+$/.test(title)) continue;
      const prev = best.get(no);
      if (prev && prev.title.length >= title.length) continue;
      // 이 링크가 든 목록 한 줄(<tr>…</tr>)에서 시각 찾기
      const start = html.lastIndexOf("<tr", m.index);
      let end = html.indexOf("</tr>", m.index);
      // 썸네일이 있는 게시판(자동차포럼 등)은 한 줄 안에 작은 표가 또 있어서 첫 </tr> 에서 끊으면 조회수 칸을 놓침
      // → 다음 글 링크(다른 글 번호) 앞까지 넓혀 봄
      const nextRe = /view\.php\?[^"']*no=(\d+)/g;
      nextRe.lastIndex = m.index + m[0].length;
      let nx;
      while ((nx = nextRe.exec(html)) && nx[1] === no) {}
      const until = nx ? nx.index : Math.min(html.length, m.index + 6000);
      if (end < 0 || !/baseList-views|list_vspace/.test(html.slice(m.index, end))) end = Math.min(until, m.index + 6000);
      const row = start >= 0 && end > m.index && m.index - start < 4000 ? html.slice(start, end) : html.slice(m.index, m.index + 800);
      // 댓글 수: 제목 옆 [3] 또는 baseList-c / list_comment2 · 조회수: baseList-views 칸
      const cm = rawTitle.match(/\[(\d{1,5})\]\s*$/) || row.match(/class=["'][^"']*(?:baseList-c|list_comment2|comment|cmt|reply)[^"']*["'][^>]*>\s*(?:<[^>]+>\s*)*\[?\s*(\d{1,5})\s*\]?/i);
      best.set(no, { no, title, date: rowDate(decode(row.replace(/<a\b[\s\S]*?<\/a>/i, " ")), now), comments: cm ? +cm[1] : null, views: rowViews(row), row: row.replace(/\s+/g, " ").slice(0, 3000) });
    }
    return [...best.values()];
  }

  root.HDParse = { parsePpomppuList, rowDate, rowViews, decode };
  if (typeof module !== "undefined") module.exports = root.HDParse;
})(typeof self !== "undefined" ? self : globalThis);

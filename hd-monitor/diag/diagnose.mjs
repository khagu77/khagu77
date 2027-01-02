import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
import { execSync } from "child_process"; import vm from "vm"; import { createRequire } from "module";
execSync("npm i --no-save --prefix /tmp/ld @xmldom/xmldom@0.8 >/dev/null 2>&1");
const { DOMParser: XD } = createRequire("/tmp/ld/")("@xmldom/xmldom"); class DOMParser { parseFromString(s, t) { return new XD().parseFromString(s, t); } }
{ const d = new XD().parseFromString("<a><b/></a>", "text/xml"); for (const nl of [d.getElementsByTagName("b"), d.documentElement.childNodes]) { const pr = Object.getPrototypeOf(nl); pr[Symbol.iterator] = function* () { for (let i = 0; i < this.length; i++) yield this.item(i); }; } }
const b = getStorage().bucket("linesquare--monitor-daily");
const [l] = await b.file("idb/dailyPpts.json").download();
const rank = (e) => (e.partial ? 0 : 4) + (e.kind === "system" ? 0 : 2);
const list = JSON.parse(l.toString()); const date = list.map((e) => e.date).sort().at(-1);
const f = list.filter((e) => e.date === date).sort((a, c) => rank(c) - rank(a) || c.at - a.at)[0];
const [bytes] = await b.file(`idb/dailyPpt:${encodeURIComponent(f.id).replace(/%3A/gi, ":")}`).download().catch(async () => [null]);
console.log(" R 최종본", date, f.kind, f.name, bytes ? (bytes.length / 1048576).toFixed(1) + "MB" : "파일 없음");
const src = async (n) => (await fetch(`https://raw.githubusercontent.com/khagu77/khagu77/claude/determined-pascal-9tkcwj/hd-monitor/public/js/daily/${n}`)).text();
const g = { TextEncoder, TextDecoder, DecompressionStream, CompressionStream, Blob, Response, Uint8Array, console, DOMParser }; g.globalThis = g; g.self = g; g.window = g; vm.createContext(g);
vm.runInContext(await src("zip.js"), g); vm.runInContext(await src("pptread.js"), g);
const t = Date.now(); const u8 = new Uint8Array(bytes);
const ds = (await g.PptRead.read(u8)).filter((x) => x.no); const files = await g.Zip.read(u8);
console.log(" R 읽기", Date.now() - t, "ms · 상세", ds.length, "장 · 부분", ds.partial);
for (const x of ds.slice(0, 3)) { const im = await g.PptRead.slideImages(files, x.slide); console.log(" R No." + x.no, x.code, x.spec, `${x.kind}(${x.level})`, x.progress, "조회", x.views, "댓글", x.commentCount, "|", x.cafe, "|", String(x.title).slice(0, 25), "| 요약표", x.short, "|", x.duplicate, x.region, x.focus, "| 그림", im.length, im.map((i) => `${i.name}:${Math.round(i.bytes.length / 1024)}KB`).join(",")); }

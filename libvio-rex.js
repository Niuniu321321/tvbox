/**
 * LIBVIO · Rex 模块（明文版，自己写）
 *
 * 来源：clun.top/py/libvio.py（694 行，MacCMS / Stui 模板）
 * 站点：https://www.libvio.cam（host 可在模块设置里改）
 * 播放链路（与 py 完全一致）：
 *   详情页 /play/{id}.html 取 var player_aaaa（url + link_next）
 *   → Artplayer 页 /static/player/artplayer/?url=…&next=…
 *     取 const playPageUrl / secretKeySeed / timestamp
 *   → POST https://hd.ticktockwow.com/smartplay-cache/api/webvideo_ty.php
 *     {vkey: playPageUrl, code: seed, t: 秒时间戳, signature: md5(t)}
 *   → 返回 {code: 200, url: base64}，key/iv 由 md5(timestamp + "RY7e48naFXPsLJC")
 *     派生（key = md5hex[16:32]，iv = md5hex[:16]），AES-128-CBC 解密得 m3u8/mp4
 *   失败时按 py 的逻辑回退：player_aaaa 的 url 本身是 m3u8/mp4 就直接返回；
 *   同集多线路时按详情页找同集的其它线路再试。
 * MD5 / AES-128-CBC / base64 均为纯 JS 实现（复用已验证的 guazi-rex.js 的写法，
 *   与 py 的 _Aes128 交叉验证过：标准库加密 → py 解密 → JS 解密，三方一致）。
 *
 * 注意：本站从境外访问很慢（首页约 20 秒，分类/详情常回 522），本站请求超时一律用 40 秒；
 *   手机在国内访问应快得多。只在模拟里测过，未在真 Rex App 里测过。
 */
var WidgetMetadata = {
  id: "libvio.rex",
  title: "LIBVIO",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "LIBVIO 影视：电影、电视剧、纪录片、动漫、综艺",
  author: "",
  site: "https://www.libvio.cam",
  globalParams: [
    { name: "host", title: "站点地址", type: "input", value: "https://www.libvio.cam",
      placeholders: [{ title: "示例", value: "https://www.libvio.cam" }] }
  ],
  modules: [
    { id: "latest", title: "最新更新", functionName: "loadLatest",
      params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "movie", title: "电影", functionName: "loadCategory",
      params: [
        { name: "tid", title: "分类", type: "constant", value: "1" },
        { name: "sub", title: "类型", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "动作", value: "6" }, { title: "喜剧", value: "7" },
          { title: "爱情", value: "8" }, { title: "科幻", value: "9" }, { title: "恐怖", value: "10" },
          { title: "剧情", value: "11" }, { title: "战争", value: "12" } ] },
        { name: "area", title: "地区", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "大陆", value: "大陆" }, { title: "香港", value: "香港" },
          { title: "台湾", value: "台湾" }, { title: "日本", value: "日本" }, { title: "美国", value: "美国" },
          { title: "英国", value: "英国" }, { title: "韩国", value: "韩国" }, { title: "西班牙", value: "西班牙" },
          { title: "泰国", value: "泰国" }, { title: "法国", value: "法国" }, { title: "丹麦", value: "丹麦" },
          { title: "智利", value: "智利" }, { title: "土耳其", value: "土耳其" }, { title: "德国", value: "德国" },
          { title: "瑞典", value: "瑞典" }, { title: "印度", value: "印度" }, { title: "新西兰", value: "新西兰" },
          { title: "爱尔兰", value: "爱尔兰" }, { title: "比利时", value: "比利时" }, { title: "希腊", value: "希腊" },
          { title: "澳大利亚", value: "澳大利亚" }, { title: "芬兰", value: "芬兰" }, { title: "巴西", value: "巴西" },
          { title: "俄罗斯", value: "俄罗斯" }, { title: "加拿大", value: "加拿大" }, { title: "意大利", value: "意大利" },
          { title: "其它", value: "其它" } ] },
        { name: "year", title: "年份", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "2026", value: "2026" }, { title: "2025", value: "2025" },
          { title: "2024", value: "2024" }, { title: "2023", value: "2023" }, { title: "2022", value: "2022" },
          { title: "2021", value: "2021" }, { title: "2020", value: "2020" }, { title: "2019", value: "2019" },
          { title: "2018", value: "2018" }, { title: "2017", value: "2017" }, { title: "2016", value: "2016" },
          { title: "2015", value: "2015" }, { title: "2014", value: "2014" }, { title: "2013", value: "2013" },
          { title: "2012", value: "2012" }, { title: "2011", value: "2011" } ] },
        { name: "page", title: "页码", type: "page" } ] },
    { id: "tv", title: "电视剧", functionName: "loadCategory",
      params: [
        { name: "tid", title: "分类", type: "constant", value: "2" },
        { name: "sub", title: "类型", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "国产剧", value: "13" }, { title: "港台剧", value: "14" },
          { title: "日韩剧", value: "15" }, { title: "海外剧", value: "16" } ] },
        { name: "area", title: "地区", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "美国", value: "美国" }, { title: "韩国", value: "韩国" },
          { title: "英国", value: "英国" }, { title: "日本", value: "日本" }, { title: "大陆", value: "大陆" },
          { title: "台湾", value: "台湾" }, { title: "德国", value: "德国" }, { title: "哥伦比亚", value: "哥伦比亚" },
          { title: "意大利", value: "意大利" }, { title: "西班牙", value: "西班牙" }, { title: "丹麦", value: "丹麦" },
          { title: "挪威", value: "挪威" }, { title: "法国", value: "法国" }, { title: "香港", value: "香港" },
          { title: "泰国", value: "泰国" }, { title: "其它", value: "其它" } ] },
        { name: "year", title: "年份", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "2026", value: "2026" }, { title: "2025", value: "2025" },
          { title: "2024", value: "2024" }, { title: "2023", value: "2023" }, { title: "2022", value: "2022" },
          { title: "2021", value: "2021" }, { title: "2020", value: "2020" }, { title: "2019", value: "2019" },
          { title: "2018", value: "2018" }, { title: "2017", value: "2017" }, { title: "2016", value: "2016" },
          { title: "2015", value: "2015" }, { title: "2014", value: "2014" }, { title: "2013", value: "2013" },
          { title: "2012", value: "2012" }, { title: "2011", value: "2011" } ] },
        { name: "page", title: "页码", type: "page" } ] },
    { id: "doc", title: "纪录片", functionName: "loadCategory",
      params: [
        { name: "tid", title: "分类", type: "constant", value: "3" },
        { name: "area", title: "地区", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "大陆", value: "大陆" }, { title: "英国", value: "英国" },
          { title: "日本", value: "日本" }, { title: "韩国", value: "韩国" }, { title: "美国", value: "美国" },
          { title: "其它", value: "其它" } ] },
        { name: "year", title: "年份", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "2026", value: "2026" }, { title: "2025", value: "2025" },
          { title: "2024", value: "2024" }, { title: "2023", value: "2023" }, { title: "2022", value: "2022" },
          { title: "2021", value: "2021" }, { title: "2020", value: "2020" }, { title: "2019", value: "2019" },
          { title: "2018", value: "2018" }, { title: "2017", value: "2017" }, { title: "2016", value: "2016" },
          { title: "2015", value: "2015" }, { title: "2014", value: "2014" }, { title: "2013", value: "2013" },
          { title: "2012", value: "2012" }, { title: "2011", value: "2011" }, { title: "2010", value: "2010" } ] },
        { name: "page", title: "页码", type: "page" } ] },
    { id: "anime", title: "动漫", functionName: "loadCategory",
      params: [
        { name: "tid", title: "分类", type: "constant", value: "4" },
        { name: "sub", title: "类型", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "国产动漫", value: "24" }, { title: "日韩动漫", value: "25" },
          { title: "港台动漫", value: "26" }, { title: "欧美动漫", value: "27" } ] },
        { name: "area", title: "地区", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "大陆", value: "大陆" }, { title: "日本", value: "日本" },
          { title: "美国", value: "美国" }, { title: "韩国", value: "韩国" }, { title: "西班牙", value: "西班牙" },
          { title: "其它", value: "其它" } ] },
        { name: "year", title: "年份", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "2026", value: "2026" }, { title: "2025", value: "2025" },
          { title: "2024", value: "2024" }, { title: "2023", value: "2023" }, { title: "2022", value: "2022" },
          { title: "2021", value: "2021" }, { title: "2020", value: "2020" }, { title: "2019", value: "2019" },
          { title: "2018", value: "2018" }, { title: "2017", value: "2017" }, { title: "2016", value: "2016" },
          { title: "2015", value: "2015" }, { title: "2014", value: "2014" }, { title: "2013", value: "2013" },
          { title: "2012", value: "2012" }, { title: "2011", value: "2011" } ] },
        { name: "page", title: "页码", type: "page" } ] },
    { id: "variety", title: "综艺", functionName: "loadCategory",
      params: [
        { name: "tid", title: "分类", type: "constant", value: "5" },
        { name: "sub", title: "类型", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "大陆综艺", value: "17" }, { title: "港台综艺", value: "18" },
          { title: "日韩综艺", value: "20" }, { title: "欧美综艺", value: "21" } ] },
        { name: "year", title: "年份", type: "enumeration", enumOptions: [
          { title: "全部", value: "" }, { title: "2026", value: "2026" }, { title: "2025", value: "2025" },
          { title: "2024", value: "2024" }, { title: "2023", value: "2023" }, { title: "2022", value: "2022" },
          { title: "2021", value: "2021" }, { title: "2020", value: "2020" }, { title: "2019", value: "2019" },
          { title: "2018", value: "2018" }, { title: "2017", value: "2017" }, { title: "2016", value: "2016" },
          { title: "2015", value: "2015" }, { title: "2014", value: "2014" }, { title: "2013", value: "2013" },
          { title: "2012", value: "2012" }, { title: "2011", value: "2011" } ] },
        { name: "page", title: "页码", type: "page" } ] },
    { id: "loadResource", title: "播放资源", functionName: "loadResource", type: "stream" }
  ],
  search: { id: "search-libvio", title: "搜索", functionName: "search",
    params: [{ name: "page", title: "页码", type: "page" }] }
};

var DEFAULT_HOST = "https://www.libvio.cam";
var API_URL = "https://hd.ticktockwow.com/smartplay-cache/api/webvideo_ty.php";
var SALT = "RY7e48naFXPsLJC";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36";

/* ---------------- 小工具 ---------------- */

function _host(params) {
  var h = params && params.host ? String(params.host).trim() : "";
  if (h) return h.replace(/\/+$/, "");
  return DEFAULT_HOST;
}
function _absUrl(host, url) {
  url = String(url || "").trim();
  if (!url) return "";
  if (url.indexOf("//") === 0) return "https:" + url;
  if (url.indexOf("http") === 0) return url;
  if (url.charAt(0) === "/") return host + url;
  return host + "/" + url;
}
function _isPlayable(url) {
  return typeof url === "string" && url.indexOf("http") === 0 &&
    (url.indexOf(".m3u8") >= 0 || url.indexOf(".mp4") >= 0);
}
function _normSpace(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
function _firstMatch(re, text) {
  var m = re.exec(text || "");
  return m ? m[1].trim() : "";
}
/* 按 py 的 urllib.parse.quote(..., safe=":/?&=,;%+") 编码 */
function _quote(s) {
  var safe = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~:/?&=,;%+";
  var bytes = utf8Bytes(String(s));
  var out = "";
  for (var i = 0; i < bytes.length; i++) {
    var ch = String.fromCharCode(bytes[i]);
    if (safe.indexOf(ch) >= 0) out += ch;
    else out += "%" + ("0" + bytes[i].toString(16)).slice(-2).toUpperCase();
  }
  return out;
}
/* 按 py 的 _extract_object：从 start 起取第一个配平的 {...} */
function _extractObject(text, start) {
  start = text.indexOf("{", start);
  if (start < 0) return null;
  var depth = 0, inStr = false, esc = false;
  for (var i = start; i < text.length; i++) {
    var ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

async function _getText(url, host) {
  var r = await Widget.http.request({
    url: url, method: "GET", timeout: 40,
    headers: { "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8", "Referer": host + "/" }
  });
  return r.data;
}
async function _postText(url, body, headers) {
  var r = await Widget.http.request({
    url: url, method: "POST", body: body, headers: headers, timeout: 40
  });
  return r.data;
}

/* ---------------- 列表解析（与 py 的 _parse_items 一致） ---------------- */

function _parseListItems(html, host) {
  var $ = Widget.html.load(html);
  var items = [];
  var seen = {};
  $("div.stui-vodlist__box").each(function () {
    var box = $(this);
    var a = box.find("a.stui-vodlist__thumb, a.pic").first();
    if (!a.length) return;
    var href = a.attr("href") || "";
    var m = /\/detail\/(\d+)\.html/.exec(href);
    if (!m) return;
    var vid = m[1];
    if (seen[vid]) return;
    seen[vid] = true;
    var name = (a.attr("title") || "").trim();
    if (!name) name = (box.find("div.stui-vodlist__detail h4 a").first().text() || "").trim();
    if (!name) return;
    var pic = _absUrl(host, a.attr("data-original") || a.attr("src") || "");
    var remarks = (box.find("span.pic-text").first().text() || "").trim();
    items.push({
      id: "libvio:" + vid, type: "url", title: name, link: "libvio:" + vid,
      coverUrl: pic, posterPath: pic, subtitle: remarks
    });
  });
  return items;
}
function _lastSourcePage(html) {
  var max = 1, m;
  var re1 = /\/show\/\d+--------(\d+)---(?:\d+)?\.html/g;
  var re2 = /\/show\/\d+-[^\/]+-------(\d+)---(?:\d+)?\.html/g;
  while ((m = re1.exec(html)) !== null) max = Math.max(max, Number(m[1]) || 1);
  while ((m = re2.exec(html)) !== null) max = Math.max(max, Number(m[1]) || 1);
  return max;
}
function _categoryUrl(host, tid, area, page, year) {
  if (area) return host + "/show/" + tid + "-" + _quote(area) + "-------" + page + "---" + year + ".html";
  return host + "/show/" + tid + "--------" + page + "---" + year + ".html";
}
function _dedupe(items) {
  var out = [], seen = {};
  for (var i = 0; i < items.length; i++) {
    if (seen[items[i].id]) continue;
    seen[items[i].id] = true;
    out.push(items[i]);
  }
  return out;
}

/* ---------------- 详情解析 ---------------- */

function _epNum(name, fallback) {
  var m = /第(\d+)集/.exec(name || "");
  if (m) return Number(m[1]);
  var m2 = /(\d+)/.exec(name || "");
  if (m2) return Number(m2[1]);
  return fallback;
}
function _detailFromHtml(html, host, vid) {
  var $ = Widget.html.load(html);
  var title = _normSpace($(".stui-content__detail h1.title").first().text());
  if (!title) return null;
  var picEl = $(".stui-content__thumb img").first();
  var pic = _absUrl(host, picEl.length ? (picEl.attr("data-original") || picEl.attr("src") || "") : "");
  var dataText = _normSpace($(".stui-content__detail p.data").text());
  var info = {};
  var labels = [["主演", "actor"], ["导演", "director"], ["地区", "area"], ["年份", "year"]];
  for (var li = 0; li < labels.length; li++) {
    var mm = new RegExp(labels[li][0] + "\\s*[:：]\\s*([^/]+)").exec(dataText);
    if (mm) info[labels[li][1]] = mm[1].trim();
  }
  var desc = _normSpace($(".stui-content__detail p.desc").first().text()).replace(/详情\s*$/, "");
  var heads = $("div.stui-vodlist__head h3");
  var lists = $("ul.stui-content__playlist");
  var episodeItems = [];
  var seenPlay = {};
  var n = Math.min(heads.length, lists.length);
  var multiSource = n > 1;
  for (var i = 0; i < n; i++) {
    var source = _normSpace($(heads[i]).text());
    if (!source || source.indexOf("下载") >= 0) continue;
    var eps = [];
    $(lists[i]).find("a").each(function () {
      var href = $(this).attr("href") || "";
      var pm = /\/play\/(\d+(?:-\d+)*)\.html/.exec(href);
      if (!pm) return;
      var playId = pm[1];
      if (seenPlay[playId]) return;
      seenPlay[playId] = true;
      var epName = _normSpace($(this).text()) || "播放";
      eps.push({ playId: playId, name: epName });
    });
    for (var j = 0; j < eps.length; j++) {
      var ep = eps[j];
      episodeItems.push({
        id: "libvio:play:" + ep.playId, type: "url",
        title: (multiSource ? source + " " : "") + ep.name,
        link: "libvio:play:" + ep.playId,
        episode: _epNum(ep.name, j + 1)
      });
    }
  }
  var subtitle = [info.area, info.year].filter(function (x) { return !!x; }).join(" · ");
  var peoples = [];
  if (info.actor) {
    var actors = info.actor.split(/[,，、]/).map(function (x) { return x.trim(); }).filter(function (x) { return !!x; }).slice(0, 10);
    for (var a = 0; a < actors.length; a++) peoples.push({ id: "actor:" + actors[a], title: actors[a], role: "主演" });
  }
  if (info.director) peoples.push({ id: "director:" + info.director, title: info.director, role: "导演" });
  var related = _parseListItems(html, host).filter(function (x) { return x.id !== "libvio:" + vid; }).slice(0, 12);
  var detail = {
    id: "libvio:" + vid, type: "url", link: "libvio:" + vid,
    title: title, posterPath: pic, coverUrl: pic, subtitle: subtitle,
    description: desc, episodeItems: episodeItems
  };
  if (peoples.length) detail.peoples = peoples;
  if (related.length) detail.relatedItems = related;
  return detail;
}
async function _fetchDetail(host, vid) {
  var html = await _getText(host + "/detail/" + vid + ".html", host);
  return _detailFromHtml(html, host, vid);
}

/* ---------------- 播放解析 ---------------- */

function _stream(name, url, host) {
  return {
    name: name, url: url, description: "",
    customHeaders: { Referer: host + "/", "User-Agent": UA },
    playerType: "system"
  };
}
function _sourceResult(source, host) {
  if (_isPlayable(source)) return [_stream("原链", source, host)];
  return null;
}
function _extractPlayerConfig(text) {
  var start = text.indexOf("var player_aaaa=");
  if (start < 0) return null;
  var raw = _extractObject(text, start + "var player_aaaa=".length);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function _aesDecryptCbcBase64(b64, keyStr, ivStr) {
  var raw = base64Decode(b64);
  if (!raw.length || raw.length % 16 !== 0) throw new Error("AES 解密：密文长度不对");
  var w = _aesExpandKey(utf8Bytes(keyStr));
  var prev = utf8Bytes(ivStr);
  var out = [];
  for (var off = 0; off < raw.length; off += 16) {
    var block = raw.slice(off, off + 16);
    var dec = _aesDecryptBlock(block, w);
    for (var j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
    prev = block;
  }
  var padLen = out[out.length - 1];
  if (padLen < 1 || padLen > 16) throw new Error("AES 解密：填充不对");
  out = out.slice(0, out.length - padLen);
  try { return utf8Decode(out); }
  catch (e) {
    var s = "";
    for (var k = 0; k < out.length; k++) s += String.fromCharCode(out[k]);
    return s;
  }
}
async function _resolvePlay(host, playId) {
  if (!playId) return null;
  if (playId.indexOf("http") === 0) return _sourceResult(playId, host);
  var html;
  try { html = await _getText(host + "/play/" + playId + ".html", host); }
  catch (e) { return null; }
  var cfg = _extractPlayerConfig(html);
  if (!cfg) return null;
  var source = String(cfg.url || "").trim();
  if (!source) return null;
  var nextUrl = String(cfg.link_next || cfg.url_next || "").trim();
  var artUrl = host + "/static/player/artplayer/?url=" + _quote(source) + "&next=" + _quote(nextUrl);
  var artHtml = "";
  try { artHtml = await _getText(artUrl, host); } catch (e) { artHtml = ""; }
  var playPage = _firstMatch(/["']?const\s+playPageUrl\s*=\s*["']([^"']+)["']/, artHtml);
  var seed = _firstMatch(/const\s+secretKeySeed\s*=\s*["']([^"']+)["']/, artHtml);
  var timestamp = _firstMatch(/const\s+timestamp\s*=\s*["']([^"']+)["']/, artHtml);
  if (!(playPage && seed && timestamp)) return _sourceResult(source, host);
  var now = Math.floor(Date.now() / 1000);
  var payload = { vkey: playPage, code: seed, t: now, signature: md5(String(now)) };
  var body = null;
  try {
    var r = await Widget.http.request({
      url: API_URL, method: "POST", timeout: 40,
      headers: {
        Accept: "*/*", "Content-Type": "application/json",
        Origin: host, Referer: host + "/", "User-Agent": UA
      },
      body: JSON.stringify(payload)
    });
    body = r.data;
  } catch (e) { return _sourceResult(source, host); }
  if (!body || Number(body.code) !== 200) return _sourceResult(source, host);
  var encrypted = String(body.url || "");
  if (!encrypted) return _sourceResult(source, host);
  var md5hex = md5(timestamp + SALT);
  var textUrl = "";
  try { textUrl = _aesDecryptCbcBase64(encrypted, md5hex.slice(16, 32), md5hex.slice(0, 16)).trim(); }
  catch (e) { return _sourceResult(source, host); }
  if (_isPlayable(textUrl)) return [_stream("LIBVIO", textUrl, host)];
  return _sourceResult(source, host);
}
async function _alternatePlayIds(host, playId) {
  var dash = playId.lastIndexOf("-");
  if (dash < 0) return [];
  var vid = playId.split("-")[0];
  var ep = playId.slice(dash + 1);
  var html;
  try { html = await _getText(host + "/detail/" + vid + ".html", host); }
  catch (e) { return []; }
  var $ = Widget.html.load(html);
  var heads = $("div.stui-vodlist__head h3");
  var lists = $("ul.stui-content__playlist");
  var out = [];
  var seen = {};
  seen[playId] = true;
  var n = Math.min(heads.length, lists.length);
  for (var i = 0; i < n; i++) {
    var source = _normSpace($(heads[i]).text());
    if (!source || source.indexOf("下载") >= 0) continue;
    $(lists[i]).find("a").each(function () {
      var href = $(this).attr("href") || "";
      var m = /\/play\/(\d+(?:-\d+)*)\.html/.exec(href);
      if (!m) return;
      var cand = m[1];
      if (seen[cand]) return;
      seen[cand] = true;
      var d = cand.lastIndexOf("-");
      if (d >= 0 && cand.slice(d + 1) === ep) out.push(cand);
    });
  }
  return out;
}

/* ---------------- 入口 ---------------- */

async function loadLatest(params) {
  params = params || {};
  var host = _host(params);
  var page = Math.max(1, Number(params.page) || 1);
  if (page > 1) return [];
  var html;
  try { html = await _getText(host + "/", host); }
  catch (e) { throw new Error("LIBVIO 首页加载失败，请稍后重试"); }
  return _parseListItems(html, host);
}

async function loadCategory(params) {
  params = params || {};
  var host = _host(params);
  var tid = String(params.tid || "1");
  var sub = String(params.sub || "");
  if (/^\d+$/.test(sub)) tid = sub;
  var area = String(params.area || "");
  var year = String(params.year || "");
  var page = Math.max(1, Number(params.page) || 1);
  var sourcePage = 2 * page - 1;
  var firstHtml;
  try { firstHtml = await _getText(_categoryUrl(host, tid, area, sourcePage, year), host); }
  catch (e) { throw new Error("LIBVIO 分类加载失败，请稍后重试"); }
  var videos = _parseListItems(firstHtml, host);
  var lastPage = Math.max(1, _lastSourcePage(firstHtml));
  for (var next = sourcePage + 1; next <= sourcePage + 2; next++) {
    if (videos.length >= 24 || next > lastPage) break;
    try {
      var h = await _getText(_categoryUrl(host, tid, area, next, year), host);
      videos = videos.concat(_parseListItems(h, host));
    } catch (e) { /* 单页失败就跳过 */
    }
  }
  return _dedupe(videos).slice(0, 24);
}

async function search(params) {
  params = params || {};
  var host = _host(params);
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var page = Math.max(1, Number(params.page) || 1);
  if (page > 1) return [];
  var html;
  try {
    html = await _postText(host + "/search/-------------.html",
      "wd=" + encodeURIComponent(keyword),
      { "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        Referer: host + "/", "Content-Type": "application/x-www-form-urlencoded" });
  } catch (e) { throw new Error("LIBVIO 搜索失败，请稍后重试"); }
  return _parseListItems(html, host);
}

async function loadDetail(link) {
  var m = /^libvio:(?:play:)?(\d+)/.exec(String(link || ""));
  if (!m) throw new Error("LIBVIO 无法识别的详情链接");
  var vid = m[1];
  var host = DEFAULT_HOST;
  var html;
  try { html = await _getText(host + "/detail/" + vid + ".html", host); }
  catch (e) { throw new Error("LIBVIO 详情页加载失败，请稍后重试"); }
  var detail = _detailFromHtml(html, host, vid);
  if (!detail) return [];
  return detail;
}

async function loadResource(params) {
  params = params || {};
  var host = _host(params);
  var playId = "";
  var link = String(params.link || params.id || "");
  var m = /^libvio:play:(.+)$/.exec(link);
  if (m) playId = m[1];
  else {
    var m2 = /^libvio:(\d+)/.exec(link);
    if (m2) {
      var detail = null;
      try { detail = await _fetchDetail(host, m2[1]); } catch (e) { detail = null; }
      if (detail && detail.episodeItems && detail.episodeItems.length) {
        var m3 = /^libvio:play:(.+)$/.exec(detail.episodeItems[0].link || "");
        if (m3) playId = m3[1];
      }
    }
  }
  if (!playId) throw new Error("LIBVIO 未找到可播放的剧集");
  var streams = await _resolvePlay(host, playId);
  if (streams && streams.length) return streams;
  if (playId.indexOf("-") >= 0) {
    var alts = await _alternatePlayIds(host, playId);
    for (var i = 0; i < alts.length; i++) {
      var s = await _resolvePlay(host, alts[i]);
      if (s && s.length) return s;
    }
  }
  throw new Error("LIBVIO 解析失败：未拿到可播放地址，请稍后重试");
}

// ---- 纯 JS 加密工具（MD5 / AES-128 / base64，与 guazi-rex.js 同款写法） ----
function utf8Bytes(s) {
  var u = unescape(encodeURIComponent(String(s || "")));
  var out = [];
  for (var i = 0; i < u.length; i++) out.push(u.charCodeAt(i) & 0xFF);
  return out;
}

function utf8Decode(bytes) {
  var s = "";
  for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(s));
}

function bytesToHex(bytes) {
  var h = "0123456789abcdef";
  var out = "";
  for (var i = 0; i < bytes.length; i++) out += h[(bytes[i] >> 4) & 15] + h[bytes[i] & 15];
  return out;
}

function hexToBytes(hex) {
  hex = String(hex || "").replace(/\s+/g, "");
  var out = [];
  for (var i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  return out;
}

var B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64Encode(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? B64_ALPHABET[b2 & 63] : "=";
  }
  return out;
}

function base64Decode(s) {
  s = String(s || "").replace(/[^A-Za-z0-9+/=]/g, "");
  var out = [];
  var buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (c === "=") break;
    var v = B64_ALPHABET.indexOf(c);
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xFF);
    }
  }
  return out;
}

function randomBytes(n) {
  var out = [];
  for (var i = 0; i < n; i++) out.push(Math.floor(Math.random() * 256));
  return out;
}

function randomHex(n) {
  var chars = "0123456789ABCDEF";
  var out = "";
  for (var i = 0; i < n; i++) out += chars[Math.floor(Math.random() * 16)];
  return out;
}

/* ---------------- MD5（K 表由 sin 实时算出） ---------------- */

var MD5_K = [];
for (var _mk = 0; _mk < 64; _mk++) MD5_K.push(Math.floor(Math.abs(Math.sin(_mk + 1)) * 4294967296));
var MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];

function _add32(a, b) { return (a + b) & 0xFFFFFFFF; }
function _rol32(n, c) { return (n << c) | (n >>> (32 - c)); }
function _hex32le(n) {
  var h = "0123456789abcdef";
  var out = "";
  for (var i = 0; i < 4; i++) {
    var b = (n >>> (i * 8)) & 0xFF;
    out += h[(b >> 4) & 15] + h[b & 15];
  }
  return out;
}

function md5(str) {
  var bytes = utf8Bytes(str);
  var bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(bitLen & 0xFF, (bitLen >>> 8) & 0xFF, (bitLen >>> 16) & 0xFF, (bitLen >>> 24) & 0xFF, 0, 0, 0, 0);
  var a0 = 0x67452301, b0 = 0xEFCDAB89, c0 = 0x98BADCFE, d0 = 0x10325476;
  for (var off = 0; off < bytes.length; off += 64) {
    var M = [];
    for (var i = 0; i < 16; i++) {
      M.push(bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) | (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24));
    }
    var A = a0, B = b0, C = c0, D = d0;
    for (var j = 0; j < 64; j++) {
      var F, g;
      if (j < 16) { F = (B & C) | (~B & D); g = j; }
      else if (j < 32) { F = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
      else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * j) % 16; }
      var tmp = D;
      D = C;
      C = B;
      B = _add32(B, _rol32(_add32(_add32(A, F), _add32(MD5_K[j], M[g])), MD5_S[j]));
      A = tmp;
    }
    a0 = _add32(a0, A); b0 = _add32(b0, B); c0 = _add32(c0, C); d0 = _add32(d0, D);
  }
  return _hex32le(a0) + _hex32le(b0) + _hex32le(c0) + _hex32le(d0);
}

/* ---------------- AES-128（S 盒实时生成） ---------------- */

function _gfMul(a, b) {
  var p = 0;
  for (var i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    var hi = a & 0x80;
    a = (a << 1) & 0xFF;
    if (hi) a ^= 0x1B;
    b >>= 1;
  }
  return p;
}
function _gfInv(a) {
  if (a === 0) return 0;
  var r = 1;
  for (var i = 0; i < 254; i++) r = _gfMul(r, a);
  return r;
}
function _rotl8(x, n) { return ((x << n) | (x >> (8 - n))) & 0xFF; }

var AES_SBOX = [], AES_INV_SBOX = [];
for (var _si = 0; _si < 256; _si++) {
  var _inv = _gfInv(_si);
  var _s = _inv ^ _rotl8(_inv, 1) ^ _rotl8(_inv, 2) ^ _rotl8(_inv, 3) ^ _rotl8(_inv, 4) ^ 0x63;
  AES_SBOX.push(_s);
  AES_INV_SBOX[_s] = _si;
}

function _aesExpandKey(keyBytes) {
  var w = [];
  for (var i = 0; i < 4; i++) w.push(keyBytes.slice(i * 4, i * 4 + 4));
  var rcon = 1;
  for (var k = 4; k < 44; k++) {
    var temp = w[k - 1].slice();
    if (k % 4 === 0) {
      temp = [AES_SBOX[temp[1]] ^ rcon, AES_SBOX[temp[2]], AES_SBOX[temp[3]], AES_SBOX[temp[0]]];
      rcon = _gfMul(rcon, 2);
    }
    w.push([w[k - 4][0] ^ temp[0], w[k - 4][1] ^ temp[1], w[k - 4][2] ^ temp[2], w[k - 4][3] ^ temp[3]]);
  }
  return w;
}

function _aesAddRoundKey(state, w, round) {
  for (var c = 0; c < 4; c++) {
    for (var r = 0; r < 4; r++) state[c * 4 + r] ^= w[round * 4 + c][r];
  }
}
function _aesSubBytes(state, inv) {
  var box = inv ? AES_INV_SBOX : AES_SBOX;
  for (var i = 0; i < 16; i++) state[i] = box[state[i]];
}
function _aesShiftRows(state, inv) {
  var out = state.slice();
  for (var r = 0; r < 4; r++) {
    for (var c = 0; c < 4; c++) {
      var src = inv ? (c - r + 4) % 4 : (c + r) % 4;
      out[c * 4 + r] = state[src * 4 + r];
    }
  }
  for (var j = 0; j < 16; j++) state[j] = out[j];
}
function _aesMixColumns(state, inv) {
  for (var c = 0; c < 4; c++) {
    var a0 = state[c * 4], a1 = state[c * 4 + 1], a2 = state[c * 4 + 2], a3 = state[c * 4 + 3];
    if (!inv) {
      state[c * 4] = _gfMul(a0, 2) ^ _gfMul(a1, 3) ^ a2 ^ a3;
      state[c * 4 + 1] = a0 ^ _gfMul(a1, 2) ^ _gfMul(a2, 3) ^ a3;
      state[c * 4 + 2] = a0 ^ a1 ^ _gfMul(a2, 2) ^ _gfMul(a3, 3);
      state[c * 4 + 3] = _gfMul(a0, 3) ^ a1 ^ a2 ^ _gfMul(a3, 2);
    } else {
      state[c * 4] = _gfMul(a0, 14) ^ _gfMul(a1, 11) ^ _gfMul(a2, 13) ^ _gfMul(a3, 9);
      state[c * 4 + 1] = _gfMul(a0, 9) ^ _gfMul(a1, 14) ^ _gfMul(a2, 11) ^ _gfMul(a3, 13);
      state[c * 4 + 2] = _gfMul(a0, 13) ^ _gfMul(a1, 9) ^ _gfMul(a2, 14) ^ _gfMul(a3, 11);
      state[c * 4 + 3] = _gfMul(a0, 11) ^ _gfMul(a1, 13) ^ _gfMul(a2, 9) ^ _gfMul(a3, 14);
    }
  }
}

function _aesEncryptBlock(block, w) {
  var state = block.slice();
  _aesAddRoundKey(state, w, 0);
  for (var round = 1; round < 10; round++) {
    _aesSubBytes(state, false);
    _aesShiftRows(state, false);
    _aesMixColumns(state, false);
    _aesAddRoundKey(state, w, round);
  }
  _aesSubBytes(state, false);
  _aesShiftRows(state, false);
  _aesAddRoundKey(state, w, 10);
  return state;
}

function _aesDecryptBlock(block, w) {
  var state = block.slice();
  _aesAddRoundKey(state, w, 10);
  for (var round = 9; round >= 1; round--) {
    _aesShiftRows(state, true);
    _aesSubBytes(state, true);
    _aesAddRoundKey(state, w, round);
    _aesMixColumns(state, true);
  }
  _aesShiftRows(state, true);
  _aesSubBytes(state, true);
  _aesAddRoundKey(state, w, 0);
  return state;
}

function aesEncryptHex(plainText, key, iv) {
  var keyBytes = utf8Bytes(key);
  var ivBytes = utf8Bytes(iv);
  var w = _aesExpandKey(keyBytes);
  var data = utf8Bytes(plainText);
  var padLen = 16 - (data.length % 16);
  for (var i = 0; i < padLen; i++) data.push(padLen);
  var out = [];
  var prev = ivBytes;
  for (var off = 0; off < data.length; off += 16) {
    var block = [];
    for (var j = 0; j < 16; j++) block.push(data[off + j] ^ prev[j]);
    var enc = _aesEncryptBlock(block, w);
    for (var k = 0; k < 16; k++) out.push(enc[k]);
    prev = enc;
  }
  return bytesToHex(out).toUpperCase();
}

function aesDecryptHex(hexText, key, iv) {
  var keyBytes = utf8Bytes(key);
  var ivBytes = utf8Bytes(iv);
  var w = _aesExpandKey(keyBytes);
  var data = hexToBytes(hexText);
  if (data.length === 0 || data.length % 16 !== 0) throw new Error("AES 解密：密文长度不对");
  var out = [];
  var prev = ivBytes;
  for (var off = 0; off < data.length; off += 16) {
    var block = data.slice(off, off + 16);
    var dec = _aesDecryptBlock(block, w);
    for (var j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
    prev = block;
  }
  var padLen = out[out.length - 1];
  if (padLen < 1 || padLen > 16) throw new Error("AES 解密：填充不对");
  out = out.slice(0, out.length - padLen);
  return utf8Decode(out);
}


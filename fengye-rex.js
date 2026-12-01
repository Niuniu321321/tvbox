/**
 * 枫叶4K · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox 的枫叶影院 Python 蜘蛛（[4K]枫叶影院合并版.py，MacCMS 站）
 * 按 Rex 官方文档 https://modules.rexnow.app/guide/ 的要求改写成
 * Rex / Forward 通用 Widget。规范：0.0.7 内核（requiredVersion "0.0.7"），
 * contentType "video"。
 *
 * 站点实测（2026-11-28，直连，不用登录、不用付费）：
 *   - py 蜘蛛自带的站（zzztool / maihaolian / cd-zj / vip1949 发布页）
 *     从这台机器都打不开：zzztool 是 nginx 403 /block.html，
 *     vip1949 是 Cloudflare 403，maihaolian / cd-zj 直接连不上
 *     （机房出口 IP 被挡；浏览器抓取器同样连不上 zzztool）。
 *   - 当前能用的同名站是 926dy.com（枫叶影院，同一套 MacCMS 后端：
 *     ajax 接口、player_list 的 dyttm3u8 / rym3u8 / lzm3u8 三个 key、
 *     分类 tid 1/2/5 都和 py 蜘蛛一致），本模块默认就用它。
 *   - 列表：GET /index.php/ajax/data?mid=1&tid={tid}&page={page}&limit=20，
 *     返回 {code:1, list:[{vod_id, vod_name, vod_pic, vod_remarks,
 *     vod_year, vod_area, vod_class, vod_score, vod_content, ...}],
 *     pagecount, total}。tid：1 电影、2 连续剧、3 综艺、4 动漫、5 短剧
 *     （1、2、5 实测返回，3、4 是同一接口换 tid，未单独测）。
 *     注意：area / by 等筛选参数这站不认（实测 area=美国&by=hits
 *     返回的还是未筛选列表），所以模块里不设筛选，只按分类+页码。
 *     limit 传 5 也会按 10 返回，传 20 正常。
 *   - 搜索：GET /index.php/ajax/suggest?mid=1&wd={关键词}&limit=50，
 *     返回 {code:1, list:[{id, name, pic}]}，无分页、无年份备注。
 *   - 详情：/post/{vod_id}.html，页内有“类型 / 导演 / 主演 / 年份 /
 *     地区 / 资源 / 豆瓣”一行元数据、线路名（DD线路 / RY线路 / LZ线路）、
 *     分集链接 /watch/{vod_id}-{线路号}-{集号}.html、“详情介绍”简介、
 *     “猜你喜欢”相关片。
 *   - 播放：/watch/{vod_id}-{sid}-{nid}.html，MacCMS 播放页，取
 *     player_aaaa JSON {url, from, encrypt}；encrypt 1=unescape，
 *     2=unescape(base64解码)，和 py 蜘蛛一致。926dy 的 playerconfig.js
 *     实测三条线全是 ps=0（直连，不用二次解析），所以拿到 url 直接返回。
 *     但播放页 <script> 里的 player_aaaa 本体没法从抓取器看到，
 *     只按 py 蜘蛛的 MacCMS 格式写了多重兜底，真机上以 Rex 实测为准。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadLatestMovies（最新电影）、loadLatestTV（最新剧集）、
 *         loadCategory（分类：电影 / 连续剧 / 综艺 / 动漫 / 短剧）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串；找不到时抛错，不返回 null）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 站点换域名时，在 Rex 的模块设置里改 host（默认 https://www.926dy.com）。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http；跨调用不依赖
 * 全局变量留下的状态。
 */

var WidgetMetadata = {
  id: "fengye.rex",
  title: "枫叶4K",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "枫叶影院（926dy.com）：电影、剧集、综艺、动漫、短剧；详情页 DD / RY / LZ 三线路直链",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "站点地址",
      type: "input",
      value: "https://www.926dy.com",
      description: "枫叶影院当前可用域名；失效时再改"
    }
  ],
  modules: [
    {
      id: "loadLatestMovies",
      title: "最新电影",
      functionName: "loadLatestMovies",
      type: "video",
      cacheDuration: 1800,
      params: [
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadLatestTV",
      title: "最新剧集",
      functionName: "loadLatestTV",
      type: "video",
      cacheDuration: 1800,
      params: [
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadCategory",
      title: "分类",
      functionName: "loadCategory",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "tid",
          title: "分类",
          type: "enumeration",
          value: "1",
          enumOptions: [
            { title: "电影", value: "1" },
            { title: "连续剧", value: "2" },
            { title: "综艺", value: "3" },
            { title: "动漫", value: "4" },
            { title: "短剧", value: "5" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadResource",
      title: "播放资源",
      functionName: "loadResource",
      type: "stream"
    }
  ],
  search: {
    id: "search-fengye",
    title: "搜索",
    functionName: "search",
    params: [
      {
        name: "keyword",
        title: "关键词",
        type: "input",
        placeholders: [{ title: "片名，如 守护解放西", value: "守护解放西" }]
      },
      { name: "page", title: "页码", type: "page" }
    ]
  }
};

var UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile";
var DEFAULT_HOST = "https://www.926dy.com";
var COOKIE = "verify_success=1; site_entry=1";
var PAGE_SIZE = 20;
// 播放页 /watch/{vod}-{sid}-{nid}.html 里的线路号 -> 线路名。
// 实测详情页显示 DD线路 / RY线路 / LZ线路；playerconfig.js 里
// dyttm3u8 / rym3u8 / lzm3u8 依次对应，未知线路号时兜底“线路N”。
var LINE_NAMES = { "1": "DD线路", "2": "RY线路", "3": "LZ线路", "4": "星海线路" };
// player_aaaa.from -> 线路名（和 LINE_NAMES 同一组对应关系）。
var FROM_NAMES = {
  dyttm3u8: "DD线路",
  rym3u8: "RY线路",
  lzm3u8: "LZ线路",
  xhm3u8: "星海线路",
  "1080zy": "自营线路",
  "1080zyk": "自营线路",
  ruyi: "自营线路"
};

function hostOf(params) {
  var h = (params && params.host) || DEFAULT_HOST;
  h = String(h).replace(/\/+$/, "");
  return h || DEFAULT_HOST;
}

function pageOf(params) {
  var p = params && params.page ? Number(params.page) : 1;
  if (!p || p < 1) p = 1;
  return p;
}

function clean(s) {
  s = String(s == null ? "" : s);
  s = s.replace(/<[^>]*>/g, " ");
  s = s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  s = s.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(Number(n)); });
  s = s.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
  return s;
}

function firstMatch(re, s) {
  var m = re.exec(s);
  return m ? m[1] : "";
}

function fixPic(u) {
  u = String(u || "").trim();
  if (!u || u === "/") return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  return u.replace(/&amp;/g, "&");
}

function absUrl(host, u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return host + u;
  return host + "/" + u;
}

function siteGet(url, referer) {
  return Widget.http.get(url, {
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      "Referer": referer || (DEFAULT_HOST + "/"),
      "Cookie": COOKIE
    }
  }).then(function (r) {
    // Widget.http.get 会自动解析 JSON：JSON 接口返回对象，HTML 页面返回字符串。
    var text = typeof r.data === "string" ? r.data : (r.data ? JSON.stringify(r.data) : "");
    return { status: r.statusCode, text: text, data: r.data };
  });
}

function jsonBody(r) {
  if (r.data && typeof r.data === "object") return r.data;
  try { return JSON.parse(r.text || ""); } catch (e) { return null; }
}

function b64ToString(b64) {
  var input = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (typeof atob === "function") {
    try {
      var bin = atob(input);
      var bytes = [];
      for (var i = 0; i < bin.length; i++) bytes.push("%" + ("0" + bin.charCodeAt(i).toString(16)).slice(-2));
      return decodeURIComponent(bytes.join(""));
    } catch (e) {}
  }
  var table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = [];
  var buf = 0, bits = 0;
  for (var j = 0; j < input.length; j++) {
    var ch = input.charAt(j);
    if (ch === "=") break;
    buf = (buf << 6) | table.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push(String.fromCharCode((buf >> bits) & 0xFF));
    }
  }
  try { return decodeURIComponent(escape(out.join(""))); } catch (e) { return out.join(""); }
}

/* ---------------- 列表 ---------------- */

function cardFromVod(v) {
  var vid = String(v.vod_id || "");
  if (!vid) return null;
  var t1 = Number(v.type_id_1);
  var mediaType = t1 === 1 ? "movie" : "tv";
  var subs = [];
  if (v.vod_remarks) subs.push(String(v.vod_remarks).trim());
  if (v.vod_year) subs.push(String(v.vod_year).trim());
  if (v.vod_area) subs.push(String(v.vod_area).trim());
  if (v.vod_class) subs.push(String(v.vod_class).trim());
  var pic = fixPic(v.vod_pic);
  var item = {
    id: "/post/" + vid + ".html",
    type: "url",
    mediaType: mediaType,
    title: String(v.vod_name || "").trim(),
    subtitle: subs.join(" · "),
    posterPath: pic,
    backdropPath: pic,
    coverUrl: pic,
    releaseDate: v.vod_year ? String(v.vod_year) : "",
    description: clean(v.vod_blurb || v.vod_content || v.vod_name || ""),
    link: "/post/" + vid + ".html"
  };
  var score = Number(v.vod_score);
  if (score) item.rating = score;
  return item;
}

async function ajaxList(host, tid, page) {
  var url = host + "/index.php/ajax/data?mid=1&tid=" + encodeURIComponent(String(tid)) +
    "&page=" + page + "&limit=" + PAGE_SIZE;
  var r = await siteGet(url);
  if (r.status && r.status !== 200) throw new Error("枫叶请求失败，状态码 " + r.status);
  var body = jsonBody(r);
  if (!body || body.code !== 1 || !Array.isArray(body.list)) {
    throw new Error("枫叶列表接口异常");
  }
  var out = [];
  for (var i = 0; i < body.list.length; i++) {
    var c = cardFromVod(body.list[i]);
    if (c && c.title) out.push(c);
  }
  return out;
}

async function loadLatestMovies(params) {
  params = params || {};
  return ajaxList(hostOf(params), "1", pageOf(params));
}

async function loadLatestTV(params) {
  params = params || {};
  return ajaxList(hostOf(params), "2", pageOf(params));
}

async function loadCategory(params) {
  params = params || {};
  var tid = String(params.tid || "1");
  if (["1", "2", "3", "4", "5"].indexOf(tid) === -1) tid = "1";
  return ajaxList(hostOf(params), tid, pageOf(params));
}

async function search(params) {
  params = params || {};
  var host = hostOf(params);
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var url = host + "/index.php/ajax/suggest?mid=1&wd=" + encodeURIComponent(keyword) + "&limit=50";
  var r = await siteGet(url);
  if (r.status && r.status !== 200) throw new Error("枫叶搜索失败，状态码 " + r.status);
  var body = jsonBody(r);
  if (!body || body.code !== 1 || !Array.isArray(body.list)) return [];
  var out = [];
  for (var i = 0; i < body.list.length; i++) {
    var it = body.list[i] || {};
    var vid = String(it.id || "");
    var name = String(it.name || "").trim();
    if (!vid || !name) continue;
    var pic = fixPic(it.pic);
    out.push({
      id: "/post/" + vid + ".html",
      type: "url",
      mediaType: "movie",
      title: name,
      subtitle: "",
      posterPath: pic,
      backdropPath: pic,
      coverUrl: pic,
      releaseDate: "",
      description: name,
      link: "/post/" + vid + ".html"
    });
  }
  var page = pageOf(params);
  var start = (page - 1) * PAGE_SIZE;
  return out.slice(start, start + PAGE_SIZE);
}

/* ---------------- 详情 ---------------- */

// 在去标签后的纯文本里取“标签：值”：值截止到下一个已知标签或区域边界。
function fieldAfter(text, label, stops) {
  var idx = text.indexOf(label + "：");
  if (idx === -1) idx = text.indexOf(label + ":");
  if (idx === -1) return "";
  var start = idx + label.length + 1;
  var rest = text.slice(start);
  var end = rest.length;
  for (var i = 0; i < stops.length; i++) {
    var p = rest.indexOf(stops[i]);
    if (p !== -1 && p < end) end = p;
  }
  var val = rest.slice(0, end);
  val = val.replace(/^[\s,，、:：;；]+|[\s,，、:：;；]+$/g, "");
  return val;
}

function stripText(html) {
  var t = String(html || "");
  t = t.replace(/<script[\s\S]*?<\/script>/gi, " ");
  t = t.replace(/<style[\s\S]*?<\/style>/gi, " ");
  t = t.replace(/<!--[\s\S]*?-->/g, " ");
  return clean(t);
}

function parseVid(link) {
  var s = String(link || "").trim();
  var m = /\/(?:post|detail)\/(\d+)\.html/i.exec(s) || /\/watch\/(\d+)-\d+-\d+\.html/i.exec(s);
  if (m) return m[1];
  if (/^\d+$/.test(s)) return s;
  return "";
}

function hostFromLink(link) {
  var m = /^https?:\/\/[^\/]+/i.exec(String(link || ""));
  return m ? m[0] : "";
}

async function loadDetail(link) {
  var rawLink = String(link || "").trim();
  if (!rawLink) throw new Error("无法识别的详情链接");
  var vid = parseVid(rawLink);
  if (!vid) throw new Error("无法识别的详情链接");
  var host = hostFromLink(rawLink) || DEFAULT_HOST;
  var url = host + "/post/" + vid + ".html";
  var r = await siteGet(url, host + "/");
  if (r.status && r.status !== 200) throw new Error("枫叶请求失败，状态码 " + r.status);
  var html = r.text || "";
  var title = clean(firstMatch(/<title>《([^》]+)》/, html));
  if (!title) title = clean(firstMatch(/<h1[^>]*>([\s\S]*?)<\/h1>/, html));
  if (!title) throw new Error("详情页没有找到标题，可能站点改版或链接失效");

  var text = stripText(html);
  // 元数据区：从“类型：”起到线路名 / 详情介绍之前的一段，避免导航栏同名干扰。
  var metaStart = text.indexOf("类型：");
  if (metaStart === -1) metaStart = text.indexOf("类型:");
  var metaEnd = text.length;
  var cutPoints = ["详情介绍", "猜你喜欢"];
  for (var ci = 0; ci < cutPoints.length; ci++) {
    var cp = metaStart === -1 ? -1 : text.indexOf(cutPoints[ci], metaStart);
    if (cp !== -1 && cp < metaEnd) metaEnd = cp;
  }
  // 线路名（DD线路 / RY线路 / LZ线路）出现在元数据之后、分集之前，先截掉。
  if (metaStart !== -1) {
    var lineCut = text.indexOf("线路", metaStart);
    if (lineCut !== -1 && lineCut < metaEnd) metaEnd = lineCut;
  }
  var metaText = metaStart === -1 ? "" : text.slice(metaStart, metaEnd);
  var stops = ["类型：", "导演：", "主演：", "年份：", "地区：", "资源：", "豆瓣：",
    "类型:", "导演:", "主演:", "年份:", "地区:", "资源:", "豆瓣:"];
  var typeVal = fieldAfter(metaText, "类型", stops);
  var director = fieldAfter(metaText, "导演", stops);
  var actors = fieldAfter(metaText, "演员", stops) || fieldAfter(metaText, "主演", stops);
  var year = fieldAfter(metaText, "年份", stops);
  var area = fieldAfter(metaText, "地区", stops);
  var remarks = fieldAfter(metaText, "资源", stops);
  var score = fieldAfter(metaText, "豆瓣", stops);

  var mediaType = "movie";
  if (/剧|综艺|动漫|短剧|纪录|记录/.test(typeVal)) mediaType = "tv";

  // 简介：详情介绍与猜你喜欢之间的纯文本。
  var desc = "";
  var dStart = text.indexOf("详情介绍");
  if (dStart !== -1) {
    var dEnd = text.indexOf("猜你喜欢", dStart);
    if (dEnd === -1) dEnd = text.length;
    desc = text.slice(dStart + 4, dEnd).replace(/^[\s:：]+|[\s:：]+$/g, "");
  }

  var poster = firstMatch(/<img[^>]+src="([^"]*upload\/vod\/[^"]*)"/, html);
  if (!poster) poster = firstMatch(/<img[^>]+src="([^"]+)"/, html);
  poster = fixPic(poster);

  var lines = [];
  if (typeVal) lines.push("类型：" + typeVal);
  if (director && director !== "未知") lines.push("导演：" + director);
  if (actors && actors !== "内详" && actors !== "未知") lines.push("主演：" + actors);
  if (year) lines.push("年份：" + year);
  if (area) lines.push("地区：" + area);
  if (remarks) lines.push("资源：" + remarks);
  if (score) lines.push("豆瓣：" + score);
  if (desc) lines.push("简介：" + desc);

  var item = {
    id: "/post/" + vid + ".html",
    type: "url",
    mediaType: mediaType,
    title: title,
    subtitle: [remarks, year, area, typeVal].filter(function (x) { return !!x; }).join(" · "),
    posterPath: poster,
    backdropPath: poster,
    coverUrl: poster,
    releaseDate: year || "",
    description: lines.join("\n"),
    link: "/post/" + vid + ".html"
  };
  var scoreNum = Number(score);
  if (scoreNum) item.rating = scoreNum;
  if (typeVal) item.genreItems = [{ id: typeVal, title: typeVal }];

  var peoples = [];
  if (director && director !== "未知") {
    var dirs = director.split(/[,，、]/);
    for (var di = 0; di < dirs.length; di++) {
      var dn = dirs[di].trim();
      if (dn) peoples.push({ id: dn, title: dn, role: "导演" });
    }
  }
  if (actors && actors !== "内详" && actors !== "未知") {
    var acts = actors.split(/[,，、]/);
    for (var ai = 0; ai < acts.length; ai++) {
      var an = acts[ai].trim();
      if (an) peoples.push({ id: an, title: an, role: "演员" });
    }
  }
  if (peoples.length) item.peoples = peoples;

  // 分集：详情页里所有 /watch/{vod}-{sid}-{nid}.html 链接，按线路分组。
  var eps = [];
  var seen = {};
  var epRe = /<a[^>]*href="(\/watch\/(\d+)-(\d+)-(\d+)\.html)"[^>]*>([\s\S]*?)<\/a>/g;
  var em;
  while ((em = epRe.exec(html)) !== null) {
    var watchPath = em[1];
    if (seen[watchPath]) continue;
    seen[watchPath] = true;
    var sid = em[3];
    var nid = em[4];
    var epName = clean(em[5]);
    if (!epName) epName = "第" + nid + "集";
    var lineName = LINE_NAMES[sid] || ("线路" + sid);
    eps.push({
      id: watchPath,
      type: "url",
      mediaType: mediaType,
      title: lineName + " · " + epName,
      subtitle: title,
      posterPath: poster,
      backdropPath: poster,
      coverUrl: poster,
      link: watchPath,
      _sid: Number(sid),
      _nid: Number(nid)
    });
  }
  eps.sort(function (a, b) { return (a._sid - b._sid) || (a._nid - b._nid); });
  for (var ei = 0; ei < eps.length; ei++) { delete eps[ei]._sid; delete eps[ei]._nid; }

  // 相关片：猜你喜欢区里的 /post/{id}.html 链接。
  var rel = [];
  var relSeen = {};
  relSeen["/post/" + vid + ".html"] = true;
  var guessIdx = html.indexOf("猜你喜欢");
  var relHtml = guessIdx === -1 ? "" : html.slice(guessIdx);
  var relRe = /<a[^>]*href="(\/post\/(\d+)\.html)"[^>]*>([\s\S]*?)<\/a>/g;
  var rm;
  while ((rm = relRe.exec(relHtml)) !== null) {
    var relPath = rm[1];
    if (relSeen[relPath]) continue;
    relSeen[relPath] = true;
    var relInner = rm[3] || "";
    var relTitle = clean(relInner) || firstMatch(/alt="([^"]*)"/, relInner);
    if (!relTitle) continue;
    var relPic = fixPic(firstMatch(/<img[^>]+src="([^"]+)"/, relInner));
    rel.push({
      id: relPath,
      type: "url",
      mediaType: mediaType,
      title: relTitle,
      subtitle: "",
      posterPath: relPic,
      backdropPath: relPic,
      coverUrl: relPic,
      link: relPath
    });
    if (rel.length >= 12) break;
  }

  var related = eps.concat(rel);
  if (related.length) item.relatedItems = related;
  return item;
}

/* ---------------- 资源 ---------------- */

function decodePlayUrl(raw, encrypt) {
  var u = String(raw || "").replace(/\\/g, "");
  try {
    if (encrypt === "1") return decodeURIComponent(u);
    if (encrypt === "2") return decodeURIComponent(b64ToString(u));
  } catch (e) {}
  return u;
}

function extractPlayer(html) {
  var m = /player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i.exec(html);
  if (m) {
    try {
      var conf = JSON.parse(m[1]);
      if (conf && conf.url) return { url: String(conf.url), from: String(conf.from || ""), encrypt: String(conf.encrypt == null ? "0" : conf.encrypt) };
    } catch (e) {}
  }
  var url = firstMatch(/player_aaaa[\s\S]{0,600}?"url"\s*:\s*"([^"]+)"/, html);
  if (url) {
    return {
      url: url,
      from: firstMatch(/player_aaaa[\s\S]{0,600}?"from"\s*:\s*"([^"]+)"/, html),
      encrypt: firstMatch(/player_aaaa[\s\S]{0,600}?"encrypt"\s*:\s*"?(\d)/, html) || "0"
    };
  }
  var video = firstMatch(/<video[^>]+src="([^"]+)"/i, html);
  if (video) return { url: video, from: "", encrypt: "0" };
  var m3u8 = firstMatch(/(https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*)/, html);
  if (m3u8) return { url: m3u8, from: "", encrypt: "0" };
  var iframe = firstMatch(/<iframe[^>]+src="([^"]+)"/i, html);
  if (iframe) return { url: iframe, from: "", encrypt: "0" };
  return null;
}

function firstWatchPath(html) {
  // 取集号最小的那条（优先线路 1，再按集号）。
  var best = "";
  var bestKey = "";
  var re = /href="(\/watch\/\d+-(\d+)-(\d+)\.html)"/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var key = ("00" + m[2]).slice(-2) + "-" + ("0000" + m[3]).slice(-4);
    if (!best || key < bestKey) { best = m[1]; bestKey = key; }
  }
  return best;
}

async function loadResource(params) {
  params = params || {};
  var rawLink = String(params.link || params.id || "").trim();
  if (!rawLink) return [];
  var host = hostFromLink(rawLink) || DEFAULT_HOST;
  var watchPath = "";
  var wm = /\/watch\/\d+-\d+-\d+\.html/i.exec(rawLink);
  if (wm) {
    watchPath = wm[0];
  } else {
    // 传进来的是详情链接：先抓详情页，找第一条分集链接。
    var vid = parseVid(rawLink);
    if (!vid) return [];
    var dr = await siteGet(host + "/post/" + vid + ".html", host + "/");
    if (dr.status && dr.status !== 200) return [];
    watchPath = firstWatchPath(dr.text || "");
    if (!watchPath) return [];
  }
  var watchUrl = host + watchPath;
  var r = await siteGet(watchUrl, host + "/");
  if (r.status && r.status !== 200) return [];
  var play = extractPlayer(r.text || "");
  if (!play || !play.url) return [];
  var finalUrl = decodePlayUrl(play.url, play.encrypt);
  if (!/^https?:\/\//i.test(finalUrl)) {
    finalUrl = absUrl(host, finalUrl);
  }
  if (!/^https?:\/\//i.test(finalUrl)) return [];
  var lineName = FROM_NAMES[play.from] || "";
  if (!lineName) {
    var sidM = /\/watch\/\d+-(\d+)-\d+\.html/.exec(watchPath);
    lineName = sidM ? (LINE_NAMES[sidM[1]] || ("线路" + sidM[1])) : "正片";
  }
  var isDirect = /\.(m3u8|mp4|flv|mpd)(\?|#|$)/i.test(finalUrl);
  return [{
    name: lineName + " · 正片",
    description: isDirect ? "枫叶详情页直链" : "播放页地址（非直链时可能需浏览器打开）",
    url: finalUrl,
    customHeaders: { "User-Agent": UA, "Referer": watchUrl },
    playerType: "app"
  }];
}

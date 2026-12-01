/**
 * 剧OK · Rex 模块（明文版）
 *
 * 来源：TVBox py 爬虫 juok3.py（clun.top），站 https://juok3.top（Next.js + 站内 JSON API）
 * 链路：
 *   列表  GET /api/filter?catId={1电影|2电视剧|3综艺|4动漫}&page=N
 *         -> { movies: [{ id, title, cdncover|cover, total, upinfo, moviecategory, description }], total }
 *   详情  GET /api/detail?cat={cat}&id={vid}
 *         -> { data: { title, cdncover, description, director, actor, pubdate, area,
 *              moviecategory, allepidetail: { site: [{ playlink_num, url }] },
 *              playlinksdetail: { site: { default_url } } } }
 *   播放  POST /api/player/resolve { playUrl, site } -> { success, url: m3u8 直链 }
 *         兜底：jx.xmflv.com / jx.202617.xyz 解析页里提取 m3u8/mp4
 *   搜索  GET /search?q={kw}（SSR HTML，解析 /detail/external/{site}/{id} 卡片，
 *         其次解析标准 /detail/{cat}/{vid} 卡片）
 *
 * 已知限制（务必先读）：
 * 1. 本站从本机连不上：TLS 握手能完成，随后服务器直接断开不回数据（空回复），
 *    备用域名 juok1.top / www.juok3.top 同样不通；站本身是活的（搜索引擎 2 天前刚抓过）。
 *    因此没有拿到过一条真实回包，本模块完全按 py 文件里的协议形状写，模拟测试用的
 *    fixture 也是按 py 里的字段形状构造的——在真机/真 Rex 里以实测为准。
 * 2. py 首次请求先 GET 首页拿 server_name_session cookie；Rex 的 Widget.http
 *    没有 cookie 保持，模块直接调接口。接口是否强制要求该 cookie 未验证：
 *    如在真机上列表/详情返回空或报错，很可能是这个原因。
 * 3. 详情里的播放地址是爱奇艺/优酷等第三方播放页，须经 /api/player/resolve
 *    换成 m3u8 才能播；resolve 是否返回真 m3u8、是否要求 cookie/Referer 均未验证。
 *    失败时自动走 jx.xmflv.com、jx.202617.xyz 两个解析页提取直链。
 * 测试：只在本地模拟里测过（见同目录测试记录），没在真 Rex App 里测过。
 */
var WidgetMetadata = {
  id: "juok3.rex",
  title: "剧OK",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "剧OK（juok3.top）：电影、电视剧、综艺、动漫",
  author: "",
  site: "https://juok3.top",
  modules: [
    { id: "movie", title: "最新电影", functionName: "loadMovieList", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "tv", title: "最新电视剧", functionName: "loadTvList", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "variety", title: "最新综艺", functionName: "loadVarietyList", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "anime", title: "最新动漫", functionName: "loadAnimeList", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "loadResource", title: "播放资源", functionName: "loadResource", type: "stream" }
  ],
  search: { id: "search-juok3", title: "搜索", functionName: "search", params: [{ name: "page", title: "页码", type: "page" }] }
};

var HOST = "https://juok3.top";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/* 播放源中文名映射（来自 py 的 SITE_NAMES） */
var SITE_NAMES = {
  qiyi: "爱奇艺", youku: "优酷", qq: "腾讯视频", mgtv: "芒果TV",
  imgo: "芒果TV", bilibili: "B站", bilibili1: "B站", douyin: "抖音",
  leshi: "乐视", cntv: "CCTV", sohu: "搜狐", pptv: "PPTV",
  le: "乐视", wasu: "华数", "1905": "1905电影网"
};

/* 第三方解析线路（来自 py 的 PARSE_APIS） */
var PARSE_APIS = [
  { name: "X线路", base: "https://jx.xmflv.com/?url=" },
  { name: "7解析", base: "https://jx.202617.xyz/tv.php?url=" }
];

/* 类型关键词（来自 py 的 _build_remark，简介里没有分类时兜底） */
var TYPE_KEYWORDS = [
  ["犯罪", ["犯罪", "黑帮", "警匪", "卧底", "缉毒", "劫案", "谋杀"]],
  ["动作", ["动作", "功夫", "打斗", "枪战", "战斗"]],
  ["爱情", ["爱情", "都市", "言情", "情感", "恋爱", "浪漫"]],
  ["科幻", ["科幻", "未来", "太空", "外星", "时空"]],
  ["历史", ["历史", "古代", "王朝", "民国", "抗战", "革命"]],
  ["古装", ["古装", "武侠", "仙侠", "江湖"]],
  ["悬疑", ["悬疑", "推理", "侦探", "迷案", "诡异"]],
  ["奇幻", ["奇幻", "魔法", "玄幻", "神魔", "修仙"]],
  ["喜剧", ["喜剧", "搞笑", "幽默", "笑料"]],
  ["恐怖", ["恐怖", "惊悚", "血腥", "鬼怪"]],
  ["谍战", ["谍战", "特工", "间谍", "情报"]]
];

function _abs(u) {
  if (!u) return "";
  u = String(u);
  if (u.indexOf("http") === 0) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  return HOST + u;
}

function _apiHeaders() {
  return { "User-Agent": UA, "Referer": HOST + "/", "Accept": "application/json" };
}

function _pageHeaders() {
  return { "User-Agent": UA, "Referer": HOST + "/", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };
}

function _asText(v) {
  if (typeof v === "string") return v;
  if (v === null || v === undefined) return "";
  return String(v);
}

function _joinList(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x); }).join(" / ");
  return _asText(v);
}

function _firstCat(mc) {
  if (Array.isArray(mc) && mc.length) return String(mc[0]);
  if (typeof mc === "string" && mc) return mc;
  return "";
}

/* 副标题：集数/更新 + 类型（照 py 的 _build_remark） */
function _remark(m, catId) {
  var parts = [];
  var typeStr = _firstCat(m.moviecategory);
  if (!typeStr) {
    var desc = m.description || "";
    for (var i = 0; i < TYPE_KEYWORDS.length; i++) {
      var kw = TYPE_KEYWORDS[i];
      for (var j = 0; j < kw[1].length; j++) {
        if (desc.indexOf(kw[1][j]) !== -1) { typeStr = kw[0]; break; }
      }
      if (typeStr) break;
    }
  }
  if (catId === 2 || catId === 3 || catId === 4) {
    var total = m.total, up = m.upinfo;
    if (total && up && String(total) !== String(up)) parts.push("更新至" + up + "集");
    else if (total) parts.push("全" + total + "集");
  }
  if (typeStr) parts.push(typeStr);
  if (parts.length) return parts.join(" ");
  return m.vod_remarks || "";
}

function _toItem(m, catId) {
  var vid = String(m.id || "").trim();
  var title = m.title || "";
  if (!vid || !title) return null;
  return {
    id: catId + "/" + vid,
    type: "url",
    mediaType: catId === 1 ? "movie" : "tv",
    title: title,
    subtitle: _remark(m, catId),
    posterPath: _abs(m.cdncover || m.cover || ""),
    link: HOST + "/detail/" + catId + "/" + vid
  };
}

async function _filterList(catId, page) {
  var r;
  try {
    r = await Widget.http.get(HOST + "/api/filter?catId=" + catId + "&page=" + page, { headers: _apiHeaders() });
  } catch (e) {
    throw new Error("剧OK 列表接口请求失败：" + (e && e.message ? e.message : e));
  }
  var data = (r && r.data) || {};
  var movies = data.movies || [];
  var out = [];
  for (var i = 0; i < movies.length; i++) {
    var it = _toItem(movies[i], catId);
    if (it) out.push(it);
  }
  return out;
}

async function loadMovieList(params) {
  return _filterList(1, Number((params && params.page) || 1) || 1);
}

async function loadTvList(params) {
  return _filterList(2, Number((params && params.page) || 1) || 1);
}

async function loadVarietyList(params) {
  return _filterList(3, Number((params && params.page) || 1) || 1);
}

async function loadAnimeList(params) {
  return _filterList(4, Number((params && params.page) || 1) || 1);
}

/* ---------------- 搜索：解析 SSR HTML 卡片 ---------------- */

function _stripTags(s) {
  return String(s || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
}

function _parseExternalCards(html) {
  var out = [];
  var re = /<a[^>]+href="(\/detail\/external\/[A-Za-z0-9\/]+)"[^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1], body = m[2];
    var img = "";
    var mi = /<img[^>]+src="([^"]+)"/.exec(body);
    if (mi) img = mi[1];
    var title = "";
    var mt = /<h3[^>]*>([\s\S]*?)<\/h3>/.exec(body);
    if (mt) title = _stripTags(mt[1]);
    if (!title) {
      var ma = /alt="([^"]+)"/.exec(body);
      if (ma) title = ma[1].trim();
    }
    if (!title) continue;
    out.push({
      id: href.replace(/^\//, ""),
      type: "url",
      mediaType: "tv",
      title: title,
      posterPath: _abs(img),
      link: HOST + href
    });
  }
  return out;
}

function _parseCards(html) {
  var out = [];
  var seen = {};
  var re = /<a[^>]+href="(\/detail\/(\d+)\/([A-Za-z0-9]+))"[^>]*>([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var href = m[1], cat = Number(m[2]), vid = m[3], body = m[4];
    var key = cat + "/" + vid;
    if (seen[key]) continue;
    seen[key] = true;
    var img = "";
    var mi = /<img[^>]+src="([^"]+)"/.exec(body);
    if (mi) img = mi[1];
    var title = "";
    var mt = /<h[123][^>]*>(?:<[^>]+>)*([^<]+)/.exec(body);
    if (mt) title = mt[1].trim();
    if (!title) {
      var ma = /title="([^"]+)"/.exec(body);
      if (ma) title = ma[1].trim();
    }
    if (!title) continue;
    var remark = "";
    var mr = /<span[^>]*class="[^"]*remark[^"]*"[^>]*>([^<]+)<\/span>/.exec(body);
    if (mr) remark = mr[1].trim();
    out.push({
      id: key,
      type: "url",
      mediaType: cat === 1 ? "movie" : "tv",
      title: title,
      subtitle: remark,
      posterPath: _abs(img),
      link: HOST + href
    });
  }
  return out;
}

async function search(params) {
  var kw = String((params && params.keyword) || "").trim();
  if (!kw) return [];
  var r;
  try {
    r = await Widget.http.get(HOST + "/search?q=" + encodeURIComponent(kw), { headers: _pageHeaders() });
  } catch (e) {
    throw new Error("剧OK 搜索请求失败：" + (e && e.message ? e.message : e));
  }
  var html = _asText(r && r.data);
  var out = _parseExternalCards(html);
  if (out.length) return out;
  return _parseCards(html);
}

/* ---------------- 详情 ---------------- */

function _detailItem(cat, vid, data, link) {
  var title = data.title || "";
  if (!title) return null;
  var cover = _abs(data.cdncover || data.cover || "");
  var desc = _asText(data.description).replace(/\\n/g, "\n").trim();
  var year = "";
  var ym = /(\d{4})/.exec(_asText(data.pubdate));
  if (ym) year = ym[1];
  var area = _joinList(data.area);
  var mc = data.moviecategory;
  var genreItems = [];
  if (Array.isArray(mc)) {
    for (var i = 0; i < mc.length; i++) genreItems.push({ id: String(mc[i]), title: String(mc[i]) });
  } else if (typeof mc === "string" && mc) {
    genreItems.push({ id: mc, title: mc });
  }
  var peoples = [];
  var actor = data.actor;
  if (Array.isArray(actor)) {
    for (var j = 0; j < actor.length; j++) peoples.push({ id: String(actor[j]), title: String(actor[j]), role: "演员" });
  } else if (actor) {
    peoples.push({ id: String(actor), title: String(actor), role: "演员" });
  }
  var director = _joinList(data.director);
  if (director) peoples.push({ id: director, title: director, role: "导演" });

  var episodeItems = [];
  var allep = data.allepidetail || {};
  var allepSites = Object.keys(allep);
  for (var s = 0; s < allepSites.length; s++) {
    var siteKey = allepSites[s];
    var eps = allep[siteKey] || [];
    if (!Array.isArray(eps) || !eps.length) continue;
    var siteName = SITE_NAMES[siteKey] || siteKey;
    for (var e = 0; e < eps.length; e++) {
      var n = eps[e].playlink_num || eps[e].id || String(e + 1);
      var u = eps[e].url || "";
      if (!u) continue;
      episodeItems.push({
        id: cat + "/" + vid + "/" + siteKey + "/" + n,
        type: "url",
        title: allepSites.length > 1 ? siteName + " 第" + n + "集" : "第" + n + "集",
        episode: Number(n) || (e + 1),
        link: u,
        videoUrl: u
      });
    }
  }
  if (!episodeItems.length) {
    var pld = data.playlinksdetail || {};
    var pldSites = Object.keys(pld);
    for (var k = 0; k < pldSites.length; k++) {
      var du = (pld[pldSites[k]] || {}).default_url || "";
      if (!du) continue;
      episodeItems.push({
        id: cat + "/" + vid + "/" + pldSites[k] + "/0",
        type: "url",
        title: pldSites.length > 1 ? (SITE_NAMES[pldSites[k]] || pldSites[k]) + " 正片" : "正片",
        episode: 1,
        link: du,
        videoUrl: du
      });
    }
  }
  if (!episodeItems.length) return null;

  return {
    id: cat + "/" + vid,
    type: "url",
    mediaType: cat === 1 ? "movie" : "tv",
    title: title,
    subtitle: [cat === 1 ? "电影" : cat === 2 ? "电视剧" : cat === 3 ? "综艺" : "动漫", year].filter(function (x) { return !!x; }).join(" "),
    description: desc,
    posterPath: cover,
    backdropPath: cover,
    releaseDate: _asText(data.pubdate),
    genreTitle: genreItems.length ? genreItems[0].title : "",
    genreItems: genreItems,
    peoples: peoples,
    link: link,
    episodeItems: episodeItems
  };
}

async function _detailApi(cat, vid) {
  try {
    var r = await Widget.http.get(HOST + "/api/detail?cat=" + cat + "&id=" + encodeURIComponent(vid), { headers: _apiHeaders() });
    var data = ((r && r.data) || {}).data || {};
    if (!data || !data.title) return null;
    return data;
  } catch (e) {
    return null;
  }
}

async function _getText(url) {
  try {
    var r = await Widget.http.get(url, { headers: _pageHeaders() });
    return _asText(r && r.data);
  } catch (e) {
    return "";
  }
}

/* 详情页 HTML 兜底（照 py 的 _parse_detail：先拼 Next.js RSC 流并反转义，再提字段） */
function _extractRsc(html) {
  var chunks = [];
  var re = /self\.__next_f\.push\(\[1,"(.*?)"\]\)/g;
  var m;
  while ((m = re.exec(html)) !== null) chunks.push(m[1]);
  if (!chunks.length) return "";
  return chunks.join("")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, "\n")
    .replace(/\\\//g, "/")
    .replace(/\\\\/g, "\\");
}

/* 按 key 取一段配平的 {...} JSON（playlinksdetail 是嵌套对象，非贪婪正则会在第一个 } 处断掉） */
function _extractJsonObject(text, key) {
  var idx = text.indexOf('"' + key + '":');
  if (idx === -1) return null;
  var start = text.indexOf("{", idx);
  if (start === -1) return null;
  var depth = 0, inStr = false, esc = false;
  for (var i = start; i < text.length; i++) {
    var ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { return null; }
        }
      }
    }
  }
  return null;
}

function _parseDetailHtml(html, link) {
  var payload = _extractRsc(html) || html;
  var title = "";
  var mt = /<title>《([^》]+)》/.exec(html);
  if (mt) title = mt[1].trim();
  if (!title) {
    var mt2 = /<title>([^—《]+?)(?:-|【|《)/.exec(html);
    if (mt2) title = mt2[1].trim();
  }
  if (!title) return null;
  var cover = "";
  var mc = /"cdncover":"([^"]+)"/.exec(payload) || /"cover":"(https?:\/\/[^"]+)"/.exec(payload);
  if (mc) cover = mc[1];
  var desc = "";
  var md = /"description":"(.*?)","dir"/.exec(payload);
  if (md) desc = md[1].replace(/\\n/g, "\n").replace(/\\\//g, "/").trim();
  var year = "";
  var my = /"pubdate":\s*"(\d{4})/.exec(payload);
  if (my) year = my[1];
  var playFrom = [];
  var pld = _extractJsonObject(payload, "playlinksdetail") || {};
  var keys = Object.keys(pld);
  for (var i = 0; i < keys.length; i++) {
    var du = (pld[keys[i]] || {}).default_url || "";
    if (du) playFrom.push({ site: keys[i], n: "0", url: du });
  }
  if (!playFrom.length) {
    var re = /"playlink_num":"(\d+)","url":"([^"]+)"/g;
    var mm;
    while ((mm = re.exec(payload)) !== null) {
      playFrom.push({ site: "qiyi", n: mm[1], url: mm[2] });
    }
  }
  if (!playFrom.length) return null;
  var episodeItems = playFrom.map(function (p, idx) {
    return {
      id: "html/" + idx,
      type: "url",
      title: p.n === "0" ? "正片" : "第" + p.n + "集",
      episode: Number(p.n) || 1,
      link: p.url,
      videoUrl: p.url
    };
  });
  return {
    id: link,
    type: "url",
    mediaType: "tv",
    title: title,
    subtitle: year,
    description: desc,
    posterPath: _abs(cover),
    backdropPath: _abs(cover),
    releaseDate: year,
    link: link,
    episodeItems: episodeItems
  };
}

async function _detailExternal(link) {
  var html = await _getText(link.indexOf("http") === 0 ? link : HOST + link);
  if (!html) throw new Error("剧OK：第三方详情页打不开（" + link + "）");
  var title = "";
  var mt = /<title>《([^》]+)》/.exec(html);
  if (mt) title = mt[1].trim();
  if (!title) {
    var mt2 = /<title>([^—《]+?)(?:-|【|《)/.exec(html);
    if (mt2) title = mt2[1].trim();
  }
  var id = link.replace(/^https?:\/\/[^\/]+/, "").replace(/^\//, "");
  return {
    id: id,
    type: "url",
    mediaType: "tv",
    title: title || id,
    link: link.indexOf("http") === 0 ? link : HOST + link,
    episodeItems: [{
      id: id + "/0",
      type: "url",
      title: "正片",
      episode: 1,
      link: link.indexOf("http") === 0 ? link : HOST + link,
      videoUrl: link.indexOf("http") === 0 ? link : HOST + link
    }]
  };
}

async function loadDetail(link) {
  var l = String(link || "").trim();
  if (!l) throw new Error("剧OK：详情链接为空");
  if (l.indexOf("/detail/external/") !== -1) return _detailExternal(l);
  var m = /\/detail\/(\d+)\/([A-Za-z0-9]+)/.exec(l);
  var cat = 1, vid = "";
  if (m) {
    cat = Number(m[1]);
    vid = m[2];
  } else if (/^\d+\/[A-Za-z0-9]+$/.test(l)) {
    var p = l.split("/");
    cat = Number(p[0]);
    vid = p[1];
  } else if (/^[A-Za-z0-9]+$/.test(l)) {
    vid = l;
  } else {
    throw new Error("剧OK：无法识别的详情链接 " + l);
  }
  var detailUrl = HOST + "/detail/" + cat + "/" + vid;
  var data = await _detailApi(cat, vid);
  if (data) {
    var item = _detailItem(cat, vid, data, detailUrl);
    if (item) return item;
  }
  var html = await _getText(detailUrl);
  if (html) {
    var vod = _parseDetailHtml(html, detailUrl);
    if (vod) return vod;
  }
  throw new Error("剧OK：找不到该影片（" + l + "）");
}

/* ---------------- 播放 ---------------- */

function _detectSite(url) {
  var m = /[?&]s=([a-z0-9]+)/.exec(url);
  if (m) return m[1];
  var mp = /\/play\/(?:external\/)?([a-z0-9]+)/.exec(url);
  if (mp) return mp[1];
  if (url.indexOf("iqiyi") !== -1) return "qiyi";
  if (url.indexOf("youku") !== -1) return "youku";
  if (url.indexOf("qq.com") !== -1 || url.indexOf("v.qq") !== -1) return "qq";
  if (url.indexOf("mgtv") !== -1) return "mgtv";
  if (url.indexOf("bilibili") !== -1) return "bilibili";
  return "qiyi";
}

/* 详情链接 -> 取一条播放地址（优先按集数匹配） */
async function _pickPlayUrl(detailLink, params) {
  var m = /\/detail\/(\d+)\/([A-Za-z0-9]+)/.exec(detailLink);
  if (!m) return null;
  var cat = Number(m[1]), vid = m[2];
  var data = await _detailApi(cat, vid);
  if (!data) return null;
  var ep = String((params && (params.episode || params.episodeName)) || "").trim();
  var allep = data.allepidetail || {};
  var sites = Object.keys(allep);
  if (sites.length) {
    if (ep) {
      for (var s = 0; s < sites.length; s++) {
        var eps = allep[sites[s]] || [];
        for (var e = 0; e < eps.length; e++) {
          if (String(eps[e].playlink_num || "") === ep && eps[e].url) {
            return { url: eps[e].url, site: sites[s] };
          }
        }
      }
    }
    for (var s2 = 0; s2 < sites.length; s2++) {
      var eps2 = allep[sites[s2]] || [];
      if (eps2.length && eps2[0].url) return { url: eps2[0].url, site: sites[s2] };
    }
  }
  var pld = data.playlinksdetail || {};
  var pkeys = Object.keys(pld);
  for (var k = 0; k < pkeys.length; k++) {
    var du = (pld[pkeys[k]] || {}).default_url || "";
    if (du) return { url: du, site: pkeys[k] };
  }
  return null;
}

async function loadResource(params) {
  var p = params || {};
  var link = String(p.link || "").trim();
  if (!link) throw new Error("剧OK：没有可解析的播放地址");

  /* 直链直接返回 */
  if (/\.(m3u8|mp4|flv|mkv|ts)(\?|$)/i.test(link)) {
    return [{ name: "直链", url: link, description: "", customHeaders: { Referer: HOST + "/", "User-Agent": UA }, playerType: "system" }];
  }

  var playUrl = link;
  var site = _detectSite(link);

  /* 详情链接：先取详情里的一条播放地址 */
  if (link.indexOf("/detail/") !== -1 && link.indexOf(HOST) !== -1) {
    var picked = await _pickPlayUrl(link, p);
    if (!picked) throw new Error("剧OK：详情里没有可播的线路");
    playUrl = picked.url;
    site = picked.site;
  }

  /* 1) 站内解析 */
  try {
    var r = await Widget.http.post(HOST + "/api/player/resolve", { playUrl: playUrl, site: site }, { headers: _apiHeaders() });
    var res = (r && r.data) || {};
    var u = res.url || "";
    if (res.success && u && u.indexOf("/error.mp4") === -1 && u.slice(-9) !== "error.mp4") {
      return [{ name: (SITE_NAMES[site] || site) + " · 站内解析", url: u, description: "", customHeaders: { Referer: HOST + "/", "User-Agent": UA }, playerType: "system" }];
    }
  } catch (e) {
    /* 掉到第三方解析线路 */
  }

  /* 2) 第三方解析页里提取直链 */
  for (var i = 0; i < PARSE_APIS.length; i++) {
    var api = PARSE_APIS[i];
    try {
      var pr = await Widget.http.get(api.base + encodeURIComponent(playUrl), { headers: { Referer: HOST + "/", "User-Agent": UA } });
      var text = _asText(pr && pr.data);
      var m3 = /https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/.exec(text);
      if (m3) {
        return [{ name: api.name, url: m3[0], description: "", customHeaders: { Referer: api.base, "User-Agent": UA }, playerType: "system" }];
      }
      var mp = /https?:\/\/[^"'\s\\]+\.mp4[^"'\s\\]*/.exec(text);
      if (mp) {
        return [{ name: api.name, url: mp[0], description: "", customHeaders: { Referer: api.base, "User-Agent": UA }, playerType: "system" }];
      }
    } catch (e) {
      /* 下一个线路 */
    }
  }

  throw new Error("剧OK：无法解析该播放地址，请换线路或稍后再试");
}

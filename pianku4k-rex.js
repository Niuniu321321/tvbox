/**
 * 片库4K · Rex 模块（明文版）
 *
 * 来源：TVBox py 爬虫 pianku4k.py（clun.top），站 https://4k01.pianku.online
 * 站是 MacCMS 式结构：列表 /vodtype/{tid}[-{pg}].html，详情 /voddetail/{id}.html，
 * 播放页 /vodplay/{id}-{sid}-{nid}.html，页内 var player_aaaa.url 是播放地址。
 * 搜索不走站内 /vodsearch/（要过滑块验证码），改走无需验证的
 * /index.php/ajax/suggest?mid=1&wd=关键词（返回前 20 条，不支持翻页）。
 * 播放：各线路的 player_aaaa.url 里，wsym3u8 / mjzy 等是 m3u8 直链可直接播；
 * 爱奇艺/腾讯/优酷/B站线路是第三方页面地址，要走 jx 解析服务（网页播放器，
 * Rex 里解不了），所以 loadResource 只返回能直接播的线路。
 *
 * 只在本地模拟测试过（真实站内 HTML/JSON 做夹具），没在真 Rex App 里测过。
 */

var WidgetMetadata = {
  id: "pianku4k.rex",
  title: "片库4K",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "片库4K（4k01.pianku.online）：电影、剧集、动漫、综艺",
  author: "",
  site: "https://4k01.pianku.online",
  modules: [
    { id: "latest", title: "最新影视", functionName: "loadLatest", params: [] },
    { id: "movie", title: "最新电影", functionName: "loadMovie", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "tv", title: "最新剧集", functionName: "loadTv", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "anime", title: "动漫", functionName: "loadAnime", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "variety", title: "综艺", functionName: "loadVariety", params: [{ name: "page", title: "页码", type: "page" }] },
    { id: "loadResource", title: "播放线路", functionName: "loadResource", type: "stream" }
  ],
  search: {
    id: "search-pianku4k",
    title: "搜索",
    functionName: "search",
    params: [{ name: "page", title: "页码", type: "page" }]
  }
};

var _HOST = "https://4k01.pianku.online";
var _UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36";
var _HEADERS = { "User-Agent": _UA, "Referer": _HOST + "/" };

/* 分类 type_id：20 电影，37 剧集，43 动漫，45 综艺 */
var _CATEGORIES = { movie: "20", tv: "37", anime: "43", variety: "45" };

function _fix(u) {
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return _HOST + u;
  return u;
}

function _isDirectMedia(u) {
  return /\.(m3u8|mp4|flv|mkv|webm)(\?|$)/i.test(u || "");
}

async function _getHtml(url) {
  var r = await Widget.http.get(url, { headers: _HEADERS });
  if (typeof r.data !== "string") throw new Error("请求返回的不是网页：" + url);
  return r.data;
}

/* 解析 .vod-item 卡片列表（首页、分类页、搜索结果页共用） */
function _parseCards(html) {
  var $ = Widget.html.load(html);
  var out = [];
  var seen = {};
  $("div.vod-item a[href*='/voddetail/']").each(function () {
    var a = $(this);
    var href = a.attr("href") || "";
    var m = /\/voddetail\/(\d+)\.html/.exec(href);
    if (!m || seen[m[1]]) return;
    seen[m[1]] = true;
    var name = (a.attr("title") || a.find("h4.title").text() || "").trim();
    if (!name) return;
    var img = a.find("img");
    var pic = _fix(img.length ? (img.attr("src") || "") : "");
    var rem = (a.find("span.remarks").text() || a.find("p.subtitle").text() || "").trim();
    out.push({
      id: "pianku4k:" + m[1],
      type: "url",
      link: _HOST + "/voddetail/" + m[1] + ".html",
      title: name,
      subtitle: rem,
      posterPath: pic,
      coverUrl: pic
    });
  });
  return out;
}

async function loadLatest(params) {
  var items = _parseCards(await _getHtml(_HOST + "/"));
  if (!items.length) throw new Error("首页没有拿到数据，站可能改版或暂时不可用");
  return items;
}

async function _loadCategory(tid, params) {
  var page = Number((params && params.page) || 1) || 1;
  var url = page <= 1
    ? _HOST + "/vodtype/" + tid + ".html"
    : _HOST + "/vodtype/" + tid + "-" + page + ".html";
  var items = _parseCards(await _getHtml(url));
  if (!items.length) throw new Error("第 " + page + " 页没有拿到数据");
  return items;
}

async function loadMovie(params) { return _loadCategory(_CATEGORIES.movie, params); }
async function loadTv(params) { return _loadCategory(_CATEGORIES.tv, params); }
async function loadAnime(params) { return _loadCategory(_CATEGORIES.anime, params); }
async function loadVariety(params) { return _loadCategory(_CATEGORIES.variety, params); }

async function search(params) {
  var keyword = ((params && params.keyword) || "").trim();
  if (!keyword) throw new Error("请输入搜索关键词");
  /* suggest 接口不支持翻页，只返回前 20 条；第 2 页起返回空 */
  if (Number((params && params.page) || 1) > 1) return [];
  var url = _HOST + "/index.php/ajax/suggest?mid=1&wd=" + encodeURIComponent(keyword);
  var r = await Widget.http.get(url, { headers: _HEADERS });
  var data = (r && r.data) || {};
  var list = data.list || [];
  if (!list.length) return [];
  return list.map(function (it) {
    return {
      id: "pianku4k:" + it.id,
      type: "url",
      link: _HOST + "/voddetail/" + it.id + ".html",
      title: it.name || "",
      posterPath: it.pic || "",
      coverUrl: it.pic || ""
    };
  });
}

/* 从详情页解析各线路的分集：返回 [{name, sid, episodes:[{name, nid, href}]}] */
function _parseSources($) {
  var tabNames = {};
  $("span.source-tab-item").each(function () {
    var t = $(this);
    var target = (t.attr("data-target") || "").trim();
    var name = t.text().trim();
    if (target && name) tabNames[target] = name;
  });
  var sources = [];
  $("div.source-pane").each(function () {
    var pane = $(this);
    var paneId = pane.attr("id") || "";
    var eps = [];
    pane.find("a[href*='/vodplay/']").each(function () {
      var a = $(this);
      var href = a.attr("href") || "";
      var m = /\/vodplay\/(\d+)-(\d+)-(\d+)\.html/.exec(href);
      if (!m) return;
      var name = (a.attr("title") || a.text() || "").trim() || "正片";
      eps.push({ name: name, vid: m[1], sid: Number(m[2]), nid: Number(m[3]), href: _fix(href) });
    });
    if (!eps.length) return;
    var sid = eps[0].sid;
    sources.push({
      sid: sid,
      name: tabNames[paneId] || ("线路" + sid),
      episodes: eps
    });
  });
  return sources;
}

async function loadDetail(link) {
  var m = /\/voddetail\/(\d+)\.html/.exec(link || "");
  if (!m) throw new Error("无法识别的详情链接：" + link);
  var vid = m[1];
  var $ = Widget.html.load(await _getHtml(_HOST + "/voddetail/" + vid + ".html"));

  var h1 = $("h1.detail-title");
  var name = h1.clone().children().remove().end().text().trim();
  if (!name) throw new Error("详情页没有找到片名，站可能改版了");
  var rem = (h1.find("span.detail-remarks").text() || "").trim();
  var posterImg = $("div.detail-poster img");
  var pic = _fix(posterImg.length ? (posterImg.attr("src") || "") : "");

  var metas = [];
  $("div.detail-meta").each(function () { metas.push($(this).text()); });
  var meta0 = metas[0] || "";
  var genre = (/分类：(\S+)/.exec(meta0) || [])[1] || "";
  var area = (/地区：(\S+)/.exec(meta0) || [])[1] || "";
  var year = (/年份：(\d+)/.exec(meta0) || [])[1] || "";
  var director = (metas[1] || "").replace("导演：", "").trim();
  var actor = (metas[2] || "").replace("主演：", "").trim();
  var desc = ($("div.detail-desc p").text() || "").trim();

  /* 取集数最多的那条线路做分集（和 py 的 canon 逻辑一致） */
  var sources = _parseSources($);
  if (!sources.length) throw new Error("这个片子没有找到播放线路");
  var canon = sources[0];
  sources.forEach(function (s) { if (s.episodes.length > canon.episodes.length) canon = s; });

  var episodeItems = canon.episodes.map(function (ep) {
    return {
      id: "pianku4k:" + ep.vid + "-" + ep.sid + "-" + ep.nid,
      type: "url",
      link: ep.href,
      title: ep.name,
      episode: ep.nid,
      mediaType: canon.episodes.length > 1 ? "tv" : "movie"
    };
  });

  var peoples = [];
  if (director) peoples.push({ id: "pianku4k:director:" + director, title: director, role: "导演" });
  if (actor) peoples.push({ id: "pianku4k:actor:" + actor, title: actor, role: "主演" });

  var detail = {
    id: "pianku4k:" + vid,
    type: "url",
    link: _HOST + "/voddetail/" + vid + ".html",
    title: name,
    subtitle: rem,
    posterPath: pic,
    coverUrl: pic,
    description: desc,
    releaseDate: year,
    genreTitle: genre,
    episodeItems: episodeItems
  };
  if (area) detail.language = area;
  if (peoples.length) detail.peoples = peoples;
  return detail;
}

/* 从播放页 HTML 里取 player_aaaa.url */
function _playerUrl(html) {
  var m = /var\s+player_aaaa\s*=\s*(\{.*?\})/.exec(html || "");
  if (!m) return "";
  try {
    var d = JSON.parse(m[1]);
    return (d.url || "").replace(/\\\//g, "/");
  } catch (e) {
    return "";
  }
}

async function loadResource(params) {
  var link = (params && params.link) || "";
  var m = /\/vodplay\/(\d+)-(\d+)-(\d+)\.html/.exec(link);
  if (!m) throw new Error("无法识别的播放链接：" + link);
  var vid = m[1];
  var nid = Number(m[3]);

  /* 先取本集播放页，拿到各线路同集的地址 */
  var html = await _getHtml(_fix(link));
  var $ = Widget.html.load(html);
  var sources = _parseSources($);
  var targets = [];
  var seenSid = {};
  sources.forEach(function (s) {
    s.episodes.forEach(function (ep) {
      if (ep.nid === nid && !seenSid[s.sid]) {
        seenSid[s.sid] = true;
        targets.push({ name: s.name, href: ep.href });
      }
    });
  });
  /* 播放页没解析出分集时，至少试本集自己的地址 */
  if (!targets.length) targets.push({ name: "正片", href: _fix(link) });

  /* 逐线路取 player_aaaa，只留能直接播的直链 */
  var lines = [];
  var seenUrl = {};
  var ownUrl = _playerUrl(html);
  if (_isDirectMedia(ownUrl) && !seenUrl[ownUrl]) {
    seenUrl[ownUrl] = true;
    lines.push({ name: targets[0].name, url: ownUrl, description: "", customHeaders: { Referer: _HOST + "/" }, playerType: "system" });
  }
  for (var i = 0; i < targets.length; i++) {
    if (targets[i].href === _fix(link)) continue;
    var u = "";
    try { u = _playerUrl(await _getHtml(targets[i].href)); } catch (e) { u = ""; }
    if (_isDirectMedia(u) && !seenUrl[u]) {
      seenUrl[u] = true;
      lines.push({ name: targets[i].name, url: u, description: "", customHeaders: { Referer: _HOST + "/" }, playerType: "system" });
    }
  }
  if (!lines.length) throw new Error("没有找到可直接播放的线路（爱奇艺/腾讯/优酷/B站线路要走解析服务，Rex 里播不了），换一集试试");
  return lines;
}

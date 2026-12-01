/**
 * 骚火影视 · Rex 模块（明文版）
 *
 * 来源：TVBox py 爬虫 saohuo.py（https://clun.top/py/saohuo.py，261 行），
 * 站点：shdy5.us（py 默认）/ shdy2.com（发布页最新备用）/ shdy3.com，
 * 发布页 http://shapp.us。纯 HTML 爬虫，无加密、无登录。
 *
 * 接口（与 py 一致）：
 *   首页        GET {host}/
 *   分类        GET {host}/list/{type}.html，第 N 页 /list/{type}-{N}.html
 *   排行榜     GET {host}/top.html（text_list 结构）
 *   最近更新    GET {host}/new.html
 *   搜索        GET {host}/s/{关键词}----------.html
 *   详情        GET {host}/movie/{id}.html
 *   播放        GET {host}/play/{id}-{线路}-{集}.html，页内抓 m3u8；
 *               iframe 走 hhjx.hhplayer.com 时 POST {iframe host}/api/parse
 *              （__HHJX_BOOTSTRAP__ 里的 {url, t, key}），再兜底 mp4/mkv/flv。
 *
 * 分类 type_id：1 电影、10 科幻、11 战争、12 犯罪、13 动画、14 奇幻、15 剧情、
 * 16 冒险、17 悬疑、18 惊悚、19 其它、2 电视剧、20 大陆剧、21 港剧、22 韩剧、
 * 23 美剧、24 日剧、25 英剧、26 台剧、27 其它剧、top 排行榜、new 最近更新。
 *
 * 验证说明（2026-11-29）：本站三个域名从本机全部返回 HTTP 522
 * （Cloudflare 无法连通源站），发布页 shapp.us 正常；saohuo.tv 同样 522。
 * 模块按 py 逻辑写，解析用 Wayback Machine 的真实站内快照做模拟测试：
 * 首页 2025-02-20、分类 /list/1.html 2025-02-08、详情 /movie/48955.html
 * （六姊妹）2025-02-08、排行榜 top.html 2024-12-07。搜索页和播放页没有
 * 快照，搜索用分类页同结构代测、播放用按 py 规则构造的合成页面代测。
 * 只在模拟里测过，没在真 Rex App 里测过。
 */

var WidgetMetadata = {
  id: "saohuo.rex",
  title: "骚火影视",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "骚火电影：电影、电视剧免费在线观看",
  author: "",
  site: "https://shdy2.com",
  globalParams: [
    {
      name: "host", title: "站点域名", type: "enumeration",
      enumOptions: [
        { title: "shdy5.us", value: "https://shdy5.us" },
        { title: "shdy2.com", value: "https://shdy2.com" },
        { title: "shdy3.com", value: "https://shdy3.com" }
      ]
    }
  ],
  modules: [
    {
      id: "latest", title: "最新更新", functionName: "loadLatest",
      params: [{ name: "page", title: "页码", type: "page" }]
    },
    {
      id: "category", title: "分类浏览", functionName: "loadCategory",
      params: [
        {
          name: "type", title: "分类", type: "enumeration",
          enumOptions: [
            { title: "电影", value: "1" },
            { title: "科幻", value: "10" },
            { title: "战争", value: "11" },
            { title: "犯罪", value: "12" },
            { title: "动画", value: "13" },
            { title: "奇幻", value: "14" },
            { title: "剧情", value: "15" },
            { title: "冒险", value: "16" },
            { title: "悬疑", value: "17" },
            { title: "惊悚", value: "18" },
            { title: "其它", value: "19" },
            { title: "电视剧", value: "2" },
            { title: "大陆剧", value: "20" },
            { title: "港剧", value: "21" },
            { title: "韩剧", value: "22" },
            { title: "美剧", value: "23" },
            { title: "日剧", value: "24" },
            { title: "英剧", value: "25" },
            { title: "台剧", value: "26" },
            { title: "其它剧", value: "27" },
            { title: "排行榜", value: "top" },
            { title: "最近更新", value: "new" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "top", title: "排行榜", functionName: "loadTop",
      params: [{ name: "page", title: "页码", type: "page" }]
    },
    {
      id: "loadResource", title: "播放", functionName: "loadResource", type: "stream"
    }
  ],
  search: {
    id: "search-saohuo", title: "搜索", functionName: "search",
    params: [{ name: "page", title: "页码", type: "page" }]
  }
};

var _HOSTS = ["https://shdy5.us", "https://shdy2.com", "https://shdy3.com"];
var _UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function _hosts(params) {
  var list = [];
  var chosen = (params && params.host) ? String(params.host) : "";
  if (chosen) list.push(chosen);
  for (var i = 0; i < _HOSTS.length; i++) {
    if (list.indexOf(_HOSTS[i]) === -1) list.push(_HOSTS[i]);
  }
  return list;
}

function _fix(u, host) {
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return host + u;
  return u;
}

/* 按顺序尝试各域名，返回第一个能拿到非空 HTML 的结果。 */
async function _getHtml(path, params) {
  var hosts = _hosts(params);
  var lastErr = null;
  for (var i = 0; i < hosts.length; i++) {
    try {
      var r = await Widget.http.get(hosts[i] + path, {
        headers: { "User-Agent": _UA, "Referer": "https://www.baidu.com/" }
      });
      if (r && r.data) return { html: String(r.data), host: hosts[i] };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error("骚火影视暂时打不开，请检查网络或更换站点域名" + (lastErr ? "（" + lastErr.message + "）" : ""));
}

/* ul.v_list 卡片：首页、分类、搜索共用。 */
function _parseCards($, host) {
  var out = [];
  var seen = {};
  $("ul.v_list li").each(function () {
    var li = $(this);
    var a = li.find('a[href*="/movie/"]').first();
    if (!a.length) return;
    var m = /\/movie\/(\d+)\.html/.exec(a.attr("href") || "");
    if (!m || seen[m[1]]) return;
    seen[m[1]] = true;
    var img = a.find("img").first();
    var pic = img.attr("data-original") || img.attr("src") || "";
    var title = (a.attr("title") || "").trim() || (img.attr("alt") || "").trim();
    if (!title) return;
    out.push({
      id: m[1],
      type: "url",
      link: host + "/movie/" + m[1] + ".html",
      title: title,
      coverUrl: _fix(pic, host),
      subtitle: li.find(".v_note").text().trim()
    });
  });
  return out;
}

/* text_list 文字列表：排行榜。 */
function _parseTextList($, host) {
  var out = [];
  var seen = {};
  $('[class*="text_list"] li').each(function () {
    var li = $(this);
    var a = li.find('a[href*="/movie/"]').first();
    if (!a.length) return;
    var m = /\/movie\/(\d+)\.html/.exec(a.attr("href") || "");
    if (!m || seen[m[1]]) return;
    seen[m[1]] = true;
    var title = a.text().trim() || (a.attr("title") || "").trim();
    if (!title) return;
    out.push({
      id: m[1],
      type: "url",
      link: host + "/movie/" + m[1] + ".html",
      title: title,
      subtitle: li.find(".v_note").text().trim()
    });
  });
  return out;
}

async function loadLatest(params) {
  var r = await _getHtml("/", params);
  var $ = Widget.html.load(r.html);
  var list = _parseCards($, r.host);
  if (!list.length) throw new Error("最新更新为空，站点可能暂时打不开");
  return list;
}

async function loadCategory(params) {
  var type = (params && params.type) ? String(params.type) : "1";
  var page = Number((params && params.page) || 1) || 1;
  var r;
  if (type === "top") {
    r = await _getHtml("/top.html", params);
    var list = _parseTextList(Widget.html.load(r.html), r.host);
    if (!list.length) throw new Error("排行榜为空，站点可能暂时打不开");
    return list;
  }
  if (type === "new") {
    r = await _getHtml("/new.html", params);
    var newList = _parseCards(Widget.html.load(r.html), r.host);
    if (!newList.length) throw new Error("最近更新为空，站点可能暂时打不开");
    return newList;
  }
  var path = page <= 1
    ? "/list/" + type + ".html"
    : "/list/" + type + "-" + page + ".html";
  r = await _getHtml(path, params);
  var catList = _parseCards(Widget.html.load(r.html), r.host);
  if (!catList.length) throw new Error("该分类下没有内容");
  return catList;
}

async function loadTop(params) {
  var r = await _getHtml("/top.html", params);
  var list = _parseTextList(Widget.html.load(r.html), r.host);
  if (!list.length) throw new Error("排行榜为空，站点可能暂时打不开");
  return list;
}

async function search(params) {
  var keyword = (params && params.keyword) ? String(params.keyword).trim() : "";
  if (!keyword) throw new Error("请输入搜索关键词");
  var r = await _getHtml("/s/" + encodeURIComponent(keyword) + "----------.html", params);
  var list = _parseCards(Widget.html.load(r.html), r.host);
  if (!list.length) throw new Error("没有找到“" + keyword + "”相关内容");
  return list;
}

function _fac(ck, txt) {
  var m = new RegExp(ck + "\\s*[:：]\\s*([^/|<]+)").exec(txt);
  return m ? m[1].trim() : "";
}

async function loadDetail(link) {
  var m = /\/movie\/(\d+)\.html/.exec(link || "");
  if (!m) throw new Error("无法识别的详情链接");
  var vid = m[1];
  var r = await _getHtml("/movie/" + vid + ".html", {});
  var html = r.html;
  var host = r.host;
  if (!html) return [];
  var $ = Widget.html.load(html);
  var name = $("h1.v_title a").text().trim() || $("h1.v_title").text().trim();
  if (!name) return [];

  var pic = "";
  var style = $("[class*='m_background']").attr("style") || "";
  var pm = /url\(["']?([^"')]+)/.exec(style);
  if (pm) pic = pm[1];
  if (!pic) {
    var im = $("[class*='v_info'] img").first();
    pic = im.attr("data-original") || im.attr("src") || "";
  }

  var froms = [];
  $("[class*='from_list'] li").each(function () {
    var t = $(this).text().trim();
    if (t) froms.push(t);
  });

  /* #play_link li 与 .play_list li 可能是同一批节点，去重后取。 */
  var liNodes = [];
  $("#play_link li").each(function () { liNodes.push(this); });
  $("[class*='play_list'] li").each(function () {
    if (liNodes.indexOf(this) === -1) liNodes.push(this);
  });
  var blocks = [];
  liNodes.forEach(function (li) {
    var eps = [];
    $(li).find('a[href*="/play/"]').each(function () {
      var nm = $(this).text().trim() || "播放";
      eps.push(nm + "$" + _fix($(this).attr("href") || "", host));
    });
    if (eps.length) blocks.push(eps.join("#"));
  });
  if (!blocks.length) {
    var eps2 = [];
    $("[class*='play_list'] a[href*='/play/']").each(function () {
      var nm = $(this).text().trim() || "0";
      eps2.push(nm + "$" + _fix($(this).attr("href") || "", host));
    });
    if (eps2.length) blocks.push(eps2.join("#"));
  }
  if (!blocks.length) return [];

  var sources = froms.length ? froms : ["线路1"];
  if (blocks.length === 1 && froms.length > 1) sources = ["线路1"];

  /* 详情页分集常按倒序排列（如 11、10、…、1），全是数字名时按集号升序排。 */
  blocks = blocks.map(function (b) {
    var eps = b.split("#");
    var allNum = eps.every(function (e) { return /^\d+$/.test(e.split("$")[0]); });
    if (!allNum) return b;
    eps.sort(function (x, y) { return Number(x.split("$")[0]) - Number(y.split("$")[0]); });
    return eps.join("#");
  });

  /* 简介：meta description 里 "剧情:" 之后的部分。 */
  var desc = "";
  var md = $('meta[name="description"]').attr("content") || "";
  if (md) {
    var di = md.indexOf("剧情:");
    desc = di >= 0 ? md.slice(di + 3).trim() : md;
  }

  /* 元信息：h1 后的第一个 <p>，如 "大陆 / 2025 / 大陆剧 / 导演:楼健 / 主演:..."。 */
  var director = "", actor = "", remarks = "", year = "", area = "", vodClass = "";
  var metaMatch = /<\/h1>[\s\S]*?<p>([\s\S]*?)<\/p>/i.exec(html);
  if (metaMatch) {
    var txt = metaMatch[1].replace(/<[^>]+>/g, "").replace(/\s*剧情[简繁]?介.*$/, "");
    director = _fac("导演", txt);
    actor = _fac("主演", txt);
    remarks = _fac("状态", txt);
    var segs = txt.split(/[/|]/).map(function (s) { return s.trim(); })
      .filter(function (s) { return s && !/^[\d.]+分$/.test(s); });
    for (var i = 0; i < segs.length; i++) {
      if (/^(19|20)\d{2}$/.test(segs[i])) { year = segs[i]; break; }
    }
    var rest = segs.filter(function (s) {
      return s !== year && s.indexOf("导演") === -1 && s.indexOf("主演") === -1 && s.indexOf("状态") === -1;
    });
    area = rest[0] || "";
    vodClass = rest[1] || "";
  }

  /* 分集：每条播放线路一块，每集的 link 就是播放页地址，播放时 loadResource 再解析。 */
  var episodeItems = [];
  for (var si = 0; si < blocks.length; si++) {
    var eps = blocks[si].split("#");
    for (var ei = 0; ei < eps.length; ei++) {
      var parts = eps[ei].split("$");
      var epName = parts[0] || ("第" + (ei + 1) + "集");
      var epLink = parts.slice(1).join("$");
      if (!epLink) continue;
      episodeItems.push({
        id: "saohuo:" + vid + ":" + si + ":" + ei,
        type: "url",
        title: (sources.length > 1 ? sources[si] + " " : "") + epName,
        episode: /^\d+$/.test(epName) ? Number(epName) : ei + 1,
        link: epLink
      });
    }
  }

  var peoples = [];
  if (director) peoples.push({ id: "director", title: director, role: "导演" });
  actor.split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (a, i) {
    peoples.push({ id: "actor:" + i, title: a, role: "主演" });
  });

  var subtitleParts = [];
  if (area) subtitleParts.push(area);
  if (vodClass) subtitleParts.push(vodClass);
  if (year) subtitleParts.push(year);
  if (remarks) subtitleParts.push(remarks);

  return {
    id: vid,
    type: "url",
    link: link,
    title: name,
    subtitle: subtitleParts.join(" · "),
    coverUrl: _fix(pic, host),
    backdropPath: _fix(pic, host),
    description: desc,
    releaseDate: year,
    genreTitle: vodClass,
    peoples: peoples,
    episodeItems: episodeItems
  };
}

function _grabM3u8(html) {
  if (!html) return "";
  var pats = [
    /(https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/i,
    /["'](https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)["']/i,
    /(?:player_?\w+|url)\s*[:=]\s*["']([^"']+\.m3u8[^"']*)["']/i,
    /var\s+\w+\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = pats[i].exec(html);
    if (m) {
      var u = m[1];
      if (u.indexOf("//") === 0) return "https:" + u;
      if (u.indexOf("http") === 0) return u;
    }
  }
  return "";
}

async function _hhjxResolve(pgsrc, referer) {
  try {
    var r = await Widget.http.get(pgsrc, {
      headers: { "User-Agent": _UA, "Referer": referer }
    });
    var html = r && r.data ? String(r.data) : "";
    var bs = /__HHJX_BOOTSTRAP__=(\{[\s\S]*?\});/.exec(html);
    if (!bs) return "";
    var cfg = JSON.parse(bs[1]);
    var host = /^(https?:\/\/[^/]+)/.exec(pgsrc);
    if (!host) return "";
    var j = await Widget.http.post(host[1] + "/api/parse",
      { url: cfg.url, t: cfg.t, key: cfg.key, client_fallback: false },
      { headers: { "Content-Type": "application/json", "Referer": pgsrc } });
    var d = j && j.data ? j.data : {};
    if (d.ext === "youku") return "";
    return (d.ok || d.code === 200) ? (d.url || "") : "";
  } catch (e) {
    return "";
  }
}

async function loadResource(context) {
  var link = (context && context.link) ? String(context.link) : "";
  if (!link) throw new Error("没有可解析的播放链接");
  var html = "";
  try {
    var r = await Widget.http.get(link, {
      headers: { "User-Agent": _UA, "Referer": "https://www.baidu.com/" }
    });
    html = r && r.data ? String(r.data) : "";
  } catch (e) {
    throw new Error("播放页打不开：" + e.message);
  }
  var play = _grabM3u8(html);
  if (!play) {
    var fr = /<iframe[^>]+src=["']?([^>"'\s]+)/i.exec(html);
    if (fr) {
      var fsrc = _fix(fr[1], link);
      if (fsrc.indexOf(".m3u8") !== -1) {
        play = fsrc;
      } else if (fsrc.indexOf("hhjx.hhplayer.com") !== -1) {
        play = await _hhjxResolve(fsrc, link);
      }
      if (!play) {
        var h2 = "";
        try {
          var r2 = await Widget.http.get(fsrc, {
            headers: { "User-Agent": _UA, "Referer": link }
          });
          h2 = r2 && r2.data ? String(r2.data) : "";
        } catch (e) {}
        if (h2) {
          play = _grabM3u8(h2);
          if (!play) {
            var mm = /["']?(https?:\/\/[^\s"']+\.(?:mp4|mkv|flv)[^\s"']*)["']/.exec(h2);
            if (mm) play = mm[1];
          }
        }
      }
    }
  }
  if (!play || (play.indexOf("http://") === -1 && play.indexOf("https://") === -1)) {
    throw new Error("未能解析到播放地址");
  }
  if (play.indexOf("http") !== 0) {
    var mm2 = /(https?:\/\/[^\s"']+)/.exec(play);
    play = mm2 ? mm2[1] : play;
  }
  var hm = /https?:\/\/([^/]+)/.exec(play);
  return [{
    name: "正片",
    url: play,
    description: "",
    customHeaders: {
      "User-Agent": _UA,
      "Referer": hm ? "https://" + hm[1] + "/" : "https://shdy2.com/"
    },
    playerType: "system"
  }];
}

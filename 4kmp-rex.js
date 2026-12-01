/**
 * 4KMP · Rex 模块（明文版，自己写）
 *
 * 来源：把 LG 聚合配置里的 4KMP（csp_FourKMP）按 Rex 官方文档
 * https://modules.rexnow.app/guide/ 的要求改写成 Rex / Forward 通用 Widget。
 * 规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 *
 * 站点实测（2026-11-28，直连，不用登录、不用付费）：
 *   - 4kmp.com 会重定向到 4k-av.com，站名 4K-AV；中文版在根路径 /，英文版 /en/。
 *   - 列表：/movie/page-N.html（电影）、/tv/page-N.html（剧集）、
 *     /tag/<标签>/page-N.html（分类）、/<年份>/page-N.html（年份）、
 *     搜索 /s?u=关键词。注意一个坑：裸地址（/movie/、/2024/、首页 /）
 *     显示的是末页，必须拼 page-N.html，page-1 是最新一页。
 *   - 详情：/{movie|tv}/{6位数字ID}-{英文slug}/，如
 *     /movie/009353-kung-fu-hustle/；海报 www.4k-av.com + 详情路径 +
 *     poster_nail.jpg；剧集的分集在详情页 #rtlist 里，电影的相关片在
 *     侧栏 #recommlist 里（注意 reletv 的 rtlist 在电影页是空的、靠 JS 填）。
 *   - 播放：详情页内嵌 <video>，<source src="...m3u8"> 直链，形如
 *     https://www.4k-av.com/movie/009353-kung-fu-hustle/1080P/pccsjk.m3u8，
 *     每片一个，token（pccsjk 这段）每片不同，不能拼，必须到详情页取。
 *     站方提示 4K 只给苹果设备，详情页给出的就是该片的分辨率（1080P/720P）。
 *   - 本模块只做电影和剧集，不含站里的 /av/ 成人区。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadLatestMovies（最新电影）、loadLatestTV（最新剧集）、
 *         loadTag（分类）、loadYear（年份）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串；找不到时抛错，不返回 null）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 站点换域名时，在 Rex 的模块设置里改 host（默认 https://4k-av.com）。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http；跨调用不依赖
 * 全局变量留下的状态。
 */

var WidgetMetadata = {
  id: "4kmp.rex",
  title: "4KMP",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "4K-AV（4kmp.com）电影、剧集：最新、分类、年份与搜索，详情页 m3u8 直播",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "站点地址",
      type: "input",
      value: "https://4k-av.com",
      description: "4kmp.com 会跳到这里；域名失效时再改"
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
      id: "loadTag",
      title: "分类",
      functionName: "loadTag",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "tag",
          title: "分类",
          type: "enumeration",
          value: "动作",
          enumOptions: [
            { title: "动作", value: "动作" },
            { title: "喜剧", value: "喜剧" },
            { title: "剧情", value: "剧情" },
            { title: "爱情", value: "爱情" },
            { title: "科幻", value: "科幻" },
            { title: "动画", value: "动画" },
            { title: "惊悚", value: "惊悚" },
            { title: "犯罪", value: "犯罪" },
            { title: "悬疑", value: "悬疑" },
            { title: "奇幻", value: "奇幻" },
            { title: "战争", value: "战争" },
            { title: "冒险", value: "冒险" },
            { title: "历史", value: "历史" },
            { title: "纪录片", value: "纪录片" },
            { title: "音乐", value: "音乐" },
            { title: "家庭", value: "家庭" },
            { title: "西部", value: "西部" },
            { title: "国产", value: "国产" },
            { title: "韩国", value: "韩国" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadYear",
      title: "年份",
      functionName: "loadYear",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "year",
          title: "年份",
          type: "enumeration",
          value: "2026",
          enumOptions: [
            { title: "2026年", value: "2026" },
            { title: "2025年", value: "2025" },
            { title: "2024年", value: "2024" },
            { title: "2023年", value: "2023" },
            { title: "2022年", value: "2022" },
            { title: "2021年", value: "2021" },
            { title: "2020年", value: "2020" },
            { title: "2019年", value: "2019" },
            { title: "2018年", value: "2018" },
            { title: "2017年", value: "2017" },
            { title: "2016年", value: "2016" },
            { title: "2015年", value: "2015" }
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
    id: "search-4kmp",
    title: "搜索 4KMP",
    functionName: "search",
    type: "video"
  }
};

var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var DEFAULT_HOST = "https://4k-av.com";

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

function absUrl(host, u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return host + u;
  return host + "/" + u;
}

async function siteGet(url) {
  var r = await Widget.http.get(url, {
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      "Referer": DEFAULT_HOST + "/"
    }
  });
  // Widget.http.get 会自动解析 JSON：HTML 页面返回字符串。
  var text = typeof r.data === "string" ? r.data : (r.data ? JSON.stringify(r.data) : "");
  return { status: r.statusCode, text: text };
}

function firstMatch(re, s) {
  var m = re.exec(s);
  return m ? m[1] : "";
}

// 解析列表页：每个条目是 <div class="virow"> 里的 <div class="NTMitem">
// （搜索页是 virow search / NTMitem Main，结构相同）。
function parseList(html, host) {
  var items = [];
  // 每 3 个条目包在一个 <div class="virow"> 里，所以按条目本身切。
  var blocks = String(html || "").split('<div class="NTMitem');
  for (var b = 1; b < blocks.length; b++) {
    var blk = blocks[b];
    var href = firstMatch(/<div class="title"><a[^>]*href="([^"]+)"/, blk);
    if (!href) href = firstMatch(/<a[^>]*href="(\/(?:movie|tv)\/[^"]+\/)"/, blk);
    if (!href) continue;
    var title = clean(firstMatch(/<h2>([\s\S]*?)<\/h2>/, blk));
    if (!title) title = clean(firstMatch(/title="([^"]+)"/, blk));
    if (!title) continue;
    var subtitle = clean(firstMatch(/<h3>([\s\S]*?)<\/h3>/, blk));
    var res = clean(firstMatch(/<label title="分辨率"[^>]*>([^<]*)<\/label>/, blk));
    var year = clean(firstMatch(/<label title="年份">([^<]*)<\/label>/, blk));
    var dur = "";
    var shot = blk.match(/<div class="screenshot">([\s\S]*?)<\/div>/);
    if (shot) dur = clean(firstMatch(/<span>([0-9:]+)<\/span>/, shot[1]));
    var tags = [];
    var tagBox = firstMatch(/<div class="tags">([\s\S]*?)<\/div>/, blk);
    if (tagBox) {
      var tm = tagBox.match(/<span>([^<]+)<\/span>/g) || [];
      for (var ti = 0; ti < tm.length; ti++) tags.push(clean(tm[ti]));
    }
    var poster = firstMatch(/<img[^>]*src="([^"]+poster_nail\.jpg)"/, blk);
    if (!poster) poster = firstMatch(/<img[^>]*src="([^"]+screenshot\.jpg)"/, blk);
    var desc = clean(firstMatch(/<p class="cnline">([\s\S]*?)<\/p>/, blk));
    var mediaType = href.indexOf("/tv/") === 0 ? "tv" : "movie";
    var subParts = [];
    if (subtitle) subParts.push(subtitle);
    if (res) subParts.push(res);
    if (dur) subParts.push(dur);
    if (year) subParts.push(year);
    if (tags.length) subParts.push(tags.join(" / "));
    var item = {
      id: href,
      type: "url",
      mediaType: mediaType,
      title: title,
      subtitle: subParts.join(" · "),
      posterPath: poster || "",
      backdropPath: poster || "",
      coverUrl: poster || "",
      releaseDate: year || "",
      description: (subtitle ? subtitle + "。 " : "") + (desc || title),
      link: href
    };
    items.push(item);
  }
  return items;
}

async function loadList(url, host) {
  var r = await siteGet(url);
  if (r.status && r.status !== 200) throw new Error("4KMP 请求失败，状态码 " + r.status);
  return parseList(r.text, host);
}

async function loadLatestMovies(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  return loadList(host + "/movie/page-" + page + ".html", host);
}

async function loadLatestTV(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  return loadList(host + "/tv/page-" + page + ".html", host);
}

async function loadTag(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  var tag = String(params.tag || "动作");
  return loadList(host + "/tag/" + encodeURIComponent(tag) + "/page-" + page + ".html", host);
}

async function loadYear(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  var year = String(params.year || "2026");
  return loadList(host + "/" + year + "/page-" + page + ".html", host);
}

async function search(params) {
  params = params || {};
  var host = hostOf(params);
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var q = encodeURIComponent(keyword).replace(/%20/g, "+");
  return loadList(host + "/s?u=" + q, host);
}

// 解析 #MainContent_reletv 相关区：电影是 RTMitem（h2 标题 + 海报），
// 剧集是 screenshot（title 属性就是“剧名 第X季第Y集”，span 是 S01E01）。
function parseRelated(html, host, selfLink) {
  var rel = [];
  // 相关区有两处：剧集的分集在 #MainContent_reletv > #rtlist 里，
  // 电影的相关片在侧栏 #recommlist 里（reletv 的 rtlist 在静态 HTML 里是空的，
  // 由 JS 运行时填，抓不到）。两处拼在一起解析。
  var sec = "";
  sec += firstMatch(/<div id="MainContent_reletv"[\s\S]*?<ul id="rtlist">([\s\S]*?)<\/ul>/, html);
  var rec = html.match(/<ul id="recommlist"[^>]*>([\s\S]*?)<\/ul>/);
  if (rec) sec += rec[1];
  if (!sec) return rel;
  var seen = {};
  if (selfLink) seen[selfLink] = true;
  var links = sec.match(/<a[^>]*href="(\/(?:movie|tv)\/[^"]+\/)"[^>]*>/g) || [];
  for (var i = 0; i < links.length; i++) {
    var href = firstMatch(/href="([^"]+)"/, links[i]);
    if (!href || seen[href]) continue;
    seen[href] = true;
    var titleAttr = clean(firstMatch(/title="([^"]*)"/, links[i]));
    rel.push({ href: href, titleAttr: titleAttr });
  }
  // 补标题和海报：按 href 在相关区里找对应的 h2 / img。
  var out = [];
  for (var j = 0; j < rel.length; j++) {
    var r = rel[j];
    var esc = r.href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var h2 = firstMatch(new RegExp('<a[^>]*href="' + esc + '"[^>]*>\\s*<h2>([\\s\\S]*?)<\\/h2>'), sec);
    var poster = "";
    var pm = sec.match(new RegExp('<a[^>]*href="' + esc + '"[^>]*>[\\s\\S]*?<img[^>]*src="([^"]+)"'));
    if (pm) poster = pm[1];
    var label = firstMatch(new RegExp('<a[^>]*href="' + esc + '"[^>]*>[\\s\\S]*?<span>([^<]*)<\\/span>'), sec);
    var title = clean(h2) || r.titleAttr || r.href;
    // 剧集 title 属性形如“猎罪图鉴 第1季第1集”，直接用；电影用 h2。
    out.push({
      id: r.href,
      type: "url",
      mediaType: r.href.indexOf("/tv/") === 0 ? "tv" : "movie",
      title: title,
      subtitle: clean(label),
      posterPath: poster || "",
      backdropPath: poster || "",
      coverUrl: poster || "",
      link: r.href
    });
  }
  return out;
}

async function loadDetail(link) {
  var rawLink = String(link || "").trim();
  if (!rawLink) throw new Error("无法识别的详情链接");
  var host = DEFAULT_HOST;
  var path = rawLink;
  if (/^https?:\/\//i.test(rawLink)) {
    var m = /^https?:\/\/[^\/]+(\/.*)$/.exec(rawLink);
    path = m ? m[1] : rawLink;
    var hm = /^https?:\/\/([^\/]+)/.exec(rawLink);
    if (hm) host = "https://" + hm[1];
  }
  if (path.indexOf("/movie/") !== 0 && path.indexOf("/tv/") !== 0) {
    throw new Error("无法识别的详情链接");
  }
  var url = host + path;
  var r = await siteGet(url);
  if (r.status && r.status !== 200) throw new Error("4KMP 请求失败，状态码 " + r.status);
  var html = r.text;
  var title = clean(firstMatch(/<h1[^>]*>([\s\S]*?)<\/h1>/, html));
  if (!title) throw new Error("详情页没有找到标题，可能站点改版或链接失效");
  var res = clean(firstMatch(/<span>分辨率:\s*([^<]*)<\/span>/, html));
  var dur = clean(firstMatch(/<span>片长:\s*([^<]*)<\/span>/, html));
  var year = clean(firstMatch(/年份:\s*<a[^>]*>([^<]*)<\/a>/, html));
  var tags = [];
  var tagBox = firstMatch(/<div id="MainContent_tags"[^>]*>([\s\S]*?)<\/div>/, html);
  if (tagBox) {
    var tm = tagBox.match(/<a[^>]*>([^<]+)<\/a>/g) || [];
    for (var ti = 0; ti < tm.length; ti++) tags.push(clean(tm[ti]));
  }
  var descParts = [];
  var dm = html.match(/<p class="cnline">([\s\S]*?)<\/p>/g) || [];
  for (var di = 0; di < dm.length; di++) {
    var line = clean(dm[di]);
    if (line) descParts.push(line);
  }
  var poster = firstMatch(/<img[^>]*src="([^"]+poster_nail\.jpg)"/, html);
  if (!poster) poster = "https://www.4k-av.com" + path + "poster_nail.jpg";
  var lines = [];
  if (res) lines.push("分辨率：" + res);
  if (dur) lines.push("片长：" + dur);
  if (year) lines.push("年份：" + year);
  if (tags.length) lines.push("分类：" + tags.join("、"));
  if (descParts.length) lines.push("简介：" + descParts.join(""));
  var item = {
    id: path,
    type: "url",
    mediaType: path.indexOf("/tv/") === 0 ? "tv" : "movie",
    title: title,
    subtitle: [res, dur, year].filter(function (x) { return !!x; }).join(" · "),
    posterPath: poster,
    backdropPath: poster,
    coverUrl: poster,
    releaseDate: year || "",
    description: lines.join("\n"),
    link: path
  };
  item.genreItems = tags.map(function (t) { return { id: t, title: t }; });
  var rel = parseRelated(html, host, path);
  if (rel.length) item.relatedItems = rel;
  return item;
}

async function loadResource(params) {
  params = params || {};
  var rawLink = String(params.link || params.id || "").trim();
  if (!rawLink) return [];
  var host = DEFAULT_HOST;
  var path = rawLink;
  if (/^https?:\/\//i.test(rawLink)) {
    var m = /^https?:\/\/[^\/]+(\/.*)$/.exec(rawLink);
    path = m ? m[1] : rawLink;
    var hm = /^https?:\/\/([^\/]+)/.exec(rawLink);
    if (hm) host = "https://" + hm[1];
  }
  if (path.indexOf("/movie/") !== 0 && path.indexOf("/tv/") !== 0) return [];
  var url = host + path;
  var r = await siteGet(url);
  if (r.status && r.status !== 200) return [];
  var html = r.text;
  // 详情页里唯一的 <source src="...m3u8"> 就是正片直链。
  var m3u8 = firstMatch(/<source[^>]*src="([^"]+\.m3u8[^"]*)"/, html);
  if (!m3u8) m3u8 = firstMatch(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/, html);
  if (!m3u8) return [];
  var quality = "";
  var qm = /\/(\d{3,4}P|4K[^\/]*)\//.exec(m3u8);
  if (qm) quality = qm[1];
  return [{
    name: "正片" + (quality ? " · " + quality : ""),
    description: "4KMP 详情页 m3u8 直链",
    url: m3u8,
    customHeaders: { "User-Agent": UA, "Referer": url },
    playerType: "app"
  }];
}

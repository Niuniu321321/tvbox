/**
 * 可可影视 · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox Python 爬虫「可可影视.py」（clun.top 的 kkys.py，
 * getName "可可影视"，站 https://www.kkys20.com）按 Rex 官方文档
 * https://modules.rexnow.app/guide/ 的要求改写成 Rex / Forward 通用 Widget。
 * 规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 * 注意：配置里原先给的 FGBLH/HKL 仓库地址已经 404（仓库不存在），
 * 这里用的是同站的 clun.top 版爬虫，接口与站结构逐项实测一致。
 *
 * 站点实测（2026-11-28，直连，不用登录、不用付费）：
 *   - 首页：GET /，条目 <div class="module-item"> 里的 <a class="v-item">
 *     → /detail/{数字ID}.html；标题在没有 style 属性的那个
 *     <div class="v-item-title"> 里（带 style 的是水印文案）；
 *     海报是 img 的 data-original，第一张是占位图 logo_placeholder，
 *     取第一张非占位的，相对路径拼图片站 https://vres.esadj.com。
 *   - 分类：GET /show/{tid}-{类型}-{地区}-{语言}-{年份}-{排序}-{页}.html，
 *     tid：1 电影 / 2 连续剧 / 3 动漫 / 4 综艺 / 6 短剧；
 *     排序 1 综合 / 2 最新 / 3 最热 / 4 评分；有 "page-item-next" 才有下一页。
 *     带筛选的实测地址也通（如 动作/中国大陆/国语/2026/最新，返回 2 条）。
 *   - 搜索：两步，先 GET /search?k=关键词 取隐藏字段 t 的值，
 *     再 GET /search?k=关键词&t={t}，结果在 a.search-result-item 里。
 *   - 详情：GET /detail/{id}.html；标题在 .detail-title 里，strong 奇数位
 *     是水印、偶数位是真标题；导演/演员/首映/备注在 .detail-info-row 里；
 *     标签在 a.detail-tags-item（[年份, 地区, 类型...]）；
 *     线路名在 .source-item-label，选集在 .episode-list 里，
 *     两者按顺序一一对应；名字含 "4k" 的线路按爬虫原样排除。
 *   - 播放：GET /play/{vid}-{sid}-{nid}.html，页内 playSource 的 src
 *     就是 m3u8 直链（带签名的裸 IP CDN 地址，每次现取，302 后返回
 *     真实 #EXTM3U 播放列表，已验证）；取不到时返回空，不猜地址。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadHome（首页推荐）、loadCategory（分类 + 类型/地区/语言/
 *         年份/排序筛选）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串；找不到时抛错，不返回 null）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的
 *      Gitee 再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 站点换域名时，在 Rex 的模块设置里改 host（默认 https://www.kkys20.com）。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http；跨调用不依赖
 * 全局变量留下的状态。
 */

var WidgetMetadata = {
  id: "keke.rex",
  title: "可可影视",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "可可影视（kkys20.com）：电影、连续剧、动漫、综艺、短剧，首页、分类筛选、搜索，详情页 m3u8 直链",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "站点地址",
      type: "input",
      value: "https://www.kkys20.com",
      description: "域名失效时再改"
    },
    {
      name: "imageHost",
      title: "图片站地址",
      type: "input",
      value: "https://vres.esadj.com",
      description: "海报相对路径拼到这里"
    }
  ],
  modules: [
    {
      id: "loadHome",
      title: "首页推荐",
      functionName: "loadHome",
      type: "video",
      cacheDuration: 1800,
      params: []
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
            { title: "动漫", value: "3" },
            { title: "综艺", value: "4" },
            { title: "短剧", value: "6" }
          ]
        },
        {
          name: "type",
          title: "类型",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "剧情", value: "剧情" },
            { title: "喜剧", value: "喜剧" },
            { title: "动作", value: "动作" },
            { title: "爱情", value: "爱情" },
            { title: "恐怖", value: "恐怖" },
            { title: "惊悚", value: "惊悚" },
            { title: "犯罪", value: "犯罪" },
            { title: "科幻", value: "科幻" },
            { title: "悬疑", value: "悬疑" },
            { title: "奇幻", value: "奇幻" },
            { title: "冒险", value: "冒险" },
            { title: "战争", value: "战争" },
            { title: "历史", value: "历史" },
            { title: "古装", value: "古装" },
            { title: "家庭", value: "家庭" },
            { title: "武侠", value: "武侠" },
            { title: "动画", value: "动画" },
            { title: "儿童", value: "儿童" },
            { title: "美剧", value: "美剧" },
            { title: "韩剧", value: "韩剧" },
            { title: "都市", value: "都市" },
            { title: "搞笑", value: "搞笑" },
            { title: "热血", value: "热血" },
            { title: "校园", value: "校园" },
            { title: "纪录", value: "纪录" },
            { title: "真人秀", value: "真人秀" },
            { title: "脱口秀", value: "脱口秀" },
            { title: "动态漫画", value: "动态漫画" }
          ]
        },
        {
          name: "area",
          title: "地区",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "大陆", value: "中国大陆" },
            { title: "香港", value: "中国香港" },
            { title: "台湾", value: "中国台湾" },
            { title: "美国", value: "美国" },
            { title: "日本", value: "日本" },
            { title: "韩国", value: "韩国" },
            { title: "英国", value: "英国" },
            { title: "法国", value: "法国" },
            { title: "德国", value: "德国" },
            { title: "印度", value: "印度" },
            { title: "泰国", value: "泰国" },
            { title: "其他", value: "其他" }
          ]
        },
        {
          name: "lang",
          title: "语言",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "国语", value: "国语" },
            { title: "粤语", value: "粤语" },
            { title: "英语", value: "英语" },
            { title: "日语", value: "日语" },
            { title: "韩语", value: "韩语" },
            { title: "法语", value: "法语" },
            { title: "其他", value: "其他" }
          ]
        },
        {
          name: "year",
          title: "年份",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "2026", value: "2026" },
            { title: "2025", value: "2025" },
            { title: "2024", value: "2024" },
            { title: "2023", value: "2023" },
            { title: "2022", value: "2022" },
            { title: "2021", value: "2021" },
            { title: "2020", value: "2020" },
            { title: "10年代", value: "2010_2019" },
            { title: "00年代", value: "2000_2009" },
            { title: "90年代", value: "1990_1999" },
            { title: "80年代", value: "1980_1989" },
            { title: "更早", value: "0_1979" }
          ]
        },
        {
          name: "sort",
          title: "排序",
          type: "enumeration",
          value: "3",
          enumOptions: [
            { title: "综合", value: "1" },
            { title: "最新", value: "2" },
            { title: "最热", value: "3" },
            { title: "评分", value: "4" }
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
    id: "search-keke",
    title: "搜索可可影视",
    functionName: "search",
    type: "video"
  }
};

var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
var DEFAULT_HOST = "https://www.kkys20.com";
var DEFAULT_IMAGE_HOST = "https://vres.esadj.com";

function hostOf(params) {
  var h = (params && params.host) || DEFAULT_HOST;
  h = String(h).replace(/\/+$/, "");
  return h || DEFAULT_HOST;
}

function imageHostOf(params) {
  var h = (params && params.imageHost) || DEFAULT_IMAGE_HOST;
  h = String(h).replace(/\/+$/, "");
  return h || DEFAULT_IMAGE_HOST;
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

function absUrl(host, u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return host + u;
  return host + "/" + u;
}

// 海报：占位图不要；相对路径拼图片站；// 开头补 https。
function picOf(imageHost, u) {
  u = String(u || "").trim();
  if (!u || u.toLowerCase().indexOf("logo_placeholder") !== -1) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === "/") return imageHost + u;
  return imageHost + "/" + u;
}

async function siteGet(url, host) {
  var r = await Widget.http.get(url, {
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      "Referer": (host || DEFAULT_HOST) + "/"
    }
  });
  // Widget.http.get 会自动解析 JSON：HTML 页面返回字符串。
  var text = typeof r.data === "string" ? r.data : (r.data ? JSON.stringify(r.data) : "");
  return { status: r.statusCode, text: text };
}

// 解析列表页：每个条目是 <div class="module-item"> 里的 <a class="v-item">。
function parseList(html, host, imageHost, mediaType) {
  var items = [];
  var blocks = String(html || "").split('<div class="module-item">');
  for (var b = 1; b < blocks.length; b++) {
    var blk = blocks[b];
    var href = firstMatch(/<a[^>]*href="(\/detail\/\d+\.html)"/, blk);
    if (!href) continue;
    // 标题：三个 .v-item-title 里只有中间那个没有 style 属性（两边是水印）。
    var title = clean(firstMatch(/<div class="v-item-title">([^<]*)<\/div>/, blk));
    if (!title) continue;
    // 海报：取第一个非占位的 data-original。
    var pic = "";
    var pm = blk.match(/data-original="([^"]+)"/g) || [];
    for (var pi = 0; pi < pm.length; pi++) {
      var cand = firstMatch(/data-original="([^"]+)"/, pm[pi]);
      if (cand && cand.toLowerCase().indexOf("logo_placeholder") === -1) { pic = cand; break; }
    }
    var poster = picOf(imageHost, pic);
    var remarks = clean(firstMatch(/<div class="v-item-bottom"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/, blk));
    var score = clean(firstMatch(/<div class="v-item-top-left"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/, blk));
    var subParts = [];
    if (remarks) subParts.push(remarks);
    if (score) subParts.push(score);
    var vid = firstMatch(/\/detail\/(\d+)\.html/, href);
    items.push({
      id: "keke:" + vid,
      type: "url",
      mediaType: mediaType || "movie",
      title: title,
      subtitle: subParts.join(" · "),
      posterPath: poster,
      backdropPath: poster,
      coverUrl: poster,
      releaseDate: "",
      description: title + (remarks ? "（" + remarks + "）" : ""),
      link: href
    });
  }
  return items;
}

async function loadHome(params) {
  params = params || {};
  var host = hostOf(params);
  var imageHost = imageHostOf(params);
  var r = await siteGet(host + "/", host);
  if (r.status && r.status !== 200) throw new Error("可可影视请求失败，状态码 " + r.status);
  return parseList(r.text, host, imageHost, "movie");
}

async function loadCategory(params) {
  params = params || {};
  var host = hostOf(params);
  var imageHost = imageHostOf(params);
  var page = pageOf(params);
  var tid = String(params.tid || "1");
  var type = params.type ? encodeURIComponent(String(params.type)) : "";
  var area = params.area ? encodeURIComponent(String(params.area)) : "";
  var lang = params.lang ? encodeURIComponent(String(params.lang)) : "";
  var year = params.year ? encodeURIComponent(String(params.year)) : "";
  var sort = String(params.sort || "3");
  var url = host + "/show/" + tid + "-" + type + "-" + area + "-" + lang + "-" + year + "-" + sort + "-" + page + ".html";
  var r = await siteGet(url, host);
  if (r.status && r.status !== 200) throw new Error("可可影视请求失败，状态码 " + r.status);
  return parseList(r.text, host, imageHost, tid === "1" ? "movie" : "tv");
}

async function search(params) {
  params = params || {};
  var host = hostOf(params);
  var imageHost = imageHostOf(params);
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var k = encodeURIComponent(keyword);
  // 第一步：取隐藏字段 t。
  var r1 = await siteGet(host + "/search?k=" + k, host);
  if (r1.status && r1.status !== 200) throw new Error("可可影视请求失败，状态码 " + r1.status);
  var t = firstMatch(/name="t"\s+value="([^"]+)"/, r1.text);
  if (!t) return [];
  // 第二步：带 t 查结果。
  var r2 = await siteGet(host + "/search?k=" + k + "&t=" + encodeURIComponent(t), host);
  if (r2.status && r2.status !== 200) throw new Error("可可影视请求失败，状态码 " + r2.status);
  var items = [];
  var seen = {};
  // 结果项是 <a class="search-result-item">（不是 div），整块用正则取，
  // 块内没有嵌套的 <a>。
  var am = String(r2.text || "").match(/<a[^>]*href="(\/detail\/\d+\.html)"[^>]*class="search-result-item"[^>]*>([\s\S]*?)<\/a>/g) || [];
  for (var b = 0; b < am.length; b++) {
    var blk = am[b];
    var href = firstMatch(/href="([^"]+)"/, blk);
    if (!href) continue;
    var vid = firstMatch(/\/detail\/(\d+)\.html/, href);
    if (!vid || seen[vid]) continue;
    seen[vid] = true;
    var title = clean(firstMatch(/class="title"[^>]*>([^<]*)</, blk));
    if (!title) continue;
    var typeName = clean(firstMatch(/search-result-item-header[^>]*>[\s\S]*?<div>([^<]*)<\/div>/, blk));
    var pic = "";
    var pm = blk.match(/data-original="([^"]+)"/g) || [];
    for (var pi = 0; pi < pm.length; pi++) {
      var cand = firstMatch(/data-original="([^"]+)"/, pm[pi]);
      if (cand && cand.toLowerCase().indexOf("logo_placeholder") === -1) { pic = cand; break; }
    }
    var poster = picOf(imageHost, pic);
    items.push({
      id: "keke:" + vid,
      type: "url",
      mediaType: typeName === "电影" ? "movie" : "tv",
      title: title,
      subtitle: typeName || "",
      posterPath: poster,
      backdropPath: poster,
      coverUrl: poster,
      releaseDate: "",
      description: title,
      link: href
    });
  }
  return items;
}

// 解析详情页里的线路：线路名按顺序取，选集按顺序取，两者一一对应。
// 名字含 4k 的线路按爬虫原样排除。
function parsePlayLines(html) {
  var labels = [];
  var lm = html.match(/class="source-item-label"[^>]*>([^<]*)</g) || [];
  for (var i = 0; i < lm.length; i++) labels.push(clean(firstMatch(/>([^<]*)</, lm[i])));
  var lists = [];
  var em = html.match(/<div class="episode-list"[^>]*>([\s\S]*?)<\/div>/g) || [];
  for (var j = 0; j < em.length; j++) {
    var eps = [];
    var am = em[j].match(/<a[^>]*href="(\/play\/[^"]+)"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/g) || [];
    for (var k = 0; k < am.length; k++) {
      var href = firstMatch(/href="([^"]+)"/, am[k]);
      var label = clean(firstMatch(/<span>([^<]*)<\/span>/, am[k]));
      if (href) eps.push({ href: href, label: label || "播放" });
    }
    if (eps.length) lists.push(eps);
  }
  var lines = [];
  for (var n = 0; n < lists.length; n++) {
    var name = labels[n] || ("线路" + (n + 1));
    if (name.toLowerCase().indexOf("4k") !== -1) continue;
    lines.push({ name: name, eps: lists[n] });
  }
  return lines;
}

function isQualityLabel(label) {
  return /^(1080P|720P|4K|HD|HD中字|HD国语|TC超清版|超清|正片|全\d+集)$/i.test(String(label || "").trim());
}

async function loadDetail(link) {
  var rawLink = String(link || "").trim();
  if (!rawLink) throw new Error("无法识别的详情链接");
  var vid = "";
  var m = /\/detail\/(\d+)\.html/.exec(rawLink);
  if (m) vid = m[1];
  else {
    var km = /^keke:(\d+)$/.exec(rawLink);
    if (km) vid = km[1];
  }
  if (!vid) throw new Error("无法识别的详情链接");
  var host = DEFAULT_HOST;
  var imageHost = DEFAULT_IMAGE_HOST;
  var url = host + "/detail/" + vid + ".html";
  var r = await siteGet(url, host);
  if (r.status && r.status !== 200) throw new Error("可可影视请求失败，状态码 " + r.status);
  var html = r.text;
  // 标题：.detail-title 里的 strong，奇数位是水印、偶数位是真标题。
  var title = "";
  var titleBox = firstMatch(/<div class="detail-title"[^>]*>([\s\S]*?)<\/div>/, html);
  if (titleBox) {
    var strongs = titleBox.match(/<strong>([^<]*)<\/strong>/g) || [];
    for (var si = 1; si < strongs.length; si += 2) {
      var cand = clean(firstMatch(/<strong>([^<]*)<\/strong>/, strongs[si]));
      if (cand) { title = cand; break; }
    }
  }
  if (!title) {
    var pageTitle = clean(firstMatch(/<title>([^<]*)<\/title>/, html));
    title = pageTitle.replace(/-高清免费在线观看-可可影视$/, "").replace(/-可可影视$/, "");
  }
  if (!title) throw new Error("详情页没有找到标题，可能站点改版或链接失效");
  var pic = "";
  var picBox = firstMatch(/<div class="detail-pic"[^>]*>([\s\S]*?)<\/div>/, html);
  var pm = (picBox || html).match(/data-original="([^"]+)"/g) || [];
  for (var pi = 0; pi < pm.length; pi++) {
    var candPic = firstMatch(/data-original="([^"]+)"/, pm[pi]);
    if (candPic && candPic.toLowerCase().indexOf("logo_placeholder") === -1) { pic = candPic; break; }
  }
  var poster = picOf(imageHost, pic);
  var desc = clean(firstMatch(/<div class="detail-desc"[^>]*>([\s\S]*?)<\/div>/, html));
  // 信息行：导演 / 演员 / 首映 / 备注。
  var rows = {};
  var rm = html.match(/detail-info-row-side[^>]*>([^<]*)<[\s\S]*?detail-info-row-main[^>]*>([\s\S]*?)<\/div>/g) || [];
  for (var ri = 0; ri < rm.length; ri++) {
    var key = clean(firstMatch(/detail-info-row-side[^>]*>([^<]*)</, rm[ri])).replace(/[:：]$/, "");
    var val = clean(firstMatch(/detail-info-row-main[^>]*>([\s\S]*?)<\/div>/, rm[ri]));
    if (key && val) rows[key] = val;
  }
  var year = "";
  var ym = rows["首映"] ? /((?:19|20)\d{2})/.exec(rows["首映"]) : null;
  if (ym) year = ym[1];
  var tags = [];
  var tm = html.match(/class="detail-tags-item"[^>]*>([^<]*)</g) || [];
  for (var ti = 0; ti < tm.length; ti++) {
    var t = clean(firstMatch(/>([^<]*)</, tm[ti]));
    if (t) tags.push(t);
  }
  if (!year && tags.length) {
    var tym = /((?:19|20)\d{2})/.exec(tags[0]);
    if (tym) year = tym[1];
  }
  var area = tags.length > 1 ? tags[1] : "";
  var typeNames = tags.length > 2 ? tags.slice(2) : [];
  var lines = parsePlayLines(html);
  if (!lines.length) throw new Error("详情页没有找到可播放的线路");
  var totalEps = 0;
  var maxPerLine = 0;
  for (var li = 0; li < lines.length; li++) {
    totalEps += lines[li].eps.length;
    if (lines[li].eps.length > maxPerLine) maxPerLine = lines[li].eps.length;
  }
  // 单线路只有 1 集且备注不是“更新至/多集”的当电影，否则当剧集。
  var mediaType = "movie";
  var remarks0 = rows["备注"] || "";
  if (maxPerLine > 1 || /更新至|全[2-9]\d*集|共\d+集/.test(remarks0)) mediaType = "tv";
  var descLines = [];
  if (rows["导演"]) descLines.push("导演：" + rows["导演"]);
  if (rows["演员"]) descLines.push("演员：" + rows["演员"]);
  if (year) descLines.push("年份：" + year);
  if (area) descLines.push("地区：" + area);
  if (typeNames.length) descLines.push("类型：" + typeNames.join(" / "));
  if (rows["备注"]) descLines.push("备注：" + rows["备注"]);
  if (desc) descLines.push("简介：" + desc);
  var item = {
    id: "keke:" + vid,
    type: "url",
    mediaType: mediaType,
    title: title,
    subtitle: [year, area, typeNames.join(" / "), rows["备注"] || ""].filter(function (x) { return !!x; }).join(" · "),
    posterPath: poster,
    backdropPath: poster,
    coverUrl: poster,
    releaseDate: year || "",
    description: descLines.join("\n"),
    link: "/detail/" + vid + ".html"
  };
  var peoples = [];
  if (rows["导演"]) peoples.push({ id: rows["导演"], title: rows["导演"], role: "导演" });
  if (rows["演员"]) {
    var actors = rows["演员"].split("/").map(function (a) { return a.trim(); }).filter(function (a) { return !!a; });
    for (var ai = 0; ai < actors.length; ai++) peoples.push({ id: actors[ai], title: actors[ai], role: "演员" });
  }
  if (peoples.length) item.peoples = peoples;
  if (typeNames.length) item.genreItems = typeNames.map(function (t) { return { id: t, title: t }; });
  var episodeItems = [];
  for (var ei = 0; ei < lines.length; ei++) {
    var line = lines[ei];
    for (var ej = 0; ej < line.eps.length; ej++) {
      var ep = line.eps[ej];
      var epTitle = ep.label;
      var epSub = line.name;
      if (isQualityLabel(ep.label)) { epTitle = line.name; epSub = ep.label; }
      episodeItems.push({
        id: ep.href,
        type: "url",
        mediaType: mediaType,
        title: epTitle,
        subtitle: epSub,
        posterPath: poster,
        backdropPath: poster,
        coverUrl: poster,
        link: ep.href
      });
    }
  }
  if (episodeItems.length) item.episodeItems = episodeItems;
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
  if (path.indexOf("/play/") !== 0) return [];
  var url = host + path;
  var r;
  try {
    r = await siteGet(url, host);
  } catch (e) {
    return [];
  }
  if (r.status && r.status !== 200) return [];
  var html = r.text;
  // 播放页内嵌的 playSource src 就是 m3u8 直链；其次找裸 m3u8 / mp4。
  var play = firstMatch(/playSource\s*=\s*\{[^}]*?src:\s*"([^"]+)"/, html);
  if (!play) play = firstMatch(/(https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/, html);
  if (!play) play = firstMatch(/(https?:\/\/[^\s"'<>]+\.(?:mp4|flv|mkv|webm)[^\s"'<>]*)/, html);
  if (!play) return [];
  play = play.replace(/&amp;/g, "&");
  return [{
    name: "正片",
    description: "可可影视播放页直链（现取现播）",
    url: play,
    customHeaders: { "User-Agent": UA, "Referer": host + "/" },
    playerType: "app"
  }];
}

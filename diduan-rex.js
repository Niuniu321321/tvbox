/**
 * 低端影视 · Rex 模块（明文版，自己写）
 *
 * 来源：TVBox 聚合配置里的「低端影视」py 源。原 py 文件地址已失效：
 * FGBLH/HKL 仓库改名/清空后，ghfast / raw.githubusercontent / jsDelivr
 * 全是 404，web.archive 也没有存档，所以这份模块是按同一数据源的公开
 * 实现（jiusanzhou/tvbox sites/ddys/spider.js，T3 JS 版）+ 官方静态镜像
 * 的实测数据写的，数据源相同，字段一一对应。
 *
 * 数据源：低端影视官方静态离线镜像 https://ddys.lat/data/（不用登录、不用
 * 签名、无 Referer 限制）：
 *   - /data/manifest.json  -> {totalMovies, chunkSize, totalChunks, generated}
 *   - /data/list.json      -> [{id, ti, yr, rt, rg, tp}] 6012 条，id 倒序（越大越新）
 *   - /data/search.json    -> [{id, t, y, r, v}] 全量搜索索引
 *   - /data/id-map.json    -> {id: chunkNum}
 *   - /data/movies-N.json  -> [{id, ti, te, sl, yr, rt, rg, tp, tn, dr, ac,
 *                              in, ge, dl, ol, ua}]，每 chunk 500 条
 *   - 播放地址在详情的 ol[] 里：单集 ol[].u 就是 m3u8 直链；剧集 ol[].u 是
 *     "第01集$URL#第02集$URL#..."，每条 ol 是一条播放线路（播放源 1/2/3…）。
 *     dl[] 是网盘下载链接，播不了，模块里不展示。
 *
 * 实测（2026-11-28，直连）：
 *   - manifest / list / search / id-map / movies-1 / movies-13 全部 200，
 *     6012 部，分类只有 movie / series / anime / variety 四种（没有纪录片）。
 *   - 快照生成时间是 2026-08-15，数据滞后约三个半月，但 2026 年的新片也在内。
 *   - 播放链接大多已失效：抽测 46 条 m3u8 只有 5 条返回 200，活着的基本是
 *     hn.bfvvs.com 和 vv.jisuzyv.com 两家，v.lzcdn* / v.cdnlz* /
 *     v.fengbao* 等全是 404（CDN 链接会过期）。模块如实返回各线路，不做
 *     存活过滤——播不播得通以 Rex 里实际为准。
 *   - 主站 ddys.app 有图形验证码（ddys-protect），Rex 里过不去；
 *     ddys.io 的官方 API 从大陆 IP 不通，所以只能用这个静态镜像。
 *   - 镜像不含封面图 URL，卡片没有海报。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadLatest（最新）、loadCategory（分类：电影/剧集/动漫/综艺）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 "diduan:<id>" 字符串；找不到时抛错，不返回 null）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"）
 *   剧集的分集放在详情的 relatedItems 里，链接形如 "diduan:<id>:第01集"。
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 镜像换域名时，在 Rex 的模块设置里改 host（默认 https://ddys.lat）。
 *      注意：loadDetail 只收链接字符串，链接里没有域名，所以详情固定走
 *      默认镜像地址；列表/搜索/播放会用设置里的地址。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http；跨调用不依赖
 * 全局变量留下的状态。list/search/id-map 用 Widget.storage 做 15 分钟缓存，
 * 缓存读写失败时自动改成每次现取。
 */

var WidgetMetadata = {
  id: "diduan.rex",
  title: "低端影视",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "低端影视 ddys.lat 静态镜像：最新、分类、搜索，m3u8 直链播放",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "镜像地址",
      type: "input",
      value: "https://ddys.lat",
      description: "低端影视官方静态镜像；域名失效时再改"
    }
  ],
  modules: [
    {
      id: "loadLatest",
      title: "最新",
      functionName: "loadLatest",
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
          name: "type",
          title: "分类",
          type: "enumeration",
          value: "movie",
          enumOptions: [
            { title: "电影", value: "movie" },
            { title: "剧集", value: "series" },
            { title: "动漫", value: "anime" },
            { title: "综艺", value: "variety" }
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
    id: "search-diduan",
    title: "搜索低端影视",
    functionName: "search",
    type: "video"
  }
};

var UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
var DEFAULT_HOST = "https://ddys.lat";
var PAGE_SIZE = 24;
var CACHE_TTL_MS = 15 * 60 * 1000;
var MEDIA_TYPE = { movie: "movie", series: "tv", anime: "movie", variety: "tv" };
var TYPE_NAME = { movie: "电影", series: "剧集", anime: "动漫", variety: "综艺" };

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
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#8217;/g, "'");
  s = s.replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(Number(n)); });
  s = s.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
  return s;
}

function cacheGet(key) {
  try {
    var raw = Widget.storage.get(key);
    if (!raw) return null;
    var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || !obj.at || !obj.data) return null;
    if (Date.now() - obj.at > CACHE_TTL_MS) return null;
    return obj.data;
  } catch (e) {
    return null;
  }
}

function cacheSet(key, data) {
  try {
    Widget.storage.set(key, JSON.stringify({ at: Date.now(), data: data }));
  } catch (e) {
    // 存不下就不缓存，下次现取。
  }
}

// Widget.http.get 会自动解析 JSON：JSON 接口返回对象，纯文本返回字符串。
async function fetchJson(url) {
  var r = await Widget.http.get(url, {
    headers: {
      "User-Agent": UA,
      "Accept": "application/json,text/plain,*/*",
      "Referer": DEFAULT_HOST + "/"
    }
  });
  if (r.statusCode && r.statusCode !== 200) {
    throw new Error("低端影视请求失败，状态码 " + r.statusCode);
  }
  if (typeof r.data === "string") return JSON.parse(r.data);
  return r.data;
}

async function getList(host) {
  var cached = cacheGet("diduan:list");
  if (cached) return cached;
  var arr = await fetchJson(host + "/data/list.json");
  if (!arr || !arr.length) throw new Error("低端影视列表为空，可能镜像失效");
  cacheSet("diduan:list", arr);
  return arr;
}

async function getSearchIndex(host) {
  var cached = cacheGet("diduan:search");
  if (cached) return cached;
  var arr = await fetchJson(host + "/data/search.json");
  if (!arr || !arr.length) throw new Error("低端影视搜索索引为空，可能镜像失效");
  cacheSet("diduan:search", arr);
  return arr;
}

async function getIdMap(host) {
  var cached = cacheGet("diduan:idmap");
  if (cached) return cached;
  var map = await fetchJson(host + "/data/id-map.json");
  if (!map) throw new Error("低端影视 id 索引为空，可能镜像失效");
  cacheSet("diduan:idmap", map);
  return map;
}

async function getMovieById(host, id) {
  var map = await getIdMap(host);
  var chunk = map[String(id)];
  if (!chunk) return null;
  var arr = await fetchJson(host + "/data/movies-" + chunk + ".json");
  if (!arr) return null;
  for (var i = 0; i < arr.length; i++) {
    if (Number(arr[i].id) === Number(id)) return arr[i];
  }
  return null;
}

function subtitleOf(x) {
  var parts = [];
  var rating = x.rt || x.v;
  if (rating) parts.push("★ " + rating);
  var region = x.rg || x.r;
  if (region) parts.push(region);
  var tn = x.tn || TYPE_NAME[x.tp] || "";
  if (tn) parts.push(tn);
  var yr = x.yr || x.y;
  if (yr) parts.push(String(yr));
  return parts.join(" · ");
}

function listToItem(x) {
  var tp = x.tp || "movie";
  var title = x.ti || x.t || "";
  return {
    id: "diduan:" + x.id,
    type: "url",
    mediaType: MEDIA_TYPE[tp] || "movie",
    title: title,
    subtitle: subtitleOf(x),
    posterPath: "",
    backdropPath: "",
    coverUrl: "",
    releaseDate: (x.yr || x.y) ? String(x.yr || x.y) + "-01-01" : "",
    description: title,
    link: "diduan:" + x.id
  };
}

function paginate(arr, page) {
  var start = (page - 1) * PAGE_SIZE;
  return arr.slice(start, start + PAGE_SIZE).map(listToItem);
}

async function loadLatest(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  var list = await getList(host);
  return paginate(list, page);
}

async function loadCategory(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  var type = String(params.type || "movie");
  if (!MEDIA_TYPE[type]) return [];
  var list = await getList(host);
  var filtered = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].tp === type) filtered.push(list[i]);
  }
  return paginate(filtered, page);
}

async function search(params) {
  params = params || {};
  var host = hostOf(params);
  var keyword = String(params.keyword || "").trim().toLowerCase();
  if (!keyword) return [];
  var idx = await getSearchIndex(host);
  var hits = [];
  for (var i = 0; i < idx.length && hits.length < 50; i++) {
    var t = String(idx[i].t || "").toLowerCase();
    if (t.indexOf(keyword) >= 0) hits.push(listToItem(idx[i]));
  }
  return hits;
}

// 解析剧集某条线路的 "第01集$URL#第02集$URL#..."，返回 [{name, url}]。
function parseEpisodeList(u) {
  var out = [];
  var parts = String(u || "").split("#");
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    var dollar = p.indexOf("$");
    if (dollar < 0) continue;
    var name = p.slice(0, dollar).trim();
    var url = p.slice(dollar + 1).trim();
    if (name && url) out.push({ name: name, url: url });
  }
  return out;
}

async function loadDetail(link) {
  var rawLink = String(link || "").trim();
  if (!rawLink || rawLink.indexOf("diduan:") !== 0) {
    throw new Error("无法识别的详情链接");
  }
  var idPart = rawLink.slice("diduan:".length).split(":")[0];
  var id = Number(idPart);
  if (!id) throw new Error("无法识别的详情链接");
  var m = await getMovieById(DEFAULT_HOST, id);
  if (!m) throw new Error("低端影视没有这部片（id " + id + "），可能镜像快照里没有");
  var tp = m.tp || "movie";
  var title = m.ti || "";
  if (m.te) title = title + " (" + m.te + ")";
  var item = {
    id: "diduan:" + m.id,
    type: "url",
    mediaType: MEDIA_TYPE[tp] || "movie",
    title: title,
    subtitle: subtitleOf(m),
    posterPath: "",
    backdropPath: "",
    coverUrl: "",
    releaseDate: m.yr ? String(m.yr) + "-01-01" : "",
    description: clean(m.in || "") || title,
    link: "diduan:" + m.id
  };
  if (m.ge && m.ge.length) {
    item.genreItems = m.ge.map(function (g) { return { id: g, title: g }; });
  }
  var peoples = [];
  if (m.dr) peoples.push({ id: m.dr, title: m.dr, role: "导演" });
  if (m.ac) {
    var actors = String(m.ac).split("/");
    for (var ai = 0; ai < actors.length; ai++) {
      var a = actors[ai].trim();
      if (a) peoples.push({ id: a, title: a, role: "演员" });
    }
  }
  if (peoples.length) item.peoples = peoples;
  // 剧集：分集放 relatedItems，链接形如 diduan:<id>:第01集。
  if (tp === "series" && m.ol && m.ol.length) {
    var eps = parseEpisodeList(m.ol[0].u);
    if (eps.length) {
      item.relatedItems = eps.map(function (ep) {
        return {
          id: "diduan:" + m.id + ":" + ep.name,
          type: "url",
          mediaType: "tv",
          title: (m.ti || "") + " " + ep.name,
          subtitle: ep.name,
          posterPath: "",
          backdropPath: "",
          coverUrl: "",
          link: "diduan:" + m.id + ":" + ep.name
        };
      });
    }
  }
  return item;
}

async function loadResource(params) {
  params = params || {};
  var host = hostOf(params);
  var rawLink = String(params.link || params.id || "").trim();
  if (!rawLink || rawLink.indexOf("diduan:") !== 0) return [];
  var rest = rawLink.slice("diduan:".length).split(":");
  var id = Number(rest[0]);
  if (!id) return [];
  var epName = rest.length > 1 ? rest.slice(1).join(":") : "";
  var m = await getMovieById(host, id);
  if (!m || !m.ol || !m.ol.length) return [];
  var out = [];
  for (var i = 0; i < m.ol.length; i++) {
    var line = m.ol[i];
    if (!line || !line.u) continue;
    var lineName = line.n || ("播放源 " + (i + 1));
    var quality = line.q ? " · " + line.q : "";
    var url = "";
    if (epName) {
      var eps = parseEpisodeList(line.u);
      for (var e = 0; e < eps.length; e++) {
        if (eps[e].name === epName) { url = eps[e].url; break; }
      }
      if (!url) continue;
    } else {
      url = line.u;
      if (url.indexOf("$") >= 0 || url.indexOf("#") >= 0) continue;
    }
    out.push({
      name: lineName + quality,
      description: "低端影视镜像 m3u8 直链（部分线路已失效，见模块说明）",
      url: url,
      customHeaders: { "User-Agent": UA, "Referer": host + "/" },
      playerType: "app"
    });
  }
  return out;
}

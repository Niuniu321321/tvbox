/**
 * 懂片帝 · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox 的懂片帝 Python 蜘蛛（[4K]片帝.py）按 Rex 官方文档
 * https://modules.rexnow.app/guide/ 的要求改写成 Rex / Forward 通用 Widget。
 * 规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 *
 * 接口实测（2026-11-28，直连，不用登录、不用付费）：
 *   - 站点 https://dongpian17.com，/v1/* REST API，HMAC-SHA256 请求签名
 *     （消息：方法\n路径+查询\n毫秒时间戳\n32位随机数，密钥见 SIGN_KEY，
 *     头：x-ai-movie-client-name / -version / -build-version /
 *     -protocol-version / -timestamp / -nonce / -signature）。
 *   - 列表：GET /v1/feed/home（大家都在看，日榜快照）；
 *     GET /v1/browse/catalog?sort=trending&window=日/周/月/总榜&page=&limit=20
 *     [&kind=全部/电影/剧集/短剧/动漫/综艺]；搜索同接口加 q=关键词。
 *   - 详情：GET /v1/catalog/<av_…>，剧集分集在 episodes 里（集数不够时
 *     走 /v1/catalog/<id>/episodes?limit=48&offset= 补齐）。
 *   - 播放：GET /v1/playback/resolve/<分集token>?view=compact，返回
 *     line_options：官方线路是 resolve:// 票据，需 POST
 *     /v1/playback/resolve-line?view=compact {"ticket": 票据} 二次解析，
 *     实测不用登录也能解出 mp4 直链（byteimg.com，206 验过 video/mp4）；
 *     遇 playback_user_session_required 时自动注册匿名游客会话重试一次；
 *     另有 20 多条普通资源站 m3u8 直链（红牛/西瓜/魔都等，实测是真 #EXTM3U）。
 *
 * 包含的入口：
 *   列表：loadHome（大家都在看）、loadTrending（榜单：分类 × 榜单 × 页码）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串；找不到时抛错，不返回 null；
 *         分集放在 episodeItems 里，季放在 relatedItems 里）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"；
 *         官方线路先解票据（4K 置顶，最多解 4 条），再补 m3u8 直链）
 *
 * 链接约定（模块内部用，Rex 只当不透明字符串传）：
 *   作品：link "work:<av_…>"；分集：link/id "ep:<分集token>"。
 *   loadResource 收到分集链接直接解；收到作品链接先取详情再按
 *   params.episode（集号）挑分集，缺省第 1 集。
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 站点换域名时，在 Rex 的模块设置里改 host（默认 https://dongpian17.com）。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http / Widget.storage；
 * SHA-256 与 HMAC 是纯 JS 实现（无外部库）；跨调用的状态（host）放
 * Widget.storage，不依赖上一次调用的全局变量。Rex 的 HTTP 代理不转发
 * Cookie，匿名游客会话可能留不住——官方线路解票据已实测无需登录，
 * 万一某条官方线路在 Rex 里报需要登录，m3u8 直链仍可播。
 */

var WidgetMetadata = {
  id: "dongpian.rex",
  title: "懂片帝",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "懂片帝：大家都在看、分类榜单与搜索；官方线路解析 + 资源站 m3u8 直链",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "站点地址",
      type: "input",
      value: "https://dongpian17.com",
      description: "主站域名失效时再改"
    }
  ],
  modules: [
    {
      id: "loadHome",
      title: "大家都在看",
      functionName: "loadHome",
      type: "video",
      cacheDuration: 1800,
      params: []
    },
    {
      id: "loadTrending",
      title: "榜单",
      functionName: "loadTrending",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "kind",
          title: "分类",
          type: "enumeration",
          value: "all",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "电影", value: "movie" },
            { title: "剧集", value: "series" },
            { title: "短剧", value: "short_drama" },
            { title: "动漫", value: "anime" },
            { title: "综艺", value: "variety" }
          ]
        },
        {
          name: "window",
          title: "榜单",
          type: "enumeration",
          value: "day",
          enumOptions: [
            { title: "日榜", value: "day" },
            { title: "周榜", value: "week" },
            { title: "月榜", value: "month" },
            { title: "总榜", value: "total" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadResource",
      title: "加载资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: []
    }
  ],
  search: {
    id: "search-dongpian",
    title: "搜索",
    functionName: "search",
    params: [
      {
        name: "keyword",
        title: "关键词",
        type: "input",
        placeholders: [{ title: "片名，如 两京十五日", value: "两京十五日" }]
      },
      { name: "page", title: "页码", type: "page" }
    ]
  }
};

/* ---------------- 常量 ---------------- */

var DEFAULT_HOST = "https://dongpian17.com";
// 签名密钥，硬编码于懂片帝前端（见 py 蜘蛛 SIGN_KEY）
var SIGN_KEY = "8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666";
var CLIENT_NAME = "movie-search-frontend";
var CLIENT_VERSION = "1.0.0";
var BUILD_VERSION = "dongpiandi-v2026.10.04.1-episode-resume-efd9a7f2e87e-web";
var PROTOCOL_VERSION = "2026-07-05.library-v2.playback-v1";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36";
var PAGE_SIZE = 20;
var MAX_OFFICIAL_RESOLVE = 4;
var MAX_DIRECT_LINES = 8;

/* ---------------- SHA-256 / HMAC-SHA256（纯 JS 实现） ---------------- */

var _SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];
var _SHA256_H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

function _utf8Bytes(s) {
  var bytes = [];
  s = String(s == null ? "" : s);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      var c2 = s.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 < 0xe000) {
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return bytes;
}
function _rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}
function _sha256Bytes(bytes) {
  var bitLen = bytes.length * 8;
  var msg = bytes.slice();
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  var hi = Math.floor(bitLen / 4294967296);
  var lo = bitLen >>> 0;
  msg.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
           (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
  var H = _SHA256_H0.slice();
  for (var off = 0; off < msg.length; off += 64) {
    var w = new Array(64);
    for (var t = 0; t < 16; t++) {
      w[t] = ((msg[off + t * 4] << 24) | (msg[off + t * 4 + 1] << 16) |
              (msg[off + t * 4 + 2] << 8) | msg[off + t * 4 + 3]) >>> 0;
    }
    for (t = 16; t < 64; t++) {
      var s0 = (_rotr(w[t - 15], 7) ^ _rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)) >>> 0;
      var s1 = (_rotr(w[t - 2], 17) ^ _rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)) >>> 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (t = 0; t < 64; t++) {
      var S1 = (_rotr(e, 6) ^ _rotr(e, 11) ^ _rotr(e, 25)) >>> 0;
      var ch = ((e & f) ^ ((~e) & g)) >>> 0;
      var t1 = (h + S1 + ch + _SHA256_K[t] + w[t]) >>> 0;
      var S0 = (_rotr(a, 2) ^ _rotr(a, 13) ^ _rotr(a, 22)) >>> 0;
      var mj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      var t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  var out = [];
  for (var i = 0; i < 8; i++) {
    out.push((H[i] >>> 24) & 0xff, (H[i] >>> 16) & 0xff, (H[i] >>> 8) & 0xff, H[i] & 0xff);
  }
  return out;
}
function _bytesToHex(bytes) {
  var hex = "0123456789abcdef";
  var s = "";
  for (var i = 0; i < bytes.length; i++) {
    s += hex[(bytes[i] >> 4) & 0xf] + hex[bytes[i] & 0xf];
  }
  return s;
}
function sha256Hex(msg) {
  return _bytesToHex(_sha256Bytes(_utf8Bytes(msg)));
}
function hmacSha256Hex(key, msg) {
  var keyBytes = _utf8Bytes(key);
  if (keyBytes.length > 64) keyBytes = _sha256Bytes(keyBytes);
  while (keyBytes.length < 64) keyBytes.push(0);
  var oPad = [], iPad = [];
  for (var i = 0; i < 64; i++) {
    oPad.push(keyBytes[i] ^ 0x5c);
    iPad.push(keyBytes[i] ^ 0x36);
  }
  var inner = _sha256Bytes(iPad.concat(_utf8Bytes(msg)));
  return _bytesToHex(_sha256Bytes(oPad.concat(inner)));
}

/* ---------------- 小工具 ---------------- */

var _mem = {};

function storeGet(key) {
  try {
    if (typeof Widget !== "undefined" && Widget.storage && Widget.storage.get) {
      return Widget.storage.get(key);
    }
  } catch (e) {}
  return _mem[key];
}
function storeSet(key, value) {
  try {
    if (typeof Widget !== "undefined" && Widget.storage && Widget.storage.set) {
      Widget.storage.set(key, value);
      return;
    }
  } catch (e) {}
  _mem[key] = value;
}
function hostOf(params) {
  params = params || {};
  var h = String(params.host || storeGet("dongpian_host") || DEFAULT_HOST).replace(/\/+$/, "") || DEFAULT_HOST;
  storeSet("dongpian_host", h);
  return h;
}
function hostFromStorage() {
  return String(storeGet("dongpian_host") || DEFAULT_HOST).replace(/\/+$/, "") || DEFAULT_HOST;
}
function pageOf(params) {
  var p = params && params.page ? Number(params.page) : 1;
  if (!p || p < 1) p = 1;
  return p;
}
function randomHex(n) {
  var s = "";
  for (var i = 0; i < n; i++) {
    s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  }
  return s;
}

/* ---------------- 签名请求 ---------------- */

function signHeaders(method, path, search) {
  var ts = String(Date.now());
  var nonce = randomHex(32);
  var msg = method + "\n" + path + search + "\n" + ts + "\n" + nonce;
  var sign = hmacSha256Hex(SIGN_KEY, msg);
  return {
    "User-Agent": UA,
    "Accept": "application/json",
    "x-ai-movie-client-name": CLIENT_NAME,
    "x-ai-movie-client-version": CLIENT_VERSION,
    "x-ai-movie-build-version": BUILD_VERSION,
    "x-ai-movie-protocol-version": PROTOCOL_VERSION,
    "x-ai-movie-timestamp": ts,
    "x-ai-movie-nonce": nonce,
    "x-ai-movie-signature": sign
  };
}
async function apiGet(host, path, search) {
  var r = await Widget.http.get(host + path + search, {
    headers: signHeaders("GET", path, search)
  });
  if (r.statusCode && r.statusCode !== 200) {
    throw new Error("懂片帝请求失败，状态码 " + r.statusCode);
  }
  var body = r.data;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (e) {
      throw new Error("懂片帝回包非 JSON");
    }
  }
  if (!body || typeof body !== "object") throw new Error("懂片帝回包异常");
  return body;
}
async function apiPost(host, path, search, obj) {
  var h = signHeaders("POST", path, search);
  h["Content-Type"] = "application/json";
  var r = await Widget.http.post(host + path + search, JSON.stringify(obj), { headers: h });
  if (r.statusCode && r.statusCode !== 200 && r.statusCode !== 201) {
    throw new Error("懂片帝请求失败，状态码 " + r.statusCode);
  }
  var body = r.data;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (e) {
      throw new Error("懂片帝回包非 JSON");
    }
  }
  if (!body || typeof body !== "object") throw new Error("懂片帝回包异常");
  return body;
}
async function anonymousLogin(host) {
  try {
    var anonId = "web_" + randomHex(8) + "-" + randomHex(4) + "-" + randomHex(4) +
      "-" + randomHex(4) + "-" + randomHex(12);
    var d = await apiPost(host, "/v1/users/anonymous", "", { anonymous_id: anonId });
    return !!(d && d.user);
  } catch (e) {
    return false;
  }
}
async function resolveLine(host, ticket, triedLogin) {
  var d = await apiPost(host, "/v1/playback/resolve-line", "?view=compact", { ticket: ticket });
  if (d && d.code === "playback_user_session_required" && !triedLogin) {
    if (await anonymousLogin(host)) {
      return resolveLine(host, ticket, true);
    }
  }
  return (d && d.line) || {};
}

/* ---------------- 卡片 ---------------- */

function mediaTypeOf(kind) {
  return kind === "movie" ? "movie" : "tv";
}
function cardOf(c) {
  var sub = [];
  if (c.remarks) sub.push(String(c.remarks));
  if (c.year) sub.push(String(c.year));
  if (c.area) sub.push(String(c.area));
  var desc = c.description || c.content || c.blurb || "";
  if (!desc) desc = (c.title || "") + (c.remarks ? " · " + c.remarks : "");
  var item = {
    id: String(c.id || ""),
    type: "url",
    mediaType: mediaTypeOf(c.content_kind),
    title: c.title || c.normalized_title || "",
    subtitle: sub.join(" · "),
    posterPath: c.poster_url || "",
    backdropPath: c.backdrop_url || c.carousel_url || c.poster_url || "",
    coverUrl: c.poster_url || "",
    releaseDate: c.year ? String(c.year) : "",
    description: desc,
    link: "work:" + String(c.id || "")
  };
  if (c.score) item.rating = Number(c.score);
  return item;
}
function epTitle(ep, idx) {
  return ep.title || ep.display_name || ("第" + (ep.number || idx + 1) + "集");
}
function epNumber(ep, idx) {
  var n = Number(ep.number);
  return n ? n : idx + 1;
}
async function fetchAllEpisodes(host, vid, inline) {
  var episodes = (inline || []).slice();
  var offset = episodes.length;
  var guard = 0;
  while (guard < 10) {
    guard++;
    var data = await apiGet(host, "/v1/catalog/" + encodeURIComponent(vid) + "/episodes",
      "?limit=48&offset=" + offset);
    var eps = (data && data.episodes) || [];
    if (!eps.length) break;
    for (var i = 0; i < eps.length; i++) episodes.push(eps[i]);
    var pg = (data && data.episode_pagination) || {};
    if (!pg.has_more) break;
    offset += eps.length;
  }
  var seen = {};
  var out = [];
  for (var j = 0; j < episodes.length; j++) {
    var key = String(episodes[j].token || episodes[j].id || j);
    if (seen[key]) continue;
    seen[key] = true;
    out.push(episodes[j]);
  }
  return out;
}

/* ---------------- 列表入口 ---------------- */

async function loadHome(params) {
  params = params || {};
  var host = hostOf(params);
  var data = await apiGet(host, "/v1/feed/home", "?scope=public&mode=preview&sections=3&cards=12");
  var secs = (data && data.sections) || [];
  var sec = null;
  for (var i = 0; i < secs.length; i++) {
    if (secs[i].id === "feed_sec_everyone_watching" || secs[i].type === "trend") {
      sec = secs[i];
      break;
    }
  }
  if (!sec) sec = secs[0] || { cards: [] };
  return (sec.cards || []).map(cardOf);
}

async function loadTrending(params) {
  params = params || {};
  var host = hostOf(params);
  var kind = String(params.kind || "all");
  var window = String(params.window || "day");
  var page = pageOf(params);
  var search = "?sort=trending&window=" + encodeURIComponent(window) +
    "&page=" + page + "&limit=" + PAGE_SIZE;
  if (kind && kind !== "all") search += "&kind=" + encodeURIComponent(kind);
  var data = await apiGet(host, "/v1/browse/catalog", search);
  return ((data && data.cards) || []).map(cardOf);
}

async function search(params) {
  params = params || {};
  var host = hostOf(params);
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var page = pageOf(params);
  var data = await apiGet(host, "/v1/browse/catalog",
    "?q=" + encodeURIComponent(keyword) + "&page=" + page + "&limit=" + PAGE_SIZE);
  return ((data && data.cards) || []).map(cardOf);
}

/* ---------------- 详情 ---------------- */

function shortLineName(label) {
  label = String(label || "");
  if (label.indexOf("官方") !== -1) {
    var base = label.split("·")[0].trim();
    var segs = base.split("-");
    for (var i = segs.length - 1; i >= 0; i--) {
      if (segs[i].indexOf("官方") !== -1) {
        var name = segs[i].trim();
        if (base.toUpperCase().indexOf("4K") !== -1 && name.toUpperCase().indexOf("4K") !== 0) {
          name = "4K" + name;
        }
        return name;
      }
    }
  }
  return label;
}

async function loadDetail(link) {
  var raw = String(link || "").trim();
  var host = hostFromStorage();
  var vid = "";
  var epToken = "";
  if (raw.indexOf("work:") === 0) {
    vid = raw.slice(5);
  } else if (raw.indexOf("ep:") === 0) {
    epToken = raw.slice(3);
  } else if (/^av_/.test(raw)) {
    vid = raw;
  } else {
    throw new Error("无法识别的详情链接");
  }

  // 分集链接：直接解票据，给一个最小分集详情（播放走 loadResource）。
  if (epToken) {
    var rdata = await apiGet(host, "/v1/playback/resolve/" + encodeURIComponent(epToken), "?view=compact");
    var cur = (rdata && rdata.current_episode) || {};
    var epName = cur.display_name || "第" + (cur.episode_number || "") + "集";
    return {
      id: "ep:" + epToken,
      type: "url",
      mediaType: "tv",
      title: epName,
      subtitle: "",
      posterPath: "",
      backdropPath: "",
      coverUrl: "",
      releaseDate: "",
      description: epName,
      link: "ep:" + epToken
    };
  }

  var data = await apiGet(host, "/v1/catalog/" + encodeURIComponent(vid), "");
  var card = (data && data.card) || data;
  if (!card || !card.id) throw new Error("详情未找到，可能已下架或链接失效");

  var episodes = card.episodes || [];
  var total = card.episode_count || episodes.length;
  if (total > episodes.length) {
    try {
      episodes = await fetchAllEpisodes(host, String(card.id), episodes);
    } catch (e) {}
  }

  var item = cardOf(card);
  var lines = [];
  if (card.description) lines.push(card.description);
  var meta = [];
  if (card.year) meta.push("年份：" + card.year);
  if (card.area) meta.push("地区：" + card.area);
  if (card.language) meta.push("语言：" + card.language);
  if (card.update_status) meta.push("状态：" + (card.update_status === "ongoing" ? "连载中" : card.update_status));
  if (card.episode_progress_text) meta.push(card.episode_progress_text);
  else if (card.remarks) meta.push(card.remarks);
  if (meta.length) lines.push(meta.join("｜"));
  if ((card.directors || []).length) lines.push("导演：" + card.directors.join("、"));
  if ((card.actors || []).length) lines.push("演员：" + card.actors.join("、"));
  if ((card.genres || []).length) lines.push("类型：" + card.genres.join("、"));
  if (card.heat_value) lines.push("热度：" + card.heat_value);
  item.description = lines.join("\n");

  item.genreItems = (card.genres || []).map(function (g) {
    return { id: String(g), title: String(g) };
  });
  var peoples = [];
  (card.actors || []).forEach(function (n) {
    peoples.push({ id: String(n), title: String(n), role: "演员" });
  });
  (card.directors || []).forEach(function (n) {
    peoples.push({ id: String(n), title: String(n), role: "导演" });
  });
  if (peoples.length) item.peoples = peoples;

  var epItems = [];
  for (var i = 0; i < episodes.length; i++) {
    var ep = episodes[i] || {};
    var token = String(ep.token || "");
    if (!token) continue;
    epItems.push({
      id: "ep:" + token,
      type: "url",
      title: epTitle(ep, i),
      episode: epNumber(ep, i),
      link: "ep:" + token
    });
  }
  if (epItems.length) item.episodeItems = epItems;

  var seasons = card.seasons || [];
  if (seasons.length > 1) {
    var rel = [];
    for (var s = 0; s < seasons.length; s++) {
      var sn = seasons[s] || {};
      var svid = String(sn.variant_id || sn.id || "");
      if (!svid || svid === String(card.id)) continue;
      rel.push({
        id: svid,
        type: "url",
        mediaType: item.mediaType,
        title: sn.title || sn.season_label || "",
        subtitle: (sn.season_label || "") + (sn.episode_count ? " · " + sn.episode_count + "集" : ""),
        posterPath: item.posterPath,
        backdropPath: item.backdropPath,
        coverUrl: item.coverUrl,
        releaseDate: sn.year ? String(sn.year) : "",
        link: "work:" + svid
      });
    }
    if (rel.length) item.relatedItems = rel;
  }
  return item;
}

/* ---------------- 资源 ---------------- */

function isOfficialLine(ln) {
  var label = String(ln.label || "");
  var provider = String(ln.provider_id || "").toLowerCase();
  if (label.indexOf("官方") !== -1) return true;
  if (provider.indexOf("official") === 0 || provider.indexOf("bytevod") === 0) return true;
  return false;
}
function lineSort(a, b) {
  var ak = String(a.label || "").toUpperCase().indexOf("4K") !== -1 ? 0 : 1;
  var bk = String(b.label || "").toUpperCase().indexOf("4K") !== -1 ? 0 : 1;
  if (ak !== bk) return ak - bk;
  return (Number(b.preference_weight || 0) - Number(a.preference_weight || 0));
}

async function resolveToken(host, token) {
  var data = await apiGet(host, "/v1/playback/resolve/" + encodeURIComponent(token), "?view=compact");
  var lines = (data && data.line_options) || [];
  var resources = [];
  var seen = {};

  var official = [];
  for (var i = 0; i < lines.length; i++) {
    if (isOfficialLine(lines[i])) official.push(lines[i]);
  }
  official.sort(lineSort);
  var resolvedCount = 0;
  for (var j = 0; j < official.length && resolvedCount < MAX_OFFICIAL_RESOLVE; j++) {
    var ln = official[j];
    var ticket = String(ln.url || "").replace(/^resolve:\/\//, "");
    if (!ticket) continue;
    var line = null;
    try {
      line = await resolveLine(host, ticket, false);
    } catch (e) {
      line = null;
    }
    if (line && line.url && !seen[line.url]) {
      seen[line.url] = true;
      var kind = String(line.url_kind || "").toUpperCase();
      var rname = shortLineName(ln.label);
      // 官方线路但短名里没“官方”二字的（如 专享4K-Y），补上以便区分
      if (rname.indexOf("官方") === -1) rname = "官方" + rname;
      resources.push({
        name: rname + (kind ? " · " + kind : ""),
        description: (ln.label || "") + "（官方线路，二次解析）",
        url: line.url,
        customHeaders: { "User-Agent": UA, "Referer": host + "/" },
        playerType: "app"
      });
      resolvedCount++;
    }
  }

  var direct = [];
  for (var k = 0; k < lines.length; k++) {
    var dl = lines[k];
    if (dl.url_kind === "m3u8" && !dl.resolve_required && dl.url &&
        /^https?:\/\//i.test(String(dl.url))) {
      direct.push(dl);
    }
  }
  direct.sort(function (a, b) {
    return (Number(b.preference_weight || 0) - Number(a.preference_weight || 0));
  });
  for (var m = 0; m < direct.length && resources.length < MAX_OFFICIAL_RESOLVE + MAX_DIRECT_LINES; m++) {
    var d = direct[m];
    if (seen[d.url]) continue;
    seen[d.url] = true;
    resources.push({
      name: (d.label || "资源") + " · m3u8",
      description: "资源站直链，无需解析",
      url: d.url,
      customHeaders: { "User-Agent": UA, "Referer": host + "/" },
      playerType: "app"
    });
  }
  return resources;
}

async function loadResource(params) {
  params = params || {};
  var host = hostOf(params);
  var link = String(params.link || "");
  var id = String(params.id || "");
  var token = "";
  if (link.indexOf("ep:") === 0) {
    token = link.slice(3);
  } else if (id.indexOf("ep:") === 0) {
    token = id.slice(3);
  } else {
    var vid = "";
    if (link.indexOf("work:") === 0) vid = link.slice(5);
    else if (id.indexOf("work:") === 0) vid = id.slice(5);
    else if (/^av_/.test(id)) vid = id;
    else if (/^av_/.test(link)) vid = link;
    if (!vid) return [];
    var data;
    try {
      data = await apiGet(host, "/v1/catalog/" + encodeURIComponent(vid), "");
    } catch (e) {
      return [];
    }
    var card = (data && data.card) || data;
    if (!card || !card.id) return [];
    var episodes = card.episodes || [];
    var total = card.episode_count || episodes.length;
    if (total > episodes.length) {
      try {
        episodes = await fetchAllEpisodes(host, String(card.id), episodes);
      } catch (e) {}
    }
    if (!episodes.length) return [];
    var wantNum = Number(params.episode || 0);
    var wantName = String(params.episodeName || "");
    var ep = null;
    if (wantNum) {
      for (var i = 0; i < episodes.length; i++) {
        if (Number(episodes[i].number) === wantNum) { ep = episodes[i]; break; }
      }
    }
    if (!ep && wantName) {
      for (var j = 0; j < episodes.length; j++) {
        if (epTitle(episodes[j], j) === wantName) { ep = episodes[j]; break; }
      }
    }
    if (!ep) ep = episodes[0];
    token = String((ep && ep.token) || "");
  }
  if (!token) return [];
  try {
    return await resolveToken(host, token);
  } catch (e) {
    return [];
  }
}

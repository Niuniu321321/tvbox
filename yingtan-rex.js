/**
 * 影探4K · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox 的影探4K Python 蜘蛛按 Rex 官方文档
 * https://modules.rexnow.app/guide/ 的要求改写成 Rex / Forward 通用 Widget。
 * 规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 *
 * 数据源（2026-11-28 实测，直连，不用登录、不用付费）：
 *   - 影探 CMS：https://cms.lyyytv.cn/api.php/app/
 *       nav?token=（分类，41 个）、index_video?token=（首页推荐）、
 *       video?tid=&pg=&limit=20&class=&area=&year=（分类列表）、
 *       video_detail?id=（详情，vod_url_with_player 是分线路分集表）、
 *       search?text=&pg=（搜索）。全部返回 code=1 的 JSON，已实测通过。
 *   - 放映室解析：http://fys.lyyytv.cn/api/index?appid=10001&videoUrl=&parsesId=
 *       parsesId=6（4K 直链换链）、parsesId=5（腾讯/爱奇艺/芒果/优酷/B站页面）。
 *       注意：2026-11-28 实测该解析服务还活着（错参会回“请按要求传参”），
 *       但所有真解析请求都回 {"code":0,"msg":"解析失败"}，parsesId=3 已是
 *       500（Parses.php:63）。模块仍按原蜘蛛逻辑调它（失败时按原逻辑回退），
 *       4K/网页线路能不能播，要看解析服务是否恢复，或从用户网络再试。
 *   - 4K 直链本身在源站是 404（实测 HEAD 返回 404），必须经 parsesId=6 换链。
 *   - 部分地址可能是 lvdou+ 前缀的 AES-128-CBC 密文（key 是 CMS_KEY 前 16 字节，
 *     IV=key），解析返回可能是 https://baidu.con/ 前缀的密文（前 16 位既是
 *     key 也是 IV）；两种解密都用纯 JS 实现（直接照原蜘蛛的纯 Python AES 移植）。
 *
 * 关于“4K”：原蜘蛛文件头写明，CMS 的 vod_remarks 与线路 code（4K(BD) /
 * 4K(YD)）都是后台手填的文本标签，和文件真实分辨率没有关系，实测 4K 线路里
 * 混着 1080P 的源。本模块只把真实地址取出来，不做文件头分辨率探测，
 * 不给任何线路贴“实测分辨率”标签；站方标注原样显示，并注明是后台手填。
 *
 * 包含的入口：
 *   列表：loadHome（首页推荐）、loadCategory（分类，41 个分类 + 类型/地区/
 *         年份筛选 + 页码）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串；link 是 "yingtan:<vod_id>"；
 *         找不到时抛错，不返回 null；分集在 episodeItems 里，每集的 link 是
 *         "yingtan:<vod_id>:<线路号>:<集号>"）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"；
 *         按集解析：m3u8/mpd 直出，4K 直链走 parsesId=6，网页走 parsesId=5，
 *         解析失败时 4K 线按原蜘蛛回退原链并标明，网页线直接跳过）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 站点换域名时，在 Rex 的模块设置里改 CMS 地址 / 解析地址。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http；跨调用不依赖
 * 全局变量留下的状态（详情每次重新拉取，不靠上一次调用的缓存）。
 */

var WidgetMetadata = {
  id: "yingtan.rex",
  title: "影探4K",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "影探 CMS：首页推荐、41 个分类、搜索；详情分线路分集，4K 直链经放映室解析换链（站方 4K 标注为后台手填，未经实测）",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "CMS 地址",
      type: "input",
      value: "https://cms.lyyytv.cn",
      description: "影探 CMS 主站；失效时再改"
    },
    {
      name: "parseHost",
      title: "解析地址",
      type: "input",
      value: "http://fys.lyyytv.cn",
      description: "放映室解析站；只支持 http"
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
          name: "type",
          title: "分类",
          type: "enumeration",
          value: "1",
          enumOptions: [
            { title: "最新电影", value: "1" },
            { title: "热播国剧", value: "21" },
            { title: "新外语片", value: "3" },
            { title: "欧美剧", value: "25" },
            { title: "韩剧", value: "56" },
            { title: "短剧", value: "22" },
            { title: "国漫", value: "23" },
            { title: "国综", value: "24" },
            { title: "少儿动画", value: "29" },
            { title: "热门电影①", value: "20" },
            { title: "热门电影②", value: "53" },
            { title: "热门电影③", value: "57" },
            { title: "国剧盛典①", value: "26" },
            { title: "国剧盛典②", value: "27" },
            { title: "国剧盛典③", value: "52" },
            { title: "港台剧", value: "28" },
            { title: "微短剧", value: "58" },
            { title: "好莱坞", value: "30" },
            { title: "好莱坞①", value: "31" },
            { title: "好莱坞②", value: "32" },
            { title: "好莱坞③", value: "33" },
            { title: "好莱坞④", value: "34" },
            { title: "好莱坞⑤", value: "59" },
            { title: "恐怖片", value: "46" },
            { title: "港台经典", value: "36" },
            { title: "港台经典①", value: "37" },
            { title: "港台经典②", value: "38" },
            { title: "港台经典③", value: "39" },
            { title: "邵氏武侠", value: "35" },
            { title: "明星专辑", value: "45" },
            { title: "经典国产", value: "40" },
            { title: "经典国产①", value: "41" },
            { title: "经典国产②", value: "42" },
            { title: "国产老片", value: "43" },
            { title: "国产老片①", value: "44" },
            { title: "记录片", value: "55" },
            { title: "无损音乐", value: "54" },
            { title: "电影", value: "47" },
            { title: "电视剧", value: "48" },
            { title: "动漫", value: "49" },
            { title: "综艺", value: "50" }
          ]
        },
        {
          name: "class",
          title: "类型",
          type: "input",
          value: "",
          description: "留空=全部，如填：动作"
        },
        {
          name: "area",
          title: "地区",
          type: "input",
          value: "",
          description: "留空=全部，如填：大陆"
        },
        {
          name: "year",
          title: "年份",
          type: "input",
          value: "",
          description: "留空=全部，如填：2025"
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
    id: "search-yingtan",
    title: "搜索 影探4K",
    functionName: "search",
    type: "video",
    params: [
      { name: "page", title: "页码", type: "page" }
    ]
  }
};

/* ---------------- 常量（照原蜘蛛） ---------------- */

var UA = "okhttp/4.12.0";
var DEFAULT_HOST = "https://cms.lyyytv.cn";
var DEFAULT_PARSE_HOST = "http://fys.lyyytv.cn";
var CMS_KEY = "wP5bvxoc3yv7FoBQENFZuAF0EUYr4LTy";
var DEC_PREFIX = "https://baidu.con/";
var PARSE_ID_WEB = 5; // 腾讯/爱奇艺/芒果/优酷/B站 页面地址
var PARSE_ID_4K = 6;  // ym4kjx 下的 mp4/mkv 直链（站点自身 404，必须换链）
var PARSE_ROUNDS = 2;

// nav 里实测是电影的 type_id；其余一律按剧集算（明星专辑/无损音乐也先按电影归）。
var MOVIE_TYPE_IDS = {
  "1": 1, "3": 1, "20": 1, "53": 1, "57": 1, "30": 1, "31": 1, "32": 1,
  "33": 1, "34": 1, "59": 1, "46": 1, "36": 1, "37": 1, "38": 1, "39": 1,
  "35": 1, "45": 1, "40": 1, "41": 1, "42": 1, "43": 1, "44": 1, "55": 1,
  "54": 1, "47": 1
};

var MEDIA_RE = /\.(?:mp4|m3u8|mkv|flv|ts|mov|wmv|webm|m4v|mpd)$/i;
var STREAM_RE = /\.(?:m3u8|mpd)$/i;
var FOUR_K_HOST_RE = /(?:^|\.)(?:ym4kjx|hd4kjx|sd4kjx|mm4kjx|mv4kjx|vk4kjx)\.lyyytv\.cn$/i;

/* ---------------- 小工具 ---------------- */

function text(v) {
  return v == null ? "" : String(v).trim();
}

function pageOf(params) {
  var p = params && params.page ? Number(params.page) : 1;
  if (!p || p < 1) p = 1;
  return p;
}

function hostOf(params) {
  var h = (params && params.host) || DEFAULT_HOST;
  h = String(h).replace(/\/+$/, "");
  return h || DEFAULT_HOST;
}

function parseHostOf(params) {
  var h = (params && params.parseHost) || DEFAULT_PARSE_HOST;
  h = String(h).replace(/\/+$/, "");
  return h || DEFAULT_PARSE_HOST;
}

function mediaTypeOf(typeId) {
  return MOVIE_TYPE_IDS[String(typeId || "")] ? "movie" : "tv";
}

function isHttpUrl(v) {
  var s = text(v);
  if (!/^https?:\/\//i.test(s)) return false;
  var rest = s.replace(/^https?:\/\//i, "");
  return rest.length > 0 && rest.indexOf("/") !== -1 || rest.length > 0;
}

function urlPath(u) {
  var s = text(u);
  var q = s.indexOf("?");
  if (q !== -1) s = s.slice(0, q);
  var h = s.indexOf("#");
  if (h !== -1) s = s.slice(0, h);
  return s;
}

function isMedia(u) {
  if (!isHttpUrl(u)) return false;
  return MEDIA_RE.test(urlPath(u));
}

function isStream(u) {
  if (!isHttpUrl(u)) return false;
  return STREAM_RE.test(urlPath(u));
}

function is4kSource(u) {
  if (!isHttpUrl(u)) return false;
  var host = "";
  var m = /^https?:\/\/([^\/:?#]+)/i.exec(u);
  if (m) host = m[1].toLowerCase();
  if (FOUR_K_HOST_RE.test(host)) return true;
  return isMedia(u) && !isStream(u);
}

function splitCsv(v) {
  var out = [];
  var parts = text(v).split(/[,，、\/]/);
  for (var i = 0; i < parts.length; i++) {
    var s = text(parts[i]);
    if (s && out.indexOf(s) === -1) out.push(s);
  }
  return out;
}

/* ---------------- 纯 JS AES-128（照原蜘蛛的纯 Python 实现移植） ---------------- */

function buildSbox() {
  var p = 1, q = 1;
  var sbox = new Array(256);
  for (var i = 0; i < 256; i++) sbox[i] = 0;
  for (;;) {
    p = (p ^ ((p << 1) & 0xff) ^ ((p & 0x80) ? 0x1b : 0)) & 0xff;
    q ^= (q << 1) & 0xff;
    q ^= (q << 2) & 0xff;
    q ^= (q << 4) & 0xff;
    if (q & 0x80) q ^= 0x09;
    var x = q ^ (((q << 1) | (q >> 7)) & 0xff);
    x ^= (((q << 2) | (q >> 6)) & 0xff);
    x ^= (((q << 3) | (q >> 5)) & 0xff);
    x ^= (((q << 4) | (q >> 4)) & 0xff);
    sbox[p] = (x ^ 0x63) & 0xff;
    if (p === 1) break;
  }
  sbox[0] = 0x63;
  return sbox;
}

var SBOX = buildSbox();
var INV_SBOX = new Array(256);
for (var _si = 0; _si < 256; _si++) INV_SBOX[SBOX[_si]] = _si;

function xtime(a) {
  return ((a & 0x80) ? ((a << 1) ^ 0x1b) : (a << 1)) & 0xff;
}

function gmul(a, b) {
  var r = 0;
  while (b) {
    if (b & 1) r ^= a;
    a = xtime(a);
    b >>= 1;
  }
  return r & 0xff;
}

function expandKey(key) {
  var words = [];
  for (var i = 0; i < 4; i++) words.push(key.slice(i * 4, i * 4 + 4));
  var rcon = 1;
  for (var j = 4; j < 44; j++) {
    var temp = words[j - 1].slice();
    if (j % 4 === 0) {
      temp = temp.slice(1).concat(temp.slice(0, 1));
      temp = [SBOX[temp[0]], SBOX[temp[1]], SBOX[temp[2]], SBOX[temp[3]]];
      temp[0] ^= rcon;
      rcon = xtime(rcon);
    }
    words.push([
      words[j - 4][0] ^ temp[0],
      words[j - 4][1] ^ temp[1],
      words[j - 4][2] ^ temp[2],
      words[j - 4][3] ^ temp[3]
    ]);
  }
  var rk = [];
  for (var r = 0; r < 11; r++) {
    rk.push([].concat(words[r * 4], words[r * 4 + 1], words[r * 4 + 2], words[r * 4 + 3]));
  }
  return rk;
}

function invShiftRows(s) {
  var out = new Array(16);
  for (var c = 0; c < 4; c++) {
    for (var r = 0; r < 4; r++) {
      out[c * 4 + r] = s[((((c - r) % 4) + 4) % 4) * 4 + r];
    }
  }
  return out;
}

function invMixColumns(s) {
  var out = new Array(16);
  for (var c = 0; c < 4; c++) {
    var a = s.slice(c * 4, c * 4 + 4);
    out[c * 4 + 0] = gmul(a[0], 14) ^ gmul(a[1], 11) ^ gmul(a[2], 13) ^ gmul(a[3], 9);
    out[c * 4 + 1] = gmul(a[0], 9) ^ gmul(a[1], 14) ^ gmul(a[2], 11) ^ gmul(a[3], 13);
    out[c * 4 + 2] = gmul(a[0], 13) ^ gmul(a[1], 9) ^ gmul(a[2], 14) ^ gmul(a[3], 11);
    out[c * 4 + 3] = gmul(a[0], 11) ^ gmul(a[1], 13) ^ gmul(a[2], 9) ^ gmul(a[3], 14);
  }
  return out;
}

function decryptBlock(block, rk) {
  var s = new Array(16);
  for (var i = 0; i < 16; i++) s[i] = block[i] ^ rk[10][i];
  for (var rnd = 9; rnd >= 1; rnd--) {
    s = invShiftRows(s);
    for (var j = 0; j < 16; j++) s[j] = INV_SBOX[s[j]];
    for (var k = 0; k < 16; k++) s[k] = s[k] ^ rk[rnd][k];
    s = invMixColumns(s);
  }
  s = invShiftRows(s);
  for (var m = 0; m < 16; m++) s[m] = INV_SBOX[s[m]];
  var out = new Array(16);
  for (var n = 0; n < 16; n++) out[n] = s[n] ^ rk[0][n];
  return out;
}

// AES-128-CBC 解密，IV 由调用方传入（原蜘蛛里 IV 恒等于 key）。
function aesCbcDecrypt(keyBytes, dataBytes) {
  if (!dataBytes || !dataBytes.length) return [];
  var data = dataBytes.slice(0, dataBytes.length - (dataBytes.length % 16));
  if (!data.length) return [];
  var rk = expandKey(keyBytes);
  var prev = keyBytes.slice();
  var out = [];
  for (var off = 0; off < data.length; off += 16) {
    var block = data.slice(off, off + 16);
    var plain = decryptBlock(block, rk);
    for (var i = 0; i < 16; i++) out.push(plain[i] ^ prev[i]);
    prev = block;
  }
  // PKCS7 去填充。
  var pad = out.length ? out[out.length - 1] : 0;
  if (pad > 0 && pad <= 16) {
    var ok = true;
    for (var p = 1; p <= pad; p++) {
      if (out[out.length - p] !== pad) { ok = false; break; }
    }
    if (ok) out = out.slice(0, out.length - pad);
  }
  return out;
}

function strToBytes(s) {
  var b = [];
  s = String(s || "");
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) b.push(c);
    else if (c < 0x800) { b.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
    else if (c < 0x10000) { b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    else { b.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
  }
  return b;
}

function bytesToStr(b) {
  var out = "";
  var i = 0;
  while (i < b.length) {
    var c = b[i++];
    if (c < 0x80) out += String.fromCharCode(c);
    else if ((c & 0xe0) === 0xc0) {
      var c2 = b[i++] || 0;
      out += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
    } else if ((c & 0xf0) === 0xe0) {
      var d2 = b[i++] || 0, d3 = b[i++] || 0;
      out += String.fromCharCode(((c & 0x0f) << 12) | ((d2 & 0x3f) << 6) | (d3 & 0x3f));
    } else {
      var e2 = b[i++] || 0, e3 = b[i++] || 0, e4 = b[i++] || 0;
      var cp = ((c & 0x07) << 18) | ((e2 & 0x3f) << 12) | ((e3 & 0x3f) << 6) | (e4 & 0x3f);
      if (cp >= 0x10000) {
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else out += String.fromCharCode(cp);
    }
  }
  return out;
}

function b64ToBytes(value) {
  var clean = String(value || "").replace(/\s+/g, "");
  if (!clean) return [];
  while (clean.length % 4) clean += "=";
  var table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = [];
  var buf = 0, bits = 0;
  for (var i = 0; i < clean.length; i++) {
    var ch = clean.charAt(i);
    if (ch === "=") break;
    var v = table.indexOf(ch);
    if (v === -1) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return out;
}

/* ---------------- CMS 请求与解密 ---------------- */

async function cmsGet(host, path, params) {
  var qs = [];
  var keys = Object.keys(params || {});
  for (var i = 0; i < keys.length; i++) {
    qs.push(encodeURIComponent(keys[i]) + "=" + encodeURIComponent(String(params[keys[i]])));
  }
  var url = host + "/api.php/app/" + path + (qs.length ? "?" + qs.join("&") : "");
  var r = await Widget.http.get(url, {
    headers: { "User-Agent": UA, "Accept-Encoding": "identity" }
  });
  var data = r.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (e) {
      throw new Error("影探4K：接口返回非 JSON");
    }
  }
  if (!data || typeof data !== "object") throw new Error("影探4K：接口返回结构异常");
  var code = data.code;
  if (code != null && String(code) !== "1" && String(code) !== "200") {
    throw new Error("影探4K：接口返回 code=" + code);
  }
  return data;
}

function decryptLvdou(value) {
  var original = text(value);
  if (original.indexOf("lvdou+") !== 0) return original;
  var key = strToBytes(CMS_KEY.slice(0, 16));
  var plain = aesCbcDecrypt(key, b64ToBytes(original.slice(6)));
  if (!plain.length) return original;
  var result = bytesToStr(plain).trim();
  return result.indexOf("http") === 0 ? result : original;
}

function findParseUrl(value) {
  if (value == null) return "";
  if (typeof value === "string") return text(value);
  if (typeof value !== "object") return "";
  var keys = ["url", "playUrl", "link"];
  for (var i = 0; i < keys.length; i++) {
    if (value[keys[i]]) return text(value[keys[i]]);
  }
  return findParseUrl(value.data);
}

function resolveParse(body) {
  var raw = "";
  if (body == null) return "";
  if (typeof body === "object") raw = findParseUrl(body);
  else raw = text(body);
  if (!raw) return "";
  if (raw.charAt(0) === "{") {
    try {
      var found = findParseUrl(JSON.parse(raw));
      if (found) raw = found;
    } catch (e) {}
  }
  if (raw.indexOf(DEC_PREFIX) !== 0) {
    return raw.indexOf("http") === 0 ? raw : "";
  }
  var rest = raw.slice(DEC_PREFIX.length);
  if (rest.length <= 16) return "";
  var key = strToBytes(rest.slice(0, 16));
  var plain = aesCbcDecrypt(key, b64ToBytes(rest.slice(16)));
  var result = plain.length ? bytesToStr(plain).trim() : "";
  return result.indexOf("http") === 0 ? result : "";
}

// 照原蜘蛛：最多 2 轮解析。解析服务返回失败时返回空串，由调用方按原逻辑回退。
async function parseUrl(parseHost, raw, parseId) {
  var target = parseHost + "/api/index?appid=10001&videoUrl=" +
    encodeURIComponent(raw) + "&parsesId=" + parseId;
  for (var round = 0; round < PARSE_ROUNDS; round++) {
    try {
      var r = await Widget.http.get(target, {
        headers: { "User-Agent": UA, "Accept-Encoding": "identity" }
      });
      var resolved = resolveParse(r.data);
      if (resolved) return resolved;
    } catch (e) {}
  }
  return "";
}

/* ---------------- 条目转换 ---------------- */

function vodToItem(vod) {
  var id = String(vod.vod_id || "");
  var remarks = text(vod.vod_remarks);
  var addTime = text(vod.vod_time_add);
  var date = addTime ? addTime.slice(0, 10) : "";
  var score = text(vod.vod_score);
  var subParts = [];
  if (remarks) subParts.push(remarks);
  if (score && score !== "0.0") subParts.push("评分 " + score);
  if (date) subParts.push(date);
  var pic = text(vod.vod_pic);
  return {
    id: "yingtan:" + id,
    type: "url",
    mediaType: mediaTypeOf(vod.type_id),
    title: text(vod.vod_name) || id,
    subtitle: subParts.join(" · "),
    posterPath: pic,
    backdropPath: pic,
    coverUrl: pic,
    releaseDate: date,
    description: text(vod.vod_name) + (remarks ? "（站方标注：" + remarks + "）" : ""),
    link: "yingtan:" + id
  };
}

async function loadHome(params) {
  params = params || {};
  var host = hostOf(params);
  var data = await cmsGet(host, "index_video", { token: "" });
  var out = [];
  var groups = data.list || [];
  for (var i = 0; i < groups.length; i++) {
    var g = groups[i] || {};
    var vlist = g.vlist || [];
    for (var j = 0; j < vlist.length; j++) {
      if (!vlist[j] || vlist[j].vod_id == null) continue;
      var item = vodToItem(vlist[j]);
      // 首页分组自带 type_id，用分组的 type_id 判断电影/剧集。
      item.mediaType = mediaTypeOf(g.type_id);
      out.push(item);
    }
  }
  return out;
}

async function loadCategory(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  // 只有参数缺失时才默认 1；显式传空按原蜘蛛返回空列表。
  var tid = params.type != null ? text(params.type)
    : (params.tid != null ? text(params.tid) : "1");
  if (!tid) return [];
  var q = { tid: tid, pg: String(page), limit: "20" };
  var extra = ["class", "area", "lang", "year", "star", "director", "state", "version"];
  for (var i = 0; i < extra.length; i++) {
    var v = text(params[extra[i]]);
    if (v && v.toLowerCase() !== "all") q[extra[i]] = v;
  }
  var data = await cmsGet(host, "video", q);
  var list = data.list || [];
  var out = [];
  for (var j = 0; j < list.length; j++) {
    if (!list[j] || list[j].vod_id == null) continue;
    out.push(vodToItem(list[j]));
  }
  return out;
}

async function search(params) {
  params = params || {};
  var host = hostOf(params);
  var page = pageOf(params);
  var keyword = text(params.keyword);
  if (!keyword) return [];
  var data = await cmsGet(host, "search", { text: keyword, pg: String(page) });
  var list = data.list || [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    if (!list[i] || list[i].vod_id == null) continue;
    out.push(vodToItem(list[i]));
  }
  return out;
}

/* ---------------- 详情 ---------------- */

// 解析详情的线路表：优先 vod_url_with_player，否则用 vod_play_from /
// vod_play_url 按 $$$ 对齐（照原蜘蛛）。返回 [{label, code, name, eps:[{name, raw}]}]。
function parseLines(vod) {
  var lines = [];
  var players = vod.vod_url_with_player;
  var sources = [];
  if (Array.isArray(players) && players.length) {
    sources = players;
  } else {
    var froms = text(vod.vod_play_from).split("$$$");
    var urls = text(vod.vod_play_url).split("$$$");
    for (var i = 0; i < urls.length; i++) {
      sources.push({
        name: froms[i] || "",
        url: urls[i] || "",
        code: froms[i] || ""
      });
    }
  }
  for (var li = 0; li < sources.length; li++) {
    var src = sources[li] || {};
    var urlText = text(src.url);
    if (!urlText) continue;
    var code = text(src.code);
    var name = text(src.name) || code || ("线路" + (li + 1));
    // 后台把 4K 写在 code 上、把「联通云/移动云」写在 name 上，
    // 只显示 name 会让人以为没有 4K 线路，所以把 code 并进线路名（照原蜘蛛）。
    var label = (code && name.toLowerCase().indexOf(code.toLowerCase()) === -1)
      ? (code + " " + name) : name;
    label = label.replace(/[$#]/g, " ").replace(/\s+/g, " ").trim();
    var eps = [];
    var parts = urlText.split("#");
    for (var pi = 0; pi < parts.length; pi++) {
      var entry = text(parts[pi]);
      if (!entry) continue;
      var sep = entry.indexOf("$");
      var epName = "", raw = "";
      if (sep > 0) {
        epName = text(entry.slice(0, sep));
        raw = decryptLvdou(text(entry.slice(sep + 1)));
      } else {
        raw = decryptLvdou(entry);
      }
      if (!raw) continue;
      eps.push({ name: epName || ("第" + (eps.length + 1) + "集"), raw: raw });
    }
    if (eps.length) lines.push({ label: label, code: code, name: name, eps: eps });
  }
  return lines;
}

async function fetchDetail(host, vid) {
  var data = await cmsGet(host, "video_detail", { id: vid });
  var vod = data.data;
  if (!vod || typeof vod !== "object") {
    throw new Error("影探4K：未找到该影片（id=" + vid + "），可能已下架");
  }
  return vod;
}

function parseDetailLink(link) {
  var s = text(link);
  var m = /^yingtan:(\d+)$/.exec(s);
  if (m) return { vid: m[1], line: -1, ep: -1 };
  m = /^yingtan:(\d+):(\d+):(\d+)$/.exec(s);
  if (m) return { vid: m[1], line: Number(m[2]), ep: Number(m[3]) };
  m = /^(\d+)$/.exec(s);
  if (m) return { vid: m[1], line: -1, ep: -1 };
  return null;
}

async function loadDetail(link) {
  var ref = parseDetailLink(link);
  if (!ref || !ref.vid) throw new Error("无法识别的详情链接");
  var host = DEFAULT_HOST;
  var vod = await fetchDetail(host, ref.vid);
  var lines = parseLines(vod);
  var year = text(vod.vod_year);
  var area = text(vod.vod_area);
  var lang = text(vod.vod_lang);
  var remarks = text(vod.vod_remarks);
  var score = text(vod.vod_score);
  var classes = splitCsv(vod.vod_class);
  var actors = splitCsv(vod.vod_actor);
  var director = text(vod.vod_director);
  var content = text(vod.vod_content).replace(/\s+/g, " ").trim();
  var descParts = [];
  var meta = [];
  if (year) meta.push("年份：" + year);
  if (area) meta.push("地区：" + area);
  if (lang) meta.push("语言：" + lang);
  if (meta.length) descParts.push(meta.join("｜"));
  if (classes.length) descParts.push("类型：" + classes.join("、"));
  if (director) descParts.push("导演：" + director);
  if (actors.length) descParts.push("演员：" + actors.join("、"));
  if (score && score !== "0.0") descParts.push("评分：" + score);
  if (remarks) descParts.push("站方标注：" + remarks + "（后台手填文本，未经实测，不代表真实分辨率）");
  if (content) descParts.push("简介：" + content);
  if (lines.length) {
    descParts.push("线路：" + lines.map(function (l) { return l.label; }).join(" / "));
  }
  var subParts = [];
  if (remarks) subParts.push(remarks);
  if (year) subParts.push(year);
  if (area) subParts.push(area);
  var pic = text(vod.vod_pic);
  var item = {
    id: "yingtan:" + ref.vid,
    type: "url",
    mediaType: mediaTypeOf(vod.type_id),
    title: text(vod.vod_name) || ref.vid,
    subtitle: subParts.join(" · "),
    posterPath: pic,
    backdropPath: pic,
    coverUrl: pic,
    releaseDate: year,
    description: descParts.join("\n"),
    link: "yingtan:" + ref.vid
  };
  if (classes.length) {
    item.genreItems = classes.map(function (c) { return { id: c, title: c }; });
  }
  var peoples = [];
  if (director) peoples.push({ id: director, title: director, role: "导演" });
  for (var ai = 0; ai < actors.length; ai++) {
    peoples.push({ id: actors[ai], title: actors[ai], role: "演员" });
  }
  if (peoples.length) item.peoples = peoples;
  var eps = [];
  for (var li = 0; li < lines.length; li++) {
    var line = lines[li];
    var multi = line.eps.length > 1;
    for (var ei = 0; ei < line.eps.length; ei++) {
      var ep = line.eps[ei];
      eps.push({
        id: "yingtan:" + ref.vid + ":" + li + ":" + ei,
        type: "url",
        mediaType: item.mediaType,
        title: multi ? ep.name : line.label,
        subtitle: line.label,
        episode: ei + 1,
        posterPath: pic,
        link: "yingtan:" + ref.vid + ":" + li + ":" + ei
      });
    }
  }
  if (eps.length) item.episodeItems = eps;
  return item;
}

/* ---------------- 资源 ---------------- */

async function loadResource(params) {
  params = params || {};
  var ref = parseDetailLink(params.link || params.id || "");
  if (!ref || !ref.vid) return [];
  var host = hostOf(params);
  var parseHost = parseHostOf(params);
  var vod;
  try {
    vod = await fetchDetail(host, ref.vid);
  } catch (e) {
    return [];
  }
  var lines = parseLines(vod);
  if (!lines.length) return [];
  // 指定了某集：只解析那一集；没指定（点详情本身）：每条线路取第 1 集。
  var targets = [];
  if (ref.line >= 0 && ref.ep >= 0) {
    if (ref.line < lines.length && ref.ep < lines[ref.line].eps.length) {
      targets.push({ line: lines[ref.line], ep: lines[ref.line].eps[ref.ep] });
    }
  } else {
    for (var i = 0; i < lines.length; i++) {
      targets.push({ line: lines[i], ep: lines[i].eps[0] });
    }
  }
  var resources = [];
  for (var t = 0; t < targets.length; t++) {
    var line = targets[t].line;
    var ep = targets[t].ep;
    var raw = ep.raw;
    var name = line.label + (line.eps.length > 1 ? " · " + ep.name : "");
    if (isStream(raw)) {
      // m3u8/mpd 直出，不用解析（照原蜘蛛）。
      resources.push({
        name: name,
        description: "流媒体直链，无需解析",
        url: raw,
        customHeaders: { "User-Agent": UA },
        playerType: "app"
      });
    } else if (is4kSource(raw)) {
      // 4K 直链在源站是 404，必须经 parsesId=6 换链（照原蜘蛛）。
      var real = await parseUrl(parseHost, raw, PARSE_ID_4K);
      if (real) {
        resources.push({
          name: name,
          description: "放映室解析（parsesId=6）换链",
          url: real,
          customHeaders: { "User-Agent": UA },
          playerType: "app"
        });
      } else {
        // 照原蜘蛛回退原链，但原链在源站是 404，播不了，名字里标明。
        resources.push({
          name: name + " · 原链（解析失败）",
          description: "解析服务当前返回失败；原链在源站是 404，等解析恢复再试",
          url: raw,
          customHeaders: { "User-Agent": UA },
          playerType: "app"
        });
      }
    } else {
      // 网页地址（腾讯/爱奇艺/芒果/优酷/B站）走 parsesId=5；失败就跳过，
      // 网页本身不是可播地址（照原蜘蛛）。
      var web = await parseUrl(parseHost, raw, PARSE_ID_WEB);
      if (web) {
        resources.push({
          name: name,
          description: "放映室解析（parsesId=5）",
          url: web,
          customHeaders: { "User-Agent": UA },
          playerType: "app"
        });
      }
    }
  }
  return resources;
}

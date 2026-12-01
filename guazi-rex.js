/**
 * 瓜子影视 · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox Python 爬虫「瓜子影视.py」（clun.top/py/guazi.py，
 * 原 jsdmirror 地址已 404）按 Rex 官方文档 https://modules.rexnow.app/guide/
 * 的要求改写成 Rex / Forward 通用 Widget。规范：0.0.7 内核
 * （requiredVersion "0.0.7"），contentType "video"。
 *
 * 接口实测（2026-11-28，直连，不用登录、不用付费）：
 *   - App 加密接口，14 个备用域名，默认 https://apinew.uozvr.com。
 *     每次请求：AES-128-CBC 加密业务参数（固定 key/iv）→ request_key（hex 大写），
 *     RSA-1024 PKCS#1 v1.5 加密 {"iv","key"} → keys（base64），
 *     MD5 签名（大写）。响应 data 里是 response_key + keys，
 *     用内置 RSA 私钥解出会话 key/iv，再 AES 解出业务 JSON。
 *     py 文件注释说内置 RSA 公钥私钥不是一对、注定解不开 —— 实测是错的：
 *     真请求走完全流程（注册 → 刷新 → 列表/搜索/详情/播放）全部通，
 *     openssl 也证实私钥能解出服务端返回的 keys。
 *   - 注册：POST /App/Authentication/Device/signUp（新设备），
 *     登录：POST /App/Authentication/Device/signIn，
 *     刷新：POST /App/Authentication/Authenticator/refresh（token 约 1 小时过期）。
 *   - 分类：POST /App/IndexList/indexList（tid：电影 1 / 电视剧 2 / 动漫 4 /
 *     综艺 3 / 短剧 64；area / year / sort：d_id 最新、d_hits 最热、d_score 推荐；
 *     每页 30 条，电影总数 43338）。
 *   - 搜索：POST /App/Index/findMoreVod（搜“流浪地球” 100 条）。
 *   - 详情：POST /App/IndexPlay/playInfo（vodInfo）+ POST /App/Resource/Vurl/show
 *    （剧集的分集就是 list，每集一个 vurl_id；电影只有 1 条）。
 *   - 播放：POST /App/Resource/VurlDetail/showOne（每集按分辨率 480/720/1080
 *     各有 param，空 param 的跳过），返回真实 m3u8 直链
 *     （实测 https://vd.wmvbo.com/.../index.m3u8，拉得到 #EXTM3U）。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadCategory（分类 + 地区 + 年份 + 排序 + 页码）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串 "guazi:<vod_id>"；找不到时抛错，
 *         不返回 null；剧集分集在 relatedItems 里）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"；
 *         每集按分辨率各返回一条 m3u8，最高清在前）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 首次使用会自动注册一台虚拟设备并拿 token，存在模块存储里，不用填账号。
 *      token 约 1 小时过期，模块会自动刷新；刷新失败会自动重新注册。
 *   3. 接口域名失效时，在 Rex 的模块设置里改 host，或留空走内置 14 个域名轮询。
 *   4. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http / Widget.storage；
 * 跨调用不依赖全局变量留下的状态。AES / MD5 / RSA（含 BigInt 幂运算）都是
 * 模块内纯 JS 实现，不依赖任何外部库。如果 Rex 运行环境不支持 BigInt，
 * RSA 加解密无法进行，模块会直接报“环境不支持 BigInt”。
 */

var WidgetMetadata = {
  id: "guazi.rex",
  title: "瓜子影视",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "瓜子影视（App 加密接口）：电影/电视剧/动漫/综艺/短剧，自动设备注册，播放给 m3u8 直链",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "接口地址",
      type: "input",
      value: "https://apinew.uozvr.com",
      description: "连不上时换一个备用域名；留空走内置 14 个域名轮询"
    }
  ],
  modules: [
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
            { title: "电视剧", value: "2" },
            { title: "动漫", value: "4" },
            { title: "综艺", value: "3" },
            { title: "短剧", value: "64" }
          ]
        },
        {
          name: "area",
          title: "地区",
          type: "enumeration",
          value: "0",
          enumOptions: [
            { title: "全部", value: "0" },
            { title: "大陆", value: "大陆" },
            { title: "香港", value: "香港" },
            { title: "台湾", value: "台湾" },
            { title: "美国", value: "美国" },
            { title: "韩国", value: "韩国" },
            { title: "日本", value: "日本" },
            { title: "英国", value: "英国" },
            { title: "法国", value: "法国" },
            { title: "泰国", value: "泰国" },
            { title: "印度", value: "印度" },
            { title: "其他", value: "其他" }
          ]
        },
        {
          name: "year",
          title: "年份",
          type: "enumeration",
          value: "0",
          enumOptions: [
            { title: "全部", value: "0" },
            { title: "2026", value: "2026" },
            { title: "2025", value: "2025" },
            { title: "2024", value: "2024" },
            { title: "2023", value: "2023" },
            { title: "2022", value: "2022" },
            { title: "2021", value: "2021" },
            { title: "2020", value: "2020" },
            { title: "2019", value: "2019" },
            { title: "2018", value: "2018" },
            { title: "2017", value: "2017" },
            { title: "2016", value: "2016" },
            { title: "2015", value: "2015" },
            { title: "2014", value: "2014" },
            { title: "2013", value: "2013" },
            { title: "2012", value: "2012" },
            { title: "2011", value: "2011" },
            { title: "2010", value: "2010" },
            { title: "2009", value: "2009" },
            { title: "2008", value: "2008" },
            { title: "2007", value: "2007" },
            { title: "2006", value: "2006" },
            { title: "2005", value: "2005" },
            { title: "更早", value: "2004" }
          ]
        },
        {
          name: "sort",
          title: "排序",
          type: "enumeration",
          value: "d_id",
          enumOptions: [
            { title: "最新", value: "d_id" },
            { title: "最热", value: "d_hits" },
            { title: "推荐", value: "d_score" }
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
    id: "search-guazi",
    title: "搜索瓜子影视",
    functionName: "search",
    type: "video"
  }
};

/* ---------------- 常量（与 py 爬虫一致） ---------------- */

var UA = "Lavf/57.83.100";
var APP_CODE = "GZ0369";
var APP_VERSION = "2604028";
var PACKAGE_NAME = "com.ae06aebdbb.y286327f5a.ofe849883320260517";
var APP_VER = "3.0.3.2";
var PHONE_MODEL = "xiaomi-25031";
var DEVICE_OLD_KEY = "aLFBMWpxBrIDAD1Si/KVvm41";
var SIGN_SUFFIX = "*&zvdvdvddbfikkkumtmdwqppp?|4Y!s!2br";
var PLAY_REFERER = "http://WJiZxLXA2.com/";

var HOSTS = [
  "https://apinew.uozvr.com",
  "https://api.w32z7vtd.com",
  "https://api.6a7nnf7.com",
  "https://api.umygrx3.com",
  "https://api.rmedphk.com",
  "https://apinew.qksov.com",
  "https://apinew.qwepe.com",
  "https://gzapi.45366fut.com",
  "https://gzapi.n55zw7th.com",
  "https://gzapi.tt9butrf.com",
  "https://gzapi.unggfd5u.com",
  "https://api.27yyukw.com",
  "https://api.2xvd33x.com",
  "https://api.wsz9yan.com"
];

var AES_KEY = "OITxa5OqAYjhswxx";
var AES_IV = "rCMNwZASNBKZ8mXV";

var RSA_PUBLIC_KEY = "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDUM5+/y8sPsWkd1/RQS64X259EUwxFXFE5HlA65MqrxnPs0JqoSRojSDy5QhwvROlaD6TwRQHKMY2OAZ6SnQeUJsChTEFIR9qUkwrs3/MVUMxjsv6JS6Oe/juclyJGTgVmDhB55EafXsD0SQYVj/QXXsxR6ewR5E2kL52yAAD4yQIDAQAB";

var RSA_PRIVATE_KEY = "-----BEGIN RSA PRIVATE KEY-----\n"
  + "MIICdgIBADANBgkqhkiG9w0BAQEFAASCAmAwggJcAgEAAoGAe6hKrWLi1zQmjTT1\n"
  + "ozbE4QdFeJGNxubxld6GrFGximxfMsMB6BpJhpcTouAqywAFppiKetUBBbXwYsYU\n"
  + "1wNr648XVmPmCMCy4rY8vdliFnbMUj086DU6Z+/oXBdWU3/b1G0DN3E9wULRSwcK\n"
  + "ZT3wj/cCI1vsCm3gj2R5SqkA9Y0CAwEAAQKBgAJH+4CxV0/zBVcLiBCHvSANm0l7\n"
  + "HetybTh/j2p0Y1sTXro4ALwAaCTUeqdBjWiLSo9lNwDHFyq8zX90+gNxa7c5EqcW\n"
  + "V9FmlVXr8VhfBzcZo1nXeNdXFT7tQ2yah/odtdcx+vRMSGJd1t/5k5bDd9wAvYdI\n"
  + "DblMAg+wiKKZ5KcdAkEA1cCakEN4NexkF5tHPRrR6XOY/XHfkqXxEhMqmNbB9U34\n"
  + "saTJnLWIHC8IXys6Qmzz30TtzCjuOqKRRy+FMM4TdwJBAJQZFPjsGC+RqcG5UvVM\n"
  + "iMPhnwe/bXEehShK86yJK/g/UiKrO87h3aEu5gcJqBygTq3BBBoH2md3pr/W+hUM\n"
  + "WBsCQQChfhTIrdDinKi6lRxrdBnn0Ohjg2cwuqK5zzU9p/N+S9x7Ck8wUI53DKm8\n"
  + "jUJE8WAG7WLj/oCOWEh+ic6NIwTdAkEAj0X8nhx6AXsgCYRql1klbqtVmL8+95KZ\n"
  + "K7PnLWG/IfjQUy3pPGoSaZ7fdquG8bq8oyf5+dzjE/oTXcByS+6XRQJAP/5ciy1b\n"
  + "L3NhUhsaOVy55MHXnPjdcTX0FaLi+ybXZIfIQ2P4rb19mVq1feMbCXhz+L1rG8oa\n"
  + "t5lYKfpe8k83ZA==\n"
  + "-----END RSA PRIVATE KEY-----";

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
function storeRemove(key) {
  try {
    if (typeof Widget !== "undefined" && Widget.storage && Widget.storage.remove) {
      Widget.storage.remove(key);
      return;
    }
  } catch (e) {}
  delete _mem[key];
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

function formEncode(obj) {
  var parts = [];
  var keys = Object.keys(obj || {});
  for (var i = 0; i < keys.length; i++) {
    var v = obj[keys[i]];
    if (v === undefined || v === null) v = "";
    parts.push(encodeURIComponent(keys[i]) + "=" + encodeURIComponent(String(v)));
  }
  return parts.join("&");
}

function parseQuery(qs) {
  var out = {};
  var parts = String(qs || "").split("&");
  for (var i = 0; i < parts.length; i++) {
    var kv = parts[i].split("=");
    if (kv.length < 2 || !kv[0]) continue;
    out[decodeURIComponent(kv[0])] = decodeURIComponent(kv.slice(1).join("="));
  }
  return out;
}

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

/* ---------------- RSA-1024 PKCS#1 v1.5（BigInt） ---------------- */

function _needBigInt() {
  if (typeof BigInt === "undefined") throw new Error("当前 Rex 环境不支持 BigInt，无法完成 RSA 加解密");
}
function _derRead(buf, pos) {
  var tag = buf[pos];
  var lenByte = buf[pos + 1];
  var len, hlen;
  if (lenByte & 0x80) {
    var n = lenByte & 0x7F;
    len = 0;
    for (var i = 0; i < n; i++) len = (len << 8) | buf[pos + 2 + i];
    hlen = 2 + n;
  } else {
    len = lenByte;
    hlen = 2;
  }
  return { tag: tag, len: len, headerLen: hlen, valueStart: pos + hlen, totalLen: hlen + len };
}
function _derChildren(buf, pos) {
  var top = _derRead(buf, pos);
  var kids = [];
  var p = top.valueStart;
  var end = p + top.len;
  while (p < end) {
    var kid = _derRead(buf, p);
    kids.push(kid);
    p += kid.totalLen;
  }
  return kids;
}
function _derIntBytes(buf, node) {
  var v = buf.slice(node.valueStart, node.valueStart + node.len);
  while (v.length > 1 && v[0] === 0) v = v.slice(1);
  return v;
}
function _bytesToBigInt(bytes) {
  return BigInt("0x" + (bytesToHex(bytes) || "0"));
}
function _bigIntToBytes(n, len) {
  var hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  while (hex.length < len * 2) hex = "00" + hex;
  return hexToBytes(hex);
}
function _modPow(base, exp, mod) {
  var result = BigInt(1);
  var b = base % mod;
  var e = exp;
  while (e > BigInt(0)) {
    if ((e & BigInt(1)) === BigInt(1)) result = (result * b) % mod;
    e >>= BigInt(1);
    b = (b * b) % mod;
  }
  return result;
}

var _rsaPubCache = null;
function _rsaPublic() {
  if (_rsaPubCache) return _rsaPubCache;
  _needBigInt();
  var der = base64Decode(RSA_PUBLIC_KEY);
  var topKids = _derChildren(der, 0);
  var bitString = topKids[1];
  var inner = bitString.valueStart + 1; // 跳过 BIT STRING 的 unused-bits 字节
  var rsaKids = _derChildren(der, inner);
  var n = _bytesToBigInt(_derIntBytes(der, rsaKids[0]));
  var e = _bytesToBigInt(_derIntBytes(der, rsaKids[1]));
  _rsaPubCache = { n: n, e: e, k: Math.ceil(n.toString(2).length / 8) };
  return _rsaPubCache;
}

var _rsaPrivCache = null;
function _rsaPrivate() {
  if (_rsaPrivCache) return _rsaPrivCache;
  _needBigInt();
  var pem = RSA_PRIVATE_KEY.replace(/-----BEGIN RSA PRIVATE KEY-----/, "")
    .replace(/-----END RSA PRIVATE KEY-----/, "").replace(/\s+/g, "");
  var der = base64Decode(pem);
  // 注意：文件头写的是 RSA PRIVATE KEY，但内容实际是 PKCS#8 PrivateKeyInfo：
  // SEQ { 版本, 算法 SEQ, OCTET STRING（里面才是 PKCS#1）}，要先拆一层。
  var outer = _derChildren(der, 0);
  var innerDer = der.slice(outer[2].valueStart, outer[2].valueStart + outer[2].len);
  var kids = _derChildren(innerDer, 0);
  var n = _bytesToBigInt(_derIntBytes(innerDer, kids[1]));
  var d = _bytesToBigInt(_derIntBytes(innerDer, kids[3]));
  _rsaPrivCache = { n: n, d: d, k: Math.ceil(n.toString(2).length / 8) };
  return _rsaPrivCache;
}

function rsaEncrypt(text) {
  var pub = _rsaPublic();
  var msg = utf8Bytes(text);
  if (msg.length > pub.k - 11) throw new Error("RSA 加密：明文太长");
  var psLen = pub.k - msg.length - 3;
  var em = [0x00, 0x02];
  for (var i = 0; i < psLen; i++) {
    var b = 0;
    while (b === 0) b = Math.floor(Math.random() * 256);
    em.push(b);
  }
  em.push(0x00);
  for (var j = 0; j < msg.length; j++) em.push(msg[j]);
  var c = _modPow(_bytesToBigInt(em), pub.e, pub.n);
  return base64Encode(_bigIntToBytes(c, pub.k));
}

function rsaDecrypt(b64) {
  var priv = _rsaPrivate();
  var c = _bytesToBigInt(base64Decode(b64));
  var m = _modPow(c, priv.d, priv.n);
  var em = _bigIntToBytes(m, priv.k);
  if (em[0] !== 0 || em[1] !== 2) throw new Error("RSA 解密：填充不对");
  var sep = -1;
  for (var i = 2; i < em.length; i++) {
    if (em[i] === 0) { sep = i; break; }
  }
  if (sep < 0) throw new Error("RSA 解密：找不到分隔符");
  return utf8Decode(em.slice(sep + 1));
}

/* ---------------- 设备注册与请求 ---------------- */

function getDevice() {
  var id = storeGet("gz_deviceId");
  var key = storeGet("gz_deviceKey");
  if (!id || !key) {
    id = String(864150060000000 + Math.floor(Math.random() * 10000));
    key = randomHex(40);
    storeSet("gz_deviceId", id);
    storeSet("gz_deviceKey", key);
  }
  return { id: id, key: key };
}

function hostList(configured) {
  var list = [];
  var seen = {};
  var first = String(configured || "").replace(/\/+$/, "");
  if (first) { list.push(first); seen[first] = true; }
  for (var i = 0; i < HOSTS.length; i++) {
    if (!seen[HOSTS[i]]) { list.push(HOSTS[i]); seen[HOSTS[i]] = true; }
  }
  return list;
}

function apiHeaders(host, deviceId) {
  return {
    "User-Agent": UA,
    "code": APP_CODE,
    "deviceId": deviceId,
    "lang": "zh_cn",
    "Cache-Control": "no-cache",
    "Content-Type": "application/x-www-form-urlencoded",
    "Version": APP_VERSION,
    "PackageName": PACKAGE_NAME,
    "Ver": APP_VER,
    "api-ver": APP_VER,
    "Referer": host
  };
}

// 单次加密请求（不轮询域名、不管 token）：返回 { data, msg, code }
async function apiCallOnce(host, path, params, token) {
  token = token || "";
  var request_key = aesEncryptHex(JSON.stringify(params), AES_KEY, AES_IV);
  var keys = rsaEncrypt(JSON.stringify({ iv: AES_IV, key: AES_KEY }));
  var t = String(Math.floor(Date.now() / 1000));
  var signStr = "token_id=,token=" + token + ",phone_type=1,request_key=" + request_key
    + ",app_id=1,time=" + t + ",keys=" + keys + SIGN_SUFFIX;
  var signature = md5(signStr).toUpperCase();
  var body = formEncode({
    token: token,
    token_id: "",
    phone_type: "1",
    time: t,
    phone_model: PHONE_MODEL,
    keys: keys,
    request_key: request_key,
    signature: signature,
    app_id: "1",
    ad_version: "1"
  });
  var dev = getDevice();
  var r = await Widget.http.post(host + path, body, { headers: apiHeaders(host, dev.id) });
  var resp = typeof r.data === "string" ? JSON.parse(r.data) : r.data;
  if (!resp || typeof resp !== "object") throw new Error("瓜子影视响应不是 JSON");
  if (resp.code !== 200) throw new Error("瓜子影视业务错误 " + resp.code + "：" + (resp.msg || ""));
  var d = resp.data || {};
  if (!d.response_key || !d.keys) throw new Error("瓜子影视响应缺少 response_key/keys");
  var keyInfo = JSON.parse(rsaDecrypt(d.keys));
  if (!keyInfo.key || !keyInfo.iv) throw new Error("瓜子影视响应 keys 里没有 key/iv");
  var plain = aesDecryptHex(d.response_key, keyInfo.key, keyInfo.iv);
  return { data: JSON.parse(plain), msg: resp.msg || "", code: resp.code };
}

// 带域名轮询的加密请求；host 由 globalParams 传进来
async function apiCall(path, params, token, configuredHost) {
  var hosts = hostList(configuredHost);
  var lastErr = null;
  var tries = Math.min(hosts.length, 5);
  for (var i = 0; i < tries; i++) {
    try {
      var res = await apiCallOnce(hosts[i], path, params, token);
      storeSet("gz_host", hosts[i]);
      return res;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("瓜子影视请求失败");
}

function saveAuth(data, msg) {
  if (!data || !data.token) return false;
  storeSet("gz_token", data.token);
  if (data.app_user_id) storeSet("gz_token_id", data.app_user_id);
  var now = Math.floor(Date.now() / 1000);
  var exp = now + 3600;
  var m = /(\d{10})/.exec(String(msg || ""));
  if (m) exp = Number(m[1]);
  storeSet("gz_token_exp", String(exp));
  return true;
}

// 认证类请求（注册/登录/刷新）：不走 ensureAuth，避免递归
async function authRequest(path, params, token, configuredHost) {
  var res = await apiCall(path, params, token, configuredHost);
  return res;
}

async function ensureAuth(configuredHost) {
  var token = storeGet("gz_token");
  var tokenId = storeGet("gz_token_id");
  var exp = Number(storeGet("gz_token_exp") || 0);
  var now = Math.floor(Date.now() / 1000);
  if (token && tokenId && exp > now + 60) {
    return { token: token, token_id: tokenId };
  }
  // token 还在但快过期：先刷新
  if (token && tokenId) {
    try {
      var rf = await authRequest("/App/Authentication/Authenticator/refresh", {}, token, configuredHost);
      if (rf.data && rf.data.token && saveAuth(rf.data, rf.msg)) {
        return { token: rf.data.token, token_id: rf.data.app_user_id || tokenId };
      }
    } catch (e) {}
  }
  // 重新注册（已注册过的走登录）
  var dev = getDevice();
  var registered = storeGet("gz_registered") === "1";
  var paths = registered
    ? ["/App/Authentication/Device/signIn"]
    : ["/App/Authentication/Device/signUp", "/App/Authentication/Device/signIn"];
  for (var i = 0; i < paths.length; i++) {
    var p = paths[i];
    var params = p.indexOf("signUp") >= 0
      ? { new_key: dev.key, old_key: DEVICE_OLD_KEY, phone_type: 1, code: "" }
      : { new_key: dev.key, old_key: DEVICE_OLD_KEY };
    try {
      var rr = await authRequest(p, params, "", configuredHost);
      if (rr.data && rr.data.token && saveAuth(rr.data, rr.msg)) {
        storeSet("gz_registered", "1");
        return { token: rr.data.token, token_id: rr.data.app_user_id || "" };
      }
    } catch (e) {}
  }
  throw new Error("瓜子影视设备注册失败，请稍后重试");
}

// 业务请求：自动带 token，失败时重新认证一次再试
async function bizCall(path, params, configuredHost, auth) {
  auth = auth || (await ensureAuth(configuredHost));
  try {
    var res = await apiCall(path, params, auth.token, configuredHost);
    return res.data;
  } catch (e) {
    storeRemove("gz_token");
    storeRemove("gz_token_exp");
    var auth2 = await ensureAuth(configuredHost);
    var res2 = await apiCall(path, params, auth2.token, configuredHost);
    return res2.data;
  }
}

/* ---------------- 列表映射 ---------------- */

function mapItem(it) {
  var continu = String(it.vod_continu == null ? "0" : it.vod_continu);
  var isMovie = continu === "0";
  var remarks = isMovie ? "电影" : ("更新至" + continu + "集");
  var sub = [];
  if (it.vod_title) sub.push(clean(it.vod_title));
  sub.push(remarks);
  if (it.vod_scroe) sub.push("评分 " + it.vod_scroe);
  if (it.vod_year) sub.push(String(it.vod_year));
  if (it.vod_area) sub.push(it.vod_area);
  var desc = (it.vod_name || "") + "（" + remarks + "）";
  if (it.vod_actor) desc += "\n主演：" + it.vod_actor;
  return {
    id: "guazi:" + it.vod_id,
    type: "url",
    mediaType: isMovie ? "movie" : "tv",
    title: it.vod_name || "",
    subtitle: sub.join(" · "),
    posterPath: it.vod_pic || "",
    backdropPath: it.vod_pic || "",
    coverUrl: it.vod_pic || "",
    releaseDate: String(it.vod_year || ""),
    description: desc,
    link: "guazi:" + it.vod_id
  };
}

function pageOf(params) {
  var p = params && params.page ? Number(params.page) : 1;
  if (!p || p < 1) p = 1;
  return p;
}

/* ---------------- 入口 ---------------- */

async function loadCategory(params) {
  params = params || {};
  var tid = String(params.tid || "1");
  var data = await bizCall("/App/IndexList/indexList", {
    area: String(params.area || "0"),
    year: String(params.year || "0"),
    pageSize: "30",
    sort: String(params.sort || "d_id"),
    page: String(pageOf(params)),
    tid: tid
  }, params.host);
  var list = (data && data.list) || [];
  return list.map(mapItem);
}

async function search(params) {
  params = params || {};
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var data = await bizCall("/App/Index/findMoreVod", {
    keywords: keyword,
    order_val: "1",
    page: "1"
  }, params.host);
  var list = (data && data.list) || [];
  return list.map(mapItem);
}

async function loadDetail(link) {
  var rawLink = String(link || "").trim();
  var m = /^guazi:(\d+)$/.exec(rawLink);
  if (!m) throw new Error("无法识别的瓜子影视详情链接");
  var vodId = m[1];
  var auth = await ensureAuth();
  var t = String(Math.floor(Date.now() / 1000));
  var info = await bizCall("/App/IndexPlay/playInfo", {
    token_id: auth.token_id,
    vod_id: vodId,
    mobile_time: t,
    token: auth.token
  }, undefined, auth);
  var vurl = await bizCall("/App/Resource/Vurl/show", {
    vurl_cloud_id: "2",
    vod_d_id: vodId
  }, undefined, auth);
  var vod = (info && info.vodInfo) || null;
  if (!vod || !vod.vod_name) throw new Error("详情为空，可能已下线或链接失效");
  var continu = String(vod.vod_continu == null ? "0" : vod.vod_continu);
  var isMovie = continu === "0";
  var sub = [];
  if (vod.vod_title) sub.push(clean(vod.vod_title));
  sub.push(isMovie ? "电影" : (vod.new_continue || ("更新至" + continu + "集")));
  if (vod.vod_scroe) sub.push("评分 " + vod.vod_scroe);
  if (vod.vod_year) sub.push(String(vod.vod_year));
  if (vod.vod_area) sub.push(vod.vod_area);
  var lines = [];
  if (vod.vod_use_content) lines.push(clean(vod.vod_use_content));
  if (vod.vod_director) lines.push("导演：" + vod.vod_director);
  if (vod.vod_actor) lines.push("主演：" + vod.vod_actor);
  var item = {
    id: "guazi:" + vodId,
    type: "url",
    mediaType: isMovie ? "movie" : "tv",
    title: vod.vod_name,
    subtitle: sub.join(" · "),
    posterPath: vod.vod_pic || "",
    backdropPath: vod.vod_pic || "",
    coverUrl: vod.vod_pic || "",
    releaseDate: String(vod.vod_year || ""),
    description: lines.join("\n"),
    link: "guazi:" + vodId
  };
  var tags = (vod.videoTag && vod.videoTag.slice) ? vod.videoTag : [];
  if (tags.length) {
    item.genreItems = tags.map(function (tg) { return { id: tg, title: tg }; });
  }
  var peoples = [];
  if (vod.vod_director) {
    peoples.push({ id: vod.vod_director, title: vod.vod_director, role: "导演" });
  }
  if (vod.vod_actor) {
    var actors = String(vod.vod_actor).split(/[,，、]/);
    for (var ai = 0; ai < actors.length; ai++) {
      var an = clean(actors[ai]);
      if (an) peoples.push({ id: an, title: an, role: "演员" });
    }
  }
  if (peoples.length) item.peoples = peoples;
  var eps = [];
  var list = (vurl && vurl.list) || [];
  for (var ei = 0; ei < list.length; ei++) {
    var ep = list[ei];
    var play = ep.play || {};
    var ress = [];
    var rk = Object.keys(play);
    for (var ri = 0; ri < rk.length; ri++) {
      if (/^\d+$/.test(rk[ri]) && play[rk[ri]] && play[rk[ri]].param) ress.push(rk[ri]);
    }
    ress.sort(function (a, b) { return Number(b) - Number(a); });
    var epTitle = String(ep.title || "");
    var title = isMovie ? "正片"
      : (/^\d+$/.test(epTitle) ? ("第" + epTitle + "集") : (epTitle || ("第" + (ei + 1) + "集")));
    eps.push({
      id: "guazi:" + vodId + ":" + ep.id,
      type: "url",
      mediaType: isMovie ? "movie" : "tv",
      title: title,
      subtitle: ress.length ? ress.join("P / ") + "P" : "",
      posterPath: vod.vod_pic || "",
      backdropPath: vod.vod_pic || "",
      coverUrl: vod.vod_pic || "",
      link: "guazi:" + vodId + ":" + ep.id
    });
  }
  if (eps.length) item.relatedItems = eps;
  return item;
}

async function loadResource(params) {
  params = params || {};
  var rawLink = String(params.link || params.id || "").trim();
  var m = /^guazi:(\d+)(?::(\d+))?$/.exec(rawLink);
  if (!m) return [];
  var vodId = m[1];
  var vurlId = m[2] || null;
  var vurl = await bizCall("/App/Resource/Vurl/show", {
    vurl_cloud_id: "2",
    vod_d_id: vodId
  }, params.host);
  var list = (vurl && vurl.list) || [];
  if (!list.length) return [];
  var item = null;
  if (vurlId) {
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(vurlId)) { item = list[i]; break; }
    }
  }
  if (!item) item = list[0];
  var play = item.play || {};
  var ress = [];
  var rk = Object.keys(play);
  for (var ri = 0; ri < rk.length; ri++) {
    if (/^\d+$/.test(rk[ri]) && play[rk[ri]] && play[rk[ri]].param) ress.push(rk[ri]);
  }
  ress.sort(function (a, b) { return Number(b) - Number(a); });
  var epTitle = String(item.title || "");
  var epName = /^\d+$/.test(epTitle) ? ("第" + epTitle + "集") : "正片";
  var out = [];
  for (var rj = 0; rj < ress.length; rj++) {
    var res = ress[rj];
    var entry = play[res];
    var p = parseQuery(entry.param);
    p.resolution = res;
    try {
      var d = await bizCall("/App/Resource/VurlDetail/showOne", p, params.host);
      if (d && d.url) {
        out.push({
          name: epName + " · " + res + "P",
          description: "瓜子影视 " + res + "P 直链",
          url: d.url,
          customHeaders: { "User-Agent": UA, "Referer": PLAY_REFERER },
          playerType: "app"
        });
      }
    } catch (e) {}
  }
  return out;
}

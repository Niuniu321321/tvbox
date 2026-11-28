/**
 * AVDB · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox 的 AVDB Python 蜘蛛（JavDB 接口）按 Rex 官方文档
 * https://modules.rexnow.app/guide/ 的要求改写成 Rex / Forward 通用 Widget。
 * 规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 *
 * 包含的入口（按官方要求的方法名，缺一不可的都写了）：
 *   列表：loadPlayback（热播榜）、loadRank（榜单）、loadLatest（最新发布）、
 *         loadTop250、loadRecommend（热门推荐）、loadTag（分类专区）、loadActor（女优专区）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串；找不到时抛错，不返回 null）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"）
 *   播放直链：GetAV / 123AV / MissAV / KanAV + 预告片；磁力以资源行返回，
 *   Rex 不能直接播磁力，需复制到下载器或提交 115 离线。
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. 在 Rex 的模块设置里填 JavDB 账号和密码（只存在你自己的 Rex 里，
 *      不要发给任何人，包括我）。不填的话榜单和搜索是空的，和 TVBox 版一样。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断；测试页不转发 Cookie，JavDB 登录请在 Rex 里测。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http / Widget.storage；
 * 跨调用的状态（登录 token）放 Widget.storage，不依赖上一次调用的全局变量。
 */

var WidgetMetadata = {
  id: "avdb.rex",
  title: "AVDB",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "JavDB 榜单、最新、分类、女优与搜索；详情经 GetAV / 123AV / MissAV / KanAV 直播",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "JavDB 接口地址",
      type: "input",
      value: "https://jdforrepam.com",
      description: "主站域名失效时再改"
    },
    {
      name: "javdb_user",
      title: "JavDB 账号",
      type: "input",
      value: "",
      description: "不填则榜单和搜索为空"
    },
    {
      name: "javdb_pass",
      title: "JavDB 密码",
      type: "input",
      value: "",
      description: "只保存在你自己的 Rex 里，不要发给任何人"
    }
  ],
  modules: [
    {
      id: "loadPlayback",
      title: "热播榜",
      functionName: "loadPlayback",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "period",
          title: "时段",
          type: "enumeration",
          value: "daily",
          enumOptions: [
            { title: "日榜", value: "daily" },
            { title: "周榜", value: "weekly" },
            { title: "月榜", value: "monthly" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadRank",
      title: "榜单",
      functionName: "loadRank",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "rankType",
          title: "榜单",
          type: "enumeration",
          value: "0",
          enumOptions: [
            { title: "有码榜", value: "0" },
            { title: "无码榜", value: "1" },
            { title: "欧美榜", value: "2" },
            { title: "FC2榜", value: "3" }
          ]
        },
        {
          name: "period",
          title: "时段",
          type: "enumeration",
          value: "daily",
          enumOptions: [
            { title: "日榜", value: "daily" },
            { title: "周榜", value: "weekly" },
            { title: "月榜", value: "monthly" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadLatest",
      title: "最新发布",
      functionName: "loadLatest",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "type",
          title: "类型",
          type: "enumeration",
          value: "all",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "有码", value: "censored" },
            { title: "无码", value: "uncensored" },
            { title: "欧美", value: "western" },
            { title: "FC2", value: "fc2" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadTop250",
      title: "Top250",
      functionName: "loadTop250",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "type",
          title: "类型",
          type: "enumeration",
          value: "all",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "有码", value: "censored" },
            { title: "无码", value: "uncensored" },
            { title: "欧美", value: "western" },
            { title: "FC2", value: "fc2" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadRecommend",
      title: "热门推荐",
      functionName: "loadRecommend",
      type: "video",
      cacheDuration: 1800,
      params: [{ name: "page", title: "页码", type: "page" }]
    },
    {
      id: "loadTag",
      title: "分类专区",
      functionName: "loadTag",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "tag",
          title: "题材",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "4K", value: "347" },
            { title: "无码破解", value: "348" },
            { title: "无码流出", value: "345" },
            { title: "中出", value: "18" },
            { title: "巨乳", value: "17" },
            { title: "熟女", value: "15" },
            { title: "美少女", value: "5" },
            { title: "已婚妇女", value: "20" },
            { title: "艺人", value: "27" },
            { title: "女教师", value: "158" },
            { title: "荡妇", value: "48" },
            { title: "母亲", value: "55" },
            { title: "辣妹", value: "67" },
            { title: "妓女", value: "70" },
            { title: "处女", value: "7" },
            { title: "性爱", value: "13" },
            { title: "学校作品", value: "33" },
            { title: "角色扮演", value: "43" },
            { title: "制服", value: "58" },
            { title: "泳装", value: "84" },
            { title: "企画", value: "86" },
            { title: "VR", value: "212" },
            { title: "综艺", value: "351" },
            { title: "业余", value: "88" },
            { title: "素人", value: "338" },
            { title: "淫亂真實", value: "23" },
            { title: "出軌", value: "51" }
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
            { title: "2019", value: "2019" },
            { title: "2018", value: "2018" },
            { title: "2017", value: "2017" },
            { title: "2016", value: "2016" },
            { title: "2015", value: "2015" }
          ]
        },
        {
          name: "type",
          title: "类型",
          type: "enumeration",
          value: "all",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "有码", value: "censored" },
            { title: "无码", value: "uncensored" },
            { title: "欧美", value: "western" },
            { title: "FC2", value: "fc2" }
          ]
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadActor",
      title: "女优专区",
      functionName: "loadActor",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "actor",
          title: "选择女优",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "波多野結衣", value: "R2Vg" },
            { title: "三上悠亜", value: "Av2e" },
            { title: "明日花綺羅", value: "wm9B" },
            { title: "篠田優", value: "WE4e" },
            { title: "大槻響", value: "BKMM" },
            { title: "浜崎真緒", value: "6v9D" },
            { title: "JULIA", value: "1KBW" },
            { title: "桃乃木香奈", value: "0dKX" },
            { title: "天使萌", value: "5Oyz" },
            { title: "深田詠美", value: "pRMq" },
            { title: "天海翼", value: "N4YG" },
            { title: "上原亜衣", value: "2D6w" },
            { title: "友田彩也香", value: "dENv" },
            { title: "水野朝陽", value: "35re" },
            { title: "三原穗香", value: "g40m" },
            { title: "佐佐木明希", value: "ZOM6" },
            { title: "鈴木心春", value: "b7A0" },
            { title: "葵司", value: "A5yq" },
            { title: "紗倉真菜", value: "J9dd" },
            { title: "柚木蒂娜", value: "33nb" },
            { title: "若菜奈央", value: "w49n" }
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
    id: "search",
    title: "搜索",
    functionName: "search",
    params: [
      {
        name: "keyword",
        title: "关键词",
        type: "input",
        placeholders: [{ title: "番号，如 SSIS-001", value: "SSIS-001" }]
      },
      { name: "page", title: "页码", type: "page" }
    ]
  }
};

/* ---------------- 常量 ---------------- */

var JD_HOST_DEFAULT = "https://jdforrepam.com";
var JD_SIG_PREFIX = "lpw6vgqzsp";
var JD_SIG_SECRET = "71cf27bb3c0bcdf207b64abecddc970098c7421ee7203b9cdae54478478a199e7d5a6e1a57691123c1a931c057842fb73ba3b3c83bcd69c17ccf174081e3d8aa";
var JD_UA = "Dart/3.5 (dart:io)";
var IMG_PROXY_BASE = "https://avdb.5569999.xyz";
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
var PAGE_SIZE = 24;
var GETAV_HOSTS = ["https://getav.net", "https://getav.me", "https://getav.live", "https://getav.co", "https://getav.top"];
var AV123_HOST = "https://123av.com";
var MISSAV_SEARCH_HOST = "https://www.missav06.net";
var MISSAV_PLAY_HOSTS = ["https://missav.ws", "https://www.missav06.net", "https://www.thisav.my"];
var KANAV_HOSTS = ["https://kanav.ad", "https://kanav.info"];

/* ---------------- MD5（JavDB 签名用，纯 JS 实现） ---------------- */

var _hexchr = "0123456789abcdef".split("");

function _md5SafeAdd(x, y) {
  var lsw = (x & 0xFFFF) + (y & 0xFFFF);
  var msw = (x >> 16) + (y >> 16) + (lsw >> 16);
  return (msw << 16) | (lsw & 0xFFFF);
}
function _md5BitRol(num, cnt) {
  return (num << cnt) | (num >>> (32 - cnt));
}
function _md5Cmn(q, a, b, x, s, t) {
  return _md5SafeAdd(_md5BitRol(_md5SafeAdd(_md5SafeAdd(a, q), _md5SafeAdd(x, t)), s), b);
}
function _md5Ff(a, b, c, d, x, s, t) {
  return _md5Cmn((b & c) | ((~b) & d), a, b, x, s, t);
}
function _md5Gg(a, b, c, d, x, s, t) {
  return _md5Cmn((b & d) | (c & (~d)), a, b, x, s, t);
}
function _md5Hh(a, b, c, d, x, s, t) {
  return _md5Cmn(b ^ c ^ d, a, b, x, s, t);
}
function _md5Ii(a, b, c, d, x, s, t) {
  return _md5Cmn(c ^ (b | (~d)), a, b, x, s, t);
}
function _md5Str2binl(str) {
  var bin = [];
  var mask = (1 << 8) - 1;
  for (var i = 0; i < str.length * 8; i += 8) {
    bin[i >> 5] |= (str.charCodeAt(i / 8) & mask) << (i % 32);
  }
  return bin;
}
function _md5Binl2rhex(binarray) {
  var s = "";
  for (var i = 0; i < binarray.length * 32; i += 8) {
    s += _hexchr[(binarray[i >> 5] >>> (i % 32 + 4)) & 0x0F] +
         _hexchr[(binarray[i >> 5] >>> (i % 32)) & 0x0F];
  }
  return s;
}
function _md5Binl(x, len) {
  x[len >> 5] |= 0x80 << ((len) % 32);
  x[(((len + 64) >>> 9) << 4) + 14] = len;
  var a = 1732584193;
  var b = -271733879;
  var c = -1732584194;
  var d = 271733878;
  for (var i = 0; i < x.length; i += 16) {
    var olda = a, oldb = b, oldc = c, oldd = d;
    a = _md5Ff(a, b, c, d, x[i + 0], 7, -680876936);
    d = _md5Ff(d, a, b, c, x[i + 1], 12, -389564586);
    c = _md5Ff(c, d, a, b, x[i + 2], 17, 606105819);
    b = _md5Ff(b, c, d, a, x[i + 3], 22, -1044525330);
    a = _md5Ff(a, b, c, d, x[i + 4], 7, -176418897);
    d = _md5Ff(d, a, b, c, x[i + 5], 12, 1200080426);
    c = _md5Ff(c, d, a, b, x[i + 6], 17, -1473231341);
    b = _md5Ff(b, c, d, a, x[i + 7], 22, -45705983);
    a = _md5Ff(a, b, c, d, x[i + 8], 7, 1770035416);
    d = _md5Ff(d, a, b, c, x[i + 9], 12, -1958414417);
    c = _md5Ff(c, d, a, b, x[i + 10], 17, -42063);
    b = _md5Ff(b, c, d, a, x[i + 11], 22, -1990404162);
    a = _md5Ff(a, b, c, d, x[i + 12], 7, 1804603682);
    d = _md5Ff(d, a, b, c, x[i + 13], 12, -40341101);
    c = _md5Ff(c, d, a, b, x[i + 14], 17, -1502002290);
    b = _md5Ff(b, c, d, a, x[i + 15], 22, 1236535329);
    a = _md5Gg(a, b, c, d, x[i + 1], 5, -165796510);
    d = _md5Gg(d, a, b, c, x[i + 6], 9, -1069501632);
    c = _md5Gg(c, d, a, b, x[i + 11], 14, 643717713);
    b = _md5Gg(b, c, d, a, x[i + 0], 20, -373897302);
    a = _md5Gg(a, b, c, d, x[i + 5], 5, -701558691);
    d = _md5Gg(d, a, b, c, x[i + 10], 9, 38016083);
    c = _md5Gg(c, d, a, b, x[i + 15], 14, -660478335);
    b = _md5Gg(b, c, d, a, x[i + 4], 20, -405537848);
    a = _md5Gg(a, b, c, d, x[i + 9], 5, 568446438);
    d = _md5Gg(d, a, b, c, x[i + 14], 9, -1019803690);
    c = _md5Gg(c, d, a, b, x[i + 3], 14, -187363961);
    b = _md5Gg(b, c, d, a, x[i + 8], 20, 1163531501);
    a = _md5Gg(a, b, c, d, x[i + 13], 5, -1444681467);
    d = _md5Gg(d, a, b, c, x[i + 2], 9, -51403784);
    c = _md5Gg(c, d, a, b, x[i + 7], 14, 1735328473);
    b = _md5Gg(b, c, d, a, x[i + 12], 20, -1926607734);
    a = _md5Hh(a, b, c, d, x[i + 5], 4, -378558);
    d = _md5Hh(d, a, b, c, x[i + 8], 11, -2022574463);
    c = _md5Hh(c, d, a, b, x[i + 11], 16, 1839030562);
    b = _md5Hh(b, c, d, a, x[i + 14], 23, -35309556);
    a = _md5Hh(a, b, c, d, x[i + 1], 4, -1530992060);
    d = _md5Hh(d, a, b, c, x[i + 4], 11, 1272893353);
    c = _md5Hh(c, d, a, b, x[i + 7], 16, -155497632);
    b = _md5Hh(b, c, d, a, x[i + 10], 23, -1094730640);
    a = _md5Hh(a, b, c, d, x[i + 13], 4, 681279174);
    d = _md5Hh(d, a, b, c, x[i + 0], 11, -358537222);
    c = _md5Hh(c, d, a, b, x[i + 3], 16, -722521979);
    b = _md5Hh(b, c, d, a, x[i + 6], 23, 76029189);
    a = _md5Hh(a, b, c, d, x[i + 9], 4, -640364487);
    d = _md5Hh(d, a, b, c, x[i + 12], 11, -421815835);
    c = _md5Hh(c, d, a, b, x[i + 15], 16, 530742520);
    b = _md5Hh(b, c, d, a, x[i + 2], 23, -995338651);
    a = _md5Ii(a, b, c, d, x[i + 0], 6, -198630844);
    d = _md5Ii(d, a, b, c, x[i + 7], 10, 1126891415);
    c = _md5Ii(c, d, a, b, x[i + 14], 15, -1416354905);
    b = _md5Ii(b, c, d, a, x[i + 5], 21, -57434055);
    a = _md5Ii(a, b, c, d, x[i + 12], 6, 1700485571);
    d = _md5Ii(d, a, b, c, x[i + 3], 10, -1894986606);
    c = _md5Ii(c, d, a, b, x[i + 10], 15, -1051523);
    b = _md5Ii(b, c, d, a, x[i + 1], 21, -2054922799);
    a = _md5Ii(a, b, c, d, x[i + 8], 6, 1873313359);
    d = _md5Ii(d, a, b, c, x[i + 15], 10, -30611744);
    c = _md5Ii(c, d, a, b, x[i + 6], 15, -1560198380);
    b = _md5Ii(b, c, d, a, x[i + 13], 21, 1309151649);
    a = _md5Ii(a, b, c, d, x[i + 4], 6, -145523070);
    d = _md5Ii(d, a, b, c, x[i + 11], 10, -1120210379);
    c = _md5Ii(c, d, a, b, x[i + 2], 15, 718787259);
    b = _md5Ii(b, c, d, a, x[i + 9], 21, -343485551);
    a = _md5SafeAdd(a, olda);
    b = _md5SafeAdd(b, oldb);
    c = _md5SafeAdd(c, oldc);
    d = _md5SafeAdd(d, oldd);
  }
  return [a, b, c, d];
}
function md5Hex(s) {
  var utf8 = unescape(encodeURIComponent(String(s || "")));
  return _md5Binl2rhex(_md5Binl(_md5Str2binl(utf8), utf8.length * 8));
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
function storeRemove(key) {
  try {
    if (typeof Widget !== "undefined" && Widget.storage && Widget.storage.remove) {
      Widget.storage.remove(key);
      return;
    }
  } catch (e) {}
  delete _mem[key];
}
function escRe(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function fmtSize(b) {
  b = Number(b || 0);
  if (!b) return "";
  if (b >= 1073741824) return (b / 1073741824).toFixed(1) + "G";
  if (b >= 1048576) return Math.round(b / 1048576) + "M";
  return Math.round(b / 1024) + "K";
}
function jdType(v) {
  var map = { all: "all", censored: "0", uncensored: "1", western: "2", fc2: "3" };
  return map[v] || "all";
}
function qs(params) {
  var keys = Object.keys(params || {}).sort();
  var parts = [];
  for (var i = 0; i < keys.length; i++) {
    var v = params[keys[i]];
    if (v === undefined || v === null || v === "") continue;
    parts.push(encodeURIComponent(keys[i]) + "=" + encodeURIComponent(String(v)));
  }
  return parts.join("&");
}

/* ---------------- 账号与 JavDB 接口 ---------------- */

function creds(params) {
  params = params || {};
  var user = String(params.javdb_user || storeGet("avdb_user") || "");
  var pass = String(params.javdb_pass || storeGet("avdb_pass") || "");
  var host = String(params.host || storeGet("avdb_host") || JD_HOST_DEFAULT).replace(/\/+$/, "") || JD_HOST_DEFAULT;
  if (user) storeSet("avdb_user", user);
  if (pass) storeSet("avdb_pass", pass);
  if (host) storeSet("avdb_host", host);
  return { user: user, pass: pass, host: host };
}
function credsFromStorage() {
  return creds({});
}
function jdSignature() {
  var ts = Math.floor(Date.now() / 1000);
  return ts + "." + JD_SIG_PREFIX + "." + md5Hex(String(ts) + JD_SIG_SECRET);
}
function jdHeaders(token) {
  var h = {
    "User-Agent": JD_UA,
    "Accept-Language": "zh-TW",
    "jdSignature": jdSignature()
  };
  if (token) h.Authorization = "Bearer " + token;
  return h;
}
function isAuthError(e) {
  var m = String((e && e.message) || e || "");
  return m.indexOf("HTTP 401") === 0 || m.indexOf("HTTP 403") === 0 ||
    /请登录|請登錄|请登入|unauthorized|authentication/i.test(m);
}
async function jdLogin(c) {
  var q = qs({
    username: c.user,
    password: c.pass,
    device_uuid: "04b9534d-5118-53de-9f87-2ddded77111e",
    device_name: "Chrome",
    device_model: "Browser",
    platform: "web",
    system_version: "1.0",
    app_version: "official",
    app_version_number: "1.9.29",
    app_channel: "official"
  });
  var r = await Widget.http.post(c.host + "/api/v1/sessions?" + q, "", { headers: jdHeaders("") });
  var body = r.data;
  var token = body && body.data ? body.data.token : "";
  if (!token) {
    var msg = (body && body.message) || "未知错误";
    throw new Error("JavDB 登录失败：" + msg + "（请检查模块设置里的 JavDB 账号密码）");
  }
  storeSet("avdb_token", token);
  storeSet("avdb_token_at", String(Date.now()));
  storeSet("avdb_token_for", c.user);
  return token;
}
async function jdToken(c) {
  var token = storeGet("avdb_token");
  var at = Number(storeGet("avdb_token_at") || 0);
  var who = storeGet("avdb_token_for");
  if (token && who === c.user && Date.now() - at < 3600 * 1000) return token;
  if (!c.user || !c.pass) return "";
  return jdLogin(c);
}
async function jdGet(c, path, params) {
  var token = await jdToken(c);
  var url = c.host + path;
  var q = qs(params || {});
  if (q) url += "?" + q;
  var r;
  try {
    r = await Widget.http.get(url, { headers: jdHeaders(token) });
  } catch (e) {
    if (isAuthError(e) && c.user && c.pass) {
      storeRemove("avdb_token");
      token = await jdLogin(c);
      r = await Widget.http.get(url, { headers: jdHeaders(token) });
    } else if (isAuthError(e)) {
      throw new Error("此内容需要 JavDB 登录：请在模块设置里填写 JavDB 账号和密码");
    } else {
      throw e;
    }
  }
  var body = r.data;
  if (!body || typeof body !== "object") throw new Error("JavDB 回包非 JSON");
  if (body.success === 1 || body.success === true) {
    var data = body.data;
    return data && typeof data === "object" ? data : {};
  }
  var msg = String(body.message || "");
  if (/请登录|請登錄|请登入|login|unauthorized/i.test(msg)) {
    if (c.user && c.pass) {
      storeRemove("avdb_token");
      token = await jdLogin(c);
      var r2 = await Widget.http.get(url, { headers: jdHeaders(token) });
      var b2 = r2.data;
      if (b2 && (b2.success === 1 || b2.success === true)) {
        return b2.data && typeof b2.data === "object" ? b2.data : {};
      }
    }
    throw new Error("JavDB 登录状态异常：请检查模块设置里的 JavDB 账号密码后重试");
  }
  throw new Error("JavDB 接口异常：" + (msg || "未知错误"));
}

/* ---------------- 列表条目 ---------------- */

function moviesOf(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.movies)) return data.movies;
  if (data && Array.isArray(data.items)) return data.items;
  return [];
}
function posterOf(raw) {
  if (!raw) return "";
  return IMG_PROXY_BASE + "/api/v1/img-proxy/?url=" + encodeURIComponent(raw);
}
function card(m) {
  var flags = [];
  if (m.has_cnsub) flags.push("中字");
  if (m.can_play) flags.push("可播");
  if (m.magnets_count) flags.push("磁力" + m.magnets_count);
  var parts = [];
  if (m.number) parts.push(String(m.number));
  if (m.release_date) parts.push(String(m.release_date));
  if (m.duration) parts.push(m.duration + "分钟");
  parts = parts.concat(flags);
  var mid = String(m.id || "");
  var number = String(m.number || "");
  var link = "vod/" + mid + (number ? "@@" + encodeURIComponent(number) : "");
  var item = {
    id: link,
    type: "url",
    mediaType: "movie",
    title: m.title || m.origin_title || number || mid,
    subtitle: parts.join(" · "),
    posterPath: posterOf(m.thumb_url || m.cover_url),
    backdropPath: posterOf(m.cover_url || m.thumb_url),
    coverUrl: posterOf(m.thumb_url || m.cover_url),
    releaseDate: m.release_date ? String(m.release_date) : "",
    description: (m.title || m.origin_title || number || "") + (m.release_date ? " · " + m.release_date : ""),
    link: link
  };
  if (m.score) item.rating = Number(m.score);
  return item;
}
function parseLink(link) {
  var text = String(link || "");
  if (text.indexOf("vod/") === 0) text = text.slice(4);
  var parts = text.split("@@");
  var mid = parts[0] || "";
  var number = "";
  if (parts.length > 1) {
    try { number = decodeURIComponent(parts[1]); } catch (e) { number = parts[1]; }
  }
  return { mid: mid, number: number };
}

/* ---------------- 列表入口 ---------------- */

async function loadPlayback(params) {
  params = params || {};
  var c = creds(params);
  var data = await jdGet(c, "/api/v1/rankings/playback", {
    filter_by: "all",
    period: params.period || "daily"
  });
  return moviesOf(data).map(card);
}
async function loadRank(params) {
  params = params || {};
  var c = creds(params);
  var data = await jdGet(c, "/api/v1/rankings", {
    type: params.rankType || "0",
    period: params.period || "daily"
  });
  return moviesOf(data).map(card);
}
async function loadLatest(params) {
  params = params || {};
  var c = creds(params);
  var page = Number(params.page || 1) || 1;
  var data = await jdGet(c, "/api/v1/movies/latest", {
    type: jdType(params.type || "all"),
    filter_by: "all",
    sort_by: "update",
    order_by: "desc",
    page: page,
    limit: PAGE_SIZE
  });
  return moviesOf(data).map(card);
}
async function loadTop250(params) {
  params = params || {};
  var c = creds(params);
  var page = Number(params.page || 1) || 1;
  var t = jdType(params.type || "all");
  var q = { start_rank: 1, ignore_watched: "false", page: page, limit: PAGE_SIZE };
  if (t === "all") { q.type = "all"; q.type_value = ""; }
  else { q.type = "video_type"; q.type_value = t; }
  var data = await jdGet(c, "/api/v1/movies/top", q);
  return moviesOf(data).map(card);
}
async function loadRecommend(params) {
  params = params || {};
  var c = creds(params);
  var page = Number(params.page || 1) || 1;
  var data = await jdGet(c, "/api/v1/movies/recommend", { type: "0" });
  var items = moviesOf(data).map(card);
  var start = (page - 1) * PAGE_SIZE;
  return items.slice(start, start + PAGE_SIZE);
}
async function tagMovies(c, tag, year, type, page) {
  function fb(t) {
    return [t, "t", "", tag || "", year || "", "", ""].join(":");
  }
  async function one(t, pg, lim) {
    try {
      var d = await jdGet(c, "/api/v1/movies/tags", {
        filter_by: fb(t),
        sort_by: "release",
        order_by: "desc",
        page: pg,
        limit: lim
      });
      return moviesOf(d);
    } catch (e) {
      return [];
    }
  }
  var t = jdType(type);
  if (t !== "all") return one(t, page, PAGE_SIZE);
  var upPages = Math.max(1, Math.ceil((page * PAGE_SIZE) / 50));
  var all = [];
  var types = ["0", "1", "2", "3", "4"];
  for (var ti = 0; ti < types.length; ti++) {
    for (var p = 1; p <= upPages; p++) {
      var ms = await one(types[ti], p, 50);
      for (var i = 0; i < ms.length; i++) all.push(ms[i]);
    }
  }
  var seen = {};
  var deduped = [];
  for (var j = 0; j < all.length; j++) {
    var mid = String(all[j].id || "");
    if (!mid || seen[mid]) continue;
    seen[mid] = true;
    deduped.push(all[j]);
  }
  deduped.sort(function (a, b) {
    return String(b.release_date || b.updated_at || "").localeCompare(String(a.release_date || a.updated_at || ""));
  });
  var start = (page - 1) * PAGE_SIZE;
  return deduped.slice(start, start + PAGE_SIZE);
}
async function loadTag(params) {
  params = params || {};
  var c = creds(params);
  var page = Number(params.page || 1) || 1;
  var tag = String(params.tag || "");
  var year = String(params.year || "");
  var type = String(params.type || "all");
  if (!tag && !year) {
    return loadLatest({ type: type, page: String(page), javdb_user: c.user, javdb_pass: c.pass, host: c.host });
  }
  var items = await tagMovies(c, tag, year, type, page);
  return items.map(card);
}
async function loadActor(params) {
  params = params || {};
  var c = creds(params);
  var page = Number(params.page || 1) || 1;
  var actor = String(params.actor || "");
  if (!actor) {
    return loadLatest({ type: "all", page: String(page), javdb_user: c.user, javdb_pass: c.pass, host: c.host });
  }
  var data = await jdGet(c, "/api/v1/movies/tags", {
    filter_by: "0:a:" + actor,
    sort_by: "release",
    order_by: "desc",
    page: page,
    limit: PAGE_SIZE
  });
  return moviesOf(data).map(card);
}
async function search(params) {
  params = params || {};
  var keyword = String(params.keyword || "").trim();
  if (!keyword) return [];
  var c = creds(params);
  var page = Number(params.page || 1) || 1;
  var data = await jdGet(c, "/api/v2/search", {
    q: keyword,
    type: "movie",
    movie_type: "all",
    movie_sort_by: "relevance",
    page: page,
    limit: PAGE_SIZE
  });
  return moviesOf(data).map(card);
}

/* ---------------- 站外播放探测 ---------------- */

async function siteGet(url, headers) {
  var r = await Widget.http.get(url, {
    headers: headers || {
      "User-Agent": UA,
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
    }
  });
  // Widget.http.get 会自动解析 JSON：JSON 接口返回对象，HTML 页面返回字符串。
  // 两种都保留，调用方按需用 text（HTML / 正则）或 data（已解析的 JSON）。
  var text = typeof r.data === "string" ? r.data : (r.data ? JSON.stringify(r.data) : "");
  return { status: r.statusCode, text: text, data: r.data };
}
function getavAbs(u) {
  u = String(u || "").trim();
  if (!u) return "";
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("/") === 0) return "https://static.worldstatic.com" + u;
  return u;
}
function getavRank(s) {
  var v = String(s || "").toLowerCase();
  if (v.indexOf("4k") !== -1 || v.indexOf("2160") !== -1) return 2160;
  var m = /(\d{3,4})p/.exec(v);
  if (m) return Number(m[1]);
  return 0;
}
function getavVer(s) {
  var v = String(s || "").toLowerCase();
  if (/(^|_)cn(_|$)/.test(v) || v.indexOf("cnsub") !== -1) return "中字";
  if (/(^|_)uc(_|$)/.test(v) || v.indexOf("uncensored") !== -1) return "流出";
  return "";
}
function getavTiers(data) {
  var all = [];
  var vs = data.videoSources || [];
  for (var i = 0; i < vs.length; i++) {
    var u = getavAbs(vs[i].url);
    if (!u) continue;
    all.push({ rank: getavRank(vs[i].type), ver: getavVer(vs[i].type), pri: Number(vs[i].priority || 0), url: u });
  }
  if (data.localM3u8Path4k) all.push({ rank: 2160, ver: "", pri: -1, url: getavAbs(data.localM3u8Path4k) });
  if (data.localM3u8Path) all.push({ rank: 1080, ver: "", pri: -1, url: getavAbs(data.localM3u8Path) });
  if (data.localM3u8PathUc) all.push({ rank: 720, ver: "流出", pri: -1, url: getavAbs(data.localM3u8PathUc) });
  var byKey = {};
  for (var j = 0; j < all.length; j++) {
    var item = all[j];
    if (!item.url) continue;
    var key = item.rank + "|" + item.ver;
    if (!byKey[key] || byKey[key].pri < item.pri) byKey[key] = item;
  }
  var tiers = Object.keys(byKey).map(function (k) { return byKey[k]; });
  tiers.sort(function (a, b) { return (b.rank - a.rank) || (b.pri - a.pri); });
  for (var k = 0; k < tiers.length; k++) {
    var t = tiers[k];
    var label = "正片";
    if (t.rank) label += " · " + (t.rank >= 2160 ? "4K" : t.rank + "P");
    if (t.ver) label += " · " + t.ver;
    t.label = label;
  }
  return tiers;
}
function getavM3u8Suffix(u) {
  u = String(u || "");
  if (/\.m3u8(?:[?#]|$)/i.test(u)) return u;
  var i = u.length;
  var marks = ["?", "#"];
  for (var k = 0; k < marks.length; k++) {
    var pos = u.indexOf(marks[k]);
    if (pos !== -1 && pos < i) i = pos;
  }
  var path = u.slice(0, i);
  var rest = u.slice(i);
  if (/\.txt$/i.test(path)) path = path.replace(/\.txt$/i, ".m3u8");
  else path = path + ".m3u8";
  return path + rest;
}
async function probeGetav(number) {
  var lower = String(number || "").toLowerCase();
  if (!lower) return null;
  for (var i = 0; i < GETAV_HOSTS.length; i++) {
    var host = GETAV_HOSTS[i];
    try {
      var r = await siteGet(host + "/api/movies/" + encodeURIComponent(lower), {
        Accept: "application/json",
        Referer: host + "/zh"
      });
      if (r.status !== 200) continue;
      var body = r.data && typeof r.data === "object" ? r.data : JSON.parse(r.text);
      var data = body && body.data;
      if (!data || typeof data !== "object") continue;
      var tiers = getavTiers(data);
      if (tiers.length) return { host: host, tiers: tiers };
    } catch (e) {}
  }
  return null;
}
async function probe123(number) {
  var lower = String(number || "").toLowerCase();
  if (!lower) return null;
  var r = await siteGet(AV123_HOST + "/cn/search?keyword=" + encodeURIComponent(number), {
    Referer: AV123_HOST + "/"
  });
  if (r.status !== 200 || !r.text) return null;
  var needle = "/cn/v/" + lower;
  var at = r.text.indexOf(needle);
  while (at !== -1) {
    var nxt = r.text.charAt(at + needle.length);
    if (nxt === '"' || nxt === "'" || nxt === "?" || nxt === "#") return { slug: lower };
    at = r.text.indexOf(needle, at + 1);
  }
  return null;
}
async function play123(slug) {
  var pageUrl = AV123_HOST + "/cn/v/" + slug;
  var res = await siteGet(pageUrl, { Referer: AV123_HOST + "/cn/" });
  var html = res.text || "";
  if (!html) throw new Error("123AV 详情页拉取失败");
  var playUrl = "";
  var pj = /x-data="player\(JSON\.parse\('([\s\S]*?)'\)/.exec(html);
  if (pj) {
    try {
      var clean = pj[1]
        .replace(/\\u([0-9a-fA-F]{4})/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
        .replace(/\\\//g, "/")
        .replace(/\\'/g, "'");
      var eps = JSON.parse(clean);
      if (Array.isArray(eps)) {
        for (var i = 0; i < eps.length; i++) {
          var u = String((eps[i] && eps[i].url) || "").trim().replace(/\\\//g, "/").replace(/\\/g, "");
          if (u) { playUrl = u; break; }
        }
      }
    } catch (e) {}
  }
  if (!playUrl) {
    var found = html.match(/["'](https?:\\?\/\\?\/[^"']*(?:javplayer|player|embed|\.m3u8)[^"']*)["']/g) || [];
    for (var j = 0; j < found.length; j++) {
      var u2 = found[j].slice(1, -1).replace(/\\\//g, "/").replace(/\\/g, "");
      if (u2) { playUrl = u2; break; }
    }
  }
  if (!playUrl) throw new Error("123AV 未找到播放地址");
  if (/\.(m3u8|mp4|flv|mpd)(\?|$)/i.test(playUrl) || playUrl.indexOf("index.png") !== -1) {
    return {
      url: playUrl,
      headers: { "User-Agent": UA, Referer: AV123_HOST + "/cn/" },
      format: /\.m3u8/i.test(playUrl) ? "hls" : "auto"
    };
  }
  var inner = null;
  try { inner = await siteGet(playUrl, { Referer: pageUrl }); } catch (e) {}
  if (inner && inner.text) {
    var m3 = /["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i.exec(inner.text);
    if (m3) {
      return { url: m3[1].replace(/\\\//g, "/"), headers: { "User-Agent": UA, Referer: playUrl }, format: "hls" };
    }
    var mp4s = inner.text.match(/["'](https?:\/\/[^"']+\.mp4[^"']*)["']/gi) || [];
    for (var k = 0; k < mp4s.length; k++) {
      var u3 = mp4s[k].slice(1, -1).replace(/\\\//g, "/");
      if (!/sample|preview|trailer/i.test(u3)) {
        return { url: u3, headers: { "User-Agent": UA, Referer: playUrl }, format: "auto" };
      }
    }
  }
  var em = /^(https?:\/\/[^/]+)\/e\/([a-zA-Z0-9_]+)/i.exec(playUrl);
  if (em) {
    var q = playUrl.indexOf("?") !== -1 ? playUrl.slice(playUrl.indexOf("?")) + "&" : "?";
    var api = null;
    try { api = await siteGet(em[1] + "/stream" + q + "id=" + em[2], { Referer: playUrl }); } catch (e) {}
    var data = null;
    if (api && api.text) { try { data = JSON.parse(api.text); } catch (e) {} }
    var stream = (data && data.media && data.media.stream) || "";
    if (stream) {
      return { url: String(stream).replace(/\\\//g, "/"), headers: { "User-Agent": UA, Referer: playUrl }, format: "hls" };
    }
  }
  throw new Error("123AV 取链失败");
}
async function probeMissav(number) {
  var lower = String(number || "").toLowerCase();
  if (!lower) return null;
  var r = await siteGet(MISSAV_SEARCH_HOST + "/dm247/cn/search/" + encodeURIComponent(number), {
    Referer: MISSAV_SEARCH_HOST + "/"
  });
  if (r.status !== 200 || !r.text || r.text.indexOf("Just a moment") !== -1) return null;
  var pattern = new RegExp("/(?:dm\\d+/)?cn/" + escRe(lower) + "[\"'?#]");
  if (pattern.test(r.text)) return { slug: lower };
  return null;
}
function extractSurritUuid(html) {
  var src = String(html || "");
  var found = /hls\.loadSource\(["']https?:\/\/[^/]+\/([a-f0-9-]{36})\/playlist\.m3u8["']\)/.exec(src);
  if (found) return found.group ? found.group(1) : found[1];
  var ub = /urls:\s*\[\s*["']([^"']+)["']/.exec(src);
  if (ub) {
    var link = ub[1];
    if (link.indexOf("sample") === -1 && link.indexOf("preview") === -1) {
      var u = /([a-f0-9-]{36})/.exec(link);
      if (u) return u[1];
    }
  }
  var scripts = src.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (var i = 0; i < scripts.length; i++) {
    var sc = scripts[i];
    if ((sc.indexOf("surrit.com") !== -1 || sc.indexOf("sixyik.com") !== -1) && sc.indexOf("sample") === -1) {
      var vals = sc.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/g) || [];
      for (var j = 0; j < vals.length; j++) {
        var pos = sc.indexOf(vals[j]);
        var around = sc.slice(Math.max(0, pos - 40), pos + 60);
        var bad = false;
        var words = ["user_uuid", "sample", "preview", "thumbnail", "recombee"];
        for (var k = 0; k < words.length; k++) {
          if (around.indexOf(words[k]) !== -1) { bad = true; break; }
        }
        if (!bad) return vals[j];
      }
    }
  }
  var it = /https?:\/\/(?:surrit\.com|sixyik\.com)\/([a-f0-9-]{36})\/(?:playlist\.m3u8)?/g;
  var m;
  while ((m = it.exec(src)) !== null) {
    var start = m.index;
    if (src.slice(Math.max(0, start - 30), start + 60).indexOf("sample") === -1) return m[1];
  }
  return "";
}
async function playMissav(slug) {
  var uuid = "";
  for (var i = 0; i < MISSAV_PLAY_HOSTS.length; i++) {
    var host = MISSAV_PLAY_HOSTS[i];
    try {
      var r = await siteGet(host + "/dm247/cn/" + slug, { Referer: host + "/" });
      if (r.status === 200 && (r.text || "").length > 3000) {
        uuid = extractSurritUuid(r.text);
        if (uuid) break;
      }
    } catch (e) {}
  }
  if (!uuid) throw new Error("MissAV 取链失败");
  return {
    url: "https://surrit.com/" + uuid + "/playlist.m3u8",
    headers: { "User-Agent": UA, Referer: "https://missav.ws/", Origin: "https://missav.ws" }
  };
}
function kanavFindHit(text, number) {
  var src = String(text || "");
  var pattern = new RegExp(
    '<a[^>]+href=["\'](/index\\.php/vod/play/[^"\']+)["\'][^>]*>(?:\\s*<[^>]+>)*\\s*' + escRe(number) + "(?![A-Za-z0-9-])",
    "i"
  );
  var found = pattern.exec(src);
  if (!found) return null;
  var itemStart = src.lastIndexOf("video-item", 0, found.index);
  var win = src.slice(itemStart >= 0 ? itemStart : Math.max(0, found.index - 1600), found.index + 200);
  var badge = /<span class="model-view-left">([^<]{1,12})<\/span>/.exec(win);
  return { playPath: found[1], badge: badge ? badge[1].trim() : "" };
}
async function probeKanav(number) {
  if (!number) return null;
  for (var i = 0; i < KANAV_HOSTS.length; i++) {
    var host = KANAV_HOSTS[i];
    try {
      var r = await siteGet(host + "/index.php/vod/search.html?wd=" + encodeURIComponent(number), {
        Referer: host + "/"
      });
      if (r.status !== 200 || !r.text || r.text.indexOf("Just a moment") !== -1) continue;
      var hit = kanavFindHit(r.text, number);
      if (hit) return { host: host, playPath: hit.playPath, badge: hit.badge };
    } catch (e) {}
  }
  return null;
}
function b64ToString(b64) {
  var clean = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (typeof atob === "function") {
    try {
      var bin = atob(clean);
      var bytes = [];
      for (var i = 0; i < bin.length; i++) bytes.push("%" + ("0" + bin.charCodeAt(i).toString(16)).slice(-2));
      return decodeURIComponent(bytes.join(""));
    } catch (e) {}
  }
  var table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = [];
  var buf = 0, bits = 0;
  for (var j = 0; j < clean.length; j++) {
    var ch = clean.charAt(j);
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
async function playKanav(ref) {
  var pref = [];
  var base = [String(ref.host || "")].concat(KANAV_HOSTS);
  for (var i = 0; i < base.length; i++) {
    if (base[i] && pref.indexOf(base[i]) === -1) pref.push(base[i]);
  }
  var html = "";
  for (var j = 0; j < pref.length; j++) {
    try {
      var rr = await siteGet(pref[j] + String(ref.playPath || ""), { Referer: pref[j] + "/" });
      if (rr.status === 200 && rr.text) { html = rr.text; break; }
    } catch (e) {}
  }
  var found = /player_aaaa=(\{[\s\S]*?\})\s*<\/script>/.exec(html) || /player_aaaa=(\{[\s\S]*?\});/.exec(html);
  if (!found) throw new Error("KanAV 播放页解析失败");
  var conf = null;
  try { conf = JSON.parse(found[1]); } catch (e) {}
  if (!conf || typeof conf !== "object") throw new Error("KanAV 播放页解析失败");
  var url = String(conf.url || "");
  if (!url) throw new Error("KanAV 未找到播放地址");
  try {
    var enc = Number(conf.encrypt || 0);
    if (enc === 2) {
      url = decodeURIComponent(url);
      var clean = url.replace(/-/g, "+").replace(/_/g, "/").replace(/ /g, "");
      while (clean.length % 4) clean += "=";
      url = b64ToString(clean);
      url = decodeURIComponent(url);
    } else if (enc === 1) {
      url = decodeURIComponent(url);
    }
  } catch (e) {
    throw new Error("KanAV 播放地址解码失败");
  }
  if (!/^https?:\/\//i.test(url)) throw new Error("KanAV 播放地址异常");
  return {
    url: url,
    headers: { "User-Agent": UA, Referer: "https://kanav.ad/" },
    format: /\.m3u8/i.test(url) ? "hls" : "auto"
  };
}

/* ---------------- 详情 ---------------- */

async function loadDetail(link) {
  var ref = parseLink(link);
  if (!ref.mid) throw new Error("无法识别的详情链接");
  var c = credsFromStorage();
  var data = await jdGet(c, "/api/v4/movies/" + encodeURIComponent(ref.mid), {});
  var m = (data && data.movie) || {};
  if (!m.id) {
    m.id = ref.mid;
    if (ref.number) m.number = ref.number;
  }
  var number = String(m.number || ref.number || "");
  var magData = null;
  try {
    magData = await jdGet(c, "/api/v1/movies/" + encodeURIComponent(ref.mid) + "/magnets", {});
  } catch (e) {
    magData = null;
  }
  var getav = null, av123 = null, missav = null, kanav = null;
  if (number) {
    try { getav = await probeGetav(number); } catch (e) {}
    try { av123 = await probe123(number); } catch (e) {}
    try { missav = await probeMissav(number); } catch (e) {}
    try { kanav = await probeKanav(number); } catch (e) {}
  }
  var lines = [];
  lines.push("番号：" + (number || "-"));
  lines.push("发行：" + (m.release_date || "-") + "｜时长：" + (m.duration ? m.duration + "分钟" : "-") + "｜评分：" + (m.score || "-"));
  if (m.maker_name) lines.push("厂牌：" + m.maker_name);
  if (m.series_name) lines.push("系列：" + m.series_name);
  var actorNames = [];
  for (var ai = 0; ai < (m.actors || []).length; ai++) {
    if (m.actors[ai] && m.actors[ai].name) actorNames.push(String(m.actors[ai].name));
  }
  if (actorNames.length) lines.push("演员：" + actorNames.join("、"));
  var tagNames = [];
  for (var ti = 0; ti < (m.tags || []).length; ti++) {
    if (m.tags[ti] && m.tags[ti].name) tagNames.push(String(m.tags[ti].name));
  }
  if (tagNames.length) lines.push("分类：" + tagNames.join("、"));
  if (m.summary) lines.push("简介：" + m.summary);
  var partners = [];
  if (getav) partners.push("GetAV");
  if (av123) partners.push("123AV");
  if (missav) partners.push("MissAV");
  if (kanav) partners.push("KanAV");
  if (partners.length) lines.push("站源：" + partners.join("、") + " 有此片，可直接播放");
  var magCount = magData && Array.isArray(magData.magnets) ? magData.magnets.length : 0;
  if (magCount) lines.push("磁力：" + magCount + " 条（在资源里可复制或提交 115 离线）");
  var item = card(m);
  item.id = "vod/" + ref.mid + (number ? "@@" + encodeURIComponent(number) : "");
  item.link = item.id;
  item.description = lines.join("\n");
  if (m.preview_images && m.preview_images.length) {
    item.backdropPaths = m.preview_images.slice(0, 8).map(function (u) { return posterOf(u); });
  }
  if (m.has_preview_video && m.preview_video_url) {
    item.trailers = [{ coverUrl: item.posterPath, videoUrl: m.preview_video_url }];
  }
  item.peoples = actorNames.map(function (n) { return { id: n, title: n, role: "演员" }; });
  item.genreItems = tagNames.map(function (n, i) {
    return { id: String((m.tags[i] && m.tags[i].id) || n), title: n };
  });
  var rel = [];
  for (var ri = 0; ri < ((m.relative_movies || []).slice(0, 6)).length; ri++) {
    var rm = (m.relative_movies || [])[ri];
    var rid = String(rm.id || "");
    var rnum = String(rm.number || "");
    if (!rid) continue;
    var rlink = "vod/" + rid + (rnum ? "@@" + encodeURIComponent(rnum) : "");
    rel.push({
      id: rlink,
      type: "url",
      mediaType: "movie",
      title: rm.title || rnum || rid,
      posterPath: posterOf(rm.thumb_url || rm.cover_url),
      link: rlink
    });
  }
  if (rel.length) item.relatedItems = rel;
  return item;
}

/* ---------------- 资源 ---------------- */

async function loadResource(params) {
  params = params || {};
  var ref = parseLink(params.link || params.id || "");
  if (!ref.mid && !ref.number) return [];
  var c = creds(params);
  var resources = [];
  var number = ref.number;
  var m = null;
  try {
    var data = await jdGet(c, "/api/v4/movies/" + encodeURIComponent(ref.mid), {});
    m = (data && data.movie) || null;
  } catch (e) {}
  if (number) {
    var getav = null;
    try { getav = await probeGetav(number); } catch (e) {}
    if (getav) {
      for (var i = 0; i < getav.tiers.length; i++) {
        var t = getav.tiers[i];
        resources.push({
          name: "GetAV · " + t.label,
          description: "GetAV 直播",
          url: getavM3u8Suffix(t.url),
          customHeaders: { "User-Agent": UA },
          playerType: "app"
        });
      }
    }
    var av123 = null;
    try { av123 = await probe123(number); } catch (e) {}
    if (av123) {
      try {
        var p123 = await play123(av123.slug);
        resources.push({
          name: "123AV · 正片",
          description: "123AV 直播",
          url: p123.url,
          customHeaders: p123.headers,
          playerType: "app"
        });
      } catch (e) {}
    }
    var missav = null;
    try { missav = await probeMissav(number); } catch (e) {}
    if (missav) {
      try {
        var pm = await playMissav(missav.slug);
        resources.push({
          name: "MissAV · 正片",
          description: "MissAV 直播",
          url: pm.url,
          customHeaders: pm.headers,
          playerType: "app"
        });
      } catch (e) {}
    }
    var kanav = null;
    try { kanav = await probeKanav(number); } catch (e) {}
    if (kanav) {
      try {
        var pk = await playKanav(kanav);
        resources.push({
          name: "KanAV · 正片" + (kanav.badge ? " · " + kanav.badge : ""),
          description: "KanAV 直播",
          url: pk.url,
          customHeaders: pk.headers,
          playerType: "app"
        });
      } catch (e) {}
    }
  }
  if (m && m.has_preview_video && m.preview_video_url) {
    resources.push({
      name: "预告片",
      description: "JavDB 预告",
      url: m.preview_video_url,
      customHeaders: { "User-Agent": UA },
      playerType: "app"
    });
  }
  try {
    var magData = await jdGet(c, "/api/v1/movies/" + encodeURIComponent(ref.mid) + "/magnets", {});
    var mags = (magData && magData.magnets) || [];
    for (var j = 0; j < Math.min(mags.length, 10); j++) {
      var g = mags[j] || {};
      var link = g.magnet_url || g.magnet || g.url || "";
      if (!link && g.hash) link = "magnet:?xt=urn:btih:" + String(g.hash);
      if (!link) continue;
      var size = g.size_bytes || 0;
      var sizeStr = size ? fmtSize(size) : "";
      resources.push({
        name: "磁力 · " + (g.name || "磁力") + (sizeStr ? "｜" + sizeStr : ""),
        description: "磁力链接：Rex 不能直接播，复制到下载器或提交 115 离线",
        url: link,
        customHeaders: { "User-Agent": UA }
      });
    }
  } catch (e) {}
  return resources;
}

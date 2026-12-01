/**
 * 腾讯4K · Rex 模块（明文版，自己写）
 *
 * 来源：把 TVBox Python 爬虫「腾讯4K.py」（pbaccess MVLPage 首页/分类、
 * MbSearch 搜索、float_vinfo2 + union 详情/分集、jx4k 解析直链）按 Rex
 * 官方文档 https://modules.rexnow.app/guide/ 的要求改写成 Rex / Forward
 * 通用 Widget。规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 *
 * 接口实测（2026-11-28，直连，不用登录、不用付费）：
 *   - 频道列表：POST https://pbaccess.video.qq.com/trpc.multi_vector_layout.mvl_controller.MVLPageHTTPService/getMVLPage?&vversion_platform=2
 *     body {page_params:{page_type:"operation",page_id:"channel_list",channel_id,filter_params:"sort=75"},
 *           page_context:{page_index, _ds_cli_6970df954e7a9803_poster_offset, _poster_size:21, ...}}
 *     频道：电影 100173 / 电视剧 100113 / 短剧 120188 / 综艺 100109 /
 *     动漫 100119 / 少儿 100150 / 纪录片 100105；每页 21 条，has_next_page 翻页。
 *     卡片在 data.modules.normal.cards[].children_list[*].cards[] 里，
 *     params 有 cid / title / new_pic_hz|new_pic_vt|image_url / year /
 *     timelong|episode_updated|marklabel_0_prime_text。
 *   - 搜索：POST https://pbaccess.video.qq.com/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vplatform=2
 *     body 固定（见 search 函数，query 换关键词，pagesize 30）；
 *     结果在 data.normalList.itemList + data.areaBoxList[].itemList 里，
 *     doc.id 是 cid，videoInfo.title / imgUrl / secondLine / videoType
 *     （1=电影，其余按剧集算）/ playSites（只留 enName=qq 的）。
 *   - 详情：GET https://node.video.qq.com/x/api/float_vinfo2?cid=<cid>
 *     c.title / c.pic / c.description / c.year / c.area / rec /
 *     typ（["科幻",["冒险","灾难","院线"]]）/ nam（演员嵌套数组）/
 *     c.video_ids（vid 列表）。
 *   - 分集：GET https://union.video.qq.com/fcgi-bin/data?otype=json&tid=1804&appid=20001238&appkey=6c03bbe9658448a4&union_platform=1&idlist=<vid,...>
 *     回包是 QZOutputJson={...} 文本（不是纯 JSON，先截出 { } 再解析），
 *     每批最多 30 个 vid；results[].fields.vid / title /
 *     category_map[1]（"正片" / "预告" / "花絮" 等，按 py 的规则分组）。
 *   - 播放：GET https://jx4k.fuyingapi.top/api/?key=<key>&url=<封面页URL编码>
 *     封面页形如 https://v.qq.com/x/cover/<cid>/<vid>.html；
 *     成功回 {"code":200,"msg":"解析成功","url":"...m3u8","type":"m3u8",
 *     "quality":"臻彩视听MAX 4K 60帧"}。key 是 py 文件里写死的原 key，
 *     放在模块设置 jxkey 里，失效时再改。
 *     注意：本机直连拿到的 m3u8（apd-vlive.apdcdn.tc.qq.com）在本机测出
 *     418，疑似腾讯 CDN 对机房 IP 的限制；Rex 里由用户自己的设备/网络
 *     播放，真机效果仍需实测。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadChannel（频道枚举 + 页码）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串：cid 或封面页 URL；
 *         找不到时抛错，不返回 null）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件，或传到自己的 Gitee
 *      再用 raw 链接订阅）。想加密再发布时，用官方加密页按需加密，
 *      加密后测试页跑不了，请保留这份明文原文件。
 *   2. jx4k 解析 key 失效时，在 Rex 的模块设置里改 jxkey。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *
 * 注意：模块里不用 fetch / require / DOM，只用 Widget.http；跨调用不依赖
 * 全局变量留下的状态。
 */

var WidgetMetadata = {
  id: "tencent4k.rex",
  title: "腾讯4K",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "腾讯视频：电影/电视剧/短剧/综艺/动漫/少儿/纪录片，jx4k 解析 4K 直链",
  author: "Muse",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "jxkey",
      title: "解析 key",
      type: "input",
      value: "f9ecd007748997c6a81a83c425e9448a",
      description: "jx4k 解析服务的 key（py 源文件里原配的），失效时再改"
    }
  ],
  modules: [
    {
      id: "loadChannel",
      title: "频道",
      functionName: "loadChannel",
      type: "video",
      cacheDuration: 1800,
      params: [
        {
          name: "channel",
          title: "频道",
          type: "enumeration",
          value: "movie",
          enumOptions: [
            { title: "电影", value: "movie" },
            { title: "电视剧", value: "tv" },
            { title: "短剧", value: "mini_series" },
            { title: "综艺", value: "variety" },
            { title: "动漫", value: "cartoon" },
            { title: "少儿", value: "child" },
            { title: "纪录片", value: "doco" }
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
    id: "search-tencent4k",
    title: "搜索腾讯视频",
    functionName: "search",
    type: "video"
  }
};

var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36";
var OKHTTP_UA = "okhttp/3.14.9";
var MVL = "https://pbaccess.video.qq.com/trpc.multi_vector_layout.mvl_controller.MVLPageHTTPService/getMVLPage?&vversion_platform=2";
var SEARCH_API = "https://pbaccess.video.qq.com/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vplatform=2";
var VINFO = "https://node.video.qq.com/x/api/float_vinfo2?cid=";
var UNION = "https://union.video.qq.com/fcgi-bin/data?otype=json&tid=1804&appid=20001238&appkey=6c03bbe9658448a4&union_platform=1&idlist=";
var JX4K = "https://jx4k.fuyingapi.top/api/?key=";
var COVER = "https://v.qq.com/x/cover/";
var DEFAULT_JXKEY = "f9ecd007748997c6a81a83c425e9448a";
var PAGE_SIZE = 21;
var TRAILER_KEYS = ["预告", "花絮", "片花", "特辑", "幕后", "采访", "制作", "MV", "主题曲"];

var CHANNELS = {
  movie: "100173",
  tv: "100113",
  mini_series: "120188",
  variety: "100109",
  cartoon: "100119",
  child: "100150",
  doco: "100105"
};

function pageOf(params) {
  var p = params && params.page ? Number(params.page) : 1;
  if (!p || p < 1) p = 1;
  return p;
}

function jxKeyOf(params) {
  var k = params && params.jxkey ? String(params.jxkey).trim() : "";
  return k || DEFAULT_JXKEY;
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

function safe(s) {
  return clean(s).replace(/\$/g, " ").replace(/#/g, " ").replace(/^\s+|\s+$/g, "");
}

function fixPic(pic) {
  var s = String(pic || "").trim();
  if (!s) return "";
  if (s.indexOf("//") === 0) s = "https:" + s;
  if (s.indexOf("http://") === 0) s = "https://" + s.substring(7);
  if (s.charAt(s.length - 1) === "/") s += "0";
  return s;
}

function baseHeaders(extra) {
  var h = {
    "User-Agent": UA,
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Origin": "https://v.qq.com",
    "Referer": "https://v.qq.com/"
  };
  if (extra) {
    for (var k in extra) h[k] = extra[k];
  }
  return h;
}

// Widget.http 会自动解析 JSON：JSON 接口返回对象，文本接口返回字符串。
// 两种都保留，调用方按需用 data（已解析的 JSON）或 text。
async function siteGet(url, headers) {
  var r = await Widget.http.get(url, { headers: headers || baseHeaders() });
  var text = typeof r.data === "string" ? r.data : (r.data ? JSON.stringify(r.data) : "");
  return { status: r.statusCode, text: text, data: r.data };
}

async function sitePostJson(url, payload, headers) {
  var r = await Widget.http.post(url, JSON.stringify(payload), { headers: headers || baseHeaders({ "Content-Type": "application/json" }) });
  var body = r.data;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  return body || {};
}

// QZOutputJson={...} 这种带前缀的文本回包：截出 { } 再解析。
function parseWrappedJson(text) {
  var s = String(text || "");
  var k = s.indexOf("{");
  var m = s.lastIndexOf("}");
  if (k < 0 || m <= k) return {};
  try { return JSON.parse(s.substring(k, m + 1)); } catch (e) { return {}; }
}

// ---- 频道列表 ----------------------------------------------------------

function ctxFor(page) {
  var offset = (page - 1) * PAGE_SIZE;
  return {
    "page_index": String(page),
    "_ctrl_page_index": String(page),
    "_ds_cli_6970df954e7a9803_poster_offset": String(offset),
    "_ds_cli_6970df954e7a9803_poster_size": String(PAGE_SIZE),
    "_ctrl_showed_module_num": "1",
    "_merger_mod_cnt": "1",
    "sdk_page_ctx": "{\"page_offset\":1,\"page_size\":5,\"used_module_num\":1}",
    "video_un_page_index": "1"
  };
}

// 移植自 py 的 _cards：卡片在 children_list 各子项的 cards[] 里。
function parseCards(j, mediaType) {
  var out = [];
  try {
    var cards = (((j || {}).data || {}).modules || {}).normal || {};
    cards = cards.cards || [];
    for (var ci = 0; ci < cards.length; ci++) {
      var children = cards[ci].children_list || {};
      for (var key in children) {
        if (key === "filter_card" || key === "nav_card") continue;
        var lst = (children[key] || {}).cards;
        if (!lst || Object.prototype.toString.call(lst) !== "[object Array]") continue;
        for (var ii = 0; ii < lst.length; ii++) {
          var p = lst[ii].params || {};
          var title = safe(p.title || p.sub_title || "");
          var pic = p.new_pic_hz || p.new_pic_vt || p.image_url || "";
          if (!title && p.poster) {
            try {
              var poster = JSON.parse(p.poster);
              title = safe(poster.title);
              pic = pic || poster.image_url || "";
            } catch (e) {}
          }
          var cid = String(p.cid || "").trim();
          if (!cid || !title) continue;
          var remarks = safe(p.timelong || p.episode_updated || p.marklabel_0_prime_text || "");
          var year = String(p.year || "");
          out.push({
            id: cid,
            type: "url",
            mediaType: mediaType,
            title: title,
            subtitle: remarks,
            posterPath: fixPic(pic),
            backdropPath: fixPic(pic),
            coverUrl: fixPic(pic),
            releaseDate: year,
            description: remarks ? title + "（" + remarks + "）" : title,
            link: cid
          });
        }
      }
    }
  } catch (e) {}
  return out;
}

async function loadChannel(params) {
  params = params || {};
  var channelId = CHANNELS[String(params.channel || "movie")] || "100173";
  var mediaType = channelId === "100173" ? "movie" : "tv";
  var page = pageOf(params);
  var body = {
    page_params: {
      page_type: "operation",
      page_id: "channel_list",
      channel_id: channelId,
      filter_params: "sort=75"
    },
    page_context: ctxFor(page)
  };
  var j = await sitePostJson(MVL, body);
  var items = parseCards(j, mediaType);
  if (!items.length) throw new Error("腾讯视频频道没有返回内容，可能接口改版或被风控");
  return items;
}

// ---- 搜索 ---------------------------------------------------------------

function searchScore(name, wd) {
  var s = 1;
  if (name === wd) s = 6;
  else if (name.indexOf(wd) === 0) s = 5;
  else if (name.indexOf(wd) >= 0) s = name.length <= 12 ? 4 : 2;
  var bad = ["预告", "花絮", "解说", "盘点", "混剪", "彩蛋", "速看", "剪辑", "反应"];
  for (var i = 0; i < bad.length; i++) {
    if (name.indexOf(bad[i]) >= 0) { s -= 3; break; }
  }
  if (name.length > 30) s -= 1;
  return s;
}

async function search(params) {
  params = params || {};
  var wd = String(params.keyword || "").trim();
  if (!wd) return [];
  var body = {
    version: "25042201",
    clientType: 1,
    filterValue: "",
    uuid: "B1E50847-D25F-4C4B-BBA0-36F0093487F6",
    retry: 0,
    query: wd,
    pagenum: 0,
    isPrefetch: true,
    pagesize: 30,
    queryFrom: 0,
    searchDatakey: "",
    transInfo: "",
    isneedQc: true,
    preQid: "",
    adClientInfo: "",
    extraInfo: {
      isNewMarkLabel: "1",
      multi_terminal_pc: "1",
      themeType: "1",
      sugRelatedIds: "{}",
      appVersion: ""
    }
  };
  var j = await sitePostJson(SEARCH_API, body);
  var out = [];
  var seen = {};
  function push(lst) {
    if (!lst || Object.prototype.toString.call(lst) !== "[object Array]") return;
    for (var i = 0; i < lst.length; i++) {
      var it = lst[i] || {};
      var doc = it.doc || {};
      var info = it.videoInfo || {};
      var vid = String(doc.id || "");
      var name = safe(info.title);
      if (!vid || !name || seen[vid]) continue;
      var sites = info.playSites || [];
      if (sites.length) {
        var hasQq = false;
        for (var s = 0; s < sites.length; s++) {
          if (String((sites[s] || {}).enName || "").toLowerCase() === "qq") { hasQq = true; break; }
        }
        if (!hasQq) continue;
      }
      seen[vid] = true;
      out.push({
        id: vid,
        type: "url",
        mediaType: info.videoType === 1 ? "movie" : "tv",
        title: name,
        subtitle: safe(info.secondLine),
        posterPath: fixPic(info.imgUrl),
        backdropPath: fixPic(info.imgUrl),
        coverUrl: fixPic(info.imgUrl),
        releaseDate: String(info.year || ""),
        description: safe(info.secondLine) || name,
        link: vid,
        _score: searchScore(name, wd)
      });
    }
  }
  var data = (j || {}).data || {};
  push(((data.normalList) || {}).itemList);
  var boxes = data.areaBoxList || [];
  for (var b = 0; b < boxes.length; b++) push(boxes[b].itemList);
  out.sort(function (a, b) { return b._score - a._score; });
  var good = [];
  for (var g = 0; g < out.length; g++) {
    if (out[g]._score > 0) good.push(out[g]);
  }
  var res = (good.length ? good : out).slice(0, 30);
  for (var r = 0; r < res.length; r++) delete res[r]._score;
  return res;
}

// ---- 详情 ---------------------------------------------------------------

function extractCid(link) {
  var s = String(link || "").trim();
  if (!s) return "";
  var m = /\/x\/cover\/([0-9A-Za-z]+)\//.exec(s);
  if (m) return m[1];
  m = /[?&]cid=([0-9A-Za-z]+)/.exec(s);
  if (m) return m[1];
  if (/^[0-9A-Za-z]+$/.test(s)) return s;
  return "";
}

async function fetchVinfo(cid) {
  var r = await siteGet(VINFO + encodeURIComponent(cid), baseHeaders({ Referer: "https://v.qq.com/" }));
  var j = r.data;
  if (typeof j === "string") {
    try { j = JSON.parse(j); } catch (e) { j = {}; }
  }
  return j || {};
}

async function fetchUnionEps(vids) {
  var eps = [];
  var seen = {};
  for (var i = 0; i < vids.length; i += 30) {
    var batch = vids.slice(i, i + 30);
    var r = await siteGet(UNION + batch.join(","));
    var o = parseWrappedJson(r.text);
    var results = o.results || [];
    for (var j = 0; j < results.length; j++) {
      var f = (results[j] || {}).fields || {};
      var vid = String(f.vid || "");
      if (!vid || seen[vid]) continue;
      seen[vid] = true;
      var cat = f.category_map || [];
      eps.push({
        vid: vid,
        title: safe(f.title) || ("第" + (eps.length + 1) + "集"),
        type: cat.length > 1 ? String(cat[1]) : ""
      });
    }
  }
  return eps;
}

async function loadDetail(link) {
  var cid = extractCid(link);
  if (!cid) throw new Error("无法识别的详情链接");
  var j = await fetchVinfo(cid);
  var c = (j || {}).c || {};
  if (!c || !c.title) throw new Error("腾讯视频详情没有返回内容，可能 cid 失效或接口改版");
  var typ = j.typ || [];
  var typeNames = [];
  if (Object.prototype.toString.call(typ) === "[object Array]" && typ.length) {
    if (typ[0]) typeNames.push(String(typ[0]));
    if (typ.length > 1 && Object.prototype.toString.call(typ[1]) === "[object Array]") {
      for (var ti = 0; ti < typ[1].length; ti++) {
        if (typ[1][ti]) typeNames.push(String(typ[1][ti]));
      }
    }
  }
  var actors = [];
  var nam = j.nam || [];
  for (var ni = 0; ni < nam.length; ni++) {
    if (Object.prototype.toString.call(nam[ni]) === "[object Array]") {
      for (var nj = 0; nj < nam[ni].length; nj++) {
        if (nam[ni][nj]) actors.push(String(nam[ni][nj]));
      }
    } else if (nam[ni]) {
      actors.push(String(nam[ni]));
    }
  }
  var vids = [];
  var rawVids = c.video_ids || [];
  for (var vi = 0; vi < rawVids.length && vids.length < 300; vi++) {
    if (rawVids[vi]) vids.push(String(rawVids[vi]));
  }
  var eps = await fetchUnionEps(vids);
  if (!eps.length) {
    for (var ei = 0; ei < vids.length; ei++) {
      eps.push({ vid: vids[ei], title: vids.length > 1 ? ("第" + (ei + 1) + "集") : "正片", type: "" });
    }
  }
  // 按 py 的规则分组：正片一组，预告 / 花絮片花 / 特辑各一组。
  var main = [];
  var groups = { "预告": [], "花絮片花": [], "特辑": [] };
  for (var ei2 = 0; ei2 < eps.length; ei2++) {
    var ep = eps[ei2];
    var t = ep.type || "";
    var isTrailer = false;
    for (var tk = 0; tk < TRAILER_KEYS.length; tk++) {
      if (t && t.indexOf(TRAILER_KEYS[tk]) >= 0) { isTrailer = true; break; }
    }
    if (t && isTrailer) {
      if (t.indexOf("预告") >= 0) groups["预告"].push(ep);
      else if (t.indexOf("花絮") >= 0 || t.indexOf("片花") >= 0) groups["花絮片花"].push(ep);
      else groups["特辑"].push(ep);
    } else {
      main.push(ep);
    }
  }
  var ordered = [];
  function tag(list, label) {
    for (var q = 0; q < list.length; q++) ordered.push({ ep: list[q], label: label });
  }
  tag(main, main.length > 1 ? "" : "正片");
  tag(groups["预告"], "预告");
  tag(groups["花絮片花"], "花絮");
  tag(groups["特辑"], "特辑");
  var related = [];
  for (var ri = 0; ri < ordered.length; ri++) {
    var o = ordered[ri];
    var epTitle = o.ep.title;
    var showTitle = o.label && o.label !== "正片" ? (o.label + " · " + epTitle) : epTitle;
    var coverUrl = COVER + cid + "/" + o.ep.vid + ".html";
    related.push({
      id: cid + "/" + o.ep.vid,
      type: "url",
      mediaType: main.length > 1 ? "tv" : "movie",
      title: showTitle,
      subtitle: o.label || "",
      posterPath: fixPic(c.pic),
      backdropPath: fixPic(c.pic),
      coverUrl: fixPic(c.pic),
      link: coverUrl
    });
  }
  var lines = [];
  if (typeNames.length) lines.push("类型：" + typeNames.join("、"));
  if (c.year) lines.push("年份：" + c.year);
  if (c.area) lines.push("地区：" + clean(c.area));
  if (actors.length) lines.push("演员：" + actors.join("、"));
  var rec = safe(j.rec || c.rec || "");
  if (rec) lines.push("看点：" + rec);
  var desc = clean(c.description);
  if (desc) lines.push("简介：" + desc);
  var item = {
    id: cid,
    type: "url",
    mediaType: main.length > 1 ? "tv" : "movie",
    title: safe(c.title || c.full_title || cid),
    subtitle: [String(c.year || ""), rec].filter(function (x) { return !!x; }).join(" · "),
    posterPath: fixPic(c.pic),
    backdropPath: fixPic(c.pic),
    coverUrl: fixPic(c.pic),
    releaseDate: String(c.year || ""),
    description: lines.join("\n"),
    link: cid
  };
  if (typeNames.length) {
    item.genreItems = typeNames.map(function (n) { return { id: n, title: n }; });
  }
  if (actors.length) {
    item.peoples = actors.map(function (n) { return { id: n, title: n, role: "演员" }; });
  }
  if (related.length) item.relatedItems = related;
  return item;
}

// ---- 播放 ---------------------------------------------------------------

async function loadResource(params) {
  params = params || {};
  var raw = String(params.link || params.id || "").trim();
  if (!raw) return [];
  var page = raw;
  if (raw.indexOf("http") !== 0) {
    // 裸 cid：先取详情拿第一个 vid，再拼封面页。
    var cid = extractCid(raw);
    if (!cid) return [];
    var j = await fetchVinfo(cid);
    var c = (j || {}).c || {};
    var vids = c.video_ids || [];
    if (!vids.length) return [];
    page = COVER + cid + "/" + String(vids[0]) + ".html";
  } else if (!/^https?:\/\//.test(page)) {
    return [];
  } else {
    var m = /\/x\/cover\/([0-9A-Za-z]+)\/([0-9A-Za-z]+)\.html/.exec(page);
    if (!m) {
      var cm = /[?&]cid=([0-9A-Za-z]+)/.exec(page);
      if (cm) page = COVER + cm[1] + ".html";
      else return [];
    }
  }
  var key = jxKeyOf(params);
  var api = JX4K + encodeURIComponent(key) + "&url=" + encodeURIComponent(page);
  var r;
  try {
    r = await Widget.http.get(api, {
      headers: {
        "User-Agent": OKHTTP_UA,
        "Content-Type": "application/x-www-form-urlencoded"
      }
    });
  } catch (e) {
    return [];
  }
  var body = r.data;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  var url = String((body || {}).url || "");
  if (String((body || {}).code) === "200" && url.indexOf("http") === 0) {
    var quality = String((body || {}).quality || "");
    return [{
      name: "正片" + (quality ? " · " + quality : ""),
      description: "jx4k 解析直链" + (quality ? "（" + quality + "）" : ""),
      url: url,
      customHeaders: { "User-Agent": UA, "Referer": "https://v.qq.com/" },
      playerType: "app"
    }];
  }
  return [];
}

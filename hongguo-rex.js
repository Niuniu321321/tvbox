/**
 * 红果短剧 · Rex 模块（明文版）
 *
 * 来源：clun.top 的红果 py 爬虫（hongguo.py，8312 行）精简而来，只做核心
 * 功能：列表、搜索、详情。数据全部走红果官网 hongguoduanju.com 的公开页面
 * 与搜索 API，无需登录、无需设备注册。
 *
 * 列表/搜索/详情已用真实接口验证通过（2026-11-29）：
 * - 首页 https://hongguoduanju.com/ 的 _ROUTER_DATA（4 个热播分区）
 * - 搜索 https://hongguoduanju.com/api/search/result/?query=&page=（真分页，每页 10 条）
 * - 分类 https://hongguoduanju.com/category?tab=1|2（真人剧/漫画）与 /category/<route>（漫剧/AI剧）
 * - 榜单 https://hongguoduanju.com/rank/<route>（单页 20 条）
 * - 详情 https://hongguoduanju.com/detail?series_id=（片名/封面/简介/标签/可看集数）
 *
 * 播放写不了（已实测确认，原因写在 loadResource 里）：
 * - App 取流接口 video_model（multi/single）与 video_tab（GET，签名/不签名、两个
 *   域名都试过）目前一律回 HTTP 200 + 空体，已停服；2026-11-21 还能通，11-29 已不通。
 * - 另一条 fplay 取流路只认红果 App 自身的磁盘缓存（MMKV）里的凭据，Rex 里没有
 *   那个 App、读不到它的私有缓存，拿不到 hash/bid。
 * - 即使拿到模型，片源也是 CENC 加密（encv/tenc + spade_a 密钥），原 py 是把整片
 *   下载下来 AES 解密再从本机 127.0.0.1 服务吐给播放器；Rex 没有本机服务、也
 *   不能边下边解密边播。只有极少数“相容资源”低清档是未加密直链，且只在 App 缓存里出现。
 * - 网页播放页是纯客户端壳，SSR 里没有视频地址（protectedPlayback 只是个布尔值）。
 * 所以 loadResource 会直接抛一个说明原因的错误，而不是返回播不出的地址。
 *
 * 详情分集说明：网页详情页只开放前 3 集（accessible_episode_cnt=3），完整分集表
 * 要走 App 的 video_detail 接口，那需要约 500 行的 sixgod 签名（gorgon/helios/
 * medusa）移植，本模块没做；分集数以详情页 episode_right_text 为准。
 */

var WidgetMetadata = {
  id: "hongguo.rex",
  title: "红果短剧",
  version: "1.0.0",
  requiredVersion: "0.0.7",
  description: "红果免费短剧：热播、榜单、分类、搜索、详情（播放接口已停服，见模块注释）",
  author: "",
  site: "https://hongguoduanju.com",
  contentType: "video",
  modules: [
    {
      id: "home",
      title: "热播短剧",
      functionName: "loadHome",
      params: [
        {
          name: "section",
          title: "分区",
          type: "enumeration",
          value: "all",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "真人剧", value: "human" },
            { title: "漫剧", value: "comic" },
            { title: "AI剧", value: "ai" }
          ]
        }
      ]
    },
    {
      id: "rank",
      title: "排行榜",
      functionName: "loadRank",
      params: [
        {
          name: "kind",
          title: "榜单",
          type: "enumeration",
          value: "hot",
          enumOptions: [
            { title: "最热", value: "hot" },
            { title: "最新", value: "new" }
          ]
        },
        {
          name: "type",
          title: "类型",
          type: "enumeration",
          value: "drama",
          enumOptions: [
            { title: "真人剧", value: "drama" },
            { title: "漫剧", value: "comic_drama" },
            { title: "AI剧", value: "ai_drama" },
            { title: "全部", value: "all" }
          ]
        }
      ]
    },
    {
      id: "category",
      title: "分类浏览",
      functionName: "loadCategory",
      params: [
        {
          name: "channel",
          title: "频道",
          type: "enumeration",
          value: "drama",
          enumOptions: [
            { title: "真人剧", value: "drama" },
            { title: "漫剧", value: "comic_drama" },
            { title: "AI剧", value: "ai_drama" },
            { title: "漫画", value: "comic" }
          ]
        },
        {
          name: "topic",
          title: "主题",
          type: "enumeration",
          value: "",
          enumOptions: [
            { title: "全部", value: "" },
            { title: "玄幻", value: "cate_1019" },
            { title: "奇幻", value: "cate_1020" },
            { title: "科幻", value: "cate_1092" },
            { title: "志怪", value: "cate_1027" },
            { title: "喜剧", value: "cate_303" },
            { title: "青春", value: "cate_297" },
            { title: "悬疑", value: "cate_165" }
          ],
          belongTo: { paramName: "channel", value: ["drama"] }
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "loadResource",
      title: "播放",
      functionName: "loadResource",
      type: "stream"
    }
  ],
  search: {
    id: "search-hongguo",
    title: "搜索",
    functionName: "search",
    params: [{ name: "page", title: "页码", type: "page" }]
  }
};

var HG_SITE = "https://hongguoduanju.com";
var HG_UA = "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/* 从 HTML 里取出 window._ROUTER_DATA = {...} 的 JSON 对象（大括号配对扫描，避开字符串内的括号）。 */
function hgParseRouterData(html) {
  if (!html || typeof html !== "string") return null;
  var m = html.match(/(?:window\.)?_ROUTER_DATA\s*=\s*/);
  if (!m) return null;
  var i = m.index + m[0].length;
  while (i < html.length && /\s/.test(html[i])) i++;
  if (html[i] !== "{") return null;
  var depth = 0;
  var inStr = false;
  var esc = false;
  for (var j = i; j < html.length; j++) {
    var c = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(i, j + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}

function hgText(v) {
  return v === undefined || v === null ? "" : String(v);
}

/* 统一把站点条目（video_data 形态或平铺形态）转成 Rex 条目。 */
function hgToItem(x) {
  if (!x) return null;
  var vd = (x.video_data && typeof x.video_data === "object") ? x.video_data : x;
  var sid = hgText(vd.series_id || x.series_id || x.keyword || vd.keyword || "");
  if (!sid) return null;
  var name = hgText(vd.series_title || vd.series_name || x.series_name || x.name || "未命名");
  var count = vd.episode_cnt || x.episode_cnt || 0;
  var pic = hgText(vd.series_cover || x.series_cover || "");
  var intro = hgText(vd.series_intro || x.series_intro || "");
  return {
    id: sid,
    type: "url",
    link: "hongguo:" + sid,
    title: name,
    posterPath: pic,
    description: intro,
    subtitle: count ? ("全" + count + "集") : ""
  };
}

async function hgGetRouterData(url) {
  var r = await Widget.http.get(url, { headers: { "User-Agent": HG_UA, Accept: "text/html" } });
  var data = hgParseRouterData(typeof r.data === "string" ? r.data : "");
  if (!data) throw new Error("红果页面数据解析失败");
  return data;
}

/* 首页：4 个热播分区（全部/真人剧/漫剧/AI剧），每区 9 条。 */
async function loadHome(params) {
  var section = (params && params.section) || "all";
  var data = await hgGetRouterData(HG_SITE + "/");
  var page = (data.loaderData || {}).page || {};
  var sections = page.homeSections || [];
  var out = [];
  var seen = {};
  for (var i = 0; i < sections.length; i++) {
    var sec = sections[i];
    if (section !== "all" && sec.tab_type !== section) continue;
    var list = sec.video_list || [];
    for (var j = 0; j < list.length; j++) {
      var it = hgToItem(list[j]);
      if (it && !seen[it.id]) { seen[it.id] = true; out.push(it); }
    }
  }
  if (!out.length) throw new Error("红果首页没有拿到数据");
  return out;
}

/* 排行榜：单页 20 条。路由：最热/最新 × 真人剧/漫剧/AI剧/全部。 */
var HG_RANK_ROUTES = {
  hot_drama: "hot-real-drama",
  new_drama: "new-real-drama",
  hot_comic_drama: "hot-comic-drama",
  new_comic_drama: "new-comic-drama",
  hot_ai_drama: "hot-ai-drama",
  new_ai_drama: "new-ai-drama",
  hot_all: "hot-drama",
  new_all: "new-drama"
};

async function loadRank(params) {
  var kind = (params && params.kind) || "hot";
  var type = (params && params.type) || "drama";
  var route = HG_RANK_ROUTES[kind + "_" + type];
  if (!route) throw new Error("未知的榜单类型");
  var data = await hgGetRouterData(HG_SITE + "/rank/" + route);
  var loader = data.loaderData || {};
  var payload = null;
  for (var k in loader) {
    var v = loader[k];
    if (v && typeof v === "object" && v.content && v.content.rankList) { payload = v; break; }
  }
  if (!payload) throw new Error("红果榜单没有拿到数据");
  var rows = (payload.content || {}).rankList || [];
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var x = rows[i];
    var sid = hgText(x.seriesId || x.id || "");
    if (!sid) continue;
    out.push({
      id: sid,
      type: "url",
      link: "hongguo:" + sid,
      title: hgText(x.title || x.name || "未命名"),
      posterPath: hgText(x.cover || x.cover_image || ""),
      subtitle: hgText(x.heatText || x.primaryMetricText || "")
    });
  }
  if (!out.length) throw new Error("红果榜单是空的");
  return out;
}

/* 分类：真人剧/漫画走查询式页（tab + topic + page），漫剧/AI剧走路径页（只认 page）。 */
async function loadCategory(params) {
  var channel = (params && params.channel) || "drama";
  var topic = (params && params.topic) || "";
  var page = Number((params && params.page) || 1) || 1;
  var data;
  var rows = [];
  if (channel === "drama" || channel === "comic") {
    var q = "tab=" + (channel === "drama" ? "1" : "2");
    if (topic && channel === "drama") q += "&topic=" + encodeURIComponent(topic);
    if (page > 1) q += "&page=" + page;
    data = await hgGetRouterData(HG_SITE + "/category?" + q);
    var loader = data.loaderData || {};
    var p = loader.category_$ || loader.category_page || {};
    rows = p.recommendList || [];
  } else {
    var route = channel === "comic_drama" ? "comic-drama" : "ai-drama";
    var url = HG_SITE + "/category/" + route + (page > 1 ? "?page=" + page : "");
    data = await hgGetRouterData(url);
    var ld = data.loaderData || {};
    for (var k in ld) {
      var v = ld[k];
      if (v && typeof v === "object" && v.recommendList) { rows = v.recommendList; break; }
    }
  }
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var it = hgToItem(rows[i]);
    if (it) out.push(it);
  }
  if (!out.length) throw new Error("这个分类没有拿到数据");
  return out;
}

/* 搜索：官网 JSON API，真分页，每页 10 条。 */
async function search(params) {
  var keyword = ((params && params.keyword) || "").trim();
  if (!keyword) throw new Error("请输入搜索关键词");
  var page = Number((params && params.page) || 1) || 1;
  var r = await Widget.http.get(HG_SITE + "/api/search/result/", {
    params: { query: keyword, page: String(page) },
    headers: {
      "User-Agent": HG_UA,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Referer: HG_SITE + "/search"
    }
  });
  var data = r.data || {};
  var rows = data.searchList || [];
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var it = hgToItem(rows[i]);
    if (it) out.push(it);
  }
  return out;
}

/* 详情：官网详情页 SSR。link 格式 hongguo:<series_id>。 */
async function loadDetail(link) {
  var m = /^hongguo:(\d+)$/.exec(link || "");
  if (!m) throw new Error("无法识别的详情链接");
  var sid = m[1];
  var data = await hgGetRouterData(HG_SITE + "/detail?series_id=" + sid);
  var p = ((data.loaderData || {}).detail_page) || {};
  var s = p.seriesDetail || {};
  if (!s.series_id && !s.series_name) throw new Error("找不到这部短剧");
  var name = hgText(s.series_name || "");
  var pic = hgText(s.series_cover || "");
  var intro = hgText(s.series_intro || "");
  var remarks = hgText(s.episode_right_text || "");
  var total = s.episode_cnt || (s.series_episode_info && s.series_episode_info.episode_cnt) || 0;
  var actors = [];
  var celebs = s.celebrities || [];
  for (var i = 0; i < celebs.length; i++) {
    if (celebs[i] && celebs[i].nickname) actors.push(celebs[i].nickname);
  }
  var vids = s.vid_list || [];
  var eps = [];
  for (var j = 0; j < vids.length; j++) {
    var vid = hgText(vids[j]);
    if (!vid) continue;
    eps.push({
      id: "hongguo:ep:" + sid + ":" + vid,
      type: "url",
      link: "hongguo:ep:" + sid + ":" + vid,
      title: "第" + (j + 1) + "集",
      episode: j + 1
    });
  }
  return {
    id: sid,
    type: "url",
    link: link,
    title: name,
    posterPath: pic,
    backdropPath: pic,
    description: intro,
    subtitle: remarks || (total ? ("全" + total + "集") : ""),
    genreItems: (s.tags || []).map(function (t) { return { id: String(t), title: String(t) }; }),
    peoples: actors.map(function (a) { return { id: a, title: a, role: "演员" }; }),
    episodeItems: eps
  };
}

/* 播放：写不了。原因见文件头注释。 */
async function loadResource(params) {
  throw new Error("红果播放接口已停服：video_model / video_tab 取流接口目前只返回空数据，另一条 fplay 路要读红果 App 自己的磁盘缓存，Rex 里没有那个 App；而且片源是 CENC 加密的，Rex 也无法像原爬虫那样下载解密再本地转发。列表、搜索、详情可以正常用。");
}

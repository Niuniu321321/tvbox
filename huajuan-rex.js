/**
 * 花卷网盘 · Rex 模块（明文版，自己写）
 *
 * 来源：把猫源包（cat-bundle）里的「花卷」站（mmpanpan.site，MacCMS 模板）
 * 按 Rex 官方文档 https://modules.rexnow.app/guide/ 的要求改写成 Rex 模块。
 * 规范：0.0.7 内核（requiredVersion "0.0.7"），contentType "video"。
 *
 * 接口实测（2026-11-30，直连，不用登录、不用付费）：
 *   - 站地址默认 https://www.mmpanpan.site，备用 http://tvpanpan.site。
 *     /index.php/vod/show/ 路由返回的是 JSON 包裹的整页 HTML（首字符是 "
 *     号），模块里先 JSON.parse 解一层再解析；搜索/详情页返回普通 HTML。
 *   - 分类：GET /index.php/vod/show[/by/{time|hits|score}]/id/{type_id}
 *     /page/{n}[/year/{yyyy}].html，type_id：22 高清 / 1 电影 / 2 剧集 /
 *     3 动漫 / 23 AI短剧 / 21 综艺 / 24 4K原盘；列表项是 .module-item，
 *     标题在 .module-item-title，封面在 .module-item-pic img 的 data-src
 *     （src 是占位符 "/"，不能直接用），备注在 .module-item-text。
 *   - 搜索：GET /index.php/vod/search/page/{n}/wd/{关键词}.html，列表项是
 *     .module-search-item（不是包里旧代码写的 .module-card-item，站模板
 *     换过）；标题取 h3 a（干净标题），.module-item-pic a 的 title 带
 *     “立刻播放”前缀要去掉；备注在 .video-serial。搜“功夫”实测 10 条。
 *   - 详情：GET /index.php/vod/detail/id/{id}.html，标题 h1，海报在
 *     .video-cover .module-item-pic img 的 data-src，导演/主演/年份/备注/
 *     简介在 .video-info-item（5 项，顺序固定），网盘链接在
 *     .module-downlist .module-row-one（h4 是“片名 - 第N集”，p 就是
 *     分享链接；tab 名是夸克1/baidu1 这类资源组名）。实测“功夫梦：融合之道”
 *     有 2 条：夸克 https://pan.quark.cn/s/9c3715189987、百度
 *     https://pan.baidu.com/s/1aVYf7sp-uSvZ_e5p_e2EpQ?pwd=tpw3。
 *   - 播放：盘搜给的是网盘分享链接，不是视频直链。夸克链接点开后自动
 *     转存到你的夸克网盘根目录（要先在「夸克扫码登录」模块扫码登录一
 *     次，凭证存在共享缓存里供这里用），存完返回视频直链直接播；其他
 *     网盘的链接点开后还是在对应网盘 App 里转存观看。
 *   - 夸克转存接口（来自开源实现 yenkj/quarkapi 的 quark.js）：
 *     sharepage/token 拿 stoken → sharepage/detail 列出分享里的视频
 *     文件（夹子会递归进去）→ sharepage/save 转存 → task 轮询等存完
 *     → file/download 拿直链。转存失败、分享里没有视频、没登录时都
 *     抛中文错，不返回空。注意：drive-pc.quark.cn 这边连不上（HTTP 000），
 *     转存这几步没法在这边真网验证，形状按开源实现写的，须在真机上试。
 *
 * 包含的入口（按官方要求的方法名）：
 *   列表：loadCategory（分类 + 年份 + 排序 + 页码）
 *   搜索：search（顶层 search，关键词在 params.keyword）
 *   详情：loadDetail(link)（只收 link 字符串，完整详情页地址；找不到时抛错，
 *         不返回 null；网盘链接放在 episodeItems 里，每条一个“集”）
 *   资源：loadResource（id / 函数名固定为 loadResource，type "stream"；
 *         返回网盘分享链接，name 是网盘名 + 集数）
 *
 * 用法：
 *   1. 把本文件导入 Rex（模块页 → 导入 → 选这个文件）。想加密再发布时，
 *      用官方加密页按需加密，加密后测试页跑不了，请保留这份明文原文件。
 *   2. 站地址连不上时，在 Rex 的模块设置里把 host 换成
 *      http://tvpanpan.site。
 *   3. 在官方测试页 https://modules.rexnow.app/ 粘贴本文件可直接跑每个入口、
 *      看卡片预览和诊断。
 *   4. 本模块只在本地模拟里用真实下载的站内 HTML 测过，没在真 Rex App 里
 *      测过；真机上的播放、缓存以 App 为准。
 */

var WidgetMetadata = {
  id: "huajuan.rex",
  title: "花卷网盘",
  version: "1.1.0",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "花卷网盘搜索：搜网盘分享链接；夸克链接点开自动转存到你的夸克网盘并直接播放（需先扫码登录），其他网盘在对应 App 里转存观看",
  author: "Muse",
  site: "https://www.mmpanpan.site",
  detailCacheDuration: 60,
  globalParams: [
    {
      name: "host",
      title: "站地址",
      type: "input",
      value: "https://www.mmpanpan.site",
      description: "连不上时换成 http://tvpanpan.site"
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
          name: "type_id",
          title: "分类",
          type: "enumeration",
          value: "1",
          enumOptions: [
            { title: "高清", value: "22" },
            { title: "电影", value: "1" },
            { title: "剧集", value: "2" },
            { title: "动漫", value: "3" },
            { title: "AI短剧", value: "23" },
            { title: "综艺", value: "21" },
            { title: "4K原盘", value: "24" }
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
            { title: "2015", value: "2015" },
            { title: "2014", value: "2014" },
            { title: "2013", value: "2013" },
            { title: "2012", value: "2012" },
            { title: "2011", value: "2011" },
            { title: "2010", value: "2010" }
          ]
        },
        {
          name: "by",
          title: "排序",
          type: "enumeration",
          value: "time",
          enumOptions: [
            { title: "时间", value: "time" },
            { title: "人气", value: "hits" },
            { title: "评分", value: "score" }
          ]
        },
        {
          name: "page",
          title: "页码",
          type: "page",
          value: "1"
        }
      ]
    },
    {
      id: "loadResource",
      title: "网盘链接",
      functionName: "loadResource",
      type: "stream"
    }
  ],
  search: {
    id: "search",
    title: "搜索",
    functionName: "search",
    type: "video",
    params: [
      {
        name: "keyword",
        title: "关键词",
        type: "input",
        value: "",
        description: "搜片名，如：功夫"
      }
    ]
  }
};

var HUAJUAN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
var HUAJUAN_DEFAULT_HOST = "https://www.mmpanpan.site";
var HUAJUAN_FALLBACK_HOST = "http://tvpanpan.site";

function huajuanHost(params) {
  var host = "";
  if (params && typeof params.host === "string") host = params.host.trim();
  if (!host) host = HUAJUAN_DEFAULT_HOST;
  while (host.charAt(host.length - 1) === "/") host = host.slice(0, -1);
  return host;
}

function huajuanFallbackHost(host) {
  if (host === HUAJUAN_DEFAULT_HOST) return HUAJUAN_FALLBACK_HOST;
  if (host === HUAJUAN_FALLBACK_HOST) return HUAJUAN_DEFAULT_HOST;
  return "";
}

function huajuanUnwrap(text) {
  if (typeof text !== "string") return text;
  var t = text.trim();
  if (t.charAt(0) === '"') {
    try {
      var decoded = JSON.parse(t);
      if (typeof decoded === "string") return decoded;
    } catch (e) {}
  }
  return text;
}

async function huajuanFetch(params, path) {
  var host = huajuanHost(params);
  var lastError = null;
  var hosts = [host];
  var fallback = huajuanFallbackHost(host);
  if (fallback) hosts.push(fallback);
  for (var i = 0; i < hosts.length; i++) {
    var url = hosts[i] + path;
    try {
      var r = await Widget.http.get(url, { headers: { "User-Agent": HUAJUAN_UA } });
      var html = huajuanUnwrap(r.data);
      if (typeof html !== "string" || html.indexOf("<html") < 0) {
        throw new Error("返回的不是网页");
      }
      return { html: html, url: url, host: hosts[i] };
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error("花卷站连不上（" + (lastError && lastError.message ? lastError.message : "网络错误") + "），请检查网络或在模块设置里换站地址");
}

function huajuanAbs(href, base) {
  if (!href) return "";
  href = String(href).trim();
  if (!href || href === "/" || href.indexOf("javascript:") === 0) return "";
  if (/^https?:\/\//i.test(href)) return href;
  var m = String(base || "").match(/^(https?:\/\/[^\/]+)/i);
  var origin = m ? m[1] : "";
  if (href.charAt(0) === "/") return origin + href;
  var b = String(base || "").split("?")[0];
  var idx = b.lastIndexOf("/");
  var dir = idx >= 0 ? b.slice(0, idx + 1) : origin + "/";
  return dir + href;
}

function huajuanPoster(img, base) {
  if (!img || !img.length) return "";
  var src = img.attr("data-original") || img.attr("data-src") || img.attr("src") || "";
  src = String(src).trim();
  if (!src || src === "/" || /(?:^|\/)load\.gif(?:\?|$)/i.test(src)) return "";
  return huajuanAbs(src, base);
}

function huajuanDetailId(href) {
  if (!href) return "";
  var m = String(href).match(/\/vod\/detail\/id\/(\d+)\.html/);
  return m ? m[1] : "";
}

function huajuanPanName(url) {
  if (/pan\.quark\.cn/i.test(url)) return "夸克网盘";
  if (/pan\.baidu\.com|pan\.baidu\.cn/i.test(url)) return "百度网盘";
  if (/alipan\.com|aliyundrive\.com/i.test(url)) return "阿里云盘";
  if (/123pan\.com|123pan\.cn/i.test(url)) return "123云盘";
  if (/cloud\.189\.cn/i.test(url)) return "天翼云盘";
  if (/115\.com/i.test(url)) return "115网盘";
  if (/drive\.uc\.cn/i.test(url)) return "UC网盘";
  if (/xunlei\.com|pan\.xunlei\.com/i.test(url)) return "迅雷云盘";
  var m = url.match(/^https?:\/\/([^\/]+)/i);
  return m ? m[1] : "网盘";
}

// ---- 夸克转存（只对 pan.quark.cn 的分享链接生效）----
// 凭证来自「夸克扫码登录」模块，存在 Widget.sharedCache（命名空间 quark）里。
var QUARK_DRIVE_PC = "https://drive-pc.quark.cn/1/clouddrive";
var QUARK_DRIVE = "https://drive.quark.cn/1/clouddrive";
var QUARK_DRIVE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) quark-cloud-drive/2.5.20 Chrome/100.0.4896.160 Electron/18.3.5.4-b478491100 Safari/537.36 Channel/pckk_other_ch";
var QUARK_VIDEO_EXTS = [".mp4", ".mkv", ".avi", ".mov", ".wmv", ".flv", ".webm", ".m4v", ".rmvb", ".ts"];
var QUARK_MAX_FILES = 50;
var QUARK_POLL_MAX = 10;
var QUARK_POLL_DELAY_MS = 1000;

function quarkSleep(ms) {
  if (typeof setTimeout === "function") {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }
  return Promise.resolve();
}

function quarkCookie() {
  var c = "";
  try {
    c = Widget.sharedCache.get("quark", "quark_cookie") || "";
  } catch (e) {
    c = "";
  }
  if (!c) c = Widget.storage.get("quark_cookie") || "";
  return c;
}

function quarkJson(r) {
  var d = r.data;
  if (typeof d === "string") {
    try {
      d = JSON.parse(d);
    } catch (e) {
      throw new Error("夸克返回的不是 JSON，请检查网络");
    }
  }
  if (!d || typeof d !== "object") throw new Error("夸克返回为空，请重试");
  return d;
}

function quarkTs() {
  var t = Date.now();
  return "&__dt=" + String(t % 1000) + "&__t=" + String(t);
}

function quarkHeaders(cookie, referer) {
  return {
    "User-Agent": QUARK_DRIVE_UA,
    "Accept": "application/json, text/plain, */*",
    "Content-Type": "application/json",
    "Origin": "https://pan.quark.cn",
    "Referer": referer || "https://pan.quark.cn/",
    "Cookie": cookie
  };
}

function quarkCheck(d, what) {
  if (!d || d.code !== 0) {
    throw new Error(what + "失败：" + (d && d.message ? d.message : "未知错误"));
  }
  return d.data || {};
}

function quarkExtractPwdId(url) {
  var m = String(url || "").match(/pan\.quark\.cn\/s\/([A-Za-z0-9]+)/);
  return m ? m[1] : "";
}

function quarkIsVideo(name) {
  var n = String(name || "").toLowerCase();
  for (var i = 0; i < QUARK_VIDEO_EXTS.length; i++) {
    if (n.slice(-QUARK_VIDEO_EXTS[i].length) === QUARK_VIDEO_EXTS[i]) return true;
  }
  return false;
}

async function quarkGetStoken(cookie, pwdId, referer) {
  var url = QUARK_DRIVE_PC + "/share/sharepage/token?pr=ucpro&fr=pc&uc_param_str=" + quarkTs();
  var r = await Widget.http.post(url, { pwd_id: pwdId, passcode: "" }, { headers: quarkHeaders(cookie, referer) });
  var d = quarkCheck(quarkJson(r), "拿夸克分享凭证");
  if (!d.stoken) throw new Error("拿夸克分享凭证失败：返回里没有 stoken");
  return d.stoken;
}

async function quarkListVideos(cookie, pwdId, stoken, pdirFid, depth, out) {
  if (out.length >= QUARK_MAX_FILES) return out;
  var url = QUARK_DRIVE_PC + "/share/sharepage/detail?pr=ucpro&fr=pc&uc_param_str="
    + "&pwd_id=" + encodeURIComponent(pwdId)
    + "&stoken=" + encodeURIComponent(stoken)
    + "&pdir_fid=" + encodeURIComponent(pdirFid)
    + "&force=0&_page=1&_size=100&_fetch_banner=1&_fetch_share=1&_fetch_total=1"
    + "&_sort=file_type:asc,file_name:asc" + quarkTs();
  var r = await Widget.http.get(url, { headers: quarkHeaders(cookie, "https://pan.quark.cn/s/" + pwdId) });
  var d = quarkCheck(quarkJson(r), "读夸克分享内容");
  var list = d.list || [];
  var folders = [];
  for (var i = 0; i < list.length; i++) {
    var f = list[i];
    if (!f || !f.fid) continue;
    if (f.file_type === 0) {
      if (depth < 3) folders.push(f);
    } else if (quarkIsVideo(f.file_name)) {
      out.push({ fid: f.fid, token: f.share_fid_token || "", name: f.file_name || "视频", size: f.size || 0 });
      if (out.length >= QUARK_MAX_FILES) return out;
    }
  }
  for (var j = 0; j < folders.length; j++) {
    await quarkListVideos(cookie, pwdId, stoken, folders[j].fid, depth + 1, out);
    if (out.length >= QUARK_MAX_FILES) return out;
  }
  return out;
}

async function quarkSaveAndPlay(cookie, shareUrl) {
  var pwdId = quarkExtractPwdId(shareUrl);
  if (!pwdId) throw new Error("不是有效的夸克分享链接");
  var referer = "https://pan.quark.cn/s/" + pwdId;
  var stoken = await quarkGetStoken(cookie, pwdId, referer);
  var videos = await quarkListVideos(cookie, pwdId, stoken, "0", 0, []);
  if (!videos.length) throw new Error("这个夸克分享里没有视频文件");
  var saveUrl = QUARK_DRIVE + "/share/sharepage/save?pr=ucpro&fr=pc&uc_param_str=" + quarkTs();
  var r = await Widget.http.post(saveUrl, {
    fid_list: videos.map(function (v) { return v.fid; }),
    fid_token_list: videos.map(function (v) { return v.token; }),
    to_pdir_fid: "0",
    pwd_id: pwdId,
    stoken: stoken,
    pdir_fid: "0",
    scene: "link"
  }, { headers: quarkHeaders(cookie, referer) });
  var saved = quarkCheck(quarkJson(r), "转存到夸克网盘");
  var taskId = saved.task_id;
  if (!taskId) throw new Error("转存失败：没有拿到任务号");
  var topFids = null;
  for (var i = 0; i < QUARK_POLL_MAX; i++) {
    var taskUrl = QUARK_DRIVE_PC + "/task?pr=ucpro&fr=pc&uc_param_str="
      + "&task_id=" + encodeURIComponent(taskId)
      + "&retry_index=" + i + quarkTs();
    var tr = await Widget.http.get(taskUrl, { headers: quarkHeaders(cookie, referer) });
    var td = quarkCheck(quarkJson(tr), "查转存进度");
    if (td.status === 2) {
      topFids = (td.save_as && td.save_as.save_as_top_fids) || null;
      break;
    }
    if (td.status === 3) throw new Error("转存失败：" + (td.message || "夸克那边没存下来"));
    if (i < QUARK_POLL_MAX - 1) await quarkSleep(QUARK_POLL_DELAY_MS);
  }
  if (!topFids || !topFids.length) {
    throw new Error("转存还在进行，稍等一下再点一次（文件存好后会在你夸克网盘根目录里）");
  }
  var dlUrl = QUARK_DRIVE_PC + "/file/download?pr=ucpro&fr=pc&uc_param_str=";
  var dr = await Widget.http.post(dlUrl, { fids: topFids }, { headers: quarkHeaders(cookie, referer) });
  var dd = quarkCheck(quarkJson(dr), "拿播放链接");
  var byFid = {};
  var arr = Array.isArray(dd) ? dd : [];
  for (var k = 0; k < arr.length; k++) {
    if (arr[k] && arr[k].fid && arr[k].download_url) byFid[arr[k].fid] = arr[k].download_url;
  }
  var playHeaders = {
    "User-Agent": QUARK_DRIVE_UA,
    "Referer": "https://pan.quark.cn/",
    "Cookie": cookie
  };
  var resources = [];
  for (var m = 0; m < videos.length && m < topFids.length; m++) {
    var dl = byFid[topFids[m]];
    if (!dl) continue;
    resources.push({
      name: videos[m].name,
      url: dl,
      description: "已存到你的夸克网盘根目录，在夸克 App 里也能直接看",
      playerType: "system",
      headers: playHeaders,
      customHeaders: playHeaders
    });
  }
  if (!resources.length) throw new Error("拿到播放链接失败，请再点一次");
  return resources;
}

function huajuanParseList($, base) {
  var list = [];
  var seen = {};
  $(".module-item").each(function () {
    var item = $(this);
    var a = item.find(".module-item-pic a[href*=\"/vod/detail/\"]").first();
    if (!a.length) a = item.find(".module-item-title a[href*=\"/vod/detail/\"]").first();
    if (!a.length) return;
    var href = a.attr("href") || "";
    var id = huajuanDetailId(href);
    if (!id || seen[id]) return;
    var title = (a.attr("title") || item.find(".module-item-title").first().text() || "").trim();
    if (!title) return;
    seen[id] = true;
    var note = item.find(".module-item-text").first().text().trim();
    var caption = [];
    item.find(".module-item-caption span").each(function () {
      var t = $(this).text().trim();
      if (t) caption.push(t);
    });
    list.push({
      id: id,
      type: "url",
      title: title,
      link: huajuanAbs(href, base),
      posterPath: huajuanPoster(item.find(".module-item-pic img").first(), base),
      subtitle: note,
      description: caption.join(" · ")
    });
  });
  return list;
}

function huajuanParseSearch($, base) {
  var list = [];
  var seen = {};
  $(".module-search-item").each(function () {
    var item = $(this);
    var h3a = item.find("h3 a[href*=\"/vod/detail/\"]").first();
    var a = h3a.length ? h3a : item.find(".module-item-pic a[href*=\"/vod/detail/\"]").first();
    if (!a.length) return;
    var href = a.attr("href") || "";
    var id = huajuanDetailId(href);
    if (!id || seen[id]) return;
    var title = (a.attr("title") || a.text() || "").trim().replace(/^立刻播放/, "");
    if (!title) return;
    seen[id] = true;
    var note = item.find(".video-serial").first().text().trim();
    var tags = [];
    item.find(".video-info-aux .tag-link").each(function () {
      var t = $(this).text().trim();
      if (t) tags.push(t);
    });
    list.push({
      id: id,
      type: "url",
      title: title,
      link: huajuanAbs(href, base),
      posterPath: huajuanPoster(item.find(".module-item-pic img").first(), base),
      subtitle: note,
      description: tags.join(" / ")
    });
  });
  return list;
}

async function loadCategory(params) {
  var typeId = String((params && params.type_id) || "1");
  var page = Math.max(parseInt((params && params.page) || "1", 10) || 1, 1);
  var by = String((params && params.by) || "time");
  var year = String((params && params.year) || "");
  var path = "/index.php/vod/show";
  if (by) path += "/by/" + encodeURIComponent(by);
  path += "/id/" + encodeURIComponent(typeId) + "/page/" + page;
  if (year) path += "/year/" + encodeURIComponent(year);
  path += ".html";
  var res = await huajuanFetch(params, path);
  var $ = Widget.html.load(res.html);
  var list = huajuanParseList($, res.url);
  if (!list.length) throw new Error("这个分类下没有内容，换个分类或年份试试");
  return list;
}

async function search(params) {
  var keyword = String((params && params.keyword) || "").replace(/\s+/g, " ").trim();
  if (!keyword) throw new Error("请输入要搜的片名");
  var page = Math.max(parseInt((params && params.page) || "1", 10) || 1, 1);
  var path = "/index.php/vod/search/page/" + page + "/wd/" + encodeURIComponent(keyword) + ".html";
  var res = await huajuanFetch(params, path);
  var $ = Widget.html.load(res.html);
  var list = huajuanParseSearch($, res.url);
  if (!list.length) throw new Error("没有找到“" + keyword + "”相关的网盘资源，换个关键词试试");
  return list;
}

async function loadDetail(link) {
  if (!link || typeof link !== "string") throw new Error("详情地址不对");
  var id = huajuanDetailId(link);
  if (!id) throw new Error("详情地址不对");
  var host = huajuanHost({});
  var path = "/index.php/vod/detail/id/" + id + ".html";
  var res;
  try {
    var r = await Widget.http.get(host + path, { headers: { "User-Agent": HUAJUAN_UA } });
    var html = huajuanUnwrap(r.data);
    if (typeof html !== "string" || html.indexOf("<html") < 0) throw new Error("返回的不是网页");
    res = { html: html, url: host + path };
  } catch (e) {
    var fallback = huajuanFallbackHost(host);
    if (!fallback) throw new Error("花卷站连不上（" + (e && e.message ? e.message : "网络错误") + "）");
    var r2 = await Widget.http.get(fallback + path, { headers: { "User-Agent": HUAJUAN_UA } });
    var html2 = huajuanUnwrap(r2.data);
    if (typeof html2 !== "string" || html2.indexOf("<html") < 0) throw new Error("花卷站返回的不是网页");
    res = { html: html2, url: fallback + path };
  }
  var $ = Widget.html.load(res.html);
  var title = $("h1").first().text().trim();
  if (!title) throw new Error("没有找到这个资源，可能已经失效");
  var poster = huajuanPoster($(".video-cover .module-item-pic img").first(), res.url);
  if (!poster) poster = huajuanPoster($("img[alt=\"" + title + "\"]").first(), res.url);
  var info = [];
  $(".video-info-item").each(function () {
    info.push($(this).text().replace(/\s+/g, " ").trim());
  });
  var director = info[0] ? info[0].replace(/^\/\s*|\s*\/$/g, "") : "";
  var actor = info[1] ? info[1].replace(/^\/\s*|\s*\/$/g, "") : "";
  var year = info[2] || "";
  var remarks = info[3] || "";
  var intro = info[4] || "";
  var desc = [];
  if (director) desc.push("导演：" + director);
  if (actor) desc.push("主演：" + actor);
  if (intro) desc.push(intro);
  desc.push("夸克链接点开后自动转存到你的夸克网盘并直接播放（需先扫码登录一次）；其他网盘点开后在对应网盘 App 里转存观看。");
  var episodes = [];
  var seen = {};
  $(".module-downlist .module-row-one").each(function () {
    var row = $(this);
    var url = (row.find(".module-row-title p").first().text() || "").trim();
    if (!/^https?:\/\//i.test(url)) {
      var copy = row.find("a[data-clipboard-text]").first().attr("data-clipboard-text") || "";
      if (/^https?:\/\//i.test(copy)) url = copy.trim();
    }
    if (!/^https?:\/\//i.test(url) || seen[url]) return;
    seen[url] = true;
    var label = (row.find(".module-row-title h4").first().text() || "").trim();
    label = label.replace(title, "").replace(/^[-\s·]*/, "").trim() || "第" + (episodes.length + 1) + "集";
    var epNum = label.match(/第(\d+)集/);
    var pan = huajuanPanName(url);
    episodes.push({
      id: url,
      type: "url",
      title: pan + " · " + label,
      link: url,
      subtitle: url,
      episode: epNum ? parseInt(epNum[1], 10) : episodes.length + 1
    });
  });
  if (!episodes.length) throw new Error("这个资源没有网盘链接，可能已经失效");
  return [{
    id: id,
    type: "url",
    title: title,
    link: link,
    posterPath: poster,
    subtitle: [year, remarks].filter(Boolean).join(" · "),
    description: desc.join("\n"),
    episodeItems: episodes
  }];
}

async function loadResource(params) {
  var url = String((params && params.link) || "").trim();
  var name = String((params && params.episodeName) || (params && params.seriesName) || "网盘链接").trim();
  if (!/^https?:\/\//i.test(url)) throw new Error("没有可用的网盘链接");
  if (/pan\.quark\.cn\/s\//i.test(url)) {
    var cookie = quarkCookie();
    if (!cookie) throw new Error("还没登录夸克：先打开「夸克扫码登录」模块，扫码登录一次，再回来点这个链接");
    return await quarkSaveAndPlay(cookie, url);
  }
  return [{
    name: name,
    url: url,
    description: "网盘分享链接，在对应网盘 App 里打开转存后观看",
    playerType: "system"
  }];
}

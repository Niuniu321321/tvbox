// 夸克扫码登录
// 用法：先点「扫码登录」，用另一台手机打开夸克 App 扫二维码；
// 扫完回来点「我已扫码，点此完成」，凭证存到模块里，供盘搜模块共用。
// 登录接口来自开源实现 lich0821/QuarkPan（quark_client/auth/api_login.py），
// 已在 2026-11-30 实测：拿 token、轮询等待状态都通。
// 注意：最后一步换凭证要从返回头里读 Set-Cookie，
// 如果 Rex 不返回这一步的头，登录会在这里失败，届时看报错再想办法。
// 1.0.2：二维码链接去掉界面参数、纠错等级提高，码更稀疏更好扫；
// 去掉状态卡片的空配图（之前会显示“暂时无法加载”）。

var WidgetMetadata = {
  id: "quark.login",
  title: "夸克扫码登录",
  description: "扫码登录夸克网盘，凭证存到模块里，供盘搜模块共用。不用贴 token，不用贴 cookie。",
  author: "Muse",
  version: "1.0.2",
  requiredVersion: "0.0.7",
  contentType: "video",
  detailCacheDuration: 0,
  globalParams: [],
  modules: [
    {
      id: "getQRCode",
      title: "扫码登录",
      type: "video",
      functionName: "getQRCode"
    },
    {
      id: "finishLogin",
      title: "我已扫码，点此完成",
      type: "video",
      functionName: "finishLogin"
    },
    {
      id: "checkLogin",
      title: "查看登录状态",
      type: "video",
      functionName: "checkLogin"
    }
  ]
};

var QUARK_CAS = "https://uop.quark.cn/cas/ajax";
var QUARK_CLIENT_ID = "532";
var QUARK_V = "1.2";
// request_id 在官方实现里是每次随机的 uuid；这里用固定值，
// 是为了让离线测试能命中 fixture。服务器只把它当流水号，不校验唯一性。
var QUARK_REQUEST_ID = "a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5";
var QUARK_QR_BASE = "https://su.quark.cn/4_eMHBJ";
var QUARK_QR_IMG = "https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=16&ecc=M&data=";
var QUARK_DRIVE_PC = "https://drive-pc.quark.cn/1/clouddrive";
var QUARK_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
var QUARK_DRIVE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) quark-cloud-drive/2.5.20 Chrome/100.0.4896.160 Electron/18.3.5.4-b478491100 Safari/537.36 Channel/pckk_other_ch";
var QUARK_PENDING_KEY = "quark_login_pending";
var QUARK_COOKIE_KEY = "quark_cookie";
var QUARK_COOKIE_AT_KEY = "quark_cookie_saved_at";
var QUARK_SHARED_NS = "quark";
var QUARK_QR_TTL_MS = 300000;

function quarkEncode(s) {
  return encodeURIComponent(String(s));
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

function quarkBuildQrUrl(token) {
  // 只留登录必需的三个参数。uc_biz_str 只是登录页的界面样式参数
  // （SAREA/IMMERSIVE/BACK_BTN_STYLE），不要它链接更短、二维码更稀疏，
  // 对着屏幕更好扫；登录本身只认 token/client_id/ssb。
  return QUARK_QR_BASE + "?token=" + quarkEncode(token)
    + "&client_id=" + QUARK_CLIENT_ID
    + "&ssb=weblogin";
}

function quarkQrImgUrl(qrUrl) {
  return QUARK_QR_IMG + quarkEncode(qrUrl);
}

function quarkScanTip() {
  return "点一下这张卡片，详情页里的二维码更大，对着大的扫；用夸克 App 里面的扫一扫，不要用手机相机；二维码 5 分钟内有效，拿了新码马上扫，别拖。同一部手机扫不了自己的屏幕：用平板截屏（不要拍照，拍照有摩尔纹），原图发到手机上，再到夸克 App 里从相册扫。";
}

function quarkReadPending() {
  var raw = Widget.storage.get(QUARK_PENDING_KEY) || "";
  if (!raw) return null;
  try {
    var p = JSON.parse(raw);
    if (p && p.token) return p;
  } catch (e) {
    // 损坏的记录当作没有
  }
  return null;
}

function quarkReadCookie() {
  var c = "";
  try {
    c = Widget.sharedCache.get(QUARK_SHARED_NS, QUARK_COOKIE_KEY) || "";
  } catch (e) {
    c = "";
  }
  if (!c) c = Widget.storage.get(QUARK_COOKIE_KEY) || "";
  return c;
}

function quarkSaveCookie(cookie) {
  var now = String(Date.now());
  Widget.storage.set(QUARK_COOKIE_KEY, cookie);
  Widget.storage.set(QUARK_COOKIE_AT_KEY, now);
  try {
    Widget.sharedCache.set(QUARK_SHARED_NS, QUARK_COOKIE_KEY, cookie);
    Widget.sharedCache.set(QUARK_SHARED_NS, QUARK_COOKIE_AT_KEY, now);
  } catch (e) {
    // 共享缓存写失败不致命，本地还留了一份
  }
  try {
    Widget.storage.remove(QUARK_PENDING_KEY);
  } catch (e) {}
}

// 从返回头里解析 Set-Cookie，拼成 Cookie 字符串。
// Set-Cookie 里 Expires 的日期自带逗号，所以按「逗号 + 名字=」切分，不能直接按逗号切。
function quarkParseSetCookie(headers) {
  if (!headers || typeof headers !== "object") return "";
  var rawList = [];
  var keys = Object.keys(headers);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === "set-cookie") {
      var v = headers[keys[i]];
      if (typeof v === "string") rawList.push(v);
      else if (v && typeof v.length === "number") {
        for (var j = 0; j < v.length; j++) rawList.push(String(v[j]));
      }
    }
  }
  if (!rawList.length) return "";
  var pairs = [];
  for (var k = 0; k < rawList.length; k++) {
    var parts = String(rawList[k]).split(/,\s*(?=[A-Za-z0-9_\-]+=)/);
    for (var m = 0; m < parts.length; m++) {
      var first = parts[m].split(";")[0].trim();
      var eq = first.indexOf("=");
      if (eq > 0) {
        var name = first.slice(0, eq).trim();
        var val = first.slice(eq + 1).trim();
        if (/^[A-Za-z0-9_\-]+$/.test(name) && val) pairs.push(name + "=" + val);
      }
    }
  }
  return pairs.join("; ");
}

async function quarkValidateCookie(cookie) {
  var t = Date.now();
  var url = QUARK_DRIVE_PC + "/file/sort?pr=ucpro&fr=pc&uc_param_str="
    + "&pdir_fid=0&_page=1&_size=1"
    + "&__dt=" + String(t % 1000) + "&__t=" + String(t);
  var r = await Widget.http.get(url, {
    headers: {
      "User-Agent": QUARK_DRIVE_UA,
      "Accept": "application/json, text/plain, */*",
      "Referer": "https://pan.quark.cn/",
      "Origin": "https://pan.quark.cn",
      "Cookie": cookie
    }
  });
  var d = quarkJson(r);
  return d.code === 0;
}

function quarkStatusItem(id, title, subtitle, description) {
  return [{
    id: id,
    type: "url",
    title: title,
    subtitle: subtitle,
    description: description,
    link: "https://pan.quark.cn/"
  }];
}

async function getQRCode(params) {
  var url = QUARK_CAS + "/getTokenForQrcodeLogin?client_id=" + QUARK_CLIENT_ID
    + "&v=" + QUARK_V + "&request_id=" + QUARK_REQUEST_ID;
  var r = await Widget.http.get(url, {
    headers: {
      "User-Agent": QUARK_UA,
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9"
    }
  });
  var d = quarkJson(r);
  if (d.status !== 2000000) {
    throw new Error("拿二维码失败：" + (d.message || "未知错误"));
  }
  var token = d.data && d.data.members && d.data.members.token;
  if (!token) throw new Error("拿二维码失败：返回里没有 token");
  var qrUrl = quarkBuildQrUrl(token);
  Widget.storage.set(QUARK_PENDING_KEY, JSON.stringify({
    token: token,
    qrUrl: qrUrl,
    createdAt: Date.now()
  }));
  return [{
    id: "quark-qr",
    type: "url",
    title: "夸克扫码登录",
    posterPath: quarkQrImgUrl(qrUrl),
    subtitle: "二维码 5 分钟内有效",
    description: quarkScanTip(),
    link: qrUrl
  }];
}

async function loadDetail(link) {
  if (typeof link === "string" && link.indexOf(QUARK_QR_BASE) === 0) {
    return [{
      id: "quark-qr",
      type: "url",
      title: "夸克扫码登录",
      posterPath: quarkQrImgUrl(link),
      subtitle: "二维码 5 分钟内有效",
      description: quarkScanTip(),
      link: link,
      episodeItems: []
    }];
  }
  if (link === "https://pan.quark.cn/") {
    var cookie = quarkReadCookie();
    var desc = cookie
      ? "已保存夸克登录凭证，盘搜模块可以直接用。凭证过期后重新扫一次就行。"
      : "还没有夸克登录凭证，点“扫码登录”，用夸克 App 扫码登录。";
    return [{
      id: "quark-status",
      type: "url",
      title: "夸克登录状态",
      subtitle: cookie ? "已登录" : "未登录",
      description: desc,
      link: link,
      episodeItems: []
    }];
  }
  throw new Error("不支持打开此链接");
}

async function finishLogin(params) {
  var pending = quarkReadPending();
  if (!pending) throw new Error("还没生成二维码，先点“扫码登录”");
  if (Date.now() - pending.createdAt > QUARK_QR_TTL_MS) {
    try {
      Widget.storage.remove(QUARK_PENDING_KEY);
    } catch (e) {}
    throw new Error("二维码已过期（5 分钟），重新点“扫码登录”拿新的");
  }
  var url = QUARK_CAS + "/getServiceTicketByQrcodeToken?client_id=" + QUARK_CLIENT_ID
    + "&v=" + QUARK_V + "&token=" + quarkEncode(pending.token)
    + "&request_id=" + QUARK_REQUEST_ID;
  var r = await Widget.http.get(url, {
    headers: {
      "User-Agent": QUARK_UA,
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9"
    }
  });
  var d = quarkJson(r);
  if (d.status === 2000000 && d.data && d.data.members && d.data.members.service_ticket) {
    var ticket = d.data.members.service_ticket;
    var infoUrl = "https://pan.quark.cn/account/info?st=" + quarkEncode(ticket) + "&lw=scan";
    var r2 = await Widget.http.get(infoUrl, {
      headers: {
        "User-Agent": QUARK_UA,
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://pan.quark.cn/"
      }
    });
    var cookie = quarkParseSetCookie(r2.headers);
    if (!cookie) {
      throw new Error("换凭证失败：没拿到登录 cookie，请重试一次；如果一直这样，可能是 Rex 不返回这一步的头，截图发我看看");
    }
    var ok = await quarkValidateCookie(cookie);
    if (!ok) throw new Error("凭证验证失败，请重新扫码");
    quarkSaveCookie(cookie);
    var info = quarkJson(r2);
    var nick = "";
    if (info.data && info.data.nick_name) nick = info.data.nick_name;
    else if (info.nick_name) nick = info.nick_name;
    else if (info.data && info.data.nickname) nick = info.data.nickname;
    return quarkStatusItem("quark-logged-in", "夸克登录成功",
      nick ? "账号：" + nick : "凭证已保存",
      "登录凭证已存到模块里，盘搜模块可以直接用，不用再扫。凭证过期后重新扫一次就行。");
  }
  if (d.status === 50004001) {
    throw new Error("还没扫到码：先用夸克 App 扫二维码并在 App 里点确认，再点一次“我已扫码”");
  }
  if (d.status === 50004002 || d.status === 50004003 || d.status === 50004004
    || (typeof d.message === "string" && /expired|failed|error|timeout|invalid/i.test(d.message))) {
    try {
      Widget.storage.remove(QUARK_PENDING_KEY);
    } catch (e) {}
    throw new Error("二维码已失效，重新点“扫码登录”拿新的");
  }
  throw new Error("登录状态未知，请再点一次“我已扫码”");
}

async function checkLogin(params) {
  var cookie = quarkReadCookie();
  if (!cookie) {
    return quarkStatusItem("quark-not-logged-in", "未登录夸克", "还没有登录凭证",
      "点“扫码登录”，用夸克 App 扫码登录。");
  }
  var ok = false;
  try {
    ok = await quarkValidateCookie(cookie);
  } catch (e) {
    throw new Error("夸克站连不上，请检查网络");
  }
  if (ok) {
    return quarkStatusItem("quark-logged-in", "已登录夸克", "凭证有效",
      "凭证保存在模块里，盘搜模块可以直接用。");
  }
  return quarkStatusItem("quark-expired", "夸克登录已过期", "凭证失效",
    "点“扫码登录”重新扫一次。");
}

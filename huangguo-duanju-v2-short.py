# -*- coding: utf-8 -*-
# [短]黄果短剧 (hgduanju1.com) -> dr_py / TVBox Python 爬虫源 v2
#
# 在 v1 (huangguo-duanju.py) 基础上按 2026-12-02 新学的短剧协议改：
#   - 源名带 [短]，配置里再写 category "短剧"，进手机端短剧页签
#     （见 ~/workspace/custom-skills/tvbox_shortdrama_protocol/SKILL.md §1）。
#   - 详情返回 vod_flags：每集带副标题（片长·上线日期）和剧照（封面），
#     列表布局下显示富卡片；再加 vod_detail（简介/评分/标签/播放量统计）。
#   - 列表改用 2026-12-02 实测的新卡片结构：div.hg-drama-card，
#     data-track-item-name 取标题，img data-src 取真实封面
#     （v1 当时封面是 blob: URL 留空，今天已是 pic.qnlycc.cn 直链）。
#   - 详情优先走公开 JSON 接口 GET /api/videos/{id}
#     （2026-12-02 curl 实测 200：标题/封面/简介/评分/标签/集数全有）；
#     接口失败时回退到 v1 的 HTML 解析。
#   - 首页推荐走 GET /api/home（featured + latest，2026-12-02 实测 200）。
#
# 播放仍未解决，老实说明：GET /api/videos/{id} 和
# GET /api/videos/{id}/play 返回的 video_url / video_key / video_iv
# 均为空（2026-12-02 实测）；真正的取流接口是
# POST /api/videos/{id}/episodes/{ep}/playback，本机准备环境下
# 未测通，不编播放地址——playerContent 找不到明文流就返回空。
# 搜索仍走 HTML：/search/video/{关键词}/（2026-12-02 实测 200，
# 28 张卡）；/api/search 的关键词参数名没试出来，不用。
#
# 用法（TVBox，手机端短剧页签）：
#   把本文件放进 TVBox 的 py 爬虫目录，订阅配置里写：
#   {"key": "huangguo-duanju-v2-short", "name": "[短]黄果短剧",
#    "type": 3, "api": "<本文件地址>", "category": "短剧"}

import json
import re
from urllib.parse import quote

try:
    from base.spider import Spider as _BaseSpider
except Exception:
    _BaseSpider = object

BASE = "https://hgduanju1.com"
API = BASE + "/api"
IMG_ORIGIN = "https://pic.qnlycc.cn"
UA = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/120.0 Safari/537.36",
    "Referer": BASE + "/",
}

# 分类来自实测：/original/ 下的频道页签（2026-12-02 首页 HTML）
CATEGORIES = [
    ("黄果原创", "original"),
    ("原创短剧", "original/duanju"),
    ("原创漫剧", "original/manju"),
    ("全部短剧", "all"),
    ("AI短剧", "ai"),
]

DETAIL_RE = re.compile(r"/video/(\d+)/")
CARD_RE = re.compile(r'data-track-item-id="(\d+)"')
STREAM_PATTERNS = [
    r'"(https?://[^"\s<>]+\.m3u8[^"\s<>]*)"',
    r"'(https?://[^'\s<>]+\.m3u8[^'\s<>]*)'",
    r'(https?://[^\s"\'<>]+\.m3u8[^\s"\'<>]*)',
    r'"(https?://[^"\s<>]+\.mp4[^"\s<>]*)"',
    r'(https?://[^\s"\'<>]+\.mp4[^\s"\'<>]*)',
]


def _clean(text):
    s = re.sub(r"<[^>]+>", "", str(text or ""))
    for old, new in (
        ("&nbsp;", " "),
        ("&amp;", "&"),
        ("&quot;", '"'),
        ("&#39;", "'"),
        ("&lt;", "<"),
        ("&gt;", ">"),
    ):
        s = s.replace(old, new)
    return re.sub(r"\s+", " ", s).strip()


def _abs(url):
    if not url:
        return ""
    if url.startswith("http"):
        return url
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return IMG_ORIGIN + url
    return IMG_ORIGIN + "/" + url


def _mmss(seconds):
    try:
        s = int(seconds)
    except Exception:
        return ""
    return "%d:%02d" % (s // 60, s % 60)


def _fmt_count(n):
    try:
        n = int(n)
    except Exception:
        return ""
    if n >= 10000:
        v = n / 10000.0
        return ("%g" % v) + "w"
    return str(n)


def _cover_from_img(segment):
    # 卡片 img：data-src 是真实封面，src 只是占位图；占位图不要。
    m = re.search(r'data-src="(https?://[^"]+)"', segment)
    if m:
        return m.group(1)
    m = re.search(r'<img[^>]+src="(https?://[^"]+)"', segment)
    if m and "cover-placeholder" not in m.group(1):
        return m.group(1)
    return ""


def parse_list(html):
    """解析列表页（首页 / /original/... / /all/ / /ai/ / 搜索页）。

    2026-12-02 实测卡片：<div class="hg-drama-card"
    data-track-item-id="10586" data-track-item-name="任意门" ...>
    内含 data-src 封面、徽章（原创/热播/9.4分/更新至6集/1216.7w）。
    同一视频会出现多次（卡片 + JSON-LD），按 id 去重。
    卡片抓不到时回退 JSON-LD ItemList（只有标题和链接）。
    """
    videos = []
    seen = set()
    starts = [(m.start(), m.group(1)) for m in CARD_RE.finditer(html or "")]
    for i, (start, vid) in enumerate(starts):
        if vid in seen:
            continue
        seen.add(vid)
        end = starts[i + 1][0] if i + 1 < len(starts) else len(html)
        seg = html[start:end]
        name = ""
        nm = re.search(r'data-track-item-name="([^"]+)"', seg)
        if nm:
            name = _clean(nm.group(1))
        if not name:
            am = re.search(r'alt="([^"]+)"', seg)
            if am:
                name = _clean(am.group(1))
        remarks = []
        um = re.search(r"更新至\s*(\d+)\s*集", seg)
        if um:
            remarks.append("更新至%s集" % um.group(1))
        sm = re.search(r"(\d+(?:\.\d+)?)\s*分", seg)
        if sm:
            remarks.append(sm.group(1) + "分")
        wm = re.search(r"([\d.]+)\s*w", seg)
        if wm:
            remarks.append(wm.group(1) + "w")
        videos.append(
            {
                "vod_id": vid,
                "vod_name": name or vid,
                "vod_pic": _cover_from_img(seg),
                "vod_remarks": " · ".join(remarks),
            }
        )
    if videos:
        return videos
    # 回退：JSON-LD ItemList 只有标题
    for m in re.finditer(
        r'"@type":"ListItem","name":"([^"]+)","position":\d+,'
        r'"url":"https://hgduanju1.com/video/(\d+)/"',
        html or "",
    ):
        vid = m.group(2)
        if vid in seen:
            continue
        seen.add(vid)
        videos.append(
            {
                "vod_id": vid,
                "vod_name": _clean(m.group(1)),
                "vod_pic": "",
                "vod_remarks": "",
            }
        )
    return videos


def parse_pagecount(html, pg):
    pages = re.findall(r"/(?:original|all|ai)(?:/[a-z]+)?/(\d+)/", html or "")
    if pages:
        return max(int(p) for p in pages)
    return int(pg)


def parse_detail_html(html, vid):
    """v1 的 HTML 详情解析，作 API 失败时的回退。"""
    title = ""
    m = re.search(r"<h1[^>]*>(.*?)</h1>", html or "", re.S)
    if m:
        title = _clean(m.group(1))
    if not title:
        m = re.search(r"<title>(.*?)</title>", html or "", re.S)
        if m:
            title = _clean(m.group(1)).split(" | ")[0].split(" - ")[0]
    duration = ""
    m = re.search(r"单集片长[^0-9]*(\d+:\d+)", html or "")
    if m:
        duration = m.group(1)
    date = ""
    m = re.search(r"(\d{4}-\d{2}-\d{2})", html or "")
    if m:
        date = m.group(1)
    remark = " · ".join(x for x in (duration, date) if x)
    return {"title": title or vid, "remark": remark}


def find_stream(html):
    for pat in STREAM_PATTERNS:
        m = re.search(pat, html or "")
        if m:
            url = m.group(1)
            if "blank.gif" not in url:
                return url
    return ""


def _episodes_from_api(data, vid):
    """按短剧协议把 API 的 episodes 转成 vod_flags 的集列表。

    每集：name=第N集，url=详情页地址（播放时再由 playerContent
    在该页找流；目前找不到就返回空），subtitle=片长·集数，
    pic=封面（剧照）。单集剧也照此走，富卡片至少有封面和片长。
    """
    eps = data.get("episodes") or []
    cover = data.get("cover") or ""
    date = str(data.get("created_at") or "")[:10]
    out = []
    for ep in eps:
        try:
            num = int(ep.get("ep_num") or len(out) + 1)
        except Exception:
            num = len(out) + 1
        title = str(ep.get("title") or ("第%d集" % num))
        dur = _mmss(ep.get("duration") or data.get("duration") or "")
        subtitle = " · ".join(x for x in (dur, date) if x)
        out.append(
            {
                "name": title,
                "url": "%s/video/%s/" % (BASE, vid),
                "subtitle": subtitle,
                "pic": cover,
            }
        )
    if not out:
        dur = _mmss(data.get("duration") or "")
        subtitle = " · ".join(x for x in (dur, date) if x)
        out.append(
            {
                "name": "第1集",
                "url": "%s/video/%s/" % (BASE, vid),
                "subtitle": subtitle,
                "pic": cover,
            }
        )
    return out


class Spider(_BaseSpider):
    title = "[短]黄果短剧"
    lang = "zh"
    searchable = 1  # /search/video/{关键词}/ 实测可用
    filterable = 0
    quickSearch = 0

    def __init__(self):
        try:
            import requests

            self._req = requests.Session()
            self._req.headers.update(UA)
        except Exception:
            self._req = None

    def getName(self):
        return self.title

    def init(self, extend=""):
        return

    def _get(self, url):
        if self._req is None:
            return ""
        try:
            r = self._req.get(url, timeout=20)
            r.encoding = r.apparent_encoding or "utf-8"
            return r.text
        except Exception:
            return ""

    def _get_json(self, url):
        try:
            text = self._get(url)
            obj = json.loads(text)
            if isinstance(obj, dict):
                return obj.get("data") or {}
            return {}
        except Exception:
            return {}

    def _list_url(self, tid, pg):
        if str(pg) == "1":
            return "%s/%s/" % (BASE, tid)
        return "%s/%s/%s/" % (BASE, tid, pg)

    def homeContent(self, filter=""):
        return {
            "class": [{"type_id": tid, "type_name": name} for name, tid in CATEGORIES],
        }

    def homeVideoContent(self):
        # GET /api/home：featured + latest，封面是 /upload_01/... 相对地址，
        # 按站内 window.__cloudfrontCompat 的 imageOrigin 补 pic.qnlycc.cn。
        data = self._get_json(API + "/home")
        videos = []
        seen = set()
        for item in (data.get("featured") or []) + (data.get("latest") or []):
            vid = str(item.get("id") or "")
            if not vid or vid in seen:
                continue
            seen.add(vid)
            remarks = []
            dur = _mmss(item.get("duration") or "")
            if dur:
                remarks.append(dur)
            if item.get("score"):
                remarks.append("%s分" % item.get("score"))
            videos.append(
                {
                    "vod_id": vid,
                    "vod_name": item.get("title") or vid,
                    "vod_pic": _abs(item.get("cover") or ""),
                    "vod_remarks": " · ".join(remarks),
                }
            )
        if videos:
            return {"list": videos}
        html = self._get(BASE + "/original/")
        return {"list": parse_list(html)}

    def homeVod(self):
        try:
            return self.homeVideoContent()
        except Exception:
            return {"list": []}

    def categoryContent(self, tid, pg, filter="", extend=None):
        extend = extend or {}
        html = self._get(self._list_url(tid, pg))
        return {
            "list": parse_list(html),
            "page": int(pg),
            "pagecount": parse_pagecount(html, pg),
            "limit": 20,
            "total": 999999,
        }

    def detailContent(self, ids):
        vid = str(ids[0])
        data = self._get_json("%s/videos/%s" % (API, vid))
        if data and data.get("title"):
            eps = _episodes_from_api(data, vid)
            counts = data.get("counts") or {}
            tags = data.get("tags") or []
            total = data.get("episode_count") or len(eps)
            status = "已完结" if data.get("is_finished") else "更新至%d集" % total
            stats = []
            if counts.get("hot") is not None:
                stats.append({"label": "播放", "value": _fmt_count(counts.get("hot"))})
            if counts.get("collect") is not None:
                stats.append(
                    {"label": "收藏", "value": _fmt_count(counts.get("collect"))}
                )
            if counts.get("like") is not None:
                stats.append({"label": "点赞", "value": _fmt_count(counts.get("like"))})
            vod = {
                "vod_id": vid,
                "vod_name": data.get("title"),
                "vod_pic": data.get("cover") or "",
                "vod_content": data.get("description") or "",
                "vod_remarks": "%s · %s分" % (status, data.get("score", "")),
                "vod_play_from": "黄果短剧",
                "vod_play_url": "#".join(
                    "%s$%s/video/%s/" % (ep["name"], BASE, vid) for ep in eps
                ),
                # 短剧协议：vod_flags 替换上面两行，每集带副标题和剧照。
                "vod_flags": [
                    {
                        "flag": "黄果短剧",
                        "show": "黄果短剧",
                        "episodes": eps,
                    }
                ],
                # 短剧协议：详情扩展快照。
                "vod_detail": {
                    "title": data.get("title"),
                    "cover": data.get("cover") or "",
                    "intro": data.get("description") or "",
                    "score": data.get("score") or 0,
                    "tags": [{"text": t} for t in tags],
                    "badges": [{"text": status}],
                    "stats": stats,
                    "sub_titles": [
                        x
                        for x in (
                            (data.get("tracking") or {}).get("drama_type_name"),
                            str(data.get("created_at") or "")[:10],
                        )
                        if x
                    ],
                },
            }
            return {"list": [vod]}
        # 回退：HTML 解析（v1 逻辑）
        html = self._get("%s/video/%s/" % (BASE, vid))
        d = parse_detail_html(html, vid)
        vod = {
            "vod_id": vid,
            "vod_name": d["title"],
            "vod_remarks": d["remark"],
            "vod_play_from": "黄果短剧",
            "vod_play_url": "播放$%s/video/%s/" % (BASE, vid),
        }
        return {"list": [vod]}

    def searchContent(self, key, quick=False, pg="1"):
        if str(pg) == "1":
            url = "%s/search/video/%s/" % (BASE, quote(key))
        else:
            url = "%s/search/video/%s/%s/" % (BASE, quote(key), pg)
        html = self._get(url)
        return {
            "list": parse_list(html),
            "page": int(pg),
            "pagecount": parse_pagecount(html, pg),
            "limit": 20,
            "total": 999999,
        }

    def playerContent(self, flag, id, vipFlags=None):
        # 先试 GET /api/videos/{id}/play：实测 video_url 为空；
        # 再在详情页 HTML 里找明文流；都找不到返回空（播不了），不编地址。
        url = ""
        if id.startswith("http"):
            m = re.search(r"/video/(\d+)/", id)
            if m:
                play = self._get_json("%s/videos/%s/play" % (API, m.group(1)))
                url = play.get("video_url") or play.get("video_url_hevc") or ""
            if not url:
                url = find_stream(self._get(id))
        return {
            "parse": 0,
            "playUrl": url,
            "url": url,
            "header": dict(UA),
        }

    def localProxy(self, param):
        return [200, "video/MP2T", None, ""]

    def isVideoFormat(self, url):
        return ".m3u8" in url or ".mp4" in url

    def manualVideoCheck(self):
        return

# -*- coding: utf-8 -*-
# AsiansPorn —— TVBox / OK影视(FongMi) Python 站源
#
# 站点: https://asiansporn.link (Asians Porn .Link, 亚洲题材成人视频站, 免登录免费)
# 首页: / 是 120 个标签的目录, 每个标签 /<tag>/ 带缩略图和数量
# 列表: /all/<best|new|long>/<页>/ (全部视频)、/<tag>/<best|new|long>/<页>/
#       如 /pov/best/2/; 每页 100 条, 排序 best=最热 new=最新 long=最长
# 搜索: /search/<关键词,空格写 +>/best/<页>/, 如 /search/japanese/best/1/
#       (首页搜索框就是拼这个地址; 搜索页本身这边没拉到过, 待真机验证)
# 详情: /video/<slug>/, 播放地址在详情页里现取
# 播放: 详情页 <video><source> 或 .mp4/.m3u8 直链(多 pattern 兜底, 待真机验证)
# 注意: 这边抓详情页时站方返回过 403/超时(疑似限流), 列表页正常;
#       真机上如果详情打不开, 先换个网络/等一会儿再试, 不是文件写错了
import re
import sys
import json
from urllib.parse import quote

sys.path.append('..')
from base.spider import Spider

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
HOST = "https://asiansporn.link"

# 分类: 全部 + 热门标签(按站内数量挑的; type_id 就是标签 slug)
CATEGORIES = [
    ("all", "全部"),
    ("japanese", "Japanese"),
    ("chinese-women", "Chinese Women"),
    ("korean", "Korean"),
    ("asian", "Asian"),
    ("amateur", "Amateur"),
    ("milf", "Milf"),
    ("pov", "POV"),
    ("big-tits", "Big Tits"),
    ("hardcore", "Hardcore"),
    ("creampie", "Creampie"),
    ("wife", "Wife"),
    ("beautiful", "Beautiful"),
    ("babe", "Babe"),
    ("busty", "Busty"),
    ("sexy", "Sexy"),
]


class Spider(Spider):
    def getName(self):
        return "AsiansPorn"

    def init(self, extend=""):
        self.host = HOST
        self.headers = {
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": HOST + "/",
            "Upgrade-Insecure-Requests": "1",
        }
        self.categories = [
            {"type_id": tid, "type_name": name} for tid, name in CATEGORIES
        ]
        self.filters = {
            tid: [
                {"key": "sort", "name": "排序",
                 "value": [{"n": "最热", "v": "best"},
                           {"n": "最新", "v": "new"},
                           {"n": "最长", "v": "long"}]},
            ] for tid, _ in CATEGORIES
        }

    # ---------------- 内部工具 ----------------

    def _get(self, url):
        try:
            r = self.fetch(url, headers=self.headers, timeout=15, verify=False)
            if getattr(r, "status_code", 0) not in (0, 200):
                return None
            r.encoding = "utf-8"
            return r.text
        except Exception:
            return None

    @staticmethod
    def _clean(s):
        s = re.sub(r"<[^>]*>", " ", s or "")
        s = (s.replace("&nbsp;", " ").replace("&amp;", "&")
              .replace("&quot;", '"').replace("&#39;", "'").replace("&apos;", "'")
              .replace("&lt;", "<").replace("&gt;", ">"))
        s = re.sub(r"&#(\d+);", lambda m: chr(int(m.group(1))), s)
        return re.sub(r"\s+", " ", s).strip()

    @staticmethod
    def _first(pat, s, flags=0):
        m = re.search(pat, s or "", flags)
        return m.group(1) if m else ""

    def _fix(self, u):
        if not u:
            return ""
        u = u.strip()
        if u.startswith("//"):
            return "https:" + u
        if u.startswith("/"):
            return self.host + u
        if u.startswith("http"):
            return u
        return self.host + "/" + u

    def _parse_list(self, html):
        """列表页: 每个视频是 <div class=\"thumb-col\">(不带 -cat 后缀的才是视频,
        带 thumb-col-cat 的是标签块, 只认 /video/ 链接, 两者天然分开)。
        每页 100 条。"""
        out, seen = [], set()
        if not html:
            return out
        for blk in html.split('<div class="thumb-col">')[1:]:
            href = self._first(r'<a class="thumb-img-link"[^>]*href="([^"]+)"', blk)
            if not href:
                href = self._first(r'<a[^>]*href="(/video/[^"]+)"', blk)
            if not href or not href.startswith("/video/") or href in seen:
                continue
            seen.add(href)
            title = self._clean(self._first(r'<a class="thumb-name-link"[^>]*>([\s\S]*?)</a>', blk))
            if not title:
                title = self._clean(self._first(r'<img[^>]*alt="([^"]+)"', blk))
            if not title:
                continue
            poster = self._first(r'<img[^>]*src="([^"]+)"', blk)
            dur = self._clean(self._first(
                r'<div class="thumb-col-time">([\s\S]*?)</div>', blk))
            out.append({
                "vod_id": href,
                "vod_name": title,
                "vod_pic": self._fix(poster),
                "vod_remarks": dur,
            })
        return out

    def _detail_path(self, vid):
        """vod_id 可能是详情路径, 也可能是完整 URL; 统一成路径。"""
        vid = (vid or "").strip()
        m = re.match(r"https?://[^/]+(/.*)$", vid)
        if m:
            vid = m.group(1)
        return vid

    # ---------------- TVBox 接口 ----------------

    def homeContent(self, filter):
        items = self._parse_list(self._get(self.host + "/all/best/1/"))
        return {"class": self.categories, "list": items, "filters": self.filters}

    def homeVideoContent(self):
        items = self._parse_list(self._get(self.host + "/all/best/1/"))
        return {"list": items}

    def categoryContent(self, tid, pg, filter, extend):
        extend = extend or {}
        sort = str(extend.get("sort", "best") or "best")
        if sort not in ("best", "new", "long"):
            sort = "best"
        page = int(pg or 1)
        if tid == "all":
            url = self.host + "/all/%s/%d/" % (sort, page)
        else:
            url = self.host + "/%s/%s/%d/" % (quote(tid), sort, page)
        items = self._parse_list(self._get(url))
        pagecount = page + 1 if items else page
        return {"page": page, "pagecount": pagecount,
                "limit": len(items), "total": len(items), "list": items}

    def searchContent(self, key, quick, pg="1"):
        key = (key or "").strip()
        if not key:
            return {"list": [], "page": 1, "pagecount": 1, "limit": 0, "total": 0}
        q = quote(key).replace("%20", "+")
        page = int(pg or 1)
        items = self._parse_list(
            self._get(self.host + "/search/%s/best/%d/" % (q, page)))
        pagecount = page + 1 if items else page
        return {"list": items, "page": page, "pagecount": pagecount,
                "limit": len(items), "total": len(items)}

    def detailContent(self, ids):
        path = self._detail_path(ids[0] if isinstance(ids, (list, tuple)) else ids)
        result = {"list": []}
        if not path.startswith("/video/"):
            return result
        html = self._get(self.host + path)
        if not html:
            return result
        title = self._clean(self._first(r"<h1[^>]*>([\s\S]*?)</h1>", html))
        if not title:
            title = self._clean(self._first(r"<title>([\s\S]*?)</title>", html))
            title = re.sub(r"\s*[-|].*$", "", title)
        if not title:
            return result
        poster = self._first(
            r'<meta[^>]*property="og:image"[^>]*content="([^"]+)"', html)
        if not poster:
            poster = self._first(r'<meta[^>]*content="([^"]+)"[^>]*property="og:image"', html)
        tags = [self._clean(t) for t in re.findall(
            r'<a[^>]*href="/[^"/]+/"[^>]*>([^<]+)</a>', html)]
        tags = [t for t in tags if t and len(t) < 30][:12]
        dur = self._clean(self._first(
            r'<div class="thumb-col-time">([\s\S]*?)</div>', html))
        desc = self._clean(self._first(
            r'<meta[^>]*name="description"[^>]*content="([^"]+)"', html))
        vod = {
            "vod_id": path,
            "vod_name": title,
            "vod_pic": self._fix(poster),
            "vod_remarks": dur,
            "vod_content": desc or title,
        }
        if tags:
            vod["vod_type"] = "/".join(tags)
        # 相关推荐: 详情页底部同样是 .thumb-col 视频块, 复用列表解析
        rel = self._parse_list(html)
        rel = [r for r in rel if r["vod_id"] != path][:20]
        lines_from = ["在线播放"]
        lines_url = ["正片$" + path]
        if rel:
            lines_from.append("相关推荐")
            lines_url.append("#".join(
                "%s$%s" % (r["vod_name"], r["vod_id"]) for r in rel))
        vod["vod_play_from"] = "$$$".join(lines_from)
        vod["vod_play_url"] = "$$$".join(lines_url)
        result["list"].append(vod)
        return result

    def playerContent(self, flag, id, vipFlags):
        path = self._detail_path(id)
        result = {"parse": 0, "url": "", "header": json.dumps(self.headers)}
        if not path.startswith("/video/"):
            return result
        url = self.host + path
        html = self._get(url)
        if not html:
            return result
        play = ""
        # 1) <video><source src="...">
        m = re.search(r"<video[\s\S]*?<source[^>]*src=\"([^\"]+)\"", html)
        if m:
            play = m.group(1)
        # 2) 任意 <source src="...mp4/m3u8">
        if not play:
            m = re.search(r"<source[^>]*src=\"([^\"]+\.(?:mp4|m3u8)[^\"]*)\"", html)
            if m:
                play = m.group(1)
        # 3) 裸 .mp4/.m3u8 地址
        if not play:
            m = re.search(r"(https?://[^\"'\s]+\.(?:mp4|m3u8)[^\"'\s]*)", html)
            if m:
                play = m.group(1)
        # 4) video_url 之类的 JS 变量
        if not play:
            m = re.search(r"video_url\s*[:=]\s*[\"']([^\"']+)[\"']", html)
            if m:
                play = m.group(1)
        # 5) iframe 嵌的直链播放器
        if not play:
            m = re.search(r"<iframe[^>]*src=\"([^\"]+\.(?:mp4|m3u8)[^\"]*)\"", html)
            if m:
                play = m.group(1)
        if not play:
            return result
        play = self._fix(play)
        header = {"User-Agent": UA, "Referer": url}
        return {"parse": 0, "url": play, "header": json.dumps(header)}

    def isVideoFormat(self, url):
        return ".m3u8" in url or ".mp4" in url

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        return None

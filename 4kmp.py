# -*- coding: utf-8 -*-
# 4KMP / 4K-AV —— TVBox / OK影视(FongMi) Python 站源
#
# 站点: https://4k-av.com (4kmp.com 会重定向过来;不用登录、不用付费)
# 列表: /movie/page-N.html(电影)、/tv/page-N.html(剧集)、
#       /tag/<标签>/page-N.html(分类)、/<年份>/page-N.html(年份)
#       注意:裸地址(/movie/、/2024/、首页 /)显示的是末页,必须拼 page-N.html
# 搜索: /s?u=关键词
# 详情: /{movie|tv}/{6位数字ID}-{英文slug}/,如 /movie/009353-kung-fu-hustle/
# 播放:详情页内嵌 <video><source src="...m3u8"> 直链,每片一个,
#       token 每片不同,必须到详情页现取;剧集分集在详情页 #rtlist,
#       电影相关片在侧栏 #recommlist;不含站内 /av/ 成人区
import re
import sys
import json
from urllib.parse import quote

sys.path.append('..')
from base.spider import Spider

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
HOST = "https://4k-av.com"

TAGS = ["动作", "喜剧", "剧情", "爱情", "科幻", "动画", "惊悚", "犯罪",
        "悬疑", "奇幻", "战争", "冒险", "历史", "纪录片", "音乐", "家庭",
        "西部", "国产", "韩国"]
YEARS = ["2026", "2025", "2024", "2023", "2022", "2021", "2020",
         "2019", "2018", "2017", "2016", "2015"]


class Spider(Spider):
    def getName(self):
        return "4KMP"

    def init(self, extend=""):
        self.host = HOST
        self.headers = {
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": HOST + "/",
        }
        self.categories = [
            {"type_id": "movie", "type_name": "电影"},
            {"type_id": "tv", "type_name": "剧集"},
        ]
        self.filters = {
            "movie": [
                {"key": "tag", "name": "分类",
                 "value": [{"n": "全部", "v": ""}] + [{"n": t, "v": t} for t in TAGS]},
                {"key": "year", "name": "年份",
                 "value": [{"n": "全部", "v": ""}] + [{"n": y + "年", "v": y} for y in YEARS]},
            ],
            "tv": [
                {"key": "year", "name": "年份",
                 "value": [{"n": "全部", "v": ""}] + [{"n": y + "年", "v": y} for y in YEARS]},
            ],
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
        """列表页:每个条目是 <div class=\"NTMitem\">(每 3 个包在一个 virow 里)。"""
        out, seen = [], set()
        if not html:
            return out
        for blk in html.split('<div class="NTMitem')[1:]:
            href = self._first(r'<div class="title"><a[^>]*href="([^"]+)"', blk)
            if not href:
                href = self._first(r'<a[^>]*href="(\/(?:movie|tv)\/[^"]+\/)"', blk)
            if not href or href in seen:
                continue
            seen.add(href)
            title = self._clean(self._first(r"<h2>([\s\S]*?)</h2>", blk))
            if not title:
                title = self._clean(self._first(r'title="([^"]+)"', blk))
            if not title:
                continue
            subtitle = self._clean(self._first(r"<h3>([\s\S]*?)</h3>", blk))
            res = self._clean(self._first(r'<label title="分辨率"[^>]*>([^<]*)</label>', blk))
            year = self._clean(self._first(r'<label title="年份">([^<]*)</label>', blk))
            dur = ""
            shot = re.search(r'<div class="screenshot">([\s\S]*?)</div>', blk)
            if shot:
                dur = self._clean(self._first(r"<span>([0-9:]+)</span>", shot.group(1)))
            tags = []
            tagbox = self._first(r'<div class="tags">([\s\S]*?)</div>', blk)
            if tagbox:
                tags = [self._clean(t) for t in re.findall(r"<span>([^<]+)</span>", tagbox)]
                tags = [t for t in tags if t]
            poster = self._first(r'<img[^>]*src="([^"]+poster_nail\.jpg)"', blk)
            if not poster:
                poster = self._first(r'<img[^>]*src="([^"]+screenshot\.jpg)"', blk)
            desc = self._clean(self._first(r'<p class="cnline">([\s\S]*?)</p>', blk))
            remarks = " · ".join([x for x in (res, dur, year) if x])
            out.append({
                "vod_id": href,
                "vod_name": title,
                "vod_pic": self._fix(poster),
                "vod_remarks": remarks,
                "vod_year": year,
            })
        return out

    def _detail_path(self, vid):
        """vod_id 可能是详情路径,也可能是完整 URL;统一成路径。"""
        vid = (vid or "").strip()
        m = re.match(r"https?://[^/]+(/.*)$", vid)
        if m:
            vid = m.group(1)
        return vid

    # ---------------- TVBox 接口 ----------------

    def homeContent(self, filter):
        items = self._parse_list(self._get(self.host + "/movie/page-1.html"))
        return {"class": self.categories, "list": items, "filters": self.filters}

    def homeVideoContent(self):
        items = self._parse_list(self._get(self.host + "/movie/page-1.html"))
        return {"list": items}

    def categoryContent(self, tid, pg, filter, extend):
        extend = extend or {}
        tag = str(extend.get("tag", "") or "")
        year = str(extend.get("year", "") or "")
        page = int(pg or 1)
        if tid == "movie" and tag:
            url = self.host + "/tag/" + quote(tag) + "/page-" + str(page) + ".html"
        elif year:
            url = self.host + "/" + year + "/page-" + str(page) + ".html"
        elif tid == "tv":
            url = self.host + "/tv/page-" + str(page) + ".html"
        else:
            url = self.host + "/movie/page-" + str(page) + ".html"
        items = self._parse_list(self._get(url))
        pagecount = page + 1 if items else page
        return {"page": page, "pagecount": pagecount,
                "limit": len(items), "total": len(items), "list": items}

    def searchContent(self, key, quick, pg="1"):
        key = (key or "").strip()
        if not key:
            return {"list": [], "page": 1, "pagecount": 1, "limit": 0, "total": 0}
        q = quote(key).replace("%20", "+")
        items = self._parse_list(self._get(self.host + "/s?u=" + q))
        return {"list": items, "page": 1, "pagecount": 1,
                "limit": len(items), "total": len(items)}

    def _parse_episodes(self, html):
        """剧集分集:#rtlist 里的链接;电影相关片:侧栏 #recommlist。返回 [(name, href)]。"""
        eps = []
        sec = self._first(r'<div id="MainContent_reletv"[\s\S]*?<ul id="rtlist">([\s\S]*?)</ul>', html)
        rec = re.search(r'<ul id="recommlist"[^>]*>([\s\S]*?)</ul>', html or "")
        if rec:
            sec += rec.group(1)
        if not sec:
            return eps
        seen = set()
        for am in re.finditer(r'<a[^>]*href="(\/(?:movie|tv)\/[^"]+\/)"[^>]*>', sec):
            href = am.group(1)
            if href in seen:
                continue
            seen.add(href)
            tag = am.group(0)
            # 名字优先取链接内的 <h2>(电影相关片),没有 h2 再取 title 属性(剧集分集
            # 如"猎罪图鉴 第1季第1集"),最后才取 span(剧集的 S01E01 编号)。
            # 注意:相关片链接里的 span 是分辨率标签(如 4K),不能当片名。
            after = sec[am.end():am.end() + 800]
            name = self._clean(self._first(r"<h2>([\s\S]*?)</h2>", after))
            if not name:
                name = self._clean(self._first(r'title="([^"]*)"', tag))
            if not name:
                name = self._clean(self._first(r"<span>([^<]*)</span>", after))
            if not name:
                name = "第%d集" % (len(eps) + 1)
            eps.append((name, href))
        return eps

    def detailContent(self, ids):
        path = self._detail_path(ids[0] if isinstance(ids, (list, tuple)) else ids)
        result = {"list": []}
        if not path.startswith("/movie/") and not path.startswith("/tv/"):
            return result
        html = self._get(self.host + path)
        if not html:
            return result
        title = self._clean(self._first(r"<h1[^>]*>([\s\S]*?)</h1>", html))
        if not title:
            return result
        res = self._clean(self._first(r"<span>分辨率:\s*([^<]*)</span>", html))
        dur = self._clean(self._first(r"<span>片长:\s*([^<]*)</span>", html))
        year = self._clean(self._first(r"年份:\s*<a[^>]*>([^<]*)</a>", html))
        tags = []
        tagbox = self._first(r'<div id="MainContent_tags"[^>]*>([\s\S]*?)</div>', html)
        if tagbox:
            tags = [self._clean(t) for t in re.findall(r"<a[^>]*>([^<]+)</a>", tagbox)]
            tags = [t for t in tags if t]
        desc = " ".join(self._clean(p) for p in
                        re.findall(r'<p class="cnline">([\s\S]*?)</p>', html))
        desc = self._clean(desc) or title
        poster = self._first(r'<img[^>]*src="([^"]+poster_nail\.jpg)"', html)
        if not poster:
            poster = self.host + path + "poster_nail.jpg"
        vod = {
            "vod_id": path,
            "vod_name": title,
            "vod_pic": self._fix(poster),
            "vod_year": year,
            "vod_remarks": " · ".join([x for x in (res, dur) if x]),
            "vod_content": desc,
        }
        if tags:
            vod["vod_type"] = "/".join(tags)
        is_tv = path.startswith("/tv/")
        eps = self._parse_episodes(html)
        lines_from, lines_url = [], []
        if is_tv and eps:
            lines_from.append("选集")
            lines_url.append("#".join("%s$%s" % (n, h) for n, h in eps))
        else:
            lines_from.append("正片")
            lines_url.append("正片$" + path)
            if eps:
                # 电影:相关片放第二条线路,每条都是它自己的详情页
                lines_from.append("相关推荐")
                lines_url.append("#".join("%s$%s" % (n, h) for n, h in eps))
        vod["vod_play_from"] = "$$$".join(lines_from)
        vod["vod_play_url"] = "$$$".join(lines_url)
        result["list"].append(vod)
        return result

    def playerContent(self, flag, id, vipFlags):
        path = self._detail_path(id)
        result = {"parse": 0, "url": "", "header": json.dumps(self.headers)}
        if not path.startswith("/movie/") and not path.startswith("/tv/"):
            return result
        url = self.host + path
        html = self._get(url)
        if not html:
            return result
        m3u8 = self._first(r'<source[^>]*src="([^"]+\.m3u8[^"]*)"', html)
        if not m3u8:
            m3u8 = self._first(r"(https?://[^\"'\s]+\.m3u8[^\"'\s]*)", html)
        if not m3u8:
            return result
        header = {"User-Agent": UA, "Referer": url}
        return {"parse": 0, "url": m3u8, "header": json.dumps(header)}

    def isVideoFormat(self, url):
        return ".m3u8" in url or ".mp4" in url

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        return None

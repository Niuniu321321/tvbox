# -*- coding: utf-8 -*-
# 豆瓣首页 - TVBox / Koreplay 通用 Python 爬虫
# 数据源：豆瓣 rexxar 接口（无需登录、无需 jar）
# 分类：热门电影 / 热门剧集 / 国产剧 / 欧美剧 / 日剧 / 韩剧 / 动画 / 纪录片
import sys
import json
import math
import time
import requests

# ↓↓↓ TVBox Python 插件必需：base 包在上一级目录，这一行不能删 ↓↓↓
sys.path.append('..')

try:
    from base.spider import Spider as BaseSpider
except Exception:
    BaseSpider = None

requests.packages.urllib3.disable_warnings()

if BaseSpider is None:
    class BaseSpider(object):
        def __init__(self):
            self.extend = ''

        def init(self, extend=""):
            pass

        def getName(self):
            return ""

        def isVideoFormat(self, url):
            return False

        def manualVideoCheck(self):
            return False

        def destroy(self):
            pass

        def localProxy(self, param):
            return None

        def fetch(self, url, params=None, headers=None, cookies=None,
                  timeout=15, verify=False, encoding="utf-8", **kwargs):
            resp = requests.get(url, params=params, headers=headers,
                                cookies=cookies, timeout=timeout,
                                verify=verify, **kwargs)
            resp.encoding = encoding
            return resp


class Spider(BaseSpider):

    # 分类：tid -> (名称, rexxar 路径, type 参数)
    CATS = [
        ("movie_hot", "热门电影", "movie", ""),
        ("tv_hot", "热门剧集", "tv", ""),
        ("tv_domestic", "国产剧", "tv", "tv_domestic"),
        ("tv_american", "欧美剧", "tv", "tv_american"),
        ("tv_japanese", "日剧", "tv", "tv_japanese"),
        ("tv_korean", "韩剧", "tv", "tv_korean"),
        ("tv_animation", "动画", "tv", "tv_animation"),
        ("tv_documentary", "纪录片", "tv", "tv_documentary"),
    ]
    PAGE_SIZE = 20

    def __init__(self):
        try:
            super().__init__()
        except Exception:
            pass
        self.host = "https://m.douban.com"
        self.name = "豆瓣首页"
        self.ua = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                   "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 "
                   "Mobile/15E148 Safari/604.1")
        self.headers = {
            "User-Agent": self.ua,
            "Referer": "https://m.douban.com/",
        }
        self.session = requests.Session()

    def init(self, extend=""):
        try:
            super().init(extend)
        except Exception:
            pass

    def getName(self):
        return self.name

    def isVideoFormat(self, url):
        return False

    def manualVideoCheck(self):
        return False

    def destroy(self):
        pass

    # ---------- 内部工具 ----------

    def _get_json(self, url, params=None):
        # 豆瓣对连续请求会偶发限流：失败时退避重试 2 次
        last_err = None
        for attempt in range(3):
            try:
                resp = self.session.get(url, params=params, headers=self.headers,
                                        timeout=15, verify=False)
                resp.encoding = "utf-8"
                if resp.status_code == 200:
                    return resp.json()
                last_err = Exception("HTTP %s" % resp.status_code)
            except Exception as e:
                last_err = e
            time.sleep(1.0 * (attempt + 1))
        raise last_err

    def _cat(self, tid):
        for c in self.CATS:
            if c[0] == tid:
                return c
        return self.CATS[0]

    def _item_to_vod(self, it):
        """rexxar recent_hot 里的一个条目 -> TVBox vod 字典"""
        pic = it.get("pic") or {}
        rating = it.get("rating") or {}
        val = rating.get("value")
        remarks = ""
        if val is not None:
            remarks = str(val)
        sub = it.get("card_subtitle") or ""
        if sub:
            remarks = (remarks + " | " + sub) if remarks else sub
        return {
            "vod_id": str(it.get("id", "")),
            "vod_name": it.get("title", ""),
            "vod_pic": pic.get("normal") or pic.get("large") or "",
            "vod_remarks": remarks,
            "vod_year": "",
            "vod_area": "",
            "vod_actor": "",
            "vod_director": "",
            "vod_content": "",
        }

    def _fetch_list(self, tid, pg):
        """拉一页榜单，返回 (vods, total, pagecount)"""
        _, _, kind, typ = self._cat(tid)
        start = (int(pg) - 1) * self.PAGE_SIZE
        url = "%s/rexxar/api/v2/subject/recent_hot/%s" % (self.host, kind)
        params = {"start": start, "count": self.PAGE_SIZE}
        if typ:
            params["type"] = typ
        try:
            data = self._get_json(url, params=params)
        except Exception:
            return [], 0, 1
        items = data.get("items") or []
        total = data.get("total") or 0
        try:
            total = int(total)
        except Exception:
            total = 0
        pagecount = int(math.ceil(total / float(self.PAGE_SIZE))) if total else 1
        vods = [self._item_to_vod(it) for it in items if it.get("id")]
        return vods, total, pagecount

    # ---------- TVBox 接口 ----------

    def homeContent(self, filter):
        classes = [{"type_id": c[0], "type_name": c[1]} for c in self.CATS]
        vods, _, _ = self._fetch_list("movie_hot", 1)
        return {
            "class": classes,
            "list": vods,
            "filters": {},
        }

    def homeVideoContent(self):
        vods, _, _ = self._fetch_list("movie_hot", 1)
        return {"list": vods}

    def categoryContent(self, tid, pg, filter, extend):
        vods, total, pagecount = self._fetch_list(tid, pg)
        return {
            "list": vods,
            "page": int(pg),
            "pagecount": pagecount,
            "limit": self.PAGE_SIZE,
            "total": total,
        }

    def detailContent(self, ids):
        sid = ids[0] if ids else ""
        url = "%s/rexxar/api/v2/subject/%s" % (self.host, sid)
        try:
            d = self._get_json(url)
        except Exception:
            return {"list": []}
        pic = d.get("pic") or {}
        rating = d.get("rating") or {}
        val = rating.get("value")
        remarks = str(val) if val is not None else ""
        # 演职员
        directors = [a.get("name", "") for a in (d.get("directors") or [])]
        actors = [a.get("name", "") for a in (d.get("actors") or [])]
        genres = d.get("genres") or []
        year = d.get("year") or ""
        # 地区：card_subtitle 首段常是 "2026 / 韩国 / 剧情"，取年份后的一段
        vod = {
            "vod_id": str(d.get("id", sid)),
            "vod_name": d.get("title", ""),
            "vod_pic": pic.get("large") or pic.get("normal") or "",
            "vod_remarks": remarks,
            "vod_year": str(year),
            "vod_area": "",
            "vod_actor": " / ".join([a for a in actors if a]),
            "vod_director": " / ".join([a for a in directors if a]),
            "vod_content": d.get("intro", "") or "",
            "type_name": " / ".join(genres),
            "vod_play_from": "豆瓣",
            "vod_play_url": "详情$https://movie.douban.com/subject/%s/" % sid,
        }
        return {"list": [vod]}

    def searchContent(self, key, quick, pg):
        url = "%s/rexxar/api/v2/search" % self.host
        params = {"q": key, "type": "movie"}
        try:
            d = self._get_json(url, params=params)
        except Exception:
            return {"list": []}
        subjects = d.get("subjects") or {}
        items = subjects.get("items") or []
        vods = []
        for it in items:
            t = it.get("target") or {}
            if not t.get("id"):
                continue
            rating = t.get("rating") or {}
            val = rating.get("value")
            remarks = str(val) if val is not None else ""
            sub = t.get("card_subtitle") or ""
            if sub:
                remarks = (remarks + " | " + sub) if remarks else sub
            vods.append({
                "vod_id": str(t.get("id", "")),
                "vod_name": t.get("title", ""),
                "vod_pic": t.get("cover_url", "") or "",
                "vod_remarks": remarks,
                "vod_year": "",
                "vod_area": "",
                "vod_actor": "",
                "vod_director": "",
                "vod_content": "",
            })
        return {"list": vods}

    def playerContent(self, flag, id, vipFlags):
        # 豆瓣是发现源，没有可播直链；返回豆瓣详情页（内置浏览器打开）
        return {
            "parse": 0,
            "url": id,
            "header": self.headers,
        }

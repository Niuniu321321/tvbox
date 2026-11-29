# -*- coding: utf-8 -*-
# 低端影视 —— TVBox / OK影视(FongMi) Python 站源
#
# 数据源:低端影视官方静态离线镜像 https://ddys.lat/data/(不用登录、不用签名)
#   /data/manifest.json -> {totalMovies, chunkSize, totalChunks, generated}
#   /data/list.json     -> [{id, ti, yr, rt, rg, tp}] 全量轻量列表(id 倒序,越大越新)
#   /data/search.json   -> [{id, t, y, r, v}] 全量搜索索引
#   /data/id-map.json   -> {id: chunkNum}
#   /data/movies-N.json -> [{id, ti, te, sl, yr, rt, rg, tp, tn, dr, ac,
#                            ge, in, ol, dl, ua}] 每 chunk 500 条
# 播放地址在详情的 ol[] 里:单集 ol[].u 就是 m3u8 直链;剧集 ol[].u 是
# "第01集$URL#第02集$URL#...",每条 ol 是一条播放线路。dl[] 是网盘下载链接,
# 播不了,不展示。镜像不含封面图 URL。
#
# 注意:镜像是 2026-08-15 的快照,数据滞后;且播放链接大多已失效
# (2026-11-28 抽测 46 条 m3u8 只有 5 条返回 200),能播多少以实测为准。
import re
import sys
import json
import time

sys.path.append('..')
from base.spider import Spider

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36")
HOST = "https://ddys.lat"
PAGE_SIZE = 24
CACHE_TTL = 15 * 60  # 秒

TYPE_NAME = {"movie": "电影", "series": "剧集", "anime": "动漫", "variety": "综艺"}


class Spider(Spider):
    def getName(self):
        return "低端影视"

    def init(self, extend=""):
        self.host = HOST
        self.headers = {
            "User-Agent": UA,
            "Referer": HOST + "/",
            "Accept": "application/json,text/plain,*/*",
        }
        self.categories = [
            {"type_id": "movie", "type_name": "电影"},
            {"type_id": "series", "type_name": "剧集"},
            {"type_id": "anime", "type_name": "动漫"},
            {"type_id": "variety", "type_name": "综艺"},
        ]
        self._list = None
        self._list_at = 0
        self._search = None
        self._search_at = 0
        self._idmap = None
        self._chunks = {}

    # ---------------- 内部工具 ----------------

    def _fetch_json(self, path):
        try:
            r = self.fetch(self.host + path, headers=self.headers,
                           timeout=15, verify=False)
            if getattr(r, "status_code", 0) != 200:
                return None
            if hasattr(r, "json"):
                try:
                    return r.json()
                except Exception:
                    pass
            return json.loads(r.text)
        except Exception:
            return None

    def _get_list(self):
        now = time.time()
        if self._list and now - self._list_at < CACHE_TTL:
            return self._list
        arr = self._fetch_json("/data/list.json")
        if arr:
            self._list, self._list_at = arr, now
        return self._list or []

    def _get_search(self):
        now = time.time()
        if self._search and now - self._search_at < CACHE_TTL:
            return self._search
        arr = self._fetch_json("/data/search.json")
        if arr:
            self._search, self._search_at = arr, now
        return self._search or []

    def _get_idmap(self):
        if self._idmap is None:
            self._idmap = self._fetch_json("/data/id-map.json") or {}
        return self._idmap

    def _get_chunk(self, n):
        if n not in self._chunks:
            self._chunks[n] = self._fetch_json("/data/movies-%s.json" % n) or []
        return self._chunks[n]

    def _find_by_id(self, vid):
        try:
            vid = int(vid)
        except Exception:
            return None
        chunk = self._get_idmap().get(str(vid))
        if not chunk:
            return None
        for m in self._get_chunk(chunk):
            try:
                if int(m.get("id", -1)) == vid:
                    return m
            except Exception:
                continue
        return None

    @staticmethod
    def _clean(s):
        s = re.sub(r"<[^>]*>", "", s or "")
        s = (s.replace("&nbsp;", " ").replace("&amp;", "&")
              .replace("&quot;", '"').replace("&#39;", "'")
              .replace("&#8217;", "'").replace("&lt;", "<").replace("&gt;", ">"))
        return re.sub(r"\s+", " ", s).strip()

    def _card(self, x):
        tp = x.get("tp") or "movie"
        title = x.get("ti") or x.get("t") or ""
        rating = x.get("rt") or x.get("v") or ""
        region = x.get("rg") or x.get("r") or ""
        remarks = " · ".join([p for p in (
            ("★ " + str(rating)) if rating else "",
            region,
            TYPE_NAME.get(tp, ""),
            str(x.get("yr") or x.get("y") or ""),
        ) if p])
        return {
            "vod_id": str(x.get("id")),
            "vod_name": title,
            "vod_pic": "",
            "vod_year": str(x.get("yr") or x.get("y") or ""),
            "vod_area": region,
            "vod_remarks": remarks,
        }

    # ---------------- TVBox 接口 ----------------

    def homeContent(self, filter):
        items = [self._card(x) for x in self._get_list()[:PAGE_SIZE]]
        return {"class": self.categories, "list": items, "filters": {}}

    def homeVideoContent(self):
        items = [self._card(x) for x in self._get_list()[:PAGE_SIZE]]
        return {"list": items}

    def categoryContent(self, tid, pg, filter, extend):
        page = int(pg or 1)
        all_items = [x for x in self._get_list() if x.get("tp") == tid]
        total = len(all_items)
        pagecount = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
        start = (page - 1) * PAGE_SIZE
        items = [self._card(x) for x in all_items[start:start + PAGE_SIZE]]
        return {"page": page, "pagecount": pagecount,
                "limit": len(items), "total": total, "list": items}

    def searchContent(self, key, quick, pg="1"):
        q = (key or "").strip().lower()
        if not q:
            return {"list": [], "page": 1, "pagecount": 1, "limit": 0, "total": 0}
        hits = []
        for it in self._get_search():
            if q in str(it.get("t") or "").lower():
                hits.append(self._card(it))
                if len(hits) >= 50:
                    break
        return {"list": hits, "page": 1, "pagecount": 1,
                "limit": len(hits), "total": len(hits)}

    def detailContent(self, ids):
        vid = ids[0] if isinstance(ids, (list, tuple)) else ids
        result = {"list": []}
        m = self._find_by_id(vid)
        if not m:
            return result
        tp = m.get("tp") or "movie"
        title = m.get("ti") or ""
        if m.get("te"):
            title = title + " (" + m.get("te") + ")"
        vod = {
            "vod_id": str(m.get("id")),
            "vod_name": title,
            "vod_pic": "",
            "vod_year": str(m.get("yr") or ""),
            "vod_area": m.get("rg") or "",
            "vod_remarks": ("★ " + str(m.get("rt"))) if m.get("rt") else "",
            "vod_actor": m.get("ac") or "",
            "vod_director": m.get("dr") or "",
            "vod_content": self._clean(m.get("in") or "") or title,
        }
        if m.get("ge"):
            vod["vod_type"] = ",".join(m.get("ge"))
        ol = m.get("ol") or []
        flags, urls = [], []
        for i, s in enumerate(ol):
            if not s or not s.get("u"):
                continue
            name = s.get("n") or ("线路%d" % (i + 1))
            u = s.get("u")
            if "$" not in u and "#" not in u:
                u = "正片$" + u
            flags.append(name)
            urls.append(u)
        if flags:
            vod["vod_play_from"] = "$$$".join(flags)
            vod["vod_play_url"] = "$$$".join(urls)
        result["list"].append(vod)
        return result

    def playerContent(self, flag, id, vipFlags):
        # id 就是 m3u8 直链(TVBox 把 vod_play_url 里 $ 右边部分传进来)
        url = (id or "").strip()
        header = {"User-Agent": UA, "Referer": self.host + "/"}
        return {"parse": 0, "url": url, "header": json.dumps(header)}

    def isVideoFormat(self, url):
        return ".m3u8" in url or ".mp4" in url

    def manualVideoCheck(self):
        return False

    def localProxy(self, param):
        return None

    def destroy(self):
        return None

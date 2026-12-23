#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
PythonGO 回合 K 线数据桥接策略

用途：
- 定时从 Flask 后端领取 K 线拉取任务（日线 D1 / 1分钟 M1）
- 使用 MarketCenter.get_kline_data() 拉取标的合约 K 线
- 将结果回传给 Flask 后端，由后端统一缓存、限流与匹配进出场价格

注意：
- 本策略只拉取数据，不下单、不订阅行情
- MarketCenter 调用全部在定时任务中执行，不在 on_tick 中调用
- 需要与 Flask 后端配置相同的 api_token（后端环境变量 KLINE_BRIDGE_TOKEN）
"""

import json
import re
import threading
import time
import urllib.request
from datetime import datetime

from pythongo.base import BaseParams, Field
from pythongo.core import MarketCenter
from pythongo.ui import BaseStrategy


class Params(BaseParams):
    """参数映射模型"""

    api_base: str = Field(default="http://127.0.0.1:5000", title="Flask 服务地址")
    api_token: str = Field(default="positionview-kline-bridge", title="内部接口 Token")
    poll_interval: int = Field(default=1, title="任务轮询间隔(秒)", ge=1, le=30)
    http_timeout: int = Field(default=5, title="HTTP 超时(秒)", ge=1, le=30)


class EpisodeKlineBridge(BaseStrategy):
    """回合明细 K 线数据桥接策略"""

    def __init__(self) -> None:
        super().__init__()
        self.params_map = Params()
        """参数表"""
        self.market_center = MarketCenter()
        """数据中心接口"""
        self._stop_event = threading.Event()
        """后台轮询线程停止信号"""
        self._thread = None
        """后台轮询线程"""
        self._polling = False
        """防止上一轮请求未完成时重复轮询"""
        self._stopped = False
        """策略停止标志"""
        self._last_error_log = 0.0
        """错误日志节流时间戳"""

    # ------------------------------------------------------------------
    # 生命周期
    # ------------------------------------------------------------------
    def on_start(self) -> None:
        super().on_start()
        self._stopped = False
        self._stop_event.clear()
        if self._thread is not None and self._thread.is_alive():
            return
        self._thread = threading.Thread(
            target=self._poll_loop,
            name="EpisodeKlinePollThread",
            daemon=True,
        )
        self._thread.start()
        self.output(
            f"K线桥接策略已启动：api={self.params_map.api_base}，"
            f"间隔={self.params_map.poll_interval}s"
        )

    def on_stop(self) -> None:
        self._stopped = True
        self._stop_event.set()
        thread = self._thread
        self._thread = None
        if thread is not None and thread.is_alive():
            thread.join(timeout=2.0)
        super().on_stop()

    def _poll_loop(self) -> None:
        """后台轮询循环：使用 Event 可立即响应停止，避免 APScheduler 关闭竞态。"""
        interval = max(1, int(self.params_map.poll_interval or 1))
        while not self._stopped and not self._stop_event.is_set():
            try:
                self._poll_once()
            except Exception as e:
                self._log_error(f"轮询循环异常: {e}")
            if self._stop_event.wait(timeout=interval):
                break

    # ------------------------------------------------------------------
    # HTTP 辅助
    # ------------------------------------------------------------------
    def _http_json(self, method: str, path: str, payload: dict = None) -> dict:
        base = str(self.params_map.api_base or "").rstrip("/")
        url = base + path
        headers = {
            "Accept": "application/json",
            "X-Kline-Token": str(self.params_map.api_token or ""),
        }
        data = None
        if payload is not None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        with urllib.request.urlopen(request, timeout=int(self.params_map.http_timeout)) as resp:
            body = resp.read().decode("utf-8")
        return json.loads(body) if body else {}

    def _log_error(self, message: str) -> None:
        """错误日志节流，避免每秒刷屏"""
        now = time.time()
        if now - self._last_error_log >= 15:
            self._last_error_log = now
            self.output(f"[EpisodeKlineBridge] {message}")

    # ------------------------------------------------------------------
    # 轮询与拉取
    # ------------------------------------------------------------------
    def _poll_once(self) -> None:
        if self._stopped or self._polling:
            return
        self._polling = True
        try:
            resp = self._http_json("GET", "/api/kline/tasks/next")
            task = ((resp.get("data") or {}).get("task")) if isinstance(resp, dict) else None
            if not task:
                return
            task_id = task.get("task_id")
            try:
                bars = self._fetch_kline(task)
                payload = {
                    "task_id": task_id,
                    "ok": True,
                    "bars": bars,
                }
            except Exception as e:
                payload = {
                    "task_id": task_id,
                    "ok": False,
                    "error": str(e),
                }
            try:
                self._http_json("POST", "/api/kline/tasks/result", payload)
            except Exception as e:
                self._log_error(f"回传任务结果失败: {e}")
        except Exception as e:
            self._log_error(f"轮询任务失败: {e}")
        finally:
            self._polling = False

    def _fetch_kline(self, task: dict) -> list:
        exchange = str(task.get("exchange") or "")
        instrument_id = str(task.get("instrument_id") or "")
        style = str(task.get("style") or "M1")
        start_time = self._parse_time(task.get("start_time"))
        end_time = self._parse_time(task.get("end_time"))
        if not exchange or not instrument_id:
            raise ValueError("任务缺少 exchange / instrument_id")
        if start_time is None or end_time is None:
            raise ValueError("任务时间参数格式错误")

        start_date = start_time.strftime("%Y-%m-%d")
        end_date = end_time.strftime("%Y-%m-%d")
        if style.upper() == "D1":
            # 按日历跨度估算足够覆盖区间 + 缓冲的日线根数，使用 count/origin 拉取
            span_days = max(1, (end_time.date() - start_time.date()).days + 1)
            count = -max(120, min(1440, span_days + 80))
        else:
            # 一个自然日内日盘 + 夜盘 1 分钟线通常少于 800 根
            count = -800
        origin = int(end_time.timestamp() * 1000)

        try:
            data = self.market_center.get_kline_data(
                exchange=exchange,
                instrument_id=instrument_id,
                style=style,
                count=count,
                origin=origin,
                simply=True,
            )
        except Exception as e:
            # 兼容数据链尾部早于 origin 的情况：从错误信息提取链尾日期并以其为基准重试
            msg = str(e)
            matches = re.findall(r"\[(\d{4}-\d{2}-\d{2})\]", msg)
            if not matches:
                raise
            tail_dt = None
            for ds in matches:
                try:
                    cand = datetime.strptime(ds, "%Y-%m-%d").replace(hour=23, minute=59, second=59)
                    if tail_dt is None or cand < tail_dt:
                        tail_dt = cand
                except Exception:
                    continue
            if tail_dt is None or int(tail_dt.timestamp() * 1000) >= origin:
                raise
            origin = int(tail_dt.timestamp() * 1000)
            data = self.market_center.get_kline_data(
                exchange=exchange,
                instrument_id=instrument_id,
                style=style,
                count=count,
                origin=origin,
                simply=True,
            )

        bars = []
        for item in (data or []):
            bar = self._bar_to_dict(item)
            if bar is None:
                continue
            d = str(bar.get("datetime") or "")[:10]
            if style.upper() == "D1":
                if start_date <= d <= end_date:
                    bars.append(bar)
            else:
                if d == start_date:
                    bars.append(bar)
        return bars

    @staticmethod
    def _parse_time(value) -> datetime:
        if isinstance(value, datetime):
            return value
        s = str(value or "").strip().replace("T", " ")
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
            try:
                return datetime.strptime(s, fmt)
            except Exception:
                continue
        return None

    @staticmethod
    def _bar_to_dict(item) -> dict:
        if item is None:
            return None
        if hasattr(item, "to_json"):
            try:
                raw = item.to_json()
            except Exception:
                raw = None
        else:
            raw = item
        if not isinstance(raw, dict):
            return None
        dt = raw.get("datetime", raw.get("time", raw.get("date")))
        if isinstance(dt, datetime):
            dt_txt = dt.strftime("%Y-%m-%d %H:%M:%S")
        elif hasattr(dt, "strftime"):
            dt_txt = dt.strftime("%Y-%m-%d %H:%M:%S")
        else:
            dt_txt = str(dt or "")
        if not dt_txt:
            return None

        def _to_float(key):
            try:
                return float(raw.get(key, 0) or 0)
            except Exception:
                return 0.0

        return {
            "datetime": dt_txt,
            "open": _to_float("open"),
            "high": _to_float("high"),
            "low": _to_float("low"),
            "close": _to_float("close"),
            "volume": _to_float("volume"),
            "open_interest": _to_float("open_interest"),
        }

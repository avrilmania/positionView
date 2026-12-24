#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
回合明细联动标的 K 线服务（CSV 数据源 · 一期）

- 管理 PythonGO 数据桥接任务队列（限流、去重、重试、超时回收）
- 缓存标的日线与 1 分钟 K 线（data/kline_cache/）
- 为商品期权回合生成：90 根日线窗口 + 全部成交的标的参考价标记
- 同一标的多回合共享 K 线缓存，支持 scope=episode|window|all

方案见 ACCOUNT_ANALYSIS_PLAN.md 第 12 节。
"""

import bisect
import json
import os
import re
import threading
import time
import uuid
from collections import defaultdict
from datetime import date, datetime, time as dt_time, timedelta
from urllib.parse import quote

from account_analysis_service import parse_contract, _clean


DEFAULT_TOKEN = 'positionview-kline-bridge'
DEFAULT_MIN_INTERVAL = 0.8
DEFAULT_TASK_TIMEOUT = 60.0
DEFAULT_MAX_ATTEMPTS = 3
CENTRAL_BARS = 90
CONTEXT_BARS = 15

EXCHANGE_NAME_MAP = {
    '上海期货交易所': 'SHFE', '上期所': 'SHFE', '上海交易所': 'SHFE',
    '大连商品交易所': 'DCE', '大商所': 'DCE', '大连交易所': 'DCE',
    '郑州商品交易所': 'CZCE', '郑商所': 'CZCE', '郑州交易所': 'CZCE',
    '广州期货交易所': 'GFEX', '广期所': 'GFEX', '广州交易所': 'GFEX',
    '中国金融期货交易所': 'CFFEX', '中金所': 'CFFEX', '金融交易所': 'CFFEX',
    '上海国际能源交易中心': 'INE', '能源中心': 'INE',
}


def _to_date(v):
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    s = _clean(v)
    if not s:
        return None
    s = s.replace('/', '-').replace('.', '-')
    head = s.split(' ')[0]
    for fmt in ('%Y-%m-%d', '%Y%m%d'):
        try:
            return datetime.strptime(head, fmt).date()
        except Exception:
            pass
    return None


def _to_datetime(v):
    if isinstance(v, datetime):
        return v.replace(tzinfo=None)
    if isinstance(v, date):
        return datetime(v.year, v.month, v.day)
    if isinstance(v, (int, float)):
        # 毫秒/秒时间戳
        try:
            ts = float(v)
            if ts > 1e11:
                ts /= 1000.0
            return datetime.fromtimestamp(ts)
        except Exception:
            return None
    s = _clean(v)
    if not s:
        return None
    s = s.replace('T', ' ').replace('/', '-')
    if '+' in s:
        s = s.split('+')[0].strip()
    if s.endswith('Z'):
        s = s[:-1].strip()
    for fmt in ('%Y-%m-%d %H:%M:%S.%f', '%Y-%m-%d %H:%M:%S', '%Y-%m-%d %H:%M', '%Y-%m-%d'):
        try:
            return datetime.strptime(s[:26], fmt)
        except Exception:
            pass
    # 20261014 09:30:00 / 20261014
    s2 = re.sub(r'^(\d{4})(\d{2})(\d{2})', r'\1-\2-\3', s)
    for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%d %H:%M', '%Y-%m-%d'):
        try:
            return datetime.strptime(s2[:26], fmt)
        except Exception:
            pass
    return None


def _fmt_dt(dt):
    if isinstance(dt, datetime):
        return dt.strftime('%Y-%m-%d %H:%M:%S')
    return str(dt or '')


def _safe_name(v):
    return re.sub(r'[^A-Za-z0-9_.-]+', '_', _clean(v))


def _market_note_key_from_code(code):
    """从期权合约代码提取行情图片/点评使用的系列键名。

    例：y2611-MS-C-9200 -> y2611-MS；OI701MSP9800 -> OI701MS；
        jm2610-C-1440 -> jm2610；SH612P1500 -> SH612。
    """
    s = _clean(code)
    if not s:
        return ''
    # 大商所带分隔符格式 base-C-strike / base-P-strike
    m = re.match(r'^(.+?)-[CP]-\d+(?:\.\d+)?$', s, re.I)
    if m:
        return m.group(1)
    # 郑商所/中金所连写格式 baseCstrike / basePstrike
    m = re.match(r'^(.+?)[CP]\d+(?:\.\d+)?$', s, re.I)
    if m:
        return m.group(1)
    return s


def _num(v, default=0.0):
    if v is None:
        return default
    try:
        return float(v)
    except Exception:
        return default


def _exchange_code(raw):
    s = _clean(raw).upper()
    if not s:
        return ''
    if s in ('SHFE', 'DCE', 'CZCE', 'CFFEX', 'INE', 'GFEX'):
        return s
    if s in EXCHANGE_NAME_MAP:
        return EXCHANGE_NAME_MAP[s]
    for name, code in EXCHANGE_NAME_MAP.items():
        if name in _clean(raw):
            return code
    return s


class EpisodeKlineService:
    def __init__(self, analysis_service, data_dir, cache_dir=None):
        self.analysis_service = analysis_service
        self.data_dir = os.path.abspath(data_dir)
        self.cache_dir = os.path.abspath(cache_dir or os.path.join(self.data_dir, 'kline_cache'))
        self.daily_dir = os.path.join(self.cache_dir, 'daily')
        self.minute_dir = os.path.join(self.cache_dir, 'minute')
        self.token = os.environ.get('KLINE_BRIDGE_TOKEN', DEFAULT_TOKEN)
        try:
            self.min_interval = float(os.environ.get('KLINE_BRIDGE_INTERVAL', DEFAULT_MIN_INTERVAL))
        except Exception:
            self.min_interval = DEFAULT_MIN_INTERVAL
        try:
            self.task_timeout = float(os.environ.get('KLINE_BRIDGE_TASK_TIMEOUT', DEFAULT_TASK_TIMEOUT))
        except Exception:
            self.task_timeout = DEFAULT_TASK_TIMEOUT
        self.max_attempts = DEFAULT_MAX_ATTEMPTS
        self._lock = threading.RLock()
        self._tasks = {}            # task_id -> task dict
        self._task_key_to_id = {}   # key -> task_id
        self._last_dispatch = 0.0

    # ------------------------------------------------------------------
    # 任务队列（PythonGO 策略轮询 / 回传）
    # ------------------------------------------------------------------
    def check_token(self, token):
        return _clean(token) == self.token

    def _ensure_task(self, kind, key, exchange, instrument_id, style, start_dt, end_dt, retry=False):
        with self._lock:
            tid = self._task_key_to_id.get(key)
            if tid:
                task = self._tasks.get(tid)
                if task is not None:
                    if retry and task.get('status') == 'failed':
                        task['status'] = 'pending'
                        task['attempts'] = 0
                        task['error'] = None
                        task['next_run_at'] = 0.0
                        task['updated_at'] = time.time()
                    if task.get('status') in ('pending', 'running', 'failed'):
                        return task
                    # 已完成但缓存缺失（例如缓存文件被删除）：重新建任务
                    self._task_key_to_id.pop(key, None)
            now = time.time()
            task_id = uuid.uuid4().hex[:12]
            task = {
                'task_id': task_id,
                'key': key,
                'kind': kind,
                'exchange': exchange,
                'instrument_id': instrument_id,
                'style': style,
                'start_time': _fmt_dt(start_dt),
                'end_time': _fmt_dt(end_dt),
                'status': 'pending',
                'attempts': 0,
                'error': None,
                'created_at': now,
                'updated_at': now,
                'dispatched_at': None,
                'next_run_at': 0.0,
            }
            self._tasks[task_id] = task
            self._task_key_to_id[key] = task_id
            return task

    def _get_task_by_key(self, key):
        with self._lock:
            tid = self._task_key_to_id.get(key)
            return self._tasks.get(tid) if tid else None

    def next_task(self):
        """策略调用：领取一条待执行任务（后端统一限流）。"""
        now = time.time()
        with self._lock:
            # 回收超时未回传的任务
            for task in self._tasks.values():
                if task.get('status') == 'running' and (now - (task.get('dispatched_at') or 0)) > self.task_timeout:
                    task['status'] = 'pending'
                    task['error'] = '任务执行超时，已重新排队'
                    task['next_run_at'] = now
                    task['updated_at'] = now
            if (now - self._last_dispatch) < self.min_interval:
                return None
            candidates = [
                t for t in self._tasks.values()
                if t.get('status') == 'pending' and (t.get('next_run_at') or 0) <= now
            ]
            if not candidates:
                return None
            candidates.sort(key=lambda t: (t.get('created_at') or 0, t.get('task_id')))
            task = candidates[0]
            task['status'] = 'running'
            task['dispatched_at'] = now
            task['updated_at'] = now
            self._last_dispatch = now
            return {
                'task_id': task['task_id'],
                'kind': task['kind'],
                'exchange': task['exchange'],
                'instrument_id': task['instrument_id'],
                'style': task['style'],
                'start_time': task['start_time'],
                'end_time': task['end_time'],
            }

    def submit_result(self, payload):
        if not isinstance(payload, dict):
            raise ValueError('请求体格式错误')
        task_id = _clean(payload.get('task_id'))
        if not task_id:
            raise ValueError('缺少 task_id')
        with self._lock:
            task = self._tasks.get(task_id)
            if task is None:
                raise ValueError('任务不存在或已过期')
            if task.get('status') == 'done':
                return {'task_id': task_id, 'status': 'done', 'already': True}
            ok = bool(payload.get('ok'))
            if ok:
                bars = self._normalize_bars(payload.get('bars') or [])
                try:
                    self._store_bars(task, bars)
                except Exception as e:
                    task['status'] = 'pending'
                    task['attempts'] = task.get('attempts', 0) + 1
                    task['error'] = f'缓存写入失败: {e}'
                    task['next_run_at'] = time.time() + 1.0
                    task['updated_at'] = time.time()
                    return {'task_id': task_id, 'status': task['status'], 'error': task['error']}
                task['status'] = 'done'
                task['error'] = None
                task['bar_count'] = len(bars)
                task['updated_at'] = time.time()
            else:
                task['attempts'] = task.get('attempts', 0) + 1
                task['error'] = _clean(payload.get('error'))[:500] or '未知错误'
                if task['attempts'] >= self.max_attempts:
                    task['status'] = 'failed'
                else:
                    task['status'] = 'pending'
                    task['next_run_at'] = time.time() + min(10.0, 2.0 ** task['attempts'])
                task['updated_at'] = time.time()
            return {'task_id': task_id, 'status': task['status'], 'error': task.get('error')}

    # ------------------------------------------------------------------
    # K 线标准化与缓存
    # ------------------------------------------------------------------
    def _normalize_bars(self, raw):
        if not isinstance(raw, list):
            return []
        by_dt = {}
        for b in raw:
            if not isinstance(b, dict):
                continue
            dt_raw = b.get('datetime') or b.get('time') or b.get('date') or b.get('dt')
            dt = _to_datetime(dt_raw)
            if dt is None:
                continue
            item = {
                'datetime': dt.strftime('%Y-%m-%d %H:%M:%S'),
                'date': dt.strftime('%Y-%m-%d'),
                'open': _num(b.get('open', b.get('Open'))),
                'high': _num(b.get('high', b.get('High'))),
                'low': _num(b.get('low', b.get('Low'))),
                'close': _num(b.get('close', b.get('Close'))),
                'volume': _num(b.get('volume', b.get('vol', b.get('Volume')))),
                'open_interest': _num(b.get('open_interest', b.get('openInterest', b.get('hold')))),
            }
            by_dt[item['datetime']] = item
        return [by_dt[k] for k in sorted(by_dt.keys())]

    def _daily_path(self, exchange, instrument_id):
        return os.path.join(self.daily_dir, f"{_safe_name(exchange)}_{_safe_name(instrument_id)}.json")

    def _minute_path(self, exchange, instrument_id, day_iso):
        return os.path.join(self.minute_dir, f"{_safe_name(exchange)}_{_safe_name(instrument_id)}_{day_iso.replace('-', '')}.json")

    def _load_daily_cache(self, exchange, instrument_id):
        path = self._daily_path(exchange, instrument_id)
        try:
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, dict):
                data.setdefault('bars', [])
                data.setdefault('ranges', [])
                return data
        except Exception:
            pass
        return {'exchange': exchange, 'instrument_id': instrument_id, 'bars': [], 'ranges': []}

    def _daily_range_covered(self, exchange, instrument_id, start_date, end_date):
        cache = self._load_daily_cache(exchange, instrument_id)
        s = start_date.isoformat() if isinstance(start_date, date) else str(start_date)
        e = end_date.isoformat() if isinstance(end_date, date) else str(end_date)
        for r in cache.get('ranges') or []:
            if len(r) >= 2 and r[0] <= s and r[1] >= e:
                return True
        return False

    def _load_minute_cache(self, exchange, instrument_id, day_iso):
        path = self._minute_path(exchange, instrument_id, day_iso)
        try:
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, dict):
                data.setdefault('bars', [])
                return data
        except Exception:
            pass
        return None

    def _minute_covered(self, exchange, instrument_id, day_iso):
        return self._load_minute_cache(exchange, instrument_id, day_iso) is not None

    def _store_bars(self, task, bars):
        exchange = task['exchange']
        instrument_id = task['instrument_id']
        if task['kind'] == 'daily':
            os.makedirs(self.daily_dir, exist_ok=True)
            cache = self._load_daily_cache(exchange, instrument_id)
            merged = {b['datetime']: b for b in cache.get('bars') or []}
            for b in bars:
                merged[b['datetime']] = b
            cache['bars'] = [merged[k] for k in sorted(merged.keys())]
            r_start = task['start_time'][:10]
            r_end = task['end_time'][:10]
            ranges = [r for r in (cache.get('ranges') or []) if isinstance(r, list) and len(r) >= 2]
            # 合并相邻/重叠范围
            ranges.append([r_start, r_end])
            ranges.sort(key=lambda r: r[0])
            merged_ranges = []
            for r in ranges:
                if merged_ranges and r[0] <= merged_ranges[-1][1]:
                    if r[1] > merged_ranges[-1][1]:
                        merged_ranges[-1][1] = r[1]
                else:
                    merged_ranges.append([r[0], r[1]])
            cache['ranges'] = merged_ranges
            cache['exchange'] = exchange
            cache['instrument_id'] = instrument_id
            cache['updated_at'] = time.strftime('%Y-%m-%d %H:%M:%S')
            with open(self._daily_path(exchange, instrument_id), 'w', encoding='utf-8') as f:
                json.dump(cache, f, ensure_ascii=False, separators=(',', ':'))
        else:
            os.makedirs(self.minute_dir, exist_ok=True)
            day_iso = task['start_time'][:10]
            cache = self._load_minute_cache(exchange, instrument_id, day_iso) or {
                'exchange': exchange, 'instrument_id': instrument_id, 'date': day_iso, 'bars': []
            }
            merged = {b['datetime']: b for b in cache.get('bars') or []}
            for b in bars:
                merged[b['datetime']] = b
            cache['bars'] = [merged[k] for k in sorted(merged.keys())]
            cache['exchange'] = exchange
            cache['instrument_id'] = instrument_id
            cache['date'] = day_iso
            cache['covered'] = True
            cache['updated_at'] = time.strftime('%Y-%m-%d %H:%M:%S')
            with open(self._minute_path(exchange, instrument_id, day_iso), 'w', encoding='utf-8') as f:
                json.dump(cache, f, ensure_ascii=False, separators=(',', ':'))

    # ------------------------------------------------------------------
    # 回合 → 标的合约 / 动作
    # ------------------------------------------------------------------
    def _derive_underlying(self, episode):
        trades = episode.get('trades') or []
        if not trades:
            raise ValueError('该回合无成交记录')
        exchange = ''
        for t in trades:
            raw = t.get('exchange')
            if raw:
                exchange = _exchange_code(raw)
                break
        if not exchange:
            raise ValueError('缺少标的交易所信息，无法拉取K线')
        product = _clean(episode.get('product')).upper()
        month = ''
        for t in trades:
            if t.get('month'):
                month = _clean(t['month'])
                break
        underlying = _clean(episode.get('underlying')).upper()
        if not month:
            m = re.search(r'(\d+)$', underlying)
            month = m.group(1) if m else ''
        if not product:
            m = re.match(r'^([A-Za-z]+)', underlying)
            product = m.group(1).upper() if m else ''
        if not product or not month:
            raise ValueError('无法识别标的期货合约代码')
        raw_code = product + month
        if exchange == 'CZCE':
            instrument_id = raw_code.upper()
        elif exchange in ('SHFE', 'DCE', 'INE', 'GFEX'):
            instrument_id = raw_code.lower()
        elif exchange == 'CFFEX':
            instrument_id = raw_code.upper()
        else:
            # 未知交易所时保留数据中的标的写法
            instrument_id = _clean(episode.get('underlying')) or raw_code
        return exchange, instrument_id, underlying or raw_code

    def _trade_actual_dt(self, t):
        dt = t.get('datetime')
        if isinstance(dt, datetime):
            return dt
        parsed = _to_datetime(dt)
        if parsed is not None:
            return parsed
        d = _to_date(t.get('date'))
        tm = _clean(t.get('time'))
        if d is None:
            return None
        if tm:
            for fmt in ('%H:%M:%S', '%H:%M'):
                try:
                    tt = datetime.strptime(tm, fmt).time()
                    return datetime(d.year, d.month, d.day, tt.hour, tt.minute, tt.second)
                except Exception:
                    pass
        return datetime(d.year, d.month, d.day)

    def _episode_actions(self, ep, episode_id=None):
        trades = list(ep.get('trades') or [])
        trades.sort(key=lambda t: (t.get('datetime') or datetime.combine(t['date'], dt_time.min), t.get('seq') or 0))
        actions = []
        for t in trades:
            trade_date = _to_date(t.get('date'))
            actual_dt = self._trade_actual_dt(t)
            if trade_date is None or actual_dt is None:
                continue
            display_dt = t.get('display_datetime')
            if isinstance(display_dt, datetime):
                display_txt = display_dt.strftime('%Y-%m-%d %H:%M:%S')
            else:
                display_txt = f"{trade_date.isoformat()} {t.get('time') or ''}".strip()
            actions.append({
                'trade': t,
                'episode_id': ep.get('id'),
                'episode_underlying': ep.get('underlying'),
                'trade_date': trade_date,
                'actual_dt': actual_dt,
                'display_dt': display_txt,
            })
        return actions

    def _episode_id_of(self, ep, fallback_idx=None):
        return ep.get('id')

    # ------------------------------------------------------------------
    # 日线窗口选择
    # ------------------------------------------------------------------
    def _select_daily_window(self, bars, anchor_dates):
        """根据动作/结束日所在日线索引，选出展示窗口 [start_idx, end_idx)。"""
        if not bars:
            return 0, 0, 'empty'
        dates = [b.get('date') for b in bars]
        idxs = []
        for d in anchor_dates:
            if d is None:
                continue
            ds = d.isoformat() if isinstance(d, date) else str(d)
            if ds in dates:
                idxs.append(dates.index(ds))
            else:
                pos = bisect.bisect_left(dates, ds)
                if pos <= 0:
                    idxs.append(0)
                elif pos >= len(dates):
                    idxs.append(len(dates) - 1)
                else:
                    left = pos - 1
                    right = pos
                    dl = abs((_to_date(dates[left]) - _to_date(ds)).days) if _to_date(dates[left]) else 10**6
                    dr = abs((_to_date(dates[right]) - _to_date(ds)).days) if _to_date(dates[right]) else 10**6
                    idxs.append(left if dl <= dr else right)
        if not idxs:
            return 0, min(len(bars), CENTRAL_BARS), 'all_available'
        first_idx = min(idxs)
        last_idx = max(idxs)
        total = len(bars)
        if total <= CENTRAL_BARS:
            return 0, total, 'all_available'
        span = last_idx - first_idx
        if span <= CENTRAL_BARS - 1:
            pad = (CENTRAL_BARS - 1) - span
            start = first_idx - pad // 2
            start = min(start, first_idx)
            if start < 0:
                start = 0
            if start + CENTRAL_BARS - 1 < last_idx:
                start = last_idx - (CENTRAL_BARS - 1)
            if start + CENTRAL_BARS > total:
                start = total - CENTRAL_BARS
            if start < 0:
                start = 0
            return start, start + CENTRAL_BARS, 'centered_90'
        # 动作跨度超过 90 根：自动扩展，前后保留上下文
        start = max(0, first_idx - CONTEXT_BARS)
        end = min(total, last_idx + CONTEXT_BARS + 1)
        return start, end, 'expanded_to_cover_actions'

    def _find_window_indices(self, bars, dates, action):
        ds = action['trade_date'].isoformat()
        if ds in dates:
            return dates.index(ds)
        pos = bisect.bisect_left(dates, ds)
        if pos <= 0:
            return 0
        if pos >= len(dates):
            return len(dates) - 1
        left, right = pos - 1, pos
        dl = abs((_to_date(dates[left]) - action['trade_date']).days)
        dr = abs((_to_date(dates[right]) - action['trade_date']).days)
        return left if dl <= dr else right

    # ------------------------------------------------------------------
    # 1 分钟 K 线匹配
    # ------------------------------------------------------------------
    def _match_minute_price(self, exchange, instrument_id, action_dt):
        day_iso = action_dt.date().isoformat()
        cache = self._load_minute_cache(exchange, instrument_id, day_iso)
        if not cache:
            return None
        bars = cache.get('bars') or []
        if not bars:
            return None
        best = None
        best_diff = None
        for b in bars:
            bdt = _to_datetime(b.get('datetime'))
            if bdt is None:
                continue
            # 只使用目标自然日内的分钟线，避免误匹配到相邻日期
            if bdt.date().isoformat() != day_iso:
                continue
            diff = abs((bdt - action_dt).total_seconds())
            if best_diff is None or diff < best_diff:
                best_diff = diff
                best = b
        if best is None:
            return None
        # 超过 5 分钟仍无匹配时，认为分钟数据与成交时间不匹配，交给日线兜底
        if best_diff is not None and best_diff > 300:
            return None
        return {
            'datetime': best.get('datetime'),
            'close': _num(best.get('close')),
        }

    # ------------------------------------------------------------------
    # 标记聚合：同一回合、同开/平，30 分钟滚动窗口内合并为单腿或组合标记
    # - 单合约单方向：普通单腿标记（保留 Call/Put、买卖、开平编码）
    # - 多合约或多空重叠：合并为一个组合/价差标记（紫色六边形），悬停展开各腿
    # ------------------------------------------------------------------
    def _merge_markers(self, markers, gap_seconds=1800):
        if not markers:
            return []

        def make_cluster(group):
            group = sorted(group, key=lambda x: (x.get('actual_datetime') or '', x.get('index') or 0))
            last = group[-1]
            # 按 合约 + 买卖方向 归并各腿
            leg_map = {}
            leg_order = []
            for m in group:
                code = m.get('contract') or ''
                bs = m.get('bs')
                key = (code, bs)
                if key not in leg_map:
                    leg_map[key] = {
                        'contract': code,
                        'opt_type': m.get('opt_type') or '',
                        'bs': bs,
                        'open_close': m.get('open_close') or ('开仓' if m.get('is_open') else '平仓'),
                        'qty': 0.0,
                        'amount': 0.0,
                        'fee': 0.0,
                        'gross': 0.0,
                        'has_gross': False,
                    }
                    leg_order.append(key)
                leg = leg_map[key]
                if not leg.get('opt_type') and m.get('opt_type'):
                    leg['opt_type'] = m.get('opt_type')
                q = _num(m.get('qty'))
                leg['qty'] += q
                leg['amount'] += q * _num(m.get('option_price'))
                leg['fee'] += _num(m.get('fee'))
                if m.get('gross') is not None:
                    leg['gross'] += _num(m.get('gross'))
                    leg['has_gross'] = True
            legs = []
            for key in leg_order:
                leg = leg_map[key]
                qty = leg['qty']
                legs.append({
                    'contract': leg['contract'],
                    'opt_type': leg['opt_type'],
                    'bs': leg['bs'],
                    'open_close': leg['open_close'],
                    'qty': int(round(qty)) if abs(qty - round(qty)) < 1e-9 else round(qty, 4),
                    'option_price': round((leg['amount'] / qty) if abs(qty) > 1e-12 else 0.0, 6),
                    'fee': round(leg['fee'], 2),
                    'gross': round(leg['gross'], 2) if leg['has_gross'] else None,
                })

            qty_sum = sum(_num(l['qty']) for l in legs)
            fee_sum = sum(_num(l['fee']) for l in legs)
            gross_vals = [l.get('gross') for l in legs if l.get('gross') is not None]
            weighted_amount = sum(_num(l['qty']) * _num(l['option_price']) for l in legs)

            result = dict(last)
            result['qty'] = int(round(qty_sum)) if abs(qty_sum - round(qty_sum)) < 1e-9 else round(qty_sum, 4)
            result['option_price'] = round((weighted_amount / qty_sum) if abs(qty_sum) > 1e-12 else _num(last.get('option_price')), 6)
            result['merged_count'] = len(group)
            result['first_datetime'] = group[0].get('datetime')
            result['fee'] = round(fee_sum, 2)
            result['gross'] = round(sum(_num(v) for v in gross_vals), 2) if gross_vals else None
            result['datetime'] = last.get('datetime')
            result['actual_datetime'] = last.get('actual_datetime')
            result['bar_date'] = last.get('bar_date')
            result['underlying_price'] = last.get('underlying_price')
            result['minute_datetime'] = last.get('minute_datetime')
            result['price_source'] = last.get('price_source')
            result['is_expiry'] = any(bool(m.get('is_expiry')) for m in group)
            if result['is_expiry']:
                for m in reversed(group):
                    if m.get('expiry_method'):
                        result['expiry_method'] = m.get('expiry_method')
                        break

            if len(legs) <= 1:
                result['is_combo'] = False
                return result

            buy_qty = sum(_num(l['qty']) for l in legs if l['bs'] == '买')
            sell_qty = sum(_num(l['qty']) for l in legs if l['bs'] == '卖')
            overlap_qty = min(buy_qty, sell_qty)
            result['is_combo'] = True
            result['legs'] = legs
            result['legs_count'] = len(legs)
            result['combo_kind'] = 'spread' if overlap_qty > 1e-9 else 'multi_leg'
            result['overlap_qty'] = round(overlap_qty, 4)
            return result

        groups = defaultdict(list)
        for m in markers:
            groups[(m.get('episode_id'), bool(m.get('is_open')), bool(m.get('is_expiry')))].append(m)

        merged = []
        for arr in groups.values():
            arr.sort(key=lambda x: (x.get('actual_datetime') or '', x.get('index') or 0))
            cur = []
            window_start = None
            for m in arr:
                dt = _to_datetime(m.get('actual_datetime') or m.get('datetime'))
                if cur and dt is not None and window_start is not None and (dt - window_start).total_seconds() <= gap_seconds:
                    cur.append(m)
                else:
                    if cur:
                        merged.append(make_cluster(cur))
                    cur = [m]
                    window_start = dt
            if cur:
                merged.append(make_cluster(cur))
        merged.sort(key=lambda x: (x.get('actual_datetime') or '', x.get('index') or 0))
        for i, m in enumerate(merged):
            m['index'] = i
        return merged

    # ------------------------------------------------------------------
    # 行情图片 + 行情点评（K 线蜡烛点击弹窗）
    # ------------------------------------------------------------------
    def get_market_note(self, account, day, contract):
        d = _to_date(day)
        if d is None:
            raise ValueError('日期格式错误')
        date_dir = d.strftime('%Y.%m.%d')
        account = _clean(account) or 'default'
        account_dir = os.path.join(self.data_dir, account)
        if not os.path.isdir(account_dir):
            raise ValueError('账户不存在')
        contract = _clean(contract)
        if not contract:
            raise ValueError('缺少合约代码')
        folder = os.path.join(account_dir, date_dir)

        comment = ''
        comment_key = None
        comments_path = os.path.join(folder, 'market_comments.json')
        try:
            with open(comments_path, 'r', encoding='utf-8') as f:
                comments = json.load(f)
            if isinstance(comments, dict):
                if contract in comments:
                    comment_key = contract
                else:
                    for k in comments.keys():
                        if _clean(k).lower() == contract.lower():
                            comment_key = k
                            break
                if comment_key is not None:
                    val = comments.get(comment_key)
                    comment = val if isinstance(val, str) else ('' if val is None else str(val))
        except Exception:
            pass

        images = []
        img_dir = os.path.join(folder, 'market_images')
        if os.path.isdir(img_dir):
            bases = {contract}
            if comment_key:
                bases.add(comment_key)
            patterns = [
                re.compile(rf'^{re.escape(base)}(?:\((\d+)\))?_{re.escape(date_dir)}\.(png|jpg|jpeg|gif)$', re.I)
                for base in bases
            ]
            matched = []
            try:
                for fn in os.listdir(img_dir):
                    for pat in patterns:
                        m = pat.match(fn)
                        if m:
                            matched.append((int(m.group(1)) if m.group(1) else 0, fn))
                            break
            except Exception:
                matched = []
            matched.sort(key=lambda x: (x[0], x[1]))
            for _, fn in matched:
                images.append({
                    'filename': fn,
                    'url': f"/market_image_file/{quote(date_dir)}/{quote(fn)}?account={quote(account)}",
                })
        return {
            'date': d.isoformat(),
            'date_dir': date_dir,
            'contract': contract,
            'comment_key': comment_key,
            'comment': comment,
            'images': images,
        }

    # ------------------------------------------------------------------
    # 对外主接口：回合 K 线联动
    # ------------------------------------------------------------------
    def get_episode_kline(self, account, source, episode_id, scope='window', retry=False):
        src = 'report' if _clean(source).lower() in ('report', 'software', 'datajs', 'export') else 'csv'
        if src != 'csv':
            return {
                'status': 'unsupported',
                'message': '当前数据源（交易软件导出）成交记录没有具体成交时间，暂不支持 K 线联动，请切换到 CSV 数据源。',
            }
        try:
            eid = int(episode_id)
        except Exception:
            raise ValueError('回合 ID 无效')
        history, _ = self.analysis_service._get_history(account, src)
        episodes = history.get('episodes') or []
        episode = None
        for e in episodes:
            if e.get('id') == eid:
                episode = e
                break
        if episode is None:
            raise ValueError('回合不存在')
        if scope not in ('episode', 'window', 'all'):
            scope = 'window'
        exchange, instrument_id, underlying = self._derive_underlying(episode)
        current_actions = self._episode_actions(episode)
        if not current_actions:
            return {'status': 'empty', 'message': '该回合无成交记录，无法绘制 K 线。'}
        same_episodes = [
            e for e in episodes
            if e.get('id') != eid and _clean(e.get('underlying')).upper() == _clean(episode.get('underlying')).upper()
            and e.get('market') == 'commodity' and (e.get('trades') or [])
        ]
        return self._build_episode_kline(
            account=account, episode=episode, episodes=episodes, same_episodes=same_episodes,
            current_actions=current_actions, scope=scope, retry=bool(retry),
            exchange=exchange, instrument_id=instrument_id, underlying=underlying,
            source=src, position_greeks_by_date=history.get('position_greeks_by_date') or {},
        )

    def _build_episode_kline(self, account, episode, episodes, same_episodes, current_actions,
                             scope, retry, exchange, instrument_id, underlying, source,
                             position_greeks_by_date=None):
        eid = episode.get('id')
        # 基础参与回合：all 包含同标的所有回合；其余先只含当前回合
        base_episodes = [episode] + (same_episodes if scope == 'all' else [])
        base_actions = []
        for ep in base_episodes:
            base_actions.extend(self._episode_actions(ep))

        def anchor_dates_of(actions, eps):
            ds = {a['trade_date'] for a in actions}
            for ep in eps:
                ed = _to_date(ep.get('end_date'))
                if ed is not None:
                    ds.add(ed)
            return ds

        anchor_dates = anchor_dates_of(base_actions, base_episodes)
        action_dates = sorted({a['trade_date'] for a in base_actions})
        first_action_date = min(action_dates)
        last_anchor_date = max(anchor_dates) if anchor_dates else max(action_dates)
        daily_start = first_action_date - timedelta(days=110)
        daily_end = last_anchor_date + timedelta(days=70)
        today = date.today()
        if daily_end > today:
            daily_end = today
        if daily_end < daily_start:
            daily_end = daily_start
        daily_key = f"daily|{exchange}|{instrument_id}|D1|{daily_start.isoformat()}|{daily_end.isoformat()}"
        daily_task = None
        daily_ready = self._daily_range_covered(exchange, instrument_id, daily_start, daily_end)
        if not daily_ready:
            daily_task = self._ensure_task(
                'daily', daily_key, exchange, instrument_id, 'D1',
                datetime.combine(daily_start, dt_time.min),
                datetime.combine(daily_end, dt_time(23, 59, 59)),
                retry=retry,
            )

        # 当前基础动作需要的分钟线日期
        def minute_key(day_iso):
            return f"minute|{exchange}|{instrument_id}|{day_iso}"

        def ensure_minute_dates(actions):
            keys = []
            for a in actions:
                day_iso = a['actual_dt'].date().isoformat()
                key = minute_key(day_iso)
                keys.append(key)
                if not self._minute_covered(exchange, instrument_id, day_iso):
                    self._ensure_task(
                        'minute', key, exchange, instrument_id, 'M1',
                        datetime.combine(a['actual_dt'].date(), dt_time.min),
                        datetime.combine(a['actual_dt'].date(), dt_time(23, 59, 59)),
                        retry=retry,
                    )
            return keys

        base_minute_keys = ensure_minute_dates(base_actions)
        required_keys = []
        if not self._daily_range_covered(exchange, instrument_id, daily_start, daily_end):
            required_keys.append(daily_key)
        for k in base_minute_keys:
            day_iso = k.split('|')[-1]
            if not self._minute_covered(exchange, instrument_id, day_iso):
                required_keys.append(k)

        def failed_message(keys):
            for k in keys:
                task = self._get_task_by_key(k)
                if task and task.get('status') == 'failed':
                    return f"K线数据拉取失败：{task.get('error') or '未知错误'}（可点击重试）"
            return None

        def pending_response(keys, extra=None):
            # 去重并计算进度
            uniq = list(dict.fromkeys(keys))
            with self._lock:
                failed = failed_message(uniq)
            if failed:
                return {'status': 'error', 'message': failed, 'retryable': True,
                        'exchange': exchange, 'instrument_id': instrument_id, 'underlying': underlying}
            done = 0
            for k in uniq:
                task = self._get_task_by_key(k)
                if task and task.get('status') == 'done':
                    done += 1
            resp = {
                'status': 'pending',
                'message': '正在通过 PythonGO 拉取标的K线，请稍候…',
                'progress': {'done': done, 'total': len(uniq)},
                'exchange': exchange,
                'instrument_id': instrument_id,
                'underlying': underlying,
                'scope': scope,
            }
            if extra:
                resp.update(extra)
            return resp

        if required_keys:
            return pending_response(required_keys)

        # 日线与当前基础动作分钟线已齐
        if not self._daily_range_covered(exchange, instrument_id, daily_start, daily_end):
            return pending_response([daily_key])
        daily_cache = self._load_daily_cache(exchange, instrument_id)
        all_bars = self._normalize_bars(daily_cache.get('bars') or [])
        if not all_bars:
            return {
                'status': 'error',
                'message': '未获取到标的合约日线数据，请确认合约已上市或稍后重试。',
                'retryable': True,
                'exchange': exchange,
                'instrument_id': instrument_id,
                'underlying': underlying,
            }
        dates = [b['date'] for b in all_bars]

        # 先用当前回合确定日线窗口（window 模式据此决定窗口内的其他回合）
        current_anchor_dates = anchor_dates_of(current_actions, [episode])
        win_start, win_end, win_mode = self._select_daily_window(all_bars, current_anchor_dates)
        window_bars = all_bars[win_start:win_end]
        window_dates = [b['date'] for b in window_bars]

        final_actions = list(base_actions)
        if scope == 'window':
            extra_actions = []
            for ep in same_episodes:
                for a in self._episode_actions(ep):
                    if a['trade_date'].isoformat() in window_dates:
                        extra_actions.append(a)
            if extra_actions:
                final_actions.extend(extra_actions)
                extra_keys = ensure_minute_dates(extra_actions)
                extra_required = []
                for k in extra_keys:
                    day_iso = k.split('|')[-1]
                    if not self._minute_covered(exchange, instrument_id, day_iso):
                        extra_required.append(k)
                if extra_required:
                    return pending_response(required_keys + extra_required)

        # 全部动作的分钟线必须齐全
        missing_min_keys = []
        for a in final_actions:
            day_iso = a['actual_dt'].date().isoformat()
            if not self._minute_covered(exchange, instrument_id, day_iso):
                missing_min_keys.append(minute_key(day_iso))
        if missing_min_keys:
            return pending_response(missing_min_keys)

        # 按最终所有动作重新选择窗口（all 模式会覆盖全部回合）
        if scope == 'all':
            all_actions_dates = anchor_dates_of(final_actions, base_episodes)
            win_start, win_end, win_mode = self._select_daily_window(all_bars, all_actions_dates)
            window_bars = all_bars[win_start:win_end]
            window_dates = [b['date'] for b in window_bars]
        else:
            # window / episode 模式：窗口已按当前回合确定
            window_bars = all_bars[win_start:win_end]
            window_dates = [b['date'] for b in window_bars]
            if scope == 'window':
                # 过滤仍不在窗口内的其他回合动作（一般不会发生）
                final_actions = [a for a in final_actions if a['trade_date'].isoformat() in window_dates]

        bar_date_to_idx = {b['date']: i for i, b in enumerate(window_bars)}
        # 窗口内所有日期的索引（用于就近映射）
        sorted_win_dates = [b['date'] for b in window_bars]

        def nearest_window_idx(d):
            ds = d.isoformat() if isinstance(d, date) else str(d)
            if ds in bar_date_to_idx:
                return bar_date_to_idx[ds]
            pos = bisect.bisect_left(sorted_win_dates, ds)
            if pos <= 0:
                return 0
            if pos >= len(sorted_win_dates):
                return len(sorted_win_dates) - 1
            left, right = pos - 1, pos
            dl = abs((_to_date(sorted_win_dates[left]) - d).days)
            dr = abs((_to_date(sorted_win_dates[right]) - d).days)
            return left if dl <= dr else right

        markers = []
        for idx, a in enumerate(final_actions):
            t = a['trade']
            try:
                w_idx = nearest_window_idx(a['trade_date'])
            except Exception:
                w_idx = 0
            bar_date = window_bars[w_idx]['date'] if window_bars else a['trade_date'].isoformat()
            minute_match = self._match_minute_price(exchange, instrument_id, a['actual_dt'])
            if minute_match is not None:
                price = minute_match['close']
                price_source = '1m'
                minute_time = minute_match['datetime']
            else:
                price = _num(window_bars[w_idx].get('close')) if window_bars else 0.0
                price_source = 'daily_close'
                minute_time = None
            markers.append({
                'index': idx,
                'episode_id': a['episode_id'],
                'is_current': a['episode_id'] == eid,
                'datetime': a['display_dt'],
                'actual_datetime': _fmt_dt(a['actual_dt']),
                'time': t.get('time') or '',
                'trade_date': a['trade_date'].isoformat(),
                'bar_date': bar_date,
                'contract': t.get('code'),
                'opt_type': t.get('opt_type'),
                'open_close': t.get('open_close'),
                'is_open': bool(t.get('is_open')),
                'bs': t.get('bs'),
                'qty': t.get('qty'),
                'option_price': round(_num(t.get('price')), 6),
                'underlying_price': round(_num(price), 6),
                'price_source': price_source,
                'minute_datetime': minute_time,
                'gross': round(_num(t.get('gross')), 2) if t.get('gross') is not None else None,
                'fee': round(_num(t.get('fee')), 2),
                'exchange': exchange,
                'instrument_id': instrument_id,
            })

        trade_marker_count = len(markers)
        expiry_marker_count = 0
        # 到期 / 行权 / 放弃：没有平仓成交记录，但剩余期权持仓在到期日消失；
        # 为完整展示进出场，补充合成到期平仓腿标记（金额仍以回合 expiry_pnl 为准）。
        expiry_episodes = list(base_episodes)
        if scope == 'window':
            seen_ep_ids = {ep.get('id') for ep in expiry_episodes}
            for ep in same_episodes:
                if ep.get('id') not in seen_ep_ids:
                    expiry_episodes.append(ep)
                    seen_ep_ids.add(ep.get('id'))
        for ep in expiry_episodes:
            ep_id = ep.get('id')
            for ev in ep.get('expiry_events') or []:
                exp_date = _to_date(ev.get('date')) or _to_date(ep.get('end_date'))
                if exp_date is None:
                    continue
                # 到期日对齐到可用日线，价格取该日日线收盘价
                if ep_id != eid and scope == 'window' and exp_date.isoformat() not in window_dates:
                    continue
                try:
                    w_idx = nearest_window_idx(exp_date)
                except Exception:
                    w_idx = 0
                bar_date = window_bars[w_idx]['date'] if window_bars else exp_date.isoformat()
                daily_price = _num(window_bars[w_idx].get('close')) if window_bars else 0.0
                for leg in ev.get('legs') or []:
                    code = _clean(leg.get('code') or leg.get('contract'))
                    qty = _num(leg.get('qty') or leg.get('vol'))
                    if not code or qty <= 0:
                        continue
                    info = parse_contract(code)
                    opt_type = _clean(leg.get('opt_type') or info.get('opt_type')).upper()
                    pos_side = _clean(leg.get('side'))
                    close_bs = '卖' if pos_side == '买' else ('买' if pos_side == '卖' else '')
                    latest = leg.get('latest')
                    if latest is None:
                        latest = leg.get('float_pnl')
                    markers.append({
                        'index': len(markers),
                        'episode_id': ep_id,
                        'is_current': ep_id == eid,
                        'datetime': f"{bar_date} 到期",
                        'actual_datetime': f"{bar_date} 15:00:00",
                        'time': '',
                        'trade_date': bar_date,
                        'bar_date': bar_date,
                        'contract': code,
                        'opt_type': opt_type,
                        'open_close': '到期',
                        'is_open': False,
                        'is_expiry': True,
                        'expiry_method': ev.get('method') or '到期结算',
                        'bs': close_bs,
                        'qty': int(round(qty)) if abs(qty - round(qty)) < 1e-9 else qty,
                        'option_price': round(_num(leg.get('latest')), 6),
                        'underlying_price': round(daily_price, 6),
                        'price_source': 'daily_close',
                        'minute_datetime': None,
                        'gross': round(_num(leg.get('float_pnl')), 2) if leg.get('float_pnl') is not None else None,
                        'fee': 0.0,
                        'exchange': exchange,
                        'instrument_id': instrument_id,
                    })
                    expiry_marker_count += 1

        note_counts = defaultdict(int)
        for t in episode.get('trades') or []:
            nk = _market_note_key_from_code(t.get('code'))
            if nk:
                note_counts[nk] += 1
        note_contract = max(note_counts.items(), key=lambda kv: (kv[1], kv[0]))[0] if note_counts else instrument_id

        other_episode_ids = sorted({m['episode_id'] for m in markers if not m['is_current']})
        all_episode_ids = sorted({m['episode_id'] for m in markers})
        raw_marker_count = trade_marker_count

        # Delta 现金序列：从每日持仓敏感度 CSV 的 $Delta 得到每个 (合约, 持仓方向) 每手 Delta Cash
        delta_series = defaultdict(list)
        for d, greeks in (position_greeks_by_date or {}).items():
            if not isinstance(greeks, dict):
                continue
            for gkey, rec in greeks.items():
                if not isinstance(rec, dict):
                    continue
                per = rec.get('per_lot')
                if per is None:
                    qty = rec.get('qty')
                    per = (rec.get('d_delta', 0.0) / qty) if qty else None
                if per is not None:
                    delta_series[gkey].append((d, float(per)))
        for k in delta_series:
            delta_series[k].sort(key=lambda x: x[0])

        def _per_lot_delta(code, side, day):
            arr = delta_series.get((code, side))
            if not arr:
                return None
            for d, per in arr:
                if d == day:
                    return per
            # 取最接近该交易日的敏感度快照（同距离优先取之前日期）
            return min(arr, key=lambda x: (abs((x[0] - day).days), 0 if x[0] <= day else 1))[1]

        def _delta_cash(pos_map, day):
            if not pos_map:
                return 0.0
            total = 0.0
            found = False
            for (code, side), qty in pos_map.items():
                if qty <= 1e-9:
                    continue
                per = _per_lot_delta(code, side, day)
                if per is None:
                    continue
                total += qty * per
                found = True
            return total if found else None

        # 波段视角：当前回合按日汇总净开平仓、累计持仓与 Delta Cash 变化
        day_agg = defaultdict(list)
        for m in markers:
            if m.get('is_current'):
                day_key = m.get('trade_date') or m.get('bar_date')
                if day_key:
                    day_agg[day_key].append(m)
        daily_flows = []
        summary_events = []
        cum_qty = 0.0
        pos_ledger = defaultdict(float)  # (code, side) -> qty
        for day in sorted(day_agg.keys()):
            ms = sorted(day_agg[day], key=lambda m: (m.get('actual_datetime') or '', m.get('index') or 0))
            day_date = _to_date(day)
            pos_before = {k: v for k, v in pos_ledger.items() if v > 1e-9}
            lots_before = sum(pos_before.values())
            delta_before = _delta_cash(pos_before, day_date)
            open_qty = sum(_num(m.get('qty')) for m in ms if m.get('is_open'))
            close_qty = sum(_num(m.get('qty')) for m in ms if not m.get('is_open'))
            expiry_qty = sum(_num(m.get('qty')) for m in ms if m.get('is_expiry'))
            net_qty = open_qty - close_qty
            for m in ms:
                code = m.get('contract')
                if not code:
                    continue
                qty = _num(m.get('qty'))
                if qty <= 0:
                    continue
                if m.get('is_open'):
                    side = m.get('bs')
                    if side in ('买', '卖'):
                        pos_ledger[(code, side)] += qty
                else:
                    close_side = m.get('bs')
                    open_side = '买' if close_side == '卖' else '卖'
                    key = (code, open_side)
                    pos_ledger[key] = max(0.0, pos_ledger.get(key, 0.0) - qty)
                    if pos_ledger[key] <= 1e-9:
                        pos_ledger.pop(key, None)
            pos_after = {k: v for k, v in pos_ledger.items() if v > 1e-9}
            lots_after = sum(pos_after.values())
            delta_after = _delta_cash(pos_after, day_date)
            delta_change = (delta_after - delta_before) if (delta_before is not None and delta_after is not None) else None

            if net_qty > 1e-9:
                dir_ms = [m for m in ms if m.get('is_open')]
            elif net_qty < -1e-9:
                dir_ms = [m for m in ms if not m.get('is_open')]
            else:
                dir_ms = ms
            if not dir_ms:
                dir_ms = ms
            dir_ms_sorted = sorted(dir_ms, key=lambda m: (m.get('actual_datetime') or '', m.get('index') or 0))
            qty_for_px = sum(_num(m.get('qty')) for m in dir_ms)
            px = (sum(_num(m.get('qty')) * _num(m.get('underlying_price')) for m in dir_ms) / qty_for_px) if qty_for_px > 1e-12 else _num(dir_ms_sorted[-1].get('underlying_price'))
            last_m = dir_ms_sorted[-1]
            before = cum_qty
            after = cum_qty + net_qty
            delta_fields = {
                'delta_before': round(delta_before, 2) if delta_before is not None else None,
                'delta_after': round(delta_after, 2) if delta_after is not None else None,
                'delta_change': round(delta_change, 2) if delta_change is not None else None,
            }
            daily_flows.append({
                'date': day,
                'open_qty': round(open_qty, 4),
                'close_qty': round(close_qty, 4),
                'expiry_qty': round(expiry_qty, 4),
                'net_qty': round(net_qty, 4),
                'cum_qty': round(after, 4),
                'underlying_price': round(px, 6),
                **delta_fields,
            })
            if abs(net_qty) > 1e-9:
                # 建仓/清仓按期权持仓从无到有/从有到无；其余加/减仓按 Delta Cash 绝对值变化判断：
                # 做空时负 Delta Cash 变大 = 加仓，负 Delta Cash 变小（绝对值下降）= 减仓；做多反之。
                if lots_before <= 1e-9 and lots_after > 1e-9:
                    kind = 'open'
                elif lots_before > 1e-9 and lots_after <= 1e-9:
                    kind = 'close'
                elif delta_before is not None and delta_after is not None:
                    abs_b, abs_a = abs(delta_before), abs(delta_after)
                    if abs_a > abs_b + 1.0:
                        kind = 'add'
                    elif abs_a < abs_b - 1.0:
                        kind = 'reduce'
                    else:
                        kind = 'add' if net_qty > 0 else 'reduce'
                else:
                    kind = 'add' if net_qty > 0 else 'reduce'
                summary_events.append({
                    'date': day,
                    'bar_date': last_m.get('bar_date') or day,
                    'kind': kind,
                    'qty': round(abs(net_qty), 4),
                    'net_qty': round(net_qty, 4),
                    'open_qty': round(open_qty, 4),
                    'close_qty': round(close_qty, 4),
                    'expiry_qty': round(expiry_qty, 4),
                    'position_before': round(before, 4),
                    'position_after': round(after, 4),
                    'underlying_price': round(px, 6),
                    'datetime': last_m.get('datetime'),
                    'first_datetime': sorted(ms, key=lambda m: (m.get('actual_datetime') or '', m.get('index') or 0))[0].get('datetime'),
                    'contracts_count': len({m.get('contract') for m in ms if m.get('contract')}),
                    'price_source': last_m.get('price_source'),
                    **delta_fields,
                })
            cum_qty = after

        markers = self._merge_markers(markers, gap_seconds=1800)
        return {
            'status': 'ok',
            'exchange': exchange,
            'instrument_id': instrument_id,
            'underlying': underlying,
            'note_contract': note_contract,
            'episode_id': eid,
            'scope': scope,
            'daily': window_bars,
            'markers': markers,
            'summary_events': summary_events,
            'daily_flows': daily_flows,
            'window': {
                'start_date': window_bars[0]['date'] if window_bars else None,
                'end_date': window_bars[-1]['date'] if window_bars else None,
                'bars': len(window_bars),
                'mode': win_mode,
                'available_bars': len(all_bars),
                'short_history': len(all_bars) < CENTRAL_BARS,
            },
            'episode_ids': all_episode_ids,
            'other_episode_ids': other_episode_ids,
            'marker_count': len(markers),
            'raw_marker_count': raw_marker_count,
            'expiry_marker_count': expiry_marker_count,
        }

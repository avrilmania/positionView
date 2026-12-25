#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
账户分析服务

从 data/<账户>/<YYYY.MM.DD>/ 下的 CSV 文件聚合账户周度 / 月度 / 年度 / 自定义区间分析数据。
口径见 ACCOUNT_ANALYSIS_PLAN.md。
"""

import calendar
import csv
import json
import os
import re
import threading
import time
from collections import defaultdict, deque
from datetime import date, datetime, timedelta


ENCODINGS = ('utf-8-sig', 'gbk', 'gb18030', 'utf-8')
DATE_DIR_RE = re.compile(r'^(\d{4})\.(\d{2})\.(\d{2})$')

# 期权合约：兼容 SHFE/DCE/CZCE/CFFEX 等代码格式，例如：
# bu2701P4000, m2612-P-3100, a2701-MS-P-5100, OI703MSP9000, MO2612-C-6400
OPTION_HYPHEN_RE = re.compile(r'^([A-Za-z]+)(\d{3,4})(?:-?MS)?-([CP])-(\d+)$', re.I)
OPTION_COMPACT_RE = re.compile(r'^([A-Za-z]+)(\d{3,4})(?:-?MS)?-?([CP])-?(\d+)$', re.I)
FUTURES_RE = re.compile(r'^([A-Za-z]+)(\d{3,4})')

INDEX_PRODUCTS = {'IO', 'MO', 'HO'}

# 仅在无法从持仓快照的 期权市值 / 最新价 / 总持仓 推算乘数时使用的兜底表
STATIC_MULTIPLIERS = {    'IO': 100, 'MO': 100, 'HO': 100,
    'CU': 5, 'AL': 5, 'ZN': 5, 'PB': 5, 'NI': 1, 'SN': 1, 'AU': 1000, 'AG': 15,
    'RB': 10, 'WR': 10, 'HC': 10, 'SS': 5, 'BU': 10, 'RU': 10, 'SP': 10, 'FU': 10,
    'SC': 1000, 'LU': 10, 'NR': 10, 'BC': 5, 'AO': 20, 'BR': 5, 'EC': 50,
    'M': 10, 'Y': 10, 'A': 10, 'B': 10, 'P': 10, 'C': 10, 'CS': 10, 'JD': 10,
    'RR': 10, 'LH': 16, 'I': 100, 'J': 100, 'JM': 60, 'PG': 20, 'PP': 5, 'L': 5,
    'V': 5, 'EG': 10, 'EB': 5, 'LG': 10, 'BZ': 5,
    'SR': 10, 'CF': 5, 'CY': 5, 'TA': 5, 'MA': 10, 'FG': 20, 'RM': 10, 'OI': 10,
    'SF': 5, 'SM': 5, 'UR': 20, 'SA': 20, 'CJ': 5, 'AP': 10, 'PK': 5, 'SH': 30,
    'PX': 5, 'PR': 5, 'SI': 5, 'LC': 1, 'PS': 1, 'PD': 1,
}


# ============================================================
# 通用工具
# ============================================================

def _clean(v):
    if v is None:
        return ''
    return str(v).strip()


def _num(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(',', '').replace('¥', '').replace('￥', '')
    if s in ('', '--', '-', 'N/A', 'n/a', 'None', 'null', 'nan'):
        return None
    neg = False
    if s.startswith('(') and s.endswith(')'):
        neg = True
        s = s[1:-1]
    try:
        val = float(s)
        return -val if neg else val
    except Exception:
        return None


def _get_val(row, *names):
    """兼容表头中空格差异的字段读取"""
    for name in names:
        if name in row:
            return row[name]
        norm_old = name.replace(' ', '').replace('（', '(').replace('）', ')')
        for k in row.keys():
            if k.replace(' ', '').replace('（', '(').replace('）', ')') == norm_old:
                return row[k]
    return None


def _read_csv(path):
    for enc in ENCODINGS:
        try:
            with open(path, 'r', encoding=enc, newline='') as f:
                reader = csv.DictReader(f)
                rows = []
                for raw in reader:
                    if raw is None:
                        continue
                    cleaned = {}
                    has_value = False
                    for k, v in raw.items():
                        if k is None:
                            continue
                        key = _clean(k)
                        if not key:
                            continue
                        val = v.strip() if isinstance(v, str) else v
                        cleaned[key] = val
                        if val not in (None, ''):
                            has_value = True
                    if has_value:
                        rows.append(cleaned)
                return rows
        except UnicodeDecodeError:
            continue
        except Exception:
            continue
    return []


def _parse_date_iso(s):
    if isinstance(s, date):
        return s
    s = _clean(s)
    if not s:
        return None
    s2 = s.replace('/', '-').replace('.', '-')
    for fmt in ('%Y-%m-%d', '%Y%m%d'):
        try:
            return datetime.strptime(s2, fmt).date()
        except Exception:
            pass
    return None


def _parse_expiry(raw):
    s = _clean(raw)
    if not s:
        return None
    if re.match(r'^\d{8}$', s):
        try:
            return datetime.strptime(s, '%Y%m%d').date()
        except Exception:
            return None
    d = _parse_date_iso(s)
    return d


def _fmt_dot(d):
    return d.strftime('%Y.%m.%d') if isinstance(d, date) else str(d)


def _fmt_md(d):
    return d.strftime('%m.%d') if isinstance(d, date) else str(d)


def _fmt_short_date(d, multi_year=False):
    if not isinstance(d, date):
        return str(d)
    return d.strftime('%y.%m.%d') if multi_year else d.strftime('%m.%d')


def _fmt_signed(v, digits=2):
    if v is None:
        return '—'
    sign = '+' if v > 0 else ('-' if v < 0 else '')
    return f"{sign}{abs(v):.{digits}f}"


def _fmt_money_cny(v, digits=0):
    if v is None:
        return '—'
    sign = '+' if v > 0 else ('-' if v < 0 else '')
    return f"{sign}¥{abs(v):,.{digits}f}"


def _fmt_axis(v):
    a = abs(v)
    if a >= 100000000:
        return f"{v / 100000000:.2f}亿"
    if a >= 10000:
        return f"{v / 10000:.1f}万"
    return f"{round(v):,.0f}"


def _round2(v):
    try:
        return round(float(v), 2)
    except Exception:
        return 0.0


def _extract_time(s):
    s = _clean(s)
    m = re.search(r'(\d{1,2}):(\d{2}):(\d{2})', s)
    if m:
        return f"{int(m.group(1)):02d}:{m.group(2)}:{m.group(3)}"
    m = re.search(r'(\d{1,2}):(\d{2})', s)
    if m:
        return f"{int(m.group(1)):02d}:{m.group(2)}:00"
    return '00:00:00'


def parse_contract(code):
    code = _clean(code)
    if not code:
        return {
            'code': '', 'is_option': False, 'product': '', 'month': '',
            'underlying': '', 'opt_type': '', 'strike': None
        }
    c = code.split('.')[0].strip()
    m = OPTION_HYPHEN_RE.match(c) or OPTION_COMPACT_RE.match(c)
    if m:
        prod = m.group(1).upper()
        month = m.group(2)
        opt_type = (m.group(3) or '').upper()
        strike = float(m.group(4))
        return {
            'code': code, 'is_option': True, 'product': prod, 'month': month,
            'underlying': prod + month, 'opt_type': opt_type, 'strike': strike
        }
    m2 = FUTURES_RE.match(c)
    if m2:
        prod = m2.group(1).upper()
        month = m2.group(2)
        return {
            'code': code, 'is_option': False, 'product': prod, 'month': month,
            'underlying': prod + month, 'opt_type': '', 'strike': None
        }
    m3 = re.match(r'^([A-Za-z]+)', c)
    prod = m3.group(1).upper() if m3 else re.sub(r'\d+$', '', c).upper() or c.upper()
    return {
        'code': code, 'is_option': False, 'product': prod, 'month': '',
        'underlying': prod, 'opt_type': '', 'strike': None
    }


def _market_of(exchange, product, is_option):
    ex = _clean(exchange).upper()
    if not is_option:
        return 'futures'
    if ex == 'CFFEX' or product in INDEX_PRODUCTS or '证券' in _clean(exchange) or ex in ('SSE', 'SZSE'):
        return 'index'
    return 'commodity'


def _find_csv_files(folder):
    found = {}
    try:
        names = sorted(os.listdir(folder))
    except Exception:
        return found
    for fn in names:
        if not fn.lower().endswith('.csv'):
            continue
        path = os.path.join(folder, fn)
        if '敏感度' in fn:
            found.setdefault('sensitivity', path)
        elif '已成交' in fn or '交易' in fn:
            found.setdefault('trade', path)
        elif ('实时持仓' in fn or '持仓' in fn) and '资金' not in fn:
            found.setdefault('position', path)
        elif '资金' in fn:
            found.setdefault('fund', path)
    return found


def _infer_multiplier(info, latest, qty, opt_mv):
    if not info.get('is_option'):
        return None
    if latest is not None and latest > 0 and qty and qty > 0 and opt_mv not in (None, 0):
        raw = abs(opt_mv) / (latest * qty)
        if raw > 0:
            r = round(raw)
            if r > 0 and abs(raw - r) <= max(0.03, 0.02 * r):
                return float(r)
            # 常见乘数允许 1 位小数
            r10 = round(raw * 10) / 10.0
            if abs(raw - r10) <= max(0.03, 0.02 * r10):
                return r10
    return None


def _parse_trades(rows, date_obj):
    trades = []
    parse_cache = {}
    for idx, r in enumerate(rows):
        qty = _num(_get_val(r, '成交数量'))
        if qty is None or qty <= 0:
            continue
        code = _clean(_get_val(r, '合约代码'))
        if not code:
            continue
        oc = _clean(_get_val(r, '开平'))
        if '平' in oc:
            is_open = False
        elif '开' in oc:
            is_open = True
        else:
            continue
        bs_raw = _clean(_get_val(r, '买卖'))
        if '买' in bs_raw:
            bs = '买'
        elif '卖' in bs_raw:
            bs = '卖'
        else:
            bs = bs_raw
        if bs not in ('买', '卖'):
            continue
        price = _num(_get_val(r, '成交均价'))
        if price is None:
            price = _num(_get_val(r, '报单价格'))
        if price is None:
            price = 0.0
        fee = _num(_get_val(r, '手续费'))
        if fee is None:
            fee = 0.0
        tick = _num(_get_val(r, '平仓盈亏(逐笔)', '平仓盈亏（逐笔）'))
        pos_pl = _num(_get_val(r, '平仓盈亏'))
        exchange = _clean(_get_val(r, '交易所')).upper()
        info = parse_cache.get(code)
        if info is None:
            info = parse_contract(code)
            parse_cache[code] = info
        # 成交时间(日) 中的日期可能是交易日，也可能是跨午夜后的自然日；
        # 统一以所在交易日文件夹 date_obj 作为交易日，并按
        # “夜盘（21:00-23:59）→ 跨午夜夜盘（00:00-02:59）→ 日盘（09:00-15:00）”
        # 排成交易日内真实发生顺序。
        full_dt = None
        raw_dt = _clean(_get_val(r, '成交时间(日)'))
        if raw_dt:
            m_dt = re.match(r'^(\d{4})(\d{2})(\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?', raw_dt)
            if m_dt:
                try:
                    full_dt = datetime(
                        int(m_dt.group(1)), int(m_dt.group(2)), int(m_dt.group(3)),
                        int(m_dt.group(4)), int(m_dt.group(5)), int(m_dt.group(6) or 0)
                    )
                except Exception:
                    full_dt = None
        if full_dt is None:
            ttime_fallback = _extract_time(
                _clean(_get_val(r, '成交时间')) or _clean(_get_val(r, '报单时间')) or raw_dt
            )
            hh, mm, ss = [int(x) for x in ttime_fallback.split(':')]
            full_dt = datetime(date_obj.year, date_obj.month, date_obj.day, hh, mm, ss)
        ttime = full_dt.strftime('%H:%M:%S')
        trade_date = date_obj
        hh = full_dt.hour
        if hh >= 18:
            # 夜盘盘初时间（21:00-23:59）实际发生在交易日 day session 之前，
            # 映射到前一自然日以便与上一交易日日盘、本交易日日盘保持正确先后顺序。
            sort_dt = datetime(date_obj.year, date_obj.month, date_obj.day, hh, full_dt.minute, full_dt.second) - timedelta(days=1)
        else:
            # 跨午夜夜盘（00:00-02:59）与日盘（09:00-15:00）同在交易日当天，按时间先后排序。
            sort_dt = datetime(date_obj.year, date_obj.month, date_obj.day, hh, full_dt.minute, full_dt.second)
        seq_raw = _num(_get_val(r, '序号'))
        seq = int(seq_raw) if seq_raw is not None else idx
        qty_i = int(round(qty))
        trades.append({
            'date': trade_date, 'time': ttime, 'datetime': sort_dt,
            'display_datetime': full_dt, 'seq': seq, 'exchange': exchange,
            'code': code, 'product': info['product'], 'month': info['month'],
            'underlying': info['underlying'], 'is_option': info['is_option'],
            'opt_type': info['opt_type'], 'strike': info['strike'],
            'open_close': oc, 'is_open': is_open, 'bs': bs,
            'price': float(price), 'qty': qty_i, 'fee': float(fee),
            'raw_tick': tick, 'raw_pos': pos_pl,
            'gross': None, 'gross_method': '',
            'open_fee_alloc': 0.0, 'open_price_match': None,
            'missing_open_qty': 0.0,
            'market': _market_of(exchange, info['product'], info['is_option'])
        })
    trades.sort(key=lambda t: (t['datetime'], t['seq']))
    return trades


def _parse_positions(rows):
    positions = []
    for r in rows:
        qty = _num(_get_val(r, '总持仓'))
        if qty is None or qty <= 0:
            continue
        code = _clean(_get_val(r, '合约代码'))
        if not code:
            continue
        info = parse_contract(code)
        side_raw = _clean(_get_val(r, '买卖'))
        if '买' in side_raw:
            side = '买'
        elif '卖' in side_raw:
            side = '卖'
        else:
            side = side_raw
        latest = _num(_get_val(r, '最新价'))
        open_avg = _num(_get_val(r, '开仓均价'))
        if open_avg is None or open_avg <= 0:
            open_avg = _num(_get_val(r, '持仓均价'))
        if open_avg is None:
            open_avg = 0.0
        float_pnl = _num(_get_val(r, '浮动盈亏'))
        if float_pnl is None:
            float_pnl = 0.0
        pos_pnl = _num(_get_val(r, '持仓盈亏'))
        if pos_pnl is None:
            pos_pnl = 0.0
        opt_mv = _num(_get_val(r, '期权市值'))
        expiry_date = _parse_expiry(_get_val(r, '到期日'))
        mult = _infer_multiplier(info, latest, qty, opt_mv)
        exchange = _clean(_get_val(r, '交易所')).upper()
        positions.append({
            'date': None,
            'code': code, 'exchange': exchange,
            'is_option': info['is_option'], 'product': info['product'],
            'month': info['month'], 'underlying': info['underlying'],
            'opt_type': info['opt_type'], 'strike': info['strike'],
            'market': _market_of(exchange, info['product'], info['is_option']),
            'side': side, 'qty': float(qty), 'latest': float(latest) if latest is not None else None,
            'open_avg': float(open_avg), 'float_pnl': float(float_pnl), 'pos_pnl': float(pos_pnl),
            'opt_mv': float(opt_mv) if opt_mv is not None else None,
            'expiry_date': expiry_date, 'multiplier': mult,
            'position_type': _clean(_get_val(r, '持仓类型'))
        })
    return positions


def _parse_fund(rows):
    if not rows:
        return None
    chosen = None
    for r in rows:
        eq = _num(_get_val(r, '动态权益(含 期权)', '动态权益（含 期权）', '动态权益(含期权)'))
        if eq is None:
            eq = _num(_get_val(r, '动态权益'))
        if eq is not None:
            chosen = r
            break
    if chosen is None:
        chosen = rows[0]
    equity = _num(_get_val(chosen, '动态权益(含 期权)', '动态权益（含 期权）', '动态权益(含期权)'))
    if equity is None:
        equity = _num(_get_val(chosen, '动态权益'))
    if equity is None:
        return None
    inflow = _num(_get_val(chosen, '入金金额')) or 0.0
    outflow = _num(_get_val(chosen, '出金金额')) or 0.0
    fee = _num(_get_val(chosen, '手续费'))
    if fee is None:
        fee = 0.0
    margin = _num(_get_val(chosen, '保证金'))
    risk = _num(_get_val(chosen, '风险度%(含 期权)', '风险度%（含 期权）', '风险度%(含期权)'))
    if risk is None:
        risk = _num(_get_val(chosen, '风险度%', '风险度'))
    prem_in = _num(_get_val(chosen, '权利金(收入)', '权利金（收入）'))
    prem_out = _num(_get_val(chosen, '权利金(支出)', '权利金（支出）'))
    return {
        'equity': float(equity),
        'inflow': float(inflow),
        'outflow': float(outflow),
        'fee': float(fee),
        'margin': float(margin) if margin is not None else None,
        'available': _num(_get_val(chosen, '可用资金')),
        'risk': float(risk) if risk is not None else None,
        'dynamic_equity': _num(_get_val(chosen, '动态权益')),
        'last_reserve': _num(_get_val(chosen, '上次结算准备金')),
        'opt_float': _num(_get_val(chosen, '期权浮动盈亏')),
        'fut_float': _num(_get_val(chosen, '期货浮动盈亏')),
        'opt_pl_tick': _num(_get_val(chosen, '期权平仓盈亏(逐笔)', '期权平仓盈亏（逐笔）')),
        'premium_in': float(prem_in) if prem_in is not None else 0.0,
        'premium_out': float(prem_out) if prem_out is not None else 0.0,
        'opt_mv_long': _num(_get_val(chosen, '期权市值(多头)', '期权市值（多头）')),
        'opt_mv_short': _num(_get_val(chosen, '期权市值(空头)', '期权市值（空头）')),
    }


SENS_FIELDS = [
    ('delta', ('Delta',)),
    ('gamma', ('Gamma',)),
    ('vega', ('Vega',)),
    ('theta', ('Theta',)),
    ('rho', ('Rho',)),
    ('d_delta', ('$Delta',)),
    ('gamma_1pct', ('1%$Gamma', '1%Gamma')),
    ('d_vega', ('$Vega',)),
    ('d_theta', ('$Theta',)),
]


def _parse_sensitivity(rows):
    if not rows:
        return None
    totals = {key: 0.0 for key, _ in SENS_FIELDS}
    has_any = False
    for r in rows:
        for key, names in SENS_FIELDS:
            val = _num(_get_val(r, *names))
            if val is not None:
                totals[key] += val
                has_any = True
    return totals if has_any else None


def _parse_position_greeks(rows):
    """逐持仓合约解析 Delta / $Delta，用于回合波段视角的 Delta Cash 加减仓判定。"""
    if not rows:
        return {}
    out = {}
    for r in rows:
        code = _clean(_get_val(r, '合约代码'))
        if not code:
            continue
        raw_side = _clean(_get_val(r, '买卖'))
        if '买' in raw_side:
            side = '买'
        elif '卖' in raw_side:
            side = '卖'
        else:
            continue
        qty = _num(_get_val(r, '总持仓'))
        d_delta = _num(_get_val(r, '$Delta'))
        delta = _num(_get_val(r, 'Delta'))
        if qty is None or qty <= 0 or d_delta is None:
            continue
        rec = out.setdefault((code, side), {'d_delta': 0.0, 'qty': 0.0, 'delta': 0.0})
        rec['d_delta'] += float(d_delta)
        rec['qty'] += float(qty)
        if delta is not None:
            rec['delta'] += float(delta)
    for rec in out.values():
        rec['per_lot'] = rec['d_delta'] / rec['qty'] if rec['qty'] > 1e-9 else 0.0
    return out


def _load_day(folder, date_obj):
    files = _find_csv_files(folder)
    day = {
        'date': date_obj,
        'files': {k: os.path.basename(v) for k, v in files.items()},
        'trades': [], 'positions': [], 'fund': None, 'sensitivity': None,
        'position_greeks': None,
        'has_position_file': 'position' in files,
        'errors': []
    }
    if 'trade' in files:
        try:
            day['trades'] = _parse_trades(_read_csv(files['trade']), date_obj)
        except Exception as e:
            day['errors'].append(f"交易记录解析失败: {e}")
    if 'position' in files:
        try:
            day['positions'] = _parse_positions(_read_csv(files['position']))
        except Exception as e:
            day['errors'].append(f"持仓解析失败: {e}")
    if 'fund' in files:
        try:
            day['fund'] = _parse_fund(_read_csv(files['fund']))
        except Exception as e:
            day['errors'].append(f"资金解析失败: {e}")
    if 'sensitivity' in files:
        try:
            sens_rows = _read_csv(files['sensitivity'])
            day['sensitivity'] = _parse_sensitivity(sens_rows)
            day['position_greeks'] = _parse_position_greeks(sens_rows)
        except Exception as e:
            day['errors'].append(f"敏感度解析失败: {e}")
    return day


# ============================================================
# 交易软件导出数据源（RePort_files/DATA.js）
# ============================================================

REPORT_EXCHANGE_MAP = {
    '上海交易所': 'SHFE', '上海期货交易所': 'SHFE',
    '大连交易所': 'DCE', '大连商品交易所': 'DCE',
    '郑州交易所': 'CZCE', '郑州商品交易所': 'CZCE',
    '金融交易所': 'CFFEX', '中国金融期货交易所': 'CFFEX',
    '广州交易所': 'GFEX', '广州期货交易所': 'GFEX',
}


def _report_side(v):
    s = _clean(v)
    if '买' in s:
        return '买'
    if '卖' in s:
        return '卖'
    return ''


def _report_exchange(v):
    s = _clean(v)
    if not s:
        return ''
    if s in REPORT_EXCHANGE_MAP:
        return REPORT_EXCHANGE_MAP[s]
    for name, code in REPORT_EXCHANGE_MAP.items():
        if name in s or s in name:
            return code
    return s.upper()


def _report_date(v):
    s = _clean(v)
    if not s:
        return None
    head = s.split(' ')[0]
    if len(head) >= 8 and head[:8].isdigit():
        try:
            return date(int(head[:4]), int(head[4:6]), int(head[6:8]))
        except Exception:
            pass
    return _parse_date_iso(head)


def _load_report_cf(path):
    """读取交易软件导出的 DATA.js，返回 (CFUser 节点, 交易账号, 展示名)。"""
    with open(path, 'r', encoding='utf-8', errors='replace') as f:
        raw = f.read()
    idx = raw.find('{')
    if idx < 0:
        raise ValueError('文件内容不是有效的 DATA 数据')
    body = raw[idx:].strip().rstrip(';').rstrip()
    obj = json.loads(body)
    for u in obj.get('Users') or []:
        if not isinstance(u, dict):
            continue
        for info in u.get('Info') or []:
            if not isinstance(info, dict):
                continue
            data = info.get('Data')
            if isinstance(data, dict) and isinstance(data.get('CFUser'), dict):
                return data['CFUser'], _clean(info.get('UserName')), _clean(info.get('ShowUserName'))
    raise ValueError('文件中未找到交易账户数据（CFUser）')


# ============================================================
# 统计计算
# ============================================================

def _wilson_interval(wins, n, z=1.96):
    """Wilson 95% 胜率置信区间（返回百分比）。"""
    if n <= 0:
        return 0.0, 0.0
    p = wins / n
    denom = 1.0 + z * z / n
    center = (p + z * z / (2.0 * n)) / denom
    half = z * ((p * (1.0 - p) / n + z * z / (4.0 * n * n)) ** 0.5) / denom
    low = max(0.0, center - half) * 100.0
    high = min(1.0, center + half) * 100.0
    return low, high


def _sample_grade(n, wins, losses):
    if n <= 0:
        return '无样本'
    if n < 10:
        return '样本较少'
    if wins < 3 or losses < 3:
        return '单边样本'
    if n < 30:
        return '初步参考'
    if n < 100:
        return '较可靠'
    return '样本充分'


def _calc_loss_streak(nets):
    """按时间顺序计算连续亏损（net < 0；0 或盈利会中断连亏）。"""
    max_run = cur_run = 0
    max_sum = cur_sum = 0.0
    max_start = max_end = -1
    cur_start = -1
    for i, v in enumerate(nets):
        if v < 0:
            if cur_run == 0:
                cur_start = i
                cur_sum = 0.0
            cur_run += 1
            cur_sum += v
            if cur_run > max_run or (cur_run == max_run and cur_sum < max_sum):
                max_run = cur_run
                max_sum = cur_sum
                max_start = cur_start
                max_end = i
        else:
            cur_run = 0
            cur_sum = 0.0
            cur_start = -1
    return {
        'max_run': max_run,
        'max_sum': max_sum,
        'max_start_idx': max_start,
        'max_end_idx': max_end,
        'current_run': cur_run,
        'current_sum': cur_sum,
    }


def _calc_stats(nets):
    n = len(nets)
    if n == 0:
        return {
            'n': 0, 'wins': 0, 'losses': 0, 'winRate': 0.0, 'avgWin': 0.0, 'avgLoss': 0.0,
            'payoff': 0.0, 'pf': 0.0, 'expectancy': 0.0,
            'maxWin': 0.0, 'maxLoss': 0.0, 'sum': 0.0,
            'breakevenWinRate': 0.0, 'edge': 0.0,
            'winRateLow': 0.0, 'winRateHigh': 0.0, 'sampleGrade': '无样本',
        }
    wins = [v for v in nets if v > 0]
    losses = [v for v in nets if v < 0]
    sum_win = sum(wins)
    sum_loss = abs(sum(losses))
    avg_win = sum_win / len(wins) if wins else 0.0
    avg_loss = sum_loss / len(losses) if losses else 0.0
    payoff = (avg_win / avg_loss) if avg_loss > 0 else (99.0 if wins else 0.0)
    pf = (sum_win / sum_loss) if sum_loss > 0 else (99.0 if wins else 0.0)
    total = sum_win - sum_loss
    win_rate = len(wins) / n * 100.0
    if not losses:
        breakeven = 0.0
    elif not wins:
        breakeven = 100.0
    else:
        breakeven = 1.0 / (1.0 + payoff) * 100.0
    ci_low, ci_high = _wilson_interval(len(wins), n)
    return {
        'n': n,
        'wins': len(wins),
        'losses': len(losses),
        'winRate': win_rate,
        'avgWin': avg_win,
        'avgLoss': avg_loss,
        'payoff': payoff,
        'pf': pf,
        'expectancy': total / n,
        'maxWin': max(wins) if wins else 0.0,
        'maxLoss': min(losses) if losses else 0.0,
        'sum': total,
        'breakevenWinRate': breakeven,
        'edge': win_rate - breakeven,
        'winRateLow': ci_low,
        'winRateHigh': ci_high,
        'sampleGrade': _sample_grade(n, len(wins), len(losses)),
    }


def _fund_value(fr, basis='incl'):
    """权益口径：incl=动态权益(含 期权)；excl=结算权益/动态权益(不含期权市值)。"""
    if basis == 'excl':
        de = fr.get('dynamic_equity')
        if de is not None:
            return float(de)
        opt_net = float(fr.get('opt_mv_long') or 0.0) - float(fr.get('opt_mv_short') or 0.0)
        return float(fr['equity']) - opt_net
    return float(fr['equity'])



def _build_expiry_event(cand_rows, prev_date, next_date, mult_by_code, mult_by_product):
    """根据到期日持仓快照计算到期 / 行权自对冲盈亏。

    - 同标的、同期权类型、数量匹配的买卖两腿：按到期最大获利（行权价差 × 乘数 − 净权利金成本）。
    - 未能配对的剩余腿：使用到期日浮动盈亏作为逐腿结算估计。
    """
    first = cand_rows[0]
    underlying = first['underlying']
    product = first['product']
    market = 'commodity' if first['market'] == 'commodity' else 'index'
    expiry_candidates = [r['expiry_date'] for r in cand_rows if r.get('expiry_date')]
    expiry_date = max(expiry_candidates) if expiry_candidates else prev_date
    if expiry_date < prev_date:
        expiry_date = prev_date
    if expiry_date > next_date:
        expiry_date = prev_date

    legs = []
    for r in cand_rows:
        mult = r.get('multiplier')
        if not mult:
            mult = mult_by_code.get(r['code']) or mult_by_product.get(r['product']) or STATIC_MULTIPLIERS.get(r['product'])
        legs.append({
            'code': r['code'], 'side': r['side'], 'qty': float(r['qty']),
            'open_avg': float(r['open_avg']), 'strike': r['strike'],
            'opt_type': r['opt_type'], 'mult': float(mult) if mult else None,
            'float_pnl': float(r['float_pnl']), 'latest': r['latest'],
            'opt_mv': float(r.get('opt_mv') or 0.0),
            'product': r['product']
        })

    pairs = []
    for opt_type in ('C', 'P'):
        longs = [dict(l) for l in legs if l['side'] == '买' and l['opt_type'] == opt_type and l['strike'] is not None]
        shorts = [dict(l) for l in legs if l['side'] == '卖' and l['opt_type'] == opt_type and l['strike'] is not None]
        if not longs or not shorts:
            continue
        longs.sort(key=lambda x: x['strike'])
        shorts.sort(key=lambda x: x['strike'])
        li = 0
        si = 0
        l_rem = longs[0]['qty'] if longs else 0.0
        s_rem = shorts[0]['qty'] if shorts else 0.0
        while li < len(longs) and si < len(shorts):
            l = longs[li]
            s = shorts[si]
            mult = s['mult'] or l['mult']
            if not mult:
                break
            qty = min(l_rem, s_rem)
            if qty > 1e-9:
                strike_diff = (s['strike'] - l['strike']) if opt_type == 'C' else (l['strike'] - s['strike'])
                gross = strike_diff * mult * qty
                premium_cost = (l['open_avg'] - s['open_avg']) * mult * qty
                pairs.append({
                    'long_code': l['code'], 'short_code': s['code'],
                    'qty': qty, 'strike_diff': strike_diff, 'mult': mult,
                    'gross': gross, 'premium_cost': premium_cost, 'pnl': gross - premium_cost
                })
                l_rem -= qty
                s_rem -= qty
            if l_rem <= 1e-9:
                li += 1
                if li < len(longs):
                    l_rem = longs[li]['qty']
            if s_rem <= 1e-9:
                si += 1
                if si < len(shorts):
                    s_rem = shorts[si]['qty']

    used_qty = defaultdict(float)
    for p in pairs:
        used_qty[(p['long_code'], '买')] += p['qty']
        used_qty[(p['short_code'], '卖')] += p['qty']

    pairs_gross = sum(p['gross'] for p in pairs)
    pairs_premium = sum(p['premium_cost'] for p in pairs)
    pairs_lots = sum(p['qty'] for p in pairs)
    unmatched_rows = []
    unmatched_pnl = 0.0
    unmatched_mv = 0.0
    for leg in legs:
        rem = leg['qty'] - used_qty[(leg['code'], leg['side'])]
        if rem > 1e-9:
            ratio = (rem / leg['qty']) if leg['qty'] else 0.0
            share = leg['float_pnl'] * ratio
            unmatched_rows.append({
                'code': leg['code'], 'side': leg['side'], 'qty': rem,
                'float_pnl': share
            })
            unmatched_pnl += share
            unmatched_mv += leg.get('opt_mv', 0.0) * ratio

    # 到期日结算转现金的估算：配对价差按行权内在价值（毛行权收益），
    # 未配对腿按持仓快照期权市值比例估算（虚值作废时接近 0）。
    cash_est = pairs_gross + unmatched_mv

    total_pnl = pairs_gross - pairs_premium + unmatched_pnl
    float_check = sum(l['float_pnl'] for l in legs)
    diff = total_pnl - float_check
    has_pairs = len(pairs) > 0
    has_unmatched = len(unmatched_rows) > 0
    if has_pairs and not has_unmatched:
        method = '到期最大获利'
    elif has_pairs and has_unmatched:
        method = '混合口径'
    else:
        method = '逐腿浮动盈亏'

    unmatched_lots = sum(u['qty'] for u in unmatched_rows)
    lots = (pairs_lots + unmatched_lots) if (has_pairs or has_unmatched) else sum(l['qty'] for l in legs)

    legs_parts = []
    for p in pairs:
        legs_parts.append(f"{p['long_code']} / {p['short_code']}")
    for u in unmatched_rows:
        qty_val = int(u['qty']) if abs(u['qty'] - round(u['qty'])) < 1e-6 else round(u['qty'], 2)
        legs_parts.append(f"{u['code']} ×{qty_val}")
    if not legs_parts:
        legs_parts = [l['code'] for l in legs]
    legs_text = '；'.join(legs_parts)

    if pairs:
        formula_parts = []
        for p in pairs:
            formula_parts.append(f"{abs(p['strike_diff']):g} × {p['mult']:g}")
        formula_text = ' / '.join(list(dict.fromkeys(formula_parts)))
    else:
        formula_text = '—'

    return {
        'date': expiry_date,
        'prev_date': prev_date,
        'next_date': next_date,
        'market': market,
        'underlying': underlying,
        'product': product,
        'legs': legs,
        'pairs': pairs,
        'unmatched': unmatched_rows,
        'gross': pairs_gross if has_pairs else None,
        'premium_cost': pairs_premium if has_pairs else None,
        'pnl': total_pnl,
        'float_pnl': float_check,
        'diff': diff,
        'method': method,
        'lots': lots,
        'legs_text': legs_text,
        'formula_text': formula_text,
        'bucket': '计入商品回合' if market == 'commodity' else '单列到期结算',
        'cash_est': cash_est,
    }


def _fmt_qty_val(q):
    return str(int(round(q))) if abs(q - round(q)) < 1e-6 else f"{q:.2f}"


def _make_episode_detail(e, multi_year):
    """构造商品期权回合的完整交易过程明细（按需返回给前端展开校对）。"""
    days = max(1, (e['end_date'] - e['start_date']).days + 1)
    if e['has_expiry']:
        note = '含到期行权'
    elif e['net'] >= 0:
        note = '正常平仓'
    else:
        note = '亏损平仓'
    detail_trades = []
    pos_state = {}
    trades_sorted = sorted(
        e['trades'],
        key=lambda t: (t.get('datetime') or datetime.combine(t['date'], datetime.min.time()), t['seq'])
    )
    for t in trades_sorted:
        code = t['code']
        slot = pos_state.setdefault(code, {'买': 0.0, '卖': 0.0})
        if t['is_open']:
            slot[t['bs']] = slot.get(t['bs'], 0.0) + float(t['qty'])
        else:
            open_side = '买' if t['bs'] == '卖' else '卖'
            slot[open_side] = max(0.0, slot.get(open_side, 0.0) - float(t['qty']))
        long_q = slot.get('买', 0.0)
        short_q = slot.get('卖', 0.0)
        if long_q > 1e-9 and short_q > 1e-9:
            pos_after = f"多{_fmt_qty_val(long_q)} / 空{_fmt_qty_val(short_q)}"
        elif long_q > 1e-9:
            pos_after = f"多{_fmt_qty_val(long_q)}"
        elif short_q > 1e-9:
            pos_after = f"空{_fmt_qty_val(short_q)}"
        else:
            pos_after = '0'
        dt = t.get('display_datetime') or t.get('datetime')
        dt_txt = dt.strftime('%Y.%m.%d %H:%M:%S') if isinstance(dt, datetime) else (str(t['date']) + ' ' + t.get('time', ''))
        detail_trades.append({
            'datetime': dt_txt,
            'contract': code,
            'open_close': t['open_close'],
            'is_open': bool(t['is_open']),
            'bs': t['bs'],
            'qty': t['qty'],
            'price': round(float(t['price']), 4),
            'fee': _round2(t['fee']),
            'gross': _round2(t['gross']) if (not t['is_open'] and t['gross'] is not None) else None,
            'gross_method': t.get('gross_method', '') if not t['is_open'] else '',
            'missing_open_qty': round(float(t.get('missing_open_qty') or 0.0), 4),
            'position_after': pos_after,
        })
    detail_expiries = []
    for ev in e.get('expiry_events', []):
        detail_expiries.append({
            'date': _fmt_short_date(ev['date'], multi_year),
            'underlying': ev['underlying'],
            'method': ev['method'],
            'legs_text': ev['legs_text'],
            'formula_text': ev['formula_text'],
            'gross': _round2(ev['gross']) if ev.get('gross') is not None else None,
            'premium_cost': _round2(ev['premium_cost']) if ev.get('premium_cost') is not None else None,
            'pnl': _round2(ev['pnl']),
            'float_pnl': _round2(ev['float_pnl']),
            'diff': _round2(ev['diff']),
            'pairs': [
                {
                    'long_code': pr['long_code'], 'short_code': pr['short_code'],
                    'qty': round(float(pr['qty']), 4),
                    'strike_diff': round(float(pr['strike_diff']), 6),
                    'mult': round(float(pr['mult']), 6),
                    'gross': _round2(pr['gross']),
                    'premium_cost': _round2(pr['premium_cost']),
                    'pnl': _round2(pr['pnl']),
                } for pr in ev.get('pairs', [])
            ],
            'unmatched': [
                {
                    'code': u['code'], 'side': u['side'],
                    'qty': round(float(u['qty']), 4),
                    'float_pnl': _round2(u['float_pnl']),
                } for u in ev.get('unmatched', [])
            ],
        })
    return {
        'id': e['id'],
        'product': e['underlying'],
        'start': _fmt_short_date(e['start_date'], multi_year),
        'end': _fmt_short_date(e['end_date'], multi_year),
        'start_raw': e['start_date'].isoformat(),
        'end_raw': e['end_date'].isoformat(),
        'legs': e.get('legs_count', len(e['contracts'])),
        'fee': _round2(e['fees']),
        'pnl': _round2(e['net']),
        'days': days,
        'note': note,
        'realized': _round2(e['realized_pnl']),
        'expiryPnl': _round2(e['expiry_pnl']),
        'tradeCount': len(detail_trades),
        'trades': detail_trades,
        'expiries': detail_expiries,
        'missingOpenQty': round(float(e.get('missing_open_qty') or 0.0), 4),
    }


# ============================================================
# 服务
# ============================================================

class AccountAnalysisService:
    def __init__(self, data_dir, report_data_path=None):
        self.data_dir = os.path.abspath(data_dir)
        self.report_data_path = report_data_path
        self._history_cache = {}
        self._overview_cache = {}
        self._fp_cache = {}
        self._lock = threading.RLock()

    # ---------- 数据源 ----------
    @staticmethod
    def _norm_source(source):
        src = _clean(source).lower()
        return 'report' if src in ('report', 'software', 'datajs', 'export') else 'csv'

    def _report_data_path(self):
        candidates = []
        if self.report_data_path:
            candidates.append(os.path.abspath(self.report_data_path))
        envp = os.environ.get('ACCOUNT_REPORT_DATA')
        if envp:
            candidates.append(os.path.abspath(envp))
        root = os.path.dirname(self.data_dir)
        candidates.extend([
            os.path.join(root, 'report', 'DATA.js'),
            os.path.join(root, 'RePort_files', 'DATA.js'),
            os.path.join(self.data_dir, 'report', 'DATA.js'),
            os.path.expanduser('~/OneDrive/桌面/RePort_files/DATA.js'),
            os.path.expanduser('~/Desktop/RePort_files/DATA.js'),
        ])
        for p in candidates:
            if p and os.path.isfile(p):
                return p
        return None

    def _report_fingerprint(self, path):
        try:
            st = os.stat(path)
            return ('report', path, st.st_mtime_ns, st.st_size)
        except Exception:
            return ('report', path, None, None)

    # ---------- 路径 / 指纹 ----------
    def _safe_account_dir(self, account):
        account = _clean(account)
        if not account or account in ('.', '..'):
            return None
        if any(sep in account for sep in ('/', '\\')) or '..' in account:
            return None
        path = os.path.abspath(os.path.join(self.data_dir, account))
        if not path.startswith(self.data_dir + os.sep):
            return None
        if not os.path.isdir(path):
            return None
        return path

    def _fingerprint(self, account_dir):
        items = []
        try:
            names = sorted(os.listdir(account_dir))
        except Exception:
            return tuple()
        for name in names:
            if not DATE_DIR_RE.match(name):
                continue
            folder = os.path.join(account_dir, name)
            if not os.path.isdir(folder):
                continue
            latest_mtime = 0.0
            count = 0
            try:
                for fn in os.listdir(folder):
                    if fn.lower().endswith('.csv'):
                        count += 1
                        try:
                            mt = os.path.getmtime(os.path.join(folder, fn))
                            if mt > latest_mtime:
                                latest_mtime = mt
                        except Exception:
                            pass
            except Exception:
                pass
            items.append((name, count, round(latest_mtime, 3)))
        return tuple(items)

    def _get_history(self, account, source='csv'):
        account_dir = self._safe_account_dir(account)
        if account_dir is None:
            raise ValueError('账户不存在')
        src = self._norm_source(source)
        cache_key = (account, src)
        now = time.time()
        fp = None
        report_path = None
        if src == 'report':
            report_path = self._report_data_path()
            if not report_path:
                raise ValueError('未找到交易软件导出数据 DATA.js（可放置于 report/DATA.js 或桌面 RePort_files/DATA.js，或设置环境变量 ACCOUNT_REPORT_DATA）')
        with self._lock:
            cached_fp = self._fp_cache.get(cache_key)
            if cached_fp and (now - cached_fp[1]) < 3.0:
                fp = cached_fp[0]
        if fp is None:
            fp = self._report_fingerprint(report_path) if src == 'report' else self._fingerprint(account_dir)
            with self._lock:
                self._fp_cache[cache_key] = (fp, now)
        with self._lock:
            cached = self._history_cache.get(cache_key)
            if cached and cached['fingerprint'] == fp:
                return cached['history'], fp
        if src == 'report':
            history = self._build_report_history(account, report_path)
        else:
            history = self._build_history(account, account_dir)
        with self._lock:
            self._history_cache[cache_key] = {'fingerprint': fp, 'history': history}
            # 清理该账户 + 数据源的旧 overview 缓存
            stale = [k for k in self._overview_cache if isinstance(k, tuple) and len(k) >= 2 and k[0] == account and k[1] == src]
            for k in stale:
                self._overview_cache.pop(k, None)
        return history, fp

    # ---------- 构建历史 ----------
    def _build_report_history(self, account, report_path):
        """从交易软件导出的 DATA.js 构建与 CSV 数据源同构的 history。

        成交/平仓配对 -> trades（逐笔平仓盈亏取 OffsetRecord.AccumPL）；
        持仓/行权 -> positions_by_date 与到期事件；
        市值权益/动态权益/盯市盈亏 -> fund_by_date（出入金按 市值权益变化 − 盯市盈亏 反推）；
        随后复用 _assemble_history 的回合 / 单子 / FIFO 统计逻辑。
        """
        cf, software_account, show_name = _load_report_cf(report_path)

        offset_days = {}
        mult_code_votes = defaultdict(lambda: defaultdict(int))
        mult_product_votes = defaultdict(lambda: defaultdict(int))
        open_hint = defaultdict(lambda: [0.0, 0.0])  # (code, side) -> [price*vol, vol]
        underlying_price_rows = defaultdict(list)  # (date, 标的期货代码) -> [价格]

        offset_total = ((cf.get('OffsetRecord') or {}).get('Total')) or []
        for day in offset_total:
            d = _report_date(day.get('date'))
            if d is None:
                continue
            kmap = defaultdict(list)
            day_rows = day.get('Array') or []
            for r in day_rows:
                code = _clean(r.get('Contract'))
                side = _report_side(r.get('BidAsk'))
                vol = _num(r.get('Vol'))
                mp = _num(r.get('MatchPrice'))
                if not code or side not in ('买', '卖') or not vol or vol <= 0 or mp is None:
                    continue
                vol = float(vol)
                mp = float(mp)
                ap = _num(r.get('AccumPL'))
                per = (float(ap) / vol) if ap is not None else 0.0
                op = _num(r.get('OpenPrice'))
                kmap[(code, side, round(mp, 4))].append({
                    'rem': vol, 'vol': vol, 'per': per,
                    'open': float(op) if op is not None else None,
                })
                # 持仓开仓均价提示：BidAsk 为平仓方向，对应持仓方向相反
                if op is not None:
                    pos_side = '买' if side == '卖' else '卖'
                    open_hint[(code, pos_side)][0] += float(op) * vol
                    open_hint[(code, pos_side)][1] += vol
                info_row = parse_contract(code)
                if not info_row['is_option']:
                    od = _report_date(r.get('OpenDate'))
                    if od is not None:
                        underlying_price_rows[(od, code.upper())].append(mp)
                # 由平仓盈亏反推合约乘数
                if op is not None and ap is not None and abs(float(ap)) > 1e-9:
                    diff = (mp - float(op)) if side == '卖' else (float(op) - mp)
                    denom = diff * vol
                    if abs(denom) > 1e-9:
                        raw = float(ap) / denom
                        mval = None
                        if raw > 0:
                            r0 = round(raw)
                            if r0 > 0 and abs(raw - r0) <= max(0.05, 0.02 * r0):
                                mval = float(r0)
                            else:
                                r10 = round(raw, 1)
                                if r10 > 0 and abs(raw - r10) <= max(0.02, 0.01 * r10):
                                    mval = float(r10)
                        if mval:
                            info = parse_contract(code)
                            mult_code_votes[code][mval] += 1
                            if info['product']:
                                mult_product_votes[info['product']][mval] += 1
            offset_days[d] = kmap

        mult_by_code = {code: max(votes.items(), key=lambda kv: kv[1])[0] for code, votes in mult_code_votes.items()}
        mult_by_product = {prod: max(votes.items(), key=lambda kv: kv[1])[0] for prod, votes in mult_product_votes.items()}
        underlying_price_by_date = {
            key: (sum(vals) / len(vals)) for key, vals in underlying_price_rows.items() if vals
        }

        # 行权/放弃记录 -> 到期日映射与行权手续费
        expiry_date_by_code = {}
        exercise_type_by_code = {}
        exercise_fee_by_date = defaultdict(float)
        exercise_strikes_by_underlying = defaultdict(set)  # 标的期货代码（大写） -> 行权价集合
        for day in ((cf.get('ExerciseRecord') or {}).get('Total')) or []:
            d = _report_date(day.get('date'))
            if d is None:
                continue
            for r in day.get('Array') or []:
                code = _clean(r.get('Contract'))
                if code:
                    expiry_date_by_code.setdefault(code, d)
                    exercise_type_by_code[code] = _clean(r.get('ExerciseType'))
                    if '执行' in _clean(r.get('ExerciseType')):
                        info_o = parse_contract(code)
                        strike_v = info_o.get('strike')
                        if strike_v is not None and info_o.get('underlying'):
                            exercise_strikes_by_underlying[info_o['underlying'].upper()].add(round(float(strike_v), 4))
                fee = _num(r.get('Fee'))
                if fee:
                    exercise_fee_by_date[d] += float(fee)

        # 成交记录（MatchRecord） + 平仓配对盈亏（OffsetRecord）
        trades_by_date = defaultdict(list)
        all_trades = []
        match_sub_by_date = {}
        seq = 0
        for day in ((cf.get('MatchRecord') or {}).get('Total')) or []:
            d = _report_date(day.get('date'))
            if d is None:
                continue
            match_sub_by_date[d] = day.get('SubTotal') or {}
            kmap = offset_days.get(d, {})
            day_trades = []
            for r in day.get('Array') or []:
                code = _clean(r.get('Contract'))
                if not code:
                    continue
                qty = _num(r.get('Vol'))
                if qty is None or qty <= 0:
                    continue
                oc = _clean(r.get('Offset'))
                if '平' in oc:
                    is_open = False
                    open_close = '平仓'
                elif '开' in oc:
                    is_open = True
                    open_close = '开仓'
                else:
                    continue
                bs = _report_side(r.get('BidAsk'))
                if bs not in ('买', '卖'):
                    continue
                price = _num(r.get('Price'))
                price = float(price) if price is not None else 0.0
                fee = _num(r.get('Fee'))
                fee = float(fee) if fee is not None else 0.0
                exch = _report_exchange(r.get('ExchangeNo'))
                info = parse_contract(code)
                market = _market_of(exch, info['product'], info['is_option'])
                # 行权生成的合成期货成交：
                # 原 CSV 数据源（交易记录）不含这类记录，为避免与期权到期盈亏重复计入，
                # 依据行权价（开仓价等于期权行权价 / 平仓配对的开仓价等于行权价）识别并剔除。
                if not info['is_option']:
                    strikes = exercise_strikes_by_underlying.get(code.upper())
                    if strikes:
                        if is_open:
                            if abs(fee) < 1e-9 and round(price, 4) in strikes:
                                continue
                        else:
                            q_pre = kmap.get((code, bs, round(price, 4))) or []
                            opens = [lot.get('open') for lot in q_pre if lot.get('open') is not None]
                            if opens and all(round(op, 4) in strikes for op in opens):
                                continue
                raw_tick = None
                if not is_open:
                    q = kmap.get((code, bs, round(price, 4)))
                    rem = float(qty)
                    matched = 0.0
                    gross_tick = 0.0
                    while rem > 1e-9 and q:
                        lot = q[0]
                        take = min(rem, lot['rem'])
                        gross_tick += lot['per'] * take
                        lot['rem'] -= take
                        matched += take
                        rem -= take
                        if lot['rem'] <= 1e-9:
                            q.pop(0)
                    if matched > 1e-9:
                        raw_tick = gross_tick * (float(qty) / matched) if abs(float(qty) - matched) > 1e-9 else gross_tick
                qty_val = int(round(qty)) if abs(qty - round(qty)) < 1e-9 else float(qty)
                day_trades.append({
                    'date': d, 'time': '', 'datetime': None, 'seq': 0, 'exchange': exch,
                    'code': code, 'product': info['product'], 'month': info['month'],
                    'underlying': info['underlying'], 'is_option': info['is_option'],
                    'opt_type': info['opt_type'], 'strike': info['strike'],
                    'open_close': open_close, 'is_open': is_open, 'bs': bs,
                    'price': price, 'qty': qty_val, 'fee': fee,
                    'raw_tick': raw_tick, 'raw_pos': None,
                    'gross': None, 'gross_method': '',
                    'open_fee_alloc': 0.0, 'open_price_match': None,
                    'missing_open_qty': 0.0,
                    'market': market,
                })
            # 导出数组无成交时间：同日统一“开仓在前、平仓在后”，避免 FIFO/回合因数组顺序误判
            day_trades.sort(key=lambda t: 0 if t['is_open'] else 1)
            for t in day_trades:
                seq += 1
                t['seq'] = seq
            trades_by_date[d] = day_trades
            all_trades.extend(day_trades)

        # 持仓（PositionRecord）：用 FIFO 剩余开仓价 + 平仓配对开仓价估算持仓均价
        pos_raw_by_date = {}
        pos_sub_by_date = {}
        for day in ((cf.get('PositionRecord') or {}).get('Total')) or []:
            d = _report_date(day.get('date'))
            if d is None:
                continue
            pos_raw_by_date[d] = day.get('Array') or []
            pos_sub_by_date[d] = day.get('SubTotal') or {}

        lots = defaultdict(deque)  # (code, side) -> deque[{qty, price}]
        pos_by_date = {}
        trade_dates = sorted(trades_by_date.keys())
        snap_dates = sorted(pos_raw_by_date.keys())
        all_event_dates = sorted(set(trade_dates) | set(snap_dates))
        for d in all_event_dates:
            for t in trades_by_date.get(d, []):
                code = t['code']
                if t['is_open']:
                    lots[(code, t['bs'])].append({'qty': float(t['qty']), 'price': float(t['price'])})
                else:
                    open_side = '买' if t['bs'] == '卖' else '卖'
                    q = lots[(code, open_side)]
                    rem = float(t['qty'])
                    while rem > 1e-9 and q:
                        lot = q[0]
                        take = min(rem, lot['qty'])
                        lot['qty'] -= take
                        rem -= take
                        if lot['qty'] <= 1e-9:
                            q.popleft()
            if d not in pos_raw_by_date:
                continue
            positions = []
            for r in pos_raw_by_date[d]:
                qty = _num(r.get('Vol'))
                if qty is None or qty <= 0:
                    continue
                qty = float(qty)
                code = _clean(r.get('Contract'))
                if not code:
                    continue
                side = _report_side(r.get('BidAsk'))
                if side not in ('买', '卖'):
                    continue
                info = parse_contract(code)
                price_avg = _num(r.get('Price'))
                fallback_latest = float(price_avg) if price_avg is not None else None
                q = lots[(code, side)]
                q_qty = sum(l['qty'] for l in q)
                q_amt = sum(l['qty'] * l['price'] for l in q)
                if price_avg is not None and float(price_avg) >= 0:
                    # 交易软件 PositionRecord.Price 为持仓开仓均价
                    open_avg = float(price_avg)
                elif q_qty > 1e-9:
                    if q_qty >= qty - 1e-9:
                        open_avg = q_amt / q_qty
                    else:
                        rem_pos = qty - q_qty
                        h = open_hint.get((code, side))
                        amt = q_amt
                        base_qty = q_qty
                        if h and h[1] > 0:
                            avg_hint = h[0] / h[1]
                        else:
                            avg_hint = fallback_latest if fallback_latest is not None else 0.0
                        amt += avg_hint * rem_pos
                        base_qty += rem_pos
                        open_avg = (amt / base_qty) if base_qty > 0 else avg_hint
                else:
                    h = open_hint.get((code, side))
                    if h and h[1] > 0:
                        open_avg = h[0] / h[1]
                    else:
                        open_avg = fallback_latest if fallback_latest is not None else 0.0
                mult = mult_by_code.get(code) or mult_by_product.get(info['product']) or STATIC_MULTIPLIERS.get(info['product'])
                multf = float(mult) if mult else 1.0
                expiry_d = expiry_date_by_code.get(code)
                mark = None
                if info['is_option'] and expiry_d is not None:
                    ex_type = exercise_type_by_code.get(code)
                    if ex_type == '期权放弃':
                        mark = 0.0
                    else:
                        settle = underlying_price_by_date.get((expiry_d, info['underlying'].upper()))
                        if settle is not None and info['strike'] is not None and info['opt_type'] in ('C', 'P'):
                            if info['opt_type'] == 'C':
                                intrinsic = max(0.0, float(settle) - float(info['strike']))
                            else:
                                intrinsic = max(0.0, float(info['strike']) - float(settle))
                            mark = intrinsic
                        else:
                            mark = 0.0
                if info['is_option'] and mark is not None:
                    float_pnl = ((mark - open_avg) if side == '买' else (open_avg - mark)) * multf * qty
                    mark_val = float(mark)
                else:
                    float_pnl = 0.0
                    mark_val = fallback_latest if fallback_latest is not None else open_avg
                mv = _num(r.get('MarketValue')) or 0.0
                positions.append({
                    'date': d, 'code': code, 'exchange': _report_exchange(r.get('ExchangeNo')),
                    'is_option': info['is_option'], 'product': info['product'],
                    'month': info['month'], 'underlying': info['underlying'],
                    'opt_type': info['opt_type'], 'strike': info['strike'],
                    'market': _market_of('', info['product'], info['is_option']),
                    'side': side, 'qty': qty,
                    'latest': round(mark_val, 6),
                    'open_avg': float(open_avg), 'float_pnl': float(float_pnl), 'pos_pnl': 0.0,
                    'opt_mv': (mark_val * multf * qty) if info['is_option'] else float(mv),
                    'expiry_date': expiry_d,
                    'multiplier': mult, 'position_type': _clean(r.get('Hedge')),
                })
            pos_by_date[d] = positions

        # 到期 / 行权事件（与 CSV 数据源同一套快照消失检测与 _build_expiry_event 计算）
        snapshot_dates = sorted(pos_by_date.keys())
        expiry_events = []
        for i in range(len(snapshot_dates) - 1):
            prev_date = snapshot_dates[i]
            next_date = snapshot_dates[i + 1]
            prev_opt = [p for p in pos_by_date[prev_date] if p['is_option'] and p['qty'] > 0]
            if not prev_opt:
                continue
            cur_codes = {p['code'] for p in pos_by_date[next_date] if p['is_option'] and p['qty'] > 0}
            closed_in_between = set()
            for dd in trade_dates:
                if prev_date < dd <= next_date:
                    closed_in_between |= {t['code'] for t in trades_by_date[dd] if not t['is_open']}
            gone = []
            for p in prev_opt:
                if p['code'] in cur_codes:
                    continue
                if p['code'] in closed_in_between:
                    continue
                gone.append(p)
            if not gone:
                continue
            groups = defaultdict(list)
            for p in gone:
                groups[p['underlying']].append(p)
            for underlying, rows in groups.items():
                ev = _build_expiry_event(rows, prev_date, next_date, mult_by_code, mult_by_product)
                expiry_events.append(ev)

        # 补记“当日开仓、当日到期/行权/放弃”的期权腿（快照消失检测无法捕捉）
        covered_codes_by_date = defaultdict(set)
        for ev in expiry_events:
            codes = {leg['code'] for leg in ev.get('legs', [])}
            if ev.get('date') is not None:
                covered_codes_by_date[ev['date']] |= codes
            if ev.get('next_date') is not None:
                covered_codes_by_date[ev['next_date']] |= codes
        same_day_events = []
        for day in ((cf.get('ExerciseRecord') or {}).get('Total')) or []:
            d = _report_date(day.get('date'))
            if d is None:
                continue
            rows_by_underlying = defaultdict(list)
            for r in day.get('Array') or []:
                code = _clean(r.get('Contract'))
                if not code or code in covered_codes_by_date.get(d, set()):
                    continue
                info = parse_contract(code)
                if not info['is_option']:
                    continue
                side = _report_side(r.get('BidAsk'))
                qty = _num(r.get('Vol'))
                if side not in ('买', '卖') or not qty or qty <= 0:
                    continue
                mult = mult_by_code.get(code) or mult_by_product.get(info['product']) or STATIC_MULTIPLIERS.get(info['product'])
                if not mult:
                    continue
                multf = float(mult)
                opens = [
                    t for t in trades_by_date.get(d, [])
                    if t['code'] == code and t['bs'] == side and t['is_open']
                ]
                open_qty = sum(float(t['qty']) for t in opens)
                if open_qty > 0:
                    open_avg = sum(float(t['price']) * float(t['qty']) for t in opens) / open_qty
                else:
                    h = open_hint.get((code, side))
                    if h and h[1] > 0:
                        open_avg = h[0] / h[1]
                    else:
                        continue
                ex_type = _clean(r.get('ExerciseType'))
                strike = info['strike']
                opt_type = info['opt_type']
                if ex_type == '期权放弃':
                    mark = 0.0
                else:
                    settle = underlying_price_by_date.get((d, info['underlying'].upper()))
                    if settle is not None and strike is not None and opt_type in ('C', 'P'):
                        if opt_type == 'C':
                            mark = max(0.0, float(settle) - float(strike))
                        else:
                            mark = max(0.0, float(strike) - float(settle))
                    else:
                        mark = 0.0
                float_pnl = ((mark - open_avg) if side == '买' else (open_avg - mark)) * multf * float(qty)
                rows_by_underlying[info['underlying']].append({
                    'code': code, 'side': side, 'qty': float(qty),
                    'open_avg': float(open_avg), 'strike': strike, 'opt_type': opt_type,
                    'product': info['product'], 'underlying': info['underlying'],
                    'market': _market_of('', info['product'], True),
                    'multiplier': mult, 'float_pnl': float(float_pnl),
                    'latest': float(mark), 'opt_mv': float(mark) * multf * float(qty),
                    'is_option': True, 'expiry_date': d,
                })
            for underlying, leg_rows in rows_by_underlying.items():
                ev = _build_expiry_event(leg_rows, d, d, mult_by_code, mult_by_product)
                same_day_events.append(ev)
        expiry_events.extend(same_day_events)

        # 资金（ClientEquity / ProfitAndLoss / PLCalendar / PositionRecord 汇总）
        ce_by_date = {}
        for r in ((cf.get('ClientEquity') or {}).get('Total')) or []:
            d = _report_date(r.get('date'))
            if d is None:
                continue
            mv = _num(r.get('MarketValue'))
            if mv is None:
                continue
            ce_by_date[d] = {
                'mv': float(mv),
                'client': _num(r.get('ClientEquity')),
                'risk_deg': _num(r.get('RiskDegree')),
            }
        pl_by_date = {}
        for r in ((cf.get('ProfitAndLoss') or {}).get('Total')) or []:
            d = _report_date(r.get('date'))
            if d is None:
                continue
            v = _num(r.get('PL'))
            pl_by_date[d] = float(v) if v is not None else 0.0

        fund_by_date = {}
        prev_mv = None
        for d in sorted(ce_by_date.keys()):
            ce = ce_by_date[d]
            mv = ce['mv']
            client = ce['client']
            pl = pl_by_date.get(d, 0.0)
            inflow = 0.0
            outflow = 0.0
            if prev_mv is not None:
                flow = mv - prev_mv - pl
                if abs(flow) < 0.005:
                    flow = 0.0
                if flow > 0:
                    inflow = flow
                elif flow < 0:
                    outflow = -flow
            prev_mv = mv
            sub = pos_sub_by_date.get(d) or {}
            margin = _num(sub.get('Margin'))
            if margin is None:
                margin = None
            risk = (float(margin) / mv * 100.0) if (margin is not None and mv) else None
            avail = (float(client) - float(margin)) if (client is not None and margin is not None) else None
            msub = match_sub_by_date.get(d) or {}
            fee = _num(msub.get('Fee'))
            fee = float(fee) if fee is not None else 0.0
            fee += exercise_fee_by_date.get(d, 0.0)
            prem_in = _num(msub.get('PremiumI'))
            prem_out = _num(msub.get('PremiumO'))
            prem_io = _num(msub.get('PremiumIO'))
            # 若 MatchRecord 当日无记录，则根据净权利金映射
            pin = abs(float(prem_in)) if (prem_in is not None and float(prem_in) > 0) else 0.0
            pout = abs(float(prem_out)) if (prem_out is not None and float(prem_out) < 0) else (float(prem_io) if (prem_io is not None and float(prem_io) < 0 and prem_out is None) else 0.0)
            opt_long = _num(sub.get('OptionBidValue'))
            opt_short = _num(sub.get('OptionAskValue'))
            fund_by_date[d] = {
                'equity': float(mv),
                'inflow': float(inflow),
                'outflow': float(outflow),
                'fee': float(fee),
                'margin': float(margin) if margin is not None else None,
                'available': float(avail) if avail is not None else None,
                'risk': float(risk) if risk is not None else None,
                'dynamic_equity': float(client) if client is not None else None,
                'last_reserve': None,
                'opt_float': None, 'fut_float': None, 'opt_pl_tick': None,
                'premium_in': float(pin), 'premium_out': float(pout),
                'opt_mv_long': float(opt_long) if opt_long is not None else None,
                'opt_mv_short': abs(float(opt_short)) if opt_short is not None else None,
            }

        # 首日盈亏：交易软件“累计收益”包含首个交易日（2026-01-05）当天的盯市盈亏，
        # 而日终权益快照已反映当日盈亏；这里用 首日权益 − 首日 PL 构造前一日期初基准，
        # 使从数据起始日开始的区间净盈亏/收益率包含首日盈亏，与软件累计收益一致。
        first_ce_date = min(ce_by_date.keys()) if ce_by_date else None
        if first_ce_date is not None and first_ce_date in fund_by_date:
            first_pl = pl_by_date.get(first_ce_date, 0.0)
            if abs(first_pl) > 1e-9:
                pre_date = first_ce_date - timedelta(days=1)
                base_fr = dict(fund_by_date[first_ce_date])
                base_fr['equity'] = max(0.0, float(base_fr['equity']) - float(first_pl))
                if base_fr.get('dynamic_equity') is not None:
                    base_fr['dynamic_equity'] = float(base_fr['dynamic_equity']) - float(first_pl)
                base_fr['inflow'] = 0.0
                base_fr['outflow'] = 0.0
                base_fr['fee'] = 0.0
                base_fr['margin'] = None
                base_fr['available'] = None
                base_fr['risk'] = None
                base_fr['last_reserve'] = None
                base_fr['opt_float'] = None
                base_fr['fut_float'] = None
                base_fr['opt_pl_tick'] = None
                base_fr['premium_in'] = 0.0
                base_fr['premium_out'] = 0.0
                base_fr['opt_mv_long'] = None
                base_fr['opt_mv_short'] = None
                fund_by_date[pre_date] = base_fr

        all_dates = sorted(set(ce_by_date) | set(trades_by_date) | set(pos_by_date) | set(pl_by_date) | set(offset_days))
        if not all_dates:
            raise ValueError('交易软件导出文件中没有日期数据')
        date_dirs = [(d, '') for d in all_dates]
        days_by_date = {}
        for d in all_dates:
            days_by_date[d] = {
                'date': d,
                'files': {},
                'trades': list(trades_by_date.get(d, [])),
                'positions': list(pos_by_date.get(d, [])),
                'fund': fund_by_date.get(d),
                'sensitivity': None,
                'has_position_file': d in pos_by_date,
                'errors': [],
            }

        extra = {
            'source': 'report',
            'source_label': '交易软件导出',
            'software_account': software_account,
            'software_name': show_name,
            'report_path': report_path,
        }
        if first_ce_date is not None:
            extra['first_fund_date'] = first_ce_date
        return self._assemble_history(
            account, date_dirs, days_by_date, fund_by_date,
            pos_by_date, {}, all_trades, expiry_events, [],
            mult_by_code, mult_by_product, detect_hidden_flows=False, extra=extra
        )

    def _build_history(self, account, account_dir):
        date_dirs = []
        try:
            for name in sorted(os.listdir(account_dir)):
                m = DATE_DIR_RE.match(name)
                if m and os.path.isdir(os.path.join(account_dir, name)):
                    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
                    try:
                        dt = date(y, mo, d)
                    except Exception:
                        continue
                    date_dirs.append((dt, os.path.join(account_dir, name)))
        except Exception:
            date_dirs = []
        date_dirs.sort(key=lambda x: x[0])

        days_by_date = {}
        fund_by_date = {}
        positions_by_date = {}
        sensitivity_by_date = {}
        position_greeks_by_date = {}
        all_trades = []
        load_errors = []
        mult_code_votes = defaultdict(lambda: defaultdict(int))
        mult_product_votes = defaultdict(lambda: defaultdict(int))

        for dt, folder in date_dirs:
            day = _load_day(folder, dt)
            days_by_date[dt] = day
            for err in day['errors']:
                load_errors.append({'date': dt, 'error': err})
            if day['fund'] is not None:
                fund_by_date[dt] = day['fund']
            if day['has_position_file']:
                positions_by_date[dt] = day['positions']
                for p in day['positions']:
                    if p.get('is_option') and p.get('multiplier'):
                        mult_code_votes[p['code']][p['multiplier']] += 1
                        mult_product_votes[p['product']][p['multiplier']] += 1
                for p in day['positions']:
                    p['date'] = dt
            if day['sensitivity'] is not None:
                sensitivity_by_date[dt] = day['sensitivity']
            if day.get('position_greeks'):
                position_greeks_by_date[dt] = day['position_greeks']
            all_trades.extend(day['trades'])

        mult_by_code = {}
        for code, votes in mult_code_votes.items():
            mult_by_code[code] = max(votes.items(), key=lambda kv: kv[1])[0]
        mult_by_product = {}
        for prod, votes in mult_product_votes.items():
            mult_by_product[prod] = max(votes.items(), key=lambda kv: kv[1])[0]

        all_trades.sort(key=lambda t: (t.get('datetime') or datetime.combine(t['date'], datetime.min.time()), t['seq']))

        # ---- 到期事件（连续持仓快照间消失且无平仓成交） ----
        snapshot_dates = sorted(positions_by_date.keys())
        trades_by_date = defaultdict(list)
        for t in all_trades:
            trades_by_date[t['date']].append(t)
        close_codes_by_date = defaultdict(set)
        for dt, ts in trades_by_date.items():
            for t in ts:
                if not t['is_open']:
                    close_codes_by_date[dt].add(t['code'])

        expiry_events = []
        for i in range(len(snapshot_dates) - 1):
            prev_date = snapshot_dates[i]
            next_date = snapshot_dates[i + 1]
            prev_opt = [p for p in positions_by_date[prev_date] if p['is_option'] and p['qty'] > 0]
            if not prev_opt:
                continue
            cur_codes = {p['code'] for p in positions_by_date[next_date] if p['is_option'] and p['qty'] > 0}
            # 收集区间内（prev_date, next_date] 的平仓合约代码
            closed_in_between = set()
            for dt, ts in trades_by_date.items():
                if prev_date < dt <= next_date:
                    closed_in_between |= {t['code'] for t in ts if not t['is_open']}
            gone = []
            for p in prev_opt:
                if p['code'] in cur_codes:
                    continue
                if p['code'] in closed_in_between:
                    continue
                gone.append(p)
            if not gone:
                continue
            groups = defaultdict(list)
            for p in gone:
                groups[p['underlying']].append(p)
            for underlying, rows in groups.items():
                ev = _build_expiry_event(rows, prev_date, next_date, mult_by_code, mult_by_product)
                # 对未配对产生的重复 counted_pnl 修复在 _build_expiry_event 内部完成
                expiry_events.append(ev)

        return self._assemble_history(
            account, date_dirs, days_by_date, fund_by_date,
            positions_by_date, sensitivity_by_date, all_trades,
            expiry_events, load_errors, mult_by_code, mult_by_product,
            position_greeks_by_date=position_greeks_by_date
        )

    def _assemble_history(self, account, date_dirs, days_by_date, fund_by_date,
                          positions_by_date, sensitivity_by_date, all_trades,
                          expiry_events, load_errors, mult_by_code, mult_by_product,
                          detect_hidden_flows=True, extra=None, position_greeks_by_date=None):
        all_trades.sort(key=lambda t: (t.get('datetime') or datetime.combine(t['date'], datetime.min.time()), t['seq']))
        # ---- FIFO 队列与回合 / 单子处理 ----
        queues = defaultdict(deque)
        episodes = []
        active_epi = {}
        carry_in_epis = {}
        stock_samples = []
        futures_samples = []

        def new_episode(underlying, product, market, start_date, incomplete=False):
            epi = {
                'id': len(episodes) + 1,
                'underlying': underlying, 'product': product, 'market': market,
                'start_date': start_date, 'end_date': None, 'status': 'open',
                'incomplete': incomplete,
                'positions': {},  # code -> {'买': qty, '卖': qty}
                'contracts': set(),
                'trades': [], 'fees': 0.0, 'realized_pnl': 0.0,
                'expiry_pnl': 0.0, 'expiry_events': [],
                'has_expiry': False,
                'missing_open_qty': 0.0,
                'missing_open_trades': 0,
            }
            episodes.append(epi)
            return epi

        def epi_pos_add(epi, code, side, qty):
            slot = epi['positions'].setdefault(code, {'买': 0.0, '卖': 0.0})
            slot[side] = slot.get(side, 0.0) + qty

        def epi_pos_reduce(epi, code, side, qty):
            slot = epi['positions'].setdefault(code, {'买': 0.0, '卖': 0.0})
            have = slot.get(side, 0.0)
            shortage = qty - have
            if shortage > 1e-9:
                # 个别平仓找不到窗口内开仓：记录异常量，但不再因此把整个回合判定为不完整
                epi['missing_open_qty'] += shortage
                epi['missing_open_trades'] += 1
            slot[side] = max(0.0, have - qty)

        def epi_is_empty(epi):
            for slot in epi['positions'].values():
                if slot.get('买', 0.0) > 1e-9 or slot.get('卖', 0.0) > 1e-9:
                    return False
            return True

        for t in all_trades:
            code = t['code']
            product = t['product']
            mult = mult_by_code.get(code) or mult_by_product.get(product) or STATIC_MULTIPLIERS.get(product)
            t['multiplier'] = mult
            if t['is_open']:
                fee_per_lot = (t['fee'] / t['qty']) if t['qty'] else 0.0
                queues[(code, t['bs'])].append({
                    'qty': float(t['qty']), 'price': t['price'],
                    'fee_per_lot': fee_per_lot, 'date': t['date']
                })
            else:
                open_side = '买' if t['bs'] == '卖' else '卖'
                q = queues[(code, open_side)]
                rem = float(t['qty'])
                alloc_fee = 0.0
                matched_qty = 0.0
                matched_cost = 0.0
                fifo_pnl = 0.0
                while rem > 1e-9 and q:
                    lot = q[0]
                    take = min(rem, lot['qty'])
                    alloc_fee += take * lot['fee_per_lot']
                    matched_cost += take * lot['price']
                    if mult:
                        if open_side == '买':
                            fifo_pnl += (t['price'] - lot['price']) * take * mult
                        else:
                            fifo_pnl += (lot['price'] - t['price']) * take * mult
                    matched_qty += take
                    rem -= take
                    lot['qty'] -= take
                    if lot['qty'] <= 1e-9:
                        q.popleft()
                t['open_fee_alloc'] = alloc_fee
                t['open_price_match'] = (matched_cost / matched_qty) if matched_qty > 0 else None
                t['missing_open_qty'] = rem
                if t['raw_tick'] is not None:
                    t['gross'] = t['raw_tick']
                    t['gross_method'] = 'tick'
                elif t['raw_pos'] is not None:
                    t['gross'] = t['raw_pos']
                    t['gross_method'] = 'pos'
                elif mult and matched_qty > 0:
                    t['gross'] = fifo_pnl
                    t['gross_method'] = 'fifo'
                else:
                    t['gross'] = 0.0
                    t['gross_method'] = 'missing'

            if t['is_option']:
                if t['market'] == 'index':
                    if not t['is_open']:
                        fee_total = t['fee'] + t['open_fee_alloc']
                        gross = t['gross'] if t['gross'] is not None else 0.0
                        stock_samples.append({
                            'date': t['date'], 'time': t['time'], 'seq': t['seq'],
                            'contract': code, 'product': product, 'underlying': t['underlying'],
                            'dir': t['bs'], 'qty': t['qty'],
                            'open': t['open_price_match'], 'close': t['price'],
                            'gross': gross, 'fee': fee_total,
                            'close_fee': t['fee'], 'open_fee': t['open_fee_alloc'],
                            'net': gross - fee_total,
                            'method': t['gross_method'],
                            'missing_open_qty': t['missing_open_qty'],
                        })
                elif t['market'] == 'commodity':
                    underlying = t['underlying']
                    epi = active_epi.get(underlying)
                    if t['is_open']:
                        if epi is None:
                            epi = new_episode(underlying, product, 'commodity', t['date'])
                            active_epi[underlying] = epi
                        epi['trades'].append(t)
                        epi['fees'] += t['fee']
                        epi_pos_add(epi, code, t['bs'], float(t['qty']))
                        epi['contracts'].add(code)
                    else:
                        open_side = '买' if t['bs'] == '卖' else '卖'
                        if epi is None:
                            # 没有进行中的回合：属于数据窗口前持仓的孤立平仓，
                            # 按标的合并到“窗口前持仓/不完整”回合（不计入胜率）
                            epi = carry_in_epis.get(underlying)
                            if epi is None:
                                epi = new_episode(underlying, product, 'commodity', t['date'], incomplete=True)
                                carry_in_epis[underlying] = epi
                            epi['trades'].append(t)
                            epi['fees'] += t['fee']
                            gross = t['gross'] if t['gross'] is not None else 0.0
                            epi['realized_pnl'] += gross
                            epi_pos_reduce(epi, code, open_side, float(t['qty']))
                            epi['contracts'].add(code)
                            epi['end_date'] = t['date']
                            epi['status'] = 'completed'
                        else:
                            epi['trades'].append(t)
                            epi['fees'] += t['fee']
                            gross = t['gross'] if t['gross'] is not None else 0.0
                            epi['realized_pnl'] += gross
                            epi_pos_reduce(epi, code, open_side, float(t['qty']))
                            epi['contracts'].add(code)
                            if epi_is_empty(epi):
                                epi['end_date'] = t['date']
                                epi['status'] = 'completed'
                                active_epi.pop(underlying, None)
            else:
                if not t['is_open']:
                    fee_total = t['fee'] + t['open_fee_alloc']
                    gross = t['gross'] if t['gross'] is not None else 0.0
                    futures_samples.append({
                        'date': t['date'], 'time': t['time'], 'seq': t['seq'],
                        'contract': code, 'product': product,
                        'dir': t['bs'], 'qty': t['qty'],
                        'open': t['open_price_match'], 'close': t['price'],
                        'gross': gross, 'fee': fee_total,
                        'close_fee': t['fee'], 'open_fee': t['open_fee_alloc'],
                        'net': gross - fee_total,
                        'method': t['gross_method'],
                        'missing_open_qty': t['missing_open_qty'],
                    })

        # ---- 应用到期事件到商品期权回合（股指期权到期只单列展示，不进入商品回合） ----
        expiry_events.sort(key=lambda e: (e['date'], e['underlying']))
        for ev in expiry_events:
            if ev['market'] != 'commodity':
                continue
            underlying = ev['underlying']
            epi = active_epi.get(underlying)
            if epi is None:
                # 窗口前的到期持仓 / 孤立到期：合并到 carry-in 回合
                epi = carry_in_epis.get(underlying)
                if epi is None:
                    epi = new_episode(underlying, ev['product'], 'commodity', ev['date'], incomplete=True)
                    carry_in_epis[underlying] = epi
                epi['market'] = 'commodity'
                epi['status'] = 'completed'
                epi['end_date'] = ev['date']
            epi['has_expiry'] = True
            epi['expiry_pnl'] += ev['pnl']
            epi['expiry_events'].append(ev)
            # 移除到期腿持仓
            leg_qty = defaultdict(float)
            for leg in ev['legs']:
                leg_qty[(leg['code'], leg['side'])] += leg['qty']
                epi['contracts'].add(leg['code'])
            for (code, side), qty in leg_qty.items():
                slot = epi['positions'].setdefault(code, {'买': 0.0, '卖': 0.0})
                slot[side] = max(0.0, slot.get(side, 0.0) - qty)
            if epi_is_empty(epi) and active_epi.get(underlying) is epi:
                epi['end_date'] = ev['date']
                epi['status'] = 'completed'
                active_epi.pop(underlying, None)

        # 同一标的“平旧腿 → 空仓 → 同交易日内再开新腿”（滚动换腿/移仓）仍属于同一波交易：
        # 前一个回合最后一笔成交与下一个回合第一笔成交属于同一交易日（含夜盘与白盘）时合并。
        def _episode_trade_dt(t):
            dt = t.get('datetime')
            if isinstance(dt, datetime):
                return dt
            d = t.get('date')
            if isinstance(d, date):
                return datetime(d.year, d.month, d.day, 15, 0, 0)
            return None

        def _episode_bounds(epi):
            dts = [_episode_trade_dt(t) for t in (epi.get('trades') or [])]
            dts = [d for d in dts if d is not None]
            if dts:
                return min(dts), max(dts)
            ed = epi.get('end_date')
            if isinstance(ed, date):
                dt = datetime(ed.year, ed.month, ed.day, 15, 0, 0)
                return dt, dt
            return None, None

        def _episode_trade_dates(epi):
            trades = epi.get('trades') or []
            if trades:
                ordered = sorted(
                    trades,
                    key=lambda t: (t.get('datetime') or datetime.combine(t['date'], datetime.min.time()), t.get('seq') or 0)
                )
                first_d = ordered[0].get('date')
                last_d = ordered[-1].get('date')
                if isinstance(first_d, date) and isinstance(last_d, date):
                    return first_d, last_d
                return first_d, last_d
            ed = epi.get('end_date')
            return ed, ed

        def _merge_episode_into(acc, nxt):
            acc['trades'] = sorted(
                (acc.get('trades') or []) + (nxt.get('trades') or []),
                key=lambda t: (t.get('datetime') or datetime.combine(t['date'], datetime.min.time()), t.get('seq') or 0)
            )
            acc['fees'] = acc.get('fees', 0.0) + nxt.get('fees', 0.0)
            acc['realized_pnl'] = acc.get('realized_pnl', 0.0) + nxt.get('realized_pnl', 0.0)
            acc['expiry_pnl'] = acc.get('expiry_pnl', 0.0) + nxt.get('expiry_pnl', 0.0)
            acc['has_expiry'] = bool(acc.get('has_expiry') or nxt.get('has_expiry'))
            acc['missing_open_qty'] = acc.get('missing_open_qty', 0.0) + nxt.get('missing_open_qty', 0.0)
            acc['missing_open_trades'] = acc.get('missing_open_trades', 0) + nxt.get('missing_open_trades', 0)
            acc['contracts'] = set(acc.get('contracts') or set()) | set(nxt.get('contracts') or set())
            acc['expiry_events'] = sorted(
                (acc.get('expiry_events') or []) + (nxt.get('expiry_events') or []),
                key=lambda e: (e.get('date') or date.min, e.get('underlying') or '')
            )
            pos = acc.setdefault('positions', {})
            for code, slot in (nxt.get('positions') or {}).items():
                cur = pos.setdefault(code, {'买': 0.0, '卖': 0.0})
                cur['买'] = cur.get('买', 0.0) + slot.get('买', 0.0)
                cur['卖'] = cur.get('卖', 0.0) + slot.get('卖', 0.0)
            acc['start_date'] = min(acc.get('start_date'), nxt.get('start_date')) if acc.get('start_date') else nxt.get('start_date')
            acc['end_date'] = nxt.get('end_date')
            acc['status'] = nxt.get('status')
            acc['incomplete'] = bool(acc.get('incomplete') or nxt.get('incomplete'))

        merge_groups = defaultdict(list)
        for epi in episodes:
            if epi.get('market') == 'commodity' and not epi.get('incomplete'):
                merge_groups[epi.get('underlying')].append(epi)
        removed_ep_ids = set()
        for underlying, group_eps in merge_groups.items():
            if len(group_eps) < 2:
                continue
            group_eps.sort(key=lambda e: ((_episode_bounds(e)[0] or datetime.max), e.get('id')))
            acc = group_eps[0]
            for nxt in group_eps[1:]:
                acc_first_d, acc_last_d = _episode_trade_dates(acc)
                nxt_first_d, nxt_last_d = _episode_trade_dates(nxt)
                if acc_last_d is not None and nxt_first_d is not None and acc_last_d == nxt_first_d:
                    _merge_episode_into(acc, nxt)
                    removed_ep_ids.add(nxt.get('id'))
                else:
                    acc = nxt
        if removed_ep_ids:
            episodes[:] = [e for e in episodes if e.get('id') not in removed_ep_ids]

        # 计算回合净盈亏；只要回合内有开仓记录，即使个别平仓未匹配到开仓，
        # 仍视为可统计回合并记录 missing_open 异常（真正的“窗口前持仓”仅指没有开仓的回合）。
        for epi in episodes:
            has_opens = any(tr['is_open'] for tr in epi['trades'])
            if has_opens:
                epi['incomplete'] = False
            epi['net'] = epi['realized_pnl'] + epi['expiry_pnl'] - epi['fees']
            epi['legs_count'] = len(epi['contracts'])

        hidden_flow_by_date = {}
        if detect_hidden_flows:
            expiry_cash_by_prev = defaultdict(float)
            for ev in expiry_events:
                expiry_cash_by_prev[ev['prev_date']] += ev.get('cash_est', 0.0)
            fund_dates_sorted = sorted(fund_by_date.keys())
            trading_dates = [dt for dt, _ in date_dirs]
            trading_index = {dt: idx for idx, dt in enumerate(trading_dates)}
            for i in range(1, len(fund_dates_sorted)):
                prev_d = fund_dates_sorted[i - 1]
                cur_d = fund_dates_sorted[i]
                if trading_index.get(cur_d, -999) != trading_index.get(prev_d, -999) + 1:
                    continue
                prev_fr = fund_by_date[prev_d]
                cur_fr = fund_by_date[cur_d]
                if cur_fr.get('last_reserve') is None or prev_fr.get('dynamic_equity') is None:
                    continue
                gap = cur_fr['last_reserve'] - prev_fr['dynamic_equity']
                exp_cash = 0.0
                for ev in expiry_events:
                    if prev_d <= ev['prev_date'] < cur_d:
                        exp_cash += ev.get('cash_est', 0.0)
                hidden = gap - exp_cash
                if abs(hidden) >= 1000.0:
                    hidden_flow_by_date[cur_d] = hidden

        history = {
            'account': account,
            'data_start': date_dirs[0][0] if date_dirs else None,
            'data_end': date_dirs[-1][0] if date_dirs else None,
            'dates': [dt for dt, _ in date_dirs],
            'days_by_date': days_by_date,
            'fund_by_date': fund_by_date,
            'positions_by_date': positions_by_date,
            'sensitivity_by_date': sensitivity_by_date,
            'position_greeks_by_date': position_greeks_by_date or {},
            'trades': all_trades,
            'episodes': episodes,
            'stock_samples': stock_samples,
            'futures_samples': futures_samples,
            'expiry_events': expiry_events,
            'load_errors': load_errors,
            'mult_by_code': mult_by_code,
            'mult_by_product': mult_by_product,
            'first_fund_date': min(fund_by_date.keys()) if fund_by_date else None,
            'last_fund_date': max(fund_by_date.keys()) if fund_by_date else None,
            'hidden_flow_by_date': hidden_flow_by_date,
        }
        if extra:
            history.update(extra)
        return history


    # ---------- Meta ----------
    def _build_periods(self, history):
        dates = history['dates']
        data_start = history['data_start']
        data_end = history['data_end']
        if not dates or data_start is None or data_end is None:
            return {'week': [], 'month': [], 'year': []}
        week_groups = defaultdict(list)
        month_groups = defaultdict(list)
        year_groups = defaultdict(list)
        for d in dates:
            iso = d.isocalendar()
            week_groups[(iso[0], iso[1])].append(d)
            month_groups[(d.year, d.month)].append(d)
            year_groups[d.year].append(d)

        weeks = []
        for (iy, iw), ds in week_groups.items():
            first_d = ds[0]
            monday = first_d - timedelta(days=first_d.weekday())
            sunday = monday + timedelta(days=6)
            start = max(monday, data_start)
            end = min(sunday, data_end)
            label = f"{iy:04d}-W{iw:02d}"
            weeks.append({
                'value': label, 'label': label,
                'start': start.isoformat(), 'end': end.isoformat(),
                'range': f"{_fmt_md(start)} – {_fmt_md(end)} · {len(ds)} 个交易日"
            })
        weeks.sort(key=lambda x: x['start'], reverse=True)

        months = []
        for (y, m), ds in month_groups.items():
            last_day = calendar.monthrange(y, m)[1]
            start = max(date(y, m, 1), data_start)
            end = min(date(y, m, last_day), data_end)
            label = f"{y:04d}-{m:02d}"
            months.append({
                'value': label, 'label': label,
                'start': start.isoformat(), 'end': end.isoformat(),
                'range': f"{_fmt_dot(start)} – {_fmt_dot(end)} · {len(ds)} 个交易日"
            })
        months.sort(key=lambda x: x['start'], reverse=True)

        years = []
        for y, ds in year_groups.items():
            start = max(date(y, 1, 1), data_start)
            end = min(date(y, 12, 31), data_end)
            label = f"{y} 年度"
            years.append({
                'value': str(y), 'label': label,
                'start': start.isoformat(), 'end': end.isoformat(),
                'range': f"{_fmt_dot(start)} – {_fmt_dot(end)} · {len(ds)} 个交易日"
            })
        years.sort(key=lambda x: x['start'], reverse=True)
        return {'week': weeks, 'month': months, 'year': years}

    def get_meta(self, account, source='csv'):
        src = self._norm_source(source)
        history, _ = self._get_history(account, src)
        periods = self._build_periods(history)
        return {
            'account': account,
            'source': src,
            'sourceLabel': '交易软件导出' if src == 'report' else 'CSV 数据',
            'reportAvailable': bool(self._report_data_path()),
            'softwareAccount': history.get('software_account'),
            'data_start': history['data_start'].isoformat() if history['data_start'] else None,
            'data_end': history['data_end'].isoformat() if history['data_end'] else None,
            'first_fund_date': history['first_fund_date'].isoformat() if history['first_fund_date'] else None,
            'last_fund_date': history['last_fund_date'].isoformat() if history['last_fund_date'] else None,
            'dates_count': len(history['dates']),
            'periods': periods,
        }

    # ---------- 区间权益 / 收益 ----------
    def _equity_window(self, history, start, end, basis='incl'):
        fund = history['fund_by_date']
        if not fund:
            return None
        fdates = sorted(fund.keys())
        base = None
        for d in fdates:
            if d < start:
                base = d
            else:
                break
        if base is None:
            in_range = [d for d in fdates if start <= d <= end]
            if not in_range:
                return None
            base = in_range[0]
        base_fr = fund[base]
        base_val = _fund_value(base_fr, basis)
        base_equity = base_val or 0.0
        points = [{
            'date': base, 'label': '期初', 'value': base_val,
            'adjValue': base_val, 'nav': 1.0,
            'flow_in': 0.0, 'flow_out': 0.0
        }]
        returns = []
        prev = base_val
        adj_prev = base_val
        hidden_flow = history.get('hidden_flow_by_date') or {}
        # 基准日在区间之前时，基准日到区间起点之间可能发生的资金划转不应漏掉；
        # 这里按资金日序列逐日应用 effective flow（含检测到的未入账划转）。
        for d in fdates:
            if d <= base or d > end or d < start:
                continue
            fr = fund[d]
            cur_val = _fund_value(fr, basis)
            hid = float(hidden_flow.get(d, 0.0))
            eff_in = fr['inflow'] + (hid if hid > 0 else 0.0)
            eff_out = fr['outflow'] + (-hid if hid < 0 else 0.0)
            factor = ((cur_val - eff_in + eff_out) / prev) if prev else 1.0
            r = (factor - 1.0) * 100.0
            amt = cur_val - prev - eff_in + eff_out
            adj_cur = adj_prev * factor
            points.append({
                'date': d, 'label': _fmt_md(d), 'value': cur_val,
                'adjValue': adj_cur,
                'nav': (adj_cur / base_equity) if base_equity else 1.0,
                'flow_in': eff_in, 'flow_out': eff_out
            })
            returns.append({'date': d, 'label': _fmt_md(d), 'pct': r, 'amount': amt})
            prev = cur_val
            adj_prev = adj_cur
        if len(points) == 1:
            # 只有一个基准快照，无区间变动
            pass
        flows_in = sum(p['flow_in'] for p in points[1:])
        flows_out = sum(p['flow_out'] for p in points[1:])
        net_pnl = points[-1]['value'] - points[0]['value'] - flows_in + flows_out
        ret_pct = 0.0
        factor = 1.0
        for r in returns:
            factor *= (1.0 + r['pct'] / 100.0)
        if returns:
            ret_pct = (factor - 1.0) * 100.0
        # 回撤
        peak = None
        peak_label = points[0]['label']
        max_dd = {'amount': 0.0, 'pct': 0.0, 'peakLabel': points[0]['label'], 'troughLabel': points[0]['label']}
        dd_series = []
        for p in points:
            v = p.get('adjValue', p['value'])
            if peak is None or v > peak:
                peak = v
                peak_label = p['label']
            dd_pct = (v / peak - 1.0) * 100.0 if peak else 0.0
            dd_series.append({'label': p['label'], 'pct': dd_pct})
            if dd_pct < max_dd['pct']:
                max_dd = {
                    'amount': v - peak, 'pct': dd_pct,
                    'peakLabel': peak_label, 'troughLabel': p['label']
                }
        return {
            'points': points, 'returns': returns,
            'flows_in': flows_in, 'flows_out': flows_out,
            'netPnl': net_pnl, 'retPct': ret_pct,
            'maxDD': max_dd, 'ddSeries': dd_series,
            'base_date': base,
            'hasReturns': len(returns) > 0,
        }

    # ---------- 收益图视图 ----------
    def _build_returns_view(self, dim, start, end, returns, period_label, trading_days):
        if not returns:
            return {
                'type': 'empty',
                'title': '周期收益',
                'sub': '所选区间资金快照不足，无法计算周期收益',
                'foot': '需要至少两个资金快照（含期初基准）才能计算收益。',
                'bars': [], 'compact': False
            }
        same_month = start.year == end.year and start.month == end.month
        if dim == 'month' or (dim == 'custom' and same_month):
            year = start.year
            month = start.month
            by_day = {}
            for r in returns:
                d = r['date']
                if d.year == year and d.month == month:
                    by_day[str(d.day)] = {'label': r['label'], 'pct': _round2(r['pct']), 'amount': r['amount']}
            cal = {
                'year': year, 'monthIndex': month - 1,
                'fromDay': start.day, 'asOf': end.day,
                'byDay': by_day
            }
            title = '日收益日历热力图'
            if dim == 'month':
                sub = f"{year} 年 {month} 月 · 颜色越深幅度越大（截至 {end.day} 日）"
            else:
                sub = f"{year} 年 {month} 月 · 自定义区间 {period_label}（{trading_days} 个交易日）"
            return {
                'type': 'calendar', 'title': title, 'sub': sub,
                'foot': '表格单元为当日收益率；周末、区间外或缺失资金快照的日期留空，颜色越深幅度越大。',
                'cal': cal
            }

        def group_returns(id_fn, label_fn):
            groups = []
            cur_key = None
            cur = None
            for r in returns:
                key = id_fn(r['date'])
                if key != cur_key:
                    if cur is not None:
                        groups.append(cur)
                    cur_key = key
                    cur = {'key': key, 'label': label_fn(r['date']), 'factor': 1.0, 'amount': 0.0}
                cur['factor'] *= (1.0 + r['pct'] / 100.0)
                cur['amount'] += r['amount']
            if cur is not None:
                groups.append(cur)
            return [{'label': g['label'], 'pct': (g['factor'] - 1.0) * 100.0, 'amount': g['amount']} for g in groups]

        if dim == 'week' or (dim == 'custom' and trading_days <= 15):
            bars = [{'label': r['label'], 'pct': r['pct'], 'amount': r['amount']} for r in returns]
            title = '日收益表现'
            sub = f"{period_label} · {len(bars)} 个交易日 · 单位：%"
            foot = '日收益按日终权益计算；空仓日仍计入权益变化，缺失资金快照的交易日不显示。'
        elif dim == 'year':
            bars = group_returns(lambda d: (d.year, d.month), lambda d: f"{d.month:02d}月")
            title = '月度收益表现'
            sub = f"{period_label} · {len(bars)} 个月 · 单位：%"
            foot = '月度收益由区间内日收益复利聚合；首月 / 末月按所选区间交易日计算，可能为部分月份。'
        elif dim == 'custom' and trading_days <= 100:
            def week_anchor(d):
                return d - timedelta(days=d.weekday())
            bars = group_returns(week_anchor, lambda d: _fmt_md(d - timedelta(days=d.weekday())))
            title = '周收益表现'
            sub = f"按自然周聚合 · 共 {len(bars)} 周 · 单位：%"
            foot = '周收益由周内交易日收益复利聚合；首末周按所选区间交易日计算，可能为不完整周。'
        else:
            multi_year = start.year != end.year
            bars = group_returns(
                lambda d: (d.year, d.month),
                (lambda d: f"{d.year % 100:02d}.{d.month:02d}") if multi_year else (lambda d: f"{d.month:02d}月")
            )
            title = '月度收益表现'
            sub = f"按自然月聚合 · 共 {len(bars)} 个月 · 单位：%"
            foot = '月收益由月内交易日收益复利聚合；首月 / 末月按所选区间交易日计算，为部分月份。'
        return {
            'type': 'bars', 'title': title, 'sub': sub, 'foot': foot,
            'bars': bars, 'compact': len(bars) > 12
        }

    # ---------- 区间概览 ----------
    def get_overview(self, account, dim='custom', start_str=None, end_str=None, basis='incl', source='csv'):
        if dim not in ('week', 'month', 'year', 'custom'):
            dim = 'custom'
        src = self._norm_source(source)
        # 已废弃“结算权益”口径，统一使用含期权市值的动态权益
        basis = 'incl'
        history, fp = self._get_history(account, src)
        if history['data_start'] is None or history['data_end'] is None:
            raise ValueError('账户暂无数据')
        if not start_str or not end_str:
            if dim == 'custom':
                # 自定义区间缺省：最近 1 个自然月
                end_d = history['data_end']
                start_d = max(history['data_start'], date(end_d.year, end_d.month, 1))
            else:
                periods = self._build_periods(history).get(dim) or []
                if not periods:
                    raise ValueError('所选周期暂无数据')
                start_d = _parse_date_iso(periods[0]['start'])
                end_d = _parse_date_iso(periods[0]['end'])
        else:
            start_d = _parse_date_iso(start_str)
            end_d = _parse_date_iso(end_str)
            if start_d is None or end_d is None:
                raise ValueError('日期格式错误')
            if start_d > end_d:
                raise ValueError('开始日期不能晚于结束日期')
        data_start = history['data_start']
        data_end = history['data_end']
        start_d = max(start_d, data_start)
        end_d = min(end_d, data_end)
        if start_d > end_d:
            raise ValueError('所选区间超出数据范围')
        data_dates = [d for d in history['dates'] if start_d <= d <= end_d]
        if not data_dates:
            raise ValueError('所选区间没有交易数据')
        trading_days = len(data_dates)

        cache_key = (account, src, dim, start_d.isoformat(), end_d.isoformat(), basis)
        with self._lock:
            cached = self._overview_cache.get(cache_key)
            if cached and cached['fp'] == fp:
                return cached['data']

        result = self._build_overview(account, history, dim, start_d, end_d, data_dates, trading_days, basis)
        with self._lock:
            if len(self._overview_cache) > 128:
                try:
                    self._overview_cache.pop(next(iter(self._overview_cache)))
                except Exception:
                    pass
            self._overview_cache[cache_key] = {'fp': fp, 'data': result}
        return result

    def get_episode_detail(self, account, episode_id, source='csv'):
        history, _ = self._get_history(account, self._norm_source(source))
        try:
            episode_id = int(episode_id)
        except Exception:
            raise ValueError('回合 ID 无效')
        epi = None
        for e in history.get('episodes', []):
            if e.get('id') == episode_id:
                epi = e
                break
        if epi is None:
            raise ValueError('回合不存在')
        end_d = epi.get('end_date') or epi.get('start_date')
        multi_year = epi['start_date'].year != end_d.year if end_d else False
        return _make_episode_detail(epi, multi_year)

    def _build_overview(self, account, history, dim, start_d, end_d, data_dates, trading_days, basis='incl'):
        multi_year = start_d.year != end_d.year
        data_start = history['data_start']
        data_end = history['data_end']

        # ---- 周期展示信息 ----
        if dim == 'week':
            iso = start_d.isocalendar()
            period_label = f"{iso[0]:04d}-W{iso[1]:02d}"
            range_text = f"{_fmt_md(start_d)} – {_fmt_md(end_d)} · {trading_days} 个交易日"
        elif dim == 'month':
            period_label = f"{start_d.year:04d}-{start_d.month:02d}"
            range_text = f"{_fmt_dot(start_d)} – {_fmt_dot(end_d)} · {trading_days} 个交易日"
        elif dim == 'year':
            period_label = f"{start_d.year} 年度"
            range_text = f"{_fmt_dot(start_d)} – {_fmt_dot(end_d)} · {trading_days} 个交易日"
        else:
            same_y = start_d.year == end_d.year
            period_label = f"{_fmt_dot(start_d)} – " + (_fmt_md(end_d) if same_y else _fmt_dot(end_d))
            range_text = f"{_fmt_dot(start_d)} – {_fmt_dot(end_d)} · 自定义区间（{trading_days} 个交易日）"
        first_fund_d = history.get('first_fund_date')
        if first_fund_d is not None and start_d < first_fund_d <= end_d:
            range_text = range_text + f" · 资金/收益自 {_fmt_dot(first_fund_d)} 起"
        period = {
            'label': period_label,
            'range': range_text,
            'coverage': f"{_fmt_dot(start_d)} – {_fmt_dot(end_d)}",
            'start': start_d.isoformat(),
            'end': end_d.isoformat()
        }

        # ---- 权益与收益 ----
        window = self._equity_window(history, start_d, end_d, basis)
        has_equity = window is not None
        if window is not None:
            net_pnl = window['netPnl']
            ret_pct = window['retPct']
            end_equity = window['points'][-1]['value']
            max_dd = window['maxDD']
            change = None
            prev_win = None
            if dim in ('week', 'month', 'year'):
                periods = self._build_periods(history).get(dim) or []
                cur_idx = None
                for _i, _p in enumerate(periods):
                    if _p['start'] == start_d.isoformat() and _p['end'] == end_d.isoformat():
                        cur_idx = _i
                        break
                if cur_idx is not None and cur_idx + 1 < len(periods):
                    _pp = periods[cur_idx + 1]
                    prev_win = self._equity_window(history, _parse_date_iso(_pp['start']), _parse_date_iso(_pp['end']), basis)
            if prev_win is None:
                duration = (end_d - start_d).days + 1
                prev_end = start_d - timedelta(days=1)
                prev_start = prev_end - timedelta(days=duration - 1)
                prev_win = self._equity_window(history, prev_start, prev_end, basis)
            if prev_win is not None and prev_win.get('hasReturns'):
                change = net_pnl - prev_win['netPnl']
            series = window['points']
            dt_series = window['ddSeries']
            flows = {'in': window['flows_in'], 'out': window['flows_out']}
            returns = window['returns']
        else:
            net_pnl = None
            ret_pct = None
            end_equity = None
            max_dd = {'amount': 0.0, 'pct': 0.0, 'peakLabel': '期初', 'troughLabel': '期初'}
            change = None
            series = []
            dt_series = []
            flows = {'in': 0.0, 'out': 0.0}
            returns = []
        returns_view = self._build_returns_view(dim, start_d, end_d, returns, period_label, trading_days)

        # ---- 交易 / 回合 / 单子 ----
        range_trades = [t for t in history['trades'] if start_d <= t['date'] <= end_d]
        fee_total = sum(t['fee'] for t in range_trades)
        if not range_trades and history['fund_by_date']:
            fee_total = sum(
                fr['fee'] for d, fr in history['fund_by_date'].items() if start_d <= d <= end_d
            )

        episodes = history['episodes']
        completed_eps = [
            e for e in episodes
            if e['status'] == 'completed' and not e['incomplete'] and
            e['end_date'] is not None and start_d <= e['end_date'] <= end_d
        ]
        completed_eps.sort(key=lambda e: (e['end_date'], e['start_date'], e['id']))
        incomplete_touch = [
            e for e in episodes
            if e['incomplete'] and e['start_date'] <= end_d and
            (e['end_date'] is None or e['end_date'] >= start_d)
        ]
        holding_eps = [
            e for e in episodes
            if (e['end_date'] is None or e['end_date'] > end_d) and e['start_date'] <= end_d
            and not e['incomplete']
        ]

        comm_nets = [e['net'] for e in completed_eps]
        comm_stats = _calc_stats(comm_nets)
        comm_streak = _calc_loss_streak(comm_nets)
        comm_streak_start = None
        comm_streak_end = None
        if comm_streak['max_start_idx'] >= 0:
            comm_streak_start = completed_eps[comm_streak['max_start_idx']]['end_date'].isoformat()
            comm_streak_end = completed_eps[comm_streak['max_end_idx']]['end_date'].isoformat()
        avg_hold = 0.0
        if completed_eps:
            holds = [max(1, (e['end_date'] - e['start_date']).days + 1) for e in completed_eps]
            avg_hold = sum(holds) / len(holds)

        stock_all = history['stock_samples']
        stock_range = [s for s in stock_all if start_d <= s['date'] <= end_d]
        stock_nets = [s['net'] for s in stock_range]
        stock_stats = _calc_stats(stock_nets)
        futures_all = history['futures_samples']
        futures_range = [f for f in futures_all if start_d <= f['date'] <= end_d]
        futures_nets = [f['net'] for f in futures_range]
        futures_stats = _calc_stats(futures_nets)

        # 明细表行（全部返回，前端分页；回合的逐笔交易过程由独立接口按需加载）
        comm_rows_sorted = sorted(
            completed_eps,
            key=lambda e: (e['end_date'], e['start_date'], e['id']),
            reverse=True
        )
        comm_rows = []
        for e in comm_rows_sorted:
            days = max(1, (e['end_date'] - e['start_date']).days + 1)
            if e['has_expiry']:
                note = '含到期行权'
            elif e['net'] >= 0:
                note = '正常平仓'
            else:
                note = '亏损平仓'
            comm_rows.append({
                'id': e['id'],
                'product': e['underlying'],
                'variety': e['product'],
                'start': _fmt_short_date(e['start_date'], multi_year),
                'end': _fmt_short_date(e['end_date'], multi_year),
                'start_raw': e['start_date'].isoformat(),
                'end_raw': e['end_date'].isoformat(),
                'legs': e.get('legs_count', len(e['contracts'])),
                'fee': _round2(e['fees']),
                'pnl': _round2(e['net']),
                'days': days,
                'note': note,
                'realized': _round2(e['realized_pnl']),
                'expiryPnl': _round2(e['expiry_pnl']),
                'tradeCount': len(e['trades']),
                'expiryCount': len(e.get('expiry_events', [])),
            })

        stock_sorted = sorted(
            stock_range,
            key=lambda s: (s['date'], s['time'], s['seq']),
            reverse=True
        )
        stock_rows = []
        for s in stock_sorted:
            stock_rows.append({
                'date': _fmt_short_date(s['date'], multi_year),
                'date_raw': s['date'].isoformat(),
                'variety': s['product'],
                'contract': s['contract'],
                'dir': s['dir'],
                'qty': s['qty'],
                'open': round(s['open'], 4) if s['open'] is not None else None,
                'close': round(s['close'], 4),
                'gross': _round2(s['gross']),
                'fee': _round2(s['fee']),
                'net': _round2(s['net']),
            })

        # ---- 品种胜率 / 盈亏比（同一品种的商品期权、股指期权与期货合并统计） ----
        product_stats = []
        product_samples = defaultdict(list)
        product_kind_counts = defaultdict(lambda: defaultdict(int))
        for e in completed_eps:
            product_samples[e['product']].append(e['net'])
            product_kind_counts[e['product']]['commodity'] += 1
        for s in stock_range:
            product_samples[s['product']].append(s['net'])
            product_kind_counts[s['product']]['stock'] += 1
        for f in futures_range:
            product_samples[f['product']].append(f['net'])
            product_kind_counts[f['product']]['futures'] += 1

        kind_meta = {
            'commodity': ('商品期权 · 回合', 'blue', '商品期权'),
            'stock': ('股指期权 · 单子', 'purple', '股指期权'),
            'futures': ('期货 · 平仓单', 'amber', '期货'),
        }
        kind_label = {'commodity': '商品期权', 'stock': '股指期权', 'futures': '期货'}
        for product, nets in product_samples.items():
            st = _calc_stats(nets)
            kinds = [k for k in ('commodity', 'stock', 'futures') if product_kind_counts[product].get(k, 0) > 0]
            comp_parts = []
            for k in kinds:
                cnt = product_kind_counts[product][k]
                if k == 'commodity':
                    comp_parts.append(f"{kind_label[k]} {cnt} 回合")
                else:
                    comp_parts.append(f"{kind_label[k]} {cnt} 笔")
            composition = ' + '.join(comp_parts)
            if len(kinds) == 1:
                p_basis, tone, note = kind_meta[kinds[0]]
            else:
                p_basis, tone, note = '合并口径', 'muted', '合并口径'
            product_stats.append({
                'name': product,
                'kind': 'mixed' if len(kinds) > 1 else kinds[0],
                'basis': p_basis,
                'tone': tone,
                'note': note,
                'composition': composition,
                'n': st['n'],
                'wins': st['wins'],
                'losses': st['losses'],
                'winRate': st['winRate'],
                'payoff': st['payoff'],
                'pf': st['pf'],
                'avgWin': st['avgWin'],
                'avgLoss': st['avgLoss'],
                'net': st['sum'],
                'expectancy': st['expectancy'],
                'breakevenWinRate': st['breakevenWinRate'],
                'edge': st['edge'],
                'winRateLow': st['winRateLow'],
                'winRateHigh': st['winRateHigh'],
                'sampleGrade': st['sampleGrade'],
            })

        product_stats.sort(key=lambda p: p['net'], reverse=True)

        ranks = []
        for p in product_stats:
            ranks.append({'name': p['name'], 'note': p['note'], 'val': p['net']})

        comm_sum = sum(comm_nets)
        stock_sum = sum(stock_nets)
        fut_sum = sum(futures_nets)
        sources = [
            {'name': '商品期权', 'note': '回合口径 · 含到期最大获利', 'val': comm_sum, 'color': '#64b5f6'},
            {'name': '股指期权', 'note': '每笔平仓单子口径', 'val': stock_sum, 'color': '#9575cd'},
            {'name': '期货品种', 'note': '平仓成交单口径', 'val': fut_sum, 'color': '#4dd0e1'},
        ]
        if has_equity and net_pnl is not None:
            other = net_pnl - comm_sum - stock_sum - fut_sum
            if abs(other) > 0.005:
                sources.append({
                    'name': '浮动及其他', 'note': '未平仓浮盈变动 / 账实差额',
                    'val': other, 'color': '#ffb74d'
                })

        # ---- 到期结算 ----
        exp_range = [e for e in history['expiry_events'] if start_d <= e['date'] <= end_d]
        exp_rows = []
        exp_summary = {'count': len(exp_range), 'gross': 0.0, 'net': 0.0, 'diff': 0.0, 'premium': 0.0}
        for ev in exp_range:
            if ev['gross'] is not None:
                exp_summary['gross'] += ev['gross']
            if ev['premium_cost'] is not None:
                exp_summary['premium'] += ev['premium_cost']
            exp_summary['net'] += ev['pnl']
            exp_summary['diff'] += ev['diff']
            exp_rows.append({
                'date': _fmt_short_date(ev['date'], multi_year),
                'date_raw': ev['date'].isoformat(),
                'market': '商品期权' if ev['market'] == 'commodity' else '股指期权',
                'legs': ev['legs_text'],
                'lots': int(round(ev['lots'])) if abs(ev['lots'] - round(ev['lots'])) < 1e-6 else round(ev['lots'], 2),
                'formula': ev['formula_text'],
                'gross': round(ev['gross'], 2) if ev['gross'] is not None else None,
                'premium': round(ev['premium_cost'], 2) if ev['premium_cost'] is not None else None,
                'net': round(ev['pnl'], 2),
                'check': round(ev['float_pnl'], 2),
                'diff': round(ev['diff'], 2),
                'method': ev['method'],
                'bucket': ev['bucket'],
            })
        exp_rows.sort(key=lambda r: r['date'], reverse=True)

        # ---- 风险与资金 ----
        fund_range = sorted([(d, fr) for d, fr in history['fund_by_date'].items() if start_d <= d <= end_d], key=lambda x: x[0])
        risk_labels, risk_vals, margin_vals = [], [], []
        for d, fr in fund_range:
            risk_labels.append(_fmt_md(d))
            risk_vals.append(_round2(fr['risk']) if fr.get('risk') is not None else 0.0)
            if fr.get('margin') is not None and fr.get('equity'):
                margin_vals.append(_round2(fr['margin'] / fr['equity'] * 100.0))
            else:
                margin_vals.append(0.0)
        risk_peak = max(risk_vals) if risk_vals else 0.0
        margin_peak = max(margin_vals) if margin_vals else 0.0

        if returns:
            worst_r = min(returns, key=lambda r: r['pct'])
            worst = {'pct': worst_r['pct'], 'amount': worst_r['amount'], 'label': worst_r['label']}
        else:
            worst = {'pct': 0.0, 'amount': 0.0, 'label': '—'}
        cur_run = 0
        max_run = 0
        for s in stock_range:
            if s['net'] < 0:
                cur_run += 1
                if cur_run > max_run:
                    max_run = cur_run
            else:
                cur_run = 0

        # 权利金收支分桶
        prem_labels, prem_income, prem_expense = [], [], []
        if fund_range:
            span = (end_d - start_d).days
            buckets = []
            bucket_map = {}
            for d, fr in fund_range:
                if span <= 14:
                    key, label = d, _fmt_md(d)
                elif span <= 120:
                    monday = d - timedelta(days=d.weekday())
                    key, label = monday, _fmt_md(monday)
                else:
                    key = (d.year, d.month)
                    label = f"{d.year % 100:02d}.{d.month:02d}" if multi_year else f"{d.month:02d}月"
                if key not in bucket_map:
                    bucket_map[key] = len(buckets)
                    buckets.append({'label': label, 'income': 0.0, 'expense': 0.0})
                b = buckets[bucket_map[key]]
                b['income'] += fr.get('premium_in', 0.0) or 0.0
                b['expense'] += fr.get('premium_out', 0.0) or 0.0
            for b in buckets:
                prem_labels.append(b['label'])
                prem_income.append(round(b['income'], 2))
                prem_expense.append(round(b['expense'], 2))

        # Greeks
        greeks = []
        sens_dates = sorted(history['sensitivity_by_date'].keys())
        in_range_sens = [d for d in sens_dates if start_d <= d <= end_d]
        if in_range_sens:
            latest_sens_date = in_range_sens[-1]
        else:
            earlier = [d for d in sens_dates if d <= end_d]
            latest_sens_date = earlier[-1] if earlier else None
        if latest_sens_date is not None:
            hist_dates = [d for d in sens_dates if d <= latest_sens_date][-18:]
            latest = history['sensitivity_by_date'][latest_sens_date]
            def series_for(key):
                vals = [float(history['sensitivity_by_date'][d].get(key, 0.0) or 0.0) for d in hist_dates]
                if len(vals) == 1:
                    vals = [vals[0], vals[0]]
                return vals
            delta_v = latest.get('delta', 0.0) or 0.0
            gamma_v = latest.get('gamma', 0.0) or 0.0
            vega_v = latest.get('vega', 0.0) or 0.0
            theta_v = latest.get('theta', 0.0) or 0.0
            greeks = [
                {'name': 'Delta', 'display': _fmt_signed(delta_v, 1), 'sub': '$Delta ' + _fmt_money_cny(latest.get('d_delta', 0.0)), 'color': '#64b5f6', 'series': series_for('delta')},
                {'name': 'Gamma', 'display': f"{gamma_v:.2f}", 'sub': '1%$Gamma ' + _fmt_money_cny(latest.get('gamma_1pct', 0.0)), 'color': '#ffb74d', 'series': series_for('gamma')},
                {'name': 'Vega', 'display': f"{vega_v:,.0f}", 'sub': '$Vega ' + _fmt_money_cny(latest.get('d_vega', 0.0)), 'color': '#9575cd', 'series': series_for('vega')},
                {'name': 'Theta', 'display': ('+' if theta_v > 0 else '') + f"{theta_v:,.0f}", 'sub': '$Theta ' + _fmt_money_cny(latest.get('d_theta', 0.0)), 'color': '#4dd0e1', 'series': series_for('theta')},
            ]

        # ---- 异常计数 / 说明 ----
        missing_tick_range = [t for t in range_trades if (not t['is_open']) and t.get('raw_tick') is None]
        missing_open_closes = [t for t in range_trades if (not t['is_open']) and (t.get('missing_open_qty') or 0) > 1e-6 and t['is_option']]
        futures_trade_count = len([t for t in range_trades if not t['is_option']])
        anomaly_count = len(missing_tick_range) + len(missing_open_closes)

        first_fund = history['first_fund_date']
        early_no_fund = []
        if first_fund is not None:
            for d in history['dates']:
                if d < first_fund:
                    day = history['days_by_date'].get(d)
                    if day and (day['trades'] or day['positions'] or day['fund']):
                        early_no_fund.append(d)

        quality = [
            {'label': '数据覆盖', 'value': period['coverage'], 'sub': f"{period_label} · 交易 / 持仓 / 敏感度 / 资金"},
            {'label': '资金数据起始', 'value': _fmt_dot(first_fund) if first_fund else '—', 'sub': '动态权益(含 期权) 口径'},
            {'label': '未完成回合', 'value': f"{len(incomplete_touch)} 个", 'sub': '不完整 · 不计入胜率'},
            {'label': '持有中回合', 'value': f"{len(holding_eps)} 个", 'sub': '期末仍持有 · 单列展示'},
            {'label': '异常记录', 'value': f"{anomaly_count} 条", 'sub': '逐笔盈亏缺失 / 开仓未匹配'},
            {'label': '到期校验差异', 'value': _fmt_money_cny(exp_summary['diff'], 2), 'sub': '最大获利 vs 到期日浮动盈亏'},
        ]

        notes = []
        src = history.get('source') or 'csv'
        if src == 'report':
            notes.append({
                'tag': '数据源', 'tone': 'blue',
                'text': f"当前统计来自交易软件导出数据 DATA.js（账户 {history.get('software_account') or '—'}，{history.get('software_name') or ''}），成交、平仓配对盈亏、持仓、行权与权益均取自导出文件，沿用 CSV 数据源的回合/单子/胜率/盈亏比统计逻辑；权益口径为动态权益（含期权市值），区间净盈亏计入首个交易日（2026-01-05）盈亏，与交易软件“累计收益”口径一致。"
            })
        else:
            notes.append({
                'tag': '数据源', 'tone': 'blue',
                'text': '当前统计来自每日收盘后导入的 CSV 数据（data/<账户>/<日期>/），权益口径为动态权益（含期权市值）。'
            })
        if first_fund is not None and early_no_fund:
            notes.append({
                'tag': '提示', 'tone': 'amber',
                'text': f"资金数据自 {_fmt_dot(first_fund)} 开始，此前 {len(early_no_fund)} 个交易日无 实时资金.csv 快照：交易统计（回合 / 单子 / 品种盈亏）已包含该区间，权益、收益、回撤自 {_fmt_dot(first_fund)} 起计算；如需纳入更早区间收益，请补充对应日期的 实时资金.csv。"
            })
        missing_fund_dates = [
            d for d in history['dates']
            if start_d <= d <= end_d and d not in history['fund_by_date']
        ]
        if missing_fund_dates:
            notes.append({
                'tag': '提示', 'tone': 'amber',
                'text': f"区间内有 {len(missing_fund_dates)} 个交易日缺少 实时资金.csv（{_fmt_dot(missing_fund_dates[0])} 至 {_fmt_dot(missing_fund_dates[-1])} 期间间断）：交易统计完整，但资金收益/回撤仅按现有资金快照计算；缺失期间若存在未体现在入金/出金列的划转，将无法识别并会扭曲区间净盈亏（特别是含期权市值口径年度值），请补齐对应日期资金文件后自动恢复。"
            })
        if not has_equity:
            notes.append({
                'tag': '提示', 'tone': 'amber',
                'text': '所选区间没有资金快照（或数据不足），权益、收益与回撤指标暂不可用，交易统计仍按所选区间展示。'
            })
        hidden_range = [
            (d, history.get('hidden_flow_by_date', {}).get(d, 0.0))
            for d in sorted(history.get('hidden_flow_by_date', {}).keys())
            if start_d <= d <= end_d and abs(history['hidden_flow_by_date'].get(d, 0.0)) >= 1000.0
        ]
        if hidden_range:
            hidden_net = sum(v for _, v in hidden_range)
            notes.append({
                'tag': '口径', 'tone': 'blue',
                'text': f"检测到 {len(hidden_range)} 个交易日存在未体现在入金/出金列的资金变动（净额 {_fmt_money_cny(hidden_net)}），已按上次结算准备金与上一日动态权益差额并扣除期权到期结算转现金后，计入当日出入金并剔除收益影响。"
            })
        if missing_tick_range:
            notes.append({
                'tag': '已处理', 'tone': 'green',
                'text': f"平仓盈亏(逐笔) 缺失 {len(missing_tick_range)} 笔，已用平仓盈亏或 FIFO 兜底并保留异常标记。"
            })
        if missing_open_closes:
            notes.append({
                'tag': '提示', 'tone': 'amber',
                'text': f"期权有 {len(missing_open_closes)} 笔平仓未匹配到窗口内开仓记录：开仓手续费按 0 分摊，商品回合仍按实际平仓盈亏计入（异常量单独记录）。"
            })
        if futures_trade_count > 0:
            notes.append({
                'tag': '口径', 'tone': 'blue',
                'text': f"期货成交 {futures_trade_count} 笔已归入品种盈亏统计，未进入期权回合 / 单子胜率样本。"
            })
        if exp_range:
            diff_txt = ''
            if abs(exp_summary['diff']) > 0.01:
                diff_txt = f"校验差异 {_fmt_money_cny(exp_summary['diff'], 2)}。"
            notes.append({
                'tag': '口径', 'tone': 'blue',
                'text': f"到期 / 行权 {len(exp_range)} 组按最大获利 / 逐腿浮动盈亏口径处理：商品计入回合，股指单列到期结算。{diff_txt}"
            })
        if incomplete_touch:
            notes.append({
                'tag': '提示', 'tone': 'amber',
                'text': f"窗口前持仓或不完整回合 {len(incomplete_touch)} 个标记为不完整，未计入胜率。"
            })
        if history['load_errors']:
            notes.append({
                'tag': '异常', 'tone': 'red',
                'text': f"数据读取异常 {len(history['load_errors'])} 处（文件格式或字段缺失），建议检查原始 CSV。"
            })
        if not notes:
            notes.append({
                'tag': '口径', 'tone': 'blue',
                'text': '数据解析与口径计算正常，未发现需要提示的异常。'
            })

        result = {
            'success': True,
            'account': account,
            'dim': dim,
            'period': period,
            'basis': basis,
            'basisLabel': '含期权市值',
            'source': src,
            'sourceLabel': '交易软件导出' if src == 'report' else 'CSV 数据',
            'hasEquity': has_equity,
            'netPnl': _round2(net_pnl) if net_pnl is not None else None,
            'retPct': _round2(ret_pct) if ret_pct is not None else None,
            'endEquity': _round2(end_equity) if end_equity is not None else None,
            'maxDD': {
                'amount': _round2(max_dd.get('amount', 0.0)),
                'pct': _round2(max_dd.get('pct', 0.0)),
                'peakLabel': max_dd.get('peakLabel', '期初'),
                'troughLabel': max_dd.get('troughLabel', '期初'),
            },
            'fee': _round2(fee_total),
            'change': _round2(change) if change is not None else None,
            'series': [
                {
                    'label': p['label'],
                    'date': p['date'].isoformat(),
                    'value': _round2(p['value']),
                    'adjValue': _round2(p.get('adjValue', p['value'])),
                    'nav': round(float(p.get('nav', 1.0)), 6),
                    'flow_in': _round2(p['flow_in']),
                    'flow_out': _round2(p['flow_out']),
                } for p in series
            ],
            'dtSeries': dt_series,
            'flows': {'in': _round2(flows['in']), 'out': _round2(flows['out'])},
            'returnsView': returns_view,
            'tradingDays': trading_days,
            'comm': {
                'n': comm_stats['n'], 'wins': comm_stats.get('wins', 0), 'losses': comm_stats.get('losses', 0),
                'winRate': _round2(comm_stats['winRate']),
                'avgWin': _round2(comm_stats['avgWin']), 'avgLoss': _round2(comm_stats['avgLoss']),
                'payoff': _round2(comm_stats['payoff']), 'pf': _round2(comm_stats['pf']),
                'expectancy': _round2(comm_stats['expectancy']),
                'breakevenWinRate': _round2(comm_stats.get('breakevenWinRate', 0.0)),
                'edge': _round2(comm_stats.get('edge', 0.0)),
                'winRateLow': _round2(comm_stats.get('winRateLow', 0.0)),
                'winRateHigh': _round2(comm_stats.get('winRateHigh', 0.0)),
                'sampleGrade': comm_stats.get('sampleGrade', '无样本'),
                'maxLossStreak': comm_streak['max_run'],
                'currentLossStreak': comm_streak['current_run'],
                'maxLossStreakAmount': _round2(comm_streak['max_sum']),
                'maxLossStreakStart': comm_streak_start,
                'maxLossStreakEnd': comm_streak_end,
                'maxWin': _round2(comm_stats['maxWin']), 'maxLoss': _round2(comm_stats['maxLoss']),
                'sum': _round2(comm_stats['sum']),
            },
            'avgHold': _round2(avg_hold),
            'commPnlSeries': [_round2(v) for v in comm_nets],
            'commRows': comm_rows,
            'commTotal': len(completed_eps),
            'commHolding': len(holding_eps),
            'commIncomplete': len(incomplete_touch),
            'stock': {
                'n': stock_stats['n'], 'wins': stock_stats.get('wins', 0), 'losses': stock_stats.get('losses', 0),
                'winRate': _round2(stock_stats['winRate']),
                'avgWin': _round2(stock_stats['avgWin']), 'avgLoss': _round2(stock_stats['avgLoss']),
                'payoff': _round2(stock_stats['payoff']), 'pf': _round2(stock_stats['pf']),
                'expectancy': _round2(stock_stats['expectancy']),
                'breakevenWinRate': _round2(stock_stats.get('breakevenWinRate', 0.0)),
                'edge': _round2(stock_stats.get('edge', 0.0)),
                'winRateLow': _round2(stock_stats.get('winRateLow', 0.0)),
                'winRateHigh': _round2(stock_stats.get('winRateHigh', 0.0)),
                'sampleGrade': stock_stats.get('sampleGrade', '无样本'),
                'maxWin': _round2(stock_stats['maxWin']), 'maxLoss': _round2(stock_stats['maxLoss']),
                'sum': _round2(stock_stats['sum']),
            },
            'stockPnlSeries': [_round2(v) for v in stock_nets],
            'stockRows': stock_rows,
            'stockTotal': stock_stats['n'],
            'expiries': {
                'summary': {
                    'count': exp_summary['count'],
                    'gross': _round2(exp_summary['gross']),
                    'premium': _round2(exp_summary['premium']),
                    'net': _round2(exp_summary['net']),
                    'diff': _round2(exp_summary['diff']),
                },
                'rows': exp_rows,
            },
            'ranks': [
                {'name': r['name'], 'note': r['note'], 'val': _round2(r['val'])} for r in ranks
            ],
            'sources': [
                {'name': s['name'], 'note': s['note'], 'val': _round2(s['val']), 'color': s['color']} for s in sources
            ],
            'productStats': [
                {
                    'name': p['name'], 'kind': p['kind'], 'basis': p['basis'], 'tone': p['tone'],
                    'composition': p.get('composition', ''),
                    'n': p['n'], 'wins': p['wins'], 'losses': p.get('losses', p['n'] - p['wins']),
                    'winRate': _round2(p['winRate']), 'payoff': _round2(p['payoff']),
                    'pf': _round2(p['pf']), 'avgWin': _round2(p['avgWin']),
                    'avgLoss': _round2(p['avgLoss']), 'net': _round2(p['net']),
                    'expectancy': _round2(p.get('expectancy', 0.0)),
                    'breakevenWinRate': _round2(p.get('breakevenWinRate', 0.0)),
                    'edge': _round2(p.get('edge', 0.0)),
                    'winRateLow': _round2(p.get('winRateLow', 0.0)),
                    'winRateHigh': _round2(p.get('winRateHigh', 0.0)),
                    'sampleGrade': p.get('sampleGrade', '无样本'),
                } for p in product_stats
            ],
            'risk': {
                'labels': risk_labels,
                'riskVals': risk_vals,
                'marginVals': margin_vals,
                'riskPeak': _round2(risk_peak),
                'marginPeak': _round2(margin_peak),
                'worst': {
                    'pct': _round2(worst['pct']),
                    'amount': _round2(worst['amount']),
                    'label': worst['label'],
                },
                'maxRun': max_run,
                'premLabels': prem_labels,
                'premIncome': prem_income,
                'premExpense': prem_expense,
            },
            'greeks': greeks,
            'quality': quality,
            'notes': notes,
        }
        return result


_service_cache = {}


def get_service(data_dir):
    key = os.path.abspath(data_dir)
    svc = _service_cache.get(key)
    if svc is None:
        svc = AccountAnalysisService(key)
        _service_cache[key] = svc
    return svc

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试新浪期货日线数据接口"""

import akshare as ak
from datetime import datetime, timedelta
import pandas as pd

print("=" * 60)
print("测试新浪期货日线数据接口")
print("=" * 60)

# 计算日期范围
end_date = datetime.now().strftime('%Y-%m-%d')
six_months_ago = datetime.now() - timedelta(days=180)
start_date = six_months_ago.strftime('%Y-%m-%d')

print(f"\n日期范围: {start_date} 至 {end_date}")

# ============================================================================
# 测试1: futures_zh_daily_sina - 日线数据
print("\n" + "=" * 60)
print("测试1: futures_zh_daily_sina - 日线数据")
print("=" * 60)

# 测试不同的symbol格式
test_symbols = [
    'ag2602',  # 原始合约代码
    'ag2405',
    'ag2505',
    '0',        # 上期所代码
]

for symbol in test_symbols:
    print(f"\n测试 symbol: {symbol}")
    try:
        df = ak.futures_zh_daily_sina(symbol=symbol)
        print(f"  成功获取数据，共 {len(df)} 条")
        print(f"  列名: {df.columns.tolist()}")
        print(f"  前3条数据:")
        print(df.head(3))
        print(f"  后3条数据:")
        print(df.tail(3))
        break  # 成功就停止
    except Exception as e:
        print(f"  失败: {type(e).__name__}: {str(e)}")

# ============================================================================
# 测试2: match_main_contract - 获取主力合约
print("\n" + "=" * 60)
print("测试2: match_main_contract - 获取主力合约")
print("=" * 60)

try:
    df = ak.match_main_contract(symbol="ag", year="2025")
    print(f"  成功获取白银主力合约信息")
    print(f"  列名: {df.columns.tolist()}")
    print(df)
except Exception as e:
    print(f"  失败: {type(e).__name__}: {str(e)}")

# ============================================================================
# 测试3: futures_zh_minute_sina - 分钟数据
print("\n" + "=" * 60)
print("测试3: futures_zh_minute_sina - 分钟数据（测试接口可用性）")
print("=" * 60)

for symbol in ['ag2602', 'ag2405']:
    print(f"\n测试 symbol: {symbol}")
    try:
        df = ak.futures_zh_minute_sina(symbol=symbol)
        print(f"  成功获取数据，共 {len(df)} 条")
        if len(df) > 0:
            print(f"  前3条数据:")
            print(df.head(3))
        break
    except Exception as e:
        print(f"  失败: {type(e).__name__}: {str(e)[:80]}")

# ============================================================================
# 测试4: 获取所有期货品种列表
print("\n" + "=" * 60)
print("测试4: futures_zh_spot_sina - 获取品种列表（如果存在）")
print("=" * 60)

if hasattr(ak, 'futures_zh_spot_sina'):
    try:
        df = ak.futures_zh_spot_sina(symbol="all")
        print(f"  成功获取 {len(df)} 条数据")
        if not df.empty:
            print(f"  列名: {df.columns.tolist()}")
            print(f"  白银相关品种:")
            ag_data = df[df['symbol'].str.contains('AG', case=False, na=False)]
            print(ag_data.head(10))
    except Exception as e:
        print(f"  失败: {type(e).__name__}: {str(e)}")
else:
    print("  futures_zh_spot_sina 函数不存在")

print("\n" + "=" * 60)
print("测试完成")
print("=" * 60)

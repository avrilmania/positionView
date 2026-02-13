#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试akshare获取K线数据"""

import akshare as ak
from datetime import datetime, timedelta
import pandas as pd

print("=" * 60)
print("测试获取K线数据")
print("=" * 60)

# 计算日期范围（半年）
end_date = datetime.now().strftime('%Y%m%d')
six_months_ago = datetime.now() - timedelta(days=180)
start_date = six_months_ago.strftime('%Y%m%d')

print(f"\n日期范围: {start_date} 至 {end_date}")

# 测试1: 使用AG主力合约（主力合约代码）
print("\n" + "=" * 60)
print("测试1: 使用 AG2405 (旧合约)")
print("=" * 60)
try:
    df = ak.futures_hist_em(symbol="AG2405", period="daily", start_date=start_date, end_date=end_date)
    print(f"\n成功获取数据，共 {len(df)} 条记录")
    print(f"列名: {df.columns.tolist()}")
    print("\n前5条数据:")
    print(df.head())
except Exception as e:
    print(f"\n获取失败: {e}")

# 测试2: 使用ag2602直接查询
print("\n" + "=" * 60)
print("测试2: 直接使用 ag2602")
print("=" * 60)
try:
    df = ak.futures_hist_em(symbol="ag2602", period="daily", start_date=start_date, end_date=end_date)
    print(f"\n成功获取数据，共 {len(df)} 条记录")
    print(f"列名: {df.columns.tolist()}")
    print("\n前5条数据:")
    print(df.head())
except Exception as e:
    print(f"\n获取失败: {e}")

# 测试3: 尝试其他合约代码
print("\n" + "=" * 60)
print("测试3: 尝试 AG2606 (当前可能的合约)")
print("=" * 60)
try:
    df = ak.futures_hist_em(symbol="AG2606", period="daily", start_date=start_date, end_date=end_date)
    print(f"\n成功获取数据，共 {len(df)} 条记录")
    print(f"列名: {df.columns.tolist()}")
    print("\n前5条数据:")
    print(df.head())
except Exception as e:
    print(f"\n获取失败: {e}")

# 测试4: 尝试AG26开头的合约
print("\n" + "=" * 60)
print("测试4: 尝试 AG26开头不同的月份")
print("=" * 60)
for month in ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']:
    symbol = f"AG26{month}"
    try:
        df = ak.futures_hist_em(symbol=symbol, period="daily", start_date="20250101", end_date="20260125")
        if len(df) > 0:
            print(f"\n{symbol}: 成功获取 {len(df)} 条数据")
            print(f"   最新日期: {df['date'].iloc[-1]}, 最新收盘价: {df['close'].iloc[-1]}")
            break
    except Exception as e:
        continue

print("\n" + "=" * 60)
print("测试完成")
print("=" * 60)

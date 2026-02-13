#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试akshare获取K线数据 - 查看可用品种"""

import akshare as ak
from datetime import datetime, timedelta
import pandas as pd

print("=" * 60)
print("查看东方财富期货历史数据可用品种")
print("=" * 60)

# 计算日期范围（半年）
end_date = datetime.now().strftime('%Y%m%d')
six_months_ago = datetime.now() - timedelta(days=180)
start_date = six_months_ago.strftime('%Y%m%d')

print(f"\n日期范围: {start_date} 至 {end_date}")

# 尝试不同的symbol格式
test_symbols = [
    ("ag2405", "小写 ag2405"),
    ("AG2405", "大写 AG2405"),
    ("ag2505", "ag2505"),
    ("AG2505", "AG2505"),
    ("ag2605", "ag2605"),
    ("AG2605", "AG2605"),
    ("ag2506", "ag2506"),
    ("AG2506", "AG2506"),
]

for symbol, desc in test_symbols:
    print(f"\n{'='*60}")
    print(f"测试: {desc} ({symbol})")
    print(f"{'='*60}")
    try:
        df = ak.futures_hist_em(symbol=symbol, period="daily", start_date=start_date, end_date=end_date)
        if df is not None and not df.empty:
            print(f"\n成功! 获取到 {len(df)} 条数据")
            print(f"列名: {df.columns.tolist()}")
            print(f"\n最新数据:")
            print(df.tail(3))
            break  # 找到一个可用的就停止
        else:
            print(f"\n查询成功，但无数据")
    except Exception as e:
        print(f"\n失败: {type(e).__name__}: {str(e)[:100]}")

print("\n" + "=" * 60)
print("测试完成")
print("=" * 60)

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""详细调试akshare期货数据获取"""

import akshare as ak
from datetime import datetime, timedelta
import pandas as pd

print("=" * 60)
print("详细调试akshare期货数据获取")
print("=" * 60)

# 计算日期范围（半年）
end_date = datetime.now().strftime('%Y%m%d')
six_months_ago = datetime.now() - timedelta(days=180)
start_date = six_months_ago.strftime('%Y%m%d')

print(f"\n日期范围: {start_date} 至 {end_date}")

# ============================================================================
# 测试1: 查看futures_hist_em的函数文档和参数
print("\n" + "=" * 60)
print("测试1: 查看futures_hist_em函数帮助")
print("=" * 60)
try:
    help(ak.futures_hist_em)
except Exception as e:
    print(f"无法获取帮助信息: {e}")

# ============================================================================
# 测试2: 获取期货品种列表
print("\n" + "=" * 60)
print("测试2: 获取期货品种列表")
print("=" * 60)
try:
    # 尝试获取期货主力合约列表
    df = ak.futures_zh_spot_sina()
    print(f"\n获取到 {len(df)} 条期货数据")
    print("\n列名:", df.columns.tolist())

    # 查找白银相关品种
    print("\n白银相关品种:")
    ag_data = df[df['symbol'].str.contains('AG', case=False, na=False)]
    print(ag_data.head(10))
    print(f"\n白银品种数量: {len(ag_data)}")

    # 保存到文件方便查看
    df.to_csv('futures_zh_spot_sina.csv', index=False, encoding='utf-8-sig')
    print("\n已保存到 futures_zh_spot_sina.csv")
except Exception as e:
    print(f"获取期货列表失败: {e}")
    import traceback
    traceback.print_exc()

# ============================================================================
# 测试3: 尝试东方财富历史数据的不同symbol格式
print("\n" + "=" * 60)
print("测试3: 东方财富历史数据 - 测试不同symbol格式")
print("=" * 60)

test_symbols = [
    'ag2405',
    'AG2405',
    'ag2505',
    'AG2505',
    '0',  # 上期所代码
    'AG0',  # 上期所代码
]

for symbol in test_symbols:
    print(f"\n测试symbol: {symbol}")
    try:
        df = ak.futures_hist_em(symbol=symbol, period="daily", start_date=start_date, end_date=end_date)
        if df is not None and not df.empty:
            print(f"  ✓ 成功! 获取到 {len(df)} 条数据")
            print(f"  列名: {df.columns.tolist()}")
            print(f"  前3条数据:")
            print(df.head(3))
            break  # 找到一个可用的就停止
        else:
            print(f"  ✗ 查询成功，但无数据")
    except Exception as e:
        print(f"  ✗ 失败: {type(e).__name__}: {str(e)[:100]}")

# ============================================================================
# 测试4: 查看上期所期货数据
print("\n" + "=" * 60)
print("测试4: 获取上期所（SHFE）期货数据")
print("=" * 60)
try:
    # 尝试获取上期所的主力合约
    df = ak.futures_main_sina(symbol="SHFE")
    print(f"\n获取到 {len(df)} 条上期所数据")
    if not df.empty:
        print("\n列名:", df.columns.tolist())
        print("\n上期所品种:")
        print(df)

        # 查找白银
        ag_main = df[df['symbol'].str.contains('AG', case=False, na=False)]
        print(f"\n白银主力合约: {ag_main}")
except Exception as e:
    print(f"获取上期所数据失败: {e}")
    import traceback
    traceback.print_exc()

# ============================================================================
# 测试5: 尝试新浪接口
print("\n" + "=" * 60)
print("测试5: 新浪期货历史数据")
print("=" * 60)
try:
    # 尝试新浪期货历史数据
    df = ak.futures_zh_hist_sina(symbol="ag2405")
    print(f"  获取到 {len(df)} 条数据" if df is not None else "  无数据")
    if df is not None and not df.empty:
        print(f"  列名: {df.columns.tolist()}")
        print(df.head(3))
except Exception as e:
    print(f"  失败: {type(e).__name__}: {str(e)}")

# ============================================================================
# 测试6: 查看期货代码映射
print("\n" + "=" * 60)
print("测试6: 查看交易所代码映射")
print("=" * 60)
try:
    df = ak.match_main_contract(symbol="ag", year="2024")
    print(f"  获取到 {len(df)} 条数据")
    if df is not None and not df.empty:
        print(df)
except Exception as e:
    print(f"  失败: {type(e).__name__}: {str(e)}")

print("\n" + "=" * 60)
print("调试完成")
print("=" * 60)

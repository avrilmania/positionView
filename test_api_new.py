#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试修改后的K线API"""

import requests
import json

print("=" * 60)
print("测试修改后的K线API")
print("=" * 60)

# 测试1: ag2602
print("\n测试1: ag2602 (白银合约)")
url = "http://localhost:5000/api/kline/ag2602?end_date=20260123"
try:
    response = requests.get(url, timeout=15)
    print(f"状态码: {response.status_code}")
    if response.status_code == 200:
        data = response.json()
        print(f"成功!")
        print(f"Symbol: {data.get('symbol')}")
        print(f"数据条数: {len(data.get('data', {}).get('dates', []))}")
        if data.get('success'):
            dates = data['data']['dates']
            print(f"数据范围: {dates[0]} 至 {dates[-1]}")
            print(f"前3条数据:")
            for i in range(min(3, len(dates))):
                print(f"  {dates[i]}: 开={data['data']['open'][i]}, 收={data['data']['close'][i]}")
        else:
            print(f"错误: {data.get('error')}")
    else:
        print(f"失败: {response.text}")
except Exception as e:
    print(f"请求失败: {e}")

# 测试2: 另一个合约
print("\n" + "=" * 60)
print("测试2: cu2602 (铜合约)")
url = "http://localhost:5000/api/kline/cu2602?end_date=20260123"
try:
    response = requests.get(url, timeout=15)
    print(f"状态码: {response.status_code}")
    if response.status_code == 200:
        data = response.json()
        print(f"成功!")
        print(f"Symbol: {data.get('symbol')}")
        print(f"数据条数: {len(data.get('data', {}).get('dates', []))}")
        if data.get('success'):
            dates = data['data']['dates']
            print(f"数据范围: {dates[0]} 至 {dates[-1]}")
        else:
            print(f"错误: {data.get('error')}")
    else:
        print(f"失败: {response.text}")
except Exception as e:
    print(f"请求失败: {e}")

# 测试3: test模式（应该被禁用）
print("\n" + "=" * 60)
print("测试3: test模式 (应该返回404)")
url = "http://localhost:5000/api/kline/test"
try:
    response = requests.get(url, timeout=15)
    print(f"状态码: {response.status_code}")
    if response.status_code == 200:
        data = response.json()
        if data.get('is_mock'):
            print("警告: 仍然返回模拟数据，应该禁用test模式")
        else:
            print(f"Symbol: {data.get('symbol')}")
    else:
        print("test模式已正确禁用")
except Exception as e:
    print(f"请求失败: {e}")

print("\n" + "=" * 60)
print("测试完成")
print("=" * 60)

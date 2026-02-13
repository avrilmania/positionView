#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试K线API端点"""

import requests
import json

print("=" * 60)
print("测试K线API端点")
print("=" * 60)

# 测试1: 测试模式
print("\n测试1: 测试模式 (symbol=test)")
url = "http://localhost:5000/api/kline/test"
try:
    response = requests.get(url, timeout=5)
    print(f"状态码: {response.status_code}")
    if response.status_code == 200:
        data = response.json()
        print(f"成功! 响应:")
        print(json.dumps(data, indent=2, ensure_ascii=False))
    else:
        print(f"失败: {response.text}")
except Exception as e:
    print(f"请求失败: {e}")

# 测试2: ag2602
print("\n" + "=" * 60)
print("测试2: ag2602")
url = "http://localhost:5000/api/kline/ag2602?end_date=20260123"
try:
    response = requests.get(url, timeout=10)
    print(f"状态码: {response.status_code}")
    if response.status_code == 200:
        data = response.json()
        print(f"成功! 响应:")
        print(json.dumps(data, indent=2, ensure_ascii=False))
    else:
        print(f"失败: {response.text}")
except Exception as e:
    print(f"请求失败: {e}")

# 测试3: 检查服务是否运行
print("\n" + "=" * 60)
print("测试3: 检查服务根路径")
url = "http://localhost:5000/"
try:
    response = requests.get(url, timeout=5)
    print(f"状态码: {response.status_code}")
except Exception as e:
    print(f"服务未运行: {e}")

print("\n" + "=" * 60)
print("测试完成")
print("=" * 60)

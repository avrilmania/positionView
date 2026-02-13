#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试模拟数据生成"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from price_service import generate_mock_data
import json

print("=" * 60)
print("测试模拟数据生成")
print("=" * 60)

# 测试ag2602
result = generate_mock_data('ag2602', '20250101', '20260123')

print(f"\n成功生成模拟数据")
print(f"Success: {result['success']}")
print(f"品种: {result['symbol']}")
print(f"数据条数: {len(result['data']['dates'])}")

print(f"\n前5条数据:")
for i in range(min(5, len(result['data']['dates']))):
    print(f"  {result['data']['dates'][i]}: 开={result['data']['open'][i]}, 高={result['data']['high'][i]}, 低={result['data']['low'][i]}, 收={result['data']['close'][i]}")

print(f"\n完整JSON (前500字符):")
json_str = json.dumps(result, indent=2, ensure_ascii=False)
print(json_str[:500])

print("\n" + "=" * 60)
print("测试完成")
print("=" * 60)

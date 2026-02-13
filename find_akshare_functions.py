#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""查找akshare中可用的期货接口"""

import akshare as ak
import sys

print("=" * 60)
print("查找akshare中可用的期货接口")
print("=" * 60)

# 获取akshare模块的所有属性
akshare_functions = [attr for attr in dir(ak) if 'futures' in attr.lower()]

print(f"\n找到 {len(akshare_functions)} 个期货相关函数:")
print("=" * 60)

for func in akshare_functions:
    try:
        func_obj = getattr(ak, func)
        if callable(func_obj):
            print(f"\n{func}:")
            try:
                # 获取函数文档
                doc = func_obj.__doc__
                if doc:
                    # 只显示前几行
                    lines = doc.split('\n')[:5]
                    for line in lines:
                        print(f"  {line}")
                else:
                    print("  无文档")
            except:
                print("  无法获取文档")
    except Exception as e:
        print(f"\n{func}: 无法访问 - {e}")

print("\n" + "=" * 60)
print("尝试测试主要的期货数据接口")
print("=" * 60)

# 尝试一些常见的期货接口
test_functions = [
    'futures_zh_hist_sina',
    'futures_zh_hist',
    'futures_zh_daily_sina',
    'futures_board',
    'futures_display_main_sina',
]

for func_name in test_functions:
    if hasattr(ak, func_name):
        print(f"\n✓ 存在: {func_name}")
        try:
            func = getattr(ak, func_name)
            print(f"  函数类型: {type(func)}")
        except:
            print(f"  无法访问")
    else:
        print(f"\n✗ 不存在: {func_name}")

print("\n" + "=" * 60)
print("查找完成")
print("=" * 60)

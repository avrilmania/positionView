#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""启动服务器"""

import os
import sys
import subprocess

print("=" * 60)
print("重启服务器")
print("=" * 60)

# 终止占用5000端口的进程
print("\n正在查找占用5000端口的进程...")
try:
    # 使用netstat查找占用5000端口的进程
    result = subprocess.run(['netstat', '-ano'], capture_output=True, text=True)
    lines = result.stdout.split('\n')

    pids = set()
    for line in lines:
        if ':5000' in line and 'LISTENING' in line:
            parts = line.split()
            if len(parts) >= 5:
                pid = parts[-1]
                pids.add(pid)

    if pids:
        print(f"找到 {len(pids)} 个进程占用5000端口: {pids}")
        for pid in pids:
            try:
                subprocess.run(['taskkill', '/F', '/PID', pid], check=True, capture_output=True)
                print(f"已终止进程 {pid}")
            except subprocess.CalledProcessError as e:
                print(f"终止进程 {pid} 失败: {e}")
    else:
        print("没有找到占用5000端口的进程")
except Exception as e:
    print(f"查找进程失败: {e}")

# 等待端口释放
import time
print("\n等待端口释放...")
time.sleep(3)

# 启动服务器
print("\n正在启动服务器...")
print("=" * 60)
print("服务器启动中...")
print("=" * 60)

# 切换到脚本所在目录
script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)

# 使用subprocess直接运行Flask服务器
subprocess.run([sys.executable, 'price_service.py'])

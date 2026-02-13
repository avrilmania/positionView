#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""简单启动脚本"""

import os
import subprocess
import sys

print("=" * 60)
print("启动服务器")
print("=" * 60)

# 终止占用5000端口的进程
print("\n检查端口5000...")
try:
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
        print(f"终止进程: {pids}")
        for pid in pids:
            try:
                subprocess.run(['taskkill', '/F', '/PID', pid], check=True, capture_output=True)
                print(f"  已终止 {pid}")
            except:
                pass
except:
    pass

# 切换到脚本所在目录并启动服务器
script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)

print("\n启动服务器中...")
print("按 Ctrl+C 停止服务器")
print("=" * 60)

# 运行price_service.py
exec(open('price_service.py', encoding='utf-8').read())

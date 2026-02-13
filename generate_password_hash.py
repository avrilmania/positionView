#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
密码哈希生成工具
用于为用户配置文件生成bcrypt密码哈希
"""

import bcrypt
import getpass

def generate_password_hash(password):
    """生成密码的bcrypt哈希"""
    # 自动生成salt并返回哈希
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode('utf-8'), salt)
    return hashed.decode('utf-8')

if __name__ == '__main__':
    import sys

    print("=" * 50)
    print("密码哈希生成工具")
    print("=" * 50)
    print()

    # 方法1：命令行参数
    if len(sys.argv) > 1:
        password = sys.argv[1]
    else:
        # 方法2：交互式输入（密码不会显示）
        password = getpass.getpass("请输入要哈希的密码: ")

    if not password:
        print("错误：密码不能为空")
        exit(1)

    hashed_password = generate_password_hash(password)

    print()
    print("=" * 50)
    print("生成的密码哈希:")
    print("=" * 50)
    print(hashed_password)
    print()
    print("请将此哈希值复制到 users.json 文件的 password_hash 字段中")
    print("=" * 50)

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
期货收盘价数据服务 - 使用 akshare 获取数据
"""

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
import akshare as ak
import requests
import threading
import time
from datetime import datetime, timedelta
import re
import pandas as pd
import os
import json
import jwt
import bcrypt
import sys
import shutil
from account_analysis_service import AccountAnalysisService
from episode_kline_service import EpisodeKlineService

# 添加 src 目录到路径
src_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src')
if src_dir not in sys.path:
    sys.path.insert(0, src_dir)

# 数据存储目录
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
if not os.path.exists(DATA_DIR):
    os.makedirs(DATA_DIR)

# 交易所品种映射缓存文件
EXCHANGE_MAPPING_FILE = os.path.join(DATA_DIR, 'exchange_mapping.json')

# 账户分析服务
analysis_service = AccountAnalysisService(DATA_DIR)
# 回合明细联动 K 线服务（PythonGO 数据桥接 + 本地缓存）
kline_service = EpisodeKlineService(analysis_service, DATA_DIR)

# 目录监控配置文件
def get_account_dir(account):
    """获取账户数据目录"""
    account_dir = os.path.join(DATA_DIR, account)
    if not os.path.exists(account_dir):
        os.makedirs(account_dir)
    return account_dir

app = Flask(__name__)
CORS(app)

# JWT 配置
JWT_SECRET_KEY = 'your-secret-key-change-this-in-production-2024'
JWT_ALGORITHM = 'HS256'
JWT_EXPIRATION_HOURS = 24

# 用户配置文件
USERS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'users.json')

# 缓存价格数据，避免频繁调用
price_cache = {}
option_multiplier_cache = {}
option_expiry_cache = {}
exchange_product_cache = {}
cache_time = 0
_caches_initialized = False  # 标志变量,跟踪缓存是否已初始化
_py_mini_racer_available = None  # py_mini_racer 是否可用（None=未检测，True=可用，False=不可用）

# 交易所品种映射（从exchange_mapping.json加载）
exchange_mapping = {}

def load_exchange_mapping():
    """加载交易所品种映射"""
    global exchange_mapping
    mapping_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'exchange_mapping.json')
    if os.path.exists(mapping_file):
        with open(mapping_file, 'r', encoding='utf-8') as f:
            exchange_mapping = json.load(f)
    else:
        # 提供默认映射
        exchange_mapping = {
            "上期所": ["AG", "AL", "AO", "AU", "BR", "BU", "CU", "FU", "NI", "PB", "RB", "RU", "SN", "SP", "ZN", "SS"],
            "中金所": ["HO", "MO"],
            "大商所": ["A", "B", "BZ", "C", "CS", "EB", "EG", "I", "JD", "JM", "L", "LG", "LH", "M", "P", "PG", "PP", "V", "Y"],
            "广期所": ["LC", "PD", "PS", "PT", "SI"],
            "能源中心": ["SC"],
            "郑商所": ["AP", "CF", "CJ", "FG", "MA", "OI", "PF", "PK", "RM", "SA", "SF", "SH", "SM", "SR", "TA", "UR", "ZC", "PR"]
        }

def get_futures_hist_em_symbol(symbol):
    """
    根据品种判断 futures_hist_em 接口需要的代码格式
    郑商所和中金所品种使用大写，其他交易所使用小写
    symbol: 期货合约代码，如 'al2602'、'AP603'、'IM2502' 等
    """
    # 提取品种前缀（字母部分）
    product_prefix = ''.join([c for c in symbol if c.isalpha()]).upper()
    digit_part = ''.join([c for c in symbol if c.isdigit()])

    # 从exchange_mapping获取郑商所和中金所品种列表
    czce_products = exchange_mapping.get('郑商所', [])
    cffex_products = exchange_mapping.get('中金所', [])

    # 郑商所和中金所品种需要大写
    if product_prefix in czce_products:
        # 郑商所：字母大写 + 数字（如 AP603）
        return product_prefix + digit_part
    elif product_prefix in cffex_products:
        # 中金所：字母大写 + 数字（如 IM2502, IF2502）
        return product_prefix + digit_part
    else:
        # 其他交易所：全部小写（如 al2602, i2605）
        return symbol.lower()

# ============ 认证相关函数 ============

def load_users():
    """加载用户配置"""
    if not os.path.exists(USERS_FILE):
        return {"users": []}
    with open(USERS_FILE, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_users(users_data):
    """保存用户配置"""
    with open(USERS_FILE, 'w', encoding='utf-8') as f:
        json.dump(users_data, f, indent=2, ensure_ascii=False)

def generate_token(username):
    """生成JWT token"""
    payload = {
        'username': username,
        'exp': datetime.utcnow() + timedelta(hours=JWT_EXPIRATION_HOURS),
        'iat': datetime.utcnow()
    }
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)

def verify_token(token):
    """验证JWT token"""
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        return None  # Token已过期
    except jwt.InvalidTokenError:
        return None  # Token无效

def check_account_lock(username):
    """检查账户是否被锁定"""
    users_data = load_users()
    for user in users_data['users']:
        if user['username'] == username:
            if user.get('locked_until'):
                lock_time = datetime.fromisoformat(user['locked_until'])
                if datetime.now() < lock_time:
                    return True, lock_time
                else:
                    # 解锁账户
                    user['failed_attempts'] = 0
                    user['locked_until'] = None
                    save_users(users_data)
            return False, None
    return False, None

def verify_password(input_password, stored_hash):
    """验证密码"""
    return bcrypt.checkpw(input_password.encode('utf-8'), stored_hash.encode('utf-8'))

def record_login_attempt(username, success):
    """记录登录尝试"""
    users_data = load_users()
    MAX_ATTEMPTS = 5
    LOCK_DURATION_MINUTES = 5

    for user in users_data['users']:
        if user['username'] == username:
            if success:
                user['failed_attempts'] = 0
                user['locked_until'] = None
                user['last_login'] = datetime.now().isoformat()
            else:
                user['failed_attempts'] = user.get('failed_attempts', 0) + 1
                if user['failed_attempts'] >= MAX_ATTEMPTS:
                    # 锁定账户
                    lock_until = datetime.now() + timedelta(minutes=LOCK_DURATION_MINUTES)
                    user['locked_until'] = lock_until.isoformat()
            save_users(users_data)
            break

def is_in_trading_afternoon_time(target_date=None):
    """
    判断是否在收盘后实时数据时段（15:00-17:00）
    并且目标日期与系统日期相同
    target_date: 目标日期，格式 'YYYY-MM-DD' 或 'YYYY.MM.DD'，如果为None则使用系统日期
    """
    try:
        from datetime import datetime
        now = datetime.now()
        current_hour = now.hour
        current_date = now.strftime('%Y-%m-%d')

        # 检查时间是否在15:00-18:00之间
        if 15 <= current_hour < 18:
            # 如果没有提供target_date，使用系统日期（相当于匹配）
            if target_date is None:
                return True

            # 将目标日期格式统一为YYYY-MM-DD
            target_date_formatted = target_date.replace('.', '-')

            # 检查目标日期是否与系统日期相同
            is_match = target_date_formatted == current_date
            return is_match

        return False
    except Exception:
        return False

def get_futures_price(symbol, target_date=None):
    """
    获取期货收盘价 - 使用新浪期货历史数据接口
    symbol: 期货合约代码，如 'al2602'、'i2605' 等
    target_date: 目标日期，格式 'YYYY-MM-DD' 或 'YYYY.MM.DD'，如果为None则返回最新收盘价
    """
    # MO开头的合约转换为IM（中证1000股指期权 -> 中证1000股指期货）
    # 例如: MO2602 -> IM2602
    if symbol.upper().startswith('MO'):
        symbol = 'IM' + symbol[2:]

    # 新逻辑：如果文件日期跟系统日期相同，并且时间在15:00到18:00区间，使用实时数据接口
    if is_in_trading_afternoon_time(target_date):
        price = get_realtime_price(symbol)
        return price

    # 使用新浪期货历史数据接口 futures_zh_daily_sina
    try:
        # 这个接口使用小写合约代码
        sina_symbol = symbol.lower()

        df = ak.futures_zh_daily_sina(symbol=sina_symbol)

        if df is not None and not df.empty:

            # 查找指定日期的收盘价
            if target_date:
                target_date_formatted = target_date.replace('.', '-')
                # 新浪接口日期列名可能是 'date' 或 '时间'
                date_col = None
                for col in ['date', '日期', '时间']:
                    if col in df.columns:
                        date_col = col
                        break

                # 收盘价列名可能是 'close' 或 '收盘'
                close_col = None
                for col in ['close', '收盘', 'close_price']:
                    if col in df.columns:
                        close_col = col
                        break

                if date_col and close_col:
                    # 格式化日期列用于比较
                    df['date_formatted'] = pd.to_datetime(df[date_col]).dt.strftime('%Y-%m-%d')
                    matched = df[df['date_formatted'] == target_date_formatted]
                    if not matched.empty:
                        price = float(matched[close_col].iloc[-1])
                        return price
                    else:
                        # 返回最新的历史收盘价
                        price = float(df[close_col].iloc[-1])
                        return price
                else:
                    # 尝试直接获取最后一行数据
                    for col in df.columns:
                        if 'close' in col.lower() or '收盘' in col:
                            price = float(df[col].iloc[-1])
                            return price
            else:
                # 没有指定日期，返回最新收盘价
                for col in ['close', '收盘', 'close_price']:
                    if col in df.columns:
                        price = float(df[col].iloc[-1])
                        return price
    except Exception:
        pass

    # 如果 futures_hist_em 完全失败，使用实时数据
    return get_realtime_price(symbol)

def get_realtime_price(symbol):
    """
    获取期货实时价格 - 使用akshare的实时数据接口
    symbol: 期货合约代码，如 'al2602'、'i2605' 等
    """
    # MO开头的合约转换为IM（中证1000股指期权 -> 中证1000股指期货）
    if symbol.upper().startswith('MO'):
        symbol = 'IM' + symbol[2:]
        print(f"[合约转换] MO合约转换为IM: {symbol}")
    
    print(f"[实时数据接口] 开始获取 {symbol} 的实时价格")
    try:
        symbol_upper = symbol.upper()

        # 方法1: akshare futures_zh_spot 接口（期货实时行情接口）
        # 注意：此接口依赖 py_mini_racer，如果 py_mini_racer 不可用会跳过
        # 使用全局标志避免重复检测
        global _py_mini_racer_available
        if '_py_mini_racer_available' not in globals():
            # 首次检测 py_mini_racer 是否可用
            try:
                import importlib.util
                spec = importlib.util.find_spec('py_mini_racer')
                _py_mini_racer_available = spec is not None
            except:
                _py_mini_racer_available = False

        if _py_mini_racer_available:
            try:
                print(f"[实时数据接口-方法1] 尝试 akshare futures_zh_spot 接口")
                # 判断合约属于商品期货(CF)还是金融期货(FF)
                # 金融期货: IF, IH, IM, IC, TS, TF, T, MO, HO
                product_prefix = ''.join([c for c in symbol if c.isalpha()]).upper()
                financial_products = ['IF', 'IH', 'IM', 'IC', 'TS', 'TF', 'T', 'MO', 'HO']
                market = 'FF' if product_prefix in financial_products else 'CF'

                # 调用 akshare 实时行情接口
                df = ak.futures_zh_spot(symbol=symbol_upper, market=market, adjust='0')

                if not df.empty:
                    print(f"[实时数据接口-方法1] akshare futures_zh_spot 返回数据: {df.to_dict('records')}")
                    # 优先使用 current_price（当前价格/买价）
                    if 'current_price' in df.columns:
                        price = float(df.iloc[0]['current_price'])
                        if price > 0:
                            print(f"[实时数据接口-方法1] ✓ 使用 current_price: {price}")
                            return price
                    # 备选1: bid_price（买价）
                    if 'bid_price' in df.columns:
                        price = float(df.iloc[0]['bid_price'])
                        if price > 0:
                            print(f"[实时数据接口-方法1] 使用 bid_price: {price}")
                            return price
                    # 备选2: 使用最新价（通常在 current_price 字段）
                    if 'current_price' in df.columns and float(df.iloc[0]['current_price']) > 0:
                        price = float(df.iloc[0]['current_price'])
                        print(f"[实时数据接口-方法1] 使用 current_price: {price}")
                        return price
                else:
                    print(f"[实时数据接口-方法1] akshare futures_zh_spot 返回空数据")
            except Exception as e:
                print(f"[实时数据接口-方法1] akshare futures_zh_spot 异常: {e}")

        # 方法2: 新浪财经实时行情接口（akshare数据源）
        # 此接口获取指定合约的实时数据，不需要 py_mini_racer
        try:
            print(f"[实时数据接口-方法2] 尝试新浪财经实时行情接口")
            # 使用指定合约代码（如 ag2602、al2602、i2605）
            # 格式: nf_[合约代码大写]
            target_symbol = symbol.upper()

            # 新浪财经期货实时行情接口
            url = f"http://hq.sinajs.cn/list=nf_{target_symbol}"
            print(f"[实时数据接口-方法2] 请求URL: {url}")

            headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
                'Referer': 'http://finance.sina.com.cn/futures/'
            }
            response = requests.get(url, timeout=5, headers=headers)
            response.encoding = 'gbk'
            content = response.text
            print(f"[实时数据接口-方法2] 原始返回: {content[:200]}")

            # 解析数据
            # 格式: var hq_str_nf_合约="合约名称,昨收,今开,最高,最低,买价,卖价,最新价,结算价,买量,卖量,持仓量,成交量,涨跌1,涨跌2,时间"
            if f'hq_str_nf_{target_symbol}="' in content:
                data_str = content.split(f'hq_str_nf_{target_symbol}="')[1].split('"')[0]
                if data_str:  # 确保数据不为空
                    data = data_str.split(',')

                    # 优先使用最新价（索引7）
                    if len(data) > 7:
                        price = float(data[7]) if data[7] else 0
                        if price > 0:
                            print(f"[实时数据接口-方法2] OK 使用最新价: {price}")
                            return price
                    # 备选: 使用买价（索引5）或卖价（索引6）
                    if len(data) > 5:
                        bid_price = float(data[5]) if data[5] else 0
                        if bid_price > 0:
                            print(f"[实时数据接口-方法2] 使用买价: {bid_price}")
                            return bid_price
                    if len(data) > 6:
                        ask_price = float(data[6]) if data[6] else 0
                        if ask_price > 0:
                            print(f"[实时数据接口-方法2] 使用卖价: {ask_price}")
                            return ask_price
                else:
                    print(f"[实时数据接口-方法2] 返回数据为空")
            else:
                print(f"[实时数据接口-方法2] 未找到有效数据")
        except Exception as e:
            print(f"[实时数据接口-方法2] 新浪财经接口异常: {e}")

        # 方法3: openctp 接口（备选）
        try:
            print(f"[实时数据接口-方法3] 尝试 openctp 接口")
            product_prefix = ''.join([c for c in symbol if c.isalpha()]).upper()
            url = f"http://dict.openctp.cn/prices?types=futures&products={product_prefix}"

            response = requests.get(url, timeout=5)
            data = response.json()

            if data and 'data' in data:
                print(f"[实时数据接口-方法3] openctp 返回数据，查找 {symbol}")
                # 查找匹配的合约（忽略大小写）
                for instrument in data['data']:
                    if instrument['InstrumentID'].upper() == symbol.upper():
                        print(f"[实时数据接口-方法3] 找到合约: {instrument}")
                        # 优先使用 LastPrice（最新价）
                        last_price = float(instrument.get('LastPrice', 0)) if instrument.get('LastPrice') is not None else 0
                        if last_price > 0:
                            print(f"[实时数据接口-方法3] OK 使用 LastPrice: {last_price}")
                            return last_price
                        # 备选：使用 ClosePrice（收盘价）
                        close_price = float(instrument.get('ClosePrice', 0)) if instrument.get('ClosePrice') is not None else 0
                        if close_price > 0:
                            print(f"[实时数据接口-方法3] 使用 ClosePrice: {close_price}")
                            return close_price
        except Exception as e:
            print(f"[实时数据接口-方法3] 异常: {e}")

        # 方法4: eastmoney API（备选，I, JM 需要除以 10）
        # 交易所代码列表: 113=上期所, 114=郑商所, 115=大商所, 220=中金所, 142=广期所
        exchanges = ['113', '114', '115', '220', '142']

        for exchange in exchanges:
            try:
                url = f"http://push2.eastmoney.com/api/qt/stock/get?secid={exchange}.{symbol.upper()}&fields=f43,f60"

                print(f"[实时数据接口-方法4] 尝试 eastmoney: {url}")
                response = requests.get(url, timeout=5)
                data = response.json()

                if data and data.get('data'):
                    print(f"[实时数据接口-方法4] eastmoney 返回数据: {data}")
                    price = float(data['data']['f43']) or float(data['data']['f60'])
                    if price > 0:
                        # 特殊品种处理: I, JM 需要除以 10
                        product_prefix = ''.join([c for c in symbol if c.isalpha()])
                        if product_prefix in ['I', 'JM']:
                            price = price / 10.0
                        print(f"[实时数据接口-方法4] OK 使用价格: {price}")
                        return price
            except Exception as e:
                print(f"[实时数据接口-方法4] 异常: {e}")
                pass

    except Exception as e:
        pass

    return None

@app.route('/api/price_akshare/<symbol>')
def get_price_akshare(symbol):
    """强制使用 akshare 获取指定合约的收盘价"""
    global cache_time

    # 转换为大写
    symbol_upper = symbol.upper()

    # 获取日期参数
    target_date = request.args.get('date', None)

    # 检查缓存（akshare单独缓存，5分钟有效期）
    # 如果有日期参数，不使用缓存
    current_time = time.time()
    ak_cache_key = f'akshare_{symbol_upper}_{target_date or "latest"}'
    if not target_date and current_time - cache_time < 300 and ak_cache_key in price_cache:
        return jsonify({
            'success': True,
            'symbol': symbol_upper,
            'price': price_cache[ak_cache_key],
            'cached': True,
            'source': 'akshare'
        })

    # 使用 akshare 获取数据
    price = get_futures_price(symbol_upper, target_date)

    if price is None:
        return jsonify({
            'success': False,
            'symbol': symbol_upper,
            'error': 'akshare无法获取价格',
            'source': 'akshare'
        })

    # 更新缓存（仅在没有日期参数时）
    if not target_date:
        price_cache[ak_cache_key] = price
        cache_time = current_time

    return jsonify({
        'success': True,
        'symbol': symbol_upper,
        'price': price,
        'cached': False,
        'source': 'akshare'
    })

@app.route('/api/price/<symbol>')
def get_price(symbol):
    """获取指定合约的收盘价"""
    global cache_time

    # 转换为大写
    symbol_upper = symbol.upper()

    # 获取日期参数
    target_date = request.args.get('date', None)

    # 检查缓存（5分钟有效期）
    # 如果有日期参数，不使用缓存
    current_time = time.time()
    cache_key = f'{symbol_upper}_{target_date or "latest"}'
    if not target_date and current_time - cache_time < 300 and cache_key in price_cache:
        return jsonify({
            'success': True,
            'symbol': symbol_upper,
            'price': price_cache[cache_key],
            'cached': True
        })

    # 获取新数据
    price = get_futures_price(symbol_upper, target_date)

    if price is None:
        return jsonify({
            'success': False,
            'symbol': symbol_upper,
            'error': '无法获取价格'
        })

    # 更新缓存（仅在没有日期参数时）
    if not target_date:
        price_cache[cache_key] = price
        cache_time = current_time

    return jsonify({
        'success': True,
        'symbol': symbol_upper,
        'price': price,
        'cached': False
    })

@app.route('/api/health')
def health():
    """健康检查"""
    return jsonify({'status': 'ok', 'cache_size': len(price_cache)})

@app.route('/api/accounts')
def list_accounts():
    """获取所有账户列表"""
    try:
        accounts = []
        if os.path.exists(DATA_DIR):
            for item in os.listdir(DATA_DIR):
                item_path = os.path.join(DATA_DIR, item)
                # 只包含目录，且不是 exchange_mapping.json 等文件
                if os.path.isdir(item_path):
                    accounts.append(item)
        
        accounts.sort()
        return jsonify({
            'success': True,
            'accounts': accounts
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@app.route('/api/account_analysis/meta')
def account_analysis_meta():
    """账户分析元信息：数据范围、可用周期"""
    try:
        account = request.args.get('account', 'default')
        source = request.args.get('source', 'csv')
        data = analysis_service.get_meta(account, source)
        return jsonify({'success': True, 'data': data})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'账户分析元信息加载失败: {e}'}), 500


@app.route('/api/account_analysis/overview')
def account_analysis_overview():
    """账户分析总览数据（周度 / 月度 / 年度 / 自定义区间）"""
    try:
        account = request.args.get('account', 'default')
        dim = request.args.get('dim', 'custom')
        start = request.args.get('start')
        end = request.args.get('end')
        basis = request.args.get('basis', 'incl')
        source = request.args.get('source', 'csv')
        data = analysis_service.get_overview(account, dim, start, end, basis, source)
        return jsonify({'success': True, 'data': data})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'账户分析数据加载失败: {e}'}), 500


@app.route('/api/account_analysis/episode_detail')
def account_analysis_episode_detail():
    """单个商品期权回合的完整交易过程明细（供明细表展开）"""
    try:
        account = request.args.get('account', 'default')
        episode_id = request.args.get('id')
        if episode_id is None or episode_id == '':
            return jsonify({'success': False, 'error': '缺少回合 ID'}), 400
        source = request.args.get('source', 'csv')
        data = analysis_service.get_episode_detail(account, episode_id, source)
        return jsonify({'success': True, 'data': data})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'回合明细加载失败: {e}'}), 500


@app.route('/api/account_analysis/episode_kline')
def account_analysis_episode_kline():
    """回合明细联动：标的日线（90根窗口）+ 全部成交的1分钟参考价标记"""
    try:
        account = request.args.get('account', 'default')
        source = request.args.get('source', 'csv')
        episode_id = request.args.get('id')
        scope = request.args.get('scope', 'window')
        retry = request.args.get('retry', '0') in ('1', 'true', 'True')
        if episode_id is None or episode_id == '':
            return jsonify({'success': False, 'error': '缺少回合 ID'}), 400
        data = kline_service.get_episode_kline(account, source, episode_id, scope=scope, retry=retry)
        return jsonify({'success': True, 'data': data})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'K线数据加载失败: {e}'}), 500


@app.route('/api/account_analysis/market_note')
def account_analysis_market_note():
    """K 线点击弹窗：按日期与标的合约返回当日行情图片和行情点评"""
    try:
        account = request.args.get('account', 'default')
        day = request.args.get('date')
        contract = request.args.get('contract')
        if not day or not contract:
            return jsonify({'success': False, 'error': '缺少日期或合约代码'}), 400
        data = kline_service.get_market_note(account, day, contract)
        return jsonify({'success': True, 'data': data})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'行情图片/点评加载失败: {e}'}), 500


@app.route('/api/kline/tasks/next', methods=['GET'])
def kline_task_next():
    """PythonGO 数据桥接策略：领取待拉取的 K 线任务（后端统一限流）"""
    token = request.headers.get('X-Kline-Token', '')
    if not kline_service.check_token(token):
        return jsonify({'success': False, 'error': 'unauthorized'}), 401
    try:
        task = kline_service.next_task()
        return jsonify({'success': True, 'data': {'task': task}})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'任务领取失败: {e}'}), 500


@app.route('/api/kline/tasks/result', methods=['POST'])
def kline_task_result():
    """PythonGO 数据桥接策略：回传 K 线拉取结果"""
    token = request.headers.get('X-Kline-Token', '')
    if not kline_service.check_token(token):
        return jsonify({'success': False, 'error': 'unauthorized'}), 401
    try:
        payload = request.get_json(silent=True)
        result = kline_service.submit_result(payload or {})
        return jsonify({'success': True, 'data': result})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'任务结果处理失败: {e}'}), 500

def get_option_multiplier(symbol):
    """
    获取期权合约乘数
    symbol: 期权合约代码，如 'AP603C10000'
    """
    # 提取品种ID（前3个字母 + C/P）
    # 例如: AP603C10000 -> APC
    match = re.match(r'^([A-Za-z]+)\d+[CP]', symbol)
    if match:
        variety_code = match.group(1).upper() + 'C'  # 默认用C，APC/APP的乘数相同
        return option_multiplier_cache.get(variety_code)

    return None

def load_option_multipliers():
    """
    从akshare加载期权合约乘数数据和到期日数据
    """
    global option_multiplier_cache, option_expiry_cache
    try:
        df = ak.option_contract_info_ctp()

        # 按品种ID分组，获取合约乘数
        variety_multipliers = df.groupby('品种ID').agg({'合约乘数': 'first'}).to_dict()['合约乘数']

        # 按品种ID分组，获取每个品种的到期日（只取第一个合约的到期日）
        variety_expiry_map = {}
        for variety_id in df['品种ID'].unique():
            variety_df = df[df['品种ID'] == variety_id]
            if not variety_df.empty:
                # 取该品种第一个合约的到期日，同一品种的所有期权合约到期日相同
                variety_expiry_map[variety_id] = variety_df.iloc[0]['最后交易日']

        option_multiplier_cache = variety_multipliers
        option_expiry_cache = variety_expiry_map

    except Exception as e:
        option_multiplier_cache = {}
        option_expiry_cache = {}

def load_exchange_product_map(force_from_akshare=False):
    """
    从本地JSON文件或akshare加载交易所和品种的映射关系
    如果JSON文件存在且不强制更新，优先从JSON加载

    Args:
        force_from_akshare: 是否强制从akshare重新加载
    """
    global exchange_product_cache
    try:
        # 如果不强制从akshare加载，先尝试从本地JSON文件加载
        if not force_from_akshare and os.path.exists(EXCHANGE_MAPPING_FILE):
            with open(EXCHANGE_MAPPING_FILE, 'r', encoding='utf-8') as f:
                exchange_product_cache = json.load(f)
            return

        # 从akshare加载
        df = ak.option_contract_info_ctp()

        # 从品种ID中提取品种前缀（如 al_o -> al, APC -> AP, IO -> IO）
        product_to_exchange_map = {}

        for _, row in df.iterrows():
            variety_id = row['品种ID']

            # 提取品种前缀
            if variety_id.endswith('_o'):
                # 格式: al_o -> al
                prefix = variety_id[:-2].upper()
            elif len(variety_id) == 3 and variety_id[2] in ['C', 'P']:
                # 格式: APC/APC -> AP
                prefix = variety_id[:2].upper()
            elif len(variety_id) == 2 and variety_id[1].isdigit():
                # 格式: IO/MO/HO -> IO/MO/HO
                prefix = variety_id.upper()
            else:
                prefix = variety_id.upper()

            # 根据品种前缀确定交易所
            # 上期所
            shfe_products = ['CU', 'AL', 'ZN', 'PB', 'NI', 'SN', 'AU', 'AO', 'AG', 'RB', 'BR', 'HC', 'SS', 'BU', 'RU', 'SP', 'FU']
            # 郑商所
            czce_products = ['AP', 'CJ', 'CF', 'CY', 'SR', 'RM', 'OI', 'MA', 'FG', 'TA', 'ZC', 'UR', 'SA', 'PF', 'SM', 'SF', 'WH', 'PM', 'RI', 'LR', 'JR', 'RS', 'PK', 'SH']
            # 大商所
            dce_products = ['M', 'Y', 'A', 'B', 'BZ', 'P', 'C', 'CS', 'JD', 'RR', 'BB', 'FB', 'L', 'V', 'PP', 'J', 'JM', 'I', 'EG', 'EB', 'PG', 'LH', 'PK', 'LG']
            # 中金所
            cffex_products = ['IF', 'IH', 'IM', 'IC', 'TS', 'TF', 'T', 'MO', 'HO']
            # 广期所
            gfex_products = ['SI', 'LC', 'PS', 'PT', 'PD']

            if prefix in shfe_products:
                exchange = '上期所'
            elif prefix in czce_products:
                exchange = '郑商所'
            elif prefix in dce_products:
                exchange = '大商所'
            elif prefix in cffex_products:
                exchange = '中金所'
            elif prefix in gfex_products:
                exchange = '广期所'
            else:
                exchange = '未知'

            if exchange not in product_to_exchange_map:
                product_to_exchange_map[exchange] = []
            if prefix not in product_to_exchange_map[exchange]:
                product_to_exchange_map[exchange].append(prefix)

        exchange_product_cache = product_to_exchange_map

        # 保存到JSON文件
        save_exchange_mapping_to_json(exchange_product_cache)

    except Exception as e:
        exchange_product_cache = {}

def save_exchange_mapping_to_json(mapping_data):
    """保存交易所品种映射到JSON文件"""
    try:
        with open(EXCHANGE_MAPPING_FILE, 'w', encoding='utf-8') as f:
            json.dump(mapping_data, f, ensure_ascii=False, indent=2)
    except Exception as e:
        pass

@app.route('/api/option_multipliers')
def get_option_multipliers():
    """获取所有期权合约乘数"""
    if not option_multiplier_cache:
        load_option_multipliers()
    return jsonify({
        'success': True,
        'data': option_multiplier_cache
    })

@app.route('/api/option_multiplier/<symbol>')
def get_option_multiplier_api(symbol):
    """获取指定期权合约的乘数"""
    if not option_multiplier_cache:
        load_option_multipliers()

    multiplier = get_option_multiplier(symbol)
    if multiplier:
        return jsonify({
            'success': True,
            'symbol': symbol.upper(),
            'multiplier': multiplier
        })
    else:
        return jsonify({
            'success': False,
            'symbol': symbol.upper(),
            'error': '未找到合约乘数'
        })

@app.route('/api/option_expiry/<symbol>')
def get_option_expiry_api(symbol):
    """获取指定期权合约的到期日"""
    if not option_expiry_cache:
        load_option_multipliers()

    import re

    # 从合约代码中提取品种ID
    # 格式1: 字母+数字+C/P+数字 (如 al2602C24400) -> 品种ID: al_o
    # 格式2: 字母+数字+-C-/P-+数字 (如 a2603-C-3400) -> 品种ID: a_o
    # 格式3: 上期所/郑商所 (如 HO2602-C-2650) -> 品种ID: HO (如果是中金所)

    variety_id = None
    letter_part = None

    # 从exchange_mapping获取各交易所品种列表
    cffex_products = exchange_mapping.get('中金所', [])
    czce_products = exchange_mapping.get('郑商所', [])

    # 先判断品种类型,再应用对应的模式
    # 提取字母部分
    match_letter = re.match(r'^([A-Za-z]+)', symbol)
    if match_letter:
        letter_part = match_letter.group(1).upper()

    # 根据品种类型选择匹配模式
    if letter_part in cffex_products:
        # 中金所品种: IO, MO, HO
        # 优先匹配格式3: HO2602-C-2650
        match3 = re.match(r'^([A-Za-z]+)(\d+)-([CP])-([\d.]+)$', symbol)
        if match3:
            variety_id = letter_part
        else:
            # 备用格式2: IO2602C5800
            match2 = re.match(r'^([A-Za-z]+)(\d+)([CP])(\d+)$', symbol)
            if match2:
                variety_id = letter_part
    else:
        # 其他交易所品种
        # 郑商所品种：只对包含C/P的期权合约格式添加C后缀
        if letter_part in czce_products:
            match2 = re.match(r'^([A-Za-z]+)(\d+)([CP])(\d+)$', symbol)
            if match2:
                variety_id = f"{letter_part}C"
            else:
                match1 = re.match(r'^([A-Za-z]+)(\d+)-([CP])-([\d.]+)$', symbol)
                if match1:
                    variety_id = f"{letter_part}C"
                # 如果不包含C/P，使用原始品种ID（不加C后缀）
                else:
                    variety_id = letter_part
        # 上期所品种: al2602C24400 -> al_o
        else:
            # 只对包含C/P的期权合约格式添加_o后缀
            match2 = re.match(r'^([A-Za-z]+)(\d+)([CP])(\d+)$', symbol)
            if match2:
                variety_id = f"{letter_part.lower()}_o"
            else:
                match1 = re.match(r'^([A-Za-z]+)(\d+)-([CP])-([\d.]+)$', symbol)
                if match1:
                    variety_id = f"{letter_part.lower()}_o"
                # 如果不包含C/P，使用原始品种ID（不加_o后缀）
                else:
                    variety_id = letter_part.lower()

    if variety_id:
        # 精确匹配品种ID
        expiry_date = option_expiry_cache.get(variety_id)

        # 如果找不到，尝试备用查找逻辑
        if not expiry_date:
            # 郑商所品种：如果找不到PRC，尝试PR
            if variety_id.endswith('C') and variety_id[:-1] in option_expiry_cache:
                variety_id_fallback = variety_id[:-1]
                expiry_date = option_expiry_cache.get(variety_id_fallback)
            # 上期所品种：如果找不到al_o，尝试al
            elif variety_id.endswith('_o') and variety_id[:-2] in option_expiry_cache:
                variety_id_fallback = variety_id[:-2]
                expiry_date = option_expiry_cache.get(variety_id_fallback)
            # 中金所MO品种：尝试IM
            elif variety_id == 'MO' and 'IM' in option_expiry_cache:
                variety_id_fallback = 'IM'
                expiry_date = option_expiry_cache.get(variety_id_fallback)

        if expiry_date:
            return jsonify({
                'success': True,
                'symbol': symbol.upper(),
                'expiry_date': expiry_date
            })
        else:
            # 特殊处理: MO品种,如果找不到,尝试转换为IM
            if variety_id == 'MO':
                variety_id_im = 'IM'
                expiry_date_im = option_expiry_cache.get(variety_id_im)
                if expiry_date_im:
                    return jsonify({
                        'success': True,
                        'symbol': symbol.upper(),
                        'expiry_date': expiry_date_im
                    })

    # 检查是否是期货合约而非期权合约
    # 如果合约代码不包含C/P后缀，提示用户
    is_option = bool(re.search(r'[CP]-?\d+$|Call|Put', symbol))
    error_msg = '未找到到期日'
    if not is_option:
        error_msg = f'{error_msg}（{symbol}可能不是期权合约）'

    return jsonify({
        'success': False,
        'symbol': symbol.upper(),
        'error': error_msg
    })

@app.route('/api/clear_cache', methods=['POST'])
def clear_cache():
    """清除价格缓存"""
    global price_cache, cache_time, option_multiplier_cache, option_expiry_cache, exchange_product_cache
    price_cache.clear()
    option_multiplier_cache.clear()
    option_expiry_cache.clear()
    exchange_product_cache.clear()
    cache_time = 0
    # 立即重新加载期权数据
    load_option_multipliers()
    load_exchange_product_map()
    return jsonify({'success': True, 'message': '缓存已清除'})

@app.route('/api/exchange_products')
def get_exchange_products():
    """获取交易所和品种的映射关系"""
    # 每次都检查JSON文件是否更新
    load_exchange_product_map()
    response = jsonify({
        'success': True,
        'data': exchange_product_cache
    })
    # 添加缓存控制，避免浏览器缓存
    response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response

@app.route('/api/exchange_products', methods=['PUT'])
def update_exchange_products():
    """更新交易所和品种的映射关系"""
    try:
        data = request.json
        if not data:
            return jsonify({
                'success': False,
                'error': '请提供映射数据'
            }), 400

        # 验证数据格式
        if not isinstance(data, dict):
            return jsonify({
                'success': False,
                'error': '数据格式错误'
            }), 400

        # 更新缓存
        exchange_product_cache = data

        # 保存到JSON文件
        save_exchange_mapping_to_json(exchange_product_cache)

        return jsonify({
            'success': True,
            'message': '交易所和品种映射已更新',
            'data': exchange_product_cache
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/exchange_products/refresh', methods=['POST'])
def refresh_exchange_products():
    """从akshare强制更新交易所和品种的映射关系"""
    try:
        load_exchange_product_map(force_from_akshare=True)

        return jsonify({
            'success': True,
            'message': '已从akshare更新交易所和品种映射',
            'data': exchange_product_cache
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/check_csv_files/<dateStr>')
def check_csv_files(dateStr):
    """检查指定日期的CSV文件是否存在"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 创建日期文件夹路径
        date_folder = os.path.join(account_dir, dateStr)
        if not os.path.exists(date_folder):
            return jsonify({
                'success': True,
                'exists': False,
                'files': {
                    'realtime': False,
                    'sensitivity': False,
                    'trade': False
                }
            })

        files = os.listdir(date_folder)

        # 检查两个必需文件是否存在（持仓敏感度和实时持仓）
        realtimeExists = any(('实时持仓' in f or '持仓' in f) and '敏感度' not in f and '已成交' not in f and f.endswith('.csv') for f in files)
        sensitivityExists = any('敏感度' in f and f.endswith('.csv') for f in files)

        # 检查可选的交易记录和资金文件
        tradeExists = any(('已成交' in f or '交易' in f) and f.endswith('.csv') for f in files)
        fundExists = any('实时资金' in f and f.endswith('.csv') for f in files)

        return jsonify({
            'success': True,
            'exists': realtimeExists and sensitivityExists,
            'files': {
                'realtime': realtimeExists,
                'sensitivity': sensitivityExists,
                'trade': tradeExists,
                'fund': fundExists
            }
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/save_csv_files/<dateStr>', methods=['POST'])
def save_csv_files(dateStr):
    """保存CSV文件到本地（按日期文件夹组织），包括两个必需文件和两个可选文件"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.form.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 创建日期文件夹（如果不存在）
        date_folder = os.path.join(account_dir, dateStr)
        if not os.path.exists(date_folder):
            os.makedirs(date_folder)

        files = request.files

        # 文件类型映射
        file_types = {
            'realtime': '实时持仓',
            'sensitivity': '持仓敏感度',
            'trade': '交易记录'
        }

        saved_files = []
        for key in files:
            file = files[key]
            if file:
                # 保存文件到日期文件夹
                filename = file.filename
                filepath = os.path.join(date_folder, filename)
                file.save(filepath)
                saved_files.append(filename)

        return jsonify({
            'success': True,
            'message': f'文件已保存 ({dateStr})',
            'files': saved_files
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/load_csv_files/<dateStr>')
def load_csv_files(dateStr):
    """根据日期加载CSV文件（从日期文件夹加载）"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 检查日期文件夹是否存在
        date_folder = os.path.join(account_dir, dateStr)
        if not os.path.exists(date_folder):
            return jsonify({
                'success': False,
                'error': f'日期文件夹不存在: {dateStr}'
            }), 404

        files = os.listdir(date_folder)
        matched_files = {}

        # 查找三个必需的文件和一个可选的文件
        for filename in files:
            if not filename.endswith('.csv'):
                continue
            # 判断文件类型（匹配实际文件名格式）
            if ('实时持仓' in filename or '持仓' in filename) and '敏感度' not in filename and '已成交' not in filename:
                matched_files['realtime'] = filename
            elif '敏感度' in filename:
                matched_files['sensitivity'] = filename
            elif '已成交' in filename or '交易' in filename:
                matched_files['trade'] = filename
            elif '资金' in filename or '实时资金' in filename:
                matched_files['fund'] = filename

        if not matched_files or len(matched_files) < 3:
            return jsonify({
                'success': False,
                'error': f'未找到完整的CSV文件，找到: {list(matched_files.keys())}'
            }), 404

        # 读取文件内容（尝试多种编码）
        result = {}
        for file_type, filename in matched_files.items():
            filepath = os.path.join(date_folder, filename)
            content = None

            # 尝试用 GBK 编码读取
            try:
                with open(filepath, 'r', encoding='gbk') as f:
                    content = f.read()
            except UnicodeDecodeError:
                # GBK 失败，尝试用 UTF-8
                try:
                    with open(filepath, 'r', encoding='utf-8') as f:
                        content = f.read()
                except UnicodeDecodeError:
                    # UTF-8 也失败，尝试用 utf-8-sig
                    with open(filepath, 'r', encoding='utf-8-sig') as f:
                        content = f.read()
            except Exception as e:
                content = None

            result[file_type] = content

        return jsonify({
            'success': True,
            'data': result,
            'files': matched_files
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/list_saved_dates')
def list_saved_dates():
    """列出所有已保存数据的日期（从日期文件夹读取）"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 获取请求参数（可选的年月过滤）
        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)

        # 获取所有子文件夹（日期文件夹）
        items = os.listdir(account_dir)
        dates = []

        for item in items:
            item_path = os.path.join(account_dir, item)
            # 只处理文件夹
            if os.path.isdir(item_path):
                # 验证日期格式 (YYYY.MM.DD)
                import re
                match = re.match(r'^(\d{4})\.(\d{2})\.(\d{2})$', item)
                if match:
                    # 如果指定了年月，进行过滤
                    if year is not None and month is not None:
                        item_year = int(match.group(1))
                        item_month = int(match.group(2))
                        if item_year != year or item_month != month:
                            continue
                    dates.append(item)
        # 按日期降序排序
        dates.sort(reverse=True)
        return jsonify({
            'success': True,
            'dates': dates
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/save_data/<dateStr>', methods=['POST'])
def save_data(dateStr):
    """保存数据到本地文件"""
    try:
        data = request.json

        # 保存整合后的数据
        filename = f'trading_data_{dateStr}.json'
        filepath = os.path.join(DATA_DIR, filename)

        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return jsonify({
            'success': True,
            'message': f'数据已保存 ({dateStr})'
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/load_data/<dateStr>')
def load_data(dateStr):
    """从本地文件加载数据"""
    try:
        filename = f'trading_data_{dateStr}.json'
        filepath = os.path.join(DATA_DIR, filename)

        if not os.path.exists(filepath):
            return jsonify({
                'success': False,
                'error': '未找到该日期的数据'
            }), 404

        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)

        return jsonify({
            'success': True,
            'data': data
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/list_saved_data')
def list_saved_data():
    """列出所有已保存的数据日期"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        files = os.listdir(account_dir)
        saved_dates = []

        for filename in files:
            if os.path.isdir(os.path.join(account_dir, filename)) and filename.startswith('202'):
                saved_dates.append(filename)

        saved_dates.sort(reverse=True)
        return jsonify({
            'success': True,
            'dates': saved_dates
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/upload_market_image/<dateStr>', methods=['POST'])
def upload_market_image(dateStr):
    """上传行情图片到指定日期文件夹"""
    try:
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 获取上传的文件
        if 'file' not in request.files:
            return jsonify({
                'success': False,
                'error': '没有找到上传的文件'
            }), 400

        file = request.files['file']
        if file.filename == '':
            return jsonify({
                'success': False,
                'error': '没有选择文件'
            }), 400

        # 获取合约品种和账户
        contract = request.form.get('contract', 'unknown')
        account = request.form.get('account', 'default')
        account_dir = get_account_dir(account)

        # 创建日期文件夹（如果不存在）
        date_folder = os.path.join(account_dir, dateStr)
        if not os.path.exists(date_folder):
            os.makedirs(date_folder)

        # 创建market_images子文件夹（如果不存在）
        market_images_folder = os.path.join(date_folder, 'market_images')
        if not os.path.exists(market_images_folder):
            os.makedirs(market_images_folder)

        # 保存图片文件，支持多张图片
        # 查找已存在的图片，确定序号
        if file.filename:
            file_ext = file.filename.rsplit('.', 1)[-1].lower()
        else:
            file_ext = 'png'

        # 查找该品种已有的图片，并提取最大序号
        import re
        existing_files = os.listdir(market_images_folder) if os.path.exists(market_images_folder) else []
        # 使用正则匹配：contract(_{n})_{dateStr}.{ext}
        pattern = re.compile(rf'^{re.escape(contract)}(?:\((\d+)\))?_{re.escape(dateStr)}\.(png|jpg|jpeg|gif)$', re.IGNORECASE)
        matching_files = [f for f in existing_files if pattern.match(f)]

        if not matching_files:
            # 第一张图片，不加序号
            filename = f'{contract}_{dateStr}.{file_ext}'
        else:
            # 已有图片，提取最大序号
            max_num = 0
            for f in matching_files:
                match = pattern.match(f)
                if match:
                    num = match.group(1)
                    if num:
                        max_num = max(max_num, int(num))
            # 使用最大序号+1作为新序号
            filename = f'{contract}({max_num+1})_{dateStr}.{file_ext}'

        filepath = os.path.join(market_images_folder, filename)

        file.save(filepath)

        return jsonify({
            'success': True,
            'message': f'行情图片已保存 ({dateStr}/{contract})',
            'filename': filename
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/get_market_image/<dateStr>/<contract>')
def get_market_image(dateStr, contract):
    """获取指定日期和品种的行情图片"""
    try:
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 构建market_images文件夹路径
        market_images_folder = os.path.join(DATA_DIR, dateStr, 'market_images')

        if not os.path.exists(market_images_folder):
            return jsonify({
                'success': False,
                'error': '暂无行情图片'
            }), 404

        # 查找匹配该合约的图片文件
        files = os.listdir(market_images_folder)
        target_filename = f'{contract}_{dateStr}'
        matching_files = [f for f in files if f.startswith(target_filename) and f.lower().endswith(('.png', '.jpg', '.jpeg', '.gif'))]

        if not matching_files:
            return jsonify({
                'success': False,
                'error': '暂无行情图片'
            }), 404

        # 选择匹配的图片文件（取第一个）
        latest_file = matching_files[0]
        filepath = os.path.join(market_images_folder, latest_file)

        # 返回图片URL
        return jsonify({
            'success': True,
            'url': f'http://localhost:5000/api/market_image_file/{dateStr}/{latest_file}',
            'filename': latest_file
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/market_image_file/<dateStr>/<filename>')
def serve_market_image_file(dateStr, filename):
    """提供行情图片文件访问"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        filepath = os.path.join(account_dir, dateStr, 'market_images', filename)
        return send_from_directory(os.path.dirname(filepath), filename)
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 404

@app.route('/api/get_market_images/<dateStr>/<contract>')
def get_market_images(dateStr, contract):
    """获取指定日期和品种的所有行情图片"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 构建market_images文件夹路径
        market_images_folder = os.path.join(account_dir, dateStr, 'market_images')

        if not os.path.exists(market_images_folder):
            return jsonify({
                'success': False,
                'error': '暂无行情图片'
            }), 404

        # 查找匹配该合约的所有图片文件
        files = os.listdir(market_images_folder)
        import re
        # 使用正则匹配：contract(_{n})_{dateStr}.{ext} 或 contract_{dateStr}.{ext}
        pattern = re.compile(rf'^{re.escape(contract)}(?:\((\d+)\))?_{re.escape(dateStr)}\.(png|jpg|jpeg|gif)$', re.IGNORECASE)
        matching_files = [f for f in files if pattern.match(f)]

        # 按序号排序
        def get_sort_key(filename):
            match = pattern.match(filename)
            if match:
                num = match.group(1)
                if num:
                    return int(num)
                else:
                    return 0
            return 0

        matching_files.sort(key=get_sort_key)

        if not matching_files:
            return jsonify({
                'success': False,
                'error': '暂无行情图片'
            }), 404

        # 返回所有图片URL
        image_urls = [f'http://localhost:5000/api/market_image_file/{dateStr}/{f}?account={account}' for f in matching_files]
        return jsonify({
            'success': True,
            'images': image_urls,
            'filenames': matching_files
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/delete_market_image/<dateStr>', methods=['POST'])
def delete_market_image(dateStr):
    """删除行情图片"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.get_json().get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 获取文件名
        data = request.get_json()
        if not data or 'filename' not in data:
            return jsonify({
                'success': False,
                'error': '缺少文件名参数'
            }), 400

        filename = data['filename']

        # 构建文件路径
        filepath = os.path.join(account_dir, dateStr, 'market_images', filename)

        if not os.path.exists(filepath):
            return jsonify({
                'success': False,
                'error': '文件不存在'
            }), 404

        # 删除文件
        os.remove(filepath)

        # 重新编号剩余的图片
        market_images_folder = os.path.join(account_dir, dateStr, 'market_images')
        files = os.listdir(market_images_folder)

        # 提取合约品种（从文件名）
        if '(' in filename:
            base_contract = filename.split('(')[0]
        else:
            base_contract = filename.split('_')[0]

        # 使用正则匹配所有该品种的图片
        pattern = re.compile(rf'^{re.escape(base_contract)}(?:\((\d+)\))?_{re.escape(dateStr)}\.(png|jpg|jpeg|gif)$', re.IGNORECASE)
        matching_files = [f for f in files if pattern.match(f)]

        # 按编号排序
        def get_sort_key(filename):
            match = pattern.match(filename)
            if match:
                num = match.group(1)
                if num:
                    return int(num)
                else:
                    return 0
            return 0

        matching_files.sort(key=get_sort_key)

        # 重新编号
        for i, old_file in enumerate(matching_files, start=1):
            if i == 1:
                # 第一张不加序号
                new_filename = f'{base_contract}_{dateStr}.{old_file.rsplit(".", 1)[-1]}'
            else:
                new_filename = f'{base_contract}({i})_{dateStr}.{old_file.rsplit(".", 1)[-1]}'

            old_filepath = os.path.join(market_images_folder, old_file)
            new_filepath = os.path.join(market_images_folder, new_filename)

            if old_file != new_filename:
                # 如果目标文件已存在，先删除
                if os.path.exists(new_filepath):
                    os.remove(new_filepath)
                # 使用 replace 来重命名（可以覆盖已存在的文件）
                os.replace(old_filepath, new_filepath)

        return jsonify({
            'success': True,
            'message': '图片已删除'
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/save_market_comment/<dateStr>', methods=['POST'])
def save_market_comment(dateStr):
    """保存行情简评到JSON文件"""
    try:
        # 获取账户参数，默认为 'default'
        data = request.get_json()
        account = data.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        if not data:
            return jsonify({
                'success': False,
                'error': '无效的请求数据'
            }), 400

        contract = data.get('contract', '').strip()
        comment = data.get('comment', '').strip()

        if not contract:
            return jsonify({
                'success': False,
                'error': '合约品种不能为空'
            }), 400

        # 创建日期文件夹（如果不存在）
        date_folder = os.path.join(account_dir, dateStr)
        if not os.path.exists(date_folder):
            os.makedirs(date_folder)

        # 行情简评文件路径
        comments_file = os.path.join(date_folder, 'market_comments.json')

        # 加载现有的简评数据
        comments_data = {}
        if os.path.exists(comments_file):
            try:
                with open(comments_file, 'r', encoding='utf-8') as f:
                    comments_data = json.load(f)
            except Exception as e:
                pass

        # 更新简评数据
        comments_data[contract] = comment

        # 保存到文件
        with open(comments_file, 'w', encoding='utf-8') as f:
            json.dump(comments_data, f, ensure_ascii=False, indent=2)

        return jsonify({
            'success': True,
            'message': '简评保存成功'
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/get_market_comments/<dateStr>')
def get_market_comments(dateStr):
    """获取指定日期的所有行情简评"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 行情简评文件路径
        comments_file = os.path.join(account_dir, dateStr, 'market_comments.json')

        # 如果文件不存在，返回空数据
        if not os.path.exists(comments_file):
            return jsonify({
                'success': True,
                'comments': {}
            })

        # 读取简评数据
        with open(comments_file, 'r', encoding='utf-8') as f:
            comments_data = json.load(f)

        return jsonify({
            'success': True,
            'comments': comments_data
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/save_trading_plan/<dateStr>', methods=['POST'])
def save_trading_plan(dateStr):
    """保存交易计划到JSON文件"""
    try:
        import uuid
        from datetime import datetime
        
        # 获取账户参数，默认为 'default'
        data = request.get_json()
        account = data.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        if not data:
            return jsonify({
                'success': False,
                'error': '无效的请求数据'
            }), 400

        contract = data.get('contract', '').strip()
        plan = data.get('plan', '').strip()

        if not contract:
            return jsonify({
                'success': False,
                'error': '合约品种不能为空'
            }), 400
        
        if not plan:
            return jsonify({
                'success': False,
                'error': '交易计划内容不能为空'
            }), 400

        # 创建日期文件夹（如果不存在）
        date_folder = os.path.join(account_dir, dateStr)
        if not os.path.exists(date_folder):
            os.makedirs(date_folder)

        # 交易计划文件路径
        plans_file = os.path.join(date_folder, 'trading_plans.json')

        # 加载现有的计划数据
        plans_data = []
        if os.path.exists(plans_file):
            try:
                with open(plans_file, 'r', encoding='utf-8') as f:
                    plans_data = json.load(f)
            except Exception as e:
                pass

        # 创建新计划
        new_plan = {
            'id': str(uuid.uuid4()),
            'contract': contract,
            'plan': plan,
            'timestamp': datetime.now().isoformat()
        }
        
        # 添加到计划列表
        plans_data.append(new_plan)

        # 保存到文件
        with open(plans_file, 'w', encoding='utf-8') as f:
            json.dump(plans_data, f, ensure_ascii=False, indent=2)

        return jsonify({
            'success': True,
            'message': '交易计划保存成功',
            'plan_id': new_plan['id']
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/get_trading_plans/<dateStr>')
def get_trading_plans(dateStr):
    """获取指定日期的所有交易计划"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 交易计划文件路径
        plans_file = os.path.join(account_dir, dateStr, 'trading_plans.json')

        # 如果文件不存在，返回空数组
        if not os.path.exists(plans_file):
            return jsonify({
                'success': True,
                'plans': []
            })

        # 读取计划数据
        with open(plans_file, 'r', encoding='utf-8') as f:
            plans_data = json.load(f)

        return jsonify({
            'success': True,
            'plans': plans_data
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/delete_trading_plan/<dateStr>/<planId>', methods=['DELETE'])
def delete_trading_plan(dateStr, planId):
    """删除指定的交易计划"""
    try:
        # 获取账户参数，默认为 'default'
        account = request.args.get('account', 'default')
        account_dir = get_account_dir(account)
        
        # 验证日期字符串
        if not dateStr or dateStr.lower() in ('null', 'none', 'undefined'):
            return jsonify({
                'success': False,
                'error': '请先选择一个有效的交易日期'
            }), 400

        # 交易计划文件路径
        plans_file = os.path.join(account_dir, dateStr, 'trading_plans.json')

        # 如果文件不存在，返回成功
        if not os.path.exists(plans_file):
            return jsonify({
                'success': True,
                'message': '交易计划文件不存在'
            })

        # 读取计划数据
        with open(plans_file, 'r', encoding='utf-8') as f:
            plans_data = json.load(f)

        # 过滤掉要删除的计划
        original_count = len(plans_data)
        plans_data = [p for p in plans_data if p['id'] != planId]

        if len(plans_data) == original_count:
            return jsonify({
                'success': False,
                'error': '未找到指定的交易计划'
            }), 404

        # 保存到文件
        with open(plans_file, 'w', encoding='utf-8') as f:
            json.dump(plans_data, f, ensure_ascii=False, indent=2)

        return jsonify({
            'success': True,
            'message': '交易计划删除成功'
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/kline/<symbol>')
def get_kline_data(symbol):
    """获取期货品种K线数据（从现在到半年前的日线）"""
    try:
        # 解析参数
        # 注意：不需要end_date参数，直接返回最新到半年前的数据
        # 前端只传symbol，后端自动获取最新数据
        file_date = request.args.get('end_date')  # 仅用于标注，不用于过滤数据
        
        print(f"获取K线数据: symbol={symbol}, 文件日期={file_date}")
        
        # 测试模式：如果symbol是"test"，返回模拟数据
        if symbol == 'test':
            import random
            dates = []
            opens = []
            highs = []
            lows = []
            closes = []
            volumes = []
            
            # 计算默认的日期范围（半年）
            start_date = (datetime.now() - timedelta(days=180)).strftime('%Y%m%d')
            end_date = datetime.now().strftime('%Y%m%d')
            
            base_price = 100.0
            current_date = datetime.strptime(start_date, '%Y%m%d')
            end_dt = datetime.strptime(end_date, '%Y%m%d')
            
            while current_date <= end_dt:
                dates.append(current_date.strftime('%Y-%m-%d'))
                open_price = base_price + random.uniform(-2, 2)
                close_price = open_price + random.uniform(-5, 5)
                high_price = max(open_price, close_price) + random.uniform(0, 3)
                low_price = min(open_price, close_price) - random.uniform(0, 3)
                
                opens.append(round(open_price, 2))
                highs.append(round(high_price, 2))
                lows.append(round(low_price, 2))
                closes.append(round(close_price, 2))
                volumes.append(random.randint(1000, 10000))
                
                current_date += timedelta(days=1)
                if current_date.weekday() >= 5:  # 跳过周末
                    current_date += timedelta(days=2)
                base_price = close_price
            
            return jsonify({
                'success': True,
                'symbol': 'TEST',
                'start_date': start_date,
                'end_date': end_date,
                'file_date': end_date,
                'data': {
                    'dates': dates,
                    'open': opens,
                    'high': highs,
                    'low': lows,
                    'close': closes,
                    'volume': volumes
                }
            })
        
        # 方法: 使用新浪期货历史数据（futures_zh_daily_sina）
        # 这个接口直接接受合约代码，如'ag2602'
        # 这个接口直接接受合约代码，如'ag2602'
        try:
            print(f"调用新浪期货日线接口: {symbol}")
            df = ak.futures_zh_daily_sina(symbol=symbol)

            if df is not None and not df.empty:
                print(f"成功获取K线数据: {symbol}, 共{len(df)}条")
                print(f"列名: {df.columns.tolist()}")

                # 检查必要的列是否存在
                required_cols = ['date', 'open', 'high', 'low', 'close']
                missing_cols = [col for col in required_cols if col not in df.columns]

                if missing_cols:
                    print(f"警告: 缺少列 {missing_cols}")
                    print(f"可用列: {df.columns.tolist()}")

                # 转换日期格式
                df['date'] = pd.to_datetime(df['date'])

                # 限制为最近三个月的数据
                three_months_ago = datetime.now() - timedelta(days=90)
                df = df[df['date'] >= three_months_ago]
                print(f"限制为最近三个月后数据: {len(df)}条")

                # 获取日期范围用于返回
                date_range_start = df['date'].min().strftime('%Y%m%d')
                date_range_end = df['date'].max().strftime('%Y%m%d')

                return jsonify({
                    'success': True,
                    'symbol': symbol,
                    'start_date': date_range_start,
                    'end_date': date_range_end,
                    'file_date': file_date,
                    'data': {
                        'dates': df['date'].dt.strftime('%Y-%m-%d').tolist(),
                        'open': df['open'].tolist() if 'open' in df.columns else [],
                        'high': df['high'].tolist() if 'high' in df.columns else [],
                        'low': df['low'].tolist() if 'low' in df.columns else [],
                        'close': df['close'].tolist() if 'close' in df.columns else [],
                        'volume': df['volume'].tolist() if 'volume' in df.columns else []
                    }
                })
            else:
                print(f"新浪接口未返回数据: {symbol}")
                return jsonify({
                    'success': False,
                    'error': f'无法获取品种 {symbol} 的K线数据',
                    'details': '该合约可能不存在或没有交易数据'
                }), 404
                
        except Exception as e:
            import traceback
            traceback.print_exc()
            print(f"获取K线数据失败: {e}")
            return jsonify({
                'success': False,
                'error': f'获取K线数据失败: {str(e)}',
                'symbol': symbol
            }), 500
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        print(f"获取K线数据失败: {e}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

# ============ 认证API端点 ============

@app.route('/api/login', methods=['POST'])
def login():
    """用户登录API"""
    try:
        data = request.get_json()
        username = data.get('username', '').strip()
        password = data.get('password', '')

        if not username or not password:
            return jsonify({
                'success': False,
                'error': '用户名和密码不能为空'
            }), 400

        # 检查账户是否被锁定
        is_locked, lock_until = check_account_lock(username)
        if is_locked:
            remaining_minutes = int((lock_until - datetime.now()).total_seconds() / 60)
            return jsonify({
                'success': False,
                'error': f'账户已锁定，请{remaining_minutes}分钟后再试'
            }), 403

        # 加载用户数据并验证
        users_data = load_users()
        user_found = None

        for user in users_data['users']:
            if user['username'] == username:
                user_found = user
                break

        if not user_found:
            return jsonify({
                'success': False,
                'error': '用户名或密码错误'
            }), 401

        # 验证密码
        if verify_password(password, user_found['password_hash']):
            # 登录成功，记录成功
            record_login_attempt(username, True)

            # 生成token
            token = generate_token(username)

            return jsonify({
                'success': True,
                'token': token,
                'username': username,
                'expires_in': JWT_EXPIRATION_HOURS * 3600
            })
        else:
            # 登录失败，记录失败
            record_login_attempt(username, False)

            # 检查是否达到最大尝试次数
            users_data = load_users()
            for user in users_data['users']:
                if user['username'] == username:
                    remaining_attempts = 5 - user['failed_attempts']
                    if user.get('locked_until'):
                        lock_time = datetime.fromisoformat(user['locked_until'])
                        remaining_minutes = int((lock_time - datetime.now()).total_seconds() / 60)
                        return jsonify({
                            'success': False,
                            'error': f'登录失败次数过多，账户已锁定{remaining_minutes}分钟'
                        }), 403
                    else:
                        return jsonify({
                            'success': False,
                            'error': f'用户名或密码错误（剩余尝试次数：{remaining_attempts}）'
                        }), 401

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': '登录失败，请稍后重试'
        }), 500

@app.route('/api/verify_token', methods=['POST'])
def verify_token_endpoint():
    """验证token有效性"""
    try:
        data = request.get_json()
        token = data.get('token', '')

        if not token:
            return jsonify({
                'success': False,
                'error': 'Token不能为空'
            }), 400

        payload = verify_token(token)

        if payload:
            return jsonify({
                'success': True,
                'valid': True,
                'username': payload.get('username')
            })
        else:
            return jsonify({
                'success': False,
                'valid': False,
                'error': 'Token无效或已过期'
            }), 401

    except Exception as e:
        return jsonify({
            'success': False,
            'valid': False,
            'error': '验证失败'
        }), 500

@app.before_request
def initialize_caches():
    """在第一个请求之前初始化缓存"""
    global option_multiplier_cache, option_expiry_cache, exchange_product_cache, _caches_initialized
    # 使用标志变量确保只初始化一次
    if not _caches_initialized:
        load_option_multipliers()
        load_exchange_product_map()
        _caches_initialized = True

if __name__ == '__main__':
    print("=" * 50)
    print("期货收盘价数据服务启动中...")
    print("访问地址: http://localhost:5000")
    print("=" * 50)

    print("\nAPI 端点:")
    print("  GET /api/price/<symbol>  - 获取指定合约收盘价")
    print("  GET /api/price_akshare/<symbol>  - akshare获取指定合约收盘价")
    print("  GET /api/option_multipliers  - 获取所有期权合约乘数")
    print("  GET /api/option_expiry/<symbol>  - 获取指定期权合约的到期日")
    print("  GET /api/exchange_products  - 获取交易所和品种的映射关系")
    print("  GET /api/kline/<symbol>  - 获取期货品种K线数据")
    print("  POST /api/save_data/<dateStr>  - 保存数据到本地文件")
    print("  GET /api/load_data/<dateStr>  - 从本地文件加载数据")
    print("  GET /api/list_saved_data  - 列出所有已保存的数据日期")
    print("  POST /api/upload_market_image/<dateStr>  - 上传行情图片")
    print("  GET /api/get_market_images/<dateStr>/<contract>  - 获取所有行情图片")
    print("  POST /api/delete_market_image/<dateStr>  - 删除行情图片")
    print("  GET /api/market_image_file/<dateStr>/<filename>  - 提供行情图片文件访问")
    print("  GET /<filename>  - 访问HTML文件")
    print("\n按 Ctrl+C 停止服务")
    print("=" * 50 + "\n")

    # 添加根路径路由，重定向到默认页面
    @app.route('/')
    def index():
        """根路径重定向到默认页面"""
        return send_from_directory(os.path.dirname(os.path.abspath(__file__)), 'trading-position-analysis.html')

    # 添加静态文件路由
    @app.route('/<path:filename>')
    def serve_static_file(filename):
        """提供静态文件（HTML、CSS、JS等）"""
        return send_from_directory(os.path.dirname(os.path.abspath(__file__)), filename)

    # ==================== 目录配置管理接口 ====================
    DIRECTORY_CONFIG_FILE = os.path.join(DATA_DIR, 'directory_config.json')

    @app.route('/api/directory_config', methods=['GET'])
    def get_directory_config():
        """获取目录配置"""
        try:
            if not os.path.exists(DIRECTORY_CONFIG_FILE):
                return jsonify({'success': True, 'data': {}})

            with open(DIRECTORY_CONFIG_FILE, 'r', encoding='utf-8') as f:
                config = json.load(f)
            return jsonify({'success': True, 'data': config})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    @app.route('/api/directory_config', methods=['POST'])
    def save_directory_config():
        """保存目录配置"""
        try:
            config = request.json
            with open(DIRECTORY_CONFIG_FILE, 'w', encoding='utf-8') as f:
                json.dump(config, f, ensure_ascii=False, indent=2)
            return jsonify({'success': True, 'message': '目录配置已保存'})
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)}), 500

    # ==================== 目录文件搜索接口 ====================

    @app.route('/api/search_and_import/<dateStr>', methods=['POST'])
    def search_and_import_files(dateStr):
        """搜索指定日期的文件并导入"""
        try:
            data = request.json
            account = data.get('account', 'default')
            watch_dir = data.get('watch_dir', '').strip()

            if not watch_dir:
                return jsonify({'success': False, 'error': '目录路径不能为空'}), 400

            if not os.path.exists(watch_dir):
                return jsonify({'success': False, 'error': f'目录不存在: {watch_dir}'}), 404

            # 格式化日期 (YYYY.MM.DD -> YYYY_MM_DD)
            formatted_date = dateStr.replace('.', '_')

            # 定义要查找的文件模式
            patterns = [
                f'持仓敏感度汇总(信息导出)_{formatted_date}',
                f'实时持仓(信息导出)_{formatted_date}',
                f'已成交(信息导出)_{formatted_date}',
                f'实时资金_{formatted_date}'
            ]

            found_files = {
                'sensitivity': None,
                'realTime': None,
                'trade': None,
                'fund': None
            }

            # 搜索文件
            try:
                for filename in os.listdir(watch_dir):
                    for pattern in patterns:
                        if pattern in filename and filename.endswith('.csv'):
                            if '持仓敏感度' in filename:
                                found_files['sensitivity'] = os.path.join(watch_dir, filename)
                            elif '实时持仓' in filename and '敏感度' not in filename:
                                found_files['realTime'] = os.path.join(watch_dir, filename)
                            elif '已成交' in filename:
                                found_files['trade'] = os.path.join(watch_dir, filename)
                            elif '实时资金' in filename:
                                found_files['fund'] = os.path.join(watch_dir, filename)
            except Exception as e:
                print(f'[文件搜索] 读取目录失败: {e}')

            # 检查是否找到了所有必需的文件（持仓敏感度和实时持仓）
            missing_files = []
            if not found_files['sensitivity']:
                missing_files.append('持仓敏感度汇总 CSV')
            if not found_files['realTime']:
                missing_files.append('实时持仓 CSV')

            if missing_files:
                return jsonify({
                    'success': False,
                    'error': f'未找到以下文件：{", ".join(missing_files)}',
                    'found_files': found_files
                })

            # 所有必需文件都找到了，开始复制到数据目录（交易记录和资金文件为可选）
            account_dir = get_account_dir(account)
            date_folder = os.path.join(account_dir, dateStr)
            if not os.path.exists(date_folder):
                os.makedirs(date_folder)

            # 文件类型映射
            file_mapping = {
                'sensitivity': '持仓敏感度.csv',
                'realTime': '实时持仓.csv',
                'trade': '交易记录.csv',
                'fund': '实时资金.csv'
            }

            # 复制文件（包括可选的实时资金文件）
            for file_type, source_path in found_files.items():
                if source_path:
                    target_filename = file_mapping[file_type]
                    target_path = os.path.join(date_folder, target_filename)
                    shutil.copy2(source_path, target_path)
                    print(f'[文件导入] 已复制: {os.path.basename(source_path)} -> {target_filename}')

            return jsonify({
                'success': True,
                'message': '文件导入成功',
                'date': dateStr,
                'imported_files': {
                    'sensitivity': bool(found_files['sensitivity']),
                    'realTime': bool(found_files['realTime']),
                    'trade': bool(found_files['trade']),
                    'fund': bool(found_files['fund'])
                }
            })

        except Exception as e:
            import traceback
            traceback.print_exc()
            return jsonify({'success': False, 'error': str(e)}), 500

    # 启动前加载交易所品种映射
    load_exchange_mapping()

    app.run(host='0.0.0.0', port=5000, debug=True)

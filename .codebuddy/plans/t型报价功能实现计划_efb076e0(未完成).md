---
name: t型报价功能实现计划
overview: 实现期货期权T型报价功能，根据输入标的展示所有期权合约的权利金、保证金和月化收益率
design:
  architecture:
    framework: html
  styleKeywords:
    - 暗色主题
    - 数据可视化
    - 专业简洁
    - 表格布局
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 20px
      weight: 600
    subheading:
      size: 16px
      weight: 500
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#062E9A"
      - "#1a1f2e"
    background:
      - "#0a0e14"
      - "#1a1f2e"
    text:
      - "#e6e6e6"
      - "#8c99a6"
    functional:
      - "#52c41a"
      - "#faad14"
      - "#8c99a6"
todos:
  - id: create-option-service
    content: 在src/services下创建option_tquote_service.py，实现期权数据获取和计算逻辑
    status: pending
  - id: add-backend-api
    content: 在price_service.py中添加/api/option_tquote/
    status: pending
    dependencies:
      - create-option-service
---

## 产品概述

在现有期货交易分析系统中实现期权T型报价功能，为用户提供可视化的期权合约数据展示和收益率分析工具。

## 核心功能

- 根据输入的期货标的代码，自动获取该标的所有期权合约数据
- T型报价表格展示：按行权价排序，左右分别显示看涨和看跌期权
- 数据字段展示：合约名称、行权价、权利金、保证金、到期日、剩余天数
- 收益率计算：自动计算虚值合约的月化收益率（权利金/保证金/剩余天数*30）
- 实时数据刷新：支持手动刷新数据
- 独立实验性模块：不与现有功能耦合，便于测试和验证

## 技术栈

- **后端框架**：Flask（延续现有技术栈）
- **数据源**：akshare（已集成）
- **前端**：原生 HTML + JavaScript（延续现有技术栈）
- **样式**：CSS（延续现有的暗色主题风格）
- **数据格式**：JSON

## 系统架构

### 系统架构图

```mermaid
graph LR
    A[用户界面] -->|输入标的代码| B[前端调用API]
    B -->|HTTP GET请求| C[Flask后端]
    C -->|调用akshare API| D[期权数据获取]
    D -->|返回原始数据| C
    C -->|数据处理与计算| E[期权数据模块]
    E -->|返回结构化数据| B
    B -->|渲染T型表格| A
```

### 模块划分

- **期权数据服务模块**：负责调用akshare获取期权合约数据
- **数据处理模块**：计算保证金、剩余天数、月化收益率
- **前端展示模块**：渲染T型报价表格
- **API接口模块**：提供RESTful API端点

### 数据流

用户输入标的代码 → 前端发送API请求 → 后端调用akshare获取期权数据 → 后端计算保证金和收益率 → 返回结构化JSON数据 → 前端渲染T型表格

## 实现细节

### 核心目录结构

```
project-root/
├── price_service.py                    # 添加期权T型报价API端点
├── option_tquote.html                  # 新建：T型报价前端页面
├── src/
│   └── services/
│       └── option_tquote_service.py   # 新建：期权数据处理服务
└── data/
    └── option_cache.json               # 新建：期权数据缓存
```

### 关键代码结构

**期权合约数据结构**

```python
{
    "call_options": [
        {
            "symbol": "IO2602C4000",
            "strike_price": 4000.0,
            "premium": 120.5,
            "margin": 5000.0,
            "expiry_date": "2026-02-19",
            "days_remaining": 27,
            "is_otm": True,
            "monthly_return": 13.37  # 仅虚值合约
        }
    ],
    "put_options": [...]
}
```

**月化收益率计算函数**

```python
def calculate_monthly_return(premium, margin, days_remaining):
    """计算虚值合约月化收益率"""
    if days_remaining <= 0 or margin <= 0:
        return 0.0
    return (premium / margin / days_remaining) * 30
```

**保证金获取函数**

```python
def get_option_margin(option_symbol):
    """从交易所API获取期权保证金（精确数据）"""
    try:
        # 根据品种调用对应的保证金接口
        if option_symbol.startswith(('IO', 'MO', 'HO')):
            # 中金所期权
            margin_data = ak.option_cffex_margin_sina(option_symbol)
        else:
            # 其他交易所期权
            margin_data = ak.option_margin_sina(option_symbol)
        return float(margin_data['margin']) if margin_data else None
    except Exception as e:
        print(f"获取{option_symbol}保证金失败: {e}")
        return None
```

**实时行情获取函数**

```python
def get_option_realtime_quote(option_symbol):
    """获取期权实时行情（权利金为最新价）"""
    try:
        quote = ak.option_zh_quote_sina(symbol=option_symbol)
        return {
            'premium': float(quote['最新价']),
            'bid': float(quote['买一价']),
            'ask': float(quote['卖一价']),
            'volume': int(quote['成交量']),
            'oi': int(quote['持仓量'])
        }
    except Exception as e:
        print(f"获取{option_symbol}行情失败: {e}")
        return None
```

### 技术实现计划

1. **后端API开发**

- 问题：如何获取指定标的的期权合约数据
- 方案：使用akshare的期权数据接口，按标的代码筛选合约
- 关键技术：akshare.option_zh_list_sina，akshare.option_zh_quote_sina，akshare.futures_zh_spot
- 实现步骤：

    1. 调用akshare.option_zh_list_sina获取交易所期权列表
    2. 根据标的代码筛选相关合约（如IO、MO、HO等）
    3. 调用akshare.option_zh_quote_sina获取实时行情数据（权利金为最新价）
    4. 调用交易所保证金API获取精确保证金数据：

    - 中金所：akshare.option_cffex_margin_sina（或通过交易所官方API）
    - 上期所/郑商所/大商所：akshare.option_margin_sina

    1. 调用get_option_expiry_date()获取到期日（复用现有功能）
    2. 计算剩余天数和月化收益率（仅虚值合约）

- **精确数据获取方案**：
- **权利金**：直接从期权实时行情的"最新价"字段获取，无需计算
- **保证金**：调用akshare提供的交易所保证金接口，获取官方公布的保证金数据
    - 中金所IO期权：akshare.option_cffex_margin_sina(symbol)
    - 其他交易所：akshare.option_margin_sina(symbol)
    - 保真数据源：交易所官方公布数据，确保计算准确性
- **月化收益率公式**：(权利金 / 保证金 / 剩余天数) × 30，仅在虚值合约时计算

- 测试策略：使用常见标的（如沪深300股指期权IO、中证1000股指期权MO）验证数据准确性

2. **前端页面开发**

- 问题：如何以T型格式展示期权数据
- 方案：使用HTML表格，左侧看跌期权，中间行权价，右侧看涨期权
- 关键技术：CSS Grid/Flexbox布局，动态数据绑定
- 实现步骤：

    1. 创建页面布局框架
    2. 实现数据获取和刷新逻辑
    3. 渲染T型表格
    4. 添加收益率高亮显示

3. **数据缓存与实时性平衡**

- 问题：避免频繁调用akshare导致限流，同时保证数据实时性
- 方案：智能缓存策略，区分合约列表和实时行情
- 关键技术：分层缓存，短期缓存机制
- 实现细节：

    - **合约列表缓存**：缓存时间较长（30分钟），因为期权合约列表变化较少
    - **实时行情缓存**：缓存时间较短（30秒-1分钟），平衡实时性和API限流
    - **保证金数据缓存**：缓存时间较长（10-15分钟），保证金调整频率较低
    - **缓存失效机制**：用户手动刷新时强制清除缓存
    - **显示更新时间**：前端显示数据最后更新时间，让用户了解数据新鲜度

### 集成点

- 复用price_service.py中的Flask应用
- 复用现有的认证机制（可选）
- 复用交易所品种映射配置
- API端点路径：/api/option_tquote/<symbol>

## 技术考虑

### 性能优化

- 数据缓存：避免频繁调用akshare接口
- 异步请求：前端使用fetch API异步加载数据
- 按需渲染：只展示当前到期月份的合约

### 安全措施

- 输入验证：验证标的代码格式
- 错误处理：捕获并返回友好的错误信息
- 限流保护：缓存机制防止频繁请求

### 可扩展性

- 支持多交易所期权数据
- 预留合约筛选接口（按到期日、类型）
- 可集成更多期权分析指标

## 设计风格

延续现有期货交易分析系统的暗色主题风格，采用专业、简洁的数据可视化设计。

## 页面规划

创建独立的T型报价页面（option_tquote.html），包含以下功能区块：

### 1. 顶部控制区

- 标的代码输入框：输入期货标的代码（如IO）
- 查询按钮：触发生成T型报价
- 刷新按钮：强制刷新实时数据（清除缓存）
- 数据更新时间显示：显示数据最后更新时间
- 自动刷新开关：开启后每30秒自动刷新数据（可选）
- 到期月份选择器：筛选特定到期月份

### 2. T型报价展示区

- 左列：看跌期权（Put）- 显示合约名、权利金、保证金、月化收益率（虚值合约）
- 中列：行权价 - 突出显示，作为视觉中心
- 右列：看涨期权（Call）- 显示合约名、权利金、保证金、月化收益率（虚值合约）
- 底部行：标的物当前价格

### 3. 数据说明区

- 数据来源说明
- 计算公式说明
- 更新时间显示

## 交互设计

- 输入标的代码后按回车或点击查询按钮生成T型报价
- 虚值合约的月化收益率使用颜色编码（>10%绿色，5-10%黄色，<5%灰色）
- 鼠标悬停显示完整合约信息和计算详情
- 响应式设计，支持不同屏幕尺寸
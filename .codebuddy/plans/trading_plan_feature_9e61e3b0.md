---
name: trading_plan_feature
overview: 实现交易计划功能：在日历页面添加浮动任务按钮，行情简评支持右键保存为交易计划，支持查看和跳转到品种详情
design:
  architecture:
    framework: html
  fontSystem:
    fontFamily: Segoe UI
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
      - "#2196F3"
    background:
      - "#1a1f2e"
      - "#0a0e14"
    text:
      - "#e6e6e6"
      - "#8c99a6"
    functional:
      - "#f44336"
      - "#4caf50"
todos:
  - id: add-backend-api
    content: 在 price_service.py 中添加交易计划相关 API 接口
    status: completed
  - id: add-floating-button
    content: 在 trading-position-analysis.html 中添加浮动任务按钮和样式
    status: completed
  - id: add-context-menu
    content: 在行情简评 textarea 添加右键菜单功能
    status: completed
    dependencies:
      - add-floating-button
  - id: add-plan-modal
    content: 添加交易计划列表模态框和样式
    status: completed
    dependencies:
      - add-floating-button
  - id: implement-load-save
    content: 实现加载和保存交易计划的前端逻辑
    status: completed
    dependencies:
      - add-backend-api
      - add-plan-modal
  - id: implement-jump
    content: 实现品种跳转功能
    status: completed
    dependencies:
      - add-plan-modal
  - id: update-plan-count
    content: 实现交易计划数量更新逻辑
    status: completed
    dependencies:
      - add-floating-button
---

## 产品概述

实现交易计划功能，允许用户在行情简评中保存选中文字为交易计划，并在日历页面通过浮动按钮查看和管理当天的交易计划。

## 核心功能

- 日历页面左侧浮动任务按钮，显示当天交易计划数量
- 点击浮动按钮弹出计划列表，列表格式为"品种 - 交易计划"
- 品种标题可点击，跳转到品种详情页面
- 在行情简评textarea中选中文字，右键菜单出现"保存为交易计划"选项
- 保存后记录到当天文件夹的trading_plans.json文件中
- 支持删除交易计划

## 技术栈

- 后端：Python + Flask
- 前端：原生 JavaScript + HTML + CSS
- 数据存储：JSON 文件

## 实现方案

### 架构设计

采用前后端分离的架构：

- **前端**：负责用户交互（浮动按钮、右键菜单、模态框、品种跳转）
- **后端**：提供交易计划的 CRUD 接口

### 数据结构

**trading_plans.json 文件结构**：

```
[
  {
    "id": "uuid-1",
    "contract": "bz2603",
    "plan": "突破后回补sc",
    "timestamp": "2026-01-30T10:30:00"
  },
  {
    "id": "uuid-2",
    "contract": "cu2603",
    "plan": "跌破多空分水岭减仓",
    "timestamp": "2026-01-30T14:20:00"
  }
]
```

### 实现细节

#### 后端实现

1. **保存交易计划接口** `/api/save_trading_plan/<dateStr>`

- 方法：POST
- 参数：`{ account, contract, plan }`
- 返回：`{ success, message }`
- 逻辑：创建或更新 trading_plans.json 文件，生成唯一 ID

2. **获取交易计划接口** `/api/get_trading_plans/<dateStr>`

- 方法：GET
- 参数：`account`（查询参数）
- 返回：`{ success, plans: [] }`
- 逻辑：读取指定日期的 trading_plans.json 文件

3. **删除交易计划接口** `/api/delete_trading_plan/<dateStr>/<planId>`

- 方法：DELETE
- 参数：`account`（查询参数）
- 返回：`{ success, message }`
- 逻辑：从 trading_plans.json 中删除指定 ID 的计划

#### 前端实现

1. **浮动任务按钮**

- 位置：页面左侧固定定位
- 样式：圆形图标按钮，显示数字徽章（当天计划数量）
- 显示条件：仅在日历页面显示

2. **交易计划列表模态框**

- 内容：列表项显示"品种 - 交易计划"
- 每项包含：品种标题（可点击跳转）、计划内容、删除按钮
- 品种跳转逻辑：设置 `contractFilter.value`、调用 `displayFilteredData()`

3. **右键菜单功能**

- 目标：`#marketCommentInput` textarea
- 触发条件：用户选中文字时
- 菜单项："保存为交易计划"
- 保存逻辑：获取当前品种代码、选中文字，调用后端 API

4. **交易计划数量更新**

- 页面加载时获取当天计划数量
- 保存/删除计划后更新数量
- 切换日期时更新数量

### 关键技术决策

1. **使用数组结构而非字典**：方便按时间排序和添加多个同一品种的计划
2. **生成唯一 ID**：使用 UUID 确保计划可被唯一标识和删除
3. **品种跳转复用现有逻辑**：使用 `displayFilteredData()` 和 `loadMarketImage()` 函数
4. **右键菜单使用 contextmenu 事件**：仅在选中文字时显示菜单

### 性能优化

- 使用 localStorage 缓存当天交易计划数量，减少 API 调用
- 按需加载交易计划，只在打开模态框时获取数据

### 错误处理

- API 失败时显示友好提示
- 文件不存在时返回空数组
- 选中文字为空时不显示右键菜单

## 目录结构

```
e:\workspace\positionView\html—1767621994822\
├── price_service.py                          # [MODIFY] 添加交易计划相关API
├── trading-position-analysis.html             # [MODIFY] 添加浮动按钮、右键菜单、模态框
└── data\default\2026.01.30\
    └── trading_plans.json                    # [NEW] 交易计划数据文件（自动创建）
```

## 关键代码结构

### 后端 API 接口定义

```python
# 保存交易计划
@app.route('/api/save_trading_plan/<dateStr>', methods=['POST'])
def save_trading_plan(dateStr):
    # 从请求获取 account, contract, plan
    # 生成唯一 ID
    # 保存到 trading_plans.json

# 获取交易计划
@app.route('/api/get_trading_plans/<dateStr>')
def get_trading_plans(dateStr):
    # 从 trading_plans.json 读取数据
    # 返回计划列表

# 删除交易计划
@app.route('/api/delete_trading_plan/<dateStr>/<planId>', methods=['DELETE'])
def delete_trading_plan(dateStr, planId):
    # 从 trading_plans.json 删除指定 ID 的计划
```

### 前端关键函数

```javascript
// 初始化交易计划功能
function initTradingPlanFeature() {
    // 创建浮动按钮
    // 绑定右键菜单事件
    // 更新计划数量
}

// 加载交易计划
async function loadTradingPlans(dateStr) {
    // 调用 API 获取计划
    // 更新模态框列表
}

// 保存交易计划
async function saveTradingPlan(contract, plan) {
    // 调用 API 保存
    // 更新计划数量
}

// 跳转到品种详情
function jumpToContract(contract) {
    // 设置品种筛选器值
    // 调用 displayFilteredData()
}
```

## 设计风格

采用深色主题，与现有持仓分析页面保持一致的视觉风格。使用半透明背景和现代感的边框，确保浮动按钮和模态框既醒目又不影响主内容。

## 浮动按钮设计

- 位置：页面左侧，距离顶部 40% 处
- 形状：圆形，直径 56px
- 颜色：主色调 #2196F3（蓝色）
- 图标：任务清单图标（使用 SVG）
- 徽章：红色圆形，显示交易计划数量
- 动画：悬停时轻微放大，点击时有按压效果
- 阴影：柔和的阴影效果增加立体感

## 右键菜单设计

- 背景：深色半透明背景 #1a1f2e
- 边框：1px solid #3a4356
- 文字：白色 #e6e6e6，字体大小 14px
- 悬停效果：背景色变为 #2a3344
- 定位：在鼠标点击位置附近显示
- 菜单项："保存为交易计划"，带图标

## 交易计划列表模态框设计

- 容器：居中显示，最大宽度 600px
- 标题："交易计划列表"，白色，字体大小 20px，加粗
- 列表项：每项占用一行，包含品种、计划、删除按钮
- 品种：可点击链接样式，颜色 #2196F3，加粗
- 计划：灰色文字 #8c99a6
- 删除按钮：红色 #f44336，悬停时变深
- 关闭按钮：右上角，圆形，图标样式
- 背景遮罩：半透明黑色 #000000，透明度 0.7
- 动画：淡入效果，持续时间 300ms

## Agent Extensions

本计划不需要使用任何 Agent Extensions。
---
name: html_code_optimization_plan
overview: 将7254行的HTML文件通过分离CSS和JS代码，优化到约800-1000行，提升可维护性
todos:
  - id: backup-original-file
    content: 备份原始HTML文件为trading-position-analysis.html.bak
    status: completed
  - id: extract-css
    content: 提取CSS样式到style.css，更新HTML引用
    status: completed
    dependencies:
      - backup-original-file
  - id: extract-constants
    content: 创建js/constants.js，提取常量配置并导出
    status: completed
    dependencies:
      - extract-css
  - id: extract-utils
    content: 创建js/utils.js，提取工具函数并导出
    status: completed
    dependencies:
      - extract-constants
  - id: extract-api
    content: 创建js/api.js，提取API调用函数并导出
    status: completed
    dependencies:
      - extract-utils
  - id: extract-data
    content: 创建js/data.js，提取数据处理函数并导出
    status: completed
    dependencies:
      - extract-api
  - id: extract-charts
    content: 创建js/charts.js，提取图表相关函数并导出
    status: completed
    dependencies:
      - extract-data
  - id: extract-calendar
    content: 创建js/calendar.js，提取日历功能并导出
    status: completed
    dependencies:
      - extract-api
  - id: extract-table
    content: 创建js/table.js，提取表格渲染函数并导出
    status: completed
    dependencies:
      - extract-data
  - id: create-main-entry
    content: 创建js/main.js，实现主入口和初始化
    status: completed
    dependencies:
      - extract-charts
      - extract-calendar
      - extract-table
  - id: update-html-structure
    content: 精简HTML文件，移除内联代码，添加模块引用
    status: completed
    dependencies:
      - create-main-entry
  - id: test-functionality
    content: 测试所有功能是否正常工作
    status: completed
    dependencies:
      - update-html-structure
---

## 产品概述

优化trading-position-analysis.html文件，将7254行的单文件代码分离为多个模块化文件，大幅减少HTML文件的行数，提升代码可维护性和可读性。

## 核心功能

- 将内联CSS（约1110行）提取到独立的style.css文件
- 将内联JavaScript（约5864行）按功能模块分离到多个JS文件
- 保持所有现有功能完整可用
- 确保文件引用路径正确
- 保持深色主题和UI风格一致性

## 技术栈

- 前端框架：原生HTML5 + JavaScript（无框架）
- 图表库：Chart.js 4.4.0、Plotly 2.27.0
- 工具库：html2canvas 1.4.1
- 模块化方式：ES6模块（type="module"）

## 技术架构

### 系统架构

采用**渐进式模块化重构**策略，将单文件HTML拆分为：

```
project-root/
├── index.html                    # 主HTML文件（预计800-1000行）
├── style.css                     # 所有样式（约1110行）
└── js/
    ├── constants.js              # 常量配置
    ├── utils.js                  # 工具函数
    ├── api.js                    # API调用
    ├── data.js                   # 数据处理函数
    ├── charts.js                 # 图表相关函数
    ├── calendar.js               # 日历功能
    ├── table.js                  # 表格渲染
    └── main.js                   # 主入口和初始化
```

### 代码组织原则

#### 1. **CSS分离**

- 提取第10-1119行的所有`<style>`内容到`style.css`
- HTML中保留：`<link rel="stylesheet" href="style.css">`
- 保持所有样式规则不变

#### 2. **JavaScript模块分离**

**constants.js**：常量配置

- CONFIG对象
- COLORS对象
- API_ENDPOINTS对象
- 公共图表配置（COMMON_BAR_CHART_OPTIONS等）

**utils.js**：工具函数

- formatDate, formatNumber, formatGreek
- showStatus
- addHoverEffect
- extractBaseContract, extractContractNumber, extractStrikePrice
- getOptionType, extractOptionPrefix
- checkDateConsistency

**api.js**：API调用

- apiRequest函数
- loadContractMultiplierData
- loadExchangeProductMap
- loadAccounts
- addAccount
- switchAccount
- 期货价格获取相关函数（getFuturesClosingPrice, getLocalPrice, getAksharePrice等）
- 期权到期日期获取

**data.js**：数据处理

- readRealTimeCSV
- parseSensitivityCSV
- readTradeCSV
- parseTradeCSV
- calculateOptionProfit

**charts.js**：图表相关

- showKlineChart, closeKlineModal, drawKlineChart（K线图）
- generateProfitChart, drawProfitChart（盈亏图）
- showStatisticsChart（盈亏统计图）
- showDeltaChart（持仓比例图）
- 公共图表配置

**calendar.js**：日历功能

- renderCalendar
- handleDateClick
- 日历相关事件处理

**table.js**：表格渲染

- renderPositionTable
- setupSortListeners
- 表格交互功能

**main.js**：主入口

- DOMContentLoaded事件监听
- 全局变量定义
- 事件监听器注册
- 模块初始化

### 实现细节

#### 模块依赖关系

```
main.js (入口)
  ├── constants.js (无依赖)
  ├── utils.js (依赖constants)
  ├── api.js (依赖constants, utils)
  ├── data.js (依赖utils)
  ├── charts.js (依赖constants, utils, api)
  ├── calendar.js (依赖api)
  └── table.js (依赖utils, data)
```

#### 导入导出方式

```javascript
// constants.js - 导出常量
export { CONFIG, COLORS, API_ENDPOINTS };

// utils.js - 导出工具函数
export { formatDate, formatNumber, ... };

// main.js - 导入所有模块
import { CONFIG, COLORS, API_ENDPOINTS } from './constants.js';
import { formatDate, formatNumber, ... } from './utils.js';
import { apiRequest, loadAccounts, ... } from './api.js';
```

#### HTML引用方式

```html
<link rel="stylesheet" href="style.css">
<script type="module" src="js/main.js"></script>
```

#### 全局变量处理

- 原有的全局变量（如allContracts, tradeData等）在main.js中定义
- 其他模块通过函数参数传递或返回值获取数据
- 避免循环依赖

## 实现细节

### 核心目录结构

```
e:\workspace\positionView\html—1767621994822\
├── index.html                      # [MODIFY] 精简后的主HTML文件
├── style.css                       # [NEW] 提取的CSS样式
├── js/
│   ├── constants.js                # [NEW] 常量配置
│   ├── utils.js                    # [NEW] 工具函数
│   ├── api.js                      # [NEW] API调用
│   ├── data.js                     # [NEW] 数据处理
│   ├── charts.js                   # [NEW] 图表功能
│   ├── calendar.js                 # [NEW] 日历功能
│   ├── table.js                    # [NEW] 表格渲染
│   └── main.js                     # [NEW] 主入口
└── trading-position-analysis.html   # [BACKUP] 原文件备份
```

### 关键代码结构

**模块导入导出示例**：

```javascript
// constants.js
export const CONFIG = { ... };
export const COLORS = { ... };
export const API_ENDPOINTS = { ... };

// utils.js
export function formatDate(date, format = 'YYYY.MM.DD') { ... }

// main.js
import { CONFIG, COLORS } from './constants.js';
import { formatDate } from './utils.js';
```

**全局状态管理**：

```javascript
// main.js
let allContracts = [];
let tradeData = [];
let currentAccount = 'default';
```

## 风险控制

1. **渐进式重构**：分三步执行，每步完成后测试
2. **功能验证**：每步完成后验证所有功能是否正常
3. **备份机制**：保留原文件为备份
4. **回滚策略**：如遇问题可快速回退到原文件

### 测试检查点

- CSS样式是否正常显示
- 登录功能是否正常
- 日历功能是否正常
- 数据上传和解析是否正常
- 图表渲染是否正常
- 表格显示和排序是否正常
- 筛选器是否正常工作
- 事件交互是否正常
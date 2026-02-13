---
name: add_delta_ratio_chart
overview: 在盈亏统计图下方添加新的"持仓比例"柱状图，显示各品种的$Delta合计绝对值，并根据正负值用红绿色区分，应用相同的品种筛选逻辑
design:
  architecture:
    framework: html
  styleKeywords:
    - 数据可视化
    - 深色主题
    - Chart.js图表
    - 金融数据展示
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 16px
      weight: 600
    subheading:
      size: 14px
      weight: 400
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#c5cdd9"
    background:
      - "#1a1f2e"
      - "#141a24"
    text:
      - "#e6e6e6"
      - "#8c99a6"
    functional:
      - rgba(239, 83, 80, 0.85)
      - rgba(46, 204, 113, 0.85)
      - rgba(239, 83, 80, 1)
      - rgba(46, 204, 113, 1)
      - "#3a4356"
todos:
  - id: add-delta-chart-container
    content: 在盈亏统计图下方添加deltaChartContainer HTML结构和样式
    status: pending
  - id: implement-show-delta-chart
    content: 实现showDeltaChart函数，包含数据聚合、筛选逻辑和Chart.js配置
    status: pending
    dependencies:
      - add-delta-chart-container
  - id: integrate-chart-calls
    content: 在showStatisticsChart和筛选器事件中集成showDeltaChart调用
    status: pending
    dependencies:
      - implement-show-delta-chart
---

## 产品概述

在现有的交易记录与持仓分析页面中，添加一个新的"持仓比例"柱状图

## 核心功能

- 添加"持仓比例"柱状图，显示各个品种的$Delta合计值的绝对值
- 图表位置：放置在现有盈亏统计图的下方
- 颜色规则：原值为负值显示绿色，正值显示红色（与中国金融标准一致）
- 筛选逻辑：应用与盈亏统计图相同的品种筛选逻辑，支持全部交易所、指定交易所、指定品种三种模式

## 技术栈

- 前端框架：原生JavaScript + HTML
- 图表库：Chart.js 4.4.0（已引入）
- 数据处理：基于现有allContracts数组和selectedProducts Set

## 技术架构

### 系统架构

- 新增`showDeltaChart`函数，复用`showStatisticsChart`的筛选逻辑模式
- 在HTML中添加`deltaChartContainer`容器和`deltaChart` canvas元素
- 通过Chart.js API创建柱状图，自定义颜色回调函数

### 数据流

allContracts数据 → 按品种分组 → 计算每个品种的$Delta合计值 → 应用筛选逻辑 → 生成图表数据 → Chart.js渲染

## 实现细节

### 核心实现策略

1. **数据聚合逻辑**：遍历allContracts数组，按baseContract分组，累加每个品种的dollarDelta值
2. **排序逻辑**：默认按$Delta合计值的绝对值降序排序
3. **颜色动态设置**：使用Chart.js的backgroundColor回调函数，根据原值正负返回不同颜色
4. **筛选逻辑复用**：与showStatisticsChart保持一致的三种模式（all/exchange/product）
5. **绝对值显示**：柱状图高度显示绝对值，tooltip显示原始值

### 关键代码结构

- HTML容器：`deltaChartContainer`包含标题区域和图表canvas
- 图表配置：单数据集柱状图，使用回调函数动态设置颜色
- 调用时机：在showStatisticsChart、exchangeFilter、contractFilter变化时同步更新

### 目录结构

```
trading-position-analysis.html
├── [MODIFY] 第1294行后：添加deltaChartContainer HTML结构
├── [MODIFY] 第4000行后：添加showDeltaChart函数
├── [MODIFY] showStatisticsChart函数末尾：调用showDeltaChart
├── [MODIFY] exchangeFilter.addEventListener：添加showDeltaChart调用
└── [MODIFY] contractFilter.addEventListener：添加showDeltaChart调用
```

## 设计风格

采用与现有盈亏统计图一致的深色主题设计风格

### 页面布局

在盈亏统计图容器下方添加新的图表容器：

- 标题区域："持仓比例"，显示在左上角
- 图例区域：红色表示正值，绿色表示负值
- 图表区域：使用柱状图展示各品种$Delta绝对值

### 视觉元素

- 背景色：#1a1f2e（与现有图表一致）
- 边框：1px solid #3a4356（与现有图表一致）
- 柱状图颜色：正值rgba(239, 83, 80, 0.85)，负值rgba(46, 204, 113, 0.85)
- 边框颜色：正值rgba(239, 83, 80, 1)，负值rgba(46, 204, 113, 1)
- 文字颜色：#c5cdd9（标题），#8c99a6（轴标签）
- 网格线：rgba(255, 255, 255, 0.1)

### 交互设计

- 悬停tooltip：显示品种名称和原始$Delta值（包含符号）
- 响应式布局：图表自适应容器宽度
- 动态更新：筛选条件变化时自动刷新图表
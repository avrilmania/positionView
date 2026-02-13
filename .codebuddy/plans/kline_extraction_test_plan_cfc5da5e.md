---
name: kline_extraction_test_plan
overview: 实现K线图自动识别和截取功能测试方案，从包含多个K线图的截图中自动识别并提取指定品种的K线图。
design:
  architecture:
    framework: react
    component: shadcn
  styleKeywords:
    - DarkTheme
    - Professional
    - CardLayout
    - Responsive
  fontSystem:
    fontFamily: Inter
    heading:
      size: 24px
      weight: 600
    subheading:
      size: 16px
      weight: 500
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#3b82f6"
      - "#1e40af"
      - "#2563eb"
    background:
      - "#0f172a"
      - "#1e293b"
    text:
      - "#e2e8f0"
      - "#cbd5e1"
    functional:
      - "#ef4444"
      - "#22c55e"
      - "#f59e0b"
      - "#8b5cf6"
todos:
  - id: setup-project-structure
    content: 创建项目目录结构和基础文件
    status: completed
  - id: install-dependencies
    content: 安装后端Python依赖和前端npm包
    status: completed
    dependencies:
      - setup-project-structure
  - id: create-backend-api
    content: 开发Flask后端API服务
    status: completed
    dependencies:
      - install-dependencies
  - id: create-image-processor
    content: 实现OpenCV图像处理核心功能
    status: completed
    dependencies:
      - create-backend-api
  - id: implement-ocr-processing
    content: 集成Tesseract文字识别功能
    status: completed
    dependencies:
      - create-image-processor
  - id: build-frontend-ui
    content: 创建React前端测试界面
    status: completed
    dependencies:
      - implement-ocr-processing
  - id: add-test-data
    content: 准备测试图像数据和配置文件
    status: completed
    dependencies:
      - build-frontend-ui
  - id: implement-test-reporting
    content: 开发测试报告生成功能
    status: completed
    dependencies:
      - add-test-data
---

## 产品概述

实现K线图自动识别和截取功能的测试方案，用于从包含多个K线图的截图中自动识别并提取指定品种的K线图。该功能将作为独立测试模块，不集成到现有页面，专注于图像处理和识别算法的验证。

## 核心功能

- **图像上传功能**：支持上传包含多个K线图的截图
- **品种识别功能**：自动识别截图中的品种代码和交易所信息
- **图像分割功能**：将大图分割为独立的K线图区域
- **目标提取功能**：根据用户指定的品种，提取对应的K线图
- **结果展示功能**：显示识别结果和提取的K线图
- **测试报告生成**：生成测试报告，包含识别准确率和处理时间等指标

## Tech Stack

- **图像处理**：OpenCV 4.x (用于图像处理、边缘检测、模板匹配)
- **文字识别**：Tesseract 5.x (用于识别K线图中的品种代码)
- **Web框架**：Flask (用于创建测试API服务)
- **前端界面**：React + TypeScript + Tailwind CSS (用于测试界面)
- **图像存储**：本地文件系统 (用于临时存储测试图像)

## Tech Architecture

### System Architecture

采用微服务架构，分为前端测试界面和后端处理服务两个主要部分。后端服务负责图像处理和识别逻辑，前端负责用户交互和结果展示。

```mermaid
graph TD
    A[前端测试界面] --> B[图像上传]
    A --> C[品种选择]
    A --> D[结果展示]
    
    B --> E[后端处理服务]
    C --> E
    D --> E
    
    E --> F[图像预处理]
    E --> G[文字识别]
    E --> H[图像分割]
    E --> I[目标提取]
    
    F --> J[OpenCV]
    G --> K[Tesseract]
    H --> J
    I --> J
```

### Module Division

- **图像处理模块**：负责图像预处理、边缘检测、模板匹配
- **文字识别模块**：负责识别K线图中的品种代码
- **图像分割模块**：负责将大图分割为独立的K线图区域
- **目标提取模块**：根据品种代码提取对应的K线图
- **测试报告模块**：生成测试报告和统计信息

### Data Flow

用户上传图像 → 图像预处理 → 文字识别提取品种信息 → 图像分割 → 品种匹配 → 目标提取 → 结果展示

## Implementation Details

### Core Directory Structure

```
kline_test/
├── backend/
│   ├── app.py                 # Flask应用主文件
│   ├── image_processor.py     # 图像处理核心逻辑
│   ├── ocr_processor.py       # 文字识别处理
│   ├── test_report.py         # 测试报告生成
│   └── requirements.txt       # Python依赖
├── frontend/
│   ├── src/
│   │   ├── components/        # React组件
│   │   ├── pages/            # 页面组件
│   │   ├── services/         # API服务
│   │   └── utils/            # 工具函数
│   └── package.json          # 前端依赖
└── test_data/                # 测试图像数据
    ├── sample_klines/         # 示例K线图
    └── expected_results/     # 期望结果
```

### Key Code Structures

**ImageProcessor Class**：图像处理核心类，负责K线图分割和提取。

```python
class ImageProcessor:
    def __init__(self):
        self.template_db = self.load_templates()
    
    def process_image(self, image_path: str) -> List[Dict]:
        """处理K线图图像，返回分割结果"""
        # 图像预处理
        processed_img = self.preprocess_image(image_path)
        
        # 检测K线图区域
        kline_regions = self.detect_kline_regions(processed_img)
        
        # 识别品种信息
        identified_charts = []
        for region in kline_regions:
            # 文字识别
            symbol = self.recognize_text(region)
            
            # 提取K线图
            kline_image = self.extract_kline(region)
            
            identified_charts.append({
                'symbol': symbol,
                'region': region,
                'kline_image': kline_image
            })
        
        return identified_charts
    
    def extract_target_kline(self, charts: List[Dict], target_symbol: str) -> Optional[np.ndarray]:
        """根据目标品种提取对应的K线图"""
        for chart in charts:
            if chart['symbol'] == target_symbol:
                return chart['kline_image']
        return None
```

**OCRProcessor Class**：文字识别处理类，负责识别K线图中的品种代码。

```python
class OCRProcessor:
    def __init__(self):
        self.tesseract_config = '--psm 7 --oem 3'
    
    def recognize_text(self, image: np.ndarray) -> str:
        """识别图像中的文字"""
        # 图像预处理（二值化、去噪等）
        processed_img = self.preprocess_for_ocr(image)
        
        # 使用Tesseract进行文字识别
        text = pytesseract.image_to_string(processed_img, config=self.tesseract_config)
        
        # 清理识别结果
        cleaned_text = self.clean_recognized_text(text)
        
        return cleaned_text
    
    def clean_recognized_text(self, text: str) -> str:
        """清理识别结果，提取品种代码"""
        # 常见品种代码模式
        patterns = [
            r'[A-Za-z]{2,4}\d{4}[CP]?\d*',  # 标准品种代码
            r'[A-Za-z]+\d+[CP]-\d+'        # 带横线的品种代码
        ]
        
        for pattern in patterns:
            match = re.search(pattern, text)
            if match:
                return match.group(0).upper()
        
        return ""
```

## Technical Considerations

### Performance Optimization

- **批量处理**：支持批量图像处理，提高测试效率
- **缓存机制**：缓存常用模板和识别结果
- **并行处理**：利用多线程提高图像处理速度
- **图像压缩**：对大图进行适当压缩，减少处理时间

### Security Measures

- **文件验证**：严格验证上传文件类型和大小
- **路径安全**：防止路径遍历攻击
- **内存管理**：及时释放大图像占用的内存
- **异常处理**：完善的错误处理和日志记录

### Scalability

- **模块化设计**：各功能模块独立，便于扩展
- **配置化**：通过配置文件调整识别参数
- **日志系统**：详细的日志记录，便于问题排查
- **结果存储**：支持将测试结果保存到文件

## 设计风格

采用现代化的深色主题界面，符合金融数据可视化的专业风格。界面布局清晰，功能分区明确，提供直观的用户操作体验。

## 设计内容描述

设计一个专业的K线图识别测试平台，包含以下核心页面：

1. **测试主界面**：图像上传、品种选择、测试执行
2. **结果展示页面**：显示识别结果、提取的K线图、测试报告
3. **测试配置页面**：设置识别参数、选择测试数据

界面采用响应式设计，支持不同屏幕尺寸。使用卡片式布局展示测试结果，提供清晰的视觉层次。

### 页面块设计

**测试主界面**：

- 顶部：标题和说明
- 上传区域：拖拽上传图像文件
- 品种选择：输入或选择目标品种
- 执行按钮：开始测试
- 状态显示：显示测试进度和结果

**结果展示页面**：

- 识别结果列表：显示所有识别出的品种
- 目标K线图：高亮显示匹配的K线图
- 测试报告：显示准确率、处理时间等指标
- 对比视图：原图与提取结果的对比
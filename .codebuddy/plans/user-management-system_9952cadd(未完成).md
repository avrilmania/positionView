---
name: user-management-system
overview: 添加完整的用户管理系统，包括自定义用户名密码认证、数据隔离、管理后台，并将现有数据迁移到默认用户账户
design:
  architecture:
    framework: html
  styleKeywords:
    - 深色主题
    - 简洁专业
    - 现代科技感
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 24px
      weight: 600
    subheading:
      size: 18px
      weight: 500
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#64b5f6"
      - "#42a5f5"
      - "#2196f3"
    background:
      - "#0a0e14"
      - "#161b22"
      - "#21262d"
    text:
      - "#e6e6e6"
      - "#8c99a6"
      - "#484f58"
    functional:
      - "#4caf50"
      - "#f44336"
      - "#ff9800"
todos:
  - id: create-auth-module
    content: 创建auth模块目录结构，实现User数据库模型和SQLite数据库初始化
    status: pending
  - id: implement-auth-api
    content: 实现用户注册、登录、登出API，添加JWT token生成和验证逻辑
    status: pending
    dependencies:
      - create-auth-module
  - id: create-auth-decorator
    content: 创建login_required认证装饰器，从请求头提取并验证token
    status: pending
    dependencies:
      - create-auth-module
  - id: modify-data-apis
    content: 修改所有数据访问API（save_csv_files、load_csv_files、upload_market_image等），添加认证检查并将数据路径改为按用户ID隔离
    status: pending
    dependencies:
      - create-auth-decorator
  - id: create-admin-api
    content: 实现管理后台API（列出用户、更新用户状态、删除用户），添加admin_required权限装饰器
    status: pending
    dependencies:
      - create-auth-module
  - id: create-login-page
    content: 创建login.html登录页面，实现表单提交、token存储和错误提示
    status: pending
    dependencies:
      - implement-auth-api
  - id: create-admin-page
    content: 创建admin.html管理后台页面，实现用户列表展示、用户统计卡片和操作按钮
    status: pending
    dependencies:
      - create-admin-api
  - id: modify-main-page
    content: 修改trading-position-analysis.html，添加顶部导航栏用户信息、退出按钮和认证检查逻辑
    status: pending
    dependencies:
      - create-auth-decorator
  - id: implement-migration-script
    content: 创建migrate_data.py迁移脚本，创建默认用户并将现有data文件夹内容迁移到data/default_user/目录
    status: pending
    dependencies:
      - create-auth-module
---

## 产品概述

为现有的期货交易分析系统添加完整的用户管理系统，实现多用户独立数据隔离、管理员后台管理功能，并将现有历史数据迁移到默认用户账户。

## 核心功能

- 用户注册与登录：支持自定义用户名密码注册、登录验证、登出功能
- 数据隔离：每个用户只能访问自己的交易数据，数据按用户ID组织存储
- 认证中间件：所有数据访问API需要用户登录后才能访问
- 管理后台：管理员可查看所有用户列表、管理用户账户（启用/禁用、删除）
- 数据迁移：将现有data文件夹下的所有历史数据迁移到默认用户账户
- 会话管理：JWT token认证，支持自动刷新和过期处理

## 技术栈

- 后端框架：Flask 3.0+
- 认证库：Flask-Login 0.6+、PyJWT 2.8+
- 数据库：SQLite 3（轻量级，适合当前项目）
- 前端：原生HTML5 + JavaScript（复用现有架构）
- 数据存储：文件系统（data/用户ID/日期/ 目录结构）

## 系统架构

### 系统架构图

```mermaid
graph TB
    subgraph "前端层"
        A[登录页面] --> B[主应用页面]
        A --> C[管理后台页面]
        B --> D[交易记录分析]
        C --> E[用户管理]
    end
    
    subgraph "API层"
        F[认证API<br/>register/login/logout/me]
        G[数据API<br/>CSV文件/图片/评注]
        H[管理API<br/>users/stats]
    end
    
    subgraph "业务层"
        I[认证中间件]
        J[用户服务]
        K[数据服务]
        L[管理员服务]
    end
    
    subgraph "数据层"
        M[(SQLite数据库<br/>users表)]
        N[文件系统<br/>data/用户ID/日期/]
    end
    
    A --> F
    C --> H
    B --> G
    F --> I
    G --> I
    H --> I
    I --> J
    I --> K
    I --> L
    J --> M
    K --> N
    L --> M
    L --> N
```

### 模块划分

- **认证模块**：处理用户注册、登录、登出、JWT token验证
- **数据隔离模块**：拦截所有数据访问API，验证用户身份并路由到对应数据目录
- **用户管理模块**：管理员查看用户列表、启用/禁用用户、删除用户
- **数据迁移模块**：将现有data文件夹内容迁移到默认用户账户
- **前端UI模块**：登录页面、管理后台页面、认证状态管理

### 数据流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant F as 前端
    participant A as 认证中间件
    participant S as 业务服务
    participant D as 数据库/文件
    
    U->>F: 访问页面
    F->>F: 检查本地token
    alt 无token或token过期
        F->>A: POST /api/auth/login
        A->>D: 验证用户名密码
        D-->>A: 返回用户信息
        A->>F: 返回JWT token
        F->>F: 存储token到localStorage
    end
    
    F->>A: 请求数据API（带token）
    A->>A: 验证token和用户权限
    alt 验证成功
        A->>S: 路由到用户数据目录
        S->>D: 读取/写入数据
        D-->>S: 返回数据
        S-->>A: 返回结果
        A-->>F: 返回数据
    else 验证失败
        A-->>F: 401未授权
        F->>F: 跳转到登录页
    end
```

## 实现细节

### 核心目录结构

```
project-root/
├── price_service.py              # 主服务文件（修改）
├── auth/                         # 新增认证模块
│   ├── __init__.py
│   ├── models.py                 # 数据库模型（User表）
│   ├── decorators.py             # 认证装饰器（login_required）
│   ├── routes.py                  # 认证API路由
│   └── admin_routes.py           # 管理后台API路由
├── data/
│   ├── users.db                  # 新增SQLite数据库
│   └── {user_id}/                # 新增按用户ID隔离的数据目录
│       └── {dateStr}/            # 日期目录
│           ├── 交易记录.csv
│           ├── 实时持仓.csv
│           ├── 持仓敏感度.csv
│           ├── market_comments.json
│           └── market_images/
├── templates/
│   ├── login.html                # 新增登录页面
│   └── admin.html                # 新增管理后台页面
├── trading-position-analysis.html # 修改：添加认证相关逻辑
└── migrate_data.py               # 新增数据迁移脚本
```

### 核心数据结构

**User数据库表**：

```python
# auth/models.py
class User(db.Model):
    id = db.Column(db.String(36), primary_key=True)  # UUID
    username = db.Column(db.String(50), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), default='user')   # 'user' or 'admin'
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_login = db.Column(db.DateTime)
```

**JWT Token结构**：

```python
# Token payload
{
    "user_id": "uuid-string",
    "username": "username",
    "role": "user|admin",
    "exp": timestamp
}
```

### 关键代码接口

**认证装饰器**：

```python
# auth/decorators.py
from functools import wraps
from flask import request, jsonify

def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        token = request.headers.get('Authorization')
        if not token or not token.startswith('Bearer '):
            return jsonify({'error': '未授权访问'}), 401
        
        token = token.split(' ')[1]
        user_id = decode_jwt_token(token)
        if not user_id:
            return jsonify({'error': 'Token无效或已过期'}), 401
        
        request.current_user = get_user_by_id(user_id)
        return f(*args, **kwargs)
    return decorated_function
```

**用户数据路径生成**：

```python
def get_user_data_dir(user_id, dateStr):
    """获取用户数据目录路径"""
    return os.path.join(DATA_DIR, user_id, dateStr)

def get_default_user_data_dir(dateStr):
    """获取默认用户数据目录路径（兼容旧数据）"""
    return os.path.join(DATA_DIR, 'default_user', dateStr)
```

### 技术实现方案

#### 1. 认证系统实现

- **问题**：需要实现安全、可靠的用户认证机制
- **方案**：使用Flask-Login + JWT实现无状态认证
- **步骤**：

1. 创建SQLite数据库和User模型
2. 实现注册API（密码使用bcrypt加密）
3. 实现登录API（验证后返回JWT token）
4. 实现认证中间件装饰器
5. 前端存储token并在请求头中携带

#### 2. 数据隔离实现

- **问题**：现有所有数据共享，需要按用户隔离
- **方案**：修改所有数据访问API，将数据路径从 `data/dateStr` 改为 `data/userId/dateStr`
- **步骤**：

1. 创建认证装饰器 `@login_required`
2. 修改所有 `/api/save_*`, `/api/load_*`, `/api/get_*`, `/api/delete_*` 等数据API
3. 从 `request.current_user` 获取用户ID
4. 使用 `get_user_data_dir(user_id, dateStr)` 替换硬编码路径

#### 3. 管理后台实现

- **问题**：管理员需要查看和管理所有用户
- **方案**：新增管理API和前端页面
- **步骤**：

1. 实现GET /api/admin/users（列出所有用户）
2. 实现PUT /api/admin/users/{id}（更新用户状态）
3. 实现DELETE /api/admin/users/{id}（删除用户）
4. 创建admin.html管理后台页面
5. 添加管理员权限检查装饰器

#### 4. 数据迁移实现

- **问题**：现有data文件夹下的数据需要迁移到默认用户账户
- **方案**：创建迁移脚本，将现有日期文件夹移动到 `data/default_user/` 下
- **步骤**：

1. 创建默认用户（username: default, password: 可配置）
2. 扫描data文件夹下所有日期目录
3. 创建 `data/default_user/` 目录
4. 移动所有日期文件夹到 `data/default_user/` 下
5. 更新数据库记录标记为已迁移

### 集成点

- **前端认证状态**：localStorage存储JWT token，Axios拦截器自动添加Authorization头
- **API接口兼容**：所有现有API保持端点不变，仅在内部添加认证检查
- **数据路径转换**：迁移脚本处理从旧路径到新路径的转换
- **跨域配置**：保持现有CORS配置，确保前后端正常通信

## 技术考虑

### 安全性

- 密码使用bcrypt加密存储（rounds=12）
- JWT token有效期设置为24小时
- 实现token刷新机制（refresh token）
- SQL注入防护：使用ORM参数化查询
- 敏感操作（删除用户）需要管理员权限

### 性能优化

- 用户信息缓存到内存（5分钟TTL）
- 数据库连接池（SQLite支持）
- JWT验证使用缓存减少数据库查询
- 静态资源（图片）使用Flask send_from_directory

### 可扩展性

- 数据库预留用户扩展字段（email、phone等）
- 支持未来迁移到PostgreSQL/MySQL
- API版本控制预留（/api/v1/）
- 支持第三方登录扩展点（OAuth预留）

## 设计风格

采用现代深色主题设计，与现有的交易分析系统风格保持一致，使用简洁专业的界面风格，突出功能性和易用性。

## 页面规划

由于是添加功能到现有项目，只需设计2个新页面：

### 1. 登录页面（login.html）

**布局结构**：

- **顶部导航**：简洁的品牌标识"交易分析系统"
- **主体内容**：居中的登录表单卡片
- 用户名输入框
- 密码输入框（显示/隐藏切换）
- 记住我复选框
- 登录按钮
- 注册链接
- 错误提示区域

### 2. 管理后台页面（admin.html）

**布局结构**：

- **顶部导航栏**：左侧Logo，右侧用户信息和退出按钮
- **主体内容**：
- **用户统计卡片**：总用户数、活跃用户、今日新增
- **用户列表表格**：
    - 列：用户名、角色、状态、创建时间、最后登录、操作按钮
    - 操作：编辑用户、禁用/启用、删除
- **用户详情弹窗**：查看用户详细信息、修改密码、重置账户

### 3. 修改主应用页面（trading-position-analysis.html）

**新增元素**：

- **顶部导航栏**：添加用户信息显示、退出按钮
- **认证检查**：页面加载时检查token，未登录跳转到登录页
- **管理入口**：管理员账号显示"管理后台"入口链接

## 视觉效果

- **配色**：深色背景（#0a0e14），主色调蓝色（#64b5f6），强调色绿色（#4caf50）表示成功/启用，红色（#f44336）表示错误/禁用
- **动画**：按钮悬停效果、表单焦点动画、弹窗淡入淡出、表格行悬停高亮
- **响应式**：登录页面适配移动端，管理后台表格支持水平滚动
- **交互**：表单验证实时反馈、操作确认对话框、加载状态指示器

## Agent Extensions

无适用扩展。本项目为现有Flask应用的改造任务，不需要使用外部MCP、Skill、SubAgent或Integration。
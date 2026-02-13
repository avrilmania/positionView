---
name: lighthouse_docker_deployment_plan
overview: 使用 Docker 将期货持仓分析系统部署到腾讯云 Lighthouse 服务器，开放必要端口，实现公网访问。
todos:
  - id: analyze-instances
    content: 使用 [integration:lighthouse] 分析可用的 Lighthouse 实例，获取服务器地域信息
    status: pending
  - id: describe-server
    content: 获取 Lighthouse 服务器实例详情（IP、规格、状态）
    status: pending
    dependencies:
      - analyze-instances
  - id: modify-flask
    content: 修改 price_service.py 添加静态文件路由和首页路由
    status: pending
    dependencies:
      - describe-server
  - id: modify-frontend
    content: 修改前端文件，将 API 地址从 localhost 改为相对路径
    status: pending
    dependencies:
      - describe-server
  - id: optimize-dockerfile
    content: 优化 Dockerfile，添加前端文件复制和生产环境配置
    status: pending
    dependencies:
      - modify-flask
      - modify-frontend
  - id: upload-files
    content: 使用 [integration:lighthouse] 上传项目文件到服务器
    status: pending
    dependencies:
      - optimize-dockerfile
  - id: build-deploy
    content: 使用 [integration:lighthouse] 执行部署命令（构建镜像、运行容器）
    status: pending
    dependencies:
      - upload-files
  - id: configure-firewall
    content: 使用 [integration:lighthouse] 配置防火墙规则开放 5000 端口
    status: pending
    dependencies:
      - build-deploy
  - id: verify-deployment
    content: 验证部署结果，检查服务可访问性
    status: pending
    dependencies:
      - configure-firewall
---

## 用户需求

将期货持仓分析系统部署到腾讯云 Lighthouse 服务器上，使用 Docker 容器化部署方式，通过 IP 地址访问（无需配置域名和 HTTPS）。

## 产品概述

一个基于 Flask 的期货持仓分析系统，提供价格查询、持仓分析、交易记录管理、行情图片上传等功能。系统包含后端 Flask API 和前端 HTML/JavaScript 界面。

## 核心功能

- 用户认证登录系统
- 交易记录导入和管理
- 持仓盈亏统计分析
- K 线数据查询和展示
- 行情图片上传和管理
- 行情简评和交易计划
- 账户数据隔离（多账户支持）

## 部署要求

- 部署方式：Docker 容器化部署
- 服务器：腾讯云 Lighthouse（轻量应用服务器）
- 访问方式：IP 地址直接访问（无需域名）
- 数据持久化：data/ 和 uploads/ 目录需要持久化存储
- 后端端口：5000

## 技术栈选择

- **后端框架**: Flask (Python)
- **前端**: 原生 HTML/JavaScript/CSS
- **容器化**: Docker
- **部署平台**: 腾讯云 Lighthouse
- **数据存储**: 本地文件系统 + Docker Volume
- **反向代理**: Flask 内置静态文件服务

## 实现方案

### 架构设计

采用单容器架构，Flask 应用同时提供后端 API 和前端静态文件服务。这种方案简单高效，适合快速部署。

```mermaid
graph TB
    User[用户浏览器] -->|IP:5000| Nginx[Flask 0.0.0.0:5000]
    Nginx --> Static[静态文件: /index.html, /js/*, /style.css]
    Nginx --> API[API 接口: /api/*]
    API --> Volume[(Docker Volume<br/>data/, uploads/)]
    API --> AKShare[AkShare 数据源]
```

### 关键技术决策

1. **Flask 静态文件服务**：使用 Flask 的 `send_from_directory` 提供前端文件，无需额外 Nginx
2. **环境变量配置 API 地址**：前端使用相对路径 `/api/...`，无需硬编码服务器 IP
3. **Docker Volume 持久化**：挂载 data/ 和 uploads/ 目录到宿主机，保证数据不丢失
4. **host='0.0.0.0'**：监听所有网卡，允许外部访问

### 性能与可靠性

- **热加载问题**：生产环境关闭 Flask debug 模式
- **数据安全**：使用 Docker Volume 确保数据持久化
- **日志管理**：配置日志输出到标准输出，便于 Docker 日志收集
- **错误处理**：保留原有的错误处理机制

## 实现细节

### 核心目录结构

```
e:\workspace\positionView\html—1767621994822\
├── Dockerfile                     # [MODIFY] 添加前端文件复制
├── requirements.txt                # 无需修改
├── price_service.py               # [MODIFY] 添加静态文件路由
├── trading-position-analysis.html # [MODIFY] 修改 API 地址为相对路径
├── js/
│   ├── constants.js               # [MODIFY] 修改 API 地址为相对路径
│   └── app.js                     # [MODIFY] 修改 API 地址为相对路径
├── style.css                      # 需要复制到容器
└── data/                          # 持久化到 Docker Volume
    └── exchange_mapping.json
```

### 关键代码修改

#### 1. Flask 应用添加静态文件路由

在 `price_service.py` 中添加首页和静态文件路由：

```python
@app.route('/')
def index():
    return send_from_directory('.', 'trading-position-analysis.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory('.', path)
```

#### 2. 前端 API 地址修改

将所有 `http://localhost:5000/api` 改为 `/api`：

- `js/constants.js`：`BASE_URL: '/api'` 和 `BASE: '/api'`
- `js/app.js`：`BASE_URL: '/api'`

#### 3. Dockerfile 优化

```
FROM python:3.9-slim
WORKDIR /app

# 安装依赖
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 复制所有应用文件
COPY price_service.py .
COPY trading-position-analysis.html .
COPY style.css .
COPY js/ ./js/
COPY data/ ./data/

# 创建数据目录
RUN mkdir -p data uploads

# 暴露端口
EXPOSE 5000

# 设置环境变量（关闭 debug 模式）
ENV FLASK_ENV=production
ENV FLASK_DEBUG=0

# 启动应用
CMD ["python", "price_service.py"]
```

#### 4. 生产环境配置

修改 `price_service.py` 的启动配置：

```python
if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=False)
```

### 防火墙配置

- 开放 TCP 端口：5000（用于访问 Web 界面和 API）
- 协议：TCP
- 来源：0.0.0.0/0（允许所有 IP 访问）

### 部署流程

1. 准备部署文件（修改代码后的文件）
2. 上传到 Lighthouse 服务器
3. 构建 Docker 镜像
4. 运行容器，挂载 data/ 和 uploads/ 目录
5. 配置防火墙规则
6. 验证部署结果

### Docker 运行命令

```
docker run -d \
  --name position-analysis \
  -p 5000:5000 \
  -v /root/position-data:/app/data \
  -v /root/position-uploads:/app/uploads \
  --restart unless-stopped \
  position-analysis:v1
```

## 架构设计

### 系统架构

单容器架构，Flask 应用同时处理静态文件请求和 API 请求，简化部署复杂度。

### 数据流

- 前端请求 → Flask 路由分发 → 静态文件或 API 处理 → 返回响应
- 数据存储 → Docker Volume → 宿主机文件系统（持久化）

### 网络访问

- 用户通过 `http://<服务器IP>:5000` 访问
- 前端页面加载后，通过 `/api/...` 调用后端接口
- 无需配置 CORS（同源策略）

## 目录结构

### 修改后的项目结构

```
e:\workspace\positionView\html—1767621994822\
├── Dockerfile                         # [MODIFY] 优化构建配置
├── requirements.txt                   # 无修改
├── price_service.py                   # [MODIFY] 添加静态文件路由
├── trading-position-analysis.html     # [MODIFY] API 地址改为相对路径
├── js/
│   ├── app.js                         # [MODIFY] API 地址改为相对路径
│   └── constants.js                   # [MODIFY] API 地址改为相对路径
├── style.css                          # [MODIFY] 确保路径正确
├── data/                              # 持久化到 Docker Volume
│   ├── exchange_mapping.json
│   └── *.csv, *.json
├── uploads/                           # 持久化到 Docker Volume
└── users.json                         # 可选：用户数据持久化
```

## Agent Extensions

### Integration

- **lighthouse**
- Purpose: 部署项目到腾讯云轻量应用服务器
- Expected outcome: 自动化完成服务器文件上传、Docker 容器部署、防火墙配置，最终生成服务访问地址
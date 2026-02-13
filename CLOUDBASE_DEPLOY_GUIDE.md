# CloudBase 部署指南 - 期货持仓分析系统

## 📋 部署环境信息

- **环境ID**: work-0gcfzkso3a901fc8
- **控制台入口**: https://tcb.cloud.tencent.com/dev?envId=work-0gcfzkso3a901fc8
- **项目类型**: Flask + 前端静态页面

## ⚠️ 重要提示：云托管资源需要先开通

当前云托管资源尚未开通，需要手动在控制台开通。

### 开通步骤：

1. **登录 CloudBase 控制台**
   ```
   https://tcb.cloud.tencent.com/dev?envId=work-0gcfzkso3a901fc8#/cloudrun
   ```

2. **开通云托管服务**
   - 点击"开通"或"创建服务"按钮
   - 选择免费套餐或按量计费套餐
   - 完成开通流程

3. **等待开通完成**
   - 开通通常需要 1-5 分钟
   - 完成后会自动跳转到服务列表页面

## 🚀 部署方案

### 方案一：使用 CloudBase CloudRun（推荐）

**适用场景**：需要完整的 Flask 后端 + 前端部署

#### 后端部署（Flask CloudRun 容器服务）

1. **准备 Dockerfile**
   当前项目的 Dockerfile 已准备好，无需修改。

2. **部署到 CloudRun**
   开通云托管后，使用以下命令部署：

   ```json
   {
     "action": "deploy",
     "serverName": "trading-position-api",
     "targetPath": "e:\\workspace\\positionView\\html—1767621994822",
     "serverConfig": {
       "Port": 5000,
       "Cpu": 0.5,
       "Mem": 1,
       "MinNum": 1,
       "MaxNum": 2,
       "OpenAccessTypes": ["PUBLIC"]
     }
   }
   ```

3. **配置说明**
   - **Port**: 5000（Flask 应用端口）
   - **Cpu**: 0.5核（推荐规格）
   - **Mem**: 1GB（内存为CPU的2倍）
   - **MinNum**: 1（最小实例数，降低冷启动延迟）
   - **MaxNum**: 2（最大实例数，应对流量高峰）
   - **OpenAccessTypes**: ["PUBLIC"]（公网访问）

#### 前端部署（静态托管）

1. **获取静态托管配置**
   ```bash
   # 查询静态托管配置
   envQuery action=hosting
   ```

2. **上传前端文件**
   需要上传以下文件到静态托管：
   - trading-position-analysis.html（主页面）
   - positionView.html
   - js/app.js
   - js/constants.js
   - style.css

3. **更新 API 地址**
   前端代码已修改为相对路径（`/api/`），无需修改。

### 方案二：使用 Flask 模板快速部署

**适用场景**：快速体验和测试

1. **在控制台使用 Flask 模板**
   ```
   https://tcb.cloud.tencent.com/dev?envId=work-0gcfzkso3a901fc8#/platform-run/service/create?type=image
   ```

2. **选择 Flask 模板**
   - 在模板列表中选择 "Flask 模板"
   - 输入服务名称：trading-position-api
   - 点击部署

3. **替换代码**
   部署完成后：
   - 下载服务代码
   - 替换为自己的 Flask 应用代码
   - 重新部署

## 📦 项目文件准备

### 当前项目结构

```
e:\workspace\positionView\html—1767621994822\
├── price_service.py          # Flask 主程序
├── requirements.txt          # Python 依赖
├── Dockerfile              # Docker 镜像配置
├── trading-position-analysis.html  # 前端主页
├── positionView.html       # 备用页面
├── style.css             # 样式文件
├── js/
│   ├── app.js          # 前端主逻辑（已修改为相对路径）
│   └── constants.js    # 常量配置（已修改为相对路径）
├── data/                # 数据目录
│   └── exchange_mapping.json
└── uploads/             # 上传文件目录
```

### 已完成的修改

✅ **前端 API 地址修改完成**
- `js/constants.js`: API BASE_URL 改为 `/api`
- `js/app.js`: 所有 `http://localhost:5000` 改为相对路径

✅ **Dockerfile 已更新**
- 包含所有前端文件
- 暴露端口 5000
- 创建必要的数据目录

## 🔧 部署后配置

### 1. 数据持久化

CloudRun 容器是无状态的，数据会随容器重启而丢失。建议：

**方案 A：使用 CloudBase 云存储**
- 将 `data/` 和 `uploads/` 目录内容存储到云存储
- 通过 CloudBase Storage SDK 读写文件

**方案 B：使用 CloudBase 数据库**
- 将数据迁移到 CloudBase 文档数据库或 MySQL 数据库
- 使用数据库 API 读写数据

### 2. 环境变量配置

可以在 CloudRun 服务中配置环境变量：

```json
{
  "ENV_PARAMS": {
    "JWT_SECRET_KEY": "your-secret-key-here",
    "DATABASE_URL": "mysql://...",
    "API_KEY": "akshare-api-key"
  }
}
```

### 3. 域名配置（可选）

#### 配置自定义域名

1. **CloudRun 服务域名**
   - 在控制台云托管服务详情页
   - 点击"域名管理"
   - 添加自定义域名
   - 配置 CNAME 记录

2. **静态托管域名**
   - 在控制台静态托管页面
   - 点击"域名管理"
   - 添加自定义域名
   - 配置 CNAME 记录

## 🌐 访问地址

### 默认域名格式

- **CloudRun API**:
  ```
  https://trading-position-api-xxxxx.sh.run.tcloudbase.com/api/...
  ```

- **静态托管前端**:
  ```
  https://work-0gcfzkso3a901fc8.tcloudbase.com/trading-position-analysis.html
  ```

## 📊 监控和日志

### 查看服务日志

1. **CloudRun 日志**
   ```
   https://tcb.cloud.tencent.com/dev?envId=work-0gcfzkso3a901fc8#/cloudrun/service/trading-position-api/logs
   ```

2. **监控指标**
   - CPU 使用率
   - 内存使用率
   - 请求数
   - 错误率
   - 响应时间

## 🔄 更新部署

### 更新后端代码

```bash
# 使用 manageCloudRun deploy 操作
{
  "action": "deploy",
  "serverName": "trading-position-api",
  "targetPath": "e:\\workspace\\positionView\\html—1767621994822"
}
```

### 更新前端文件

```bash
# 使用 uploadFiles 操作
{
  "files": ["trading-position-analysis.html", "js/app.js", ...],
  "targetPath": "/static/"
}
```

## 💰 费用说明

### CloudRun 计费

- **CPU**: 按核时计费
- **内存**: 按 GB时计费
- **请求**: 按请求数计费
- **实例数**: 按实例运行时间计费

### 推荐配置（免费额度内）

- **CPU**: 0.25-0.5核
- **内存**: 0.5-1GB
- **最小实例数**: 0（自动扩缩容）
- **最大实例数**: 1-2

## ⚠️ 注意事项

1. **冷启动**: MinNum 设为 0 时会有冷启动延迟，建议设为 1
2. **数据持久化**: 容器重启会丢失数据，必须使用外部存储
3. **健康检查**: 确保应用健康检查端点正常
4. **CORS**: 已配置 CORS，支持跨域请求
5. **安全性**: 修改 JWT_SECRET_KEY，不要使用默认值

## 📝 快速开始

### 开通云托管后立即部署

```bash
# 1. 部署后端 API
manageCloudRun deploy

# 2. 查询服务详情
manageCloudRun detail serverName=trading-position-api

# 3. 获取访问域名
# 在控制台服务概述页查看默认域名

# 4. 部署前端静态文件
# 使用 uploadFiles 或在控制台手动上传
```

## 🆘 故障排查

### 问题1：服务无法启动

**检查项**:
- Dockerfile 是否正确
- 端口配置是否正确
- 依赖是否完整安装
- 日志中是否有错误信息

### 问题2：前端无法访问后端 API

**检查项**:
- API 地址是否正确（应使用相对路径）
- CORS 是否正确配置
- 防火墙规则是否开放
- 代理配置是否正确

### 问题3：数据丢失

**解决方案**:
- 将数据迁移到 CloudBase 数据库
- 使用云存储持久化文件
- 配置定期备份

## 📚 相关文档

- [CloudBase CloudRun 文档](https://docs.cloudbase.net/run/intro)
- [CloudBase 静态托管文档](https://docs.cloudbase.net/hosting/intro)
- [CloudBase 存储文档](https://docs.cloudbase.net/storage/intro)
- [CloudBase 数据库文档](https://docs.cloudbase.net/database/intro)

---

**创建时间**: 2026-02-03
**环境ID**: work-0gcfzkso3a901fc8
**状态**: 等待云托管开通

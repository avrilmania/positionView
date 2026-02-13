# 期货持仓分析系统 - 部署指南

## 项目概述
这是一个基于 Flask 的期货持仓分析系统，提供价格查询、持仓分析、交易记录管理等功能。

## 部署架构
- **后端服务**: 腾讯云 Cloud Run (容器型服务)
- **前端托管**: CloudBase 静态网站托管
- **文件存储**: CloudBase 云存储

## 部署步骤

### 第一步：登录腾讯云
1. 访问 [腾讯云 CloudBase 控制台](https://tcb.cloud.tencent.com/dev)
2. 登录您的腾讯云账号
3. 创建或选择一个云开发环境

### 第二步：部署后端服务 (Cloud Run)

#### 方式一：通过 Cloud Studio 快速部署（推荐）
1. 访问 [Cloud Studio](https://cloudstudio.net)
2. 点击 Cloud Studio 集成按钮（如果可用）
3. 上传项目文件
4. 选择部署到 Cloud Run

#### 方式二：通过控制台手动部署
1. 进入 [Cloud Run 控制台](https://tcb.cloud.tencent.com/dev?envId=YOUR_ENV_ID#/platform-run)
2. 点击"新建服务"
3. 配置服务：
   - 服务名称: `position-analysis-backend`
   - 服务类型: 容器型
   - CPU: 0.25核 或 0.5核
   - 内存: 0.5GB 或 1GB
   - 最小实例数: 1
   - 最大实例数: 3
   - 访问类型: 公网访问

4. 上传代码：
   - 将项目文件打包上传，或连接 Git 仓库
   - 确保 Dockerfile 在项目根目录
   - 点击部署

5. 等待部署完成，获取服务访问地址

### 第三步：部署前端 (静态网站托管)

1. 进入 [静态网站托管控制台](https://tcb.cloud.tencent.com/dev?envId=YOUR_ENV_ID#/static-hosting)
2. 点击"上传文件"
3. 上传 `trading-position-analysis.html`
4. 修改文件名为 `index.html`

### 第四步：配置跨域和访问
1. 在 Cloud Run 服务中配置 CORS
2. 更新前端 API 地址（后端服务的访问地址）
3. 在 `trading-position-analysis.html` 中搜索 `http://localhost:5000`，替换为后端服务地址

### 第五步：配置文件存储（可选）
如果需要持久化存储上传的数据和图片：

1. 进入 [云存储控制台](https://tcb.cloud.tencent.com/dev?envId=YOUR_ENV_ID#/storage)
2. 创建存储桶
3. 配置访问规则
4. 修改后端代码使用云存储 SDK

## 本地开发

### 启动后端服务
```bash
cd e:\workspace\positionView\html—1767621994822
pip install -r requirements.txt
python price_service.py
```

### 访问前端
打开浏览器访问: `file:///e:/workspace/positionView/html—1767621994822/trading-position-analysis.html`

## API 接口说明

### 价格相关
- `GET /api/price/<symbol>` - 获取指定合约价格
- `GET /api/price_akshare/<symbol>` - 使用 akshare 获取价格
- `POST /api/clear_cache` - 清除价格缓存

### 期权数据
- `GET /api/option_multipliers` - 获取期权合约乘数
- `GET /api/option_expiry/<symbol>` - 获取期权到期日

### 数据管理
- `POST /api/save_data/<dateStr>` - 保存交易数据
- `GET /api/load_data/<dateStr>` - 加载交易数据
- `GET /api/list_saved_dates` - 获取已保存日期列表

### 行情图片
- `POST /api/upload_market_image/<dateStr>` - 上传行情图
- `GET /api/get_market_images/<dateStr>/<contract>` - 获取行情图
- `POST /api/delete_market_image/<dateStr>` - 删除行情图

### 行情简评
- `POST /api/save_market_comment/<dateStr>` - 保存行情简评
- `GET /api/get_market_comments/<dateStr>` - 获取行情简评

## 注意事项

1. **依赖安装**: 确保 `requirements.txt` 中的所有依赖都能正常安装
2. **端口配置**: 后端服务默认监听 5000 端口
3. **数据持久化**: Cloud Run 是无状态服务，重启后数据会丢失，需要配置云存储
4. **成本控制**: 设置合理的实例数避免不必要的费用
5. **HTTPS**: 生产环境建议使用 HTTPS 访问

## 故障排查

### 服务无法启动
- 检查端口是否被占用
- 查看日志确认错误信息
- 确认所有依赖已正确安装

### 前端无法访问后端
- 检查 CORS 配置
- 确认后端服务地址正确
- 查看浏览器控制台的网络请求

### 数据丢失
- 确认是否配置了持久化存储
- 检查云存储权限设置

## 更新部署

1. 修改本地代码
2. 提交到 Git 或重新上传
3. 触发 Cloud Run 重新部署
4. 等待新版本生效

## 联系支持

如有问题，请访问：
- [CloudBase 文档](https://docs.cloudbase.net/)
- [CloudRun 文档](https://cloud.tencent.com/document/product/1243)

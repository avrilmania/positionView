# 后端API认证系统使用指南

## 概述

本系统已升级为后端API认证，提供更安全的登录验证机制。

## 安装依赖

```bash
pip install -r requirements.txt
```

## 用户管理

### 1. 添加新用户

编辑 `users.json` 文件：

```json
{
  "users": [
    {
      "username": "用户名",
      "password_hash": "密码哈希值",
      "failed_attempts": 0,
      "locked_until": null,
      "last_login": null
    }
  ]
}
```

### 2. 生成密码哈希

使用提供的工具生成密码哈希：

```bash
# 方法1：命令行参数（推荐）
python generate_password_hash.py nsdap3388

# 方法2：交互式输入（密码不会显示）
python generate_password_hash.py
# 然后输入密码
```

生成的哈希值会显示在终端中，将其复制到 `users.json` 的 `password_hash` 字段。

### 3. 默认用户

系统已配置默认用户：
- 用户名：`avrilmania`
- 密码：`nsdap3388`

**重要**：请及时修改默认密码！

## 启动服务

```bash
python price_service.py
```

服务将在 `http://localhost:5000` 启动。

## API端点

### 登录

```
POST /api/login
Content-Type: application/json

请求体：
{
  "username": "avrilmania",
  "password": "nsdap3388"
}

响应：
{
  "success": true,
  "token": "JWT令牌",
  "username": "avrilmania",
  "expires_in": 86400
}
```

### 验证Token

```
POST /api/verify_token
Content-Type: application/json

请求体：
{
  "token": "JWT令牌"
}

响应：
{
  "success": true,
  "valid": true,
  "username": "avrilmania"
}
```

## 安全特性

### 1. 密码加密
- 使用 bcrypt 加密密码
- 每次哈希都会生成不同的 salt
- 密码明文不存储在服务器或前端

### 2. JWT令牌
- 无状态的认证机制
- 自动过期（默认24小时）
- 包含用户信息和过期时间

### 3. 登录尝试限制
- 5次失败后锁定账户5分钟
- 记录失败次数和锁定时间
- 锁定期间禁止登录

### 4. 会话管理
- Token 存储在 localStorage 中
- 每次加载页面时验证 token 有效性
- Token 过期自动跳转登录页面

## 前端使用

### 登录流程

1. 用户输入用户名和密码
2. 前端调用 `/api/login` 端点
3. 后端验证用户凭证
4. 返回 JWT token
5. 前端存储 token 到 localStorage
6. 每次请求时附带 token 进行验证

### 退出登录

清除 localStorage 中的认证信息：
- `isLoggedIn`
- `authToken`
- `sessionTime`

## 常见问题

### Q: 忘记密码怎么办？

A: 无法直接找回密码，因为使用的是哈希值。可以：
1. 使用管理员权限编辑 `users.json`
2. 重新生成密码哈希
3. 更新 `password_hash` 字段

### Q: 如何修改JWT过期时间？

A: 修改 `price_service.py` 中的配置：

```python
JWT_EXPIRATION_HOURS = 24  # 修改这个值
```

### Q: 如何添加更多用户？

A: 直接编辑 `users.json`，添加新的用户对象，确保每个用户的 `username` 唯一。

### Q: 账户被锁定了怎么办？

A: 等待5分钟后自动解锁，或者管理员可以直接修改 `users.json`：
```json
{
  "failed_attempts": 0,
  "locked_until": null
}
```

## 安全建议

1. **修改默认密码**：立即修改默认用户密码
2. **保护JWT密钥**：修改 `JWT_SECRET_KEY` 为复杂的随机字符串
3. **使用HTTPS**：生产环境必须使用HTTPS
4. **定期审计日志**：监控登录失败和可疑活动
5. **强密码策略**：鼓励用户使用强密码

## 故障排查

### 无法登录

1. 检查 `users.json` 格式是否正确
2. 确认密码哈希生成正确
3. 查看后端日志中的错误信息
4. 确认账户是否被锁定

### Token验证失败

1. 检查后端服务是否运行
2. 确认 `JWT_SECRET_KEY` 配置一致
3. 查看 token 是否过期
4. 检查 localStorage 中的 token 是否正确

## 技术栈

- **后端框架**：Flask
- **认证**：JWT (PyJWT)
- **密码加密**：bcrypt
- **跨域支持**：Flask-CORS

## 版本历史

- v1.0 (2026-01-22): 初始版本，后端API认证

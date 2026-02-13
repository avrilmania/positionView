# 期货持仓分析系统 - Windows Server 部署指南

## 服务器信息
- **服务器IP**: 101.34.58.83
- **系统**: Windows Server
- **地域**: 上海 (ap-shanghai)

## 部署方式

### 方案一：使用远程桌面手动部署（推荐）

1. **远程登录服务器**
   - 使用远程桌面连接 (mstsc.exe)
   - 输入服务器 IP: 101.34.58.83
   - 使用你的账号密码登录

2. **准备环境**
   - 下载并安装 Python 3.9+: https://www.python.org/downloads/
   - 安装时勾选 "Add Python to PATH"

3. **上传项目文件**
   - 将整个项目文件夹复制到服务器
   - 建议位置: `C:\trading-position-analysis`

4. **安装依赖**
   ```cmd
   cd C:\trading-position-analysis
   pip install flask flask-cors akshare pyjwt bcrypt pandas requests plotly
   ```

5. **配置防火墙**
   ```cmd
   netsh advfirewall firewall add rule name="Flask App" dir=in action=allow protocol=TCP localport=5000
   ```

6. **启动服务**
   ```cmd
   python price_service.py
   ```

7. **访问应用**
   - 打开浏览器访问: http://101.34.58.83:5000

### 方案二：使用 PowerShell 自动部署（需要先上传文件）

在本地 PowerShell 中执行以下命令：

```powershell
# 1. 远程登录并执行部署脚本
Invoke-Command -ComputerName 101.34.58.83 -ScriptBlock {
    # 创建项目目录
    New-Item -ItemType Directory -Force -Path 'C:\trading-position-analysis'
    
    # 检查 Python
    python --version
    if ($LASTEXITCODE -ne 0) {
        Write-Error "未检测到 Python，请先安装 Python"
        exit 1
    }
    
    # 开放防火墙端口
    New-NetFirewallRule -DisplayName "Flask App" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow
    
    Write-Output "环境准备完成，请上传项目文件到 C:\trading-position-analysis"
}
```

## 服务端部署脚本（deploy_server.ps1）

将以下脚本保存到服务器并执行：

```powershell
# 服务器端部署脚本
Write-Host "========================================" -ForegroundColor Green
Write-Host "期货持仓分析系统部署脚本" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green

$PROJECT_DIR = "C:\trading-position-analysis"

# 1. 创建项目目录
Write-Host "[1/5] 创建项目目录..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path $PROJECT_DIR | Out-Null
Set-Location $PROJECT_DIR

# 2. 检查 Python
Write-Host "[2/5] 检查 Python 安装..." -ForegroundColor Yellow
python --version
if ($LASTEXITCODE -ne 0) {
    Write-Error "未检测到 Python，请先安装 Python 3.9+"
    exit 1
}

# 3. 安装依赖
Write-Host "[3/5] 安装项目依赖..." -ForegroundColor Yellow
pip install flask flask-cors akshare pyjwt bcrypt pandas requests plotly

# 4. 创建必要目录
Write-Host "[4/5] 创建必要目录..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path "$PROJECT_DIR\data" | Out-Null
New-Item -ItemType Directory -Force -Path "$PROJECT_DIR\uploads" | Out-Null

# 5. 配置防火墙
Write-Host "[5/5] 配置防火墙规则..." -ForegroundColor Yellow
try {
    New-NetFirewallRule -DisplayName "Flask App" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -ErrorAction Stop
    Write-Host "防火墙规则已添加" -ForegroundColor Green
} catch {
    Write-Host "警告: 添加防火墙规则失败，可能需要手动配置" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "部署准备完成！" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "项目目录: $PROJECT_DIR"
Write-Host "启动命令: python price_service.py"
Write-Host "访问地址: http://101.34.58.83:5000"
Write-Host ""
Write-Host "提示: 请确保已上传项目文件到 $PROJECT_DIR"
Write-Host ""

Read-Host "按 Enter 键退出"
```

## 启动服务

在服务器上创建启动脚本 `start_service.ps1`:

```powershell
Set-Location "C:\trading-position-analysis"
Write-Host "========================================" -ForegroundColor Green
Write-Host "启动期货持仓分析系统" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green

python price_service.py
```

## 设置开机自启动（可选）

使用任务计划程序设置开机自启动：

1. 打开任务计划程序 (taskschd.msc)
2. 创建基本任务
3. 触发器: 计算机启动时
4. 操作: 启动程序
   - 程序: `python.exe`
   - 参数: `C:\trading-position-analysis\price_service.py`
   - 起始于: `C:\trading-position-analysis`

## 故障排查

### 问题1: 端口无法访问
- 检查防火墙规则是否正确添加
- 检查腾讯云控制台的安全组规则是否开放 5000 端口

### 问题2: Python 依赖安装失败
- 升级 pip: `python -m pip install --upgrade pip`
- 使用国内镜像: `pip install -i https://pypi.tuna.tsinghua.edu.cn/simple flask`

### 问题3: 数据文件权限问题
- 确保 data 和 uploads 目录有写入权限
- 以管理员身份运行服务

## 注意事项

1. **安全建议**:
   - 修改 `price_service.py` 中的 JWT_SECRET_KEY
   - 不要在公网暴露敏感端口
   - 定期更新依赖包

2. **性能优化**:
   - 使用 gunicorn 或 uWSGI 作为生产服务器
   - 配置 Nginx 作为反向代理
   - 启用数据缓存

3. **备份**:
   - 定期备份 data/ 目录
   - 备份 users.json 配置文件

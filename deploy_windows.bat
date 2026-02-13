@echo off
REM 期货持仓分析系统部署脚本
REM 用于 Windows Server

echo ========================================
echo 期货持仓分析系统部署脚本
echo ========================================
echo.

REM 设置项目目录
set PROJECT_DIR=C:\trading-position-analysis

REM 创建项目目录
echo [1/5] 创建项目目录...
if not exist %PROJECT_DIR% mkdir %PROJECT_DIR%
cd /d %PROJECT_DIR%

echo [2/5] 检查 Python 安装...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo 错误: 未检测到 Python，请先安装 Python 3.9+
    pause
    exit /b 1
)

echo [3/5] 安装项目依赖...
pip install flask flask-cors akshare pyjwt bcrypt pandas requests plotly

echo [4/5] 创建必要目录...
if not exist data mkdir data
if not exist uploads mkdir uploads

echo [5/5] 配置防火墙规则...
REM 开放端口 5000 (需要管理员权限)
netsh advfirewall firewall add rule name="Flask App" dir=in action=allow protocol=TCP localport=5000
if %errorlevel% equ 0 (
    echo 防火墙规则已添加
) else (
    echo 警告: 添加防火墙规则失败，可能需要手动配置
)

echo.
echo ========================================
echo 部署准备完成！
echo ========================================
echo.
echo 项目目录: %PROJECT_DIR%
echo 启动命令: python price_service.py
echo 访问地址: http://101.34.58.83:5000
echo.
echo 提示: 请确保已上传项目文件到 %PROJECT_DIR%
echo.
pause

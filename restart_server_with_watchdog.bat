@echo off
chcp 65001 >nul
echo ========================================
echo  重启期货数据服务（支持目录监控）
echo ========================================
echo.

REM 查找并终止占用5000端口的进程
echo 正在查找占用5000端口的进程...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5000 ^| findstr LISTENING 2^>nul') do (
    echo 找到进程 PID: %%a, 正在终止...
    taskkill /F /PID %%a >nul 2>&1
    if !errorlevel! equ 0 (
        echo 已终止进程 %%a
    ) else (
        echo 终止进程 %%a 失败
    )
)

echo.
echo 等待端口释放...
timeout /t 3 /nobreak >nul

echo.
echo 启动服务中...
echo ========================================
python price_service.py

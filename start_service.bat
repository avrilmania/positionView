@echo off
REM 启动期货持仓分析系统

cd /d %~dp0

echo ========================================
echo 启动期货持仓分析系统
echo ========================================
echo.

python price_service.py

pause

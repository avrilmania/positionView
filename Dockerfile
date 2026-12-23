FROM python:3.9-slim

WORKDIR /app

# 安装依赖
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 复制应用代码
COPY price_service.py .
COPY account_analysis_service.py .
COPY episode_kline_service.py .
COPY data/ ./data/

# 复制前端文件
COPY trading-position-analysis.html .
COPY account-analysis.html .
COPY positionView.html .
COPY js/ ./js/
COPY style.css .

# 创建必要的目录
RUN mkdir -p data uploads

# 暴露端口
EXPOSE 5000

# 启动应用
CMD ["python", "price_service.py"]

// ========== K线图模块 ==========
// 依赖: utils.js, api.js

// K线图全局函数（需要保持全局可访问）
window.showKlineChart = async function(contract) {
    const fileDateEl = document.getElementById('fileDate');
    const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
    
    if (!currentDate) {
        alert('请先选择一个交易日期');
        return;
    }
    
    // 显示模态框
    const modal = document.getElementById('klineModal');
    const titleEl = document.getElementById('klineModalTitle');
    const chartContainer = document.getElementById('klineChart');
    const infoEl = document.getElementById('klineModalInfo');
    
    titleEl.textContent = `${contract} K线图`;
    chartContainer.innerHTML = '<div class="kline-loading">加载中...</div>';
    infoEl.innerHTML = '';
    modal.classList.add('active');
    
    try {
        // 调用API获取K线数据
        const response = await fetch(`${window.BASE_URL}/kline/${contract}?end_date=${currentDate.replace(/\D/g, '')}`);
        const result = await response.json();
        
        if (result.success && result.data) {
            // 绘制K线图
            window.drawKlineChart(contract, result.data, currentDate);
            
            // 更新信息显示
            const startDate = result.data.dates[0];
            const endDate = result.data.dates[result.data.dates.length - 1];
            const dataCount = result.data.dates.length;
            
            infoEl.innerHTML = `
                数据范围: <span class="highlight">${startDate}</span> 至 <span class="highlight">${endDate}</span> 
                (共 ${dataCount} 个交易日) | 
                文件日期: <span class="highlight">${currentDate}</span>
            `;
        } else {
            chartContainer.innerHTML = `<div style="color: #ff3b30; padding: 40px; text-align: center;">
                ${result.error || '无法获取K线数据'}<br>
                <span style="font-size: 12px; color: #8c99a6;">该品种可能不支持K线数据查询</span>
            </div>`;
        }
    } catch (error) {
        console.error('获取K线数据出错:', error);
        chartContainer.innerHTML = `<div style="color: #ff3b30; padding: 40px; text-align: center;">
            加载失败: ${error.message}
        </div>`;
    }
};

window.closeKlineModal = function() {
    const modal = document.getElementById('klineModal');
    modal.classList.remove('active');
};

window.drawKlineChart = function(contract, data, fileDate) {
    const chartContainer = document.getElementById('klineChart');
    
    // 准备K线数据
    const trace = {
        x: data.dates,
        open: data.open,
        high: data.high,
        low: data.low,
        close: data.close,
        type: 'candlestick',
        name: contract,
        increasing: {
            line: { color: '#ff3c3c', width: 1 },
            fillcolor: 'rgba(255, 60, 60, 0)'
        },
        decreasing: {
            line: { color: '#00f0f0', width: 1 },
            fillcolor: '#00f0f0'
        },
        xaxis: 'x',
        yaxis: 'y'
    };

    // 找到文件日期对应的K线索引
    const fileDateNormalized = fileDate.replace(/\./g, '-');
    let fileDateIndex = -1;

    for (let i = 0; i < data.dates.length; i++) {
        if (data.dates[i] === fileDateNormalized) {
            fileDateIndex = i;
            break;
        }
    }

    // 创建文件日期标注
    const scatterData = {
        x: [],
        y: [],
        mode: 'markers',
        type: 'scatter',
        marker: {
            color: '#faad14',
            size: 10,
            line: { width: 0 }
        },
        name: '',
        hoverinfo: 'skip',
        showlegend: false,
        line: { width: 0 }
    };

    if (fileDateIndex >= 0) {
        const fileDateX = data.dates[fileDateIndex];
        const low = data.low[fileDateIndex];
        scatterData.x.push(fileDateX);
        scatterData.y.push(low);
    }
    
    // 计算价格范围
    const allPrices = [...data.open, ...data.high, ...data.low, ...data.close];
    const minPrice = Math.min(...allPrices);
    const maxPrice = Math.max(...allPrices);
    
    const layout = {
        title: {
            text: `${contract} 日线K线图`,
            font: { color: '#e6e6e6', size: 18 }
        },
        paper_bgcolor: '#0a0e14',
        plot_bgcolor: '#1a1f2e',
        font: { color: '#8c99a6', family: 'Microsoft YaHei' },
        xaxis: {
            type: 'category',
            title: { text: '日期', font: { color: '#8c99a6' } },
            showgrid: false,
            tickfont: { color: '#8c99a6' },
            nticks: 6,
            rangeslider: { visible: false }
        },
        yaxis: {
            title: { text: '价格', font: { color: '#8c99a6' } },
            showgrid: false,
            tickfont: { color: '#8c99a6' },
            domain: [0.2, 1],
            nticks: 8
        },
        margin: { l: 60, r: 20, t: 60, b: 60 },
        showlegend: false,
        shapes: []
    };
    
    const config = {
        responsive: true,
        displayModeBar: true,
        modeBarButtonsToRemove: ['lasso2d', 'select2d'],
        displaylogo: false
    };
    
    Plotly.newPlot(chartContainer, [trace, scatterData], layout, config);
    
    window.dispatchEvent(new Event('resize'));
};

console.log('[K线图模块] 已加载');

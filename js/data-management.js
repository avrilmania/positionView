// ========== 数据管理模块 ==========
// 依赖: utils.js, api.js

// 全局数据状态
window.allContracts = [];
window.tradeData = [];
window.allBaseContractsSet = new Set();
window.realTimeData = {};
window.realTimeFileUploaded = false;
window.sensitivityFileUploaded = false;
window.tradeFileUploaded = false;
window.profitChart = null;
window.statisticsChart = null;
window.deltaChart = null;
window.selectedProducts = new Set();
window.contractMultiplierData = {};
window.multipliersLoaded = false;
window.exchangeProductCache = null;
window.priceDataSource = 'akshare';
window.priceCacheTimestamp = 0;
window.manualFuturesPrices = {};
window.futuresPriceCache = {};
window.directionSortState = 'none';
window.ratioSortState = 'none';
window.uploadedDates = { file1: null, file2: null, file3: null };
window.fundData = null;

// 常量配置
window.CONFIG = {
    API: { TIMEOUT: 5000 },
    EXCHANGES: { SHFE: '113', DCE: '114', CZCE: '115', CFFEX: '220', INE: '142' },
    CALENDAR: { YEAR_RANGE: 5, WEEKEND_DAYS: [0, 6] },
    SCREENSHOT: { SCALE: 2, BACKGROUND_COLOR: '#0a0e14', USE_CORS: true },
    CHART: { BAR_PERCENTAGE: 0.7, BORDER_RADIUS: 4, ANIMATION_DURATION: 300 }
};

// 颜色配置
window.COLORS = {
    BUY: '#f44336',
    SELL: '#4caf50',
    PROFIT: '#f44336',
    LOSS: '#4caf50',
    PRIMARY: '#64b5f6',
    SECONDARY: '#2d4a8a',
    BG_MAIN: '#0a0e14',
    BG_CARD: '#0c111a',
    TEXT_PRIMARY: '#e6e6e6',
    TEXT_SECONDARY: '#c5cdd9',
    TEXT_MUTED: '#8c99a6',
    BORDER: '#2a2f3a',
    SUCCESS: '#4caf50',
    WARNING: '#ff9800',
    ERROR: '#f44336',
    withAlpha: function(color, alpha) {
        const hex = color.replace('#', '');
        const r = parseInt(hex.substr(0, 2), 16);
        const g = parseInt(hex.substr(2, 2), 16);
        const b = parseInt(hex.substr(4, 2), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
};

// 图表通用配置
window.COMMON_BAR_CHART_OPTIONS = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: { display: false },
        tooltip: {
            callbacks: {
                label: function(context) {
                    let label = context.dataset.label || '';
                    if (label) label += ': ';
                    if (context.parsed.y !== null) {
                        label += context.parsed.y.toLocaleString('zh-CN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2
                        });
                    }
                    return label;
                }
            }
        }
    },
    scales: {
        y: {
            beginAtZero: true,
            grid: { color: 'rgba(255, 255, 255, 0.1)', drawBorder: false },
            ticks: {
                color: '#8c99a6',
                callback: function(value) {
                    return value.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
                }
            }
        },
        x: {
            grid: { color: 'rgba(255, 255, 255, 0.1)', drawBorder: false },
            ticks: { color: '#8c99a6', maxRotation: 45, minRotation: 0 }
        }
    }
};

// 交易所品种映射
window.exchangeProductMap = {
    '上期所': ['CU', 'AL', 'ZN', 'PB', 'NI', 'SN', 'AU','AO', 'AG', 'RB', 'BR', 'HC', 'SS', 'BU', 'RU', 'SP', 'FU'],
    '大商所': ['M', 'Y', 'A', 'B','BZ', 'P', 'C', 'CS', 'JD', 'RR', 'BB', 'FB', 'L', 'V', 'PP', 'J', 'JM', 'I', 'EG', 'EB', 'PG', 'LH', 'PK', 'LG'],
    '郑商所': ['AP', 'CJ','CF', 'CY', 'SR', 'RM', 'OI', 'MA', 'FG', 'TA', 'ZC', 'AP', 'CJ', 'UR', 'SA', 'PF', 'SM', 'SF', 'WH', 'PM', 'RI', 'LR', 'JR', 'RS', 'PK', 'SH'],
    '中金所': ['IF', 'IH', 'IM', 'IC', 'TS', 'TF', 'T', 'MO'],
    '能源中心': ['SC', 'NR', 'LU', 'BC'],
    '广期所': ['SI', 'LC', 'PS', 'PT', 'PD']
};

// 工具函数
window.formatDate = function(date, format = 'YYYY.MM.DD') {
    if (typeof date === 'string' && date.includes('-')) {
        return date.replace(/-/g, '.');
    }
    if (!(date instanceof Date)) {
        date = new Date(date);
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return format.replace('YYYY', year).replace('MM', month).replace('DD', day);
};

window.formatNumber = function(num) {
    if (isNaN(num)) return '0';
    return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

window.formatGreek = function(num) {
    if (isNaN(num)) return '0';
    return num.toLocaleString('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
};

window.showStatus = function(message, type = 'success', duration = 2000) {
    const statusSpan = document.getElementById('screenshotStatus');
    if (!statusSpan) return;
    const colors = { success: '#4caf50', error: '#f44336', info: '#2196f3' };
    statusSpan.textContent = message;
    statusSpan.style.color = colors[type] || colors.success;
    setTimeout(() => {
        statusSpan.textContent = '';
        statusSpan.style.color = '#4caf50';
    }, duration);
};

// 提取基础合约代码
window.extractBaseContract = function(contractCode) {
    const dashCPattern = /(.+?)-[CP]-/.exec(contractCode);
    if (dashCPattern) return dashCPattern[1];
    const cpPattern = /^(.+?)C\d+$|^(.+?)P\d+$/.exec(contractCode);
    if (cpPattern) return cpPattern[1] || cpPattern[2];
    return contractCode;
};

// 从合约代码提取数字用于排序
window.extractContractNumber = function(contractCode) {
    const match = contractCode.match(/\d+/);
    return match ? parseInt(match[0]) : 0;
};

// 从文件名提取日期
window.extractDateFromFileName = function(fileName) {
    const patterns = [
        /(\d{4})[.-](\d{2})[.-](\d{2})/,
        /(\d{4})_(\d{2})_(\d{2})/,
        /(\d{4})(\d{2})(\d{2})/
    ];
    for (const pattern of patterns) {
        const match = fileName.match(pattern);
        if (match) return `${match[1]}.${match[2]}.${match[3]}`;
    }
    return null;
};

// 根据品种代码获取所属交易所
window.getExchangeByProduct = function(productCode) {
    const match = productCode.match(/^([A-Za-z]+)/);
    const productPrefix = match ? match[1].toUpperCase() : '';
    
    if (window.exchangeProductCache) {
        for (const [exchange, products] of Object.entries(window.exchangeProductCache)) {
            if (products.includes(productPrefix)) {
                return exchange;
            }
        }
        return null;
    }
    
    for (const [exchange, products] of Object.entries(window.exchangeProductMap)) {
        if (products.includes(productPrefix)) {
            return exchange;
        }
    }
    return null;
};

// 解析CSV行
window.parseCSVLine = function(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            result.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    result.push(current);
    return result;
};

// 加载合约乘数数据
window.loadContractMultiplierData = async function() {
    if (window.multipliersLoaded) return;
    try {
        const response = await fetch(`${window.BASE_URL}/option_multipliers`);
        if (response.ok) {
            const result = await response.json();
            if (result.success && result.data) {
                const prefixMap = {};
                Object.keys(result.data).forEach(varietyId => {
                    let prefix = '';
                    const zjcePattern = /^([A-Z]+)([CP])$/.exec(varietyId);
                    if (zjcePattern) {
                        prefix = zjcePattern[1];
                    } else if (varietyId.endsWith('_o')) {
                        prefix = varietyId.substring(0, varietyId.length - 2);
                    } else {
                        prefix = varietyId.replace(/[CP]$/, '');
                    }
                    prefix = prefix.toUpperCase();
                    prefixMap[prefix] = result.data[varietyId];
                });
                window.contractMultiplierData = prefixMap;
                window.multipliersLoaded = true;
            }
        }
    } catch (error) {
        console.error('加载合约乘数数据失败:', error);
    }
};

// 加载交易所品种映射
window.loadExchangeProductMap = async function() {
    try {
        const timestamp = new Date().getTime();
        const response = await fetch(`${window.BASE_URL}/exchange_products?t=${timestamp}`, {
            cache: 'no-cache'
        });
        if (response.ok) {
            const result = await response.json();
            if (result.success && result.data) {
                window.exchangeProductCache = result.data;
            }
        }
    } catch (error) {
        console.error('加载交易所品种映射失败:', error);
    }
};

console.log('[数据管理模块] 已加载');

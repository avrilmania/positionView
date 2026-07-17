// ========== 全局配置 ==========
// 自动检测环境：本地开发或线上环境
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const BASE_URL = isLocalhost 
    ? 'http://localhost:5000/api' 
    : 'https://trading-position-api-223382-8-1341032598.sh.run.tcloudbase.com/api';

// ========== 存储适配器 ==========
const StorageAdapter = {
    get: function(key) {
        try {
            return localStorage.getItem(key);
        } catch (e) {
            try {
                return sessionStorage.getItem(key);
            } catch (e2) {
                return StorageAdapter._memoryStorage[key];
            }
        }
    },
    set: function(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (e) {
            try {
                sessionStorage.setItem(key, value);
            } catch (e2) {
                StorageAdapter._memoryStorage[key] = value;
            }
        }
    },
    remove: function(key) {
        try {
            localStorage.removeItem(key);
        } catch (e) {
            try {
                sessionStorage.removeItem(key);
            } catch (e2) {
                delete StorageAdapter._memoryStorage[key];
            }
        }
    },
    clear: function() {
        try {
            localStorage.clear();
        } catch (e) {
            try {
                sessionStorage.clear();
            } catch (e2) {
                StorageAdapter._memoryStorage = {};
            }
        }
    },
    _memoryStorage: {}
};

// ========== 常量配置 ==========
const CONFIG = {
    API: {
        BASE_URL: BASE_URL,
        TIMEOUT: 5000
    },

    EXCHANGES: {
        SHFE: '113',
        DCE: '114',
        CZCE: '115',
        CFFEX: '220',
        INE: '142'
    },

    CALENDAR: {
        YEAR_RANGE: 5,
        WEEKEND_DAYS: [0, 6]
    },

    SCREENSHOT: {
        SCALE: 2,
        BACKGROUND_COLOR: '#0a0e14',
        USE_CORS: true
    },

    CHART: {
        BAR_PERCENTAGE: 0.7,
        BORDER_RADIUS: 4,
        ANIMATION_DURATION: 300
    }
};

const COLORS = {
    BUY: '#f44336',
    SELL: '#4caf50',
    PROFIT: '#f44336',
    LOSS: '#4caf50',
    PROFIT_DARK: '#d84315',
    LOSS_DARK: '#16a34a',
    PRIMARY: '#64b5f6',
    SECONDARY: '#2d4a8a',
    BG_MAIN: '#0a0e14',
    BG_CARD: '#0c111a',
    BG_DARKER: '#141a24',
    BG_SECTION: '#1a1f2e',
    BG_INPUT: '#1c2538',
    TEXT_PRIMARY: '#e6e6e6',
    TEXT_SECONDARY: '#c5cdd9',
    TEXT_MUTED: '#8c99a6',
    BORDER: '#2a2f3a',
    BORDER_HOVER: '#3a4356',
    SUCCESS: '#4caf50',
    WARNING: '#ff9800',
    ERROR: '#f44336',
    INFO: '#2196f3',
    CHART_GRID: '#2a2f3a',
    CHART_AXIS: '#8c99a6',

    withAlpha: function(color, alpha) {
        const hex = color.replace('#', '');
        const r = parseInt(hex.substr(0, 2), 16);
        const g = parseInt(hex.substr(2, 2), 16);
        const b = parseInt(hex.substr(4, 2), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
};

// ========== 工具函数 ==========
function formatDate(date, format = 'YYYY.MM.DD') {
    if (typeof date === 'string' && date.includes('-')) {
        return date.replace(/-/g, '.');
    }
    if (!(date instanceof Date)) {
        date = new Date(date);
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return format
        .replace('YYYY', year)
        .replace('MM', month)
        .replace('DD', day);
}

function formatNumber(num) {
    if (isNaN(num)) return '0';
    return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatGreek(num) {
    if (isNaN(num)) return '0';
    return num.toLocaleString('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
}

function showStatus(message, type = 'success', duration = 2000) {
    const statusSpan = document.getElementById('screenshotStatus');
    if (!statusSpan) return;
    const colors = {
        success: '#4caf50',
        error: '#f44336',
        info: '#2196f3'
    };
    statusSpan.textContent = message;
    statusSpan.style.color = colors[type] || colors.success;
    setTimeout(() => {
        statusSpan.textContent = '';
        statusSpan.style.color = '#4caf50';
    }, duration);
}

// 格式化日期 YYYY-MM-DD -> YYYY.MM.DD
function formatDateStr(dateStr) {
    return dateStr.replace(/-/g, '.');
}

// HTML 转义函数
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 格式化日期用于文件名匹配 (YYYY-MM-DD)
function formatDateForFile(dateStr) {
    if (dateStr.includes('.')) {
        return dateStr.replace(/\./g, '-');
    }
    return dateStr;
}

// 提取基础合约代码
function extractBaseContract(contractCode) {
    if (!contractCode) return '';
    
    // 移除所有空格
    const code = contractCode.trim();
    
    // 期权合约格式1：MO2601-C-8000 -> MO2601
    const dashCPattern = /^(.+?)-[CP]-/.exec(code);
    if (dashCPattern) {
        return dashCPattern[1];
    }
    
    // 期权合约格式2：br2602C12400 -> br2602, MA605C13500 -> MA605
    const cpPattern = /^(.+?)[CP]\d+$/.exec(code);
    if (cpPattern) {
        return cpPattern[1];
    }
    
    // 期权合约格式3（无行权价）：MA605C -> MA605, lh2605P -> lh2605
    const cpNoNumPattern = /^(.+?\d)[CP]$/.exec(code);
    if (cpNoNumPattern) {
        return cpNoNumPattern[1];
    }
    
    // 普通期货合约：AG2412, I2501 -> 直接返回
    return code;
}

// 根据品种代码判断交易所
function getExchangeCode(symbol) {
    const code = symbol.substring(0, 2);

    // 上期所
    const shfeCodes = ['CU', 'AL', 'ZN', 'PB', 'NI', 'SN', 'AU', 'AG', 'RB', 'WR', 'SS', 'HC', 'FU', 'BU','BR','RU', 'SP','AO'];
    if (shfeCodes.includes(code)) return '113';

    // 大商所 
    const dceCodes = ['M', 'Y', 'A', 'B', 'P', 'C', 'CS', 'JD', 'RR', 'BB', 'FB', 'L', 'V', 'PP', 'J', 'JM', 'I', 'EG', 'EB', 'PG', 'UR'];
    if (dceCodes.includes(code.substring(0, 1)) || dceCodes.includes(code)) return '114';

    // 郑商所
    const czceCodes = ['CF', 'CY', 'SR', 'RM', 'OI', 'MA', 'FG', 'TA', 'ZC', 'AP', 'CJ', 'SA', 'PF', 'PK', 'SF', 'SM'];
    if (czceCodes.includes(code)) return '115';

    // 中金所
    const cffexCodes = ['IF', 'IH', 'IC', 'TS', 'TF', 'T', 'IO', 'MO', 'HO'];
    if (cffexCodes.includes(code)) return '220';

    // 如果都不匹配,根据第一位判断
    const firstChar = symbol.charAt(0);
    if (['A', 'B', 'C', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'P', 'V', 'Y', 'S'].includes(firstChar)) {
        return '114'; // 大商所
    }

    return null;
}

// 提取期权类型
function getOptionType(contractCode) {
    if (!contractCode) return null;
    // 匹配期权合约格式：-C- 或 -P-，忽略空格
    const match = contractCode.match(/\s*-\s*([CP])\s*-/);
    return match ? match[1] : null;
}

// 提取执行价格
function extractStrikePrice(contractCode) {
    if (!contractCode) return null;
    // 匹配期权合约格式最后的数字（执行价格）
    const match = contractCode.match(/\s*-\s*[CP]\s*-(\d+(?:\.\d+)?)$/);
    return match ? parseFloat(match[1]) : null;
}

// 提取期权前缀
function extractOptionPrefix(contractCode) {
    if (!contractCode) return null;
    // 匹配期权合约前缀（第一个字母+数字部分）
    const match = contractCode.match(/^([A-Z]+\d+)/);
    return match ? match[1] : null;
}

// 计算期权盈亏
function calculateOptionProfit(optionType, direction, position, strikePrice, avgPrice, currentPrice, prefix) {
    const multiplier = window.contractMultiplierData && window.contractMultiplierData[prefix] ? window.contractMultiplierData[prefix] : 1;
    
    // 买入看涨期权 (Long Call)
    if (optionType === 'C' && direction === '买') {
        // 到期时：如果标的价格 > 执行价格，盈利 = (标的价格 - 执行价格) * 数量 * 乘数 - 权利金成本
        // 权利金成本 = 开仓均价 * 数量 * 乘数
        if (currentPrice > strikePrice) {
            return (currentPrice - strikePrice) * position * multiplier - (avgPrice * position * multiplier);
        } else {
            // 亏损权利金
            return -(avgPrice * position * multiplier);
        }
    }
    // 买入看跌期权 (Long Put)
    else if (optionType === 'P' && direction === '买') {
        // 到期时：如果标的价格 < 执行价格，盈利 = (执行价格 - 标的价格) * 数量 * 乘数 - 权利金成本
        if (currentPrice < strikePrice) {
            return (strikePrice - currentPrice) * position * multiplier - (avgPrice * position * multiplier);
        } else {
            return -(avgPrice * position * multiplier);
        }
    }
    // 卖出看涨期权 (Short Call)
    else if (optionType === 'C' && direction === '卖') {
        // 到期时：如果标的价格 > 执行价格，亏损 = (标的价格 - 执行价格) * 数量 * 乘数 - 权利金收入
        // 权利金收入 = 开仓均价 * 数量 * 乘数
        if (currentPrice > strikePrice) {
            return -(currentPrice - strikePrice) * position * multiplier + (avgPrice * position * multiplier);
        } else {
            // 盈利权利金
            return avgPrice * position * multiplier;
        }
    }
    // 卖出看跌期权 (Short Put)
    else if (optionType === 'P' && direction === '卖') {
        // 到期时：如果标的价格 < 执行价格，亏损 = (执行价格 - 标的价格) * 数量 * 乘数 - 权利金收入
        if (currentPrice < strikePrice) {
            return -(strikePrice - currentPrice) * position * multiplier + (avgPrice * position * multiplier);
        } else {
            return avgPrice * position * multiplier;
        }
    }
    
    return 0;
}

// 根据品种获取交易所
function getExchangeByProduct(product) {
    const exchangeCode = getExchangeCode(product);
    const exchangeMap = {
        '113': '上期所',
        '114': '大商所',
        '115': '郑商所',
        '220': '中金所',
        '142': '能源中心'
    };
    return exchangeMap[exchangeCode] || '未知';
}

// 通用图表配置
const COMMON_BAR_CHART_OPTIONS = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            display: false
        },
        tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.9)',
            titleColor: '#e6e6e6',
            bodyColor: '#c5cdd9',
            borderColor: '#3a4356',
            borderWidth: 1,
            padding: 12,
            callbacks: {
                label: function(context) {
                    let label = context.dataset.label || '';
                    if (label) {
                        label += ': ';
                    }
                    const value = context.parsed.y;
                    label += value >= 0 ? '+' + value.toLocaleString() : value.toLocaleString();
                    return label;
                }
            }
        }
    },
    scales: {
        x: {
            ticks: {
                color: '#8c99a6',
                font: { size: 12 }
            },
            grid: {
                color: '#2a2f3a'
            }
        },
        y: {
            ticks: {
                color: '#8c99a6',
                font: { size: 12 },
                callback: function(value) {
                    return value >= 0 ? '+' + value.toLocaleString() : value.toLocaleString();
                }
            },
            grid: {
                color: '#2a2f3a'
            }
        }
    }
};

// 导出全局变量
window.BASE_URL = BASE_URL;
window.isLocalhost = isLocalhost;
window.StorageAdapter = StorageAdapter;
window.CONFIG = CONFIG;
window.COLORS = COLORS;
window.formatDate = formatDate;
window.formatNumber = formatNumber;
window.formatGreek = formatGreek;
window.showStatus = showStatus;
window.formatDateStr = formatDateStr;
window.escapeHtml = escapeHtml;
window.formatDateForFile = formatDateForFile;
window.extractBaseContract = extractBaseContract;
window.getExchangeCode = getExchangeCode;
window.getOptionType = getOptionType;
window.extractStrikePrice = extractStrikePrice;
window.extractOptionPrefix = extractOptionPrefix;
window.calculateOptionProfit = calculateOptionProfit;
window.getExchangeByProduct = getExchangeByProduct;
window.COMMON_BAR_CHART_OPTIONS = COMMON_BAR_CHART_OPTIONS;

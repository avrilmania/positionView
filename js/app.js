
// ========== App.js（已弃用）==========
// 注意：此文件已弃用，功能已迁移到模块化文件中
// 请使用新的模块文件：
//   - js/utils.js：全局配置和存储适配器
//   - js/api.js：API 请求封装
//   - js/kline.js：K 线图功能
//   - js/trading-analysis.js：交易分析功能
//   - js/data-management.js：数据管理功能
//   - js/account.js：账户管理功能
//   - js/screenshot.js：截图功能
//   - js/main.js：入口文件

console.warn('[app.js] 此文件已弃用，请使用新的模块化文件');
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
        }
        
        function closeKlineModal() {
            const modal = document.getElementById('klineModal');
            modal.classList.remove('active');
        }
        
        function drawKlineChart(contract, data, fileDate) {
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
                    line: { color: '#ff3c3c', width: 1 },  // 空心棒体：边框颜色 RGB(255, 60, 60)
                    fillcolor: 'rgba(255, 60, 60, 0)'    // 透明填充，形成空心效果
                },
                decreasing: {
                    line: { color: '#00f0f0', width: 1 },  // 实心棒体：边框颜色 RGB(0, 240, 240)
                    fillcolor: '#00f0f0'                // 实心填充 RGB(0, 240, 240)
                },
                xaxis: 'x',
                yaxis: 'y'
            };

            // 找到文件日期对应的K线索引
            // 文件日期格式是 "2026.01.23"，需要转换为 "2026-01-23"
            const fileDateNormalized = fileDate.replace(/\./g, '-');
            let fileDateIndex = -1;

            // 尝试匹配日期
            for (let i = 0; i < data.dates.length; i++) {
                if (data.dates[i] === fileDateNormalized) {
                    fileDateIndex = i;
                    break;
                }
            }

            // 创建文件日期标注
            const shapes = [];
            const scatterData = {
                x: [],
                y: [],
                mode: 'markers',
                type: 'scatter',
                marker: {
                    color: '#faad14',
                    size: 10,
                    line: {
                        width: 0  // 确保marker没有边框
                    }
                },
                name: '',
                hoverinfo: 'skip',
                showlegend: false,
                line: {
                    width: 0  // 确保scatter trace没有线条
                }
            };

            if (fileDateIndex >= 0) {
                const fileDateX = data.dates[fileDateIndex];
                const price = data.close[fileDateIndex];
                const high = data.high[fileDateIndex];
                const low = data.low[fileDateIndex];

                // 添加圆点标记（使用scatter trace，不会有线段）
                scatterData.x.push(fileDateX);
                scatterData.y.push(low);
            }
            
            // 计算价格范围
            const allPrices = [...data.open, ...data.high, ...data.low, ...data.close];
            const minPrice = Math.min(...allPrices);
            const maxPrice = Math.max(...allPrices);
            const priceRange = maxPrice - minPrice;
            
            const layout = {
                title: {
                    text: `${contract} 日线K线图`,
                    font: {
                        color: '#e6e6e6',
                        size: 18
                    }
                },
                paper_bgcolor: '#0a0e14',
                plot_bgcolor: '#1a1f2e',
                font: {
                    color: '#8c99a6',
                    family: 'Microsoft YaHei'
                },
                xaxis: {
                    type: 'category',  // 使用分类类型，避免双休日出现空白间隔
                    title: {
                        text: '日期',
                        font: {
                            color: '#8c99a6'
                        }
                    },
                    showgrid: false,  // 不显示网格线
                    tickfont: {
                        color: '#8c99a6'
                    },
                    nticks: 6,  // 减少X轴刻度数量
                    rangeslider: {
                        visible: false
                    }
                },
                yaxis: {
                    title: {
                        text: '价格',
                        font: {
                            color: '#8c99a6'
                        }
                    },
                    showgrid: false,  // 不显示网格线
                    tickfont: {
                        color: '#8c99a6'
                    },
                    domain: [0.2, 1],
                    nticks: 8  // 减少Y轴刻度数量，只显示8个刻度
                },
                margin: {
                    l: 60,
                    r: 20,
                    t: 60,
                    b: 60
                },
                showlegend: false,
                shapes: shapes
            };
            
            const config = {
                responsive: true,
                displayModeBar: true,
                modeBarButtonsToRemove: ['lasso2d', 'select2d'],
                displaylogo: false
            };
            
            Plotly.newPlot(chartContainer, [trace, scatterData], layout, config);
            
            // 调整图表大小
            window.dispatchEvent(new Event('resize'));
        }

        document.addEventListener('DOMContentLoaded', function() {
            // ========== 标签页切换 ==========
            // 注意：当前只使用单个标签页，交易记录已整合到主页面

            // ========== 持仓与交易分析功能 ==========
            const positionTableContainer = document.getElementById('positionTableContainer');
            const tradeTableContainer = document.getElementById('tradeTableContainer');
            const positionTableBody = document.getElementById('positionTableBody');
            const tableSummary = document.getElementById('tableSummary');
            const filterSection = document.getElementById('filterSection');
            const exchangeFilter = document.getElementById('exchangeFilter');
            const contractFilter = document.getElementById('contractFilter');

            let allContracts = [];
            let tradeData = [];
            let allBaseContractsSet = new Set(); // 所有合约品种集合
            let realTimeData = {};
            let realTimeFileUploaded = false;
            let sensitivityFileUploaded = false;
            let tradeFileUploaded = false;
            let profitChart = null;
            let statisticsChart = null; // 统计图表
            let currentAccount = 'default'; // 当前选择的账户
            let selectedProducts = new Set(); // 选中的品种集合

            // 价格数据源: 'openctp'、'eastmoney' 或 'akshare'
            let priceDataSource = 'akshare';
            // 用于清除后端缓存的时间戳
            let priceCacheTimestamp = 0;

            // ========== 常量配置 ==========
            const BASE_URL = 'https://trading-position-api-223382-8-1341032598.sh.run.tcloudbase.com/api';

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

            const API_ENDPOINTS = {
                BASE: '/api',
                ACCOUNTS: '/accounts',
                LOGIN: '/login',
                VERIFY_TOKEN: '/verify_token',
                SAVE_CSV_FILES: (date) => `/save_csv_files/${date}`,
                LOAD_CSV_FILES: (date) => `/load_csv_files/${date}?account=${currentAccount}`,
                CHECK_CSV_FILES: (date) => `/check_csv_files/${date}`,
                LIST_SAVED_DATES: '/list_saved_dates',
                PRICE: (symbol) => `/price/${symbol}`,
                PRICE_AKSHARE: (symbol) => `/price_akshare/${symbol}`,
                OPTION_EXPIRY: (symbol) => `/option_expiry/${symbol}`,
                KLINE: (contract) => `/kline/${contract}`,
                EXCHANGE_PRODUCTS: '/exchange_products',
                EXCHANGE_PRODUCTS_REFRESH: '/exchange_products/refresh',
                OPTION_MULTIPLIERS: '/option_multipliers',
                UPLOAD_MARKET_IMAGE: (date) => `/upload_market_image/${date}`,
                GET_MARKET_IMAGES: (date, contract) => `/get_market_images/${date}/${contract}`,
                DELETE_MARKET_IMAGE: (date) => `/delete_market_image/${date}`,
                SAVE_MARKET_COMMENT: (date) => `/save_market_comment/${date}`,
                GET_MARKET_COMMENTS: (date) => `/get_market_comments/${date}`,
                SAVE_TRADING_PLAN: (date) => `/save_trading_plan/${date}`,
                GET_TRADING_PLANS: (date) => `/get_trading_plans/${date}`,
                DELETE_TRADING_PLAN: (date, id) => `/delete_trading_plan/${date}/${id}`,
                CLEAR_CACHE: '/clear_cache'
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

            async function apiRequest(endpoint, options = {}) {
                const { method = 'GET', body = null, showError = true, errorMessage = '' } = options;
                const url = `${API_ENDPOINTS.BASE}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
                const fetchOptions = {
                    method,
                    headers: { 'Content-Type': 'application/json' }
                };
                if (body) {
                    if (body instanceof FormData) {
                        delete fetchOptions.headers['Content-Type'];
                        fetchOptions.body = body;
                    } else {
                        fetchOptions.body = JSON.stringify(body);
                    }
                }
                try {
                    const response = await fetch(url, fetchOptions);
                    const result = await response.json();
                    if (!result.success) {
                        throw new Error(result.error || '请求失败');
                    }
                    return result;
                } catch (error) {
                    console.error(`API请求失败 [${endpoint}]:`, error);
                    if (showError) {
                        alert(`${errorMessage || '操作失败'}: ${error.message}`);
                    }
                    throw error;
                }
            }

            function addHoverEffect(element, options = {}) {
                const { scale = 1.1, shadowColor = 'rgba(0, 0, 0, 0.4)', shadowBlur = '12px', shadowSpread = '0px' } = options;
                if (!element) return;
                element.addEventListener('mouseover', () => {
                    element.style.transform = `scale(${scale})`;
                    element.style.boxShadow = `${shadowSpread} 4px ${shadowBlur} ${shadowColor}`;
                });
                element.addEventListener('mouseout', () => {
                    element.style.transform = 'scale(1)';
                    element.style.boxShadow = 'none';
                });
            }

            const COMMON_BAR_CHART_OPTIONS = {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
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
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)',
                            drawBorder: false
                        },
                        ticks: {
                            color: '#8c99a6',
                            callback: function(value) {
                                return value.toLocaleString('zh-CN', {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 0
                                });
                            }
                        }
                    },
                    x: {
                        grid: {
                            color: 'rgba(255, 255, 255, 0.1)',
                            drawBorder: false
                        },
                        ticks: {
                            color: '#8c99a6',
                            maxRotation: 45,
                            minRotation: 0
                        }
                    }
                }
            };
            
            // 存储上传文件的日期用于校验
            let uploadedDates = {
                file1: null,
                file2: null,
                file3: null
            };



            let directionSortState = 'none';
            let ratioSortState = 'none';

            let contractMultiplierData = {};
            let multipliersLoaded = false;
            let exchangeProductCache = null;

            async function loadContractMultiplierData() {
                if (multipliersLoaded) return;

                try {
                    const response = await fetch(`${BASE_URL}/option_multipliers`);
                    if (response.ok) {
                        const result = await response.json();
                        if (result.success && result.data) {
                            // 将品种ID转换为前缀格式
                            // 规则1: 郑商所品种分APC/APP，合并为AP
                            // 规则2: 其他品种如a_o, al_o，去掉_o转为a, al
                            const prefixMap = {};

                            Object.keys(result.data).forEach(varietyId => {
                                let prefix = '';

                                // 规则1: 郑商所品种 APC/APP -> AP, CFC/CFP -> CF 等
                                // 匹配最后一个是C或P的品种ID（如APC, APP, CFC, CFP）
                                const zjcePattern = /^([A-Z]+)([CP])$/.exec(varietyId);
                                if (zjcePattern) {
                                    prefix = zjcePattern[1]; // 提取前缀部分
                                }
                                // 规则2: 其他品种格式 a_o, al_o 等，去掉_o
                                else if (varietyId.endsWith('_o')) {
                                    prefix = varietyId.substring(0, varietyId.length - 2);
                                }
                                // 其他规则：去掉最后的C/P（备用）
                                else {
                                    prefix = varietyId.replace(/[CP]$/, '');
                                }

                                // 转换为大写
                                prefix = prefix.toUpperCase();
                                prefixMap[prefix] = result.data[varietyId];
                            });

                            contractMultiplierData = prefixMap;
                            multipliersLoaded = true;
                        }
                    }
                } catch (error) {
                    console.error('加载合约乘数数据失败:`, error);
                }
            }

            async function loadExchangeProductMap() {
                // 移除缓存检查，确保每次都从后端加载最新数据
                try {
                    // 添加时间戳防止缓存
                    const timestamp = new Date().getTime();
                    const response = await fetch(`${BASE_URL}/exchange_products?t=${timestamp}`, {
                        cache: 'no-cache'
                    });
                    if (response.ok) {
                        const result = await response.json();
                        if (result.success && result.data) {
                            exchangeProductCache = result.data;
                        }
                    }
                } catch (error) {
                    console.error('加载交易所品种映射失败:', error);
                }
            }

            // ========== 日历管理 ==========
            let currentCalendarDate = new Date();

            // ========== 账户管理 ==========
            async function loadAccounts() {
                try {
                    const response = await fetch(`${BASE_URL}/accounts`);
                    if (response.ok) {
                        const result = await response.json();
                        if (result.success && result.accounts) {
                            const accountSelect = document.getElementById('accountSelect');
                            accountSelect.innerHTML = '';

                            // 确保至少有默认账户选项
                            if (!result.accounts.includes('default')) {
                                const defaultOption = document.createElement('option');
                                defaultOption.value = 'default';
                                defaultOption.textContent = '默认账户';
                                if (currentAccount === 'default') {
                                    defaultOption.selected = true;
                                }
                                accountSelect.appendChild(defaultOption);
                            }

                            result.accounts.forEach(account => {
                                const option = document.createElement('option');
                                option.value = account;
                                option.textContent = account === 'default' ? '默认账户' : account;
                                if (account === currentAccount) {
                                    option.selected = true;
                                }
                                accountSelect.appendChild(option);
                            });

                            }
                    }
                } catch (error) {
                    console.error('加载账户列表失败:', error);
                }
            }

            function switchAccount(account) {
                currentAccount = account;
                // 清空当前数据
                allContracts = [];
                tradeData = [];
                realTimeData = {};
                realTimeFileUploaded = false;
                sensitivityFileUploaded = false;
                tradeFileUploaded = false;
                availableDates.clear();

                // 销毁图表实例
                if (typeof profitChart !== 'undefined' && profitChart !== null) {
                    profitChart.destroy();
                    profitChart = null;
                }

                // 销毁Delta图表实例
                if (typeof deltaChart !== 'undefined' && deltaChart !== null) {
                    deltaChart.destroy();
                    deltaChart = null;
                }

                
                // 隐藏导航按钮
                const prevBtn = document.getElementById('prevContractBtn');
                const nextBtn = document.getElementById('nextContractBtn');
                if (prevBtn) prevBtn.style.display = 'none';
                if (nextBtn) nextBtn.style.display = 'none';
                
                // 清空筛选器
                const exchangeFilter = document.getElementById('exchangeFilter');
                const contractFilter = document.getElementById('contractFilter');
                const productFilterContainer = document.getElementById('productFilterContainer');
                if (exchangeFilter) {
                    exchangeFilter.innerHTML = '<option value="">全部交易所</option>';
                    exchangeFilter.value = '';
                }
                if (contractFilter) {
                    contractFilter.innerHTML = '<option value="">全部品种</option>';
                    contractFilter.value = '';
                }
                // 隐藏品种筛选框
                if (productFilterContainer) {
                    productFilterContainer.style.display = 'none';
                }
                
                // 清空文件日期显示
                const fileDateEl = document.getElementById('fileDate');
                if (fileDateEl) fileDateEl.textContent = '';
                
                // 清空行情图片容器
                const marketImageContainer = document.getElementById('marketImageContainer');
                if (marketImageContainer) {
                    marketImageContainer.innerHTML = '';
                }
                
                // 隐藏行情图片区域
                const marketImageSection = document.getElementById('marketImageSection');
                if (marketImageSection) marketImageSection.style.display = 'none';
                
                // 清空行情简评
                const commentInput = document.getElementById('marketCommentInput');
                if (commentInput) {
                    commentInput.value = '';
                }
                
                // 清空持仓表格
                const positionTableBody = document.getElementById('positionTableBody');
                if (positionTableBody) {
                    positionTableBody.innerHTML = '';
                }
                const tableSummary = document.getElementById('tableSummary');
                if (tableSummary) {
                    tableSummary.innerHTML = '';
                }
                
                // 清空交易记录表格
                const tradeTableBody = document.getElementById('tradeTableBody');
                if (tradeTableBody) {
                    tradeTableBody.innerHTML = '<tr><td colspan="10" style="padding: 40px; text-align: center; color: #666;">请导入CSV文件以生成表格</td></tr>';
                }
                
                // 隐藏表格和图表区域，显示日历
                const calendarContainer = document.getElementById('calendarContainer');
                const filterSection = document.getElementById('filterSection');
                const chartSection = document.getElementById('chartSection');
                const positionTableContainer = document.getElementById('positionTableContainer');
                const tradeTableContainer = document.getElementById('tradeTableContainer');
                
                if (calendarContainer) calendarContainer.style.display = 'block';
                if (filterSection) filterSection.style.display = 'none';
                if (chartSection) chartSection.style.display = 'block';
                if (positionTableContainer) positionTableContainer.style.display = 'none';
                if (tradeTableContainer) tradeTableContainer.style.display = 'none';

                // 隐藏交易计划按钮
                window.showTradingPlanButton(false);

                // 重新加载日历数据
                const year = currentCalendarDate.getFullYear();
                const month = currentCalendarDate.getMonth() + 1;
                loadAvailableDates(year, month).then(() => {
                    renderCalendar();
                });
                
                // 保存到localStorage
                StorageAdapter.set('currentAccount', account);
            }

            async function addAccount() {
                const accountName = prompt('请输入新账户名称:');
                if (accountName && accountName.trim()) {
                    const name = accountName.trim();
                    
                    // 检查账户是否已存在
                    const accountSelect = document.getElementById('accountSelect');
                    const exists = Array.from(accountSelect.options).some(opt => opt.value === name);
                    
                    if (exists) {
                        alert('该账户已存在!');
                        return;
                    }
                    
                    // 添加新账户选项
                    const option = document.createElement('option');
                    option.value = name;
                    option.textContent = name;
                    accountSelect.appendChild(option);
                    accountSelect.value = name;
                    
                    // 切换到新账户
                    switchAccount(name);
                }
            }

            // 初始化账户相关事件
            document.getElementById('accountSelect').addEventListener('change', function(e) {
                switchAccount(e.target.value);
            });

            document.getElementById('addAccountBtn').addEventListener('click', function() {
                addAccount();
            });

            // 从localStorage恢复账户
            const savedAccount = StorageAdapter.get('currentAccount');
            if (savedAccount) {
                currentAccount = savedAccount;
            }

            // 加载账户列表并等待完成后初始化日历
            loadAccounts().then(() => {
                initCalendar();
            }).catch(error => {
                console.error('初始化账户失败:`, error);
                // 即使失败也初始化日历
                initCalendar();
            });

            // ========== 账户管理结束 ==========

            function extractDateFromFileName(fileName) {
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
            }

            // 检查日期是否一致
            function checkDateConsistency() {
                if (uploadedDates.file1 && uploadedDates.file2 && uploadedDates.file3) {
                    if (uploadedDates.file1 !== uploadedDates.file2 ||
                        uploadedDates.file1 !== uploadedDates.file3 ||
                        uploadedDates.file2 !== uploadedDates.file3) {
                        alert(`文件日期不一致，请重新上传所有文件。\n\n` +
                              `实时持仓日期: ${uploadedDates.file1}\n` +
                              `持仓敏感度日期: ${uploadedDates.file2}\n` +
                              `交易记录日期: ${uploadedDates.file3}`);
                        // 重置所有上传状态
                        resetAllUploads();
                        return false;
                    }
                    return true;
                }
                return null;
            }

            // 重置所有上传状态
            function resetAllUploads() {
                realTimeFileUploaded = false;
                sensitivityFileUploaded = false;
                tradeFileUploaded = false;
                uploadedDates.file1 = null;
                uploadedDates.file2 = null;
                uploadedDates.file3 = null;
                allContracts = [];
                tradeData = [];
                allBaseContractsSet.clear();
                realTimeData = {};

                // 重置UI状态
                filterSection.style.display = 'none';
                positionTableContainer.style.display = 'none';
                tradeTableContainer.style.display = 'none';
                document.getElementById('chartSection').style.display = 'none';
                document.getElementById('screenshotBtn').style.display = 'none';
                document.getElementById('marketImageSection').style.display = 'none';
                document.getElementById('prevContractBtn').style.display = 'none';
                document.getElementById('nextContractBtn').style.display = 'none';
            }

            // 绑定返回按钮
            const backBtn = document.getElementById('backBtn');
            if (backBtn) {
                backBtn.addEventListener('click', function() {
                    // 隐藏返回按钮和其他内容
                    backBtn.style.display = 'none';
                    filterSection.style.display = 'none';
                    positionTableContainer.style.display = 'none';
                    tradeTableContainer.style.display = 'none';
                    document.getElementById('chartSection').style.display = 'none';
                    document.getElementById('screenshotBtn').style.display = 'none';
                    document.getElementById('marketImageSection').style.display = 'none';
                    document.getElementById('prevContractBtn').style.display = 'none';
                    document.getElementById('nextContractBtn').style.display = 'none';
                    // 隐藏品种筛选框
                    document.getElementById('productFilterContainer').style.display = 'none';
                    // 隐藏统计图表
                    document.getElementById('statisticsChartContainer').style.display = 'none';
                    if (statisticsChart) {
                        statisticsChart.destroy();
                        statisticsChart = null;
                    }
                    // 隐藏Delta图表
                    document.getElementById('deltaChartContainer').style.display = 'none';
                    if (deltaChart) {
                        deltaChart.destroy();
                        deltaChart = null;
                    }
                    // 显示日历
                    document.getElementById('calendarContainer').style.display = 'block';
                    // 重新渲染日历
                    renderCalendar();
                    // 隐藏交易计划按钮
                    window.showTradingPlanButton(false);
                });
            }

            function readRealTimeCSV(file) {
                const reader = new FileReader();
                reader.onload = function(e) {
                    let csvData = e.target.result;
                    const rows = csvData.split('\n');
                    const headers = rows[0].split(',').map(h => h.trim());
                    const columnIndex = {};
                    headers.forEach((h, i) => columnIndex[h.trim()] = i);

                    realTimeData = {};
                    for (let i = 1; i < rows.length; i++) {
                        const row = rows[i].trim();
                        if (!row) continue;
                        const cells = row.split(',');
                        const code = cells[columnIndex['合约代码']]?.trim() || '';
                        realTimeData[code] = {
                            latestPrice: parseFloat(cells[columnIndex['最新价']] || 0) || 0,
                            avgPrice: parseFloat(cells[columnIndex['开仓均价']] || 0) || 0,
                            ratio: parseFloat(cells[columnIndex['比例']] || 0) || 0
                        };
                    }

                    // 提取并存储日期
                    const dateStr = extractDateFromFileName(file.name);
                    uploadedDates.file1 = dateStr;

                    realTimeFileUploaded = true;

                    // 检查日期一致性
                    checkDateConsistency();
                    checkAndUpdateUI();
                };
                const encoding = file.name.includes('sample_data') ? 'UTF-8' : 'GBK';
                reader.readAsText(file, encoding);
            }

            function checkAndUpdateUI() {
                // 检查是否所有文件都已上传
                if (realTimeFileUploaded && sensitivityFileUploaded && tradeFileUploaded) {
                    // 更新日期显示
                    const fileDateEl = document.getElementById('fileDate');
                    if (fileDateEl && uploadedDates.file1) {
                        fileDateEl.textContent = uploadedDates.file1;
                    }

                    // 加载交易所品种映射和合约乘数数据
                    loadExchangeProductMap();
                    loadContractMultiplierData();

                    updateExchangeAndContractFilter();
                    filterSection.style.display = 'flex';
                    // 显示返回按钮
                    document.getElementById('backBtn').style.display = 'flex';
                    // 显示持仓表格容器
                    positionTableContainer.style.display = 'block';
                    // 默认显示所有持仓
                    renderPositionTable();

                    // 显示交易记录
                    renderTradeTable(tradeData);
                    tradeTableContainer.style.display = 'block';
                }
            }

            // 提取基础合约代码（统一用于持仓和交易记录）
            function extractBaseContract(contractCode) {
                // 匹配带-C-或-P-的模式：MO2601-C-8000 -> MO2601, MO2601-P-8000 -> MO2601
                const dashCPattern = /(.+?)-[CP]-/.exec(contractCode);
                if (dashCPattern) {
                    return dashCPattern[1];
                }

                // 匹配C或P后跟数字的模式：br2602C12400 -> br2602, CF603C15600 -> CF603, AP603C10000 -> AP603
                const cpPattern = /^(.+?)C\d+$|^(.+?)P\d+$/.exec(contractCode);
                if (cpPattern) {
                    return cpPattern[1] || cpPattern[2];
                }

                // 如果没有匹配，返回原始代码
                return contractCode;
            }

            // 从合约代码提取数字用于排序
            function extractContractNumber(contractCode) {
                const match = contractCode.match(/\d+/);
                return match ? parseInt(match[0]) : 0;
            }

            // 添加排序事件监听
            function setupSortListeners() {
                const sortDirectionHeader = document.querySelector('[data-sort="direction"]');
                const sortRatioHeader = document.querySelector('[data-sort="ratio"]');

                if (sortDirectionHeader) {
                    sortDirectionHeader.addEventListener('click', function() {
                        const sortIndicator = document.getElementById('sortIndicator');
                        const ratioSortIndicator = document.getElementById('ratioSortIndicator');

                        if (directionSortState === 'none') {
                            directionSortState = 'buy';
                            if (sortIndicator) sortIndicator.textContent = '↑买';
                        } else if (directionSortState === 'buy') {
                            directionSortState = 'sell';
                            if (sortIndicator) sortIndicator.textContent = '↓卖';
                        } else {
                            directionSortState = 'none';
                            if (sortIndicator) sortIndicator.textContent = '';
                        }

                        ratioSortState = 'none';
                        if (ratioSortIndicator) ratioSortIndicator.textContent = '';

                        renderPositionTable(contractFilter.value);
                    });
                }

                if (sortRatioHeader) {
                    sortRatioHeader.addEventListener('click', function() {
                        const sortIndicator = document.getElementById('ratioSortIndicator');
                        const directionSortIndicator = document.getElementById('sortIndicator');

                        if (ratioSortState === 'none') {
                            ratioSortState = 'asc';
                            if (sortIndicator) sortIndicator.textContent = '↑';
                        } else if (ratioSortState === 'asc') {
                            ratioSortState = 'desc';
                            if (sortIndicator) sortIndicator.textContent = '↓';
                        } else {
                            ratioSortState = 'none';
                            if (sortIndicator) sortIndicator.textContent = '';
                        }

                        directionSortState = 'none';
                        if (directionSortIndicator) directionSortIndicator.textContent = '';

                        renderPositionTable(contractFilter.value);
                    });
                }
            }

            setupSortListeners();

            function parseSensitivityCSV(file) {
                if (!file && csvFileInput2.files.length > 0) file = csvFileInput2.files[0];
                if (!file) return;

                const reader = new FileReader();
                reader.onload = function(e) {
                    let csvData = e.target.result;
                    const rows = csvData.split('\n');
                    const headers = rows[0].split(',').map(h => h.trim());
                    const columnIndex = {};
                    headers.forEach((h, i) => columnIndex[h.trim()] = i);

                    allContracts = [];

                    for (let i = 1; i < rows.length; i++) {
                        const row = rows[i].trim();
                        if (!row) continue;
                        const cells = row.split(',');

                        const code = cells[columnIndex['合约代码']]?.trim() || '';
                        const baseContract = extractBaseContract(code);

                        let latestPrice = 0, avgPrice = 0, ratio = 0;
                        if (realTimeData[code]) {
                            latestPrice = realTimeData[code].latestPrice;
                            avgPrice = realTimeData[code].avgPrice;
                            ratio = realTimeData[code].ratio;
                        }

                        allContracts.push({
                            code: code,
                            baseContract: baseContract,
                            direction: cells[columnIndex['买卖']]?.trim() || '',
                            position: parseInt(cells[columnIndex['总持仓']] || 0) || 0,
                            latestPrice: latestPrice,
                            avgPrice: avgPrice,
                            floatingPnl: parseFloat(cells[columnIndex['浮动盈亏']] || 0) || 0,
                            ratio: ratio,
                            optionValue: parseFloat(cells[columnIndex['期权市值']] || 0) || 0,
                            margin: parseFloat(cells[columnIndex['占用保证金']] || 0) || 0,
                            dollarDelta: parseFloat(cells[columnIndex['$Delta']] || 0) || 0,
                            delta: parseFloat(cells[columnIndex['Delta']] || 0) || 0,
                            gamma: parseFloat(cells[columnIndex['Gamma']] || 0) || 0
                        });

                        allBaseContractsSet.add(baseContract);
                    }

                    // 提取并存储日期
                    const dateStr = extractDateFromFileName(file.name);
                    uploadedDates.file2 = dateStr;

                    sensitivityFileUploaded = true;

                    // 检查日期一致性
                    checkDateConsistency();
                    checkAndUpdateUI();
                };
                const encoding = file.name.includes('sample_data') ? 'UTF-8' : 'GBK';
                reader.readAsText(file, encoding);
            }

            function readTradeCSV(file) {
                const reader = new FileReader();
                reader.onload = (e) => parseTradeCSV(e.target.result, file);
                reader.onerror = () => alert('文件读取失败');
                reader.readAsText(file, 'GBK');
            }

            function parseTradeCSV(csvText, file) {
                const lines = csvText.split('\n');
                const requiredColumns = ['合约代码', '买卖', '开平', '报单价格', '报单数量', '成交均价', '成交数量', '成交时间', '手续费', '平仓盈亏(逐笔)'];
                const firstLine = lines[0].trim();
                const columns = parseCSVLine(firstLine);
                const columnIndices = {};

                columns.forEach((col, i) => {
                    if (requiredColumns.includes(col.trim())) {
                        const map = { '合约代码': 'contractCode', '买卖': 'buySell', '开平': 'openClose', '报单价格': 'orderPrice', '报单数量': 'orderQuantity', '成交均价': 'avgPrice', '成交数量': 'filledQuantity', '成交时间': 'tradeTime', '手续费': 'fee', '平仓盈亏(逐笔)': 'profitLoss' };
                        columnIndices[map[col.trim()]] = i;
                    }
                });

                tradeData = [];
                for (let i = 1; i < lines.length; i++) {
                    const line = lines[i].trim();
                    if (!line) continue;
                    const cols = parseCSVLine(line);
                    const trade = {
                        contractCode: columnIndices.contractCode !== undefined ? (cols[columnIndices.contractCode] || '').trim() : '',
                        buySell: columnIndices.buySell !== undefined ? (cols[columnIndices.buySell] || '').trim() : '',
                        openClose: columnIndices.openClose !== undefined ? (cols[columnIndices.openClose] || '').trim() : '',
                        orderPrice: columnIndices.orderPrice !== undefined ? (cols[columnIndices.orderPrice] || '').trim() : '',
                        orderQuantity: columnIndices.orderQuantity !== undefined ? (cols[columnIndices.orderQuantity] || '').trim() : '',
                        avgPrice: columnIndices.avgPrice !== undefined ? (cols[columnIndices.avgPrice] || '').trim() : '',
                        filledQuantity: columnIndices.filledQuantity !== undefined ? (cols[columnIndices.filledQuantity] || '').trim() : '',
                        tradeTime: columnIndices.tradeTime !== undefined ? (cols[columnIndices.tradeTime] || '').trim() : '',
                        fee: columnIndices.fee !== undefined ? (cols[columnIndices.fee] || '').trim() : '',
                        profitLoss: columnIndices.profitLoss !== undefined ? (cols[columnIndices.profitLoss] || '').trim() : ''
                    };
                    if (trade.contractCode) {
                        tradeData.push(trade);
                        allBaseContractsSet.add(extractBaseContract(trade.contractCode));
                    }
                }

                // 提取并存储日期
                const dateStr = extractDateFromFileName(file.name);
                uploadedDates.file3 = dateStr;

                tradeFileUploaded = true;

                // 检查日期一致性
                checkDateConsistency();
                checkAndUpdateUI();
            }

            function renderPositionTable(filterContract = '') {
                positionTableBody.innerHTML = '';

                // 检查是否是"全部品种"状态
                const isAllProducts = document.getElementById('contractFilter').value === '';

                // 根据筛选条件过滤数据
                let filteredContracts = allContracts.filter(contract => {
                    if (filterContract) {
                        // 选择了单个品种：只显示该品种的持仓
                        return contract.baseContract === filterContract;
                    } else {
                        // 全部品种：只显示选中品种的持仓
                        return selectedProducts.has(contract.baseContract);
                    }
                });

                // 根据排序状态排序
                let sortedContracts = [...filteredContracts];
                if (directionSortState !== 'none') {
                    sortedContracts.sort((a, b) => {
                        // 先按买卖方向排序
                        const directionA = a.direction === '买' ? 0 : 1;
                        const directionB = b.direction === '买' ? 0 : 1;

                        if (directionSortState === 'buy') {
                            if (directionA !== directionB) return directionA - directionB;
                        } else if (directionSortState === 'sell') {
                            if (directionA !== directionB) return directionB - directionA;
                        }

                        // 相同方向时，按合约代码中的数字排序
                        const numA = extractContractNumber(a.code);
                        const numB = extractContractNumber(b.code);
                        return numA - numB;
                    });
                } else if (ratioSortState !== 'none') {
                    sortedContracts.sort((a, b) => {
                        // 按比例排序
                        if (ratioSortState === 'asc') {
                            return a.ratio - b.ratio;
                        } else {
                            return b.ratio - a.ratio;
                        }
                    });
                }

                    // 使用已排序的数据

                // 计算汇总
                let totalFloatingPnl = 0;
                let totalOptionValue = 0;
                let totalMargin = 0;
                let totalDollarDelta = 0;
                let totalDelta = 0;
                let totalGamma = 0;

                // 生成表格行（只在非"全部品种"状态下显示）
                if (!isAllProducts) {
                    sortedContracts.forEach(contract => {
                        totalFloatingPnl += contract.floatingPnl;
                        totalOptionValue += contract.optionValue;
                        totalMargin += contract.margin;
                        totalDollarDelta += contract.dollarDelta;
                        totalDelta += contract.delta;
                        totalGamma += contract.gamma;

                        const floatingPnlClass = contract.floatingPnl >= 0 ? 'positive' : 'negative';
                        const optionValueClass = contract.optionValue >= 0 ? 'positive' : 'negative';
                        const dollarDeltaClass = contract.dollarDelta >= 0 ? 'positive' : 'negative';
                        const deltaClass = contract.delta >= 0 ? 'positive' : 'negative';
                        const gammaClass = contract.gamma >= 0 ? 'positive' : 'negative';
                        const directionClass = contract.direction === '买' ? 'buy' : 'sell';
                        const ratioClass = contract.ratio >= 0 ? 'positive' : 'negative';

                        const formatNumber = (num) => isNaN(num) ? '0' : num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                        const formatGreek = (num) => isNaN(num) ? '0' : num.toLocaleString('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

                        positionTableBody.innerHTML += `
                        <tr>
                            <td class="contract-code">${contract.code}</td>
                            <td class="${directionClass}">${contract.direction}</td>
                            <td>${contract.position}</td>
                            <td>${formatNumber(contract.latestPrice)}</td>
                            <td>${formatNumber(contract.avgPrice)}</td>
                            <td class="${floatingPnlClass}">${formatNumber(contract.floatingPnl)}</td>
                            <td class="${ratioClass}">${contract.ratio.toFixed(2)}%</td>
                            <td class="${optionValueClass}">${formatNumber(contract.optionValue)}</td>
                            <td>${formatNumber(contract.margin)}</td>
                            <td class="${dollarDeltaClass}">${formatNumber(contract.dollarDelta)}</td>
                            <td class="${deltaClass}">${formatGreek(contract.delta)}</td>
                            <td class="${gammaClass}">${formatGreek(contract.gamma)}</td>
                        </tr>
                    `;
                });
            } else {
                // "全部品种"状态下：只计算汇总，不显示表格行
                sortedContracts.forEach(contract => {
                    totalFloatingPnl += contract.floatingPnl;
                    totalOptionValue += contract.optionValue;
                    totalMargin += contract.margin;
                    totalDollarDelta += contract.dollarDelta;
                    totalDelta += contract.delta;
                    totalGamma += contract.gamma;
                });
            }

                // 更新汇总信息
                const totalProfitClass = totalFloatingPnl >= 0 ? 'total-positive' : 'total-negative';

                tableSummary.innerHTML = `
                    <div>
                        <span>浮动盈亏: </span>
                        <span class="total-profit ${totalProfitClass}">${totalFloatingPnl.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>期权市值: </span>
                        <span>${totalOptionValue.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>占用保证金: </span>
                        <span>${totalMargin.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>$Delta: </span>
                        <span class="${totalDollarDelta >= 0 ? 'positive' : 'negative'}">${totalDollarDelta.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>Delta: </span>
                        <span class="${totalDelta >= 0 ? 'positive' : 'negative'}">${totalDelta.toLocaleString('zh-CN', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</span>
                    </div>
                    <div>
                        <span>Gamma: </span>
                        <span class="${totalGamma >= 0 ? 'positive' : 'negative'}">${totalGamma.toLocaleString('zh-CN', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</span>
                    </div>
                `;
            }

            function calculateOptionProfit(contractType, direction, position, strikePrice, openPrice, currentPrice, optionPrefix) {
                let multiplier = 1;
                if (optionPrefix && contractMultiplierData[optionPrefix]) {
                    multiplier = contractMultiplierData[optionPrefix];
                } else if (optionPrefix) {
                    console.warn(`合约前缀 "${optionPrefix}" 未找到乘数，使用默认值1。可用前缀:`, Object.keys(contractMultiplierData));
                }

                let intrinsicValue = 0;
                if (contractType === 'call' || contractType === 'Call') {
                    // 看涨期权内在价值 = max(0, 当前价格 - 行权价)
                    intrinsicValue = Math.max(0, currentPrice - strikePrice);
                } else if (contractType === 'put' || contractType === 'Put') {
                    // 看跌期权内在价值 = max(0, 行权价 - 当前价格)
                    intrinsicValue = Math.max(0, strikePrice - currentPrice);
                }

                // 期权到期盈亏 = (内在价值 - 开仓价) * 持仓量 * 合约乘数
                // 注意：position 始终为正数，需要根据买卖方向调整符号
                // - 买（多头）：盈亏 = 内在价值 - 开仓价
                // - 卖（空头）：盈亏 = 开仓价 - 内在价值
                let profit = 0;
                if (direction === '买') {
                    profit = (intrinsicValue - openPrice) * position * multiplier;
                } else if (direction === '卖' || direction === '    卖') {
                    profit = (openPrice - intrinsicValue) * position * multiplier;
                }
                return profit;
            }

            function extractStrikePrice(contractCode) {
                const dashPattern = /-[CP]-(\d+)/.exec(contractCode);
                if (dashPattern) return parseFloat(dashPattern[1]);
                const cpPattern = /[CP](\d+)$/.exec(contractCode);
                if (cpPattern) return parseFloat(cpPattern[1]);
                return null;
            }

            function getOptionType(contractCode) {
                if (contractCode.includes('-C-') || contractCode.includes('Call')) return 'call';
                if (contractCode.includes('-P-') || contractCode.includes('Put')) return 'put';
                if (/[CP]\d+$/.test(contractCode)) {
                    const match = contractCode.match(/[CP]\d+$/);
                    if (match && match[0].startsWith('C')) return 'call';
                    if (match && match[0].startsWith('P')) return 'put';
                }
                return null;
            }

            async function generateProfitChart(filterContract) {
                const filteredContracts = allContracts.filter(c => c.baseContract === filterContract);
                if (filteredContracts.length === 0) return;

                document.getElementById('chartSection').style.display = 'block';

                let strikePrices = [];
                filteredContracts.forEach(c => {
                    const sp = extractStrikePrice(c.code);
                    if (sp) strikePrices.push(sp);
                });

                // 如果没有期权行权价,使用期货均价的±10%范围
                if (strikePrices.length === 0) {
                    const avgPrices = filteredContracts.map(c => c.avgPrice).filter(p => p > 0);
                    if (avgPrices.length > 0) {
                        const basePrice = avgPrices[0]; // 使用第一个合约的均价
                        let minPrice = basePrice * 0.9;
                        let maxPrice = basePrice * 1.1;
                        await drawProfitChart(filteredContracts, minPrice, maxPrice);
                    }
                    return;
                }

                // 收集所有合约的价格点：包括期权行权价和期货开仓价
                const allPricePoints = [...strikePrices];
                filteredContracts.forEach(c => {
                    // 如果不是期权（即期货），添加其开仓价
                    const optType = getOptionType(c.code);
                    if (!optType && c.avgPrice > 0) {
                        allPricePoints.push(c.avgPrice);
                    }
                });

                // 计算价格范围：使用所有价格点的最小和最大值，确保范围足够宽
                let minPrice = Math.min(...allPricePoints) * 0.85;  // 扩大范围到85%
                let maxPrice = Math.max(...allPricePoints) * 1.15;  // 扩大范围到115%

                await drawProfitChart(filteredContracts, minPrice, maxPrice);
            }

            async function drawProfitChart(contracts, minPrice, maxPrice) {
                // 更新到期日信息（等待完成）
                await updateExpiryInfo(contracts);

                const steps = 200;
                const pricePoints = [];
                const profitPoints = [];

                const strikePrices = [];
                contracts.forEach(c => {
                    const sp = extractStrikePrice(c.code);
                    if (sp && !strikePrices.includes(sp)) strikePrices.push(sp);
                });

                // 将行权价排序，并添加边界值
                // 关键价格点按顺序：minPrice -> 行权价1 -> 行权价2 -> ... -> maxPrice
                const criticalPrices = [minPrice, ...strikePrices, maxPrice].sort((a, b) => a - b);

                for (let i = 0; i < criticalPrices.length - 1; i++) {
                    const segmentStart = criticalPrices[i];
                    const segmentEnd = criticalPrices[i + 1];
                    const segmentSteps = Math.max(5, Math.floor(steps / (criticalPrices.length - 1)));

                    for (let j = 0; j < segmentSteps; j++) {
                        const price = segmentStart + (segmentEnd - segmentStart) * (j / segmentSteps);
                        pricePoints.push(price.toFixed(2));

                        let totalProfit = 0;
                        contracts.forEach(c => {
                            const optType = getOptionType(c.code);
                            const sp = extractStrikePrice(c.code);
                            const prefix = extractOptionPrefix(c.code);

                            if (optType && sp) {
                                // 期权盈亏计算
                                totalProfit += calculateOptionProfit(optType, c.direction, c.position, sp, c.avgPrice, price, prefix);
                            } else if (!optType) {
                                // 期货盈亏计算
                                const multiplier = c.multiplier || 1;
                                let futuresProfit = 0;
                                if (c.direction === '买') {
                                    // 多头：价格上涨盈利
                                    futuresProfit = (price - c.avgPrice) * c.position * multiplier;
                                } else if (c.direction === '卖' || c.direction === '    卖') {
                                    // 空头：价格下跌盈利
                                    futuresProfit = (c.avgPrice - price) * c.position * multiplier;
                                }
                                totalProfit += futuresProfit;
                            }
                        });
                        profitPoints.push(totalProfit);
                    }
                }

                const lastPrice = maxPrice;
                pricePoints.push(lastPrice.toFixed(2));
                let lastProfit = 0;
                contracts.forEach(c => {
                    const optType = getOptionType(c.code);
                    const sp = extractStrikePrice(c.code);
                    const prefix = extractOptionPrefix(c.code);
                    if (optType && sp) {
                        // 期权盈亏计算
                        lastProfit += calculateOptionProfit(optType, c.direction, c.position, sp, c.avgPrice, lastPrice, prefix);
                    } else if (!optType) {
                        // 期货盈亏计算
                        const multiplier = c.multiplier || 1;
                        let futuresProfit = 0;
                        if (c.direction === '买') {
                            // 多头：价格上涨盈利
                            futuresProfit = (lastPrice - c.avgPrice) * c.position * multiplier;
                        } else if (c.direction === '卖' || c.direction === '    卖') {
                            // 空头：价格下跌盈利
                            futuresProfit = (c.avgPrice - lastPrice) * c.position * multiplier;
                        }
                        lastProfit += futuresProfit;
                    }
                });
                profitPoints.push(lastProfit);

                await updateChartWithChartJS(pricePoints, profitPoints);
            }

            // 更新到期日信息
            async function updateExpiryInfo(contracts) {
                const expiryInfoEl = document.getElementById('expiryInfo');
                if (!expiryInfoEl) {
                    console.warn('未找到 expiryInfo 元素');
                    return;
                }

                // 查找所有期权合约的到期日
                // 优化策略：只对每个品种的第一个合约调用API，而不是对每个期权合约都调用
                const optionBaseContracts = new Set(); // 存储期权品种
                const expiryDateMap = new Map(); // 映射：品种 -> 到期日

                // 第一步：收集所有期权品种（基础合约）
                for (const contract of contracts) {
                    const optionType = getOptionType(contract.code);
                    if (optionType) {
                        optionBaseContracts.add(contract.baseContract);
                    }
                }

                // 第二步：为每个品种只获取一次到期日
                for (const baseContract of optionBaseContracts) {
                    // 找到该品种下的第一个期权合约
                    const firstOptionContract = contracts.find(c => c.baseContract === baseContract && getOptionType(c.code));
                    if (firstOptionContract) {
                        try {
                            const expiryDate = await getOptionExpiryDate(firstOptionContract.code);
                            if (expiryDate) {
                                expiryDateMap.set(baseContract, expiryDate);
                            } else {
                                console.warn(`品种 ${baseContract} 未获取到到期日`);
                            }
                        } catch (e) {
                            console.error(`品种 ${baseContract} 获取到期日失败:`, e);
                        }
                    }
                }

                if (expiryDateMap.size === 0) {
                    console.warn('没有获取到任何到期日，清空显示');
                    expiryInfoEl.textContent = '';
                    return;
                }

                // 计算剩余天数（基于上传文件日期）
                const fileDate = uploadedDates.file1;
                let remainingDaysText = '';

                if (fileDate) {
                    const fileDateObj = new Date(fileDate.replace(/\./g, '-'));
                    const expiryDateArr = Array.from(expiryDateMap.values()).sort();

                    const remainingDaysInfo = expiryDateArr.map(expiry => {
                        const expiryDateObj = new Date(expiry);
                        const diffTime = expiryDateObj - fileDateObj;
                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                        return `${expiry} (剩余${diffDays}天)`;
                    }).join(', ');

                    remainingDaysText = ` 到期日: ${remainingDaysInfo}`;
                } else {
                    console.warn('没有文件日期，只显示到期日');
                    remainingDaysText = ` 到期日: ${Array.from(expiryDateMap.values()).sort().join(', ')}`;
                }

                expiryInfoEl.textContent = remainingDaysText;
            }

            // 获取期权合约到期日
            async function getOptionExpiryDate(symbol) {
                try {
                    const response = await fetch(`${BASE_URL}/option_expiry/${symbol}`);
                    const result = await response.json();
                    if (result.success) {
                        return result.expiry_date;
                    } else {
                        console.warn(`获取 ${symbol} 到期日失败:`, result.error);
                        return null;
                    }
                } catch (error) {
                    console.error(`获取 ${symbol} 到期日出错:`, error);
                    return null;
                }
            }

            // 获取期货收盘价
            async function getFuturesClosingPrice(baseContract) {
                // 直接使用baseContract作为期货合约代码
                // baseContract就是筛选下拉表选择的合约名称,例如: I22, L22, AG602等
                if (!baseContract) return null;

                // 检查是否在收盘后实时数据时段（15:00-17:00）
                // 如果在这个时段，不使用手动输入的价格，强制使用实时数据
                const now = new Date();
                const currentHour = now.getHours();
                const isAfternoonTradingTime = (15 <= currentHour && currentHour < 17);

                if (!isAfternoonTradingTime) {
                    // 非实时数据时段，检查是否有手动输入的价格
                    if (manualFuturesPrices[baseContract] !== undefined) {
                        return manualFuturesPrices[baseContract];
                    }
                }

                // 特殊处理: MO开头的合约转换为IM
                let queryCode = baseContract;
                if (baseContract.toUpperCase().startsWith('MO')) {
                    queryCode = 'IM' + baseContract.substring(2);
                    }

                // 查找该品种的持仓合约,提取期货代码部分
                const matchingContracts = allContracts.filter(c => c.baseContract === baseContract);
                if (matchingContracts.length > 0) {
                    const contractCode = matchingContracts[0].code;

                    // 提取期货部分: AG602-C-7200 -> AG602, I602C7100 -> I602
                    let match = contractCode.match(/^[A-Z]+\d+/);
                    if (match) {
                        let futuresCode = match[0];
                        // 特殊处理MO合约
                        if (futuresCode.toUpperCase().startsWith('MO')) {
                            futuresCode = 'IM' + futuresCode.substring(2);
                            }
                        // 在非实时数据时段，先检查该期货代码是否有手动输入
                        if (!isAfternoonTradingTime) {
                            if (manualFuturesPrices[futuresCode] !== undefined) {
                                return manualFuturesPrices[futuresCode];
                            }
                        }

                        // 根据数据源选择获取价格的方式
                        if (priceDataSource === 'openctp') {
                            // 优先使用本地服务
                            const localPrice = await getLocalPrice(futuresCode);
                            if (localPrice !== null) {
                                return localPrice;
                            }
                            // 降级到东方财富
                            const eastmoneyPrice = await getEastmoneyPrice(futuresCode);
                            return eastmoneyPrice;
                        } else if (priceDataSource === 'akshare') {
                            // 专门使用 akshare 接口
                            const aksharePrice = await getAksharePrice(futuresCode);
                            if (aksharePrice !== null) {
                                return aksharePrice;
                            }
                            // 降级到东方财富
                            const eastmoneyPrice = await getEastmoneyPrice(futuresCode);
                            return eastmoneyPrice;
                        } else {
                            // eastmoney 数据源
                            const eastmoneyPrice = await getEastmoneyPrice(futuresCode);
                            return eastmoneyPrice;
                        }
                    }
                }


                // 如果找不到持仓合约,尝试直接使用queryCode
                // 根据数据源选择获取价格的方式
                if (priceDataSource === 'openctp') {
                    // 优先使用本地服务（openctp）
                    const localPrice = await getLocalPrice(queryCode);
                    if (localPrice !== null) {
                        return localPrice;
                    }
                    // 降级到东方财富
                    const eastmoneyPrice = await getEastmoneyPrice(queryCode);
                    return eastmoneyPrice;
                } else if (priceDataSource === 'akshare') {
                    // 专门使用 akshare 接口
                    const aksharePrice = await getAksharePrice(queryCode);
                    if (aksharePrice !== null) {
                        return aksharePrice;
                    }
                    // 降级到东方财富
                    const eastmoneyPrice = await getEastmoneyPrice(queryCode);
                    return eastmoneyPrice;
                } else {
                    // eastmoney 数据源
                    const eastmoneyPrice = await getEastmoneyPrice(queryCode);
                    return eastmoneyPrice;
                }
            }

            // 从本地 Python 服务获取价格 (akshare)
            async function getLocalPrice(symbol) {
                const symbolUpper = symbol.toUpperCase();
                try {
                    // 添加时间戳和日期参数防止使用浏览器缓存
                    const dateParam = uploadedDates.file1 ? `&date=${uploadedDates.file1}` : '';
                    const url = `/api/price/${symbolUpper}?t=${priceCacheTimestamp}${dateParam}`;
                    const response = await fetch(url);

                    if (!response.ok) {
                        console.warn('本地服务 - 请求失败:', response.status);
                        return null;
                    }

                    const data = await response.json();
                    if (data.success && data.price !== undefined) {
                        return data.price;
                    } else {
                        console.warn('本地服务 - 返回错误:', data.error);
                        return null;
                    }
                } catch (e) {
                    console.error('本地服务 - 请求失败:', e);
                    return null;
                }
            }

            // 从本地 Python 服务的 akshare 专用接口获取价格
            async function getAksharePrice(symbol) {
                const symbolUpper = symbol.toUpperCase();
                try {
                    // 添加日期参数
                    const dateParam = uploadedDates.file1 ? `?date=${uploadedDates.file1}` : '';
                    const url = `/api/price_akshare/${symbolUpper}${dateParam}`;
                    const response = await fetch(url);

                    if (!response.ok) {
                        console.warn('akshare服务 - 请求失败:', response.status);
                        return null;
                    }

                    const data = await response.json();
                    if (data.success && data.price !== undefined) {
                        return data.price;
                    } else {
                        console.warn('akshare服务 - 返回错误:', data.error);
                        return null;
                    }
                } catch (e) {
                    console.error('akshare服务 - 请求失败:', e);
                    return null;
                }
            }

            // 获取期权合约到期日
            async function getOptionExpiryDate(contractCode) {
                try {
                    const url = `/api/option_expiry/${contractCode}`;
                    const response = await fetch(url);

                    if (!response.ok) {
                        console.warn('获取到期日失败:', response.status);
                        return null;
                    }

                    const data = await response.json();
                    if (data.success && data.expiry_date) {
                        return data.expiry_date;
                    }
                } catch (e) {
                    console.error('获取到期日失败:', e);
                }
                return null;
            }

            // 从东方财富获取价格
            function getEastmoneyPrice(symbol) {
                return new Promise((resolve) => {
                    const symbolUpper = symbol.toUpperCase();
                    const exchange = getExchangeCode(symbolUpper);

                    // 检查是否需要除以10的特殊品种
                    function needsDivideByTen(symbol) {
                        const code = symbol.substring(0, 1).toUpperCase();
                        const code2 = symbol.substring(0, 2).toUpperCase();
                        return code === 'I' || code2 === 'JM';
                    }

                    // 检查是否需要除以100的品种
                    function needsDivideByHundred(symbol) {
                        const code2 = symbol.substring(0, 2).toUpperCase();
                        return code2 === 'AU';
                    }

                    // 定义所有交易所代码列表
                    const exchanges = exchange ? [exchange] : ['113', '114', '115', '220', '142'];

                    // 轮流尝试各个交易所
                    let currentIndex = 0;

                    function tryNextExchange() {
                        if (currentIndex >= exchanges.length) {
                            console.warn('东方财富 - 所有交易所都尝试失败:', symbolUpper);
                            // 检查是否已有手动输入
                            if (manualFuturesPrices[symbolUpper] !== undefined) {
                                resolve(manualFuturesPrices[symbolUpper]);
                                return;
                            }
                            // 检查弹窗是否已经显示,避免重复弹窗
                            if (document.getElementById('futuresPricePopup').style.display === 'flex') {
                                resolve(null);
                                return;
                            }
                            // 显示手动输入弹窗
                            document.getElementById('manualFuturesCode').value = symbolUpper;
                            document.getElementById('manualFuturesPrice').value = '';
                            document.getElementById('futuresPricePopup').style.display = 'flex';
                            resolve(null);
                            return;
                        }

                        const currentExchange = exchanges[currentIndex];
                        const callbackName = 'eastmoney_callback_' + Date.now();
                        const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${currentExchange}.${symbolUpper}&fields=f43,f60&invt=2&cb=${callbackName}`;

                        window[callbackName] = function(data) {
                            delete window[callbackName];
                            const script = document.getElementById('eastmoneyScript');
                            if (script) script.remove();

                            try {
                                if (data && data.data) {
                                    let close = data.data.f43 || data.data.f60 || 0;
                                    if (close > 0) {
                                        // 特殊品种处理: I, JM需要除以10
                                        if (needsDivideByTen(symbolUpper)) {
                                            close = close / 10;
                                            }
                                        // 特殊品种处理: AU需要除以100
                                        if (needsDivideByHundred(symbolUpper)) {
                                            close = close / 100;
                                            }
                                        resolve(close);
                                        return;
                                    }
                                }
                                // 数据为空,尝试下一个交易所
                                console.warn('东方财富 - 数据为空,尝试下一个交易所');
                                currentIndex++;
                                tryNextExchange();
                            } catch (e) {
                                console.error('东方财富 - 解析期货价格失败:', e);
                                currentIndex++;
                                tryNextExchange();
                            }
                        };

                        const script = document.createElement('script');
                        script.id = 'eastmoneyScript';
                        script.src = url;
                        script.onerror = () => {
                            script?.remove();
                            console.warn('东方财富 - 网络请求失败,尝试下一个交易所');
                            currentIndex++;
                            tryNextExchange();
                        };
                        document.head.appendChild(script);

                        // 5秒超时
                        setTimeout(() => {
                            const s = document.getElementById('eastmoneyScript');
                            if (s) {
                                s.remove();
                                console.warn('东方财富 - 请求超时,尝试下一个交易所');
                                currentIndex++;
                                tryNextExchange();
                            }
                        }, 5000);
                    }

                    tryNextExchange();
                });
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

            async function updateChartWithChartJS(pricePoints, profitPoints) {
                // 销毁旧图表
                if (profitChart) {
                    profitChart.destroy();
                    profitChart = null;
                }

                // 清除Canvas内容，确保干净的状态
                const canvas = document.getElementById('profitChart');
                if (canvas) {
                    const ctx = canvas.getContext('2d');
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                }

                const ctx = canvas.getContext('2d');
                const maxProfit = Math.max(...profitPoints);
                const minProfit = Math.min(...profitPoints);

                const coloredFillPlugin = {
                    id: 'coloredFill',
                    beforeDraw: (chart) => {
                        const {ctx, chartArea, scales} = chart;
                        if (!chartArea) return;

                        const yScale = scales.y;
                        const xScale = scales.x;
                        const zeroY = yScale.getPixelForValue(0);

                        ctx.save();

                        // 绘制盈亏平衡点（利润为0的价格点）
                        let breakEvenIndices = [];
                        for (let i = 0; i < profitPoints.length - 1; i++) {
                            if ((profitPoints[i] <= 0 && profitPoints[i + 1] >= 0) ||
                                (profitPoints[i] >= 0 && profitPoints[i + 1] <= 0)) {
                                // 找到盈亏平衡的区间
                                const p1 = parseFloat(pricePoints[i]);
                                const p2 = parseFloat(pricePoints[i + 1]);
                                const v1 = profitPoints[i];
                                const v2 = profitPoints[i + 1];

                                // 使用线性插值找到精确的盈亏平衡点
                                const ratio = (0 - v1) / (v2 - v1);
                                const breakEvenPrice = p1 + (p2 - p1) * ratio;

                                // 找到对应的X坐标
                                const x = xScale.getPixelForValue(i + ratio);

                                ctx.beginPath();
                                ctx.setLineDash([5, 5]);
                                ctx.strokeStyle = 'rgba(200, 200, 200, 0.5)';
                                ctx.lineWidth = 2;
                                ctx.moveTo(x, chartArea.top);
                                ctx.lineTo(x, chartArea.bottom);
                                ctx.stroke();

                                // 绘制盈亏平衡点标签（只显示数字）
                                ctx.fillStyle = 'rgba(200, 200, 200, 0.7)';
                                ctx.font = '12px Arial';
                                ctx.textAlign = 'left';
                                ctx.fillText(breakEvenPrice.toFixed(2), x + 5, chartArea.top + 15);

                                breakEvenIndices.push({ price: breakEvenPrice, x: x });
                            }
                        }

                        // 绘制期货收盘价虚线
                        const baseContract = contractFilter.value;
                        if (baseContract && chart.options.futuresPrice) {
                            const futuresPrice = chart.options.futuresPrice;
                            const priceX = pricePoints.findIndex(p => parseFloat(p) >= futuresPrice);

                            if (priceX !== -1) {
                                const x = xScale.getPixelForValue(priceX);
                                const y = zeroY;

                                ctx.beginPath();
                                ctx.setLineDash([5, 5]);
                                ctx.strokeStyle = '#ff9800';
                                ctx.lineWidth = 2;
                                ctx.moveTo(x, chartArea.top);
                                ctx.lineTo(x, chartArea.bottom);
                                ctx.stroke();

                                // 绘制价格标签（只显示数字）
                                ctx.fillStyle = '#ff9800';
                                ctx.font = '12px Arial';
                                ctx.textAlign = 'left';
                                // 如果有盈亏平衡点，且位置接近，调整标签位置避免重叠
                                const hasCloseBreakEven = breakEvenIndices.some(be => Math.abs(be.x - x) < 60);
                                const labelY = hasCloseBreakEven ? chartArea.top + 35 : chartArea.top + 15;
                                ctx.fillText(futuresPrice.toFixed(2), x + 5, labelY);
                            }
                        }

                        ctx.beginPath();

                        const data = chart.data.datasets[0].data;
                        ctx.moveTo(xScale.getPixelForValue(0), yScale.getPixelForValue(data[0]));

                        for (let i = 1; i < data.length; i++) {
                            ctx.lineTo(xScale.getPixelForValue(i), yScale.getPixelForValue(data[i]));
                        }

                        const lastX = xScale.getPixelForValue(data.length - 1);
                        const firstX = xScale.getPixelForValue(0);
                        ctx.lineTo(lastX, zeroY);
                        ctx.lineTo(firstX, zeroY);
                        ctx.closePath();

                        const zeroRatio = (chartArea.bottom - zeroY) / (chartArea.bottom - chartArea.top);
                        const gradient = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top);

                        if (minProfit >= 0) {
                            gradient.addColorStop(0, 'rgba(244, 67, 54, 0.2)');
                            gradient.addColorStop(1, 'rgba(244, 67, 54, 0.2)');
                        } else if (maxProfit <= 0) {
                            gradient.addColorStop(0, 'rgba(76, 175, 80, 0.2)');
                            gradient.addColorStop(1, 'rgba(76, 175, 80, 0.2)');
                        } else {
                            const clampedRatio = Math.max(0, Math.min(1, zeroRatio));
                            gradient.addColorStop(0, 'rgba(76, 175, 80, 0.2)');
                            gradient.addColorStop(clampedRatio, 'rgba(76, 175, 80, 0.2)');
                            gradient.addColorStop(clampedRatio, 'rgba(244, 67, 54, 0.2)');
                            gradient.addColorStop(1, 'rgba(244, 67, 54, 0.2)');
                        }

                        ctx.fillStyle = gradient;
                        ctx.fill();
                        ctx.restore();
                    }
                };

                // 获取期货收盘价（异步）
                const baseContract = contractFilter.value;
                // 获取期货收盘价(会检查是否有手动输入)
                const futuresPrice = await getFuturesClosingPrice(baseContract);

                profitChart = new Chart(ctx, {
                    type: 'line',
                    data: {
                        labels: pricePoints,
                        datasets: [{
                            label: '到期盈亏',
                            data: profitPoints,
                            borderColor: '#64b5f6',
                            backgroundColor: 'transparent',
                            fill: false,
                            tension: 0.1,
                            pointRadius: 0,
                            borderWidth: 2
                        }]
                    },
                    plugins: [coloredFillPlugin],
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        futuresPrice: futuresPrice, // 存储期货收盘价
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                mode: 'index',
                                intersect: false,
                                backgroundColor: 'rgba(12, 17, 26, 0.95)',
                                titleColor: '#c5cdd9',
                                bodyColor: '#e6e6e6',
                                borderColor: '#2a2f3a',
                                borderWidth: 1,
                                callbacks: {
                                    label: (c) => `盈亏: ${c.parsed.y.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                }
                            }
                        },
                        scales: {
                            x: {
                                title: { display: true, text: '标的价格', color: '#8c99a6', font: { size: 14 } },
                                grid: { color: '#2a2f3a' },
                                ticks: { color: '#8c99a6', maxTicksLimit: 10 }
                            },
                            y: {
                                title: { display: true, text: '盈亏金额', color: '#8c99a6', font: { size: 14 } },
                                grid: { color: '#2a2f3a' },
                                ticks: { color: '#8c99a6', callback: (v) => v.toLocaleString('zh-CN') }
                            }
                        },
                        interaction: { mode: 'nearest', axis: 'x', intersect: false }
                    }
                });
            }

            function extractOptionPrefix(contractCode) {
                const match = /^([A-Za-z]+)\d/.exec(contractCode);
                if (match) return match[1].toUpperCase();
                return null;
            }

            // 交易所和品种的映射关系
            const exchangeProductMap = {
                '上期所': ['CU', 'AL', 'ZN', 'PB', 'NI', 'SN', 'AU','AO', 'AG', 'RB', 'BR', 'HC', 'SS', 'BU', 'RU', 'SP', 'FU'],
                '大商所': ['M', 'Y', 'A', 'B','BZ', 'P', 'C', 'CS', 'JD', 'RR', 'BB', 'FB', 'L', 'V', 'PP', 'J', 'JM', 'I', 'EG', 'EB', 'PG', 'LH', 'PK', 'LG'],
                '郑商所': ['AP', 'CJ','CF', 'CY', 'SR', 'RM', 'OI', 'MA', 'FG', 'TA', 'ZC', 'AP', 'CJ', 'UR', 'SA', 'PF', 'SM', 'SF', 'WH', 'PM', 'RI', 'LR', 'JR', 'RS', 'PK', 'SH'],
                '中金所': ['IF', 'IH', 'IM', 'IC', 'TS', 'TF', 'T', 'MO'],
                '能源中心': ['SC', 'NR', 'LU', 'BC'],
                '广期所': ['SI', 'LC', 'PS', 'PT', 'PD']
            };

            // 根据品种代码获取所属交易所
            function getExchangeByProduct(productCode) {
                // 提取品种前缀（如 l2602 -> L, jm2605 -> JM, al2602 -> AL）
                const match = productCode.match(/^([A-Za-z]+)/);
                const productPrefix = match ? match[1].toUpperCase() : '';

                // 优先使用后端缓存的数据
                if (exchangeProductCache) {
                    for (const [exchange, products] of Object.entries(exchangeProductCache)) {
                        if (products.includes(productPrefix)) {
                            return exchange;
                        }
                    }
                    return null;
                }

                // 备用：使用硬编码的数据（向后兼容）
                for (const [exchange, products] of Object.entries(exchangeProductMap)) {
                    if (products.includes(productPrefix)) {
                        return exchange;
                    }
                }
                return null;
            }

            function updateExchangeAndContractFilter() {
                // 检查 allBaseContractsSet 是否存在
                if (typeof allBaseContractsSet === 'undefined' || allBaseContractsSet === null) {
                    console.warn('allBaseContractsSet 未定义，跳过更新筛选器');
                    return;
                }

                // 第一步：从数据中提取所有品种（第二个下拉框）
                const allProducts = Array.from(allBaseContractsSet).sort();
                // 如果没有实际数据品种，则从交易所品种映射中获取所有品种
                let sourceProducts = allProducts;
                if (sourceProducts.length === 0 && exchangeProductCache) {
                    // 从所有交易所品种映射中提取所有品种
                    sourceProducts = [];
                    Object.values(exchangeProductCache).forEach(products => {
                        products.forEach(product => {
                            if (!sourceProducts.includes(product)) {
                                sourceProducts.push(product);
                            }
                        });
                    });
                    sourceProducts.sort();
                    }

                contractFilter.innerHTML = `<option value="">全部品种(${sourceProducts.length})</option>`;

                // 第二步：根据品种找出所在的交易所（第一个下拉框）
                const foundExchanges = new Set();
                sourceProducts.forEach(product => {
                    const exchange = getExchangeByProduct(product);
                    if (exchange) {
                        foundExchanges.add(exchange);
                    }
                    // 添加品种到第二个下拉框
                    const option = document.createElement('option');
                    option.value = product;
                    option.textContent = product;
                    contractFilter.appendChild(option);
                });

                // 第三步：填充交易所下拉框，只包含有数据的交易所
                exchangeFilter.innerHTML = '<option value="">全部交易所</option>';
                Array.from(foundExchanges).sort().forEach(exchange => {
                    const option = document.createElement('option');
                    option.value = exchange;
                    option.textContent = exchange;
                    exchangeFilter.appendChild(option);
                });
            }

            // 交易所下拉菜单变化事件
            exchangeFilter.addEventListener('change', function() {
                const selectedExchange = exchangeFilter.value;
                const selectedContract = contractFilter.value;

                // 先隐藏图表（确保切换时图表不会残留）
                document.getElementById('chartSection').style.display = 'none';
                if (profitChart) {
                    profitChart.destroy();
                    profitChart = null;
                }
                // 隐藏统计图表
                document.getElementById('statisticsChartContainer').style.display = 'none';
                if (statisticsChart) {
                    statisticsChart.destroy();
                    statisticsChart = null;
                }
                // 隐藏Delta图表
                document.getElementById('deltaChartContainer').style.display = 'none';
                if (deltaChart) {
                    deltaChart.destroy();
                    deltaChart = null;
                }

                // 清空品种选择
                contractFilter.value = '';
                // 隐藏行情相关元素
                document.getElementById('uploadMarketBtn').style.display = 'none';
                document.getElementById('marketImageSection').style.display = 'none';
                // 隐藏品种导航按钮
                document.getElementById('prevContractBtn').style.display = 'none';
                document.getElementById('nextContractBtn').style.display = 'none';

                if (selectedExchange) {
                    // 检查 allBaseContractsSet 是否存在
                    if (typeof allBaseContractsSet !== 'undefined' && allBaseContractsSet !== null) {
                        // 筛选品种列表，只显示该交易所的品种
                        const allProducts = Array.from(allBaseContractsSet).sort();
                        const filteredProducts = allProducts.filter(p => getExchangeByProduct(p) === selectedExchange);
                        contractFilter.innerHTML = `<option value="">全部品种(${filteredProducts.length})</option>`;

                        filteredProducts.forEach(product => {
                            const option = document.createElement('option');
                            option.value = product;
                            option.textContent = product;
                            contractFilter.appendChild(option);
                        });
                    }

                    // 根据品种选择显示/隐藏品种筛选框
                    const productFilterContainer = document.getElementById('productFilterContainer');
                    if (!contractFilter.value) {
                        productFilterContainer.style.display = 'block';
                        // 初始化品种筛选器，只显示该交易所下的品种
                        initProductFilter(selectedExchange);
                    } else {
                        productFilterContainer.style.display = 'none';
                    }

                    // 只显示该交易所的持仓
                    displayExchangeFilteredData(selectedExchange);
                    // 显示该交易所的统计图表
                    setTimeout(() => showStatisticsChart(selectedExchange, 'exchange'), 100);
                } else {
                    // 检查 allBaseContractsSet 是否存在
                    if (typeof allBaseContractsSet !== 'undefined' && allBaseContractsSet !== null) {
                        // 显示所有品种
                        const allProducts = Array.from(allBaseContractsSet).sort();
                        contractFilter.innerHTML = `<option value="">全部品种(${allProducts.length})</option>`;
                        allProducts.forEach(product => {
                            const option = document.createElement('option');
                            option.value = product;
                            option.textContent = product;
                            contractFilter.appendChild(option);
                        });
                    }

                    // 显示品种筛选框并初始化（显示所有品种）
                    document.getElementById('productFilterContainer').style.display = 'block';
                    initProductFilter(null);

                    // 显示全部持仓
                    displayAllData();
                    // 显示全部交易所的统计图表
                    setTimeout(() => showStatisticsChart(null, 'all'), 100);
                }
            });

            // 品种变化事件
            contractFilter.addEventListener('change', function() {
                const selectedContract = contractFilter.value;
                const selectedExchange = exchangeFilter.value;

                // 控制品种筛选框的显示
                const productFilterContainer = document.getElementById('productFilterContainer');
                if (!selectedContract) {
                    productFilterContainer.style.display = 'block';
                    // 重新初始化品种筛选器，只显示当前交易所下的品种
                    initProductFilter(selectedExchange);
                } else {
                    productFilterContainer.style.display = 'none';
                }

                if (!selectedContract) {
                    // 没有选择品种，先隐藏图表
                    document.getElementById('chartSection').style.display = 'none';
                    if (profitChart) {
                        profitChart.destroy();
                        profitChart = null;
                    }

                    // 隐藏Delta图表
                    document.getElementById('deltaChartContainer').style.display = 'none';
                    if (deltaChart) {
                        deltaChart.destroy();
                        deltaChart = null;
                    }

                    // 根据交易所显示数据
                    document.getElementById('uploadMarketBtn').style.display = 'none';
                    document.getElementById('marketImageSection').style.display = 'none';
                    // 隐藏品种导航按钮
                    document.getElementById('prevContractBtn').style.display = 'none';
                    document.getElementById('nextContractBtn').style.display = 'none';

                    if (selectedExchange) {
                        // 选择了交易所，显示该交易所的所有持仓
                        displayExchangeFilteredData(selectedExchange);
                        // 显示统计图表
                        showStatisticsChart(selectedExchange, 'exchange');
                    } else {
                        // 全部交易所，显示所有持仓
                        displayAllData();
                        // 显示统计图表
                        showStatisticsChart(null, 'all');
                    }
                } else {
                    // 筛选并显示特定品种的数据
                    document.getElementById('chartSection').style.display = 'none';
                    if (profitChart) {
                        profitChart.destroy();
                        profitChart = null;
                    }

                    // 隐藏盈亏统计图
                    document.getElementById('statisticsChartContainer').style.display = 'none';
                    if (statisticsChart) {
                        statisticsChart.destroy();
                        statisticsChart = null;
                    }

                    // 隐藏Delta图表
                    document.getElementById('deltaChartContainer').style.display = 'none';
                    if (deltaChart) {
                        deltaChart.destroy();
                        deltaChart = null;
                    }

                    // 显示该品种的持仓和交易记录
                    displayFilteredData(selectedContract);
                    // 加载该品种的行情图片
                    loadMarketImage(selectedContract);
                    // 显示行情按钮
                    document.getElementById('uploadMarketBtn').style.display = 'inline-block';
                    // 显示品种导航按钮
                    updateNavigationButtons();
                }
            });

            // 图表排序变化事件
            const chartSortSelect = document.getElementById('chartSortSelect');
            if (chartSortSelect) {
                chartSortSelect.addEventListener('change', function() {
                    // 获取当前选择的交易所和品种
                    const selectedExchange = exchangeFilter.value;
                    const selectedContract = contractFilter.value;

                    if (selectedContract) {
                        // 选择了品种，显示该品种的统计
                        showStatisticsChart(null, 'product', selectedContract);
                    } else if (selectedExchange) {
                        // 选择了交易所，显示该交易所的统计
                        showStatisticsChart(selectedExchange, 'exchange');
                    } else {
                        // 全部交易所，显示全部统计
                        showStatisticsChart(null, 'all');
                    }
                });
            }

            // 品种导航功能
            function updateNavigationButtons() {
                const prevBtn = document.getElementById('prevContractBtn');
                const nextBtn = document.getElementById('nextContractBtn');
                const selectedContract = contractFilter.value;
                const selectedExchange = exchangeFilter.value;

                if (!selectedContract) {
                    // 没有选择品种，隐藏导航按钮
                    prevBtn.style.display = 'none';
                    nextBtn.style.display = 'none';
                    return;
                }

                // 从contractFilter下拉列表的实际选项中获取品种列表
                let availableContracts = [];
                const options = contractFilter.querySelectorAll('option');
                options.forEach(option => {
                    if (option.value) {
                        availableContracts.push(option.value);
                    }
                });

                // 如果contractFilter为空，尝试从其他来源获取品种列表
                if (availableContracts.length === 0) {
                    if (selectedExchange && typeof exchangeProductCache !== 'undefined' && exchangeProductCache) {
                        // 根据交易所过滤
                        const exchangeData = exchangeProductCache[selectedExchange];
                        if (exchangeData && exchangeData.products) {
                            availableContracts = exchangeData.products.map(c => c.product || c);
                        }
                    }

                    // 如果exchangeProductCache没有数据，回退到allBaseContractsSet
                    if (availableContracts.length === 0 && typeof allBaseContractsSet !== 'undefined' && allBaseContractsSet) {
                        availableContracts = Array.from(allBaseContractsSet);
                    }

                    // 按品种名称排序并去重
                    availableContracts = [...new Set(availableContracts)].sort();
                }

                // 查找当前品种的索引
                const currentIndex = availableContracts.indexOf(selectedContract);

                if (currentIndex === -1) {
                    // 当前品种不在列表中，隐藏导航按钮
                    prevBtn.style.display = 'none';
                    nextBtn.style.display = 'none';
                    return;
                }

                // 显示导航按钮
                prevBtn.style.display = 'block';
                nextBtn.style.display = 'block';

                // 禁用/启用上一个按钮
                if (currentIndex === 0) {
                    // 第一个品种，隐藏按钮
                    prevBtn.style.display = 'none';
                } else {
                    prevBtn.style.display = 'block';
                    prevBtn.style.opacity = '0.6';
                    prevBtn.style.cursor = 'pointer';
                }

                // 禁用/启用下一个按钮
                if (currentIndex === availableContracts.length - 1) {
                    // 最后一个品种，隐藏按钮
                    nextBtn.style.display = 'none';
                } else {
                    nextBtn.style.display = 'block';
                    nextBtn.style.opacity = '0.6';
                    nextBtn.style.cursor = 'pointer';
                }
            }

            // 获取可用合约列表
            function getAvailableContracts() {
                let availableContracts = [];
                const options = contractFilter.querySelectorAll('option');
                options.forEach(option => {
                    if (option.value) {
                        availableContracts.push(option.value);
                    }
                });

                // 如果contractFilter为空，尝试从其他来源获取品种列表
                if (availableContracts.length === 0) {
                    const selectedExchange = exchangeFilter.value;
                    if (selectedExchange && typeof exchangeProductCache !== 'undefined' && exchangeProductCache) {
                        const exchangeData = exchangeProductCache[selectedExchange];
                        if (exchangeData && exchangeData.products) {
                            availableContracts = exchangeData.products.map(c => c.product || c);
                        }
                    }

                    if (availableContracts.length === 0 && typeof allBaseContractsSet !== 'undefined' && allBaseContractsSet) {
                        availableContracts = Array.from(allBaseContractsSet);
                    }

                    availableContracts = [...new Set(availableContracts)].sort();
                }

                return availableContracts;
            }

            // 上一个品种
            function goToPreviousContract() {
                const availableContracts = getAvailableContracts();
                const currentIndex = availableContracts.indexOf(contractFilter.value);
                if (currentIndex > 0) {
                    const prevContract = availableContracts[currentIndex - 1];
                    contractFilter.value = prevContract;
                    // 触发change事件
                    contractFilter.dispatchEvent(new Event('change'));
                }
            }

            // 下一个品种
            function goToNextContract() {
                const availableContracts = getAvailableContracts();
                const currentIndex = availableContracts.indexOf(contractFilter.value);
                if (currentIndex < availableContracts.length - 1) {
                    const nextContract = availableContracts[currentIndex + 1];
                    contractFilter.value = nextContract;
                    // 触发change事件
                    contractFilter.dispatchEvent(new Event('change'));
                }
            }

            // 上一个品种按钮点击事件
            document.getElementById('prevContractBtn').addEventListener('click', goToPreviousContract);

            // 下一个品种按钮点击事件
            document.getElementById('nextContractBtn').addEventListener('click', goToNextContract);

            // 上一个按钮悬停效果
            const prevBtn = document.getElementById('prevContractBtn');
            prevBtn.addEventListener('mouseenter', function() {
                prevBtn.style.opacity = '1.0';
                prevBtn.style.color = '#ffffff';
            });
            prevBtn.addEventListener('mouseleave', function() {
                prevBtn.style.opacity = '0.6';
                prevBtn.style.color = 'rgba(255, 255, 255, 0.6)';
            });

            // 下一个按钮悬停效果
            const nextBtn = document.getElementById('nextContractBtn');
            nextBtn.addEventListener('mouseenter', function() {
                nextBtn.style.opacity = '1.0';
                nextBtn.style.color = '#ffffff';
            });
            nextBtn.addEventListener('mouseleave', function() {
                nextBtn.style.opacity = '0.6';
                nextBtn.style.color = 'rgba(255, 255, 255, 0.6)';
            });

            // 键盘方向键控制
            document.addEventListener('keydown', function(e) {
                // 检查焦点是否在输入框内
                const activeElement = document.activeElement;
                const isInputFocused = activeElement.tagName === 'TEXTAREA' || activeElement.tagName === 'INPUT' || activeElement.isContentEditable;

                // 如果焦点在输入框内，不处理方向键
                if (isInputFocused) {
                    return;
                }

                // 左方向键：上一个品种
                if (e.key === 'ArrowLeft' && !e.repeat) {
                    e.preventDefault();
                    goToPreviousContract();
                }
                // 右方向键：下一个品种
                else if (e.key === 'ArrowRight' && !e.repeat) {
                    e.preventDefault();
                    goToNextContract();
                }
            });

            // 手动输入期货收盘价弹窗事件
            let manualFuturesPrices = {}; // 存储各合约的手动输入价格

            document.getElementById('cancelFuturesPrice').addEventListener('click', () => {
                document.getElementById('futuresPricePopup').style.display = 'none';
            });

            document.getElementById('confirmFuturesPrice').addEventListener('click', () => {
                const code = document.getElementById('manualFuturesCode').value.trim();
                const price = parseFloat(document.getElementById('manualFuturesPrice').value);

                if (!code || isNaN(price) || price <= 0) {
                    alert('请输入有效的合约代码和收盘价');
                    return;
                }

                manualFuturesPrices[code] = price;
                document.getElementById('futuresPricePopup').style.display = 'none';

                // 刷新图表
                if (contractFilter.value) {
                    displayFilteredData(contractFilter.value);
                }
            });

            document.getElementById('futuresPricePopup').addEventListener('click', (e) => {
                if (e.target.id === 'futuresPricePopup') {
                    e.target.style.display = 'none';
                }
            });

            // ========== 数据显示逻辑 ==========
            function displayExchangeFilteredData(exchange) {
                // 筛选该交易所的所有品种
                const allProducts = Array.from(allBaseContractsSet).sort();
                const filteredProducts = allProducts.filter(p => getExchangeByProduct(p) === exchange);

                // 筛选该交易所的持仓
                const filteredContracts = allContracts.filter(c => filteredProducts.includes(c.baseContract));
                if (filteredContracts.length > 0) {
                    positionTableContainer.style.display = 'block';
                    // 直接渲染筛选后的持仓
                    renderFilteredContractsTable(filteredContracts);
                } else {
                    positionTableContainer.style.display = 'none';
                }

                // 选择交易所但未选择品种时，显示该交易所的所有交易记录
                if (tradeFileUploaded && tradeData.length > 0) {
                    // 过滤出该交易所的交易记录
                    const exchangeTrades = tradeData.filter(trade => {
                        const productPrefix = trade.contractCode.match(/^([A-Za-z]+)/);
                        const prefix = productPrefix ? productPrefix[1].toUpperCase() : '';
                        return getExchangeByProduct(prefix) === exchange;
                    });

                    if (exchangeTrades.length > 0) {
                        tradeTableContainer.style.display = 'block';
                        renderTradeTable(exchangeTrades);
                    } else {
                        tradeTableContainer.style.display = 'none';
                    }
                } else {
                    tradeTableContainer.style.display = 'none';
                }

                // 隐藏图表和截图按钮（选择了交易所但未选择具体品种）
                document.getElementById('chartSection').style.display = 'none';
                if (profitChart) {
                    profitChart.destroy();
                    profitChart = null;
                }

                // 隐藏盈亏统计图
                document.getElementById('statisticsChartContainer').style.display = 'none';
                if (statisticsChart) {
                    statisticsChart.destroy();
                    statisticsChart = null;
                }

                // 隐藏Delta图表
                document.getElementById('deltaChartContainer').style.display = 'none';
                if (deltaChart) {
                    deltaChart.destroy();
                    deltaChart = null;
                }

                document.getElementById('screenshotBtn').style.display = 'inline-block';
            }

            function renderFilteredContractsTable(contracts) {
                positionTableBody.innerHTML = '';

                let totalFloatingPnl = 0;
                let totalOptionValue = 0;
                let totalMargin = 0;
                let totalDollarDelta = 0;
                let totalDelta = 0;
                let totalGamma = 0;

                contracts.forEach(contract => {
                    totalFloatingPnl += contract.floatingPnl;
                    totalOptionValue += contract.optionValue;
                    totalMargin += contract.margin;
                    totalDollarDelta += contract.dollarDelta;
                    totalDelta += contract.delta;
                    totalGamma += contract.gamma;

                    const floatingPnlClass = contract.floatingPnl >= 0 ? 'positive' : 'negative';
                    const optionValueClass = contract.optionValue >= 0 ? 'positive' : 'negative';
                    const dollarDeltaClass = contract.dollarDelta >= 0 ? 'positive' : 'negative';
                    const deltaClass = contract.delta >= 0 ? 'positive' : 'negative';
                    const gammaClass = contract.gamma >= 0 ? 'positive' : 'negative';
                    const directionClass = contract.direction === '买' ? 'buy' : 'sell';
                    const ratioClass = contract.ratio >= 0 ? 'positive' : 'negative';

                    const formatNumber = (num) => isNaN(num) ? '0' : num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    const formatGreek = (num) => isNaN(num) ? '0' : num.toLocaleString('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

                    positionTableBody.innerHTML += `
                        <tr>
                            <td class="contract-code">${contract.code}</td>
                            <td class="${directionClass}">${contract.direction}</td>
                            <td>${contract.position}</td>
                            <td>${formatNumber(contract.latestPrice)}</td>
                            <td>${formatNumber(contract.avgPrice)}</td>
                            <td class="${floatingPnlClass}">${formatNumber(contract.floatingPnl)}</td>
                            <td class="${ratioClass}">${contract.ratio.toFixed(2)}%</td>
                            <td class="${optionValueClass}">${formatNumber(contract.optionValue)}</td>
                            <td>${formatNumber(contract.margin)}</td>
                            <td class="${dollarDeltaClass}">${formatNumber(contract.dollarDelta)}</td>
                            <td class="${deltaClass}">${formatGreek(contract.delta)}</td>
                            <td class="${gammaClass}">${formatGreek(contract.gamma)}</td>
                        </tr>
                    `;
                });

                // 更新汇总信息
                const totalProfitClass = totalFloatingPnl >= 0 ? 'total-positive' : 'total-negative';

                tableSummary.innerHTML = `
                    <div>
                        <span>浮动盈亏: </span>
                        <span class="total-profit ${totalProfitClass}">${totalFloatingPnl.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>期权市值: </span>
                        <span>${totalOptionValue.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>占用保证金: </span>
                        <span>${totalMargin.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>$Delta: </span>
                        <span class="${totalDollarDelta >= 0 ? 'positive' : 'negative'}">${totalDollarDelta.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div>
                        <span>Delta: </span>
                        <span class="${totalDelta >= 0 ? 'positive' : 'negative'}">${totalDelta.toLocaleString('zh-CN', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</span>
                    </div>
                    <div>
                        <span>Gamma: </span>
                        <span class="${totalGamma >= 0 ? 'positive' : 'negative'}">${totalGamma.toLocaleString('zh-CN', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</span>
                    </div>
                `;
            }

            // ========== 统计图表绘制逻辑 ==========
            function showStatisticsChart(exchange, mode, product) {
                // exchange: 选中的交易所，如果为空/null则表示全部交易所
                // mode: 'all' (全部交易所)、'exchange' (指定交易所) 或 'product' (指定品种)
                // product: 当mode为'product'时，指定品种名称

                if (!sensitivityFileUploaded) {
                    return;
                }

                // 获取排序方式
                const sortMode = document.getElementById('chartSortSelect').value;

                // 获取要显示的数据
                let chartData = [];

                if (mode === 'product' && product) {
                    // 指定品种：只显示该品种的统计
                    const productContracts = allContracts.filter(c => c.baseContract === product);
                    const productPositions = productContracts.filter(c => c.position !== 0);

                    // 计算该品种的持仓盈亏
                    const totalPositionPnl = productPositions.reduce((sum, c) => sum + (c.floatingPnl || 0), 0);

                    // 计算该品种的平仓盈亏（直接汇总所有交易记录的"平仓盈亏(逐笔)"）
                    const productTrades = tradeData.filter(t => {
                        const bc = extractBaseContract(t.contractCode);
                        return bc === product;
                    });

                    const totalClosedPnl = productTrades.reduce((sum, t) => {
                        const pnl = parseFloat(t.profitLoss) || 0;
                        return sum + pnl;
                    }, 0);

                    // 只要有持仓盈亏或平仓盈亏，就显示该品种
                    if (totalPositionPnl !== 0 || totalClosedPnl !== 0) {
                        chartData.push({
                            product: product,
                            positionPnl: totalPositionPnl,
                            closedPnl: totalClosedPnl
                        });
                    }
                } else if (mode === 'all') {
                    // 全部交易所：显示选中品种的统计
                    const selectedProductsList = Array.from(selectedProducts).sort();
                    selectedProductsList.forEach(prod => {
                        const productContracts = allContracts.filter(c => c.baseContract === prod);
                        const productPositions = productContracts.filter(c => c.position !== 0);

                        // 计算该品种的持仓盈亏
                        const totalPositionPnl = productPositions.reduce((sum, c) => sum + (c.floatingPnl || 0), 0);

                        // 计算该品种的平仓盈亏（直接汇总所有交易记录的"平仓盈亏(逐笔)"）
                        const productTrades = tradeData.filter(t => {
                            const bc = extractBaseContract(t.contractCode);
                            return bc === prod;
                        });

                        const totalClosedPnl = productTrades.reduce((sum, t) => {
                            const pnl = parseFloat(t.profitLoss) || 0;
                            return sum + pnl;
                        }, 0);

                        // 只要有持仓盈亏或平仓盈亏，就显示该品种
                        if (totalPositionPnl !== 0 || totalClosedPnl !== 0) {
                            chartData.push({
                                product: prod,
                                positionPnl: totalPositionPnl,
                                closedPnl: totalClosedPnl
                            });
                        }
                    });
                } else if (mode === 'exchange' && exchange) {
                    // 指定交易所：只显示该交易所的选中品种
                    const exchangeProducts = Array.from(allBaseContractsSet)
                        .filter(p => getExchangeByProduct(p) === exchange && selectedProducts.has(p))
                        .sort();

                    exchangeProducts.forEach(prod => {
                        const productContracts = allContracts.filter(c => c.baseContract === prod);
                        const productPositions = productContracts.filter(c => c.position !== 0);

                        // 计算该品种的持仓盈亏
                        const totalPositionPnl = productPositions.reduce((sum, c) => sum + (c.floatingPnl || 0), 0);

                        // 计算该品种的平仓盈亏（直接汇总所有交易记录的"平仓盈亏(逐笔)"）
                        const productTrades = tradeData.filter(t => {
                            const bc = extractBaseContract(t.contractCode);
                            return bc === prod;
                        });

                        const totalClosedPnl = productTrades.reduce((sum, t) => {
                            const pnl = parseFloat(t.profitLoss) || 0;
                            return sum + pnl;
                        }, 0);

                        // 只要有持仓盈亏或平仓盈亏，就显示该品种
                        if (totalPositionPnl !== 0 || totalClosedPnl !== 0) {
                            chartData.push({
                                product: prod,
                                positionPnl: totalPositionPnl,
                                closedPnl: totalClosedPnl
                            });
                        }
                    });
                }

                // 如果没有数据，隐藏图表
                if (chartData.length === 0) {
                    document.getElementById('statisticsChartContainer').style.display = 'none';
                    // 隐藏Delta图表
                    document.getElementById('deltaChartContainer').style.display = 'none';
                    if (deltaChart) {
                        deltaChart.destroy();
                        deltaChart = null;
                    }
                    return;
                }

                // 根据选择的排序方式对数据进行排序
                if (sortMode === 'positionPnl') {
                    // 按持仓盈亏从高到低排序
                    chartData.sort((a, b) => Math.abs(b.positionPnl) - Math.abs(a.positionPnl));
                } else if (sortMode === 'closedPnl') {
                    // 按平仓盈亏从高到低排序
                    chartData.sort((a, b) => Math.abs(b.closedPnl) - Math.abs(a.closedPnl));
                } else {
                    // 按品种名称排序
                    chartData.sort((a, b) => a.product.localeCompare(b.product));
                }

                // 显示图表容器
                document.getElementById('statisticsChartContainer').style.display = 'block';

                // 销毁旧图表
                if (statisticsChart) {
                    statisticsChart.destroy();
                    statisticsChart = null;
                }

                // 准备绘图数据
                const products = chartData.map(d => d.product);
                const positionPnlData = chartData.map(d => d.positionPnl);
                const closedPnlData = chartData.map(d => d.closedPnl);

                // 根据盈亏正负设置颜色（中国金融标准：红色赚钱，绿色亏钱）
                // 持仓盈亏：盈利用红色，亏损用绿色
                const getPositionPnLColors = (data) => {
                    return data.map(value =>
                        value >= 0 ? COLORS.withAlpha(COLORS.PROFIT, 0.85) : COLORS.withAlpha(COLORS.LOSS, 0.85)
                    );
                };

                const getPositionPnLBorders = (data) => {
                    return data.map(value =>
                        value >= 0 ? COLORS.PROFIT : COLORS.LOSS
                    );
                };

                // 平仓盈亏：盈利用红色，亏损用绿色（稍深的颜色以区分）
                const getClosedPnLColors = (data) => {
                    return data.map(value =>
                        value >= 0 ? COLORS.withAlpha(COLORS.PROFIT_DARK, 0.85) : COLORS.withAlpha(COLORS.LOSS_DARK, 0.85)
                    );
                };

                const getClosedPnLBorders = (data) => {
                    return data.map(value =>
                        value >= 0 ? COLORS.PROFIT_DARK : COLORS.LOSS_DARK
                    );
                };

                // 创建图表
                const ctx = document.getElementById('statisticsChart').getContext('2d');

                // 创建斜线纹理函数
                function createDiagonalPattern(color) {
                    const patternCanvas = document.createElement('canvas');
                    const patternContext = patternCanvas.getContext('2d');
                    patternCanvas.width = 10;
                    patternCanvas.height = 10;

                    // 设置背景色
                    patternContext.fillStyle = color;
                    patternContext.fillRect(0, 0, patternCanvas.width, patternCanvas.height);

                    // 绘制斜线
                    patternContext.strokeStyle = 'rgba(0, 0, 0, 0.4)';
                    patternContext.lineWidth = 1.5;
                    patternContext.beginPath();
                    patternContext.moveTo(0, patternCanvas.height);
                    patternContext.lineTo(patternCanvas.width, 0);
                    patternContext.stroke();
                    patternContext.beginPath();
                    patternContext.moveTo(-5, patternCanvas.height);
                    patternContext.lineTo(patternCanvas.width - 5, 0);
                    patternContext.stroke();
                    patternContext.beginPath();
                    patternContext.moveTo(5, patternCanvas.height);
                    patternContext.lineTo(patternCanvas.width + 5, 0);
                    patternContext.stroke();

                    return ctx.createPattern(patternCanvas, 'repeat');
                }

                // 获取带斜线纹理的背景色
                const getClosedPnLPatterns = (data) => {
                    const patternRed = createDiagonalPattern(COLORS.withAlpha(COLORS.PROFIT_DARK, 0.85));
                    const patternGreen = createDiagonalPattern(COLORS.withAlpha(COLORS.LOSS_DARK, 0.85));
                    return data.map(value =>
                        value >= 0 ? patternRed : patternGreen
                    );
                };
                statisticsChart = new Chart(ctx, {
                    type: 'bar',
                    data: {
                        labels: products,
                        datasets: [
                            {
                                label: '持仓盈亏',
                                data: positionPnlData,
                                backgroundColor: getPositionPnLColors(positionPnlData),
                                borderColor: getPositionPnLBorders(positionPnlData),
                                borderWidth: 1
                            },
                            {
                                label: '平仓盈亏',
                                data: closedPnlData,
                                backgroundColor: getClosedPnLPatterns(closedPnlData),
                                borderColor: getClosedPnLBorders(closedPnlData),
                                borderWidth: 1
                            }
                        ]
                    },
                    options: COMMON_BAR_CHART_OPTIONS
                });


                // 调用持仓比例图表
                showDeltaChart(exchange, mode, product);
            }

            // 持仓比例图表函数
            let deltaChart = null;

            function showDeltaChart(exchange, mode, product) {
                if (!sensitivityFileUploaded) {
                    return;
                }

                const container = document.getElementById('deltaChartContainer');
                if (!container) {
                    return;
                }

                // 显示容器
                container.style.display = 'block';

                // 按品种分组计算Delta合计值
                const deltaByProduct = {};

                allContracts.forEach(contract => {
                    const base = contract.baseContract;
                    if (!base) return;

                    if (!deltaByProduct[base]) {
                        deltaByProduct[base] = 0;
                    }

                    if (contract.dollarDelta) {
                        deltaByProduct[base] += contract.dollarDelta;
                    }
                });

                // 应用筛选逻辑
                let productsToShow = [];

                if (mode === 'all') {
                    // 全部交易所：显示所有品种
                    productsToShow = Object.keys(deltaByProduct);
                } else if (mode === 'exchange' && exchange) {
                    // 指定交易所：只显示该交易所的品种
                    productsToShow = Object.keys(deltaByProduct).filter(product =>
                        getExchangeByProduct(product) === exchange
                    );
                } else if (mode === 'product' && product) {
                    // 指定品种：只显示该品种
                    if (deltaByProduct.hasOwnProperty(product)) {
                        productsToShow = [product];
                    }
                }

                // 如果是品种筛选模式，进一步筛选
                if (mode !== 'product' && selectedProducts.size > 0) {
                    productsToShow = productsToShow.filter(p => selectedProducts.has(p));
                }

                // 转换为数据数组并排序（按绝对值降序）
                let chartData = productsToShow.map(product => ({
                    product: product,
                    delta: deltaByProduct[product] || 0
                }));

                chartData.sort((a, b) => {
                    return Math.abs(b.delta) - Math.abs(a.delta);
                });

                // 准备图表数据
                const labels = chartData.map(d => d.product);
                const deltaValues = chartData.map(d => Math.abs(d.delta));
                const originalDeltas = chartData.map(d => d.delta);

                // 销毁旧图表
                if (deltaChart) {
                    deltaChart.destroy();
                }

                const ctx = document.getElementById('deltaChart');
                if (!ctx) return;

                deltaChart = new Chart(ctx, {
                    type: 'bar',
                    data: {
                        labels: labels,
                        datasets: [{
                            label: '$Delta',
                            data: deltaValues,
                            backgroundColor: originalDeltas.map(d =>
                                COLORS.withAlpha(d >= 0 ? COLORS.PROFIT : COLORS.LOSS, 0.85)
                            ),
                            borderColor: originalDeltas.map(d =>
                                d >= 0 ? COLORS.PROFIT : COLORS.LOSS
                            ),
                            borderWidth: 1,
                            borderRadius: CONFIG.CHART.BORDER_RADIUS,
                            barPercentage: CONFIG.CHART.BAR_PERCENTAGE
                        }]
                    },
                    options: COMMON_BAR_CHART_OPTIONS
                });
            }

            // 标记事件监听器是否已绑定
            let productFilterEventsBound = false;

            // 初始化品种筛选器
            function initProductFilter(exchange = null) {
                // 清空选中品种
                selectedProducts.clear();

                // 根据交易所筛选品种
                let allProducts = Array.from(allBaseContractsSet).sort();
                if (exchange) {
                    // 只显示该交易所下的品种
                    allProducts = allProducts.filter(p => getExchangeByProduct(p) === exchange);
                }

                // 默认选中筛选后的所有品种
                allProducts.forEach(product => {
                    selectedProducts.add(product);
                });

                // 更新品种列表UI
                renderProductFilterList(exchange);

                // 确保品种选择框是"全部品种"
                const contractFilter = document.getElementById('contractFilter');
                contractFilter.value = '';

                // 显示品种筛选框
                document.getElementById('productFilterContainer').style.display = 'block';

                // 只在第一次绑定事件监听器
                if (!productFilterEventsBound) {
                    setupProductFilterEvents();
                    productFilterEventsBound = true;
                }
            }

            // 渲染品种筛选列表
            function renderProductFilterList(exchange = null) {
                const filterList = document.getElementById('productFilterList');
                filterList.innerHTML = '';

                let allProducts = Array.from(allBaseContractsSet).sort();
                if (exchange) {
                    // 只显示该交易所下的品种
                    allProducts = allProducts.filter(p => getExchangeByProduct(p) === exchange);
                }

                allProducts.forEach(product => {
                    const div = document.createElement('div');
                    div.style.display = 'flex';
                    div.style.alignItems = 'center';
                    div.style.gap = '6px';

                    const checkbox = document.createElement('input');
                    checkbox.type = 'checkbox';
                    checkbox.id = `product_${product}`;
                    checkbox.value = product;
                    checkbox.checked = selectedProducts.has(product);
                    checkbox.style.cursor = 'pointer';

                    checkbox.addEventListener('change', function() {
                        if (this.checked) {
                            selectedProducts.add(product);
                        } else {
                            selectedProducts.delete(product);
                        }
                        updateProductCount();
                        refreshAllDisplays();
                    });

                    const label = document.createElement('label');
                    label.htmlFor = `product_${product}`;
                    label.textContent = product;
                    label.style.color = '#c5cdd9';
                    label.style.fontSize = '13px';
                    label.style.cursor = 'pointer';

                    div.appendChild(checkbox);
                    div.appendChild(label);
                    filterList.appendChild(div);
                });

                updateProductCount();
            }

            // 更新选中品种数量
            function updateProductCount() {
                document.getElementById('selectedProductCount').textContent = selectedProducts.size;
            }

            // 设置品种筛选器事件监听器
            function setupProductFilterEvents() {
                // 切换品种面板显示/隐藏
                document.getElementById('toggleProductFilter').addEventListener('click', function() {
                    const panel = document.getElementById('productFilterPanel');
                    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
                });

                // 全选按钮
                document.getElementById('selectAllProducts').addEventListener('click', function() {
                    const checkboxes = document.querySelectorAll('#productFilterList input[type="checkbox"]');
                    checkboxes.forEach(checkbox => {
                        checkbox.checked = true;
                        selectedProducts.add(checkbox.value);
                    });
                    updateProductCount();
                    refreshAllDisplays();
                });

                // 取消全选按钮
                document.getElementById('deselectAllProducts').addEventListener('click', function() {
                    const checkboxes = document.querySelectorAll('#productFilterList input[type="checkbox"]');
                    checkboxes.forEach(checkbox => {
                        checkbox.checked = false;
                        selectedProducts.delete(checkbox.value);
                    });
                    updateProductCount();
                    refreshAllDisplays();
                });
            }

            // 刷新所有显示（图表、持仓明细、交易记录）
            function refreshAllDisplays() {
                // 刷新统计图表
                const selectedExchange = document.getElementById('exchangeFilter').value;
                const selectedContract = document.getElementById('contractFilter').value;
                const exchange = selectedExchange === 'all' ? null : selectedExchange;

                // 只在"全部品种"状态下显示盈亏统计图
                if (!selectedContract) {
                    if (selectedExchange) {
                        // 选择了交易所，显示该交易所的统计
                        showStatisticsChart(exchange, 'exchange');
                    } else {
                        // 全部交易所，显示全部统计
                        showStatisticsChart(null, 'all');
                    }
                } else {
                    // 选择了品种，隐藏盈亏统计图
                    document.getElementById('statisticsChartContainer').style.display = 'none';
                    if (statisticsChart) {
                        statisticsChart.destroy();
                        statisticsChart = null;
                    }
                    // 隐藏Delta图表
                    document.getElementById('deltaChartContainer').style.display = 'none';
                    if (deltaChart) {
                        deltaChart.destroy();
                        deltaChart = null;
                    }
                }

                // 控制品种筛选框的显示：只在"全部品种"时显示
                const productFilterContainer = document.getElementById('productFilterContainer');
                if (!selectedContract) {
                    productFilterContainer.style.display = 'block';
                } else {
                    productFilterContainer.style.display = 'none';
                }

                // 刷新持仓明细表格
                renderPositionTable();

                // 刷新交易记录表格
                renderTradeTable(tradeData);
            }

            // ========== 数据显示逻辑 ==========
            function displayAllData() {
                // 显示所有持仓
                if (sensitivityFileUploaded) {
                    positionTableContainer.style.display = 'block';
                    renderPositionTable('');
                } else {
                    positionTableContainer.style.display = 'none';
                }

                // 全部交易所时，显示所有交易记录
                if (tradeFileUploaded && tradeData.length > 0) {
                    tradeTableContainer.style.display = 'block';
                    renderTradeTable(tradeData);
                } else {
                    tradeTableContainer.style.display = 'none';
                }

                // 隐藏图表
                document.getElementById('chartSection').style.display = 'none';
                if (profitChart) {
                    profitChart.destroy();
                    profitChart = null;
                }
                // 显示截图按钮
                document.getElementById('screenshotBtn').style.display = 'inline-block';
            }

            function displayFilteredData(baseContract) {
                const hasPosition = allContracts.some(c => c.baseContract === baseContract);

                // 使用与 extractBaseContract 相同的基础合约提取逻辑
                const hasTrade = tradeData.some(t => {
                    const bc = extractBaseContract(t.contractCode);
                    return bc === baseContract;
                });

                // 持仓数据
                if (hasPosition) {
                    positionTableContainer.style.display = 'block';
                    renderPositionTable(baseContract);
                } else {
                    positionTableContainer.style.display = 'none';
                }

                // 交易记录数据
                if (hasTrade) {
                    tradeTableContainer.style.display = 'block';
                    const filteredTrades = tradeData.filter(t => {
                        const bc = extractBaseContract(t.contractCode);
                        return bc === baseContract;
                    });
                    renderTradeTable(filteredTrades);
                } else {
                    tradeTableContainer.style.display = 'none';
                }

                // 盈亏图（只有持仓才显示）
                if (hasPosition) {
                    generateProfitChart(baseContract);
                } else {
                    document.getElementById('chartSection').style.display = 'none';
                    if (profitChart) {
                        profitChart.destroy();
                        profitChart = null;
                    }
                }

                // 显示截图按钮
                document.getElementById('screenshotBtn').style.display = 'inline-block';
            }

            // ========== 交易记录功能 ==========
            const tradeTableBody = document.getElementById('tradeTableBody');

            let filteredTradeData = [];
            let sortColumn = null;
            let sortDirection = 'asc';

            function parseCSVLine(line) {
                const result = [];
                let current = '';
                let inQuotes = false;
                const hasTab = line.includes('\t');
                const delimiter = hasTab ? '\t' : ',';

                for (let i = 0; i < line.length; i++) {
                    const char = line[i];
                    if (char === '"') inQuotes = !inQuotes;
                    else if (char === delimiter && !inQuotes) { result.push(current.trim()); current = ''; }
                    else current += char;
                }
                result.push(current.trim());
                return result;
            }

            function renderTradeTable(data) {
                // 检查是否是"全部品种"状态
                const isAllProducts = document.getElementById('contractFilter').value === '';

                // 保护性检查：如果是全部品种状态且selectedProducts为空，则自动填充所有品种
                if (isAllProducts && selectedProducts.size === 0 && allBaseContractsSet && allBaseContractsSet.size > 0) {
                    allBaseContractsSet.forEach(product => selectedProducts.add(product));
                }

                // 根据选中的品种过滤交易记录
                if (isAllProducts) {
                    // 全部品种：应用selectedProducts筛选
                    filteredTradeData = data.filter(trade => {
                        const baseContract = extractBaseContract(trade.contractCode);
                        return selectedProducts.has(baseContract);
                    });
                } else {
                    // 单个品种：直接使用传入的数据（已经筛选过了）
                    filteredTradeData = data;
                }

                if (filteredTradeData.length === 0) {
                    tradeTableBody.innerHTML = '<tr><td colspan="10" style="padding: 40px; text-align: center; color: #666;">没有匹配的数据</td></tr>';
                    return;
                }

                let totalFilledQuantity = 0, totalFee = 0, totalProfitLoss = 0;
                let html = '';

                // 只在非"全部品种"状态下显示详细交易记录
                if (!isAllProducts) {
                    filteredTradeData.forEach(trade => {
                        const buySellClass = trade.buySell === '买' ? 'buy' : 'sell';
                        const openCloseClass = trade.openClose === '开仓' ? 'open' : 'close';
                        let profitClass = 'neutral';
                        let profitText = trade.profitLoss;

                        if (trade.profitLoss && trade.profitLoss !== '--') {
                            const v = parseFloat(trade.profitLoss);
                            if (!isNaN(v)) profitClass = v >= 0 ? 'positive' : 'negative';
                        }

                        totalFilledQuantity += parseFloat(trade.filledQuantity) || 0;
                        totalFee += parseFloat(trade.fee) || 0;
                        totalProfitLoss += (trade.profitLoss && trade.profitLoss !== '--') ? parseFloat(trade.profitLoss) : 0;

                        html += `
                            <tr>
                                <td>${trade.contractCode}</td>
                                <td class="${buySellClass}">${trade.buySell}</td>
                                <td class="${openCloseClass}">${trade.openClose}</td>
                                <td>${trade.orderPrice}</td>
                                <td>${trade.orderQuantity}</td>
                                <td>${trade.avgPrice}</td>
                                <td>${trade.filledQuantity}</td>
                                <td>${trade.tradeTime}</td>
                                <td>${trade.fee}</td>
                                <td class="${profitClass}">${profitText}</td>
                            </tr>
                        `;
                    });
                } else {
                    // "全部品种"状态下：只计算合计
                    filteredTradeData.forEach(trade => {
                        totalFilledQuantity += parseFloat(trade.filledQuantity) || 0;
                        totalFee += parseFloat(trade.fee) || 0;
                        totalProfitLoss += (trade.profitLoss && trade.profitLoss !== '--') ? parseFloat(trade.profitLoss) : 0;
                    });
                }

                const totalProfitClass = totalProfitLoss >= 0 ? 'positive' : 'negative';
                html += `
                    <tr class="total-row">
                        <td colspan="6">合计</td>
                        <td>${totalFilledQuantity.toFixed(0)}</td>
                        <td></td>
                        <td>${totalFee.toFixed(2)}</td>
                        <td class="${totalProfitClass}">${totalProfitLoss.toFixed(2)}</td>
                    </tr>
                `;

                tradeTableBody.innerHTML = html;
            }

            window.sortByColumn = function(column) {
                if (sortColumn === column && sortDirection === 'desc') {
                    sortColumn = null;
                    sortDirection = 'asc';
                    document.querySelectorAll('.sortable').forEach(th => th.classList.remove('asc', 'desc'));
                    renderTradeTable(filteredTradeData);
                    return;
                }

                if (sortColumn === column) sortDirection = 'desc';
                else { sortColumn = column; sortDirection = 'asc'; }

                document.querySelectorAll('.sortable').forEach(th => {
                    th.classList.remove('asc', 'desc');
                    if (th.dataset.sort === column) th.classList.add(sortDirection);
                });

                filteredTradeData.sort((a, b) => {
                    let va = a[column], vb = b[column];

                    if (column === 'tradeTime') {
                        const isNight = t => { if (!t) return false; const h = parseInt(t.split(':')[0]); return h >= 21 || h < 6; };
                        if (isNight(va) !== isNight(vb)) return isNight(va) ? -1 : 1;
                        return (va || '').localeCompare(vb || '');
                    } else if (column === 'profitLoss') {
                        va = va === '--' ? -Infinity : parseFloat(va) || 0;
                        vb = vb === '--' ? -Infinity : parseFloat(vb) || 0;
                    }
                    return sortDirection === 'asc' ? va - vb : vb - va;
                });

                renderTradeTable(filteredTradeData);
            };




            // ========== 价格数据源切换 ==========
            document.getElementById('priceSourceToggle').addEventListener('click', async function() {
                if (priceDataSource === 'akshare') {
                    priceDataSource = 'openctp';
                } else if (priceDataSource === 'openctp') {
                    priceDataSource = 'eastmoney';
                } else {
                    priceDataSource = 'akshare';
                }
                this.textContent = priceDataSource;
                // 清除前端价格缓存
                manualFuturesPrices = {};
                // 清除后端缓存
                try {
                    await fetch(`${BASE_URL}/clear_cache`, { method: 'POST' });
                    } catch (e) {
                    console.warn('清除后端缓存失败:', e);
                }
            });

            // ========== 截图功能 ==========
            document.getElementById('screenshotBtn').addEventListener('click', async function() {
                try {
                    const btn = this;
                    btn.disabled = true;
                    btn.textContent = '截图中...';
                    await new Promise(r => setTimeout(r, 100));

                    // 用于存储blob URL，以便后续释放
                    let blobUrls = [];

                    // 创建临时容器
                    const tempContainer = document.createElement('div');
                    tempContainer.style.position = 'absolute';
                    tempContainer.style.top = '-9999px';
                    tempContainer.style.left = '-9999px';
                    tempContainer.style.backgroundColor = '#0a0e14';
                    tempContainer.style.padding = '20px';
                    tempContainer.style.width = '1400px';

                    // 添加样式以确保表格表头正确显示
                    const style = document.createElement('style');
                    style.textContent = `
                        .screenshot-wrapper thead {
                            position: static !important;
                        }
                        .screenshot-wrapper table {
                            width: 100%;
                            border-collapse: collapse;
                        }
                    `;
                    document.head.appendChild(style);

                    // 判断是否处于"全部交易所+全部品种"状态
                    const exchangeFilter = document.getElementById('exchangeFilter');
                    const contractFilter = document.getElementById('contractFilter');
                    const isAllExchangeAndAllProducts = exchangeFilter.value === '' && contractFilter.value === '';

                    // 如果不是全部品种状态，添加品种标题
                    if (!isAllExchangeAndAllProducts && contractFilter.value) {
                        const baseContract = contractFilter.value;
                        const expiryInfoEl = document.getElementById('expiryInfo');
                        const expiryText = expiryInfoEl ? expiryInfoEl.textContent.trim() : '';

                        // 构建标题内容
                        let titleText = baseContract;
                        if (expiryText) {
                            // 提取到期日和剩余天数信息
                            // expiryText 格式: " 到期日: 2026-04-13 (剩余28天)" 或 " 到期日: 2026-04-13"
                            const match = expiryText.match(/到期日:\s*(\d{4}-\d{2}-\d{2})(?:\s*\(剩余(\d+)天\))?/);
                            if (match) {
                                const expiryDate = match[1];
                                const remainingDays = match[2];
                                if (remainingDays) {
                                    titleText = `${baseContract}（${expiryDate} 剩余${remainingDays}天）`;
                                } else {
                                    titleText = `${baseContract}（${expiryDate}）`;
                                }
                            }
                        }

                        // 创建标题元素
                        const titleElement = document.createElement('div');
                        titleElement.style.textAlign = 'center';
                        titleElement.style.padding = '15px 20px';
                        titleElement.style.marginBottom = '20px';
                        titleElement.style.backgroundColor = '#1a1f2e';
                        titleElement.style.borderRadius = '8px';
                        titleElement.style.border = '1px solid #3a4356';

                        const titleSpan = document.createElement('span');
                        titleSpan.style.fontSize = '24px';
                        titleSpan.style.fontWeight = 'bold';
                        titleSpan.style.color = '#e6e6e6';
                        titleSpan.textContent = titleText;
                        titleElement.appendChild(titleSpan);

                        tempContainer.appendChild(titleElement);
                    }

                    if (isAllExchangeAndAllProducts) {
                        // ========== 全部交易所+全部品种状态 ==========
                        // 1. 添加盈亏统计图
                        const statisticsChartContainer = document.getElementById('statisticsChartContainer');
                        if (statisticsChartContainer.style.display !== 'none') {
                            const originalStatsChart = document.getElementById('statisticsChart');
                            if (originalStatsChart && statisticsChart) {
                                const statsImageSrc = originalStatsChart.toDataURL('image/png');

                                const statsWrapper = document.createElement('div');
                                statsWrapper.className = 'screenshot-wrapper';
                                statsWrapper.style.marginTop = '0';
                                statsWrapper.style.marginBottom = '20px';
                                statsWrapper.style.borderRadius = '8px';
                                statsWrapper.style.padding = '0';

                                // 克隆整个容器以保留标题和图例
                                const statsContainerClone = statisticsChartContainer.cloneNode(true);
                                // 替换canvas为图片
                                const statsCanvasClone = statsContainerClone.querySelector('#statisticsChart');
                                if (statsCanvasClone) {
                                    const statsImg = document.createElement('img');
                                    statsImg.src = statsImageSrc;
                                    statsImg.style.width = '100%';
                                    statsImg.style.height = '500px';
                                    statsImg.style.objectFit = 'contain';
                                    statsCanvasClone.parentNode.replaceChild(statsImg, statsCanvasClone);
                                }

                                statsWrapper.appendChild(statsContainerClone);
                                tempContainer.appendChild(statsWrapper);
                            }
                        }

                        // 2. 添加持仓比例图
                        const deltaChartContainer = document.getElementById('deltaChartContainer');
                        if (deltaChartContainer.style.display !== 'none') {
                            const originalDeltaChart = document.getElementById('deltaChart');
                            if (originalDeltaChart && deltaChart) {
                                const deltaImageSrc = originalDeltaChart.toDataURL('image/png');

                                const deltaWrapper = document.createElement('div');
                                deltaWrapper.className = 'screenshot-wrapper';
                                deltaWrapper.style.marginTop = '0';
                                deltaWrapper.style.marginBottom = '20px';
                                deltaWrapper.style.borderRadius = '8px';
                                deltaWrapper.style.padding = '0';

                                // 克隆整个容器以保留标题和图例
                                const deltaContainerClone = deltaChartContainer.cloneNode(true);
                                // 替换canvas为图片
                                const deltaCanvasClone = deltaContainerClone.querySelector('#deltaChart');
                                if (deltaCanvasClone) {
                                    const deltaImg = document.createElement('img');
                                    deltaImg.src = deltaImageSrc;
                                    deltaImg.style.width = '100%';
                                    deltaImg.style.height = '500px';
                                    deltaImg.style.objectFit = 'contain';
                                    deltaCanvasClone.parentNode.replaceChild(deltaImg, deltaCanvasClone);
                                }

                                deltaWrapper.appendChild(deltaContainerClone);
                                tempContainer.appendChild(deltaWrapper);
                            }
                        }

                        // 3. 添加持仓表格
                        const positionTableContainer = document.getElementById('positionTableContainer');
                        if (positionTableContainer.style.display !== 'none') {
                            const positionWrapper = document.createElement('div');
                            positionWrapper.className = 'screenshot-wrapper';
                            positionWrapper.style.marginTop = '0';
                            positionWrapper.style.marginBottom = '20px';

                            const positionTable = positionTableContainer.querySelector('#positionTable').cloneNode(true);
                            positionWrapper.appendChild(positionTable);

                            const positionSummary = positionTableContainer.querySelector('#tableSummary').cloneNode(true);
                            positionWrapper.appendChild(positionSummary);

                            tempContainer.appendChild(positionWrapper);
                        }

                        // 4. 添加交易记录表格
                        const tradeTableContainer = document.getElementById('tradeTableContainer');
                        if (tradeTableContainer.style.display !== 'none') {
                            const tradeWrapper = document.createElement('div');
                            tradeWrapper.className = 'screenshot-wrapper';
                            tradeWrapper.style.marginTop = '0';
                            tradeWrapper.style.marginBottom = '0';

                            const tradeTitle = tradeTableContainer.querySelector('h2').cloneNode(true);
                            tradeWrapper.appendChild(tradeTitle);

                            const tradeTable = tradeTableContainer.querySelector('#tradeTable').cloneNode(true);
                            tradeWrapper.appendChild(tradeTable);

                            tempContainer.appendChild(tradeWrapper);
                        }
                    } else {
                        // ========== 其他状态（单个交易所或单个品种）==========
                        // 添加行情图片和简评（如果显示）
                        const marketImageSection = document.getElementById('marketImageSection');
                        if (marketImageSection.style.display !== 'none') {
                            const marketWrapper = document.createElement('div');
                            marketWrapper.className = 'screenshot-wrapper';
                            marketWrapper.style.backgroundColor = '#1a1f2e';
                            marketWrapper.style.borderRadius = '8px';
                            marketWrapper.style.padding = '20px';
                            marketWrapper.style.marginBottom = '20px';
                            marketWrapper.style.border = '1px solid #3a4356';

                            // 克隆行情图片容器
                            const marketImageContainer = document.getElementById('marketImageContainer').cloneNode(true);

                            // 处理行情图片，确保跨域问题解决
                            const marketImg = marketImageContainer.querySelector('#marketImageDisplay');
                            if (marketImg && marketImg.src && !marketImg.src.startsWith('blob:')) {
                                // 使用fetch获取图片数据并转换为blob URL
                                try {
                                    const response = await fetch(marketImg.src);
                                    const blob = await response.blob();
                                    const blobUrl = URL.createObjectURL(blob);
                                    blobUrls.push(blobUrl); // 存储以便后续释放
                                    marketImg.src = blobUrl;
                                    marketImg.crossOrigin = 'anonymous';
                                    marketImg.style.display = 'inline-block';

                                    // 等待图片加载完成
                                    await new Promise((resolve, reject) => {
                                        if (marketImg.complete) {
                                            resolve();
                                        } else {
                                            marketImg.onload = resolve;
                                            marketImg.onerror = reject;
                                        }
                                    });
                                } catch (e) {
                                    console.warn('无法加载行情图片进行截图:', e);
                                }
                            } else if (marketImg) {
                                // 已经是blob URL或已经加载，直接显示
                                marketImg.style.display = 'inline-block';
                            }
                            marketWrapper.appendChild(marketImageContainer);

                            // 克隆简评区域
                            const commentSection = document.getElementById('marketCommentSection');
                            if (commentSection) {
                                const commentClone = commentSection.cloneNode(true);
                                // 将textarea内容转换为div以正确换行
                                const originalTextarea = commentSection.querySelector('#marketCommentInput');
                                const clonedTextarea = commentClone.querySelector('#marketCommentInput');
                                if (originalTextarea && clonedTextarea) {
                                    // 创建一个div来显示textarea的内容
                                    const commentDiv = document.createElement('div');
                                    commentDiv.style.width = '100%';
                                    commentDiv.style.minHeight = `${originalTextarea.scrollHeight + 20}px`;
                                    commentDiv.style.padding = '10px';
                                    commentDiv.style.backgroundColor = '#141a24';
                                    commentDiv.style.border = '1px solid #3a4356';
                                    commentDiv.style.borderRadius = '6px';
                                    commentDiv.style.color = '#e6e6e6';
                                    commentDiv.style.fontSize = '14px';
                                    commentDiv.style.fontFamily = 'inherit';
                                    commentDiv.style.whiteSpace = 'pre-wrap'; // 保留换行
                                    commentDiv.style.wordWrap = 'break-word'; // 允许单词换行
                                    commentDiv.style.lineHeight = '1.5';
                                    commentDiv.textContent = originalTextarea.value || '';

                                    // 替换textarea为div
                                    clonedTextarea.parentNode.replaceChild(commentDiv, clonedTextarea);
                                }
                                marketWrapper.appendChild(commentClone);
                            }

                            tempContainer.appendChild(marketWrapper);
                        }

                        // 添加图表（如果显示）
                        const chartSection = document.getElementById('chartSection');
                        if (chartSection.style.display !== 'none') {
                            const originalCanvas = document.getElementById('profitChart');
                            const chartImageSrc = originalCanvas.toDataURL('image/png');

                            const chartWrapper = document.createElement('div');
                            chartWrapper.style.backgroundColor = '#0c111a';
                            chartWrapper.style.borderRadius = '8px';
                            chartWrapper.style.padding = '20px';
                            chartWrapper.style.marginBottom = '20px';
                            chartWrapper.style.border = '1px solid #2a2f3a';

                            const chartHeader = document.createElement('div');
                            chartHeader.className = 'chart-header';
                            chartHeader.style.display = 'flex';
                            chartHeader.style.justifyContent = 'space-between';
                            chartHeader.style.alignItems = 'center';
                            chartHeader.style.marginBottom = '15px';
                            const chartTitle = document.createElement('h2');
                            chartTitle.className = 'chart-title';
                            chartTitle.style.color = '#c5cdd9';
                            chartTitle.style.fontSize = '18px';
                            chartTitle.style.fontWeight = '600';
                            chartTitle.textContent = '期权到期盈亏图';
                            chartHeader.appendChild(chartTitle);

                            // 添加到期日信息
                            const originalExpiryInfo = document.getElementById('expiryInfo');
                            if (originalExpiryInfo && originalExpiryInfo.textContent) {
                                const expiryInfoClone = document.createElement('span');
                                expiryInfoClone.textContent = originalExpiryInfo.textContent;
                                expiryInfoClone.style.color = '#8b9bb4';
                                expiryInfoClone.style.fontSize = '14px';
                                chartHeader.appendChild(expiryInfoClone);
                            }

                            chartWrapper.appendChild(chartHeader);

                            const chartImg = document.createElement('img');
                            chartImg.src = chartImageSrc;
                            chartImg.style.width = '100%';
                            chartImg.style.height = '256px';
                            chartImg.style.objectFit = 'contain';
                            chartImg.style.objectPosition = 'center';
                            chartImg.style.display = 'block';
                            chartWrapper.appendChild(chartImg);

                            tempContainer.appendChild(chartWrapper);
                        }

                        // 添加持仓表格（如果显示）
                        const positionTableContainer = document.getElementById('positionTableContainer');
                        if (positionTableContainer.style.display !== 'none') {
                            const positionWrapper = document.createElement('div');
                            positionWrapper.className = 'screenshot-wrapper';
                            positionWrapper.style.marginTop = '0';
                            positionWrapper.style.marginBottom = '0';

                            const positionTable = positionTableContainer.querySelector('#positionTable').cloneNode(true);
                            positionWrapper.appendChild(positionTable);

                            const positionSummary = positionTableContainer.querySelector('#tableSummary').cloneNode(true);
                            positionWrapper.appendChild(positionSummary);

                            tempContainer.appendChild(positionWrapper);
                        }

                        // 添加交易记录表格（如果显示）
                        const tradeTableContainer = document.getElementById('tradeTableContainer');
                        if (tradeTableContainer.style.display !== 'none') {
                            const tradeWrapper = document.createElement('div');
                            tradeWrapper.className = 'screenshot-wrapper';
                            tradeWrapper.style.marginTop = '0';
                            tradeWrapper.style.marginBottom = '0';

                            const tradeTitle = tradeTableContainer.querySelector('h2').cloneNode(true);
                            tradeWrapper.appendChild(tradeTitle);

                            const tradeTable = tradeTableContainer.querySelector('#tradeTable').cloneNode(true);
                            tradeWrapper.appendChild(tradeTable);

                            tempContainer.appendChild(tradeWrapper);
                        }
                    }

                    document.body.appendChild(tempContainer);
                    // 等待图表渲染完成
                    await new Promise(r => setTimeout(r, 100));
                    await new Promise(r => requestAnimationFrame(r));

                    const canvas = await html2canvas(tempContainer, {
                        backgroundColor: '#0a0e14',
                        scale: 2, // 降低scale以减少内存占用（原来是5，现在2，减少约84%）
                        useCORS: true,
                        logging: false,
                        allowTaint: true,
                        onclone: function(clonedDoc) {
                            // 临时增加字体大小和颜色亮度，截图完成后会自动恢复
                            clonedDoc.querySelectorAll('*').forEach(el => {
                                const style = window.getComputedStyle(el);
                                if (style.fontSize) {
                                    const currentSize = parseFloat(style.fontSize);
                                    el.style.fontSize = `${currentSize * 1.15}px`;
                                }
                            });
                        }
                    });

                    document.body.removeChild(tempContainer);
                    document.head.removeChild(style);

                    canvas.toBlob(async (blob) => {
                        try {
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                            // 显示成功状态
                            const statusSpan = document.getElementById('screenshotStatus');
                            statusSpan.textContent = '截图已复制';
                            setTimeout(() => {
                                statusSpan.textContent = '';
                            }, 2000);
                        } catch (e) {
                            const statusSpan = document.getElementById('screenshotStatus');
                            statusSpan.textContent = '复制失败';
                            statusSpan.style.color = '#f44336';
                            setTimeout(() => {
                                statusSpan.textContent = '';
                                statusSpan.style.color = '#4caf50';
                            }, 2000);
                        } finally {
                            btn.disabled = false;
                            btn.textContent = '截图';
                        }
                    });

                    // 释放blob URL
                    blobUrls.forEach(url => URL.revokeObjectURL(url));
                } catch (e) {
                    console.error('截图错误:', e);
                    const statusSpan = document.getElementById('screenshotStatus');
                    statusSpan.textContent = '截图失败';
                    statusSpan.style.color = '#f44336';
                    setTimeout(() => {
                        statusSpan.textContent = '';
                        statusSpan.style.color = '#4caf50';
                    }, 2000);
                    btn.disabled = false;
                    btn.textContent = '截图';
                }
            });

        // ========== 日期选择和CSV文件管理 ==========
        let currentDate = null;
        let currentCalendarDate = new Date();
        let availableDates = new Set();

        // 初始化日历
        async function initCalendar() {
            // 加载当前月份的可用日期
            const year = currentCalendarDate.getFullYear();
            const month = currentCalendarDate.getMonth() + 1;
            await loadAvailableDates(year, month);

            // 显示日历容器
            const calendarContainer = document.getElementById('calendarContainer');
            calendarContainer.style.display = 'block';

            // 隐藏交易计划按钮
            window.showTradingPlanButton(false);

            // 初始化年份和月份选择器
            initCalendarSelectors();

            // 渲染日历
            renderCalendar();

            // 绑定导航按钮事件
            document.getElementById('prevMonth').addEventListener('click', async () => {
                currentCalendarDate.setMonth(currentCalendarDate.getMonth() - 1);
                updateSelectorValues();
                // 切换月份时加载该月的数据
                const year = currentCalendarDate.getFullYear();
                const month = currentCalendarDate.getMonth() + 1;
                await loadAvailableDates(year, month);
                renderCalendar();
            });

            document.getElementById('nextMonth').addEventListener('click', async () => {
                currentCalendarDate.setMonth(currentCalendarDate.getMonth() + 1);
                updateSelectorValues();
                // 切换月份时加载该月的数据
                const year = currentCalendarDate.getFullYear();
                const month = currentCalendarDate.getMonth() + 1;
                await loadAvailableDates(year, month);
                renderCalendar();
            });
        }

        // 加载可用日期（可选年月参数）
        async function loadAvailableDates(year = null, month = null) {
            try {
                let url = `/api/list_saved_dates?account=${currentAccount}`;
                if (year !== null && month !== null) {
                    url += `&year=${year}&month=${month}`;
                }
                const response = await fetch(url);
                const result = await response.json();
                if (result.success && result.dates) {
                    // 如果指定了年月，只更新该月的日期；否则清空并重新设置
                    if (year !== null && month !== null) {
                        // 先移除该月的旧数据，再添加新数据
                        availableDates = new Set([...availableDates].filter(date => {
                            const match = date.match(/^(\d{4})\.(\d{2})/);
                            return match && (parseInt(match.group(1)) !== year || parseInt(match.group(2)) !== month);
                        }));
                    } else {
                        availableDates.clear();
                    }
                    // 添加新日期
                    result.dates.forEach(date => availableDates.add(date));
                    }
            } catch (error) {
                console.error('加载可用日期失败:', error);
            }
        }

        // 初始化日历选择器
        function initCalendarSelectors() {
            const yearSelect = document.getElementById('yearSelect');
            const monthSelect = document.getElementById('monthSelect');
            const currentYear = new Date().getFullYear();

            // 年份选择器：从当前年份前5年到后5年
            yearSelect.innerHTML = '';
            for (let year = currentYear - 5; year <= currentYear + 5; year++) {
                const option = document.createElement('option');
                option.value = year;
                option.textContent = `${year}年`;
                yearSelect.appendChild(option);
            }

            // 月份选择器
            monthSelect.innerHTML = '';
            const monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
            for (let i = 0; i < 12; i++) {
                const option = document.createElement('option');
                option.value = i;
                option.textContent = monthNames[i];
                monthSelect.appendChild(option);
            }

            // 设置默认值为当前日期
            yearSelect.value = currentYear;
            monthSelect.value = new Date().getMonth();

            // 绑定选择器事件
            yearSelect.addEventListener('change', async () => {
                currentCalendarDate.setFullYear(parseInt(yearSelect.value));
                // 切换年份时加载当前月的数据
                const year = currentCalendarDate.getFullYear();
                const month = currentCalendarDate.getMonth() + 1;
                await loadAvailableDates(year, month);
                renderCalendar();
            });

            monthSelect.addEventListener('change', async () => {
                currentCalendarDate.setMonth(parseInt(monthSelect.value));
                // 切换月份时加载该月的数据
                const year = currentCalendarDate.getFullYear();
                const month = currentCalendarDate.getMonth() + 1;
                await loadAvailableDates(year, month);
                renderCalendar();
            });
        }

        // 更新选择器值（用于导航按钮）
        function updateSelectorValues() {
            const yearSelect = document.getElementById('yearSelect');
            const monthSelect = document.getElementById('monthSelect');
            yearSelect.value = currentCalendarDate.getFullYear();
            monthSelect.value = currentCalendarDate.getMonth();
        }

        // 渲染日历
        function renderCalendar() {
            const year = currentCalendarDate.getFullYear();
            const month = currentCalendarDate.getMonth();

            // 更新选择器值
            updateSelectorValues();

            // 获取该月的第一天和最后一天
            const firstDay = new Date(year, month, 1);
            const lastDay = new Date(year, month + 1, 0);
            const startingDay = firstDay.getDay();
            const totalDays = lastDay.getDate();

            // 生成日历日期
            const calendarDays = document.getElementById('calendarDays');
            calendarDays.innerHTML = '';

            // 今天的日期
            const today = new Date();
            const todayStr = formatDateForCalendar(today);

            // 填充空白天数
            for (let i = 0; i < startingDay; i++) {
                const emptyDay = document.createElement('div');
                emptyDay.className = 'calendar-day empty';
                calendarDays.appendChild(emptyDay);
            }

            // 填充日期
            for (let day = 1; day <= totalDays; day++) {
                const dateCell = document.createElement('div');
                dateCell.className = 'calendar-day';
                dateCell.textContent = day;

                // 构建日期字符串
                const dateStr = formatDateForCalendar(new Date(year, month, day));

                // 获取星期几（0=周日, 6=周六）
                const dayOfWeek = new Date(year, month, day).getDay();
                // 标记周末（周六、周日）
                if (dayOfWeek === 0 || dayOfWeek === 6) {
                    dateCell.classList.add('weekend');
                }

                // 标记今天
                if (dateStr === todayStr) {
                    dateCell.classList.add('today');
                }

                // 检查是否有数据
                if (availableDates.has(dateStr)) {
                    dateCell.classList.add('has-data');
                }

                // 点击事件
                dateCell.addEventListener('click', () => handleDateClick(dateStr, day, month, year));

                calendarDays.appendChild(dateCell);
            }
        }

        // 格式化日期为 YYYY.MM.DD
            function formatDateForCalendar(date) {
                const year = date.getFullYear();
                const month = String(date.getMonth() + 1).padStart(2, '0');
                const day = String(date.getDate()).padStart(2, '0');
                return `${year}.${month}.${day}`;
            }

            // 格式化日期为 YYYY.MM.DD 格式
            function formatDate(year, month, day) {
                return `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`;
            }

        // 处理日期点击
        async function handleDateClick(dateStr, day, month, year) {
            // 检查是否为周末（0=周日, 6=周六）
            const date = new Date(year, month, day);
            const dayOfWeek = date.getDay();
            if (dayOfWeek === 0 || dayOfWeek === 6) {
                // 周末不可选择
                return;
            }

            const hasData = availableDates.has(dateStr);

            if (hasData) {
                // 有数据，直接加载
                await loadCsvFiles(dateStr);
                // 隐藏日历
                document.getElementById('calendarContainer').style.display = 'none';
                // 选中该日期
                markSelectedDate(day, month, year);
            } else {
                // 无数据，显示上传弹窗
                showUploadModal(dateStr);
            }
        }

        // 标记选中的日期
        function markSelectedDate(day, month, year) {
            const days = document.querySelectorAll('.calendar-day');
            days.forEach(d => {
                d.classList.remove('selected');
            });
            const selectedDate = new Date(year, month, day);
            const index = selectedDate.getDay() + day - 1;
            if (days[index]) {
                days[index].classList.add('selected');
            }
        }

        // 显示日期选择器
        function showDateSelector() {
            const modal = document.createElement('div');
            modal.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background-color: rgba(0, 0, 0, 0.7);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 9999;
            `;

            const content = document.createElement('div');
            content.style.cssText = `
                background-color: #1a1f2e;
                border-radius: 12px;
                padding: 30px;
                min-width: 400px;
                box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
                border: 1px solid #3a4356;
            `;

            const title = document.createElement('h2');
            title.textContent = '选择数据日期';
            title.style.cssText = `
                color: #ffffff;
                font-size: 24px;
                margin-bottom: 20px;
                text-align: center;
            `;

            const dateInput = document.createElement('input');
            dateInput.type = 'date';
            const today = new Date().toISOString().split('T')[0];
            dateInput.max = today;
            dateInput.value = today;
            dateInput.style.cssText = `
                width: 100%;
                padding: 12px;
                font-size: 16px;
                background-color: #141a24;
                border: 1px solid #3a4356;
                border-radius: 6px;
                color: #e6e6e6;
                margin-bottom: 20px;
                box-sizing: border-box;
            `;

            const confirmBtn = document.createElement('button');
            confirmBtn.textContent = '确认';
            confirmBtn.style.cssText = `
                width: 100%;
                padding: 12px;
                font-size: 16px;
                background-color: #2196f3;
                color: white;
                border: none;
                border-radius: 6px;
                cursor: pointer;
                transition: background-color 0.3s;
            `;
            confirmBtn.onmouseover = () => confirmBtn.style.backgroundColor = '#1976d2';
            confirmBtn.onmouseout = () => confirmBtn.style.backgroundColor = '#2196f3';

            confirmBtn.onclick = async function() {
                const selectedDate = dateInput.value;
                if (!selectedDate) {
                    alert('请选择日期');
                    return;
                }

                const dateStr = formatDateStr(selectedDate);
                currentDate = dateStr;

                // 检查是否有保存的CSV文件
                const hasData = await checkCsvFilesExist(dateStr);

                if (hasData) {
                    await loadCsvFiles(dateStr);
                    document.body.removeChild(modal);
                } else {
                    document.body.removeChild(modal);
                    showUploadModal(dateStr);
                }
            };

            content.appendChild(title);
            content.appendChild(dateInput);
            content.appendChild(confirmBtn);
            modal.appendChild(content);
            document.body.appendChild(modal);
        }

        // 显示文件上传模态框
        function showUploadModal(dateStr) {
            const modal = document.createElement('div');
            modal.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background-color: rgba(0, 0, 0, 0.7);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 9999;
            `;

            const content = document.createElement('div');
            content.style.cssText = `
                background-color: #1a1f2e;
                border-radius: 12px;
                padding: 30px;
                min-width: 500px;
                box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
                border: 1px solid #3a4356;
            `;

            const title = document.createElement('h2');
            title.textContent = `上传数据文件 (${dateStr})`;
            title.style.cssText = `
                color: #ffffff;
                font-size: 24px;
                margin-bottom: 20px;
                text-align: center;
            `;

            const uploadContainer = document.createElement('div');
            uploadContainer.innerHTML = `
                <div style="margin-bottom: 15px;">
                    <label style="color: #c5cdd9; display: block; margin-bottom: 8px;">持仓敏感度 CSV：</label>
                    <input type="file" id="csvFile1" accept=".csv" style="width: 100%; padding: 10px; background: #141a24; border: 1px solid #3a4356; border-radius: 4px; color: #e6e6e6;">
                </div>
                <div style="margin-bottom: 15px;">
                    <label style="color: #c5cdd9; display: block; margin-bottom: 8px;">实时持仓 CSV：</label>
                    <input type="file" id="csvFile2" accept=".csv" style="width: 100%; padding: 10px; background: #141a24; border: 1px solid #3a4356; border-radius: 4px; color: #e6e6e6;">
                </div>
                <div style="margin-bottom: 20px;">
                    <label style="color: #c5cdd9; display: block; margin-bottom: 8px;">交易记录 CSV：</label>
                    <input type="file" id="csvFile3" accept=".csv" style="width: 100%; padding: 10px; background: #141a24; border: 1px solid #3a4356; border-radius: 4px; color: #e6e6e6;">
                </div>
            `;

            const buttonContainer = document.createElement('div');
            buttonContainer.style.cssText = `display: flex; gap: 10px;`;

            const confirmBtn = document.createElement('button');
            confirmBtn.textContent = '确认上传';
            confirmBtn.style.cssText = `
                flex: 1;
                padding: 12px;
                font-size: 16px;
                background-color: #2196f3;
                color: white;
                border: none;
                border-radius: 6px;
                cursor: pointer;
                transition: background-color 0.3s;
            `;
            confirmBtn.onmouseover = () => confirmBtn.style.backgroundColor = '#1976d2';
            confirmBtn.onmouseout = () => confirmBtn.style.backgroundColor = '#2196f3';

            const cancelBtn = document.createElement('button');
            cancelBtn.textContent = '取消';
            cancelBtn.style.cssText = `
                flex: 1;
                padding: 12px;
                font-size: 16px;
                background-color: #f44336;
                color: white;
                border: none;
                border-radius: 6px;
                cursor: pointer;
                transition: background-color 0.3s;
            `;
            cancelBtn.onmouseover = () => cancelBtn.style.backgroundColor = '#d32f2f';
            cancelBtn.onmouseout = () => cancelBtn.style.backgroundColor = '#f44336';

            cancelBtn.onclick = function() {
                document.body.removeChild(modal);
                // 显示日历
                document.getElementById('calendarContainer').style.display = 'block';
                // 隐藏交易计划按钮
                window.showTradingPlanButton(false);
            };

            confirmBtn.onclick = async function() {
                // 从 uploadContainer 中获取文件输入元素
                const fileInput1 = uploadContainer.querySelector('#csvFile1');
                const fileInput2 = uploadContainer.querySelector('#csvFile2');
                const fileInput3 = uploadContainer.querySelector('#csvFile3');

                const file1 = fileInput1 ? fileInput1.files[0] : null;
                const file2 = fileInput2 ? fileInput2.files[0] : null;
                const file3 = fileInput3 ? fileInput3.files[0] : null;

                if (!file1 || !file2 || !file3) {
                    alert('请选择所有三个CSV文件');
                    return;
                }

                await saveCsvFiles(dateStr, file1, file2, file3);
                await loadCsvFiles(dateStr);
                document.body.removeChild(modal);
                // 隐藏日历
                document.getElementById('calendarContainer').style.display = 'none';
            };

            buttonContainer.appendChild(confirmBtn);
            buttonContainer.appendChild(cancelBtn);

            content.appendChild(title);
            content.appendChild(uploadContainer);
            content.appendChild(buttonContainer);
            modal.appendChild(content);
            document.body.appendChild(modal);
        }

            // 格式化日期 YYYY-MM-DD -> YYYY.MM.DD
            function formatDateStr(dateStr) {
                return dateStr.replace(/-/g, '.');
            }

            // 检查CSV文件是否存在
            async function checkCsvFilesExist(dateStr) {
                try {
                    const response = await fetch(`${BASE_URL}/check_csv_files/${dateStr}?account=${currentAccount}`);
                    const result = await response.json();
                    return result.success && result.exists;
                } catch (error) {
                    console.warn('检查CSV文件失败:', error);
                    return false;
                }
            }

            // 保存CSV文件到服务器
            async function saveCsvFiles(dateStr, file1, file2, file3) {
                const formData = new FormData();
                
                // 添加账户参数
                formData.append('account', currentAccount);

                // file1: 持仓敏感度 CSV
                const sensitivityFile = new File([file1], '持仓敏感度.csv', { type: file1.type });
                formData.append('file1', sensitivityFile);

                // file2: 实时持仓 CSV
                const realtimeFile = new File([file2], '实时持仓.csv', { type: file2.type });
                formData.append('file2', realtimeFile);

                // file3: 交易记录 CSV
                const tradeFile = new File([file3], '交易记录.csv', { type: file3.type });
                formData.append('file3', tradeFile);

                try {
                    const response = await fetch(`${BASE_URL}/save_csv_files/${dateStr}`, {
                        method: 'POST',
                        body: formData
                    });
                    const result = await response.json();
                    if (!result.success) {
                        throw new Error(result.error || '保存失败');
                    }
                    } catch (error) {
                    console.error('保存CSV文件失败:', error);
                    alert('保存CSV文件失败: ' + error.message);
                    throw error;
                }
            }

            // 从服务器加载CSV文件
            async function loadCsvFiles(dateStr) {
                try {
                    const response = await fetch(`${BASE_URL}/load_csv_files/${dateStr}?account=${currentAccount}`);
                    const result = await response.json();

                    if (!result.success || !result.data) {
                        throw new Error(result.error || '加载失败');
                    }

                    // 保存当前选择的日期到全局变量（用于生成Excel）
                    window.currentDisplayDate = dateStr;

                    // 保存日期到 uploadedDates
                    uploadedDates.file1 = dateStr;
                    uploadedDates.file2 = dateStr;
                    uploadedDates.file3 = dateStr;

                    // 处理三个CSV文件
                    const { realtime, sensitivity, trade } = result.data;

                    if (realtime) {
                        processRealtimeCsv(realtime);
                        realTimeFileUploaded = true;
                    }
                    if (sensitivity) {
                        processSensitivityCsv(sensitivity);
                        sensitivityFileUploaded = true;
                    }
                    if (trade) {
                        processTradeCsv(trade);
                        tradeFileUploaded = true;
                    }

                    // 所有文件处理完成后，更新UI
                    // 将日期添加到可用日期集合
                    availableDates.add(dateStr);

                    // 更新日期显示
                    const fileDateEl = document.getElementById('fileDate');
                    if (fileDateEl) {
                        fileDateEl.textContent = dateStr;
                    }

                    // 加载交易所品种映射和合约乘数数据
                    await loadExchangeProductMap();
                    await loadContractMultiplierData();

                    updateExchangeAndContractFilter();
                    filterSection.style.display = 'flex';

                    // 初始化品种筛选器（需要在渲染表格之前初始化，确保selectedProducts已填充）
                    initProductFilter();

                    // 显示返回按钮
                    document.getElementById('backBtn').style.display = 'flex';

                    // 显示持仓表格容器
                    positionTableContainer.style.display = 'block';
                    // 显示持仓表格
                    renderPositionTable();

                    // 显示交易记录表格（必须在initProductFilter之后调用）
                    renderTradeTable(tradeData);
                    tradeTableContainer.style.display = 'block';
                    document.getElementById('screenshotBtn').style.display = 'inline-block';

                    // 自动显示全部交易所的统计图表
                    if (sensitivityFileUploaded) {
                        showStatisticsChart(null, 'all');
                    }

                    // 显示交易计划按钮并更新数量
                    window.showTradingPlanButton(true);
                    await window.updateTradingPlanCount();
                } catch (error) {
                    console.error('加载CSV文件失败:', error);
                    alert('加载CSV文件失败: ' + error.message);
                }
            }

            // 处理实时持仓CSV
            function processRealtimeCsv(csvText) {
                const rows = csvText.split('\n');
                const headers = rows[0].split(',').map(h => h.trim());
                const columnIndex = {};
                headers.forEach((h, i) => columnIndex[h.trim()] = i);

                realTimeData = {};
                for (let i = 1; i < rows.length; i++) {
                    const row = rows[i].trim();
                    if (!row) continue;
                    const cells = row.split(',');
                    const code = cells[columnIndex['合约代码']]?.trim() || '';
                    realTimeData[code] = {
                        latestPrice: parseFloat(cells[columnIndex['最新价']] || 0) || 0,
                        avgPrice: parseFloat(cells[columnIndex['开仓均价']] || 0) || 0,
                        ratio: parseFloat(cells[columnIndex['比例']] || 0) || 0
                    };
                }

                }

            // 处理持仓敏感度CSV
            function processSensitivityCsv(csvText) {
                const rows = csvText.split('\n');
                const headers = rows[0].split(',').map(h => h.trim());
                const columnIndex = {};
                headers.forEach((h, i) => columnIndex[h.trim()] = i);

                allContracts = [];
                allBaseContractsSet.clear();

                for (let i = 1; i < rows.length; i++) {
                    const row = rows[i].trim();
                    if (!row) continue;
                    const cells = row.split(',');

                    const code = cells[columnIndex['合约代码']]?.trim() || '';

                    // 提取基础合约代码（使用统一的 extractBaseContract 函数）
                    const baseContract = extractBaseContract(code);
                    const prefix = extractOptionPrefix(code);
                    const multiplier = prefix && contractMultiplierData[prefix] ? contractMultiplierData[prefix] : 1;

                    allContracts.push({
                        code: code,
                        baseContract: baseContract,
                        direction: cells[columnIndex['买卖']]?.trim() || '',
                        position: parseInt(cells[columnIndex['总持仓']] || 0) || 0,
                        floatingPnl: parseFloat(cells[columnIndex['浮动盈亏']] || 0),
                        optionValue: parseFloat(cells[columnIndex['期权市值']] || 0),
                        margin: parseFloat(cells[columnIndex['占用保证金']] || 0),
                        dollarDelta: parseFloat(cells[columnIndex['$Delta']] || 0),
                        delta: parseFloat(cells[columnIndex['Delta']] || 0),
                        gamma: parseFloat(cells[columnIndex['Gamma']] || 0),
                        latestPrice: (realTimeData[code] || {}).latestPrice || 0,
                        avgPrice: (realTimeData[code] || {}).avgPrice || 0,
                        ratio: (realTimeData[code] || {}).ratio || 0,
                        multiplier: multiplier
                    });

                    allBaseContractsSet.add(baseContract);
                }

                }

            // 处理交易记录CSV
            function processTradeCsv(csvText) {
                const lines = csvText.split('\n');
                const requiredColumns = ['合约代码', '买卖', '开平', '报单价格', '报单数量', '成交均价', '成交数量', '成交时间', '手续费', '平仓盈亏(逐笔)'];
                const firstLine = lines[0].trim();
                const headers = firstLine.split(',').map(h => h.trim());
                const columnIndex = {};
                headers.forEach((h, i) => columnIndex[h.trim()] = i);

                tradeData = [];
                for (let i = 1; i < lines.length; i++) {
                    const line = lines[i].trim();
                    if (!line) continue;
                    const cells = line.split(',');
                    const contractCode = cells[columnIndex['合约代码']]?.trim() || '';
                    const buySell = cells[columnIndex['买卖']]?.trim() || '';
                    const openClose = cells[columnIndex['开平']]?.trim() || '';
                    const orderPrice = parseFloat(cells[columnIndex['报单价格']] || 0);
                    const orderQuantity = parseInt(cells[columnIndex['报单数量']] || 0);
                    const avgPrice = parseFloat(cells[columnIndex['成交均价']] || 0);
                    const filledQuantity = parseInt(cells[columnIndex['成交数量']] || 0);
                    const tradeTime = cells[columnIndex['成交时间']]?.trim() || '';
                    const fee = parseFloat(cells[columnIndex['手续费']] || 0);
                    const profitLoss = cells[columnIndex['平仓盈亏(逐笔)']]?.trim() || '';

                    tradeData.push({
                        contractCode,
                        buySell,
                        openClose,
                        orderPrice,
                        orderQuantity,
                        avgPrice,
                        filledQuantity,
                        tradeTime,
                        fee,
                        profitLoss
                    });

                    // 提取基础合约代码（使用统一的 extractBaseContract 函数）
                    const baseContract = extractBaseContract(contractCode);
                    // 只有在合约代码不为空时才添加到品种集合
                    if (baseContract) {
                        allBaseContractsSet.add(baseContract);
                    }
                }
            }

            // ========== 交易所品种映射管理 ==========
            const mappingButton = document.createElement('button');
            mappingButton.textContent = '⚙️ 映射设置';
            mappingButton.style.cssText = `
                position: fixed;
                right: 20px;
                top: 50%;
                transform: translateY(-50%) translateX(100px);
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white;
                border: none;
                border-radius: 25px 0 0 25px;
                padding: 15px 25px;
                font-size: 14px;
                cursor: pointer;
                box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3);
                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                z-index: 9999;
                font-weight: 600;
            `;
            document.body.appendChild(mappingButton);

            // 鼠标移到右边时显示按钮
            document.addEventListener('mousemove', (e) => {
                const threshold = window.innerWidth - 100;
                if (e.clientX > threshold) {
                    mappingButton.style.transform = 'translateY(-50%) translateX(0)';
                } else {
                    mappingButton.style.transform = 'translateY(-50%) translateX(100px)';
                }
            });

            // 点击按钮显示弹窗
            mappingButton.addEventListener('click', () => {
                showMappingModal();
            });

            // 显示映射管理弹窗
            async function showMappingModal() {
                // 确保已加载交易所品种映射
                if (!exchangeProductCache) {
                    await loadExchangeProductMap();
                }

                const response = await fetch(`${BASE_URL}/exchange_products');
                const result = await response.json();
                if (!result.success || !result.data) {
                    alert('加载交易所品种映射失败');
                    return;
                }

                // 使用全局映射的深拷贝
                const mapping = JSON.parse(JSON.stringify(result.data || {}));

                const modal = document.createElement('div');
                modal.style.cssText = `
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background-color: rgba(0, 0, 0, 0.7);
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    z-index: 10000;
                `;

                const content = document.createElement('div');
                content.style.cssText = `
                    background: linear-gradient(135deg, #1a1f2e 0%, #252b3d 100%);
                    border-radius: 20px;
                    padding: 40px;
                    min-width: 700px;
                    max-width: 900px;
                    max-height: 80vh;
                    overflow-y: auto;
                    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
                    border: 2px solid #3a4356;
                `;

                const title = document.createElement('h2');
                title.textContent = '交易所品种映射管理';
                title.style.cssText = `
                    color: #ffffff;
                    font-size: 28px;
                    margin-bottom: 30px;
                    text-align: center;
                    font-weight: 600;
                `;

                const mappingList = document.createElement('div');
                mappingList.style.cssText = `
                    margin-bottom: 20px;
                `;

                // 渲染现有的映射
                renderMappingList(mappingList, mapping);

                const buttonContainer = document.createElement('div');
                buttonContainer.style.cssText = `
                    display: flex;
                    gap: 15px;
                    justify-content: center;
                    margin-top: 20px;
                `;

                const addButton = document.createElement('button');
                addButton.textContent = '+ 交易所';
                addButton.style.cssText = `
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: white;
                    border: none;
                    border-radius: 10px;
                    padding: 12px 30px;
                    font-size: 16px;
                    cursor: pointer;
                    transition: all 0.3s;
                    font-weight: 600;
                `;
                addButton.addEventListener('click', () => {
                    addNewExchange(mappingList, mapping);
                });

                const refreshButton = document.createElement('button');
                refreshButton.textContent = '🔄 在线更新';
                refreshButton.style.cssText = `
                    background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
                    color: white;
                    border: none;
                    border-radius: 10px;
                    padding: 12px 30px;
                    font-size: 16px;
                    cursor: pointer;
                    transition: all 0.3s;
                    font-weight: 600;
                `;
                refreshButton.addEventListener('click', async () => {
                    await refreshExchangeMapping(container);
                });

                const saveButton = document.createElement('button');
                saveButton.textContent = '保存修改';
                saveButton.style.cssText = `
                    background: linear-gradient(135deg, #56ab2f 0%, #a8e063 100%);
                    color: white;
                    border: none;
                    border-radius: 10px;
                    padding: 12px 30px;
                    font-size: 16px;
                    cursor: pointer;
                    transition: all 0.3s;
                    font-weight: 600;
                `;
                saveButton.addEventListener('click', async () => {
                    await saveMapping(mapping, mappingList);
                });

                const cancelButton = document.createElement('button');
                cancelButton.textContent = '取消';
                cancelButton.style.cssText = `
                    background: linear-gradient(135deg, #ed213a 0%, #93291e 100%);
                    color: white;
                    border: none;
                    border-radius: 10px;
                    padding: 12px 30px;
                    font-size: 16px;
                    cursor: pointer;
                    transition: all 0.3s;
                    font-weight: 600;
                `;
                cancelButton.addEventListener('click', () => {
                    modal.remove();
                });

                buttonContainer.appendChild(addButton);
                buttonContainer.appendChild(refreshButton);
                buttonContainer.appendChild(saveButton);
                buttonContainer.appendChild(cancelButton);

                content.appendChild(title);
                content.appendChild(mappingList);
                content.appendChild(buttonContainer);
                modal.appendChild(content);

                // 点击背景关闭弹窗
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) {
                        modal.remove();
                    }
                });

                document.body.appendChild(modal);
            }

            // 渲染映射列表
            function renderMappingList(container, mapping) {
                container.innerHTML = '';

                for (const [exchange, products] of Object.entries(mapping)) {
                    const exchangeDiv = document.createElement('div');
                    exchangeDiv.style.cssText = `
                        background: #1c2538;
                        border-radius: 12px;
                        padding: 20px;
                        margin-bottom: 15px;
                        border: 1px solid #3a4356;
                    `;

                    const exchangeHeader = document.createElement('div');
                    exchangeHeader.style.cssText = `
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        margin-bottom: 15px;
                    `;

                    const exchangeTitle = document.createElement('h3');
                    exchangeTitle.textContent = exchange;
                    exchangeTitle.style.cssText = `
                        color: #ffffff;
                        font-size: 18px;
                        margin: 0;
                        font-weight: 600;
                    `;

                    const deleteExchangeBtn = document.createElement('button');
                    deleteExchangeBtn.textContent = '🗑️';
                    deleteExchangeBtn.style.cssText = `
                        background: linear-gradient(135deg, #ed213a 0%, #93291e 100%);
                        color: white;
                        border: none;
                        border-radius: 6px;
                        padding: 6px 10px;
                        font-size: 14px;
                        cursor: pointer;
                        transition: all 0.3s;
                        font-weight: 600;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    `;
                    deleteExchangeBtn.addEventListener('mouseover', () => {
                        deleteExchangeBtn.style.transform = 'scale(1.1)';
                        deleteExchangeBtn.style.boxShadow = '0 4px 12px rgba(237, 33, 58, 0.4)';
                    });
                    deleteExchangeBtn.addEventListener('mouseout', () => {
                        deleteExchangeBtn.style.transform = 'scale(1)';
                        deleteExchangeBtn.style.boxShadow = 'none';
                    });
                    deleteExchangeBtn.addEventListener('click', () => {
                        deleteExchange(mapping, exchange, container);
                    });

                    exchangeHeader.appendChild(exchangeTitle);
                    exchangeHeader.appendChild(deleteExchangeBtn);

                    const productsContainer = document.createElement('div');
                    productsContainer.style.cssText = `
                        display: flex;
                        flex-wrap: wrap;
                        gap: 10px;
                    `;

                    products.forEach(product => {
                        const productTag = document.createElement('div');
                        productTag.textContent = product;
                        productTag.style.cssText = `
                            background: #2d4a8a;
                            color: white;
                            padding: 8px 16px;
                            border-radius: 20px;
                            font-size: 14px;
                            display: flex;
                            align-items: center;
                            gap: 8px;
                            transition: all 0.3s;
                        `;

                        const deleteBtn = document.createElement('span');
                        deleteBtn.textContent = '×';
                        deleteBtn.style.cssText = `
                            cursor: pointer;
                            font-weight: bold;
                            font-size: 20px;
                            line-height: 1;
                            opacity: 0.7;
                            transition: all 0.3s;
                        `;
                        deleteBtn.addEventListener('mouseover', () => {
                            deleteBtn.style.opacity = '1';
                            deleteBtn.style.color = '#ff6b6b';
                        });
                        deleteBtn.addEventListener('mouseout', () => {
                            deleteBtn.style.opacity = '0.7';
                            deleteBtn.style.color = 'white';
                        });
                        deleteBtn.addEventListener('click', () => {
                            deleteProduct(mapping, exchange, product, container);
                        });

                        productTag.appendChild(deleteBtn);
                        productsContainer.appendChild(productTag);
                    });

                    // 添加品种的加号按钮
                    const addProductBtn = document.createElement('button');
                    addProductBtn.textContent = '+';
                    addProductBtn.style.cssText = `
                        background: linear-gradient(135deg, #2e7d32 0%, #43a047 100%);
                        color: white;
                        border: none;
                        border-radius: 50%;
                        padding: 0;
                        font-size: 20px;
                        line-height: 1;
                        cursor: pointer;
                        transition: all 0.3s;
                        font-weight: bold;
                        width: 32px;
                        height: 32px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    `;
                    addProductBtn.addEventListener('mouseover', () => {
                        addProductBtn.style.transform = 'scale(1.1)';
                        addProductBtn.style.boxShadow = '0 4px 12px rgba(46, 125, 50, 0.4)';
                    });
                    addProductBtn.addEventListener('mouseout', () => {
                        addProductBtn.style.transform = 'scale(1)';
                        addProductBtn.style.boxShadow = 'none';
                    });
                    addProductBtn.addEventListener('click', () => {
                        addProductToExchange(container, mapping, exchange);
                    });
                    productsContainer.appendChild(addProductBtn);

                    exchangeDiv.appendChild(exchangeHeader);
                    exchangeDiv.appendChild(productsContainer);
                    container.appendChild(exchangeDiv);
                }
            }

            // 添加新交易所
            function addNewExchange(container, mapping) {
                const exchange = prompt('请输入交易所名称（如：上期所、郑商所、大商所、中金所、广期所）：');
                if (!exchange) return;

                if (mapping[exchange]) {
                    alert('该交易所已存在');
                    return;
                }

                // 添加到映射
                mapping[exchange] = [];

                renderMappingList(container, mapping);
            }

            // 在已有交易所下添加品种
            function addProductToExchange(container, mapping, exchange) {
                let product = prompt(`请输入要添加到 ${exchange} 的品种名称：`);
                if (!product) return;

                product = product.trim();

                if (!product) {
                    alert('品种名称不能为空');
                    return;
                }

                if (mapping[exchange].includes(product)) {
                    alert('该品种已存在');
                    return;
                }

                // 添加到映射
                mapping[exchange].push(product);

                renderMappingList(container, mapping);
            }

            // 删除交易所
            function deleteExchange(mapping, exchange, container) {
                if (confirm(`确定要删除交易所 ${exchange} 及其所有品种吗？`)) {
                    delete mapping[exchange];
                    renderMappingList(container, mapping);
                }
            }

            // 删除品种
            function deleteProduct(mapping, exchange, product, container) {
                if (confirm(`确定要删除 ${exchange} 的品种 ${product} 吗？`)) {
                    mapping[exchange] = mapping[exchange].filter(p => p !== product);
                    // 如果交易所没有品种了，删除该交易所
                    if (mapping[exchange].length === 0) {
                        delete mapping[exchange];
                    }
                    renderMappingList(container, mapping);
                }
            }

            // 保存映射
            async function saveMapping(mapping, container) {
                try {
                    const response = await fetch(`${BASE_URL}/exchange_products`, {
                        method: 'PUT',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify(mapping)
                    });
                    const result = await response.json();
                    if (result.success && result.data) {
                        alert('交易所品种映射已保存！');

                        // 直接使用后端返回的数据（这是最新的）
                        exchangeProductCache = result.data;
                        // 更新筛选器
                        updateExchangeAndContractFilter();

                        // 刷新弹窗显示（使用最新的全局数据）
                        const freshMapping = JSON.parse(JSON.stringify(exchangeProductCache));
                        renderMappingList(container, freshMapping);
                    } else {
                        alert('保存失败：' + (result.error || '未知错误'));
                    }
                } catch (error) {
                    console.error('保存映射出错:', error);
                    alert('保存失败：' + error.message);
                }
            }

            // 从akshare在线更新映射
            async function refreshExchangeMapping(container) {
                if (!confirm('确定要从akshare数据源更新交易所和品种映射吗？\n\n这将重新从网络获取最新数据并覆盖当前配置。')) {
                    return;
                }

                try {
                    const response = await fetch(`${BASE_URL}/exchange_products/refresh`, {
                        method: 'POST'
                    });
                    const result = await response.json();
                    if (result.success && result.data) {
                        alert('已成功从akshare更新交易所和品种映射！');

                        // 更新全局缓存
                        exchangeProductCache = result.data;
                        // 更新筛选器
                        updateExchangeAndContractFilter();

                        // 刷新弹窗显示（使用最新的全局数据）
                        const freshMapping = JSON.parse(JSON.stringify(exchangeProductCache));
                        renderMappingList(container, freshMapping);
                    } else {
                        alert('在线更新失败：' + (result.error || '未知错误'));
                    }
                } catch (error) {
                    console.error('在线更新出错:', error);
                    alert('在线更新失败：' + error.message);
                }
            }

            // ========== 上传行情图片功能 ==========
            const uploadMarketBtn = document.getElementById('uploadMarketBtn');
            const marketImageInput = document.getElementById('marketImageInput');

            // 点击上传行情按钮
            uploadMarketBtn.addEventListener('click', function() {
                marketImageInput.click();
            });

            // 右键粘贴上传功能
            document.addEventListener('paste', async function(e) {
                const selectedContract = contractFilter.value;
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                if (!currentDate) {
                    alert('请先选择一个交易日期');
                    return;
                }
                if (!selectedContract) {
                    alert('请先选择一个合约品种');
                    return;
                }

                // 检查剪贴板中是否有图片
                const items = e.clipboardData?.items;
                if (!items) return;

                let imageFile = null;
                for (let i = 0; i < items.length; i++) {
                    if (items[i].type.indexOf('image') !== -1) {
                        imageFile = items[i].getAsFile();
                        break;
                    }
                }

                if (!imageFile) {
                    alert('粘贴板中没有图片，请重新上传图片');
                    return;
                }

                // 构建表单数据
                const formData = new FormData();
                formData.append('file', imageFile);
                formData.append('contract', selectedContract);
                formData.append('date', currentDate);
                formData.append('account', currentAccount);

                try {
                    // 显示上传中状态
                    uploadMarketBtn.textContent = '上传中...';
                    uploadMarketBtn.disabled = true;

                    // 发送上传请求
                    const response = await fetch(`${BASE_URL}/upload_market_image/${currentDate}`, {
                        method: 'POST',
                        body: formData
                    });

                    const result = await response.json();
                    if (result.success) {
                        // 重新加载行情图片
                        loadMarketImage(selectedContract);
                    } else {
                        alert('上传失败：' + (result.error || '未知错误'));
                    }
                } catch (error) {
                    console.error('上传行情图片出错:', error);
                    alert('上传失败：' + error.message);
                } finally {
                    // 恢复按钮状态
                    uploadMarketBtn.textContent = '行情';
                    uploadMarketBtn.disabled = false;
                }
            });

            // 文件选择变化事件
            marketImageInput.addEventListener('change', async function(e) {
                const file = e.target.files[0];
                if (!file) return;

                // 检查是否是图片文件
                if (!file.type.startsWith('image/')) {
                    alert('请选择图片文件重新上传');
                    marketImageInput.value = '';
                    return;
                }

                const selectedContract = contractFilter.value;
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                if (!currentDate) {
                    alert('请先选择一个交易日期');
                    return;
                }
                if (!selectedContract) {
                    alert('请先选择一个合约品种');
                    return;
                }

                // 构建表单数据
                const formData = new FormData();
                formData.append('file', file);
                formData.append('contract', selectedContract);
                formData.append('date', currentDate);
                formData.append('account', currentAccount);

                try {
                    // 显示上传中状态
                    uploadMarketBtn.textContent = '上传中...';
                    uploadMarketBtn.disabled = true;

                    // 发送上传请求
                    const response = await fetch(`${BASE_URL}/upload_market_image/${currentDate}`, {
                        method: 'POST',
                        body: formData
                    });

                    const result = await response.json();
                    if (result.success) {
                        // 重新加载行情图片
                        loadMarketImage(selectedContract);
                    } else {
                        alert('上传失败：' + (result.error || '未知错误'));
                    }
                } catch (error) {
                    console.error('上传行情图片出错:', error);
                    alert('上传失败：' + error.message);
                } finally {
                    // 恢复按钮状态
                    uploadMarketBtn.textContent = '行情';
                    uploadMarketBtn.disabled = false;
                    marketImageInput.value = '';
                }
            });

            // 加载行情图片
            async function loadMarketImage(contract) {
                const marketImageSection = document.getElementById('marketImageSection');
                const marketImageContainer = document.getElementById('marketImageContainer');

                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';

                try {
                    // 获取所有行情图片
                    const response = await fetch(`${BASE_URL}/get_market_images/${currentDate}/${contract}?account=${currentAccount}`);
                    const result = await response.json();

                    // 清空容器
                    marketImageContainer.innerHTML = '';

                    if (result.success && result.images && result.images.length > 0) {
                        // 显示所有图片
                        result.images.forEach((imageUrl, index) => {
                            const wrapper = document.createElement('div');
                            wrapper.className = 'market-image-wrapper';

                            // 确保使用完整的HTTP URL，添加时间戳避免缓存
                            const finalUrl = imageUrl + '&t=' + Date.now();

                            const img = document.createElement('img');
                            img.src = finalUrl;
                            img.alt = '行情图片';
                            img.crossOrigin = 'anonymous';

                            // 创建K线图按钮（只在第一张图片上显示）
                            if (index === 0) {
                                const klineBtn = document.createElement('button');
                                klineBtn.className = 'market-image-kline-btn';
                                klineBtn.innerHTML = '∷';
                                klineBtn.title = '查看K线图';
                                klineBtn.addEventListener('click', async function(e) {
                                    e.stopPropagation();
                                    await showKlineChart(contract);
                                });
                                wrapper.appendChild(klineBtn);
                            }

                            // 创建折叠按钮
                            const collapseBtn = document.createElement('button');
                            collapseBtn.className = 'market-image-collapse-btn';
                            collapseBtn.innerHTML = '▼';
                            collapseBtn.title = '折叠图片';
                            collapseBtn.addEventListener('click', async function(e) {
                                e.stopPropagation();
                                wrapper.classList.toggle('collapsed');
                                if (wrapper.classList.contains('collapsed')) {
                                    collapseBtn.innerHTML = '▲';
                                    collapseBtn.title = '展开图片';
                                } else {
                                    collapseBtn.innerHTML = '▼';
                                    collapseBtn.title = '折叠图片';
                                }
                            });

                            // 创建删除按钮
                            const deleteBtn = document.createElement('button');
                            deleteBtn.className = 'market-image-delete-btn';
                            deleteBtn.innerHTML = '×';
                            deleteBtn.title = '删除图片';
                            deleteBtn.addEventListener('click', async function(e) {
                                e.stopPropagation();
                                await deleteMarketImage(imageUrl);
                            });

                            wrapper.appendChild(img);
                            wrapper.appendChild(collapseBtn);
                            wrapper.appendChild(deleteBtn);
                            marketImageContainer.appendChild(wrapper);
                        });

                        marketImageSection.style.display = 'block';

                        // 加载行情简评
                        await loadMarketComment(contract);
                    } else {
                        // 创建占位符元素
                        const placeholder = document.createElement('p');
                        placeholder.id = 'marketImagePlaceholder';
                        placeholder.style.color = '#8c99a6';
                        placeholder.style.fontSize = '14px';
                        placeholder.textContent = '暂无行情图片';
                        marketImageContainer.appendChild(placeholder);
                        marketImageSection.style.display = 'none';

                        // 清空简评输入框
                        document.getElementById('marketCommentInput').value = '';
                    }
                } catch (error) {
                    console.error('加载行情图片出错:', error);
                    marketImageContainer.innerHTML = '';

                    // 创建占位符元素
                    const placeholder = document.createElement('p');
                    placeholder.id = 'marketImagePlaceholder';
                    placeholder.style.color = '#8c99a6';
                    placeholder.style.fontSize = '14px';
                    placeholder.textContent = '加载失败';
                    marketImageContainer.appendChild(placeholder);
                    marketImageSection.style.display = 'none';

                    // 清空简评输入框
                    document.getElementById('marketCommentInput').value = '';
                }
            }

            // 删除行情图片
            async function deleteMarketImage(imageUrl) {
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                const selectedContract = contractFilter.value;

                if (!confirm('确定要删除这张图片吗？')) {
                    return;
                }

                try {
                    // 提取文件名（支持完整URL和相对路径）
                    let fileName = imageUrl.split('/').pop();
                    // 如果URL包含查询参数，先移除它们
                    if (fileName.includes('?')) {
                        fileName = fileName.split('?')[0];
                    }

                    const response = await fetch(`${BASE_URL}/delete_market_image/${currentDate}`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ filename: fileName, account: currentAccount })
                    });

                    const result = await response.json();
                    if (result.success) {
                        // 重新加载行情图片
                        loadMarketImage(selectedContract);
                    } else {
                        alert('删除失败：' + (result.error || '未知错误'));
                    }
                } catch (error) {
                    console.error('删除行情图片出错:', error);
                    alert('删除失败：' + error.message);
                }
            }

            // 加载行情简评
            async function loadMarketComment(contract) {
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                const commentInput = document.getElementById('marketCommentInput');

                try {
                    const response = await fetch(`${BASE_URL}/get_market_comments/${currentDate}?account=${currentAccount}`);
                    const result = await response.json();

                    if (result.success && result.comments) {
                        commentInput.value = result.comments[contract] || '';
                    } else {
                        commentInput.value = '';
                    }
                } catch (error) {
                    console.error('加载行情简评出错:', error);
                    commentInput.value = '';
                }
            }

            // 保存行情简评（输入框失去焦点时自动保存）
            document.getElementById('marketCommentInput').addEventListener('blur', async function() {
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                const selectedContract = contractFilter.value;
                const commentInput = this;

                if (!currentDate || !selectedContract) {
                    return;
                }

                try {
                    const response = await fetch(`${BASE_URL}/save_market_comment/${currentDate}`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            account: currentAccount,
                            contract: selectedContract,
                            comment: commentInput.value
                        })
                    });

                    const result = await response.json();

                    if (!result.success) {
                        console.error('保存行情简评失败:', result.error);
                    }
                } catch (error) {
                    console.error('保存行情简评出错:', error);
                }
            });

            // 更新导航按钮位置，让它们紧贴内容容器两侧
            function updateNavigationButtonsPosition() {
                const container = document.querySelector('.container');
                const prevBtn = document.getElementById('prevContractBtn');
                const nextBtn = document.getElementById('nextContractBtn');

                // 确保主容器可见且按钮存在
                if (container && prevBtn && nextBtn && container.style.display !== 'none') {
                    const containerRect = container.getBoundingClientRect();
                    const buttonWidth = 50; // 按钮宽度
                    const gap = 10; // 按钮与容器的间距

                    // 计算按钮位置，确保不超出屏幕边界
                    let leftPos = containerRect.left - buttonWidth - gap;
                    let rightPos = window.innerWidth - containerRect.right - buttonWidth - gap;

                    // 如果屏幕太小，按钮可能会超出屏幕边界，设置最小间距
                    if (leftPos < 0) leftPos = 5;
                    if (rightPos < 0) rightPos = 5;

                    prevBtn.style.left = `${leftPos}px`;
                    nextBtn.style.right = `${rightPos}px`;

                    }
            }

            // 页面加载和窗口大小改变时更新按钮位置
            window.addEventListener('load', function() {
                // 延迟执行，确保所有元素都已渲染
                setTimeout(updateNavigationButtonsPosition, 100);

                // 延迟检查是否有已加载的日期，如果有则重新加载并显示图表
                setTimeout(async () => {
                    const fileDateEl = document.getElementById('fileDate');
                    const dateStr = fileDateEl ? fileDateEl.textContent.trim() : '';
                    if (dateStr && dateStr !== '') {
                        await loadCsvFiles(dateStr);
                    }
                }, 300);
            });
            window.addEventListener('resize', updateNavigationButtonsPosition);

            // ========== 交易计划功能 ==========
            
            // 当前选中的文字（用于右键菜单）
            let selectedTextForPlan = '';
            
            // 初始化交易计划功能
            function initTradingPlanFeature() {
                const marketCommentInput = document.getElementById('marketCommentInput');
                const tradingPlanButton = document.getElementById('tradingPlanButton');

                // 监听行情简评的右键菜单
                marketCommentInput.addEventListener('contextmenu', function(e) {
                    const selectedText = window.getSelection().toString().trim();

                    if (selectedText && selectedText.length > 0) {
                        e.preventDefault();
                        selectedTextForPlan = selectedText;

                        // 显示右键菜单
                        const contextMenu = document.getElementById('contextMenu');
                        contextMenu.style.display = 'block';
                        contextMenu.style.left = `${e.clientX}px`;
                        contextMenu.style.top = `${e.clientY}px`;
                    } else {
                        document.getElementById('contextMenu').style.display = 'none';
                    }
                });

                // 点击其他地方隐藏右键菜单
                document.addEventListener('click', function(e) {
                    const contextMenu = document.getElementById('contextMenu');
                    if (contextMenu && contextMenu.style.display === 'block') {
                        contextMenu.style.display = 'none';
                    }
                });

                // 浮动按钮点击事件
                tradingPlanButton.addEventListener('click', function() {
                    window.openTradingPlanModal();
                });
            }

            // 保存选中的文字为交易计划（全局函数）
            window.saveSelectionAsTradingPlan = async function() {
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                const contractFilter = document.getElementById('contractFilter');
                const selectedContract = contractFilter ? contractFilter.value : '';
                
                if (!currentDate) {
                    alert('请先选择一个有效的交易日期');
                    return;
                }
                
                if (!selectedContract) {
                    alert('请先选择一个合约品种');
                    return;
                }
                
                if (!selectedTextForPlan) {
                    alert('请先在行情简评中选中要保存的文字');
                    return;
                }
                
                try {
                    const response = await fetch(`${BASE_URL}/save_trading_plan/${currentDate}`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            account: currentAccount,
                            contract: selectedContract,
                            plan: selectedTextForPlan
                        })
                    });
                    
                    const result = await response.json();
                    
                    if (result.success) {
                        // 清空选中的文字
                        selectedTextForPlan = '';

                        // 更新交易计划数量
                        await window.updateTradingPlanCount();

                        alert('交易计划保存成功');
                    } else {
                        alert(`保存失败: ${result.error}`);
                    }
                } catch (error) {
                    console.error('保存交易计划出错:', error);
                    alert('保存失败，请重试');
                }
            }
            
            // 打开交易计划模态框（全局函数）
            window.openTradingPlanModal = async function() {
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                
                if (!currentDate) {
                    alert('请先选择一个有效的交易日期');
                    return;
                }
                
                // 加载交易计划
                await window.loadTradingPlans(currentDate);
                
                // 显示模态框
                document.getElementById('tradingPlanModal').style.display = 'flex';
            }
            
            // 关闭交易计划模态框（全局函数）
            window.closeTradingPlanModal = function() {
                document.getElementById('tradingPlanModal').style.display = 'none';
            }
            
            // 加载交易计划（全局函数）
            window.loadTradingPlans = async function(dateStr) {
                try {
                    const response = await fetch(`${BASE_URL}/get_trading_plans/${dateStr}?account=${currentAccount}`);
                    const result = await response.json();
                    
                    if (result.success) {
                        renderTradingPlanList(result.plans);
                    } else {
                        console.error('加载交易计划失败:', result.error);
                        renderTradingPlanList([]);
                    }
                } catch (error) {
                    console.error('加载交易计划出错:', error);
                    renderTradingPlanList([]);
                }
            }
            
            // 渲染交易计划列表（全局函数）
            window.renderTradingPlanList = function(plans) {
                const planListEl = document.getElementById('tradingPlanList');
                
                if (!plans || plans.length === 0) {
                    planListEl.innerHTML = '<div class="trading-plan-empty">暂无交易计划</div>';
                    return;
                }
                
                // 按时间倒序排序
                plans.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
                
                planListEl.innerHTML = plans.map(plan => `
                    <div class="trading-plan-item" data-plan-id="${plan.id}">
                        <div class="trading-plan-item-header">
                            <span class="trading-plan-contract" onclick="window.jumpToContract('${plan.contract}')">${plan.contract}</span>
                            <button class="trading-plan-delete-btn" onclick="window.deleteTradingPlan('${plan.id}')">删除</button>
                        </div>
                        <div class="trading-plan-content">${escapeHtml(plan.plan)}</div>
                    </div>
                `).join('');
            }
            
            // 删除交易计划（全局函数）
            window.deleteTradingPlan = async function(planId) {
                if (!confirm('确定要删除这条交易计划吗？')) {
                    return;
                }
                
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                
                if (!currentDate) {
                    alert('请先选择一个有效的交易日期');
                    return;
                }
                
                try {
                    const response = await fetch(`${BASE_URL}/delete_trading_plan/${currentDate}/${planId}?account=${currentAccount}`, {
                        method: 'DELETE'
                    });
                    
                    const result = await response.json();
                    
                    if (result.success) {
                        // 重新加载交易计划列表
                        await window.loadTradingPlans(currentDate);

                        // 更新交易计划数量
                        await window.updateTradingPlanCount();
                    } else {
                        alert(`删除失败: ${result.error}`);
                    }
                } catch (error) {
                    console.error('删除交易计划出错:', error);
                    alert('删除失败，请重试');
                }
            }
            
            // 跳转到品种详情（全局函数）
            window.jumpToContract = function(contract) {
                // 关闭模态框
                window.closeTradingPlanModal();
                
                // 设置品种筛选器
                const contractFilter = document.getElementById('contractFilter');
                if (contractFilter) {
                    contractFilter.value = contract;
                    
                    // 触发品种切换
                    const event = new Event('change');
                    contractFilter.dispatchEvent(event);
                }
            }
            
            // 更新交易计划数量（全局函数）
            window.updateTradingPlanCount = async function() {
                const fileDateEl = document.getElementById('fileDate');
                const currentDate = fileDateEl ? fileDateEl.textContent.trim() : '';
                
                if (!currentDate) {
                    document.getElementById('tradingPlanCount').textContent = '0';
                    return;
                }
                
                try {
                    const response = await fetch(`${BASE_URL}/get_trading_plans/${currentDate}?account=${currentAccount}`);
                    const result = await response.json();
                    
                    if (result.success) {
                        const count = result.plans ? result.plans.length : 0;
                        document.getElementById('tradingPlanCount').textContent = count.toString();
                    } else {
                        document.getElementById('tradingPlanCount').textContent = '0';
                    }
                } catch (error) {
                    console.error('更新交易计划数量出错:', error);
                    document.getElementById('tradingPlanCount').textContent = '0';
                }
            }
            
            // 显示/隐藏交易计划按钮（全局函数）
            window.showTradingPlanButton = function(show) {
                const tradingPlanButton = document.getElementById('tradingPlanButton');
                if (tradingPlanButton) {
                    tradingPlanButton.style.display = show ? 'flex' : 'none';
                }
            }
            
            // HTML 转义函数
            function escapeHtml(text) {
                const div = document.createElement('div');
                div.textContent = text;
                return div.innerHTML;
            }
            
            // 初始化交易计划功能
            initTradingPlanFeature();

            // 登录功能
            const loginOverlay = document.getElementById('loginOverlay');
            const mainContainer = document.getElementById('mainContainer');
            const loginForm = document.getElementById('loginForm');
            const loginError = document.getElementById('loginError');
            const usernameInput = document.getElementById('username');
            const passwordInput = document.getElementById('password');

            // 检查是否已登录
            async function checkLoginStatus() {
                const isLoggedIn = StorageAdapter.get('isLoggedIn');
                const authToken = StorageAdapter.get('authToken');

                if (isLoggedIn === 'true' && authToken) {
                    // 验证token有效性
                    try {
                        const response = await fetch(`${BASE_URL}/verify_token`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({ token: authToken })
                        });

                        const result = await response.json();

                        if (result.success && result.valid) {
                            showMainInterface();
                        } else {
                            // Token无效，清除登录状态
                            StorageAdapter.remove('isLoggedIn');
                            StorageAdapter.remove('authToken');
                            StorageAdapter.remove('sessionTime');
                            showLoginInterface();
                        }
                    } catch (error) {
                        console.error('验证token失败:', error);
                        showLoginInterface();
                    }
                } else {
                    showLoginInterface();
                }
            }

            // 显示登录界面
            function showLoginInterface() {
                loginOverlay.style.display = 'flex';
                mainContainer.style.display = 'none';
            }

            // 显示主界面
            function showMainInterface() {
                loginOverlay.style.display = 'none';
                mainContainer.style.display = 'block';
                // 延迟更新按钮位置，等待DOM渲染完成
                setTimeout(updateNavigationButtonsPosition, 150);
            }

            // 处理登录表单提交 - 调用后端API
            loginForm.addEventListener('submit', async function(e) {
                e.preventDefault();

                const username = usernameInput.value.trim();
                const password = passwordInput.value;

                try {
                    // 调用后端登录API
                    const response = await fetch(`${BASE_URL}/login`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ username, password })
                    });

                    const result = await response.json();

                    if (result.success) {
                        // 登录成功
                        StorageAdapter.set('isLoggedIn', 'true');
                        StorageAdapter.set('authToken', result.token);
                        StorageAdapter.set('sessionTime', Date.now().toString());

                        loginError.style.display = 'none';
                        showMainInterface();
                        // 清空输入框
                        usernameInput.value = '';
                        passwordInput.value = '';
                    } else {
                        // 登录失败
                        loginError.style.display = 'block';
                        loginError.textContent = result.error || '登录失败，请稍后重试';

                        // 添加抖动动画
                        const loginContainer = document.querySelector('.login-container');
                        loginContainer.style.animation = 'none';
                        loginContainer.offsetHeight; // 触发重排
                        loginContainer.style.animation = 'shake 0.5s ease';
                    }
                } catch (error) {
                    console.error('登录失败:', error);
                    loginError.style.display = 'block';
                    loginError.textContent = '登录失败，请检查网络连接';
                }
            });

            // 页面加载时检查登录状态
            checkLoginStatus();

            // 退出登录按钮事件
            document.getElementById('logoutBtn').addEventListener('click', function() {
                if (confirm('确定要退出登录吗？')) {
                    // 清除所有登录相关数据
                    StorageAdapter.remove('isLoggedIn');
                    StorageAdapter.remove('authToken');
                    StorageAdapter.remove('sessionTime');
                    showLoginInterface();
                }
            });
        }); // DOMContentLoaded 结束
    

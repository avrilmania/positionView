// ========== 主入口模块 ==========
// 依赖: utils.js, api.js, account.js

document.addEventListener('DOMContentLoaded', function() {
    // ========== 全局变量声明 ==========
    window.allContracts = [];
    window.tradeData = [];
    window.allBaseContractsSet = new Set();
    window.realTimeData = {};
    window.fundData = null;
    window.exchangeProductMap = {};
    window.contractMultiplierData = {};
    window.manualFuturesPrices = {};
    window.futuresPriceCache = {};
    window.isPreloading = false;
    
    // 文件上传状态
    window.realTimeFileUploaded = false;
    window.sensitivityFileUploaded = false;
    window.tradeFileUploaded = false;
    
    // 图表实例
    window.profitChart = null;
    window.statisticsChart = null;
    window.deltaChart = null;
    
    // 筛选相关
    window.selectedProducts = new Set();
    
    // 日期相关
    window.uploadedDates = { file1: null, file2: null, file3: null };
    window.availableDates = new Set();
    window.currentDisplayDate = null;
    
    // 价格相关
    window.priceDataSource = 'akshare';
    window.priceCacheTimestamp = 0;
    
    // 目录配置
    window.directoryConfig = {};
    
    // 当前账户
    window.currentAccount = 'default';
    
    // ========== 初始化 ==========
    initAccountManager();
    initLogin();
    initCalendar();
    initEventListeners();
    initTradingPlanFeature();
});

// ========== 登录功能 ==========
function initLogin() {
    const loginOverlay = document.getElementById('loginOverlay');
    const mainContainer = document.getElementById('mainContainer');
    const loginForm = document.getElementById('loginForm');
    const loginError = document.getElementById('loginError');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');

    if (!loginForm) return;

    // 检查是否已登录
    checkLoginStatus();

    // 处理登录表单提交
    loginForm.addEventListener('submit', async function(e) {
        e.preventDefault();

        const username = usernameInput.value.trim();
        const password = passwordInput.value;

        try {
            const result = await window.login(username, password);

            if (result.success) {
                localStorage.setItem('isLoggedIn', 'true');
                localStorage.setItem('authToken', result.token);
                localStorage.setItem('sessionTime', Date.now().toString());

                loginError.style.display = 'none';
                showMainInterface();
                usernameInput.value = '';
                passwordInput.value = '';
            } else {
                loginError.style.display = 'block';
                loginError.textContent = result.error || '登录失败，请稍后重试';

                const loginContainer = document.querySelector('.login-container');
                if (loginContainer) {
                    loginContainer.style.animation = 'none';
                    loginContainer.offsetHeight;
                    loginContainer.style.animation = 'shake 0.5s ease';
                }
            }
        } catch (error) {
            console.error('登录失败:', error);
            loginError.style.display = 'block';
            loginError.textContent = '登录失败，请检查网络连接';
        }
    });

    // 退出登录按钮
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', function() {
            if (confirm('确定要退出登录吗？')) {
                localStorage.removeItem('isLoggedIn');
                localStorage.removeItem('authToken');
                localStorage.removeItem('sessionTime');
                showLoginInterface();
            }
        });
    }
}

async function checkLoginStatus() {
    const isLoggedIn = localStorage.getItem('isLoggedIn');
    const authToken = localStorage.getItem('authToken');

    if (isLoggedIn === 'true' && authToken) {
        try {
            const result = await window.verifyToken(authToken);

            if (result.success && result.valid) {
                showMainInterface();
            } else {
                localStorage.removeItem('isLoggedIn');
                localStorage.removeItem('authToken');
                localStorage.removeItem('sessionTime');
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

function showLoginInterface() {
    const loginOverlay = document.getElementById('loginOverlay');
    const mainContainer = document.getElementById('mainContainer');
    if (loginOverlay) loginOverlay.style.display = 'flex';
    if (mainContainer) mainContainer.style.display = 'none';
}

function showMainInterface() {
    const loginOverlay = document.getElementById('loginOverlay');
    const mainContainer = document.getElementById('mainContainer');
    if (loginOverlay) loginOverlay.style.display = 'none';
    if (mainContainer) mainContainer.style.display = 'block';
}

// ========== 事件监听器 ==========
function initEventListeners() {
    // 返回按钮
    const backBtn = document.getElementById('backBtn');
    if (backBtn) {
        backBtn.addEventListener('click', function() {
            // 返回日历视图
            document.getElementById('calendarContainer').style.display = 'block';
            document.getElementById('filterSection').style.display = 'none';
            document.getElementById('positionTableContainer').style.display = 'none';
            document.getElementById('tradeTableContainer').style.display = 'none';
            document.getElementById('chartSection').style.display = 'none';
            document.getElementById('statisticsChartContainer').style.display = 'none';
            document.getElementById('deltaChartContainer').style.display = 'none';
            document.getElementById('productFilterContainer').style.display = 'none';
            document.getElementById('marketImageSection').style.display = 'none';
            document.getElementById('backBtn').style.display = 'none';
            document.getElementById('fileDate').textContent = '';
            
            // 隐藏资金面板
            const fundContainer = document.getElementById('fundInfoContainer');
            if (fundContainer) fundContainer.style.display = 'none';
            
            // 清空数据
            window.allContracts = [];
            window.tradeData = [];
            window.allBaseContractsSet.clear();
            
            // 隐藏导航按钮
            updateNavigationButtonsPosition();
            
            // 隐藏交易计划按钮
            if (typeof window.showTradingPlanButton === 'function') {
                window.showTradingPlanButton(false);
            }
            
            // 重新渲染日历
            if (typeof renderCalendar === 'function') {
                renderCalendar();
            }
        });
    }
    
    // 价格数据源切换按钮
    const priceSourceToggle = document.getElementById('priceSourceToggle');
    if (priceSourceToggle) {
        priceSourceToggle.addEventListener('click', function() {
            const sources = ['akshare', 'eastmoney'];
            const currentIndex = sources.indexOf(window.priceDataSource);
            window.priceDataSource = sources[(currentIndex + 1) % sources.length];
            this.textContent = window.priceDataSource;
            
            // 清除缓存
            window.priceCacheTimestamp = Date.now();
            window.futuresPriceCache = {};
            
            // 刷新显示
            if (typeof refreshAllDisplays === 'function') {
                refreshAllDisplays();
            }
        });
    }
    
    // 截图按钮
    const screenshotBtn = document.getElementById('screenshotBtn');
    if (screenshotBtn) {
        screenshotBtn.addEventListener('click', function() {
            if (typeof window.takeScreenshot === 'function') {
                window.takeScreenshot();
            }
        });
    }
    
    // 交易所筛选器
    const exchangeFilter = document.getElementById('exchangeFilter');
    if (exchangeFilter) {
        exchangeFilter.addEventListener('change', function() {
            const exchange = this.value;
            updateContractFilter(exchange);
            initProductFilter(exchange);
            if (typeof refreshAllDisplays === 'function') {
                refreshAllDisplays();
            }
        });
    }
    
    // 品种筛选器
    const contractFilter = document.getElementById('contractFilter');
    if (contractFilter) {
        contractFilter.addEventListener('change', function() {
            const contract = this.value;
            if (contract) {
                displayFilteredData(contract);
            } else {
                displayAllData();
            }
            // 更新导航按钮位置
            setTimeout(updateNavigationButtonsPosition, 100);
        });
    }
    
    // 图表排序选择器
    const chartSortSelect = document.getElementById('chartSortSelect');
    if (chartSortSelect) {
        chartSortSelect.addEventListener('change', function() {
            if (typeof refreshAllDisplays === 'function') {
                refreshAllDisplays();
            }
        });
    }
    
    // 期货价格弹窗按钮
    const cancelFuturesPrice = document.getElementById('cancelFuturesPrice');
    const confirmFuturesPrice = document.getElementById('confirmFuturesPrice');
    
    if (cancelFuturesPrice) {
        cancelFuturesPrice.addEventListener('click', function() {
            const popup = document.getElementById('futuresPricePopup');
            if (popup) popup.style.display = 'none';
        });
    }
    
    if (confirmFuturesPrice) {
        confirmFuturesPrice.addEventListener('click', function() {
            const codeInput = document.getElementById('manualFuturesCode');
            const priceInput = document.getElementById('manualFuturesPrice');
            const popup = document.getElementById('futuresPricePopup');
            
            if (codeInput && priceInput) {
                const code = codeInput.value.trim();
                const price = parseFloat(priceInput.value);
                
                if (code && !isNaN(price)) {
                    window.manualFuturesPrices[code] = price;
                    if (typeof refreshAllDisplays === 'function') {
                        refreshAllDisplays();
                    }
                }
            }
            
            if (popup) popup.style.display = 'none';
        });
    }
}

// 更新品种筛选器选项
function updateContractFilter(exchange) {
    const contractFilter = document.getElementById('contractFilter');
    if (!contractFilter) return;
    
    contractFilter.innerHTML = '<option value="">全部品种</option>';
    
    let products = Array.from(window.allBaseContractsSet).sort();
    
    if (exchange) {
        products = products.filter(p => window.getExchangeByProduct(p) === exchange);
    }
    
    products.forEach(product => {
        const option = document.createElement('option');
        option.value = product;
        option.textContent = product;
        contractFilter.appendChild(option);
    });
}

// 更新交易所筛选器选项
function updateExchangeAndContractFilter() {
    const exchangeFilter = document.getElementById('exchangeFilter');
    if (!exchangeFilter) return;
    
    // 保留当前选择
    const currentSelection = exchangeFilter.value;
    
    // 清空并重建选项
    exchangeFilter.innerHTML = '<option value="">全部交易所</option>';
    
    const exchanges = new Set();
    window.allBaseContractsSet.forEach(product => {
        const exchange = window.getExchangeByProduct(product);
        if (exchange) exchanges.add(exchange);
    });
    
    const exchangeNames = {
        '上期所': 'SHFE',
        '大商所': 'DCE',
        '郑商所': 'CZCE',
        '中金所': 'CFFEX',
        '能源中心': 'INE'
    };
    
    exchanges.forEach(exchange => {
        const option = document.createElement('option');
        option.value = exchange;
        option.textContent = exchange;
        exchangeFilter.appendChild(option);
    });
    
    // 恢复选择
    if (currentSelection) {
        exchangeFilter.value = currentSelection;
    }
    
    // 更新品种筛选器
    updateContractFilter(exchangeFilter.value);
}

// 更新导航按钮位置（只设置位置，不设置显示/隐藏）
function updateNavigationButtonsPosition() {
    const prevBtn = document.getElementById('prevContractBtn');
    const nextBtn = document.getElementById('nextContractBtn');
    const container = document.querySelector('.container');

    if (!prevBtn || !nextBtn || !container) return;

    // 只更新位置，不改变 display 属性
    // display 属性由 HTML 中的 updateNavigationButtons() 控制
    const containerRect = container.getBoundingClientRect();
    prevBtn.style.left = (containerRect.left - 60) + 'px';
    nextBtn.style.right = (window.innerWidth - containerRect.right - 60) + 'px';
}

// ========== 日历功能（简化版）==========
function initCalendar() {
    const calendarContainer = document.getElementById('calendarContainer');
    if (!calendarContainer) return;
    
    // 显示日历
    calendarContainer.style.display = 'block';
    
    // 初始化年月选择器
    initYearMonthSelectors();
    
    // 绑定导航按钮事件
    const prevMonth = document.getElementById('prevMonth');
    const nextMonth = document.getElementById('nextMonth');
    
    if (prevMonth) prevMonth.addEventListener('click', () => changeMonth(-1));
    if (nextMonth) nextMonth.addEventListener('click', () => changeMonth(1));
    
    // 加载已保存的日期
    loadSavedDates();
}

function initYearMonthSelectors() {
    const yearSelect = document.getElementById('yearSelect');
    const monthSelect = document.getElementById('monthSelect');
    
    if (!yearSelect || !monthSelect) return;
    
    const currentYear = new Date().getFullYear();
    
    // 填充年份
    for (let i = currentYear - 5; i <= currentYear + 1; i++) {
        const option = document.createElement('option');
        option.value = i;
        option.textContent = i + '年';
        yearSelect.appendChild(option);
    }
    yearSelect.value = currentYear;
    
    // 填充月份
    for (let i = 1; i <= 12; i++) {
        const option = document.createElement('option');
        option.value = i;
        option.textContent = i + '月';
        monthSelect.appendChild(option);
    }
    monthSelect.value = new Date().getMonth() + 1;
    
    // 绑定变更事件
    yearSelect.addEventListener('change', renderCalendar);
    monthSelect.addEventListener('change', renderCalendar);
}

function changeMonth(delta) {
    const monthSelect = document.getElementById('monthSelect');
    const yearSelect = document.getElementById('yearSelect');
    
    if (!monthSelect || !yearSelect) return;
    
    let month = parseInt(monthSelect.value) + delta;
    let year = parseInt(yearSelect.value);
    
    if (month > 12) {
        month = 1;
        year++;
    } else if (month < 1) {
        month = 12;
        year--;
    }
    
    monthSelect.value = month;
    yearSelect.value = year;
    
    renderCalendar();
}

async function loadSavedDates() {
    try {
        const result = await window.fetchSavedDates();
        if (result.success && result.dates) {
            result.dates.forEach(date => window.availableDates.add(date));
        }
        renderCalendar();
    } catch (error) {
        console.error('加载已保存日期失败:', error);
        renderCalendar();
    }
}

function renderCalendar() {
    const yearSelect = document.getElementById('yearSelect');
    const monthSelect = document.getElementById('monthSelect');
    const calendarDays = document.getElementById('calendarDays');
    
    if (!yearSelect || !monthSelect || !calendarDays) return;
    
    const year = parseInt(yearSelect.value);
    const month = parseInt(monthSelect.value);
    
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startDayOfWeek = firstDay.getDay();
    
    calendarDays.innerHTML = '';
    
    // 填充空白
    for (let i = 0; i < startDayOfWeek; i++) {
        const emptyDay = document.createElement('div');
        emptyDay.className = 'calendar-day empty';
        calendarDays.appendChild(emptyDay);
    }
    
    // 填充日期
    const today = new Date();
    for (let day = 1; day <= lastDay.getDate(); day++) {
        const dayEl = document.createElement('div');
        dayEl.className = 'calendar-day';
        dayEl.textContent = day;
        
        const dateStr = `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`;
        const dateStrISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        
        // 检查是否是今天
        if (year === today.getFullYear() && month === today.getMonth() + 1 && day === today.getDate()) {
            dayEl.classList.add('today');
        }
        
        // 检查是否是周末
        const dayOfWeek = new Date(year, month - 1, day).getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) {
            dayEl.classList.add('weekend');
        }
        
        // 检查是否有数据
        if (window.availableDates.has(dateStr) || window.availableDates.has(dateStrISO)) {
            dayEl.classList.add('has-data');
        }
        
        // 点击事件
        dayEl.addEventListener('click', function() {
            if (!this.classList.contains('weekend')) {
                selectDate(dateStr);
            }
        });
        
        calendarDays.appendChild(dayEl);
    }
}

function selectDate(dateStr) {
    // 移除之前的选中状态
    document.querySelectorAll('.calendar-day.selected').forEach(el => {
        el.classList.remove('selected');
    });
    
    // 添加选中状态
    event.target.classList.add('selected');
    
    // 显示上传弹窗或加载数据
    if (typeof showUploadModal === 'function') {
        showUploadModal(dateStr);
    }
}

// ========== 占位函数（需要在其他模块中实现）==========
function initProductFilter(exchange) {
    // 在 trading-analysis.js 中实现
}

function refreshAllDisplays() {
    // 在 trading-analysis.js 中实现
}

function displayFilteredData(contract) {
    // 在 trading-analysis.js 中实现
}

function displayAllData() {
    // 在 trading-analysis.js 中实现
}

function showUploadModal(dateStr) {
    // 在 data-management.js 中实现
    // 简化处理：直接尝试加载数据
    if (typeof window.loadCsvFiles === 'function') {
        window.loadCsvFiles(dateStr);
    }
}

function initTradingPlanFeature() {
    // 在 trading-analysis.js 中实现
    // 设置全局函数
    window.closeTradingPlanModal = function() {
        const modal = document.getElementById('tradingPlanModal');
        if (modal) modal.style.display = 'none';
    };
    
    window.showTradingPlanButton = function(show) {
        const btn = document.getElementById('tradingPlanButton');
        if (btn) btn.style.display = show ? 'flex' : 'none';
    };
    
    window.updateTradingPlanCount = async function() {
        const countEl = document.getElementById('tradingPlanCount');
        if (countEl) countEl.textContent = '0';
    };
}

// 导出函数
window.initLogin = initLogin;
window.checkLoginStatus = checkLoginStatus;
window.showLoginInterface = showLoginInterface;
window.showMainInterface = showMainInterface;
window.initEventListeners = initEventListeners;
window.initCalendar = initCalendar;
window.initYearMonthSelectors = initYearMonthSelectors;
window.changeMonth = changeMonth;
window.loadSavedDates = loadSavedDates;
window.renderCalendar = renderCalendar;
window.selectDate = selectDate;
window.updateContractFilter = updateContractFilter;
window.updateExchangeAndContractFilter = updateExchangeAndContractFilter;
window.updateNavigationButtonsPosition = updateNavigationButtonsPosition;

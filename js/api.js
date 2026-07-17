// ========== API 模块 ==========
// 依赖: utils.js (BASE_URL)

// 获取当前账户
function getCurrentAccount() {
    return window.currentAccount || 'default';
}

// API 端点配置
function getApiEndpoints() {
    const currentAccount = getCurrentAccount();
    return {
        BASE: window.BASE_URL,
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
        CLEAR_CACHE: '/clear_cache',
        DIRECTORY_CONFIG: '/directory_config',
        SEARCH_AND_IMPORT: (date) => `/search_and_import/${date}`
    };
}

// 通用 API 请求函数
async function apiRequest(endpoint, options = {}) {
    const { method = 'GET', body = null, showError = true, errorMessage = '' } = options;
    const API_ENDPOINTS = getApiEndpoints();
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

// 获取期货价格 - 从本地 Python 服务
async function getLocalPrice(symbol) {
    const symbolUpper = symbol.toUpperCase();
    try {
        const priceCacheTimestamp = window.priceCacheTimestamp || 0;
        const uploadedDates = window.uploadedDates || {};
        const dateParam = uploadedDates.file1 ? `&date=${uploadedDates.file1}` : '';
        const url = `${window.BASE_URL}/price/${symbolUpper}?t=${priceCacheTimestamp}${dateParam}`;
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
        const uploadedDates = window.uploadedDates || {};
        const dateParam = uploadedDates.file1 ? `?date=${uploadedDates.file1}` : '';
        const url = `${window.BASE_URL}/price_akshare/${symbolUpper}${dateParam}`;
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

// 从东方财富获取价格
function getEastmoneyPrice(symbol) {
    return new Promise((resolve) => {
        const symbolUpper = symbol.toUpperCase();
        const exchange = window.getExchangeCode(symbolUpper);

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
            const manualFuturesPrices = window.manualFuturesPrices || {};
            
            if (currentIndex >= exchanges.length) {
                console.warn('东方财富 - 所有交易所都尝试失败:', symbolUpper);
                // 检查是否已有手动输入
                if (manualFuturesPrices[symbolUpper] !== undefined) {
                    resolve(manualFuturesPrices[symbolUpper]);
                    return;
                }
                // 检查弹窗是否已经显示,避免重复弹窗
                const popup = document.getElementById('futuresPricePopup');
                if (popup && popup.style.display === 'flex') {
                    resolve(null);
                    return;
                }
                // 显示手动输入弹窗
                const codeInput = document.getElementById('manualFuturesCode');
                const priceInput = document.getElementById('manualFuturesPrice');
                if (codeInput) codeInput.value = symbolUpper;
                if (priceInput) priceInput.value = '';
                if (popup) popup.style.display = 'flex';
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

// 获取期权合约到期日
async function getOptionExpiryDate(contractCode) {
    try {
        const url = `${window.BASE_URL}/option_expiry/${contractCode}`;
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

// 获取K线数据
async function fetchKlineData(contract, endDate) {
    try {
        const response = await fetch(`${window.BASE_URL}/kline/${contract}?end_date=${endDate}`);
        return await response.json();
    } catch (error) {
        console.error('获取K线数据出错:', error);
        return { success: false, error: error.message };
    }
}

// 检查CSV文件是否存在
async function checkCsvFilesExist(dateStr) {
    try {
        const currentAccount = getCurrentAccount();
        const response = await fetch(`${window.BASE_URL}/check_csv_files/${dateStr}?account=${currentAccount}`);
        const result = await response.json();
        return result.success && result.exists;
    } catch (error) {
        console.warn('检查CSV文件失败:', error);
        return false;
    }
}

// 保存CSV文件到服务器
async function saveCsvFilesToServer(dateStr, file1, file2, file3, file4) {
    const currentAccount = getCurrentAccount();
    const formData = new FormData();
    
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

    // file4: 实时资金 CSV（可选）
    if (file4) {
        const fundFile = new File([file4], '实时资金.csv', { type: file4.type });
        formData.append('file4', fundFile);
    }

    try {
        const response = await fetch(`${window.BASE_URL}/save_csv_files/${dateStr}`, {
            method: 'POST',
            body: formData
        });
        const result = await response.json();
        if (!result.success) {
            throw new Error(result.error || '保存失败');
        }
        return result;
    } catch (error) {
        console.error('保存CSV文件失败:', error);
        throw error;
    }
}

// 从服务器加载CSV文件
async function loadCsvFilesFromServer(dateStr) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/load_csv_files/${dateStr}?account=${currentAccount}`);
        return await response.json();
    } catch (error) {
        console.error('加载CSV文件失败:', error);
        throw error;
    }
}

// 获取已保存的日期列表
async function fetchSavedDates() {
    try {
        const account = window.currentAccount || 'default';
        const response = await fetch(`${window.BASE_URL}/list_saved_dates?account=${account}`);
        return await response.json();
    } catch (error) {
        console.error('获取已保存日期列表失败:', error);
        return { success: false, error: error.message };
    }
}

// 加载交易所品种映射
async function loadExchangeProductMap() {
    try {
        const response = await fetch(`${window.BASE_URL}/exchange_products`);
        const result = await response.json();
        if (result.success) {
            window.exchangeProductMap = result.data || {};
        }
        return result;
    } catch (error) {
        console.error('加载交易所品种映射失败:', error);
        window.exchangeProductMap = {};
        return { success: false, error: error.message };
    }
}

// 加载合约乘数数据
async function loadContractMultiplierData() {
    try {
        const response = await fetch(`${window.BASE_URL}/option_multipliers`);
        const result = await response.json();
        if (result.success) {
            window.contractMultiplierData = result.data || {};
        }
        return result;
    } catch (error) {
        console.error('加载合约乘数数据失败:', error);
        window.contractMultiplierData = {};
        return { success: false, error: error.message };
    }
}

// 上传行情图片
async function uploadMarketImage(dateStr, imageFile) {
    const currentAccount = getCurrentAccount();
    const formData = new FormData();
    formData.append('account', currentAccount);
    formData.append('image', imageFile);

    try {
        const response = await fetch(`${window.BASE_URL}/upload_market_image/${dateStr}`, {
            method: 'POST',
            body: formData
        });
        return await response.json();
    } catch (error) {
        console.error('上传行情图片失败:', error);
        return { success: false, error: error.message };
    }
}

// 获取行情图片
async function fetchMarketImages(dateStr, contract) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/get_market_images/${dateStr}/${contract}?account=${currentAccount}`);
        return await response.json();
    } catch (error) {
        console.error('获取行情图片失败:', error);
        return { success: false, error: error.message };
    }
}

// 删除行情图片
async function deleteMarketImage(dateStr, imageIndex) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/delete_market_image/${dateStr}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ account: currentAccount, imageIndex })
        });
        return await response.json();
    } catch (error) {
        console.error('删除行情图片失败:', error);
        return { success: false, error: error.message };
    }
}

// 保存行情简评
async function saveMarketComment(dateStr, comment) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/save_market_comment/${dateStr}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ account: currentAccount, comment })
        });
        return await response.json();
    } catch (error) {
        console.error('保存行情简评失败:', error);
        return { success: false, error: error.message };
    }
}

// 获取行情简评
async function fetchMarketComments(dateStr) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/get_market_comments/${dateStr}?account=${currentAccount}`);
        return await response.json();
    } catch (error) {
        console.error('获取行情简评失败:', error);
        return { success: false, error: error.message };
    }
}

// 保存交易计划
async function saveTradingPlan(dateStr, contract, plan) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/save_trading_plan/${dateStr}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                account: currentAccount, 
                contract, 
                plan,
                timestamp: new Date().toISOString()
            })
        });
        return await response.json();
    } catch (error) {
        console.error('保存交易计划失败:', error);
        return { success: false, error: error.message };
    }
}

// 获取交易计划列表
async function fetchTradingPlans(dateStr) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/get_trading_plans/${dateStr}?account=${currentAccount}`);
        return await response.json();
    } catch (error) {
        console.error('获取交易计划列表失败:', error);
        return { success: false, error: error.message };
    }
}

// 删除交易计划
async function deleteTradingPlanById(dateStr, planId) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/delete_trading_plan/${dateStr}/${planId}?account=${currentAccount}`, {
            method: 'DELETE'
        });
        return await response.json();
    } catch (error) {
        console.error('删除交易计划失败:', error);
        return { success: false, error: error.message };
    }
}

// 清除缓存
async function clearServerCache() {
    try {
        const response = await fetch(`${window.BASE_URL}/clear_cache`, {
            method: 'POST'
        });
        return await response.json();
    } catch (error) {
        console.error('清除缓存失败:', error);
        return { success: false, error: error.message };
    }
}

// 从服务器加载目录配置
async function loadDirectoryConfigFromServer() {
    try {
        const response = await fetch(`${window.BASE_URL}/directory_config`);
        const result = await response.json();

        if (result.success && result.data) {
            window.directoryConfig = result.data;
            return result.data;
        }
    } catch (e) {
        // 忽略错误
    }
    return {};
}

// 保存目录配置到服务器
async function saveDirectoryConfig(config) {
    try {
        const response = await fetch(`${window.BASE_URL}/directory_config`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(config)
        });
        return await response.json();
    } catch (error) {
        console.error('保存目录配置失败:', error);
        return { success: false, error: error.message };
    }
}

// 搜索并导入文件
async function searchAndImportFiles(dateStr, watchDir) {
    const currentAccount = getCurrentAccount();
    try {
        const response = await fetch(`${window.BASE_URL}/search_and_import/${dateStr}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                account: currentAccount,
                watch_dir: watchDir
            })
        });
        return await response.json();
    } catch (error) {
        console.error('搜索并导入文件失败:', error);
        return { success: false, error: error.message };
    }
}

// 登录
async function login(username, password) {
    try {
        const response = await fetch(`${window.BASE_URL}/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });
        return await response.json();
    } catch (error) {
        console.error('登录失败:', error);
        return { success: false, error: error.message };
    }
}

// 验证Token
async function verifyToken(token) {
    try {
        const response = await fetch(`${window.BASE_URL}/verify_token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ token })
        });
        return await response.json();
    } catch (error) {
        console.error('验证Token失败:', error);
        return { success: false, error: error.message };
    }
}

// 导出API函数
window.getCurrentAccount = getCurrentAccount;
window.getApiEndpoints = getApiEndpoints;
window.apiRequest = apiRequest;
window.getLocalPrice = getLocalPrice;
window.getAksharePrice = getAksharePrice;
window.getEastmoneyPrice = getEastmoneyPrice;
window.getOptionExpiryDate = getOptionExpiryDate;
window.fetchKlineData = fetchKlineData;
window.checkCsvFilesExist = checkCsvFilesExist;
window.saveCsvFilesToServer = saveCsvFilesToServer;
window.loadCsvFilesFromServer = loadCsvFilesFromServer;
window.fetchSavedDates = fetchSavedDates;
window.loadExchangeProductMap = loadExchangeProductMap;
window.loadContractMultiplierData = loadContractMultiplierData;
window.uploadMarketImage = uploadMarketImage;
window.fetchMarketImages = fetchMarketImages;
window.deleteMarketImage = deleteMarketImage;
window.saveMarketComment = saveMarketComment;
window.fetchMarketComments = fetchMarketComments;
window.saveTradingPlan = saveTradingPlan;
window.fetchTradingPlans = fetchTradingPlans;
window.deleteTradingPlanById = deleteTradingPlanById;
window.clearServerCache = clearServerCache;
window.loadDirectoryConfigFromServer = loadDirectoryConfigFromServer;
window.saveDirectoryConfig = saveDirectoryConfig;
window.searchAndImportFiles = searchAndImportFiles;
window.login = login;
window.verifyToken = verifyToken;

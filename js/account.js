// ========== 账户管理模块 ==========
// 依赖: utils.js, api.js

// 账户列表
let accounts = [];

// 初始化账户管理
function initAccountManager() {
    loadAccounts();
    setupAccountEventListeners();
}

// 从localStorage加载账户列表
function loadAccounts() {
    try {
        const savedAccounts = localStorage.getItem('trading_accounts');
        if (savedAccounts) {
            accounts = JSON.parse(savedAccounts);
        } else {
            accounts = [{ id: 'default', name: '默认账户' }];
        }
    } catch (e) {
        console.error('加载账户列表失败:', e);
        accounts = [{ id: 'default', name: '默认账户' }];
    }
    updateAccountSelect();
}

// 保存账户列表到localStorage
function saveAccounts() {
    try {
        localStorage.setItem('trading_accounts', JSON.stringify(accounts));
    } catch (e) {
        console.error('保存账户列表失败:', e);
    }
}

// 更新账户选择下拉框
function updateAccountSelect() {
    const select = document.getElementById('accountSelect');
    if (!select) return;
    
    select.innerHTML = '';
    accounts.forEach(account => {
        const option = document.createElement('option');
        option.value = account.id;
        option.textContent = account.name;
        select.appendChild(option);
    });
    
    // 恢复上次选择的账户
    const lastAccount = localStorage.getItem('last_selected_account');
    if (lastAccount && accounts.find(a => a.id === lastAccount)) {
        select.value = lastAccount;
        window.currentAccount = lastAccount;
    } else {
        window.currentAccount = select.value;
    }
}

// 添加新账户
function addAccount() {
    const name = prompt('请输入账户名称:');
    if (!name || !name.trim()) return;
    
    const id = 'account_' + Date.now();
    accounts.push({ id, name: name.trim() });
    saveAccounts();
    updateAccountSelect();
    
    // 选中新添加的账户
    const select = document.getElementById('accountSelect');
    if (select) {
        select.value = id;
        switchAccount(id);
    }
}

// 切换账户
function switchAccount(accountId) {
    if (!accountId) return;
    
    window.currentAccount = accountId;
    localStorage.setItem('last_selected_account', accountId);
    
    // 清空当前显示的数据
    resetDisplay();
    
    // 重新加载日历（如果有）
    if (typeof renderCalendar === 'function') {
        renderCalendar();
    }
}

// 重置显示
function resetDisplay() {
    // 清空表格
    const positionTableBody = document.getElementById('positionTableBody');
    const tradeTableBody = document.getElementById('tradeTableBody');
    
    if (positionTableBody) {
        positionTableBody.innerHTML = '';
    }
    if (tradeTableBody) {
        tradeTableBody.innerHTML = '<tr><td colspan="10" style="padding: 40px; text-align: center; color: #666;">请导入CSV文件以生成表格</td></tr>';
    }
    
    // 隐藏图表
    const chartSection = document.getElementById('chartSection');
    const statisticsChartContainer = document.getElementById('statisticsChartContainer');
    const deltaChartContainer = document.getElementById('deltaChartContainer');
    
    if (chartSection) chartSection.style.display = 'none';
    if (statisticsChartContainer) statisticsChartContainer.style.display = 'none';
    if (deltaChartContainer) deltaChartContainer.style.display = 'none';
    
    // 销毁图表实例
    if (window.profitChart) {
        window.profitChart.destroy();
        window.profitChart = null;
    }
    if (window.statisticsChart) {
        window.statisticsChart.destroy();
        window.statisticsChart = null;
    }
    if (window.deltaChart) {
        window.deltaChart.destroy();
        window.deltaChart = null;
    }
    
    // 重置文件上传状态
    window.realTimeFileUploaded = false;
    window.sensitivityFileUploaded = false;
    window.tradeFileUploaded = false;
    
    // 清空数据
    window.allContracts = [];
    window.tradeData = [];
    window.allBaseContractsSet = new Set();
    window.realTimeData = {};
    
    // 隐藏筛选区域
    const filterSection = document.getElementById('filterSection');
    const positionTableContainer = document.getElementById('positionTableContainer');
    const tradeTableContainer = document.getElementById('tradeTableContainer');
    const productFilterContainer = document.getElementById('productFilterContainer');
    
    if (filterSection) filterSection.style.display = 'none';
    if (positionTableContainer) positionTableContainer.style.display = 'none';
    if (tradeTableContainer) tradeTableContainer.style.display = 'none';
    if (productFilterContainer) productFilterContainer.style.display = 'none';
    
    // 隐藏资金面板
    const fundContainer = document.getElementById('fundInfoContainer');
    if (fundContainer) fundContainer.style.display = 'none';
    
    // 清空日期显示
    const fileDateEl = document.getElementById('fileDate');
    if (fileDateEl) fileDateEl.textContent = '';
    
    // 显示日历
    const calendarContainer = document.getElementById('calendarContainer');
    if (calendarContainer) calendarContainer.style.display = 'block';
    
    // 隐藏返回按钮
    const backBtn = document.getElementById('backBtn');
    if (backBtn) backBtn.style.display = 'none';
    
    // 隐藏交易计划按钮
    if (typeof window.showTradingPlanButton === 'function') {
        window.showTradingPlanButton(false);
    }
}

// 设置账户事件监听器
function setupAccountEventListeners() {
    const accountSelect = document.getElementById('accountSelect');
    const addAccountBtn = document.getElementById('addAccountBtn');
    
    if (accountSelect) {
        accountSelect.addEventListener('change', function() {
            switchAccount(this.value);
        });
    }
    
    if (addAccountBtn) {
        addAccountBtn.addEventListener('click', addAccount);
    }
}

// 导出函数
window.initAccountManager = initAccountManager;
window.loadAccounts = loadAccounts;
window.saveAccounts = saveAccounts;
window.updateAccountSelect = updateAccountSelect;
window.addAccount = addAccount;
window.switchAccount = switchAccount;
window.resetDisplay = resetDisplay;

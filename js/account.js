// ========== 账户管理模块 ==========
// 账户列表由data文件夹下的子文件夹决定，从后端API获取

// 从后端API加载账户列表
async function loadAccounts() {
    try {
        const baseUrl = window.BASE_URL || '/api';
        const response = await fetch(`${baseUrl}/accounts`);
        if (response.ok) {
            const result = await response.json();
            if (result.success && result.accounts) {
                updateAccountSelect(result.accounts);
                return true;
            }
        }
    } catch (e) {
        console.error('加载账户列表失败:', e);
    }
    return false;
}

// 更新账户选择下拉框
function updateAccountSelect(accounts) {
    const select = document.getElementById('accountSelect');
    if (!select) return;
    
    // 获取当前选中的账户
    const lastAccount = localStorage.getItem('currentAccount');
    
    select.innerHTML = '';
    accounts.forEach(account => {
        const option = document.createElement('option');
        option.value = account;
        option.textContent = account === 'default' ? '默认账户' : account;
        select.appendChild(option);
    });
    
    // 恢复上次选择的账户
    if (lastAccount && accounts.includes(lastAccount)) {
        select.value = lastAccount;
        window.currentAccount = lastAccount;
    } else if (accounts.length > 0) {
        window.currentAccount = select.value;
    }
}

// 导出函数
window.loadAccounts = loadAccounts;
window.updateAccountSelect = updateAccountSelect;

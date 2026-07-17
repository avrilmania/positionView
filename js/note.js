// ========== 生成笔记功能模块 ==========

// 生成Markdown笔记（从数据层面提取，不依赖DOM）
window.generateNote = async function() {
    try {
        const btn = document.getElementById('generateNoteBtn');
        btn.disabled = true;
        btn.textContent = '生成笔记中...';
        
        await new Promise(r => setTimeout(r, 100));
        
        let markdown = '';
        const dateStr = window.currentDisplayDate || new Date().toISOString().split('T')[0];
        const accountName = window.currentAccount === 'default' ? '默认账户' : window.currentAccount;
        
        // 1. 生成标题
        markdown += `# 持仓分析笔记\n\n`;
        markdown += `**日期**：${dateStr}  \n`;
        markdown += `**账户**：${accountName}\n\n`;
        markdown += `---\n\n`;
        
        // 2. 生成总览部分
        console.log('[生成笔记] 生成总览部分...');
        markdown += `## 一、账户总览\n\n`;
        markdown += generateOverviewFromData();
        
        // 3. 生成每个品种的详情
        if (window.allContracts && window.allContracts.length > 0) {
            // 获取所有品种（去重并排序）
            const productMap = new Map();
            window.allContracts.forEach(contract => {
                const baseContract = contract.baseContract || extractBaseContract(contract.code);
                if (!productMap.has(baseContract)) {
                    productMap.set(baseContract, []);
                }
                productMap.get(baseContract).push(contract);
            });
            
            const products = Array.from(productMap.keys()).sort();
            console.log(`[生成笔记] 共${products.length}个品种需要处理`);
            
            markdown += `\n---\n\n`;
            markdown += `## 二、品种详情\n\n`;
            
            products.forEach((product, index) => {
                console.log(`[生成笔记] 处理品种 ${index + 1}/${products.length}: ${product}`);
                const contracts = productMap.get(product);
                markdown += generateProductFromData(product, contracts);
                
                if (index < products.length - 1) {
                    markdown += `\n---\n\n`;
                }
            });
        }
        
        // 4. 添加页脚
        markdown += `\n\n---\n\n`;
        markdown += `*生成时间：${new Date().toLocaleString()}*\n`;
        
        // 下载Markdown文件
        downloadMarkdown(markdown, dateStr);
        
        btn.disabled = false;
        btn.textContent = '生成笔记';
        
        console.log('[生成笔记] 生成完成');
        
    } catch (error) {
        console.error('生成笔记失败:', error);
        alert('生成笔记失败: ' + error.message);
        
        const btn = document.getElementById('generateNoteBtn');
        if (btn) {
            btn.disabled = false;
            btn.textContent = '生成笔记';
        }
    }
};

// 从数据生成总览部分
function generateOverviewFromData() {
    let md = '';
    
    // 1. 资金概况
    if (window.fundData) {
        md += '### 资金概况\n\n';
        md += '| 指标 | 数值 |\n';
        md += '|------|------|\n';
        
        const formatMoney = (num) => {
            if (num === undefined || num === null || isNaN(num)) return '--';
            return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        };
        
        const formatPercent = (num) => {
            if (num === undefined || num === null || isNaN(num)) return '--';
            return num.toFixed(2) + '%';
        };
        
        md += `| 平仓盈亏 | ${formatMoney(window.fundData.closeProfit)} |\n`;
        md += `| 手续费 | ${formatMoney(window.fundData.fees)} |\n`;
        md += `| 保证金 | ${formatMoney(window.fundData.margin)} |\n`;
        md += `| 可用资金 | ${formatMoney(window.fundData.available)} |\n`;
        md += `| 期权市值(多头) | ${formatMoney(window.fundData.optionLongValue)} |\n`;
        md += `| 期权市值(空头) | ${formatMoney(window.fundData.optionShortValue)} |\n`;
        md += `| 期货浮动盈亏 | ${formatMoney(window.fundData.futureProfit)} |\n`;
        md += `| 期权浮动盈亏 | ${formatMoney(window.fundData.optionProfit)} |\n`;
        md += `| 期权平仓盈亏(逐笔) | ${formatMoney(window.fundData.optionCloseProfit)} |\n`;
        md += `| 动态权益(含期权) | ${formatMoney(window.fundData.totalDynamicMargin)} |\n`;
        md += `| 风险度%(含冻结) | ${formatPercent(window.fundData.frozenRiskRatio)} |\n`;
        md += `| 风险度%(含期权) | ${formatPercent(window.fundData.optionRiskRatio)} |\n`;
        md += '\n';
    }
    
    // 2. 品种盈亏统计
    if (window.allContracts && window.allContracts.length > 0) {
        md += '### 品种盈亏统计\n\n';
        
        // 按品种分组统计
        const productMap = new Map();
        
        window.allContracts.forEach(contract => {
            const baseContract = contract.baseContract || extractBaseContract(contract.code);
            if (!productMap.has(baseContract)) {
                productMap.set(baseContract, {
                    floatingPnl: 0,
                    closedPnl: 0,
                    contracts: []
                });
            }
            
            const data = productMap.get(baseContract);
            data.floatingPnl += contract.floatingPnl || 0;
            data.contracts.push(contract);
        });
        
        // 添加平仓盈亏数据（如果有交易记录)
        if (window.tradeData && window.tradeData.length > 0) {
            window.tradeData.forEach(trade => {
                const baseContract = extractBaseContract(trade.contractCode);
                const pnl = parseFloat(trade.profitLoss) || 0;
                
                if (productMap.has(baseContract)) {
                    productMap.get(baseContract).closedPnl += pnl;
                } else {
                    // 已清仓品种
                    productMap.set(baseContract, {
                        floatingPnl: 0,
                        closedPnl: pnl,
                        contracts: []
                    });
                }
            });
        }
        
        md += '| 品种 | 持仓盈亏 | 平仓盈亏 |\n';
        md += '|------|----------|----------|\n';
        
        // 按持仓盈亏排序
        const sortedProducts = Array.from(productMap.entries())
            .sort((a, b) => b[1].floatingPnl - a[1].floatingPnl);
        
        sortedProducts.forEach(([product, data]) => {
            md += `| ${product} | ${data.floatingPnl.toFixed(2)} | ${data.closedPnl.toFixed(2)} |\n`;
        });
        
        md += '\n';
        
        // 添加总计
        const totalFloating = Array.from(productMap.values()).reduce((sum, p) => sum + p.floatingPnl, 0);
        const totalClosed = Array.from(productMap.values()).reduce((sum, p) => sum + p.closedPnl, 0);
        
        md += `**汇总**：总持仓盈亏 ${totalFloating.toFixed(2)} 元，总平仓盈亏 ${totalClosed.toFixed(2)} 元\n\n`;
    }
    
    return md;
}

// 从数据生成单个品种的详情
function generateProductFromData(product, contracts) {
    let md = `### ${product}\n\n`;
    
    // 1. 持仓明细表格
    md += '#### 持仓明细\n\n';
    md += '| 合约代码 | 方向 | 持仓 | 最新价 | 均价 | 浮动盈亏 | 盈亏比 |\n';
    md += '|----------|------|------|--------|------|----------|--------|\n';
    
    let totalFloatingPnl = 0;
    
    contracts.forEach(contract => {
        const floatingPnlClass = contract.floatingPnl >= 0 ? '+' : '';
        const ratio = contract.ratio ? contract.ratio.toFixed(2) + '%' : '--';
        
        md += `| ${contract.code} | ${contract.direction} | ${contract.position} | `;
        md += `${formatNumber(contract.latestPrice)} | ${formatNumber(contract.avgPrice)} | `;
        md += `${floatingPnlClass}${formatNumber(contract.floatingPnl)} | ${ratio} |\n`;
        
        totalFloatingPnl += contract.floatingPnl || 0;
    });
    
    md += '\n';
    
    // 2. 品种汇总
    const floatingPnlClass = totalFloatingPnl >= 0 ? '+' : '';
    md += `**品种汇总**：浮动盈亏 ${floatingPnlClass}${totalFloatingPnl.toFixed(2)} 元\n\n`;
    
    // 3. 平仓盈亏（如果有交易记录）
    if (window.tradeData && window.tradeData.length > 0) {
        let closedPnl = 0;
        window.tradeData.forEach(trade => {
            const baseContract = extractBaseContract(trade.contractCode);
            if (baseContract === product) {
                closedPnl += parseFloat(trade.profitLoss) || 0;
            }
        });
        
        if (closedPnl !== 0) {
            const closedPnlClass = closedPnl >= 0 ? '+' : '';
            md += `**平仓盈亏**：${closedPnlClass}${closedPnl.toFixed(2)} 元\n\n`;
        }
    }
    
    // 4. 希腊值（如果是期权）
    const hasGreeks = contracts.some(c => c.delta !== undefined || c.gamma !== undefined);
    if (hasGreeks) {
        let totalDelta = 0;
        let totalGamma = 0;
        let totalDollarDelta = 0;
        
        contracts.forEach(contract => {
            totalDelta += contract.delta || 0;
            totalGamma += contract.gamma || 0;
            totalDollarDelta += contract.dollarDelta || 0;
        });
        
        md += '#### 希腊值\n\n';
        md += `- **Delta**: ${totalDelta.toFixed(4)}\n`;
        md += `- **Gamma**: ${totalGamma.toFixed(4)}\n`;
        md += `- **$Delta**: ${totalDollarDelta.toFixed(2)}\n\n`;
    }
    
    return md;
}

// 格式化数字
function formatNumber(num) {
    if (num === undefined || num === null || isNaN(num)) return '--';
    return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// 辅助函数：提取基础合约代码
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

// 下载Markdown文件
function downloadMarkdown(markdown, dateStr) {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `持仓分析笔记_${dateStr.replace(/\./g, '')}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

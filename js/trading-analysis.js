// ========== 交易记录分析模块 ==========
// 依赖: utils.js, api.js, data-management.js

// 排序状态
let sortColumn = null;
let sortDirection = 'asc';

// 渲染持仓表格
window.renderPositionTable = function(filterContract = '') {
    const positionTableBody = document.getElementById('positionTableBody');
    const tableSummary = document.getElementById('tableSummary');
    positionTableBody.innerHTML = '';

    const isAllProducts = document.getElementById('contractFilter').value === '';
    
    let filteredContracts = window.allContracts.filter(contract => {
        if (filterContract) {
            return contract.baseContract === filterContract;
        } else {
            if (window.selectedProducts.size > 0) {
                return window.selectedProducts.has(contract.baseContract);
            }
            return true;
        }
    });

    // 排序
    let sortedContracts = [...filteredContracts];
    if (window.directionSortState !== 'none') {
        sortedContracts.sort((a, b) => {
            const directionA = a.direction === '买' ? 0 : 1;
            const directionB = b.direction === '买' ? 0 : 1;
            if (window.directionSortState === 'buy') {
                if (directionA !== directionB) return directionA - directionB;
            } else if (window.directionSortState === 'sell') {
                if (directionA !== directionB) return directionB - directionA;
            }
            return window.extractContractNumber(a.code) - window.extractContractNumber(b.code);
        });
    } else if (window.ratioSortState !== 'none') {
        sortedContracts.sort((a, b) => {
            return window.ratioSortState === 'asc' ? a.ratio - b.ratio : b.ratio - a.ratio;
        });
    }

    let totalFloatingPnl = 0, totalOptionValue = 0, totalMargin = 0;
    let totalDollarDelta = 0, totalDelta = 0, totalGamma = 0;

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

            positionTableBody.innerHTML += `
                <tr>
                    <td class="contract-code">${contract.code}</td>
                    <td class="${directionClass}">${contract.direction}</td>
                    <td>${contract.position}</td>
                    <td>${window.formatNumber(contract.latestPrice)}</td>
                    <td>${window.formatNumber(contract.avgPrice)}</td>
                    <td class="${floatingPnlClass}">${window.formatNumber(contract.floatingPnl)}</td>
                    <td class="${ratioClass}">${contract.ratio.toFixed(2)}%</td>
                    <td class="${optionValueClass}">${window.formatNumber(contract.optionValue)}</td>
                    <td>${window.formatNumber(contract.margin)}</td>
                    <td class="${dollarDeltaClass}">${window.formatNumber(contract.dollarDelta)}</td>
                    <td class="${deltaClass}">${window.formatGreek(contract.delta)}</td>
                    <td class="${gammaClass}">${window.formatGreek(contract.gamma)}</td>
                </tr>
            `;
        });
    } else {
        sortedContracts.forEach(contract => {
            totalFloatingPnl += contract.floatingPnl;
            totalOptionValue += contract.optionValue;
            totalMargin += contract.margin;
            totalDollarDelta += contract.dollarDelta;
            totalDelta += contract.delta;
            totalGamma += contract.gamma;
        });
    }

    const totalProfitClass = totalFloatingPnl >= 0 ? 'total-positive' : 'total-negative';
    tableSummary.innerHTML = `
        <div><span>浮动盈亏: </span><span class="total-profit ${totalProfitClass}">${totalFloatingPnl.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span></div>
        <div><span>期权市值: </span><span>${totalOptionValue.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span></div>
        <div><span>占用保证金: </span><span>${totalMargin.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span></div>
        <div><span>$Delta: </span><span class="${totalDollarDelta >= 0 ? 'positive' : 'negative'}">${totalDollarDelta.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span></div>
        <div><span>Delta: </span><span class="${totalDelta >= 0 ? 'positive' : 'negative'}">${totalDelta.toLocaleString('zh-CN', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</span></div>
        <div><span>Gamma: </span><span class="${totalGamma >= 0 ? 'positive' : 'negative'}">${totalGamma.toLocaleString('zh-CN', {minimumFractionDigits: 4, maximumFractionDigits: 4})}</span></div>
    `;
};

// 渲染交易记录表格
window.renderTradeTable = function(data) {
    const tradeTableBody = document.getElementById('tradeTableBody');
    if (!tradeTableBody) return;
    
    let html = '';
    let totalFilledQuantity = 0, totalFee = 0, totalProfitLoss = 0;

    if (data && data.length > 0) {
        data.forEach(trade => {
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
};

// 排序列
window.sortByColumn = function(column) {
    if (sortColumn === column && sortDirection === 'desc') {
        sortColumn = null;
        sortDirection = 'asc';
        document.querySelectorAll('.sortable').forEach(th => th.classList.remove('asc', 'desc'));
        window.renderTradeTable(window.tradeData);
        return;
    }

    if (sortColumn === column) sortDirection = 'desc';
    else { sortColumn = column; sortDirection = 'asc'; }

    document.querySelectorAll('.sortable').forEach(th => {
        th.classList.remove('asc', 'desc');
        if (th.dataset.sort === column) th.classList.add(sortDirection);
    });

    window.tradeData.sort((a, b) => {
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

    window.renderTradeTable(window.tradeData);
};

// 设置排序监听器
window.setupSortListeners = function() {
    const sortDirectionHeader = document.querySelector('[data-sort="direction"]');
    const sortRatioHeader = document.querySelector('[data-sort="ratio"]');

    if (sortDirectionHeader) {
        sortDirectionHeader.addEventListener('click', function() {
            const sortIndicator = document.getElementById('sortIndicator');
            const ratioSortIndicator = document.getElementById('ratioSortIndicator');

            if (window.directionSortState === 'none') {
                window.directionSortState = 'buy';
                if (sortIndicator) sortIndicator.textContent = '↑买';
            } else if (window.directionSortState === 'buy') {
                window.directionSortState = 'sell';
                if (sortIndicator) sortIndicator.textContent = '↓卖';
            } else {
                window.directionSortState = 'none';
                if (sortIndicator) sortIndicator.textContent = '';
            }

            window.ratioSortState = 'none';
            if (ratioSortIndicator) ratioSortIndicator.textContent = '';

            window.renderPositionTable(document.getElementById('contractFilter').value);
        });
    }

    if (sortRatioHeader) {
        sortRatioHeader.addEventListener('click', function() {
            const sortIndicator = document.getElementById('ratioSortIndicator');
            const directionSortIndicator = document.getElementById('sortIndicator');

            if (window.ratioSortState === 'none') {
                window.ratioSortState = 'asc';
                if (sortIndicator) sortIndicator.textContent = '↑';
            } else if (window.ratioSortState === 'asc') {
                window.ratioSortState = 'desc';
                if (sortIndicator) sortIndicator.textContent = '↓';
            } else {
                window.ratioSortState = 'none';
                if (sortIndicator) sortIndicator.textContent = '';
            }

            window.directionSortState = 'none';
            if (directionSortIndicator) directionSortIndicator.textContent = '';

            window.renderPositionTable(document.getElementById('contractFilter').value);
        });
    }
};

// 更新交易所和品种筛选器
window.updateExchangeAndContractFilter = function() {
    if (typeof window.allBaseContractsSet === 'undefined' || window.allBaseContractsSet === null) {
        console.warn('allBaseContractsSet 未定义，跳过更新筛选器');
        return;
    }

    const exchangeFilter = document.getElementById('exchangeFilter');
    const contractFilter = document.getElementById('contractFilter');

    const allProducts = Array.from(window.allBaseContractsSet).sort();
    let sourceProducts = allProducts;
    
    if (sourceProducts.length === 0 && window.exchangeProductCache) {
        sourceProducts = [];
        Object.values(window.exchangeProductCache).forEach(products => {
            products.forEach(product => {
                if (!sourceProducts.includes(product)) {
                    sourceProducts.push(product);
                }
            });
        });
        sourceProducts.sort();
    }

    contractFilter.innerHTML = `<option value="">全部品种(${sourceProducts.length})</option>`;

    const foundExchanges = new Set();
    sourceProducts.forEach(product => {
        const exchange = window.getExchangeByProduct(product);
        if (exchange) {
            foundExchanges.add(exchange);
        }
        const option = document.createElement('option');
        option.value = product;
        option.textContent = product;
        contractFilter.appendChild(option);
    });

    exchangeFilter.innerHTML = '<option value="">全部交易所</option>';
    Array.from(foundExchanges).sort().forEach(exchange => {
        const option = document.createElement('option');
        option.value = exchange;
        option.textContent = exchange;
        exchangeFilter.appendChild(option);
    });
};

console.log('[交易分析模块] 已加载');

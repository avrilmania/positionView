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

// ========== Excel生成功能 ==========

// 应用黑色加粗边框样式
function applyBoldBorderStyle(worksheet) {
    const range = XLSX.utils.decode_range(worksheet['!ref']);
    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cell_address = {r:R, c:C};
            if (!worksheet[cell_address]) continue;
            worksheet[cell_address].s = worksheet[cell_address].s || {};
            worksheet[cell_address].s.border = worksheet[cell_address].s.border || {};
            worksheet[cell_address].s.border.bottom = { style: 'thick', color: { auto: 1 } };
            worksheet[cell_address].s.font = worksheet[cell_address].s.font || {};
            worksheet[cell_address].s.font.bold = true;
        }
    }
}

// 应用Excel样式（黄色背景等）
function applyExcelStyles(worksheet) {
    const range = XLSX.utils.decode_range(worksheet['!ref']);
    
    // 设置黄色背景样式
    const yellowFill = {
        fgColor: { rgb: "FFFF00" }
    };
    
    // 设置边框样式
    const borderStyle = {
        top: { style: 'thin', color: { rgb: "000000" } },
        bottom: { style: 'thin', color: { rgb: "000000" } },
        left: { style: 'thin', color: { rgb: "000000" } },
        right: { style: 'thin', color: { rgb: "000000" } }
    };
    
    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cell_address = {r:R, c:C};
            if (!worksheet[cell_address]) continue;
            
            const cell = worksheet[cell_address];
            const cellText = cell.v !== undefined ? String(cell.v) : '';
            
            // 为品种标题行设置黄色背景（包含"标的"的行）
            if (cellText === '标的' || cellText === '$Delta') {
                cell.s = {
                    fill: yellowFill,
                    border: borderStyle,
                    font: { bold: true }
                };
            }
            
            // 为表头行设置黄色背景（包含"部位"的行）
            if (cellText === '部位' || cellText === '数量' || cellText === '实时浮动盈亏' || 
                cellText === '昨日收盘盈亏' || cellText === '单日盈亏损益') {
                cell.s = {
                    fill: yellowFill,
                    border: borderStyle,
                    font: { bold: true }
                };
            }
            
            // 设置所有单元格的字体样式和边框
            if (!cell.s) {
                cell.s = {
                    border: borderStyle,
                    font: { bold: true }
                };
            } else if (!cell.s.border) {
                cell.s.border = borderStyle;
            } else if (!cell.s.font) {
                cell.s.font = { bold: true };
            }
        }
    }
}

// 生成单个品种的工作表
function generateProductSheet(product, contracts, previousContracts, netValue) {
    // 创建昨日数据映射
    const previousDataMap = new Map();
    if (previousContracts && previousContracts.length > 0) {
        previousContracts.forEach(contract => {
            previousDataMap.set(contract.code, contract);
        });
    }
    
    // 计算合计数据
    let totalFloatingPnl = 0;
    let totalPreviousPnl = 0;
    let totalDailyChange = 0;
    
    // 数据行
    const dataRows = contracts.map(contract => {
        const previousContract = previousDataMap.get(contract.code);
        const previousPnl = previousContract ? previousContract.floatingPnl : 0;
        const dailyChange = contract.floatingPnl - previousPnl;
        
        totalFloatingPnl += contract.floatingPnl || 0;
        totalPreviousPnl += previousPnl;
        totalDailyChange += dailyChange;
        
        return [
            '', 
            `${contract.code} ${contract.direction}`, 
            contract.dollarDelta, 
            contract.position, 
            contract.floatingPnl, 
            previousPnl,
            dailyChange
        ];
    });
    
    const data = [
        // 表头行
        ['标的', product, '$Delta', ''],
        ['', '', '部位', '数量', '实时浮动盈亏', '昨日收盘盈亏', '单日盈亏损益'],
        
        // 数据行
        ...dataRows,
        
        // 合计行
        ['', '', '', '', 
         totalFloatingPnl,
         totalPreviousPnl,
         totalDailyChange]
    ];
    
    const ws = XLSX.utils.aoa_to_sheet(data);
    applyBoldBorderStyle(ws);
    return ws;
}

// Excel生成核心函数
async function generateExcel() {
    try {
        // 使用用户从日历选择的日期，如果没有则使用当前日期
        const currentDateFormat = window.currentDisplayDate;
        
        if (!currentDateFormat) {
            alert('请先从日历选择日期');
            return;
        }
        
        // 确认当前使用的账户
        const currentAccount = window.getCurrentAccount ? window.getCurrentAccount() : (window.currentAccount || 'default');
        
        showStatus('正在生成Excel...', 'info', 10000);
        
        // 检查当前日期是否有数据（使用window.availableDates）
        const currentExists = window.availableDates && window.availableDates.has(currentDateFormat);
        
        if (!currentExists) {
            alert('当前日期没有持仓数据');
            return;
        }
        
        // 从后端加载当前日期的数据（直接使用YYYY.MM.DD格式）
        let currentResult;
        try {
            currentResult = await window.loadCsvFilesFromServer(currentDateFormat);
            if (!currentResult.success || !currentResult.data) {
                throw new Error('加载当前日期数据失败');
            }
        } catch (error) {
            alert('加载当前日期数据失败，请重试');
            return;
        }
        
        // 解析当前日期的数据（合并实时持仓和持仓敏感度）
        let currentContracts = [];
        
        if (currentResult.data.sensitivity && currentResult.data.realtime) {
            currentContracts = parseAndMergePositionData(
                currentResult.data.sensitivity, 
                currentResult.data.realtime
            );
        } else if (currentResult.data.sensitivity) {
            // 如果只有持仓敏感度数据，也尝试使用
            currentContracts = parseSensitivityCsv(currentResult.data.sensitivity, {});
        } else if (currentResult.data.realtime) {
            // 如果只有实时持仓数据
            const realtimeData = parseRealtimeCsv(currentResult.data.realtime);
            // 实时持仓数据不包含浮动盈亏等信息，无法生成完整的Excel
        }
        
        if (currentContracts.length === 0) {
            alert('当前日期没有持仓数据');
            return;
        }
        
        // 获取当前日期的净值（动态权益含期权）
        let currentNetValue = 0;
        if (currentResult.data.fund) {
            const fundData = parseFundCsv(currentResult.data.fund);
            if (fundData && fundData.totalDynamicMargin !== undefined) {
                currentNetValue = fundData.totalDynamicMargin;
            }
        }
        
        // 如果没有资金数据，从持仓数据计算
        if (currentNetValue === 0 && currentContracts.length > 0) {
            let totalFloatingPnl = 0;
            let totalOptionValue = 0;
            currentContracts.forEach(contract => {
                totalFloatingPnl += contract.floatingPnl || 0;
                totalOptionValue += contract.optionValue || 0;
            });
            currentNetValue = totalFloatingPnl + totalOptionValue;
        }
        
        // 获取上一个有数据的日期
        let previousDate = null;
        let previousContracts = [];
        let previousNetValue = 0;
        
        try {
            const savedDatesResult = await window.fetchSavedDates();
            if (savedDatesResult.success && savedDatesResult.dates) {
                // 将日期转换为数组并排序（降序）
                const datesArray = savedDatesResult.dates.sort().reverse();
                
                // 找到当前日期的前一个日期
                const currentIndex = datesArray.indexOf(currentDateFormat);
                if (currentIndex >= 0 && currentIndex < datesArray.length - 1) {
                    previousDate = datesArray[currentIndex + 1];
                    
                    // 从后端加载上一个日期的数据（直接使用YYYY.MM.DD格式）
                    const previousResult = await window.loadCsvFilesFromServer(previousDate);
                    
                    if (previousResult.success && previousResult.data) {
                        // 解析上一个日期的数据（合并实时持仓和持仓敏感度）
                        if (previousResult.data.sensitivity && previousResult.data.realtime) {
                            previousContracts = parseAndMergePositionData(
                                previousResult.data.sensitivity, 
                                previousResult.data.realtime
                            );
                        }
                        
                        // 获取上一个日期的净值（动态权益含期权）
                        if (previousResult.data.fund) {
                            const fundData = parseFundCsv(previousResult.data.fund);
                            if (fundData && fundData.totalDynamicMargin !== undefined) {
                                previousNetValue = fundData.totalDynamicMargin;
                            }
                        }
                        
                        // 如果没有资金数据，从持仓数据计算
                        if (previousNetValue === 0 && previousContracts.length > 0) {
                            let prevFloatingPnl = 0;
                            let prevOptionValue = 0;
                            previousContracts.forEach(contract => {
                                prevFloatingPnl += contract.floatingPnl || 0;
                                prevOptionValue += contract.optionValue || 0;
                            });
                            previousNetValue = prevFloatingPnl + prevOptionValue;
                        }
                    }
                }
            }
        } catch (error) {
            console.warn('获取上一个日期的数据失败:', error);
        }
        
        // 计算单日净值变化
        const netValueChange = previousNetValue > 0 ? currentNetValue - previousNetValue : 0;
        
        // 加载当前日期的交易记录数据（用于计算平仓盈亏）
        let currentTradeData = [];
        try {
            if (currentResult.data.trade) {
                currentTradeData = parseTradeCsv(currentResult.data.trade);
                console.log('交易记录数据加载成功，共', currentTradeData.length, '条记录');
            } else {
                console.warn('当前日期没有交易记录数据');
            }
        } catch (error) {
            console.warn('解析交易记录失败:', error);
        }
        
        // 按品种分组持仓数据
        const products = new Map();
        const previousProducts = new Map();
        
        currentContracts.forEach(contract => {
            const baseContract = contract.baseContract || extractBaseContract(contract.code);
            if (!products.has(baseContract)) {
                products.set(baseContract, []);
            }
            products.get(baseContract).push(contract);
        });
        
        previousContracts.forEach(contract => {
            const baseContract = contract.baseContract || extractBaseContract(contract.code);
            if (!previousProducts.has(baseContract)) {
                previousProducts.set(baseContract, []);
            }
            previousProducts.get(baseContract).push(contract);
        });
        
        // 计算每个品种的平仓盈亏（基于交易记录）
        const closedPnlByProduct = new Map();
        currentTradeData.forEach(trade => {
            const baseContract = extractBaseContract(trade.contractCode);
            const pnl = parseFloat(trade.profitLoss) || 0;
            if (!closedPnlByProduct.has(baseContract)) {
                closedPnlByProduct.set(baseContract, 0);
            }
            closedPnlByProduct.set(baseContract, closedPnlByProduct.get(baseContract) + pnl);
        });
        
        console.log('平仓盈亏统计:', Object.fromEntries(closedPnlByProduct));
        console.log('当前持仓品种:', Array.from(products.keys()));
        
        // 创建Excel工作簿
        const wb = XLSX.utils.book_new();
        
        // 净值使用动态权益（含期权）的数据
        let netValue = 0;
        if (currentResult.data.fund) {
            const fundData = parseFundCsv(currentResult.data.fund);
            if (fundData && fundData.totalDynamicMargin !== undefined) {
                netValue = fundData.totalDynamicMargin;
            }
        }
        // 如果没有资金数据，从持仓数据计算
        if (netValue === 0 && currentContracts.length > 0) {
            let totalFloatingPnl = 0;
            let totalOptionValue = 0;
            currentContracts.forEach(contract => {
                totalFloatingPnl += contract.floatingPnl || 0;
                totalOptionValue += contract.optionValue || 0;
            });
            netValue = totalFloatingPnl + totalOptionValue;
        }
        
        // 为每个品种创建工作表数据
        const allProductData = [];
        
        // 用于记录已全部平仓的品种
        const fullyClosedProducts = [];
        
        // 样式定义
        // 第一行样式：无背景色
        const titleStyle = {
            font: { bold: true, sz: 11 },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 品种标题行样式：黄色背景
        const headerStyle = {
            font: { bold: true, sz: 11 },
            fill: { fgColor: { rgb: 'FFFF00' } }, // 黄色背景
            alignment: { horizontal: 'center', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 部位行（表头行）样式：无背景色
        const subHeaderStyle = {
            font: { bold: true, sz: 11 },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        const dataStyle = {
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        const numberStyle = {
            alignment: { horizontal: 'right' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 合计行样式：加粗但无背景色
        const totalStyle = {
            font: { bold: true, sz: 11 },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        const totalNumberStyle = {
            font: { bold: true, sz: 11 },
            alignment: { horizontal: 'right' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 平仓盈亏行样式：浅灰色背景
        const closedPnlStyle = {
            font: { bold: true, sz: 11, color: { rgb: '666666' } },
            fill: { fgColor: { rgb: 'F5F5F5' } },
            alignment: { horizontal: 'left', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 已全部平仓汇总行样式
        const fullyClosedStyle = {
            font: { bold: true, sz: 11 },
            fill: { fgColor: { rgb: 'E8E8E8' } },
            alignment: { horizontal: 'left', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 合计行数字样式（右对齐）
        const totalNumStyle = {
            font: { bold: true, sz: 11 },
            fill: { fgColor: { rgb: 'E8E8E8' } },
            alignment: { horizontal: 'right', vertical: 'center' },
            border: {
                top: { style: 'thin' },
                bottom: { style: 'thin' },
                left: { style: 'thin' },
                right: { style: 'thin' }
            }
        };
        
        // 辅助函数：创建带样式的单元格
        function styledCell(value, style) {
            return { v: value, t: typeof value === 'number' ? 'n' : 's', s: style };
        }
        
        // 第一行显示日期、净值、单日净值变化（标签和数值分开）
        const dateFormatted = currentDateFormat.replace(/\./g, '/');
        allProductData.push([
            styledCell(dateFormatted, titleStyle),
            styledCell('净值', titleStyle),
            styledCell(netValue, titleStyle),
            styledCell('单日净值变化', titleStyle),
            styledCell(netValueChange, titleStyle)
        ]);
        
        let isFirstProduct = true;
        
        products.forEach((contracts, product) => {
            const prevContracts = previousProducts.get(product) || [];
            
            // 如果不是第一个品种，先添加一个空行分隔
            if (!isFirstProduct) {
                allProductData.push(['', '', '', '', '']);
            }
            isFirstProduct = false;
            
            // 计算该品种的合计数据
            let totalFloatingPnl = 0;
            let totalDailyChange = 0;
            let totalDelta = 0;
            
            // 先计算所有数据
            const dataRows = [];
            contracts.forEach(contract => {
                const previousContract = prevContracts.find(pc => pc.code === contract.code);
                const previousPnl = previousContract ? previousContract.floatingPnl : 0;
                const dailyChange = contract.floatingPnl - previousPnl;
                
                totalFloatingPnl += contract.floatingPnl || 0;
                totalDailyChange += dailyChange;
                totalDelta += contract.dollarDelta || 0;
                
                dataRows.push([
                    contract.code + ' ' + contract.direction, 
                    contract.position, 
                    contract.floatingPnl, 
                    previousPnl,
                    dailyChange
                ]);
            });
            
            // 添加品种标题行
            allProductData.push([
                styledCell('标的', headerStyle),
                styledCell(product, headerStyle),
                styledCell('$Delta', headerStyle),
                styledCell(totalDelta, headerStyle),
                styledCell('', headerStyle)
            ]);
            
            // 添加表头（部位行，无背景色）
            allProductData.push([
                styledCell('部位', subHeaderStyle),
                styledCell('数量', subHeaderStyle),
                styledCell('实时浮动盈亏', subHeaderStyle),
                styledCell('昨日收盘盈亏', subHeaderStyle),
                styledCell('单日盈亏损益', subHeaderStyle)
            ]);
            
            // 添加数据行
            dataRows.forEach(row => {
                allProductData.push([
                    styledCell(row[0], dataStyle),
                    styledCell(row[1], numberStyle),
                    styledCell(row[2], numberStyle),
                    styledCell(row[3], numberStyle),
                    styledCell(row[4], numberStyle)
                ]);
            });
            
            // 添加合计行（不包含昨日收盘盈亏的合计，无背景色）
            allProductData.push([
                styledCell('合计', totalStyle),
                styledCell('', totalStyle),
                styledCell(totalFloatingPnl, totalNumberStyle),
                styledCell('', totalStyle),
                styledCell(totalDailyChange, totalNumberStyle)
            ]);
            
            // 添加该品种的平仓盈亏行
            const closedPnl = closedPnlByProduct.get(product) || 0;
            if (closedPnl !== 0) {
                allProductData.push([
                    styledCell(`平仓盈亏：${closedPnl.toFixed(2)}`, closedPnlStyle),
                    styledCell('', closedPnlStyle),
                    styledCell('', closedPnlStyle),
                    styledCell('', closedPnlStyle),
                    styledCell('', closedPnlStyle)
                ]);
            }
        });
        
        // 添加已全部平仓品种的汇总行
        // 找出在交易记录中有平仓记录但当前没有持仓的品种
        closedPnlByProduct.forEach((pnl, product) => {
            if (!products.has(product) && pnl !== 0) {
                fullyClosedProducts.push({ product, pnl });
            }
        });
        
        console.log('已全部平仓品种:', fullyClosedProducts);
        
        // 如果有已全部平仓的品种，在最后添加汇总行
        if (fullyClosedProducts.length > 0) {
            console.log('准备添加已全部平仓汇总行，品种数量:', fullyClosedProducts.length);
            
            // 添加一个空行分隔
            allProductData.push(['', '', '', '', '']);
            
            // 添加汇总标题行
            allProductData.push([
                styledCell('已清仓品种盈亏', fullyClosedStyle),
                styledCell('', fullyClosedStyle),
                styledCell('', fullyClosedStyle),
                styledCell('', fullyClosedStyle),
                styledCell('', fullyClosedStyle)
            ]);
            
            // 每个品种单独一行
            fullyClosedProducts.forEach(item => {
                allProductData.push([
                    styledCell(item.product, dataStyle),
                    styledCell('', dataStyle),
                    styledCell('', dataStyle),
                    styledCell('', dataStyle),
                    styledCell(item.pnl.toFixed(2), numberStyle)
                ]);
            });
            
            // 添加合计行
            const totalClosedPnl = fullyClosedProducts.reduce((sum, item) => sum + item.pnl, 0);
            allProductData.push([
                styledCell('合计', fullyClosedStyle),
                styledCell('', fullyClosedStyle),
                styledCell('', fullyClosedStyle),
                styledCell('', fullyClosedStyle),
                styledCell(totalClosedPnl.toFixed(2), totalNumStyle)
            ]);
            
            console.log('已添加汇总行到allProductData');
        } else {
            console.log('没有已全部平仓的品种');
        }
        
        // 创建工作表
        const ws = XLSX.utils.aoa_to_sheet(allProductData);
        
        console.log('Excel总行数:', allProductData.length);
        
        // 设置列宽（紧凑格式，刚好显示标题文字）
        ws['!cols'] = [
            { wch: 20 },  // 第1列：部位/标的/平仓盈亏
            { wch: 9 },   // 第2列：数量
            { wch: 15 },  // 第3列：实时浮动盈亏
            { wch: 15 },  // 第4列：昨日收盘盈亏
            { wch: 15 }   // 第5列：单日盈亏损益
        ];
        
        XLSX.utils.book_append_sheet(wb, ws, '持仓分析');
        
        // 生成Excel文件并下载
        const fileName = `持仓分析_${currentDateFormat.replace(/\./g, '')}.xlsx`;
        XLSX.writeFile(wb, fileName);
        
        showStatus('Excel文件生成成功！', 'success');
    } catch (error) {
        showStatus('生成Excel文件失败，请重试', 'error');
    }
}

// 解析并合并实时持仓和持仓敏感度数据
function parseAndMergePositionData(sensitivityCsv, realtimeCsv) {
    // 解析实时持仓CSV
    const realtimeData = parseRealtimeCsv(realtimeCsv);
    
    // 解析持仓敏感度CSV并合并实时数据
    const contracts = parseSensitivityCsv(sensitivityCsv, realtimeData);
    
    return contracts;
}

// 解析实时持仓CSV
function parseRealtimeCsv(csvText) {
    const lines = csvText.split('\n');
    if (lines.length < 2) return {};
    
    const headers = parseCSVLine(lines[0]).map(h => h.trim());
    const columnIndex = {};
    headers.forEach((h, i) => {
        columnIndex[h] = i;
    });
    
    const realtimeData = {};
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const cells = parseCSVLine(line);
        const code = cells[columnIndex['合约代码']]?.trim() || '';
        
        if (code) {
            realtimeData[code] = {
                latestPrice: parseFloat(cells[columnIndex['最新价']] || 0) || 0,
                avgPrice: parseFloat(cells[columnIndex['开仓均价']] || 0) || 0,
                ratio: parseFloat(cells[columnIndex['比例']] || 0) || 0
            };
        }
    }
    
    return realtimeData;
}

// 解析持仓敏感度CSV并合并实时数据
function parseSensitivityCsv(csvText, realtimeData = {}) {
    const lines = csvText.split('\n');
    if (lines.length < 2) return [];
    
    const headers = parseCSVLine(lines[0]).map(h => h.trim());
    const columnIndex = {};
    headers.forEach((h, i) => {
        columnIndex[h] = i;
    });
    
    const contracts = [];
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const cells = parseCSVLine(line);
        const code = cells[columnIndex['合约代码']]?.trim() || '';
        
        if (!code) continue;
        
        const baseContract = extractBaseContract(code);
        const realtimeInfo = realtimeData[code] || {};
        
        contracts.push({
            code: code,
            baseContract: baseContract,
            direction: cells[columnIndex['买卖']]?.trim() || '',
            position: parseInt(cells[columnIndex['总持仓']] || 0),
            floatingPnl: parseFloat(cells[columnIndex['浮动盈亏']] || 0),
            optionValue: parseFloat(cells[columnIndex['期权市值']] || 0),
            dollarDelta: parseFloat(cells[columnIndex['$Delta']] || cells[columnIndex['Delta金额']] || 0),
            latestPrice: realtimeInfo.latestPrice || 0,
            avgPrice: realtimeInfo.avgPrice || 0,
            ratio: realtimeInfo.ratio || 0
        });
    }
    
    return contracts;
}

// 解析资金CSV
function parseFundCsv(csvText) {
    const lines = csvText.split('\n');
    if (lines.length < 2) return null;
    
    const headers = lines[0].split(',').map(h => h.trim());
    const columnIndex = {};
    headers.forEach((h, i) => {
        columnIndex[h] = i;
    });
    
    const dataLine = lines[1].trim();
    if (!dataLine) return null;
    
    const cells = parseCSVLine(dataLine);
    
    return {
        dynamicEquity: parseFloat(cells[columnIndex['动态权益']] || 0),
        totalDynamicMargin: parseFloat(cells[columnIndex['动态权益(含 期权)']] || cells[columnIndex['动态权益']] || 0)
    };
}

// 解析交易记录CSV
function parseTradeCsv(csvText) {
    const lines = csvText.split('\n');
    if (lines.length < 2) return [];
    
    const headers = parseCSVLine(lines[0]).map(h => h.trim());
    const columnIndex = {};
    headers.forEach((h, i) => {
        columnIndex[h] = i;
    });
    
    const trades = [];
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const cells = parseCSVLine(line);
        const contractCode = cells[columnIndex['合约代码']]?.trim() || '';
        
        if (contractCode) {
            trades.push({
                contractCode: contractCode,
                buySell: cells[columnIndex['买卖']]?.trim() || '',
                openClose: cells[columnIndex['开平']]?.trim() || '',
                orderPrice: parseFloat(cells[columnIndex['报单价格']] || 0),
                orderQuantity: parseInt(cells[columnIndex['报单数量']] || 0),
                avgPrice: parseFloat(cells[columnIndex['成交均价']] || 0),
                filledQuantity: parseInt(cells[columnIndex['成交数量']] || 0),
                tradeTime: cells[columnIndex['成交时间']]?.trim() || '',
                fee: parseFloat(cells[columnIndex['手续费']] || 0),
                profitLoss: cells[columnIndex['平仓盈亏(逐笔)']] || '0'
            });
        }
    }
    
    return trades;
}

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
    
    // 生成Excel按钮
    const generateExcelBtn = document.getElementById('generateExcelBtn');
    if (generateExcelBtn) {
        generateExcelBtn.addEventListener('click', function() {
            generateExcel();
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
    // 保存用户选择的日期
    window.currentDisplayDate = dateStr;
    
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

// 设置自适应列宽
function setAutoColumnWidth(worksheet) {
    const range = XLSX.utils.decode_range(worksheet['!ref']);
    
    // 计算每列的最大宽度
    const colWidths = {};
    for (let C = range.s.c; C <= range.e.c; ++C) {
        let maxWidth = 0;
        for (let R = range.s.r; R <= range.e.r; ++R) {
            const cell_address = {r:R, c:C};
            if (worksheet[cell_address]) {
                const cell = worksheet[cell_address];
                const cellText = cell.v !== undefined ? String(cell.v) : '';
                // 计算实际宽度（中文字符算2个宽度，英文算1个）
                let width = 0;
                for (let char of cellText) {
                    width += char.charCodeAt(0) > 255 ? 2 : 1;
                }
                if (width > maxWidth) {
                    maxWidth = width;
                }
            }
        }
        colWidths[C] = maxWidth + 4; // 添加一些额外宽度
    }
    
    // 设置列宽
    worksheet['!cols'] = Object.keys(colWidths).map(col => ({
        wch: colWidths[col]
    }));
}

// 导出函数
window.initLogin = initLogin;
window.checkLoginStatus = checkLoginStatus;
window.showLoginInterface = showLoginInterface;
window.showMainInterface = showMainInterface;
window.initEventListeners = initEventListeners;
window.initCalendar = initCalendar;
window.generateExcel = generateExcel;
window.initYearMonthSelectors = initYearMonthSelectors;
window.changeMonth = changeMonth;
window.loadSavedDates = loadSavedDates;
window.renderCalendar = renderCalendar;
window.selectDate = selectDate;
window.updateContractFilter = updateContractFilter;
window.updateExchangeAndContractFilter = updateExchangeAndContractFilter;
window.updateNavigationButtonsPosition = updateNavigationButtonsPosition;

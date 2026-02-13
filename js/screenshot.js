// ========== 截图功能模块 ==========
// 依赖: utils.js
// 注意: 主要截图功能在内联脚本中实现，此文件仅提供辅助功能

console.log('[截图模块] 已加载 - 使用内联截图功能');

// 添加悬停效果
function addHoverEffect(element, options = {}) {
    const { scale = 1.1, shadowColor = 'rgba(0, 0, 0, 0.4)', shadowBlur = '12px', shadowSpread = '0px' } = options;
    if (!element) return;
    element.addEventListener('mouseover', () => {
        element.style.transform = `scale(${scale})`;
        element.style.boxShadow = `0 0 ${shadowBlur} ${shadowSpread} ${shadowColor}`;
    });
    element.addEventListener('mouseout', () => {
        element.style.transform = 'scale(1)';
        element.style.boxShadow = 'none';
    });
}

// 导出函数
window.addHoverEffect = addHoverEffect;

// 注意: 截图按钮的事件处理在内联脚本中实现
// 该实现：
// 1. 复制到剪贴板而非下载
// 2. 排除筛选品种面板和切换账户面板
// 3. 只包含资金面板、图表、持仓表格等核心内容

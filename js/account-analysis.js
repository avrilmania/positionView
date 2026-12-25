(function(){
'use strict';

/* =========================================================
   Config & state
   ========================================================= */
const PROD_API = 'https://trading-position-api-223382-8-1341032598.sh.run.tcloudbase.com/api';
const API_BASE = (function(){
  const proto = window.location.protocol;
  const host = window.location.hostname;
  if(proto === 'http:' || proto === 'https:'){
    if(host === 'localhost' || host === '127.0.0.1'){
      return window.location.origin + '/api';
    }
    return PROD_API;
  }
  return 'http://localhost:5000/api';
})();

const DIM_INFO = {
  week: { label:'周度', pageTitle:'周度账户总览' },
  month: { label:'月度', pageTitle:'月度账户总览' },
  year: { label:'年度', pageTitle:'年度账户总览' },
  custom: { label:'自定义', pageTitle:'自定义区间账户总览' }
};

const state = {
  accountId: null,
  dim: 'week',
  periodIdx: 0,
  customStart: null,
  customEnd: null,
  meta: null,
  periods: [],
  model: null,
  requestSeq: 0,
  basis: 'incl',
  source: 'csv',
  commPage: 1,
  commPageSize: 20,
  commFilter: '',
  commSortKey: 'end',
  commSortDir: 'desc',
  stockPage: 1,
  stockPageSize: 20,
  stockFilter: '',
  stockSortKey: 'date',
  stockSortDir: 'desc',
  productStatsSortKey: 'net',
  productStatsSortDir: 'desc',
  expirySortKey: 'date',
  expirySortDir: 'desc',
  productChartSort: 'winRate',
  klineScope: 'window',
  klineMode: 'summary',
  detailCache: {},
  klineCache: {},
  marketNoteSeq: 0,
  marketNoteCache: {}
};

/* =========================================================
   Utils
   ========================================================= */
const nf0 = new Intl.NumberFormat('zh-CN', { maximumFractionDigits:0 });
const nf2 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits:2, maximumFractionDigits:2 });

function isNil(v){ return v === null || v === undefined || (typeof v === 'number' && !isFinite(v)); }

function money(v, digits, withSign){
  if(isNil(v)) return '—';
  if(withSign === undefined) withSign = true;
  const abs = Math.abs(v);
  const body = digits ? nf2.format(abs) : nf0.format(Math.round(abs));
  let sign = '';
  if(withSign){ if(v > 0) sign = '+'; else if(v < 0) sign = '-'; }
  else if(v < 0){ sign = '-'; }
  return sign + '¥' + body;
}
function pct(v){
  if(isNil(v)) return '—';
  if(Math.abs(v) < 0.005) return '0.00%';
  return (v > 0 ? '+' : '') + nf2.format(v) + '%';
}
function toneClass(v){
  if(isNil(v)) return 'tone-flat';
  if(v > 0.000001) return 'tone-up';
  if(v < -0.000001) return 'tone-down';
  return 'tone-flat';
}
function fmtAxis(v){
  const a = Math.abs(v);
  if(a >= 100000000) return (v/100000000).toFixed(2) + '亿';
  if(a >= 10000) return (v/10000).toFixed(1) + '万';
  return nf0.format(Math.round(v));
}
function fmtNavTick(v, step){
  const st = Math.abs(step) || 0.0001;
  const dec = st >= 0.01 ? 4 : (st >= 0.001 ? 5 : 6);
  return Number(v).toFixed(dec);
}
function fmtPrice(v){
  if(isNil(v)) return '—';
  const n = Number(v);
  if(Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n));
  return n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}
function fmtIsoShort(iso){
  if(!iso) return '';
  const p = String(iso).split('-');
  return p.length === 3 ? p[0] + '.' + p[1] + '.' + p[2] : String(iso);
}
function numFixed(v, digits, fallback){
  if(isNil(v)) return fallback === undefined ? '—' : fallback;
  return Number(v).toFixed(digits);
}
function moneyOrDash(v, n, digits, withSign){
  if(!n) return '—';
  return money(v, digits, withSign);
}
function ratioOrDash(v, n, digits){
  if(!n || isNil(v)) return '—';
  return Number(v).toFixed(digits);
}
function sparseIndices(n, maxLabels){
  if(n <= 0) return [];
  if(n <= maxLabels) return Array.from({length:n}, function(_,i){ return i; });
  const out = [0];
  const step = (n - 1) / (maxLabels - 1);
  for(let k=1; k<maxLabels-1; k++) out.push(Math.round(k * step));
  out.push(n - 1);
  return Array.from(new Set(out));
}
function buildLinePath(pts){
  if(!pts.length) return '';
  if(pts.length === 1) return 'M ' + pts[0][0] + ' ' + pts[0][1];
  let d = 'M ' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
  for(let i=0;i<pts.length-1;i++){
    const p0 = pts[i-1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i+1];
    const p3 = pts[i+2] || p2;
    const c1x = p1[0] + (p2[0]-p0[0])/6;
    const c1y = p1[1] + (p2[1]-p0[1])/6;
    const c2x = p2[0] - (p3[0]-p1[0])/6;
    const c2y = p2[1] - (p3[1]-p1[1])/6;
    d += ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ', ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
  }
  return d;
}
let uidCounter = 0;
function nextId(prefix){ uidCounter++; return prefix + uidCounter; }

function parseDateStr(str){
  if(!str) return null;
  const p = String(str).split('-').map(Number);
  if(p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
  const d = new Date(p[0], p[1]-1, p[2]);
  if(d.getFullYear() !== p[0] || d.getMonth() !== p[1]-1 || d.getDate() !== p[2]) return null;
  return d;
}
function isoDate(d){
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function listTradingDates(start, end){
  const out = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while(cur <= last){
    const wd = cur.getDay();
    if(wd !== 0 && wd !== 6) out.push(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

/* =========================================================
   Auth & API
   ========================================================= */
function showAuth(message){
  document.body.classList.remove('authed', 'loading');
  const err = document.getElementById('authError');
  if(err) err.textContent = message || '';
  const u = document.getElementById('authUsername');
  if(u) setTimeout(function(){ try{ u.focus(); }catch(e){} }, 30);
}
function showApp(){
  document.body.classList.add('authed');
}
function setLoading(flag){
  document.body.classList.toggle('loading', !!flag);
}
function showError(msg){
  const el = document.getElementById('errorBanner');
  if(!el) return;
  if(msg){ el.textContent = msg; el.hidden = false; }
  else { el.textContent = ''; el.hidden = true; }
}
async function apiGet(path){
  const res = await fetch(API_BASE + path, { headers: { 'Accept': 'application/json' } });
  let json = null;
  try { json = await res.json(); } catch(e){ json = null; }
  if(!res.ok || !json || json.success === false){
    throw new Error((json && json.error) || ('请求失败（HTTP ' + res.status + '）'));
  }
  return json;
}
async function apiPost(path, body){
  const res = await fetch(API_BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(body || {})
  });
  let json = null;
  try { json = await res.json(); } catch(e){ json = null; }
  if(!json){
    throw new Error('服务响应格式异常（HTTP ' + res.status + '）');
  }
  return json;
}

async function handleLoginSubmit(e){
  e.preventDefault();
  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;
  const err = document.getElementById('authError');
  const btn = document.getElementById('authSubmit');
  err.textContent = '';
  if(!username || !password){ err.textContent = '请输入用户名和密码'; return; }
  btn.disabled = true;
  try{
    const result = await apiPost('/login', { username: username, password: password });
    if(result && result.success){
      localStorage.setItem('isLoggedIn', 'true');
      localStorage.setItem('authToken', result.token);
      localStorage.setItem('sessionTime', Date.now().toString());
      document.getElementById('authPassword').value = '';
      showApp();
      await initDashboard();
    } else {
      err.textContent = (result && result.error) || '登录失败，请检查用户名和密码';
    }
  }catch(error){
    err.textContent = error.message || '登录失败，请检查网络连接';
  }finally{
    btn.disabled = false;
  }
}

async function checkLoginStatus(){
  const isLoggedIn = localStorage.getItem('isLoggedIn');
  const token = localStorage.getItem('authToken');
  if(isLoggedIn !== 'true' || !token){
    showAuth();
    return;
  }
  try{
    const result = await apiPost('/verify_token', { token: token });
    if(result.success && result.valid){
      showApp();
      await initDashboard();
    } else {
      localStorage.removeItem('isLoggedIn');
      localStorage.removeItem('authToken');
      localStorage.removeItem('sessionTime');
      showAuth();
    }
  }catch(error){
    showAuth('无法验证登录状态：' + (error.message || '请检查服务是否启动'));
  }
}

function logout(){
  if(!confirm('确定要退出登录吗？')) return;
  localStorage.removeItem('isLoggedIn');
  localStorage.removeItem('authToken');
  localStorage.removeItem('sessionTime');
  state.meta = null;
  state.model = null;
  showError('');
  showAuth();
}

/* =========================================================
   Data loading & controls
   ========================================================= */
async function initDashboard(){
  try{
    const accountsRes = await apiGet('/accounts');
    const accounts = accountsRes.accounts || [];
    if(!accounts.length){
      showError('未找到任何账户数据，请先在持仓分析页导入 CSV 数据。');
      return;
    }
    const accSel = document.getElementById('accountSelect');
    accSel.innerHTML = accounts.map(function(a){
      return '<option value="' + escapeAttr(a) + '">' + escapeAttr(a === 'default' ? '默认账户' : a) + '</option>';
    }).join('');
    const savedAccount = localStorage.getItem('currentAccount');
    let chosen = accounts.includes(savedAccount) ? savedAccount : (accounts.includes('default') ? 'default' : accounts[0]);
    // URL 参数支持（可选）
    try{
      const q = new URLSearchParams(window.location.search || '');
      const qa = q.get('account');
      if(qa && accounts.includes(qa)) chosen = qa;
      const qd = q.get('dim');
      if(qd && DIM_INFO[qd]) state.dim = qd;
      const qsrc = q.get('source');
      if(qsrc === 'csv' || qsrc === 'report') state.source = qsrc;
      state.basis = 'incl';
      const qs = q.get('start'), qe = q.get('end');
      if(qs && qe){ state.customStart = qs; state.customEnd = qe; }
    }catch(e){}
    state.accountId = chosen;
    window.currentAccount = chosen;
    accSel.value = chosen;
    localStorage.setItem('currentAccount', chosen);
    document.querySelectorAll('#dimTabs button').forEach(function(b){
      b.classList.toggle('active', b.getAttribute('data-dim') === state.dim);
    });
    document.querySelectorAll('#sourceTabs button').forEach(function(b){
      b.classList.toggle('active', b.getAttribute('data-source') === state.source);
    });
    await loadMetaAndData();
  }catch(error){
    showError('加载账户列表失败：' + (error.message || '请检查后端服务'));
  }
}

function escapeAttr(s){
  return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function escapeHtml(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function defaultCustomRange(meta){
  const end = parseDateStr(meta.data_end) || new Date();
  const min = parseDateStr(meta.data_start) || end;
  let start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  start.setDate(start.getDate() - 29);
  if(start < min) start = min;
  return { start: isoDate(start), end: isoDate(end) };
}

function validateCustomRange(s, e){
  if(!s || !e) return '请选择开始和结束日期';
  const meta = state.meta;
  if(!meta || !meta.data_start || !meta.data_end) return '暂无可用数据范围';
  const sd = parseDateStr(s), ed = parseDateStr(e);
  if(!sd || !ed) return '日期格式不正确';
  if(sd > ed) return '开始日期不能晚于结束日期';
  if(s < meta.data_start || e > meta.data_end){
    return '数据范围为 ' + meta.data_start + ' – ' + meta.data_end;
  }
  if(!listTradingDates(sd, ed).length) return '所选区间没有交易日，请调整日期';
  return '';
}

async function loadMetaAndData(){
  if(!state.accountId) return;
  setLoading(true);
  showError('');
  try{
    const res = await apiGet('/account_analysis/meta?account=' + encodeURIComponent(state.accountId) +
      '&source=' + encodeURIComponent(state.source));
    const meta = res.data;
    state.meta = meta;
    state.source = meta.source || state.source;
    state.basis = 'incl';
    document.querySelectorAll('#sourceTabs button').forEach(function(b){
      b.classList.toggle('active', b.getAttribute('data-source') === state.source);
    });
    state.periods = (meta.periods && meta.periods[state.dim]) || [];
    state.periodIdx = 0;
    const startInput = document.getElementById('startDate');
    const endInput = document.getElementById('endDate');
    startInput.min = meta.data_start || '';
    startInput.max = meta.data_end || '';
    endInput.min = meta.data_start || '';
    endInput.max = meta.data_end || '';
    // 校验 URL / 旧的 custom 区间，无效则用默认
    if(!state.customStart || !state.customEnd || validateCustomRange(state.customStart, state.customEnd)){
      const def = defaultCustomRange(meta);
      state.customStart = def.start;
      state.customEnd = def.end;
    }
    const badge = document.getElementById('dataBadge');
    if(badge){
      badge.textContent = state.accountId + ' · ' + (meta.sourceLabel || 'CSV 数据') +
        (meta.softwareAccount ? '（' + meta.softwareAccount + '）' : '') +
        ' · 数据 ' + meta.data_start + ' – ' + meta.data_end + ' · ' + meta.dates_count + ' 个交易日';
    }
    syncDimControls();
    await loadOverview();
  }catch(error){
    setLoading(false);
    if(state.meta && state.meta.source && state.meta.source !== state.source){
      state.source = state.meta.source;
      document.querySelectorAll('#sourceTabs button').forEach(function(b){
        b.classList.toggle('active', b.getAttribute('data-source') === state.source);
      });
    }
    showError('账户数据加载失败：' + (error.message || '请稍后重试'));
  }
}

function syncDimControls(){
  const isCustom = state.dim === 'custom';
  document.getElementById('periodControl').hidden = isCustom;
  document.getElementById('rangeControls').hidden = !isCustom;
  if(isCustom){
    document.getElementById('startDate').value = state.customStart || '';
    document.getElementById('endDate').value = state.customEnd || '';
    document.getElementById('rangeError').textContent = '';
  } else {
    fillPeriodSelect();
  }
}

function fillPeriodSelect(){
  const sel = document.getElementById('periodSelect');
  const list = state.periods || [];
  if(!list.length){
    sel.innerHTML = '<option value="0">暂无周期</option>';
    return;
  }
  if(state.periodIdx < 0 || state.periodIdx >= list.length) state.periodIdx = 0;
  sel.innerHTML = list.map(function(p, i){
    return '<option value="' + i + '">' + escapeHtml(p.label) + '</option>';
  }).join('');
  sel.value = String(state.periodIdx);
}

async function loadOverview(){
  if(!state.accountId || !state.meta) return;
  let start = null, end = null;
  if(state.dim === 'custom'){
    const err = validateCustomRange(state.customStart, state.customEnd);
    if(err){
      document.getElementById('rangeError').textContent = err;
      return;
    }
    document.getElementById('rangeError').textContent = '';
    start = state.customStart; end = state.customEnd;
  } else {
    const list = state.periods || [];
    const p = list[state.periodIdx] || list[0];
    if(!p){ showError('所选维度暂无可用周期数据。'); return; }
    start = p.start; end = p.end;
  }
  const seq = ++state.requestSeq;
  setLoading(true);
  try{
    const url = '/account_analysis/overview?account=' + encodeURIComponent(state.accountId) +
      '&dim=' + encodeURIComponent(state.dim) +
      '&start=' + encodeURIComponent(start) + '&end=' + encodeURIComponent(end) +
      '&basis=incl&source=' + encodeURIComponent(state.source);
    const res = await apiGet(url);
    if(seq !== state.requestSeq) return;
    state.model = res.data;
    state.commPage = 1;
    state.stockPage = 1;
    state.commFilter = '';
    state.stockFilter = '';
    state.commSortKey = 'end';
    state.commSortDir = 'desc';
    state.stockSortKey = 'date';
    state.stockSortDir = 'desc';
    state.productStatsSortKey = 'net';
    state.productStatsSortDir = 'desc';
    state.expirySortKey = 'date';
    state.expirySortDir = 'desc';
    state.detailCache = {};
    state.klineCache = {};
    showError('');
    render();
  }catch(error){
    if(seq !== state.requestSeq) return;
    showError('数据加载失败：' + (error.message || '请稍后重试'));
  }finally{
    if(seq === state.requestSeq) setLoading(false);
  }
}

function applyCustomRange(){
  const s = document.getElementById('startDate').value;
  const e = document.getElementById('endDate').value;
  const errEl = document.getElementById('rangeError');
  const err = validateCustomRange(s, e);
  if(err){
    errEl.textContent = err;
    return;
  }
  errEl.textContent = '';
  state.customStart = s;
  state.customEnd = e;
  loadOverview();
}

/* =========================================================
   Render: KPI
   ========================================================= */
function renderKpi(m){
  const host = document.getElementById('kpiGrid');
  const hasEq = !!m.hasEquity && !isNil(m.netPnl);
  const feePct = hasEq && Math.abs(m.netPnl) > 0 ? (m.fee / Math.abs(m.netPnl) * 100) : null;
  const ddValue = hasEq ? (m.maxDD && m.maxDD.pct < -0.0001 ? '-' + nf2.format(Math.abs(m.maxDD.pct)) + '%' : '0.00%') : '—';
  const changeBase = isNil(m.change) ? '环比上期 —' : '环比上期 ' + money(m.change);
  const changeSub = changeBase;
  let retSub = '时间加权 · 剔除出入金影响';
  if(!hasEq) retSub = '所选区间无资金数据';
  else {
    if(state.meta && m.period && m.period.start && state.meta.first_fund_date && m.period.start < state.meta.first_fund_date && m.series && m.series.length){
      retSub = '时间加权 · 实际自 ' + fmtIsoShort(m.series[0].date) + ' 起';
    }
    retSub += ' · 含期权市值口径';
  }
  const basisEndLabel = '期末动态权益';
  const basisEndSub = '动态权益(含 期权)口径';
  const cards = [
    { label:'区间净盈亏', value: hasEq ? money(m.netPnl) : '—', cls: hasEq ? toneClass(m.netPnl) : 'tone-flat',
      sub: hasEq ? changeSub : '所选区间无资金数据', subCls: hasEq ? toneClass(m.change) : '', primary:true },
    { label:'区间收益率', value: hasEq ? pct(m.retPct) : '—', cls: hasEq ? toneClass(m.retPct) : 'tone-flat',
      sub: retSub },
    { label:basisEndLabel, value: hasEq ? '¥' + nf0.format(Math.round(m.endEquity)) : '—', cls:'',
      sub:basisEndSub },
    { label:'最大回撤', value: ddValue, cls: hasEq && m.maxDD && m.maxDD.pct < 0 ? 'tone-down' : '',
      sub: hasEq && m.maxDD ? (m.maxDD.pct < -0.0001 ? (money(m.maxDD.amount) + ' · ' + m.maxDD.peakLabel + ' → ' + m.maxDD.troughLabel) : '区间内未发生回撤') : '—' },
    { label:'手续费合计', value:'¥' + nf0.format(Math.round(m.fee || 0)), cls:'',
      sub: feePct === null ? '占 |净盈亏| —' : ('占 |净盈亏| ' + feePct.toFixed(1) + '%') },
    { label:'交易样本', value:nf0.format(m.comm.n + m.stock.n), cls:'',
      sub:'商品回合 ' + m.comm.n + ' · 股指单子 ' + m.stock.n },
    { label:'商品回合胜率', value: ratioOrDash(m.comm.winRate, m.comm.n, 1) + (m.comm.n ? '%' : ''),
      cls:'', sub:'股指单子胜率 ' + (m.stock.n ? m.stock.winRate.toFixed(1) + '%' : '—') },
    { label:'商品回合盈亏比', value: ratioOrDash(m.comm.payoff, m.comm.n, 2),
      cls:'', sub:'股指单子 ' + ratioOrDash(m.stock.payoff, m.stock.n, 2) }
  ];
  host.innerHTML = cards.map(function(c){
    return '<article class="kpi-card' + (c.primary ? ' primary' : '') + '">' +
      '<div class="kpi-label">' + c.label + '</div>' +
      '<div class="kpi-value ' + c.cls + '">' + c.value + '</div>' +
      '<div class="kpi-sub ' + (c.subCls || '') + '">' + c.sub + '</div>' +
      '</article>';
  }).join('');
}

/* =========================================================
   Render: equity + drawdown
   ========================================================= */
function renderEquity(m){
  const eqHost = document.getElementById('equityChart');
  const ddHost = document.getElementById('drawdownChart');
  const equitySubEl = document.getElementById('equitySub');
  const isExcl = false;
  if(equitySubEl){
    equitySubEl.textContent = '账户净值（含期权市值，期初 = 1.0000，剔除出入金影响）· 日终快照 · 下图：相对前期峰值的回撤';
  }
  const s = m.series || [];
  if(!m.hasEquity || s.length < 2){
    const msg = m.hasEquity
      ? '所选区间暂无新的资金快照（仅期初基准），无法绘制权益曲线。'
      : '所选区间暂无资金快照，无法绘制权益曲线与回撤。';
    eqHost.innerHTML = '<div class="empty-state">' + msg + '</div>';
    ddHost.innerHTML = '';
    document.getElementById('equityFoot').innerHTML = '期间出入金：— · 资金数据起始：' + (state.meta && state.meta.first_fund_date ? state.meta.first_fund_date : '—') + ' · 请选择包含资金快照的区间。';
    return;
  }

  const W = 760, H = 246, pl = 58, pr = 22, pt = 18, pb = 28;
  const baseAdj = !isNil(s[0].adjValue) ? s[0].adjValue : s[0].value;
  const plotVal = function(p){
    if(!isNil(p.nav)) return p.nav;
    const adj = !isNil(p.adjValue) ? p.adjValue : p.value;
    return baseAdj ? adj / baseAdj : 1;
  };
  const rawMin = Math.min.apply(null, s.map(plotVal));
  const rawMax = Math.max.apply(null, s.map(plotVal));
  const span = rawMax - rawMin || Math.max(1, rawMax * 0.01);
  const min = rawMin - span * 0.14;
  const max = rawMax + span * 0.16;
  const X = function(i){ return pl + (i / (s.length - 1)) * (W - pl - pr); };
  const Y = function(v){ return pt + (1 - (v - min) / (max - min)) * (H - pt - pb); };
  const pts = s.map(function(p, i){ return [X(i), Y(plotVal(p))]; });
  const line = buildLinePath(pts);
  const gid = nextId('eqg');
  const baseY = H - pb;
  const area = line + ' L ' + pts[pts.length-1][0].toFixed(1) + ' ' + baseY + ' L ' + pts[0][0].toFixed(1) + ' ' + baseY + ' Z';

  let grid = '';
  const eqStep = (max - min) / 4;
  for(let k=0;k<=4;k++){
    const val = min + (max - min) * k / 4;
    const yy = Y(val);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W-pr) + '" y2="' + yy.toFixed(1) + '" stroke="#1b2a3d" stroke-dasharray="' + (k === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl-8) + '" y="' + (yy+3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="10.5">' + fmtNavTick(val, eqStep) + '</text>';
  }
  let xlabels = '';
  sparseIndices(s.length, 6).forEach(function(i){
    const anchor = i === 0 ? 'start' : (i === s.length-1 ? 'end' : 'middle');
    const xx = i === 0 ? X(i)-2 : (i === s.length-1 ? X(i)+2 : X(i));
    xlabels += '<text x="' + xx.toFixed(1) + '" y="' + (H-8) + '" text-anchor="' + anchor + '" fill="#6f8199" font-size="10.5">' + escapeHtml(s[i].label) + '</text>';
  });
  let hover = '';
  s.forEach(function(p, i){
    const dateTxt = p.date || '';
    const pv = plotVal(p);
    hover += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(pv).toFixed(1) + '" r="7" fill="transparent"><title>' + escapeHtml(p.label) + (dateTxt ? '（' + dateTxt + '）' : '') + ' · 净值 ' + pv.toFixed(4) + ' · ' + (isExcl ? '结算权益 ' : '动态权益(含期权) ') + '¥' + nf2.format(p.value) + '</title></circle>';
  });
  const last = s[s.length-1];
  const lastPlot = plotVal(last);
  const lx = X(s.length-1), ly = Y(lastPlot);
  const endDot = '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="4" fill="#64b5f6" stroke="#0a0e14" stroke-width="2"/>' +
    '<text x="' + (lx-8).toFixed(1) + '" y="' + (ly-10).toFixed(1) + '" text-anchor="end" fill="#dbeafe" font-size="11.5" font-weight="600">净值 ' + lastPlot.toFixed(4) + '</text>';

  eqHost.innerHTML =
    '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="权益曲线">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="#64b5f6" stop-opacity="0.26"/>' +
        '<stop offset="100%" stop-color="#64b5f6" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      grid + xlabels +
      '<path d="' + area + '" fill="url(#' + gid + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="#64b5f6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      endDot + hover +
    '</svg>';

  // ---- drawdown ----
  const dd = m.dtSeries || [];
  if(dd.length < 2){
    ddHost.innerHTML = '';
  } else {
    const W2 = 760, H2 = 112, pl2 = 58, pr2 = 22, pt2 = 10, pb2 = 22;
    const rawMinDD = Math.min.apply(null, dd.map(function(d){ return d.pct; }));
    const minDD = Math.min(-0.05, rawMinDD * 1.2);
    const X2 = function(i){ return pl2 + (i / (dd.length - 1)) * (W2 - pl2 - pr2); };
    const Y2 = function(v){ return pt2 + (Math.abs(v) / Math.abs(minDD)) * (H2 - pt2 - pb2); };
    const pts2 = dd.map(function(d, i){ return [X2(i), Y2(d.pct)]; });
    const line2 = buildLinePath(pts2);
    const gid2 = nextId('ddg');
    const area2 = line2 + ' L ' + pts2[pts2.length-1][0].toFixed(1) + ' ' + pt2 + ' L ' + pts2[0][0].toFixed(1) + ' ' + pt2 + ' Z';
    let grid2 = '<line x1="' + pl2 + '" y1="' + pt2 + '" x2="' + (W2-pr2) + '" y2="' + pt2 + '" stroke="#2a3b50" stroke-dasharray="3 4"/>' +
      '<text x="' + (pl2-8) + '" y="' + (pt2+3.5) + '" text-anchor="end" fill="#6f8199" font-size="10">0%</text>' +
      '<text x="' + (pl2-8) + '" y="' + (H2-pb2+3.5) + '" text-anchor="end" fill="#6f8199" font-size="10">' + minDD.toFixed(1) + '%</text>';
    let xl2 = '';
    sparseIndices(dd.length, 6).forEach(function(i){
      const anchor = i === 0 ? 'start' : (i === dd.length-1 ? 'end' : 'middle');
      const xx = i === 0 ? X2(i)-2 : (i === dd.length-1 ? X2(i)+2 : X2(i));
      xl2 += '<text x="' + xx.toFixed(1) + '" y="' + (H2-6) + '" text-anchor="' + anchor + '" fill="#6f8199" font-size="10">' + escapeHtml(dd[i].label) + '</text>';
    });
    let hover2 = '';
    dd.forEach(function(d, i){
      hover2 += '<circle cx="' + X2(i).toFixed(1) + '" cy="' + Y2(d.pct).toFixed(1) + '" r="6" fill="transparent"><title>' + escapeHtml(d.label) + ' 回撤 ' + d.pct.toFixed(2) + '%</title></circle>';
    });
    ddHost.innerHTML =
      '<svg class="chart-svg" viewBox="0 0 ' + W2 + ' ' + H2 + '" role="img" aria-label="回撤曲线">' +
        '<defs><linearGradient id="' + gid2 + '" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#ff8a65" stop-opacity="0.36"/>' +
          '<stop offset="100%" stop-color="#ff8a65" stop-opacity="0.03"/>' +
        '</linearGradient></defs>' +
        grid2 +
        '<path d="' + area2 + '" fill="url(#' + gid2 + ')"/>' +
        '<path d="' + line2 + '" fill="none" stroke="#ff8a65" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        xl2 + hover2 +
      '</svg>';
  }

  const navStart = plotVal(s[0]);
  const navEnd = plotVal(s[s.length-1]);
  const stLabel = isExcl ? '结算权益' : '动态权益(含期权)';
  document.getElementById('equityFoot').innerHTML =
    '净值（期初 = 1.0000，剔除出入金）<strong>' + navStart.toFixed(4) + ' → ' + navEnd.toFixed(4) + '</strong> · 期间出入金：入金 <strong>¥' + nf2.format(m.flows ? m.flows.in : 0) + '</strong> · 出金 <strong>¥' + nf2.format(m.flows ? m.flows.out : 0) +
    '</strong> · ' + stLabel + '：期初 <strong>¥' + nf0.format(Math.round(s[0].value)) +
    '</strong> → 期末 <strong>¥' + nf0.format(Math.round(m.endEquity)) + '</strong> · 最大回撤 <strong class="' + (m.maxDD && m.maxDD.pct < 0 ? 'tone-down' : '') + '">' +
    nf2.format(m.maxDD ? m.maxDD.pct : 0) + '%</strong>（折算 ' + money(m.maxDD ? m.maxDD.amount : 0) + '）';
}

/* =========================================================
   Render: returns view
   ========================================================= */
function renderCalendarHTML(cal){
  if(!cal) return '<div class="empty-state">暂无日历数据</div>';
  const wdNames = ['一','二','三','四','五','六','日'];
  const head = wdNames.map(function(d){ return '<span>' + d + '</span>'; }).join('');
  const first = new Date(cal.year, cal.monthIndex, 1).getDay();
  const offset = (first + 6) % 7;
  const dim = new Date(cal.year, cal.monthIndex + 1, 0).getDate();
  const fromDay = cal.fromDay || 1;
  const byDay = cal.byDay || {};
  const vals = Object.keys(byDay).map(function(k){ return Math.abs(byDay[k].pct); });
  const maxAbs = Math.max.apply(null, vals.concat([0.1]));
  let cells = '';
  for(let i=0;i<offset;i++) cells += '<div class="cal-cell cal-empty" style="background:transparent;border-color:transparent"></div>';
  for(let d=1; d<=dim; d++){
    const dt = new Date(cal.year, cal.monthIndex, d);
    const wd = dt.getDay();
    const weekend = wd === 0 || wd === 6;
    const outside = d < fromDay;
    const future = d > cal.asOf;
    const ret = byDay[String(d)] || byDay[d];
    if(weekend){
      cells += '<div class="cal-cell cal-weekend"><span class="cal-day">' + d + '</span></div>';
    } else if(outside || future || !ret){
      cells += '<div class="cal-cell cal-future"><span class="cal-day">' + d + '</span></div>';
    } else {
      const rgb = ret.pct >= 0 ? '244,67,54' : '76,175,80';
      const alpha = Math.min(0.62, 0.08 + Math.abs(ret.pct) / maxAbs * 0.5);
      cells += '<div class="cal-cell" title="' + escapeHtml(ret.label || ('') ) + ' ' + pct(ret.pct) + '" style="background:rgba(' + rgb + ',' + alpha.toFixed(2) + ')">' +
        '<span class="cal-day">' + d + '</span>' +
        '<span class="cal-val">' + pct(ret.pct) + '</span>' +
        '</div>';
    }
  }
  return '<div class="cal-head">' + head + '</div><div class="cal-grid">' + cells + '</div>';
}

function renderReturnsBarSVG(vals, compact){
  if(!vals || !vals.length) return '<div class="empty-state">暂无周期收益数据</div>';
  const W = 460, H = 252, pl = 40, pr = 14, pt = 20, pb = 34;
  let maxAbs = 0.01;
  vals.forEach(function(v){ if(Math.abs(v.pct) > maxAbs) maxAbs = Math.abs(v.pct); });
  const range = maxAbs * 1.25;
  const zeroY = pt + (H - pt - pb) / 2;
  const half = (H - pt - pb) / 2;
  const Y = function(v){ return zeroY - (v / range) * half; };
  const plotW = W - pl - pr;
  const n = vals.length;
  const slot = plotW / n;
  const bw = Math.min(36, Math.max(8, slot * 0.52));
  const dense = n > 12;
  const lblStep = dense ? Math.ceil(n / 10) : 1;
  const valStep = dense ? Math.ceil(n / 8) : 1;
  const valFont = dense ? 8.8 : (compact ? 9.6 : 10.5);
  const lblFont = dense ? 9 : (compact ? 9.5 : 10.5);

  let grid = '';
  [maxAbs, 0, -maxAbs].forEach(function(v){
    const yy = Y(v);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W-pr) + '" y2="' + yy.toFixed(1) + '" stroke="' + (v === 0 ? '#2c3e54' : '#1b2a3d') + '" stroke-dasharray="' + (v === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl-7) + '" y="' + (yy+3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="10">' +
      pct(v) + '</text>';
  });

  let bars = '', labels = '';
  vals.forEach(function(v, i){
    const cx = pl + slot * (i + 0.5);
    const x = cx - bw/2;
    const yv = Y(v.pct);
    const yTop = Math.min(yv, zeroY);
    const h = Math.max(1, Math.abs(yv - zeroY));
    const pos = v.pct >= 0;
    const fill = pos ? '#f44336' : '#4caf50';
    bars += '<rect x="' + x.toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + (dense ? 2.5 : 3.5) + '" fill="' + fill + '" opacity="0.88"><title>' + escapeHtml(v.label) + ' · ' + pct(v.pct) + ' · ' + money(v.amount) + '</title></rect>';
    if(i % valStep === 0){
      const ty = pos ? yTop - 5 : yTop + h + 11;
      bars += '<text x="' + cx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="middle" fill="' + (pos ? '#ff8a80' : '#81c784') + '" font-size="' + valFont + '" font-weight="600">' +
        pct(v.pct) + '</text>';
    }
    if(i % lblStep === 0){
      labels += '<text x="' + cx.toFixed(1) + '" y="' + (H-11) + '" text-anchor="middle" fill="#6f8199" font-size="' + lblFont + '">' + escapeHtml(v.label) + '</text>';
    }
  });
  return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="周期收益">' + grid + bars + labels + '</svg>';
}

function heatLegendHTML(extra){
  return '<span class="legend-note">亏损</span><span class="heat-scale">' +
    '<i class="heat-swatch" style="background:rgba(76,175,80,.65)"></i>' +
    '<i class="heat-swatch" style="background:rgba(76,175,80,.32)"></i>' +
    '<i class="heat-swatch" style="background:rgba(255,255,255,.07)"></i>' +
    '<i class="heat-swatch" style="background:rgba(244,67,54,.32)"></i>' +
    '<i class="heat-swatch" style="background:rgba(244,67,54,.65)"></i>' +
    '</span><span class="legend-note">盈利</span><span class="legend-note" style="margin-left:auto">' + extra + '</span>';
}
function barReturnsLegendHTML(){
  return '<span><i class="legend-dot" style="background:#f44336"></i>正收益</span>' +
    '<span><i class="legend-dot" style="background:#4caf50"></i>负收益</span>' +
    '<span class="legend-note" style="margin-left:auto">单位：%</span>';
}

function renderReturns(m){
  const title = document.getElementById('returnsTitle');
  const sub = document.getElementById('returnsSub');
  const host = document.getElementById('returnsChart');
  const legend = document.getElementById('returnsLegend');
  const foot = document.getElementById('returnsFoot');
  const v = m.returnsView || { type:'empty', title:'周期收益', sub:'暂无收益数据', foot:'' };
  title.textContent = v.title || '周期收益';
  sub.textContent = v.sub || '';
  foot.textContent = v.foot || '';
  if(v.type === 'empty'){
    host.innerHTML = '<div class="empty-state">' + escapeHtml(v.sub || '所选区间资金快照不足，无法计算收益。') + '</div>';
    legend.innerHTML = '';
    return;
  }
  if(v.type === 'calendar'){
    host.innerHTML = renderCalendarHTML(v.cal);
    legend.innerHTML = heatLegendHTML('周末 / 区间外 / 缺失快照日期不参与');
  } else {
    host.innerHTML = renderReturnsBarSVG(v.bars, v.compact);
    legend.innerHTML = barReturnsLegendHTML();
  }
}

/* =========================================================
   Render: cumulative & histogram
   ========================================================= */
function bucketize(values, maxBuckets){
  if(values.length <= maxBuckets) return values.slice();
  const out = [];
  const size = values.length / maxBuckets;
  for(let b=0;b<maxBuckets;b++){
    const start = Math.floor(b * size);
    const end = Math.floor((b+1) * size);
    let sum = 0;
    for(let i=start;i<end;i++) sum += values[i];
    out.push(sum);
  }
  return out;
}

function renderCumChartSVG(pnls){
  if(!pnls || !pnls.length) return '<div class="empty-state">所选区间暂无已实现盈亏序列</div>';
  const seq = bucketize(pnls, 48);
  const cum = [0];
  seq.forEach(function(v){ cum.push(cum[cum.length-1] + v); });
  const total = cum[cum.length-1];
  const color = total >= 0 ? '#f44336' : '#4caf50';
  const W = 460, H = 224, pl = 46, pr = 16, pt = 20, pb = 24;
  let mn = Math.min.apply(null, cum);
  let mx = Math.max.apply(null, cum);
  if(mn === mx){ mn -= 1; mx += 1; }
  const pad = (mx - mn) * 0.14;
  mn -= pad; mx += pad;
  const X = function(i){ return pl + (i / (cum.length - 1)) * (W - pl - pr); };
  const Y = function(v){ return pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb); };
  const pts = cum.map(function(v, i){ return [X(i), Y(v)]; });
  const line = buildLinePath(pts);
  const gid = nextId('cmlg');
  const area = line + ' L ' + pts[pts.length-1][0].toFixed(1) + ' ' + (H-pb) + ' L ' + pts[0][0].toFixed(1) + ' ' + (H-pb) + ' Z';
  let grid = '';
  for(let k=0;k<=2;k++){
    const val = mn + (mx - mn) * k / 2;
    const yy = Y(val);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W-pr) + '" y2="' + yy.toFixed(1) + '" stroke="#1b2a3d" stroke-dasharray="' + (k === 2 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl-7) + '" y="' + (yy+3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="10">' + fmtAxis(val) + '</text>';
  }
  const zeroLine = (mn < 0 && mx > 0)
    ? '<line x1="' + pl + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W-pr) + '" y2="' + Y(0).toFixed(1) + '" stroke="#31445c" stroke-dasharray="2 3"/>'
    : '';
  let hover = '';
  pts.forEach(function(p, i){
    if(pts.length > 24 && i % 2 === 1) return;
    hover += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="6" fill="transparent"><title>累计 ' + money(cum[i], 2) + '</title></circle>';
  });
  const lx = X(cum.length-1), ly = Y(total);
  const endDot = '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="4" fill="' + color + '" stroke="#0a0e14" stroke-width="2"/>';
  const endLabel = '<text x="' + (W-pr) + '" y="' + (pt-2) + '" text-anchor="end" fill="' + (total >= 0 ? '#ff8a80' : '#81c784') + '" font-size="12.5" font-weight="600">' + money(total, 2) + '</text>';

  return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="累计已实现盈亏">' +
    '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity="0.24"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/>' +
    '</linearGradient></defs>' +
    grid + zeroLine +
    '<path d="' + area + '" fill="url(#' + gid + ')"/>' +
    '<path d="' + line + '" fill="none" stroke="' + color + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
    endDot + endLabel +
    '<text x="' + pl + '" y="' + (H-7) + '" fill="#6f8199" font-size="10">期初</text>' +
    '<text x="' + (W-pr) + '" y="' + (H-7) + '" text-anchor="end" fill="#6f8199" font-size="10">期末</text>' +
    hover +
  '</svg>';
}

function fmtHistTick(v){
  if(v === 0) return '0';
  const a = Math.abs(v);
  const sign = v > 0 ? '+' : '-';
  if(a >= 10000) return sign + (a / 10000).toFixed(a % 10000 === 0 ? 0 : 1) + '万';
  if(a >= 1000) return sign + (a / 1000).toFixed(a % 1000 === 0 ? 0 : 1) + '千';
  return sign + nf0.format(a);
}

function histOverallStats(values){
  const arr = (values || []).slice().sort(function(a, b){ return a - b; });
  if(!arr.length) return null;
  const n = arr.length;
  const median = n % 2 === 1
    ? arr[(n - 1) / 2]
    : (arr[n / 2 - 1] + arr[n / 2]) / 2;
  const mean = arr.reduce(function(a, b){ return a + b; }, 0) / n;
  const losses = arr.filter(function(v){ return v < 0; }).length;
  return { n: n, median: median, mean: mean, losses: losses };
}

function renderHistogramSVG(values){
  if(!values || !values.length) return '<div class="empty-state">所选区间暂无盈亏分布数据</div>';
  const BIN = 1000;
  const CENTRAL_LIMIT = 10000;
  const TAIL_MAX_BINS = 20;
  let minVal = Infinity, maxVal = -Infinity;
  values.forEach(function(v){
    if(v < minVal) minVal = v;
    if(v > maxVal) maxVal = v;
  });
  const negExt = Math.max(0, -minVal - CENTRAL_LIMIT);
  const posExt = Math.max(0, maxVal - CENTRAL_LIMIT);
  const hasTail = negExt > 0 || posExt > 0;
  let tailBin = 5000;
  let nNegTail = 0, nPosTail = 0;
  let negLow = -CENTRAL_LIMIT, posHigh = CENTRAL_LIMIT;
  if(hasTail){
    const candidates = [5000, 10000, 20000, 50000, 100000, 200000, 500000];
    tailBin = candidates[candidates.length - 1];
    for(let i = 0; i < candidates.length; i++){
      const b = candidates[i];
      if(Math.ceil(negExt / b) <= TAIL_MAX_BINS && Math.ceil(posExt / b) <= TAIL_MAX_BINS){
        tailBin = b;
        break;
      }
    }
    nNegTail = negExt > 0 ? Math.ceil(negExt / tailBin) : 0;
    nPosTail = posExt > 0 ? Math.ceil(posExt / tailBin) : 0;
    negLow = -CENTRAL_LIMIT - nNegTail * tailBin;
    posHigh = CENTRAL_LIMIT + nPosTail * tailBin;
  }

  let cap = null;
  const buckets = [];
  if(!hasTail){
    const absMax = Math.max(Math.abs(minVal), Math.abs(maxVal));
    cap = Math.min(CENTRAL_LIMIT, Math.max(4000, Math.ceil(absMax / 2000) * 2000));
    const nCentral = Math.round(2 * cap / BIN);
    for(let i = 0; i < nCentral; i++){
      const from = -cap + i * BIN;
      const to = from + BIN;
      buckets.push({ from: from, to: to, count: 0, pos: to > 0, tail: false });
    }
  } else {
    for(let i = 0; i < nNegTail; i++){
      const from = negLow + i * tailBin;
      const to = from + tailBin;
      buckets.push({ from: from, to: to, count: 0, pos: false, tail: true });
    }
    for(let i = 0; i < 2 * CENTRAL_LIMIT / BIN; i++){
      const from = -CENTRAL_LIMIT + i * BIN;
      const to = from + BIN;
      buckets.push({ from: from, to: to, count: 0, pos: to > 0, tail: false });
    }
    for(let i = 0; i < nPosTail; i++){
      const from = CENTRAL_LIMIT + i * tailBin;
      const to = from + tailBin;
      buckets.push({ from: from, to: to, count: 0, pos: true, tail: true });
    }
  }
  const nBars = buckets.length;
  values.forEach(function(v){
    let placed = false;
    if(!hasTail){
      let idx = Math.floor((v + cap) / BIN);
      idx = Math.max(0, Math.min(nBars - 1, idx));
      buckets[idx].count++;
      placed = true;
    } else {
      for(let i = 0; i < nBars; i++){
        const b = buckets[i];
        if(v >= b.from && (v < b.to || (i === nBars - 1 && v <= b.to))){
          b.count++;
          placed = true;
          break;
        }
      }
    }
    if(!placed){
      if(v < buckets[0].from) buckets[0].count++;
      else buckets[nBars - 1].count++;
    }
  });
  const maxCount = Math.max.apply(null, buckets.map(function(b){ return b.count; }).concat([1]));

  const W = 460, H = 250, pl = 42, pr = 14, pt = 36, pb = 40;
  const plotW = W - pl - pr;
  const plotH = H - pt - pb;
  const slot = plotW / nBars;
  const bw = Math.min(30, Math.max(3, slot * 0.64));
  const Y = function(c){ return pt + (1 - c / maxCount) * plotH; };

  let grid = '';
  for(let k = 0; k <= 2; k++){
    const c = maxCount * k / 2;
    const yy = Y(c);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W-pr) + '" y2="' + yy.toFixed(1) + '" stroke="#1b2a3d" stroke-dasharray="' + (k === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl-7) + '" y="' + (yy+3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="10">' + Math.round(c) + '</text>';
  }

  const countFont = nBars > 36 ? 7.0 : (nBars > 16 ? 8.4 : 9.5);
  const showCounts = nBars <= 36 || slot >= 8.4;
  let bars = '';
  buckets.forEach(function(b, i){
    const cx = pl + slot * (i + 0.5);
    const x = cx - bw / 2;
    const yy = Y(b.count);
    const h = b.count ? Math.max(1.5, pt + plotH - yy) : 1;
    const fill = b.pos ? '#f44336' : '#4caf50';
    const opacity = b.count ? 0.86 : 0.12;
    const upperClose = (i === nBars - 1) ? ']' : ')';
    const tip = '[' + money(b.from, 0, false) + ', ' + money(b.to, 0, false) + upperClose + ' · ' + b.count + ' 笔' +
      (b.tail ? ('（超出 ±1 万，按 ' + nf0.format(tailBin) + ' 元分桶）') : '');
    bars += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + fill + '" opacity="' + opacity + '"><title>' + escapeHtml(tip) + '</title></rect>';
    if(b.count && showCounts){
      bars += '<text x="' + cx.toFixed(1) + '" y="' + (yy - 4).toFixed(1) + '" text-anchor="middle" fill="#9fb0c4" font-size="' + countFont + '">' + b.count + '</text>';
    }
  });

  const xForValue = function(v){
    for(let i = 0; i < buckets.length; i++){
      const b = buckets[i];
      if(v >= b.from && (v < b.to || (i === buckets.length - 1 && v <= b.to))){
        const frac = (v - b.from) / (b.to - b.from);
        return pl + slot * (i + Math.max(0, Math.min(1, frac)));
      }
    }
    if(v < buckets[0].from) return pl;
    return pl + slot * buckets.length;
  };

  let markers = '';
  const overallSt = histOverallStats(values);
  if(overallSt){
    const xMed = xForValue(overallSt.median);
    const xMean = xForValue(overallSt.mean);
    const yBot = pt + plotH;
    markers += '<line x1="' + xMed.toFixed(1) + '" y1="' + pt + '" x2="' + xMed.toFixed(1) + '" y2="' + yBot.toFixed(1) + '" stroke="#ffb74d" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.95"/>';
    markers += '<line x1="' + xMean.toFixed(1) + '" y1="' + pt + '" x2="' + xMean.toFixed(1) + '" y2="' + yBot.toFixed(1) + '" stroke="#64b5f6" stroke-width="1.2" stroke-dasharray="2 3" opacity="0.95"/>';
    const medTxt = '盈亏中位数 ' + money(overallSt.median, 2);
    const meanTxt = '盈亏平均数 ' + money(overallSt.mean, 2);
    const clampTextX = function(x, txt){
      const half = Math.min(plotW * 0.34, String(txt).length * 5.6 / 2 + 4);
      return Math.max(pl + half, Math.min(W - pr - half, x));
    };
    markers += '<text x="' + clampTextX(xMed, medTxt).toFixed(1) + '" y="13" text-anchor="middle" fill="#ffb74d" font-size="9.8" font-weight="600">' + escapeHtml(medTxt) + '</text>';
    markers += '<text x="' + clampTextX(xMean, meanTxt).toFixed(1) + '" y="25" text-anchor="middle" fill="#64b5f6" font-size="9.8" font-weight="600">' + escapeHtml(meanTxt) + '</text>';
  }

  let xlabels = '';
  const addLabel = function(v, x, anchor){
    xlabels += '<text x="' + x.toFixed(1) + '" y="' + (H - 13) + '" text-anchor="' + anchor + '" fill="#6f8199" font-size="9.5">' + fmtHistTick(v) + '</text>';
  };
  if(!hasTail){
    [-cap, -cap / 2, 0, cap / 2, cap].forEach(function(v){
      const idx = Math.round((v + cap) / BIN);
      const x = pl + slot * idx;
      const anchor = idx <= 0 ? 'start' : (idx >= nBars ? 'end' : 'middle');
      addLabel(v, x, anchor);
    });
  } else {
    const idxCentralStart = nNegTail;
    const idxZero = nNegTail + 10;
    const idxCentralEnd = nNegTail + 20;
    if(nNegTail > 0){
      addLabel(negLow, pl, 'start');
      if(nNegTail >= 2 && nNegTail * slot >= 26){
        addLabel(-CENTRAL_LIMIT, pl + slot * idxCentralStart, 'middle');
      }
    } else {
      addLabel(-CENTRAL_LIMIT, pl, 'start');
    }
    addLabel(0, pl + slot * idxZero, 'middle');
    if(nPosTail > 0){
      if(nPosTail >= 2 && nPosTail * slot >= 26){
        addLabel(CENTRAL_LIMIT, pl + slot * idxCentralEnd, 'middle');
      }
      addLabel(posHigh, W - pr, 'end');
    } else {
      addLabel(CENTRAL_LIMIT, W - pr, 'end');
    }
  }

  return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="盈亏分布">' +
    grid + bars + markers + xlabels + '</svg>';
}

/* =========================================================
   Render: mini stats / tables
   ========================================================= */
function miniStatHTML(label, value, sub, cls){
  return '<div class="mini-stat"><div class="mini-label">' + label + '</div>' +
    '<div class="mini-value ' + (cls || '') + '">' + value + '</div>' +
    (sub ? '<div class="mini-sub">' + sub + '</div>' : '') + '</div>';
}

function varietyOfComm(r){
  if(r.variety) return String(r.variety).toUpperCase();
  return String(r.product || '').replace(/\d.*$/, '').toUpperCase();
}
function varietyOfStock(r){
  if(r.variety) return String(r.variety).toUpperCase();
  return String(r.contract || '').replace(/\d.*$/, '').toUpperCase();
}
function uniqueSorted(arr){
  return Array.from(new Set(arr.filter(function(v){ return !!v; }))).sort(function(a, b){
    return String(a).localeCompare(String(b), 'zh-CN', { numeric: true });
  });
}
function refreshVarietyFilter(selectId, varieties, current){
  const sel = document.getElementById(selectId);
  let val = current || '';
  if(val && varieties.indexOf(val) === -1) val = '';
  if(sel){
    sel.innerHTML = '<option value="">全部品种</option>' + varieties.map(function(v){
      return '<option value="' + escapeAttr(v) + '">' + escapeHtml(v) + '</option>';
    }).join('');
    sel.value = val;
  }
  return val;
}
function updateSortHeaders(tableId, activeKey, dir){
  const table = document.getElementById(tableId);
  if(!table) return;
  table.querySelectorAll('thead th[data-sort-key]').forEach(function(th){
    const active = th.getAttribute('data-sort-key') === activeKey;
    th.classList.toggle('sort-active', active);
    th.setAttribute('aria-sort', active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none');
    const ind = th.querySelector('.sort-ind');
    if(ind) ind.textContent = active ? (dir === 'asc' ? '▲' : '▼') : '';
  });
}
function compareSortValues(a, b, dir){
  const aNil = a === null || a === undefined || (typeof a === 'number' && isNaN(a));
  const bNil = b === null || b === undefined || (typeof b === 'number' && isNaN(b));
  if(aNil && bNil) return 0;
  if(aNil) return 1;
  if(bNil) return -1;
  if(typeof a === 'number' && typeof b === 'number'){
    return dir === 'asc' ? a - b : b - a;
  }
  const sa = String(a), sb = String(b);
  const c = sa.localeCompare(sb, 'zh-CN', { numeric: true });
  return dir === 'asc' ? c : -c;
}
function commSortValue(key){
  const map = {
    product: function(r){ return r.product; },
    start: function(r){ return r.start_raw || r.start; },
    end: function(r){ return r.end_raw || r.end; },
    legs: function(r){ return Number(r.legs) || 0; },
    fee: function(r){ return Number(r.fee) || 0; },
    pnl: function(r){ return Number(r.pnl) || 0; },
    days: function(r){ return Number(r.days) || 0; },
    note: function(r){ return r.note || ''; }
  };
  return map[key] || map.end;
}
function stockSortValue(key){
  const map = {
    date: function(r){ return r.date_raw || r.date; },
    contract: function(r){ return r.contract; },
    dir: function(r){ return r.dir; },
    qty: function(r){ return Number(r.qty) || 0; },
    open: function(r){ return (r.open === null || r.open === undefined) ? null : Number(r.open); },
    close: function(r){ return Number(r.close) || 0; },
    gross: function(r){ return Number(r.gross) || 0; },
    fee: function(r){ return Number(r.fee) || 0; },
    net: function(r){ return Number(r.net) || 0; },
    result: function(r){ return Number(r.net) || 0; }
  };
  return map[key] || map.date;
}
function defaultSortDir(tableKey, key){
  if(tableKey === 'comm'){
    return { product: 'asc', start: 'desc', end: 'desc', legs: 'desc', fee: 'desc', pnl: 'desc', days: 'desc', note: 'asc' }[key] || 'desc';
  }
  if(tableKey === 'productStats'){
    return { name: 'asc', basis: 'asc', n: 'desc', winRate: 'desc', payoff: 'desc', pf: 'desc',
      breakevenWinRate: 'asc', edge: 'desc', grade: 'desc',
      avgWin: 'desc', avgLoss: 'desc', net: 'desc' }[key] || 'desc';
  }
  if(tableKey === 'expiry'){
    return { market: 'asc', date: 'desc', legs: 'asc', lots: 'desc', method: 'asc', gross: 'desc', premium: 'desc', net: 'desc', check: 'desc', diff: 'desc', bucket: 'asc' }[key] || 'desc';
  }
  return { contract: 'asc', dir: 'asc' }[key] || 'desc';
}
function productStatsSortValue(key){
  const map = {
    name: function(p){ return p.name; },
    basis: function(p){ return p.basis || p.kind || ''; },
    n: function(p){ return Number(p.n) || 0; },
    winRate: function(p){ return Number(p.winRate) || 0; },
    payoff: function(p){ return Number(p.payoff) || 0; },
    pf: function(p){ return Number(p.pf) || 0; },
    breakevenWinRate: function(p){ return Number(withStatInsights(p).breakevenWinRate) || 0; },
    edge: function(p){ return Number(withStatInsights(p).edge) || 0; },
    grade: function(p){
      return { '无样本': 0, '样本较少': 1, '单边样本': 2, '初步参考': 3, '较可靠': 4, '样本充分': 5 }[withStatInsights(p).sampleGrade] || 0;
    },
    avgWin: function(p){ return Number(p.avgWin) || 0; },
    avgLoss: function(p){ return Number(p.avgLoss) || 0; },
    net: function(p){ return Number(p.net) || 0; }
  };
  return map[key] || map.net;
}
function expirySortValue(key){
  const map = {
    market: function(e){ return e.market || ''; },
    date: function(e){ return e.date_raw || e.date || ''; },
    legs: function(e){ return e.legs || ''; },
    lots: function(e){ return Number(e.lots) || 0; },
    method: function(e){ return e.method || ''; },
    gross: function(e){ return (e.gross === null || e.gross === undefined) ? null : Number(e.gross); },
    premium: function(e){ return (e.premium === null || e.premium === undefined) ? null : Number(e.premium); },
    net: function(e){ return Number(e.net) || 0; },
    check: function(e){ return Number(e.check) || 0; },
    diff: function(e){ return Number(e.diff) || 0; },
    bucket: function(e){ return e.bucket || ''; }
  };
  return map[key] || map.date;
}
function calcStatInsights(n, wins, losses, winRate, payoff){
  n = Number(n) || 0;
  wins = Number(wins) || 0;
  losses = (losses === null || losses === undefined) ? Math.max(0, n - wins) : (Number(losses) || 0);
  winRate = Number(winRate) || 0;
  payoff = Number(payoff) || 0;
  let breakeven = 0;
  if(n > 0){
    if(losses <= 0) breakeven = 0;
    else if(wins <= 0) breakeven = 100;
    else breakeven = 100 / (1 + Math.max(payoff, 1e-9));
  }
  let low = 0, high = 0;
  if(n > 0){
    const p = Math.min(1, Math.max(0, wins / n));
    const z = 1.96;
    const denom = 1 + z * z / n;
    const center = (p + z * z / (2 * n)) / denom;
    const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom;
    low = Math.max(0, center - half) * 100;
    high = Math.min(1, center + half) * 100;
  }
  let grade = '无样本';
  if(n > 0){
    if(n < 10) grade = '样本较少';
    else if(wins < 3 || losses < 3) grade = '单边样本';
    else if(n < 30) grade = '初步参考';
    else if(n < 100) grade = '较可靠';
    else grade = '样本充分';
  }
  return {
    breakevenWinRate: breakeven,
    edge: winRate - breakeven,
    winRateLow: low,
    winRateHigh: high,
    sampleGrade: grade
  };
}

function withStatInsights(obj){
  if(!obj) return obj;
  if(obj.breakevenWinRate !== undefined && obj.breakevenWinRate !== null &&
     obj.winRateLow !== undefined && obj.winRateLow !== null){
    return obj;
  }
  const ins = calcStatInsights(obj.n, obj.wins, obj.losses, obj.winRate, obj.payoff);
  return Object.assign({}, obj, ins);
}

function sampleGradeTone(g){
  if(g === '样本充分') return 'tag-blue';
  if(g === '较可靠') return 'tag-green';
  if(g === '初步参考') return 'tag-amber';
  if(g === '单边样本' || g === '样本较少') return 'tag-red';
  return 'tag-muted';
}

function calcListStats(rows, valFn){
  const nets = rows.map(valFn);
  const n = nets.length;
  if(!n){
    return { n: 0, wins: 0, losses: 0, winRate: 0, payoff: 0, sum: 0,
      breakevenWinRate: 0, edge: 0, winRateLow: 0, winRateHigh: 0, sampleGrade: '无样本' };
  }
  const wins = nets.filter(function(v){ return v > 0; });
  const losses = nets.filter(function(v){ return v < 0; });
  const sumWin = wins.reduce(function(a, b){ return a + b; }, 0);
  const sumLoss = Math.abs(losses.reduce(function(a, b){ return a + b; }, 0));
  const avgWin = wins.length ? sumWin / wins.length : 0;
  const avgLoss = losses.length ? sumLoss / losses.length : 0;
  const payoff = avgLoss > 0 ? (avgWin / avgLoss) : (wins.length ? 99 : 0);
  const winRate = wins.length / n * 100;
  const ins = calcStatInsights(n, wins.length, losses.length, winRate, payoff);
  return Object.assign({
    n: n,
    wins: wins.length,
    losses: losses.length,
    winRate: winRate,
    payoff: payoff,
    sum: sumWin - sumLoss
  }, ins);
}
function renderVarietyStats(el, label, st){
  if(!el) return;
  st = withStatInsights(st);
  if(!st.n){
    el.innerHTML = '<span class="stat-chip">' + escapeHtml(label) + '</span>' +
      '<span class="stat-chip">样本 <strong>0</strong></span>' +
      '<span class="stat-chip">胜率 <strong>—</strong></span>' +
      '<span class="stat-chip">盈亏比 <strong>—</strong></span>';
    return;
  }
  const edge = Number(st.edge) || 0;
  el.innerHTML =
    '<span class="stat-chip">' + escapeHtml(label) + '</span>' +
    '<span class="stat-chip">样本 <strong>' + nf0.format(st.n) + '</strong></span>' +
    '<span class="stat-chip">胜率 <strong>' + st.winRate.toFixed(1) + '%</strong></span>' +
    '<span class="stat-chip">盈亏比 <strong>' + st.payoff.toFixed(2) + '</strong></span>' +
    '<span class="stat-chip">平衡胜率 <strong>' + Number(st.breakevenWinRate || 0).toFixed(1) + '%</strong></span>' +
    '<span class="stat-chip">安全垫 <strong class="' + (edge >= 0 ? 'tone-up' : 'tone-down') + '">' + (edge >= 0 ? '+' : '') + edge.toFixed(1) + 'pct</strong></span>' +
    '<span class="stat-chip">样本评估 <strong>' + escapeHtml(st.sampleGrade || '—') + '</strong></span>' +
    '<span class="stat-chip">净盈亏 <strong class="' + toneClass(st.sum) + '">' + money(st.sum, 2) + '</strong></span>';
}

function renderCommodity(m){
  const c = withStatInsights(m.comm);
  const n = c.n;
  const edge = Number(c.edge) || 0;
  const maxStreak = Number(c.maxLossStreak) || 0;
  const curStreak = Number(c.currentLossStreak) || 0;
  let streakSub = '区间内无连续亏损回合';
  if(maxStreak){
    const rangeTxt = (c.maxLossStreakStart && c.maxLossStreakEnd)
      ? (' · ' + String(c.maxLossStreakStart).slice(5) + '→' + String(c.maxLossStreakEnd).slice(5))
      : '';
    streakSub = '连亏合计 -' + money(Math.abs(Number(c.maxLossStreakAmount) || 0), 2, false) + rangeTxt;
  }
  const stats = [
    miniStatHTML('完成回合', nf0.format(n), '已平仓回合'),
    miniStatHTML('胜率', ratioOrDash(c.winRate, n, 1) + (n ? '%' : ''), '净盈亏 &gt; 0'),
    miniStatHTML('盈亏比', ratioOrDash(c.payoff, n, 2), '均盈 / 均亏'),
    miniStatHTML('Profit Factor', ratioOrDash(c.pf, n, 2), '总盈 / 总亏'),
    miniStatHTML('期望值', moneyOrDash(c.expectancy, n, 2), '每回合', n ? toneClass(c.expectancy) : ''),
    miniStatHTML('平均盈利', moneyOrDash(c.avgWin, n, 2), '盈利回合', n ? 'tone-up' : ''),
    miniStatHTML('平均亏损', n ? '-' + money(c.avgLoss, 2, false) : '—', '亏损回合', n ? 'tone-down' : ''),
    miniStatHTML('平均持仓', n ? m.avgHold.toFixed(1) + ' 天' : '—', '开仓 → 归零'),
    miniStatHTML('盈亏平衡胜率', n ? c.breakevenWinRate.toFixed(1) + '%' : '—', '按当前盈亏比需要的最低胜率'),
    miniStatHTML('胜率安全垫', n ? ((edge >= 0 ? '+' : '') + edge.toFixed(1) + 'pct') : '—', '实际胜率 − 平衡胜率', n ? (edge >= 0 ? 'tone-up' : 'tone-down') : ''),
    miniStatHTML('胜率 95% 区间', n ? (c.winRateLow.toFixed(1) + '%–' + c.winRateHigh.toFixed(1) + '%') : '—', 'Wilson 置信区间 · 样本 ' + nf0.format(n)),
    miniStatHTML('样本评估', n ? escapeHtml(c.sampleGrade) : '—', '盈利 ' + nf0.format(c.wins || 0) + ' / 亏损 ' + nf0.format(c.losses || 0)),
    miniStatHTML('最大连亏回合', maxStreak ? (maxStreak + ' 回合') : '0 回合', streakSub, maxStreak ? 'tone-down' : ''),
    miniStatHTML('当前连亏回合', curStreak ? (curStreak + ' 回合') : '0 回合', '区间末连续亏损回合', curStreak ? 'tone-down' : '')
  ];
  document.getElementById('commStats').innerHTML = stats.join('');
  document.getElementById('commCumChart').innerHTML = renderCumChartSVG(m.commPnlSeries);
  document.getElementById('commHistChart').innerHTML = renderHistogramSVG(m.commPnlSeries);
  document.getElementById('commCumFoot').innerHTML = '已平回合 <strong>' + n + '</strong> 个 · 回合净盈亏合计 <strong>' + money(c.sum, 2) + '</strong> · 持有中 ' + (m.commHolding || 0) + ' 个 · 不完整 ' + (m.commIncomplete || 0) + ' 个（均不计入胜率）';
  const commSt = histOverallStats(m.commPnlSeries || []);
  const commStatTxt = commSt
    ? (' · 中位数 ' + money(commSt.median, 2) + ' · 平均数 ' + money(commSt.mean, 2))
    : '';
  document.getElementById('commHistFoot').innerHTML = n
    ? ('最大单笔盈利 ' + money(c.maxWin, 2) + ' · 最大单笔亏损 ' + money(c.maxLoss, 2) + ' · 分布基于 ' + n + ' 个完成回合' + commStatTxt)
    : '所选区间暂无已平商品期权回合';
  document.getElementById('commTotalCount').textContent = nf0.format(m.commTotal || 0);

  const host = document.getElementById('commTableBody');
  const pager = document.getElementById('commPager');
  const infoEl = document.getElementById('commFilterInfo');
  const allRows = m.commRows || [];
  const varieties = uniqueSorted(allRows.map(varietyOfComm));
  state.commFilter = refreshVarietyFilter('commProductFilter', varieties, state.commFilter);
  updateSortHeaders('commTable', state.commSortKey, state.commSortDir);
  const filtered = state.commFilter ? allRows.filter(function(r){ return varietyOfComm(r) === state.commFilter; }) : allRows.slice();
  if(infoEl){
    infoEl.textContent = state.commFilter
      ? ('筛选后 ' + nf0.format(filtered.length) + ' / 共 ' + nf0.format(allRows.length) + ' 回合')
      : ('共 ' + nf0.format(allRows.length) + ' 回合');
  }
  renderVarietyStats(
    document.getElementById('commVarietyStats'),
    (state.commFilter || '全部品种') + ' · ' + (state.commFilter ? '列表回合' : '商品期权回合'),
    calcListStats(filtered, function(r){ return Number(r.pnl) || 0; })
  );
  if(!filtered.length){
    const emptyMsg = allRows.length ? '该品种下暂无已平商品期权回合' : '所选区间暂无已平商品期权回合';
    host.innerHTML = '<tr><td colspan="8"><div class="empty-state">' + emptyMsg + '</div></td></tr>';
    if(pager) pager.innerHTML = '';
    return;
  }
  const sortGetter = commSortValue(state.commSortKey);
  const sortedRows = filtered.sort(function(a, b){
    return compareSortValues(sortGetter(a), sortGetter(b), state.commSortDir);
  });
  const total = sortedRows.length;
  const pageSize = state.commPageSize || 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if(state.commPage > pages) state.commPage = pages;
  if(state.commPage < 1) state.commPage = 1;
  const startIdx = (state.commPage - 1) * pageSize;
  const pageRows = sortedRows.slice(startIdx, startIdx + pageSize);
  host.innerHTML = pageRows.map(function(r){
    const noteTag = r.note === '含到期行权'
      ? '<span class="tag tag-amber">含到期行权</span>'
      : '<span class="tag tag-muted">' + escapeHtml(r.note) + '</span>';
    return '<tr class="expandable-row" data-ep-id="' + r.id + '" data-ep-product="' + escapeAttr(r.product) + '" tabindex="0" aria-expanded="false">' +
      '<td class="strong"><span class="expand-caret">▸</span>' + escapeHtml(r.product) + '</td>' +
      '<td>' + escapeHtml(r.start) + '</td>' +
      '<td>' + escapeHtml(r.end) + '</td>' +
      '<td class="num">' + r.legs + '</td>' +
      '<td class="num">¥' + nf2.format(r.fee) + '</td>' +
      '<td class="num strong ' + toneClass(r.pnl) + '">' + money(r.pnl, 2) + '</td>' +
      '<td class="num">' + r.days + '</td>' +
      '<td>' + noteTag + '</td>' +
      '</tr>';
  }).join('');
  if(pager) pager.innerHTML = renderPagerHTML(total, state.commPage, pageSize);
}

function renderPagerHTML(total, page, pageSize){
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const cur = Math.min(Math.max(1, page), pages);
  const from = (cur - 1) * pageSize + 1;
  const to = Math.min(total, cur * pageSize);
  const pageSet = new Set([1, pages]);
  const start = Math.max(1, cur - 2);
  const end = Math.min(pages, cur + 2);
  for(let p=start; p<=end; p++) pageSet.add(p);
  const nums = Array.from(pageSet).sort(function(a,b){ return a-b; });
  let btns = '<button type="button" class="pager-btn" data-page="' + Math.max(1, cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>上一页</button>';
  let prev = 0;
  nums.forEach(function(n){
    if(prev && n - prev > 1) btns += '<span class="pager-ellipsis">…</span>';
    btns += '<button type="button" class="pager-btn' + (n === cur ? ' active' : '') + '" data-page="' + n + '">' + n + '</button>';
    prev = n;
  });
  btns += '<button type="button" class="pager-btn" data-page="' + Math.min(pages, cur + 1) + '"' + (cur >= pages ? ' disabled' : '') + '>下一页</button>';
  return '<div class="pager-info">第 ' + cur + ' / ' + pages + ' 页 · 显示 ' + from + '–' + to + ' 条，共 ' + total + ' 条</div>' +
    '<div class="pager-btns">' + btns + '</div>';
}

function renderEpisodeDetailHTML(r){
  const trades = r.trades || [];
  const expiries = r.expiries || [];
  const missTag = (r.missingOpenQty && r.missingOpenQty > 1e-6)
    ? '<span class="tag tag-red" style="margin-left:8px" title="部分平仓未匹配窗口内开仓记录">开仓未匹配 ' + fmtPrice(r.missingOpenQty) + ' 手</span>'
    : '';
  let html = '<div class="episode-detail-panel">';
  html += '<div class="detail-head">' +
    '<div><span class="detail-title">' + escapeHtml(r.product) + ' 回合交易过程</span>' +
    '<span class="detail-sub">' + escapeHtml(r.start) + ' → ' + escapeHtml(r.end) +
    ' · 共 ' + trades.length + ' 笔成交' + (expiries.length ? ' · 含 ' + expiries.length + ' 组到期结算' : '') + '</span>' + missTag + '</div>' +
    '<span class="tag tag-muted">再次点击本行收起</span>' +
    '</div>';
  html += '<div class="detail-summary">' +
    '<div class="detail-stat"><span>已实现平仓盈亏</span><strong class="' + toneClass(r.realized) + '">' + money(r.realized, 2) + '</strong></div>' +
    '<div class="detail-stat"><span>到期 / 行权盈亏</span><strong class="' + toneClass(r.expiryPnl) + '">' + money(r.expiryPnl || 0, 2) + '</strong></div>' +
    '<div class="detail-stat"><span>手续费</span><strong class="tone-down">' + money(-(r.fee || 0), 2) + '</strong></div>' +
    '<div class="detail-eq">已实现 + 到期 − 手续费 = 回合净盈亏 <strong class="' + toneClass(r.pnl) + '">' + money(r.pnl, 2) + '</strong></div>' +
    '</div>';

  let tradesInner = '';
  if(!trades.length){
    tradesInner = '<div class="empty-state" style="padding:18px 12px">该回合无成交记录（仅到期结算）。</div>';
  } else {
    tradesInner = '<div class="table-wrap ep-trades-scroll"><table class="data-table detail-table ep-trades-table"><thead><tr>' +
      '<th>成交时间</th><th>合约</th><th>开平</th><th>买卖</th><th class="num">手数</th><th class="num">成交价</th>' +
      '<th class="num">手续费</th><th class="num">平仓盈亏</th>' +
      '</tr></thead><tbody>';
    trades.forEach(function(t){
      const ocTag = t.is_open
        ? '<span class="tag tag-blue">' + escapeHtml(t.open_close) + '</span>'
        : '<span class="tag tag-amber">' + escapeHtml(t.open_close) + '</span>';
      const bsTag = '<span class="tag ' + (t.bs === '买' ? 'tag-red' : 'tag-green') + '">' + escapeHtml(t.bs) + '</span>';
      tradesInner += '<tr>' +
        '<td class="mono">' + escapeHtml(t.datetime) + '</td>' +
        '<td class="strong">' + escapeHtml(t.contract) + '</td>' +
        '<td>' + ocTag + '</td>' +
        '<td>' + bsTag + '</td>' +
        '<td class="num">' + t.qty + '</td>' +
        '<td class="num">' + fmtPrice(t.price) + '</td>' +
        '<td class="num">¥' + nf2.format(t.fee) + '</td>' +
        '<td class="num ' + (isNil(t.gross) ? '' : toneClass(t.gross)) + '">' + (isNil(t.gross) ? '—' : money(t.gross, 2)) + '</td>' +
        '</tr>';
    });
    tradesInner += '</tbody></table></div>';
  }

  const klineScope = state.klineScope || 'window';
  const klineMode = state.klineMode || 'summary';
  const klineSection = '<div class="ep-kline-section" data-kline-episode="' + escapeAttr(r.id) + '">' +
    '<div class="ep-kline-head">' +
      '<div><span class="ep-kline-title">标的日线 K 线</span>' +
        '<span class="ep-kline-sub">TradingView 风格 · 无指标 · 滚轮缩放 / 按住拖动 / 双击重置</span></div>' +
      '<div class="ep-kline-controls">' +
        '<span class="ep-kline-legend ep-kline-legend-summary" title="波段视角：红色=做多建仓/加仓，绿色=做空建仓/加仓，蓝色=减仓/清仓（加减仓按 Delta Cash 变化判定）"><span class="lg-item"><i class="lg-dot buy"></i>做多建 / 加</span><span class="lg-item"><i class="lg-dot sell"></i>做空建 / 加</span><span class="lg-item"><i class="lg-dot exit"></i>减仓 / 清仓</span><span class="lg-item"><i class="lg-strip"></i>底部净持仓(手)</span></span>' +
        '<span class="ep-kline-legend ep-kline-legend-detail" title="形状区分 Call/Put，颜色区分买/卖，实心=开仓 / 空心=平仓，紫色六边形=组合/价差" style="display:none"><span class="lg-item"><i class="lg-mark c"></i>C</span><span class="lg-item"><i class="lg-mark p"></i>P</span><span class="lg-item"><i class="lg-dot buy"></i>买</span><span class="lg-item"><i class="lg-dot sell"></i>卖</span><span class="lg-item"><i class="lg-box solid"></i>开</span><span class="lg-item"><i class="lg-box hollow"></i>平</span><span class="lg-item"><i class="lg-combo"></i>组合</span><span class="lg-item"><i class="lg-other"></i>其他回合</span></span>' +
        '<label class="ep-kline-scope-wrap">模式<select class="ep-kline-mode" aria-label="K线显示模式">' +
          '<option value="summary"' + (klineMode === 'summary' ? ' selected' : '') + '>波段视角</option>' +
          '<option value="detail"' + (klineMode === 'detail' ? ' selected' : '') + '>逐笔明细</option>' +
        '</select></label>' +
        '<label class="ep-kline-scope-wrap ep-kline-scope-field">范围<select class="ep-kline-scope" aria-label="K线显示范围">' +
          '<option value="episode"' + (klineScope === 'episode' ? ' selected' : '') + '>仅当前回合</option>' +
          '<option value="window"' + (klineScope === 'window' ? ' selected' : '') + '>窗口内同标的回合</option>' +
          '<option value="all"' + (klineScope === 'all' ? ' selected' : '') + '>同标的所有回合</option>' +
        '</select></label>' +
        '<button type="button" class="ep-kline-btn ep-kline-reset">重置视图</button>' +
      '</div>' +
    '</div>' +
    '<div class="ep-kline-body"><div class="ep-kline-loading"><span class="spinner"></span><span class="ep-kline-loading-text">正在加载标的 K 线…</span></div></div>' +
    '<div class="ep-kline-foot"><span class="ep-kline-foot-left"></span><span class="ep-kline-foot-right"></span></div>' +
  '</div>';

  html += '<div class="ep-workspace">' +
    '<div class="ep-trades-pane">' +
      '<div class="ep-trades-head">' +
        '<span class="ep-trades-title">逐笔成交</span>' +
        '<span class="ep-trades-count">共 ' + trades.length + ' 笔</span>' +
        '<span class="ep-trades-hint">独立滚动 · 对照右侧K线</span>' +
      '</div>' +
      tradesInner +
    '</div>' +
    klineSection +
  '</div>';

  if(expiries.length){
    html += '<div class="detail-section-title">到期 / 行权结算明细</div>';
    expiries.forEach(function(ev){
      html += '<div class="detail-expiry">' +
        '<div class="detail-expiry-head">' +
          '<strong>' + escapeHtml(ev.underlying) + '</strong>' +
          '<span class="tag tag-blue">' + escapeHtml(ev.date) + '</span>' +
          '<span class="tag tag-muted">' + escapeHtml(ev.method) + '</span>' +
          '<span class="detail-expiry-net ' + toneClass(ev.pnl) + '">' + money(ev.pnl, 2) + '</span>' +
        '</div>';
      (ev.pairs || []).forEach(function(p){
        html += '<div class="detail-line">配对：' + escapeHtml(p.long_code) + ' / ' + escapeHtml(p.short_code) +
          ' × ' + fmtPrice(p.qty) + ' 手 · 行权价差 ' + fmtPrice(p.strike_diff) + ' × 乘数 ' + fmtPrice(p.mult) +
          ' = 毛行权收益 ' + money(p.gross, 2) + ' − 净权利金成本 ' + money(p.premium_cost, 2, false) +
          ' = <strong class="' + toneClass(p.pnl) + '">' + money(p.pnl, 2) + '</strong></div>';
      });
      (ev.unmatched || []).forEach(function(u){
        html += '<div class="detail-line">未配对腿：' + escapeHtml(u.code) + ' ' + escapeHtml(u.side) +
          ' ' + fmtPrice(u.qty) + ' 手 · 按到期日浮动盈亏 <strong class="' + toneClass(u.float_pnl) + '">' +
          money(u.float_pnl, 2) + '</strong></div>';
      });
      html += '<div class="detail-line muted">持仓结存：' + escapeHtml(ev.legs_text || '—') +
        ' · 浮动盈亏校验 ' + money(ev.float_pnl, 2) + ' · 差异 ' + money(ev.diff, 2) + '</div>';
      html += '</div>';
    });
  }
  html += '</div>';
  return html;
}

function toggleEpisodeDetail(rowEl){
  const epId = rowEl.getAttribute('data-ep-id');
  const existingNext = rowEl.nextElementSibling;
  if(existingNext && existingNext.classList.contains('episode-detail-row')){
    existingNext.remove();
    rowEl.classList.remove('open');
    rowEl.setAttribute('aria-expanded', 'false');
    return;
  }
  const tr = document.createElement('tr');
  tr.className = 'episode-detail-row';
  const td = document.createElement('td');
  td.colSpan = 8;
  td.innerHTML = '<div class="episode-detail-panel"><div class="empty-state" style="padding:18px 12px">正在加载回合明细…</div></div>';
  tr.appendChild(td);
  rowEl.parentNode.insertBefore(tr, rowEl.nextSibling);
  rowEl.classList.add('open');
  rowEl.setAttribute('aria-expanded', 'true');

  const cacheKey = (state.accountId || '') + ':' + epId;
  const paint = function(detail){
    if(!tr.parentNode) return;
    td.innerHTML = renderEpisodeDetailHTML(detail);
    initEpisodeKlinePanel(td, detail);
  };
  if(state.detailCache[cacheKey]){
    paint(state.detailCache[cacheKey]);
    return;
  }
  apiGet('/account_analysis/episode_detail?account=' + encodeURIComponent(state.accountId || '') +
        '&source=' + encodeURIComponent(state.source || 'csv') +
        '&id=' + encodeURIComponent(epId))
    .then(function(res){
      state.detailCache[cacheKey] = res.data;
      paint(res.data);
    })
    .catch(function(err){
      if(!tr.parentNode) return;
      td.innerHTML = '<div class="episode-detail-panel"><div class="empty-state">回合明细加载失败：' + escapeHtml(err.message || '请稍后重试') + '</div></div>';
    });
}

/* =========================================================
   Episode linked K-line (CSV source, TradingView-style canvas)
   ========================================================= */
function fmtKPrice(v){
  if(v === null || v === undefined || isNaN(Number(v))) return '—';
  const n = Number(v);
  const a = Math.abs(n);
  const digits = a >= 100 ? 2 : (a >= 1 ? 3 : 4);
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

function klineMessageHTML(message, extraClass){
  return '<div class="ep-kline-loading' + (extraClass ? ' ' + extraClass : '') + '">' + message + '</div>';
}

function setKlineLoading(section, html){
  const body = section.querySelector('.ep-kline-body');
  if(!body) return;
  body.innerHTML = '<div class="ep-kline-loading"><span class="spinner"></span><span class="ep-kline-loading-text">' + html + '</span></div>';
  const chart = section._kline && section._kline.chart;
  if(chart && chart.destroy) chart.destroy();
  if(section._kline) section._kline.chart = null;
}

function setKlineMessage(section, message){
  const body = section.querySelector('.ep-kline-body');
  if(!body) return;
  body.innerHTML = klineMessageHTML(escapeHtml(message));
  const fl = section.querySelector('.ep-kline-foot-left');
  const fr = section.querySelector('.ep-kline-foot-right');
  if(fl) fl.textContent = '';
  if(fr) fr.textContent = '';
  const chart = section._kline && section._kline.chart;
  if(chart && chart.destroy) chart.destroy();
  if(section._kline) section._kline.chart = null;
}

function setKlineError(section, message, retryable, detail){
  const body = section.querySelector('.ep-kline-body');
  if(!body) return;
  body.innerHTML = '<div class="ep-kline-loading"><div class="ep-kline-err"><span>' + escapeHtml(message) + '</span>' +
    (retryable ? '<button type="button" class="ep-kline-btn ep-kline-retry">重试拉取</button>' : '') +
    '</div></div>';
  const chart = section._kline && section._kline.chart;
  if(chart && chart.destroy) chart.destroy();
  if(section._kline) section._kline.chart = null;
  const btn = body.querySelector('.ep-kline-retry');
  if(btn){
    btn.addEventListener('click', function(){
      if(!section._kline) return;
      // 清除本次 scope 的前端缓存并请求后端重置失败任务
      const scope = section._kline.scope || 'window';
      const ck = [state.accountId, state.source, detail.id, scope].join('|');
      delete state.klineCache[ck];
      section._kline.startedAt = Date.now();
      loadEpisodeKlinePanel(section, detail, true);
    });
  }
}

function syncKlineModeUI(section){
  const k = section._kline;
  if(!k) return;
  const mode = k.mode || 'summary';
  const modeSel = section.querySelector('.ep-kline-mode');
  if(modeSel) modeSel.value = mode;
  const scopeField = section.querySelector('.ep-kline-scope-field');
  if(scopeField) scopeField.style.display = mode === 'summary' ? 'none' : '';
  const sumLegend = section.querySelector('.ep-kline-legend-summary');
  if(sumLegend) sumLegend.style.display = mode === 'summary' ? '' : 'none';
  const detLegend = section.querySelector('.ep-kline-legend-detail');
  if(detLegend) detLegend.style.display = mode === 'detail' ? '' : 'none';
}

function initEpisodeKlinePanel(root, detail){
  const section = root.querySelector ? root.querySelector('.ep-kline-section') : null;
  if(!section) return;
  const scopeSel = section.querySelector('.ep-kline-scope');
  const modeSel = section.querySelector('.ep-kline-mode');
  const resetBtn = section.querySelector('.ep-kline-reset');
  section._kline = {
    episodeId: detail.id,
    detail: detail,
    scope: state.klineScope || 'window',
    mode: state.klineMode || 'summary',
    timer: null,
    seq: 0,
    startedAt: 0,
    chart: null,
    data: null
  };
  if(modeSel){
    modeSel.value = section._kline.mode;
    modeSel.addEventListener('change', function(){
      state.klineMode = modeSel.value || 'summary';
      section._kline.mode = state.klineMode;
      syncKlineModeUI(section);
      if(section._kline.data){
        renderEpisodeKlineChart(section, section._kline.data);
        updateEpisodeKlineFoot(section, section._kline.data);
      }
    });
  }
  if(scopeSel){
    scopeSel.value = section._kline.scope;
    scopeSel.addEventListener('change', function(){
      state.klineScope = scopeSel.value || 'window';
      section._kline.scope = state.klineScope;
      section._kline.seq++;
      if(section._kline.timer){ clearTimeout(section._kline.timer); section._kline.timer = null; }
      section._kline.startedAt = 0;
      loadEpisodeKlinePanel(section, detail, false);
    });
  }
  if(resetBtn){
    resetBtn.addEventListener('click', function(){
      if(section._kline && section._kline.chart && section._kline.chart.resetView){
        section._kline.chart.resetView();
      }
    });
  }
  syncKlineModeUI(section);
  loadEpisodeKlinePanel(section, detail, false);
}

function loadEpisodeKlinePanel(section, detail, isRetry){
  const k = section._kline;
  if(!k || !section.isConnected) return;
  if(k.timer){ clearTimeout(k.timer); k.timer = null; }
  const seq = ++k.seq;
  const scope = k.scope || state.klineScope || 'window';
  const mode = k.mode || state.klineMode || 'summary';
  if(state.source !== 'csv'){
    setKlineMessage(section, '当前数据源为交易软件导出，成交记录没有具体成交时间，暂不支持 K 线联动；请切换到「CSV 数据」查看。');
    return;
  }
  const reqScope = mode === 'summary' ? 'episode' : scope;
  const cacheKey = [state.accountId, state.source, detail.id, reqScope].join('|');
  if(!isRetry && state.klineCache[cacheKey]){
    renderEpisodeKlineData(section, state.klineCache[cacheKey]);
    return;
  }
  if(!k.startedAt) k.startedAt = Date.now();
  setKlineLoading(section, '正在加载标的 K 线，请稍候…');
  const url = '/account_analysis/episode_kline?account=' + encodeURIComponent(state.accountId || '') +
    '&source=' + encodeURIComponent(state.source || 'csv') +
    '&id=' + encodeURIComponent(detail.id) +
    '&scope=' + encodeURIComponent(reqScope) +
    (isRetry ? '&retry=1' : '');
  apiGet(url).then(function(res){
    if(seq !== k.seq || !section.isConnected) return;
    const data = (res && res.data) || {};
    if(data.status === 'ok'){
      state.klineCache[cacheKey] = data;
      renderEpisodeKlineData(section, data);
      return;
    }
    if(data.status === 'pending'){
      const p = data.progress || {};
      const elapsed = Date.now() - (k.startedAt || Date.now());
      let msg = '正在通过 PythonGO 拉取标的 K 线…';
      if(p.total) msg += ' ' + (p.done || 0) + ' / ' + p.total;
      if(elapsed > 20000){
        msg += '<br><span style="color:#ffb74d">等待时间较长，请确认无限易已加载 EpisodeKlineBridge 策略并连接到后端。</span>';
      }
      setKlineLoading(section, msg);
      const delay = elapsed > 20000 ? 1500 : 700;
      k.timer = setTimeout(function(){
        if(section.isConnected && section._kline === k && k.seq === seq){
          loadEpisodeKlinePanel(section, detail, false);
        }
      }, delay);
      return;
    }
    if(data.status === 'unsupported' || data.status === 'empty'){
      setKlineMessage(section, data.message || '暂不支持 K 线联动');
      return;
    }
    setKlineError(section, data.message || 'K 线数据加载失败', !!data.retryable, detail);
  }).catch(function(err){
    if(seq !== k.seq || !section.isConnected) return;
    setKlineError(section, 'K 线数据加载失败：' + (err.message || '请稍后重试'), true, detail);
  });
}

function renderEpisodeKlineData(section, data){
  const daily = data.daily || [];
  const body = section.querySelector('.ep-kline-body');
  if(!body) return;
  if(!daily.length){
    setKlineMessage(section, '该标的暂无可用日线数据。');
    return;
  }
  if(section._kline) section._kline.data = data;
  renderEpisodeKlineChart(section, data);
  updateEpisodeKlineFoot(section, data);
}

function renderEpisodeKlineChart(section, data){
  const body = section.querySelector('.ep-kline-body');
  if(!body) return;
  const oldChart = section._kline && section._kline.chart;
  if(oldChart && oldChart.destroy) oldChart.destroy();
  body.innerHTML = '<div class="ep-kline-stage">' +
    '<canvas class="ep-kline-canvas" aria-label="标的日线K线图"></canvas>' +
    '<div class="ep-kline-ohlc"></div>' +
    '<div class="ep-kline-tooltip" hidden></div>' +
    '</div>';
  const canvas = body.querySelector('.ep-kline-canvas');
  const ohlcEl = body.querySelector('.ep-kline-ohlc');
  const tipEl = body.querySelector('.ep-kline-tooltip');
  const mode = (section._kline && section._kline.mode) || state.klineMode || 'summary';
  const contract = data.note_contract || data.instrument_id || data.underlying || '';
  const chart = createTradingKlineChart(canvas, data, ohlcEl, tipEl, {
    mode: mode,
    onCandleClick: function(bar){
      if(bar && bar.date) openMarketNoteModal(contract, bar.date);
    }
  });
  if(section._kline){
    section._kline.chart = chart;
    section._kline.data = data;
  }
}

function updateEpisodeKlineFoot(section, data){
  const daily = data.daily || [];
  const markers = data.markers || [];
  const footLeft = section.querySelector('.ep-kline-foot-left');
  const footRight = section.querySelector('.ep-kline-foot-right');
  const mode = (section._kline && section._kline.mode) || state.klineMode || 'summary';
  const win = data.window || {};
  const parts = [data.underlying + '（' + data.exchange + ' ' + data.instrument_id + '）'];
  parts.push('日线 ' + daily.length + ' 根 · ' + (win.start_date || '') + ' ~ ' + (win.end_date || ''));
  if(win.short_history) parts.push('该合约可用日线不足 90 根');
  if(win.mode === 'expanded_to_cover_actions') parts.push('动作跨度超过 90 根，已自动扩展');
  if(footLeft) footLeft.textContent = parts.join(' · ');
  if(footRight){
    if(mode === 'summary'){
      const evs = data.summary_events || [];
      const flows = data.daily_flows || [];
      const notes = ['波段视角：加减仓按 Delta Cash 变化判定'];
      notes.push('建仓/加减仓事件 ' + evs.length + ' 个');
      if(flows.length) notes.push('有成交交易日 ' + flows.length + ' 天');
      notes.push('净持仓不变时视为移仓，不单独标记');
      footRight.textContent = notes.join(' · ');
    } else {
      const otherCount = (data.other_episode_ids || []).length;
      const expiryCount = Number(data.expiry_marker_count) || 0;
      const mergedNote = data.raw_marker_count && data.raw_marker_count > (markers.length - expiryCount)
        ? '（合并自 ' + data.raw_marker_count + ' 笔交易' + (expiryCount ? ' + 到期/行权 ' + expiryCount + ' 腿' : '') + '）'
        : (expiryCount ? '（含到期/行权腿 ' + expiryCount + ' 个）' : '');
      footRight.textContent = '成交标记 ' + markers.length + ' 个' + mergedNote +
        (otherCount ? ' · 同标的其他回合 ' + otherCount + ' 个' : '') + ' · 1 分钟K线定位参考价';
    }
  }
}

function closeMarketNoteModal(){
  const modal = document.getElementById('marketNoteModal');
  if(!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove('market-note-open');
  state.marketNoteSeq++;
}

function renderMarketNoteData(data){
  const bodyEl = document.getElementById('marketNoteBody');
  const subEl = document.getElementById('marketNoteSub');
  if(!bodyEl) return;
  const date = data.date || '';
  const contract = data.contract || '';
  const images = data.images || [];
  const comment = data.comment || '';
  if(subEl){
    subEl.textContent = '点击 K 线日期 ' + date + ' · 标的合约 ' + contract + ' · 复盘图片与当日思路';
  }
  let html = '<div class="market-note-section">' +
    '<div class="market-note-section-title">行情图片' + (images.length ? ' · 共 ' + images.length + ' 张' : '') + '</div>';
  if(images.length){
    html += '<div class="market-note-images">';
    images.forEach(function(img, idx){
      const src = String(API_BASE || '').replace(/\/$/, '') + (img.url || '');
      html += '<div class="market-note-image-card">' +
        '<img src="' + escapeAttr(src) + '" alt="' + escapeAttr(date + ' ' + contract + ' 行情图 ' + (idx + 1)) + '" loading="lazy">' +
        '<div class="market-note-image-caption">' + escapeHtml(img.filename || '') + '</div>' +
        '</div>';
    });
    html += '</div>';
  } else {
    html += '<div class="market-note-empty">当日暂无行情图片</div>';
  }
  html += '</div>';
  html += '<div class="market-note-section">' +
    '<div class="market-note-section-title">行情点评</div>';
  if(comment){
    html += '<div class="market-note-comment">' + escapeHtml(comment) + '</div>';
  } else {
    html += '<div class="market-note-empty">当日暂无行情点评</div>';
  }
  html += '</div>';
  bodyEl.innerHTML = html;
  if(data.comment_key && subEl){
    subEl.textContent = '点击 K 线日期 ' + date + ' · 标的合约 ' + contract + '（点评/图片键：' + data.comment_key + '）· 复盘图片与当日思路';
  }
}

function openMarketNoteModal(contract, dateStr){
  const modal = document.getElementById('marketNoteModal');
  const titleEl = document.getElementById('marketNoteTitle');
  const subEl = document.getElementById('marketNoteSub');
  const bodyEl = document.getElementById('marketNoteBody');
  if(!modal || !bodyEl) return;
  contract = String(contract || '');
  dateStr = String(dateStr || '');
  if(titleEl) titleEl.textContent = dateStr + ' · ' + contract + ' 行情图片与点评';
  if(subEl) subEl.textContent = '正在加载当日行情图片与复盘点评…';
  bodyEl.innerHTML = '<div class="market-note-empty">正在加载行情图片与点评…</div>';
  modal.hidden = false;
  document.body.classList.add('market-note-open');
  const seq = ++state.marketNoteSeq;
  const cacheKey = [state.accountId || 'default', dateStr, contract].join('|');
  if(state.marketNoteCache[cacheKey]){
    renderMarketNoteData(state.marketNoteCache[cacheKey]);
    return;
  }
  const url = '/account_analysis/market_note?account=' + encodeURIComponent(state.accountId || 'default') +
    '&date=' + encodeURIComponent(dateStr) +
    '&contract=' + encodeURIComponent(contract);
  apiGet(url).then(function(res){
    if(seq !== state.marketNoteSeq) return;
    const data = (res && res.data) || {};
    state.marketNoteCache[cacheKey] = data;
    renderMarketNoteData(data);
  }).catch(function(err){
    if(seq !== state.marketNoteSeq) return;
    if(subEl) subEl.textContent = '加载失败';
    bodyEl.innerHTML = '<div class="market-note-empty">行情图片/点评加载失败：' + escapeHtml(err.message || '请稍后重试') + '</div>';
  });
}

function createTradingKlineChart(canvas, data, ohlcEl, tipEl, opts){
  const daily = data.daily || [];
  const markers = data.markers || [];
  const summaryEvents = data.summary_events || [];
  const dailyFlows = data.daily_flows || [];
  const chartMode = (opts && opts.mode) || 'summary';
  const onCandleClick = (opts && typeof opts.onCandleClick === 'function') ? opts.onCandleClick : null;
  const summaryMode = chartMode === 'summary';
  const barDateToIdx = {};
  daily.forEach(function(b, i){ barDateToIdx[b.date] = i; });
  // 由每日净开平仓汇总计算每个日线柱对应的累计净持仓（手）
  const flowRows = dailyFlows.slice().sort(function(a, b){
    return String(a.date || '').localeCompare(String(b.date || ''));
  });
  const posByDate = {};
  let flowIdx = 0, cumPos = 0;
  daily.forEach(function(b){
    while(flowIdx < flowRows.length && String(flowRows[flowIdx].date || '') <= String(b.date || '')){
      cumPos += Number(flowRows[flowIdx].net_qty) || 0;
      flowIdx++;
    }
    posByDate[b.date] = cumPos;
  });
  let maxPosAll = 1;
  Object.keys(posByDate).forEach(function(k){
    if(posByDate[k] > maxPosAll) maxPosAll = posByDate[k];
  });
  const st = {
    startIdx: 0,
    count: Math.max(1, daily.length),
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragMoved: 0,
    dragStartIdx: 0,
    hover: null,
    hoverMarker: null,
    markerHits: []
  };
  const MIN_BARS = Math.min(10, Math.max(1, daily.length));
  const ctx = canvas.getContext('2d');
  let W = 640, H = 450;

  function layout(){
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(300, Math.round(rect.width || canvas.clientWidth || 640));
    const cssH = Math.max(300, Math.round(rect.height || canvas.clientHeight || 450));
    const dpr = window.devicePixelRatio || 1;
    if(canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)){
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    W = cssW; H = cssH;
    const axisW = 64, axisH = 26, left = 8, top = 38;
    const bottom = cssH - axisH;
    const posH = summaryMode ? 38 : 0;
    const y1 = bottom - posH;
    return {
      x0: left,
      x1: cssW - axisW,
      y0: top,
      y1: y1,
      bottom: bottom,
      posH: posH,
      posTop: y1 + 3,
      posBottom: bottom - 3,
      axisW: axisW,
      axisH: axisH,
      plotW: cssW - axisW - left,
      plotH: y1 - top
    };
  }

  function fmtDateShort(s){
    if(!s) return '';
    return s.length >= 10 ? s.slice(5) : s;
  }

  function hideTip(){
    if(tipEl){ tipEl.hidden = true; tipEl.innerHTML = ''; }
  }

  function setOhlc(bar, prevBar){
    if(!ohlcEl) return;
    if(!bar){ ohlcEl.innerHTML = ''; return; }
    const up = bar.close >= bar.open;
    const diff = prevBar ? (bar.close - prevBar.close) : (bar.close - bar.open);
    const pct = prevBar && prevBar.close ? (diff / prevBar.close * 100) : (bar.open ? (diff / bar.open * 100) : 0);
    ohlcEl.innerHTML = '<span>' + escapeHtml(bar.date) + '</span>' +
      '<span>开 <b>' + fmtKPrice(bar.open) + '</b></span>' +
      '<span>高 <b>' + fmtKPrice(bar.high) + '</b></span>' +
      '<span>低 <b>' + fmtKPrice(bar.low) + '</b></span>' +
      '<span>收 <b class="' + (up ? 'up' : 'down') + '">' + fmtKPrice(bar.close) + '</b></span>' +
      '<span class="' + toneClass(pct) + '">' + (pct > 0 ? '+' : '') + pct.toFixed(2) + '%</span>';
  }

  function markerOptType(m){
    const t = String(m.opt_type || '').toUpperCase();
    if(t === 'C' || t === 'P') return t;
    const c = String(m.contract || '').toUpperCase();
    let mm = c.match(/-([CP])-\d+$/);
    if(mm) return mm[1];
    mm = c.match(/([CP])\d+$/);
    return mm ? mm[1] : '';
  }

  function summaryTipHTML(e){
    const kindMap = { open: '建仓', add: '加仓', reduce: '减仓', close: '清仓' };
    const kind = kindMap[e.kind] || e.kind || '';
    const net = Number(e.net_qty) || 0;
    const dt = (e.first_datetime && e.datetime && e.first_datetime !== e.datetime)
      ? (e.first_datetime + ' ~ ' + e.datetime)
      : (e.datetime || e.date || '');
    const deltaAfter = Number(e.delta_after);
    const hasDeltaAfter = e.delta_after !== null && e.delta_after !== undefined && isFinite(deltaAfter);
    const biasTxt = hasDeltaAfter
      ? (deltaAfter < -1 ? '做空（负 Delta）' : (deltaAfter > 1 ? '做多（正 Delta）' : '近似 Delta 中性'))
      : '—';
    return '<div class="kt-title">' + escapeHtml(e.date || '') + ' · ' + escapeHtml(kind) + ' ' + fmtPrice(e.qty || 0) + ' 手</div>' +
      '<div class="kt-row"><span>当日开仓</span><strong>' + fmtPrice(e.open_qty || 0) + ' 手</strong></div>' +
      '<div class="kt-row"><span>当日平仓</span><strong>' + fmtPrice(e.close_qty || 0) + ' 手</strong></div>' +
      '<div class="kt-row"><span>净变化</span><strong>' + (net > 0 ? '+' : '') + fmtPrice(net) + ' 手</strong></div>' +
      '<div class="kt-row"><span>持仓变化</span><strong>' + fmtPrice(e.position_before || 0) + ' → ' + fmtPrice(e.position_after || 0) + ' 手</strong></div>' +
      ((!isNil(e.delta_before) && !isNil(e.delta_after))
        ? '<div class="kt-row"><span>Delta Cash</span><strong>' + money(e.delta_before, 0) + ' → ' + money(e.delta_after, 0) + '</strong></div>'
        : '') +
      (hasDeltaAfter ? '<div class="kt-row"><span>Delta 方向</span><strong>' + biasTxt + '</strong></div>' : '') +
      ((Number(e.expiry_qty) || 0) > 0 ? '<div class="kt-row"><span>其中到期/行权</span><strong>' + fmtPrice(e.expiry_qty) + ' 手</strong></div>' : '') +
      '<div class="kt-row"><span>标的参考价</span><strong>' + fmtKPrice(e.underlying_price) + '</strong></div>' +
      '<div class="kt-row"><span>成交时间</span><strong>' + escapeHtml(dt) + '</strong></div>' +
      '<div class="kt-row"><span>涉及期权合约</span><strong>' + (e.contracts_count || 0) + ' 个</strong></div>' +
      '<div class="kt-more">切换到「逐笔明细」可查看具体合约与分腿标记</div>';
  }

  function markerTipHTML(m){
    const src = m.price_source === '1m' ? '1分钟K线' : '日线兜底';
    if(m.is_combo){
      const legs = m.legs || [];
      const action = m.open_close || (m.is_open ? '开仓' : '平仓');
      const kindTxt = m.is_expiry ? '到期 / 行权结算' : (m.combo_kind === 'spread' ? '价差（买卖方向有重叠）' : '多腿组合');
      let html = '<div class="kt-title">回合 #' + escapeHtml(m.episode_id) + (m.is_current ? ' · 当前回合' : '') + ' · 组合' + escapeHtml(action) + '</div>' +
        '<div class="kt-row"><span>组合类型</span><strong>' + kindTxt + '</strong></div>' +
        ((!m.is_expiry && m.combo_kind === 'spread') ? '<div class="kt-row"><span>重叠手数</span><strong>' + fmtPrice(m.overlap_qty) + ' 手</strong></div>' : '') +
        (m.is_expiry ? '<div class="kt-row"><span>到期处理</span><strong>' + escapeHtml(m.expiry_method || '到期结算') + '</strong></div>' : '') +
        '<div class="kt-row"><span>合并成交</span><strong>' + (m.merged_count || 0) + ' 笔 / ' + legs.length + ' 腿</strong></div>' +
        '<div class="kt-row"><span>最后成交时间</span><strong>' + escapeHtml(m.datetime || '') + '</strong></div>' +
        '<div class="kt-row"><span>标的参考价</span><strong>' + fmtKPrice(m.underlying_price) + '（' + src + '）</strong></div>' +
        '<div class="kt-legs">';
      legs.slice(0, 8).forEach(function(l){
        const ot = String(l.opt_type || '').toUpperCase();
        const typeTxt = ot === 'P' ? 'P' : (ot === 'C' ? 'C' : '');
        html += '<div class="kt-leg">' +
          '<i class="kt-leg-dot ' + (l.bs === '买' ? 'buy' : 'sell') + '"></i>' +
          '<span class="kt-leg-name">' + typeTxt + ' ' + escapeHtml(l.contract || '') + '</span>' +
          '<strong>' + escapeHtml(l.bs || '') + ' ' + fmtPrice(l.qty) + '手 @' + fmtKPrice(l.option_price) + '</strong>' +
          '</div>';
      });
      if(legs.length > 8){
        html += '<div class="kt-more">…其余 ' + (legs.length - 8) + ' 腿见左侧逐笔成交列表</div>';
      }
      html += '</div>';
      return html;
    }
    const openTxt = m.open_close || (m.is_open ? '开仓' : '平仓');
    const optType = markerOptType(m);
    const typeTxt = optType === 'P' ? '看跌 Put（P）' : (optType === 'C' ? '看涨 Call（C）' : '—');
    const mergedRow = (m.merged_count && m.merged_count > 1)
      ? '<div class="kt-row"><span>合并批次</span><strong>' + m.merged_count + ' 笔</strong></div>' +
        '<div class="kt-row"><span>首笔时间</span><strong>' + escapeHtml(m.first_datetime || '') + '</strong></div>'
      : '';
    const expiryRows = m.is_expiry
      ? '<div class="kt-row"><span>到期处理</span><strong>' + escapeHtml(m.expiry_method || '到期结算') + '</strong></div>' +
        '<div class="kt-row"><span>到期估值</span><strong>' + fmtKPrice(m.option_price) + '</strong></div>'
      : '<div class="kt-row"><span>' + (m.merged_count > 1 ? '期权加权均价' : '期权成交价') + '</span><strong>' + fmtKPrice(m.option_price) + '</strong></div>';
    return '<div class="kt-title">回合 #' + escapeHtml(m.episode_id) + (m.is_current ? ' · 当前回合' : '') + '</div>' +
      '<div class="kt-row"><span>期权合约</span><strong>' + escapeHtml(m.contract || '') + '</strong></div>' +
      '<div class="kt-row"><span>合约类型</span><strong>' + typeTxt + '</strong></div>' +
      '<div class="kt-row"><span>动作</span><strong>' + escapeHtml(openTxt + ' ' + (m.bs || '') + ' ' + fmtPrice(m.qty) + ' 手') + '</strong></div>' +
      mergedRow +
      expiryRows +
      '<div class="kt-row"><span>标的参考价</span><strong>' + fmtKPrice(m.underlying_price) + '（' + src + '）</strong></div>' +
      '<div class="kt-row"><span>成交时间</span><strong>' + escapeHtml(m.datetime || '') + '</strong></div>' +
      (m.minute_datetime ? '<div class="kt-row"><span>分钟K线时间</span><strong>' + escapeHtml(m.minute_datetime) + '</strong></div>' : '');
  }

  function draw(){
    const L = layout();
    const x0 = L.x0, x1 = L.x1, y0 = L.y0, y1 = L.y1, bottom = L.bottom;
    const plotW = L.plotW, plotH = L.plotH;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0a1018';
    ctx.fillRect(0, 0, W, H);

    if(!daily.length || plotW <= 10 || plotH <= 10) return;
    if(st.count > daily.length) st.count = daily.length;
    if(st.count < MIN_BARS) st.count = MIN_BARS;
    if(st.startIdx < 0) st.startIdx = 0;
    if(st.startIdx + st.count > daily.length) st.startIdx = Math.max(0, daily.length - st.count);

    const vis = daily.slice(st.startIdx, st.startIdx + st.count);
    const slot = plotW / st.count;
    let minP = Infinity, maxP = -Infinity;
    vis.forEach(function(b){
      if(b.low < minP) minP = b.low;
      if(b.high > maxP) maxP = b.high;
    });
    if(!isFinite(minP) || !isFinite(maxP)){
      return;
    }
    if(maxP === minP){
      const pad = Math.max(Math.abs(maxP) * 0.01, 0.01);
      minP -= pad; maxP += pad;
    } else {
      const pad = (maxP - minP) * 0.06;
      minP -= pad; maxP += pad;
    }
    const priceToY = function(p){
      return y0 + (maxP - p) / (maxP - minP) * plotH;
    };
    const xForLocal = function(i){
      return x0 + (i + 0.5) * slot;
    };
    const globalIdxForDate = function(ds){
      if(Object.prototype.hasOwnProperty.call(barDateToIdx, ds)) return barDateToIdx[ds];
      if(!ds) return null;
      let best = 0, bestDiff = Infinity;
      daily.forEach(function(b, i){
        const diff = Math.abs((new Date(b.date + 'T00:00:00').getTime()) - (new Date(ds + 'T00:00:00').getTime()));
        if(isFinite(diff) && diff < bestDiff){ bestDiff = diff; best = i; }
      });
      return bestDiff === Infinity ? null : best;
    };

    // ---- summary mode: holding-period background ----
    if(summaryMode && summaryEvents.length){
      let evMin = null, evMax = null;
      summaryEvents.forEach(function(e){
        const gi = globalIdxForDate(e.bar_date || e.date);
        if(gi === null) return;
        const local = gi - st.startIdx;
        if(local < 0 || local >= st.count) return;
        if(evMin === null || local < evMin) evMin = local;
        if(evMax === null || local > evMax) evMax = local;
      });
      if(evMin !== null && evMax !== null && evMax >= evMin){
        const rx0 = Math.max(x0, x0 + evMin * slot - slot * 0.15);
        const rx1 = Math.min(x1, x0 + (evMax + 1) * slot + slot * 0.15);
        ctx.fillStyle = 'rgba(100,181,246,.055)';
        ctx.fillRect(rx0, y0, Math.max(0, rx1 - rx0), plotH);
      }
    }

    // ---- grid & price axis ----
    ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    const gridRows = 5;
    for(let k = 0; k <= gridRows - 1; k++){
      const val = maxP - (maxP - minP) * k / (gridRows - 1);
      const yy = priceToY(val);
      ctx.strokeStyle = k === gridRows - 1 ? '#213247' : '#182638';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, Math.round(yy) + 0.5);
      ctx.lineTo(x1, Math.round(yy) + 0.5);
      ctx.stroke();
      ctx.fillStyle = '#7f91a6';
      ctx.textAlign = 'left';
      ctx.fillText(fmtKPrice(val), x1 + 7, yy);
    }
    // vertical grid + date axis
    const step = Math.max(1, Math.ceil(st.count / 7));
    for(let i = 0; i < st.count; i += step){
      const gidx = st.startIdx + i;
      const bar = daily[gidx];
      if(!bar) continue;
      const xx = x0 + i * slot;
      ctx.strokeStyle = '#162335';
      ctx.beginPath();
      ctx.moveTo(Math.round(xx) + 0.5, y0);
      ctx.lineTo(Math.round(xx) + 0.5, y1);
      ctx.stroke();
      ctx.fillStyle = '#72869b';
      ctx.textAlign = 'center';
      const label = fmtDateShort(bar.date);
      ctx.fillText(label, xForLocal(i), bottom + 14);
    }
    // axes separators
    ctx.strokeStyle = '#22344a';
    ctx.beginPath();
    ctx.moveTo(x1 + 0.5, y0);
    ctx.lineTo(x1 + 0.5, bottom);
    ctx.moveTo(x0, bottom + 0.5);
    ctx.lineTo(x1, bottom + 0.5);
    if(summaryMode){
      ctx.moveTo(x0, y1 + 0.5);
      ctx.lineTo(x1, y1 + 0.5);
    }
    ctx.stroke();

    // ---- candles ----
    const bodyW = Math.max(1, Math.min(13, slot * 0.62));
    vis.forEach(function(b, i){
      const cx = xForLocal(i);
      const up = b.close >= b.open;
      const color = up ? '#f44336' : '#4caf50';
      const yH = priceToY(b.high), yL = priceToY(b.low);
      const yO = priceToY(b.open), yC = priceToY(b.close);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, yH);
      ctx.lineTo(Math.round(cx) + 0.5, yL);
      ctx.stroke();
      const top = Math.min(yO, yC);
      const bh = Math.max(1, Math.abs(yC - yO));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, top, bodyW, bh);
    });

    // ---- last price line + axis tag ----
    const lastBar = vis[vis.length - 1];
    if(lastBar){
      const ly = priceToY(lastBar.close);
      const lc = lastBar.close >= lastBar.open ? '#f44336' : '#4caf50';
      ctx.strokeStyle = lc;
      ctx.globalAlpha = 0.65;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x0, Math.round(ly) + 0.5);
      ctx.lineTo(x1, Math.round(ly) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const txt = fmtKPrice(lastBar.close);
      const tw = Math.max(46, ctx.measureText(txt).width + 10);
      ctx.fillStyle = lc;
      ctx.fillRect(x1 + 2, ly - 9, Math.max(54, tw), 18);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(txt, x1 + 7, ly + 0.5);
    }

    // ---- markers / summary events ----
    const markerHits = [];
    if(summaryMode){
      const kindMeta = {
        open: { text: '建', color: '#f44336', net: 1 },
        add: { text: '加', color: '#f44336', net: 1 },
        reduce: { text: '减', color: '#64b5f6', net: -1 },
        close: { text: '清', color: '#64b5f6', net: -1 }
      };
      const roundRect = function(c, x, y, w, h, r){
        const rr = Math.min(r, w / 2, h / 2);
        c.beginPath();
        c.moveTo(x + rr, y);
        c.lineTo(x + w - rr, y);
        c.quadraticCurveTo(x + w, y, x + w, y + rr);
        c.lineTo(x + w, y + h - rr);
        c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
        c.lineTo(x + rr, y + h);
        c.quadraticCurveTo(x, y + h, x, y + h - rr);
        c.lineTo(x, y + rr);
        c.quadraticCurveTo(x, y, x + rr, y);
        c.closePath();
      };
      // 阶段标签避让：以蜡烛实体/影线包围盒 + 已放置标签为障碍，优先放到无 K 线的空白区
      const labelHalfW = Math.max(bodyW / 2, 1.5) + 1.2;
      const candleRects = vis.map(function(b, i){
        const ccx = xForLocal(i);
        const yh = priceToY(b.high), yl = priceToY(b.low);
        return { x0: ccx - labelHalfW, x1: ccx + labelHalfW, y0: Math.min(yh, yl), y1: Math.max(yh, yl) };
      });
      const placedLabels = [];
      const gap = Math.min(11, Math.max(6, slot * 0.5 + 3));
      const placeLabel = function(cx, py, tw, th, preferLeft){
        const yMin = y0 + 2, yMax = Math.max(yMin, y1 - th - 2);
        const desiredTop = Math.max(yMin, Math.min(yMax, py - th / 2));
        const evalAtX = function(px, costBase){
          if(px < x0 + 2 || px + tw > x1 - 2) return null;
          const lx0 = px - 1.5, lx1 = px + tw + 1.5;
          const intervals = [];
          candleRects.forEach(function(r){
            if(r.x1 >= lx0 && r.x0 <= lx1) intervals.push([r.y0 - 1.5, r.y1 + 1.5]);
          });
          placedLabels.forEach(function(r){
            if(r.x1 >= lx0 && r.x0 <= lx1) intervals.push([r.y0 - 1.5, r.y1 + 1.5]);
          });
          intervals.sort(function(a, b){ return a[0] - b[0]; });
          const merged = [];
          intervals.forEach(function(iv){
            const last = merged[merged.length - 1];
            if(last && iv[0] <= last[1]){ if(iv[1] > last[1]) last[1] = iv[1]; }
            else merged.push([iv[0], iv[1]]);
          });
          let best = null;
          let cursor = yMin;
          merged.forEach(function(iv){
            if(iv[0] - cursor >= th){
              const lo = cursor, hi = Math.min(iv[0] - th, yMax);
              if(hi >= lo){
                const top = Math.max(lo, Math.min(hi, desiredTop));
                const cost = costBase + Math.abs(top - desiredTop);
                if(!best || cost < best.cost) best = { px: px, yTop: top, cost: cost };
              }
            }
            if(iv[1] > cursor) cursor = iv[1];
          });
          if(yMax + th - cursor >= th){
            const lo = cursor, hi = yMax;
            if(hi >= lo){
              const top = Math.max(lo, Math.min(hi, desiredTop));
              const cost = costBase + Math.abs(top - desiredTop);
              if(!best || cost < best.cost) best = { px: px, yTop: top, cost: cost };
            }
          }
          if(!best){
            let overlap = 0;
            merged.forEach(function(iv){
              const a = Math.max(iv[0], desiredTop), b = Math.min(iv[1], desiredTop + th);
              if(b > a) overlap += b - a;
            });
            best = { px: px, yTop: desiredTop, cost: overlap * 100000 + costBase };
          }
          return best;
        };
        let best = null;
        const take = function(cand){
          if(cand && (!best || cand.cost < best.cost)) best = cand;
        };
        // 1) 正上方/正下方空白处（标签水平居中于气泡点）
        take(evalAtX(Math.max(x0 + 2, Math.min(x1 - tw - 2, cx - tw / 2)), 2.5));
        // 2) 左右两侧由近及远平移，寻找该高度带内无 K 线的位置
        const maxOx = Math.max(plotW, tw + 8);
        const stepOx = Math.max(9, Math.round(tw * 0.55));
        for(let ox = gap; ox <= maxOx; ox += stepOx){
          const leftPx = cx - ox - tw;
          const rightPx = cx + ox;
          take(evalAtX(leftPx, (preferLeft ? 0 : 5) + ox * 0.12));
          take(evalAtX(rightPx, (preferLeft ? 5 : 0) + ox * 0.12));
        }
        if(!best) best = { px: Math.max(x0 + 2, Math.min(x1 - tw - 2, cx - tw / 2)), yTop: desiredTop };
        placedLabels.push({ x0: best.px, y0: best.yTop, x1: best.px + tw, y1: best.yTop + th });
        return best;
      };
      summaryEvents.forEach(function(e){
        const gi = globalIdxForDate(e.bar_date || e.date);
        if(gi === null) return;
        const local = gi - st.startIdx;
        if(local < 0 || local >= st.count) return;
        const price = Number(e.underlying_price);
        if(!isFinite(price)) return;
        const baseMeta = kindMeta[e.kind] || kindMeta.add;
        const dAfter = Number(e.delta_after);
        const hasDAfter = e.delta_after !== null && e.delta_after !== undefined && isFinite(dAfter);
        // 建仓/加仓：做多红色、做空绿色；减仓/清仓保持蓝色
        let markerColor = baseMeta.color;
        if(e.kind === 'open' || e.kind === 'add'){
          if(hasDAfter){
            markerColor = dAfter < 0 ? '#4caf50' : '#f44336';
          }
        }
        const meta = { text: baseMeta.text, color: markerColor, net: baseMeta.net };
        const cx = xForLocal(local);
        let py = priceToY(price);
        py = Math.max(y0 + 9, Math.min(y1 - 9, py));
        ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textBaseline = 'middle';
        const tw = 17;
        const th = 16;
        const place = placeLabel(cx, py, tw, th, meta.net > 0);
        const px = place.px;
        const pyTop = place.yTop;
        // 精确价位点 + 引导线
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(cx, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(5,10,18,.9)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(cx, py);
        const lx = px < cx ? px + tw : px;
        ctx.lineTo(lx, pyTop + th / 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(8,14,22,.94)';
        roundRect(ctx, px, pyTop, tw, th, 4);
        ctx.fill();
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = meta.color;
        ctx.textAlign = 'center';
        ctx.fillText(meta.text, px + tw / 2, pyTop + th / 2 + 0.5);
        markerHits.push({ x: px, y: pyTop, w: tw, h: th, marker: e, summary: true });
      });
    } else {
      const groups = {};
      markers.forEach(function(m){
        if(!m || !m.bar_date) return;
        const gidx = barDateToIdx[m.bar_date];
        if(gidx === undefined) return;
        const local = gidx - st.startIdx;
        if(local < 0 || local >= st.count) return;
        if(!groups[local]) groups[local] = [];
        groups[local].push(m);
      });
      Object.keys(groups).forEach(function(localKey){
        const local = Number(localKey);
        const arr = groups[local].slice().sort(function(a, b){
          return (a.index || 0) - (b.index || 0);
        });
        const sides = { open: [], close: [] };
        arr.forEach(function(m){ (m.is_open ? sides.open : sides.close).push(m); });
        const cx = xForLocal(local);
        const sideOffset = Math.min(slot * 0.38, 8);
        const drawSide = function(list, isOpenAction){
          const n = list.length;
          const spread = n > 1 ? Math.min(slot * 0.22, 4.5) : 0;
          const sideCenter = cx + (isOpenAction ? -sideOffset : sideOffset);
          list.forEach(function(m, mi){
            const price = Number(m.underlying_price);
            if(!isFinite(price)) return;
            let y = priceToY(price);
            if(y < y0 + 4) y = y0 + 4;
            if(y > y1 - 4) y = y1 - 4;
            let x = sideCenter + (n > 1 ? (mi - (n - 1) / 2) * spread : 0);
            x = Math.max(x0 + 3, Math.min(x1 - 3, x));
            const isCurrent = !!m.is_current;
            const isCombo = !!m.is_combo;
            const isCall = markerOptType(m) === 'C';
            const buy = m.bs === '买';
            // 普通单腿：颜色买/卖、形状 C上/P下、实心开/空心平；组合：紫色六边形
            const baseColor = isCombo ? '#b388ff' : (buy ? '#f44336' : '#4caf50');
            const color = isCurrent ? baseColor : '#6f8199';
            const alpha = isCurrent ? 0.95 : 0.5;
            const size = isCurrent ? (isCombo ? 4.9 : (m.is_open ? 4.5 : 4.2)) : (isCombo ? 3.4 : 3.0);
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            if(isCombo){
              const r = size * 1.05;
              for(let k = 0; k < 6; k++){
                const ang = Math.PI / 6 + k * Math.PI / 3;
                const px = x + Math.cos(ang) * r;
                const py = y + Math.sin(ang) * r;
                if(k === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
            } else if(isCall){
              ctx.moveTo(x, y - size);
              ctx.lineTo(x + size * 0.92, y + size * 0.7);
              ctx.lineTo(x - size * 0.92, y + size * 0.7);
            } else {
              ctx.moveTo(x, y + size);
              ctx.lineTo(x + size * 0.92, y - size * 0.7);
              ctx.lineTo(x - size * 0.92, y - size * 0.7);
            }
            ctx.closePath();
            if(m.is_open){
              ctx.fillStyle = color;
              ctx.fill();
              ctx.strokeStyle = 'rgba(5,10,18,.92)';
              ctx.lineWidth = 0.8;
              ctx.stroke();
            } else {
              ctx.fillStyle = isCurrent ? 'rgba(10,16,24,.92)' : 'rgba(10,16,24,.6)';
              ctx.fill();
              ctx.strokeStyle = color;
              ctx.lineWidth = isCurrent ? 1.5 : 1.0;
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
            markerHits.push({ x: x, y: y, r: isCurrent ? 9 : 5, marker: m });
          });
        };
        drawSide(sides.open, true);
        drawSide(sides.close, false);
      });
    }
    st.markerHits = markerHits;

    // ---- summary mode: net position strip ----
    if(summaryMode){
      const posTop = L.posTop;
      const posBottom = L.posBottom;
      const stripH = Math.max(8, posBottom - posTop);
      ctx.fillStyle = 'rgba(100,181,246,.04)';
      ctx.fillRect(x0, posTop, plotW, stripH);
      const yForPos = function(v){
        return posBottom - (Math.max(0, v) / maxPosAll) * (stripH - 4);
      };
      ctx.beginPath();
      ctx.moveTo(x0, posBottom);
      for(let i = 0; i < st.count; i++){
        const bar = vis[i];
        const val = posByDate[bar.date] || 0;
        const yy = yForPos(val);
        const xl = x0 + i * slot;
        const xr = xl + slot;
        ctx.lineTo(xl, yy);
        ctx.lineTo(xr, yy);
      }
      ctx.lineTo(x1, posBottom);
      ctx.closePath();
      ctx.fillStyle = 'rgba(100,181,246,.14)';
      ctx.fill();
      ctx.beginPath();
      for(let i = 0; i < st.count; i++){
        const bar = vis[i];
        const val = posByDate[bar.date] || 0;
        const yy = yForPos(val);
        const xl = x0 + i * slot;
        const xr = xl + slot;
        if(i === 0) ctx.moveTo(xl, yy);
        else ctx.lineTo(xl, yy);
        ctx.lineTo(xr, yy);
      }
      ctx.strokeStyle = 'rgba(100,181,246,.85)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = '#72869b';
      ctx.font = '9px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('净持仓(手)', x0 + 4, posTop + 7);
      ctx.textAlign = 'left';
      ctx.fillText('峰值 ' + fmtPrice(maxPosAll), x1 + 7, posTop + 8);
    }

    // ---- crosshair ----
    if(st.hover && st.hover.x >= x0 && st.hover.x <= x1 && st.hover.y >= y0 && st.hover.y <= y1){
      const local = Math.max(0, Math.min(st.count - 1, Math.floor((st.hover.x - x0) / slot)));
      const cx = xForLocal(local);
      const hy = Math.max(y0, Math.min(y1, st.hover.y));
      ctx.strokeStyle = 'rgba(160,186,214,.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, y0);
      ctx.lineTo(Math.round(cx) + 0.5, y1);
      ctx.moveTo(x0, Math.round(hy) + 0.5);
      ctx.lineTo(x1, Math.round(hy) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      // bottom date tag
      const hoveredBar = vis[local];
      if(hoveredBar){
        const txt = hoveredBar.date;
        const tw = ctx.measureText(txt).width + 12;
        let tx = cx - tw / 2;
        tx = Math.max(x0, Math.min(x1 - tw, tx));
        ctx.fillStyle = '#2a3f59';
        ctx.fillRect(tx, bottom + 1, tw, 20);
        ctx.fillStyle = '#dbeafe';
        ctx.textAlign = 'center';
        ctx.fillText(txt, tx + tw / 2, bottom + 12);
      }
      // right price tag
      const pAtY = maxP - (hy - y0) / plotH * (maxP - minP);
      const ptxt = fmtKPrice(pAtY);
      ctx.fillStyle = '#2a3f59';
      ctx.fillRect(x1 + 1, hy - 9, L.axisW - 2, 18);
      ctx.fillStyle = '#dbeafe';
      ctx.textAlign = 'left';
      ctx.fillText(ptxt, x1 + 7, hy + 0.5);
    }
  }

  function updateHover(ev){
    const rect = canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    const L = layout();
    st.hover = { x: mx, y: my };
    // marker hit test first
    let hit = null;
    for(let i = 0; i < st.markerHits.length; i++){
      const h = st.markerHits[i];
      if(h.summary){
        if(mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h){ hit = h; break; }
      } else {
        const dx = mx - h.x, dy = my - h.y;
        if(dx * dx + dy * dy <= h.r * h.r){
          if(!hit || (h.marker.is_current && !hit.marker.is_current)) hit = h;
        }
      }
    }
    st.hoverMarker = hit ? hit.marker : null;
    if(tipEl){
      if(hit){
        tipEl.innerHTML = hit.summary ? summaryTipHTML(hit.marker) : markerTipHTML(hit.marker);
        tipEl.hidden = false;
        requestAnimationFrame(function(){
          if(tipEl.hidden) return;
          const stage = canvas.parentElement;
          const stageW = stage ? stage.clientWidth : W;
          const stageH = stage ? stage.clientHeight : H;
          const tw = tipEl.offsetWidth || 190;
          const th = tipEl.offsetHeight || 100;
          let left = mx + 14;
          if(left + tw > stageW - 6) left = mx - tw - 12;
          left = Math.max(6, left);
          let top = my - th - 10;
          if(top < 6) top = Math.min(stageH - th - 6, my + 16);
          top = Math.max(6, top);
          tipEl.style.left = left + 'px';
          tipEl.style.top = top + 'px';
        });
      } else {
        hideTip();
      }
    }
    // hovered bar info
    if(mx >= L.x0 && mx <= L.x1 && my >= L.y0 && my <= L.y1 && st.count > 0){
      const local = Math.max(0, Math.min(st.count - 1, Math.floor((mx - L.x0) / (L.plotW / st.count))));
      const gidx = st.startIdx + local;
      setOhlc(daily[gidx], daily[gidx - 1]);
    } else {
      setOhlc(daily[Math.min(daily.length - 1, st.startIdx + st.count - 1)] || null, null);
    }
    draw();
  }

  function onWheel(e){
    e.preventDefault();
    if(daily.length <= 1) return;
    const L = layout();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, (mx - L.x0) / L.plotW));
    const oldCount = st.count;
    const factor = e.deltaY < 0 ? 0.82 : 1.22;
    let newCount = Math.round(oldCount * factor);
    newCount = Math.max(MIN_BARS, Math.min(daily.length, newCount));
    if(newCount === oldCount) return;
    const anchorGlobal = st.startIdx + ratio * oldCount;
    let newStart = Math.round(anchorGlobal - ratio * newCount);
    newStart = Math.max(0, Math.min(daily.length - newCount, newStart));
    st.startIdx = newStart;
    st.count = newCount;
    st.hover = null;
    hideTip();
    draw();
  }

  function clampPan(start){
    return Math.max(0, Math.min(Math.max(0, daily.length - st.count), start));
  }

  function onPointerDown(e){
    if(e.button !== 0 && e.pointerType === 'mouse') return;
    const L = layout();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    if(mx < L.x0 || mx > L.x1 || my < L.y0 || my > L.y1) return;
    st.dragging = true;
    st.dragStartX = e.clientX;
    st.dragStartY = e.clientY;
    st.dragMoved = 0;
    st.dragStartIdx = st.startIdx;
    canvas.classList.add('dragging');
    try { canvas.setPointerCapture(e.pointerId); } catch(err){}
    e.preventDefault();
  }

  function onPointerMove(e){
    if(st.dragging){
      const dx = e.clientX - st.dragStartX;
      const dy = e.clientY - st.dragStartY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if(dist > st.dragMoved) st.dragMoved = dist;
      if(st.dragMoved <= 3) return;
      const L = layout();
      const moveBars = dx / Math.max(1, L.plotW) * st.count;
      st.startIdx = clampPan(Math.round(st.dragStartIdx - moveBars));
      st.hover = null;
      hideTip();
      draw();
      return;
    }
    updateHover(e);
  }

  function onPointerUp(e){
    if(!st.dragging) return;
    const wasClick = st.dragMoved <= 3;
    st.dragging = false;
    canvas.classList.remove('dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch(err){}
    if(wasClick && onCandleClick && daily.length && st.count > 0){
      const L = layout();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if(mx >= L.x0 && mx <= L.x1 && my >= L.y0 && my <= L.y1){
        const local = Math.max(0, Math.min(st.count - 1, Math.floor((mx - L.x0) / (L.plotW / st.count))));
        const bar = daily[st.startIdx + local];
        if(bar) onCandleClick(bar);
      }
    }
  }

  function onPointerLeave(){
    if(st.dragging) return;
    st.hover = null;
    st.hoverMarker = null;
    hideTip();
    draw();
  }

  function onDblClick(){
    resetView();
  }

  function resetView(){
    st.startIdx = 0;
    st.count = daily.length;
    st.hover = null;
    st.hoverMarker = null;
    hideTip();
    draw();
  }

  function onResize(){
    if(!canvas.isConnected){
      window.removeEventListener('resize', onResize);
      return;
    }
    layout();
    draw();
  }

  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('dblclick', onDblClick);
  window.addEventListener('resize', onResize);
  requestAnimationFrame(function(){
    if(!canvas.isConnected) return;
    layout();
    draw();
    const lastIdx = daily.length - 1;
    setOhlc(daily[lastIdx] || null, daily[lastIdx - 1] || null);
  });

  return {
    resetView: resetView,
    redraw: draw,
    destroy: function(){
      window.removeEventListener('resize', onResize);
    }
  };
}

function renderStock(m){
  const s = withStatInsights(m.stock);
  const n = s.n;
  const edge = Number(s.edge) || 0;
  const stats = [
    miniStatHTML('单子笔数', nf0.format(n), '日均 ' + (n && m.tradingDays ? (n / m.tradingDays).toFixed(1) + ' 笔' : '—')),
    miniStatHTML('胜率', ratioOrDash(s.winRate, n, 1) + (n ? '%' : ''), '净盈亏 &gt; 0'),
    miniStatHTML('盈亏比', ratioOrDash(s.payoff, n, 2), '均盈 / 均亏'),
    miniStatHTML('Profit Factor', ratioOrDash(s.pf, n, 2), '总盈 / 总亏'),
    miniStatHTML('期望值', moneyOrDash(s.expectancy, n, 2), '每笔单子', n ? toneClass(s.expectancy) : ''),
    miniStatHTML('平均盈利', moneyOrDash(s.avgWin, n, 2), '盈利单子', n ? 'tone-up' : ''),
    miniStatHTML('平均亏损', n ? '-' + money(s.avgLoss, 2, false) : '—', '亏损单子', n ? 'tone-down' : ''),
    miniStatHTML('最大单笔亏损', n ? money(s.maxLoss, 2) : '—', '单笔最大亏损', n ? 'tone-down' : ''),
    miniStatHTML('盈亏平衡胜率', n ? s.breakevenWinRate.toFixed(1) + '%' : '—', '按当前盈亏比需要的最低胜率'),
    miniStatHTML('胜率安全垫', n ? ((edge >= 0 ? '+' : '') + edge.toFixed(1) + 'pct') : '—', '实际胜率 − 平衡胜率', n ? (edge >= 0 ? 'tone-up' : 'tone-down') : ''),
    miniStatHTML('胜率 95% 区间', n ? (s.winRateLow.toFixed(1) + '%–' + s.winRateHigh.toFixed(1) + '%') : '—', 'Wilson 置信区间 · 样本 ' + nf0.format(n)),
    miniStatHTML('样本评估', n ? escapeHtml(s.sampleGrade) : '—', '盈利 ' + nf0.format(s.wins || 0) + ' / 亏损 ' + nf0.format(s.losses || 0))
  ];
  document.getElementById('stockStats').innerHTML = stats.join('');
  document.getElementById('stockCumChart').innerHTML = renderCumChartSVG(m.stockPnlSeries);
  document.getElementById('stockHistChart').innerHTML = renderHistogramSVG(m.stockPnlSeries);
  document.getElementById('stockCumFoot').innerHTML = '已平单子 <strong>' + nf0.format(n) + '</strong> 笔 · 单子净盈亏合计 <strong>' + money(s.sum, 2) + '</strong> · 到期 / 行权持仓单列为到期结算';
  const stockSt = histOverallStats(m.stockPnlSeries || []);
  const stockStatTxt = stockSt
    ? (' · 中位数 ' + money(stockSt.median, 2) + ' · 平均数 ' + money(stockSt.mean, 2))
    : '';
  document.getElementById('stockHistFoot').innerHTML = n
    ? ('最大单笔盈利 ' + money(s.maxWin, 2) + ' · 最大单笔亏损 ' + money(s.maxLoss, 2) + ' · 分布基于 ' + nf0.format(n) + ' 笔已平单子' + stockStatTxt)
    : '所选区间暂无已平股指期权单子';
  document.getElementById('stockTotalCount').textContent = nf0.format(m.stockTotal || 0);

  const host = document.getElementById('stockTableBody');
  const stockPager = document.getElementById('stockPager');
  const stockInfoEl = document.getElementById('stockFilterInfo');
  const allStockRows = m.stockRows || [];
  const stockVarieties = uniqueSorted(allStockRows.map(varietyOfStock));
  state.stockFilter = refreshVarietyFilter('stockProductFilter', stockVarieties, state.stockFilter);
  updateSortHeaders('stockTable', state.stockSortKey, state.stockSortDir);
  const filteredStock = state.stockFilter
    ? allStockRows.filter(function(r){ return varietyOfStock(r) === state.stockFilter; })
    : allStockRows.slice();
  if(stockInfoEl){
    stockInfoEl.textContent = state.stockFilter
      ? ('筛选后 ' + nf0.format(filteredStock.length) + ' / 共 ' + nf0.format(allStockRows.length) + ' 笔')
      : ('共 ' + nf0.format(allStockRows.length) + ' 笔');
  }
  renderVarietyStats(
    document.getElementById('stockVarietyStats'),
    (state.stockFilter || '全部品种') + ' · ' + (state.stockFilter ? '列表单子' : '股指期权单子'),
    calcListStats(filteredStock, function(r){ return Number(r.net) || 0; })
  );
  if(!filteredStock.length){
    const emptyMsg = allStockRows.length ? '该品种下暂无已平股指期权单子' : '所选区间暂无已平股指期权单子';
    host.innerHTML = '<tr><td colspan="10"><div class="empty-state">' + emptyMsg + '</div></td></tr>';
    if(stockPager) stockPager.innerHTML = '';
  } else {
    const stockSortGetter = stockSortValue(state.stockSortKey);
    const sortedStockRows = filteredStock.sort(function(a, b){
      return compareSortValues(stockSortGetter(a), stockSortGetter(b), state.stockSortDir);
    });
    const totalStock = sortedStockRows.length;
    const stockPageSize = state.stockPageSize || 20;
    const totalPages = Math.max(1, Math.ceil(totalStock / stockPageSize));
    if(state.stockPage > totalPages) state.stockPage = totalPages;
    if(state.stockPage < 1) state.stockPage = 1;
    const sStart = (state.stockPage - 1) * stockPageSize;
    const sRows = sortedStockRows.slice(sStart, sStart + stockPageSize);
    host.innerHTML = sRows.map(function(r){
      const result = r.net > 0
        ? '<span class="tag tag-red">盈利</span>'
        : (r.net < 0 ? '<span class="tag tag-green">亏损</span>' : '<span class="tag tag-muted">持平</span>');
      return '<tr>' +
        '<td>' + escapeHtml(r.date) + '</td>' +
        '<td class="strong">' + escapeHtml(r.contract) + '</td>' +
        '<td><span class="tag ' + (r.dir === '卖' ? 'tag-purple' : 'tag-blue') + '">' + escapeHtml(r.dir) + '</span></td>' +
        '<td class="num">' + r.qty + '</td>' +
        '<td class="num">' + fmtPrice(r.open) + '</td>' +
        '<td class="num">' + fmtPrice(r.close) + '</td>' +
        '<td class="num ' + toneClass(r.gross) + '">' + money(r.gross, 2) + '</td>' +
        '<td class="num">¥' + nf2.format(r.fee) + '</td>' +
        '<td class="num strong ' + toneClass(r.net) + '">' + money(r.net, 2) + '</td>' +
        '<td>' + result + '</td>' +
        '</tr>';
    }).join('');
    if(stockPager) stockPager.innerHTML = renderPagerHTML(totalStock, state.stockPage, stockPageSize);
  }

  // expiry summary + table
  const exp = m.expiries || { summary:{ count:0, gross:0, premium:0, net:0, diff:0 }, rows:[] };
  const sum = exp.summary || {};
  document.getElementById('expirySummary').innerHTML = [
    '<div class="expiry-tile"><div class="mini-label">到期 / 行权组数</div><div class="mini-value">' + (sum.count || 0) + ' 组</div><div class="mini-sub">商品计入回合 · 股指单列</div></div>',
    '<div class="expiry-tile"><div class="mini-label">毛行权收益</div><div class="mini-value tone-up">' + money(sum.gross || 0, 2) + '</div><div class="mini-sub">仅统计已配对价差</div></div>',
    '<div class="expiry-tile"><div class="mini-label">到期净盈亏</div><div class="mini-value ' + toneClass(sum.net || 0) + '">' + money(sum.net || 0, 2) + '</div><div class="mini-sub">含未配对腿浮动盈亏</div></div>',
    '<div class="expiry-tile"><div class="mini-label">浮动盈亏校验差异</div><div class="mini-value">' + money(sum.diff || 0, 2) + '</div><div class="mini-sub">最大获利 vs 到期日浮动盈亏</div></div>'
  ].join('');
  const expBody = document.getElementById('expiryTableBody');
  updateSortHeaders('expiryTable', state.expirySortKey, state.expirySortDir);
  if(!exp.rows || !exp.rows.length){
    expBody.innerHTML = '<tr><td colspan="11"><div class="empty-state">所选区间暂无到期 / 行权结算记录</div></td></tr>';
    return;
  }
  const expGetter = expirySortValue(state.expirySortKey);
  const sortedExpRows = exp.rows.slice().sort(function(a, b){
    return compareSortValues(expGetter(a), expGetter(b), state.expirySortDir);
  });
  expBody.innerHTML = sortedExpRows.map(function(e){
    const bucketTag = e.bucket === '计入商品回合'
      ? '<span class="tag tag-blue">' + escapeHtml(e.bucket) + '</span>'
      : '<span class="tag tag-purple">' + escapeHtml(e.bucket) + '</span>';
    const methodTxt = e.method + (e.formula && e.formula !== '—' ? ' · ' + e.formula : '');
    return '<tr>' +
      '<td><span class="tag ' + (e.market === '商品期权' ? 'tag-blue' : 'tag-purple') + '">' + escapeHtml(e.market) + '</span></td>' +
      '<td>' + escapeHtml(e.date) + '</td>' +
      '<td class="strong" style="white-space:normal;min-width:220px">' + escapeHtml(e.legs) + '</td>' +
      '<td class="num">' + e.lots + '</td>' +
      '<td>' + escapeHtml(methodTxt) + '</td>' +
      '<td class="num">' + (isNil(e.gross) ? '—' : money(e.gross, 2)) + '</td>' +
      '<td class="num">' + (isNil(e.premium) ? '—' : money(e.premium, 2, false)) + '</td>' +
      '<td class="num strong ' + toneClass(e.net) + '">' + money(e.net, 2) + '</td>' +
      '<td class="num">' + money(e.check, 2) + '</td>' +
      '<td class="num">' + money(e.diff, 2) + '</td>' +
      '<td>' + bucketTag + '</td>' +
      '</tr>';
  }).join('');
}

/* =========================================================
   Render: attribution
   ========================================================= */
function renderRankChartSVG(ranks){
  const n = ranks.length;
  if(!n) return '<div class="empty-state">所选区间暂无品种盈亏数据</div>';
  const W = 920, H = 300, pl = 48, pr = 12, pt = 16, pb = 36;
  const plotW = W - pl - pr;
  const plotH = H - pt - pb;
  const zeroY = pt + plotH / 2;
  let maxAbs = 0;
  ranks.forEach(function(r){ if(Math.abs(r.val) > maxAbs) maxAbs = Math.abs(r.val); });
  maxAbs = maxAbs || 1;
  const scale = (plotH / 2) / maxAbs;
  const slot = plotW / n;
  const bw = Math.max(3, Math.min(26, slot * 0.62));
  const maxLen = Math.max.apply(null, ranks.map(function(r){ return String(r.name).length; }).concat([1]));
  let fontSize = n > 52 ? 8.2 : (n > 40 ? 9.0 : (n > 26 ? 9.8 : 10.4));
  if(maxLen > 3) fontSize = Math.min(fontSize, 7.4);

  let grid = '';
  [maxAbs, 0, -maxAbs].forEach(function(v){
    const yy = zeroY - v * scale;
    const strong = v === 0;
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W - pr) + '" y2="' + yy.toFixed(1) + '" stroke="' + (strong ? '#31445c' : '#1b2a3d') + '" stroke-dasharray="' + (strong ? '0' : '3 4') + '"/>';
    const label = v === 0 ? '0' : (v > 0 ? '+' : '-') + fmtAxis(Math.abs(v));
    grid += '<text x="' + (pl - 7) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="9.5">' + label + '</text>';
  });

  let bars = '', labels = '', hits = '';
  ranks.forEach(function(r, i){
    const cx = pl + slot * (i + 0.5);
    const val = r.val;
    const h = Math.max(1.2, Math.abs(val) * scale);
    const y = val >= 0 ? zeroY - h : zeroY;
    const pos = val >= 0;
    const fill = pos ? '#f44336' : '#4caf50';
    const x = cx - bw / 2;
    bars += '<rect class="rank-bar" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + (bw > 5 ? 2 : 1) + '" fill="' + fill + '" opacity="0.9"/>';
    labels += '<text x="' + cx.toFixed(1) + '" y="' + (H - 13) + '" text-anchor="middle" fill="#8c99a6" font-size="' + fontSize.toFixed(1) + '">' + escapeHtml(r.name) + '</text>';
    hits += '<rect class="rank-hit" x="' + (pl + slot * i).toFixed(1) + '" y="' + pt + '" width="' + slot.toFixed(1) + '" height="' + plotH + '" fill="transparent" data-name="' + escapeAttr(r.name) + '" data-val="' + val + '"></rect>';
  });

  return '<svg class="chart-svg rank-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="品种盈亏排行">' +
    grid + bars + labels + hits + '</svg>';
}

function bindRankTooltip(host, tip){
  if(!tip) return;
  const wrap = host.closest('.rank-chart-wrap') || host.parentElement;
  const hits = host.querySelectorAll('.rank-hit');
  function moveTip(ev){
    const rect = wrap.getBoundingClientRect();
    let x = ev.clientX - rect.left;
    let y = ev.clientY - rect.top;
    x = Math.max(70, Math.min(rect.width - 70, x));
    tip.style.left = x + 'px';
    tip.style.top = Math.max(56, y - 8) + 'px';
  }
  hits.forEach(function(el){
    el.addEventListener('mouseenter', function(ev){
      const name = el.getAttribute('data-name');
      const val = parseFloat(el.getAttribute('data-val'));
      tip.innerHTML = '<div class="tip-name">' + escapeHtml(name) + '</div><div class="tip-val ' + toneClass(val) + '">' + money(val, 2) + '</div>';
      tip.hidden = false;
      moveTip(ev);
    });
    el.addEventListener('mousemove', moveTip);
    el.addEventListener('mouseleave', function(){ tip.hidden = true; });
  });
}

function sortProductsForChart(list, key){
  const arr = list.slice();
  arr.sort(function(a, b){
    if(key === 'name'){
      return String(a.name).localeCompare(String(b.name), 'zh-CN');
    }
    if(key === 'payoff'){
      const pa = Number(a.payoff) >= 90 ? 1e9 : (Number(a.payoff) || 0);
      const pb = Number(b.payoff) >= 90 ? 1e9 : (Number(b.payoff) || 0);
      return (pb - pa) || ((b.n || 0) - (a.n || 0)) || String(a.name).localeCompare(String(b.name));
    }
    if(key === 'net'){
      return ((Number(b.net) || 0) - (Number(a.net) || 0)) || ((b.n || 0) - (a.n || 0)) || String(a.name).localeCompare(String(b.name));
    }
    return ((Number(b.winRate) || 0) - (Number(a.winRate) || 0)) || ((b.n || 0) - (a.n || 0)) || String(a.name).localeCompare(String(b.name));
  });
  return arr;
}

function renderProductMetricChartSVG(products, metric){
  const isWin = metric === 'winRate';
  const n = products.length;
  if(!n) return '<div class="empty-state">所选区间暂无品种交易统计</div>';
  const W = 920, H = 250, pl = 48, pr = 12, pt = 20, pb = 34;
  const plotW = W - pl - pr;
  const plotH = H - pt - pb;
  let cap = 100;
  if(!isWin){
    let maxNormal = 1;
    products.forEach(function(p){
      const v = Number(p.payoff) || 0;
      if(v < 90 && v > maxNormal) maxNormal = v;
    });
    cap = Math.max(2, Math.ceil(maxNormal));
  }
  const yFor = function(v){ return pt + plotH * (1 - v / cap); };

  let grid = '';
  const ticks = isWin ? [0, 25, 50, 75, 100] : [0, cap / 2, cap];
  ticks.forEach(function(v){
    const yy = yFor(v);
    const isRef = isWin && v === 50;
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W - pr) + '" y2="' + yy.toFixed(1) + '" stroke="' + (isRef ? '#64b5f6' : '#1b2a3d') + '" stroke-opacity="' + (isRef ? '0.45' : '1') + '" stroke-dasharray="' + (isRef || v !== 0 ? '3 4' : '0') + '"/>';
    const label = isWin ? (v + '%') : (Number.isInteger(v) ? String(v) : v.toFixed(1));
    grid += '<text x="' + (pl - 7) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="9.5">' + label + '</text>';
  });
  if(!isWin && cap >= 1){
    const y1 = yFor(1);
    grid += '<line x1="' + pl + '" y1="' + y1.toFixed(1) + '" x2="' + (W - pr) + '" y2="' + y1.toFixed(1) + '" stroke="#ffb74d" stroke-opacity="0.55" stroke-dasharray="4 4"/>';
    grid += '<text x="' + (W - pr) + '" y="' + (y1 - 4).toFixed(1) + '" text-anchor="end" fill="#c99b62" font-size="9">盈亏比 1.0</text>';
  }

  const slot = plotW / n;
  const bw = Math.max(3, Math.min(26, slot * 0.62));
  const maxLen = Math.max.apply(null, products.map(function(p){ return String(p.name).length; }).concat([1]));
  let fontSize = n > 52 ? 8.2 : (n > 40 ? 9.0 : (n > 26 ? 9.8 : 10.4));
  if(maxLen > 3) fontSize = Math.min(fontSize, 7.4);

  let bars = '', labels = '', hits = '';
  products.forEach(function(p, i){
    const pIns = withStatInsights(p);
    const cx = pl + slot * (i + 0.5);
    const raw = isWin ? Math.max(0, Math.min(100, Number(p.winRate) || 0)) : (Number(p.payoff) || 0);
    const inf = !isWin && raw >= 90;
    const capped = inf ? cap : Math.max(0, Math.min(raw, cap));
    const h = Math.max(1.2, capped / cap * plotH);
    const y = pt + plotH - h;
    const fill = isWin ? '#64b5f6' : (inf ? '#ffd699' : (raw >= 1 ? '#ffb74d' : '#9575cd'));
    const x = cx - bw / 2;
    bars += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + (bw > 5 ? 2 : 1) + '" fill="' + fill + '" opacity="0.88"/>';
    if(inf){
      bars += '<text x="' + cx.toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle" fill="#ffd699" font-size="9">∞</text>';
    }
    labels += '<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" fill="#8c99a6" font-size="' + fontSize.toFixed(1) + '">' + escapeHtml(p.name) + '</text>';
    hits += '<rect class="metric-hit" x="' + (pl + slot * i).toFixed(1) + '" y="' + pt + '" width="' + slot.toFixed(1) + '" height="' + plotH + '" fill="transparent"' +
      ' data-name="' + escapeAttr(p.name) + '"' +
      ' data-basis="' + escapeAttr((pIns.basis || '') + (pIns.composition ? ' · ' + pIns.composition : '')) + '"' +
      ' data-winrate="' + (Number(pIns.winRate) || 0) + '"' +
      ' data-payoff="' + (Number(pIns.payoff) || 0) + '"' +
      ' data-n="' + (Number(pIns.n) || 0) + '"' +
      ' data-wins="' + (Number(pIns.wins) || 0) + '"' +
      ' data-losses="' + (Number(pIns.losses) || 0) + '"' +
      ' data-net="' + (Number(pIns.net) || 0) + '"></rect>';
  });

  return '<svg class="chart-svg metric-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (isWin ? '各品种胜率对比' : '各品种盈亏比对比') + '">' +
    grid + bars + labels + hits + '</svg>';
}

function bindMetricTooltips(host, tip){
  if(!tip) return;
  const wrap = host.closest('.rank-chart-wrap') || host.parentElement;
  const hits = host.querySelectorAll('.metric-hit');
  function moveTip(ev){
    const rect = wrap.getBoundingClientRect();
    let x = ev.clientX - rect.left;
    let y = ev.clientY - rect.top;
    x = Math.max(82, Math.min(rect.width - 82, x));
    tip.style.left = x + 'px';
    tip.style.top = Math.max(64, y - 8) + 'px';
  }
  hits.forEach(function(el){
    el.addEventListener('mouseenter', function(ev){
      const name = el.getAttribute('data-name');
      const wr = parseFloat(el.getAttribute('data-winrate'));
      const po = parseFloat(el.getAttribute('data-payoff'));
      const n = parseInt(el.getAttribute('data-n'), 10) || 0;
      const net = parseFloat(el.getAttribute('data-net'));
      const poTxt = po >= 90 ? '∞（无亏损样本）' : po.toFixed(2);
      const stat = withStatInsights({
        n: n, wins: Math.round((Number(el.getAttribute('data-wins')) || 0)),
        losses: Math.round((Number(el.getAttribute('data-losses')) || 0)),
        winRate: wr, payoff: po
      });
      tip.innerHTML =
        '<div class="tip-name">' + escapeHtml(name) + '</div>' +
        '<div class="tip-row"><span>胜率</span><strong>' + wr.toFixed(1) + '%</strong></div>' +
        '<div class="tip-row"><span>盈亏比</span><strong>' + poTxt + '</strong></div>' +
        '<div class="tip-row"><span>样本数 / 评估</span><strong>' + nf0.format(n) + ' · ' + escapeHtml(stat.sampleGrade || '—') + '</strong></div>' +
        '<div class="tip-row"><span>平衡胜率 / 安全垫</span><strong>' + Number(stat.breakevenWinRate || 0).toFixed(1) + '% / ' +
          ((Number(stat.edge) >= 0 ? '+' : '') + Number(stat.edge || 0).toFixed(1)) + 'pct</strong></div>' +
        '<div class="tip-row"><span>净盈亏</span><strong class="' + toneClass(net) + '">' + money(net, 2) + '</strong></div>';
      tip.hidden = false;
      moveTip(ev);
    });
    el.addEventListener('mousemove', moveTip);
    el.addEventListener('mouseleave', function(){ tip.hidden = true; });
  });
}

function renderProductMatrixSVG(products){
  const items = products.filter(function(p){ return (Number(p.n) || 0) > 0; }).map(withStatInsights);
  if(!items.length) return '<div class="empty-state">所选区间暂无品种交易统计</div>';
  const W = 920, H = 430, pl = 52, pr = 18, pt = 22, pb = 44;
  const plotW = W - pl - pr, plotH = H - pt - pb;
  let maxNormal = 1;
  items.forEach(function(p){
    const v = Number(p.payoff) || 0;
    if(v < 90 && v > maxNormal) maxNormal = v;
  });
  const cap = Math.max(2, Math.min(10, Math.ceil(maxNormal)));
  let maxN = 1;
  items.forEach(function(p){ if((Number(p.n) || 0) > maxN) maxN = Number(p.n) || 0; });
  const xFor = function(p){ return pl + Math.max(0, Math.min(100, Number(p.winRate) || 0)) / 100 * plotW; };
  const yFor = function(payoff){
    const v = (Number(payoff) || 0) >= 90 ? cap : Math.max(0, Math.min(cap, Number(payoff) || 0));
    return pt + plotH * (1 - v / cap);
  };

  let grid = '';
  // horizontal payoff grid
  const yTickCount = 4;
  for(let k = 0; k <= yTickCount; k++){
    const val = cap * k / yTickCount;
    const yy = yFor(val);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W - pr) + '" y2="' + yy.toFixed(1) + '" stroke="#1b2a3d" stroke-dasharray="' + (k === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl - 7) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="9.5">' + val.toFixed(val === 0 || val === cap ? 0 : 1) + '</text>';
  }
  // vertical win-rate grid
  [0, 25, 50, 75, 100].forEach(function(v){
    const xx = pl + v / 100 * plotW;
    grid += '<line x1="' + xx.toFixed(1) + '" y1="' + pt + '" x2="' + xx.toFixed(1) + '" y2="' + (pt + plotH) + '" stroke="#1b2a3d" stroke-dasharray="' + (v === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + xx.toFixed(1) + '" y="' + (H - 22) + '" text-anchor="middle" fill="#6f8199" font-size="9.5">' + v + '%</text>';
  });
  grid += '<text x="' + (pl + plotW / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" fill="#8fa3b8" font-size="10">胜率（%）</text>';
  grid += '<text x="12" y="' + (pt + plotH / 2).toFixed(1) + '" text-anchor="middle" fill="#8fa3b8" font-size="10" transform="rotate(-90 12 ' + (pt + plotH / 2).toFixed(1) + ')">盈亏比（均盈 / 均亏）</text>';

  // 盈亏平衡曲线: payoff = (1 - p) / p
  let curvePts = [];
  const pMin = 1 / (cap + 1);
  for(let p = Math.max(0.01, pMin); p <= 1.0001; p += 0.01){
    const pp = Math.min(1, p);
    const payoff = (1 - pp) / Math.max(pp, 1e-9);
    if(payoff <= cap + 1e-9) curvePts.push([pl + pp * plotW, yFor(payoff)]);
  }
  let curve = '';
  if(curvePts.length){
    curve += '<path d="' + buildLinePath(curvePts) + '" fill="none" stroke="#ffb74d" stroke-width="1.4" stroke-dasharray="5 4" opacity="0.8"/>';
    const lx = Math.min(W - pr - 4, pl + 0.56 * plotW);
    const ly = Math.max(pt + 14, yFor(1) - 8);
    curve += '<text x="' + (W - pr - 2) + '" y="' + (pt + 13) + '" text-anchor="end" fill="#c99b62" font-size="9.5">橙色虚线 = 盈亏平衡线（线上为正期望）</text>';
  }

  // 气泡：每个品种都标出名称
  let dots = '', labels = '', hits = '';
  items.forEach(function(p){
    const cx = xFor(p);
    const cy = yFor(p.payoff);
    const n = Number(p.n) || 0;
    const r = 3.6 + Math.sqrt(Math.max(1, n)) / Math.sqrt(maxN) * 13.5;
    const positive = (Number(p.net) || 0) >= 0;
    const fill = positive ? '#f44336' : '#4caf50';
    const lowSample = (p.sampleGrade === '样本较少' || p.sampleGrade === '单边样本');
    dots += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + fill + '" fill-opacity="' + (lowSample ? '0.38' : '0.68') + '" stroke="' + fill + '" stroke-opacity="0.85" stroke-width="1.1"/>';
    if((Number(p.payoff) || 0) >= 90){
      dots += '<text x="' + cx.toFixed(1) + '" y="' + (cy - r - 3).toFixed(1) + '" text-anchor="middle" fill="#ffd699" font-size="9">∞</text>';
    }
    const textW = String(p.name).length * 5.4 + 4;
    let lx = cx + r + 3;
    let anchor = 'start';
    if(lx + textW > W - pr - 2){ lx = cx - r - 3; anchor = 'end'; }
    labels += '<text x="' + lx.toFixed(1) + '" y="' + (cy + 3).toFixed(1) + '" text-anchor="' + anchor + '" fill="#b8c8da" font-size="8.7" stroke="#0a1018" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke">' + escapeHtml(p.name) + '</text>';
    hits += '<circle class="matrix-hit" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + Math.max(7, r).toFixed(1) + '" fill="transparent"' +
      ' data-name="' + escapeAttr(p.name) + '"' +
      ' data-basis="' + escapeAttr((p.basis || '') + (p.composition ? ' · ' + p.composition : '')) + '"' +
      ' data-n="' + n + '"' +
      ' data-winrate="' + (Number(p.winRate) || 0) + '"' +
      ' data-cilow="' + (Number(p.winRateLow) || 0) + '"' +
      ' data-cihigh="' + (Number(p.winRateHigh) || 0) + '"' +
      ' data-payoff="' + (Number(p.payoff) || 0) + '"' +
      ' data-be="' + (Number(p.breakevenWinRate) || 0) + '"' +
      ' data-edge="' + (Number(p.edge) || 0) + '"' +
      ' data-pf="' + (Number(p.pf) || 0) + '"' +
      ' data-expectancy="' + (Number(p.expectancy) || 0) + '"' +
      ' data-net="' + (Number(p.net) || 0) + '"' +
      ' data-grade="' + escapeAttr(p.sampleGrade || '—') + '"></circle>';
  });

  return '<svg class="chart-svg matrix-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="品种三要素评估矩阵">' +
    grid + curve + dots + labels + hits + '</svg>';
}

function bindProductMatrixTooltip(host, tip){
  if(!tip) return;
  const wrap = host.closest('.rank-chart-wrap') || host.parentElement;
  const hits = host.querySelectorAll('.matrix-hit');
  function moveTip(ev){
    const rect = wrap.getBoundingClientRect();
    let x = ev.clientX - rect.left;
    let y = ev.clientY - rect.top;
    const tw = tip.offsetWidth || 230;
    const th = tip.offsetHeight || 180;
    x = Math.max(8, Math.min(rect.width - tw - 8, x + 14));
    if(x < 8) x = 8;
    let top = y - th - 10;
    if(top < 4) top = Math.min(rect.height - th - 4, y + 16);
    top = Math.max(4, top);
    tip.style.left = x + 'px';
    tip.style.top = top + 'px';
  }
  hits.forEach(function(el){
    el.addEventListener('mouseenter', function(ev){
      const name = el.getAttribute('data-name');
      const basis = el.getAttribute('data-basis') || '';
      const n = parseInt(el.getAttribute('data-n'), 10) || 0;
      const wr = parseFloat(el.getAttribute('data-winrate'));
      const low = parseFloat(el.getAttribute('data-cilow'));
      const high = parseFloat(el.getAttribute('data-cihigh'));
      const po = parseFloat(el.getAttribute('data-payoff'));
      const be = parseFloat(el.getAttribute('data-be'));
      const edge = parseFloat(el.getAttribute('data-edge'));
      const pf = parseFloat(el.getAttribute('data-pf'));
      const exp = parseFloat(el.getAttribute('data-expectancy'));
      const net = parseFloat(el.getAttribute('data-net'));
      const grade = el.getAttribute('data-grade') || '—';
      const poTxt = po >= 90 ? '∞' : po.toFixed(2);
      tip.innerHTML =
        '<div class="tip-name">' + escapeHtml(name) + '</div>' +
        (basis ? '<div class="tip-row"><span>口径</span><strong>' + escapeHtml(basis) + '</strong></div>' : '') +
        '<div class="tip-row"><span>样本数 / 评估</span><strong>' + nf0.format(n) + ' · ' + escapeHtml(grade) + '</strong></div>' +
        '<div class="tip-row"><span>胜率（95%区间）</span><strong>' + wr.toFixed(1) + '%（' + low.toFixed(1) + '–' + high.toFixed(1) + '%）</strong></div>' +
        '<div class="tip-row"><span>盈亏比</span><strong>' + poTxt + '</strong></div>' +
        '<div class="tip-row"><span>平衡胜率</span><strong>' + be.toFixed(1) + '%</strong></div>' +
        '<div class="tip-row"><span>安全垫</span><strong class="' + (edge >= 0 ? 'tone-up' : 'tone-down') + '">' + (edge >= 0 ? '+' : '') + edge.toFixed(1) + 'pct</strong></div>' +
        '<div class="tip-row"><span>Profit Factor</span><strong>' + pf.toFixed(2) + '</strong></div>' +
        '<div class="tip-row"><span>每笔期望</span><strong class="' + toneClass(exp) + '">' + money(exp, 2) + '</strong></div>' +
        '<div class="tip-row"><span>净盈亏</span><strong class="' + toneClass(net) + '">' + money(net, 2) + '</strong></div>';
      tip.hidden = false;
      moveTip(ev);
    });
    el.addEventListener('mousemove', moveTip);
    el.addEventListener('mouseleave', function(){ tip.hidden = true; });
  });
}

function renderProductMatrixChart(m){
  const host = document.getElementById('productMatrixChart');
  const tip = document.getElementById('productMatrixTooltip');
  const foot = document.getElementById('productMatrixFoot');
  if(tip) tip.hidden = true;
  if(!host) return;
  const products = (m.productStats || []).map(withStatInsights);
  if(!products.length){
    host.innerHTML = '<div class="empty-state">所选区间暂无品种交易统计</div>';
    if(foot) foot.textContent = '';
    return;
  }
  host.innerHTML = renderProductMatrixSVG(products);
  bindProductMatrixTooltip(host, tip);
  if(foot){
    const active = products.filter(function(p){ return (Number(p.n) || 0) > 0; });
    const positive = active.filter(function(p){ return (Number(p.edge) || 0) > 0; }).length;
    const solid = active.filter(function(p){ return p.sampleGrade === '较可靠' || p.sampleGrade === '样本充分'; }).length;
    const small = active.filter(function(p){ return p.sampleGrade === '样本较少' || p.sampleGrade === '单边样本'; }).length;
    foot.textContent = '共 ' + active.length + ' 个品种 · 安全垫 > 0（正期望）' + positive + ' 个 · 样本较可靠/充分 ' + solid + ' 个 · 样本较少/单边样本 ' + small +
      ' 个。气泡越大表示样本越多；半透明气泡表示样本较少或单边样本。曲线上方为正期望区，曲线下方为负期望区；已标注全部品种名称，悬停可查看完整评估。';
  }
}

function renderProductMetricCharts(m){
  const products = m.productStats || [];
  const sel = document.getElementById('productChartSort');
  if(sel) sel.value = state.productChartSort || 'winRate';
  const winHost = document.getElementById('productWinChart');
  const payoffHost = document.getElementById('productPayoffChart');
  const winTip = document.getElementById('productWinTooltip');
  const payoffTip = document.getElementById('productPayoffTooltip');
  const foot = document.getElementById('productMetricFoot');
  if(winTip) winTip.hidden = true;
  if(payoffTip) payoffTip.hidden = true;
  if(!winHost || !payoffHost) return;
  if(!products.length){
    winHost.innerHTML = '<div class="empty-state">所选区间暂无品种交易统计</div>';
    payoffHost.innerHTML = '<div class="empty-state">所选区间暂无品种交易统计</div>';
    if(foot) foot.textContent = '';
    renderProductMatrixChart(m);
    return;
  }
  const sorted = sortProductsForChart(products, state.productChartSort || 'winRate');
  winHost.innerHTML = renderProductMetricChartSVG(sorted, 'winRate');
  payoffHost.innerHTML = renderProductMetricChartSVG(sorted, 'payoff');
  bindMetricTooltips(winHost, winTip);
  bindMetricTooltips(payoffHost, payoffTip);
  if(foot){
    const totalN = products.reduce(function(a, p){ return a + (Number(p.n) || 0); }, 0);
    const aboveHalf = products.filter(function(p){ return (Number(p.winRate) || 0) >= 50; }).length;
    const aboveOne = products.filter(function(p){ return (Number(p.payoff) || 0) >= 1; }).length;
    foot.textContent = '共 ' + products.length + ' 个品种 · 样本合计 ' + nf0.format(totalN) +
      ' · 胜率 ≥ 50% 的品种 ' + aboveHalf + ' 个 · 盈亏比 ≥ 1 的品种 ' + aboveOne + ' 个。两图使用相同品种顺序，便于横向比较；盈亏比图对无亏损样本（∞）按封顶高度显示。口径与上方品种表一致（同一品种的商品期权回合、股指期权单子、期货平仓单合并统计）。';
  }
  renderProductMatrixChart(m);
}

function renderAttribution(m){
  const rankHost = document.getElementById('rankBars');
  const rankSub = document.getElementById('rankSub');
  const rankFoot = document.getElementById('rankFoot');
  const rankTooltip = document.getElementById('rankTooltip');
  const allRanks = (m.ranks || []).slice().sort(function(a,b){ return b.val - a.val; });
  if(rankTooltip) rankTooltip.hidden = true;
  if(!allRanks.length){
    rankHost.innerHTML = '<div class="empty-state">所选区间暂无品种盈亏数据</div>';
    if(rankSub) rankSub.textContent = '红色盈利 · 绿色亏损 · 悬停查看盈亏金额';
    if(rankFoot) rankFoot.textContent = '同一品种的商品期权与期货盈亏合并统计。';
  } else {
    const posRanks = allRanks.filter(function(r){ return r.val > 0; });
    const negRanks = allRanks.filter(function(r){ return r.val < 0; });
    const sumRanks = allRanks.reduce(function(a,r){ return a + r.val; }, 0);
    if(rankSub){
      rankSub.textContent = '共 ' + allRanks.length + ' 个品种 · 盈利 ' + posRanks.length + ' 个 · 亏损 ' + negRanks.length + ' 个 · 净贡献 ' + money(sumRanks, 2);
    }
    rankHost.innerHTML = renderRankChartSVG(allRanks);
    if(rankFoot){
      rankFoot.textContent = '同一品种的商品期权与期货盈亏合并统计；横轴为品种代码，悬停柱状图查看具体盈亏金额（红色盈利、绿色亏损）；完整品种明细见下方「各品种胜率与盈亏比」表。';
    }
    bindRankTooltip(rankHost, rankTooltip);
  }

  const sources = m.sources || [];
  const sourceHost = document.getElementById('sourceList');
  if(!sources.length){
    sourceHost.innerHTML = '<div class="empty-state">所选区间暂无盈亏来源数据</div>';
  } else {
    const srcMax = Math.max.apply(null, sources.map(function(s){ return Math.abs(s.val); }).concat([1]));
    sourceHost.innerHTML = sources.map(function(s){
      const pos = s.val >= 0;
      const width = Math.min(100, Math.abs(s.val) / srcMax * 100);
      const barColor = pos ? '#f44336' : '#4caf50';
      return '<div class="source-item">' +
        '<div class="source-row">' +
          '<div class="source-name"><i style="background:' + s.color + '"></i>' + escapeHtml(s.name) + '<em>' + escapeHtml(s.note) + '</em></div>' +
          '<div class="source-val ' + toneClass(s.val) + '">' + money(s.val, 2) + '</div>' +
        '</div>' +
        '<div class="source-bar"><i style="width:' + width.toFixed(1) + '%;background:' + barColor + '"></i></div>' +
        '</div>';
    }).join('');
  }
  const totalEl = document.getElementById('sourceTotal');
  if(isNil(m.netPnl)){
    totalEl.textContent = '—';
    totalEl.className = 'num tone-flat';
  } else {
    totalEl.textContent = money(m.netPnl, 2);
    totalEl.className = 'num ' + toneClass(m.netPnl);
  }
  document.getElementById('sourceFoot').innerHTML =
    '手续费合计 <strong>¥' + nf0.format(Math.round(m.fee || 0)) + '</strong>，已包含在交易净额中。' +
    (isNil(m.netPnl) ? '所选区间无资金数据，仅展示已实现交易来源。' : '浮动及其他为未平仓浮盈变动与账实差额（＝区间净盈亏 − 已实现来源合计）。');

  renderProductMetricCharts(m);

  // product stats table
  const psBody = document.getElementById('productStatsBody');
  updateSortHeaders('productStatsTable', state.productStatsSortKey, state.productStatsSortDir);
  if(!m.productStats || !m.productStats.length){
    psBody.innerHTML = '<tr><td colspan="12"><div class="empty-state">所选区间暂无品种交易统计</div></td></tr>';
    return;
  }
  const psGetter = productStatsSortValue(state.productStatsSortKey);
  const sortedProducts = m.productStats.slice().sort(function(a, b){
    return compareSortValues(psGetter(a), psGetter(b), state.productStatsSortDir);
  });
  psBody.innerHTML = sortedProducts.map(function(p0){
    const p = withStatInsights(p0);
    const rate = Math.max(0, Math.min(100, p.winRate));
    const edge = Number(p.edge) || 0;
    const compAttr = p.composition ? ' title="' + escapeAttr(p.composition) + '"' : '';
    const ciTxt = p.n ? ('95% ' + Number(p.winRateLow || 0).toFixed(1) + '–' + Number(p.winRateHigh || 0).toFixed(1) + '%') : '—';
    return '<tr>' +
      '<td class="strong">' + escapeHtml(p.name) + '</td>' +
      '<td><span class="tag tag-' + p.tone + '"' + compAttr + '>' + escapeHtml(p.basis) + '</span></td>' +
      '<td class="num">' + nf0.format(p.n) + '</td>' +
      '<td><div class="rate-cell"><span class="num">' + p.winRate.toFixed(1) + '%</span><span class="rate-bar"><i style="width:' + rate.toFixed(1) + '%"></i></span></div>' +
        '<div class="cell-sub">' + ciTxt + '</div></td>' +
      '<td class="num">' + p.payoff.toFixed(2) + '</td>' +
      '<td class="num ' + (p.pf >= 1 ? 'tone-up' : 'tone-down') + '">' + p.pf.toFixed(2) + '</td>' +
      '<td class="num">' + (p.n ? Number(p.breakevenWinRate || 0).toFixed(1) + '%' : '—') + '</td>' +
      '<td class="num ' + (edge >= 0 ? 'tone-up' : 'tone-down') + '">' + (p.n ? ((edge >= 0 ? '+' : '') + edge.toFixed(1) + 'pct') : '—') + '</td>' +
      '<td><span class="tag ' + sampleGradeTone(p.sampleGrade) + '">' + escapeHtml(p.sampleGrade || '—') + '</span></td>' +
      '<td class="num tone-up">' + money(p.avgWin, 2) + '</td>' +
      '<td class="num tone-down">-' + money(p.avgLoss, 2, false) + '</td>' +
      '<td class="num strong ' + toneClass(p.net) + '">' + money(p.net, 2) + '</td>' +
      '</tr>';
  }).join('');
}

/* =========================================================
   Render: risk & greeks
   ========================================================= */
function renderLineChartSVG(labels, series, opts){
  if(!labels || !labels.length) return '<div class="empty-state">所选区间暂无资金曲线数据</div>';
  const W = 460, H = 220, pl = 42, pr = 14, pt = 18, pb = 30;
  let mn = Infinity, mx = -Infinity;
  series.forEach(function(s){
    s.values.forEach(function(v){ if(v < mn) mn = v; if(v > mx) mx = v; });
  });
  if(!isFinite(mn) || !isFinite(mx)){ mn = 0; mx = 1; }
  if(mn === mx){ mn -= 5; mx += 5; }
  const pad = (mx - mn) * 0.16;
  mn -= pad; mx += pad;
  const X = function(i){ return labels.length === 1 ? pl + (W - pl - pr) / 2 : pl + (i / (labels.length - 1)) * (W - pl - pr); };
  const Y = function(v){ return pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb); };
  let grid = '';
  for(let k=0;k<=3;k++){
    const val = mn + (mx - mn) * k / 3;
    const yy = Y(val);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W-pr) + '" y2="' + yy.toFixed(1) + '" stroke="#1b2a3d" stroke-dasharray="' + (k === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl-7) + '" y="' + (yy+3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="10">' + val.toFixed(0) + (opts.unit || '') + '</text>';
  }
  let paths = '';
  series.forEach(function(s){
    const pts = s.values.map(function(v, i){ return [X(i), Y(v)]; });
    const line = buildLinePath(pts);
    paths += '<path d="' + line + '" fill="none" stroke="' + s.color + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';
    let dots = '';
    pts.forEach(function(p, i){
      if(i % Math.max(1, Math.ceil(labels.length / 8)) === 0 || i === pts.length-1){
        dots += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.8" fill="' + s.color + '" stroke="#0b1320" stroke-width="1.2"><title>' + escapeHtml(labels[i]) + ' · ' + s.name + ' ' + s.values[i].toFixed(1) + (opts.unit || '') + '</title></circle>';
      }
    });
    paths += dots;
  });
  let xl = '';
  sparseIndices(labels.length, 6).forEach(function(i){
    const anchor = i === 0 ? 'start' : (i === labels.length-1 ? 'end' : 'middle');
    const xx = i === 0 ? X(i)-2 : (i === labels.length-1 ? X(i)+2 : X(i));
    xl += '<text x="' + xx.toFixed(1) + '" y="' + (H-8) + '" text-anchor="' + anchor + '" fill="#6f8199" font-size="10">' + escapeHtml(labels[i]) + '</text>';
  });
  return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (opts.label || '') + '">' + grid + paths + xl + '</svg>';
}

function renderPremiumBarsSVG(labels, series){
  if(!labels || !labels.length) return '<div class="empty-state">所选区间暂无权利金现金流数据</div>';
  const W = 460, H = 220, pl = 46, pr = 14, pt = 18, pb = 32;
  let mx = 0;
  series.forEach(function(s){ s.values.forEach(function(v){ if(v > mx) mx = v; }); });
  mx = mx || 1;
  const Y = function(v){ return pt + (1 - v / mx) * (H - pt - pb); };
  const plotW = W - pl - pr;
  const slot = plotW / labels.length;
  const groupW = Math.min(44, slot * 0.58);
  const bw = Math.max(5, (groupW - 4) / series.length);
  let grid = '';
  for(let k=0;k<=2;k++){
    const val = mx * k / 2;
    const yy = Y(val);
    grid += '<line x1="' + pl + '" y1="' + yy.toFixed(1) + '" x2="' + (W-pr) + '" y2="' + yy.toFixed(1) + '" stroke="#1b2a3d" stroke-dasharray="' + (k === 0 ? '0' : '3 4') + '"/>';
    grid += '<text x="' + (pl-7) + '" y="' + (yy+3.5).toFixed(1) + '" text-anchor="end" fill="#6f8199" font-size="10">' + fmtAxis(val) + '</text>';
  }
  let bars = '', xl = '';
  labels.forEach(function(label, i){
    const cx = pl + slot * (i + 0.5);
    series.forEach(function(s, j){
      const x = cx - groupW/2 + j * (bw + 4);
      const yy = Y(s.values[i]);
      const h = Math.max(1.5, pt + (H - pt - pb) - yy);
      bars += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2.5" fill="' + s.color + '" opacity="0.86"><title>' + escapeHtml(label) + ' · ' + s.name + ' ¥' + nf0.format(Math.round(s.values[i])) + '</title></rect>';
    });
    xl += '<text x="' + cx.toFixed(1) + '" y="' + (H-10) + '" text-anchor="middle" fill="#6f8199" font-size="10">' + escapeHtml(label) + '</text>';
  });
  return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="权利金收支">' + grid + bars + xl + '</svg>';
}

function sparklineSVG(values, color){
  if(!values || !values.length) return '';
  if(values.length === 1) values = [values[0], values[0]];
  const w = 92, h = 36, pad = 3;
  let mn = Math.min.apply(null, values);
  let mx = Math.max.apply(null, values);
  if(mn === mx){ mn -= 1; mx += 1; }
  const pts = values.map(function(v, i){
    const x = pad + i / (values.length - 1) * (w - pad*2);
    const y = pad + (1 - (v - mn) / (mx - mn)) * (h - pad*2);
    return [x, y];
  });
  return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
    '<path d="' + buildLinePath(pts) + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';
}

function renderRisk(m){
  const r = m.risk || {};
  const worst = r.worst || { pct:0, amount:0, label:'—' };
  const stats = [
    miniStatHTML('最差单日', m.hasEquity ? pct(worst.pct) : '—', m.hasEquity ? ('金额 ' + money(worst.amount, 2)) : '无资金数据', m.hasEquity ? toneClass(worst.amount) : ''),
    miniStatHTML('股指最大连亏笔数', r.maxRun ? (r.maxRun + ' 笔') : '0 笔', '股指单子连续亏损'),
    miniStatHTML('风险度峰值', (r.riskVals && r.riskVals.length) ? Number(r.riskPeak || 0).toFixed(1) + '%' : '—', '风险度%(含期权)'),
    miniStatHTML('保证金占用峰值', (r.marginVals && r.marginVals.length) ? Number(r.marginPeak || 0).toFixed(1) + '%' : '—', '保证金 / 权益')
  ];
  document.getElementById('riskStats').innerHTML = stats.join('');

  document.getElementById('riskChart').innerHTML = renderLineChartSVG(r.labels || [], [
    { name:'风险度', color:'#64b5f6', values:r.riskVals || [] },
    { name:'保证金占用率', color:'#ffb74d', values:r.marginVals || [] }
  ], { unit:'%', label:'风险度与保证金占用' });
  document.getElementById('riskLegend').innerHTML =
    '<span><i class="legend-dot" style="background:#64b5f6"></i>风险度%（含期权）</span>' +
    '<span><i class="legend-dot" style="background:#ffb74d"></i>保证金占用率</span>' +
    '<span class="legend-note" style="margin-left:auto">单位：%</span>';

  document.getElementById('premiumChart').innerHTML = renderPremiumBarsSVG(r.premLabels || [], [
    { name:'权利金收入', color:'#4dd0e1', values:r.premIncome || [] },
    { name:'权利金支出', color:'#9575cd', values:r.premExpense || [] }
  ]);
  document.getElementById('premiumLegend').innerHTML =
    '<span><i class="legend-dot" style="background:#4dd0e1"></i>权利金收入</span>' +
    '<span><i class="legend-dot" style="background:#9575cd"></i>权利金支出</span>' +
    '<span class="legend-note" style="margin-left:auto">单位：元</span>';

  const greekHost = document.getElementById('greekGrid');
  if(!m.greeks || !m.greeks.length){
    greekHost.innerHTML = '<div class="empty-state" style="grid-column:1/-1">所选区间暂无持仓敏感度快照数据。</div>';
    return;
  }
  greekHost.innerHTML = m.greeks.map(function(g){
    return '<div class="greek-card">' +
      '<div class="greek-head"><span>' + escapeHtml(g.name) + '</span><span>' + escapeHtml(g.sub) + '</span></div>' +
      '<div class="greek-body"><div class="greek-value">' + escapeHtml(g.display) + '</div>' + sparklineSVG(g.series, g.color) + '</div>' +
      '</div>';
  }).join('');
}

/* =========================================================
   Render: notes
   ========================================================= */
function renderNotes(m){
  const qualityHost = document.getElementById('qualityGrid');
  qualityHost.innerHTML = (m.quality || []).map(function(q){
    return '<div class="quality-item"><div class="q-label">' + escapeHtml(q.label) + '</div>' +
      '<div class="q-value">' + escapeHtml(q.value) + '</div><div class="q-sub">' + escapeHtml(q.sub || '') + '</div></div>';
  }).join('');
  const noteHost = document.getElementById('noteList');
  const notes = m.notes || [];
  if(!notes.length){
    noteHost.innerHTML = '<div class="empty-state">暂无提示</div>';
    return;
  }
  noteHost.innerHTML = notes.map(function(n){
    return '<div class="note-item">' +
      '<span class="tag tag-' + n.tone + '">' + escapeHtml(n.tag) + '</span>' +
      '<div class="note-text">' + (n.date ? '<span class="note-date">' + escapeHtml(n.date) + '</span>' : '') + escapeHtml(n.text) + '</div>' +
      '</div>';
  }).join('');
}

/* =========================================================
   Main render
   ========================================================= */
function render(){
  const m = state.model;
  const meta = state.meta;
  if(!m || !meta) return;
  const info = DIM_INFO[state.dim] || DIM_INFO.custom;
  document.getElementById('viewTitle').textContent = info.pageTitle;
  document.getElementById('viewDesc').textContent = m.period.range + ' · 账户：' + state.accountId +
    ' · 权益口径：动态权益（含期权市值）' +
    ' · 数据源：' + (m.sourceLabel || (meta && meta.sourceLabel) || 'CSV 数据');
  document.getElementById('accountMetaChip').textContent = state.accountId + ' · ' + (meta.dates_count || 0) + ' 个交易日 · 资金自 ' + (meta.first_fund_date || '—');
  document.getElementById('periodChip').textContent = info.label + ' · ' + m.period.label;

  renderKpi(m);
  renderEquity(m);
  renderReturns(m);
  renderCommodity(m);
  renderStock(m);
  renderAttribution(m);
  renderRisk(m);
  renderNotes(m);
}

/* =========================================================
   Event binding
   ========================================================= */
function bindEvents(){
  document.getElementById('authForm').addEventListener('submit', handleLoginSubmit);
  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.querySelectorAll('[data-market-note-close]').forEach(function(el){
    el.addEventListener('click', closeMarketNoteModal);
  });
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape') closeMarketNoteModal();
  });
  document.getElementById('refreshBtn').addEventListener('click', function(){
    if(!state.accountId) return;
    loadMetaAndData();
  });
  document.getElementById('accountSelect').addEventListener('change', function(e){
    const acc = e.target.value;
    if(!acc) return;
    state.accountId = acc;
    window.currentAccount = acc;
    localStorage.setItem('currentAccount', acc);
    // 账户切换后重置自定义区间，使用新账户默认
    state.customStart = null;
    state.customEnd = null;
    state.periodIdx = 0;
    loadMetaAndData();
  });
  document.getElementById('periodSelect').addEventListener('change', function(e){
    state.periodIdx = Number(e.target.value) || 0;
    loadOverview();
  });
  const commBody = document.getElementById('commTableBody');
  commBody.addEventListener('click', function(e){
    const target = e.target;
    const row = target && target.closest ? target.closest('tr.expandable-row') : null;
    if(row) toggleEpisodeDetail(row);
  });
  commBody.addEventListener('keydown', function(e){
    if(e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target;
    const row = target && target.closest ? target.closest('tr.expandable-row') : null;
    if(row){ e.preventDefault(); toggleEpisodeDetail(row); }
  });
  const commPager = document.getElementById('commPager');
  if(commPager){
    commPager.addEventListener('click', function(e){
      const btn = e.target && e.target.closest ? e.target.closest('button[data-page]') : null;
      if(!btn || btn.disabled) return;
      const page = Number(btn.getAttribute('data-page'));
      if(!page || page === state.commPage) return;
      state.commPage = page;
      if(state.model) renderCommodity(state.model);
    });
  }
  const stockPager = document.getElementById('stockPager');
  if(stockPager){
    stockPager.addEventListener('click', function(e){
      const btn = e.target && e.target.closest ? e.target.closest('button[data-page]') : null;
      if(!btn || btn.disabled) return;
      const page = Number(btn.getAttribute('data-page'));
      if(!page || page === state.stockPage) return;
      state.stockPage = page;
      if(state.model) renderStock(state.model);
    });
  }
  document.getElementById('startDate').addEventListener('change', applyCustomRange);
  document.getElementById('endDate').addEventListener('change', applyCustomRange);
  document.querySelectorAll('#dimTabs button').forEach(function(btn){
    btn.addEventListener('click', function(){
      const dim = btn.getAttribute('data-dim');
      if(state.dim === dim) return;
      state.dim = dim;
      state.periodIdx = 0;
      state.periods = (state.meta && state.meta.periods && state.meta.periods[dim]) || [];
      document.querySelectorAll('#dimTabs button').forEach(function(b){
        b.classList.toggle('active', b === btn);
      });
      syncDimControls();
      loadOverview();
    });
  });
  const productChartSortSel = document.getElementById('productChartSort');
  if(productChartSortSel){
    productChartSortSel.addEventListener('change', function(e){
      state.productChartSort = e.target.value || 'winRate';
      if(state.model) renderProductMetricCharts(state.model);
    });
  }
  const commFilterSel = document.getElementById('commProductFilter');
  if(commFilterSel){
    commFilterSel.addEventListener('change', function(e){
      state.commFilter = e.target.value || '';
      state.commPage = 1;
      if(state.model) renderCommodity(state.model);
    });
  }
  const stockFilterSel = document.getElementById('stockProductFilter');
  if(stockFilterSel){
    stockFilterSel.addEventListener('change', function(e){
      state.stockFilter = e.target.value || '';
      state.stockPage = 1;
      if(state.model) renderStock(state.model);
    });
  }
  const sortConfigs = {
    comm: {
      keyField: 'commSortKey', dirField: 'commSortDir', pageField: 'commPage',
      render: function(){ if(state.model) renderCommodity(state.model); }
    },
    stock: {
      keyField: 'stockSortKey', dirField: 'stockSortDir', pageField: 'stockPage',
      render: function(){ if(state.model) renderStock(state.model); }
    },
    productStats: {
      keyField: 'productStatsSortKey', dirField: 'productStatsSortDir',
      render: function(){ if(state.model) renderAttribution(state.model); }
    },
    expiry: {
      keyField: 'expirySortKey', dirField: 'expirySortDir',
      render: function(){ if(state.model) renderStock(state.model); }
    }
  };
  const bindSortableHeaders = function(tableId, tableKey){
    const table = document.getElementById(tableId);
    const cfg = sortConfigs[tableKey];
    if(!table || !cfg) return;
    table.querySelectorAll('thead th[data-sort-key]').forEach(function(th){
      const trigger = function(){
        const key = th.getAttribute('data-sort-key');
        if(state[cfg.keyField] === key){
          state[cfg.dirField] = state[cfg.dirField] === 'asc' ? 'desc' : 'asc';
        } else {
          state[cfg.keyField] = key;
          state[cfg.dirField] = defaultSortDir(tableKey, key);
        }
        if(cfg.pageField) state[cfg.pageField] = 1;
        cfg.render();
      };
      th.addEventListener('click', trigger);
      th.addEventListener('keydown', function(e){
        if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); trigger(); }
      });
    });
  };
  bindSortableHeaders('commTable', 'comm');
  bindSortableHeaders('stockTable', 'stock');
  bindSortableHeaders('productStatsTable', 'productStats');
  bindSortableHeaders('expiryTable', 'expiry');
  document.querySelectorAll('#sourceTabs button').forEach(function(btn){
    btn.addEventListener('click', function(){
      const source = btn.getAttribute('data-source');
      if(state.source === source) return;
      state.source = source;
      document.querySelectorAll('#sourceTabs button').forEach(function(b){
        b.classList.toggle('active', b === btn);
      });
      loadMetaAndData();
    });
  });
  document.querySelectorAll('.tab-btn').forEach(function(btn){
    btn.addEventListener('click', function(){
      const target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach(function(b){
        b.classList.toggle('active', b === btn);
      });
      document.querySelectorAll('.tab-pane').forEach(function(pane){
        pane.classList.toggle('active', pane.id === target);
      });
    });
  });
}

document.addEventListener('DOMContentLoaded', function(){
  bindEvents();
  checkLoginStatus();
});

})();

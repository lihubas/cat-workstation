/* ================= 猫猫任务工作站 - 渲染层 ================= */
/* 任务类型的计价规则。
   内部一律用固定 id（main / video / sku），标签和分值都可改：
   - 标签只是显示名，改了不影响历史任务（任务的 types 键存的是 id）
   - 分值改了立即生效：pts() 是实时查表，不做快照
   - unit 是计量单位，只用于界面提示 */
const CAT_DEFAULT = [
  { id: 'main',  label: '主图', pts: 80, unit: '张' },
  { id: 'video', label: '视频', pts: 50, unit: '个' },
  { id: 'sku',   label: 'sku',  pts: 5,  unit: '张' }
];
/* 早期版本直接把中文当键写进任务里，迁移时按这张表换回 id */
const CAT_LEGACY = { '主图': 'main', '视频': 'video', 'sku': 'sku' };

/* ---------- 类型配置的界面渲染 ---------- */
/* 记一笔任务：勾选框 + 数量框，标签和单价都来自当前配置 */
/* 胶囊排几列：按数量挑能整除的列数，避免最后一行只剩一颗。
   1~3 个各占一列；4 个两列（2×2）；6 个三列；其余两列。
   窄面板一律单列，否则 100px 一列装不下标签 + 数量。 */
function typePickerCols(n) {
  const w = document.documentElement.clientWidth || 0;
  if (w && w < 420) return 1;
  if (n <= 3) return Math.max(1, n);
  if (n % 3 === 0) return 3;
  return 2;
}

function renderTypePicker() {
  const box = $('typePicker');
  if (!box) return;
  /* 每个类型做成一颗胶囊：勾选 + 名称 + 数量 + 单位，勾上才亮起来。
     原来「label 和 input 平铺」时，未勾的那对看着像两个独立控件，很乱。 */
  box.innerHTML = catsCfg().map(c =>
    '<div class="tp-item" data-t="' + c.id + '">' +
      '<label class="tp-main" title="' + esc(c.label + ' · 每' + c.unit + ' ' + c.pts + ' 分') + '">' +
        '<input type="checkbox" class="tChk" data-t="' + c.id + '">' +
        '<span class="tp-name">' + esc(c.label) + '</span>' +
      '</label>' +
      '<span class="tp-qty">' +
        '<input type="number" min="1" value="1" class="tQty" data-q="' + c.id + '" disabled>' +
        '<span class="tp-unit">' + esc(c.unit) + '</span>' +
      '</span>' +
    '</div>'
  ).join('');
  /* 列数交给 CSS 的 auto-fit（JS 不再写死内联列数）：
     宽面板一行排得下 4 个，窄面板自动落到 3 个，不会一个类型占一整行 */
  syncTypeCards();
}

/* 勾选状态 → 胶囊高亮，四处（生成/勾选/回填/重置）都要同步 */
function syncTypeCards() {
  document.querySelectorAll('#typePicker .tp-item').forEach(it => {
    const c = it.querySelector('.tChk');
    it.classList.toggle('on', !!(c && c.checked));
  });
}

/* 列表上方的类型切片 */
function renderFpTypes() {
  const box = $('fpTypes');
  if (!box) return;
  box.innerHTML = '<button data-t="">全部</button>' +
    catsCfg().map(c => '<button data-t="' + c.id + '">' + esc(c.label) + '</button>').join('');
}

/* 设置里的类型编辑器：一行「标签 + 分值 + 单位」 */
function renderRateEditor() {
  const box = $('rateEditor');
  if (!box) return;
  box.innerHTML = catsCfg().map(c => rateRowHTML(c.id, c.label, c.pts, c.unit)).join('') +
    '<button id="rateAdd" class="rate-add" type="button">+ 添加类型</button>';
  updateRateHint();
}

/* 一行类型：标签 / 分值 / 单位 / 删除 */
function rateRowHTML(id, label, pts, unit) {
  return '<div class="rate-row" data-id="' + esc(id) + '">' +
    '<input class="rate-label" type="text" maxlength="8" value="' + esc(label) + '" placeholder="标签">' +
    '<input class="rate-pts" type="number" min="0" max="99999" step="1" value="' + pts + '" placeholder="分值">' +
    '<input class="rate-unit-in" type="text" maxlength="2" value="' + esc(unit) + '" placeholder="单位">' +
    '<button class="rate-del" type="button" title="删除这个类型">×</button>' +
    '</div>';
}

/* 实时说清「谁按什么算」以及改分值的后果 */
function updateRateHint() {
  const el = $('rateHint');
  if (!el) return;
  const rows = Array.from(document.querySelectorAll('#rateEditor .rate-row'));
  if (!rows.length) { el.textContent = ''; return; }
  const parts = rows.map(r => {
    const lb = (r.querySelector('.rate-label').value || '').trim() || '（未命名）';
    const v = parseInt(r.querySelector('.rate-pts').value, 10);
    const un = (r.querySelector('.rate-unit-in').value || '').trim() || '个';
    return lb + ' 每' + un + ' <b>' + (isFinite(v) ? Math.max(0, v) : 0) + '</b> 分';
  });
  el.innerHTML = parts.join('　·　') +
    '<br>记账、列表、统计、趋势、月度报告都按这里的数值算；改分值会让已记录的积分一起重算。';
}

function readRatesFromDom() {
  return Array.prototype.map.call(document.querySelectorAll('#rateEditor .rate-row'), r => {
    const id = r.dataset.id;
    const lb = (r.querySelector('.rate-label').value || '').trim();
    const pv = parseInt(r.querySelector('.rate-pts').value, 10);
    const un = (r.querySelector('.rate-unit-in').value || '').trim();
    return {
      id,
      label: lb.slice(0, 8) || '未命名',
      pts: isFinite(pv) ? Math.max(0, Math.min(99999, pv)) : 0,
      unit: un.slice(0, 2) || '个'
    };
  });
}

/* ==========================================================
   面板区块系统：折叠 / 拖动排序 / 隐藏
   ----------------------------------------------------------
   每个区块都有「一行可点的标题条」：
     · 点标题（或箭头）= 收起 / 展开，状态存 settings.fold
     · 收起后标题条右边会补一句摘要（收起也看得到关键数字）
     · 顶栏「布局」按钮进入编辑态：拖动排序、↑↓ 微调、眼睛隐藏
   顺序存 settings.blockOrder，显隐沿用 settings.hide（与设置里的开关同一份数据）。
   内容自适应：区块外框统一由 #blocks 的 flex + gap 管，内部 section 的
   margin 一律清零，收起/重排后间距恒定，不会越收越空或越排越挤。
   ========================================================== */
/* 一屏只放「看进度 / 记任务 / 交任务」三件事：
   overview = 三个主卡 + 目标进度合成一块；add = 一行输入；list = 占满剩下的高度自己滚。
   指标带和趋势卡平时不占位，点「更多数据」才出来，所以才叫"小部件"。 */
const BLOCKS = [
  { k: 'overview', t: '本月概览',   ico: 'ri-bar-chart-box-line', sel: '.stats.main', also: ['#goalCard'], noHead: 1 },
  { k: 'insight',  t: '关键指标',   ico: 'ri-dashboard-3-line',   sel: '#insightBar' },
  { k: 'trend',    t: '趋势与构成', ico: 'ri-line-chart-line',    sel: '#trendCard', self: 1 },
  { k: 'add',      t: '记一笔任务', ico: 'ri-add-circle-line',    sel: '#addCard', noHead: 1 },
  { k: 'list',     t: '任务列表',   ico: 'ri-list-check-2',       sel: '#listCard', noHead: 1 }
];
/* 这两块平时收在「更多数据」后面，不占一屏的位置 */
const MORE_KEYS = ['insight', 'trend'];
const BLOCK_KEYS = BLOCKS.map(b => b.k);
const BLOCK_KEY_SET = BLOCK_KEYS.reduce((o, k) => (o[k] = 1, o), {});
const _bmap = {};

/* ---------- 显示开关 ---------- */
const HIDE_ITEMS = [
  { k: 'overview', t: '本月概览',     d: '三个主卡 + 环形进度 / 差额 / 实际与时间双轨条' },
  { k: 'insight',  t: '关键指标',     d: '需日均、单量、预计、额度、环比、节奏差' },
  { k: 'trend',    t: '趋势与构成',   d: '累计曲线、类型占比、按负责人' },
  { k: 'add',      t: '记一笔任务',   d: '新建 / 编辑任务表单' },
  { k: 'list',     t: '任务列表',     d: '待提交检查栏、搜索筛选、任务卡片' },
  { k: 'countdown', t: '距月底倒计时', d: '标题栏右侧的剩余天数（窄窗口自动收起，目标卡里仍有「剩 N 个工作日」）' },
  { k: 'offwork',  t: '下班倒计时',   d: '标题栏的下班剩余时间' },
  { k: 'artBtn',   t: '作图按钮',     d: '底部工具条的「作图」' },
  { k: 'reportBtn', t: '月报与导出',   d: '底部工具条的「月报」和导出按钮' }
];
/* 只有「细项」走选择器；6 个区块的显隐由 applyVisibility 里的块级逻辑统一处理，
   这样隐藏的是整块（连标题条一起消失），不会留下一根空标题。 */
const HIDE_SEL = {
  countdown: '#countdown',
  offwork: '#offWorkChip',
  artBtn: '#artBtn',
  reportBtn: '#reportBtn, #excelBtn'
};
function isHidden(k) { return !!(S.settings.hide && S.settings.hide[k]); }

function blockEl(k) { const b = _bmap[k]; return b ? b.el : null; }

/* 按配置显隐。display 置空让元素回到自身默认值，不要写死 block */
function applyVisibility() {
  Object.keys(HIDE_SEL).forEach(k => {
    const off = isHidden(k);
    document.querySelectorAll(HIDE_SEL[k]).forEach(el => {
      el.style.display = off ? 'none' : '';
    });
  });
  BLOCKS.forEach(b => {
    const el = blockEl(b.k);
    if (!el) return;
    const hidden = isHidden(b.k) || (MORE_KEYS.indexOf(b.k) >= 0 && !isMoreOpen());
    el.style.display = hidden ? 'none' : '';
  });
  /* 待提交清单跟着目标卡走：目标卡关掉了就退回列表卡片顶部 */
  syncPendingPlacement();
  /* 编辑态下隐藏的块要显示成虚壳，否则用户没法把它找回来 */
  if (typeof arranging !== 'undefined' && arranging) syncArrangeHint();
}

/* ---------- 折叠状态 ---------- */
function isFolded(k) { return !!(S.settings.fold && S.settings.fold[k]); }

function applyFold(k) {
  const b = _bmap[k];
  if (!b || !b.el) return;
  const on = isFolded(k);
  b.el.classList.toggle('fold', on);
  if (b.self) {
    const body = $('trendBody'), arw = $('tcArw');
    if (body) body.style.display = on ? 'none' : '';
    if (arw) arw.style.transform = on ? 'rotate(-90deg)' : '';
  }
}

function toggleFold(k) {
  S.settings.fold = S.settings.fold || {};
  S.settings.fold[k] = !isFolded(k);
  applyFold(k);
  if (!isFolded(k) && k === 'trend') {          // 展开时补画一次（收起量不到尺寸）
    const mtasks = S.tasks.filter(t => taskMonth(t) === monthKey());
    const goal = parseInt(S.settings.monthGoal, 10) || 0;
    const scope = S.settings.scoreScope === 'all' ? 'all' : 'effective';
    const cur = scope === 'all'
      ? mtasks.reduce((a, t) => a + pts(t), 0)
      : mtasks.filter(t => t.submitted).reduce((a, t) => a + pts(t), 0);
    renderTrendCard(goal, mtasks, cur);
  }
  updateBlockSums();
  persist();
}

/* ---------- 顺序 ---------- */
function blockOrder() {
  const saved = Array.isArray(S.settings.blockOrder) ? S.settings.blockOrder : [];
  const out = [], seen = {};
  saved.forEach(k => {
    if (BLOCK_KEY_SET[k] && !seen[k]) { seen[k] = 1; out.push(k); }
  });
  BLOCK_KEYS.forEach(k => { if (!seen[k]) out.push(k); });
  return out;
}
function applyBlockOrder() {
  const host = $('blocks');
  if (!host) return;
  blockOrder().forEach(k => {
    const el = blockEl(k);
    if (el && el.parentNode === host) host.appendChild(el);
  });
}
function moveBlock(k, dir) {
  const order = blockOrder();
  const i = order.indexOf(k), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  order.splice(j, 0, order.splice(i, 1)[0]);
  S.settings.blockOrder = order;
  applyBlockOrder();
  syncArrangeHint();
  persist();
}

/* ---------- 收起时的摘要 ---------- */
function updateBlockSums() {
  const txt = (id) => { const e = $(id); return e ? e.textContent.trim() : ''; };
  const sum = {
    overview: txt('stTasks') + ' 项 · ' + ((parseInt(txt('stPending'), 10) || 0) +
              (parseInt(txt('stDone'), 10) || 0)) + ' 分',
    goal: (txt('gcPct') || '—') + ' · 差 ' + (txt('gcLeft') || '—') + ' 分',
    insight: '需日均 ' + (txt('fcNeed') || '—'),
    add: '点开填写',
    list: ($('taskList') ? $('taskList').children.length : 0) + ' 条'
  };
  BLOCKS.forEach(b => {
    if (b.self) {
      const tip = $('tcHint');
      const t = $('trendHead') && $('trendHead').querySelector('.blk-sum');
      if (t && tip) t.textContent = tip.textContent;
      return;
    }
    const e = blockEl(b.k);
    const t = e && e.querySelector('.blk-sum');
    if (t) t.textContent = sum[b.k] || '';
  });
}

/* ---------- 初始化：包外框 + 加标题条 ---------- */
function initBlocks() {
  const host = $('blocks');
  if (!host) return;
  BLOCKS.forEach(b => {
    const sec = host.querySelector(b.sel);
    if (!sec) return;
    let wrap = sec;
    if (b.self) {
      sec.classList.add('blk', 'blk-self');
      sec.dataset.k = b.k;
      const th = sec.querySelector('.tc-head');
      if (th && !th.querySelector('.blk-tools')) {
        const tools = document.createElement('span');
        tools.className = 'blk-tools';
        tools.innerHTML = blockToolsHTML();
        th.appendChild(tools);
      }
    } else if (b.noHead) {
      /* 不需要标题条的块（概览 / 记一笔 / 任务列表）：编辑态把工具按钮浮在右上角 */
      wrap = document.createElement('div');
      wrap.className = 'blk blk-plain';
      wrap.dataset.k = b.k;
      const tools = document.createElement('span');
      tools.className = 'blk-tools blk-tools-float';
      tools.innerHTML = blockToolsHTML();
      const body = document.createElement('div');
      body.className = 'blk-body';
      host.insertBefore(wrap, sec);
      wrap.appendChild(tools);
      wrap.appendChild(body);
      body.appendChild(sec);
      (b.also || []).forEach(sel => {
        const extra = host.querySelector(sel);
        if (extra) body.appendChild(extra);
      });
    } else {
      wrap = document.createElement('div');
      wrap.className = 'blk';
      wrap.dataset.k = b.k;
      const head = document.createElement('div');
      head.className = 'blk-head no-drag';
      head.setAttribute('role', 'button');
      head.setAttribute('tabindex', '0');
      head.setAttribute('aria-expanded', 'true');
      head.innerHTML =
        '<i class="ri-arrow-down-s-line blk-arw" aria-hidden="true"></i>' +
        '<i class="' + b.ico + ' blk-ico" aria-hidden="true"></i>' +
        '<span class="blk-t">' + b.t + '</span>' +
        '<span class="blk-sum"></span>' +
        '<span class="blk-tools">' + blockToolsHTML() + '</span>';
      const body = document.createElement('div');
      body.className = 'blk-body';
      host.insertBefore(wrap, sec);
      wrap.appendChild(head);
      wrap.appendChild(body);
      body.appendChild(sec);
    }
    b.el = wrap;
    _bmap[b.k] = b;
  });
  blkEventsBound(host);
  applyBlockOrder();
  BLOCKS.forEach(b => applyFold(b.k));
  syncArrangeHint();
}

/* 编辑态才出现的三个小按钮 */
function blockToolsHTML() {
  return '<button type="button" class="blk-tool" data-move="-1" title="上移" aria-label="上移">' +
      '<i class="ri-arrow-up-s-line" aria-hidden="true"></i></button>' +
    '<button type="button" class="blk-tool" data-move="1" title="下移" aria-label="下移">' +
      '<i class="ri-arrow-down-s-line" aria-hidden="true"></i></button>' +
    '<button type="button" class="blk-tool blk-eye" data-eye="1" title="从面板隐藏" aria-label="从面板隐藏">' +
      '<i class="ri-eye-off-line" aria-hidden="true"></i></button>';
}

/* 区块上的事件：点标题折叠 / 工具按钮 / 拖动排序（一次绑定，委托到 #blocks） */
let _blkBound = false, _dragK = null;
function blkEventsBound(host) {
  if (_blkBound) return;
  _blkBound = true;

  host.addEventListener('click', e => {
    const blk = e.target.closest('.blk');
    if (!blk) return;
    const k = blk.dataset.k;
    const tool = e.target.closest('.blk-tool');
    if (tool) {
      e.stopPropagation();
      const mv = tool.dataset.move;
      if (mv) moveBlock(k, parseInt(mv, 10));
      /* 切换而不是单向隐藏：已经是隐藏状态就恢复，否则隐藏 */
      else if (tool.dataset.eye) setBlockShown(k, isHidden(k));
      return;
    }
    if (e.target.closest('.blk-head') || e.target.closest('.tc-head')) toggleFold(k);
  });

  host.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const head = e.target.closest('.blk-head');
    if (!head) return;
    e.preventDefault();
    toggleFold(head.parentNode.dataset.k);
  });

  /* 拖动排序：编辑态下三里只改位置，松手时把 DOM 顺序存下来 */
  host.addEventListener('dragstart', e => {
    if (!arranging) return;
    const blk = e.target.closest('.blk');
    if (!blk) return;
    _dragK = blk.dataset.k;
    blk.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', _dragK); e.dataTransfer.effectAllowed = 'move'; } catch (_) {}
  });
  host.addEventListener('dragover', e => {
    if (!arranging || !_dragK) return;
    const over = e.target.closest('.blk');
    if (!over || over.dataset.k === _dragK) return;
    e.preventDefault();
    const r = over.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    const dragged = blockEl(_dragK);
    if (!dragged) return;
    host.insertBefore(dragged, after ? over.nextSibling : over);
  });
  host.addEventListener('drop', e => { if (arranging) e.preventDefault(); });
  host.addEventListener('dragend', () => {
    if (!_dragK) return;
    const el = blockEl(_dragK);
    if (el) el.classList.remove('dragging');
    _dragK = null;
    if (!arranging) return;
    S.settings.blockOrder = [].map.call($('blocks').children, c => c.dataset.k).filter(Boolean);
    syncArrangeHint();
    persist();
  });
}

/* ---------- 编辑态：拖动排序 / 微调 / 隐藏 ---------- */
let arranging = false;

/* 底部那条只在编辑态出现的提示条 */
function ensureArrangeBar() {
  let bar = $('arrangeBar');
  if (bar) return bar;
  const panel = document.querySelector('.panel');
  if (!panel) return null;
  bar = document.createElement('div');
  bar.id = 'arrangeBar';
  bar.className = 'arrange-bar no-drag';
  bar.innerHTML =
    '<span class="ab-hint">' + ri('dragMove') + '拖动排序 · ↑↓ 微调 · ' + ri('eyeOff') + '显示 / 隐藏</span>' +
    '<button type="button" id="abReset" class="ab-btn">恢复默认</button>' +
    '<button type="button" id="abDone" class="ab-done">完成</button>';
  panel.appendChild(bar);
  $('abDone').addEventListener('click', () => setArranging(false));
  $('abReset').addEventListener('click', () => {
    S.settings.blockOrder = [];
    S.settings.hide = S.settings.hide || {};
    BLOCK_KEYS.forEach(k => { delete S.settings.hide[k]; });
    S.settings.fold = {};
    applyBlockOrder();
    BLOCKS.forEach(b => applyFold(b.k));
    applyVisibility();
    renderHideEditor();
    syncArrangeHint();
    persist();
    toast('已恢复默认顺序与展开状态');
  });
  return bar;
}

function setArranging(on) {
  arranging = !!on;
  document.body.classList.toggle('arranging', arranging);
  const btn = $('arrangeBtn');
  if (btn) {
    btn.classList.toggle('on', arranging);
    btn.title = arranging ? '退出编辑面板' : '编辑面板：拖动排序、折叠、隐藏';
  }
  const bar = ensureArrangeBar();
  if (bar) bar.classList.toggle('show', arranging);
  BLOCKS.forEach(b => {
    const el = blockEl(b.k);
    if (el) {
      el.setAttribute('draggable', arranging ? 'true' : 'false');
      el.classList.toggle('off', arranging && isHidden(b.k));
    }
  });
  syncArrangeHint();
  /* 退出编辑态：把编辑时临时显示出来的「已隐藏块」重新收走，
     顺序/折叠/显隐都是即时存的，这里只需要落一次盘 */
  if (!arranging) {
    applyVisibility();
    persist();
  }
}

/* 被隐藏的块在编辑态要看得见（否则没法恢复）：显示成一条虚线空壳 */
function syncArrangeHint() {
  BLOCKS.forEach(b => {
    const el = blockEl(b.k);
    if (!el) return;
    if (arranging) {
      /* 编辑态把所有块都摊出来（包括平时被隐藏 / 收在「更多数据」里的），
         灰掉但看得见，才找得回来 */
      const off = isHidden(b.k) || (MORE_KEYS.indexOf(b.k) >= 0 && !isMoreOpen());
      el.classList.toggle('off', off);
      el.style.display = '';
    } else {
      el.classList.remove('off');
    }
    /* 眼睛按钮要反映当前状态：亮着 = 这块已隐藏，点一下能恢复 */
    const eye = el.querySelector('.blk-tool[data-eye]');
    if (eye) {
      const off = isHidden(b.k);
      eye.classList.toggle('is-off', off);
      const txt = off ? '恢复到面板' : '从面板隐藏';
      eye.title = txt;
      eye.setAttribute('aria-label', txt);
      eye.innerHTML = '<i class="' + (off ? 'ri-eye-line' : 'ri-eye-off-line') + '" aria-hidden="true"></i>';
    }
  });
}

/* ---------- 「更多数据」：指标带 + 趋势卡平时不占位 ---------- */
function isMoreOpen() { return !!(S.settings && S.settings.moreOpen); }
function syncMoreUI() {
  const on = isMoreOpen();
  document.body.classList.toggle('more-open', on);
  const btn = $('moreDataBtn');
  if (btn) {
    btn.classList.toggle('on', on);
    btn.innerHTML = on
      ? '<i class="ri-arrow-up-s-line" aria-hidden="true"></i>收起数据'
      : '<i class="ri-arrow-down-s-line" aria-hidden="true"></i>更多数据 · 指标 / 趋势';
  }
  applyVisibility();
}
function toggleMore() {
  S.settings.moreOpen = !isMoreOpen();
  if (S.settings.moreOpen) {
    /* 展开时先把两块恢复成展开态，否则出来的是两条胶囊 */
    S.settings.fold = S.settings.fold || {};
    delete S.settings.fold.insight;
    delete S.settings.fold.trend;
    applyFold('insight');
    applyFold('trend');
  }
  syncMoreUI();
  updateBlockSums();
  persist();
}

/* ---------- 搜索框平时收起，点放大镜才展开 ---------- */
function toggleSearch() {
  const row = $('searchRow'), btn = $('searchToggle');
  if (!row) return;
  const open = row.style.display === 'none';
  row.style.display = open ? '' : 'none';
  if (btn) btn.classList.toggle('on', open);
  if (open) {
    $('searchInput').focus();
  } else if (searchKw) {
    searchKw = '';
    $('searchInput').value = '';
    render();
  }
}

/* ---------- 记一笔：默认只留「任务名 + 类型」，负责人/截止/文件收起来 ---------- */
function toggleAddMore(force) {
  const card = $('addCard'), btn = $('moreOptBtn');
  if (!card || !btn) return;
  const on = (force === undefined) ? !card.classList.contains('opt-open') : !!force;
  card.classList.toggle('opt-open', on);
  btn.classList.toggle('open', on);
  btn.innerHTML = on
    ? '<i class="ri-subtract-line" aria-hidden="true"></i>收起选项'
    : '<i class="ri-add-line" aria-hidden="true"></i>更多选项 · 负责人 / 截止 / 文件';
}

/* 单块显隐（眼睛按钮）：直接写 settings.hide，和设置里的开关是同一份数据 */
function setBlockShown(k, on) {
  S.settings.hide = S.settings.hide || {};
  if (on) delete S.settings.hide[k];
  else S.settings.hide[k] = true;
  applyVisibility();
  renderHideEditor();
  syncArrangeHint();
  persist();
}

function renderHideEditor() {
  const box = $('hideEditor');
  if (!box) return;
  box.innerHTML = HIDE_ITEMS.map(it => {
    const shown = !isHidden(it.k);
    return '<div class="st-row">' +
      '<div class="st-info"><div class="st-t">' + esc(it.t) + '</div>' +
        '<div class="st-d">' + esc(it.d) + '</div></div>' +
      '<div class="st-ctl"><label class="switch-row">' +
        '<input type="checkbox" class="hide-chk" data-k="' + it.k + '"' + (shown ? ' checked' : '') + '>' +
        '<span class="switch"></span>' +
        '<span class="switch-txt">' + (shown ? '显示' : '隐藏') + '</span>' +
      '</label></div>' +
    '</div>';
  }).join('');
}

/* 配置变了：刷新所有依赖它的界面 */
function refreshTypeUi() {
  _catsKey = '';
  renderTypePicker();
  renderFpTypes();
  renderRateEditor();
}

let _catsCache = null, _catsKey = '';
/* 当前生效的类型配置：永远返回 3 项，字段缺失/脏值一律退回默认 */
function catsCfg() {
  const raw = (S.settings && Array.isArray(S.settings.cats) && S.settings.cats.length) ? S.settings.cats : null;
  const key = JSON.stringify(raw || '');
  if (_catsKey === key && _catsCache) return _catsCache;
  const src = raw || CAT_DEFAULT;
  const out = src.filter(c => c && c.id).map(c => {
    const lb = String(c.label || '').trim();
    const pv = Number(c.pts);
    const un = String(c.unit || '').trim();
    /* 老配置里没有 unit 字段：按 id 回落到默认单位（主图=张），否则会一律变成「个」 */
    const def = CAT_DEFAULT.find(d => d.id === c.id);
    return {
      id: String(c.id),
      label: (lb || '未命名').slice(0, 8),
      pts: isFinite(pv) ? Math.max(0, Math.round(pv)) : 0,
      unit: (un || (def ? def.unit : '个')).slice(0, 2)
    };
  });
  _catsCache = out.length ? out : CAT_DEFAULT.map(d => ({ id: d.id, label: d.label, pts: d.pts, unit: d.unit }));
  _catsKey = key;
  return _catsCache;
}
function catById(id) {
  const want = CAT_LEGACY[id] || id;
  const arr = catsCfg();
  for (let i = 0; i < arr.length; i++) if (arr[i].id === want) return arr[i];
  return null;
}
function catPts(id) { const c = catById(id); return c ? c.pts : 0; }
function catLabel(id) { const c = catById(id); return c ? c.label : String(id); }

/* 把历史任务里的中文键换成 id。改数据前先让主进程静默备份一份。 */
async function migrateCats() {
  if (!S.settings) S.settings = {};
  let dirty = false;
  if (!Array.isArray(S.settings.cats) || !S.settings.cats.length) {
    S.settings.cats = CAT_DEFAULT.map(c => ({ id: c.id, label: c.label, pts: c.pts }));
    dirty = true;
  }
  let changed = 0;
  (S.tasks || []).forEach(t => {
    if (t.types && typeof t.types === 'object') {
      const nt = {};
      let hit = false;
      Object.keys(t.types).forEach(k => {
        const id = CAT_LEGACY[k] || k;
        if (id !== k) hit = true;
        nt[id] = (nt[id] || 0) + (t.types[k] || 0);
      });
      if (hit) { t.types = nt; changed++; }
    }
    if (t.type) {
      const id = CAT_LEGACY[t.type] || t.type;
      if (id !== t.type) { t.type = id; changed++; }
    }
  });
  if (changed) {
    if (isDesktop && window.api && window.api.autoBackup) {
      try { await window.api.autoBackup(); } catch (e) {}
    }
    dirty = true;
  }
  if (dirty) { _catsKey = ''; persist(); }
  return changed;
}

const isDesktop = !!(window.api && window.api.isDesktop);

let S = { settings: { owner: '我', pos: null }, tasks: [] };
let expanded = !isDesktop; // 浏览器预览时默认展开
let filter = 'month';   // 默认看本月全部：待提交在上、已提交在下，提交后卡片下沉而不是凭空消失
let lastIgnore = null;
/* 任务列表搜索 + 筛选状态 */
let searchKw = '', fType = '', fOwner = '', fPts = '';
let filterPanelOpen = false;
let editingId = null; // 正在编辑的任务 id（null 表示新建模式）

const $ = (id) => document.getElementById(id);

/* ---------- 统一图标：Remix Icon v4.5.0（本地 assets/icons，无 emoji） ----------
   功能性图标一律用 <i class="ri-xxx">；纯文本场景（toast / 气泡 / chip）用 setIconText。
   图标名集中在此表，日后换图标库只改这一处。 */
const ICON = {
  time: 'ri-time-line', alarm: 'ri-alarm-line', timer: 'ri-timer-line',
  check: 'ri-check-line', checkCircle: 'ri-checkbox-circle-line',
  edit: 'ri-pencil-line', folder: 'ri-folder-open-line',
  undo: 'ri-arrow-go-back-line', inbox: 'ri-inbox-line',
  warn: 'ri-error-warning-line', filterOff: 'ri-filter-off-line',
  calendar: 'ri-calendar-line',
  arrowDown: 'ri-arrow-down-s-line',
  dragMove: 'ri-drag-move-2-line', eyeOff: 'ri-eye-off-line',
  download: 'ri-download-2-line', heart: 'ri-heart-3-fill',
  cake: 'ri-cake-3-line', camera: 'ri-camera-line',
  globe: 'ri-global-line',
  celebrate: 'ri-emotion-happy-line', zzz: 'ri-zzz-line', sun: 'ri-sun-line',
  /* 天气（wmoInfo 用键名，避免把 class 名散落到映射表里） */
  wSun: 'ri-sun-line', wPartly: 'ri-sun-cloudy-line', wCloudy: 'ri-cloudy-line',
  wCloud: 'ri-cloud-line', wFog: 'ri-foggy-line', wDrizzle: 'ri-drizzle-line',
  wRain: 'ri-rainy-line', wSnow: 'ri-snowy-line', wShower: 'ri-showers-line',
  wThunder: 'ri-thunderstorms-line', wUnknown: 'ri-temp-hot-line'
};
function iconClass(name) { return ICON[name] || name; }
/* HTML 字符串拼接场景（任务卡、报告、AI 卡片）用这个 */
function ri(name) { return '<i class="' + iconClass(name) + '" aria-hidden="true"></i>'; }
function iconNode(name) {
  const i = document.createElement('i');
  i.className = iconClass(name);
  i.setAttribute('aria-hidden', 'true');
  return i;
}
/* textContent 场景：图标 + 文字，用 DOM 节点而非 innerHTML，无注入风险 */
function setIconText(el, name, text) {
  if (!el) return;
  el.textContent = '';
  if (name) el.appendChild(iconNode(name));
  el.appendChild(document.createTextNode(text));
}

/* ---------- 工具 ---------- */
function pad(n) { return String(n).padStart(2, '0'); }
function nowStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function monthKey(d = new Date()) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }

/* 任务算哪个月的量：
   已提交的按【提交时间】算，未提交的按【创建时间】算。

   这样 11 月末记、12 月才交的任务，会记到 12 月——按「完成月」结算，
   而不是按「记录月」。否则 12 月的目标进度永远等不到这笔分，
   用户会以为白干了。
   未提交的先留在创建月，免得旧月份的遗留污染本月目标。 */
function taskMonth(t) {
  if (t && t.submitted) {
    const s = String(t.submittedAt || '');
    if (s.length >= 7) return s.slice(0, 7);
  }
  return String((t && t.createdAt) || '').slice(0, 7);
}
/* "2026-11" → "11月"，只用于标注，不参与计算 */
function monthLabel(key) {
  const p = String(key || '').split('-');
  const n = parseInt(p[1], 10);
  return isFinite(n) ? n + '月' : '';
}
function daysLeft() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate() - n.getDate();
}
/* ================= 工作日引擎：把月目标摊到「工作日」而不是自然日 =================
   判定优先级（从高到低，互相不冲突时才轮到下一级）：
     1) 调休上班日（makeup 命中）→ 一律算工作日，用来覆盖「周末要上班」
     2) 节假日 / 额外休息日（holidays 命中）→ 一律算休息，用来覆盖「周中放假」
     3) 星期规则（days 里包含该星期）→ 工作日
     4) 其余 → 休息日
   分配口径：
     even  均摊：每日额度 = 本月目标 ÷ 本月工作日总数（与已过多少天无关，整月恒定）
     fixed 固定：每日额度 = 用户自己填的分值
   累积口径：今日应累计 = 每日额度 × 已过工作日数；节奏差 = 应累计 − 实际（正数=落后）
   边界：目标缺失 / 工作日为 0 / 固定值非法 / 剩余工作日为 0，一律返回 null 而不是除零。 */
const WD_LABEL = ['一', '二', '三', '四', '五', '六', '日'];
const WD_DEFAULT = { days: [1, 2, 3, 4, 5], holidays: '', makeup: '', mode: 'even', fixed: 100 };
const WD_MAX_RANGE = 400; // 单条区间上限（天），防止误填把循环拖死

function wdYmd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
/* ISO 星期：周一=1 … 周日=7（JS 原生 getDay() 里周日是 0，这里转过来避免天天写 +1 取模） */
function wdIsoDow(d) { const w = d.getDay(); return w === 0 ? 7 : w; }

/* 严格解析 YYYY-MM-DD：构造后回读三段校验，能拦住 2026-02-30 / 2026-11-31 这类"溢出"日期 */
function wdParseDay(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], da = +m[3];
  if (y < 1970 || y > 2999) return null;
  const d = new Date(y, mo - 1, da);
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

/* 解析一组日期：支持单日 2026-10-01、区间 2026-10-01~2026-10-07；
   分隔符兼容空格 / 逗号 / 顿号 / 分号 / 换行。非法项进 bad 数组，不静默丢弃。 */
function wdParseSet(text) {
  const set = new Set(), bad = [];
  const parts = String(text || '').split(/[\s,，、;；]+/).filter(Boolean);
  for (const raw of parts) {
    const seg = raw.split(/[~～]/);
    if (seg.length === 1) {
      const d = wdParseDay(seg[0]);
      if (d) set.add(wdYmd(d)); else bad.push(raw);
      continue;
    }
    if (seg.length !== 2) { bad.push(raw); continue; }
    let a = wdParseDay(seg[0]), b = wdParseDay(seg[1]);
    if (!a || !b) { bad.push(raw); continue; }
    if (a > b) { const t = a; a = b; b = t; }               // 起止写反了自动交换，不报错
    const span = Math.round((b - a) / 86400000) + 1;
    if (span > WD_MAX_RANGE) { bad.push(raw); continue; }   // 超长区间直接拒绝，防卡顿
    for (let i = 0; i < span; i++) {
      set.add(wdYmd(new Date(a.getFullYear(), a.getMonth(), a.getDate() + i)));
    }
  }
  return { set, bad };
}

/* 把原始设置规整成引擎能干活的配置；任何字段缺失/脏值都退回安全默认，绝不抛错 */
function wdCfgFrom(raw) {
  const src = (raw && typeof raw === 'object') ? raw : WD_DEFAULT;
  let days = Array.isArray(src.days)
    ? src.days.map(Number).filter(n => n >= 1 && n <= 7)
    : WD_DEFAULT.days.slice();
  days = Array.from(new Set(days)).sort((a, b) => a - b);
  const hol = wdParseSet(src.holidays);
  const mk = wdParseSet(src.makeup);
  return {
    days,
    holiday: hol.set, holidayBad: hol.bad,
    makeup: mk.set, makeupBad: mk.bad,
    mode: src.mode === 'fixed' ? 'fixed' : 'even',
    fixed: Math.max(0, Math.round(Number(src.fixed) || 0))
  };
}
function wdConfig() { return wdCfgFrom(S.settings.workday); }

function wdIsWorkday(d, cfg) {
  const k = wdYmd(d);
  if (cfg.makeup.has(k)) return true;          // 调休最优先：明确说了要上班
  if (cfg.holiday.has(k)) return false;        // 其次节假日：明确说了放假
  return cfg.days.indexOf(wdIsoDow(d)) >= 0;   // 最后看星期
}

/* 统计某月的工作日：all 总数、passed 已过（不含今天）、left 剩余（含今天） */
function wdMonth(ref, cfg) {
  const y = ref.getFullYear(), mo = ref.getMonth();
  const last = new Date(y, mo + 1, 0).getDate();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let all = 0, passed = 0, left = 0;
  for (let i = 1; i <= last; i++) {
    const d = new Date(y, mo, i);
    if (!wdIsWorkday(d, cfg)) continue;
    all++;
    if (d < today) passed++; else left++;   // 今天还没过完，算作"剩余"，符合"还剩几天"的直觉
  }
  return { all, passed, left, last };
}

/* 本月累计积分（含待提交）：必须和 render() 里的 curPts 同口径，
   否则面板显示"超 185"、设置里却写"已入账 1260"，同屏两套账最误导人 */
function monthPtsTotal() {
  const m = monthKey();
  return S.tasks
    .filter(t => taskMonth(t) === m)
    .reduce((a, t) => a + pts(t), 0);
}

/* 汇总出面板要用的全部派生值；算不出来的用 null + reason 标记，由 UI 决定怎么显示 */
function wdPlan(goal, curPts) {
  const cfg = wdConfig();
  const wd = wdMonth(new Date(), cfg);
  const out = { cfg, wd, perDay: null, expect: null, debt: null, leftNeed: null, forecast: null, cap: null, reason: '' };
  if (!(goal > 0)) { out.reason = 'no-goal'; return out; }
  if (wd.all <= 0) { out.reason = 'no-workday'; return out; }
  if (cfg.mode === 'fixed') {
    if (cfg.fixed <= 0) { out.reason = 'bad-fixed'; return out; }
    out.perDay = cfg.fixed;
  } else {
    out.perDay = goal / wd.all;                        // 均摊
  }
  out.expect = Math.round(out.perDay * wd.passed);     // 累积：到今天为止"应该"拿到多少
  out.debt = Math.round(out.expect - curPts);          // >0 落后，≤0 达标
  out.cap = Math.round(out.perDay * wd.all);           // 按当前额度整月理论上限
  out.forecast = Math.round(curPts + out.perDay * wd.left);
  const need = Math.max(0, goal - curPts);
  out.leftNeed = wd.left > 0 ? Math.ceil(need / wd.left) : null;  // 向上取整，落到可执行的分值
  return out;
}

/* 面板「对比 + 节奏」行的右两格：每日额度 / 节奏差 */
function renderTempo(goal, curPts) {
  const per = $('stPerDay'), db = $('stDebt');
  const p = wdPlan(goal, curPts);
  if (!per || !db) return p;
  const wd = p.wd;

  if (p.perDay == null) {
    per.textContent = '—';
    per.title = p.reason === 'no-goal' ? '先设本月目标，才能均摊到每天'
      : p.reason === 'no-workday' ? '本月一个工作日都没有：请检查工作日 / 节假日设置'
      : '每日固定得分被设成 0 了，请到设置里改';
  } else {
    per.textContent = Math.round(p.perDay);
    per.title = '每日额度 = ' + (p.cfg.mode === 'fixed'
      ? '固定 ' + p.cfg.fixed + ' 分'
      : '目标 ' + goal + ' ÷ ' + wd.all + ' 个工作日') +
      '\n本月共 ' + wd.all + ' 个工作日（已过 ' + wd.passed + '，剩 ' + wd.left + '）' +
      '\n按此额度月底预计 ' + p.forecast + ' 分' +
      (p.leftNeed != null ? '\n剩余 ' + wd.left + ' 个工作日，每天还需 ' + p.leftNeed + ' 分' : '') +
      '\n（点击这里修改工作日与分配方式）';
  }

  db.className = '';
  if (p.debt == null) {
    db.textContent = '—';
    db.title = '缺少目标或工作日，算不出节奏差';
  } else if (p.wd.passed === 0) {
    /* 一个工作日都还没过完时，expect=0，debt 会变成"超全部得分"这种荒唐数，直接不显示 */
    db.textContent = '未开始';
    db.title = '本月还没有过完任何一个工作日，节奏差从第一个工作日结束后开始累计';
  } else if (p.debt > 0) {
    db.textContent = '欠 ' + p.debt;
    db.className = 'tone-bad';
    db.title = '到今天应累计 ' + p.expect + ' 分，实际 ' + curPts + ' 分，落后 ' + p.debt + ' 分';
  } else {
    db.textContent = p.debt === 0 ? '持平' : '超 ' + Math.abs(p.debt);
    db.className = 'tone-good';
    db.title = '到今天应累计 ' + p.expect + ' 分，实际 ' + curPts + ' 分，' +
      (p.debt === 0 ? '刚好打平' : '超前 ' + Math.abs(p.debt) + ' 分');
  }
  return p;
}

/* ---------- 工作台名称：可自定义，顶部栏与窗口标题同步 ---------- */
const WS_NAME_DEFAULT = '小鸭任务工作站';
const WS_NAME_MAX = 16;

function wsNameOf() {
  const v = (S.settings && S.settings.wsName) || '';
  return String(v).trim() || WS_NAME_DEFAULT;
}
/* 把名字写到顶部栏和 window 标题上 */
function applyWsName() {
  const n = wsNameOf();
  const t = $('wsTitle');
  if (t) { t.textContent = n; t.title = n + '（在设置里改名）'; }
  if (document.title !== n) document.title = n;
}
/* 校验：空 → 用默认名（不算错，给个提示）；超长 → 拦下来 */
function checkWsName(raw) {
  const v = String(raw || '').trim();
  if (!v) return { ok: true, empty: true, msg: '名称为空，将使用默认名「' + WS_NAME_DEFAULT + '」' };
  if (v.length > WS_NAME_MAX) {
    return { ok: false, msg: '最多 ' + WS_NAME_MAX + ' 个字，现在多了 ' + (v.length - WS_NAME_MAX) + ' 个' };
  }
  return { ok: true, msg: '' };
}
function updateWsNameHint() {
  const inp = $('setWsName'), hint = $('setWsNameHint');
  if (!inp || !hint) return;
  const v = inp.value.trim();
  const bad = v.length > WS_NAME_MAX;
  hint.classList.toggle('bad', bad);
  if (!v) hint.textContent = '留空则显示「' + WS_NAME_DEFAULT + '」';
  else if (bad) hint.textContent = v.length + '/' + WS_NAME_MAX + '，超了 ' + (v.length - WS_NAME_MAX) + ' 个';
  else hint.textContent = v.length + '/' + WS_NAME_MAX;
}

/* ---------- 目标总览：环形进度 + 实际/时间双轨 ---------- */
const RING_LEN = 2 * Math.PI * 50; // r=50，周长 ≈ 314.16

function renderGoalCard(goal, eff, alt, scope) {
  const box = $('goalCard');
  if (!box) return;
  const cur = scope === 'all' ? alt : eff;      // alt 已含待提交

  // 口径按钮选中态
  const chips = $('scopeChips');
  if (chips) {
    Array.from(chips.querySelectorAll('button[data-scope]')).forEach(b => {
      const on = b.dataset.scope === scope;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  const wd = wdMonth(new Date(), wdConfig());
  const today = new Date();
  const daysTotal = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysPassed = today.getDate();            // 含今天

  // 右上角：剩余工作日（和「距月底 N 天」区分开，一个是工作日一个是自然日）
  const gd = $('gcDays');
  if (gd) gd.textContent = wd.all > 0 ? '剩 ' + wd.left + ' 个工作日' : '未设置工作日';

  // 环形：只画到 100%，但数字要如实显示（超额 1600% 不能谎报 999%）
  const pct = goal > 0 ? Math.round(cur / goal * 100) : 0;
  const ringFg = $('gcRingFg');
  const shown = Math.max(0, Math.min(100, pct));
  if (ringFg) {
    /* 必须写 inline style：CSS 类里的 stroke-dasharray 优先级高于 SVG 呈现属性，setAttribute 会被盖掉 */
    ringFg.style.strokeDasharray = (RING_LEN * shown / 100).toFixed(2) + ' ' + RING_LEN.toFixed(2);
  }
  const gcPct = $('gcPct');
  if (gcPct) {
    if (goal <= 0) gcPct.textContent = '--';
    else if (pct > 999) { gcPct.textContent = '>999%'; gcPct.setAttribute('font-size', '13'); }
    else { gcPct.textContent = pct + '%'; gcPct.removeAttribute('font-size'); }
  }

  // 差额
  const left = $('gcLeft'), line = $('gcLine');
  if (left) {
    if (goal > 0) {
      const rest = Math.max(0, goal - cur);
      left.textContent = rest;
      left.className = rest === 0 ? 'done' : '';
      left.title = rest === 0 ? '目标已达成' : '距离 ' + goal + ' 分目标还差 ' + rest + ' 分';
    } else {
      left.textContent = '—';
      left.className = '';
      left.title = '还没设本月目标（点这里设置）';
    }
  }
  if (line) {
    line.textContent = goal > 0
      ? '目标 ' + goal + ' · 已' + (scope === 'all' ? '累计' : '入账') + ' ' + cur
      : '目标未设置 · 点这里设一个';
  }

  // 双轨条
  const actualPct = goal > 0 ? Math.min(100, cur / goal * 100) : 0;
  const timePct = Math.min(100, daysPassed / daysTotal * 100);
  const fill = $('gcFill'), mark = $('gcMark');
  if (fill) fill.style.width = actualPct.toFixed(1) + '%';
  if (mark) {
    mark.style.left = timePct.toFixed(1) + '%';
    mark.style.display = goal > 0 ? '' : 'none';
  }
  const ga = $('gcActual'), gt = $('gcTime');
  if (ga) ga.textContent = goal > 0 ? pct + '%' : '—';
  if (gt) gt.textContent = Math.round(timePct) + '%';
  if (gt) gt.title = '本月 ' + daysTotal + ' 天，已过 ' + daysPassed + ' 天';

  // 落后提示条
  const note = $('gcNote');
  if (note) {
    if (goal <= 0) {
      note.style.display = '';
      note.className = 'gc-note';
      note.textContent = '还没设本月目标：点上面的差额区域设一个，进度和预测才会开始算。';
    } else if (scope === 'effective' && alt > eff) {
      note.style.display = '';
      note.className = 'gc-note';
      note.textContent = '待提交 ' + (alt - eff) + ' 分未计入。若全部入账：完成 ' +
        Math.min(999, Math.round(alt / goal * 100)) + '%，还差 ' + Math.max(0, goal - alt) + ' 分。';
    } else {
      note.style.display = 'none';
    }
  }
}

/* ---------- 预测三格：需日均 / 折合单量 / 按现速预计 ---------- */
function renderForecast(goal, cur, mtasks) {
  const need = $('fcNeed'), ord = $('fcOrders'), fore = $('fcFore');
  if (!need || !ord || !fore) return;
  const p = wdPlan(goal, cur);
  const wd = p.wd;
  const today = new Date();
  const daysTotal = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysPassed = today.getDate();
  const daysLeftNat = Math.max(1, daysTotal - daysPassed + 1); // 含今天

  // 需日均：优先按剩余工作日，没有工作日配置时退回自然日
  if (goal > 0 && cur < goal) {
    const leftPts = goal - cur;
    const denom = wd.left > 0 ? wd.left : daysLeftNat;
    need.textContent = Math.ceil(leftPts / denom);
    need.title = '还差 ' + leftPts + ' 分，分给剩余 ' + denom + ' ' + (wd.left > 0 ? '个工作日' : '天');
  } else if (goal > 0) {
    need.textContent = '0';
    need.title = '目标已达成，不用再补';
  } else {
    need.textContent = '—';
    need.title = '先设本月目标';
  }

  // 折合单量：用本月已提交任务的平均分值做除数，样本不足时用三种类型的常见组合兜底
  const doneList = mtasks.filter(t => t.submitted);
  const donePts = doneList.reduce((a, t) => a + pts(t), 0);
  const avg = doneList.length ? donePts / doneList.length : 0;
  if (goal > 0 && cur < goal && avg > 0) {
    const n = Math.ceil((goal - cur) / avg);
    ord.textContent = n;
    ord.title = '按本月平均 ' + Math.round(avg) + ' 分/单折算，还需要约 ' + n + ' 单';
  } else if (goal > 0 && cur >= goal) {
    ord.textContent = '0';
    ord.title = '目标已达成';
  } else {
    ord.textContent = '—';
    ord.title = doneList.length ? '本月还没有已提交任务，算不出平均单值' : '本月还没有已提交任务，算不出平均单值';
  }

  // 按现速预计：当前节奏 × 剩余天数
  if (goal > 0 && daysPassed > 0) {
    const pace = cur / daysPassed;                 // 自然日节奏
    const proj = Math.round(cur + pace * (daysTotal - daysPassed));
    fore.textContent = proj;
    fore.className = proj >= goal ? 'tone-good' : 'tone-bad';
    const gap = goal - proj;
    fore.title = '按目前每天约 ' + Math.round(pace) + ' 分的节奏，月底预计 ' + proj + ' 分，' +
      (gap > 0 ? '还差 ' + gap + ' 分' : '超出目标 ' + (-gap) + ' 分');
  } else {
    fore.textContent = '—';
    fore.className = '';
    fore.title = '先设本月目标';
  }
}

/* ---------- 趋势与构成：累计曲线 + 类型堆叠条 ---------- */
const TYPE_PALETTE = ['#f0997b', '#85b7eb', '#97c459', '#c9a4e8', '#efc45c', '#7ecfd6', '#f4a0a0', '#9ad0c0'];
/* 按类型在配置里的顺序取色，第 9 个开始循环 —— 新增类型也有自己的颜色，不会一律变灰 */
function typeColor(id) {
  const arr = catsCfg();
  let i = -1;
  for (let k = 0; k < arr.length; k++) if (arr[k].id === id) { i = k; break; }
  return TYPE_PALETTE[(i < 0 ? 0 : i) % TYPE_PALETTE.length];
}

function renderTrendCard(goal, mtasks, cur) {
  const svg = $('tcChart');
  if (!svg) return;
  const today = new Date();
  const y = today.getFullYear(), mo = today.getMonth();
  const last = new Date(y, mo + 1, 0).getDate();
  const todayD = today.getDate();

  // 每天累计（已提交）：按 submittedAt 落点，缺失时退回 createdAt
  const perDay = new Array(last + 1).fill(0);
  mtasks.forEach(t => {
    if (!t.submitted) return;
    const s = t.submittedAt || t.createdAt || '';
    const d = parseInt(String(s).slice(8, 10), 10);
    if (d >= 1 && d <= last) perDay[d] += pts(t);
  });
  const cum = [0];
  for (let d = 1; d <= last; d++) cum.push(cum[d - 1] + perDay[d]);

  const maxV = Math.max(goal, cur, 1);
  const W = 380, H = 132, PADL = 6, PADR = 6, PADT = 10, PADB = 18;
  const xOf = d => PADL + (W - PADL - PADR) * (d - 1) / Math.max(1, last - 1);
  const yOf = v => PADT + (H - PADT - PADB) * (1 - v / maxV);

  // 只画到今天，未来不画（否则会有一条水平线误导成"已经拿满"）
  let dPath = '';
  for (let d = 1; d <= Math.min(todayD, last); d++) {
    dPath += (d === 1 ? 'M' : 'L') + xOf(d).toFixed(1) + ' ' + yOf(cum[d]).toFixed(1) + ' ';
  }
  const area = dPath ? dPath + 'L' + xOf(Math.min(todayD, last)).toFixed(1) + ' ' + (H - PADB) + ' L' + xOf(1).toFixed(1) + ' ' + (H - PADB) + ' Z' : '';
  const goalY = goal > 0 ? yOf(goal) : null;

  let html = '';
  // 今天之后的区间铺一层浅底，避免曲线在中间断掉被误读成"没数据"
  if (todayD < last) {
    html += '<rect class="tc-future" x="' + xOf(todayD).toFixed(1) + '" y="' + PADT +
      '" width="' + Math.max(0, (W - PADR) - xOf(todayD)).toFixed(1) +
      '" height="' + (H - PADT - PADB) + '"/>';
  }
  if (area) html += '<path class="tc-area" d="' + area + '"/>';
  if (goalY != null) {
    html += '<line class="tc-goal" x1="' + PADL + '" y1="' + goalY.toFixed(1) + '" x2="' + (W - PADR) + '" y2="' + goalY.toFixed(1) + '"/>';
    /* 目标线顶到画布上沿时，文字压到线下方，否则会被 viewBox 裁掉半截 */
    var gty = goalY < PADT + 13 ? goalY + 11 : goalY - 4;
    html += '<text class="tc-goaltxt" x="' + (W - PADR) + '" y="' + gty.toFixed(1) + '" text-anchor="end">目标 ' + goal + '</text>';
  }
  if (dPath) html += '<path class="tc-line" d="' + dPath + '"/>';
  // 今天的点
  if (dPath) {
    html += '<circle class="tc-dot" cx="' + xOf(Math.min(todayD, last)).toFixed(1) + '" cy="' +
      yOf(cum[Math.min(todayD, last)]).toFixed(1) + '" r="3"/>';
  }
  // 底部日期刻度
  [1, Math.ceil(last / 2), last].forEach(d => {
    html += '<text class="tc-xtxt" x="' + xOf(d).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + d + '</text>';
  });
  svg.innerHTML = html;

  // 图例
  const lg = $('tcLegend');
  if (lg) {
    const nowV = cum[Math.min(todayD, last)];
    lg.innerHTML = '<span><i class="sw"></i>已累计 ' + nowV + '</span>' +
      (goal > 0 ? '<span><i class="dash"></i>目标 ' + goal + '</span>' : '');
  }

  // 构成条：按类型汇总本月已提交积分
  const mix = {};
  mtasks.forEach(t => {
    if (!t.submitted) return;
    if (t.types) {
      Object.keys(t.types).forEach(k => { mix[k] = (mix[k] || 0) + catPts(k) * (t.types[k] || 0); });
    } else {
      mix[t.type] = (mix[t.type] || 0) + catPts(t.type) * (t.qty || 1);
    }
  });
  const keys = Object.keys(mix).filter(k => mix[k] > 0).sort((a, b) => mix[b] - mix[a]);
  const total = keys.reduce((a, k) => a + mix[k], 0);
  const bar = $('mixBar'), mleg = $('mixLegend');
  if (bar) {
    bar.innerHTML = total > 0
      ? keys.map(k => '<i style="width:' + (mix[k] / total * 100).toFixed(2) + '%;background:' +
          typeColor(k) + '" title="' + esc(catLabel(k)) + ' ' + mix[k] + ' 分"></i>').join('')
      : '<i class="empty" style="width:100%"></i>';
  }
  if (mleg) {
    mleg.innerHTML = total > 0
      ? keys.map(k => '<span><i style="background:' + typeColor(k) + '"></i>' +
          esc(catLabel(k)) + ' ' + mix[k] + '（' + Math.round(mix[k] / total * 100) + '%）</span>').join('')
      : '<span class="muted">本月还没有已提交积分</span>';
  }

  /* ---- 本月完成概况 + 按负责人 ---- */
  const doneList = mtasks.filter(t => t.submitted);
  const doneCount = doneList.length;
  const doneTotal = doneList.reduce((a, t) => a + pts(t), 0);

  const facts = $('tcFacts');
  if (facts) {
    if (doneCount > 0) {
      const avg = Math.round(doneTotal / doneCount);
      const kinds = {};
      doneList.forEach(t => {
        if (t.types) Object.keys(t.types).forEach(k => { if (t.types[k]) kinds[k] = 1; });
        else if (t.type) kinds[t.type] = 1;
      });
      facts.innerHTML =
        '<span><b>' + doneCount + '</b> 个项目</span>' +
        '<span><b>' + doneTotal + '</b> 分</span>' +
        '<span><b>' + avg + '</b> 分/项</span>' +
        '<span><b>' + Object.keys(kinds).length + '</b> 类</span>';
      facts.title = '本月已提交 ' + doneCount + ' 个项目，共 ' + doneTotal + ' 分，平均每项 ' + avg + ' 分';
    } else {
      facts.innerHTML = '<span class="muted">本月还没有已提交的项目</span>';
      facts.title = '';
    }
  }

  const owBox = $('ownerList');
  if (owBox) {
    const by = {};
    doneList.forEach(t => {
      const k = String(t.owner || '').trim() || '未填负责人';
      if (!by[k]) by[k] = { n: 0, pts: 0 };
      by[k].n++;
      by[k].pts += pts(t);
    });
    const names = Object.keys(by).sort((a, b) => by[b].pts - by[a].pts || by[b].n - by[a].n);
    if (!names.length) {
      owBox.innerHTML = '<div class="ow-empty">本月还没有已提交的项目</div>';
    } else {
      const maxPts = Math.max.apply(null, names.map(n => by[n].pts)) || 1;
      const totalN = doneCount || 1;
      owBox.innerHTML = names.map(n => {
        const d = by[n];
        const w = Math.max(2, d.pts / maxPts * 100);
        const share = Math.round(d.n / totalN * 100);
        return '<div class="ow-row">' +
          '<div class="ow-line"><span class="ow-name" title="' + esc(n) + '">' + esc(n) + '</span>' +
          '<span class="ow-val"><b>' + d.n + '</b> 个 · ' + d.pts + ' 分 · ' + share + '%</span></div>' +
          '<div class="ow-track"><i style="width:' + w.toFixed(1) + '%"></i></div>' +
          '</div>';
      }).join('');
    }
  }

  // 折叠标题上的摘要
  const hint = $('tcHint');
  if (hint) {
    hint.textContent = doneCount > 0
      ? doneCount + ' 个 · ' + doneTotal + ' 分'
      : (total > 0 ? '已累计 ' + total + ' 分' : '');
  }
}

/* ---------- 设置弹窗里的工作日编辑器 ---------- */
function renderWdPicker(raw) {
  const box = $('wdPicker');
  if (!box) return;
  const cfg = wdCfgFrom(raw);
  box.innerHTML = [1, 2, 3, 4, 5, 6, 7].map(n => {
    const on = cfg.days.indexOf(n) >= 0;
    return '<button type="button" class="wd-day' + (on ? ' on' : '') + '" data-dow="' + n +
      '" aria-pressed="' + (on ? 'true' : 'false') + '">' + WD_LABEL[n - 1] + '</button>';
  }).join('');
}
function readWdFromDom() {
  const days = Array.from(document.querySelectorAll('#wdPicker .wd-day.on')).map(b => +b.dataset.dow);
  return {
    days,
    holidays: $('setHolidays') ? $('setHolidays').value : '',
    makeup: $('setMakeup') ? $('setMakeup').value : '',
    mode: $('setScoreMode') && $('setScoreMode').value === 'fixed' ? 'fixed' : 'even',
    fixed: parseInt($('setDailyFixed') && $('setDailyFixed').value, 10) || 0
  };
}
/* 实时预览：边改边告诉用户这个月到底几个工作日、每天要多少分 */
function updateWdHint() {
  const el = $('wdHint');
  if (!el) return;
  const raw = readWdFromDom();
  const cfg = wdCfgFrom(raw);
  const wd = wdMonth(new Date(), cfg);
  const goal = parseInt(S.settings.monthGoal, 10) || 0;
  const rows = [];
  rows.push('本月 <b>' + wd.all + '</b> 个工作日（已过 ' + wd.passed + '，剩 ' + wd.left + '）');
  /* 告诉用户这个数字是怎么被调休/节假日改过的，否则"明明只勾了周一到周五，怎么是 20 天" */
  const thisM = monthKey();
  const mkIn = Array.from(cfg.makeup).filter(k => k.slice(0, 7) === thisM).length;
  const holIn = Array.from(cfg.holiday).filter(k => k.slice(0, 7) === thisM).length;
  if (mkIn) rows.push('其中 <b>' + mkIn + '</b> 天是调休上班');
  if (holIn) rows.push('已扣除 <b>' + holIn + '</b> 天节假日');
  if (wd.all === 0) {
    rows.push('<span class="warn">一个工作日都没有，每日得分无法分配，面板会显示「—」</span>');
  } else if (raw.mode === 'fixed') {
    const cap = raw.fixed * wd.all;
    rows.push('每天固定 <b>' + raw.fixed + '</b> 分，整月上限 <b>' + cap + '</b> 分');
    if (goal > 0 && cap !== goal) {
      rows.push('<span class="warn">和目标 ' + goal + ' 分差 ' + Math.abs(cap - goal) + ' 分，目标不会被自动满足</span>');
    }
  } else if (goal > 0) {
    const per = goal / wd.all;
    rows.push('每天应得 <b>' + (Math.round(per * 10) / 10) + '</b> 分（目标 ' + goal + ' ÷ ' + wd.all + '）');
    /* 剩余每天还需 = 还没赚到的分 ÷ 剩余工作日，不是「目标 ÷ 剩余天数」 */
    const cur = monthPtsTotal();
    const need = Math.max(0, goal - cur);
    if (wd.left > 0) {
      rows.push('本月已累计 ' + cur + ' 分，剩下 ' + wd.left + ' 个工作日每天至少 <b>' + Math.ceil(need / wd.left) + '</b> 分');
    }
  } else {
    rows.push('<span class="warn">还没设本月目标，均摊暂时算不出来</span>');
  }
  if (cfg.holidayBad.length) rows.push('<span class="warn">已忽略 ' + cfg.holidayBad.length + ' 个写错的休息日</span>');
  if (cfg.makeupBad.length) rows.push('<span class="warn">已忽略 ' + cfg.makeupBad.length + ' 个写错的调休日</span>');
  el.innerHTML = rows.join('<br>');
}
function bindWorkdaySettings() {
  const picker = $('wdPicker');
  if (!picker) return;
  picker.addEventListener('click', e => {
    const b = e.target.closest('.wd-day');
    if (!b) return;
    b.classList.toggle('on');
    b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
    updateWdHint();
  });
  ['setScoreMode', 'setDailyFixed', 'setHolidays', 'setMakeup'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', updateWdHint);
    el.addEventListener('change', updateWdHint);
  });
  const mode = $('setScoreMode'), fix = $('setDailyFixed');
  if (mode && fix) {
    mode.addEventListener('change', () => { fix.disabled = mode.value !== 'fixed'; });
  }
}

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function lastMonthKey() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1);
}
/* 上月有效值：手动编辑过的用编辑值，否则按任务数据自动统计 */
function effectiveLastMonth() {
  const key = lastMonthKey();
  const ov = (S.settings.lmOverrides || {})[key] || {};
  const lts = S.tasks.filter(t => taskMonth(t) === key);
  const cTasks = lts.length;
  const cPts = lts.reduce((a, t) => a + pts(t), 0);
  return {
    tasks: ov.tasks != null ? ov.tasks : cTasks,
    pts: ov.pts != null ? ov.pts : cPts,
    tasksEdited: ov.tasks != null,
    ptsEdited: ov.pts != null
  };
}
/* 主题色 */
const THEMES = {
  orange: { name: '活力橘', c1: '#ff9a5c', c2: '#ff8340' },
  pink:   { name: '樱花粉', c1: '#ff8fb1', c2: '#ff5f8f' },
  green:  { name: '薄荷绿', c1: '#57c785', c2: '#2e9e63' },
  blue:   { name: '天空蓝', c1: '#63a9ff', c2: '#3b82f6' },
  purple: { name: '葡萄紫', c1: '#a78bfa', c2: '#8b5cf6' },
  dark:   { name: '暗夜灰', c1: '#6b7684', c2: '#414b58' }
};
function applyTheme(key) {
  const t = THEMES[key] || THEMES.orange;
  document.documentElement.style.setProperty('--c1', t.c1);
  document.documentElement.style.setProperty('--c2', t.c2);
  // 「暗夜灰」为完整暗色主题：挂 data-theme 属性驱动暗色变量；其它主题移除该属性
  if (key === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
}

/* 数字编辑弹窗（替代内联输入，修复无法输入的问题） */
let emSave = null;
function openEditModal(title, cur, onSave) {
  $('emTitle').textContent = title;
  $('emInput').value = cur == null ? '' : cur;
  $('editModal').classList.add('show');
  emSave = onSave;
  setTimeout(() => { $('emInput').focus(); $('emInput').select(); }, 80);
}
function closeEditModal() { $('editModal').classList.remove('show'); }
function commitEditModal() {
  const v = parseInt($('emInput').value, 10);
  closeEditModal();
  if (emSave) emSave(isNaN(v) || v < 0 ? null : v);
}

function setLMOverride(field, v) {
  const key = lastMonthKey();
  S.settings.lmOverrides = S.settings.lmOverrides || {};
  const o = S.settings.lmOverrides[key] || {};
  if (v == null) delete o[field]; else o[field] = v;
  if (Object.keys(o).length) S.settings.lmOverrides[key] = o; // 关键：写回，否则改动丢失
  else delete S.settings.lmOverrides[key];
  persist(); render();
}

/* 设置弹窗（昵称 + 主题色） */
function renderSwatches() {
  const cur = S.settings.theme || 'orange';
  $('swatches').innerHTML = Object.keys(THEMES).map(k =>
    '<button class="swatch' + (k === cur ? ' active' : '') + '" data-theme="' + k + '" title="' +
    THEMES[k].name + '" style="background:linear-gradient(135deg,' + THEMES[k].c1 + ',' + THEMES[k].c2 + ')"></button>'
  ).join('');
}
function openSettings() {
  /* 先进设置就退出「编辑面板」：虚线框和底部提示条不该跟到设置页去 */
  if (typeof arranging !== 'undefined' && arranging) setArranging(false);
  fillAbout();
  $('setIdInput').value = S.settings.myName || '';
  if ($('setWsName')) { $('setWsName').value = S.settings.wsName || ''; updateWsNameHint(); }
  $('setOffInput').value = offWorkTime();
  $('setAutoLaunch').checked = !!S.settings.autoStart; // 开机启动开关回填
  updateAutoTxt();                                      // 文案取系统真实状态
  /* 桌宠形象下拉：列出 assets/l2d 下所有可用模型（异步扫描，先占位避免闪烁） */
  const l2dSel = $('setL2dModel');
  if (l2dSel) {
    const fillModels = (list) => {
      const arr = Array.isArray(list) ? list : [];
      l2dSel.innerHTML = arr.length
        ? arr.map(m => '<option value="' + esc(m.name) + '">' + esc(m.name) + '</option>').join('')
        : '<option value="">（未检测到模型，已使用精灵图）</option>';
      if (arr.length) {
        const cur = S.settings.l2dModel;
        l2dSel.value = (cur && arr.some(m => m.name === cur)) ? cur : arr[0].name;
      }
    };
    fillModels([]);
    if (window.api && window.api.listL2dModels) {
      window.api.listL2dModels().then(fillModels).catch(() => {});
    }
  }
  const ps = Math.round((Number(S.settings.petScale) || 1) * 100);
  $('setPetScale').value = ps;                 // 桌宠大小滑块回填
  $('setPetScaleTxt').textContent = ps + '%';
  $('setSleepInput').value = S.settings.sleepTime || '23:00'; // 就寝时间回填
  $('setCity').value = S.settings.city || '杭州';               // 天气城市回填
  $('setBubbleColor').value = S.settings.bubbleColor || '#ffffff'; // 气泡颜色回填
  $('setBubbleColorTxt').textContent = S.settings.bubbleColor ? '已自定义' : '默认白';
  /* 工作日编辑器回填（每次打开都从当前设置重建，避免残留上次的临时改动） */
  const wdRaw = S.settings.workday || WD_DEFAULT;
  renderWdPicker(wdRaw);
  if ($('setScoreMode')) $('setScoreMode').value = wdRaw.mode === 'fixed' ? 'fixed' : 'even';
  if ($('setDailyFixed')) {
    $('setDailyFixed').value = wdRaw.fixed || 100;
    $('setDailyFixed').disabled = wdRaw.mode !== 'fixed';
  }
  if ($('setHolidays')) $('setHolidays').value = wdRaw.holidays || '';
  if ($('setMakeup')) $('setMakeup').value = wdRaw.makeup || '';
  updateWdHint();

  renderSwatches();
  renderRateEditor();   // 类型与分值：每次打开都按当前配置重建
  renderHideEditor();   // 显示开关
  showSettingsView(true);
  /* 打开设置不再自动聚焦某个输入框：以前会聚焦昵称，
     一进设置页就顶着一个橙色焦点框，看着像出错了。 */

}

/* ---------- 设置：独立视图（左导航 + 右内容） ---------- */
let settingsPrevView = null, settingsPrevSize = null;

function showSettingsView(on) {
  const sv = $('settingsView'), sc = $('scoreView'), ai = $('aiView');
  if (!sv) return;
  if (on) {
    settingsPrevView = {
      score: sc ? sc.style.display : '',
      ai: ai ? ai.style.display : ''
    };
    if (sc) sc.style.display = 'none';
    if (ai) ai.style.display = 'none';
    sv.style.display = 'flex';
    const pb = document.querySelector('.panel-body');
    if (pb) pb.classList.add('st-open');
    const panelEl = document.querySelector('.panel');
    if (panelEl) panelEl.classList.add('st-mode');
    // 双栏在窄面板里会挤成一条缝：临时把窗口放宽，关闭时再还原
    if (isDesktop) {
      const cur = panelSize();
      if (cur.w < 720) {
        settingsPrevSize = { w: cur.w, h: cur.h };
        setPanelSize(760, Math.max(cur.h, 700), false);
      }
    }
    const m = $('stMain');
    if (m) m.scrollTop = 0;
    updateSettingsNav('sec-basic');
  } else {
    sv.style.display = 'none';
    const pb2 = document.querySelector('.panel-body');
    if (pb2) pb2.classList.remove('st-open');
    const panelEl2 = document.querySelector('.panel');
    if (panelEl2) panelEl2.classList.remove('st-mode');
    if (sc) sc.style.display = (settingsPrevView && settingsPrevView.score) || 'block';
    if (ai) ai.style.display = (settingsPrevView && settingsPrevView.ai) || 'none';
    if (settingsPrevSize) {
      // 传 true：中途若因改主题等触发过 persist，这里把尺寸纠正回来
      setPanelSize(settingsPrevSize.w, settingsPrevSize.h, true);
      settingsPrevSize = null;
    }
    settingsPrevView = null;
  }
}

function updateSettingsNav(secId) {
  document.querySelectorAll('#stNav .st-navitem').forEach(b => {
    b.classList.toggle('active', b.dataset.sec === secId);
  });
}

function bindSettingsNav() {
  const nav = $('stNav'), main = $('stMain');
  if (!nav || !main) return;
  /* 点导航后平滑滚动途中会连发 scroll 事件，反查逻辑会把高亮拽回去，
     所以点完先锁 450ms，让目标项的高亮稳在正确位置。 */
  let navLock = 0;
  nav.addEventListener('click', e => {
    const b = e.target.closest('.st-navitem');
    if (!b) return;
    const sec = document.getElementById(b.dataset.sec);
    if (!sec) return;
    updateSettingsNav(b.dataset.sec);
    navLock = Date.now() + 450;
    main.scrollTo({ top: Math.max(0, sec.offsetTop - 4), behavior: 'smooth' });
  });
  // 手动滚动时反查当前区块，导航高亮跟着走
  let raf = 0;
  main.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (Date.now() < navLock) return;
      const secs = Array.prototype.slice.call(main.querySelectorAll('.st-sec'));
      if (!secs.length) return;
      /* 滚到底时最后几个分组的 offsetTop 都大于视口顶部，
         只按 offsetTop 反查会把高亮卡在中间某一项，所以单独判到底。 */
      const atBottom = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
      if (atBottom) { updateSettingsNav(secs[secs.length - 1].id); return; }
      const top = main.scrollTop + 48;
      let cur = secs[0];
      secs.forEach(s => { if (s.offsetTop <= top) cur = s; });
      if (cur) updateSettingsNav(cur.id);
    });
  });
}
/* 自启文案要反映「系统里真实有没有生效」，不能只看开关勾没勾。
   以前只读开关状态，注册表其实没写进去，UI 却显示「已开启」——用户以为开了，开机却没启动。 */
async function updateAutoTxt() {
  const el = $('setAutoLaunchTxt');
  if (!el) return;
  const want = !!($('setAutoLaunch') && $('setAutoLaunch').checked);
  if (!want) { el.textContent = '关闭'; el.classList.remove('warn'); return; }
  if (!window.api || !window.api.autoLaunchState) { el.textContent = '已开启'; return; }
  let st = null;
  try { st = await window.api.autoLaunchState(); } catch (e) { st = null; }
  if (!st) { el.textContent = '已开启'; return; }
  if (st.reg && st.lnk) el.textContent = '已开启';
  else if (st.ok) el.textContent = '已开启（仅启动项）';
  else { el.textContent = '没生效，再点一次开关'; el.classList.add('warn'); }
}
function closeSettings() { showSettingsView(false); }

/* ---------- 下班提醒 ---------- */
function toast(msg, ms, icon) {
  const t = $('toast');
  if (!t) return;
  setIconText(t, icon || null, msg);
  // 折叠态窗口平时是隐藏的，先把窗口亮出来，否则气泡根本没机会被看见
  if (isDesktop && !expanded && window.api && window.api.showWinInactive) {
    window.api.showWinInactive();
  }
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    t.classList.remove('show');
    // 气泡淡出后再把折叠窗收回去（展开态不动，那是用户正在用的面板）
    if (isDesktop && !expanded && window.api && window.api.hideCollapsed) {
      setTimeout(() => { if (!expanded) window.api.hideCollapsed(); }, 320);
    }
  }, ms || 5000);
}
function offWorkTime() { return S.settings.offWork || '18:00'; }
function minsToOffWork() { // 距下班分钟数，已过点为 0 或负
  const p = String(offWorkTime()).split(':');
  const h = Number(p[0]), m = Number(p[1]);
  if (!isFinite(h) || !isFinite(m)) return null;
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0);
  return Math.round((target - now) / 60000);
}
function renderOffWork() {
  const el = $('offWorkChip');
  if (!el) return;
  const left = minsToOffWork();
  if (left == null) {
    setIconText(el, 'time', offWorkTime());
    el.title = '点击设置下班时间';
    return;
  }
  if (left > 0) {
    el.classList.remove('done');
    setIconText(el, 'time', Math.floor(left / 60) + ':' + pad(left % 60));
    el.title = '距下班还有 ' + Math.floor(left / 60) + '小时' + (left % 60) + '分（点击设置）';
  } else {
    el.classList.add('done');
    setIconText(el, 'celebrate', '已下班');
    el.title = '下班时间到啦（点击设置）';
  }
}
function onOffWork(data) { // 主进程到点通知
  const n = (data && data.pending) || 0;
  const p = (data && data.pts) || 0;
  const tip = (weatherCache && weatherCache.ok !== false) ? '（' + weatherTip() + '）' : '';
  toast(n ? '下班啦！还有 ' + n + ' 个任务没提交（' + p + ' 分），明天继续～' + tip
          : '下班啦！今天的活都收工了，辛苦啦～' + tip, 8000, 'celebrate');
  if (!expanded) {
    showBubble(n ? '下班啦！明天见～' : '收工！今天干得漂亮～');
    quack();
  }
}
/* 兼容旧数据（type+qty）与新数据（types 多类型对象） */
function pts(t) {
  if (t.types) return Object.keys(t.types).reduce((a, k) => a + catPts(k) * (t.types[k] || 0), 0);
  return catPts(t.type) * (t.qty || 1);
}
function typeText(t) {
  if (t.types) return Object.keys(t.types).map(k => catLabel(k) + '×' + t.types[k]).join(' + ');
  return catLabel(t.type) + ' × ' + t.qty;
}
/* 时间语义：任务创建时间 = 开始做的时间，提交时间 = 结束时间 */
function parseDt(s) {
  if (!s) return null;
  const d = new Date(String(s).replace(' ', 'T'));
  return isNaN(d) ? null : d;
}
function fmtShort(s) { // 2026-09-29 15:30 -> 09-29 15:30
  const st = String(s || '');
  if (!st) return '—';
  return st.length > 10 ? st.slice(5) : (st.length === 10 ? st.slice(5) : st);
}
function durationText(a, b) { // 开始到结束的耗时
  const d1 = parseDt(a), d2 = parseDt(b);
  if (!d1 || !d2) return '';
  const m = Math.max(0, Math.round((d2 - d1) / 60000));
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60), mm = m % 60;
  if (h < 24) return h + ' 小时' + (mm ? ' ' + mm + ' 分' : '');
  const d = Math.floor(h / 24), hh = h % 24;
  return d + ' 天' + (hh ? ' ' + hh + ' 小时' : '');
}
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function diffDays(a, b) {
  return Math.round((new Date(a) - new Date(b)) / 86400000);
}
/* 根据 要求完成时间 计算状态标签 */
function dueInfo(t) {
  if (t.submitted) {
    if (t.due && t.submittedAt && t.submittedAt.slice(0, 10) > t.due)
      return { cls: 'u-high', txt: '逾期提交' };
    return { cls: 'u-done', txt: ri('check') + '按时完成' };
  }
  if (!t.due) return null;
  const ds = todayStr();
  if (t.due < ds) return { cls: 'u-crit', txt: '已逾期 ' + diffDays(ds, t.due) + ' 天' };
  if (t.due === ds) return { cls: 'u-crit', txt: '今天截止' };
  const d = diffDays(t.due, ds);
  return d <= 3 ? { cls: 'u-high', txt: '仅剩 ' + d + ' 天' } : { cls: 'u-normal', txt: '剩 ' + d + ' 天' };
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* ---------- 存取 ---------- */
async function loadState() {
  if (isDesktop) {
    S = await window.api.loadState();
  } else {
    try { S = JSON.parse(localStorage.getItem('cat-workstation') || 'null') || S; } catch {}
  }
  if (!S.settings) S.settings = { owner: '我', pos: null };
  if (!Array.isArray(S.settings.owners)) S.settings.owners = [];
  // 工作日配置：只在缺失时补默认，绝不覆盖用户已存的值
  if (!S.settings.workday || typeof S.settings.workday !== 'object') {
    S.settings.workday = JSON.parse(JSON.stringify(WD_DEFAULT));
  }
  // 计分口径：默认只看已生效，允许用户切成"含待审核"
  if (S.settings.scoreScope !== 'all' && S.settings.scoreScope !== 'effective') {
    S.settings.scoreScope = 'effective';
  }
  if (!Array.isArray(S.tasks)) S.tasks = [];
  /* 面板区块：顺序、折叠、显隐。只补缺失的，不覆盖用户已存的 */
  if (!S.settings.hide || typeof S.settings.hide !== 'object') S.settings.hide = {};
  if (!S.settings.fold || typeof S.settings.fold !== 'object') S.settings.fold = {};
  if (!Array.isArray(S.settings.blockOrder)) S.settings.blockOrder = [];
  if (typeof S.settings.moreOpen !== 'boolean') S.settings.moreOpen = false;
  /* 旧键迁移：hide.forecast（只关指标带前四格）→ hide.insight（关整块） */
  if (S.settings.hide.forecast) S.settings.hide.insight = true;
  delete S.settings.hide.forecast;
}
/* 保存失败不能静默：以前 saveState 失败只在主进程 console 里留一行，
   界面上毫无反应，用户会以为存下了。现在失败会 toast + 自动重试 3 次。 */
let _saveFails = 0, _saveRetrying = false;
function persist() {
  const snapshot = JSON.parse(JSON.stringify(S));
  if (!isDesktop) {
    try { localStorage.setItem('cat-workstation', JSON.stringify(S)); _saveFails = 0; }
    catch (e) { onSaveFail(); }
    return;
  }
  let p = null;
  try { p = window.api.saveState(snapshot); } catch (e) { onSaveFail(); return; }
  if (p && p.then) {
    p.then(ok => { if (ok === false) onSaveFail(); else _saveFails = 0; })
     .catch(() => onSaveFail());
  }
}
function onSaveFail() {
  _saveFails++;
  if (_saveFails === 1) {
    toast('保存失败，正在重试…', 2600, 'warn');
  } else if (_saveFails >= 3 && !_saveRetrying) {
    toast('数据可能没写进磁盘（已失败 ' + _saveFails + ' 次），请检查磁盘空间', 5000, 'warn');
  }
  // 只重试前两次，避免磁盘满时无限刷
  if (_saveFails <= 2 && !_saveRetrying) {
    _saveRetrying = true;
    setTimeout(() => { _saveRetrying = false; persist(); }, 1200);
  }
}

/* ---------- 任务排序 / 提交 ---------- */
/* 统一排序，三个视图共用一套规则：
   1) 未提交永远在前，已提交沉底
   2) 未提交里：填了截止时间的按时间升序（越急越靠前），
      没填的排在填了之后、按创建时间倒序（刚录的在前，不用滚到底去找）
   3) 已提交里：按提交时间倒序（刚提交的贴着待提交区，看得见状态变化）
   —— 以前「没填截止时间 = 沉到最底」是反的，新录的任务往往不填截止，就被埋了。 */
function sortTasks(arr) {
  return arr.slice().sort((a, b) => {
    if (!!a.submitted !== !!b.submitted) return a.submitted ? 1 : -1;
    if (!a.submitted) {
      const da = a.due || '', db = b.due || '';
      if (da && db && da !== db) return da.localeCompare(db);
      if (da && !db) return -1;
      if (!da && db) return 1;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    }
    return String(b.submittedAt || b.createdAt || '')
      .localeCompare(String(a.submittedAt || a.createdAt || ''));
  });
}

/* 单条提交：列表卡片和检查栏共用同一条路径，保证流程一致 */
function submitTask(id) {
  const t = S.tasks.find(x => x.id === id);
  if (!t || t.submitted) return;
  t.submitted = true;
  t.submittedAt = nowStr();
  persist(); render();
}

/* 一键提交所有待办：不做二次确认，但提交后可逐条撤销 */
function submitAllPending() {
  const pend = S.tasks.filter(t => !t.submitted);
  if (!pend.length) return;
  const now = nowStr();
  let sum = 0;
  pend.forEach(t => { t.submitted = true; t.submittedAt = now; sum += pts(t); });
  pendingBarOpen = false;
  persist(); render();
  toast('已提交 ' + pend.length + ' 笔 · 共 ' + sum + ' 分（可在列表里逐条撤销）', 3200, 'check');
}

/* ---------- 待提交清单 ----------
   主位置在目标卡里（进度和待办一处看完）；
   如果用户把目标卡在「显示」里关掉了，就退回列表卡片顶部。 */
let pendingBarOpen = false;  // 一屏优先：先看「几条待交」，展开再看明细

/* 待提交清单固定放列表区顶部：目标卡因此瘦身，提交动作也离列表更近 */
function pendingHost() { return $('pendingBar'); }
function syncPendingPlacement() {
  const gc = $('gcPending'), pb = $('pendingBar');
  if (gc) gc.style.display = 'none';
  if (pb) pb.style.display = '';
}

function renderPendingBar() {
  const box = pendingHost();
  if (!box) return;
  const base = 'pending-bar no-drag pb-compact';
  const m = monthKey();
  const pend = sortTasks(S.tasks.filter(t => !t.submitted));
  const total = pend.reduce((a, t) => a + pts(t), 0);
  /* 跨月遗留单独算一份：主卡里的「待提交积分」是本月口径，两处数字不同必须标清楚 */
  const cross = pend.filter(t => taskMonth(t) !== m);
  const crossPts = cross.reduce((a, t) => a + pts(t), 0);

  if (!pend.length) {
    box.className = base + ' all-done';
    box.innerHTML = '<div class="pb-empty">' + ri('checkCircle') + '<span>没有待提交的任务</span></div>';
    return;
  }
  /* 只留一条：几条、多少分、含多少跨月的、一个「全部提交」。
     逐条提交和明细都在「待提交」页签里，这里不再重复摆一遍。 */
  box.className = base;
  box.innerHTML =
    '<div class="pb-head">' +
      '<button class="pb-toggle" id="pbToggle" type="button" title="打开待提交列表">' +
        '<span class="pb-badge">' + pend.length + '</span>' +
        '<span class="pb-title">待提交</span>' +
        '<span class="pb-pts"><b>' + total + '</b> 分</span>' +
        (crossPts > 0
          ? '<span class="pb-cross" title="' + cross.length + ' 条是上个月记的，提交后计入完成当月">含跨月 ' + crossPts + ' 分</span>'
          : '') +
        '<span class="pb-go">查看 ›</span>' +
      '</button>' +
      '<button class="pb-all" id="pbAll" type="button" title="把 ' + pend.length + ' 笔待提交全部标记为已提交">' +
        ri('check') + '全部提交</button>' +
    '</div>';
}

/* ---------- 展开收起 ---------- */
function setExpanded(v) {
  expanded = v;
  document.body.classList.toggle('expanded', v);
  if (v) { // 展开面板时收敛宠物特效，避免残留
    stopLiftFx(); cancelHenshin();
    fxState.lift = 0; fxState.rot = 0;
    updatePetTransform();
  }
  if (!v) closeAiApp(); // 收起为小猫时退出内嵌 AI 应用
  // 底边中点锚定：展开/收起时宠物位置不动（面板向上、向两侧扩展）
  if (isDesktop) {
    if (v) applyPanelSize();
    else { const sz = petCollapsedSize(); window.api.setSize(sz.w, sz.h, 'bottom-center'); }
  }
}

/* ---------- 工作台窗口自由缩放（拖右下角手柄，想多大拖多大） ---------- */
const PANEL_MIN = { w: 360, h: 620 };
const PANEL_MAX = { w: 1800, h: 1600 };
function panelSize() { // 兼容旧 panelScale 值迁移
  if (S.settings.panelW > 0 && S.settings.panelH > 0)
    return { w: S.settings.panelW, h: S.settings.panelH };
  const k = Number(S.settings.panelScale) || 1;
  return { w: Math.round(432 * k), h: Math.round(760 * k) };
}
function applyPanelSize() { // 底边中点锚定，宠物位置不动
  if (!isDesktop) return;
  const p = panelSize();
  window.api.setSize(p.w, p.h, 'bottom-center');
  const g = $('pzGrip');
  if (g) g.title = '拖我调整窗口大小（当前 ' + p.w + '×' + p.h + '）· 双击还原';
}
function setPanelSize(w, h, save) {
  S.settings.panelW = w;
  S.settings.panelH = h;
  delete S.settings.panelScale; // 迁移到新字段
  if (save) persist();
  applyPanelSize();
}
let rzDrag = null;
function bindPanelGrip() {
  const grip = $('pzGrip');
  if (!grip || !isDesktop) return;
  grip.addEventListener('mousedown', e => {
    if (!expanded) return;
    e.preventDefault();
    rzDrag = { sx: e.screenX, sy: e.screenY, w: panelSize().w, h: panelSize().h, nw: 0, nh: 0, raf: 0 };
    if (grip.setPointerCapture && e.pointerId != null) {
      try { grip.setPointerCapture(e.pointerId); } catch {}
    }
  });
  grip.addEventListener('mousemove', e => {
    if (!rzDrag) return;
    rzDrag.nw = Math.round(Math.min(PANEL_MAX.w, Math.max(PANEL_MIN.w, rzDrag.w + e.screenX - rzDrag.sx)));
    rzDrag.nh = Math.round(Math.min(PANEL_MAX.h, Math.max(PANEL_MIN.h, rzDrag.h + e.screenY - rzDrag.sy)));
    if (!rzDrag.raf) rzDrag.raf = requestAnimationFrame(() => { // 节流，拖动流畅
      rzDrag.raf = 0;
      // 拖拽时不传 anchor：左上固定，右下角 1:1 跟住鼠标（否则窗口会反向长）
      if (rzDrag) window.api.setSize(rzDrag.nw, rzDrag.nh);
    });
  });
  const end = () => {
    if (!rzDrag) return;
    const nw = rzDrag.nw, nh = rzDrag.nh;
    rzDrag = null;
    setPanelSize(nw, nh, true); // 松手才落盘
  };
  grip.addEventListener('mouseup', end);
  grip.addEventListener('lostpointercapture', end); // 拖出窗口也能安全结束
  grip.addEventListener('dblclick', () => setPanelSize(432, 760, true)); // 双击还原默认
}

/* ---------- 渲染 ---------- */
function setFilter(f) { filter = f; render(); }
function scrollToTasks() {
  const card = $('taskList') && $('taskList').closest('.card');
  if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function render() {
  const m = monthKey();
  const mtasks = S.tasks.filter(t => taskMonth(t) === m);
  const pending = mtasks.filter(t => !t.submitted);
  const done = mtasks.filter(t => t.submitted);
  const pp = pending.reduce((a, t) => a + pts(t), 0);
  const dp = done.reduce((a, t) => a + pts(t), 0);

  // 小猫徽标：仅在有待提交任务时显示；已清零则不显示（去掉"本月已清零"标识）
  const badge = $('catBadge');
  if (pp > 0) {
    badge.textContent = '待提交 ' + pp + ' 分';
    badge.classList.remove('ok');
    badge.style.display = '';
  } else {
    badge.style.display = 'none';
  }
  updateAffection(); // 好感度指示同步

  // 昵称（头部已精简，昵称在设置里查看/修改）

  // 倒计时
  const dl = daysLeft();
  const cd = $('countdown');
  cd.innerHTML = ri('calendar') + '剩 ' + dl + ' 天';
  cd.title = '距月底还有 ' + dl + ' 天';
  cd.classList.toggle('warn', dl <= 3);

  renderOffWork(); // 下班倒计时

  // 统计
  $('stTasks').textContent = mtasks.length;
  $('stPending').textContent = pp;
  $('stDone').textContent = dp;
  /* 主卡是「本月」口径，下面待提交条是「所有月份」口径。
     两处数字不一样时，把差额写在悬停说明里，避免看起来对不上账。 */
  const pendAll = S.tasks.filter(t => !t.submitted);
  const pendAllPts = pendAll.reduce((a, t) => a + pts(t), 0);
  const crossAllPts = pendAllPts - pp;
  const stPendBox = $('stPending') && $('stPending').parentNode;
  if (stPendBox) {
    stPendBox.title = '本月待提交 ' + pp + ' 分' +
      (crossAllPts > 0 ? '；另有跨月遗留 ' + crossAllPts + ' 分（合计 ' + pendAllPts + ' 分，见列表上方待提交条）' : '') +
      '\n点击查看本月待提交';
  }

  // 今日到期徽章：今天截止 + 已逾期（待提交里）
  const dueNow = pending.filter(t => t.due && t.due <= todayStr()).length;
  const db = $('dueBadge');
  if (db) {
    if (dueNow > 0) { db.textContent = '⏰ 到期 ' + dueNow; db.style.display = ''; }
    else db.style.display = 'none';
  }

  /* 口径：effective = 只算已生效（已提交）；all = 连待提交一起算（乐观口径）
     整个统计区共用同一个 cur，避免半屏一套账 */
  const scope = S.settings.scoreScope === 'all' ? 'all' : 'effective';
  const curAll = dp + pp;   // 乐观口径
  const curEff = dp;        // 已生效口径
  const cur = scope === 'all' ? curAll : curEff;

  const goal = parseInt(S.settings.monthGoal, 10) || 0;

  // 上月对比（手动编辑值优先，否则自动统计）
  const effLM = effectiveLastMonth();
  $('stLastTasks').textContent = effLM.tasks;
  $('stLastTasks').classList.toggle('edited', effLM.tasksEdited);
  $('stLastPts').textContent = effLM.pts;
  $('stLastPts').classList.toggle('edited', effLM.ptsEdited);
  const trend = $('stTrend');
  if (!effLM.tasks && !effLM.pts) {
    trend.textContent = '—';
    trend.className = '';
    trend.title = '上月没有数据，点「上月积分」填一个';
  } else {
    const pct = effLM.pts === 0 ? (cur > 0 ? 100 : 0) : Math.round((cur - effLM.pts) / effLM.pts * 100);
    trend.textContent = (pct >= 0 ? '↑ +' : '↓ ') + pct + '%';
    trend.className = pct >= 0 ? 'st-up' : 'st-down';
    trend.title = '本月 ' + cur + ' 分 vs 上月 ' + effLM.pts + ' 分（口径：' +
      (scope === 'all' ? '含待提交' : '仅已生效') + '）';
  }

  applyVisibility();   // 显示开关（关掉的模块每帧都保持隐藏）
  applyWsName();       // 名称改了/导入备份后，顶部栏和窗口标题要跟上

  /* 目标总览 / 预测 / 节奏 / 趋势：全部吃同一个 cur */
  renderGoalCard(goal, curEff, curAll, scope);
  renderForecast(goal, cur, mtasks);
  renderTempo(goal, cur);
  renderTrendCard(goal, mtasks, cur);

  // 表单默认值
  if (!$('fOwner').value) $('fOwner').value = S.settings.owner || '我';
  if (!$('monthInput').value) $('monthInput').value = m;

  // 列表
  let list;
  if (filter === 'all') list = S.tasks.slice();
  /* 「本月」视图：本月任务 + 跨月遗留的未提交。
     遗留的虽然不算本月产出，但它还等着处理，藏起来只会让人忘掉；
     卡片上有「X月遗留」标签，不会和本月任务混淆。 */
  else if (filter === 'month') {
    const carry = S.tasks.filter(t => !t.submitted && taskMonth(t) !== m);
    list = mtasks.concat(carry);
  }
  /* 「待提交」= 所有月份还没交的（跨月的也在里面，卡片右上角标了月份）；
     「已提交」= 本月的产出 */
  else if (filter === 'pending') list = S.tasks.filter(t => !t.submitted);
  else list = mtasks.filter(t => t.submitted);
  // 搜索 + 筛选（名称/类型/归属人/积分）
  list = list.filter(t => {
    if (searchKw && !(t.name || '').toLowerCase().includes(searchKw.toLowerCase())) return false;
    if (fType && !(t.types ? t.types[fType] : t.type === fType)) return false;
    if (fOwner && t.owner !== fOwner) return false;
    if (fPts) {
      const seg = fPts.split('-').map(Number);
      const p = pts(t);
      if (p < seg[0] || p > seg[1]) return false;
    }
    return true;
  });
  // 统一排序规则见 sortTasks()：未提交在上、已提交沉底
  list = sortTasks(list);

  renderPendingBar();   // 列表上方的待提交检查栏

  const uCls = { '普通': 'u-normal', '加急': 'u-high', '特急': 'u-crit' };
  $('taskList').innerHTML = list.length ? list.map(t => {
    const info = dueInfo(t);
    const chip = info ? '<span class="chip ' + info.cls + '">' + info.txt + '</span>' : '';
    /* 右上角标「这条是哪个月的任务」：
       · 上个月记的还没交 → 「11月遗留」（紫，提醒别忘）
       · 11 月下单、12 月完成 → 显示「12月」，title 说明它算 12 月的
       · 本月记的 → 淡灰「12月」 */
    const cm = String(t.createdAt || '').slice(0, 7);     // 下单月
    const tm = taskMonth(t);                              // 归属月（已提交看完成月）
    let mTxt = monthLabel(cm), mCls = '', mTip = monthLabel(cm) + '下的任务';
    if (!t.submitted && tm !== m) {
      mTxt = monthLabel(tm);          /* 行式卡窄，靠紫底 + 悬停说明，不写「遗留」二字 */
      mCls = ' other';
      mTip = monthLabel(tm) + '记的还没提交，提交后计入完成当月';
    } else if (t.submitted && cm !== tm) {
      mTxt = monthLabel(tm);
      mCls = ' xmonth';
      mTip = monthLabel(cm) + '下的单，' + monthLabel(tm) + '完成，计入 ' + monthLabel(tm);
    }
    const editingCls = (t.id === editingId) ? ' editing' : '';
    const overdueCls = (info && info.cls === 'u-crit' && !t.submitted) ? ' overdue' : '';
    /* 正在编辑的那条自动摊开，不然改着改着看不到自己改的哪条 */
    const openCls = (t.id === editingId) ? ' open' : '';
    return (
    '<div class="task ' + (t.submitted ? 'done' : '') + editingCls + overdueCls + openCls + '" data-tid="' + t.id + '">' +
      '<div class="t-top"><b class="t-name">' + esc(t.name) + '</b>' +
        '<span class="t-pts-mini">' + pts(t) + ' 分</span>' + chip +
        '<span class="t-month' + mCls + '" title="' + mTip + '">' + mTxt + '</span></div>' +
      '<div class="t-sub">' + esc(typeText(t)) + ' · <b class="t-pts">' + pts(t) + ' 分</b> · ' +
      esc(t.owner) + '</div>' +
      /* 一行四段在 430 宽下会从词组中间折断（「开始 12-04」/「09:10」分两行）。
         拆成独立的 span，靠 flex-wrap 在空隙处换行，每段都是完整的。 */
      '<div class="t-times">' +
        '<span class="tt">' + ri('time') + '开始 ' + esc(fmtShort(t.createdAt)) + '</span>' +
        '<span class="tt">' + ri('alarm') + '要求 ' + esc(t.due ? fmtShort(t.due) : '未填') + '</span>' +
        (t.submittedAt
          ? '<span class="tt">' + ri('checkCircle') + '结束 ' + esc(fmtShort(t.submittedAt)) + '</span>'
          : '') +
        (t.submittedAt && durationText(t.createdAt, t.submittedAt)
          ? '<span class="tt tt-dur">' + ri('timer') + '耗时 ' + durationText(t.createdAt, t.submittedAt) + '</span>'
          : '') +
      '</div>' +
      '<div class="t-act">' +
        (t.submitted
          ? '<span class="t-done-tag">' + ri('checkCircle') + '已提交</span>' +
            '<button class="btn undo" data-act="unsubmit" data-id="' + t.id +
            '" title="撤销提交，改回待提交（结束时间会清掉）">' + ri('undo') + '撤销</button>'
          : '<button class="btn ok" data-act="submit" data-id="' + t.id + '">' + ri('check') + '标记提交</button>') +
        '<button class="btn ghost" data-act="edit" data-id="' + t.id + '" title="重新编辑类型/负责人等">' + ri('edit') + '编辑</button>' +
        '<button class="btn del-text" data-act="del" data-id="' + t.id + '" title="删除这条记录">删除</button>' +
        (t.filePath
          ? '<button class="btn t-folder no-drag" data-act="openfolder" data-id="' + t.id +
            '" title="打开文件位置：' + esc(t.filePath) + '">' + ri('folder') + '</button>'
          : '') +
      '</div>' +
    '</div>'
    );
  }).join('') : (function () {
    const filtered = !!(searchKw || fType || fOwner || fPts);
    return '<div class="empty-box">' +
      '<i class="ri-' + (filtered ? 'filter-off-line' : 'inbox-line') + '" aria-hidden="true"></i>' +
      '<p>' + (filtered ? '没有符合当前条件的任务' : '还没有记录，先记一笔开始吧') + '</p>' +
      '<button class="empty-btn" data-empty="' + (filtered ? 'clear' : 'focus') + '">' +
        (filtered ? '清除筛选' : '去记第一笔') + '</button>' +
    '</div>';
  })();

  // 搜索/筛选面板状态同步
  const fpOwner = $('fpOwner');
  const ownerSet = [...new Set([
    ...(S.settings.owners || []),
    ...S.tasks.map(t => t.owner).filter(Boolean)
  ])];
  fpOwner.innerHTML = '<option value="">全部</option>' +
    ownerSet.map(o => '<option value="' + esc(o) + '"' + (o === fOwner ? ' selected' : '') + '>' + esc(o) + '</option>').join('');
  $('fpPts').value = fPts;
  document.querySelectorAll('#fpTypes button').forEach(b =>
    b.classList.toggle('active', b.dataset.t === fType));
  $('filterPanel').classList.toggle('show', filterPanelOpen);
  const fpT = $('fpTypes');
  if (fpT) fpT.style.display = filterPanelOpen ? '' : 'none';
  $('filterBtn').classList.toggle('on', !!(searchKw || fType || fOwner || fPts));
  const shown = list.length;
  const totalOfTab = filter === 'all' ? S.tasks.length
    : mtasks.filter(t => filter === 'pending' ? !t.submitted : t.submitted).length;
  $('fpCount').textContent = (searchKw || fType || fOwner || fPts) && shown !== totalOfTab
    ? '找到 ' + shown + ' / ' + totalOfTab + ' 条' : '';

  document.querySelectorAll('#filterTabs button').forEach(b =>
    b.classList.toggle('active', b.dataset.filter === filter));

  updateBlockSums();   // 收起状态下标题条右边的摘要跟着数据走
}

/* ==========================================================
   检查更新（读 GitHub Releases）
   ----------------------------------------------------------
   只做「查 + 提示 + 跳下载页」：不自动下载、不自动安装，
   免得在没签名的情况下把用户安装包搞坏。
   ========================================================== */
const REPO_URL = 'https://github.com/lihubas/cat-workstation';
let UPDATE_LAST = null, _updateBusy = false;

function fillAbout() {
  const auto = S.settings.autoUpdate !== false;
  if ($('setAutoUpdate')) $('setAutoUpdate').checked = auto;
  if ($('setAutoUpdateTxt')) $('setAutoUpdateTxt').textContent = auto ? '开启' : '关闭';
  const setVer = (v) => {
    const txt = 'v' + v + ' · 小鸭任务工作站';
    if ($('aboutVer')) $('aboutVer').textContent = txt;
    const foot = document.querySelector('.st-ver');
    if (foot) foot.textContent = 'v' + v;
  };
  if (window.api && window.api.appVersion) {
    window.api.appVersion().then(setVer).catch(() => {});
  }
  /* 运行方式：让你一眼看出现在跑的是哪一份（源码 / 安装版 / 便携版） */
  if (window.api && window.api.runtime) {
    window.api.runtime().then(rt => {
      const el = $('aboutRuntime');
      if (!el) return;
      const mode = rt.portable ? '便携版' : (rt.packaged ? '安装版' : '源码模式');
      const file = String(rt.exe || '').replace(/^.*[\\/]/, '');
      el.textContent = mode + ' · ' + file + (rt.packaged ? '' : '（改代码即时生效）');
      el.title = '程序：' + rt.exe + '\n应用目录：' + rt.appPath +
        '\n开机自启：' + (rt.autoLaunch ? '已开启' : '未开启');
    }).catch(() => {});
  }
  if (UPDATE_LAST) renderUpdateResult(UPDATE_LAST, false);
}

function renderUpdateResult(r, manual) {
  const row = $('updateRow'), title = $('updateTitle'), note = $('updateNote'), go = $('updateGoBtn');
  if (!row || !title || !note) return;
  if (!r) return;

  if (!r.ok) {
    /* 失败只在手动检查时露出来，自动检查静默 */
    if (!manual) return;
    row.style.display = '';
    title.textContent = '检查失败';
    note.textContent = (r.error || '网络不可用') + '。可以稍后再试，或直接去项目主页看版本。';
    if (go) go.style.display = 'none';
    return;
  }

  row.style.display = '';
  const btn = $('checkUpdateBtn');
  if (btn) btn.classList.remove('has-new');
  if (r.newer) {
    title.textContent = '发现新版本 v' + r.latest;
    note.textContent = '当前 v' + r.current + '，点右边「去下载」打开发布页';
    if (go) go.style.display = '';
    if ($('settingsBtn')) $('settingsBtn').classList.add('has-new');
    if (!manual) toast('发现新版本 v' + r.latest + '，设置 → 关于 查看', 6000);
  } else {
    title.textContent = '已是最新版本 v' + r.current;
    note.textContent = '最近检查 ' + new Date().toLocaleString('zh-CN', { hour12: false }).slice(0, 16);
    if (go) go.style.display = 'none';
    if ($('settingsBtn')) $('settingsBtn').classList.remove('has-new');
    if (manual) toast('已是最新版本');
  }
}

async function runUpdateCheck(manual) {
  if (_updateBusy) return null;
  if (!window.api || !window.api.checkUpdate) {
    if (manual) toast('当前环境不支持检查更新', 2600, 'warn');
    return null;
  }
  _updateBusy = true;
  const btn = $('checkUpdateBtn');
  const oldTxt = btn ? btn.textContent : '';
  if (manual && btn) { btn.textContent = '检查中…'; btn.disabled = true; }
  let r = null;
  try { r = await window.api.checkUpdate(); }
  catch (e) { r = { ok: false, current: '', error: '调用失败' }; }
  _updateBusy = false;
  if (manual && btn) { btn.textContent = oldTxt; btn.disabled = false; }
  UPDATE_LAST = r;
  renderUpdateResult(r, manual);
  return r;
}

/* ---------- 月度报告 ---------- */
function buildReportHTML(month) {
  const ts = S.tasks.filter(t => taskMonth(t) === month);
  const total = ts.reduce((a, t) => a + pts(t), 0);
  const dp = ts.filter(t => t.submitted).reduce((a, t) => a + pts(t), 0);
  const pp = total - dp;
  const byTypeMap = {};
  ts.forEach(t => {
    if (t.types) {
      Object.keys(t.types).forEach(k => {
        byTypeMap[k] = byTypeMap[k] || { n: 0, p: 0 };
        byTypeMap[k].n += t.types[k];
        byTypeMap[k].p += catPts(k) * t.types[k];
      });
    } else {
      byTypeMap[t.type] = byTypeMap[t.type] || { n: 0, p: 0 };
      byTypeMap[t.type].n += (t.qty || 1);
      byTypeMap[t.type].p += pts(t);
    }
  });
  const byType = Object.keys(byTypeMap).map(k => ({ k, n: byTypeMap[k].n, p: byTypeMap[k].p }));
  const owners = {};
  ts.forEach(t => { owners[t.owner] = (owners[t.owner] || 0) + pts(t); });
  const overdue = ts.filter(t => !t.submitted && t.due && t.due < todayStr()).length;

  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">' +
  '<title>月度任务报告 · ' + month + '</title><style>' +
  'body{font-family:"Microsoft YaHei",sans-serif;max-width:860px;margin:28px auto;padding:0 18px;color:#3d3128;background:#fffaf5}' +
  'h1{color:#ff7a3c}h2{font-size:17px;border-left:4px solid #ff9a5c;padding-left:9px;margin-top:26px}' +
  '.cards{display:flex;gap:12px;margin:18px 0}' +
  '.card{flex:1;background:#fff;border:1px solid #f4e7dc;border-radius:14px;padding:14px;text-align:center}' +
  '.card b{display:block;font-size:27px;color:#ff7a3c}.card.ok b{color:#4caf7d}.card.warn b{color:#ff6b6b}' +
  '.card span{font-size:13px;color:#a08a7a}' +
  'table{width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden}' +
  'th,td{border-bottom:1px solid #f4e7dc;padding:9px 10px;text-align:left;font-size:14px}' +
  'th{background:#ffefdf;color:#8a6a4a}' +
  '.tag{padding:2px 9px;border-radius:9px;font-size:12px}' +
  '.st-ok{color:#2e9e6b;font-weight:bold}.st-late{color:#e08600;font-weight:bold}' +
  '.st-over{color:#e03131;font-weight:bold}.st-wait{color:#a08a7a}' +
  '</style></head><body>' +
  '<h1>月度任务报告 · ' + month + '</h1>' +
  '<p style="color:#a08a7a;font-size:13px">生成时间：' + nowStr() + ' · 猫猫任务工作站</p>' +
  '<div class="cards">' +
    '<div class="card"><b>' + ts.length + '</b><span>任务总数</span></div>' +
    '<div class="card"><b>' + total + '</b><span>总积分</span></div>' +
    '<div class="card ok"><b>' + dp + '</b><span>已提交积分</span></div>' +
    '<div class="card warn"><b>' + pp + '</b><span>待提交积分</span></div>' +
    '<div class="card warn"><b>' + overdue + '</b><span>逾期未提交</span></div>' +
  '</div>' +
  '<h2>按类型统计</h2><table><tr><th>类型</th><th>数量</th><th>积分</th></tr>' +
  byType.map(r => '<tr><td>' + esc(catLabel(r.k)) + '</td><td>' + r.n + '</td><td>' + r.p + '</td></tr>').join('') +
  '</table>' +
  '<h2>按归属统计</h2><table><tr><th>归属人</th><th>积分</th></tr>' +
  Object.keys(owners).sort((a, b) => owners[b] - owners[a])
    .map(o => '<tr><td>' + esc(o) + '</td><td>' + owners[o] + '</td></tr>').join('') +
  '</table>' +
  '<h2>任务明细（' + ts.length + ' 条）</h2>' +
  '<table><tr><th>任务</th><th>类型×数量</th><th>积分</th><th>归属</th><th>开始时间</th><th>要求完成</th><th>结束时间</th><th>耗时</th><th>状态</th></tr>' +
  ts.map(t => {
    const late = t.submitted && t.due && t.submittedAt && t.submittedAt.slice(0, 10) > t.due;
    const status = t.submitted
      ? (late ? '<span class="st-late">逾期提交</span>' : '<span class="st-ok">按时完成</span>')
      : (t.due && t.due < todayStr() ? '<span class="st-over">已逾期</span>' : '<span class="st-wait">待提交</span>');
    return '<tr><td>' + esc(t.name) + '</td><td>' + esc(typeText(t)) + '</td><td>' + pts(t) +
      '</td><td>' + esc(t.owner) + '</td>' +
      '<td>' + esc(String(t.createdAt || '').slice(0, 16)) + '</td>' +
      '<td>' + esc(t.due || '—') + '</td>' +
      '<td>' + (t.submittedAt ? esc(String(t.submittedAt).slice(0, 16)) : '—') + '</td>' +
      '<td>' + (t.submittedAt ? esc(durationText(t.createdAt, t.submittedAt) || '—') : '—') + '</td>' +
      '<td>' + status + '</td></tr>';
  }).join('') +
  '</table></body></html>';
}

async function exportExcel() {
  const month = $('monthInput').value || monthKey();
  const p = await window.api.exportExcel(month);
  if (p) toast('已导出 ' + month + ' 任务资料（Excel），已在文件夹打开', 6000, 'download');
}
async function genReport() {
  const month = $('monthInput').value || monthKey();
  const html = buildReportHTML(month);
  if (isDesktop) {
    await window.api.generateReport(month, html);
  } else {
    const blob = new Blob([html], { type: 'text/html' });
    window.open(URL.createObjectURL(blob), '_blank');
  }
}

/* ---------- 宠物帧动画引擎（精灵图 + character.js 配置，可替换形象） ---------- */
const CHAR = window.CHARACTER || {
  sheet: 'assets/pet/sprite.png', cols: 8, rows: 9,
  display: { width: 100, height: 108 },
  anims: { idle: { row: 0, frames: 6, fps: 6 } },
  actions: [], bubbles: {}
};
const petEl = $('petSprite');
petEl.style.width = CHAR.display.width + 'px';
petEl.style.height = CHAR.display.height + 'px';
petEl.style.backgroundImage = 'url("' + CHAR.sheet + '")';
petEl.style.backgroundSize = (CHAR.display.width * CHAR.cols) + 'px ' + (CHAR.display.height * CHAR.rows) + 'px';

const ANIMS = {};
Object.keys(CHAR.anims).forEach(k => {
  const a = CHAR.anims[k];
  // 支持两种帧定义：row+frames（整行连续帧）或 seq（自定义帧序列 [[行,列],...]，可跨行编排动作）
  ANIMS[k] = {
    row: a.row || 0,
    seq: Array.isArray(a.seq) ? a.seq : null,
    f: Array.isArray(a.seq) ? a.seq.length : a.frames,
    fps: a.fps || 6,
    // loops 缺省 / 0 / 负数 = 无限循环（drag:0、sleep:-1 都表示不自动结束）
    loops: (a.loops && a.loops > 0) ? a.loops : Infinity
  };
});
const ACTIONS = (CHAR.actions || []).filter(a => ANIMS[a]);
/* Live2D 模式下的语义动作池：这些语义在任何模型上都讲得通。
   具体播哪个动作由模型自身的动作组决定（找不到对应组就随机播一个非 Idle 动作），
   运球 / 飞踢 / 变身是精灵图专属，不在此列。 */
const L2D_ACTS = ['wave', 'think', 'tired', 'look', 'jump', 'work'];
const MOTION = CHAR.motion || {};
const FXCFG = CHAR.fx || { dragLift: 18, dragSway: 8 };
/* ---------- Live2D（Cubism）渲染状态：加载成功则替换精灵图桌宠 ---------- */
let l2dModel = null, l2dActive = false, l2dRAF = 0;
let l2dCanvasSize = { w: 240, h: 340 }; // 模型画布基准尺寸（按模型宽高比计算）
/* 折叠态宠物窗口基准尺寸（与 main.js createWindow 一致），乘以 petScale 得到实际尺寸 */
const PET_W = 120, PET_H = 134;
function petCollapsedSize() {
  const s = Math.max(0.5, Math.min(2.2, Number(S.settings.petScale) || 1));
  if (l2dActive) return { w: Math.round(l2dCanvasSize.w * s), h: Math.round(l2dCanvasSize.h * s) };
  return { w: Math.round(PET_W * s), h: Math.round(PET_H * s) };
}
/* 应用桌宠缩放：缩放 #catStack 视觉尺寸，折叠态同步调整窗口（避免被裁切） */
function applyPetScale() {
  const s = Math.max(0.5, Math.min(2.2, Number(S.settings.petScale) || 1));
  const stack = $('catStack');
  if (stack) {
    stack.style.transformOrigin = 'bottom center';
    stack.style.transform = s === 1 ? 'none' : 'scale(' + s.toFixed(2) + ')';
  }
  if (isDesktop && !expanded) {
    const sz = petCollapsedSize();
    window.api.setSize(sz.w, sz.h, 'bottom-center');
  }
}
/* 启动 Live2D：若有本地模型则加载并替换精灵图；任何失败都静默回退（工作台不崩） */
async function bootLive2D() {
  /* 精灵图默认是透明（见 index.html 内联样式），任何一条提前返回的分支
     都必须把它重新显示出来，否则会白屏。 */
  const showSprite = () => { const s = $('petSprite'); if (s) s.style.opacity = '1'; };
  if (!window.initLive2D || !window.Live2DCubismCore) { showSprite(); return; }
  if (!window.api || !window.api.listL2dModels) { showSprite(); return; }
  let models;
  try { models = await window.api.listL2dModels(); } catch (e) { showSprite(); return; }
  if (!models || !models.length) { showSprite(); return; } // 没有模型目录 → 继续用精灵图小猫
  // 优先用设置里选定的形象；选定项不存在（被删或改名）时回退到第一个可用模型
  const want = S.settings.l2dModel;
  const m = (want && models.find(x => x.name === want)) || models[0];
  const dir = 'assets/l2d/' + m.name + '/';
  /* 有可用模型时立即把精灵图淡出：否则启动瞬间会先闪一下旧形象（蜡笔小新）再切换，
     视觉上就像"从蜡笔小新变过来的"。失败时下面 catch 里会重新淡入。 */
  const spEl = $('petSprite');
  if (spEl) { spEl.style.transition = 'opacity .16s ease'; spEl.style.opacity = '0'; }
  // 读模型宽高比，决定画布/窗口尺寸（纳西妲偏瘦高）
  try {
    const m3 = await (await fetch(dir + m.model3)).json();
    if (m3.Bounds && m3.Bounds.Height) {
      const aspect = m3.Bounds.Width / m3.Bounds.Height;
      l2dCanvasSize.h = 340;
      l2dCanvasSize.w = Math.max(140, Math.round(340 * aspect));
    }
  } catch (e) {}
  const canvas = $('l2dCanvas');
  canvas.width = l2dCanvasSize.w; canvas.height = l2dCanvasSize.h;
  try {
    const model = await window.initLive2D(canvas, dir, m.model3);
    // 引擎回传模型原始宽高比时据此校正画布：既不裁切，也不留大片空白
    if (model._aspect && isFinite(model._aspect) && model._aspect > 0) {
      l2dCanvasSize.h = 340;
      l2dCanvasSize.w = Math.max(120, Math.round(l2dCanvasSize.h * model._aspect));
      canvas.width = l2dCanvasSize.w;
      canvas.height = l2dCanvasSize.h;
      if (model.refit) model.refit(canvas);
    }
    // #catStack 原本是靠精灵图的内联宽高撑开的；隐藏精灵图后容器会塌陷，
    // canvas 的 width/height:100% 随之变成 0。这里给容器显式尺寸兜底。
    const stack = $('catStack');
    if (stack) {
      stack.style.width = l2dCanvasSize.w + 'px';
      stack.style.height = l2dCanvasSize.h + 'px';
    }
    l2dModel = model; l2dActive = true;
    /* 记录实际生效的模型名：台词人格、下次启动的默认形象都依赖它。
       首次运行 settings 里没有值时，这里补写一次。 */
    if (S.settings.l2dModel !== m.name) { S.settings.l2dModel = m.name; persist(); }
    $('petSprite').style.display = 'none';
    canvas.style.display = 'block';
    // 从透明淡入，避免"啪"地出现（精灵图此刻已是透明，无缝接力）
    canvas.style.opacity = '0';
    requestAnimationFrame(() => {
      canvas.style.transition = 'opacity .2s ease';
      canvas.style.opacity = '1';
    });
    if (sleeping) model.setSleep(true);
    applyPetScale(); // 按新尺寸调整折叠态窗口
    if (!model.selfDriven) l2dLoop(0); // PIXI 版自带 ticker，避免 RAF 空转
    console.log('[L2D] 模型已加载：' + m.name);
  } catch (e) {
    console.error('[L2D] 加载失败，回退精灵图：', e);
    l2dActive = false; l2dModel = null;
    canvas.style.display = 'none';
    $('petSprite').style.display = '';
    if (spEl) spEl.style.opacity = '1';   // 配合前面的淡出，回退时重新淡入
    // 交还尺寸控制权给精灵图，避免残留固定尺寸把容器撑变形
    const stack = $('catStack');
    if (stack) { stack.style.width = ''; stack.style.height = ''; }
  }
}
/* 切换桌宠形象：销毁当前实例 → 归还尺寸控制权给精灵图 → 重新加载
   （新模型缺失或加载失败时，bootLive2D 内部会自动回退到精灵图） */
function reloadLive2D() {
  /* Live2D 已停用（桌宠形象迁到独立桌面搭子窗口）。
     保留这个入口，是为了设置里那个「桌宠形象」下拉在回退后仍能用：
     恢复方法是把 init() 里的 bootLive2D() 取消注释，并把下面这行改回来。 */
  return;
  /* --- 以下为原实现，保留备查 ---
  try { if (l2dModel && l2dModel.dispose) l2dModel.dispose(); } catch (e) {}
  l2dModel = null; l2dActive = false;
  const cv = $('l2dCanvas');
  if (cv) cv.style.display = 'none';
  const sp = $('petSprite');
  if (sp) sp.style.display = '';
  const stack = $('catStack');
  if (stack) { stack.style.width = ''; stack.style.height = ''; }
  applyPetScale();
  bootLive2D();
  --- 原实现结束 --- */
}

function l2dLoop(t) {
  if (l2dModel && l2dActive) {
    try { l2dModel.tick(t); l2dModel.draw(l2dModel._gl); } catch (e) { /* 忽略单帧异常 */ }
  }
  l2dRAF = requestAnimationFrame(l2dLoop);
}

let curAnim = 'idle', curIdx = 0, curLoop = 0, curDir = 1;
let frameHold = false;   // 变身等特效需要定格某一帧
let flipX = false;       // 水平翻转（由移动方向决定）
const fxState = { lift: 0, rot: 0 }; // 被拎起的高度 / 摆动角度

const shadowEl = $('petShadow');
function updatePetTransform() {
  // 统一合成变换：翻转 + 摆动旋转 + 拎起高度，避免互相覆盖
  const t = [];
  if (flipX) t.push('scaleX(-1)');
  if (fxState.rot) t.push('rotate(' + fxState.rot.toFixed(2) + 'deg)');
  if (fxState.lift) t.push('translateY(' + (-fxState.lift).toFixed(1) + 'px)');
  petEl.style.transform = t.join(' ') || 'none';
  // 影子随高度缩小变淡
  if (shadowEl) {
    const k = Math.max(0, 1 - fxState.lift / (FXCFG.dragLift * 1.4));
    shadowEl.style.opacity = (0.28 + 0.34 * k).toFixed(2);
    shadowEl.style.transform = 'translateX(-50%) scale(' + (0.55 + 0.45 * k).toFixed(2) + ')';
  }
}

function applyFacing(m) {
  // 精灵图默认朝向与移动方向相反时水平翻转
  flipX = curDir * (m.facing || 1) < 0;
  updatePetTransform();
}

/* 切换动作；hold >= 0 时定格在该帧（供变身特效摆姿势用） */
function setAnim(name, hold) {
  curAnim = name;
  curIdx = hold >= 0 ? hold : 0;
  curLoop = 0;
  frameHold = hold >= 0;
}

function playFrame() {
  const a = ANIMS[curAnim];
  const cell = a.seq ? a.seq[curIdx] : [a.row, curIdx];
  petEl.style.backgroundPosition = -(cell[1] * CHAR.display.width) + 'px ' + (-(cell[0] * CHAR.display.height)) + 'px';
  // 移动类动作：同步推动窗口在桌面上位移
  const m = MOTION[curAnim];
  if (m && m.px && isDesktop && !expanded && !document.hidden) window.api.moveBy(curDir * m.px, 0);
  // 飞踢：身后拉出速度线
  if (curAnim === 'flykick' && !frameHold) spawnStreaks();
  if (frameHold) return; // 定格帧不推进
  curIdx++;
  if (curIdx >= a.f) {
    curIdx = 0;
    if (curAnim !== 'idle' && curLoop + 1 >= a.loops) {
      setAnim(sleeping ? 'sleep' : 'idle');   // 动作播完回到待机（就寝中则继续睡）
      flipX = false;     // 恢复默认朝向
      updatePetTransform();
    } else {
      curLoop++;
    }
  }
}
function tick() {
  playFrame();
  setTimeout(tick, 1000 / ANIMS[curAnim].fps);
}
tick();

/* 嘎嘎叫 */
let audioCtx = null;
function quack() {
  if (expanded || document.hidden) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime;
    [0, 0.22].forEach((off, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sawtooth';
      const t = t0 + off;
      o.frequency.setValueAtTime(i ? 340 : 380, t);
      o.frequency.exponentialRampToValueAtTime(160, t + 0.16);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.2);
    });
  } catch {}
}
function showBubble(txt, icon) {
  const b = $('meowBubble');
  setIconText(b, icon || null, txt || '嘎～');
  b.classList.add('show');
  setTimeout(() => b.classList.remove('show'), 1600);
}
/* 好感度指示（持久化在 settings.affection，0~100） */
function updateAffection() {
  const el = $('catAffection');
  if (!el) return;
  const a = Number(S.settings.affection) || 0;
  setIconText(el, 'heart', String(a));
  el.title = '好感度 ' + a + ' / 100（右键桌宠 → 喂点零食）';
  el.style.display = a > 0 ? '' : 'none';
}
/* 喂食：零食飞入 → 好感度 +6（上限 100）→ 宠物开心弹跳 + 台词 */
function feedPet() {
  if (expanded) return;
  const fx = $('fxLayer');
  if (!fx) return;
  const snack = document.createElement('div');
  snack.className = 'fx-snack';
  snack.appendChild(iconNode('cake'));
  fx.appendChild(snack);
  requestAnimationFrame(() => snack.classList.add('fly'));
  setTimeout(() => {
    snack.remove();
    let a = Math.min(100, (Number(S.settings.affection) || 0) + 6);
    S.settings.affection = a;
    persist();
    updateAffection();
    petEl.classList.remove('fx-squash'); void petEl.offsetWidth; petEl.classList.add('fx-squash');
    sfxChime();
    showBubble(pickLine('feed') || '好吃！好感度 +6');
    if (l2dActive && l2dModel) l2dModel.startRandomMotion('Tap花', 2); // Live2D 也开心一下
    else if (curAnim === 'idle' || curAnim === 'sleep') setAnim('jump'); // 精灵图开心跳一下
  }, 520);
}

/* ---------- 天气感知（参考仓库「时间与天气」：免 key 的 Open-Meteo） ---------- */
let weatherCache = null; // { city, temp, code, icon, text, fetchedAt } 或 { ok:false }
function wmoInfo(code) {
  const m = {
    0: ['wSun', '晴'], 1: ['wPartly', '晴间多云'], 2: ['wCloudy', '多云'], 3: ['wCloud', '阴'],
    45: ['wFog', '雾'], 48: ['wFog', '雾凇'],
    51: ['wDrizzle', '毛毛雨'], 53: ['wDrizzle', '毛毛雨'], 55: ['wDrizzle', '毛毛雨'],
    56: ['wRain', '冻雨'], 57: ['wRain', '冻雨'],
    61: ['wRain', '小雨'], 63: ['wRain', '中雨'], 65: ['wRain', '大雨'],
    66: ['wRain', '冻雨'], 67: ['wRain', '冻雨'],
    71: ['wSnow', '小雪'], 73: ['wSnow', '中雪'], 75: ['wSnow', '大雪'], 77: ['wSnow', '雪粒'],
    80: ['wShower', '阵雨'], 81: ['wShower', '阵雨'], 82: ['wThunder', '强阵雨'],
    85: ['wSnow', '阵雪'], 86: ['wSnow', '阵雪'],
    95: ['wThunder', '雷阵雨'], 96: ['wThunder', '雷阵雨'], 99: ['wThunder', '雷阵雨']
  };
  const v = m[code] || ['wUnknown', '未知'];
  return { icon: v[0], text: v[1] };
}
function updateWeatherChip() {
  const el = $('catWeather');
  if (!el) return;
  if (weatherCache && weatherCache.ok !== false) {
    setIconText(el, weatherCache.icon, weatherCache.temp + '° ' + weatherCache.city);
    el.title = weatherCache.text + ' · ' + weatherCache.city + '（右键/设置可改城市）';
    el.style.display = '';
  } else {
    setIconText(el, 'wPartly', '--');
    el.title = '天气获取失败（检查网络或城市名，设置里可改）';
  }
}
async function refreshWeather() {
  const city = (S.settings.city || '').trim() || '杭州';
  if (!window.api || !window.api.getWeather) return;
  try {
    const r = await window.api.getWeather(city);
    if (r && r.ok) {
      const info = wmoInfo(r.code);
      weatherCache = { city: r.city, temp: r.temp, code: r.code, icon: info.icon, text: info.text, fetchedAt: r.fetchedAt };
    } else {
      weatherCache = { ok: false };
    }
  } catch (e) {
    weatherCache = { ok: false };
  }
  updateWeatherChip();
}
function weatherTip() { // 下班 / 空闲时结合天气的小贴士
  if (!weatherCache || weatherCache.ok === false) return '';
  const t = weatherCache.text;
  if (t.indexOf('雨') >= 0) return '今天下雨，记得带伞再走～';
  if (t.indexOf('雪') >= 0) return '下雪啦，路上慢点～';
  if (t.indexOf('雷') >= 0) return '有雷阵雨，注意安全～';
  if (weatherCache.temp >= 33) return '好热，记得多喝水～';
  if (weatherCache.temp <= 5) return '好冷，多穿点再出门～';
  return '今天' + t + '，' + weatherCache.temp + '°，天气不错～';
}
/* ---------- 气泡颜色自定义 ---------- */
function shadeHex(hex, pct) {
  let h = (hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map(x => x + x).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  const f = v => Math.max(0, Math.min(255, Math.round(v + (pct / 100) * 255)));
  return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
}
function inkFor(hex) {
  let h = (hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map(x => x + x).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.55 ? '#ffffff' : '#6b5644';
}
function applyBubbleColor() {
  const c = (S.settings.bubbleColor || '#ffffff').trim() || '#ffffff';
  const root = document.documentElement.style;
  root.setProperty('--bubble-bg', c);
  root.setProperty('--bubble-border', shadeHex(c, -14));
  root.setProperty('--bubble-ink', inkFor(c));
}

/* ---------- 深夜自动就寝（参考仓库「深夜就寝提醒」） ---------- */
let sleeping = false, zzzTimer = null;
function scheduleZzz() {
  clearTimeout(zzzTimer);
  zzzTimer = setTimeout(() => {
    if (!sleeping) return;
    if (!expanded) showBubble('Zzz…', 'zzz');
    scheduleZzz();
  }, 12000 + Math.random() * 6000);
}
function checkSleep() {
  const t = S.settings.sleepTime || '23:00';
  if (!/^\d{1,2}:\d{2}$/.test(t)) return;
  const [h, m] = t.split(':').map(Number);
  const sleepMins = h * 60 + m;
  const wakeMins = 7 * 60; // 早 7:00 自动醒来
  const cur = new Date().getHours() * 60 + new Date().getMinutes();
  const shouldSleep = cur >= sleepMins || cur < wakeMins;
  if (shouldSleep && !sleeping && !expanded && (ANIMS.sleep || l2dActive)) {
    sleeping = true;
    if (l2dActive && l2dModel) l2dModel.setSleep(true); else setAnim('sleep');
    showBubble('Zzz… 好晚了，我去睡啦', 'zzz');
    scheduleZzz();
  } else if (!shouldSleep && sleeping) {
    sleeping = false;
    clearTimeout(zzzTimer);
    if (l2dActive && l2dModel) l2dModel.setSleep(false); else setAnim('idle');
    showBubble('早安！新的一天加油～', 'sun');
  }
}

/* ---------- 合成音效（拎起/蓄力/闪光/变身/光波/落地） ---------- */
function tone(freq, t0, dur, type, vol, slideTo) {
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol || 0.07, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(audioCtx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}
function sfxReady() {
  if (expanded || document.hidden) return null;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
  } catch { return null; }
}
function sfxPick()  { const c = sfxReady(); if (c) tone(300, c.currentTime, 0.14, 'sine', 0.08, 620); }
function sfxDrop()  { const c = sfxReady(); if (c) tone(320, c.currentTime, 0.12, 'sine', 0.09, 120); }
function sfxCharge(){ const c = sfxReady(); if (c) tone(90,  c.currentTime, 0.55, 'sawtooth', 0.05, 220); }
function sfxFlash() { const c = sfxReady(); if (c) tone(880, c.currentTime, 0.12, 'square', 0.06, 2200); }
function sfxOrb()   { const c = sfxReady(); if (c) tone(200, c.currentTime, 0.85, 'sine', 0.05, 750); }
function sfxChime() {
  const c = sfxReady(); if (!c) return;
  const t = c.currentTime;
  [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.14, 'triangle', 0.09));
}
function sfxBeam() {
  const c = sfxReady(); if (!c) return;
  const t = c.currentTime;
  tone(950, t, 0.38, 'sawtooth', 0.1, 170);
  tone(1400, t + 0.04, 0.3, 'square', 0.05, 300);
}

const _lastLine = {};
/* 当前生效的台词表：Live2D 模型优先用自己的 persona（按模型目录名匹配），
   没有对应人格时回落到精灵图（蜡笔小新）的台词。 */
function activePersona() {
  if (!l2dActive) return null;
  const pid = S.settings.l2dModel || '';
  return (window.L2D_PERSONAS || {})[pid] || null;
}
function pickLine(act) {
  const persona = activePersona();
  const dlg = (persona && persona.dialogues) || CHAR.dialogues || {};
  const bub = (persona && persona.bubbles) || CHAR.bubbles || {};
  const pool = dlg[act] || (bub[act] ? [bub[act]] : []);
  if (!pool.length) return '';
  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && pick === _lastLine[act]) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
  _lastLine[act] = pick;
  return pick;
}

/* 随机动作调度：每 9~18 秒做一件事 */
function scheduleAction() {
  setTimeout(() => {
    if (!expanded && !document.hidden) {
      if (sleeping) { scheduleAction(); return; } // 就寝中：不打随机动作，只循环 Zzz
      if (fxLock || dragging || falling) { scheduleAction(); return; } // 变身/拖拽/坠落中不打断
      // 安静待着模式 或 右键菜单打开时：不做随机动作/气泡
      if ((S.settings.petMode || 'wander') === 'quiet' || $('petMenu').classList.contains('show')) { scheduleAction(); return; }
      // 偶尔（约 12%）变身动感超人 —— 仅精灵图模式（Live2D 没有对应特效帧，会画错）
      if (!l2dActive && Math.random() < 0.12) { playHenshin(); scheduleAction(); return; }
      // Live2D 用语义动作池（运球/飞踢是精灵图专属，模型没有对应动作）
      const act = l2dActive
        ? L2D_ACTS[Math.floor(Math.random() * L2D_ACTS.length)]
        : ACTIONS[Math.floor(Math.random() * ACTIONS.length)];
      if (l2dActive && l2dModel) {
        // 直接播模型自己的动作；不做窗口位移（模型没有走路帧，平移会很怪）
        l2dModel.startRandomMotion(act, 2);
      } else if (act && ANIMS[act]) {
        const m = MOTION[act];
        if (m && m.px && isDesktop && window.api.getTravel) {
          // 移动类动作：先看屏幕两侧剩余空间，往空间够（更大）的一侧走
          window.api.getTravel().then(t => {
            const travel = m.px * ANIMS[act].f * (ANIMS[act].loops || 1);
            if (t && t.freeRight >= travel && t.freeLeft >= travel)
              curDir = Math.random() < 0.5 ? 1 : -1;
            else if (t && t.freeRight >= travel) curDir = 1;
            else if (t && t.freeLeft >= travel) curDir = -1;
            else curDir = t ? (t.freeRight >= t.freeLeft ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1);
            applyFacing(m);
            curAnim = act; curIdx = 0; curLoop = 0;
          }).catch(() => { curAnim = act; curIdx = 0; curLoop = 0; });
        } else {
          curAnim = act; curIdx = 0; curLoop = 0;
        }
      }
      const line = pickLine(act);
      // 鸭子音效是精灵图小新的专属，Live2D 换成中性的清脆提示音
      if (act === 'wave') { if (line) showBubble(line); l2dActive ? sfxChime() : quack(); }
      else if (line) showBubble(line);
      else if (Math.random() < 0.4) {
        // 更自然的空闲碎碎念：约 1/4 概率结合天气说话
        const s = (Math.random() < 0.25 && weatherCache && weatherCache.ok !== false)
          ? weatherTip() : pickLine('say');
        if (s) showBubble(s);
      }
    }
    scheduleAction();
  }, 9000 + Math.random() * 9000);
}
scheduleAction();

/* ---------- 工作台切换（CCTV1 计分 / CCTV5 AI 工具箱） ---------- */
/* AI 工具数据来自 ai-bot.cn（assets/ai/tools.js，由 parse_aibot.js 生成，可重新抓取刷新）
   字段：n 名称 / d 简介 / u 网址 / k 图标文件名 / x=1 内嵌受限、直接用外部浏览器打开 */
const AI_CATS = (window.AI_TOOLS && window.AI_TOOLS.length) ? window.AI_TOOLS : [
  { id: 'chat', name: '聊天助手', tools: [
    { n: 'DeepSeek', d: '国产之光，推理能力强', u: 'https://chat.deepseek.com', k: 's1', x: 0 },
    { n: 'Kimi', d: '超长文本阅读与文件解析', u: 'https://www.kimi.com', k: 's2', x: 0 },
    { n: '豆包', d: '字节跳动出品，完全免费', u: 'https://www.doubao.com/chat', k: 's3', x: 0 },
    { n: '腾讯元宝', d: '腾讯混元大模型，全能助手', u: 'https://yuanbao.tencent.com', k: 's4', x: 0 }
  ] }
];
/* 图标缺失时的品牌色块（按名称取色，保证视觉一致） */
const TILE_COLORS = ['#4D6BFE', '#00c8b3', '#ff7a3c', '#7c3aed', '#16a34a', '#0ea5e9', '#f43f5e', '#8b5cf6'];
function tileColor(name) {
  let h = 0;
  for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length];
}
function curAiCat() { return AI_CATS.some(c => c.id === S.settings.aiCat) ? S.settings.aiCat : 'chat'; }
function renderAiCats() {
  const cur = curAiCat();
  $('aiCats').innerHTML = AI_CATS.map(c =>
    '<div class="ai-cat' + (c.id === cur ? ' active' : '') + '" data-cat="' + c.id + '">' + c.name + '</div>'
  ).join('');
}
function renderAiGrid() {
  const cat = AI_CATS.find(c => c.id === curAiCat()) || AI_CATS[0];
  $('aiGrid').innerHTML = cat.tools.map(t =>
    '<div class="ai-card" data-url="' + t.u + '" data-name="' + t.n + '" data-x="' + (t.x ? 1 : 0) + '" title="' + t.d + '">' +
      '<span class="ai-ico" style="background:' + tileColor(t.n) + '">' +
        '<img class="ai-ico-img" src="assets/ai/' + t.k + '.png" data-ch="' + String(t.n).slice(0, 1) + '" alt="" draggable="false">' +
      '</span>' +
      '<span class="ai-info"><b>' + t.n + '</b><i>' + t.d + '</i></span>' +
      (t.x ? '<span class="ai-ext" title="内嵌受限，用浏览器打开">' + ri('globe') + '</span>' : '') +
    '</div>'
  ).join('');
  // 图标缺失时回退为首字色块，避免出现裂图
  $('aiGrid').querySelectorAll('.ai-ico-img').forEach(img => {
    img.addEventListener('error', () => {
      img.style.display = 'none';
      img.parentNode.textContent = img.dataset.ch || 'AI';
    });
  });
}

/* ---------- AI 应用内嵌（webview，尺寸贴合工作台面板） ---------- */
let aiZoom = 1;
function setAiZoom(z) {
  aiZoom = Math.min(2.5, Math.max(0.4, z));
  $('aiZoomVal').textContent = Math.round(aiZoom * 100) + '%';
  const wv = $('aiWeb');
  if (wv && wv.setZoomFactor) { try { wv.setZoomFactor(aiZoom); } catch {} }
}
let aiCur = null;    // 当前内嵌应用 { name, url }
let aiClosing = false; // 主动关闭中，避免把 stop() 造成的失败当成加载失败
function openExternalApp(name, url) { // 用系统默认浏览器打开
  if (isDesktop && window.api.openExternal) window.api.openExternal(url);
  else window.open(url, '_blank');
}
function openAiApp(name, url, forceExternal) {
  if (forceExternal || !isDesktop || !$('aiWeb')) { openExternalApp(name, url); return; }
  aiCur = { name, url };
  setExpanded(true); // 面板尺寸即工作台页面大小，webview 铺满
  $('aiFrameTitle').textContent = name;
  $('aiLoading').classList.remove('slow');
  $('aiLoadingTxt').textContent = '正在进入应用…';
  $('aiLoadingRetry').style.display = 'none';
  $('aiLoadingBrowser').style.display = 'none';
  $('aiLoading').classList.add('show');
  startAiLoadWatch();
  const wv = $('aiWeb');
  wv.setAttribute('src', url);
  $('aiBox').style.display = 'none';
  $('aiFrame').style.display = 'flex';
  document.body.classList.add('ai-open'); // 面板内容区改为不滚动，内嵌页占满
  setAiZoom(1);
}
/* 内嵌 webview 一直转圈不会触发 did-fail-load（比如目标站点只挂了个空白页），
   所以再加一道超时：15 秒还没好就把「正在进入」换成能自救的按钮。 */
let aiLoadTimer = 0;
function startAiLoadWatch() {
  clearTimeout(aiLoadTimer);
  aiLoadTimer = setTimeout(() => {
    if ($('aiFrame').style.display !== 'flex') return;
    if (!$('aiLoading').classList.contains('show')) return;
    $('aiLoadingTxt').textContent = '超过 15 秒还没加载出来，可能网络不通或被站点拦了。';
    $('aiLoadingRetry').style.display = '';
    $('aiLoadingBrowser').style.display = '';
    $('aiLoading').classList.add('slow');
  }, 15000);
}
function stopAiLoadWatch() { clearTimeout(aiLoadTimer); aiLoadTimer = 0; }

function closeAiApp() {
  if ($('aiFrame').style.display !== 'flex') return;
  aiClosing = true;
  stopAiLoadWatch();
  $('aiFrame').style.display = 'none';
  $('aiBox').style.display = 'flex';
  document.body.classList.remove('ai-open');
  const wv = $('aiWeb');
  if (wv) { try { wv.stop(); wv.removeAttribute('src'); } catch {} }
  setTimeout(() => { aiClosing = false; }, 300);
}
function bindAiFrame() {
  if (!isDesktop) return;
  $('aiBack').addEventListener('click', closeAiApp);
  $('aiBrowser').addEventListener('click', () => { if (aiCur) openExternalApp(aiCur.name, aiCur.url); });
  $('aiZoomIn').addEventListener('click', () => setAiZoom(aiZoom * 1.1));
  $('aiZoomOut').addEventListener('click', () => setAiZoom(aiZoom / 1.1));
  $('aiZoomFit').addEventListener('click', () => setAiZoom(1)); // 等比例还原 100%
  const wv = $('aiWeb');
  wv.addEventListener('did-start-loading', () => $('aiLoading').classList.add('show'));
  wv.addEventListener('did-stop-loading', () => {
    stopAiLoadWatch();
    $('aiLoading').classList.remove('show');
  });
  $('aiLoadingRetry').addEventListener('click', () => {
    if (!aiCur) return;
    openAiApp(aiCur.name, aiCur.url);
  });
  $('aiLoadingBrowser').addEventListener('click', () => {
    if (aiCur) openExternalApp(aiCur.name, aiCur.url);
  });
  wv.addEventListener('dom-ready', () => { try { wv.setZoomFactor(aiZoom); } catch {} });
  // 内嵌打不开（被站点拦截/证书/网络）时自动改用浏览器打开
  wv.addEventListener('did-fail-load', e => {
    if (aiClosing || !aiCur || !e.errorCode || e.errorCode >= 0) return;
    const cur = aiCur;
    closeAiApp();
    openExternalApp(cur.name, cur.url);
  });
}
function applyPlatform() {
  const ws = S.settings.platform || 'cctv1';
  const wsTxt = $('wsBtnTxt');
  if (wsTxt) wsTxt.textContent = ws === 'cctv5' ? 'CCTV5' : 'CCTV1';
  // 注意：#aiView 的 CSS 默认 display:none，内联样式必须显式赋值；用 flex 让内容撑满面板高度
  /* 主视图是纵向 flex：block 会让 #blocks 失高、整页开始滚 */
  $('scoreView').style.display = ws === 'cctv5' ? 'none' : 'flex';
  $('aiView').style.display = ws === 'cctv5' ? 'flex' : 'none';
  if (ws !== 'cctv5') closeAiApp(); // 切走工作台时退出内嵌应用
}
function bindWs() {
  $('wsBtn').addEventListener('click', () => {
    const cur = S.settings.platform || 'cctv1';
    $('wsMenu').querySelectorAll('.ws-item').forEach(it =>
      it.classList.toggle('active', it.dataset.ws === cur));
    const open = $('wsMenu').classList.toggle('show');
    $('wsBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  $('wsMenu').addEventListener('click', e => {
    const it = e.target.closest('.ws-item');
    if (!it) return;
    S.settings.platform = it.dataset.ws; persist();
    $('wsMenu').classList.remove('show');
    $('wsBtn').setAttribute('aria-expanded', 'false');
    applyPlatform();
  });
  document.addEventListener('mousedown', e => { // 点击别处关闭下拉
    if (!e.target.closest('.ws-wrap')) $('wsMenu').classList.remove('show');
  });
  $('aiCats').addEventListener('click', e => {
    const it = e.target.closest('.ai-cat');
    if (!it) return;
    S.settings.aiCat = it.dataset.cat; persist();
    renderAiCats(); renderAiGrid();
  });
  $('aiGrid').addEventListener('click', e => {
    const card = e.target.closest('.ai-card');
    if (!card) return;
    // 内嵌受限的工具（地球图标标记）直接用浏览器打开，其余在工作台内打开
    openAiApp(card.dataset.name, card.dataset.url, card.dataset.x === '1');
  });
  bindAiFrame();
}

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  $('addBtn').addEventListener('click', addTask);
  $('cancelEditBtn').addEventListener('click', cancelEdit); // 放弃编辑，回到新建模式
  $('fName').addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });
  $('collapseBtn').addEventListener('click', () => setExpanded(false));
  $('reportBtn').addEventListener('click', genReport);
  $('excelBtn').addEventListener('click', exportExcel); // 导出 Excel
  if (isDesktop) $('quitBtn').addEventListener('click', () => window.api.quit());
  else $('quitBtn').style.display = 'none';

  /* 待提交清单可能挂在目标卡里、也可能退回列表区，两个容器都绑一遍。
     innerHTML 每次重建，所以监听器必须挂在容器上（事件委托）。 */
  ['gcPending', 'pendingBar'].forEach(id => {
    const host = $(id);
    if (!host) return;
    host.addEventListener('click', e => {
      if (e.target.closest('#pbToggle')) {
        setFilter('pending');       // 明细交给「待提交」页签，这里只做入口
        scrollToTasks();
        return;
      }
      const sb = e.target.closest('[data-pb-submit]');
      if (sb) { submitTask(sb.dataset.pbSubmit); return; }
      if (e.target.closest('#pbAll')) { submitAllPending(); return; }
    });
  });

  $('taskList').addEventListener('click', e => {
    const eb = e.target.closest('[data-empty]');
    if (eb) {
      if (eb.dataset.empty === 'clear') {
        searchKw = ''; fType = ''; fOwner = ''; fPts = '';
        filterPanelOpen = false;
        if ($('searchInput')) $('searchInput').value = '';
        render();
      } else if ($('fName')) {
        $('fName').scrollIntoView({ block: 'center' });
        $('fName').focus();
      }
      return;
    }
    const btn = e.target.closest('button[data-act]');
    if (!btn) {
      /* 点卡片主体 = 摊开/收起这条的详情（详情里才有编辑、删除、文件位置） */
      const top = e.target.closest('.t-top');
      if (top) {
        const card = top.closest('.task');
        if (card) card.classList.toggle('open');
      }
      return;
    }
    const id = btn.dataset.id;
    if (btn.dataset.act === 'submit') {
      submitTask(id);
    } else if (btn.dataset.act === 'unsubmit') {
      /* 撤销提交：submittedAt 必须一起清掉。
         留着的话「已提交」取消了但结束时间还在，耗时会算成负数或恒久。 */
      const t = S.tasks.find(x => x.id === id);
      if (t && t.submitted) {
        t.submitted = false;
        t.submittedAt = null;
        persist(); render();
        toast('已撤销提交，这条回到待提交', 2200, 'undo');
      }
    } else if (btn.dataset.act === 'del') {
      if (confirm('确定删除这条任务记录吗？')) {
        S.tasks = S.tasks.filter(x => x.id !== id);
        if (editingId === id) cancelEdit(); // 删掉正在编辑的，退出编辑态
        persist(); render();
      }
    } else if (btn.dataset.act === 'edit') {
      startEdit(id);
    } else if (btn.dataset.act === 'openfolder') {
      const t = S.tasks.find(x => x.id === id);
      if (t && t.filePath) {
        if (isDesktop && window.api.openPath) {
          window.api.openPath(t.filePath).then(ok => {
            if (!ok) alert('该路径不存在，可能已被移动或删除：\n' + t.filePath);
          });
        } else {
          alert('桌面版才支持打开文件位置：\n' + t.filePath);
        }
      }
    }
  });

  $('filterTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-filter]');
    if (b) setFilter(b.dataset.filter);
  });

  // 统计大卡下钻：点数字直达对应列表（对标 Linear 的 drill-through）
  $('stTasks').addEventListener('click', () => { setFilter('month'); scrollToTasks(); });
  $('stPending').addEventListener('click', () => { setFilter('pending'); scrollToTasks(); });
  $('stDone').addEventListener('click', () => { setFilter('done'); scrollToTasks(); });

  // 今日到期徽章：点开待提交列表（已按截止日升序，逾期自动置顶）
  $('dueBadge').addEventListener('click', () => { setFilter('pending'); scrollToTasks(); });

  // 搜索 + 筛选面板
  $('searchInput').addEventListener('input', () => { searchKw = $('searchInput').value.trim(); render(); });
  $('filterBtn').addEventListener('click', () => { filterPanelOpen = !filterPanelOpen; render(); });
  $('fpTypes').addEventListener('click', e => {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    fType = b.dataset.t === fType ? '' : b.dataset.t; // 再点一次取消
    render();
  });
  $('fpOwner').addEventListener('change', () => { fOwner = $('fpOwner').value; render(); });
  $('fpPts').addEventListener('change', () => { fPts = $('fpPts').value; render(); });
  $('fpClear').addEventListener('click', () => {
    searchKw = ''; fType = ''; fOwner = ''; fPts = '';
    $('searchInput').value = '';
    render();
  });

  // 文件位置浏览（选文件夹）
  $('pickPathBtn').addEventListener('click', () => {
    if (isDesktop && window.api.pickFolder) {
      window.api.pickFolder().then(p => { if (p) $('fPath').value = p; });
    } else {
      alert('桌面版才支持选择文件夹，可直接粘贴路径');
      $('fPath').focus();
    }
  });

  // 一键作图：用系统浏览器打开设置里的网址
  $('artBtn').addEventListener('click', () => {
    let u = (S.settings.artUrl || '').trim();
    if (!u) {
      openSettings();
      $('setArtInput').focus();
      return;
    }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    if (isDesktop) window.api.openExternal(u);
    else window.open(u, '_blank');
  });

  // 类型多选联动
  /* 类型勾选/数量：用事件委托，不能逐个绑定 ——
     renderTypePicker() 会按配置重建这三个控件，逐个绑的监听器会随 DOM 一起丢掉。 */
  if ($('typePicker')) {
    $('typePicker').addEventListener('change', e => {
      const c = e.target.closest('.tChk');
      if (!c) return;
      const q = document.querySelector('.tQty[data-q="' + c.dataset.t + '"]');
      if (q) q.disabled = !c.checked;
      syncTypeCards();
      updateTypeSum();
    });
    $('typePicker').addEventListener('input', e => {
      if (e.target.classList && e.target.classList.contains('tQty')) updateTypeSum();
    });
  }

  // 统计值点击编辑（上月任务/上月积分/本月目标）→ 弹窗编辑
  $('stLastTasks').addEventListener('click', () => {
    const e = effectiveLastMonth();
    openEditModal('编辑上月任务量', e.tasks, v => setLMOverride('tasks', v));
  });
  $('stLastPts').addEventListener('click', () => {
    const e = effectiveLastMonth();
    openEditModal('编辑上月积分', e.pts, v => setLMOverride('pts', v));
  });
  // 设定本月目标：点差额数字或下面那行小字都行
  const askGoal = () => {
    openEditModal('设置本月积分目标', S.settings.monthGoal || '', v => {
      S.settings.monthGoal = v; // null = 清除目标
      persist(); render();
    });
  };
  if ($('gcLeft')) $('gcLeft').addEventListener('click', askGoal);
  if ($('gcLine')) $('gcLine').addEventListener('click', askGoal);
  // 显式入口：光靠「数字可点」没人会发现
  if ($('gcSet')) $('gcSet').addEventListener('click', askGoal);

  // 口径切换：仅已生效 / 含待审核
  if ($('scopeChips')) {
    $('scopeChips').addEventListener('click', e => {
      const b = e.target.closest('button[data-scope]');
      if (!b) return;
      S.settings.scoreScope = b.dataset.scope === 'all' ? 'all' : 'effective';
      persist(); render();
    });
  }

  // 趋势卡片折叠（与其它区块共用同一份 settings.fold 状态）
  if ($('trendHead')) {
    $('trendHead').addEventListener('click', e => {
      if (e.target.closest && e.target.closest('.blk-tool')) return;
      toggleFold('trend');
    });
  }

  // 点「每日额度」直达工作日设置（否则那一格的虚线下划线会误导成可点但没反应）
  if ($('stPerDay')) {
    $('stPerDay').addEventListener('click', () => {
      openSettings();
      const box = $('wdPicker');
      if (box) setTimeout(() => {
        if (box.scrollIntoView) box.scrollIntoView({ block: 'center' });
      }, 120);
    });
  }

  // 编辑弹窗
  $('emOk').addEventListener('click', commitEditModal);
  $('emCancel').addEventListener('click', closeEditModal);
  $('emInput').addEventListener('keydown', e => { if (e.key === 'Enter') commitEditModal(); });

  // 设置弹窗（昵称 + 主题色）
  $('arrangeBtn').addEventListener('click', () => setArranging(!arranging));
  $('checkUpdateBtn').addEventListener('click', () => runUpdateCheck(true));
  $('updateGoBtn').addEventListener('click', () => {
    const u = (UPDATE_LAST && UPDATE_LAST.url) || (REPO_URL + '/releases');
    if (window.api && window.api.openExternal) window.api.openExternal(u);
  });
  $('openRepoBtn').addEventListener('click', () => {
    if (window.api && window.api.openExternal) window.api.openExternal(REPO_URL);
  });
  $('openLicenseBtn').addEventListener('click', () => {
    if (window.api && window.api.openExternal) window.api.openExternal(REPO_URL + '#免责声明--disclaimer');
  });
  $('setAutoUpdate').addEventListener('change', () => {
    S.settings.autoUpdate = $('setAutoUpdate').checked;
    $('setAutoUpdateTxt').textContent = S.settings.autoUpdate ? '开启' : '关闭';
    persist();
  });
  $('moreDataBtn').addEventListener('click', toggleMore);
  $('searchToggle').addEventListener('click', toggleSearch);
  $('moreOptBtn').addEventListener('click', () => toggleAddMore());
  $('settingsBtn').addEventListener('click', openSettings);
  if ($('setBack')) $('setBack').addEventListener('click', closeSettings);
  bindSettingsNav();
  // 类型编辑器：边改边更新下面那行说明（实时预览每个类型多少分）
  if ($('rateEditor')) {
    $('rateEditor').addEventListener('input', updateRateHint);
    /* 增删类型只改 DOM，点「保存」才落盘 —— 这样「取消」能整体撤销 */
    $('rateEditor').addEventListener('click', e => {
      const del = e.target.closest('.rate-del');
      if (del) {
        const row = del.closest('.rate-row');
        if (!row) return;
        const id = row.dataset.id;
        const rowLabel = (row.querySelector('.rate-label').value || '').trim() || '这个类型';
        const used = S.tasks.filter(t => (t.types ? !!t.types[id] : t.type === id)).length;
        if (used > 0) {
          alert('「' + rowLabel + '」已经用在 ' + used + ' 个任务里，删掉会让那些任务的分变成 0，所以不允许删除。\n可以改个标签继续用。');
          return;
        }
        if (document.querySelectorAll('#rateEditor .rate-row').length <= 1) {
          alert('至少要保留一个类型。');
          return;
        }
        row.remove();
        updateRateHint();
        return;
      }
      if (e.target.closest('#rateAdd')) {
        const box = $('rateEditor');
        const addBtn = $('rateAdd');
        if (!box || !addBtn) return;
        const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
        const wrap = document.createElement('div');
        wrap.innerHTML = rateRowHTML(id, '新类型', 0, '个');
        const row = wrap.firstChild;
        box.insertBefore(row, addBtn);
        updateRateHint();
        const lb = row.querySelector('.rate-label');
        if (lb) { lb.focus(); lb.select(); }
      }
    });
  }
  // 显示开关：改了就存、立即生效，不等「保存」
  if ($('hideEditor')) {
    $('hideEditor').addEventListener('change', e => {
      const c = e.target.closest('.hide-chk');
      if (!c) return;
      S.settings.hide = S.settings.hide || {};
      S.settings.hide[c.dataset.k] = !c.checked;
      const txt = c.parentElement ? c.parentElement.querySelector('.switch-txt') : null;
      if (txt) txt.textContent = c.checked ? '显示' : '隐藏';
      persist();
      applyVisibility();
    });
  }
  $('setCancel').addEventListener('click', closeSettings);

  // 数据备份 / 恢复（桌面版走 dialog；浏览器预览用下载兜底）
  $('backupBtn').addEventListener('click', async () => {
    if (isDesktop && window.api.backupData) {
      const p = await window.api.backupData();
      if (p) alert('已导出备份到：\n' + p);
    } else {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '猫猫工作站备份-' + todayStr() + '.json';
      a.click();
      URL.revokeObjectURL(a.href);
    }
  });
  $('restoreBtn').addEventListener('click', async () => {
    if (!confirm('导入将覆盖当前所有任务数据，确定继续吗？')) return;
    if (isDesktop && window.api.restoreData) {
      const ok = await window.api.restoreData();
      if (ok) { S = await window.api.loadState(); render(); alert('已恢复备份数据'); }
    } else {
      alert('浏览器预览暂不支持导入，请在桌面版使用');
    }
  });
  $('setAutoLaunch').addEventListener('change', () => {
    updateAutoTxt();
    // 即时写入注册表（无需等点「保存」），并落盘偏好
    S.settings.autoStart = $('setAutoLaunch').checked;
    if (window.api && window.api.setAutoLaunch) {
      window.api.setAutoLaunch(S.settings.autoStart).then(st => {
        updateAutoTxt();
        if (S.settings.autoStart && st && !st.ok) {
          toast('没能写进开机启动，可能被安全软件拦了，允许后重试', 3600, 'warn');
        }
      }).catch(() => updateAutoTxt());
    }
    persist();
  });
  $('setPetScale').addEventListener('input', () => {
    const v = Number($('setPetScale').value) / 100;
    S.settings.petScale = v;
    $('setPetScaleTxt').textContent = Math.round(v * 100) + '%';
    applyPetScale();
    persist();
  });
  $('setSleepInput').addEventListener('change', () => {
    S.settings.sleepTime = $('setSleepInput').value || '23:00';
    persist();
    checkSleep();
  });
  $('setOk').addEventListener('click', () => {
    const l2dOld = S.settings.l2dModel || '';
    /* 名称：超长直接拦在设置页（不关窗、不落盘）；留空则回退默认名 */
    const wsRaw = ($('setWsName') || {}).value || '';
    const wsChk = checkWsName(wsRaw);
    if (!wsChk.ok) {
      $('setWsName').focus();
      $('setWsName').select();
      updateWsNameHint();
      toast(wsChk.msg, 3200, 'warn');
      return;
    }
    S.settings.wsName = wsRaw.trim();
    S.settings.myName = $('setIdInput').value.trim();
    S.settings.artUrl = $('setArtInput').value.trim(); // 一键作图网址
    S.settings.offWork = $('setOffInput').value || '18:00'; // 下班提醒时间
    S.settings.autoStart = $('setAutoLaunch').checked; // 开机启动
    if (window.api && window.api.setAutoLaunch) window.api.setAutoLaunch(S.settings.autoStart);
    const cityOld = S.settings.city || '';
    S.settings.city = $('setCity').value.trim();      // 天气城市
    const newColor = $('setBubbleColor').value;
    if (newColor !== (S.settings.bubbleColor || '#ffffff')) { S.settings.bubbleColor = newColor; applyBubbleColor(); }
    const l2dPicked = ($('setL2dModel') || {}).value;
    if (l2dPicked) S.settings.l2dModel = l2dPicked;   // 桌宠形象
    S.settings.workday = readWdFromDom();             // 工作日 / 节假日 / 分配方式
    const nextCats = readRatesFromDom();              // 类型标签与分值（可能增删过）
    if (!nextCats.length) { alert('至少要保留一个类型，否则没法记账。'); return; }
    S.settings.cats = nextCats;
    persist(); refreshTypeUi(); applyWsName(); render(); closeSettings();
    if (wsChk.empty) toast('名称为空，已用回默认名「' + WS_NAME_DEFAULT + '」', 2800, 'warn');
    if ((S.settings.city || '') !== cityOld) refreshWeather(); // 城市变了重新拉天气
    if ((S.settings.l2dModel || '') !== l2dOld) reloadLive2D(); // 形象变了热切换
  });
  $('setBubbleColor').addEventListener('input', () => { // 实时预览气泡颜色
    S.settings.bubbleColor = $('setBubbleColor').value;
    applyBubbleColor();
    $('setBubbleColorTxt').textContent = '已自定义';
    persist();
  });
  $('offWorkChip').addEventListener('click', openSettings); // 点下班倒计时直接改时间
  bindPanelGrip(); // 右下角拖拽缩放工作台
  $('setIdInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('setOk').click(); });
  if ($('setWsName')) {
    $('setWsName').addEventListener('input', updateWsNameHint);
    $('setWsName').addEventListener('keydown', e => { if (e.key === 'Enter') $('setOk').click(); });
  }

  /* Esc 关掉最上面那一层。以前只能点「取消」，键盘用户会被困在弹窗里。
     顺序按层级：编辑弹窗 → 菜单 → 筛选面板 → 设置视图 */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const em = $('editModal');
    if (em && em.classList.contains('show')) { closeEditModal(); e.preventDefault(); return; }
    if (typeof closeAllMenus === 'function' && closeAllMenus()) { e.preventDefault(); return; }
    if (filterPanelOpen) { filterPanelOpen = false; render(); e.preventDefault(); return; }
    const sv = $('settingsView');
    if (sv && sv.style.display === 'flex') { closeSettings(); e.preventDefault(); return; }
  });
  $('swatches').addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (!b) return;
    S.settings.theme = b.dataset.theme;
    applyTheme(S.settings.theme);
    persist(); renderSwatches();
  });

  setupOwnerDrop();

  // 面板宽度变了要重排类型胶囊（列数取决于可用宽度）
  let tpResizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(tpResizeTimer);
    tpResizeTimer = setTimeout(renderTypePicker, 150);
  });
  bindWorkdaySettings(); // 工作日选择器 + 节假日输入 + 实时预览
}

/* 类型多选：收集勾选的类型和数量 */
function collectTypes() {
  const types = {};
  document.querySelectorAll('.tChk').forEach(c => {
    if (c.checked) {
      const q = Math.max(1, parseInt(document.querySelector('.tQty[data-q="' + c.dataset.t + '"]').value, 10) || 1);
      types[c.dataset.t] = q;
    }
  });
  return types;
}
function updateTypeSum() {
  const types = collectTypes();
  $('fPts').textContent = Object.keys(types).reduce((a, k) => a + catPts(k) * types[k], 0);
}
function resetTypeForm() {
  document.querySelectorAll('.tChk').forEach(c => { c.checked = false; });
  document.querySelectorAll('.tQty').forEach(q => { q.value = 1; q.disabled = true; });
  syncTypeCards();
  updateTypeSum();
}

/* ---------- 任务重编辑：把已有任务填回表单（类型/数量/负责人/日期/路径），保存时原地更新 ---------- */
function updateSaveBtn() { // 新建/编辑态切换按钮文案与配色
  const b = $('addBtn');
  if (editingId) { setIconText(b, 'check', '更新任务'); b.classList.add('editing'); }
  else { b.textContent = '保存任务'; b.classList.remove('editing'); }
}
function toggleEditBanner(name) {
  const b = $('editBanner');
  if (editingId) {
    $('editName').textContent = name || '';
    b.style.display = 'flex';
  } else {
    b.style.display = 'none';
  }
}
function startEdit(id) {
  const t = S.tasks.find(x => x.id === id);
  if (!t) return;
  editingId = id;
  $('fName').value = t.name || '';
  // 类型勾选 + 数量回填（兼容旧版 type+qty 单类型数据）
  document.querySelectorAll('.tChk').forEach(c => {
    const k = c.dataset.t;
    const on = t.types ? !!t.types[k] : (t.type === k);
    c.checked = on;
    const q = document.querySelector('.tQty[data-q="' + k + '"]');
    if (q) {
      q.value = t.types ? (t.types[k] || 1) : (t.type === k ? (t.qty || 1) : 1);
      q.disabled = !on;
    }
    syncTypeCards();
  });
  updateTypeSum();
  $('fOwner').value = t.owner || (S.settings.owner || '我');
  $('fDue').value = t.due || '';
  $('fPath').value = t.filePath || '';
  updateSaveBtn();
  toggleAddMore(true);      // 编辑要改负责人/截止/文件，先把选项展开
  toggleEditBanner(t.name);
  // 高亮正在编辑的卡片
  document.querySelectorAll('#taskList .task').forEach(el => {
    const btn = el.querySelector('button[data-act="edit"]');
    el.classList.toggle('editing', btn && btn.dataset.id === id);
  });
  $('fName').focus(); $('fName').select();
}
function cancelEdit() {
  editingId = null;
  $('fName').value = '';
  $('fDue').value = '';
  $('fPath').value = '';
  resetTypeForm();
  updateSaveBtn();
  toggleEditBanner();
  render(); // 清掉卡片高亮
}

/* 归属人联想：输入过的名字，打一个字就跳出来 */
function setupOwnerDrop() {
  const inp = $('fOwner'), drop = $('ownerDrop');
  function showList() {
    const kw = inp.value.trim();
    const all = S.settings.owners || [];
    const arr = all.filter(o => !kw || o.includes(kw));
    if (!arr.length) { drop.classList.remove('show'); return; }
    drop.innerHTML = arr.slice(0, 8).map(o => '<div data-v="' + esc(o) + '">' + esc(o) + '</div>').join('');
    drop.classList.add('show');
  }
  inp.addEventListener('focus', showList);
  inp.addEventListener('input', showList);
  inp.addEventListener('blur', () => setTimeout(() => drop.classList.remove('show'), 150));
  drop.addEventListener('mousedown', e => {
    const d = e.target.closest('div[data-v]');
    if (d) { inp.value = d.dataset.v; drop.classList.remove('show'); e.preventDefault(); }
  });
}

function addTask() {
  const name = $('fName').value.trim();
  if (!name) { $('fName').focus(); return; }
  const types = collectTypes();
  if (!Object.keys(types).length) { document.querySelector('.tChk').focus(); return; }
  const owner = $('fOwner').value.trim() || '我';
  const due = $('fDue').value || ''; // 要求完成时间（可留空）
  const filePath = $('fPath').value.trim(); // 文件位置（可选）

  if (editingId) {
    // 编辑态：原地更新该任务，保留创建时间、提交状态、结束时间（开始/结束语义不变）
    const t = S.tasks.find(x => x.id === editingId);
    if (t) {
      const beforePts = pts(t);
      t.name = name;
      t.types = types;
      t.owner = owner;
      t.due = due;
      t.filePath = filePath;
      /* 已提交的单子改了工作量，积分会变但结束时间还是首次提交那一刻。
         不说清楚的话，用户会以为「耗时」也跟着重算了。 */
      if (t.submitted && pts(t) !== beforePts) {
        setTimeout(() => toast('积分 ' + beforePts + ' → ' + pts(t) +
          '；结束时间仍是首次提交的时刻，耗时不会重算', 4600, 'warn'), 60);
      }
    }
    editingId = null;
    updateSaveBtn();
    toggleEditBanner();
  } else {
    S.tasks.push({
      id: uid(), name, types, owner, due, filePath,
      createdAt: nowStr(), submitted: false, submittedAt: null
    });
  }
  S.settings.owner = owner; // 记住归属人
  // 名字存入记忆（联想用）
  if (!Array.isArray(S.settings.owners)) S.settings.owners = [];
  if (!S.settings.owners.includes(owner)) {
    S.settings.owners.push(owner);
    if (S.settings.owners.length > 50) S.settings.owners.shift();
  }
  $('fName').value = '';
  $('fDue').value = '';
  $('fPath').value = '';
  resetTypeForm();
  persist(); render();
}

/* ---------- 特效粒子工具 ---------- */
function spawnFx(cls, n, place) {
  const layer = $('fxLayer');
  for (let i = 0; i < n; i++) {
    const d = document.createElement('div');
    d.className = cls;
    place(d, i);
    layer.appendChild(d);
    setTimeout(() => d.remove(), 1300);
  }
}
/* 蓄力：粒子从四周向身体汇聚 */
function spawnConverge(n) {
  spawnFx('fx-spark', n, d => {
    const ang = Math.random() * Math.PI * 2, r = 55 + Math.random() * 25;
    d.style.left = '50%'; d.style.top = '46%';
    d.style.setProperty('--dx', (Math.cos(ang) * r).toFixed(0) + 'px');
    d.style.setProperty('--dy', (Math.sin(ang) * r).toFixed(0) + 'px');
  });
}
/* 变身完成：粒子从身体向四周迸发 */
function spawnBurst(n) {
  spawnFx('fx-spark out', n, d => {
    const ang = Math.random() * Math.PI * 2, r = 40 + Math.random() * 35;
    d.style.left = '50%'; d.style.top = '42%';
    d.style.setProperty('--dx', (Math.cos(ang) * r).toFixed(0) + 'px');
    d.style.setProperty('--dy', (Math.sin(ang) * r).toFixed(0) + 'px');
  });
}
/* 落地灰尘 */
function spawnDust() {
  spawnFx('fx-dust', 6, d => {
    d.style.left = (18 + Math.random() * 64) + '%';
    d.style.bottom = '0';
    d.style.setProperty('--dx', ((Math.random() - 0.5) * 46).toFixed(0) + 'px');
    d.style.setProperty('--dy', (-6 - Math.random() * 10).toFixed(0) + 'px');
  });
}
/* 飞踢速度线：朝移动反方向飞逝 */
function spawnStreaks() {
  const goingRight = curDir >= 0;
  for (let i = 0; i < 2; i++) {
    const d = document.createElement('div');
    d.className = 'fx-streak';
    d.style.left = goingRight ? '62%' : '6%';
    d.style.top = (12 + Math.random() * 70) + '%';
    d.style.setProperty('--sx', goingRight ? '26px' : '-26px');
    d.style.setProperty('--ex', goingRight ? '-70px' : '70px');
    $('fxLayer').appendChild(d);
    setTimeout(() => d.remove(), 500);
  }
}
function shakeCat(ms) {
  const w = $('catWrap');
  w.classList.remove('hk-shake'); void w.offsetWidth;
  w.classList.add('hk-shake');
  setTimeout(() => w.classList.remove('hk-shake'), ms);
}

/* ---------- 被拎起来（拖拽动效）：抬升 + 摇摆 + 惯性倾斜 + 挣扎 ---------- */
let liftRaf = 0, lineTimer = 0;

function petDragStart() {
  if (expanded) return;
  cancelHenshin(); // 变身中被抓起来，特效立即收敛
  falling = false;
  if (window.api.stopFall) window.api.stopFall(); // 坠落途中被抓住：停止下落
  if (ANIMS.drag) setAnim('drag');
  showBubble(pickLine('drag') || '哎哟～轻点呀！');
  sfxPick();
  startLiftFx();
}
function startLiftFx() {
  stopLiftFx();
  const t0 = performance.now();
  let tilt = 0;
  lineTimer = setInterval(() => { // 悬挂期间持续挣扎喊话
    if (!expanded && !document.hidden) showBubble(pickLine('struggle') || pickLine('drag'));
  }, 2600);
  (function loop(now) {
    const p = Math.min(1, (now - t0) / 260);
    fxState.lift = FXCFG.dragLift * (1 - Math.pow(1 - p, 3)); // 被"拎"起来的抬升过程
    tilt += (dragVX * 0.35 - tilt) * 0.12;                    // 拖动速度带来倾斜惯性
    dragVX *= 0.86;
    fxState.rot = Math.sin(now / 230) * FXCFG.dragSway + Math.max(-14, Math.min(14, tilt));
    updatePetTransform();
    liftRaf = requestAnimationFrame(loop);
  })(performance.now());
}
function stopLiftFx() {
  if (liftRaf) cancelAnimationFrame(liftRaf);
  if (lineTimer) clearInterval(lineTimer);
  liftRaf = 0; lineTimer = 0;
}
function landFx() { // 落地压扁回弹 + 灰尘 + 音效 + 台词
  petEl.classList.remove('fx-squash'); void petEl.offsetWidth;
  petEl.classList.add('fx-squash');
  spawnDust();
  sfxDrop();
  showBubble(pickLine('drop') || '呼…新地方不错！');
}
function visualDrop(wasDrag) { // 原地放下：抬升收拢 → 落地特效
  if (wasDrag) setAnim('idle');
  const from = fxState.lift, t0 = performance.now(), dur = 240;
  (function fall(now) {
    const p = Math.min(1, (now - t0) / dur);
    fxState.lift = from * (1 - p * p);
    fxState.rot *= (1 - p);
    updatePetTransform();
    if (p < 1) requestAnimationFrame(fall);
    else {
      fxState.lift = 0; fxState.rot = 0;
      updatePetTransform();
      landFx();
    }
  })(performance.now());
}
function onPetLanded() { // 主进程通知：窗口已落到地面（任务栏顶边）
  falling = false;
  const from = fxState.lift, t0 = performance.now(), dur = 160;
  (function drop(now) {
    const p = Math.min(1, (now - t0) / dur);
    fxState.lift = from * (1 - p * p);
    fxState.rot *= (1 - p);
    updatePetTransform();
    if (p < 1) requestAnimationFrame(drop);
    else {
      fxState.lift = 0; fxState.rot = 0;
      updatePetTransform();
      setAnim('idle');
      landFx();
    }
  })(performance.now());
}
function petDragEnd(moved) {
  stopLiftFx();
  const wasDrag = curAnim === 'drag';
  const airborne = moved && wasDrag && fxState.lift > 1;
  if (airborne && isDesktop && window.api.getTravel && window.api.fallToGround) {
    // 高处松手：真实重力坠落回地面，挣扎帧保持到落地
    window.api.getTravel().then(t => {
      if (t && t.freeBottom > 6) {
        falling = true;
        window.api.fallToGround();
        return;
      }
      visualDrop(wasDrag);
    }).catch(() => visualDrop(wasDrag));
  } else if (airborne) {
    visualDrop(wasDrag);
  } else if (wasDrag) {
    setAnim('idle');
    if (moved) showBubble('呼…新地方不错！');
  } else if (moved) {
    showBubble('呼…新地方不错！');
  }
}

/* ---------- 动感超人变身（参考原作演出）：
   蓄力 → 闪光旋转 → 登场定格（头带+护目镜+光晕）→ 胸前聚能光波球 → 双向发射「bi bi bi」→ 还原 ---------- */
let henshinTk = 0, fxLock = false;

function cancelHenshin() {
  henshinTk++;
  fxLock = false; frameHold = false;
  $('petGear').classList.remove('show');
  $('fxFlash').classList.remove('show');
  $('fxOrb').classList.remove('show');
  $('fxBeamL').classList.remove('fire');
  $('fxBeamR').classList.remove('fire');
  $('catStack').classList.remove('hk-charge');
  petEl.classList.remove('hk-spin');
  petEl.classList.remove('hk-glow');
  document.querySelectorAll('#fxLayer .fx-spark').forEach(e => e.remove());
}

function playHenshin() {
  if (expanded || dragging || fxLock) return;
  cancelHenshin();
  const tk = ++henshinTk;
  fxLock = true;

  // ① 蓄力：定格下蹲帧 + 抖动 + 能量粒子汇聚
  setAnim('jump', 0);
  $('catStack').classList.add('hk-charge');
  spawnConverge(10);
  sfxCharge();
  showBubble('动感超人……变身！！');
  setTimeout(() => {
    if (tk !== henshinTk) return;
    // ② 闪光 + 高速旋转
    $('catStack').classList.remove('hk-charge');
    $('fxFlash').classList.add('show');
    petEl.classList.add('hk-spin');
    sfxFlash();
    setTimeout(() => {
      if (tk !== henshinTk) return;
      // ③ 登场定格：双手高举星形姿势 + 面罩 + 全身能量光晕
      if (FXCFG.henshinMask !== false) $('petGear').classList.add('show');
      petEl.classList.add('hk-glow');
      setAnim('jump', 2);
      spawnBurst(12);
      $('fxFlash').classList.remove('show');
      showBubble(pickLine('henshin') || '动感超人——登场！');
      sfxChime();
      setTimeout(() => {
        if (tk !== henshinTk) return;
        // ④ 能量集中到手臂：胸前光波球聚能（原作设定：双臂 90°，能量集中）
        $('fxOrb').classList.add('show');
        sfxOrb();
        setTimeout(() => {
          if (tk !== henshinTk) return;
          // ⑤ 发射！双向光波 + 屏幕震动
          $('fxOrb').classList.remove('show');
          $('fxBeamL').classList.add('fire');
          $('fxBeamR').classList.add('fire');
          shakeCat(420);
          showBubble(pickLine('beam') || '动感光波！bi bi bi bi bi～');
          sfxBeam();
          setTimeout(() => {
            if (tk !== henshinTk) return;
            $('fxBeamL').classList.remove('fire');
            $('fxBeamR').classList.remove('fire');
          }, 950);
        }, 900);
      }, 1300);
      // ⑥ 闪光还原，回到待机
      setTimeout(() => {
        if (tk !== henshinTk) return;
        $('fxFlash').classList.add('show');
        sfxFlash();
        setTimeout(() => {
          if (tk !== henshinTk) return;
          $('fxFlash').classList.remove('show');
          $('petGear').classList.remove('show');
          petEl.classList.remove('hk-glow');
          setAnim('idle');
          fxLock = false;
        }, 280);
      }, 3650);
    }, 450);
  }, 900);
}

/* 触发一次性动作动画（播完自动回到待机） */
function startAction(act) {
  if (!ANIMS[act]) return;
  curAnim = act; curIdx = 0; curLoop = 0;
}

/* ---------- 拖动 & 点击展开 & 穿透 ---------- */
let dragging = false, moved = false, lastX = 0, lastY = 0, dragVX = 0, falling = false;

/* 桌面搭子的开关状态（折叠态右键菜单里那一项用） */
let daziOn = true;
function syncDaziMenuText() {
  const t = $('pmDaziTxt');
  if (t) t.textContent = daziOn ? '收起桌面搭子' : '召唤桌面搭子';
}

/* 右键菜单（打开工作台 / 搭子开关 / 截图 / 隐藏 / 退出） */
function openPetMenu() {
  if (expanded || dragging || fxLock) return;
  curAnim = 'idle'; curIdx = 0; curLoop = 0; // 停掉当前动作
  syncDaziMenuText();
  $('petMenu').classList.add('show');
  // 临时扩容窗口承载菜单：底边中点锚定，宠物位置不动
  if (isDesktop) window.api.setSize(220, 320, 'bottom-center');
}
function closePetMenu() {
  const m = $('petMenu');
  if (!m.classList.contains('show')) return;
  m.classList.remove('show');
  if (isDesktop && !expanded) { const sz = petCollapsedSize(); window.api.setSize(sz.w, sz.h, 'bottom-center'); }
}
/* 关掉所有浮层菜单；返回是否真的关掉了某个（Esc 用） */
function closeAllMenus() {
  let hit = false;
  const ws = $('wsMenu');
  if (ws && ws.classList.contains('show')) { ws.classList.remove('show'); hit = true; }
  const od = $('ownerDrop');
  if (od && od.classList.contains('show')) { od.classList.remove('show'); hit = true; }
  const pm = $('petMenu');
  if (pm && pm.classList.contains('show')) { closePetMenu(); hit = true; }
  return hit;
}

function bindPetMenu() {
  const menu = $('petMenu');
  menu.addEventListener('contextmenu', e => e.preventDefault());
  menu.addEventListener('click', e => {
    const item = e.target.closest('.pm-item');
    if (!item) return;
    const act = item.dataset.act;
    if (act === 'open') { closePetMenu(); setExpanded(true); return; }
    if (act === 'dazi') {
      closePetMenu();
      if (isDesktop && window.api && window.api.daziToggle) {
        const next = !daziOn;
        Promise.resolve(window.api.daziToggle(next)).then(() => {
          daziOn = next;
          syncDaziMenuText();
          toast(next ? '桌面搭子回来了' : '桌面搭子先收起来了', 1800);
        }).catch(() => {});
      }
      return;
    }
    if (act === 'shot') {
      closePetMenu();
      if (window.api && window.api.screenshot) {
        window.api.screenshot().then(r => {
          if (r && r.ok) { toast('已截图并复制到剪贴板\n' + r.file, 4000, 'camera'); sfxChime(); }
          else toast('截图失败，请重试', 3000);
        });
      }
      return;
    }
    else if (act === 'hide') { closePetMenu(); if (isDesktop) window.api.hideWin(); return; }
    else if (act === 'quit') { if (isDesktop) window.api.quit(); return; }
    closePetMenu();
  });
  // 点击菜单外任意处关闭
  document.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    if (!e.target.closest('#petMenu')) closePetMenu();
  });
}

function bindDrag(el) {
  el.addEventListener('mousedown', e => {
    if (!isDesktop) return;
    if (e.button !== 0) return; // 仅左键拖拽/点击，右键交给互动
    if (e.target.closest('button, input, select, textarea, a, .no-drag')) return;
    dragging = true; moved = false;
    lastX = e.screenX; lastY = e.screenY;
  });
}

function bindDragSystem() {
  bindDrag($('catView'));
  bindDrag($('panelHeader'));
  $('catView').addEventListener('contextmenu', e => {
    e.preventDefault(); // 右键弹设置菜单，不弹系统菜单
    openPetMenu();
  });
  // 双击桌宠 = 展开/收起任务面板（对应仓库「双击模型区域打开聊天窗口」）
  $('catView').addEventListener('dblclick', e => {
    if (!isDesktop) return;
    setExpanded(!expanded);
  });

  window.addEventListener('mousemove', e => {
    // 鼠标不在 UI 上时，让窗口对桌面点击穿透
    if (isDesktop) {
      const overUI = !(e.target === document.body || e.target === document.documentElement);
      if (overUI !== lastIgnore) { lastIgnore = overUI; window.api.setIgnore(!overUI); }
    }
    if (!dragging) return;
    const dx = e.screenX - lastX, dy = e.screenY - lastY;
    if (!moved && Math.abs(dx) + Math.abs(dy) > 5) { moved = true; petDragStart(); }
    if (moved) { dragVX = dx; window.api.moveBy(dx, dy); lastX = e.screenX; lastY = e.screenY; }
  });

  window.addEventListener('mouseup', e => {
    if (e.button !== 0) return;
    if (!dragging) return;
    dragging = false;
    petDragEnd(moved);
    // 折叠态已改为「工作台入口」卡片（桌宠形象由独立的桌面搭子窗口承担），
    // 单击即展开面板；拖拽仍然有效，可以把入口卡片拖到顺手的位置。
    // 折叠态已没有可见入口按钮，单击这块透明区域即展开面板（拖拽仍是拖拽）
    if (!moved && isDesktop && e.target && e.target.closest && e.target.closest('#catView')) {
      setExpanded(true);
    }
  });
}

/* ---------- 初始化 ---------- */
(async function init() {
  await loadState();
  await migrateCats();          // 类型键从中文迁到 id（改数据前会先静默备份）
  renderTypePicker();           // 类型勾选、筛选切片、设置编辑器都要按配置生成
  renderFpTypes();
  renderRateEditor();
  applyTheme(S.settings.theme);
  applyPetScale(); // 按已存偏好缩放桌宠（折叠态同步调整窗口）
  applyBubbleColor(); // 应用已存的气泡颜色
  if (!isDesktop) {
    document.body.classList.add('browser');
    expanded = true;
  }
  document.body.classList.toggle('expanded', expanded);
  initBlocks();                 // 面板区块：包外框、加标题条、恢复顺序与折叠
  ensureArrangeBar();           // 编辑态底部提示条（默认隐藏）
  syncMoreUI();                 // 「更多数据」按钮文案 + 指标/趋势是否占位
  bindEvents();
  bindDragSystem();
  bindPetMenu();
  bindWs();
  applyPlatform();
  renderAiCats();
  renderAiGrid();
  if (isDesktop && window.api.onLanded) window.api.onLanded(onPetLanded); // 坠落落地回调
  if (isDesktop && window.api.onOffWork) window.api.onOffWork(onOffWork); // 下班提醒
  // 桌面搭子图标环里的「工作台」按钮 → 主进程转发过来，展开面板
  if (isDesktop && window.api.onExpand) window.api.onExpand(() => { setExpanded(true); });
  setInterval(renderOffWork, 30000); // 下班倒计时每分钟级刷新
  checkSleep();                      // 启动即判断是否需要就寝
  setInterval(checkSleep, 60000);    // 每分钟检查就寝/醒来
  refreshWeather();                  // 启动即拉取天气
  setInterval(refreshWeather, 30 * 60 * 1000); // 每 30 分钟刷新天气
  /* Live2D 已停用：桌宠形象改由独立的「桌面搭子」窗口承担（assets/dazi/），
     面板折叠时只显示工作台入口卡片。#catStack 的 DOM 与 assets/l2d.js 都保留，
     想恢复时把下面这行改回 bootLive2D() 即可。 */
  // bootLive2D();
  // 同步桌面搭子的开关状态（主进程才是唯一事实来源）
  if (isDesktop && window.api && window.api.daziIsOn) {
    window.api.daziIsOn().then(v => { daziOn = !!v; syncDaziMenuText(); }).catch(() => {});
  }
  render();
  /* 启动 8 秒后静默查一次新版本（可在设置 → 关于 里关掉），不打断任何操作 */
  if (S.settings.autoUpdate !== false) {
    setTimeout(() => { runUpdateCheck(false); }, 8000);
  }
  if (isDesktop && window.api.alive) window.api.alive(); // 向主进程报告界面已就绪
})();

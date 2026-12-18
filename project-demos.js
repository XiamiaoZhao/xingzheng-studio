/* Interactive, local-only examples. Add data-open-demo="website" to any button. */
(() => {
  'use strict';

  const definitions = {
    website: ['让客户看懂你，也能联系你', '点点这家示例工作室的网站，看看客户会怎么用。'],
    booking: ['不用来回问，直接选时间', '选一个时间，走完一次预约。这里只演示，不收集个人信息。'],
    knowledge: ['常见问题，让客户自己问', '试着问问营业时间、改期和下雨怎么办。答案都来自右侧的示例店规。'],
    automation: ['一堆订单，变成一张明白表', '看看聊天里散落的订单，如何整理成表格和汇总。'],
    slides: ['同样的内容，换一种讲法', '切换改版前后，再翻看 3 页示例，感受重点怎么变清楚。'],
    check: ['客户点了两次，会不会出两单？', '亲手试一次预约，再看看我们如何找出问题、复查结果。']
  };
  const rules = [
    { id: '01', title: '营业时间', text: '周一至周五 10:00—18:00，周末需提前预约。' },
    { id: '02', title: '改期规则', text: '如需改期，请至少提前 1 天联系工作室。' },
    { id: '03', title: '雨天安排', text: '下雨可联系工作室，改为室内拍摄或另约时间。' }
  ];
  const orders = [
    { id: '001', name: '小林', item: '形象照', time: '14:00', price: 299 },
    { id: '002', name: '小周', item: '双人照', time: '15:00', price: 499 },
    { id: '003', name: '小许', item: '形象照', time: '16:00', price: 299 },
    { id: '004', name: '小吴', item: '证件照', time: '17:00', price: 199 }
  ];
  const slideCopy = [
    { title: '项目介绍', text: '城市摄影预约网站，提供服务介绍、时间选择和预约记录三个功能，客户可以在网站上了解拍摄内容，选好时间，并查看自己的预约。' },
    { title: '客户使用流程', text: '客户先选择需要的拍摄服务，再选择可以到店的时间，最后确认预约。流程共三个步骤，信息集中在同一个页面，不用来回询问。' },
    { title: '项目交付内容', text: '本次交付包含工作室介绍页、预约时间选择页和预约记录页。页面可以适配电脑和手机，支持展示工作室的服务内容和预约信息。' }
  ];

  let dialog;
  let stage;
  let trigger;
  let previousOverflow = '';
  let current = '';
  let state = {};

  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const action = (label, name, extra = '') => `<button type="button" class="xz-demo-button" data-demo-action="${name}" ${extra}>${label}</button>`;
  const resetButton = () => '<button type="button" class="xz-demo-replay" data-demo-action="reset">↺ 重新体验</button>';
  const progress = (labels, active) => `<ol class="xz-demo-progress" aria-label="演示步骤">${labels.map((label, index) => `<li ${index === active ? 'aria-current="step"' : ''} class="${index < active ? 'is-done' : ''}"><span>${index < active ? '✓' : index + 1}</span>${label}</li>`).join('')}</ol>`;
  const note = text => `<p class="xz-demo-note">${text}</p>`;

  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'xz-demo-dialog';
    dialog.setAttribute('aria-labelledby', 'xz-demo-title');
    dialog.setAttribute('aria-describedby', 'xz-demo-description');
    dialog.innerHTML = '<div class="xz-demo-shell"><header class="xz-demo-header"><div><p class="xz-demo-label"><span aria-hidden="true"></span>功能演示 · 示例数据</p><h2 id="xz-demo-title" tabindex="-1"></h2><p id="xz-demo-description"></p></div><button type="button" class="xz-demo-close" data-demo-action="close" aria-label="关闭演示">×</button></header><div class="xz-demo-stage"></div><footer class="xz-demo-footer"><span>点击就能试，演示内容不会提交到后台。</span><button type="button" class="xz-demo-replay" data-demo-action="close">关闭演示 ↗</button></footer></div>';
    document.body.append(dialog);
    stage = dialog.querySelector('.xz-demo-stage');
    dialog.addEventListener('click', onDialogClick);
    dialog.addEventListener('submit', event => {
      if (event.target.matches('[data-demo-question-form]')) {
        event.preventDefault();
        answerQuestion(event.target.querySelector('input').value.trim());
      }
    });
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      dialog.close();
    });
    dialog.addEventListener('close', () => {
      document.body.style.overflow = previousOverflow;
      if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
    });
  }

  function resetState() {
    state = { view: 'home', date: '周五', time: '', confirmed: false, step: 0, slide: 0, after: true, clicks: 0, fixedSubmitted: false };
  }

  function openDemo(key, element) {
    if (!definitions[key]) return;
    ensureDialog();
    trigger = element;
    current = key;
    resetState();
    dialog.querySelector('#xz-demo-title').textContent = definitions[key][0];
    dialog.querySelector('#xz-demo-description').textContent = definitions[key][1];
    render();
    if (!dialog.open) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      dialog.showModal();
    }
    dialog.scrollTop = 0;
    dialog.querySelector('#xz-demo-title').focus({ preventScroll: true });
  }

  function render() {
    const renderers = { website: renderWebsite, booking: renderBooking, knowledge: renderKnowledge, automation: renderAutomation, slides: renderSlides, check: renderCheck };
    stage.innerHTML = renderers[current]();
  }

  function renderWebsite() {
    const sections = {
      home: `<div class="xz-demo-shop-hero"><div><span class="xz-demo-chip">光合摄影 · 示例工作室</span><h3>留住你的<br><mark>好状态。</mark></h3><p>形象照、双人照、证件照。<br>选好服务，再选个方便的时间。</p><div class="xz-demo-actions">${action('看看拍什么 ↓', 'shop-services')}${action('怎么联系？', 'shop-contact', 'data-demo-tone="light"')}</div></div><div class="xz-demo-camera-art" aria-label="相机与照片的示意插画" role="img"><span class="xz-demo-photo-card xz-demo-photo-one"><i></i><b>GOOD DAY</b></span><span class="xz-demo-photo-card xz-demo-photo-two"><i></i><b>YOUR MOMENT</b></span><div class="xz-demo-camera"><span></span><i></i><b></b></div><span class="xz-demo-art-spark">✦</span></div></div>`,
      services: `<div class="xz-demo-shop-section"><p class="xz-demo-overline">选你想拍的</p><h3>拍什么，看这里。</h3><div class="xz-demo-photo-services"><article><div class="xz-demo-service-art xz-demo-headshot"><i></i></div><h4>形象照</h4><p>用于简历、个人主页</p></article><article><div class="xz-demo-service-art xz-demo-couple"><i></i><i></i></div><h4>双人照</h4><p>和朋友，留一张合照</p></article><article><div class="xz-demo-service-art xz-demo-idphoto"><i></i></div><h4>证件照</h4><p>干净、清楚、自然</p></article></div>${action('看联系卡片 →', 'shop-contact')}</div>`,
      contact: `<div class="xz-demo-shop-contact"><span class="xz-demo-contact-icon" aria-hidden="true">↗</span><p class="xz-demo-overline">不用到处找联系方式</p><h3>想拍什么？<br>直接聊一聊。</h3><div class="xz-demo-contact-card"><span>光合摄影工作室</span><strong>示例联系卡片</strong><p>这里可以放你的微信、电话和门店地址。</p></div>${note('此处只展示联系入口的样子，没有发出消息。')}${action('再看首页 ↺', 'shop-home')}</div>`
    };
    return `<div class="xz-demo-browser"><div class="xz-demo-browser-bar"><span class="xz-demo-browser-dots" aria-hidden="true">● ● ●</span><span>你的工作室网站 · 页面预览</span></div><div class="xz-demo-shop-nav"><strong>光合<span>!</span></strong><div><button type="button" data-demo-action="shop-home" ${state.view === 'home' ? 'aria-current="page"' : ''}>首页</button><button type="button" data-demo-action="shop-services" ${state.view === 'services' ? 'aria-current="page"' : ''}>拍摄服务</button><button type="button" data-demo-action="shop-contact" ${state.view === 'contact' ? 'aria-current="page"' : ''}>联系我</button></div></div><div class="xz-demo-shop-content" aria-live="polite">${sections[state.view]}</div></div><div class="xz-demo-underbar"><p>客户先看服务，再找到你。</p>${resetButton()}</div>`;
  }

  function renderBooking() {
    if (state.confirmed) return `${progress(['选服务', '选时间', '确认预约'], 2)}<div class="xz-demo-booking-success" role="status"><span class="xz-demo-success-icon" aria-hidden="true">✓</span><span class="xz-demo-chip">本地演示已完成</span><h3>这个时间，选好了。</h3><div class="xz-demo-ticket"><strong>形象照 · 1 人</strong><span>${state.date} · ${state.time}</span><small>演示编号 DEMO-001</small></div><p>真实项目可以接入预约记录和提醒。<br>本次只是体验，没有产生真实预约。</p>${resetButton()}</div>`;
    return `${progress(['选服务', '选时间', '确认预约'], state.time ? 2 : 1)}<div class="xz-demo-booking-layout"><aside class="xz-demo-booking-service"><div class="xz-demo-service-art xz-demo-headshot"><i></i></div><span class="xz-demo-chip">已选服务</span><h3>个人形象照</h3><p>1 人 · 约 45 分钟</p><span class="xz-demo-muted">示例服务，非实际销售</span></aside><div class="xz-demo-booking-picker"><h3>哪天方便来？</h3><div class="xz-demo-dates" aria-label="选择示例日期">${['周五', '周六', '周日'].map(day => `<button type="button" data-demo-action="booking-date" data-value="${day}" aria-pressed="${state.date === day}"><span>${day}</span><small>示例日期</small></button>`).join('')}</div><h4>再选一个时间</h4><div class="xz-demo-times" aria-label="选择时间">${['14:00', '15:30', '17:00'].map(time => `<button type="button" data-demo-action="booking-time" data-value="${time}" aria-pressed="${state.time === time}">${time}</button>`).join('')}<button type="button" disabled>18:00 已约满</button></div><p class="xz-demo-selection" role="status">${state.time ? `已选：${state.date} ${state.time}` : '点一个可用时间，继续下一步。'}</p>${action('确认这个时间 →', 'booking-confirm', state.time ? '' : 'disabled')}${note('无需填写姓名或电话，放心试。')}</div></div>`;
  }

  function renderKnowledge() {
    return `<div class="xz-demo-knowledge-layout"><section class="xz-demo-chat"><div class="xz-demo-chat-top"><span class="xz-demo-bot-mark" aria-hidden="true">?</span><div><h3>问问小助手</h3><p>光合工作室 · 店规问答示例</p></div><span class="xz-demo-online"><i></i>演示中</span></div><div class="xz-demo-chat-log" aria-live="polite"><p class="xz-demo-chat-bubble">你好！营业时间、改期、雨天安排，都可以问我。</p><div class="xz-demo-question-options">${['周末能来拍吗？', '临时有事怎么改期？', '下雨了还能拍吗？'].map(question => `<button type="button" data-demo-action="knowledge-ask" data-question="${question}">${question}<span aria-hidden="true">↗</span></button>`).join('')}</div><div class="xz-demo-answer-space"></div></div><form class="xz-demo-question-form" data-demo-question-form><label class="xz-demo-sr-only" for="xz-demo-question">输入关于示例店规的问题</label><input id="xz-demo-question" name="question" placeholder="也可以自己问一句…" maxlength="80" autocomplete="off"><button type="submit" aria-label="向演示助手提问">发送 ↗</button></form></section><aside class="xz-demo-rules"><span class="xz-demo-chip">答案从这里来</span><h3>示例店规</h3>${rules.map(rule => `<article data-demo-rule="${rule.id}"><span>${rule.id}</span><div><h4>${rule.title}</h4><p>${rule.text}</p></div></article>`).join('')}<p class="xz-demo-note">没有写在资料里的内容，会提示人工确认。</p></aside></div><div class="xz-demo-underbar"><p>客户看到答案，也能看到依据。</p>${resetButton()}</div>`;
  }

  function answerQuestion(question) {
    if (current !== 'knowledge' || !question) return;
    let selected = null;
    if (/下雨|雨天|天气|室内/.test(question)) selected = rules[2];
    else if (/改|取消|临时|有事/.test(question)) selected = rules[1];
    else if (/时间|几点|营业|周末|周六|周日|开门|工作日|能来/.test(question)) selected = rules[0];
    const target = stage.querySelector('.xz-demo-answer-space');
    target.innerHTML = `<p class="xz-demo-chat-question">${escape(question)}</p><div class="xz-demo-chat-bubble xz-demo-answer"><strong>${selected ? '查到了，店规里这样写：' : '这条信息，资料里还没有。'}</strong><p>${selected ? selected.text : '建议联系工作室确认。这个演示不会编造资料里没有的答案。'}</p>${selected ? `<span class="xz-demo-citation">依据：示例店规 ${selected.id} · ${selected.title}</span>` : '<span class="xz-demo-citation">未找到对应依据</span>'}</div>`;
    stage.querySelectorAll('[data-demo-rule]').forEach(card => card.classList.toggle('is-source', Boolean(selected && card.dataset.demoRule === selected.id)));
    stage.querySelector('#xz-demo-question').value = '';
  }

  function renderAutomation() {
    let content;
    if (state.step === 0) {
      content = `<div class="xz-demo-order-mess"><div class="xz-demo-message"><small>客户 A · 聊天记录</small><p>我叫小林，想约周五 14 点，拍形象照，299 的那套。</p></div><div class="xz-demo-message"><small>客户 B · 聊天记录</small><p>小周，双人照 499，周五下午 3 点。</p></div><div class="xz-demo-message"><small>客户 C · 备注</small><p>小许 / 周五16:00 / 形象照 / ¥299</p></div><div class="xz-demo-message"><small>客户 D · 表单</small><p>小吴，证件照，周五17点，199元。</p></div><span class="xz-demo-mess-label">时间、服务、金额<br>散在不同地方</span></div>`;
    } else {
      content = `<div class="xz-demo-order-table-wrap"><div class="xz-demo-table-heading"><strong>周五预约表</strong><span class="xz-demo-chip">4 条已整理</span></div><table class="xz-demo-order-table"><caption class="xz-demo-sr-only">四条示例订单整理后的表格</caption><thead><tr><th scope="col">客户 / 编号</th><th scope="col">服务</th><th scope="col">时间</th><th scope="col">金额</th></tr></thead><tbody>${orders.map(order => `<tr><td><strong>${order.name}</strong><small>#${order.id}</small></td><td>${order.item}</td><td>${order.time}</td><td>¥${order.price}</td></tr>`).join('')}</tbody></table></div>${state.step === 2 ? `<div class="xz-demo-order-summary" role="status"><article><span>当天预约</span><strong>4<small> 单</small></strong></article><article><span>订单金额合计</span><strong><small>¥</small>1,296</strong></article><article><span>最早到店</span><strong>14:00</strong></article></div><p class="xz-demo-note">金额是示例订单合计，是否已收款需另行记录。</p>` : '<p class="xz-demo-note">每条记录都能回到原始信息核对。</p>'}`;
    }
    return `${progress(['收集信息', '整理成表', '看汇总'], state.step)}<div class="xz-demo-automation-board">${content}</div><div class="xz-demo-underbar"><p>${['四段信息，一次整理。', '名字、服务、时间和金额，各有位置。', '今天有几单、合计多少，一眼看到。'][state.step]}</p><div class="xz-demo-actions">${state.step < 2 ? action(state.step === 0 ? '整理成表格 →' : '看看汇总 →', 'automation-next') : ''}${resetButton()}</div></div>`;
  }

  function renderSlides() {
    const item = slideCopy[state.slide];
    const redesigned = [
      '<div class="xz-demo-slide-cover"><div><span>光合摄影 / 预约网站</span><h4>选好时间，<br><mark>来拍就行。</mark></h4><p>看服务 → 选时间 → 确认预约</p></div><div class="xz-demo-slide-phone"><span></span><b>你的拍摄时间</b><div>周五<small>14:00</small></div><i>确认预约 ✓</i></div></div>',
      '<div class="xz-demo-slide-flow"><span>客户怎么用</span><h4>3 步，完成预约。</h4><div><article><b>01</b><strong>选拍什么</strong><i>形象照 / 双人照</i></article><article><b>02</b><strong>选哪天来</strong><i>看空闲时间</i></article><article><b>03</b><strong>确认预约</strong><i>留下预约记录</i></article></div></div>',
      '<div class="xz-demo-slide-scope"><span>你会拿到什么</span><h4>从介绍到预约，<br>都有对应页面。</h4><div><article><i aria-hidden="true">▤</i><strong>工作室介绍</strong><small>让客户先认识你</small></article><article><i aria-hidden="true">◷</i><strong>预约选时</strong><small>把时间说清楚</small></article><article><i aria-hidden="true">✓</i><strong>预约记录</strong><small>方便双方核对</small></article></div></div>'
    ];
    return `<div class="xz-demo-slide-controls"><div class="xz-demo-segment" aria-label="对比排版方式"><button type="button" data-demo-action="slides-before" aria-pressed="${!state.after}">改版前</button><button type="button" data-demo-action="slides-after" aria-pressed="${state.after}">改版后</button></div><span>相同信息 · ${state.after ? '突出重点' : '平铺文字'}</span></div><div class="xz-demo-slide-frame ${state.after ? 'is-after' : 'is-before'}" aria-label="第 ${state.slide + 1} 页，${state.after ? '改版后' : '改版前'}" aria-live="polite">${state.after ? redesigned[state.slide] : `<div class="xz-demo-slide-plain"><h4>${item.title}</h4><p>${item.text}</p></div>`}<span class="xz-demo-slide-number">0${state.slide + 1} / 03</span></div><div class="xz-demo-slide-pagination"><button type="button" class="xz-demo-slide-arrow" data-demo-action="slides-prev" aria-label="上一张幻灯片" ${state.slide === 0 ? 'disabled' : ''}>←</button><div aria-label="选择示例幻灯片">${slideCopy.map((slide, index) => `<button type="button" data-demo-action="slides-select" data-index="${index}" aria-pressed="${state.slide === index}" aria-label="第 ${index + 1} 页：${slide.title}">${index + 1}</button>`).join('')}</div><button type="button" class="xz-demo-slide-arrow" data-demo-action="slides-next" aria-label="下一张幻灯片" ${state.slide === 2 ? 'disabled' : ''}>→</button></div><div class="xz-demo-underbar"><p>先让人抓住重点，再补上必要信息。</p>${resetButton()}</div>`;
  }

  function renderCheck() {
    let content;
    if (state.step === 0) content = `<div class="xz-demo-check-split"><div class="xz-demo-check-phone"><span class="xz-demo-chip">待检查的预约页面</span><h3>确认你的预约</h3><div class="xz-demo-ticket"><strong>个人形象照</strong><span>示例周五 · 14:00</span></div>${action(state.clicks ? '再点一次，试试看' : '提交预约', 'check-submit')}<p class="xz-demo-note">连续点两次，看看会发生什么。</p></div><div class="xz-demo-check-result" aria-live="polite"><span class="xz-demo-overline">后台记录 · 本地演示</span>${state.clicks ? `<div class="xz-demo-duplicate-order"><strong>预约 #A001</strong><span>形象照 · 周五 14:00</span></div>` : '<div class="xz-demo-empty-record"><span aria-hidden="true">▤</span><p>还没有预约记录</p></div>'}${state.clicks > 1 ? '<div class="xz-demo-duplicate-order is-duplicate"><strong>预约 #A002</strong><span>形象照 · 周五 14:00</span></div><p class="xz-demo-issue-status">发现了：同一次预约，出了两单。</p>' : state.clicks ? '<p class="xz-demo-note">已有 1 条记录，再点一次试试。</p>' : ''}</div></div>`;
    else if (state.step === 1) content = '<div class="xz-demo-check-method"><span class="xz-demo-chip">把“好像有问题”变成可复现的步骤</span><h3>问题怎么找到的？</h3><ol><li><span>1</span><div><strong>连续点两次“提交”</strong><p>把操作步骤记清楚。</p></div><b aria-hidden="true">↘</b></li><li><span>2</span><div><strong>核对预约记录</strong><p>同一服务、同一时间，多了一单。</p></div><b aria-hidden="true">↘</b></li><li><span>3</span><div><strong>修完，再按原步骤试</strong><p>确认重复点击只保留一条记录。</p></div><b aria-hidden="true">✓</b></li></ol></div>';
    else content = `<div class="xz-demo-check-split"><div class="xz-demo-check-phone"><span class="xz-demo-chip">修复后的效果 · 演示</span><h3>再试一次</h3><div class="xz-demo-ticket"><strong>个人形象照</strong><span>示例周五 · 14:00</span></div>${action(state.fixedSubmitted ? '已提交 · 不再重复' : '提交预约', 'check-fixed-submit', state.fixedSubmitted ? 'disabled' : '')}<p class="xz-demo-note">提交后按钮停用，避免再次提交。</p></div><div class="xz-demo-check-result" aria-live="polite"><span class="xz-demo-overline">后台记录 · 本地演示</span>${state.fixedSubmitted ? '<div class="xz-demo-duplicate-order is-correct"><strong>预约 #A001 <b>✓</b></strong><span>形象照 · 周五 14:00</span></div><p class="xz-demo-correct-status">保留 1 条预约，反馈也清楚。</p>' : '<div class="xz-demo-empty-record"><span aria-hidden="true">▤</span><p>点一次“提交预约”试试</p></div>'}</div></div>`;
    return `${progress(['亲手试问题', '看检查步骤', '再试修复后'], state.step)}<div class="xz-demo-check-board">${content}</div><div class="xz-demo-underbar"><p>${['不是只看页面，也检查操作结果。', '交付清楚的步骤、证据和修改建议。', '实际项目还会核对数据，按约定范围复查。'][state.step]}</p><div class="xz-demo-actions">${state.step < 2 ? action(state.step === 0 ? '查看排查过程 →' : '试试修好以后 →', 'check-next', state.step === 0 && state.clicks < 2 ? 'disabled' : '') : ''}${resetButton()}</div></div>`;
  }

  function focusAction(name, value, index) {
    const candidates = stage.querySelectorAll('[data-demo-action]');
    const next = Array.from(candidates).find(element => element.dataset.demoAction === name && (!value || element.dataset.value === value) && (index === undefined || element.dataset.index === index));
    const focusTarget = next && !next.disabled ? next : stage.querySelector('button:not(:disabled), input');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function onDialogClick(event) {
    if (event.target === dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
      return;
    }
    const button = event.target.closest('[data-demo-action]');
    if (!button || button.disabled) return;
    const name = button.dataset.demoAction;
    if (name === 'close') { dialog.close(); return; }
    if (name === 'knowledge-ask') { answerQuestion(button.dataset.question); return; }
    if (name === 'reset') resetState();
    else if (name.startsWith('shop-')) state.view = name.slice(5);
    else if (name === 'booking-date') { state.date = button.dataset.value; state.time = ''; }
    else if (name === 'booking-time') state.time = button.dataset.value;
    else if (name === 'booking-confirm' && state.time) state.confirmed = true;
    else if (name === 'automation-next') state.step = Math.min(2, state.step + 1);
    else if (name === 'slides-before') state.after = false;
    else if (name === 'slides-after') state.after = true;
    else if (name === 'slides-prev') state.slide = Math.max(0, state.slide - 1);
    else if (name === 'slides-next') state.slide = Math.min(2, state.slide + 1);
    else if (name === 'slides-select') state.slide = Number(button.dataset.index);
    else if (name === 'check-submit') state.clicks = Math.min(2, state.clicks + 1);
    else if (name === 'check-next') state.step = Math.min(2, state.step + 1);
    else if (name === 'check-fixed-submit') state.fixedSubmitted = true;
    render();
    const focusNames = { 'booking-confirm': 'reset', 'automation-next': state.step < 2 ? 'automation-next' : 'reset', 'check-next': state.step === 1 ? 'check-next' : 'check-fixed-submit', 'check-fixed-submit': 'reset' };
    focusAction(focusNames[name] || name, button.dataset.value, button.dataset.index);
  }

  document.addEventListener('click', event => {
    const element = event.target.closest('[data-open-demo]');
    if (!element || element.disabled || !definitions[element.dataset.openDemo]) return;
    event.preventDefault();
    openDemo(element.dataset.openDemo, element);
  });
})();

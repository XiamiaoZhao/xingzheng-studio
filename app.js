'use strict';

// Fill only with the team's chosen public contact details.
const CONTACT = Object.freeze({ email: '', wechat: '' });
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('#main-nav');
function closeMenu() {
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', '打开页面目录');
  nav.classList.remove('is-open');
}
menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') !== 'true';
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? '关闭页面目录' : '打开页面目录');
  nav.classList.toggle('is-open', open);
});
nav.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') { closeMenu(); menuButton.focus(); }
});
window.matchMedia('(min-width: 1024px)').addEventListener('change', event => { if (event.matches) closeMenu(); });

const pageLinks = [...nav.querySelectorAll('.rail-link')];
const pageSections = pageLinks.map(link => document.querySelector(link.getAttribute('href')));
let sectionFrame = null;
function updateCurrentSection() {
  sectionFrame = null;
  const readingLine = Math.min(160, window.innerHeight * .25);
  let current = pageSections[0];
  for (const section of pageSections) {
    if (section.getBoundingClientRect().top <= readingLine) current = section;
  }
  if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8) current = pageSections.at(-1);
  pageLinks.forEach(link => {
    if (link.hash === `#${current.id}`) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  updateExampleReturn();
}
function scheduleSectionUpdate() {
  if (sectionFrame === null) sectionFrame = requestAnimationFrame(updateCurrentSection);
}
window.addEventListener('scroll', scheduleSectionUpdate, { passive: true });
window.addEventListener('resize', scheduleSectionUpdate);
window.addEventListener('pageshow', scheduleSectionUpdate);
window.addEventListener('load', scheduleSectionUpdate);
scheduleSectionUpdate();

const filterButtons = [...document.querySelectorAll('[data-project-filter]')];
const projectGroups = [...document.querySelectorAll('[data-project-group]')];
const groupTitles = { all: '8 个方向 · 按你的需要选', web: '2 个方向 · 做网站、做预约工具', tools: '2 个方向 · 找资料、整理表格更省事', content: '2 个方向 · 做 PPT、整理技术材料', review: '2 个方向 · 查问题、听用户反馈' };
function setProjectFilter(key) {
  if (!Object.hasOwn(groupTitles, key)) return;
  projectGroups.forEach(group => { group.hidden = key !== 'all' && group.dataset.projectGroup !== key; });
  filterButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.projectFilter === key)));
  document.querySelector('#project-filter-status').textContent = groupTitles[key];
  document.querySelectorAll('.rail-projects [data-jump-group]').forEach(link => {
    if (link.dataset.jumpGroup === key) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
  scheduleSectionUpdate();
}
filterButtons.forEach(button => button.addEventListener('click', () => {
  setProjectFilter(button.dataset.projectFilter);
  document.querySelector('.project-filter-bar').scrollIntoView({ block:'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}));
document.querySelectorAll('[data-jump-group]').forEach(link => link.addEventListener('click', () => { setProjectFilter(link.dataset.jumpGroup); }));
function revealHashTarget() {
  let target;
  try { target = document.querySelector(location.hash); } catch { return; }
  const group = target?.closest('[data-project-group]');
  if (group?.hidden) {
    setProjectFilter(group.dataset.projectGroup);
    requestAnimationFrame(() => target.scrollIntoView({ block:'start', behavior:reducedMotion.matches ? 'auto' : 'smooth' }));
  }
}
window.addEventListener('hashchange', revealHashTarget);
revealHashTarget();

const form = document.querySelector('#brief-form');
// Keep examples and the single request form on this page; navigation never copies customer data.
const serviceExamples = {
  '还不确定，帮我看看': { title:'不知道选哪个？先看看实例', copy:'网站、预约、PPT……看看能做成什么样。', target:'deliverables', group:'all', symbol:'↗' },
  '做一个介绍业务的网页': { title:'把业务放到一个好分享的网页里', copy:'客户能看服务、看作品，再留下咨询。', target:'project-website-card', group:'web', image:'website', demo:'website' },
  '做预约或报名工具': { title:'让客户自己选时间、做预约', copy:'选服务、选时间、看确认，少来回沟通。', target:'project-booking-card', group:'web', image:'booking', demo:'booking' },
  '做一个资料问答助手': { title:'资料太多？问一句就找到答案', copy:'把店规、说明和常见问题整理成可问答的资料。', target:'project-knowledge-card', group:'tools', image:'knowledge', demo:'knowledge' },
  '做表格整理或办公工具': { title:'把重复整理表格的事交给工具', copy:'按你的规则整理订单、分类信息、生成汇总。', target:'project-automation-card', group:'tools', image:'automation', demo:'automation' },
  '把 PPT 做好看、讲清楚': { title:'让 PPT 重点清楚、看着舒服', copy:'看看同一页改前、改后，最后拿到可修改文件。', target:'project-slides-card', group:'content', image:'slides', demo:'slides' },
  '整理专利技术材料': { title:'把零散研发资料整理成技术说明', copy:'说清问题、做法和真实依据，方便与代理机构沟通。', target:'project-materials-card', group:'content', symbol:'文' },
  '上线前帮我检查产品': { title:'上线前，先帮你把问题找出来', copy:'认真试一遍关键操作，交给你截图和修改建议。', target:'project-check-card', group:'review', image:'check', demo:'check' },
  '请用户试用、听听反馈': { title:'找用户试一试，看看哪里卡住', copy:'观察实际使用，把反馈整理成具体的改进建议。', target:'project-users-card', group:'review', symbol:'人' }
};
const exampleLink = document.querySelector('#service-example-link');
const exampleDemo = document.querySelector('#service-demo-button');
const exampleImage = document.querySelector('#service-example-image');
const exampleSymbol = document.querySelector('#service-example-symbol');
const exampleReturn = document.querySelector('#example-return');
let browsingExample = false;
function updateServiceExample() {
  const example = serviceExamples[form.elements.service.value] || serviceExamples['还不确定，帮我看看'];
  document.querySelector('#service-example-title').textContent = example.title;
  document.querySelector('#service-example-copy').textContent = example.copy;
  exampleLink.href = `#${example.target}`;
  exampleLink.firstChild.textContent = example.group === 'all' ? '看全部 8 个实例 ' : '看这个方向的实例 ';
  exampleImage.hidden = !example.image;
  exampleSymbol.hidden = Boolean(example.image);
  if (example.image) exampleImage.src = `assets/projects/${example.image}.svg`;
  else exampleSymbol.textContent = example.symbol;
  exampleDemo.hidden = !example.demo;
  if (example.demo) exampleDemo.dataset.openDemo = example.demo;
  else delete exampleDemo.dataset.openDemo;
}
function updateExampleReturn() {
  const bounds = form.getBoundingClientRect();
  const formInView = bounds.bottom > 96 && bounds.top < window.innerHeight - 40;
  exampleReturn.hidden = !browsingExample || formInView;
}
form.elements.service.addEventListener('input', updateServiceExample);
form.elements.service.addEventListener('change', updateServiceExample);
window.addEventListener('pageshow', updateServiceExample);
document.querySelectorAll('[data-view-example]').forEach(link => link.addEventListener('click', () => {
  const selected = link === exampleLink ? serviceExamples[form.elements.service.value] : null;
  setProjectFilter(selected?.group || 'all');
  browsingExample = true;
  document.querySelector('#example-return-label').textContent = selected && selected.group !== 'all' ? selected.title : '你填写的内容会保留';
  scheduleSectionUpdate();
}));
document.querySelector('#return-to-request').addEventListener('click', () => { browsingExample = false; updateExampleReturn(); });
document.querySelector('#dismiss-example-return').addEventListener('click', () => { browsingExample = false; updateExampleReturn(); });
updateServiceExample();
document.querySelectorAll('a[href="#brief-form"]').forEach(link => link.addEventListener('click', () => {
  requestAnimationFrame(() => form.elements.service.focus({preventScroll:true}));
}));
document.querySelectorAll('[data-service]').forEach(link => link.addEventListener('click', () => {
  if (sendingRequest) return;
  if (form.elements.service.value !== link.dataset.service) {
    form.elements.service.value = link.dataset.service;
    form.elements.service.dispatchEvent(new Event('input', {bubbles:true}));
  }
}));
function makeText(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
const contactDetails = document.querySelector('#contact-details');
if (CONTACT.email) {
  const link = makeText('a', CONTACT.email);
  link.href = `mailto:${CONTACT.email}`;
  contactDetails.append(link);
}
if (CONTACT.wechat) contactDetails.append(makeText('p', `微信：${CONTACT.wechat}`));
const sendButton = document.querySelector('#send-request');
const requestStatus = document.querySelector('#request-status');
sendButton.disabled = false;
let sendingRequest = false;
let pendingRequest = null;
let requestSent = false;

function newRequestId() {
  // getRandomValues also works on the current HTTP site.
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
function showRequestStatus(message, kind = 'info') {
  requestStatus.hidden = false;
  requestStatus.textContent = message;
  requestStatus.dataset.kind = kind;
}
function requestErrorMessage(response, data) {
  if (response.status === 429) return '这会儿提交较多，请稍后再试。你填写的内容还在。';
  if (response.status === 413) return '内容有些长，请精简后再发送。';
  if (response.status === 403) return '请从行整官网打开页面后再发送需求。';
  if (response.status === 409) return '这次提交状态需要刷新，请重新点击发送。';
  if (response.status === 400 && typeof data.message === 'string') return data.message;
  return '暂时没有收到确认。内容已保留，请稍后重试，相同内容不会重复保存。';
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (sendingRequest || requestSent || !form.reportValidity()) return;
  const formData = new FormData(form);
  const value = key => String(formData.get(key) || '').trim();
  const missing = ['name', 'product', 'contact'].find(key => !value(key));
  if (missing) {
    form.elements[missing].setCustomValidity('请写一点具体内容。');
    form.elements[missing].reportValidity();
    return;
  }
  const values = Object.fromEntries(['service', 'product', 'name', 'contact', 'timeline', 'budget', 'demo', 'website'].map(key => [key, value(key)]));
  const fingerprint = JSON.stringify(values);
  if (!pendingRequest || pendingRequest.fingerprint !== fingerprint) {
    pendingRequest = { id:newRequestId(), fingerprint };
  }
  const payload = { request_id:pendingRequest.id, ...values };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  sendingRequest = true;
  sendButton.disabled = true;
  sendButton.textContent = '正在发送…';
  form.setAttribute('aria-busy', 'true');
  // Freeze just the submitted controls while keeping their values in place.
  const controls = [...form.querySelectorAll('input, select, textarea:not([readonly])')];
  controls.forEach(control => { control.disabled = true; });
  document.querySelector('#brief-result').hidden = true;
  showRequestStatus('正在把需求发给我们，请稍等。');
  try {
    const response = await fetch('/api/requests', {
      method:'POST',
      headers:{'Content-Type':'application/json', 'Accept':'application/json'},
      credentials:'omit',
      cache:'no-store',
      body:JSON.stringify(payload),
      signal:controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      if (response.status === 409) pendingRequest = null;
      throw new Error(requestErrorMessage(response, data));
    }
    if (data.request_id !== payload.request_id || !data.created_at || Number.isNaN(Date.parse(data.created_at))) {
      throw new Error('暂时没有收到完整确认。内容已保留，请重试。');
    }
    requestSent = true;
    const reference = data.receipt_code || data.request_id;
    const localTime = new Date(data.created_at).toLocaleString('zh-CN', { hour12:false });
    document.querySelector('#request-number').textContent = reference;
    document.querySelector('#request-time').textContent = `接收时间：${localTime}`;
    const brief = ['行，整！｜已提交的需求', `需求编号：${reference}`, `接收时间：${localTime}`, '', `称呼 / 团队：${values.name}`, `想做的事：${values.service}`, `我的需求：${values.product}`, `希望用上时间：${values.timeline || '先聊聊再定'}`, `预算：${values.budget}`, `参考链接：${values.demo || '暂未提供'}`, `联系我：${values.contact}`].join('\n');
    document.querySelector('#brief-output').value = brief;
    document.querySelector('#brief-result').hidden = false;
    document.querySelector('#brief-status').textContent = '这份副本仅供你保存，不需要重复发送。';
    showRequestStatus('发送成功，需求已保存。', 'success');
    sendButton.textContent = '已发送 ✓';
    document.querySelector('#brief-result').scrollIntoView({ behavior:reducedMotion.matches ? 'auto' : 'smooth', block:'nearest' });
  } catch (error) {
    const message = error.name === 'AbortError' || error instanceof TypeError
      ? '暂时没有收到确认。填写内容已保留，请重试，相同内容不会重复保存。'
      : error.message;
    showRequestStatus(message || '发送未完成，请稍后重试。', 'error');
    sendButton.textContent = '重新发送需求';
  } finally {
    clearTimeout(timeout);
    sendingRequest = false;
    form.setAttribute('aria-busy', 'false');
    controls.forEach(control => { control.disabled = false; });
    sendButton.disabled = requestSent;
  }
});
form.addEventListener('input', event => {
  if (event.target.setCustomValidity) event.target.setCustomValidity('');
  if (requestSent) {
    requestSent = false;
    pendingRequest = null;
    document.querySelector('#brief-result').hidden = true;
    showRequestStatus('内容已更改，可以发送一份新需求。');
    sendButton.disabled = false;
    sendButton.textContent = '发送新的需求';
  }
});
document.querySelector('#copy-brief').addEventListener('click', async () => {
  const output = document.querySelector('#brief-output');
  const status = document.querySelector('#brief-status');
  try {
    if (!navigator.clipboard || !window.isSecureContext) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(output.value);
    status.textContent = '需求副本已复制，留存即可。';
  } catch {
    output.focus(); output.select();
    status.textContent = '已选中副本，请手动复制，或点击“下载副本”。';
  }
});
document.querySelector('#download-brief').addEventListener('click', () => {
  const blob = new Blob(['\uFEFF', document.querySelector('#brief-output').value], {type:'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = '行整-需求回执.txt';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  document.querySelector('#brief-status').textContent = '需求副本已准备下载，请保存回执编号。';
});
document.querySelector('#year').textContent = new Date().getFullYear();

'use strict';

// Add the team's chosen public contact here before a public launch.
const CONTACT = Object.freeze({ email: '', wechat: '' });

const REPORTS = {
  booking: {
    title: '预约小程序 · 核心流程验收', scope: '创建、取消与名额恢复',
    advice: '建议先修复重复占位问题，再复测取消后的名额恢复流程。',
    issues: [
      { priority: 'P0', title: '连续提交，产生重复预约', condition: '同一测试账号、同一场次，提交按钮尚未返回结果。', steps: '连续点击两次“确认预约”，检查预约记录与剩余名额。', expected: '同一请求仅生成一条有效预约。', observed: '演示情形：生成两条记录，名额被重复扣减。', action: '为提交请求增加幂等校验，并复测重复点击与网络重试。' },
      { priority: 'P1', title: '取消预约后，名额没有恢复', condition: '已有一条成功预约，且仍在允许取消的时间内。', steps: '取消预约后刷新场次列表，检查剩余名额。', expected: '预约取消成功，剩余名额按业务规则恢复。', observed: '演示情形：记录已取消，但名额仍被占用。', action: '核对取消事务与库存更新，复测取消成功及失败分支。' },
      { priority: 'P2', title: '预约失败后，用户不知道下一步', condition: '场次名额已满，用户提交预约。', steps: '观察错误提示与可用操作。', expected: '明确告知原因，并提供重新选择场次的入口。', observed: '演示情形：仅显示“请求失败”，无返回入口。', action: '补充具体提示，保留已填信息，并提供可继续的操作。' }
    ]
  },
  membership: {
    title: '会员工具 · 关键路径验收', scope: '开通、续期与内容访问',
    advice: '建议先验证服务端权限控制，再复测支付状态与会员到期边界。',
    issues: [
      { priority: 'P0', title: '非会员可以直接访问受限内容', condition: '客户授权的测试环境，使用无会员权限的测试账号。', steps: '通过约定测试入口访问会员内容，检查服务端返回结果。', expected: '服务端依据账号权限拒绝访问。', observed: '演示情形：页面隐藏了入口，服务端仍返回受限内容。', action: '补充服务端鉴权，在约定账号与接口范围内复测。' },
      { priority: 'P1', title: '支付处理中，页面提前显示开通成功', condition: '使用支付测试环境，订单仍处于处理中。', steps: '查看支付完成页与会员中心显示的状态。', expected: '以可信的订单状态为准，并展示处理中状态。', observed: '演示情形：页面已显示成功，但会员权益尚未生效。', action: '统一订单状态来源，增加处理中与失败后的查询入口。' },
      { priority: 'P2', title: '到期时间与续期规则说明不清', condition: '已有会员剩余有效期，准备续期。', steps: '查看续期说明与操作后的到期时间。', expected: '用户能够预先理解续期计算规则。', observed: '演示情形：仅显示付款金额，没有说明有效期如何延长。', action: '展示续期后的预计到期时间，并核对边界日期。' }
    ]
  },
  assistant: {
    title: 'AI 知识助手 · 回答与异常验证', scope: '资料引用、未知问题与调用失败',
    advice: '建议明确知识边界与失败处理，再通过约定问题集进行回答质量复测。',
    issues: [
      { priority: 'P1', title: '回答附带了无法追溯的引用', condition: '约定知识库与问题集，答案需要提供依据。', steps: '提出有明确资料来源的问题，逐一核对引用。', expected: '引用可以打开，且确实支持对应结论。', observed: '演示情形：引用条目存在，但内容不支持回答。', action: '校验引用与回答的对应关系，增加来源展示与人工抽查。' },
      { priority: 'P1', title: '资料中没有答案，仍给出确定结论', condition: '问题超出约定知识库覆盖范围。', steps: '提交一条资料缺失的问题，并对照原始材料。', expected: '说明缺少依据，并请求补充信息或提示人工确认。', observed: '演示情形：系统给出没有证据支持的确定答案。', action: '增加知识边界与拒答策略，用未覆盖问题复测。' },
      { priority: 'P2', title: '模型调用超时，界面持续等待', condition: '在约定测试环境模拟调用超时。', steps: '发起问题后观察等待状态与恢复入口。', expected: '在合理等待后说明失败，允许重试或保留问题。', observed: '演示情形：界面持续加载，用户无法继续操作。', action: '增加超时处理、取消与重试机制，并核对重复调用成本。' }
    ]
  }
};

function makeText(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function renderReport(key) {
  const report = REPORTS[key];
  if (!report) return;
  document.querySelector('#report-title').textContent = report.title;
  document.querySelector('#report-scope').textContent = report.scope;
  document.querySelector('#report-advice').textContent = report.advice;
  const list = document.querySelector('#report-issues');
  list.replaceChildren();
  report.issues.forEach((issue, index) => {
    const details = document.createElement('details');
    details.className = 'report-issue';
    details.open = index === 0;
    const summary = document.createElement('summary');
    summary.append(makeText('span', issue.priority, `priority${issue.priority === 'P0' ? ' priority-high' : ''}`), makeText('span', issue.title));
    const expand = makeText('span', '+', 'issue-expand');
    expand.setAttribute('aria-hidden', 'true');
    summary.append(expand);
    const body = makeText('div', '', 'issue-detail');
    for (const [label, field] of [['条件', 'condition'], ['复现', 'steps'], ['预期', 'expected'], ['观察', 'observed'], ['建议', 'action']]) {
      const paragraph = document.createElement('p');
      paragraph.append(makeText('strong', `${label}：`), document.createTextNode(issue[field]));
      body.append(paragraph);
    }
    details.append(summary, body);
    list.append(details);
  });
  document.querySelectorAll('[data-scenario]').forEach(button => {
    const selected = button.dataset.scenario === key;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelector('#sample-report').setAttribute('aria-labelledby', `tab-${key}`);
}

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
}
function scheduleSectionUpdate() {
  if (sectionFrame === null) sectionFrame = requestAnimationFrame(updateCurrentSection);
}
window.addEventListener('scroll', scheduleSectionUpdate, { passive: true });
window.addEventListener('resize', scheduleSectionUpdate);
window.addEventListener('pageshow', scheduleSectionUpdate);
window.addEventListener('load', scheduleSectionUpdate);
scheduleSectionUpdate();

const tabs = [...document.querySelectorAll('[data-scenario]')];
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => renderReport(tab.dataset.scenario));
  tab.addEventListener('keydown', event => {
    let next;
    if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = (index + 1) % tabs.length;
    else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next !== undefined) { event.preventDefault(); tabs[next].focus(); renderReport(tabs[next].dataset.scenario); }
  });
});
renderReport('booking');

const form = document.querySelector('#brief-form');
document.querySelectorAll('[data-service]').forEach(link => link.addEventListener('click', () => {
  form.elements.service.value = link.dataset.service;
}));

const contactDetails = document.querySelector('#contact-details');
if (CONTACT.email) {
  const link = makeText('a', CONTACT.email);
  link.href = `mailto:${CONTACT.email}`;
  contactDetails.append(link);
}
if (CONTACT.wechat) contactDetails.append(makeText('p', `微信：${CONTACT.wechat}`));

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const value = key => String(data.get(key) || '').trim();
  if (!value('name') || !value('product') || !value('concern') || !value('contact')) {
    const field = ['name', 'product', 'concern', 'contact'].find(key => !value(key));
    form.elements[field].setCustomValidity('请填写具体内容。');
    form.elements[field].reportValidity();
    return;
  }
  const brief = [
    '行，整！｜项目合作需求', '',
    `称呼 / 团队：${value('name')}`, `需要的帮助：${value('service')}`,
    `项目与目标受众：${value('product')}`, `演示入口：${value('demo') || '暂未提供'}`,
    `希望交付时间：${value('timeline') || '待沟通'}`, `已有材料与待解决问题：${value('concern')}`,
    `联系我的方式：${value('contact')}`, `预算范围：${value('budget')}`, '',
    '希望先沟通项目范围、交付内容与报价。'
  ].join('\n');
  document.querySelector('#brief-output').value = brief;
  document.querySelector('#brief-result').hidden = false;
  document.querySelector('#brief-status').textContent = CONTACT.email || CONTACT.wechat ? '内容已生成，请核对后通过团队联系方式发送。' : '复制后，可通过你与团队约定的渠道发给我们。';
  if (CONTACT.email) {
    const emailLink = document.querySelector('#email-brief');
    emailLink.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(`项目合作咨询｜${value('name')}`)}&body=${encodeURIComponent(brief)}`;
    emailLink.hidden = false;
  }
  document.querySelector('#brief-result').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
});
form.addEventListener('input', event => { if (event.target.setCustomValidity) event.target.setCustomValidity(''); });
document.querySelector('#copy-brief').addEventListener('click', async () => {
  const text = document.querySelector('#brief-output');
  const status = document.querySelector('#brief-status');
  try {
    if (!navigator.clipboard || !window.isSecureContext) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(text.value);
    status.textContent = '简报已复制。核对后发给团队即可。';
  } catch {
    text.focus(); text.select();
    status.textContent = '已选中简报内容，请手动复制，或点击“下载简报”。';
  }
});
document.querySelector('#download-brief').addEventListener('click', () => {
  const blob = new Blob(['\uFEFF', document.querySelector('#brief-output').value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = '行整-项目合作需求.txt';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  document.querySelector('#brief-status').textContent = '简报已准备下载。请核对内容后发送。';
});
document.querySelector('#year').textContent = new Date().getFullYear();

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
  if (group?.hidden) setProjectFilter(group.dataset.projectGroup);
}
window.addEventListener('hashchange', revealHashTarget);
revealHashTarget();

const form = document.querySelector('#brief-form');
document.querySelectorAll('[data-service]').forEach(link => link.addEventListener('click', () => {
  form.elements.service.value = link.dataset.service;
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
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const value = key => String(data.get(key) || '').trim();
  const field = ['name', 'product', 'contact'].find(key => !value(key));
  if (field) {
    form.elements[field].setCustomValidity('请写一点具体内容。');
    form.elements[field].reportValidity();
    return;
  }
  const brief = ['行，整！｜我想做这个', '', `称呼 / 团队：${value('name')}`, `想做的事：${value('service')}`, `我的需求：${value('product')}`, `希望用上时间：${value('timeline') || '先聊聊再定'}`, `预算：${value('budget')}`, `参考链接：${value('demo') || '暂未提供'}`, `联系我：${value('contact')}`, '', '想先看看怎么做、多久能好、总共多少钱。'].join('\n');
  document.querySelector('#brief-output').value = brief;
  document.querySelector('#brief-result').hidden = false;
  document.querySelector('#brief-status').textContent = '需求已整理，请核对后通过你与团队约定的渠道发送。';
  if (CONTACT.email) {
    const emailLink = document.querySelector('#email-brief');
    emailLink.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(`项目咨询｜${value('name')}`)}&body=${encodeURIComponent(brief)}`;
    emailLink.hidden = false;
  }
  document.querySelector('#brief-result').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block:'nearest' });
});
form.addEventListener('input', event => { if (event.target.setCustomValidity) event.target.setCustomValidity(''); });
document.querySelector('#copy-brief').addEventListener('click', async () => {
  const output = document.querySelector('#brief-output');
  const status = document.querySelector('#brief-status');
  try {
    if (!navigator.clipboard || !window.isSecureContext) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(output.value);
    status.textContent = '需求已复制，核对后发给团队即可。';
  } catch {
    output.focus(); output.select();
    status.textContent = '已选中需求内容，请手动复制，或点击“下载需求”。';
  }
});
document.querySelector('#download-brief').addEventListener('click', () => {
  const blob = new Blob(['\uFEFF', document.querySelector('#brief-output').value], {type:'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = '行整-我的需求.txt';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  document.querySelector('#brief-status').textContent = '需求已准备下载。请核对内容后发给团队。';
});
document.querySelector('#year').textContent = new Date().getFullYear();

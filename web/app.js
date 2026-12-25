// MultiSight — page logic. The native shell (main.swift) owns the API key, the network and the
// roster of people; this page sends {type:'send', …} through the bridge and receives events via
// window.host(). Nobody is named in this file: people arrive in the 'init' event.
(() => {
  'use strict';

  const svg = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const TABLE = {
    id: 'table', name: '圆桌', sub: 'Round Table', tag: '同一个问题，几种回答',
    intro: '把问题摆上桌，每位各说各的，也会互相接话。',
    asks: ['三十岁，该求稳还是去冒险？', '怎样做出不后悔的重大决定？', '钱和热爱，哪个更重要？', 'AI 时代，普通人最该学什么？'],
    glyph: '<circle cx="12" cy="7" r="3"/><circle cx="6.6" cy="16" r="3"/><circle cx="17.4" cy="16" r="3"/>',
  };
  let people = [];                 // in sidebar order
  let P = { table: TABLE };        // by id
  const modes = () => ['table', ...people.map((p) => p.id)];
  const seats = () => [...people].sort((a, b) => (a.seat ?? a.order ?? 1e3) - (b.seat ?? b.order ?? 1e3)).map((p) => p.id);
  const nameOf = (id) => (P[id] ? P[id].name : id);

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge;
  const post = (m) => bridge && bridge.postMessage(m);

  // A person's folder supplies their colour, mark and picture; take only what is safe to draw.
  const hex = (c, fallback) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);
  const safeGlyph = (g) => (typeof g === 'string' && g.length < 3000 && !/<\s*(script|foreignObject|image|use|a|style)\b|\bon\w+\s*=|javascript:|href/i.test(g) ? g : null);
  const safePic = (u) => (typeof u === 'string' && /^(data:image\/(png|jpeg);base64,|\.\.\/skills\/)/.test(u) ? u : null);
  const initials = (n) => String(n).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  function setPeople(list) {
    people = (Array.isArray(list) ? list : []).filter((p) => p && /^[a-z0-9][a-z0-9-]{0,39}$/.test(p.id) && p.id !== 'table' && p.name)
      .map((p) => ({ ...p, asks: Array.isArray(p.asks) ? p.asks.slice(0, 4).map(String) : [], glyph: safeGlyph(p.glyph), avatar: safePic(p.avatar) }));
    P = { table: TABLE };
    let css = '';
    for (const p of people) {
      P[p.id] = p;
      const c = p.color || {};
      css += `[data-mode="${p.id}"]{--accent:${hex(c.light, '#6e6e73')}}\n@media (prefers-color-scheme: dark){[data-mode="${p.id}"]{--accent:${hex(c.dark, '#a1a1a6')}}}\n`;
    }
    $('tints').textContent = css;
    const on = seats();
    on.forEach((id, i) => { if (!(id in state.speakers)) state.speakers[id] = on.length <= 4 || i < 3; });
  }

  function ava(who, cls = '') {
    const p = P[who];
    if (!p) return `<span class="ava ${cls}">?</span>`;
    if (p.avatar) return `<span class="ava pic ${cls}" data-mode="${who}"><img src="${p.avatar}" alt=""></span>`;
    return `<span class="ava ${cls}" data-mode="${who}">${p.glyph ? svg(p.glyph) : esc(initials(p.name))}</span>`;
  }

  const state = {
    convs: [],            // {id, mode, title, updated, msgs:[{role:'user',text} | {role:'assistant',who,text,error?,note?}]}
    current: null,        // conversation id, or null for a fresh page
    mode: 'table',
    deep: false,
    web: true,             // search the web (and X) while answering
    speakers: {},         // who is asked at the round table
    hasKey: true, keySource: 'none',
    sync: { auto: true, people: [] },
    flash: '',
  };
  let active = null;      // {conv, queue:[who], msg, reqId, status}

  const conv = () => state.convs.find((c) => c.id === state.current) || null;
  const syncOf = (id) => state.sync.people.find((s) => s.id === id) || null;

  // ---------- persistence ----------
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const convs = state.convs.map((c) => ({ ...c, msgs: c.msgs.filter((m) => m.role === 'user' || m.text) }));
      post({ type: 'save', data: JSON.stringify({ v: 2, convs, deep: state.deep, web: state.web, mode: state.mode, speakers: state.speakers }) });
    }, 250);
  }

  function when(ms) {
    if (!ms) return '';
    const d = new Date(ms), n = new Date();
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const gap = Math.round((day(n) - day(d)) / 864e5);
    return gap === 0 ? `今天 ${hm}` : gap === 1 ? `昨天 ${hm}` : `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  // ---------- markdown (small, escapes everything first) ----------
  function inline(s) {
    const codes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    return s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${codes[+i]}</code>`);
  }
  function md(src) {
    const lines = esc(src).split('\n');
    const out = [];
    let para = [], list = null, quote = [], code = null;
    const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join('<br>'))}</p>`); para = []; } };
    const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
    const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${quote.map((q) => `<p>${inline(q)}</p>`).join('')}</blockquote>`); quote = []; } };
    const flushAll = () => { flushPara(); flushList(); flushQuote(); };
    for (const line of lines) {
      if (code) {
        if (/^\s*```/.test(line)) { out.push(`<pre><code>${code.join('\n')}</code></pre>`); code = null; } else code.push(line);
        continue;
      }
      let m;
      if (/^\s*```/.test(line)) { flushAll(); code = []; }
      else if (!line.trim()) flushAll();
      else if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flushAll(); const n = Math.min(3, m[1].length); out.push(`<h${n}>${inline(m[2])}</h${n}>`); }
      else if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { flushAll(); out.push('<hr>'); }
      else if ((m = line.match(/^\s*&gt;\s?(.*)$/))) { flushPara(); flushList(); quote.push(m[1]); }
      else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { flushPara(); flushQuote(); if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); }
      else if ((m = line.match(/^\s*\d+[.、)]\s+(.*)$/))) { flushPara(); flushQuote(); if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); }
      else if (list && /^\s{2,}\S/.test(line)) list.items[list.items.length - 1] += '<br>' + line.trim();
      else { flushList(); flushQuote(); para.push(line); }
    }
    if (code) out.push(`<pre><code>${code.join('\n')}</code></pre>`);
    flushAll();
    return out.join('');
  }

  // ---------- rendering ----------
  function renderSide() {
    $('mentors').innerHTML = modes().map((m) => {
      const s = syncOf(m);
      const dot = P[m].live ? `<i class="live${s && s.busy ? ' busy' : ''}" title="会联网同步近况"></i>` : '';
      return `<button class="mentor${state.mode === m && !state.current ? ' on' : ''}" data-mode="${m}" data-pick="${m}">
        ${ava(m)}<div><b>${esc(P[m].name)}</b><small>${esc(P[m].tag || '')}</small></div>${dot}
      </button>`;
    }).join('');
    const list = state.convs.filter((c) => P[c.mode]).sort((a, b) => b.updated - a.updated);
    $('history').innerHTML = list.length ? list.map((c) => `
      <div class="hist${c.id === state.current ? ' on' : ''}" data-mode="${c.mode}" data-open="${c.id}" role="button">
        <i></i><span>${esc(c.title)}</span><button class="del" data-del="${c.id}" title="删除">×</button>
      </div>`).join('') : '<div class="hist-empty">问过的问题会留在这里</div>';
    const busy = state.sync.people.filter((s) => s.busy).map((s) => nameOf(s.id));
    $('state').textContent = busy.length ? `正在同步 ${busy.join('、')} 的近况…` : state.flash;
  }

  function renderHead() {
    const p = P[state.mode];
    const c = conv();
    $('head').innerHTML = c
      ? `${ava(state.mode, 'sm')}<b>${esc(p.name)}</b><span>${esc(c.title)}</span>`
      : '';
  }

  function freshHTML(id) {
    const s = syncOf(id);
    if (!P[id].live || !s) return '';
    const line = s.busy ? '正在联网查找最新的言论和动向…'
      : s.error ? esc(s.error)
      : s.last ? `同步于 ${when(s.last)} · 共 ${s.count} 条` : '还没有同步过';
    const items = (s.recent || []).map((e) => `<li><time>${esc(String(e.date || '').slice(5))}</time><span>${esc(e.text || '')}</span></li>`).join('');
    return `<div class="fresh"><div class="top"><i class="${s.busy ? 'busy' : ''}"></i><b>近况记忆</b><span>${line}</span>
      ${s.count ? `<button data-mem="${id}">全部</button>` : ''}${s.busy ? '' : `<button data-sync="${id}">立即同步</button>`}</div>${items ? `<ul>${items}</ul>` : ''}</div>`;
  }

  // "x.com", "reuters.com": what a source link shows
  function siteOf(url) {
    try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch (e) { return ''; }
  }

  function msgHTML(m, i) {
    if (m.role === 'user') return `<div class="msg user"><div class="bubble">${esc(m.text)}</div></div>`;
    const live = active && active.msg === m;
    const searching = live && active.status === 'searching';
    const looking = searching ? `正在联网查${active.query ? '：' + esc(active.query) : ''}` : '';
    const dots = (label) => `<div class="dots"><i></i><i></i><i></i>${label}</div>`;
    let body;
    if (m.error) body = `<div class="err">${esc(m.error)}<button data-retry="${i}">重试</button></div>`;
    else if (!m.text && live) body = dots(searching ? looking : active.status === 'thinking' ? '在想' : '');
    else body = `<div class="md">${md(m.text)}</div>${searching ? dots(looking) : ''}`;
    const note = m.note ? `<div class="note">${esc(m.note)}</div>` : '';
    const srcs = !live && Array.isArray(m.sources) && m.sources.length
      ? `<div class="srcs"><span>来源</span>${m.sources.map((s) => `<a href="${esc(s.url)}" title="${esc(s.title || s.url)}">${esc(siteOf(s.url))}</a>`).join('')}</div>` : '';
    const tools = !live && m.text ? `<div class="tools"><button data-copy="${i}">复制</button></div>` : '';
    return `<div class="msg ai" data-mode="${esc(m.who)}" data-i="${i}">${ava(m.who, 'sm')}<div class="body"><div class="who">${esc(nameOf(m.who))}</div>${body}${note}${srcs}${tools}</div></div>`;
  }

  function renderThread(keepScroll) {
    const c = conv();
    const sc = $('scroll');
    const nearBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
    if (!c) {
      const p = P[state.mode];
      const avas = state.mode === 'table' ? seats().slice(0, 5).map((w) => ava(w, 'lg')).join('') || ava('table', 'lg') : ava(state.mode, 'lg');
      $('thread').innerHTML = `<div class="hero"><div class="avas">${avas}</div>
        <h1>${esc(p.name)}</h1><div class="sub">${esc(p.sub || '')}</div><p>${esc(p.intro || '')}</p>
        <div class="asks">${p.asks.map((a) => `<button class="ask" data-ask="${esc(a)}">${esc(a)}</button>`).join('')}</div>
        ${state.mode === 'table' ? '' : freshHTML(state.mode)}</div>`;
    } else {
      $('thread').innerHTML = c.msgs.map(msgHTML).join('');
    }
    if (!keepScroll || nearBottom) sc.scrollTop = c ? sc.scrollHeight : 0;
  }

  function renderComposer() {
    $('chips').innerHTML = seats().map((w) => `<button class="chip${state.speakers[w] ? ' on' : ''}" data-mode="${w}" data-chip="${w}"><i></i>${esc(P[w].name)}</button>`).join('');
    const go = $('go');
    if (active) {
      go.disabled = false; go.title = '停止';
      go.innerHTML = '<svg viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1.6" fill="currentColor"/></svg>';
    } else {
      go.disabled = !$('box').value.trim(); go.title = '发送';
      go.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/></svg>';
    }
    $('box').placeholder = state.mode === 'table' ? '把问题摆上桌' : `问 ${P[state.mode].name}`;
  }

  function render(keepScroll) {
    if (!P[state.mode]) state.mode = 'table';
    document.body.dataset.mode = state.mode;
    renderSide(); renderHead(); renderThread(keepScroll); renderComposer();
  }

  let raf = 0;
  function renderLive() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!active || active.conv.id !== state.current) return;
      const i = active.conv.msgs.indexOf(active.msg);
      const el = $('thread').querySelector(`.msg.ai[data-i="${i}"]`);
      const sc = $('scroll');
      const nearBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
      if (el) { const t = document.createElement('div'); t.innerHTML = msgHTML(active.msg, i); el.querySelector('.body').innerHTML = t.querySelector('.body').innerHTML; }
      else renderThread(true);
      if (nearBottom) sc.scrollTop = sc.scrollHeight;
    });
  }

  // ---------- conversation flow ----------
  function buildMessages(c, who) {
    const table = c.mode === 'table';
    const out = [];
    let pend = [];
    const flush = () => { if (pend.length) { out.push({ role: 'user', content: pend.join('\n\n') }); pend = []; } };
    for (const m of c.msgs) {
      if (active && m === active.msg) continue;
      if (m.role === 'user') pend.push(table ? `【提问者】\n${m.text}` : m.text);
      else if (!m.text) continue;
      else if (m.who === who) { flush(); out.push({ role: 'assistant', content: m.text }); }
      else pend.push(`【${nameOf(m.who)}】\n${m.text}`);
    }
    flush();
    return out;
  }

  function next() {
    if (!active) return;
    if (!active.queue.length) { active = null; save(); render(true); return; }
    const who = active.queue.shift();
    const msg = { role: 'assistant', who, text: '' };
    active.conv.msgs.push(msg);
    active.msg = msg; active.reqId = uid(); active.status = 'waiting';
    post({ type: 'send', id: active.reqId, persona: who, table: active.conv.mode === 'table', deep: state.deep, web: state.web, messages: buildMessages(active.conv, who) });
    render(true);
    $('scroll').scrollTop = $('scroll').scrollHeight;
  }

  function ask(text) {
    text = text.trim();
    if (!text || active || !people.length) return;
    if (!state.hasKey) { showGate(false); return; }
    let c = conv();
    if (!c) {
      c = { id: uid(), mode: state.mode, title: text.replace(/\s+/g, ' ').slice(0, 28), updated: Date.now(), msgs: [] };
      state.convs.push(c); state.current = c.id;
    }
    let speakers = c.mode === 'table' ? seats().filter((w) => state.speakers[w]) : [c.mode];
    if (!speakers.length) speakers = seats().slice(0, 3);
    c.msgs.push({ role: 'user', text });
    c.updated = Date.now();
    active = { conv: c, queue: speakers };
    $('box').value = ''; grow();
    next();
  }

  function stop() { if (active) { active.queue = []; post({ type: 'stop', id: active.reqId }); } }

  function openMode(m) { if (active || !P[m]) return; state.mode = m; state.current = null; closePop(); render(); $('box').focus(); save(); }
  function openConv(id) { if (active) return; const c = state.convs.find((x) => x.id === id); if (!c || !P[c.mode]) return; state.current = id; state.mode = c.mode; closePop(); render(); $('box').focus(); }

  // ---------- events from the shell ----------
  let flashTimer = 0;
  window.host = (ev) => {
    switch (ev.type) {
      case 'init': {
        state.hasKey = ev.hasKey; state.keySource = ev.keySource;
        if (ev.sync) state.sync = ev.sync;
        try {
          const d = JSON.parse(ev.data || '{}');
          if (Array.isArray(d.convs)) state.convs = d.convs.filter((c) => c && typeof c.mode === 'string' && Array.isArray(c.msgs));
          state.deep = !!d.deep;
          state.web = d.web !== false;
          if (d.speakers && typeof d.speakers === 'object') state.speakers = { ...d.speakers };
          if (typeof d.mode === 'string') state.mode = d.mode;
        } catch (e) { /* start fresh */ }
        setPeople(ev.personas);
        render();
        if (!state.hasKey) showGate(true); else $('box').focus();
        break;
      }
      case 'status':
        if (active && ev.id === active.reqId) {
          if (ev.state === 'searching') { active.status = 'searching'; active.query = ev.query || active.query || ''; renderLive(); }
          else if (!active.msg.text) { active.status = ev.state; renderLive(); }
        }
        break;
      case 'delta':
        if (active && ev.id === active.reqId) { active.msg.text += ev.text; active.status = 'writing'; renderLive(); }
        break;
      case 'done':
        if (active && ev.id === active.reqId) {
          const m = active.msg;
          const srcs = (Array.isArray(ev.sources) ? ev.sources : []).filter((s) => s && typeof s.url === 'string' && siteOf(s.url));
          if (srcs.length && m.text) m.sources = srcs.map((s) => ({ url: s.url, title: String(s.title || '') }));
          if (ev.stop === 'refusal' && !m.text) m.error = '这个问题没能得到回答，换个问法试试。';
          else if (ev.stop === 'max_tokens') m.note = '回答太长，被截断了。';
          else if (ev.stop === 'stopped' && !m.text) active.conv.msgs.splice(active.conv.msgs.indexOf(m), 1);
          active.conv.updated = Date.now();
          active.msg = null;
          next();
        }
        break;
      case 'error':
        if (active && ev.id === active.reqId) {
          active.msg.error = ev.message; active.queue = []; active.msg = null;
          if (ev.code === 'nokey' || ev.code === 'badkey') { state.hasKey = ev.code !== 'nokey'; }
          next();
          if (ev.code === 'nokey') showGate(true);
        }
        break;
      case 'key':
        state.hasKey = ev.hasKey; state.keySource = ev.keySource;
        if (ev.ok && ev.hasKey) { $('gate').hidden = true; $('key-in').value = ''; $('box').focus(); }
        else if (!ev.ok) $('key-msg').textContent = ev.message || '保存失败';
        else if (!ev.hasKey) showGate(true);
        if (!$('pop').hidden) renderPop();
        break;
      case 'sync':
        state.sync = ev.sync;
        if (ev.done) {
          const s = syncOf(ev.done);
          state.flash = s && s.error ? `${nameOf(ev.done)} 的近况没同步成功` : ev.added ? `${nameOf(ev.done)} 新增 ${ev.added} 条近况` : `${nameOf(ev.done)} 暂无新动向`;
          clearTimeout(flashTimer);
          flashTimer = setTimeout(() => { state.flash = ''; renderSide(); }, 8000);
        }
        renderSide();
        if (!conv() && !active) renderThread(true);
        if (!$('pop').hidden) renderPop();
        break;
      case 'ask':
        if (!active && people.length) { openMode(P[ev.who] ? ev.who : 'table'); ask(String(ev.q || '')); }
        break;
      case 'menu':
        if (ev.action === 'new') openMode(state.mode);
        break;
    }
  };

  // ---------- settings + key gate ----------
  function renderPop() {
    const keyLine = !state.hasKey ? '未设置' : state.keySource === 'own' ? '已保存在钥匙串' : '正在使用钥匙串里已有的 Claude 密钥';
    const live = state.sync.people;
    const syncRows = live.map((s) => {
      const line = s.busy ? '正在联网查找…' : s.error ? esc(s.error) : s.last ? `${when(s.last)} 同步 · 共 ${s.count} 条` : '还没有同步过';
      return `<div class="row"><div><b>${esc(nameOf(s.id))}</b><small class="${s.error && !s.busy ? 'bad' : ''}">${line}</small></div>
        ${s.count ? `<button class="link" data-mem="${s.id}">查看</button>` : ''}<button class="link" data-sync="${s.id}"${s.busy ? ' disabled' : ''}>立即同步</button></div>`;
    }).join('');
    $('pop').innerHTML = `
      <h3>设置</h3>
      <div class="row"><div><b>深度思考</b><small>回答前想得更久，更慢一些</small></div><button class="switch${state.deep ? ' on' : ''}" data-set="deep"></button></div>
      <div class="row"><div><b>实时联网</b><small>回答时搜索网页和 X 上的最新言论，并在回答下方列出来源；会慢一些</small></div><button class="switch${state.web ? ' on' : ''}" data-set="web"></button></div>
      <div class="row"><div><b>近况自动同步</b><small>每 6 小时联网查一次在世人物的新言论，记进他的记忆</small></div><button class="switch${state.sync.auto ? ' on' : ''}" data-set="auto"></button></div>
      ${syncRows}
      <div class="row"><div><b>人物</b><small>每位人物是一个文件夹，放进去就会出现在这里</small></div><button class="link" data-set="people">打开文件夹</button></div>
      <div class="row"><div><b>API 密钥</b><small>${keyLine}</small></div><button class="link" data-set="key">更换</button>${state.keySource === 'own' ? '<button class="link" data-set="rmkey">移除</button>' : ''}</div>
      <div class="about">回答由 Claude 依据公开的信件、演讲、访谈和传记资料生成，用来借鉴他们的思考方式。不是本人言论，也不是投资建议。对话只保存在这台 Mac 上。</div>`;
  }
  function closePop() { $('pop').hidden = true; }
  function showGate(forced) {
    $('gate-avas').innerHTML = seats().slice(0, 5).map((w) => ava(w, 'lg')).join('');
    $('key-msg').textContent = '';
    $('key-cancel').hidden = forced;
    $('gate').hidden = false;
    closePop();
    setTimeout(() => $('key-in').focus(), 50);
  }

  // ---------- input ----------
  const box = $('box');
  function grow() { box.style.height = 'auto'; box.style.height = Math.min(190, box.scrollHeight) + 'px'; renderComposer(); }
  box.addEventListener('input', grow);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); ask(box.value); }
  });
  $('go').addEventListener('click', () => (active ? stop() : ask(box.value)));
  $('new').addEventListener('click', () => openMode(state.mode));
  $('gear').addEventListener('click', (e) => { e.stopPropagation(); if ($('pop').hidden) { renderPop(); $('pop').hidden = false; } else closePop(); });
  $('key-go').addEventListener('click', () => post({ type: 'setKey', key: $('key-in').value }));
  $('key-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') post({ type: 'setKey', key: $('key-in').value }); });
  $('key-cancel').addEventListener('click', () => { $('gate').hidden = true; });

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-pick],[data-open],[data-del],[data-ask],[data-chip],[data-copy],[data-retry],[data-set],[data-sync],[data-mem],a[href]');
    if (!$('pop').hidden && !e.target.closest('#pop')) closePop();
    if (!t) return;
    const d = t.dataset;
    if (t.tagName === 'A') { e.preventDefault(); post({ type: 'open', url: t.href }); }
    else if (d.del) {
      e.stopPropagation();
      const c = state.convs.find((x) => x.id === d.del);
      if (c && !(active && active.conv === c) && confirm(`删除“${c.title}”？`)) {
        state.convs = state.convs.filter((x) => x !== c);
        if (state.current === c.id) state.current = null;
        save(); render();
      }
    }
    else if (d.pick) openMode(d.pick);
    else if (d.open) openConv(d.open);
    else if (d.ask) ask(d.ask);
    else if (d.chip) {
      state.speakers[d.chip] = !state.speakers[d.chip];
      if (!seats().some((w) => state.speakers[w])) state.speakers[d.chip] = true;
      renderComposer(); save();
    }
    else if (d.copy) {
      const m = conv() && conv().msgs[+d.copy];
      if (m) { post({ type: 'copy', text: m.text }); t.textContent = '已复制'; setTimeout(() => { t.textContent = '复制'; }, 1200); }
    }
    else if (d.retry) {
      const c = conv(); const m = c && c.msgs[+d.retry];
      if (c && m && !active && P[m.who]) { c.msgs.splice(+d.retry, 1); active = { conv: c, queue: [m.who] }; next(); }
    }
    else if (d.sync) post({ type: 'syncNow', id: d.sync });
    else if (d.mem) post({ type: 'showMemory', id: d.mem });
    else if (d.set === 'deep') { state.deep = !state.deep; save(); renderPop(); }
    else if (d.set === 'web') { state.web = !state.web; save(); renderPop(); }
    else if (d.set === 'auto') post({ type: 'setAutoSync', on: !state.sync.auto });
    else if (d.set === 'people') post({ type: 'openPeople' });
    else if (d.set === 'key') showGate(false);
    else if (d.set === 'rmkey') post({ type: 'removeKey' });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('pop').hidden) closePop(); else if (active) stop(); } });

  render();
  post({ type: 'ready' });
})();

// Development only: stands in for the native shell when index.html is opened in a browser.
// build.sh does not copy this file into the app.
if (!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge)) {
  const SAMPLE = '这让我想起我 11 岁买的第一只股票。\n\n我以 38 美元买了三股，涨到 40 就卖了，后来它涨到了 202。那次我学到的不是选股，而是耐心。\n\n- 先把不懂的东西划掉\n- 剩下的，慢慢等一个好球\n\n> 你不需要每个球都挥棒。';
  const q = new URLSearchParams(location.search);
  // stand-in for the blurred desktop the real window shows through
  document.documentElement.style.background = matchMedia('(prefers-color-scheme: dark)').matches
    ? 'radial-gradient(900px 600px at 15% 20%, #31407a, transparent 70%), radial-gradient(800px 700px at 85% 80%, #6a2f55, transparent 70%), #15161c'
    : 'radial-gradient(900px 600px at 15% 20%, #a9c4ff, transparent 70%), radial-gradient(800px 700px at 85% 80%, #ffc9b0, transparent 70%), #e9ecf3';
  const timers = {};
  let sync = { auto: true, people: [{ id: 'musk', last: Date.now() - 36e5, count: 8, busy: false, recent: [
    { date: '2026-12-10', text: '示例条目 1：这里显示联网同步到的近况。' },
    { date: '2026-12-09', text: '示例条目 2：这里显示联网同步到的近况。' },
    { date: '2026-12-08', text: '示例条目 3：这里显示联网同步到的近况。' }] }] };
  const convs = [
    { id: 'a1', mode: 'table', title: '三十岁，该求稳还是去冒险？', updated: Date.now() - 1000, msgs: [
      { role: 'user', text: '三十岁，该求稳还是去冒险？' },
      { role: 'assistant', who: 'buffett', text: SAMPLE },
      { role: 'assistant', who: 'munger', text: '反过来想。先问：怎样才能把这件事彻底搞砸？然后别去做那些事。\n\n我没什么要补充的。' },
      { role: 'assistant', who: 'musk', text: '先把问题降到物理层面。限制到底是什么？\n\n1. 质疑每一条需求\n2. 删掉不必要的部分\n3. 再去优化' },
    ] },
    { id: 'a2', mode: 'munger', title: '怎样才能少做蠢事？', updated: Date.now() - 50000, msgs: [{ role: 'user', text: '怎样才能少做蠢事？' }, { role: 'assistant', who: 'munger', text: '反过来想。' }] },
  ];
  const load = async () => {
    const out = [];
    for (const id of ['musk', 'munger', 'buffett']) {
      const p = await (await fetch(`../skills/ask-${id}/persona.json`)).json();
      const pic = `../skills/ask-${id}/avatar.png`;
      if (!q.has('nopic') && (await fetch(pic, { method: 'HEAD' })).ok) p.avatar = pic;
      out.push(p);
    }
    return out.sort((a, b) => a.order - b.order);
  };
  window.webkit = { messageHandlers: { bridge: { postMessage(m) {
    if (m.type === 'ready') load().then((personas) => window.host({ type: 'init', hasKey: !q.has('nokey'), keySource: 'shared', personas, sync, data: JSON.stringify({ convs: q.has('empty') ? [] : convs }) }));
    if (m.type === 'send') {
      let i = 0;
      setTimeout(() => window.host({ type: 'status', id: m.id, state: 'thinking' }), 300);
      if (m.web) setTimeout(() => window.host({ type: 'status', id: m.id, state: 'searching', query: 'example query December 2026' }), 500);
      timers[m.id] = setInterval(() => {
        if (i >= SAMPLE.length) { clearInterval(timers[m.id]); window.host({ type: 'done', id: m.id, stop: 'end_turn', sources: m.web ? [{ url: 'https://x.com/example/status/1', title: 'A post on X' }, { url: 'https://www.reuters.com/technology/example', title: 'An article' }] : [] }); return; }
        window.host({ type: 'delta', id: m.id, text: SAMPLE.slice(i, i + 3) }); i += 3;
      }, 30);
    }
    if (m.type === 'stop') { clearInterval(timers[m.id]); window.host({ type: 'done', id: m.id, stop: 'stopped' }); }
    if (m.type === 'setKey') window.host({ type: 'key', ok: true, hasKey: true, keySource: 'own' });
    if (m.type === 'setAutoSync') { sync = { ...sync, auto: m.on }; window.host({ type: 'sync', sync }); }
    if (m.type === 'syncNow') {
      sync = { ...sync, people: sync.people.map((s) => ({ ...s, busy: true })) }; window.host({ type: 'sync', sync });
      setTimeout(() => { sync = { ...sync, people: sync.people.map((s) => ({ ...s, busy: false, last: Date.now(), count: s.count + 2 })) }; window.host({ type: 'sync', sync, done: 'musk', added: 2 }); }, 2500);
    }
  } } } };
}

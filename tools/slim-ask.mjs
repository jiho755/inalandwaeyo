const op = process.argv[2], list = await (await fetch('http://127.0.0.1:9222/json')).json(), t = list.find(x => x.type === 'page') || list[0];
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
const js = `new Promise(ok => { const N = window.MateunjariNative, t = performance.now(), id = 'zz' + Math.random(); N.addEventListener('message', e => { const d = JSON.parse(e.data); if (d.id === id) ok(e.data + ' ' + Math.round(performance.now() - t) + 'ms'); }); N.postMessage(JSON.stringify({ id, op: '${op}', action: 'available' })); setTimeout(() => ok('NO ANSWER'), 40000); })`;
ws.onmessage = e => { const d = JSON.parse(e.data); if (d.id === 1) { console.log(JSON.stringify(d.result.result.value || d.result)); process.exit(0); } };
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: js, awaitPromise: true, returnByValue: true } }));

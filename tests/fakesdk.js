// 브라우저 안에서 Firebase SDK 자리를 대신하는 가짜. 실제 페이지 코드(어댑터 포함)는 그대로 돌고,
// 데이터는 Node 쪽 store(규칙 검사 포함)로 가요.  window.__FB_OVERRIDE 로 주입해요.
(() => {
  class FirebaseError extends Error { constructor(code) { super(code); this.code = code; } }
  class Timestamp { constructor(ms) { this.ms = ms; } toMillis() { return this.ms; } static fromMillis(ms) { return new Timestamp(ms); } }
  const SERVER = { __server: true };
  const enc = v => v instanceof Timestamp ? { $ts: v.ms } : v && v.__server ? { $st: 1 } : Array.isArray(v) ? v.map(enc) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
  const dec = v => v && typeof v === 'object' && '$ts' in v ? new Timestamp(v.$ts) : Array.isArray(v) ? v.map(dec) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)])) : v;
  const users = [];
  let current = null;
  try { current = JSON.parse(localStorage.getItem('__fbUser') || 'null'); } catch (e) { /* */ }
  const auth = { get currentUser() { return current; } };
  const notify = () => users.forEach(cb => setTimeout(() => cb(current), 0));
  const rpc = async (op, args) => {
    if (window.__fbOffline) throw new FirebaseError('unavailable');
    if (window.__fbHang) await new Promise(() => {});
    const r = await window.__fbCall(op, Object.assign({}, args, { uid: current ? current.uid : null, provider: current ? 'google.com' : null }));
    if (r.error) throw new FirebaseError(r.error);
    return r.value;
  };
  const snapOf = (path, v) => ({ id: path.split('/').pop(), ref: { path }, exists: () => !!v, data: () => (v ? dec(v.data) : undefined) });
  const listeners = new Map(); let lid = 0;
  window.__fbPush = (id, docs) => { const l = listeners.get(id); if (l && !window.__fbOffline) l.cb({ docs: docs.map(d => snapOf(d.path, { data: d.data })) }); };
  window.__FB_OVERRIDE = {
    Timestamp,
    initializeApp: () => ({}), getFirestore: () => ({}), getAuth: () => auth,
    GoogleAuthProvider: class { static credential(t) { return { idToken: t }; } },
    indexedDBLocalPersistence: {}, browserLocalPersistence: {},
    initializeAuth: (app, o) => { window.__authOpts = o; return auth; },
    async signInWithCredential(a, c) {
      if (window.__fbOffline) throw new FirebaseError('auth/network-request-failed');
      const n = window.__credUser;
      if (!n || !c || c.idToken !== n.token) throw new FirebaseError('auth/invalid-credential');
      current = { uid: n.uid, email: n.email, providerData: [{ providerId: 'google.com' }] };
      try { localStorage.setItem('__fbUser', JSON.stringify(current)); } catch (e) { /* */ }
      notify();
    },
    serverTimestamp: () => SERVER,
    doc: (db, ...p) => ({ path: p.join('/') }),
    collection: (db, ...p) => ({ path: p.join('/'), isCol: true }),
    onAuthStateChanged: (a, cb) => { users.push(cb); setTimeout(() => cb(current), 0); return () => { const i = users.indexOf(cb); if (i >= 0) users.splice(i, 1); }; },
    async signInWithPopup() {
      const n = window.__nextSignIn; window.__nextSignIn = null;
      if (window.__fbOffline) throw Object.assign(new FirebaseError('auth/network-request-failed'));
      if (!n) throw new FirebaseError('auth/popup-closed-by-user');
      if (n.error) throw new FirebaseError(n.error);
      current = { uid: n.uid, email: n.email, providerData: [{ providerId: n.provider || 'google.com' }] };
      try { localStorage.setItem('__fbUser', JSON.stringify(current)); } catch (e) { /* */ }
      notify();
    },
    async signOut() { current = null; try { localStorage.removeItem('__fbUser'); } catch (e) { /* */ } notify(); },
    async getDoc(ref) { const v = await rpc('get', { path: ref.path }); return snapOf(ref.path, v); },
    async setDoc(ref, data) { await rpc('write', { ops: [{ op: 'set', path: ref.path, data: enc(data) }] }); },
    async deleteDoc(ref) { await rpc('write', { ops: [{ op: 'delete', path: ref.path }] }); },
    async getDocs(col) { const l = await rpc('list', { path: col.path }); return { docs: l.map(d => snapOf(d.path, { data: d.data })) }; },
    writeBatch() { const ops = []; return { delete(ref) { ops.push({ op: 'delete', path: ref.path }); }, set(ref, d) { ops.push({ op: 'set', path: ref.path, data: enc(d) }); }, commit: () => rpc('write', { ops }) }; },
    async runTransaction(db, fn) {
      for (let i = 0; i < 5; i++) {
        const reads = [], writes = [];
        const tx = {
          async get(ref) { const v = await rpc('get', { path: ref.path }); reads.push({ path: ref.path, version: v ? v.version : 0 }); return snapOf(ref.path, v); },
          set(ref, d) { writes.push({ op: 'set', path: ref.path, data: enc(d) }); return tx; },
          delete(ref) { writes.push({ op: 'delete', path: ref.path }); return tx; }
        };
        const out = await fn(tx);
        const r = await rpc('commit', { reads, writes });
        if (!r.retry) return out;
      }
      throw new FirebaseError('aborted');
    },
    onSnapshot(col, cb, errCb) {
      const id = ++lid; listeners.set(id, { cb });
      rpc('listen', { path: col.path, id }).catch(e => errCb && errCb(e));
      return () => { listeners.delete(id); rpc('unlisten', { id }).catch(() => {}); };
    }
  };
})();

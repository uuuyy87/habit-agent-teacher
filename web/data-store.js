// --- Backend Capability Matrix ---
// The only source of truth for how window.dataStore behaves differently per
// backend. To wire up a new backend: add one entry below, spreading
// DEFAULT_CAPABILITIES and overriding only what's actually different (check
// the matching make*Adapter above for ground truth). If a field stops
// changing the generated doc, delete it — this table only holds dimensions
// that actually alter what the LLM is told it can do.
const DEFAULT_CAPABILITIES = {
  filterOps: ['==', '!=', '<', '<=', '>', '>=', 'in', 'array-contains'], // `where` ops actually honored server-side
  serverPagination: true,  // false => orderBy/limit/cursor are silently ignored; list() just returns up to maxRows
  maxRows: null,           // hard per-call row cap, if any (null = none beyond what's requested)
  realtime: false,         // true => subscribe() re-fires on change; false => fires once, never updates
  rpc: false,              // true => call() is implemented; false => call() throws
  notes: [],               // free-text quirks that don't fit a field above — keep each to one line
};

const BACKEND_CAPABILITIES = {
  firebase: {
    ...DEFAULT_CAPABILITIES,
    realtime: true,
  },
  supabase: {
    ...DEFAULT_CAPABILITIES,
    filterOps: ['==', '!=', '<', '<=', '>', '>=', 'in'], // adapter's op map has no 'array-contains' entry
    realtime: true,
    rpc: true,
  },
  phpapi: {
    ...DEFAULT_CAPABILITIES,
    filterOps: ['=='],
    serverPagination: false,
    maxRows: 200,
    notes: [],
  },
  restapi: {
    ...DEFAULT_CAPABILITIES,
    filterOps: 'passthrough', // operator string is forwarded to your API as-is
    rpc: true,
    notes: ['orderBy/limit/cursor are also just forwarded as query params — confirm your API actually implements sorting/pagination before relying on them'],
  },
  localstorage: {
    ...DEFAULT_CAPABILITIES, // needs zero overrides — the reference implementation
  },
};

// The one function every srcdoc builder calls. Returns the full HTML fragment
// needed for window.dataStore to exist inside whatever document it's dropped into:
// SDK script tags (if the active backend needs one) + this same file loaded
// again inside that iframe + the actual bootstrap call.
// The SDK urls and the init/bootstrap source are shared by the two injection
// builders below (srcdoc HTML vs. the editor's `libs` payload) — they differ
// only in packaging, never in content.
const FIREBASE_SDK_URLS = [
  'https://www.gstatic.com/firebasejs/10.8.1/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore-compat.js',
];
const SUPABASE_SDK_URL = 'https://unpkg.com/@supabase/supabase-js@2';

function _backendRuntimeConfig() {
  const backend = appState.dataBackend || 'localstorage';
  return {
    backend,
    baseUrl: backend === 'phpapi' ? (appState.phpApiBaseUrl || '') : (appState.restApiBaseUrl || ''),
    apiSpecJson: backend === 'phpapi' ? JSON.stringify(appState.phpApiSpec || null) : 'null',
  };
}

function _firebaseInitCode() {
  const safeConfigStr = encodeURIComponent(appState.firebaseConfig);
  return `try {
  let raw = decodeURIComponent('${safeConfigStr}').replace(/(const|let|var)\\s+firebaseConfig\\s*=\\s*/, '').replace(/;\\s*$/, '');
  firebase.initializeApp(new Function("return " + raw)());
  window.db = firebase.firestore();
} catch(e) { console.error('Firebase init failed', e); }`;
}

function _supabaseInitCode() {
  return `window.supabaseClient = supabase.createClient('${appState.supabaseUrl}', '${appState.supabaseAnonKey || ''}');`;
}

function _dataStoreBootstrapCode() {
  const { backend, baseUrl, apiSpecJson } = _backendRuntimeConfig();
  const key=backend==='phpapi'&&appState.phpApiSpec?.transport==='workshop-post'?window.workshopExportTestKey?.()||'':'';
  return `window.dataStore = bootstrapDataStore('${backend}', {
  db: window.db,
  client: window.supabaseClient,
  baseUrl: ${JSON.stringify(baseUrl)},
  apiSpec: ${apiSpecJson},
  getAuthHeader: () => ({})
});\n${key?'window.dataStore.setTestKey('+JSON.stringify(key).replace(/</g,'\\u003c')+');':''}`;
}

// Absolute URL to this file, resolved against the BUILDER page. A srcdoc
// preview has no useful base URL of its own, and an exported project lives at
// a different path entirely — which is why the old relative "js/data-store.js"
// resolved to nothing in both, and window.dataStore silently never existed.
const DATA_STORE_URL = (function () {
  try { return new URL('js/data-store.js?v=20261216bool1', document.baseURI).href; }
  catch (e) { return 'js/data-store.js'; }
})();

let _dataStoreSourceCache = null;
async function _getDataStoreSource() {
  if (_dataStoreSourceCache) return _dataStoreSourceCache;
  try {
    _dataStoreSourceCache = await fetch(DATA_STORE_URL).then(r => r.text());
  } catch (e) {
    console.warn('Could not fetch the data-store.js source', e);
    _dataStoreSourceCache = '';
  }
  return _dataStoreSourceCache;
}
window.preloadDataStoreSource = _getDataStoreSource;

// Warm the cache as soon as the builder page loads, so the SYNCHRONOUS srcdoc
// builders can inline the source instead of making the sandbox fetch a path it
// can't resolve. `appState` only exists on the builder page — this same file is
// re-executed inside every preview and exported app, where preloading would be
// a pointless round-trip.
if (typeof appState !== 'undefined') _getDataStoreSource();

// dataStoreSrc: pass this ONLY when the consuming document has its own copy of
// data-store.js sitting next to it (cloud upload and QR export both write one
// to the project root). Every other surface gets the source inlined.
function _dataStoreScriptTag(dataStoreSrc) {
  if (dataStoreSrc) return `<script src="${dataStoreSrc}"><\/script>`;
  if (_dataStoreSourceCache) {
    // A raw "</script>" anywhere in the source would close this block early.
    return `<script>\n${_dataStoreSourceCache.replace(/<\/script/gi, '<\\/script')}\n<\/script>`;
  }
  console.warn('data-store.js source not cached yet — falling back to a network <script src>');
  return `<script src="${DATA_STORE_URL}"><\/script>`;
}

function buildBackendInjectionHtml({ dataStoreSrc = '' } = {}) {
  const { backend } = _backendRuntimeConfig();
  let sdkTags = '';

  if (backend === 'firebase' && appState.firebaseConfig) {
    sdkTags = FIREBASE_SDK_URLS.map(u => `<script src="${u}"><\/script>`).join('\n      ')
      + `\n      <script>\n${_firebaseInitCode()}\n      <\/script>`;
  }

  if (backend === 'supabase' && appState.supabaseUrl) {
    sdkTags = `<script src="${SUPABASE_SDK_URL}"><\/script>\n      <script>${_supabaseInitCode()}<\/script>`;
  }

  return `
    ${sdkTags}
    ${_dataStoreScriptTag(dataStoreSrc)}
    <script>
      ${_dataStoreBootstrapCode()}
    <\/script>`;
}

// Builds the { js, css } payload for handleAICodeResponse's `libs` field —
// injects into the *target editor project's* index.html, not this page's.
async function buildEditorLibsPayload() {
  await window.workshopEnsureBackendConnection?.();
  const { backend } = _backendRuntimeConfig();
  const js = [];
  const css = [];

  if (backend === 'firebase' && appState.firebaseConfig) {
    FIREBASE_SDK_URLS.forEach(src => js.push({ type: 'url', src }));
    js.push({ type: 'file', filename: 'firebase-init', code: _firebaseInitCode() });
  }

  if (backend === 'supabase' && appState.supabaseUrl) {
    js.push({ type: 'url', src: SUPABASE_SDK_URL });
    js.push({ type: 'file', filename: 'supabase-init', code: _supabaseInitCode() });
  }

  // Every backend needs the adapter code — generated modules call
  // window.dataStore.* unconditionally, including localstorage/restapi.
  const dataStoreSource = await _getDataStoreSource();
  if (dataStoreSource) js.push({ type: 'file', filename: 'datastore-adapter', code: dataStoreSource });

  js.push({ type: 'file', filename: 'datastore-bootstrap', code: _dataStoreBootstrapCode() });

  // window.MWXAuth, only for projects with App 登入 on (js/app-login.js, builder page only).
  js.push(...(window.WorkshopAppLogin?.editorLibsFiles(appState) || []));

  return { js, css };
}

window.buildEditorLibsPayload = buildEditorLibsPayload;

class DataStoreError extends Error {
  constructor(message, { code, table, op, cause } = {}) {
    super(message);
    this.name = 'DataStoreError';
    this.code = code;
    this.table = table;
    this.op = op;
    this.cause = cause;
  }
}

function normalizeError(e, table, op) {
  if (e instanceof DataStoreError) return e;
  const code = e.code === 'permission-denied' ? 'permission-denied'
             : e.status === 404 || e.code === 'not-found' ? 'not-found'
             : e instanceof TypeError ? 'network'
             : 'unknown';
  return new DataStoreError(e.message, { code, table, op, cause: e });
}

function withCrossCuttingDefaults(adapter, opts = {}) {
  const manageTimestamps = opts.manageTimestamps !== false; // default true for backends that expect it
  return {
    ...adapter,
    async create(table, data) {
      const payload = manageTimestamps
        ? { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...data }
        : data;
      try { return await adapter.create(table, payload); }
      catch (e) { throw normalizeError(e, table, 'create'); }
    },
    async update(table, id, patch) {
      const payload = manageTimestamps
        ? { ...patch, updatedAt: new Date().toISOString() }
        : patch;
      try { return await adapter.update(table, id, payload); }
      catch (e) { throw normalizeError(e, table, 'update'); }
    },
    async list(table, opts) { try { return await adapter.list(table, opts); } catch (e) { throw normalizeError(e, table, 'list'); } },
    async get(table, id) { try { return await adapter.get(table, id); } catch (e) { throw normalizeError(e, table, 'get'); } },
    async remove(table, id) { try { return await adapter.remove(table, id); } catch (e) { throw normalizeError(e, table, 'remove'); } },
  };
}

function makeFirebaseAdapter(db) {
  return {
    capabilities: BACKEND_CAPABILITIES.firebase,
    async list(table, { where = [], orderBy = [], limit: lim, cursor } = {}) {
      let ref = db.collection(table);
      where.forEach(([f, op, v]) => { ref = ref.where(f, op, v); });
      orderBy.forEach(([f, dir]) => { ref = ref.orderBy(f, dir); });
      if (cursor) ref = ref.startAfter(JSON.parse(atob(cursor)));
      if (lim) ref = ref.limit(lim);
      const snap = await ref.get();
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const last = snap.docs[snap.docs.length - 1];
      const nextCursor = (lim && rows.length === lim && last) ? btoa(JSON.stringify(last.data())) : null;
      return { rows, nextCursor };
    },
    async get(table, id) {
      const doc = await db.collection(table).doc(id).get();
      return doc.exists ? { id: doc.id, ...doc.data() } : null;
    },
    async create(table, data) {
      const ref = db.collection(table).doc();
      await ref.set(data);
      return { id: ref.id, ...data };
    },
    async update(table, id, patch) {
      await db.collection(table).doc(id).update(patch);
      return { id, ...patch };
    },
    async remove(table, id) { await db.collection(table).doc(id).delete(); },
    subscribe(table, cb) {
      return db.collection(table).onSnapshot(
        snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
        err => cb([], err)
      );
    },
    async createMany(table, rows) {
      const batch = db.batch();
      const refs = rows.map(r => { const ref = db.collection(table).doc(); batch.set(ref, r); return ref; });
      await batch.commit();
      return refs.map((ref, i) => ({ id: ref.id, ...rows[i] }));
    },
    async transaction(fn) {
      return db.runTransaction(async tx => fn(makeFirebaseAdapter(db)));
    },
    async call() { throw new DataStoreError('call() not wired — connect to a Cloud Function', { code: 'unknown' }); },
  };
}

function makeSupabaseAdapter(client) {
  const opMap = { '==': 'eq', '!=': 'neq', '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte', in: 'in' };
  return {
    capabilities: BACKEND_CAPABILITIES.supabase,
    async list(table, { where = [], orderBy = [], limit: lim, cursor } = {}) {
      let q = client.from(table).select('*');
      where.forEach(([f, op, v]) => {
        const mapped = opMap[op];
        if (!mapped) throw new DataStoreError(`"${op}" is not supported on the supabase backend`, { code: 'unknown', table, op: 'list' });
        q = q[mapped](f, v);
      });
      orderBy.forEach(([f, dir]) => { q = q.order(f, { ascending: dir === 'asc' }); });
      const offset = cursor ? parseInt(atob(cursor), 10) : 0;
      if (lim) q = q.range(offset, offset + lim - 1);
      const { data, error } = await q;
      if (error) throw error;
      const nextCursor = (lim && data.length === lim) ? btoa(String(offset + lim)) : null;
      return { rows: data, nextCursor };
    },
    async get(table, id) {
      const { data, error } = await client.from(table).select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async create(table, data) {
      const { data: row, error } = await client.from(table).insert(data).select().single();
      if (error) throw error;
      return row;
    },
    async update(table, id, patch) {
      const { data: row, error } = await client.from(table).update(patch).eq('id', id).select().single();
      if (error) throw error;
      return row;
    },
    async remove(table, id) {
      const { error } = await client.from(table).delete().eq('id', id);
      if (error) throw error;
    },
    subscribe(table, cb) {
      const channel = client.channel(`${table}-changes`)
        .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
          client.from(table).select('*').then(({ data }) => cb(data || []));
        })
        .subscribe();
      client.from(table).select('*').then(({ data }) => cb(data || [])); 
      return () => client.removeChannel(channel);
    },
    async call(actionName, payload) {
      const { data, error } = await client.rpc(actionName, payload);
      if (error) throw error;
      return data;
    },
  };
}

// Structured workshop PHP uses POST bodies, including composite keys and fixed JOIN endpoints.
function makeWorkshopPhpAdapter(baseUrl,spec){
  const recordSelections=new Map();
  let key='';const root=String(baseUrl||'').replace(/\/$/,'');
  const ensureKey=()=>{
    if(!key && typeof window!=='undefined' && window.MWX_WORKSHOP_KEY_PROMPT===true){
      try{key=String(window.parent.resolvePlanningPreviewKey?.(baseUrl,window)||'');}catch{}
    }
    if(key)return Promise.resolve();
    return Promise.reject(new DataStoreError('後端授權尚未完成交接，請由 AI Code 重新準備連線後執行。',{code:'permission-denied'}));
  };
  const resource=table=>{const r=spec.resources?.[table];if(!r)throw new DataStoreError('Unknown table',{code:'invalid-argument'});return r;};
  const endpoint=table=>{resource(table);const e=spec.endpoints?.find(e=>e.kind==='table'&&e.table===table);if(!e)throw new DataStoreError('Missing endpoint',{code:'invalid-argument'});return e.file;};
  const fullKey=(table,id)=>{const keys=resource(table).primaryKeys||[resource(table).pk];const value=id&&typeof id==='object'?id:keys.length===1?{[keys[0]]:id}:{};if(keys.some(k=>value[k]===undefined||value[k]===null||value[k]===''))throw new DataStoreError('Complete primary key required',{code:'invalid-argument'});return Object.fromEntries(keys.map(k=>[k,value[k]]));};
  const request=async(file,body)=>{await ensureKey();if(!/^[a-zA-Z0-9_]+\.php$/.test(file))throw new DataStoreError('Invalid endpoint',{code:'invalid-argument'});const r=await fetch(root+'/'+file,{method:'POST',headers:{'Content-Type':'application/json','X-Workshop-Key':key},body:JSON.stringify(body)});const json=await r.json();if(!r.ok)throw new DataStoreError(json.userMessage||json.message||json.error||'API failed',{code:r.status===403?'permission-denied':r.status===404?'not-found':'unknown',cause:json});return json;};
  const checkedData=(table,data,create)=>{
    if(!data||typeof data!=='object'||Array.isArray(data))throw new DataStoreError('請填寫有效的資料',{code:'invalid-argument'});
    const values={...data};
    for(const c of resource(table).columns||[]){
      if((create&&c.required)||Object.hasOwn(data,c.name)){
        if(data[c.name]===undefined||(c.required&&(data[c.name]===null||data[c.name]==='')))throw new DataStoreError('請填寫或選擇 '+c.name+'，再重新送出。',{code:'invalid-argument'});
      }
      // DATETIME has no ISO timezone suffix. Zoned JavaScript instants are
      // stored as UTC; timezone-free SQL/local values keep their wall time.
      const value=data[c.name];
      if(/^(DATETIME|TIMESTAMP)(\b|\()/i.test(String(c.type||''))&&typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)){
        const instant=new Date(value);
        if(Number.isNaN(instant.getTime()))throw new DataStoreError('請填寫有效的日期時間：'+c.name,{code:'invalid-argument'});
        values[c.name]=instant.toISOString().slice(0,19).replace('T',' ');
      }
      // MySQL has no boolean type (BOOLEAN is TINYINT(1)): JSON false reaches the PHP
      // API as false and MySQL rejects it (sqlState 22007), so send 1/0 as the REST adapter does.
      if(typeof value==='boolean')values[c.name]=value?1:0;
    }
    return values;
  };
  return {capabilities:{...BACKEND_CAPABILITIES.phpapi,filterOps:[],maxRows:100,rpc:true},setTestKey(value){key=String(value||'').trim();},
    async selectRecord(table,rows){
      const schema=resource(table);
      if(!Array.isArray(rows)||rows.length>100)throw new DataStoreError('請先載入最多 100 筆候選資料',{code:'invalid-argument'});
      const candidates=rows.map(row=>{fullKey(table,row);return {...row};});
      if(!candidates.length)return null;if(candidates.length===1)return candidates[0];
      if(typeof document==='undefined')throw new DataStoreError('請在前端選擇要修改的資料',{code:'invalid-argument'});
      const signature=JSON.stringify([table,candidates]);
      if(recordSelections.has(signature))return recordSelections.get(signature);
      const selection=new Promise(resolve=>{
        const dialog=document.createElement('dialog');dialog.setAttribute('aria-label','選擇要修改的資料');
        dialog.style.cssText='max-width:560px;width:calc(100% - 32px);box-sizing:border-box;border:1px solid #cbd5e1;border-radius:14px;padding:24px;color:#173451;background:white;font:16px/1.6 sans-serif';
        dialog.innerHTML='<form><h2 style="margin:0 0 8px">選擇要修改的資料</h2><p>找到多筆符合的資料，請選擇其中一筆後繼續。</p><label>資料<select required style="display:block;width:100%;padding:12px;margin:8px 0 20px"></select></label><button type="submit" disabled style="padding:10px 16px">選擇並繼續</button><button type="button" data-cancel style="margin-left:12px;padding:10px 16px">取消</button></form>';
        const select=dialog.querySelector('select'),submit=dialog.querySelector('[type="submit"]');
        select.add(new Option('請選擇一筆資料',''));
        const fields=[...new Set([...(schema.primaryKeys||[schema.pk]),...(schema.columns||[]).map(c=>c.name)])].filter(Boolean).slice(0,6);
        candidates.forEach((row,i)=>{const label=fields.filter(field=>row[field]!=null).map(field=>{const column=schema.columns?.find(c=>c.name===field);return (column?.label||field)+'：'+String(row[field]).slice(0,80);}).join(' · ');select.add(new Option(label,String(i)));});
        let done=false;const finish=row=>{if(done)return;done=true;dialog.close();dialog.remove();resolve(row);};
        select.onchange=()=>{submit.disabled=select.value==='';};
        dialog.querySelector('form').onsubmit=e=>{e.preventDefault();if(select.value!==''&&candidates[Number(select.value)])finish(candidates[Number(select.value)]);};
        dialog.querySelector('[data-cancel]').onclick=()=>finish(null);
        dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});dialog.addEventListener('close',()=>finish(null));
        document.body.appendChild(dialog);dialog.showModal();select.focus();
      });
      const pending=selection.finally(()=>recordSelections.delete(signature));recordSelections.set(signature,pending);return pending;
    },
    async list(table,opts={}){if(opts.where?.length||opts.orderBy||opts.cursor)throw new DataStoreError('此後端尚未支援搜尋、排序或分頁',{code:'invalid-argument'});const result=await request(endpoint(table),{op:'list',table,limit:Math.max(1,Math.min(100,Number(opts.limit)||20))});return {rows:result.data||[],nextCursor:null};},
    async get(table,id){try{return (await request(endpoint(table),{op:'get',table,key:fullKey(table,id)})).data;}catch(e){if(e.code==='not-found')return null;throw e;}},
    async create(table,data){const result=await request(endpoint(table),{op:'create',table,data:checkedData(table,data,true)});const row={...data};const auto=resource(table).columns.find(c=>c.auto);if(auto&&result.insertId&&String(result.insertId)!=='0')row[auto.name]=result.insertId;return row;},
    async update(table,id,data){const k=fullKey(table,id);await request(endpoint(table),{op:'update',table,key:k,data:checkedData(table,data,false)});return {...k,...data};},
    async remove(table,id){return request(endpoint(table),{op:'delete',table,key:fullKey(table,id)});},
    subscribe(){throw new DataStoreError('此後端沒有即時訂閱；請使用 list',{code:'invalid-argument'});},
    async call(file,params={}){const e=spec.endpoints?.find(e=>e.file===file&&e.kind==='join');if(!e)throw new DataStoreError('Unknown JOIN',{code:'invalid-argument'});return (await request(e.file,{op:'join',params})).data;}
  };
}
function makePhpApiAdapter(baseUrl, apiSpec) {
  if(apiSpec?.transport==='workshop-post')return makeWorkshopPhpAdapter(baseUrl,apiSpec);
  const root = String(baseUrl || '').replace(/\/$/, '');
  const prefix = (apiSpec && apiSpec.prefix) || '/api';

  function buildUrl(resource, id, extraParams) {
    let path = `${prefix}/${resource}`;
    if (id !== undefined && id !== null && id !== '') path += `/${id}`;
    const qs = new URLSearchParams();
    qs.set('path', path);
    if (extraParams) extraParams.forEach(([k, v]) => qs.append(k, v));
    return `${root}?${qs.toString()}`;
  }

  async function call(method, resource, id, body) {
    const url = buildUrl(resource, id);
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) opts.body = JSON.stringify(body);

    let res, json;
    try {
      res = await fetch(url, opts);
      json = await res.json().catch(() => null);
    } catch (e) {
      throw new DataStoreError(e.message, { code: 'network', table: resource, op: method, cause: e });
    }
    if (!json || json.ok !== true) {
      const message = json?.error?.message || res?.statusText || 'PHP API request failed';
      const code = res?.status === 404 ? 'not-found' : res?.status === 403 ? 'permission-denied' : 'unknown';
      throw new DataStoreError(message, { code, table: resource, op: method, cause: json?.error });
    }
    return json.data;
  }

  function coerceForSchema(apiSpec, table, data) {
    const cols = apiSpec?.resources?.[table]?.columns || [];
    const out = { ...data };
    cols.forEach(c => {
      if (!(c.name in out)) return;
      const t = (c.type || '').toLowerCase();
      const v = out[c.name];
      if (/int|tinyint|bool/.test(t)) {
        if (v === '' || v === undefined) out[c.name] = 0;
        else if (typeof v === 'boolean') out[c.name] = v ? 1 : 0;
      }
    });
    return out;
  }

  return {
    capabilities: BACKEND_CAPABILITIES.phpapi,

    // Generated PHP list endpoint hard-caps at 200 rows, does LIKE-contains
    // matching per query param (not exact equality), and has no server-side
    // orderBy or cursor pagination — only '==' filters are forwarded; everything
    // else in `where`, plus orderBy/cursor, is silently ignored.
    async list(table, { where = [] } = {}) {
      const eqFilters = where.filter(([, op]) => op === '==');
      const extra = eqFilters.map(([f, , v]) => [f, v]);
      const url = buildUrl(table, null, extra);
      let res, json;
      try {
        res = await fetch(url);
        json = await res.json().catch(() => null);
      } catch (e) {
        throw new DataStoreError(e.message, { code: 'network', table, op: 'list', cause: e });
      }
      if (!json || json.ok !== true) {
        throw new DataStoreError(json?.error?.message || 'list failed', { code: 'unknown', table, op: 'list' });
      }

      // Server matches these params with LIKE '%value%', not exact equality —
      // re-filter here so `==` means the same thing on every backend. Without
      // this, one generated module gets different results depending on which
      // backend it's pointed at, which is exactly what window.dataStore exists
      // to prevent. String() coercion because query params always arrive as
      // strings while the column may be numeric.
      let rows = json.data || [];
      if (eqFilters.length > 0) {
        rows = rows.filter(row => eqFilters.every(([f, , v]) => String(row[f]) === String(v)));
      }
      return { rows, nextCursor: null };
    },

    async get(table, id) {
      try { return await call('GET', table, id); }
      catch (e) { if (e.code === 'not-found') return null; throw e; }
    },
    async create(table, data) {
      // PHP create only returns {insert_id, [pk]}, not the full row —
      // merge sent data + returned ids so callers still get back an `.id`
      // the same way the other adapters do.
      const result = await call('POST', table, undefined, coerceForSchema(apiSpec, table, data));
      const pk = apiSpec?.resources?.[table]?.pk || 'id';
      return { id: result?.insert_id ?? result?.[pk] ?? data.id, ...data, ...result };
    },
    async update(table, id, patch) { return call('PATCH', table, id, coerceForSchema(apiSpec, table, patch)); },
    async remove(table, id) { return call('DELETE', table, id); },

    subscribe(table, cb) {
      this.list(table).then(r => cb(r.rows)).catch(() => cb([]));
      return () => {}; // no realtime — one-shot fetch only
    },

    async call() {
      throw new DataStoreError('call() not supported — generated PHP API has no RPC endpoint', { code: 'unknown' });
    },
  };
}

function makeRestAdapter(baseUrl, getAuthHeader = () => ({})) {
  const req = async (path, opts = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...getAuthHeader(), ...opts.headers },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new DataStoreError(body.message || res.statusText, {
        code: res.status === 404 ? 'not-found' : res.status === 403 ? 'permission-denied' : 'unknown',
      });
    }
    return res.status === 204 ? null : res.json();
  };

  return {
    capabilities: BACKEND_CAPABILITIES.restapi,
    async list(table, { where = [], orderBy = [], limit: lim, cursor } = {}) {
      const qs = new URLSearchParams();
      where.forEach(([f, op, v]) => qs.append(`filter[${f}][${op}]`, v));
      if (orderBy.length) qs.set('sort', orderBy.map(([f, d]) => (d === 'desc' ? `-${f}` : f)).join(','));
      if (lim) qs.set('limit', lim);
      if (cursor) qs.set('cursor', cursor);
      return req(`/${table}?${qs}`); 
    },
    async get(table, id) { return req(`/${table}/${id}`).catch(e => (e.code === 'not-found' ? null : Promise.reject(e))); },
    async create(table, data) { return req(`/${table}`, { method: 'POST', body: JSON.stringify(data) }); },
    async update(table, id, patch) { return req(`/${table}/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }); },
    async remove(table, id) { return req(`/${table}/${id}`, { method: 'DELETE' }); },
    subscribe(table, cb) {
      req(`/${table}`).then(r => cb(r.rows)).catch(() => cb([]));
      return () => {}; 
    },
    async call(actionName, payload) { return req(`/actions/${actionName}`, { method: 'POST', body: JSON.stringify(payload) }); },
  };
}

function makeLocalStorageAdapter() {
  const read = t => JSON.parse(localStorage.getItem(t) || '[]');
  const write = (t, rows) => localStorage.setItem(t, JSON.stringify(rows));
  const applyWhere = (rows, where = []) => rows.filter(r => where.every(([f, op, v]) => {
    switch (op) {
      case '==': return r[f] === v;
      case '!=': return r[f] !== v;
      case '<': return r[f] < v;
      case '<=': return r[f] <= v;
      case '>': return r[f] > v;
      case '>=': return r[f] >= v;
      case 'in': return v.includes(r[f]);
      case 'array-contains': return Array.isArray(r[f]) && r[f].includes(v);
      default: return true;
    }
  }));

  return {
    capabilities: BACKEND_CAPABILITIES.localstorage,
    async list(table, { where, orderBy = [], limit: lim, cursor } = {}) {
      let rows = applyWhere(read(table), where);
      orderBy.forEach(([f, dir]) => rows.sort((a, b) => (dir === 'desc' ? b[f] > a[f] : a[f] > b[f]) ? 1 : -1));
      const offset = cursor ? parseInt(cursor, 10) : 0;
      const page = lim ? rows.slice(offset, offset + lim) : rows;
      return { rows: page, nextCursor: (lim && offset + lim < rows.length) ? String(offset + lim) : null };
    },
    async get(table, id) { return read(table).find(r => r.id === id) || null; },
    async create(table, data) {
      const rows = read(table);
      const rec = { id: data.id || crypto.randomUUID(), ...data };
      rows.push(rec); write(table, rows);
      return rec;
    },
    async update(table, id, patch) {
      const rows = read(table);
      const i = rows.findIndex(r => r.id === id);
      if (i === -1) throw new DataStoreError('not found', { code: 'not-found', table, op: 'update' });
      rows[i] = { ...rows[i], ...patch }; write(table, rows);
      return rows[i];
    },
    async remove(table, id) { write(table, read(table).filter(r => r.id !== id)); },
    subscribe(table, cb) { cb(read(table)); return () => {}; }, 
    async transaction(fn) { return fn(this); }, 
    async call() { throw new DataStoreError('no server to call', { code: 'unknown' }); },
  };
}

function makeCompositeAdapter(tableToAdapter, fallbackAdapter) {
  const resolve = table => tableToAdapter[table] || fallbackAdapter;
  return {
    capabilities: { mixed: true },
    list: (t, o) => resolve(t).list(t, o),
    get: (t, id) => resolve(t).get(t, id),
    create: (t, d) => resolve(t).create(t, d),
    update: (t, id, p) => resolve(t).update(t, id, p),
    remove: (t, id) => resolve(t).remove(t, id),
    subscribe: (t, cb, o) => resolve(t).subscribe(t, cb, o),
    call: (name, payload) => fallbackAdapter.call(name, payload),
  };
}

const DataAdapterRegistry = new Map();
function registerDataAdapter(key, factory) { DataAdapterRegistry.set(key, factory); }

registerDataAdapter('firebase',     cfg => makeFirebaseAdapter(cfg.db));
registerDataAdapter('supabase',     cfg => makeSupabaseAdapter(cfg.client));
registerDataAdapter('phpapi', cfg => makePhpApiAdapter(cfg.baseUrl, cfg.apiSpec));
registerDataAdapter('restapi',      cfg => makeRestAdapter(cfg.baseUrl, cfg.getAuthHeader));
registerDataAdapter('localstorage', () => makeLocalStorageAdapter());

function bootstrapDataStore(key, config) {
  const factory = DataAdapterRegistry.get(key);
  if (!factory) throw new Error(`Unknown data backend: ${key}`);
  // The PHP Backend AI Builder already manages created_at/updated_at
  // (snake_case) server-side on every table. Injecting camelCase
  // createdAt/updatedAt here would just send extra keys the API doesn't
  // recognize, so skip the wrapper's timestamp defaults for this backend.
  const manageTimestamps = key !== 'phpapi';
  return withCrossCuttingDefaults(factory(config), { manageTimestamps });
}

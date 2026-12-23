window.__ModuleLoader__.load({
  id: '@local/habit-agent',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect } = React;

    const BASE = 'http://127.0.0.1:8765';
    const LOCAL_PORTS = [8766, 8767, 8768, 8769];
    let localBase = null;

    // DSH 插件頁／審核卡用：只連 habit-agent 自己綁在 127.0.0.1 的本地代理，
    // 由插件主程序帶著主 token 呼叫主 server，client.js 不需要知道 token。
    const getLocalBase = async (force = false) => {
      if (localBase && !force) return localBase;
      for (const p of LOCAL_PORTS) {
        try {
          const r = await fetch('http://127.0.0.1:' + p + '/api/local/ping', { cache: 'no-store' });
          if (r.ok) {
            localBase = 'http://127.0.0.1:' + p + '/api/local';
            return localBase;
          }
        } catch (e) { /* try next port */ }
      }
      localBase = null;
      return null;
    };

    const localFetch = async (path, options) => {
      let base = await getLocalBase();
      if (!base) throw new Error('habit-agent 本地審核服務尚未啟動');
      let res;
      try {
        res = await fetch(base + path, options);
      } catch (e) {
        base = await getLocalBase(true);
        if (!base) throw e;
        res = await fetch(base + path, options);
      }
      if (res.status === 404 || res.status === 502) {
        const fresh = await getLocalBase(true);
        if (fresh && fresh !== base) res = await fetch(fresh + path, options);
      }
      return res;
    };

    const styles = {
      bar: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap',
        padding: '2px 4px',
        fontSize: 12,
        opacity: 0.92,
      },
      dot: (ok) => ({
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: ok ? '#22c55e' : '#f59e0b',
        display: 'inline-block',
      }),
      btn: {
        border: '1px solid rgba(128,128,128,.35)',
        borderRadius: 6,
        background: 'transparent',
        color: 'inherit',
        fontSize: 12,
        padding: '4px 12px',
        cursor: 'pointer',
      },
      dockBtn: {
        border: '1px solid rgba(128,128,128,.35)',
        borderRadius: 5,
        background: 'transparent',
        color: 'inherit',
        fontSize: 12,
        lineHeight: 1.35,
        padding: '2px 9px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      input: {
        border: '1px solid rgba(128,128,128,.35)',
        borderRadius: 6,
        background: 'transparent',
        color: 'inherit',
        fontSize: 12,
        padding: '4px 8px',
        minWidth: 220,
      },
    };

    function HabitAgentDock() {
      const [health, setHealth] = useState(null);
      const [devices, setDevices] = useState([]);
      const [offline, setOffline] = useState(false);
      const [msg, setMsg] = useState('');
      const [reviews, setReviews] = useState([]);
      const [reviewDrafts, setReviewDrafts] = useState({});
      const [reviewBusyId, setReviewBusyId] = useState('');
      const [reviewMsg, setReviewMsg] = useState('');

      useEffect(() => {
        let alive = true;
        const tick = async () => {
          try {
            const [hh, dd] = await Promise.all([
              fetch(BASE + '/api/health', { cache: 'no-store' }).then((r) => r.json()),
              localFetch('/agent/devices', { cache: 'no-store' })
                .then((r) => r.json())
                .catch(() => []),
            ]);
            if (!alive) return;
            setHealth(hh);
            setDevices(Array.isArray(dd) ? dd : []);
            setOffline(false);
          } catch (e) {
            if (!alive) return;
            setOffline(true);
          }
        };
        tick();
        const t = setInterval(tick, 2000);
        return () => {
          alive = false;
          clearInterval(t);
        };
      }, []);

      // 審核卡獨立輪詢（每 1 秒）：不跟 devices/health 綁在同一個 Promise.all，
      // 手機 App 先按下後，這裡下一次輪詢就會把已處理的卡片移除、bar 的待審核數也同步歸零。
      useEffect(() => {
        let alive = true;
        const pullReviews = async () => {
          try {
            const res = await localFetch('/notifications', { cache: 'no-store' });
            if (!res.ok) return;
            const nn = await res.json();
            if (!alive || !Array.isArray(nn)) return;
            const pending = nn.filter((n) => n && n.audit_status === 'pending_audit');
            setReviews(pending);
          } catch (e) {
            /* 本地服務忙線時保留上一筆，下次 1 秒後重試 */
          }
        };
        pullReviews();
        const t = setInterval(pullReviews, 1000);
        return () => {
          alive = false;
          clearInterval(t);
        };
      }, []);

      const openQr = () => window.open(BASE + '/api/agent/qr-page', '_blank', 'noopener');
      const openPendingInfo = () => showMsg('請直接在上方審核卡按鈕，或到手機 App 的審核中心處理');

      const showMsg = (text) => {
        setMsg(text);
        setTimeout(() => setMsg((cur) => (cur === text ? '' : cur)), 3000);
      };

      const decideReview = async (review, status) => {
        setReviewBusyId(review.id);
        setReviewMsg('');
        try {
          const payload = { id: review.id, status };
          if (review.kind === 'user_opinion') {
            payload.comment = String(reviewDrafts[review.id] || '').trim();
          }
          const res = await localFetch('/notifications/decide', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'HTTP ' + res.status);
          setReviewDrafts((prev) => {
            const next = { ...prev };
            delete next[review.id];
            return next;
          });
          setReviews((prev) => prev.filter((r) => r.id !== review.id));
        } catch (e) {
          setReviewMsg((e && e.message) || '送出失敗');
        } finally {
          setReviewBusyId('');
        }
      };

      const copyPairLink = async () => {
        try {
          const res = await fetch(BASE + '/api/agent/qr', { cache: 'no-store' });
          const j = await res.json();
          const link = j.localAppUrl || j.connect;
          if (!link) throw new Error('no connect link');
          await navigator.clipboard.writeText(link);
          showMsg('已複製同 Wi-Fi 連結');
        } catch (e) {
          showMsg('複製失敗');
        }
      };

      const port = health ? health.port : '—';

      const revokeAll = async () => {
        if (!window.confirm('確定踢掉全部 ' + devices.length + ' 台裝置？所有已配對的裝置之後都要重新配對。')) return;
        try {
          const res = await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ all: true }),
          });
          if (!res.ok) throw new Error('revoke all failed');
          setDevices([]);
          showMsg('已踢掉全部裝置');
        } catch (e) {
          showMsg('踢掉失敗');
        }
      };

      const bar = h(
        'div',
        { style: styles.bar },
        h(
          'span',
          { style: { display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' } },
          h('span', { style: styles.dot(!offline) }),
          'Habit Agent · ' + port,
        ),
        offline ? h('span', { style: { opacity: 0.6 } }, '未啟動') : null,
        h('button', { style: styles.dockBtn, onClick: openQr, type: 'button' }, '掃碼頁'),
        health
          ? h(
              'button',
              {
                style: styles.dockBtn,
                onClick: copyPairLink,
                type: 'button',
                title: '複製同 Wi-Fi 連結：在手機瀏覽器開本機 App 自動配對，或貼到 App 的「貼上連結」（5 分鐘內有效）；跨網路請用掃碼頁的方式 2',
              },
              '複製配對連結',
            )
          : null,
        devices.length > 0
          ? h(
              'button',
              {
                style: { ...styles.dockBtn, color: '#ef4444', borderColor: 'rgba(239,68,68,.45)' },
                onClick: revokeAll,
                type: 'button',
                title: '已連 ' + devices.length + ' 台，點擊一次全部踢掉',
              },
              '全部踢掉',
            )
          : null,
        reviews.length > 0
          ? h(
              'button',
              {
                style: { ...styles.dockBtn, color: '#f59e0b', borderColor: 'rgba(245,158,11,.5)' },
                onClick: openPendingInfo,
                type: 'button',
                title: '有等待審核的權限請求；請在手機 App 或 DSH 的權限提示中處理',
              },
              '待審核 ' + reviews.length,
            )
          : null,
        msg ? h('span', { style: { opacity: 0.7 } }, msg) : null,
      );

      const reviewCards = reviews.map((review) => {
        const isOpinion = review.kind === 'user_opinion';
        const approveLabel = review.kind === 'dsh_approval' ? '允許一次' : isOpinion ? '同意' : '核准';
        const rejectLabel = isOpinion ? '不同意' : '拒絕';
        const busy = reviewBusyId === review.id;
        return h(
          'div',
          {
            key: review.id,
            style: {
              background: 'rgba(120,53,15,.28)',
              border: '1px solid rgba(245,158,11,.55)',
              borderRadius: 10,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 12,
              color: 'inherit',
              maxWidth: '100%',
              boxSizing: 'border-box',
            },
          },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h(
              'span',
              { style: { fontWeight: 700, color: '#f59e0b' } },
              review.kind === 'dsh_approval' ? '🔔 DSH 權限請求' : isOpinion ? '💬 AI 意見詢問' : '🔔 待審核通知',
            ),
            h('span', { style: { fontWeight: 700 } }, review.title || '待審核通知'),
          ),
          h(
            'div',
            { style: { whiteSpace: 'pre-wrap', lineHeight: 1.5, opacity: 0.95, maxHeight: '8em', overflowY: 'auto', wordBreak: 'break-word' } },
            review.content || '',
          ),
          isOpinion
            ? h('textarea', {
                rows: 2,
                value: reviewDrafts[review.id] || '',
                placeholder: '補充意見（選填）',
                onChange: (e) => setReviewDrafts((prev) => ({ ...prev, [review.id]: e.target.value })),
                style: { ...styles.input, width: '100%', boxSizing: 'border-box', minWidth: 0, resize: 'vertical' },
              })
            : null,
          h(
            'div',
            { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h(
              'button',
              {
                type: 'button',
                disabled: busy,
                onClick: () => decideReview(review, 'approved'),
                style: { ...styles.dockBtn, background: '#059669', borderColor: '#059669', color: '#fff', fontWeight: 700 },
              },
              busy ? '送出中…' : approveLabel,
            ),
            h(
              'button',
              {
                type: 'button',
                disabled: busy,
                onClick: () => decideReview(review, 'rejected'),
                style: { ...styles.dockBtn, background: 'transparent', borderColor: 'rgba(239,68,68,.6)', color: '#f87171', fontWeight: 700 },
              },
              rejectLabel,
            ),
            reviewMsg ? h('span', { style: { opacity: 0.85, color: '#fbbf24' } }, reviewMsg) : null,
          ),
        );
      });
      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 6, width: '100%', minWidth: 0 } },
        reviewCards,
        bar,
      );
    }

    function HabitSettingsCard() {
      const [config, setConfig] = useState(null);
      const [devices, setDevices] = useState([]);
      const [saving, setSaving] = useState(false);
      const [msg, setMsg] = useState('');
      const [agentName, setAgentName] = useState('');
      const [agentNameDraft, setAgentNameDraft] = useState(null);
      const [agentSaving, setAgentSaving] = useState(false);
      const [renamingId, setRenamingId] = useState('');
      const [renameDraft, setRenameDraft] = useState('');
      const [deviceSaving, setDeviceSaving] = useState(false);
      const [ackingId, setAckingId] = useState('');
      const [deviceApproval, setDeviceApproval] = useState(true);
      const [trustingId, setTrustingId] = useState('');

      const showMsg = (text) => {
        setMsg(text);
        setTimeout(() => setMsg((cur) => (cur === text ? '' : cur)), 3000);
      };

      const loadDevices = () =>
        localFetch('/agent/devices', { cache: 'no-store' })
          .then((r) => r.json())
          .then((list) => setDevices(Array.isArray(list) ? list : []))
          .catch(() => {});

      const loadAgent = () =>
        fetch(BASE + '/api/agent/status', { cache: 'no-store' })
          .then((r) => r.json())
          .then((s) => {
            if (s && typeof s.name === 'string') setAgentName(s.name);
          })
          .catch(() => {});

      const loadSecurity = () =>
        localFetch('/agent/security', { cache: 'no-store' })
          .then((r) => r.json())
          .then((s) => {
            if (s && typeof s.deviceApproval === 'boolean') setDeviceApproval(s.deviceApproval);
          })
          .catch(() => {});

      const toggleDeviceApproval = async () => {
        setDeviceSaving(true);
        try {
          const res = await localFetch('/agent/security', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ deviceApproval: !deviceApproval }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'save failed');
          setDeviceApproval(j.deviceApproval === true);
          showMsg(j.deviceApproval ? '已開啟：新裝置要由 Agent 或已信任裝置核准' : '已關閉：新配對裝置直接可用');
          loadDevices();
        } catch (e) {
          showMsg('白名單設定儲存失敗');
        }
        setDeviceSaving(false);
      };

      const trustDevice = async (d) => {
        setTrustingId(d.id);
        try {
          const res = await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: d.id, action: 'trust' }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'trust failed');
          showMsg('已設為一般裝置：' + (d.name || '未命名裝置'));
          await loadDevices();
        } catch (e) {
          showMsg('設定信任失敗');
        }
        setTrustingId('');
      };

      const kickDevice = async (d) => {
        try {
          await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: d.id }),
          });
          setMsg('已踢掉：' + d.name);
          loadDevices();
        } catch (e) {
          setMsg('踢掉失敗');
        }
      };

      const kickAll = async () => {
        if (!window.confirm('確定一次踢掉全部 ' + devices.length + ' 台裝置？所有已配對的裝置之後都要重新配對。')) return;
        try {
          const res = await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ all: true }),
          });
          if (!res.ok) throw new Error('kick all failed');
          setMsg('已踢掉全部裝置');
        } catch (e) {
          setMsg('踢掉失敗');
        }
        loadDevices();
      };

      const saveAgentName = async () => {
        const name = String(agentNameDraft === null ? agentName : agentNameDraft).trim();
        if (!name) { showMsg('Agent 名稱不能空白'); return; }
        setAgentSaving(true);
        try {
          const res = await localFetch('/agent/rename', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'rename failed');
          setAgentName(j.name || name);
          setAgentNameDraft(null);
          showMsg('Agent 名稱已更新為：' + (j.name || name));
        } catch (e) {
          showMsg('Agent 改名失敗');
        }
        setAgentSaving(false);
      };

      const startRenameDevice = (d) => {
        setRenamingId(d.id);
        setRenameDraft(d.name || '');
      };

      const saveDeviceName = async (d) => {
        const name = String(renameDraft || '').trim();
        if (!name) { showMsg('裝置名稱不能空白'); return; }
        setDeviceSaving(true);
        try {
          const res = await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: d.id, action: 'rename', name }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'rename failed');
          setRenamingId('');
          setRenameDraft('');
          showMsg('裝置已改名為：' + (j.name || name));
          await loadDevices();
        } catch (e) {
          showMsg('裝置改名失敗');
        }
        setDeviceSaving(false);
      };

      const ackDevice = async (d) => {
        setAckingId(d.id);
        try {
          const res = await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: d.id, action: 'ack' }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'ack failed');
          showMsg('已標記為已讀：' + (d.name || '未命名裝置'));
          await loadDevices();
        } catch (e) {
          showMsg('標記失敗');
        }
        setAckingId('');
      };

      const ackAllDevices = async () => {
        setAckingId('__all__');
        try {
          const res = await localFetch('/agent/devices', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'ackAll' }),
          });
          if (!res.ok) throw new Error('ackAll failed');
          showMsg('已將新裝置全部標記為已讀');
          await loadDevices();
        } catch (e) {
          showMsg('標記失敗');
        }
        setAckingId('');
      };

      useEffect(() => {
        localFetch('/agent/config', { cache: 'no-store' })
          .then((r) => r.json())
          .then((c) =>
            setConfig({
              autoTunnel: c.autoTunnel !== false,
              publicBaseUrl: c.publicBaseUrl || '',
              tunnelToken: '',
            }),
          )
          .catch(() => setConfig({ autoTunnel: true, publicBaseUrl: '', tunnelToken: '' }));
        loadDevices();
        loadAgent();
        loadSecurity();
        const timer = setInterval(() => {
          loadDevices();
          loadAgent();
          loadSecurity();
        }, 5000);
        return () => clearInterval(timer);
      }, []);

      if (!config) return h('div', { style: { fontSize: 12, opacity: 0.7 } }, '載入中…');

      const save = async () => {
        setSaving(true);
        setMsg('');
        try {
          const res = await localFetch('/agent/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(config),
          });
          setMsg(res.ok ? '已儲存，重啟 DSH 後生效' : '儲存失敗');
        } catch (e) {
          setMsg('儲存失敗');
        }
        setSaving(false);
      };

      const newCount = devices.filter((d) => d.isNew === true).length;
      const newBadge = {
        fontSize: 11,
        fontWeight: 700,
        padding: '1px 6px',
        borderRadius: 999,
        background: '#f59e0b',
        color: '#1e293b',
      };
      const smallBtn = { ...styles.btn, padding: '2px 8px', fontSize: 11 };

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' } },
        h('div', { style: { fontWeight: 600, fontSize: 13 } }, '習慣插件 · 固定公網'),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 } },
          h('span', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, 'Agent 名稱：' + (agentName || '—')),
          h('input', {
            style: { ...styles.input, minWidth: 150, maxWidth: 240, flex: '1 1 150px' },
            type: 'text',
            maxLength: 30,
            placeholder: '輸入新的 Agent 名稱（最多 30 字）',
            value: agentNameDraft === null ? agentName : agentNameDraft,
            onChange: (e) => setAgentNameDraft(e.target.value),
            onKeyDown: (e) => {
              if (e.key === 'Enter') saveAgentName();
            },
          }),
          h(
            'button',
            { style: styles.btn, onClick: saveAgentName, disabled: agentSaving, type: 'button' },
            agentSaving ? '儲存中…' : 'Agent 改名',
          ),
        ),
        h(
          'label',
          { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 } },
          h('input', {
            type: 'checkbox',
            checked: config.autoTunnel,
            onChange: (e) => setConfig({ ...config, autoTunnel: e.target.checked }),
          }),
          '自動公網隧道（quick tunnel）',
        ),
        h(
          'label',
          { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 } },
          h('input', {
            type: 'checkbox',
            checked: deviceApproval,
            onChange: toggleDeviceApproval,
            disabled: deviceSaving,
          }),
          '新裝置需經 Agent／已信任裝置核准（裝置白名單，預設開啟）',
        ),
        h('input', {
          style: styles.input,
          placeholder: '公網地址，如 habit.example.com',
          value: config.publicBaseUrl,
          onChange: (e) => setConfig({ ...config, publicBaseUrl: e.target.value }),
        }),
        h('input', {
          style: styles.input,
          placeholder: '固定域名隧道令牌（Cloudflare named tunnel token）',
          value: config.tunnelToken,
          onChange: (e) => setConfig({ ...config, tunnelToken: e.target.value }),
        }),
        h(
          'div',
          { style: { fontSize: 12, opacity: 0.7 } },
          '公網地址 + 令牌都填 → 固定域名；只填一項或都不填 → quick tunnel。',
        ),
        h(
          'button',
          { style: styles.btn, onClick: save, disabled: saving, type: 'button' },
          saving ? '儲存中…' : '儲存',
        ),
        msg ? h('span', { style: { fontSize: 12, opacity: 0.7 } }, msg) : null,
        h(
          'div',
          { style: { marginTop: 8, borderTop: '1px solid rgba(128,128,128,.25)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 4 } },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' } },
            h('div', { style: { fontWeight: 600, fontSize: 13 } }, '已連接裝置（' + devices.length + ' 台）'),
            newCount > 0 ? h('span', { style: newBadge }, '🆕 新裝置 ' + newCount + ' 台') : null,
            newCount > 0
              ? h(
                  'button',
                  {
                    style: smallBtn,
                    onClick: ackAllDevices,
                    disabled: ackingId === '__all__',
                    type: 'button',
                  },
                  ackingId === '__all__' ? '處理中…' : '全部標記已讀',
                )
              : null,
            devices.length > 0
              ? h(
                  'button',
                  { style: { ...styles.btn, color: '#ef4444' }, onClick: kickAll, type: 'button' },
                  '全部踢掉',
                )
              : null,
          ),
          devices.length === 0
            ? h('div', { style: { fontSize: 12, opacity: 0.6 } }, '尚無已連接裝置')
            : devices.map((d) =>
                h(
                  'div',
                  {
                    key: d.id,
                    style: {
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      fontSize: 12,
                      padding: '5px 0',
                      borderBottom: '1px solid rgba(128,128,128,.15)',
                    },
                  },
                  h(
                    'div',
                    { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                    h(
                      'span',
                      { style: { color: d.online ? '#22c55e' : 'rgba(150,150,150,.7)' } },
                      '●',
                    ),
                    h('span', { style: { fontWeight: d.isNew ? 700 : 400 } }, d.name || '未命名裝置'),
                    d.isNew ? h('span', { style: newBadge }, '🆕 新裝置') : null,
                    d.pendingTrust
                      ? h('span', { style: { ...newBadge, background: '#e11d48', color: '#fff' } }, '待信任')
                      : null,
                    d.isNew
                      ? h(
                          'span',
                          { style: { opacity: 0.65, fontSize: 11 } },
                          d.pairedAt ? '新加入 ' + new Date(d.pairedAt).toLocaleString() : '',
                        )
                      : null,
                    d.platform ? h('span', { style: { opacity: 0.55 } }, d.platform) : null,
                    h(
                      'span',
                      { style: { opacity: 0.55 } },
                      d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : '',
                    ),
                    h(
                      'button',
                      {
                        style: smallBtn,
                        onClick: () => startRenameDevice(d),
                        disabled: renamingId === d.id,
                        type: 'button',
                      },
                      '改名',
                    ),
                    d.pendingTrust
                      ? h(
                          'button',
                          {
                            style: {
                              ...smallBtn,
                              background: '#059669',
                              borderColor: '#059669',
                              color: '#fff',
                              fontWeight: 700,
                            },
                            onClick: () => trustDevice(d),
                            disabled: trustingId === d.id,
                            type: 'button',
                          },
                          trustingId === d.id ? '設定中…' : '設為一般裝置',
                        )
                      : null,
                    d.isNew
                      ? h(
                          'button',
                          { style: smallBtn, onClick: () => ackDevice(d), disabled: ackingId === d.id, type: 'button' },
                          ackingId === d.id ? '處理中…' : '標記已讀',
                        )
                      : null,
                    h(
                      'button',
                      { style: { ...smallBtn, color: '#ef4444' }, onClick: () => kickDevice(d), type: 'button' },
                      '踢掉',
                    ),
                  ),
                  renamingId === d.id
                    ? h(
                        'div',
                        { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                        h('input', {
                          style: { ...styles.input, minWidth: 150, maxWidth: 240, flex: '1 1 150px' },
                          type: 'text',
                          maxLength: 30,
                          placeholder: '輸入新的裝置名稱（最多 30 字）',
                          value: renameDraft,
                          onChange: (e) => setRenameDraft(e.target.value),
                          onKeyDown: (e) => {
                            if (e.key === 'Enter') saveDeviceName(d);
                          },
                        }),
                        h(
                          'button',
                          { style: styles.btn, onClick: () => saveDeviceName(d), disabled: deviceSaving, type: 'button' },
                          deviceSaving ? '儲存中…' : '儲存',
                        ),
                        h(
                          'button',
                          {
                            style: styles.btn,
                            onClick: () => {
                              setRenamingId('');
                              setRenameDraft('');
                            },
                            type: 'button',
                          },
                          '取消',
                        ),
                      )
                    : null,
                ),
              ),
        ),
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: 'habit-agent-dock',
              order: 5,
            },
            HabitAgentDock,
          ),
        );
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.bundle.config',
              key: '@local/habit-agent',
            },
            HabitSettingsCard,
          ),
        );
      },
    };
  },
});

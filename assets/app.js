(function () {
  'use strict';
  const C = window.TrainingCore;
  const plans = window.TrainingPlans;
  const main = document.getElementById('content');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const byId = id => document.getElementById(id);
  const time = seconds => {
    const s = Math.max(0, Math.floor(seconds));
    return s >= 3600 ? `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  let seeds = [];
  try {
    seeds = (window.TrainingSeed || []).map(x => C.legacyToSession(x, plans));
    seeds.forEach(s => {
      if (s.date === '2026-12-22' && s.planId === 'upper-body') {
        s.executionNote += ' 使用者已確認胸推後立即接爆發式伏地挺身，每輪完成兩動作後休息 3 分鐘。Banded Row 實際使用滑輪。計時不含熱身。';
        s.rows.filter(r => r.exercise === 'Banded Row').forEach(r => { r.actualNote = '實際為滑輪划船，握把、姿勢及單雙側待確認。原動作名稱保留。'; });
      }
    });
  } catch (e) { console.error('既有紀錄未能載入', e); }
  let storage;
  try { storage = window.localStorage; }
  catch { storage = { getItem() { throw new Error('瀏覽器未開放本機儲存'); }, setItem() { throw new Error('瀏覽器未開放本機儲存'); } }; }
  const repo = window.TrainingStore.open(storage, seeds);
  let sessions = repo.sessions;
  let pendingImport = null;
  let toastTimeout;
  let currentRoute = '';
  let activeId = null;
  let warmupRunningSince = null;
  let warmupElapsed = 0;
  function toast(message) {
    clearTimeout(toastTimeout);
    byId('toast').textContent = message;
    byId('toast').hidden = false;
    toastTimeout = setTimeout(() => { byId('toast').hidden = true; }, 4500);
  }
  function storageStatus(ok) {
    byId('save-state').textContent = ok ? '已儲存於本機' : '未儲存，請備份';
    byId('save-state').classList.toggle('unsafe', !ok);
    byId('storage-warning').hidden = ok;
    byId('storage-warning').textContent = ok ? '' : (repo.problem || '請立即到資料備份頁匯出全部紀錄。');
  }
  function persist(s) {
    if (s) s.updatedAt = Date.now();
    const ok = repo.commit(sessions);
    storageStatus(ok);
    return ok;
  }
  function session(id = activeId) { return sessions.find(s => s.id === id); }
  function routeLink(kind, id) { return `#${kind}/${encodeURIComponent(id)}`; }
  function hasInvalid() {
    const invalid = main.querySelector('[aria-invalid="true"]');
    if (!invalid) return false;
    invalid.focus();
    toast('請先修正紅框欄位。原有有效數值仍保留。');
    return true;
  }
  function navigate(hash) { location.hash = hash; }
  function head(title, sub, extra = '') { return `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div>${extra}</div>`; }
  function sourceLink(source) { const url = C.safeUrl(source); return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">開啟原作者完整 Reel</a>` : '<span class="muted">原始連結未提供或格式不支援</span>'; }
  const tutorialHosts = new Set(['youtube.com', 'www.youtube.com', 'youtu.be', 'www.acefitness.org', 'www.nasm.org', 'theprehabguys.com']);
  function safeTutorialUrl(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && tutorialHosts.has(u.hostname) && !u.username && !u.password ? u.href : '';
    } catch { return ''; }
  }
  function tutorialLink(item) {
    const url = safeTutorialUrl(item.video);
    return url ? `<a class="warmup-video" href="${esc(url)}" target="_blank" rel="noopener noreferrer">影片示範${icon('arrow')}</a>` : item.videoStatus ? `<span class="small muted">${esc(item.videoStatus)}</span>` : '';
  }
  function warmupMarkup(warmup, compact = false) {
    if (!warmup) return '';
    const key = `training-follow-v3-warmup-${warmup.title}`;
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(key) || '[]'); } catch {}
    let itemNo = 0;
    const items = phase => phase.items.map(item => {
      const index = itemNo++;
      return `<li class="warmup-check-row"><label class="warmup-check"><input type="checkbox" data-warmup-check="${esc(key)}" data-warmup-index="${index}" ${saved[index] ? 'checked' : ''}><span class="warmup-checkmark" aria-hidden="true"></span><span class="warmup-item-copy"><strong>${esc(item.name)}</strong><span>${esc(item.dose)}</span>${item.note ? `<p>${esc(item.note)}</p>` : ''}</span></label>${tutorialLink(item)}</li>`;
    });
    const body = `<div class="warmup-head"><div><p class="small warmup-label">訓練前</p><h2>${esc(warmup.title)}</h2><p>${esc(warmup.intro)}</p></div><div class="warmup-tools"><strong class="warmup-duration">${esc(warmup.duration)}</strong><button class="warmup-timer-button" data-action="warmup-timer" type="button"><span id="warmup-timer">開始熱身計時</span></button></div></div>
      <div class="warmup-phases">${warmup.phases.map((phase, phaseIndex) => `<section class="warmup-phase"><div class="warmup-phase-head"><h3><span>${String(phaseIndex + 1).padStart(2, '0')}</span>${esc(phase.name)}</h3><strong>${esc(phase.duration)}</strong></div><ul>${items(phase).join('')}</ul></section>`).join('')}</div>`;
    return compact ? `<details class="warmup-panel warmup-compact" open><summary><span>訓練前熱身</span><strong>${esc(warmup.duration)}</strong></summary>${body}</details>` : `<section class="warmup-panel">${body}</section>`;
  }
  const art = {
    'lower-body': { file: 'lower', label: 'Lower body' },
    'upper-body': { file: 'upper', label: 'Upper body' },
    'full-body': { file: 'full.svg', label: 'Full body' },
    'core': { file: 'core.svg', label: 'Core' }
  };
  const icons = {
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
    play: 'M6 4v16l13-8z',
    reset: 'M3 5v5h5M3 10a9 9 0 1 1 1.2 7',
    'arrow-left': 'M20 12H4m7 7-7-7 7-7'
  };
  function icon(name) {
    return `<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"></path></svg>`;
  }
  function cover(planId) {
    const image = art[planId];
    const file = image?.file ? (image.file.includes('.') ? image.file : `${image.file}.jpg`) : '';
    return file ? `<img class="cover" src="assets/${file}" width="1440" height="1080" alt="">` : '';
  }
  function sessionRow(s) {
    const done = s.rows.filter(r => r.completed).length;
    const draft = s.status === 'draft';
    return `<a class="history-row" href="${routeLink(draft ? 'train' : 'session', s.id)}">
      ${cover(s.planId)}
      <div class="history-info">
        <div class="row"><span class="history-title">${esc(s.title)}</span><span class="tag ${draft ? '' : 'done'}">${draft ? '進行中' : '已結束'}</span></div>
        <p class="small muted">${esc(s.date)} · ${done} / ${s.rows.length} 組 · ${time(C.elapsed(s) / 1000)}${s.origin === 'legacy' ? ' · 舊版紀錄' : ''}</p>
      </div>
      <span class="history-link"><span>${draft ? '繼續訓練' : '查看紀錄'}</span>${icon('arrow')}</span>
    </a>`;
  }
  function planCard(p, index) {
    const sets = p.exercises.reduce((sum, e) => sum + e.sets, 0);
    const estimate = p.estimate.split('，')[0].replace('預算', '');
    const timeLabel = p.estimate.includes('預算') ? '預算' : '預估';
    return `<article class="plan-card">
      ${cover(p.id)}
      <div class="plan-index"><span>${String(index + 1).padStart(2, '0')}</span>${esc(art[p.id]?.label)}</div>
      <div class="plan-caption">
        <h2>${esc(p.title)}</h2>
        <p class="plan-meta"><span>${icon('clock')}${timeLabel} ${esc(estimate)}</span><span>熱身 ${esc(p.warmup?.duration || '待安排')}</span><span>${p.exercises.length} 個動作</span><span>${sets} 組</span></p>
        <div class="plan-actions">
          <button data-action="start" data-plan="${p.id}" aria-label="開始訓練，${esc(p.title)}">${icon('play')}開始訓練</button>
          <a class="plan-link" href="${routeLink('plan', p.id)}" aria-label="查看安排，${esc(p.title)}">查看安排${icon('arrow')}</a>
        </div>
        <span class="sr-only">第一個動作為 ${esc(p.exercises[0].name)}</span>
      </div>
    </article>`;
  }
  function home() {
    const drafts = sessions.filter(s => s.status === 'draft').sort((a, b) => b.updatedAt - a.updatedAt);
    const completed = sessions.filter(s => s.status === 'completed').sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const last = completed[0];
    const totalSets = sessions.reduce((sum, s) => sum + s.rows.length, 0);
    const doneSets = sessions.reduce((sum, s) => sum + s.rows.filter(r => r.completed).length, 0);
    const today = new Date().toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' });
    const spotlight = plans.map((p, index) => { const sets = p.exercises.reduce((sum, e) => sum + e.sets, 0); return `<article class="plan-card spotlight-card" data-rail-card="${index}"><img class="cover" src="assets/${art[p.id].file.includes('.') ? art[p.id].file : `${art[p.id].file}.jpg`}" alt=""><div class="spotlight-shade"></div><div class="spotlight-copy"><span class="spotlight-kicker">${String(index + 1).padStart(2, '0')} / ${esc(art[p.id].label)}</span><h2>${esc(p.title)}</h2><p class="plan-meta">${esc(p.estimate.split('，')[0])} · ${p.exercises.length} 個動作 · ${sets} 組 · 熱身 ${esc(p.warmup?.duration || '待安排')}</p><div class="plan-actions"><button data-action="start" data-plan="${p.id}">立即開始 ${icon('arrow')}</button><a class="plan-link" href="${routeLink('plan', p.id)}">查看安排 ${icon('arrow')}</a></div><span class="sr-only">${p.exercises.map(e => e.name).join(' · ')}</span></div></article>`; }).join('');
    main.className = 'home';
    main.innerHTML = `<section class="home-hero" data-reveal><div class="hero-copy"><p class="eyebrow">TRAIN WITH INTENT</p><h1>今天的訓練，<br><em>由你掌握節奏。</em></h1><p>訓練循環的每一次紀錄都留在你的工作台，從熱身、第一組到練後 briefing，清楚知道下一步。</p><div class="hero-actions"><a class="button hero-primary" href="#${drafts[0] ? `train/${encodeURIComponent(drafts[0].id)}` : 'focus'}">${drafts.length ? '繼續上次訓練' : '選擇今日課表'} ${icon('arrow')}</a><a class="hero-text-link" href="#history">查看訓練趨勢</a></div></div><div class="hero-orbit" aria-hidden="true"><span></span><span></span><span></span><strong>${completed.length || '—'}</strong><small>完成堂數</small></div></section>
      <section id="focus" class="spotlight-section" data-reveal><div class="section-head"><div><p class="eyebrow">YOUR ROTATION</p><h2>選擇今天的焦點</h2></div><div class="rail-controls"><button class="icon-button" data-action="rail-prev" aria-label="上一份課表">${icon('arrow-left')}</button><button class="icon-button" data-action="rail-next" aria-label="下一份課表">${icon('arrow')}</button></div></div><div class="spotlight-rail">${spotlight}</div><p class="rail-hint">左右滑動探索課表 <span>→</span></p></section>
      ${drafts.length ? `<section class="resume" data-reveal><div class="section-head"><div><p class="eyebrow">IN PROGRESS</p><h2>繼續你的節奏</h2></div></div>${drafts.map(sessionRow).join('')}</section>` : ''}
      <section class="quick-stats" data-reveal><div><span>完成堂數</span><strong>${completed.length}</strong></div><div><span>完成組數</span><strong>${doneSets}<small> / ${totalSets || 0}</small></strong></div><div><span>目前循環</span><strong>上肢 · 下肢 · 全身 · 核心</strong></div></section>
      ${last ? `<section class="recent" data-reveal><div class="section-head"><div><p class="eyebrow">LATEST SESSION</p><h2>最近訓練</h2></div><a href="#history">全部紀錄${icon('arrow')}</a></div>${sessionRow(last)}</section>` : ''}
      <p class="notice">紀錄只存在此瀏覽器。換裝置或清除資料前，請先<a href="#backup">匯出備份</a>。</p>`;
  }
  function planView(id) {
    const p = plans.find(p => p.id === id);
    if (!p) return missing();
    main.innerHTML = `<a class="page-back" href="#home">返回課表</a>` + head(esc(p.title), `${esc(p.estimate)}。熱身不計入 90 分鐘預算。`) +
      warmupMarkup(p.warmup) +
      `<section class="panel stack plan-intro"><div class="row spread"><h2>訓練安排</h2>${sourceLink(p.source)}</div><p>${esc(p.executionNote)}</p><p class="small muted">課表版本 ${esc(p.date)} · 動作下方列出原片組次與本次安排。</p><div class="field-grid"><label for="start-date">實際訓練日期<input id="start-date" type="date" value="${C.localDate()}" required></label><div class="row"><button data-action="start" data-plan="${p.id}">開始訓練</button><a class="button secondary" href="${esc(p.legacyFile)}">查看封存舊版</a></div></div></section>` +
      `<div class="detail-list">${p.exercises.map((e, i) => `<section class="detail-item"><h3><span class="accent">${String(i + 1).padStart(2, '0')}</span>　${esc(e.name)}</h3><p class="dose">本次 ${esc(e.target)}</p>${e.originalDose ? `<p class="small muted">原片 ${esc(e.originalDose)}</p>` : '<p class="small muted">沿用既有上肢課表，未重新核實原片處方。</p>'}<p>${esc(e.note)}</p><div class="detail-source"><span>${esc(e.rest)}</span><span>${esc(e.weightMode)}</span><span>${esc(e.repsMode)}</span></div><p class="small muted">${esc(e.recordHint)}</p></section>`).join('')}</div>`;
  }
  function missing() { main.innerHTML = head('找不到這份紀錄', '資料可能在另一個瀏覽器，或尚未匯入。', '<a class="button" href="#home">返回課表</a>'); }
  function rowFields(row, index, editable) {
    if (!editable) return '';
    return `<div class="set-row ${row.completed ? 'complete' : ''}" data-row-card="${index}"><div class="set-title"><strong>第 ${row.set} 組</strong><label class="check"><input type="checkbox" data-row="${index}" data-field="completed" ${row.completed ? 'checked' : ''}><span>${row.completed ? '已完成' : '完成此組'}</span></label></div><div class="set-inputs">${[['weight', row.weightMode, 'decimal', 'any', 10000], ['reps', row.repsMode, 'numeric', '1', 10000], ['rir', 'RIR · 可留空', 'numeric', '1', 10]].map(([key, label, mode, step, max]) => `<label for="row-${index}-${key}">${esc(label)}<input id="row-${index}-${key}" data-row="${index}" data-field="${key}" type="number" inputmode="${mode}" min="0" max="${max}" step="${step}" value="${esc(row[key])}" placeholder="${key === 'rir' ? '還能幾下' : '未填'}" aria-describedby="error-${index}"></label>`).join('')}</div><p id="error-${index}" class="field-error" aria-live="polite"></p></div>`;
  }
  function train(id) {
    const s = session(id);
    if (!s) return missing();
    if (s.status === 'completed') return historyDetail(id);
    activeId = s.id;
    const all = C.exercises(s);
    const i = Math.min(s.cursor, all.length - 1);
    const ex = all[i];
    const first = ex.rows[0];
    const currentPlan = plans.find(p => p.id === s.planId);
    const planEx = currentPlan?.exercises.find(e => e.id === ex.id);
    const prior = C.previous(sessions, s, first);
    const note = first.actualNote || '';
    main.className = 'training-main';
    const outline = `<section class="outline-panel">
      <details>
        <summary>動作順序 <span id="progress-copy"></span></summary>
        <ol class="outline-list">${all.map((e, j) => `<li><button data-action="jump" data-index="${j}" ${i === j ? 'aria-current="step"' : ''}>${esc(e.name)}</button></li>`).join('')}</ol>
      </details>
      <div class="progress" role="progressbar" aria-label="已完成工作組" aria-valuemin="0" aria-valuemax="${s.rows.length}" aria-valuenow="0"><div class="progress-fill" id="progress-fill"></div></div>
    </section>`;
    const priorResults = prior ? `<div class="last-results">
      <strong>上次紀錄 · ${esc(prior.session.date)}</strong>
      <p>${prior.rows.map(r => `${r.weight === '' ? '重量未填' : esc(r.weight) + ' kg'} × ${r.reps === '' ? '次數未填' : esc(r.reps)}${r.rir === '' ? '' : '，RIR ' + esc(r.rir)}`).join(' ／ ')}</p>
      <details><summary>比較前確認執行條件</summary><p>${esc(prior.session.executionNote || '原紀錄未提供執行方式')}</p>${prior.rows[0].actualNote ? `<p>${esc(prior.rows[0].actualNote)}</p>` : ''}<p>器材、單側記法或連做方式有變時，請分開解讀。</p></details>
    </div>` : '';
    main.innerHTML = `<div class="training-head">
        <a class="page-back" href="#home">返回課表</a>
        <h1>${esc(s.title)}</h1>
        <button class="text-button" data-action="view-session" data-id="${esc(s.id)}">備註與匯出</button>
      </div>
      ${warmupMarkup(currentPlan?.warmup, true)}
      <div class="focus-layout">
        <section class="focus-card">
          <div class="exercise-index"><span>動作 ${String(i + 1).padStart(2, '0')} / ${String(all.length).padStart(2, '0')}</span><span>${esc(s.date)}</span></div>
          <h2 class="focus-heading">${esc(ex.name)}</h2>
          <div class="focus-meta"><strong class="focus-dose">${esc(first.dose || `${ex.rows.length} 個記錄組`)}</strong><span>${icon('clock')}休息 ${time(first.restSeconds)}</span></div>
          <details class="hints"><summary>動作提醒與來源</summary><p>${esc(first.prescriptionNote)}</p><p>${sourceLink(s.source)}</p></details>
          ${priorResults}
          <div class="set-table">${ex.rows.map((r, j) => rowFields(r, ex.indexes[j], true)).join('')}</div>
          ${planEx?.recordHint ? `<p class="record-hint small">${esc(planEx.recordHint)}</p>` : ''}
          <details class="hints"><summary>如何記錄 RIR？</summary><p>RIR 是組末估計還能完成幾下。空白代表未記錄，0 代表沒有餘力。勾選只標記完成，不會填入目標次數。</p></details>
          <label class="exercise-notes" for="exercise-note">本動作備註<textarea id="exercise-note" maxlength="2000" data-exercise-note="${esc(ex.id)}" placeholder="器材替換、每側差異、動作感受">${esc(note)}</textarea></label>
          <div class="training-footer">
            <button class="secondary" data-action="previous" ${i === 0 ? 'disabled' : ''}>上一個動作</button>
            ${i < all.length - 1 ? `<button data-action="next">下一個動作${icon('arrow')}</button>` : '<button data-action="finish">結束並查看紀錄</button>'}
          </div>
        </section>
        <aside class="focus-aside">
          <section class="clock-panel">
            <div class="timer-inline"><div><span class="small">訓練時間</span><strong id="session-clock" class="timer-value"></strong></div><button class="secondary" aria-describedby="session-clock" data-action="toggle-session" id="session-clock-toggle"></button></div>
            <p id="budget-copy" class="budget"></p>
          </section>
          ${outline}
        </aside>
      </div>
      <section class="rest-dock" aria-label="休息倒數">
        <div class="rest-ring" id="rest-ring"><div><span class="small" id="rest-caption">休息倒數</span><strong id="rest-clock" class="timer-value"></strong></div></div>
        <div class="rest-controls">
          <label class="sr-only" for="rest-duration">休息秒數</label>
          <select id="rest-duration">${[60, 90, 120, 180].concat([s.rest.duration]).filter((v, n, a) => a.indexOf(v) === n).sort((a, b) => a - b).map(n => `<option value="${n}" ${s.rest.duration === n ? 'selected' : ''}>${n} 秒</option>`).join('')}</select>
          <button class="green" aria-describedby="rest-caption rest-clock" id="rest-toggle" data-action="toggle-rest"></button>
          <button class="secondary" data-action="restart-rest" aria-label="重新倒數">${icon('reset')}<span>重新倒數</span></button>
        </div>
      </section>`;
    updateProgress(s);
    tick();
  }
  function updateProgress(s) {
    const done = s.rows.filter(r => r.completed).length;
    if (byId('progress-copy')) byId('progress-copy').textContent = `${done} / ${s.rows.length} 組`;
    if (byId('progress-fill')) byId('progress-fill').style.width = `${100 * done / s.rows.length}%`;
    const p = main.querySelector('[role="progressbar"]');
    if (p) p.setAttribute('aria-valuenow', done);
    const outline = main.querySelectorAll('[data-action="jump"]');
    C.exercises(s).forEach((ex, i) => {
      const button = outline[i];
      if (button) button.innerHTML = `<strong>${String(i + 1).padStart(2, '0')}</strong><span>${esc(ex.name)}<br>${ex.rows.filter(r => r.completed).length} / ${ex.rows.length} 組</span>`;
    });
  }
  function history() {
    const list = [...sessions].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const completed = list.filter(s => s.status === 'completed');
    const done = completed.reduce((sum, s) => sum + s.rows.filter(r => r.completed).length, 0);
    const total = completed.reduce((sum, s) => sum + s.rows.length, 0);
    const bars = completed.slice(0, 6).reverse().map(s => `<div class="trend-bar" title="${esc(s.date)}"><span style="height:${Math.max(12, Math.round(s.rows.filter(r => r.completed).length / Math.max(1, s.rows.length) * 100))}%"></span><small>${esc(s.date.slice(5))}</small></div>`).join('');
    main.innerHTML = head('歷史紀錄', '每堂紀錄都會保留當天的課表、重量與次數。') +
      `<section class="history-overview" data-reveal><div><span>完成堂數</span><strong>${completed.length}</strong></div><div><span>完成組數</span><strong>${done} <small>/ ${total || 0}</small></strong></div><div><span>完成率</span><strong>${total ? Math.round(done / total * 100) : 0}%</strong></div><div class="trend-card"><span>最近六堂完成率</span><div class="trend-chart">${bars || '<em>完成一堂訓練後會出現趨勢</em>'}</div></div></section>` +
      (list.length ? `<section class="history-list">${list.map(sessionRow).join('')}</section>` : '<div class="empty">還沒有紀錄。完成一次訓練，或從資料備份頁匯入舊 JSON。</div>');
  }

  function briefingMarkup(s) {
    const done = s.rows.filter(r => r.completed).length;
    const total = s.rows.length || 1;
    const filled = s.rows.filter(r => r.completed && r.reps !== '').length;
    const pct = Math.round(done / total * 100);
    const missing = total - done;
    const next = missing ? `還有 ${missing} 組未完成，下次先確認時間與休息安排。` : (filled < done ? '大部分組次已完成，下一次記得補齊次數，方便比較進步。' : '紀錄完整，可以把重量、次數與 RIR 一起帶入下一次比較。');
    return `<section class="briefing" data-reveal><div class="briefing-top"><div><p class="eyebrow">POST-SESSION BRIEFING</p><h2>這堂訓練的重點</h2></div><strong>${pct}%</strong></div><div class="briefing-grid"><div><span>完成組數</span><strong>${done} / ${total}</strong></div><div><span>已填次數</span><strong>${filled} 組</strong></div><div><span>訓練時間</span><strong>${time(C.elapsed(s) / 1000)}</strong></div></div><p class="briefing-next"><b>下一步</b>${esc(next)}</p><p class="small muted">這是工作台根據本堂輸入產生的摘要。你把 JSON 傳給我後，我會再做完整訓練 briefing。</p></section>`;
  }
  function historyDetail(id) {
    const s = session(id);
    if (!s) return missing();
    activeId = id;
    const all = C.exercises(s);
    const done = s.rows.filter(r => r.completed).length;
    main.innerHTML = `<a class="page-back" href="#history">返回歷史紀錄</a>` + head(esc(s.title), `${esc(s.date)} · ${done} / ${s.rows.length} 組 · ${s.status === 'draft' ? '進行中' : '已結束'}`, s.status === 'draft' ? `<a class="button" href="${routeLink('train', s.id)}">繼續訓練</a>` : '') +
      (s.status === 'completed' ? briefingMarkup(s) : '') +
      `<section class="panel stack"><div class="row spread"><h2>這次訓練</h2><strong id="detail-clock" class="timer-value">${time(C.elapsed(s) / 1000)}</strong></div><label for="session-date">實際訓練日期<input id="session-date" type="date" value="${esc(s.date)}" ${s.status === 'completed' ? 'disabled' : ''}></label><p class="small muted">${esc(s.executionNote)}</p><label for="session-note">整堂訓練備註<textarea id="session-note" maxlength="20000" placeholder="睡眠、器材等待、疲勞與訓練感受">${esc(s.note)}</textarea></label><div class="data-actions"><button data-action="export-session" data-id="${esc(s.id)}">匯出這堂 JSON</button><button class="secondary" data-action="export-csv" data-id="${esc(s.id)}">匯出 CSV</button><button class="secondary" data-action="export-legacy" data-id="${esc(s.id)}">舊格式 JSON</button></div>${s.status === 'draft' ? '<button class="green" data-action="finish">結束這次訓練</button>' : ''}</section>` +
      all.map(ex => `<section class="panel record-block"><h2>${esc(ex.name)}</h2><p class="small muted">${esc(ex.rows[0].weightMode)} · ${esc(ex.rows[0].repsMode)}</p>${ex.rows[0].actualNote ? `<p class="small warning">${esc(ex.rows[0].actualNote)}</p>` : ''}<div class="table-wrap"><table><caption class="sr-only">${esc(ex.name)} 各組表現</caption><thead><tr><th scope="col">組</th><th scope="col">kg</th><th scope="col">次數</th><th scope="col">RIR</th><th scope="col">狀態</th></tr></thead><tbody>${ex.rows.map(r => `<tr><th scope="row">${r.set}</th><td>${r.weight === '' ? '未填' : esc(r.weight)}</td><td>${r.reps === '' ? '未填' : esc(r.reps)}</td><td>${r.rir === '' ? '未填' : esc(r.rir)}</td><td>${r.completed ? '已完成' : '未完成'}</td></tr>`).join('')}</tbody></table></div></section>`).join('') +
      `<p class="notice">紀錄依原始輸入呈現。不同器材、每手／總重量及超級組條件請分開比較。${sourceLink(s.source)}</p>`;
    tick();
  }
  function backupView() {
    main.innerHTML = head('資料備份', '備份包含全部場次和當時的課表。檔案只在本機處理。') +
      `<div class="split"><section class="panel stack"><h2>匯出與還原</h2><p class="muted">目前 ${sessions.length} 堂紀錄。瀏覽器儲存可能被清除，匯出的 JSON 才是可攜備份。</p><button data-action="export-all">匯出全部備份</button><div><label for="import-file">匯入舊版紀錄或 V2 備份<input id="import-file" type="file" accept=".json,application/json"></label><p class="small muted">上限 5 MB。先預覽，再確認匯入。相同 ID 的不同內容會略過，保留此頁現有紀錄。</p></div><div id="import-preview"></div>${repo.canRecover ? '<button class="secondary" data-action="rebuild-storage">保留原始資料並重建儲存</button>' : ''}</section><section class="panel stack"><h2>使用與資料安全</h2><p class="small muted">資料只存在目前瀏覽器，沒有跨裝置自動同步。不同網站網址或不同瀏覽器的資料分開存放。</p><p class="small muted">iPhone「檔案」預覽可能無法操作 HTML。休息倒數回到前景時校正，沒有背景鬧鐘保證。</p><button class="secondary" data-action="recover">預覽上一次自動備份</button><button class="secondary" data-action="export-raw">匯出瀏覽器原始資料</button><button class="secondary" data-action="migrate">預覽同瀏覽器的舊頁紀錄</button></section></div>`;
    if (pendingImport) previewImport();
  }
  function previewImport() {
    if (!byId('import-preview')) return;
    const m = C.mergeSessions(sessions, pendingImport);
    byId('import-preview').innerHTML = `<div class="warning stack"><h3>匯入預覽</h3><p>新增 ${m.added} 堂，重複 ${m.duplicate} 堂，內容衝突 ${m.conflict} 堂。</p><p class="small">衝突資料不會覆寫。匯入中的計時會暫停在預覽時刻。</p><ul class="small">${pendingImport.slice(0, 20).map(s => `<li>${esc(s.date)} · ${esc(s.title)} · ${s.rows.length} 組</li>`).join('')}</ul><div class="row"><button data-action="confirm-import" ${m.added ? '' : 'disabled'}>確認新增 ${m.added} 堂</button><button class="secondary" data-action="cancel-import">取消</button></div></div>`;
  }
  function stageImport(raw) {
    pendingImport = null;
    if (byId('import-preview')) byId('import-preview').innerHTML = '';
    const items = C.parseImport(raw, plans);
    const now = Date.now();
    items.forEach(s => {
      C.pause(s, now);
      s.rest.remaining = C.restRemaining(s, now);
      s.rest.endsAt = null;
    });
    pendingImport = items;
    if (location.hash !== '#backup') navigate('#backup');
    else previewImport();
  }
  function download(filename, content, mime = 'application/json;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('已請求下載，請確認檔案已儲存。');
  }
  function tick() {
    const s = session();
    if (!s) return;
    const elapsed = C.elapsed(s) / 1000;
    if (byId('session-clock')) byId('session-clock').textContent = time(elapsed);
    if (byId('detail-clock')) byId('detail-clock').textContent = time(elapsed);
    if (byId('session-clock-toggle')) byId('session-clock-toggle').textContent = s.runningSince === null ? (s.elapsedMs ? '繼續計時' : '開始計時') : '暫停';
    if (byId('budget-copy')) byId('budget-copy').textContent = elapsed <= 5400 ? `90 分鐘剩餘 ${time(5400 - elapsed)}` : `超時 ${time(elapsed - 5400)}`;
    const remaining = C.restRemaining(s);
    if (byId('rest-clock')) byId('rest-clock').textContent = time(remaining);
    if (byId('rest-toggle')) byId('rest-toggle').textContent = s.rest.endsAt !== null && remaining > 0 ? '暫停' : remaining === 0 ? '再開始' : '開始休息';
    if (byId('rest-caption')) byId('rest-caption').textContent = remaining === 0 ? '休息結束' : '休息倒數';
    const ring = byId('rest-ring');
    if (ring && s.rest.duration) {
      const angle = `${Math.max(0, Math.min(1, remaining / s.rest.duration)) * 360}deg`;
      if (ring.style && typeof ring.style.setProperty === 'function') ring.style.setProperty('--rest-progress', angle);
      else if (ring.style) ring.style.background = `conic-gradient(var(--lime) ${angle}, #d9d7d0 0)`;
    }
    const warmupTimer = byId('warmup-timer');
    if (warmupTimer) { const elapsed = warmupElapsed + (warmupRunningSince ? (Date.now() - warmupRunningSince) / 1000 : 0); warmupTimer.textContent = warmupRunningSince ? `熱身 ${time(elapsed)}` : elapsed ? `繼續熱身 ${time(elapsed)}` : '開始熱身計時'; }
  }
  function render(moveFocus = true) {
    main.className = '';
    activeId = null;
    const route = (location.hash || '#home').slice(1).split('/');
    let id = '';
    try { id = decodeURIComponent(route.slice(1).join('/')); } catch { /* 顯示找不到 */ }
    currentRoute = location.hash || '#home';
    document.querySelectorAll('[data-nav]').forEach(a => {
      const selected = a.dataset.nav === (['plan', 'train'].includes(route[0]) ? 'home' : route[0] === 'session' ? 'history' : route[0]);
      if (selected) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (route[0] === 'plan') planView(id);
    else if (route[0] === 'train') train(id);
    else if (route[0] === 'history') history();
    else if (route[0] === 'session') historyDetail(id);
    else if (route[0] === 'backup') backupView();
    else home();
    if (moveFocus) { main.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }
  }
  function finish(s) {
    const missing = s.rows.filter(r => !r.completed).length;
    const blank = s.rows.filter(r => r.completed && r.reps === '').length;
    const message = missing || blank ? `有 ${missing} 組未完成、${blank} 組完成但未填次數。仍要結束這次訓練嗎？` : '結束這次訓練並保留全部紀錄？';
    if (!window.confirm(message)) return;
    C.pause(s);
    s.status = 'completed';
    s.rest.remaining = C.restRemaining(s);
    s.rest.endsAt = null;
    persist(s);
    navigate(routeLink('session', s.id));
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link?.getAttribute('href') === '#content') {
      event.preventDefault();
      main.focus();
      return;
    }
    if (link && hasInvalid()) { event.preventDefault(); return; }
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    if (hasInvalid() && !action.startsWith('export')) return;
    const s = session(button.dataset.id || activeId);
    try {
      if (action === 'start') {
        const p = plans.find(p => p.id === button.dataset.plan);
        if (sessions.length >= 1000) throw new Error('此版本最多保存 1000 堂場次，請先匯出備份');
        const dateInput = byId('start-date');
        const started = C.createSession(p, dateInput ? C.date(dateInput.value) : C.localDate());
        started.runningSince = Date.now();
        sessions.push(started);
        persist(started);
        navigate(routeLink('train', started.id));
      } else if (action === 'view-session') navigate(routeLink('session', button.dataset.id));
      else if (['previous', 'next', 'jump'].includes(action) && s) {
        s.cursor = action === 'jump' ? Number(button.dataset.index) : s.cursor + (action === 'next' ? 1 : -1);
        persist(s);
        render();
      } else if (action === 'toggle-session' && s) {
        if (s.runningSince === null) s.runningSince = Date.now(); else C.pause(s);
        persist(s); tick();
      } else if (action === 'toggle-rest' && s) {
        const left = C.restRemaining(s);
        if (s.rest.endsAt !== null && left > 0) { s.rest.remaining = left; s.rest.endsAt = null; }
        else { s.rest.remaining = left || s.rest.duration; s.rest.endsAt = Date.now() + s.rest.remaining * 1000; }
        persist(s); tick();
      } else if (action === 'restart-rest' && s) {
        s.rest.remaining = s.rest.duration; s.rest.endsAt = Date.now() + s.rest.duration * 1000;
        persist(s); tick();
      } else if (action === 'warmup-timer') {
        if (warmupRunningSince) { warmupElapsed += (Date.now() - warmupRunningSince) / 1000; warmupRunningSince = null; }
        else warmupRunningSince = Date.now();
        tick();
      } else if (action === 'rail-next' || action === 'rail-prev') {
        const rail = document.querySelector('.spotlight-rail');
        if (rail) rail.scrollBy({ left: (action === 'rail-next' ? 1 : -1) * Math.min(rail.clientWidth * .82, 520), behavior: 'smooth' });
      } else if (action === 'finish' && s) finish(s);
      else if (action === 'export-all') download(`健身跟練-全部備份-${C.localDate()}.json`, JSON.stringify(C.portableBackup(sessions), null, 2));
      else if (action === 'export-session' && s) download(`${s.date}-${s.planId}-${s.id.slice(0, 8)}.json`, JSON.stringify({ kind: 'training-follow-session', schemaVersion: 2, session: C.snapshot(s) }, null, 2));
      else if (action === 'export-legacy' && s) download(`${s.date}-${s.planId}-舊格式.json`, JSON.stringify(C.legacyExport(s), null, 2));
      else if (action === 'export-csv' && s) download(`${s.date}-${s.planId}.csv`, C.csv(s), 'text/csv;charset=utf-8');
      else if (action === 'confirm-import' && pendingImport) {
        const m = C.mergeSessions(sessions, pendingImport);
        sessions = m.sessions;
        const ok = persist();
        pendingImport = null;
        backupView();
        toast(ok ? `已新增 ${m.added} 堂紀錄` : '已載入記憶體，瀏覽器儲存失敗，請匯出全部備份');
      } else if (action === 'cancel-import') { pendingImport = null; backupView(); }
      else if (action === 'recover') stageImport(repo.recovery());
      else if (action === 'export-raw') download(`健身跟練-瀏覽器原始資料-${C.localDate()}.json`, repo.raw() || '{}');
      else if (action === 'rebuild-storage') {
        if (!window.confirm('將先在此瀏覽器另外保留損壞的原始資料，再用目前畫面的紀錄重建儲存。建議先匯出原始資料。確定重建？')) return;
        repo.rebuild(sessions);
        storageStatus(true);
        backupView();
        toast('已保留損壞原始資料並重建儲存。');
      }
      else if (action === 'migrate') migrate();
    } catch (e) { toast(e.message); }
  });
  document.addEventListener('input', event => {
    const el = event.target;
    const s = session();
    if (!s) return;
    if (el.dataset.row !== undefined && el.dataset.field !== 'completed') {
      const i = Number(el.dataset.row), field = el.dataset.field;
      const error = byId(`error-${i}`);
      try {
        if (el.validity && !el.validity.valid) throw new Error('請填有效的非負數字，次數和 RIR 使用整數');
        s.rows[i][field] = C.number(el.value, field);
        el.removeAttribute('aria-invalid');
        const card = el.closest('[data-row-card]');
        if (!card.querySelector('[aria-invalid="true"]')) error.textContent = '';
        persist(s);
      } catch (e) { el.setAttribute('aria-invalid', 'true'); error.textContent = e.message; }
    } else if (el.dataset.exerciseNote) {
      s.rows.filter(r => r.exerciseId === el.dataset.exerciseNote).forEach(r => { r.actualNote = el.value; });
      persist(s);
    } else if (el.id === 'session-note') { s.note = el.value; persist(s); }
  });
  document.addEventListener('change', async event => {
    const el = event.target;
    const s = session();
    try {
      if (el.id === 'import-file') {
        const file = el.files?.[0];
        if (!file) return;
        if (file.size > 5000000) throw new Error('檔案過大，請使用 5 MB 以內的 JSON');
        stageImport(await file.text());
      } else if (el.dataset.warmupCheck) {
        let state = []; try { state = JSON.parse(localStorage.getItem(el.dataset.warmupCheck) || '[]'); } catch {}
        state[Number(el.dataset.warmupIndex)] = el.checked;
        localStorage.setItem(el.dataset.warmupCheck, JSON.stringify(state));
        toast(el.checked ? '熱身項目已完成' : '已取消熱身項目');
      } else if (el.dataset.field === 'completed' && s) {
        if (hasInvalid()) { el.checked = s.rows[Number(el.dataset.row)].completed; return; }
        const r = s.rows[Number(el.dataset.row)];
        r.completed = el.checked;
        const card = el.closest('[data-row-card]');
        card.classList.toggle('complete', r.completed);
        el.nextElementSibling.textContent = r.completed ? '已完成' : '完成此組';
        if (r.completed) {
          s.rest = { duration: r.restSeconds, remaining: r.restSeconds, endsAt: Date.now() + r.restSeconds * 1000 };
          if (byId('rest-duration')) byId('rest-duration').value = String(r.restSeconds);
          toast('已標記完成，休息倒數已開始。');
        }
        persist(s); updateProgress(s); tick();
      } else if (el.id === 'rest-duration' && s) {
        s.rest = { duration: Number(el.value), remaining: Number(el.value), endsAt: null };
        persist(s); tick();
      } else if (el.id === 'session-date' && s && s.status === 'draft') {
        s.date = C.date(el.value); persist(s); render(false);
      }
    } catch (e) {
      if (el.id === 'session-date' && s) el.value = s.date;
      if (el.id === 'import-file') el.value = '';
      toast(e.message);
    }
  });
  function migrate() {
    const imported = [];
    for (const p of plans) {
      const migrationKeys = {
        'lower-body': ['workout-2026-12-24-lower-body'],
        'upper-body': ['workout-2026-12-22-upper-body', 'workout-2026-12-22-upper-body-v2'],
        'full-body': []
      };
      const keys = migrationKeys[p.id] || [];
      for (const key of keys) {
        const raw = storage.getItem(key);
        if (!raw) continue;
        const old = JSON.parse(raw);
        if (!old.inputs || !Object.values(old.inputs).some(x => x !== '' && x !== false && x !== null)) continue;
        const oldClock = JSON.parse(storage.getItem(`${key}-timers`) || '{}');
        const rows = p.exercises.flatMap(ex => Array.from({ length: ex.sets }, (_, i) => {
          const get = field => old.inputs[`${ex.legacyId}-${i + 1}-${field}`];
          return { date: p.date, block: ex.block, exercise: ex.name, set: i + 1, target: ex.reps, weight_kg: get('weight') ?? '', reps_completed: get('reps') ?? '', rir: get('rir') ?? '', completed: get('done') ?? false };
        }));
        const migrated = C.legacyToSession({ date: p.date, source: p.source, unit: 'kg', session_note: old.sessionNote || '', session_duration_seconds: Math.floor((Number(oldClock.sessionElapsedMs) || 0) / 1000), rows }, plans);
        migrated.id = `browser-${C.hash(key + C.canonical(rows) + migrated.note)}`;
        migrated.status = 'draft';
        migrated.executionNote += ' 從舊頁自動儲存匯入。只保留已累積計時，不推定舊頁尚在執行的計時區間。';
        imported.push(migrated);
      }
    }
    if (!imported.length) { toast('此瀏覽器找不到有輸入的舊頁紀錄，可改匯入 JSON。'); return; }
    stageImport(JSON.stringify(C.backup(imported)));
  }
  window.addEventListener('hashchange', () => {
    if (hasInvalid()) { historyReplace(currentRoute); return; }
    render();
  });
  function historyReplace(hash) { window.history.replaceState(null, '', hash); }
  window.addEventListener('storage', event => {
    if (event.key === window.TrainingStore.KEY || event.key === null) persist();
  });
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  render(false);
  if ('IntersectionObserver' in window) {
    const reveal = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); reveal.unobserve(entry.target); } }), { threshold: .08 });
    document.querySelectorAll('[data-reveal]').forEach(el => reveal.observe(el));
  }
  if (!repo.blocked) persist(); else storageStatus(false);
  setInterval(tick, 1000);
})();

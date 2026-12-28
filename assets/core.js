(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TrainingCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = 2;
  const LIMIT = 1000;
  const copy = value => JSON.parse(JSON.stringify(value));
  const text = (value, max = 20000) => {
    if (typeof value !== 'string' || value.length > max) throw new Error('文字欄位格式錯誤或過長');
    return value;
  };
  function date(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('日期格式必須是 YYYY-MM-DD');
    const parsed = new Date(`${value}T12:00:00Z`);
    if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) throw new Error('日期不存在');
    return value;
  }
  function number(value, field) {
    if (value === '' || value === null || value === undefined) return '';
    if (!['string', 'number'].includes(typeof value) || (typeof value === 'string' && !value.trim())) throw new Error('數字格式錯誤');
    const n = Number(value);
    const max = field === 'rir' ? 10 : field === 'reps' ? 10000 : 10000;
    if (!Number.isFinite(n) || n < 0 || n > max || (field !== 'weight' && !Number.isInteger(n))) {
      throw new Error(field === 'rir' ? 'RIR 請填 0–10 的整數，或留空' : field === 'reps' ? '次數請填 0–10000 的整數，或留空' : '重量請填 0–10000 kg，或留空');
    }
    return String(n);
  }
  function finite(value, fallback = 0, max = Number.MAX_SAFE_INTEGER) {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw new Error('計時或序號格式錯誤');
    return value;
  }
  function hash(value) {
    let n = 2166136261;
    for (const c of value) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
    return (n >>> 0).toString(36);
  }
  const canonical = value => JSON.stringify(value, (_, v) => v && !Array.isArray(v) && typeof v === 'object' ? Object.keys(v).sort().reduce((a, k) => { a[k] = v[k]; return a; }, {}) : v);
  function uid() {
    return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  function localDate(now = new Date()) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  function safeUrl(value) {
    try { const u = new URL(value); return u.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(u.hostname) && !u.username && !u.password ? u.href : ''; }
    catch { return ''; }
  }
  function createSession(plan, when = localDate(), now = Date.now()) {
    return {
      id: uid(), planId: plan.id, planVersion: plan.version, title: plan.title, date: date(when),
      source: plan.source, createdAt: now, updatedAt: now, status: 'draft', cursor: 0,
      elapsedMs: 0, runningSince: null, rest: { duration: 120, remaining: 120, endsAt: null },
      note: '', executionNote: plan.executionNote, origin: 'v2',
      rows: plan.exercises.flatMap(ex => Array.from({ length: ex.sets }, (_, index) => ({
        exerciseId: ex.id, exercise: ex.name, block: ex.block, set: index + 1, target: ex.reps,
        repsMode: ex.repsMode, weightMode: ex.weightMode, restSeconds: ex.restSeconds,
        prescriptionNote: ex.note, dose: ex.target, weight: '', reps: '', rir: '', completed: false
      })))
    };
  }
  function exercises(session) {
    const result = [];
    session.rows.forEach((row, i) => {
      let ex = result.find(x => x.id === row.exerciseId);
      if (!ex) { ex = { id: row.exerciseId, name: row.exercise, rows: [], indexes: [] }; result.push(ex); }
      ex.rows.push(row);
      ex.indexes.push(i);
    });
    return result;
  }
  function elapsed(session, now = Date.now()) {
    return Math.max(0, session.elapsedMs + (session.runningSince === null ? 0 : now - session.runningSince));
  }
  function restRemaining(session, now = Date.now()) {
    return session.rest.endsAt === null ? session.rest.remaining : Math.max(0, Math.ceil((session.rest.endsAt - now) / 1000));
  }
  function pause(session, now = Date.now()) { session.elapsedMs = elapsed(session, now); session.runningSince = null; }
  function legacyToSession(data, plans = []) {
    if (!data || !Array.isArray(data.rows) || !data.rows.length || data.rows.length > LIMIT) throw new Error('找不到有效的訓練組紀錄');
    if (data.unit !== undefined && data.unit !== 'kg') throw new Error('這個版本只接受 kg，沒有自動換算重量');
    const when = date(data.date);
    const source = text(data.source || '', 2000);
    const plan = plans.find(p => p.source === source || p.source.replace(/\/$/, '') === source.replace(/\/$/, ''));
    const seen = new Set();
    const rows = data.rows.map(row => {
      const name = text(row.exercise, 300);
      const ex = plan?.exercises.find(e => e.name === name || e.aliases?.includes(name));
      const set = finite(row.set, 1, LIMIT);
      if (!Number.isInteger(set) || set < 1) throw new Error('組數必須是正整數');
      const key = `${name}\u0000${set}`;
      if (seen.has(key)) throw new Error('同一動作有重複的組序號');
      seen.add(key);
      if (row.date !== undefined && row.date !== when) throw new Error('同一場次的日期不一致');
      if (row.completed !== undefined && typeof row.completed !== 'boolean') throw new Error('完成狀態必須是 true 或 false');
      return {
        exerciseId: row.exercise_id ? text(row.exercise_id, 2000) : ex?.id || `import-${encodeURIComponent(name)}`, exercise: name, block: text(row.block || '', 30),
        set, target: text(String(row.target ?? ''), 300), repsMode: row.reps_mode ? text(row.reps_mode, 100) : ex?.repsMode || '待確認',
        weightMode: row.weight_mode ? text(row.weight_mode, 100) : ex?.weightMode || '待確認', restSeconds: ex?.restSeconds || 120,
        prescriptionNote: ex?.note || '匯入紀錄，動作與重量記法請依原始訓練條件確認。',
        dose: ex?.target || '', weight: number(row.weight_kg, 'weight'), reps: number(row.reps_completed, 'reps'),
        rir: number(row.rir, 'rir'), completed: row.completed ?? false,
        ...(row.actual_note ? { actualNote: text(row.actual_note, 2000) } : {})
      };
    });
    const note = text(data.session_note || '');
    const seconds = finite(data.session_duration_seconds, 0, 31536000);
    const original = { date: when, source, unit: 'kg', session_note: note, session_duration_seconds: seconds,
      rows: rows.map(r => ({ date: when, block: r.block, exercise: r.exercise, set: r.set, target: r.target, weight_kg: r.weight, reps_completed: r.reps, rir: r.rir, completed: r.completed })) };
    return {
      id: `legacy-${hash(canonical(original))}`, planId: plan?.id || 'imported', planVersion: 1,
      title: plan?.title || '匯入訓練', date: when, source, createdAt: new Date(`${when}T12:00:00Z`).getTime(), updatedAt: new Date(`${when}T12:00:00Z`).getTime(),
      status: 'completed', cursor: 0, elapsedMs: seconds * 1000, runningSince: null,
      rest: { duration: 120, remaining: 120, endsAt: null }, note,
      executionNote: data.execution_note ? text(data.execution_note) : '舊版匯入，日期沿用原檔，未推定實際訓練日期。原檔沒有逐組時間。', origin: 'legacy', rows
    };
  }
  function validateSession(input) {
    if (!input || typeof input !== 'object' || !Array.isArray(input.rows) || !input.rows.length || input.rows.length > LIMIT) throw new Error('場次格式錯誤');
    const s = {
      id: text(input.id, 300), planId: text(input.planId, 100), planVersion: finite(input.planVersion, 1, 10000),
      title: text(input.title, 300), date: date(input.date), source: text(input.source || '', 2000),
      createdAt: finite(input.createdAt), updatedAt: finite(input.updatedAt), status: input.status,
      cursor: finite(input.cursor, 0, LIMIT), elapsedMs: finite(input.elapsedMs, 0, 31536000000),
      runningSince: input.runningSince === null || input.runningSince === undefined ? null : finite(input.runningSince),
      rest: { duration: finite(input.rest?.duration, 120, 3600), remaining: finite(input.rest?.remaining, 120, 3600), endsAt: input.rest?.endsAt === null || input.rest?.endsAt === undefined ? null : finite(input.rest.endsAt) },
      note: text(input.note || ''), executionNote: text(input.executionNote || ''), origin: text(input.origin || 'v2', 30), rows: []
    };
    if (!s.id || !['draft', 'completed'].includes(s.status) || !Number.isInteger(s.cursor)) throw new Error('場次狀態或序號錯誤');
    const seen = new Set();
    s.rows = input.rows.map(row => {
      const r = {
        exerciseId: text(row.exerciseId, 2000), exercise: text(row.exercise, 300), block: text(row.block || '', 30),
        set: finite(row.set, 1, LIMIT), target: text(row.target || '', 300), repsMode: text(row.repsMode || '待確認', 100),
        weightMode: text(row.weightMode || '待確認', 100), restSeconds: finite(row.restSeconds, 120, 3600),
        prescriptionNote: text(row.prescriptionNote || ''), dose: text(row.dose || '', 300),
        weight: number(row.weight, 'weight'), reps: number(row.reps, 'reps'), rir: number(row.rir, 'rir'), completed: row.completed
      };
      if (row.actualNote !== undefined) r.actualNote = text(row.actualNote, 2000);
      if (!r.exerciseId || !r.exercise || !Number.isInteger(r.set) || r.set < 1 || typeof r.completed !== 'boolean') throw new Error('訓練組格式錯誤');
      const key = `${r.exerciseId}\u0000${r.set}`;
      if (seen.has(key)) throw new Error('同一動作有重複的組序號');
      seen.add(key);
      return r;
    });
    if (s.cursor >= exercises(s).length || (s.status === 'completed' && s.runningSince !== null)) throw new Error('場次游標或計時狀態錯誤');
    return s;
  }
  function parseImport(raw, plans = []) {
    if (typeof raw !== 'string' || raw.length > 5000000) throw new Error('檔案過大，請使用 5 MB 以內的 JSON');
    let data;
    try { data = JSON.parse(raw); } catch { throw new Error('JSON 無法讀取，請檢查檔案是否完整'); }
    let items;
    if (data?.kind === 'training-follow-backup' && data.schemaVersion === VERSION && Array.isArray(data.sessions)) items = data.sessions;
    else if (data?.kind === 'training-follow-session' && data.schemaVersion === VERSION) items = [data.session];
    else if (Array.isArray(data?.rows) && !data.schemaVersion) return [legacyToSession(data, plans)];
    else throw new Error('不支援這個檔案版本，請選擇舊版訓練 JSON 或 V2 備份');
    if (items.length > LIMIT) throw new Error('一次最多匯入 1000 個場次');
    const ids = new Set();
    return items.map(item => { const s = validateSession(item); if (ids.has(s.id)) throw new Error('備份內有重複場次 ID'); ids.add(s.id); return s; });
  }
  function mergeSessions(current, incoming) {
    const sessions = copy(current);
    let added = 0, duplicate = 0, conflict = 0;
    for (const item of incoming) {
      const old = sessions.find(s => s.id === item.id);
      if (!old) { sessions.push(copy(item)); added++; }
      else if (canonical(old) === canonical(item)) duplicate++;
      else conflict++;
    }
    if (sessions.length > LIMIT) throw new Error('合併後超過 1000 堂場次，已取消匯入');
    return { sessions, added, duplicate, conflict };
  }
  function backup(sessions) { return { kind: 'training-follow-backup', schemaVersion: VERSION, exportedAt: new Date().toISOString(), sessions: copy(sessions) }; }
  function snapshot(session, now = Date.now()) {
    const s = copy(session);
    pause(s, now);
    s.rest.remaining = restRemaining(s, now);
    s.rest.endsAt = null;
    return s;
  }
  function portableBackup(sessions, now = Date.now()) { return backup(sessions.map(s => snapshot(s, now))); }
  function legacyExport(session, now = Date.now()) {
    return { date: session.date, source: session.source, unit: 'kg', session_note: session.note,
      session_duration_seconds: Math.floor(elapsed(session, now) / 1000), execution_note: session.executionNote,
      rows: session.rows.map(r => ({ date: session.date, block: r.block, exercise: r.exercise, set: r.set, target: r.target,
        weight_kg: r.weight, reps_completed: r.reps, rir: r.rir, completed: r.completed,
        exercise_id: r.exerciseId, reps_mode: r.repsMode, weight_mode: r.weightMode, actual_note: r.actualNote || '' })) };
  }
  function csv(session, now = Date.now()) {
    const data = legacyExport(session, now);
    const cols = ['date', 'block', 'exercise', 'exercise_id', 'set', 'target', 'weight_kg', 'reps_completed', 'rir', 'completed', 'reps_mode', 'weight_mode', 'actual_note', 'session_duration_seconds', 'execution_note', 'session_note'];
    const quote = value => {
      let s = String(value ?? '');
      if (/^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replaceAll('"', '""')}"`;
    };
    return '\uFEFF' + [cols.join(','), ...data.rows.map(row => cols.map(k => quote(k in row ? row[k] : data[k])).join(','))].join('\r\n');
  }
  function previous(sessions, current, row) {
    return [...sessions].filter(s => s.id !== current.id && s.status === 'completed' && s.date <= current.date)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
      .map(s => ({ session: s, rows: s.rows.filter(r => r.exerciseId === row.exerciseId && r.weightMode === row.weightMode && r.repsMode === row.repsMode && r.completed) }))
      .find(x => x.rows.length) || null;
  }
  return { VERSION, copy, date, number, hash, canonical, localDate, safeUrl, createSession, exercises, elapsed, restRemaining, pause, legacyToSession, validateSession, parseImport, mergeSessions, backup, snapshot, portableBackup, legacyExport, csv, previous };
});

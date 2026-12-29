/* Раздел «Тренировки»: программа, сессия, история, прогресс */
(() => {
'use strict';
const MF = () => window.MF;
const D = () => MF().data;
const q = (s, r = document) => r.querySelector(s);
const e = v => MF().escapeHTML(v);
const num = v => v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v);
let tab = 'program', summaryId = null, exerciseName = null, chart = null;

const program = () => D().programs.find(p => p.id === D().activeProgramId);
const days = () => program()?.content?.days || [];
const timed = x => Boolean(x.duration_seconds || x.seconds) || /сек|sec|планка/i.test(`${x.reps ?? x.repRange ?? ''} ${x.name}`);
const planReps = x => String(x.reps ?? x.repRange ?? x.duration_seconds ?? x.seconds ?? '');
const assisted = name => /гравитрон|assist/i.test(name);

function weekday(day) {
    const list = program()?.content?.schedule;
    const hit = Array.isArray(list) && list.find(s => s && typeof s === 'object' &&
        Object.values(s).some(v => v === day.id || v === day.name));
    return day.weekday || hit?.weekday || (typeof hit?.day === 'string' && hit.day !== day.id ? hit.day : '');
}

const byDate = () => [...D().workouts].sort((a, b) =>
    b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at)));

/* подходы записи; старые тренировки без log разворачиваются из sets/reps/weight */
const logOf = x => x.log || Array.from({ length: Number(x.sets) || 0 },
    () => ({ w: x.weight ?? null, r: parseInt(x.reps, 10) || null, done: true }));
const doneSets = x => logOf(x).filter(s => s.done);
const volume = list => list.reduce((sum, x) => x.timed || assisted(x.name) ? sum :
    sum + doneSets(x).reduce((a, s) => a + (s.w || 0) * (s.r || 0), 0), 0);
const setText = (x, s) => x.timed ? `${s.r ?? '—'} сек` : `${s.w != null ? s.w + ' кг × ' : ''}${s.r ?? '—'}`;

function start(index) {
    const day = days()[index];
    if (!day) return;
    if (D().draft && !confirm('Есть незавершённая тренировка. Удалить её и начать новую?')) return;
    D().draft = {
        name: day.name || `Тренировка ${day.id || index + 1}`,
        started: new Date().toISOString(),
        exercises: (day.exercises || []).map(x => {
            const prev = byDate().flatMap(w => w.exercises || []).find(p => p.name === x.name && doneSets(p).length);
            const last = prev ? doneSets(prev) : [];
            return {
                name: x.name, hint: x.notes || '', timed: timed(x), plan: { sets: Number(x.sets) || 1, reps: planReps(x) }, note: '', skipped: false,
                log: Array.from({ length: Number(x.sets) || 1 }, (_, i) => ({
                    w: (last[i] || last[last.length - 1])?.w ?? num(x.weight),
                    r: parseInt(planReps(x), 10) || null, done: false
                }))
            };
        })
    };
    save();
}

function startFree() {
    if (D().draft) return;
    D().draft = { name: 'Вне плана', started: new Date().toISOString(), exercises: [] };
    save();
}

const lastDone = name => byDate().flatMap(w => w.exercises || []).find(p => p.name === name && doneSets(p).length);

function addExercise() {
    const name = q('#new-exercise').value.trim();
    if (!name) return MF().toast('Введите название упражнения', 'error');
    const isTime = q('#new-type').value === 'time';
    const prev = lastDone(name);
    const last = prev ? doneSets(prev).pop() : null;
    D().draft.exercises.push({ name, timed: isTime, plan: null, note: '', skipped: false,
        log: [{ w: isTime ? null : last?.w ?? null, r: last?.r ?? null, done: false }] });
    MF().saveData();
    render();
}

function adderHTML() {
    const names = new Set(['Отжимания', 'Жим гантелей', 'Приседания', 'Планка',
        ...D().programs.flatMap(p => (p.content?.days || []).flatMap(d => (d.exercises || []).map(x => x.name))),
        ...D().workouts.flatMap(w => (w.exercises || []).map(x => x.name))]);
    return `<article class="panel adder"><strong>Добавить упражнение</strong>
        <input type="text" id="new-exercise" list="exercise-names" placeholder="Например, отжимания">
        <datalist id="exercise-names">${[...names].map(n => `<option value="${e(n)}"></option>`).join('')}</datalist>
        <select id="new-type"><option value="reps">Повторы (вес по желанию)</option><option value="time">На время, секунды</option></select>
        <button class="btn" data-act="new-exercise">+ Добавить</button></article>`;
}

function save() { MF().saveData(); render(); window.scrollTo(0, 0); }

const complete = x => x.log.length > 0 && x.log.every(s => s.done);
const progressText = d => `Упражнения: ${d.exercises.filter(complete).length} из ${d.exercises.length}`;

function finish() {
    const d = D().draft;
    const total = d.exercises.reduce((a, x) => a + x.log.length, 0);
    const done = d.exercises.reduce((a, x) => a + (x.skipped ? 0 : doneSets(x).length), 0);
    if (!done) return MF().toast('Отметьте хотя бы один подход', 'error');
    if (done < total && !confirm(`Выполнено ${done} из ${total} подходов. Завершить?`)) return;
    const now = new Date();
    const meta = { started: d.started, finished: now.toISOString(), percent: Math.round(done / total * 100) };
    const workout = {
        id: MF().uid(), date: MF().today(), name: d.name, created_at: now.toISOString(), notes: '',
        /* всё лежит в jsonb exercises, поэтому схема базы не меняется */
        exercises: d.exercises.map(x => {
            const sets = x.skipped ? [] : doneSets(x);
            return { ...x, meta, sets: sets.length, reps: sets.map(s => s.r ?? '—').join('/'),
                weight: sets.some(s => s.w != null) ? Math.max(...sets.map(s => s.w || 0)) : null };
        })
    };
    D().workouts.push(workout);
    D().draft = null;
    summaryId = workout.id;
    tab = 'history';
    save();
    MF().syncInBackground();
    MF().toast('Тренировка сохранена');
}

function programHTML() {
    const p = program();
    const manage = `<div class="coach-actions">
        <label class="btn file-button">Импортировать программу<input type="file" data-import accept=".json,.myfitness.program,application/json"></label>
        ${D().programs.length ? `<select data-program>${D().programs.map(x =>
            `<option value="${e(x.id)}" ${x.id === D().activeProgramId ? 'selected' : ''}>${e(x.name)}</option>`).join('')}</select>` : ''}
        ${p ? '<button class="btn btn-danger" data-act="drop">Удалить программу</button>' : ''}</div>`;
    if (!days().length) return `<article class="panel empty-state"><strong>${p ? 'В программе нет тренировочных дней' : 'Программа не загружена'}</strong>Импортируйте JSON с тренировочным планом.</article>${manage}`;
    return `<h3>${e(p.name)}</h3>${days().map((day, i) => `<details class="panel" ${i ? '' : 'open'}>
        <summary>${e(weekday(day))} <strong>${e(day.name || day.id)}</strong></summary>
        <ul>${(day.exercises || []).map(x => `<li><button class="link" data-ex="${e(x.name)}">${e(x.name)}</button> — ${e(x.sets ?? 1)} × ${e(planReps(x))}${timed(x) && !/сек|sec/i.test(planReps(x)) ? ' сек' : ''}${window.demoHTML?.(x.name) || ''}</li>`).join('')}</ul>
        <button class="btn btn-primary" data-act="start" data-i="${i}">Начать тренировку</button></details>`).join('')}${manage}`;
}

function lastText(x) {
    const p = byDate().flatMap(w => w.exercises || []).find(p => p.name === x.name && doneSets(p).length);
    return p ? `<br>В прошлый раз: ${e(doneSets(p).map(s => setText(x, s)).join(', '))}` : '';
}

function sessionHTML(d) {
    const at = new Date(d.started);
    return `<article class="panel session-head"><h3>${e(d.name)}</h3>
        <p>${at.toLocaleDateString('ru-RU')}, начало ${at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</p>
        <p id="session-progress">${progressText(d)}</p>
        <button class="btn btn-primary" data-act="finish">Завершить тренировку</button>
        <button class="btn" data-act="cancel">Отменить</button></article>
        ${d.exercises.map((x, i) => `<article class="panel ${x.skipped ? 'skipped' : ''}" data-i="${i}">
        <label class="check"><input type="checkbox" data-all ${complete(x) && !x.skipped ? 'checked' : ''} ${x.skipped ? 'disabled' : ''}><strong>${e(x.name)}</strong></label>
        <p>${x.plan ? `План: ${x.plan.sets} × ${e(x.plan.reps)}` : 'Вне плана'}${x.hint ? `<br><em>${e(x.hint)}</em>` : ''}${lastText(x)}</p>${window.demoHTML?.(x.name) || ''}
        ${x.skipped ? '' : `${x.log.map((s, j) => `<div class="set-row" data-j="${j}"><span>${j + 1}</span>
            ${x.timed ? '' : `<label>кг<input type="number" inputmode="decimal" step="0.5" min="0" data-f="w" value="${s.w ?? ''}"></label>`}
            <label>${x.timed ? 'секунды' : 'повторы'}<input type="number" inputmode="numeric" min="0" data-f="r" value="${s.r ?? ''}"></label>
            <label>готово<input type="checkbox" data-f="done" ${s.done ? 'checked' : ''}></label></div>`).join('')}
        <button class="btn btn-small" data-act="add">+ Подход</button> <button class="btn btn-small" data-act="remove">− Подход</button>
        <input type="text" data-note placeholder="Заметка" value="${e(x.note)}">`}
        <button class="btn btn-small" data-act="skip">${x.skipped ? 'Вернуть' : 'Пропустить'}</button></article>`).join('')}
        ${adderHTML()}
        <button class="btn btn-primary" data-act="finish">Завершить тренировку</button>`;
}

function workoutHTML(w) {
    const list = w.exercises || [], meta = list[0]?.meta;
    const sets = list.reduce((a, x) => a + doneSets(x).length, 0);
    const minutes = meta ? Math.max(1, Math.round((new Date(meta.finished) - new Date(meta.started)) / 60000)) : null;
    const vol = volume(list);
    return `<details class="record-card" ${w.id === summaryId ? 'open' : ''}><summary><strong>${e(w.name)}</strong>
        <div class="record-meta">${MF().formatDate(w.date)} · упражнений: ${list.filter(x => doneSets(x).length).length} из ${list.length} · подходов: ${sets}${meta ? ` · ${meta.percent}% · ${minutes} мин` : ''}${vol ? ` · объём ${Math.round(vol)} кг` : ''}</div></summary>
        ${list.map(x => `<p><button class="link" data-ex="${e(x.name)}">${e(x.name)}</button>: ${x.skipped ? 'пропущено' : e(doneSets(x).map(s => setText(x, s)).join(', ') || 'не выполнено')}${x.note ? `<br><em>${e(x.note)}</em>` : ''}</p>`).join('')}
        ${w.notes ? `<p>${e(w.notes)}</p>` : ''}
        <button class="btn btn-danger btn-small" data-delete-workout="${e(w.id)}">Удалить</button></details>`;
}

function exerciseRows() {
    return byDate().flatMap(w => (w.exercises || []).filter(x => x.name === exerciseName && doneSets(x).length)
        .map(x => ({ date: w.date, x, best: Math.max(...doneSets(x).map(s => (x.timed ? s.r : s.w) || 0)) })));
}

function progressHTML(rows) {
    const unit = rows[0]?.x.timed ? 'сек' : 'кг';
    const best = rows.length ? (assisted(exerciseName) ? Math.min : Math.max)(...rows.map(r => r.best)) : null;
    return `<article class="panel"><button class="btn btn-small" data-act="back">← Назад</button><h3>${e(exerciseName)}</h3>
        ${rows.length ? `<p>Лучший результат: <strong>${best} ${unit}</strong></p><div class="chart-container"><canvas id="exercise-chart"></canvas></div>
        ${rows.map(r => `<p>${MF().formatDate(r.date)} · подходов: ${doneSets(r.x).length}<br>${e(doneSets(r.x).map(s => setText(r.x, s)).join(', '))}</p>`).join('')}` : '<p>Результатов пока нет.</p>'}</article>`;
}

function render() {
    const root = q('#training-root');
    if (!root) return;
    chart?.destroy(); chart = null;
    const d = D().draft;
    q('#manual-workout').hidden = Boolean(d) || tab !== 'history' || Boolean(exerciseName);
    if (exerciseName) {
        const rows = exerciseRows();
        root.innerHTML = progressHTML(rows);
        if (rows.length && window.Chart) chart = new Chart(q('#exercise-chart'), { type: 'line',
            data: { labels: rows.map(r => MF().formatDate(r.date)).reverse(), datasets: [{ data: rows.map(r => r.best).reverse(), borderColor: '#a3e635' }] },
            options: { maintainAspectRatio: false, plugins: { legend: { display: false } } } });
        return;
    }
    if (d) { root.innerHTML = sessionHTML(d); return; }
    root.innerHTML = `<div class="coach-actions">${[['program', 'Моя программа'], ['history', 'История']].map(([k, t]) =>
        `<button class="btn ${tab === k ? 'btn-primary' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>` +
        '<button class="btn btn-primary" data-act="free">+ Тренировка вне плана (дома или в зале)</button>' +
        (tab === 'program' ? programHTML() : byDate().map(workoutHTML).join('') || '<div class="empty-state">Тренировок пока нет.</div>');
}

const view = q('#view-workouts');
view.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = D().draft, card = b.closest('[data-i]'), x = d?.exercises[card?.dataset.i];
    const act = b.dataset.act;
    if (b.dataset.tab) { tab = b.dataset.tab; summaryId = null; render(); }
    else if (b.dataset.ex) { exerciseName = b.dataset.ex; render(); }
    else if (act === 'back') { exerciseName = null; render(); }
    else if (act === 'start') start(Number(b.dataset.i));
    else if (act === 'finish') finish();
    else if (act === 'free') startFree();
    else if (act === 'new-exercise') addExercise();
    else if (act === 'cancel' && confirm('Отменить тренировку без сохранения?')) { D().draft = null; save(); }
    else if (act === 'drop' && confirm('Удалить программу? История тренировок останется.')) {
        const id = D().activeProgramId;
        MF().deleteFromCloud('training_programs', id);
        D().programs = D().programs.filter(p => p.id !== id);
        D().activeProgramId = D().programs[0]?.id || null;
        save(); MF().syncInBackground();
    } else if (x && ['add', 'remove', 'skip'].includes(act)) {
        if (act === 'add') x.log.push({ ...(x.log[x.log.length - 1] || { w: null, r: null }), done: false });
        if (act === 'remove') x.log.pop();
        if (act === 'skip') x.skipped = !x.skipped;
        MF().saveData(); render();
    }
});
/* ввод сохраняется сразу, без перерисовки, чтобы не терять фокус */
view.addEventListener('input', ev => {
    const t = ev.target, x = D().draft?.exercises[t.closest('[data-i]')?.dataset.i];
    if (!x) return;
    if (t.hasAttribute('data-note')) x.note = t.value;
    else if (t.hasAttribute('data-all')) {
        x.log.forEach(s => { s.done = t.checked; });
        t.closest('[data-i]').querySelectorAll('[data-f="done"]').forEach(c => { c.checked = t.checked; });
    } else if (t.dataset.f) {
        const s = x.log[t.closest('[data-j]').dataset.j];
        if (t.dataset.f === 'done') {
            s.done = t.checked;
            q('[data-all]', t.closest('[data-i]')).checked = complete(x);
        } else s[t.dataset.f] = num(t.value);
    }
    MF().saveData();
    q('#session-progress').textContent = progressText(D().draft);
});
view.addEventListener('change', ev => {
    const t = ev.target;
    if (t.matches('[data-program]')) { D().activeProgramId = t.value; save(); MF().syncInBackground(); }
    if (t.matches('[data-import]') && t.files[0]) MF().importProgram(t.files[0]);
});

window.Workouts = {
    /* фоновая синхронизация не должна сбивать ввод */
    render: () => { if (!(view.contains(document.activeElement) && document.activeElement.matches('input[type="number"], input[type="text"]'))) render(); }
};
render();
})();

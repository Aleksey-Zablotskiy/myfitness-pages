/* Активность из «Здоровья» (через «Команды») */
(() => {
'use strict';
const MF = () => window.MF;
const all = () => (MF().data.activity ||= {});
const digits = v => v && /\d/.test(v) ? Number(v.replace(/\D/g, '')) : null;

/* адрес вида #activity&steps=8500&kcal=420&hr=88 */
function receive() {
    if (!location.hash.startsWith('#activity')) return;
    const p = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    const item = { steps: digits(p.get('steps')), kcal: digits(p.get('kcal')), hr: digits(p.get('hr')), updated_at: new Date().toISOString() };
    if (item.steps === null && item.kcal === null && item.hr === null) return MF().toast('«Здоровье» не передало данные', 'error');
    all()[MF().today()] = item;
    MF().saveData();
    render();
    MF().syncInBackground();
    MF().toast('Активность обновлена');
}

function render() {
    const box = document.getElementById('activity-card');
    if (!box) return;
    const show = v => v ?? '—';
    const days = Object.keys(all()).sort().reverse().slice(0, 7);
    const t = all()[MF().today()] || {};
    box.innerHTML = `<div class="panel-header"><h3>Активность сегодня</h3></div>
        <div class="macro-grid"><div><strong>${show(t.steps)}</strong><span>шагов</span></div>
        <div><strong>${show(t.kcal)}</strong><span>активных ккал</span></div>
        <div><strong>${show(t.hr)}</strong><span>ср. пульс</span></div></div>
        <a class="btn btn-primary" href="shortcuts://run-shortcut?name=MyFitness">Синхронизировать со «Здоровьем»</a>
        ${days.map(d => `<div class="record-meta">${MF().formatDate(d)}: ${show(all()[d].steps)} шагов · ${show(all()[d].kcal)} ккал</div>`).join('')}`;
}

async function sync(client, userId) {
    const { data: rows, error } = await client.from('daily_activity').select('*').eq('user_id', userId);
    if (error) return MF().toast(`Активность не синхронизирована: ${error.message}`, 'error');
    const local = all();
    rows.forEach(({ date, steps, kcal, hr, updated_at }) => {
        if (!local[date] || new Date(updated_at) > new Date(local[date].updated_at)) local[date] = { steps, kcal, hr, updated_at };
    });
    const up = Object.entries(local).map(([date, v]) => ({ user_id: userId, date, ...v }));
    if (up.length) {
        const res = await client.from('daily_activity').upsert(up, { onConflict: 'user_id,date' });
        if (res.error) MF().toast(`Активность не синхронизирована: ${res.error.message}`, 'error');
    }
    MF().saveData();
    render();
}

window.Activity = { render, sync };
window.addEventListener('hashchange', receive);
/* после init из app.js */
window.addEventListener('load', () => { render(); receive(); });
})();

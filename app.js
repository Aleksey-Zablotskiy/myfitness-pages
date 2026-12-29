/* =========================================================
   MYFITNESS — приложение
   Локальное хранение + Supabase + дневник + статистика
   ========================================================= */

(() => {
    'use strict';

    /* -----------------------------------------------------
       1. CONFIGURATION
       ----------------------------------------------------- */

    const SUPABASE_URL = 'https://siaueupvsjdeqtfwqadr.supabase.co';
    const SUPABASE_KEY = 'sb_publishable_sO68CQl5rcDRfkcKLk9d-Q_TuoBKM2r';

    const STORAGE_KEY = 'myfitness_data_v2';

    const TABLES = {
        measurements: 'measurements',
        workouts: 'workouts',
        food: 'food_entries',
        programs: 'training_programs',
        profiles: 'profiles'
    };

    let supabase = null;
    let currentUser = null;
    let isSyncing = false;
    let weightChart = null;
    let statisticsChart = null;

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

    const today = () => {
        const date = new Date();
        const offset = date.getTimezoneOffset();
        return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
    };

    const uid = () => {
        if (crypto.randomUUID) return crypto.randomUUID();
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 3 | 8)).toString(16);
        });
    };

    const number = value => {
        if (value === '' || value === null || value === undefined) return null;
        const result = Number(value);
        return Number.isFinite(result) ? result : null;
    };

    const round = (value, digits = 1) => {
        if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
        return Number(value).toFixed(digits);
    };

    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);

    const formatDate = value => {
        if (!value) return '—';
        const date = new Date(`${value}T00:00:00`);
        return Number.isNaN(date.getTime())
            ? value
            : date.toLocaleDateString('ru-RU', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            });
    };

    const defaultData = () => ({
        version: 2,
        profile: {
            name: '',
            height: null,
            target_weight: null,
            calorie_goal: 2200
        },
        measurements: [],
        workouts: [],
        food: [],
        programs: [],
        activeProgramId: null
    });

    function loadData() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (!saved) return defaultData();

            const parsed = JSON.parse(saved);
            const base = defaultData();

            return {
                ...base,
                ...parsed,
                profile: { ...base.profile, ...(parsed.profile || {}) },
                measurements: Array.isArray(parsed.measurements) ? parsed.measurements : [],
                workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [],
                food: Array.isArray(parsed.food) ? parsed.food : [],
                programs: Array.isArray(parsed.programs) ? parsed.programs : []
            };
        } catch (error) {
            console.error('Ошибка чтения локальных данных:', error);
            return defaultData();
        }
    }

    let data = loadData();

    function saveData() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            updateSyncIndicator();
        } catch (error) {
            console.error(error);
            toast('Не удалось сохранить данные на устройстве', 'error');
        }
    }

    /* -----------------------------------------------------
       2. UI HELPERS
       ----------------------------------------------------- */

    function toast(message, type = 'success') {
        const container = $('#toast-container');
        if (!container) {
            console.log(message);
            return;
        }

        const item = document.createElement('div');
        item.className = `toast ${type}`;
        item.textContent = message;
        container.appendChild(item);

        setTimeout(() => item.remove(), 3500);
    }

    function setText(id, value) {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    }

    function setValue(id, value) {
        const element = document.getElementById(id);
        if (element && value !== null && value !== undefined) {
            element.value = value;
        }
    }

    function setSyncStatus(text, state = '') {
        const element = $('#sync-indicator');
        if (!element) return;
        element.textContent = text;
        element.className = `sync-indicator ${state}`.trim();
    }

    function updateSyncIndicator() {
        if (isSyncing) {
            setSyncStatus('Синхронизация…');
        } else if (currentUser) {
            setSyncStatus('В облаке', 'online');
        } else {
            setSyncStatus('Локально');
        }
    }

    function showView(name) {
        $$('.view').forEach(view => view.classList.remove('active'));
        $$('.nav-item').forEach(button => button.classList.remove('active'));

        const view = $(`#view-${name}`);
        const nav = $(`.nav-item[data-view="${name}"]`);

        if (view) view.classList.add('active');
        if (nav) nav.classList.add('active');

        const title = nav?.textContent?.trim() || 'MyFitness';
        setText('page-title', title);

        $('#sidebar')?.classList.remove('open');

        if (name === 'statistics') renderStatistics();
        if (name === 'dashboard') renderDashboard();
    }

    function initNavigation() {
        $$('.nav-item[data-view]').forEach(button => {
            button.addEventListener('click', () => showView(button.dataset.view));
        });

        $('[data-action="add-measurement"]')?.addEventListener('click', () => {
            showView('measurements');
            $('#measurement-weight')?.focus();
        });
        $('[data-action="new-workout"]')?.addEventListener('click', () => {
            $('#workout-editor')?.scrollIntoView({ behavior: 'smooth' });
            $('#workout-name')?.focus();
        });
        $$('button[data-view]:not(.nav-item)').forEach(button => {
            button.addEventListener('click', () => showView(button.dataset.view));
        });

        $('#mobile-menu')?.addEventListener('click', () => {
            $('#sidebar')?.classList.toggle('open');
        });
    }

    /* -----------------------------------------------------
       3. DASHBOARD
       ----------------------------------------------------- */

    function getLatestMeasurement() {
        return [...data.measurements]
            .filter(item => item.weight !== null && item.weight !== undefined)
            .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    }

    function getPreviousMeasurement() {
        return [...data.measurements]
            .filter(item => item.weight !== null && item.weight !== undefined)
            .sort((a, b) => b.date.localeCompare(a.date))[1] || null;
    }

    function getFoodForDate(date) {
        return data.food.filter(item => item.date === date);
    }

    function sumNutrition(items) {
        return items.reduce((sum, item) => {
            sum.calories += Number(item.calories) || 0;
            sum.protein += Number(item.protein) || 0;
            sum.fat += Number(item.fat) || 0;
            sum.carbs += Number(item.carbs) || 0;
            return sum;
        }, { calories: 0, protein: 0, fat: 0, carbs: 0 });
    }

    function renderDashboard() {
        const latest = getLatestMeasurement();
        const previous = getPreviousMeasurement();
        const currentDate = today();

        setText('current-date', new Date().toLocaleDateString('ru-RU', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }));

        setText('dashboard-weight', latest ? `${round(latest.weight)} кг` : '—');
        setText('dashboard-target', data.profile.target_weight
            ? `${round(data.profile.target_weight)} кг`
            : 'Не задана');

        if (latest && previous) {
            const difference = Number(latest.weight) - Number(previous.weight);
            const sign = difference > 0 ? '+' : '';
            setText('dashboard-weight-change', `${sign}${round(difference)} кг с прошлого замера`);
        } else {
            setText('dashboard-weight-change', 'Добавьте измерения');
        }

        const recentWorkouts = [...data.workouts]
            .sort((a, b) => b.date.localeCompare(a.date));

        const month = currentDate.slice(0, 7);
        const monthWorkouts = recentWorkouts.filter(item => item.date?.startsWith(month));

        setText('dashboard-workouts', monthWorkouts.length);

        const nutrition = sumNutrition(getFoodForDate(currentDate));
        const goal = Number(data.profile.calorie_goal) || 2200;
        const percent = Math.min(100, goal > 0 ? nutrition.calories / goal * 100 : 0);

        setText('dashboard-calories', Math.round(nutrition.calories));
        setText('calorie-total', Math.round(nutrition.calories));
        setText('calorie-goal', goal);
        setText('dashboard-protein', `${Math.round(nutrition.protein)} г`);
        setText('dashboard-fat', `${Math.round(nutrition.fat)} г`);
        setText('dashboard-carbs', `${Math.round(nutrition.carbs)} г`);

        const progress = $('#calorie-progress');
        if (progress) progress.style.width = `${percent}%`;

        renderRecentWorkouts(recentWorkouts.slice(0, 4));
        renderWeightChart('weight-chart');
    }

    function renderRecentWorkouts(items) {
        const container = $('#recent-workouts');
        if (!container) return;

        if (!items.length) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">🏋️</div>
                    <strong>Тренировок пока нет</strong>
                    Запишите первую тренировку в дневнике.
                </div>`;
            return;
        }

        container.innerHTML = items.map(workout => `
            <div class="record-card">
                <div class="record-card-header">
                    <div>
                        <h4>${escapeHTML(workout.name)}</h4>
                        <div class="record-meta">${formatDate(workout.date)}</div>
                    </div>
                    <span>${(workout.exercises || []).length} упр.</span>
                </div>
            </div>
        `).join('');
    }

    function renderWeightChart(canvasId) {
        const canvas = document.getElementById(canvasId);
        if (!canvas || typeof Chart === 'undefined') return;

        const items = [...data.measurements]
            .filter(item => item.weight !== null && item.weight !== undefined)
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-30);

        const labels = items.map(item => formatDate(item.date));
        const values = items.map(item => Number(item.weight));

        const existing = canvasId === 'weight-chart' ? weightChart : statisticsChart;
        if (existing) existing.destroy();

        const chart = new Chart(canvas, {
            type: 'line',
            data: {
                labels,
                datasets: [{
                    label: 'Вес',
                    data: values,
                    borderColor: '#a3e635',
                    backgroundColor: 'rgba(163, 230, 53, .10)',
                    borderWidth: 2,
                    pointRadius: 3,
                    pointBackgroundColor: '#a3e635',
                    tension: .35,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: '#8992a3', maxTicksLimit: 6 }
                    },
                    y: {
                        grid: { color: 'rgba(137, 146, 163, .12)' },
                        ticks: { color: '#8992a3' }
                    }
                }
            }
        });

        if (canvasId === 'weight-chart') weightChart = chart;
        else statisticsChart = chart;
    }

    /* -----------------------------------------------------
       4. MEASUREMENTS
       ----------------------------------------------------- */

    function initMeasurementForm() {
        const form = $('#measurement-form');
        if (!form) return;

        setValue('measurement-date', today());

        form.addEventListener('submit', event => {
            event.preventDefault();

            const item = {
                id: uid(),
                date: $('#measurement-date')?.value || today(),
                weight: number($('#measurement-weight')?.value),
                chest: number($('#measurement-chest')?.value),
                waist: number($('#measurement-waist')?.value),
                belly: number($('#measurement-belly')?.value),
                hips: number($('#measurement-hips')?.value),
                biceps: number($('#measurement-biceps')?.value),
                thigh: number($('#measurement-thigh')?.value),
                height: number($('#measurement-height')?.value),
                notes: $('#measurement-notes')?.value?.trim() || '',
                created_at: new Date().toISOString()
            };

            if (Object.values(item).every(value =>
                value === null || value === '' || value === undefined
            )) {
                toast('Заполните хотя бы одно поле', 'error');
                return;
            }

            data.measurements.push(item);

            if (item.height && !data.profile.height) {
                data.profile.height = item.height;
            }

            saveData();
            form.reset();
            setValue('measurement-date', today());

            renderMeasurements();
            renderDashboard();
            toast('Измерение сохранено');
            syncInBackground();
        });
    }

    function renderMeasurements() {
        const body = $('#measurements-table');
        if (!body) return;

        const items = [...data.measurements]
            .sort((a, b) => b.date.localeCompare(a.date));

        const empty = $('#measurements-empty');
        if (empty) empty.style.display = items.length ? 'none' : '';

        body.innerHTML = items.map(item => `
            <tr>
                <td>${formatDate(item.date)}</td>
                <td>${round(item.weight)}</td>
                <td>${round(item.chest)}</td>
                <td>${round(item.waist)}</td>
                <td>${round(item.belly)}</td>
                <td>${round(item.hips)}</td>
                <td>${round(item.biceps)}</td>
                <td>${round(item.thigh)}</td>
                <td>
                    <button class="btn btn-danger btn-small"
                        data-delete-measurement="${escapeHTML(item.id)}">Удалить</button>
                </td>
            </tr>
        `).join('');
    }

    /* -----------------------------------------------------
       5. WORKOUTS
       ----------------------------------------------------- */

    function createExerciseRow(exercise = {}) {
        const container = $('#exercise-list');
        if (!container) return;

        const item = document.createElement('div');
        item.className = 'exercise-item';

        item.innerHTML = `
            <div class="exercise-fields">
                <div>
                    <label>Упражнение</label>
                    <input class="exercise-name" type="text"
                        placeholder="Например, жим лёжа"
                        value="${escapeHTML(exercise.name || '')}">
                </div>
                <div>
                    <label>Подходы</label>
                    <input class="exercise-sets" type="number" min="0"
                        placeholder="3" value="${escapeHTML(exercise.sets ?? '')}">
                </div>
                <div>
                    <label>Повторения</label>
                    <input class="exercise-reps" type="text"
                        placeholder="10" value="${escapeHTML(exercise.reps ?? '')}">
                </div>
                <div>
                    <label>Вес, кг</label>
                    <input class="exercise-weight" type="number" min="0" step="0.5"
                        placeholder="40" value="${escapeHTML(exercise.weight ?? '')}">
                </div>
                <button type="button" class="icon-button remove-exercise"
                    title="Удалить упражнение">✕</button>
            </div>
        `;

        container.appendChild(item);
    }

    function initWorkoutForm() {
        const form = $('#workout-form');
        if (!form) return;

        setValue('workout-date', today());

        $('#add-exercise')?.addEventListener('click', () => createExerciseRow());

        $('#exercise-list')?.addEventListener('click', event => {
            if (event.target.closest('.remove-exercise')) {
                event.target.closest('.exercise-item')?.remove();
            }
        });

        if ($('#exercise-list') && !$('#exercise-list .exercise-item')) {
            createExerciseRow();
        }

        form.addEventListener('submit', event => {
            event.preventDefault();

            const name = $('#workout-name')?.value?.trim();
            if (!name) {
                toast('Укажите название тренировки', 'error');
                return;
            }

            const exercises = $$('.exercise-item', $('#exercise-list')).map(row => ({
                name: $('.exercise-name', row)?.value?.trim() || '',
                sets: number($('.exercise-sets', row)?.value),
                reps: $('.exercise-reps', row)?.value?.trim() || '',
                weight: number($('.exercise-weight', row)?.value)
            })).filter(item => item.name);

            const workout = {
                id: uid(),
                date: $('#workout-date')?.value || today(),
                name,
                notes: $('#workout-notes')?.value?.trim() || '',
                exercises,
                created_at: new Date().toISOString()
            };

            data.workouts.push(workout);
            saveData();

            form.reset();
            setValue('workout-date', today());

            const exerciseList = $('#exercise-list');
            if (exerciseList) {
                exerciseList.innerHTML = '';
                createExerciseRow();
            }

            renderWorkouts();
            renderDashboard();
            toast('Тренировка сохранена');
            syncInBackground();
        });
    }

    function renderWorkouts() {
        const container = $('#workouts-list');
        if (!container) return;

        const items = [...data.workouts]
            .sort((a, b) => b.date.localeCompare(a.date));

        if (!items.length) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">🏋️</div>
                    <strong>Журнал пока пуст</strong>
                    Добавьте первую тренировку.
                </div>`;
            return;
        }

        container.innerHTML = items.map(workout => `
            <div class="record-card">
                <div class="record-card-header">
                    <div>
                        <h4>${escapeHTML(workout.name)}</h4>
                        <div class="record-meta">${formatDate(workout.date)}</div>
                    </div>
                    <div class="record-actions">
                        <button class="btn btn-danger btn-small"
                            data-delete-workout="${escapeHTML(workout.id)}">Удалить</button>
                    </div>
                </div>
                ${workout.notes ? `<p>${escapeHTML(workout.notes)}</p>` : ''}
                <div class="record-details">
                    ${(workout.exercises || []).length
                        ? workout.exercises.map(exercise => `
                            <div>
                                <strong>${escapeHTML(exercise.name)}</strong> —
                                ${exercise.sets ?? '—'} × ${escapeHTML(exercise.reps || '—')}
                                ${exercise.weight !== null && exercise.weight !== undefined
                                    ? ` · ${round(exercise.weight)} кг` : ''}
                            </div>
                        `).join('')
                        : 'Упражнения не указаны'}
                </div>
            </div>
        `).join('');
    }

    /* -----------------------------------------------------
       6. NUTRITION
       ----------------------------------------------------- */

    function initFoodForm() {
        const form = $('#food-form');
        if (!form) return;

        setValue('food-date', today());
        setValue('nutrition-filter-date', today());

        form.addEventListener('submit', event => {
            event.preventDefault();

            const name = $('#food-name')?.value?.trim();
            if (!name) {
                toast('Укажите название продукта или блюда', 'error');
                return;
            }

            const item = {
                id: uid(),
                date: $('#food-date')?.value || today(),
                meal: $('#food-meal')?.value || 'Другое',
                name,
                calories: number($('#food-calories')?.value) || 0,
                protein: number($('#food-protein')?.value) || 0,
                fat: number($('#food-fat')?.value) || 0,
                carbs: number($('#food-carbs')?.value) || 0,
                created_at: new Date().toISOString()
            };

            data.food.push(item);
            saveData();

            form.reset();
            setValue('food-date', today());

            renderFood();
            renderDashboard();
            toast('Запись питания добавлена');
            syncInBackground();
        });

        $('#nutrition-filter-date')?.addEventListener('change', renderFood);
    }

    function renderFood() {
        const container = $('#food-list');
        if (!container) return;

        const filterDate = $('#nutrition-filter-date')?.value || today();
        const items = data.food
            .filter(item => item.date === filterDate)
            .sort((a, b) => (a.meal || '').localeCompare(b.meal || ''));

        const dayTotals = sumNutrition(items);
        ['calories', 'protein', 'fat', 'carbs'].forEach(key => {
            setText(`nutrition-${key}`, Math.round(dayTotals[key]));
        });

        if (!items.length) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">🥗</div>
                    <strong>Записей за этот день нет</strong>
                    Добавьте первый приём пищи.
                </div>`;
            return;
        }

        const totals = sumNutrition(items);

        container.innerHTML = `
            <div class="panel" style="margin-bottom:14px">
                <div class="calorie-summary">
                    <span class="calorie-number">${Math.round(totals.calories)}</span>
                    <span class="calorie-caption">ккал за день</span>
                </div>
                <div class="macro-grid">
                    <div class="macro-item">
                        <div class="macro-value">${Math.round(totals.protein)} г</div>
                        <div class="macro-label">Белки</div>
                    </div>
                    <div class="macro-item">
                        <div class="macro-value">${Math.round(totals.fat)} г</div>
                        <div class="macro-label">Жиры</div>
                    </div>
                    <div class="macro-item">
                        <div class="macro-value">${Math.round(totals.carbs)} г</div>
                        <div class="macro-label">Углеводы</div>
                    </div>
                </div>
            </div>
            ${items.map(item => `
                <div class="food-item">
                    <div>
                        <div class="food-name">${escapeHTML(item.name)}</div>
                        <div class="food-meta">
                            ${escapeHTML(item.meal)} ·
                            Б ${round(item.protein, 0)} г ·
                            Ж ${round(item.fat, 0)} г ·
                            У ${round(item.carbs, 0)} г
                        </div>
                    </div>
                    <div style="text-align:right">
                        <div class="food-calories">${Math.round(item.calories)} ккал</div>
                        <button class="btn btn-danger btn-small"
                            data-delete-food="${escapeHTML(item.id)}">Удалить</button>
                    </div>
                </div>
            `).join('')}
        `;
    }

    /* -----------------------------------------------------
       7. STATISTICS
       ----------------------------------------------------- */

    function renderStatistics() {
        const totalWorkouts = data.workouts.length;
        const totalMeasurements = data.measurements.length;
        const totalFoodDays = new Set(data.food.map(item => item.date)).size;

        setText('stats-workouts', totalWorkouts);
        setText('stats-measurements', totalMeasurements);
        setText('stats-food-days', totalFoodDays);

        const latest = getLatestMeasurement();
        const first = [...data.measurements]
            .filter(item => item.weight !== null && item.weight !== undefined)
            .sort((a, b) => a.date.localeCompare(b.date))[0];

        let change = '—';
        if (latest && first) {
            const difference = Number(latest.weight) - Number(first.weight);
            change = `${difference > 0 ? '+' : ''}${round(difference)} кг`;
        }
        setText('stats-weight-change', change);

        renderWeightChart('statistics-weight-chart');
    }

    /* -----------------------------------------------------
       8. PROFILE AND SETTINGS
       ----------------------------------------------------- */

    function renderProfile() {
        setValue('profile-name', data.profile.name || '');
        setValue('profile-height', data.profile.height ?? '');
        setValue('profile-target-weight', data.profile.target_weight ?? '');
        setValue('profile-calorie-goal', data.profile.calorie_goal ?? 2200);
    }

    function initProfileForm() {
        const form = $('#profile-form');
        if (!form) return;

        form.addEventListener('submit', event => {
            event.preventDefault();

            data.profile = {
                ...data.profile,
                name: $('#profile-name')?.value?.trim() || '',
                height: number($('#profile-height')?.value),
                target_weight: number($('#profile-target-weight')?.value),
                calorie_goal: number($('#profile-calorie-goal')?.value) || 2200
            };

            saveData();
            renderDashboard();
            toast('Профиль сохранён');
            syncInBackground();
        });
    }

    /* -----------------------------------------------------
       9. BACKUP AND AI EXPORT
       ----------------------------------------------------- */

    function downloadJSON(object, filename) {
        const blob = new Blob(
            [JSON.stringify(object, null, 2)],
            { type: 'application/json;charset=utf-8' }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    function exportBackup() {
        const backup = {
            app: 'MyFitness',
            format_version: 2,
            exported_at: new Date().toISOString(),
            data
        };

        downloadJSON(backup, `myfitness-backup-${today()}.json`);
        toast('Резервная копия создана');
    }

    function exportAIData() {
        const payload = {
            app: 'MyFitness',
            export_type: 'fitness_context',
            exported_at: new Date().toISOString(),
            profile: data.profile,
            latest_measurement: getLatestMeasurement(),
            measurements: data.measurements,
            workouts: data.workouts,
            nutrition: data.food,
            active_program: data.programs.find(
                program => program.id === data.activeProgramId
            ) || null
        };

        downloadJSON(payload, `myfitness-ai-export-${today()}.json`);
        toast('Данные для ChatGPT экспортированы');
    }

    function validateBackup(parsed) {
        if (!parsed || typeof parsed !== 'object') return false;

        const source = parsed.data || parsed;

        return source &&
            typeof source === 'object' &&
            Array.isArray(source.measurements) &&
            Array.isArray(source.workouts) &&
            Array.isArray(source.food);
    }

    function importBackup(file) {
        const reader = new FileReader();

        reader.onload = () => {
            try {
                const parsed = JSON.parse(reader.result);

                if (!validateBackup(parsed)) {
                    throw new Error('Неверный формат резервной копии');
                }

                const source = parsed.data || parsed;

                if (!confirm(
                    'Импортировать резервную копию? Текущие локальные данные будут заменены. ' +
                    'Перед импортом автоматически будет скачана резервная копия.'
                )) return;

                exportBackup();

                const base = defaultData();

                data = {
                    ...base,
                    ...source,
                    profile: { ...base.profile, ...(source.profile || {}) },
                    measurements: source.measurements,
                    workouts: source.workouts,
                    food: source.food,
                    programs: Array.isArray(source.programs) ? source.programs : []
                };

                saveData();
                renderAll();
                toast('Резервная копия восстановлена');
                syncInBackground();
            } catch (error) {
                toast(error.message || 'Ошибка импорта', 'error');
            }
        };

        reader.readAsText(file);
    }

    function normalizeProgram(parsed) {
        const program = parsed.program || parsed;

        if (!program || typeof program !== 'object' || Array.isArray(program)) {
            throw new Error('JSON программы должен содержать объект');
        }

        const name = String(program.name || program.title || '').trim();
        if (!name) throw new Error('У программы должно быть название');

        const content = program.content || program;

        if (!content || typeof content !== 'object') {
            throw new Error('Не найдено содержимое программы');
        }

        return {
            id: uid(),
            name,
            content,
            imported_at: new Date().toISOString()
        };
    }

    function importProgram(file) {
        const reader = new FileReader();

        reader.onload = () => {
            try {
                const parsed = JSON.parse(reader.result);
                const program = normalizeProgram(parsed);

                data.programs.push(program);
                data.activeProgramId = program.id;

                saveData();
                renderProgram();
                toast('Программа импортирована');
                syncInBackground();
            } catch (error) {
                toast(error.message || 'Не удалось импортировать программу', 'error');
            }
        };

        reader.readAsText(file);
    }

    function renderProgram() {
        const container = $('#current-program');
        if (!container) return;

        const program = data.programs.find(
            item => item.id === data.activeProgramId
        );

        if (!program) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">📋</div>
                    <strong>Программа не загружена</strong>
                    Импортируйте JSON-файл с тренировочным планом.
                </div>`;
            return;
        }

        container.innerHTML = `
            <div class="record-card">
                <h4>${escapeHTML(program.name)}</h4>
                <div class="record-meta">
                    Импортирована: ${formatDate(program.imported_at?.slice(0, 10))}
                </div>
                <pre style="
                    margin-top:14px;
                    padding:14px;
                    overflow:auto;
                    border-radius:9px;
                    background:#0e1117;
                    color:#cbd5e1;
                    font-size:11px;
                    white-space:pre-wrap;
                    word-break:break-word;
                ">${escapeHTML(JSON.stringify(program.content, null, 2))}</pre>
            </div>`;
    }

    function initImportExport() {
        $('#export-backup')?.addEventListener('click', exportBackup);
        $('#export-ai-data')?.addEventListener('click', exportAIData);

        $('#backup-import')?.addEventListener('change', event => {
            const file = event.target.files?.[0];
            if (file) importBackup(file);
            event.target.value = '';
        });

        $('#program-import')?.addEventListener('change', event => {
            const file = event.target.files?.[0];
            if (file) importProgram(file);
            event.target.value = '';
        });
    }

    /* -----------------------------------------------------
       10. DELETE RECORDS
       ----------------------------------------------------- */

    function initDeleteActions() {
        document.addEventListener('click', event => {
            const measurementButton = event.target.closest('[data-delete-measurement]');
            const workoutButton = event.target.closest('[data-delete-workout]');
            const foodButton = event.target.closest('[data-delete-food]');

            if (measurementButton) {
                const id = measurementButton.dataset.deleteMeasurement;
                if (!confirm('Удалить это измерение?')) return;

                deleteFromCloud(TABLES.measurements, id);
                data.measurements = data.measurements.filter(item => item.id !== id);
                saveData();
                renderMeasurements();
                renderDashboard();
                syncInBackground();
                toast('Измерение удалено');
            }

            if (workoutButton) {
                const id = workoutButton.dataset.deleteWorkout;
                if (!confirm('Удалить эту тренировку?')) return;

                deleteFromCloud(TABLES.workouts, id);
                data.workouts = data.workouts.filter(item => item.id !== id);
                saveData();
                renderWorkouts();
                renderDashboard();
                renderStatistics();
                syncInBackground();
                toast('Тренировка удалена');
            }

            if (foodButton) {
                const id = foodButton.dataset.deleteFood;
                if (!confirm('Удалить эту запись питания?')) return;

                deleteFromCloud(TABLES.food, id);
                data.food = data.food.filter(item => item.id !== id);
                saveData();
                renderFood();
                renderDashboard();
                syncInBackground();
                toast('Запись питания удалена');
            }
        });
    }

    /* -----------------------------------------------------
       11. SUPABASE
       ----------------------------------------------------- */

    function initSupabase() {
        if (!window.supabase?.createClient) {
            setSyncStatus('Supabase недоступен', 'error');
            console.error('Не загружена библиотека Supabase JS');
            return;
        }

        supabase = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_KEY,
            {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            }
        );

        supabase.auth.onAuthStateChange((event, session) => {
            currentUser = session?.user || null;
            updateAuthUI();

            if (event === 'SIGNED_IN') {
                setSyncStatus('Выполнен вход', 'online');
                setTimeout(() => syncWithCloud(), 300);
            }

            if (event === 'SIGNED_OUT') {
                setSyncStatus('Локально');
            }
        });

        supabase.auth.getSession().then(({ data: sessionData, error }) => {
            if (error) {
                console.error(error);
                return;
            }

            currentUser = sessionData.session?.user || null;
            updateAuthUI();

            if (currentUser) syncWithCloud();
        });
    }

    function updateAuthUI() {
        const status = $('#auth-status');
        const logoutButton = $('#logout-button');
        const loginButton = $('#login-button');
        const signupButton = $('#signup-button');

        if (currentUser) {
            if (status) status.textContent = `Вы вошли как ${currentUser.email}`;
            if (logoutButton) logoutButton.hidden = false;
            if (loginButton) loginButton.hidden = true;
            if (signupButton) signupButton.hidden = true;

            const name = data.profile.name || currentUser.email || 'Пользователь';
            setText('sidebar-user-name', name);
        } else {
            if (status) status.textContent = 'Войдите, чтобы синхронизировать данные с облаком.';
            if (logoutButton) logoutButton.hidden = true;
            if (loginButton) loginButton.hidden = false;
            if (signupButton) signupButton.hidden = false;
            setText('sidebar-user-name', data.profile.name || 'Локальный профиль');
        }

        const syncButton = $('#sync-button');
        if (syncButton) syncButton.disabled = !currentUser;
        setText('sidebar-user-status', currentUser ? 'Облачный режим' : 'Локальный режим');

        updateSyncIndicator();
    }

    async function signIn() {
        if (!supabase) {
            toast('Supabase не инициализирован', 'error');
            return;
        }

        const email = $('#auth-email')?.value?.trim();
        const password = $('#auth-password')?.value;

        if (!email || !password) {
            toast('Введите email и пароль', 'error');
            return;
        }

        const { error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            toast(error.message, 'error');
        } else {
            toast('Вход выполнен');
        }
    }

    async function signUp() {
        if (!supabase) {
            toast('Supabase не инициализирован', 'error');
            return;
        }

        const email = $('#auth-email')?.value?.trim();
        const password = $('#auth-password')?.value;

        if (!email || !password) {
            toast('Введите email и пароль', 'error');
            return;
        }

        if (password.length < 6) {
            toast('Пароль должен содержать минимум 6 символов', 'error');
            return;
        }

        const { error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: `${location.origin}${location.pathname}`
            }
        });

        if (error) {
            toast(error.message, 'error');
        } else {
            toast('Регистрация отправлена. Проверьте почту, если подтверждение включено.');
        }
    }

    async function signOut() {
        if (!supabase) return;

        const { error } = await supabase.auth.signOut();
        if (error) {
            toast(error.message, 'error');
        } else {
            currentUser = null;
            updateAuthUI();
            toast('Вы вышли из аккаунта');
        }
    }

    function initAuth() {
        $('#auth-form')?.addEventListener('submit', event => {
            event.preventDefault();
            signIn();
        });
        $('#signup-button')?.addEventListener('click', signUp);
        $('#logout-button')?.addEventListener('click', signOut);
        $('#sync-button')?.addEventListener('click', syncWithCloud);
    }

    function attachUserId(items) {
        return items.map(item => ({
            ...item,
            user_id: currentUser.id
        }));
    }

    async function upsertRows(table, rows) {
        if (!rows.length) return;

        const { error } = await supabase
            .from(table)
            .upsert(rows, { onConflict: 'id' });

        if (error) throw error;
    }

    async function deleteFromCloud(table, id) {
        if (!supabase || !currentUser) return;

        const { error } = await supabase.from(table).delete().eq('id', id);
        if (error) toast(`Ошибка облака: ${error.message}`, 'error');
    }

    async function loadRows(table) {
        const { data: rows, error } = await supabase
            .from(table)
            .select('*')
            .eq('user_id', currentUser.id);

        if (error) throw error;
        return rows || [];
    }

    function mergeById(localItems, cloudItems) {
        const map = new Map();

        [...cloudItems, ...localItems].forEach(item => {
            if (item?.id) map.set(item.id, item);
        });

        return [...map.values()];
    }

    async function uploadLocalData() {
        const measurements = attachUserId(data.measurements);
        const workouts = attachUserId(data.workouts);
        const food = attachUserId(data.food);

        await upsertRows(TABLES.measurements, measurements);
        await upsertRows(TABLES.workouts, workouts);
        await upsertRows(TABLES.food, food);

        if (data.profile) {
            const profileRow = {
                user_id: currentUser.id,
                name: data.profile.name || '',
                height: data.profile.height,
                target_weight: data.profile.target_weight,
                calorie_goal: data.profile.calorie_goal
            };

            const { error } = await supabase
                .from(TABLES.profiles)
                .upsert(profileRow, { onConflict: 'user_id' });

            if (error) throw error;
        }

        const programs = data.programs.map(program => ({
            id: program.id,
            user_id: currentUser.id,
            name: program.name,
            content: program.content,
            is_active: program.id === data.activeProgramId
        }));

        await upsertRows(TABLES.programs, programs);
    }

    async function downloadCloudData() {
        const [measurements, workouts, food, programs] = await Promise.all([
            loadRows(TABLES.measurements),
            loadRows(TABLES.workouts),
            loadRows(TABLES.food),
            loadRows(TABLES.programs)
        ]);

        const { data: profile, error: profileError } = await supabase
            .from(TABLES.profiles)
            .select('*')
            .eq('user_id', currentUser.id)
            .maybeSingle();

        if (profileError) throw profileError;

        data.measurements = mergeById(data.measurements, measurements);
        data.workouts = mergeById(data.workouts, workouts);
        data.food = mergeById(data.food, food);

        data.programs = mergeById(
            data.programs,
            programs.map(item => ({
                id: item.id,
                name: item.name,
                content: item.content,
                imported_at: item.created_at || null
            }))
        );

        const activeProgram = programs.find(item => item.is_active);
        if (activeProgram) data.activeProgramId = activeProgram.id;

        if (profile) {
            data.profile = {
                ...data.profile,
                name: profile.name ?? data.profile.name,
                height: profile.height ?? data.profile.height,
                target_weight: profile.target_weight ?? data.profile.target_weight,
                calorie_goal: profile.calorie_goal ?? data.profile.calorie_goal
            };
        }

        saveData();
        renderAll();
    }

    async function syncWithCloud() {
        if (!supabase || !currentUser || isSyncing) return;

        isSyncing = true;
        updateSyncIndicator();

        try {
            await uploadLocalData();
            await downloadCloudData();

            setSyncStatus('Синхронизировано', 'online');
            toast('Данные синхронизированы');
        } catch (error) {
            console.error('Ошибка синхронизации:', error);
            setSyncStatus('Ошибка синхронизации', 'error');
            toast(`Ошибка облака: ${error.message}`, 'error');
        } finally {
            isSyncing = false;
            updateSyncIndicator();
        }
    }

    let backgroundSyncTimer = null;

    function syncInBackground() {
        if (!currentUser || !supabase) return;

        clearTimeout(backgroundSyncTimer);
        backgroundSyncTimer = setTimeout(() => {
            syncWithCloud();
        }, 1200);
    }

    /* -----------------------------------------------------
       12. RENDER ALL
       ----------------------------------------------------- */

    function renderAll() {
        renderProfile();
        renderMeasurements();
        renderWorkouts();
        renderFood();
        renderDashboard();
        renderStatistics();
        renderProgram();
        updateAuthUI();
    }

    /* -----------------------------------------------------
       13. INIT
       ----------------------------------------------------- */

    function init() {
        initNavigation();
        initMeasurementForm();
        initWorkoutForm();
        initFoodForm();
        initProfileForm();
        initImportExport();
        initDeleteActions();
        initAuth();

        renderAll();
        initSupabase();

        setText('current-date', new Date().toLocaleDateString('ru-RU', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }));

        console.log('MyFitness initialized');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
